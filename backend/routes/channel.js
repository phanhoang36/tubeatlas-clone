import { Router } from 'express';
import { getYoutubeClient } from '../utils/youtubeClient.js';
import { jitterDelay, parseCompactNumber, formatDuration, withRetry } from '../utils/helpers.js';

const router = Router();

/**
 * Extract video ID if the input is a YouTube video/shorts URL.
 * @param {string} input
 * @returns {string | null}
 */
function extractVideoIdFromUrl(input) {
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && id.length === 11 ? id : null;
    }

    if (host.endsWith('youtube.com')) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && vParam.length === 11) return vParam;

      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return parts[1].length === 11 ? parts[1] : null;
      }
    }
  } catch {
    // Not a valid URL
  }
  return null;
}

/**
 * Normalize user input (raw UC id, @handle, channel URL, or video URL) into a channel ID.
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} rawInput
 * @returns {Promise<string>}
 */
async function resolveChannelId(yt, rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) {
    throw new Error('URL kênh hoặc video không được để trống.');
  }

  // 1. Direct UC channel ID
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(input)) {
    return input;
  }

  // 2. Normalize handle or partial URL
  let normalizedUrl = input;
  if (input.startsWith('@')) {
    normalizedUrl = `https://www.youtube.com/${input}`;
  } else if (!/^https?:\/\//i.test(input)) {
    if (input.includes('youtube.com') || input.includes('youtu.be')) {
      normalizedUrl = `https://${input}`;
    } else {
      normalizedUrl = `https://www.youtube.com/@${input.replace(/^@/, '')}`;
    }
  }

  // 3. Direct /channel/UC... URL
  const directChannelMatch = normalizedUrl.match(/\/channel\/(UC[a-zA-Z0-9_-]{22})/);
  if (directChannelMatch) {
    return directChannelMatch[1];
  }

  // 4. Video URL -> fetch video basic info to get channel_id
  const videoId = extractVideoIdFromUrl(normalizedUrl);
  if (videoId) {
    const info = await yt.getBasicInfo(videoId);
    const channelId = info?.basic_info?.channel_id || info?.basic_info?.channel?.id;
    if (channelId) return channelId;
    throw new Error('Không tìm thấy kênh từ URL video đã nhập.');
  }

  // 5. Resolve @handle, /c/..., /user/... via Innertube resolveURL
  const endpoint = await yt.resolveURL(normalizedUrl);
  const browseId = endpoint?.payload?.browseId;
  if (browseId && browseId.startsWith('UC')) {
    return browseId;
  }

  const resolvedVideoId = endpoint?.payload?.videoId;
  if (resolvedVideoId) {
    const info = await yt.getBasicInfo(resolvedVideoId);
    const channelId = info?.basic_info?.channel_id || info?.basic_info?.channel?.id;
    if (channelId) return channelId;
  }

  throw new Error('Không thể nhận diện kênh YouTube từ URL này. Hãy thử URL @handle, /channel/UC..., hoặc URL video.');
}

/**
 * Extract channel overview metadata (name, handle, avatar, subs, videoCount)
 * across both PageHeader and legacy C4TabbedHeader layouts.
 * @param {any} channel
 * @param {string} channelId
 */
