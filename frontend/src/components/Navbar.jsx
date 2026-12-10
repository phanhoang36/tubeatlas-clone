import {
  Bookmark,
  Compass,
  FileText,
  KeyRound,
  MessageSquareText,
  PlaySquare,
  Sparkles,
  TrendingUp,
  Tv,
} from 'lucide-react';

export default function Navbar({ activeTab, onTabChange, savedCount = 0 }) {
  const tabs = [
    {
      id: 'keywords',
      label: 'Keyword Generator',
      icon: KeyRound,
      badge: 'A-Z',
    },
    {
      id: 'videos',
      label: 'Video Analyzer',
      icon: PlaySquare,
      badge: 'Outlier',
    },
    {
      id: 'channel',
      label: 'Channel Analyzer',
      icon: Tv,
      badge: 'Audit',
    },
    {
      id: 'trends',
      label: 'Trends Analyzer',
      icon: TrendingUp,
      badge: 'Hot',
    },
    {
      id: 'transcript',
      label: 'Transcript Extractor',
      icon: FileText,
      badge: 'Script',
    },
    {
      id: 'comments',
      label: 'Comment Analyzer',
      icon: MessageSquareText,
      badge: 'Pain Points',
    },
    {
      id: 'saved',
      label: 'Đã lưu (Saved Niches)',
      icon: Bookmark,
      count: savedCount,
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex shrink-0 items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-lg shadow-indigo-500/20">
              <Compass className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">
                  TubeAtlas <span className="text-indigo-400">Clone</span>
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  No API Key · SQLite
                </span>
              </div>
              <p className="text-xs text-slate-400">
                YouTube Autocomplete &amp; Innertube Research Studio
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Primary Tabs"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-all cursor-pointer sm:text-sm ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                    : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">{tab.label}</span>
                {typeof tab.count === 'number' ? (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isActive
                        ? 'bg-indigo-400/50 text-white'
                        : tab.count > 0
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                ) : (
                  <span
                    className={`hidden rounded-md px-1.5 py-0.5 text-[10px] font-semibold xl:inline-block ${
                      isActive
                        ? 'bg-indigo-500/60 text-indigo-50'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
