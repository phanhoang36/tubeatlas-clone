import { Router } from 'express';
import { proxyAxios } from '../utils/proxy.js';
import { jitterDelay, withRetry } from '../utils/helpers.js';
import {
  deleteKeywordHistory,
  getKeywordHistory,
  recordKeywordSearch,
} from '../utils/db.js';

const router = Router();

const SUGGEST_URL = 'https://suggestqueries.google.com/complete/search';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('');
const BATCH_SIZE = 5;

/**
 * Fetch YouTube autocomplete suggestions for a single query.
 * @param {string} query
 * @param {string} source
 * @param {string} hl
 * @param {string} gl
 * @returns {Promise<Array<{ keyword: string, source: string, rank: number }>>}
 */
async function fetchSuggestBatchItem(query, source, hl, gl) {
  try {
    const response = await withRetry(
      () =>
        proxyAxios.get(SUGGEST_URL, {
          params: {
            client: 'firefox',
            ds: 'yt',
            q: query,
            hl,
            gl,
          },
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'application/json, text/plain, */*',
          },
          timeout: 10000,
        }),
      { retries: 1, label: `suggest:${query}` }
    );

    let payload = response.data;
    if (typeof payload === 'string') {
      payload = JSON.parse(payload);
    }

    const suggestions = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
    return suggestions
      .filter((item) => typeof item === 'string' && item.trim().length > 0)
      .map((item, idx) => ({
        keyword: item.trim(),
        source,
        rank: idx + 1,
      }));
  } catch (error) {
    console.warn(`[Keywords] Failed fetching "${query}": ${error.message}`);
    return [];
  }
}

/**
 * GET /api/keywords/history?limit=20
 */
router.get('/history', (req, res) => {
  try {
    const limit = Number(req.query.limit) || 20;
    const history = getKeywordHistory(limit);
    return res.json({ total: history.length, history });
  } catch (error) {
    console.error('[Keywords] History GET error:', error);
    return res.status(500).json({ error: 'Không thể tải lịch sử tìm kiếm từ khóa.' });
  }
});

/**
 * DELETE /api/keywords/history/:id
 */
router.delete('/history/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID lịch sử không hợp lệ.' });
    }
    const deleted = deleteKeywordHistory(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Không tìm thấy mục lịch sử.' });
    }
    return res.json({ deleted: true, id });
  } catch (error) {
    console.error('[Keywords] History DELETE error:', error);
    return res.status(500).json({ error: 'Không thể xóa mục lịch sử.' });
  }
});

/**
 * GET /api/keywords?q=...&hl=en&gl=US
 */
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const hl = String(req.query.hl || 'en').trim();
  const gl = String(req.query.gl || 'US').trim().toUpperCase();

  if (!q) {
    return res.status(400).json({
      error: 'Missing required query parameter "q".',
    });
  }

  try {
    const tasks = [
      { query: q, source: 'base' },
      ...ALPHABET.map((letter) => ({
        query: `${q} ${letter}`,
        source: `+${letter}`,
      })),
    ];

    const seen = new Set();
    const keywords = [];

    for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
      const batch = tasks.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map((task) => fetchSuggestBatchItem(task.query, task.source, hl, gl))
      );

      for (const list of batchResults) {
        for (const item of list) {
          const dedupeKey = item.keyword.toLowerCase();
          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            keywords.push({
              keyword: item.keyword,
              source: item.source,
              rank: item.rank,
              wordCount: item.keyword.split(/\s+/).filter(Boolean).length,
            });
          }
        }
      }

      if (i + BATCH_SIZE < tasks.length) {
        await jitterDelay(300, 900);
      }
    }

    // Persist keyword search to SQLite history
    try {
      recordKeywordSearch({ query: q, hl, gl, totalResults: keywords.length });
    } catch (dbErr) {
      console.warn('[Keywords] Failed saving search history:', dbErr.message);
    }

    return res.json({
      query: q,
      hl,
      gl,
      total: keywords.length,
      keywords,
    });
  } catch (error) {
    console.error('[Keywords] Unexpected error:', error);
    return res.status(500).json({
      error: 'Failed to fetch YouTube keyword suggestions.',
      details: error.message,
    });
  }
});

export default router;
