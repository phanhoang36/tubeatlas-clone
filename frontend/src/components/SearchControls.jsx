import { Globe, Languages, Loader2, Search, SlidersHorizontal, DollarSign } from 'lucide-react';

const COUNTRIES = [
  { code: 'US', label: 'US — United States' },
  { code: 'JP', label: 'JP — Japan' },
  { code: 'VN', label: 'VN — Vietnam' },
  { code: 'GB', label: 'GB — United Kingdom' },
];

const LANGUAGES = [
  { code: 'en', label: 'en — English' },
  { code: 'ja', label: 'ja — 日本語' },
  { code: 'vi', label: 'vi — Tiếng Việt' },
];

export default function SearchControls({
  query,
  onQueryChange,
  gl,
  onGlChange,
  hl,
  onHlChange,
  showVideoParams = false,
  limit = 15,
  onLimitChange,
  rpm = 3,
  onRpmChange,
  loading = false,
  onSubmit,
  placeholder = 'Nhập từ khóa tìm kiếm...',
  submitLabel = 'Phân tích',
}) {
  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!query.trim() || loading) return;
    onSubmit();
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 shadow-xl shadow-black/20 backdrop-blur-sm"
    >
      <div className="flex flex-col gap-3">
        {/* Main query bar */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={placeholder}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang xử lý...</span>
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                <span>{submitLabel}</span>
              </>
            )}
          </button>
        </div>

        {/* Filter controls row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Country (gl) */}
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <Globe className="h-3.5 w-3.5 text-indigo-400" />
              Quốc gia (gl)
            </span>
            <select
              value={gl}
              onChange={(e) => onGlChange(e.target.value)}
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
            >
              {COUNTRIES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.label}
                </option>
              ))}
            </select>
          </label>

          {/* Language (hl) */}
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <Languages className="h-3.5 w-3.5 text-indigo-400" />
              Ngôn ngữ (hl)
            </span>
            <select
              value={hl}
              onChange={(e) => onHlChange(e.target.value)}
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          {showVideoParams && (
            <>
              {/* Video Limit */}
              <label className="flex flex-col gap-1">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                  Số lượng video (limit)
                </span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={limit}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    onLimitChange(Number.isNaN(val) ? '' : Math.min(Math.max(val, 1), 50));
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
                    onRpmChange(Number.isNaN(val) ? 0 : Math.max(val, 0));
                  }}
                  className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/25"
                />
              </label>
            </>
          )}
        </div>
      </div>
    </form>
  );
}
