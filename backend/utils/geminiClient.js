import { GoogleGenAI } from '@google/genai';
import { withRetry } from './helpers.js';

export const MISSING_API_KEY_MESSAGE =
  'Chưa cấu hình GEMINI_API_KEY trong file backend/.env';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash';

export class GeminiConfigError extends Error {
  constructor(message = MISSING_API_KEY_MESSAGE) {
    super(message);
    this.name = 'GeminiConfigError';
    this.statusCode = 400;
    this.code = 'MISSING_GEMINI_API_KEY';
  }
}

const clientCache = new Map();

/**
 * Read the configured GEMINI_API_KEY from environment variables.
 * @returns {string}
 */
export function getGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

/**
 * Return whether GEMINI_API_KEY is configured.
 * @returns {boolean}
 */
export function isGeminiConfigured() {
  return Boolean(getGeminiApiKey());
}

/**
 * Read the configured Gemini model name (defaults to gemini-2.5-flash).
 * @returns {string}
 */
export function getGeminiModel() {
  return String(process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
}

/**
 * Determine whether an error indicates the requested model is unavailable / unsupported,
 * so we can automatically fall back to FALLBACK_GEMINI_MODEL.
 * @param {any} error
 * @returns {boolean}
 */
function isModelUnavailableError(error) {
  const status = error?.status ?? error?.statusCode ?? error?.response?.status;
  const msg = String(error?.message || '').toLowerCase();

  if (
    msg.includes('not found') ||
    msg.includes('not supported') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('deprecated') ||
    msg.includes('invalid model') ||
    msg.includes('model_not_found')
  ) {
    return true;
  }

  return status === 404 || status === 503;
}

/**
 * Return a cached GoogleGenAI client initialized from process.env.GEMINI_API_KEY.
 * Throws GeminiConfigError (HTTP 400) if GEMINI_API_KEY is missing.
 *
 * @param {{ vertexai?: boolean }} [options]
 * @returns {GoogleGenAI}
 */
export function getGeminiClient(options = {}) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new GeminiConfigError(MISSING_API_KEY_MESSAGE);
  }

  const useVertex = Boolean(options.vertexai);
  const cacheKey = `${useVertex ? 'vertex' : 'dev'}:${apiKey}`;
  if (clientCache.has(cacheKey)) {
    return clientCache.get(cacheKey);
  }

  const client = new GoogleGenAI(useVertex ? { vertexai: true, apiKey } : { apiKey });
  clientCache.set(cacheKey, client);
  return client;
}

/**
 * Call Gemini models.generateContent with automatic retry on transient failures
 * and automatic fallback from primary GEMINI_MODEL to gemini-3.5-flash if unavailable.
 *
 * @param {{ prompt: string, systemInstruction?: string, model?: string, temperature?: number }} options
 * @returns {Promise<{ text: string, model: string, fallbackUsed: boolean, usageMetadata?: any }>}
 */
export async function generateGeminiText({
  prompt,
  systemInstruction,
  model,
  temperature = 0.65,
}) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new GeminiConfigError(MISSING_API_KEY_MESSAGE);
  }

  const primaryModel = String(model || getGeminiModel()).trim() || DEFAULT_GEMINI_MODEL;
  const candidateModels =
    primaryModel === FALLBACK_GEMINI_MODEL
      ? [primaryModel]
      : [primaryModel, FALLBACK_GEMINI_MODEL];

  // Google Cloud / Vertex AI Express API keys start with "AQ."
  const preferVertex = apiKey.startsWith('AQ.');
  const clientModes = preferVertex ? [true, false] : [false];

  let lastError;

  for (const useVertex of clientModes) {
    const ai = getGeminiClient({ vertexai: useVertex });

    for (let i = 0; i < candidateModels.length; i += 1) {
      const targetModel = candidateModels[i];
      try {
        const response = await withRetry(
          () =>
            ai.models.generateContent({
              model: targetModel,
              contents: prompt,
              config: {
                ...(systemInstruction ? { systemInstruction } : {}),
                temperature,
              },
            }),
          {
            retries: 1,
            minDelayMs: 500,
            maxDelayMs: 1200,
            label: `gemini:${targetModel}`,
          }
        );

        const text = String(response?.text || '').trim();
        if (!text) {
          throw new Error('Gemini API trả về nội dung trống. Vui lòng thử lại.');
        }

        return {
          text,
          model: targetModel,
          fallbackUsed: i > 0,
          usageMetadata: response?.usageMetadata || null,
        };
      } catch (error) {
        lastError = error;
        const hasNextModel = i < candidateModels.length - 1;
        if (hasNextModel && isModelUnavailableError(error)) {
          console.warn(
            `[Gemini] Model "${targetModel}" unavailable (${error?.message || error}), falling back to "${candidateModels[i + 1]}"...`
          );
          continue;
        }
        break;
      }
    }
  }

  throw lastError;
}
