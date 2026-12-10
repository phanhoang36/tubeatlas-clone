import { Router } from 'express';
import { getYoutubeClient } from '../utils/youtubeClient.js';
import { jitterDelay, parseCompactNumber, formatDuration, withRetry } from '../utils/helpers.js';

const router = Router();

const CHANNEL_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const channelSubCache = new Map();

/**
 * Extract subscriber count from a youtubei.js Channel object across both
 * legacy C4TabbedHeader and modern PageHeaderView layouts.
 * @param {any} channel
 * @returns {number}
 */
function extractChannelSubscribers(channel) {
  if (!channel) return 0;

  // 1. Legacy header: channel.header.subscribers
  const directHeaderSubs = channel.header?.subscribers?.toString?.();
  if (directHeaderSubs) {
    const parsed = parseCompactNumber(directHeaderSubs);
    if (parsed > 0) return parsed;
  }

  // 2. Modern PageHeaderView: channel.header.content.metadata.metadata_rows
  const metadataRows = channel.header?.content?.metadata?.metadata_rows;
  if (Array.isArray(metadataRows)) {
    const subRegex = /(subscriber|người đăng ký|チャンネル登録者|abonné|suscriptor)/i;
    for (const row of metadataRows) {
      const parts = row?.metadata_parts || [];
      for (const part of parts) {
        const text = part?.text?.toString?.() || '';
        if (subRegex.test(text)) {
          const parsed = parseCompactNumber(text);
          if (parsed > 0) return parsed;
        }
      }
    }
    // Fallback: second metadata row often has [subs, video count]
    if (metadataRows.length >= 2) {
      const firstPart = metadataRows[1]?.metadata_parts?.[0]?.text?.toString?.() || '';
      const parsed = parseCompactNumber(firstPart);
      if (parsed > 0) return parsed;
    }
  }

  // 3. Fallback metadata fields
  const metaSubs = channel.metadata?.subscribers?.toString?.();
  if (metaSubs) {
    const parsed = parseCompactNumber(metaSubs);
    if (parsed > 0) return parsed;
  }

  return 0;
}

/**
 * Fetch and cache a channel's subscriber count.
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} channelId
 * @returns {Promise<number>}
 */
async function getChannelSubscribers(yt, channelId) {
  if (!channelId) return 0;

  const cached = channelSubCache.get(channelId);
  if (cached && Date.now() - cached.timestamp < CHANNEL_CACHE_TTL_MS) {
    return cached.subs;
  }

  try {
    const channel = await yt.getChannel(channelId);
    const subs = extractChannelSubscribers(channel);
    channelSubCache.set(channelId, { subs, timestamp: Date.now() });
    return subs;
  } catch (error) {
    console.warn(`[Videos] Failed to fetch channel ${channelId}: ${error.message}`);
    return 0;
  }
}

/**
 * Pick the cleanest thumbnail URL from youtubei.js thumbnail arrays.
 * @param {Array<{ url?: string, width?: number }>} thumbnails
 * @param {string} videoId
 * @returns {string}
 */
