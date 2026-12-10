import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Film,
  Filter,
  Flame,
  Gamepad2,
  Globe,
  Languages,
  Loader2,
  Music,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { exportToCsv } from '../utils/csv.js';
import { formatCompact, formatNumber } from '../utils/format.js';
import SaveButton from './SaveButton.jsx';

const TREND_COUNTRIES = [
  { code: 'US', label: 'US — United States', defaultLang: 'en' },
  { code: 'JP', label: 'JP — Japan', defaultLang: 'ja' },
  { code: 'VN', label: 'VN — Vietnam', defaultLang: 'vi' },
  { code: 'GB', label: 'GB — United Kingdom', defaultLang: 'en' },
  { code: 'KR', label: 'KR — South Korea', defaultLang: 'ko' },
];

const TREND_LANGUAGES = [
  { code: 'en', label: 'en — English' },
  { code: 'ja', label: 'ja — 日本語' },
  { code: 'vi', label: 'vi — Tiếng Việt' },
  { code: 'ko', label: 'ko — 한국어' },
];

const CATEGORIES = [
  { id: 'now', label: 'Now (Thịnh hành)', icon: Flame },
  { id: 'music', label: 'Music (Âm nhạc)', icon: Music },
  { id: 'gaming', label: 'Gaming (Trò chơi)', icon: Gamepad2 },
  { id: 'movies', label: 'Movies (Phim ảnh)', icon: Film },
];

