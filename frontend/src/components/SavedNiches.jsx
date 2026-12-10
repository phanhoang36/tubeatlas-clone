import { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  ExternalLink,
  Eye,
  Flame,
  KeyRound,
  Loader2,
  PlaySquare,
  RefreshCw,
  Save,
  Search,
  StickyNote,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { exportToCsv } from '../utils/csv.js';
import { formatCompact, formatNumber } from '../utils/format.js';

const TYPE_META = {
  video: {
    label: 'Video',
    icon: PlaySquare,
    badgeClass: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
  },
  channel: {
    label: 'Kênh',
    icon: Tv,
    badgeClass: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
  },
  keyword: {
    label: 'Từ khóa',
    icon: KeyRound,
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
};

export default function SavedNiches({
  items = [],
  loading = false,
  onRefresh,
  onUpdateNote,
  onDeleteItem,
  onAnalyzeKeyword,
}) {
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftNotes, setDraftNotes] = useState({});
  const [savingNoteId, setSavingNoteId] = useState(null);
  const [savedNoteId, setSavedNoteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const counts = useMemo(() => {
    const res = { all: items.length, video: 0, channel: 0, keyword: 0 };
    for (const item of items) {
      if (item.type in res) res[item.type] += 1;
    }
    return res;
  }, [items]);

  const filteredItems = useMemo(() => {
    let list = [...items];

    if (typeFilter !== 'all') {
      list = list.filter((item) => item.type === typeFilter);
    }

    const needle = searchQuery.trim().toLowerCase();
    if (needle) {
      list = list.filter(
        (item) =>
          (item.title || '').toLowerCase().includes(needle) ||
          (item.channel_name || '').toLowerCase().includes(needle) ||
          (item.note || '').toLowerCase().includes(needle) ||
          (item.item_id || '').toLowerCase().includes(needle)
      );
    }

    return list;
  }, [items, typeFilter, searchQuery]);

  const getNoteValue = (item) =>
    item.id in draftNotes ? draftNotes[item.id] : item.note || '';

  const isNoteDirty = (item) =>
    item.id in draftNotes && draftNotes[item.id] !== (item.note || '');

  const handleSaveNote = async (item) => {
    const nextNote = getNoteValue(item);
    setSavingNoteId(item.id);
    try {
      const ok = await onUpdateNote?.(item.id, nextNote);
      if (ok) {
        setDraftNotes((prev) => {
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
        setSavedNoteId(item.id);
        setTimeout(() => {
          setSavedNoteId((prev) => (prev === item.id ? null : prev));
        }, 1600);
      }
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await onDeleteItem?.(id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    if (filteredItems.length === 0) return;
    const columns = [
      { key: 'id', label: 'ID' },
      { key: 'type', label: 'Type' },
      { key: 'item_id', label: 'Item ID' },
      { key: 'title', label: 'Title' },
      { key: 'url', label: 'URL' },
      { key: 'channel_name', label: 'Channel / Meta' },
      { key: 'views', label: 'Views' },
      { key: 'subs', label: 'Subscribers' },
      { key: 'outlier_ratio', label: 'Outlier Ratio' },
      { key: 'note', label: 'Note' },
      { key: 'created_at', label: 'Saved At (UTC)' },
    ];
    const suffix = typeFilter === 'all' ? 'all' : typeFilter;
    exportToCsv(columns, filteredItems, `tubeatlas-saved-niches-${suffix}.csv`);
  };

  return (
    <section className="space-y-6">
      {/* Header & KPI Bar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl shadow-black/20 backdrop-blur-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Bookmark className="h-5 w-5 text-amber-400" />
              Đã lưu (Saved Niches) — SQLite Local Database
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Lưu trữ vĩnh viễn các Video đột biến, Kênh đối thủ và Từ khóa tiềm năng trong{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                backend/data/tubeatlas.db
              </code>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredItems.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Xuất CSV ({filteredItems.length})
            </button>
          </div>
        </div>

        {/* Filter Pills & Search */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-800/80 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: 'Tất cả', count: counts.all },
              { id: 'video', label: 'Video', count: counts.video },
              { id: 'channel', label: 'Kênh', count: counts.channel },
              { id: 'keyword', label: 'Từ khóa', count: counts.keyword },
            ].map((tab) => {
              const active = typeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'border-indigo-500/60 bg-indigo-600/25 text-indigo-100'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                      active ? 'bg-indigo-500/40 text-white' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[240px] sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tiêu đề, kênh, ghi chú..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950/90 py-2 pr-8 pl-9 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Saved Items List */}
      {loading && items.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-12 text-center text-sm text-slate-400">
          <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-indigo-400" />
          Đang tải dữ liệu từ SQLite...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/35 px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400">
            <Bookmark className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-white">
            {items.length === 0
              ? 'Chưa có mục nào được lưu vào Ngách'
              : 'Không tìm thấy mục nào khớp bộ lọc'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-400">
            {items.length === 0
              ? 'Nhấn nút "Lưu" ở bất kỳ dòng kết quả nào trong Keyword Generator, Video Analyzer, Channel Analyzer hoặc Trends Analyzer để gom ngách tại đây.'
              : 'Thử đổi loại bộ lọc hoặc xóa từ khóa tìm kiếm để xem toàn bộ mục đã lưu.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const meta = TYPE_META[item.type] || TYPE_META.video;
            const TypeIcon = meta.icon;
            const dirty = isNoteDirty(item);
            const noteValue = getNoteValue(item);

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 shadow-md shadow-black/20 transition hover:border-slate-700"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  {/* Left: Type badge + Title + Metrics */}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        <TypeIcon className="h-3 w-3" />
                        {meta.label}
                      </span>

                      {item.channel_name && (
                        <span className="text-xs font-medium text-slate-300">
                          {item.channel_name}
                        </span>
                      )}

                      {item.created_at && (
                        <span className="text-[11px] text-slate-500">• {item.created_at} UTC</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-white transition hover:text-indigo-300 sm:text-base"
                        >
                          <span>{item.title}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        </a>
                      ) : (
                        <h3 className="text-sm font-semibold text-white sm:text-base">
                          {item.title}
                        </h3>
                      )}

                      {item.type === 'keyword' && onAnalyzeKeyword && (
                        <button
                          type="button"
                          onClick={() => onAnalyzeKeyword(item.title)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300 transition hover:bg-indigo-500/20 cursor-pointer"
                        >
                          <PlaySquare className="h-3 w-3" />
                          Phân tích Video
                        </button>
                      )}
                    </div>

                    {/* Metrics */}
                    {(item.views > 0 || item.subs > 0 || item.outlier_ratio > 0) && (
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        {item.views > 0 && (
                          <span className="inline-flex items-center gap-1 text-slate-300">
                            <Eye className="h-3.5 w-3.5 text-sky-400" />
                            <strong className="font-mono text-white">
                              {formatCompact(item.views)}
                            </strong>
                            <span className="text-slate-500">
                              ({formatNumber(item.views)} {item.type === 'channel' ? 'avg views' : 'views'})
                            </span>
                          </span>
                        )}
                        {item.subs > 0 && (
                          <span className="inline-flex items-center gap-1 text-slate-300">
                            <Users className="h-3.5 w-3.5 text-indigo-400" />
                            <strong className="font-mono text-white">
                              {formatCompact(item.subs)}
                            </strong>
                            <span className="text-slate-500">subs</span>
                          </span>
                        )}
                        {item.outlier_ratio > 0 && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                              item.outlier_ratio >= 2.0
                                ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200'
                                : 'border border-slate-700 bg-slate-800 text-slate-300'
                            }`}
                          >
                            {item.outlier_ratio >= 2.0 && (
                              <Flame className="h-3 w-3 text-amber-400" />
                            )}
                            {Number(item.outlier_ratio).toFixed(2)}x
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right: Delete action */}
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      disabled={deletingId === item.id}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Xóa
                    </button>
                  </div>
                </div>

                {/* Inline Note Editor */}
                <div className="mt-3 flex flex-col gap-2 border-t border-slate-800/80 pt-3 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <StickyNote className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-amber-400/70" />
                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && dirty) {
                          handleSaveNote(item);
                        }
                      }}
                      placeholder="Viết ghi chú cho ngách này (ý tưởng tiêu đề, góc triển khai, RPM dự kiến...)"
                      className="w-full rounded-xl border border-slate-800 bg-slate-950/85 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-amber-500/60"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSaveNote(item)}
                    disabled={savingNoteId === item.id || !dirty}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed ${
                      savedNoteId === item.id
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : dirty
                          ? 'border-indigo-500/50 bg-indigo-600 text-white hover:bg-indigo-500'
                          : 'border-slate-800 bg-slate-900 text-slate-500'
                    }`}
                  >
                    {savingNoteId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : savedNoteId === item.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Đã lưu ghi chú
                      </>
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5" />
                        Lưu ghi chú
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
