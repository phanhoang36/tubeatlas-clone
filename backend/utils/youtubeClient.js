import { Innertube, Log } from 'youtubei.js';

// Suppress noisy non-fatal parser mismatch warnings from YouTube's evolving UI nodes
Log.setLevel(Log.Level.NONE);

const clientCache = new Map();

/**
 * Return a cached Innertube client configured for the given language (hl) and country (gl).
 * @param {string} hl - Language code (e.g., 'en', 'ja', 'vi')
 * @param {string} gl - Country/region code (e.g., 'US', 'JP', 'VN', 'GB')
 * @returns {Promise<Innertube>}
 */
export async function getYoutubeClient(hl = 'en', gl = 'US') {
  const lang = String(hl || 'en').toLowerCase();
  const location = String(gl || 'US').toUpperCase();
  const cacheKey = `${lang}-${location}`;

  if (clientCache.has(cacheKey)) {
    return clientCache.get(cacheKey);
  }

  const clientPromise = Innertube.create({
    lang,
    location,
    retrieve_player: false,
  }).catch((error) => {
    clientCache.delete(cacheKey);
    throw error;
  });

  clientCache.set(cacheKey, clientPromise);
  return clientPromise;
}
