import { Router } from 'express';
import { getYoutubeClient } from '../utils/youtubeClient.js';
import { parseCompactNumber, formatDuration } from '../utils/helpers.js';

const router = Router();

const SUPPORTED_COUNTRIES = new Set(['US', 'JP', 'VN', 'GB', 'KR']);
const SUPPORTED_CATEGORIES = new Set(['now', 'music', 'gaming', 'movies']);
const GAMING_HUB_CHANNEL_ID = 'UCOpNcN46UbXVtpKMrmU4Abg';

const LOCALIZED_TREND_QUERIES = {
  now: {
    US: ['trending now', 'viral video'],
    GB: ['trending uk', 'viral video uk'],
    VN: ['thịnh hành việt nam', 'xu hướng youtube'],
    JP: ['急上昇 日本', '話題の動画'],
    KR: ['인기 급상승 동영상', '화제의 영상'],
  },
  music: {
    US: ['official music video', 'new music video'],
    GB: ['official music video uk', 'new music video'],
    VN: ['mv chính thức mới nhất', 'nhạc trẻ mới nhất'],
    JP: ['公式MV 新曲', 'ミュージックビデオ'],
    KR: ['official mv kpop', '신곡 뮤직비디오'],
  },
  gaming: {
    US: ['gaming highlights', 'new game gameplay'],
    GB: ['gaming highlights uk', 'new game gameplay'],
    VN: ['game hot nhất', 'gameplay việt nam'],
    JP: ['ゲーム実況 人気', '新作ゲーム'],
    KR: ['인기 게임 영상', '신작 게임'],
  },
  movies: {
    US: ['official movie trailer', 'new movie trailer'],
    GB: ['official movie trailer', 'new film trailer'],
    VN: ['trailer phim chiếu rạp', 'phim mới trailer'],
    JP: ['映画 予告編 公式', '新作映画 予告'],
    KR: ['영화 공식 예고편', '신작 영화 예고편'],
  },
};

/**
 * Parse duration text ("12:34" or "1:02:03") to seconds.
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
 * Normalize a standard youtubei.js Search Video node.
 * @param {any} v
 * @param {string} category
 */
function normalizeSearchVideo(v, category) {
  const videoId = v?.id || v?.video_id;
  if (!videoId) return null;

  const viewsText = v?.view_count?.toString?.() || v?.short_view_count?.toString?.() || '0';
  const durationSeconds = v?.duration?.seconds || parseDurationToSeconds(v?.duration?.text || '');
  const durationText = v?.is_live
    ? 'LIVE'
    : formatDuration(v?.duration?.text || durationSeconds);

  const thumbs = v?.thumbnails || [];
  const thumbnail =
    thumbs.find((t) => (t?.width || 0) >= 320)?.url ||
    thumbs[0]?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    id: videoId,
    title: v?.title?.toString?.() || 'Untitled',
    url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnail,
    channelName: v?.author?.name || 'Unknown Channel',
    channelId: v?.author?.id || '',
    views: parseCompactNumber(viewsText),
    duration: durationText,
    durationSeconds,
    published: v?.published?.toString?.() || 'N/A',
    category,
  };
}

/**
 * Normalize a VideoCard node from YouTube's Gaming Hub channel.
 * @param {any} card
 * @param {string} category
 */
function normalizeVideoCard(card, category) {
  const videoId = card?.video_id || card?.id;
  if (!videoId) return null;

  const viewsText =
    card?.short_view_count?.toString?.() ||
    card?.views?.toString?.() ||
    card?.metadata_text?.toString?.() ||
    '0';
  const durationText = card?.length_text?.toString?.() || card?.duration?.text || '';
  const durationSeconds = parseDurationToSeconds(durationText);

  const thumbs = card?.thumbnails || [];
  const thumbnail =
    thumbs.find((t) => (t?.width || 0) >= 320)?.url ||
    thumbs[0]?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    id: videoId,
    title: card?.title?.toString?.() || 'Untitled',
    url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnail,
    channelName: card?.author?.name || card?.byline_text?.toString?.() || 'Unknown Channel',
    channelId: card?.author?.id || '',
    views: parseCompactNumber(viewsText),
    duration: formatDuration(durationText || durationSeconds),
    durationSeconds,
    published: card?.published?.toString?.() || 'N/A',
    category,
  };
}

/**
 * Fetch trending videos via YouTube's native getTrending() if still active for the region.
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} category
 */
async function tryNativeTrending(yt, category) {
  try {
    let feed = await yt.getTrending();
    if (category !== 'now' && Array.isArray(feed.tabs)) {
      const targetTab = feed.tabs.find((t) => t.toLowerCase().includes(category));
      if (targetTab) {
        feed = await feed.getTabByName(targetTab);
      }
    }
    const items = [];
    for (const v of feed.videos || []) {
      const normalized = normalizeSearchVideo(v, category);
      if (normalized) items.push(normalized);
    }
    return items;
  } catch {
    // YouTube retired FEtrending (returns 400) in most regions; fallback to live Explore/Topic feeds
    return [];
  }
}

