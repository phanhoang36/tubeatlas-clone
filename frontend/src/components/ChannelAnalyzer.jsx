import { useMemo, useRef, useState } from 'react';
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
  Film,
  Filter,
  Flame,
  Link2,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Tv,
  Users,
} from 'lucide-react';
import SaveButton from './SaveButton.jsx';
import { exportToCsv } from '../utils/csv.js';
import {
  formatCompact,
  formatCurrency,
  formatNumber,
  slugifyFilename,
} from '../utils/format.js';

export default function ChannelAnalyzer({ gl = 'US', hl = 'en', savedKeySet, onSaveItem }) {
  const [url, setUrl] = useState('');
  const [limit, setLimit] = useState(30);
  const [rpm, setRpm] = useState(3);
  const [sortMode, setSortMode] = useState('latest');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [channelInfo, setChannelInfo] = useState(null);
  const [videos, setVideos] = useState([]);

  const [onlyOutliers, setOnlyOutliers] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [minViews, setMinViews] = useState('');
  const [maxViews, setMaxViews] = useState('');
  const [minSubs, setMinSubs] = useState('');
  const [maxSubs, setMaxSubs] = useState('');
  const [minOutlier, setMinOutlier] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'channelOutlier', direction: 'desc' });

  const abortRef = useRef(null);

  const handleAnalyzeChannel = async (e) => {
    e?.preventDefault?.();
    const trimmed = url.trim();
    if (!trimmed || loading) return;

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const safeLimit = Number(limit) > 0 ? Math.min(Number(limit), 60) : 30;
      const safeRpm = Number(rpm) >= 0 ? Number(rpm) : 3;

      const params = new URLSearchParams({
        url: trimmed,
        limit: String(safeLimit),
        rpm: String(safeRpm),
        sort: sortMode,
        hl,
        gl,
      });

      const res = await fetch(`/api/channel?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Không thể phân tích kênh YouTube này.');
      }

      setChannelInfo(data.channel || null);
      setVideos(data.videos || []);
      setFilterText('');
      setOnlyOutliers(false);
      setMinViews('');
      setMaxViews('');
      setMinSubs('');
      setMaxSubs('');
      setMinOutlier('');
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Đã xảy ra lỗi khi gọi API Channel Analyzer.');
    } finally {
      setLoading(false);
    }
  };

  // Live RPM recalculation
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
    const channelSubs = channelInfo?.subs || 0;

    if (onlyOutliers) {
      list = list.filter((v) => v.channelOutlier >= 2.0);
    }

    if (minViews !== '' && Number.isFinite(Number(minViews))) {
      list = list.filter((v) => (v.views || 0) >= Number(minViews));
    }
    if (maxViews !== '' && Number.isFinite(Number(maxViews))) {
      list = list.filter((v) => (v.views || 0) <= Number(maxViews));
    }
    if (minSubs !== '' && Number.isFinite(Number(minSubs))) {
      list = list.filter(() => channelSubs >= Number(minSubs));
    }
    if (maxSubs !== '' && Number.isFinite(Number(maxSubs))) {
      list = list.filter(() => channelSubs <= Number(maxSubs));
    }
    if (minOutlier !== '' && Number.isFinite(Number(minOutlier))) {
      list = list.filter((v) => (v.channelOutlier || 0) >= Number(minOutlier));
    }

    if (filterText.trim()) {
      const needle = filterText.trim().toLowerCase();
      list = list.filter(
        (v) =>
          v.title.toLowerCase().includes(needle) ||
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
    channelInfo,
    onlyOutliers,
    minViews,
    maxViews,
    minSubs,
    maxSubs,
    minOutlier,
    filterText,
    sortConfig,
  ]);

  const totalEstRevenue = useMemo(
    () => videosWithLiveRpm.reduce((sum, v) => sum + (v.estRevenue || 0), 0),
    [videosWithLiveRpm]
  );

  const handleExportCsv = () => {
    const columns = [
      { key: 'id', label: 'Video ID' },
      { key: 'title', label: 'Title' },
      { key: 'url', label: 'URL' },
      { key: 'views', label: 'Views' },
      { key: 'channelOutlier', label: 'Channel Outlier (Views / AvgViews)' },
      { key: 'duration', label: 'Duration' },
      { key: 'published', label: 'Published' },
      { key: 'estRevenue', label: `Est Revenue (USD @ $${rpm} RPM)` },
    ];
    const slug = slugifyFilename(channelInfo?.name || channelInfo?.handle || 'channel');
    exportToCsv(columns, processedVideos, `tubeatlas-channel-${slug}.csv`);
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
      {/* Search / Input Form */}
      <form
        onSubmit={handleAnalyzeChannel}
        className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 shadow-xl shadow-black/20 backdrop-blur-sm"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Dán URL kênh (@handle, /channel/UC...) hoặc URL 1 video bất kỳ thuộc kênh..."
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang quét kênh...</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>Phân tích Kênh</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* Sort mode */}
            <label className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <TrendingUp className="h-3.5 w-3.5 text-indigo-400" />
                Nguồn danh sách video
              </span>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
                className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
              >
                <option value="latest">Mới nhất (Latest)</option>
                <option value="popular">Phổ biến nhất (Popular)</option>
              </select>
            </label>

            {/* Limit */}
            <label className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                Số lượng video quét (limit)
              </span>
              <input
                type="number"
                min={1}
                max={60}
                value={limit}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setLimit(Number.isNaN(val) ? '' : Math.min(Math.max(val, 1), 60));
                }}
                className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
              />
            </label>

            {/* RPM */}
            <label className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
                RPM ước tính ($ / 1,000 views)
              </span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={rpm}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setRpm(Number.isNaN(val) ? 0 : Math.max(val, 0));
                }}
                className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/25"
              />
            </label>
          </div>
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold">Lỗi phân tích kênh</p>
            <p className="mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/15">
            <Tv className="h-6 w-6 animate-pulse text-indigo-400" />
          </div>
          <p className="text-sm font-medium text-indigo-200">
            Đang trích xuất thông tin kênh &amp; danh sách {limit || 30} video qua{' '}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs">youtubei.js</code>...
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Tự động tính lượt xem trung bình (avgViews) và chỉ số đột biến (channelOutlier) cho từng video.
          </p>
        </div>
      )}

      {!loading && channelInfo && (
        <>
          {/* Channel Overview Card */}
          <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900/95 via-slate-900/85 to-indigo-950/40 p-5 shadow-xl shadow-black/25">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                {channelInfo.avatar ? (
                  <img
                    src={channelInfo.avatar}
                    alt={channelInfo.name}
                    className="h-18 w-18 shrink-0 rounded-full border-2 border-indigo-500/50 object-cover shadow-lg shadow-indigo-500/15"
                  />
                ) : (
                  <div className="flex h-18 w-18 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800">
                    <Tv className="h-8 w-8 text-indigo-400" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-white">{channelInfo.name}</h2>
                    {channelInfo.handle && (
                      <span className="rounded-md border border-slate-700 bg-slate-800/90 px-2 py-0.5 text-xs font-medium text-slate-300">
                        {channelInfo.handle}
                      </span>
                    )}
                    <a
                      href={channelInfo.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/25"
                    >
                      Mở YouTube
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <SaveButton
                      saved={savedKeySet?.has(`channel:${channelInfo.id}`)}
                      label="Lưu kênh"
                      savedLabel="Đã lưu kênh"
                      onSave={() =>
                        onSaveItem?.({
                          type: 'channel',
                          item_id: channelInfo.id,
                          title: channelInfo.name,
                          url: channelInfo.url,
                          channel_name: channelInfo.handle || channelInfo.name,
                          views: channelInfo.avgViews || 0,
                          subs: channelInfo.subs || 0,
                          outlier_ratio: 0,
                        })
                      }
                    />
                  </div>
                  {channelInfo.description && (
                    <p className="mt-1.5 line-clamp-2 max-w-2xl text-xs text-slate-400">
                      {channelInfo.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Channel KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:min-w-[460px]">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                    <span>Tổng Subs</span>
                    <Users className="h-3.5 w-3.5 text-indigo-400" />
                  </div>
                  <p className="mt-1 text-lg font-bold text-white">
                    {formatCompact(channelInfo.subs)}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                    <span>Tổng Video</span>
                    <Film className="h-3.5 w-3.5 text-sky-400" />
                  </div>
                  <p className="mt-1 text-lg font-bold text-sky-300">
                    {formatNumber(channelInfo.videoCount)}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                    <span>Avg Views ({channelInfo.scannedVideos})</span>
                    <Eye className="h-3.5 w-3.5 text-violet-400" />
                  </div>
                  <p className="mt-1 text-lg font-bold text-violet-300">
                    {formatCompact(channelInfo.avgViews)}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-amber-300">
                    <span>Outlier ≥ 2x</span>
                    <Flame className="h-3.5 w-3.5 text-amber-400" />
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <p className="text-lg font-bold text-amber-200">{channelInfo.outlierCount}</p>
                    <span className="text-[11px] text-emerald-300">
                      {formatCurrency(totalEstRevenue)}
                    </span>
                  </div>
                </div>
              </div>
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
                    placeholder="Tìm nhanh trong tiêu đề, tags..."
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
                  <Flame
                    className={`h-3.5 w-3.5 ${onlyOutliers ? 'text-amber-400' : 'text-slate-500'}`}
                  />
                  Chỉ hiện đột biến (≥ 2.0x Avg)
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
                <span className="text-[11px] font-medium text-slate-400">Min Subs (Kênh)</span>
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
                <span className="text-[11px] font-medium text-slate-400">Max Subs (Kênh)</span>
                <input
                  type="number"
                  min={0}
                  value={maxSubs}
                  onChange={(e) => setMaxSubs(e.target.value)}
                  placeholder="VD: 500000"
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

          {/* Videos Data Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl shadow-black/20">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/95 text-xs uppercase tracking-wider text-slate-400">
                    <th className="w-12 px-4 py-3.5 text-center">#</th>
                    <th className="px-4 py-3.5">Video</th>
                    <th className="w-36 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('views')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Views {renderSortIcon('views')}
                      </button>
                    </th>
                    <th className="w-40 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('channelOutlier')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Channel Outlier {renderSortIcon('channelOutlier')}
                      </button>
                    </th>
                    <th className="w-28 px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('durationSeconds')}
                        className="inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white cursor-pointer"
                      >
                        Thời lượng {renderSortIcon('durationSeconds')}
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
                  {processedVideos.map((video, index) => {
                    const isOutlier = video.channelOutlier >= 2.0;

                    return (
                      <tr
                        key={video.id}
                        className={`transition ${
                          isOutlier
                            ? 'bg-amber-500/[0.08] hover:bg-amber-500/[0.14]'
                            : 'hover:bg-slate-800/45'
                        }`}
                      >
                        <td className="px-4 py-3.5 text-center text-xs text-slate-500">
                          {index + 1}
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
                              {isOutlier && (
                                <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-950 shadow">
                                  <Flame className="h-3 w-3" />
                                  Viral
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
                              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                                <Clock className="h-3 w-3 text-slate-500" />
                                <span>{video.published}</span>
                              </div>
                            </div>
                          </div>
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
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-bold ${
                              isOutlier
                                ? 'border border-amber-400/60 bg-amber-500/25 text-amber-200 shadow-sm shadow-amber-500/20'
                                : video.channelOutlier >= 1.0
                                  ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border border-slate-700 bg-slate-800/80 text-slate-400'
                            }`}
                          >
                            {isOutlier && <Flame className="h-3.5 w-3.5 text-amber-400" />}
                            {video.channelOutlier.toFixed(2)}x
                          </span>
                          <div className="mt-1 text-[11px] text-slate-500">
                            vs Avg {formatCompact(channelInfo.avgViews)}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right align-top font-mono text-slate-300">
                          {video.duration}
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="font-mono font-semibold text-emerald-300">
                            {formatCurrency(video.estRevenue)}
                          </div>
                          <div className="text-[11px] text-slate-500">@ ${rpm} RPM</div>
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
                                channel_name: channelInfo?.name || '',
                                views: video.views,
                                subs: channelInfo?.subs || 0,
                                outlier_ratio: video.channelOutlier,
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

      {!loading && !channelInfo && !error && (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-12 text-center">
          <Tv className="mx-auto mb-3 h-10 w-10 text-indigo-400/70" />
          <h3 className="text-base font-semibold text-slate-200">
            Phân tích chuyên sâu đối thủ &amp; tìm video kéo view đột biến
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-400">
            Nhập URL kênh YouTube (<code className="text-slate-300">@Fireship</code>,{' '}
            <code className="text-slate-300">/channel/UC...</code>) hoặc dán trực tiếp link 1 video
            bất kỳ để tự động tính <span className="font-semibold text-violet-300">avgViews</span> và
            phát hiện các video có{' '}
            <span className="font-semibold text-amber-300">channelOutlier ≥ 2.0x</span>.
          </p>
        </div>
      )}
    </section>
  );
}
