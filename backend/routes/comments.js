import { Router } from 'express';
import { getYoutubeClient } from '../utils/youtubeClient.js';
import { extractVideoId, jitterDelay, parseCompactNumber, withRetry } from '../utils/helpers.js';

const router = Router();

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 300;

const QUESTION_PATTERNS = [
  { label: '?', regex: /[?？]/ },
  // English question / pain-point triggers
  { label: 'how', regex: /\bhow\b/i },
  { label: 'what', regex: /\bwhat\b/i },
  { label: 'why', regex: /\bwhy\b/i },
  { label: 'where', regex: /\bwhere\b/i },
  { label: 'can anyone', regex: /\bcan\s+anyone\b/i },
  { label: 'tutorial', regex: /\btutorial\b/i },
  // Vietnamese question / pain-point triggers
  { label: 'làm sao', regex: /(?:^|[^\p{L}\p{N}])làm\s+sao(?=$|[^\p{L}\p{N}])/iu },
  { label: 'cách nào', regex: /(?:^|[^\p{L}\p{N}])cách\s+nào(?=$|[^\p{L}\p{N}])/iu },
  { label: 'ở đâu', regex: /(?:^|[^\p{L}\p{N}])ở\s+đâu(?=$|[^\p{L}\p{N}])/iu },
  { label: 'bao nhiêu', regex: /(?:^|[^\p{L}\p{N}])bao\s+nhiêu(?=$|[^\p{L}\p{N}])/iu },
  { label: 'cho hỏi', regex: /(?:^|[^\p{L}\p{N}])cho\s+hỏi(?=$|[^\p{L}\p{N}])/iu },
];

/**
 * Smartly detect whether a comment contains a question or user pain point.
 * @param {string} text
 * @returns {{ isQuestion: boolean, matchedTriggers: string[] }}
 */
function analyzeQuestionSignals(text) {
  const content = String(text || '').trim();
  if (!content) {
    return { isQuestion: false, matchedTriggers: [] };
  }

  const matchedTriggers = [];
  for (const rule of QUESTION_PATTERNS) {
    if (rule.regex.test(content)) {
      matchedTriggers.push(rule.label);
    }
  }

  return {
    isQuestion: matchedTriggers.length > 0,
    matchedTriggers,
  };
}

/**
 * Pick a clean thumbnail URL from youtubei.js thumbnails array.
 * @param {Array<{ url?: string, width?: number }>} thumbnails
 * @param {string} fallback
 * @returns {string}
 */
function pickThumbnail(thumbnails, fallback = '') {
  if (Array.isArray(thumbnails) && thumbnails.length > 0) {
    const sorted = [...thumbnails]
      .filter((t) => t && t.url)
      .sort((a, b) => (b.width || 0) - (a.width || 0));
    const preferred = sorted.find((t) => (t.width || 0) <= 640 && (t.width || 0) >= 160);
    if (preferred?.url) return preferred.url;
    if (sorted[0]?.url) return sorted[0].url;
  }
  return fallback;
}

/**
 * Normalize a single youtubei.js CommentThread into a clean comment payload.
 * @param {any} thread
 * @returns {Record<string, any> | null}
 */
function normalizeCommentThread(thread) {
  const comment = thread?.comment;
  if (!comment) return null;

  const text = comment.content?.toString?.().trim() || '';
  if (!text) return null;

  const { isQuestion, matchedTriggers } = analyzeQuestionSignals(text);
  const likesText = comment.like_count?.toString?.().trim() || '0';
  const replyText = comment.reply_count?.toString?.().trim() || '0';

  return {
    id: comment.comment_id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    author: comment.author?.name?.toString?.().trim() || 'Anonymous',
    authorChannelId: comment.author?.id || '',
    authorThumbnail: pickThumbnail(comment.author?.thumbnails, ''),
    authorIsChannelOwner: Boolean(comment.author_is_channel_owner),
    text,
    published: comment.published_time?.toString?.().trim() || '',
    likes: parseCompactNumber(likesText),
    likesText,
    replyCount: parseCompactNumber(replyText),
    isPinned: Boolean(comment.is_pinned),
    isHearted: Boolean(comment.is_hearted),
    isQuestion,
    matchedTriggers,
  };
}

/**
 * GET /api/comments?url=...&limit=100&sort=TOP_COMMENTS&hl=en&gl=US
 */