/**
 * Fetch trending music videos via YouTube Music Explore charts + region-aware music search.
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} gl
 */
async function fetchMusicTrends(yt, gl) {
  const videoMap = new Map();

  // 1. Live YouTube Music Explore ("Trending" & "New music videos")
  try {
    const explore = await yt.music.getExplore();
    const chartIds = [];
    for (const sec of explore?.sections || []) {
      const secTitle = sec?.header?.title?.toString?.() || '';
      if (/(trending|new music|thịnh hành|急上昇|인기|mới)/i.test(secTitle)) {
        for (const item of sec.contents || []) {
          const id = item?.id || item?.video_id;
          if (id && !chartIds.includes(id)) {
            chartIds.push(id);
          }
          if (chartIds.length >= 12) break;
        }
      }
      if (chartIds.length >= 12) break;
    }

    // Fetch exact metadata (views, duration, published, channel) in small parallel chunks
    const CHUNK = 4;
    for (let i = 0; i < chartIds.length; i += CHUNK) {
      const batch = chartIds.slice(i, i + CHUNK);
      const infos = await Promise.all(
        batch.map((id) => yt.getBasicInfo(id).catch(() => null))
      );
      for (let j = 0; j < batch.length; j += 1) {
        const videoId = batch[j];
        const info = infos[j];
        const basic = info?.basic_info;
        if (!basic) continue;

        const durationSeconds = typeof basic.duration === 'number' ? basic.duration : 0;
        const thumbs = basic.thumbnail || [];
        const thumbnail =
          thumbs.find((t) => (t?.width || 0) >= 320)?.url ||
          thumbs[0]?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        const publishDate =
          info?.microformat?.publish_date ||
          info?.microformat?.upload_date ||
          'Recent';

        videoMap.set(videoId, {
          id: videoId,
          title: basic.title || 'Untitled',
          url: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnail,
          channelName: basic.author || 'Unknown Artist',
          channelId: basic.channel_id || '',
          views: typeof basic.view_count === 'number' ? basic.view_count : parseCompactNumber(basic.view_count),
          duration: basic.is_live ? 'LIVE' : formatDuration(durationSeconds),
          durationSeconds,
          published: String(publishDate),
          category: 'music',
        });
      }
    }
  } catch (err) {
    console.warn(`[Trends] Music Explore fetch failed: ${err.message}`);
  }

  // 2. Supplement with localized top-viewed weekly music videos
  if (videoMap.size < 20) {
    const queries = LOCALIZED_TREND_QUERIES.music[gl] || LOCALIZED_TREND_QUERIES.music.US;
    for (const q of queries) {
      try {
        const search = await yt.search(q, {
          type: 'video',
          upload_date: 'week',
          sort_by: 'view_count',
        });
        for (const v of search.videos || []) {
          const item = normalizeSearchVideo(v, 'music');
          if (item && !videoMap.has(item.id)) {
            videoMap.set(item.id, item);
          }
          if (videoMap.size >= 25) break;
        }
      } catch (err) {
        console.warn(`[Trends] Music search fallback failed: ${err.message}`);
      }
      if (videoMap.size >= 25) break;
    }
  }

  return Array.from(videoMap.values());
}

/**
 * Fetch trending gaming videos from YouTube Gaming Hub + region-aware weekly top gaming search.
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} gl
 */
async function fetchGamingTrends(yt, gl) {
  const videoMap = new Map();

  // 1. Live YouTube Gaming Hub topic channel
  try {
    const gamingChannel = await yt.getChannel(GAMING_HUB_CHANNEL_ID);
    const cards = gamingChannel?.memo?.get?.('VideoCard') || [];
    for (const card of cards) {
      const item = normalizeVideoCard(card, 'gaming');
      if (item && !videoMap.has(item.id)) {
        videoMap.set(item.id, item);
      }
    }
  } catch (err) {
    console.warn(`[Trends] Gaming hub fetch failed: ${err.message}`);
  }

  // 2. Supplement with localized weekly top-viewed gaming videos
  const queries = LOCALIZED_TREND_QUERIES.gaming[gl] || LOCALIZED_TREND_QUERIES.gaming.US;
  for (const q of queries) {
    if (videoMap.size >= 25) break;
    try {
      const search = await yt.search(q, {
        type: 'video',
        upload_date: 'week',
        sort_by: 'view_count',
      });
      for (const v of search.videos || []) {
        const item = normalizeSearchVideo(v, 'gaming');
        if (item && !videoMap.has(item.id)) {
          videoMap.set(item.id, item);
        }
        if (videoMap.size >= 25) break;
      }
    } catch (err) {
      console.warn(`[Trends] Gaming search fallback failed: ${err.message}`);
    }
  }

  return Array.from(videoMap.values());
}