export default function TrendsAnalyzer({ savedKeySet, onSaveItem }) {
  const [gl, setGl] = useState('US');
  const [hl, setHl] = useState('en');
  const [category, setCategory] = useState('now');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [meta, setMeta] = useState(null);
  const [videos, setVideos] = useState([]);

  const [filterText, setFilterText] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'rank', direction: 'asc' });

  const abortRef = useRef(null);

  const fetchTrends = async (targetGl = gl, targetHl = hl, targetCategory = category) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        gl: targetGl,
        hl: targetHl,
        category: targetCategory,
      });

      const res = await fetch(`/api/trends?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Không thể tải danh sách video thịnh hành.');
      }

      setVideos(data.videos || []);
      setMeta({
        gl: data.gl,
        hl: data.hl,
        category: data.category,
        total: data.total,
      });
      setFilterText('');
      setSortConfig({ key: 'rank', direction: 'asc' });
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Đã xảy ra lỗi khi gọi API Trends Analyzer.');
    } finally {
      setLoading(false);
    }
  };

  const handleCountryChange = (nextGl) => {
    setGl(nextGl);
    const match = TREND_COUNTRIES.find((c) => c.code === nextGl);
    if (match) {
      setHl(match.defaultLang);
    }
  };

  const handleCategoryClick = (nextCat) => {
    setCategory(nextCat);
    if (meta) {
      fetchTrends(gl, hl, nextCat);
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'desc' ? 'asc' : 'desc' };
      }
      return { key, direction: key === 'rank' ? 'asc' : 'desc' };
    });
  };

  const processedVideos = useMemo(() => {
    let list = [...videos];

    if (filterText.trim()) {
      const needle = filterText.trim().toLowerCase();
      list = list.filter(
        (v) =>
          v.title.toLowerCase().includes(needle) ||
          v.channelName.toLowerCase().includes(needle)
      );
    }

    if (sortConfig.key) {
      const { key, direction } = sortConfig;
      const mult = direction === 'asc' ? 1 : -1;
      list.sort((a, b) => {
        const valA = a[key] ?? 0;
        const valB = b[key] ?? 0;
        if (typeof valA === 'number' && typeof valB === 'number') {
          return (valA - valB) * mult;
        }
        return String(valA).localeCompare(String(valB)) * mult;
      });
    }

    return list;
  }, [videos, filterText, sortConfig]);

  const summary = useMemo(() => {
    if (videos.length === 0) return null;
    const totalViews = videos.reduce((sum, v) => sum + (v.views || 0), 0);
    const maxViews = Math.max(...videos.map((v) => v.views || 0));
    return {
      total: videos.length,
      totalViews,
      avgViews: Math.round(totalViews / videos.length),
      maxViews,
    };
  }, [videos]);

  const handleExportCsv = () => {
    const columns = [
      { key: 'rank', label: 'Rank' },
      { key: 'id', label: 'Video ID' },
      { key: 'title', label: 'Title' },
      { key: 'url', label: 'URL' },
      { key: 'channelName', label: 'Channel Name' },
      { key: 'views', label: 'Views' },
      { key: 'published', label: 'Published' },
      { key: 'duration', label: 'Duration' },
      { key: 'category', label: 'Category' },
    ];
    exportToCsv(
      columns,
      processedVideos,
      `tubeatlas-trends-${meta?.gl || gl}-${meta?.category || category}.csv`
    );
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
      {/* Filter Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 shadow-xl shadow-black/20 backdrop-blur-sm space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* Country */}
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <Globe className="h-3.5 w-3.5 text-indigo-400" />
              Quốc gia (gl)
            </span>
            <select
              value={gl}
              onChange={(e) => handleCountryChange(e.target.value)}
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
            >
              {TREND_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          {/* Language */}
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <Languages className="h-3.5 w-3.5 text-indigo-400" />
              Ngôn ngữ (hl)
            </span>
            <select
              value={hl}
              onChange={(e) => setHl(e.target.value)}
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
            >
              {TREND_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>

          {/* Fetch button */}
          <div className="flex items-end">
            <button
              type="button"
              disabled={loading}
              onClick={() => fetchTrends(gl, hl, category)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang tải xu hướng...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  <span>Tải Xu Hướng</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
          <span className="mr-1 text-xs font-medium text-slate-400">Danh mục:</span>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                disabled={loading}
                onClick={() => handleCategoryClick(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  isSelected
                    ? 'border-indigo-500/60 bg-indigo-600/25 text-indigo-200 shadow-sm shadow-indigo-500/15'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-100'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${isSelected ? 'text-indigo-400' : 'text-slate-500'}`} />
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold">Lỗi tải video thịnh hành</p>
            <p className="mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/15">
            <TrendingUp className="h-6 w-6 animate-pulse text-indigo-400" />
          </div>
          <p className="text-sm font-medium text-indigo-200">
            Đang tổng hợp video thịnh hành tại <span className="font-bold text-white">{gl}</span>{' '}
            (danh mục <span className="font-bold uppercase text-white">{category}</span>)...
          </p>
        </div>
      )}

      {!loading && summary && (
        <>
          {/* KPI Summary */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs font-medium text-slate-400">Video thịnh hành</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <p className="text-2xl font-bold text-white">{summary.total}</p>
                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-indigo-300">
                  {meta?.gl} · {meta?.category}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-amber-300">
                <span>Views cao nhất</span>
                <Flame className="h-4 w-4 text-amber-400" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-amber-200">
                {formatCompact(summary.maxViews)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Views trung bình</span>
                <Eye className="h-4 w-4 text-sky-400" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-sky-300">
                {formatCompact(summary.avgViews)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Tổng lượt xem</span>
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-emerald-300">
                {formatCompact(summary.totalViews)}
              </p>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Lọc theo tiêu đề hoặc kênh..."
                className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={processedVideos.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Xuất CSV ({processedVideos.length})</span>
            </button>
          </div>

          {/* Trends Data Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl shadow-black/20">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/95 text-xs uppercase tracking-wider text-slate-400">
                    <th className="w-20 px-4 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleSort('rank')}
                        className="inline-flex items-center gap-1 font-semibold hover:text-white cursor-pointer"
                      >
                        Top {renderSortIcon('rank')}
                      </button>
                    </th>
                    <th className="px-4 py-3.5">Video</th>
                    <th className="w-48 px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleSort('channelName')}
                        className="inline-flex items-center gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Kênh {renderSortIcon('channelName')}
                      </button>
                    </th>
                    <th className="w-36 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('views')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Views {renderSortIcon('views')}
                      </button>
                    </th>
                    <th className="w-36 px-4 py-3.5 text-right">Ngày đăng</th>
                    <th className="w-28 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('durationSeconds')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Thời lượng {renderSortIcon('durationSeconds')}
                      </button>
                    </th>
                    <th className="w-28 px-4 py-3.5 text-right">Lưu ngách</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {processedVideos.map((video) => {
                    const isTopThree = video.rank <= 3;

                    return (
                      <tr
                        key={video.id}
                        className={`transition ${
                          isTopThree
                            ? 'bg-indigo-500/[0.06] hover:bg-indigo-500/[0.11]'
                            : 'hover:bg-slate-800/45'
                        }`}
                      >
                        <td className="px-4 py-3.5 text-center align-top">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                              video.rank === 1
                                ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                                : video.rank === 2
                                  ? 'bg-slate-300/20 text-slate-200 border border-slate-400/40'
                                  : video.rank === 3
                                    ? 'bg-orange-500/20 text-orange-300 border border-orange-400/40'
                                    : 'bg-slate-800/80 text-slate-400'
                            }`}
                          >
                            #{video.rank}
                          </span>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex gap-3.5">
                            <a
                              href={video.url}
                              target="_blank"
                              rel="noreferrer"
                              className="group relative h-20 w-36 shrink-0 overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950"
                            >
                              <img
                                src={video.thumbnail}
                                alt={video.title}
                                loading="lazy"
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                              <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                                {video.duration}
                              </span>
                            </a>

                            <div className="min-w-0 flex-1">
                              <a
                                href={video.url}
                                target="_blank"
                                rel="noreferrer"
                                className="line-clamp-2 inline-flex items-start gap-1 font-semibold text-slate-100 hover:text-indigo-400"
                                title={video.title}
                              >
                                <span>{video.title}</span>
                                <ExternalLink className="mt-1 h-3 w-3 shrink-0 opacity-60" />
                              </a>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top font-medium text-slate-300">
                          {video.channelName}
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="font-mono font-semibold text-slate-100">
                            {formatCompact(video.views)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatNumber(video.views)}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                            <Clock className="h-3 w-3 text-slate-500" />
                            {video.published}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right align-top font-mono text-slate-300">
                          {video.duration}
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <SaveButton
                            saved={savedKeySet?.has(`video:${video.id}`)}
                            onSave={() =>
                              onSaveItem?.({
                                type: 'video',
                                item_id: video.id,
                                title: video.title,
                                url: video.url,
                                channel_name: video.channelName,
                                views: video.views,
                                subs: 0,
                                outlier_ratio: 0,
                              })
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}

                  {processedVideos.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                        Không có video nào khớp với bộ lọc hiện tại.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {!loading && !summary && !error && (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-12 text-center">
          <TrendingUp className="mx-auto mb-3 h-10 w-10 text-emerald-400/70" />
          <h3 className="text-base font-semibold text-slate-200">
            Bắt trend YouTube theo từng Quốc gia &amp; Danh mục
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-400">
            Chọn quốc gia (<code className="text-slate-300">US, JP, VN, GB, KR</code>) và danh mục
            (<code className="text-slate-300">Now, Music, Gaming, Movies</code>), sau đó nhấn{' '}
            <span className="font-semibold text-indigo-300">Tải Xu Hướng</span> để xem danh sách
            video đang nổi bật nhất.
          </p>
        </div>
      )}
    </section>
  );
}
