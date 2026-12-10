import http from 'node:http';
import https from 'node:https';
import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

let cachedProxyUrl = null;
let cachedAgent = null;

/**
 * Read the configured PROXY_URL from environment variables.
 * @returns {string}
 */
export function getProxyUrl() {
  return String(process.env.PROXY_URL || '').trim();
}

/**
 * Return a cached HTTP(S) or SOCKS proxy agent when PROXY_URL is configured.
 * Returns undefined when no proxy is configured.
 * @returns {HttpsProxyAgent<string> | SocksProxyAgent | undefined}
 */
export function getProxyAgent() {
  const proxyUrl = getProxyUrl();
  if (!proxyUrl) {
    cachedProxyUrl = null;
    cachedAgent = null;
    return undefined;
  }

  if (cachedAgent && cachedProxyUrl === proxyUrl) {
    return cachedAgent;
  }

  if (/^socks/i.test(proxyUrl)) {
    cachedAgent = new SocksProxyAgent(proxyUrl);
  } else {
    cachedAgent = new HttpsProxyAgent(proxyUrl);
  }
  cachedProxyUrl = proxyUrl;
  return cachedAgent;
}

/**
 * Convert various Fetch RequestInit body types to a Node Buffer.
 * @param {any} body
 * @returns {Promise<Buffer | null>}
 */
async function normalizeBody(body) {
  if (body === null || body === undefined) return null;
  if (Buffer.isBuffer(body)) return body;
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (body instanceof ArrayBuffer) return Buffer.from(new Uint8Array(body));
  if (body instanceof URLSearchParams) return Buffer.from(body.toString(), 'utf8');
  if (typeof body.arrayBuffer === 'function') {
    const ab = await body.arrayBuffer();
    return Buffer.from(new Uint8Array(ab));
  }
  if (typeof body[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  return Buffer.from(String(body), 'utf8');
}

/**
 * Perform a single HTTP/HTTPS request through the configured proxy agent
 * and return a Web-standard Response object compatible with youtubei.js.
 *
 * @param {string} targetUrl
 * @param {string} method
 * @param {Record<string, string>} headers
 * @param {Buffer | null} bodyBuffer
 * @param {any} agent
 * @param {AbortSignal | undefined} signal
 * @param {number} redirectsLeft
 * @returns {Promise<Response>}
 */
function executeProxiedRequest(
  targetUrl,
  method,
  headers,
  bodyBuffer,
  agent,
  signal,
  redirectsLeft = 5
) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const transport = parsed.protocol === 'http:' ? http : https;

    const reqHeaders = { ...headers };
    if (bodyBuffer && !Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-length')) {
      reqHeaders['content-length'] = String(bodyBuffer.length);
    }

    const req = transport.request(
      parsed,
      {
        method,
        headers: reqHeaders,
        agent,
        signal,
      },
      (res) => {
        const status = res.statusCode || 200;
        const location = res.headers.location;

        if (location && [301, 302, 303, 307, 308].includes(status) && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(location, parsed).toString();
          const nextMethod = status === 303 ? 'GET' : method;
          const nextBody = status === 303 ? null : bodyBuffer;
          executeProxiedRequest(
            nextUrl,
            nextMethod,
            headers,
            nextBody,
            agent,
            signal,
            redirectsLeft - 1
          ).then(resolve, reject);
          return;
        }

        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const responseHeaders = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            if (Array.isArray(value)) {
              for (const v of value) responseHeaders.append(key, v);
            } else if (value !== undefined) {
              responseHeaders.set(key, String(value));
            }
          }

          const rawBody = Buffer.concat(chunks);
          const nullBodyStatuses = new Set([101, 204, 205, 304]);
          resolve(
            new Response(nullBodyStatuses.has(status) ? null : rawBody, {
              status,
              statusText: res.statusMessage || '',
              headers: responseHeaders,
            })
          );
        });
        res.on('error', reject);
      }
    );

    req.on('error', reject);
    if (bodyBuffer) {
      req.write(bodyBuffer);
    }
    req.end();
  });
}

/**
 * Return a custom fetch function routed through PROXY_URL when configured,
 * or undefined when connecting directly (so native fetch is used).
 *
 * @returns {typeof fetch | undefined}
 */
export function getProxyFetch() {
  const agent = getProxyAgent();
  if (!agent) return undefined;

  return async function proxyFetch(input, init = {}) {
    const isRequest = typeof Request !== 'undefined' && input instanceof Request;
    const url = isRequest ? input.url : input instanceof URL ? input.toString() : String(input);
    const method = (init.method || (isRequest ? input.method : 'GET')).toUpperCase();

    const mergedHeaders = new Headers(isRequest ? input.headers : undefined);
    if (init.headers) {
      new Headers(init.headers).forEach((val, key) => {
        mergedHeaders.set(key, val);
      });
    }

    const headersObj = {};
    mergedHeaders.forEach((val, key) => {
      headersObj[key] = val;
    });

    let bodyBuffer = null;
    if (init.body !== undefined) {
      bodyBuffer = await normalizeBody(init.body);
    } else if (isRequest && !['GET', 'HEAD'].includes(method)) {
      const cloned = input.clone();
      const ab = await cloned.arrayBuffer();
      if (ab.byteLength > 0) {
        bodyBuffer = Buffer.from(new Uint8Array(ab));
      }
    }

    return executeProxiedRequest(
      url,
      method,
      headersObj,
      bodyBuffer,
      agent,
      init.signal || (isRequest ? input.signal : undefined)
    );
  };
}

/**
 * Shared axios instance that automatically routes requests through PROXY_URL
 * (HTTP, HTTPS, or SOCKS5) whenever configured in backend/.env.
 */
export const proxyAxios = axios.create();

proxyAxios.interceptors.request.use((config) => {
  const agent = getProxyAgent();
  if (agent) {
    config.httpAgent = agent;
    config.httpsAgent = agent;
    config.proxy = false;
  }
  return config;
});