/**
 * Fetch trending movies/trailers videos for a region.
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} gl
 */
async function fetchMoviesTrends(yt, gl) {
  const videoMap = new Map();
  const queries = LOCALIZED_TREND_QUERIES.movies[gl] || LOCALIZED_TREND_QUERIES.movies.US;

  for (const q of queries) {
    try {
      const search = await yt.search(q, {
        type: 'video',
        upload_date: 'month',
        sort_by: 'view_count',
      });
      for (const v of search.videos || []) {
        const item = normalizeSearchVideo(v, 'movies');
        if (item && !videoMap.has(item.id)) {
          videoMap.set(item.id, item);
        }
        if (videoMap.size >= 25) break;
      }
    } catch (err) {
      console.warn(`[Trends] Movies search failed: ${err.message}`);
    }
    if (videoMap.size >= 25) break;
  }

  return Array.from(videoMap.values());
}

/**
 * Fetch overall "Now" trending videos combining YouTube's live topic/chart sources
 * and region-localized weekly top-viewed videos.
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} gl
 */
async function fetchNowTrends(yt, gl) {
  const videoMap = new Map();

  // Run localized trending search + Gaming Hub + Music Explore in parallel
  const queries = LOCALIZED_TREND_QUERIES.now[gl] || LOCALIZED_TREND_QUERIES.now.US;

  const [searchResults, gamingChannel, musicTrends] = await Promise.all([
    Promise.all(
      queries.map((q) =>
        yt
          .search(q, { type: 'video', upload_date: 'week', sort_by: 'view_count' })
          .catch(() => null)
      )
    ),
    yt.getChannel(GAMING_HUB_CHANNEL_ID).catch(() => null),
    fetchMusicTrends(yt, gl).catch(() => []),
  ]);

  // Add top search trending videos
  for (const res of searchResults) {
    for (const v of res?.videos || []) {
      const item = normalizeSearchVideo(v, 'now');
      if (item && item.views > 0 && !videoMap.has(item.id)) {
        videoMap.set(item.id, item);
      }
    }
  }

  // Mix in top Music trends (up to 8)
  for (const m of musicTrends.slice(0, 8)) {
    if (!videoMap.has(m.id)) {
      videoMap.set(m.id, { ...m, category: 'now' });
    }
  }

  // Mix in top Gaming Hub videos (up to 6)
  const gamingCards = gamingChannel?.memo?.get?.('VideoCard') || [];
  let addedGaming = 0;
  for (const card of gamingCards) {
    const item = normalizeVideoCard(card, 'now');
    if (item && item.views > 0 && !videoMap.has(item.id)) {
      videoMap.set(item.id, item);
      addedGaming += 1;
      if (addedGaming >= 6) break;
    }
  }

  // Sort combined "now" feed by views descending and cap at 30
  return Array.from(videoMap.values())
    .sort((a, b) => (b.views || 0) - (a.views || 0))
    .slice(0, 30);
}

/**
 * GET /api/trends?gl=US&hl=en&category=now
 */
router.get('/', async (req, res) => {
  const rawGl = String(req.query.gl || 'US').trim().toUpperCase();
  const gl = SUPPORTED_COUNTRIES.has(rawGl) ? rawGl : 'US';

  const hl = String(req.query.hl || 'en').trim().toLowerCase();

  const rawCategory = String(req.query.category || 'now').trim().toLowerCase();
  const category = SUPPORTED_CATEGORIES.has(rawCategory) ? rawCategory : 'now';

  try {
    const yt = await getYoutubeClient(hl, gl);

    // 1. Try YouTube's native trending feed first
    let videos = await tryNativeTrending(yt, category);
    let source = 'youtube_trending';

    // 2. Fallback to live region-localized YouTube Explore/Charts/Search feeds
    if (videos.length === 0) {
      source = 'youtube_explore_charts';
      if (category === 'music') {
        videos = await fetchMusicTrends(yt, gl);
      } else if (category === 'gaming') {
        videos = await fetchGamingTrends(yt, gl);
      } else if (category === 'movies') {
        videos = await fetchMoviesTrends(yt, gl);
      } else {
        videos = await fetchNowTrends(yt, gl);
      }
    }

    // Assign trend rank (1-indexed)
    const rankedVideos = videos.slice(0, 30).map((video, index) => ({
      rank: index + 1,
      ...video,
    }));

    return res.json({
      gl,
      hl,
      category,
      source,
      total: rankedVideos.length,
      videos: rankedVideos,
    });
  } catch (error) {
    console.error('[Trends] Error:', error);
    return res.status(500).json({
      error: 'Không thể tải danh sách video thịnh hành.',
      details: error.message,
    });
  }
});

export default router;
