import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../data');
export const DB_PATH = path.join(DATA_DIR, 'tubeatlas.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS keyword_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    query TEXT NOT NULL,
    hl TEXT NOT NULL DEFAULT 'en',
    gl TEXT NOT NULL DEFAULT 'US',
    total_results INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_keyword_history_created
    ON keyword_history (created_at DESC);

  CREATE TABLE IF NOT EXISTS saved_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK(type IN ('video', 'channel', 'keyword')),
    item_id TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    channel_name TEXT NOT NULL DEFAULT '',
    views INTEGER NOT NULL DEFAULT 0,
    subs INTEGER NOT NULL DEFAULT 0,
    outlier_ratio REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(type, item_id)
  );

  CREATE INDEX IF NOT EXISTS idx_saved_items_type_created
    ON saved_items (type, created_at DESC);
`);

// --- Keyword History Helpers ---

const insertKeywordHistoryStmt = db.prepare(`
  INSERT INTO keyword_history (query, hl, gl, total_results)
  VALUES (@query, @hl, @gl, @total_results)
`);

const listKeywordHistoryStmt = db.prepare(`
  SELECT id, query, hl, gl, total_results, created_at
  FROM keyword_history
  ORDER BY id DESC
  LIMIT ?
`);

const deleteKeywordHistoryStmt = db.prepare(`
  DELETE FROM keyword_history WHERE id = ?
`);

export function recordKeywordSearch({ query, hl = 'en', gl = 'US', totalResults = 0 }) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return null;
  const info = insertKeywordHistoryStmt.run({
    query: cleanQuery,
    hl: String(hl || 'en'),
    gl: String(gl || 'US').toUpperCase(),
    total_results: Number(totalResults) || 0,
  });
  return Number(info.lastInsertRowid);
}

export function getKeywordHistory(limit = 20) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
  return listKeywordHistoryStmt.all(safeLimit);
}

export function deleteKeywordHistory(id) {
  const info = deleteKeywordHistoryStmt.run(Number(id));
  return info.changes > 0;
}

// --- Saved Items Helpers ---

const getSavedByIdStmt = db.prepare(`
  SELECT * FROM saved_items WHERE id = ?
`);

const getSavedByKeyStmt = db.prepare(`
  SELECT * FROM saved_items WHERE type = ? AND item_id = ?
`);

const insertSavedStmt = db.prepare(`
  INSERT INTO saved_items (
    type, item_id, title, url, channel_name, views, subs, outlier_ratio, note
  )
  VALUES (
    @type, @item_id, @title, @url, @channel_name, @views, @subs, @outlier_ratio, @note
  )
`);

const updateSavedMetricsStmt = db.prepare(`
  UPDATE saved_items
  SET
    title = @title,
    url = CASE WHEN @url != '' THEN @url ELSE url END,
    channel_name = CASE WHEN @channel_name != '' THEN @channel_name ELSE channel_name END,
    views = CASE WHEN @views > 0 THEN @views ELSE views END,
    subs = CASE WHEN @subs > 0 THEN @subs ELSE subs END,
    outlier_ratio = CASE WHEN @outlier_ratio > 0 THEN @outlier_ratio ELSE outlier_ratio END,
    note = CASE WHEN @note != '' THEN @note ELSE note END
  WHERE id = @id
`);

const updateSavedNoteStmt = db.prepare(`
  UPDATE saved_items SET note = ? WHERE id = ?
`);

const deleteSavedStmt = db.prepare(`
  DELETE FROM saved_items WHERE id = ?
`);

const countSavedByTypeStmt = db.prepare(`
  SELECT type, COUNT(*) AS count FROM saved_items GROUP BY type
`);

export function listSavedItems({ type = '', q = '' } = {}) {
  const conditions = [];
  const params = [];

  if (type && ['video', 'channel', 'keyword'].includes(type)) {
    conditions.push('type = ?');
    params.push(type);
  }

  const needle = String(q || '').trim();
  if (needle) {
    const like = `%${needle}%`;
    conditions.push(
      '(title LIKE ? OR channel_name LIKE ? OR note LIKE ? OR item_id LIKE ?)'
    );
    params.push(like, like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const items = db
    .prepare(`SELECT * FROM saved_items ${whereClause} ORDER BY created_at DESC, id DESC`)
    .all(...params);

  const rawCounts = countSavedByTypeStmt.all();
  const counts = { all: 0, video: 0, channel: 0, keyword: 0 };
  for (const row of rawCounts) {
    if (row.type in counts) {
      counts[row.type] = row.count;
    }
    counts.all += row.count;
  }

  return { items, counts };
}

export function upsertSavedItem(payload) {
  const normalized = {
    type: String(payload.type || '').toLowerCase().trim(),
    item_id: String(payload.item_id || '').trim(),
    title: String(payload.title || '').trim(),
    url: String(payload.url || '').trim(),
    channel_name: String(payload.channel_name || '').trim(),
    views: Math.max(0, Math.round(Number(payload.views) || 0)),
    subs: Math.max(0, Math.round(Number(payload.subs) || 0)),
    outlier_ratio: Number.isFinite(Number(payload.outlier_ratio))
      ? Number(Number(payload.outlier_ratio).toFixed(2))
      : 0,
    note: String(payload.note || '').trim(),
  };

  const existing = getSavedByKeyStmt.get(normalized.type, normalized.item_id);
  if (existing) {
    updateSavedMetricsStmt.run({
      id: existing.id,
      title: normalized.title || existing.title,
      url: normalized.url,
      channel_name: normalized.channel_name,
      views: normalized.views,
      subs: normalized.subs,
      outlier_ratio: normalized.outlier_ratio,
      note: normalized.note,
    });
    return { item: getSavedByIdStmt.get(existing.id), alreadyExists: true };
  }

  const info = insertSavedStmt.run(normalized);
  return { item: getSavedByIdStmt.get(Number(info.lastInsertRowid)), alreadyExists: false };
}

export function updateSavedItemNote(id, note) {
  const existing = getSavedByIdStmt.get(Number(id));
  if (!existing) return null;
  updateSavedNoteStmt.run(String(note ?? ''), Number(id));
  return getSavedByIdStmt.get(Number(id));
}

export function deleteSavedItem(id) {
  const info = deleteSavedStmt.run(Number(id));
  return info.changes > 0;
}

export default db;
