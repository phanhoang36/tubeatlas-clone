import { Router } from 'express';
import {
  deleteSavedItem,
  listSavedItems,
  updateSavedItemNote,
  upsertSavedItem,
} from '../utils/db.js';

const router = Router();

const VALID_TYPES = new Set(['video', 'channel', 'keyword']);

/**
 * GET /api/saved?type=video|channel|keyword&q=...
 */
router.get('/', (req, res) => {
  try {
    const type = String(req.query.type || '').trim().toLowerCase();
    const q = String(req.query.q || '').trim();

    if (type && type !== 'all' && !VALID_TYPES.has(type)) {
      return res.status(400).json({
        error: 'Tham số "type" không hợp lệ. Chỉ chấp nhận: video, channel, keyword.',
      });
    }

    const { items, counts } = listSavedItems({
      type: type === 'all' ? '' : type,
      q,
    });

    return res.json({
      total: items.length,
      counts,
      items,
    });
  } catch (error) {
    console.error('[Saved API] GET error:', error);
    return res.status(500).json({
      error: 'Không thể tải danh sách mục đã lưu.',
      details: error.message,
    });
  }
});

/**
 * POST /api/saved
 * Body: { type, item_id, title, url?, channel_name?, views?, subs?, outlier_ratio?, note? }
 */
router.post('/', (req, res) => {
  try {
    const body = req.body || {};
    const type = String(body.type || '').trim().toLowerCase();
    const title = String(body.title || '').trim();
    const itemId = String(body.item_id || title).trim();

    if (!VALID_TYPES.has(type)) {
      return res.status(400).json({
        error: 'Trường "type" bắt buộc phải là video, channel hoặc keyword.',
      });
    }

    if (!title || !itemId) {
      return res.status(400).json({
        error: 'Thiếu trường "title" hoặc "item_id".',
      });
    }

    const { item, alreadyExists } = upsertSavedItem({
      type,
      item_id: itemId,
      title,
      url: body.url || '',
      channel_name: body.channel_name || '',
      views: body.views ?? 0,
      subs: body.subs ?? 0,
      outlier_ratio: body.outlier_ratio ?? 0,
      note: body.note || '',
    });

    return res.status(alreadyExists ? 200 : 201).json({
      item,
      alreadyExists,
    });
  } catch (error) {
    console.error('[Saved API] POST error:', error);
    return res.status(500).json({
      error: 'Không thể lưu mục này vào cơ sở dữ liệu.',
      details: error.message,
    });
  }
});

/**
 * PATCH /api/saved/:id
 * Body: { note: string }
 */
router.patch('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID không hợp lệ.' });
    }

    const note = req.body?.note;
    if (note === undefined) {
      return res.status(400).json({ error: 'Thiếu trường "note" để cập nhật.' });
    }

    const updated = updateSavedItemNote(id, note);
    if (!updated) {
      return res.status(404).json({ error: 'Không tìm thấy mục đã lưu này.' });
    }

    return res.json({ item: updated });
  } catch (error) {
    console.error('[Saved API] PATCH error:', error);
    return res.status(500).json({
      error: 'Không thể cập nhật ghi chú.',
      details: error.message,
    });
  }
});

/**
 * DELETE /api/saved/:id
 */
router.delete('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID không hợp lệ.' });
    }

    const deleted = deleteSavedItem(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Không tìm thấy mục đã lưu cần xóa.' });
    }

    return res.json({ deleted: true, id });
  } catch (error) {
    console.error('[Saved API] DELETE error:', error);
    return res.status(500).json({
      error: 'Không thể xóa mục đã lưu.',
      details: error.message,
    });
  }
});

export default router;