router.get('/', async (req, res) => {
  try {
    const rawUrl = String(req.query.url || req.query.videoId || '').trim();
    if (!rawUrl) {
      return res.status(400).json({
        error: 'Vui lòng cung cấp URL hoặc Video ID YouTube trong tham số "url".',
      });
    }

    const videoId = extractVideoId(rawUrl);
    if (!videoId) {
      return res.status(400).json({
        error: 'URL hoặc Video ID YouTube không hợp lệ.',
      });
    }

    const parsedLimit = parseInt(String(req.query.limit || DEFAULT_LIMIT), 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.max(1, Math.min(parsedLimit, MAX_LIMIT))
      : DEFAULT_LIMIT;

    const rawSort = String(req.query.sort || 'TOP_COMMENTS').toUpperCase();
    const sortBy = rawSort === 'NEWEST_FIRST' ? 'NEWEST_FIRST' : 'TOP_COMMENTS';

    const hl = String(req.query.hl || 'en').trim() || 'en';
    const gl = String(req.query.gl || 'US').trim() || 'US';

    const yt = await getYoutubeClient(hl, gl);

    // Fetch basic video metadata in parallel (non-fatal if it fails)
    const videoMetaPromise = yt
      .getBasicInfo(videoId)
      .then((info) => {
        const basic = info?.basic_info || {};
        return {
          id: videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title: basic.title || `Video ${videoId}`,
          author: basic.author || basic.channel?.name || 'Unknown Channel',
          viewCount: Number(basic.view_count) || 0,
          thumbnail: pickThumbnail(
            basic.thumbnail,
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
          ),
        };
      })
      .catch(() => ({
        id: videoId,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        title: `Video ${videoId}`,
        author: 'Unknown Channel',
        viewCount: 0,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      }));

    let commentsPage;
    try {
      commentsPage = await withRetry(() => yt.getComments(videoId, sortBy), {
        retries: 1,
        label: `comments:${videoId}`,
      });
    } catch (err) {
      const msg = err?.message || '';
      if (/disabled|turned off|did not have any content/i.test(msg)) {
        return res.status(422).json({
          error: 'Video này đã tắt bình luận hoặc không có bình luận nào để quét.',
        });
      }
      throw err;
    }

    const videoMeta = await videoMetaPromise;
    const totalCommentsText =
      commentsPage?.header?.count?.toString?.().trim() ||
      commentsPage?.header?.comments_count?.toString?.().trim() ||
      '';

    const collected = [];
    const seenIds = new Set();

    const collectBatch = (page) => {
      const threads = Array.isArray(page?.contents) ? page.contents : [];
      for (const thread of threads) {
        if (collected.length >= limit) break;
        const normalized = normalizeCommentThread(thread);
        if (!normalized) continue;
        if (seenIds.has(normalized.id)) continue;
        seenIds.add(normalized.id);
        collected.push(normalized);
      }
    };

    collectBatch(commentsPage);

    const maxContinuationPages = Math.ceil(limit / 15) + 5;
    let pageCount = 0;

    while (
      collected.length < limit &&
      commentsPage?.has_continuation &&
      pageCount < maxContinuationPages
    ) {
      pageCount += 1;
      await jitterDelay(300, 900);
      try {
        const beforeCount = collected.length;
        commentsPage = await withRetry(() => commentsPage.getContinuation(), {
          retries: 1,
          label: `comments-cont:${videoId}`,
        });
        collectBatch(commentsPage);
        if (collected.length === beforeCount) {
          break;
        }
      } catch (contErr) {
        console.warn(`[Comments API] Continuation stopped early for ${videoId}: ${contErr.message}`);
        break;
      }
    }

    const questionsCount = collected.filter((c) => c.isQuestion).length;
    const totalLikes = collected.reduce((sum, c) => sum + (c.likes || 0), 0);
    const questionRatio =
      collected.length > 0 ? Number(((questionsCount / collected.length) * 100).toFixed(1)) : 0;

    return res.json({
      video: {
        ...videoMeta,
        totalCommentsText,
      },
      sort: sortBy,
      limit,
      summary: {
        scanned: collected.length,
        questionsCount,
        questionRatio,
        totalLikes,
      },
      comments: collected,
    });
  } catch (error) {
    console.error('[Comments API] Error:', error);
    return res.status(500).json({
      error: 'Không thể quét bình luận của video này.',
      details: error?.message || 'Unknown error',
    });
  }
});

export default router;