function extractChannelOverview(channel, channelId) {
  const meta = channel?.metadata || {};
  let subs = 0;
  let videoCount = 0;
  let handle = '';

  // Legacy C4TabbedHeader
  if (channel?.header?.subscribers) {
    subs = parseCompactNumber(channel.header.subscribers.toString());
  }
  if (channel?.header?.videos_count) {
    videoCount = parseCompactNumber(channel.header.videos_count.toString());
  }

  // Modern PageHeader metadata_rows
  const metadataRows = channel?.header?.content?.metadata?.metadata_rows;
  if (Array.isArray(metadataRows)) {
    const subRegex = /(subscriber|người đăng ký|チャンネル登録者|구독자)/i;
    const videoRegex = /(video|動画|동영상)/i;

    for (const row of metadataRows) {
      const parts = row?.metadata_parts || [];
      for (const part of parts) {
        const text = part?.text?.toString?.().trim() || '';
        if (!text) continue;

        if (text.startsWith('@') && !handle) {
          handle = text;
        } else if (subRegex.test(text) && subs === 0) {
          subs = parseCompactNumber(text);
        } else if (videoRegex.test(text) && videoCount === 0) {
          videoCount = parseCompactNumber(text);
        }
      }
    }
  }

  if (!handle && meta.vanity_channel_url) {
    const handleMatch = meta.vanity_channel_url.match(/(@[^/?#]+)/);
    if (handleMatch) handle = handleMatch[1];
  }

  const avatarCandidates = [
    ...(Array.isArray(meta.avatar) ? meta.avatar : []),
    ...(Array.isArray(channel?.header?.content?.image?.avatar?.image)
      ? channel.header.content.image.avatar.image
      : []),
    ...(Array.isArray(channel?.header?.author?.thumbnails) ? channel.header.author.thumbnails : []),
  ].filter((t) => t && t.url);

  const avatar = avatarCandidates[0]?.url || '';
  const name =
    meta.title ||
    channel?.header?.content?.title?.text?.toString?.() ||
    channel?.header?.author?.name ||
    'Unknown Channel';

  return {
    id: meta.external_id || channelId,
    name,
    handle,
    url: meta.vanity_channel_url || meta.url_canonical || `https://www.youtube.com/channel/${channelId}`,
    avatar,
    description: meta.description || '',
    subs,
    videoCount,
  };
}

/**
 * Parse duration text like "1:18:15" or "5:04" into total seconds.
 * @param {string} durationText
 * @returns {number}
 */
function parseDurationToSeconds(durationText) {
  if (!durationText || typeof durationText !== 'string') return 0;
  const parts = durationText
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;

  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

/**
 * Extract videos from a modern LockupView or legacy Video/GridVideo node.
 * @param {any} container - Channel tab, continuation response, or parsed response with memo
 * @returns {Array<any>}
 */
function extractVideosFromPage(container) {
  const results = [];
  const memo =
    container?.memo ||
    container?.on_response_received_actions_memo ||
    container?.contents_memo;

  // 1. Modern YouTube LockupView items
  const lockups = memo?.get?.('LockupView') || [];
  for (const item of lockups) {
    const videoId = item?.content_id;
    if (!videoId || typeof videoId !== 'string') continue;

    const title = item?.metadata?.title?.toString?.() || 'Untitled';
    const metaRows = item?.metadata?.metadata?.metadata_rows || [];
    const flatParts = [];
    for (const row of metaRows) {
      for (const part of row?.metadata_parts || []) {
        const text = part?.text?.toString?.().trim();
        if (text) flatParts.push(text);
      }
    }

    // Usually flatParts is [viewsText, publishedText]
    const viewsText = flatParts[0] || '0';
    const published = flatParts[1] || 'N/A';

    // Extract duration badge from content_image overlays
    let durationText = '';
    const overlays = item?.content_image?.overlays || [];
    for (const overlay of overlays) {
      const badges = overlay?.badges || [];
      for (const badge of badges) {
        const txt = badge?.text?.toString?.().trim() || '';
        if (/^\d+:\d{2}(:\d{2})?$/.test(txt) || /^LIVE$/i.test(txt)) {
          durationText = txt;
          break;
        }
      }
      if (durationText) break;
    }

    const thumbs = item?.content_image?.image || [];
    const thumbnail =
      thumbs.find((t) => (t?.width || 0) >= 320)?.url ||
      thumbs[0]?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const durationSeconds = parseDurationToSeconds(durationText);
    results.push({
      id: videoId,
      title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      thumbnail,
      views: parseCompactNumber(viewsText),
      duration: /^LIVE$/i.test(durationText) ? 'LIVE' : formatDuration(durationText || durationSeconds),
      durationSeconds,
      published,
    });
  }

  // 2. Legacy Video / GridVideo items (fallback if LockupView isn't present)
  if (results.length === 0 && Array.isArray(container?.videos)) {
    for (const v of container.videos) {
      const videoId = v?.id || v?.video_id;
      if (!videoId) continue;

      const viewsText = v?.view_count?.toString?.() || v?.short_view_count?.toString?.() || '0';
      const durationSeconds = v?.duration?.seconds || parseDurationToSeconds(v?.duration?.text || '');
      const durationText = v?.duration?.text || formatDuration(durationSeconds);
      const thumbs = v?.thumbnails || [];
      const thumbnail =
        thumbs.find((t) => (t?.width || 0) >= 320)?.url ||
        thumbs[0]?.url ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      results.push({
        id: videoId,
        title: v?.title?.toString?.() || 'Untitled',
        url: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail,
        views: parseCompactNumber(viewsText),
        duration: formatDuration(durationText),
        durationSeconds,
        published: v?.published?.toString?.() || 'N/A',
      });
    }
  }

  return results;
}

/**
 * Find continuation endpoint in a parsed browse response / feed.
 * @param {any} container
 * @returns {any | null}
 */
function findContinuationEndpoint(container) {
  const memo =
    container?.memo ||
    container?.on_response_received_actions_memo ||
    container?.contents_memo;
  const contItems = memo?.get?.('ContinuationItem') || [];
  for (const item of contItems) {
    if (item?.endpoint?.payload?.token) {
      return item.endpoint;
    }
  }
  return null;
}

/**
 * GET /api/channel?url=...&limit=30&rpm=3&sort=latest&hl=en&gl=US
 */
router.get('/', async (req, res) => {
  const url = String(req.query.url || '').trim();
  const hl = String(req.query.hl || 'en').trim();
  const gl = String(req.query.gl || 'US').trim().toUpperCase();
  const sort = String(req.query.sort || 'latest').trim().toLowerCase() === 'popular' ? 'popular' : 'latest';

  const rawLimit = parseInt(req.query.limit, 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 60) : 30;

  const rawRpm = parseFloat(req.query.rpm);
  const rpm = Number.isFinite(rawRpm) && rawRpm >= 0 ? rawRpm : 3;

  if (!url) {
    return res.status(400).json({
      error: 'Missing required query parameter "url".',
    });
  }

  try {
    const yt = await getYoutubeClient(hl, gl);
    const channelId = await withRetry(() => resolveChannelId(yt, url), {
      retries: 1,
      label: 'channel:resolve',
    });
    const channel = await withRetry(() => yt.getChannel(channelId), {
      retries: 1,
      label: `channel:getChannel:${channelId}`,
    });
    const overview = extractChannelOverview(channel, channelId);

    // Navigate to Videos tab
    let videosPage = channel;
    if (channel.has_videos) {
      videosPage = await channel.getVideos();
    }

    // Apply "Popular" sort chip if requested
    if (sort === 'popular') {
      const chips = videosPage?.memo?.get?.('ChipView') || [];
      const popularChip =
        chips.find((c) => /(popular|phổ biến|人気|인기)/i.test(c?.text?.toString?.() || '')) ||
        chips[1];

      if (popularChip?.endpoint) {
        try {
          videosPage = await yt.call(popularChip.endpoint, { parse: true });
        } catch (chipErr) {
          console.warn(`[Channel] Popular chip call failed, falling back to Latest: ${chipErr.message}`);
        }
      } else if (typeof videosPage.applyFilter === 'function') {
        try {
          videosPage = await videosPage.applyFilter('Popular');
        } catch {
          // keep default latest
        }
      }
    }

    // Collect videos up to `limit` with continuation pagination
    const videoMap = new Map();
    const collectFromPage = (page) => {
      for (const video of extractVideosFromPage(page)) {
        if (!videoMap.has(video.id)) {
          videoMap.set(video.id, video);
          if (videoMap.size >= limit) break;
        }
      }
    };

    collectFromPage(videosPage);

    let currentPage = videosPage;
    let continuationStep = 0;
    while (videoMap.size < limit && continuationStep < 5) {
      continuationStep += 1;
      const contEndpoint = findContinuationEndpoint(currentPage);

      if (contEndpoint) {
        await jitterDelay(300, 900);
        try {
          currentPage = await withRetry(() => yt.call(contEndpoint, { parse: true }), {
            retries: 1,
            label: 'channel:continuation',
          });
          const beforeSize = videoMap.size;
          collectFromPage(currentPage);
          if (videoMap.size === beforeSize) break;
        } catch (contErr) {
          console.warn(`[Channel] Continuation fetch failed: ${contErr.message}`);
          break;
        }
      } else if (currentPage?.has_continuation && typeof currentPage.getContinuation === 'function') {
        await jitterDelay(300, 900);
        try {
          currentPage = await withRetry(() => currentPage.getContinuation(), {
            retries: 1,
            label: 'channel:getContinuation',
          });
          const beforeSize = videoMap.size;
          collectFromPage(currentPage);
          if (videoMap.size === beforeSize) break;
        } catch (contErr) {
          console.warn(`[Channel] getContinuation failed: ${contErr.message}`);
          break;
        }
      } else {
        break;
      }
    }

    const rawVideos = Array.from(videoMap.values()).slice(0, limit);
    const totalScannedViews = rawVideos.reduce((sum, v) => sum + (v.views || 0), 0);
    const avgViews = rawVideos.length > 0 ? Math.round(totalScannedViews / rawVideos.length) : 0;

    const videos = rawVideos.map((video) => {
      const channelOutlier = avgViews > 0 ? Number((video.views / avgViews).toFixed(2)) : 0;
      const estRevenue = Number(((video.views / 1000) * rpm).toFixed(2));
      return {
        ...video,
        channelOutlier,
        estRevenue,
      };
    });

    const outlierCount = videos.filter((v) => v.channelOutlier >= 2.0).length;

    return res.json({
      channel: {
        ...overview,
        avgViews,
        scannedVideos: videos.length,
        outlierCount,
      },
      sort,
      limit,
      rpm,
      total: videos.length,
      videos,
    });
  } catch (error) {
    console.error('[Channel] Error:', error);
    return res.status(500).json({
      error: error.message || 'Không thể phân tích kênh YouTube này.',
    });
  }
});

export default router;
