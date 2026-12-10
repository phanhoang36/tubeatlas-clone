import { Innertube, Log } from 'youtubei.js';
import { withRetry } from './helpers.js';
import { getProxyFetch, getProxyUrl } from './proxy.js';

// Suppress noisy non-fatal parser mismatch warnings from YouTube's evolving UI nodes
Log.setLevel(Log.Level.NONE);

const clientCache = new Map();

/**
 * Return a cached Innertube client configured for the given language (hl) and country (gl).
 * Automatically routes requests through PROXY_URL when configured in backend/.env,
 * and retries once on transient network errors.
 *
 * @param {string} hl - Language code (e.g., 'en', 'ja', 'vi')
 * @param {string} gl - Country/region code (e.g., 'US', 'JP', 'VN', 'GB')
 * @returns {Promise<Innertube>}
 */
export async function getYoutubeClient(hl = 'en', gl = 'US') {
  const lang = String(hl || 'en').toLowerCase();
  const location = String(gl || 'US').toUpperCase();
  const proxyKey = getProxyUrl() || 'direct';
  const cacheKey = `${lang}-${location}-${proxyKey}`;

  if (clientCache.has(cacheKey)) {
    return clientCache.get(cacheKey);
  }

  const proxyFetch = getProxyFetch();
  const createOptions = {
    lang,
    location,
    retrieve_player: false,
    ...(proxyFetch ? { fetch: proxyFetch } : {}),
  };

  const clientPromise = withRetry(() => Innertube.create(createOptions), {
    retries: 1,
    label: `Innertube.create(${lang}-${location})`,
  }).catch((error) => {
    clientCache.delete(cacheKey);
    throw error;
  });

  clientCache.set(cacheKey, clientPromise);
  return clientPromise;
}
