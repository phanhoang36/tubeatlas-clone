import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Filter,
  Hash,
  PlaySquare,
  Search,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import SearchControls from './SearchControls.jsx';
import { exportToCsv } from '../utils/csv.js';
import { slugifyFilename } from '../utils/format.js';

export default function KeywordGenerator({ gl, onGlChange, hl, onHlChange, onAnalyzeKeyword }) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [meta, setMeta] = useState(null);
  const [keywords, setKeywords] = useState([]);

  const [filterText, setFilterText] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

  const handleFetchKeywords = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        q: trimmed,
        hl,
        gl,
      });
      const res = await fetch(`/api/keywords?${params.toString()}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Không thể tải danh sách từ khóa.');
      }

      setKeywords(data.keywords || []);
      setMeta({
        query: data.query,
        hl: data.hl,
        gl: data.gl,
        total: data.total,
      });
      setFilterText('');
      setSourceFilter('all');
    } catch (err) {
      setError(err.message || 'Đã xảy ra lỗi khi gọi API keywords.');
    } finally {
      setLoading(false);
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
  };

  const processedKeywords = useMemo(() => {
    let list = [...keywords];

    if (sourceFilter === 'base') {
      list = list.filter((item) => item.source === 'base');
    } else if (sourceFilter === 'az') {
      list = list.filter((item) => item.source !== 'base');
    }

    if (filterText.trim()) {
      const needle = filterText.trim().toLowerCase();
      list = list.filter(
        (item) =>
          item.keyword.toLowerCase().includes(needle) ||
          item.source.toLowerCase().includes(needle)
      );
    }

    if (sortConfig.key) {
      const { key, direction } = sortConfig;
      const mult = direction === 'asc' ? 1 : -1;
      list.sort((a, b) => {
        const valA = a[key];
        const valB = b[key];
        if (typeof valA === 'number' && typeof valB === 'number') {
          return (valA - valB) * mult;
        }
        return String(valA).localeCompare(String(valB)) * mult;
      });
    }

    return list;
  }, [keywords, sourceFilter, filterText, sortConfig]);

  const stats = useMemo(() => {
    if (keywords.length === 0) return null;
    const totalWords = keywords.reduce((sum, item) => sum + item.wordCount, 0);
    const longTailCount = keywords.filter((item) => item.wordCount >= 4).length;
    const baseCount = keywords.filter((item) => item.source === 'base').length;
    return {
      total: keywords.length,
      avgWords: (totalWords / keywords.length).toFixed(1),
      longTailCount,
      baseCount,
    };
  }, [keywords]);

  const handleExportCsv = () => {
    const columns = [
      { key: 'keyword', label: 'Keyword' },
      { key: 'source', label: 'Source' },
      { key: 'rank', label: 'Rank' },
      { key: 'wordCount', label: 'Word Count' },
    ];
    const slug = slugifyFilename(meta?.query || query);
    exportToCsv(columns, processedKeywords, `tubeatlas-keywords-${slug}-${gl}.csv`);
  };

  const renderSortIcon = (key) => {
    if (sortConfig.key !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-400" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-400" />
    );
  };

  return (
    <section className="space-y-6">
      <SearchControls
        query={query}
        onQueryChange={setQuery}
        gl={gl}
        onGlChange={onGlChange}
        hl={hl}
        onHlChange={onHlChange}
        loading={loading}
        onSubmit={handleFetchKeywords}
        placeholder="Nhập từ khóa gốc (VD: ai tools, nấu ăn đơn giản, 日本語 勉強)..."
        submitLabel="Tạo từ khóa A–Z"
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold">Lỗi tìm kiếm từ khóa</p>
            <p className="mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/15">
            <Sparkles className="h-6 w-6 animate-pulse text-indigo-400" />
          </div>
          <p className="text-sm font-medium text-indigo-200">
            Đang quét YouTube Autocomplete (từ khóa gốc + hậu tố a–z theo batch 5 request)...
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Thường mất khoảng 1.5 – 3 giây với delay 200ms giữa các batch.
          </p>
        </div>
      )}

      {!loading && stats && (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs font-medium text-slate-400">Tổng từ khóa duy nhất</p>
              <p className="mt-1 text-2xl font-bold text-white">{stats.total}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs font-medium text-slate-400">Từ khóa gốc (Base)</p>
              <p className="mt-1 text-2xl font-bold text-indigo-400">{stats.baseCount}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs font-medium text-slate-400">Long-tail (≥ 4 từ)</p>
              <p className="mt-1 text-2xl font-bold text-emerald-400">{stats.longTailCount}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs font-medium text-slate-400">Số từ trung bình</p>
              <p className="mt-1 text-2xl font-bold text-amber-400">{stats.avgWords}</p>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Lọc nhanh trong bảng..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
                />
              </div>

              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
                {[
                  { id: 'all', label: 'Tất cả' },
                  { id: 'base', label: 'Gốc (base)' },
                  { id: 'az', label: 'Hậu tố a–z' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSourceFilter(opt.id)}
                    className={`rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                      sourceFilter === opt.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={processedKeywords.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Xuất CSV ({processedKeywords.length})</span>
            </button>
          </div>

          {/* Data Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl shadow-black/20">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/95 text-xs uppercase tracking-wider text-slate-400">
                    <th className="w-12 px-4 py-3.5 text-center">#</th>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleSort('keyword')}
                        className="inline-flex items-center gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Keyword {renderSortIcon('keyword')}
                      </button>
                    </th>
                    <th className="w-32 px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleSort('source')}
                        className="inline-flex items-center gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Source {renderSortIcon('source')}
                      </button>
                    </th>
                    <th className="w-28 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('rank')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Rank {renderSortIcon('rank')}
                      </button>
                    </th>
                    <th className="w-32 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('wordCount')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Word Count {renderSortIcon('wordCount')}
                      </button>
                    </th>
                    <th className="w-40 px-4 py-3.5 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {processedKeywords.map((item, index) => (
                    <tr
                      key={item.keyword}
                      className="transition hover:bg-slate-800/45"
                    >
                      <td className="px-4 py-3 text-center text-xs text-slate-500">
                        {index + 1}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-100">
                        {item.keyword}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                            item.source === 'base'
                              ? 'border border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                              : 'border border-slate-700 bg-slate-800 text-slate-300'
                          }`}
                        >
                          {item.source}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">
                        #{item.rank}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/80 px-2 py-0.5 text-xs text-slate-300">
                          <Hash className="h-3 w-3 text-slate-500" />
                          {item.wordCount}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onAnalyzeKeyword(item.keyword)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/25 cursor-pointer"
                        >
                          <PlaySquare className="h-3.5 w-3.5" />
                          Phân tích Video
                        </button>
                      </td>
                    </tr>
                  ))}

                  {processedKeywords.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        Không có từ khóa nào khớp với bộ lọc hiện tại.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {!loading && !stats && !error && (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-12 text-center">
          <Search className="mx-auto mb-3 h-10 w-10 text-slate-600" />
          <h3 className="text-base font-semibold text-slate-200">
            Khám phá hàng trăm từ khóa gợi ý YouTube
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            Nhập một từ khóa hạt giống ở trên để tự động lấy toàn bộ đề xuất từ YouTube Autocomplete
            cho từ khóa gốc kèm hậu tố A–Z, sau đó xuất CSV chuẩn UTF-8 hoặc chuyển thẳng sang Video Analyzer.
          </p>
        </div>
      )}
    </section>
  );
}