function pickThumbnail(thumbnails, videoId) {
  if (Array.isArray(thumbnails) && thumbnails.length > 0) {
    const sorted = [...thumbnails]
      .filter((t) => t && t.url)
      .sort((a, b) => (b.width || 0) - (a.width || 0));
    // Prefer medium-high quality (~320-480px) or highest available
    const preferred = sorted.find((t) => (t.width || 0) <= 640 && (t.width || 0) >= 320);
    if (preferred?.url) return preferred.url;
    if (sorted[0]?.url) return sorted[0].url;
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Collect video nodes from a youtubei.js search result page.
 * @param {any} searchPage
 * @returns {Array<any>}
 */
function extractVideosFromSearch(searchPage) {
  if (!searchPage) return [];
  const rawVideos = Array.isArray(searchPage.videos)
    ? searchPage.videos
    : Array.isArray(searchPage.results)
      ? searchPage.results.filter((item) => item?.type === 'Video')
      : [];

  return rawVideos.filter((v) => v && (v.id || v.video_id));
}

/**
 * GET /api/videos?q=...&limit=15&rpm=3&hl=en&gl=US
 */
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const hl = String(req.query.hl || 'en').trim();
  const gl = String(req.query.gl || 'US').trim().toUpperCase();

  const rawLimit = parseInt(req.query.limit, 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 15;

  const rawRpm = parseFloat(req.query.rpm);
  const rpm = Number.isFinite(rawRpm) && rawRpm >= 0 ? rawRpm : 3;

  if (!q) {
    return res.status(400).json({
      error: 'Missing required query parameter "q".',
    });
  }

  try {
    const yt = await getYoutubeClient(hl, gl);
    let searchPage = await yt.search(q, { type: 'video' });

    const candidateMap = new Map();
    const addCandidates = (page) => {
      for (const item of extractVideosFromSearch(page)) {
        const videoId = item.id || item.video_id;
        if (videoId && !candidateMap.has(videoId)) {
          candidateMap.set(videoId, item);
          if (candidateMap.size >= limit) break;
        }
      }
    };

    addCandidates(searchPage);

    let continuationCount = 0;
    while (candidateMap.size < limit && searchPage.has_continuation && continuationCount < 5) {
      continuationCount += 1;
      try {
        searchPage = await searchPage.getContinuation();
        addCandidates(searchPage);
      } catch (contErr) {
        console.warn(`[Videos] Continuation failed: ${contErr.message}`);
        break;
      }
    }

    const candidates = Array.from(candidateMap.values()).slice(0, limit);
    const videos = [];

    for (let i = 0; i < candidates.length; i += 1) {
      const item = candidates[i];
      const videoId = item.id || item.video_id;

      const fallbackTitle = item.title?.toString?.() || 'Untitled';
      const fallbackChannelName = item.author?.name || 'Unknown Channel';
      const fallbackChannelId = item.author?.id || '';
      const fallbackViews = parseCompactNumber(
        item.view_count?.toString?.() || item.short_view_count?.toString?.() || 0
      );
      const fallbackDurationSeconds = item.duration?.seconds || 0;
      const fallbackDurationText = item.duration?.text || '';
      const fallbackPublished = item.published?.toString?.() || '';
      const fallbackThumbnails = item.thumbnails || item.best_thumbnail ? [item.best_thumbnail] : [];

      let basic = {};
      let published = fallbackPublished;

      try {
        // getInfo returns basic_info + exact like_count; fallback to getBasicInfo if /next fails
        const info = await withRetry(
          () => yt.getInfo(videoId).catch(() => yt.getBasicInfo(videoId)),
          { retries: 1, label: `videos:getInfo:${videoId}` }
        );
        basic = info?.basic_info || {};

        const primaryPublished = info?.primary_info?.published?.toString?.();
        const microPublishDate = info?.microformat?.publish_date || info?.microformat?.upload_date;
        if (!published && (primaryPublished || microPublishDate)) {
          published = String(primaryPublished || microPublishDate);
        }
      } catch (infoErr) {
        console.warn(`[Videos] Failed to fetch video info for ${videoId}: ${infoErr.message}`);
      }

      const channelId = basic.channel_id || basic.channel?.id || fallbackChannelId;
      const channelName = basic.author || basic.channel?.name || fallbackChannelName;
      const subs = await getChannelSubscribers(yt, channelId);

      const views =
        typeof basic.view_count === 'number' && Number.isFinite(basic.view_count)
          ? basic.view_count
          : parseCompactNumber(basic.view_count) || fallbackViews;

      const likes =
        typeof basic.like_count === 'number' && Number.isFinite(basic.like_count)
          ? basic.like_count
          : parseCompactNumber(basic.like_count);

      const durationSeconds =
        typeof basic.duration === 'number' && basic.duration > 0
          ? basic.duration
          : fallbackDurationSeconds;

      const duration = basic.is_live
        ? 'LIVE'
        : formatDuration(durationSeconds || fallbackDurationText);

      const outlierRatio = subs > 0 ? Number((views / subs).toFixed(2)) : 0;
      const estRevenue = Number(((views / 1000) * rpm).toFixed(2));
      const tags = Array.isArray(basic.keywords) ? basic.keywords : [];

      videos.push({
        id: videoId,
        title: basic.title || fallbackTitle,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail: pickThumbnail(basic.thumbnail || item.thumbnails || fallbackThumbnails, videoId),
        channelName,
        channelId,
        views,
        subs,
        outlierRatio,
        likes,
        duration,
        durationSeconds,
        published: published || 'N/A',
        estRevenue,
        tags,
      });

      if (i < candidates.length - 1) {
        await jitterDelay(300, 900);
      }
    }

    return res.json({
      query: q,
      hl,
      gl,
      limit,
      rpm,
      total: videos.length,
      videos,
    });
  } catch (error) {
    console.error('[Videos] Unexpected error:', error);
    return res.status(500).json({
      error: 'Failed to analyze YouTube videos.',
      details: error.message,
    });
  }
});

export default router;
