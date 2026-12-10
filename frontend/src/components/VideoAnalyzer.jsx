import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  Flame,
  PlaySquare,
  ThumbsUp,
  Users,
  Filter,
  RotateCcw,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import SearchControls from './SearchControls.jsx';
import SaveButton from './SaveButton.jsx';
import { exportToCsv } from '../utils/csv.js';
import {
  formatCompact,
  formatCurrency,
  formatNumber,
  slugifyFilename,
} from '../utils/format.js';

export default function VideoAnalyzer({
  gl,
  onGlChange,
  hl,
  onHlChange,
  incomingKeyword,
  onConsumeIncomingKeyword,
  savedKeySet,
  onSaveItem,
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(15);
  const [rpm, setRpm] = useState(3);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [meta, setMeta] = useState(null);
  const [videos, setVideos] = useState([]);

  const [onlyOutliers, setOnlyOutliers] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [minViews, setMinViews] = useState('');
  const [maxViews, setMaxViews] = useState('');
  const [minSubs, setMinSubs] = useState('');
  const [maxSubs, setMaxSubs] = useState('');
  const [minOutlier, setMinOutlier] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'outlierRatio', direction: 'desc' });

  const abortControllerRef = useRef(null);

  const fetchVideos = async (searchQuery = query, customLimit = limit, customRpm = rpm) => {
    const trimmed = String(searchQuery || '').trim();
    if (!trimmed) return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const safeLimit = Number(customLimit) > 0 ? Math.min(Number(customLimit), 50) : 15;
      const safeRpm = Number(customRpm) >= 0 ? Number(customRpm) : 3;

      const params = new URLSearchParams({
        q: trimmed,
        limit: String(safeLimit),
        rpm: String(safeRpm),
        hl,
        gl,
      });

      const res = await fetch(`/api/videos?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Không thể phân tích danh sách video.');
      }

      setVideos(data.videos || []);
      setMeta({
        query: data.query,
        hl: data.hl,
        gl: data.gl,
        limit: data.limit,
        rpm: data.rpm,
        total: data.total,
      });
      setFilterText('');
      setOnlyOutliers(false);
      setMinViews('');
      setMaxViews('');
      setMinSubs('');
      setMaxSubs('');
      setMinOutlier('');
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Đã xảy ra lỗi khi gọi API videos.');
    } finally {
      setLoading(false);
    }
  };

  // Triggered when user clicks "Phân tích Video" from Keyword Generator tab
  useEffect(() => {
    if (incomingKeyword) {
      setQuery(incomingKeyword);
      fetchVideos(incomingKeyword, limit, rpm);
      onConsumeIncomingKeyword?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingKeyword]);

  // Recalculate estimated revenue live when user adjusts RPM
  const videosWithLiveRpm = useMemo(() => {
    const activeRpm = Number(rpm) >= 0 ? Number(rpm) : 0;
    return videos.map((video) => ({
      ...video,
      estRevenue: Number(((video.views / 1000) * activeRpm).toFixed(2)),
    }));
  }, [videos, rpm]);

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'desc' ? 'asc' : 'desc' };
      }
      return { key, direction: 'desc' };
    });
  };

  const hasActiveFilters = Boolean(
    onlyOutliers ||
      filterText.trim() ||
      minViews !== '' ||
      maxViews !== '' ||
      minSubs !== '' ||
      maxSubs !== '' ||
      minOutlier !== ''
  );

  const handleResetFilters = () => {
    setOnlyOutliers(false);
    setFilterText('');
    setMinViews('');
    setMaxViews('');
    setMinSubs('');
    setMaxSubs('');
    setMinOutlier('');
  };

  const processedVideos = useMemo(() => {
    let list = [...videosWithLiveRpm];

    if (onlyOutliers) {
      list = list.filter((v) => v.outlierRatio >= 2.0);
    }

    if (minViews !== '' && Number.isFinite(Number(minViews))) {
      list = list.filter((v) => (v.views || 0) >= Number(minViews));
    }
    if (maxViews !== '' && Number.isFinite(Number(maxViews))) {
      list = list.filter((v) => (v.views || 0) <= Number(maxViews));
    }
    if (minSubs !== '' && Number.isFinite(Number(minSubs))) {
      list = list.filter((v) => (v.subs || 0) >= Number(minSubs));
    }
    if (maxSubs !== '' && Number.isFinite(Number(maxSubs))) {
      list = list.filter((v) => (v.subs || 0) <= Number(maxSubs));
    }
    if (minOutlier !== '' && Number.isFinite(Number(minOutlier))) {
      list = list.filter((v) => (v.outlierRatio || 0) >= Number(minOutlier));
    }

    if (filterText.trim()) {
      const needle = filterText.trim().toLowerCase();
      list = list.filter(
        (v) =>
          v.title.toLowerCase().includes(needle) ||
          v.channelName.toLowerCase().includes(needle) ||
          (Array.isArray(v.tags) && v.tags.some((t) => t.toLowerCase().includes(needle)))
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
  }, [
    videosWithLiveRpm,
    onlyOutliers,
    minViews,
    maxViews,
    minSubs,
    maxSubs,
    minOutlier,
    filterText,
    sortConfig,
  ]);

  const summary = useMemo(() => {
    if (videosWithLiveRpm.length === 0) return null;
    const totalViews = videosWithLiveRpm.reduce((s, v) => s + (v.views || 0), 0);
    const totalRevenue = videosWithLiveRpm.reduce((s, v) => s + (v.estRevenue || 0), 0);
    const outlierCount = videosWithLiveRpm.filter((v) => v.outlierRatio >= 2.0).length;
    const maxOutlier = Math.max(...videosWithLiveRpm.map((v) => v.outlierRatio || 0));

    return {
      total: videosWithLiveRpm.length,
      avgViews: Math.round(totalViews / videosWithLiveRpm.length),
      outlierCount,
      maxOutlier,
      totalRevenue,
    };
  }, [videosWithLiveRpm]);

  const handleExportCsv = () => {
    const columns = [
      { key: 'id', label: 'Video ID' },
      { key: 'title', label: 'Title' },
      { key: 'url', label: 'URL' },
      { key: 'channelName', label: 'Channel Name' },
      { key: 'channelId', label: 'Channel ID' },
      { key: 'views', label: 'Views' },
      { key: 'subs', label: 'Subscribers' },
      { key: 'outlierRatio', label: 'Outlier Ratio' },
      { key: 'likes', label: 'Likes' },
      { key: 'duration', label: 'Duration' },
      { key: 'published', label: 'Published' },
      { key: 'estRevenue', label: `Est Revenue (USD @ $${rpm} RPM)` },
      { key: 'tags', label: 'Tags' },
    ];
    const slug = slugifyFilename(meta?.query || query);
    exportToCsv(columns, processedVideos, `tubeatlas-videos-${slug}-${gl}.csv`);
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
        showVideoParams
        limit={limit}
        onLimitChange={setLimit}
        rpm={rpm}
        onRpmChange={setRpm}
        loading={loading}
        onSubmit={() => fetchVideos(query, limit, rpm)}
        placeholder="Nhập chủ đề hoặc từ khóa cần phân tích video (VD: faceless youtube channel)..."
        submitLabel="Phân tích Video"
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold">Lỗi phân tích video</p>
            <p className="mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/15">
            <PlaySquare className="h-6 w-6 animate-pulse text-indigo-400" />
          </div>
          <p className="text-sm font-medium text-indigo-200">
            Đang lấy thông tin chi tiết &amp; số Subscriber của tối đa {limit || 15} video qua{' '}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs">youtubei.js</code>...
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Mỗi video có delay 300ms để tránh bị YouTube giới hạn tốc độ. Vui lòng chờ vài giây.
          </p>
        </div>
      )}

      {!loading && summary && (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Video đã phân tích</span>
                <PlaySquare className="h-4 w-4 text-indigo-400" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-white">{summary.total}</p>
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-amber-300">
                <span>Outlier (≥ 2.0x)</span>
                <Flame className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <p className="text-2xl font-bold text-amber-200">{summary.outlierCount}</p>
                <span className="text-xs text-amber-300/80">
                  Max {summary.maxOutlier.toFixed(2)}x
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Lượt xem trung bình</span>
                <Eye className="h-4 w-4 text-sky-400" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-sky-300">
                {formatCompact(summary.avgViews)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-emerald-300">
                <span>Tổng doanh thu ước tính</span>
                <DollarSign className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-emerald-200">
                {formatCurrency(summary.totalRevenue)}
              </p>
            </div>
          </div>

          {/* Advanced Filters Toolbar (Client-side, instant) */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
                  <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Tìm nhanh trong tiêu đề, kênh, tags..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950/90 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setOnlyOutliers((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    onlyOutliers
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200 shadow-sm shadow-amber-500/15'
                      : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <Flame className={`h-3.5 w-3.5 ${onlyOutliers ? 'text-amber-400' : 'text-slate-500'}`} />
                  Chỉ hiện Outlier (≥ 2.0x)
                </button>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Xóa bộ lọc
                  </button>
                )}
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

            {/* Numeric Range Filters */}
            <div className="grid grid-cols-2 gap-2.5 border-t border-slate-800/80 pt-3 sm:grid-cols-3 lg:grid-cols-5">
              <label className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[11px] font-medium text-slate-400">
                  <SlidersHorizontal className="h-3 w-3 text-indigo-400" />
                  Min Views
                </span>
                <input
                  type="number"
                  min={0}
                  value={minViews}
                  onChange={(e) => setMinViews(e.target.value)}
                  placeholder="VD: 10000"
                  className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-indigo-500"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-400">Max Views</span>
                <input
                  type="number"
                  min={0}
                  value={maxViews}
                  onChange={(e) => setMaxViews(e.target.value)}
                  placeholder="Không giới hạn"
                  className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-indigo-500"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-400">Min Subs</span>
                <input
                  type="number"
                  min={0}
                  value={minSubs}
                  onChange={(e) => setMinSubs(e.target.value)}
                  placeholder="VD: 1000"
                  className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-indigo-500"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-400">Max Subs</span>
                <input
                  type="number"
                  min={0}
                  value={maxSubs}
                  onChange={(e) => setMaxSubs(e.target.value)}
                  placeholder="VD: 50000"
                  className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-indigo-500"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-amber-300/90">
                  Min Outlier Ratio (≥)
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={minOutlier}
                  onChange={(e) => setMinOutlier(e.target.value)}
                  placeholder="VD: 3.0"
                  className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-amber-200 placeholder-slate-600 outline-none focus:border-amber-500"
                />
              </label>
            </div>
          </div>

          {/* Video Data Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl shadow-black/20">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/95 text-xs uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3.5">Video &amp; Kênh</th>
                    <th className="w-32 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('views')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Views {renderSortIcon('views')}
                      </button>
                    </th>
                    <th className="w-32 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('subs')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Subs {renderSortIcon('subs')}
                      </button>
                    </th>
                    <th className="w-36 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('outlierRatio')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Outlier {renderSortIcon('outlierRatio')}
                      </button>
                    </th>
                    <th className="w-28 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('likes')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Likes {renderSortIcon('likes')}
                      </button>
                    </th>
                    <th className="w-36 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('estRevenue')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Doanh thu {renderSortIcon('estRevenue')}
                      </button>
                    </th>
                    <th className="w-28 px-4 py-3.5 text-right">Lưu ngách</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {processedVideos.map((video) => {
                    const isOutlier = video.outlierRatio >= 2.0;

                    return (
                      <tr
                        key={video.id}
                        className={`transition ${
                          isOutlier
                            ? 'bg-amber-500/[0.08] hover:bg-amber-500/[0.14]'
                            : 'hover:bg-slate-800/45'
                        }`}
                      >
                        {/* Video Info */}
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
                              {isOutlier && (
                                <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-950 shadow">
                                  <Flame className="h-3 w-3" />
                                  Outlier
                                </span>
                              )}
                            </a>

                            <div className="min-w-0 flex-1 space-y-1">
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

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                                <span className="font-medium text-slate-300">
                                  {video.channelName}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3 text-slate-500" />
                                  {video.published}
                                </span>
                              </div>

                              {Array.isArray(video.tags) && video.tags.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  <Tag className="mr-0.5 h-3 w-3 text-slate-500" />
                                  {video.tags.slice(0, 4).map((tag, idx) => (
                                    <span
                                      key={`${video.id}-tag-${idx}`}
                                      className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-400"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                  {video.tags.length > 4 && (
                                    <span className="text-[10px] text-slate-500">
                                      +{video.tags.length - 4} tags
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Views */}
                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="font-mono font-semibold text-slate-100">
                            {formatCompact(video.views)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatNumber(video.views)}
                          </div>
                        </td>

                        {/* Subscribers */}
                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-1 font-mono font-medium text-slate-200">
                            <Users className="h-3.5 w-3.5 text-slate-500" />
                            {video.subs > 0 ? formatCompact(video.subs) : 'N/A'}
                          </div>
                          {video.subs > 0 && (
                            <div className="text-[11px] text-slate-500">
                              {formatNumber(video.subs)}
                            </div>
                          )}
                        </td>

                        {/* Outlier Ratio */}
                        <td className="px-4 py-3.5 text-right align-top">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-bold ${
                              isOutlier
                                ? 'border border-amber-400/60 bg-amber-500/25 text-amber-200 shadow-sm shadow-amber-500/20'
                                : video.outlierRatio >= 1.0
                                  ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border border-slate-700 bg-slate-800/80 text-slate-400'
                            }`}
                          >
                            {isOutlier && <Flame className="h-3.5 w-3.5 text-amber-400" />}
                            {video.outlierRatio.toFixed(2)}x
                          </span>
                        </td>

                        {/* Likes */}
                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-1 font-mono text-slate-300">
                            <ThumbsUp className="h-3 w-3 text-slate-500" />
                            {formatCompact(video.likes)}
                          </div>
                        </td>

                        {/* Estimated Revenue */}
                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="font-mono font-semibold text-emerald-300">
                            {formatCurrency(video.estRevenue)}
                          </div>
                          <div className="text-[11px] text-slate-500">@ ${rpm} RPM</div>
                        </td>

                        {/* Save to Niches */}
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
                                subs: video.subs,
                                outlier_ratio: video.outlierRatio,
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
          <Flame className="mx-auto mb-3 h-10 w-10 text-amber-500/70" />
          <h3 className="text-base font-semibold text-slate-200">
            Săn Video Outlier &amp; Ước tính Doanh thu YouTube
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-400">
            Tìm kiếm bất kỳ chủ đề nào để phân tích lượt xem, số người đăng ký chính xác từng kênh,
            tự động đánh dấu nổi bật các video có tỷ lệ{' '}
            <span className="font-semibold text-amber-300">Outlier ≥ 2.0x</span> và tính doanh thu ước tính theo RPM.
          </p>
        </div>
      )}
    </section>
  );
}
