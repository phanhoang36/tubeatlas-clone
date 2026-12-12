import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Heart,
  HelpCircle,
  KeyRound,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquareText,
  Pin,
  Search,
  Sparkles,
  ThumbsUp,
  X,
} from 'lucide-react';
import { exportToCsv } from '../utils/csv.js';
import { formatCompact, formatNumber, slugifyFilename } from '../utils/format.js';
import AiMarkdown from './AiMarkdown.jsx';

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(text, query) {
  const needle = query.trim();
  if (!needle) return text;

  try {
    const parts = String(text).split(new RegExp(`(${escapeRegExp(needle)})`, 'gi'));
    return parts.map((part, idx) =>
      part.toLowerCase() === needle.toLowerCase() ? (
        <mark
          key={idx}
          className="rounded bg-amber-400/25 px-0.5 text-amber-200 ring-1 ring-amber-400/40"
        >
          {part}
        </mark>
      ) : (
        part
      )
    );
  } catch {
    return text;
  }
}

export default function CommentAnalyzer({ gl = 'US', hl = 'en' }) {
  const [url, setUrl] = useState('');
  const [limit, setLimit] = useState(100);
  const [sortBy, setSortBy] = useState('TOP_COMMENTS');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [videoInfo, setVideoInfo] = useState(null);
  const [summary, setSummary] = useState(null);
  const [comments, setComments] = useState([]);

  // Smart client-side filters
  const [onlyQuestions, setOnlyQuestions] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [clientSort, setClientSort] = useState('default'); // 'default' | 'likes' | 'replies'

  // Gemini AI Pain Points analysis state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [aiMeta, setAiMeta] = useState(null);
  const [aiError, setAiError] = useState('');
  const [aiMissingKey, setAiMissingKey] = useState(false);
  const [aiPanelVisible, setAiPanelVisible] = useState(false);
  const [aiPanelExpanded, setAiPanelExpanded] = useState(true);
  const [aiCopied, setAiCopied] = useState(false);

  const abortRef = useRef(null);

  const handleScanComments = async (e) => {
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
      const safeLimit = Number(limit) > 0 ? Math.min(Number(limit), 300) : 100;
      const params = new URLSearchParams({
        url: trimmed,
        limit: String(safeLimit),
        sort: sortBy,
        hl,
        gl,
      });

      const res = await fetch(`/api/comments?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Không thể quét bình luận của video này.');
      }

      setVideoInfo(data.video || null);
      setSummary(data.summary || null);
      setComments(data.comments || []);
      setSearchQuery('');
      setClientSort('default');
      setAiAnalysis('');
      setAiMeta(null);
      setAiError('');
      setAiMissingKey(false);
      setAiPanelVisible(false);
      setAiPanelExpanded(true);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Đã xảy ra lỗi khi gọi API Comment Analyzer.');
    } finally {
      setLoading(false);
    }
  };

  const filteredComments = useMemo(() => {
    let list = [...comments];

    if (onlyQuestions) {
      list = list.filter((c) => c.isQuestion);
    }

    const needle = searchQuery.trim().toLowerCase();
    if (needle) {
      list = list.filter(
        (c) =>
          c.text.toLowerCase().includes(needle) ||
          c.author.toLowerCase().includes(needle)
      );
    }

    if (clientSort === 'likes') {
      list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    } else if (clientSort === 'replies') {
      list.sort((a, b) => (b.replyCount || 0) - (a.replyCount || 0));
    }

    return list;
  }, [comments, onlyQuestions, searchQuery, clientSort]);

  const handleAnalyzeCommentsAi = async () => {
    const targetComments = filteredComments.length > 0 ? filteredComments : comments;
    if (targetComments.length === 0 || aiLoading) return;

    setAiLoading(true);
    setAiError('');
    setAiMissingKey(false);
    setAiPanelVisible(true);
    setAiPanelExpanded(true);

    try {
      const res = await fetch('/api/ai/analyze-comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoTitle: videoInfo?.title || '',
          comments: targetComments.map((c) => ({
            text: c.text,
            likes: c.likes,
            isQuestion: c.isQuestion,
          })),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setAiError(data.error || 'Không thể tổng hợp Pain Points bằng Gemini AI.');
        setAiMissingKey(data.code === 'MISSING_GEMINI_API_KEY');
        return;
      }

      setAiAnalysis(data.analysis || '');
      setAiMeta({
        model: data.model || '',
        analyzedCount: data.stats?.analyzedCount ?? targetComments.length,
        prioritizedQuestions: data.stats?.prioritizedQuestions ?? 0,
      });
    } catch (err) {
      setAiError(err.message || 'Lỗi kết nối khi gọi API AI Comment Analyzer.');
      setAiMissingKey(false);
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyAiAnalysis = async () => {
    if (!aiAnalysis) return;
    try {
      await navigator.clipboard.writeText(aiAnalysis);
    } catch {
      const el = document.createElement('textarea');
      el.value = aiAnalysis;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setAiCopied(true);
    setTimeout(() => setAiCopied(false), 1800);
  };

  const handleExportCsv = () => {
    if (filteredComments.length === 0) return;

    const columns = [
      { key: 'author', label: 'Author' },
      { key: 'text', label: 'Comment' },
      { key: 'isQuestionLabel', label: 'Is Question / Pain Point' },
      { key: 'matchedTriggers', label: 'Matched Signals' },
      { key: 'likes', label: 'Likes' },
      { key: 'replyCount', label: 'Replies' },
      { key: 'published', label: 'Published' },
      { key: 'isPinned', label: 'Pinned' },
      { key: 'isHearted', label: 'Creator Hearted' },
      { key: 'videoUrl', label: 'Video URL' },
    ];

    const rows = filteredComments.map((c) => ({
      ...c,
      isQuestionLabel: c.isQuestion ? 'TRUE' : 'FALSE',
      videoUrl: videoInfo?.url || '',
    }));

    const slug = slugifyFilename(videoInfo?.title || videoInfo?.id || 'comments');
    const suffix = onlyQuestions ? '-questions' : '';
    exportToCsv(columns, rows, `tubeatlas-comments-${slug}${suffix}.csv`);
  };

  return (
    <section className="space-y-6">
      {/* Input Form */}
      <form
        onSubmit={handleScanComments}
        className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl shadow-black/20 backdrop-blur-sm"
      >
        <div className="mb-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <MessageSquareText className="h-5 w-5 text-indigo-400" />
            Comment Analyzer &amp; Pain-Point Mining
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Quét bình luận hàng đầu của bất kỳ video YouTube nào và tự động phát hiện câu hỏi, nỗi đau khách hàng (EN &amp; VI) để tìm ý tưởng nội dung mới.
          </p>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Dán link video YouTube (https://www.youtube.com/watch?v=... hoặc Video ID)"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 py-2.5 pr-4 pl-10 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              aria-label="Số lượng bình luận quét"
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-indigo-500"
            >
              <option value={50}>Top 50 bình luận</option>
              <option value={100}>Top 100 bình luận</option>
              <option value={150}>Top 150 bình luận</option>
              <option value={200}>Top 200 bình luận</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Thứ tự bình luận"
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-indigo-500"
            >
              <option value="TOP_COMMENTS">Hàng đầu (Top)</option>
              <option value="NEWEST_FIRST">Mới nhất (Newest)</option>
            </select>

            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang quét...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Quét bình luận
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Error State */}
      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold text-rose-100">Không thể quét bình luận</p>
            <p className="mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {/* Video Metadata & KPI Summary */}
      {videoInfo && summary && (
        <div className="space-y-4">
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3.5">
              <a
                href={videoInfo.url}
                target="_blank"
                rel="noreferrer"
                className="h-16 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950"
              >
                <img
                  src={videoInfo.thumbnail}
                  alt={videoInfo.title}
                  className="h-full w-full object-cover"
                />
              </a>
              <div className="min-w-0">
                <a
                  href={videoInfo.url}
                  target="_blank"
                  rel="noreferrer"
                  className="line-clamp-2 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-indigo-300 sm:text-base"
                >
                  <span>{videoInfo.title}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </a>
                <p className="mt-1 text-xs text-slate-400">
                  {videoInfo.author}
                  {videoInfo.viewCount > 0 && ` • ${formatCompact(videoInfo.viewCount)} views`}
                  {videoInfo.totalCommentsText && ` • ${videoInfo.totalCommentsText}`}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <p className="text-xs font-medium text-slate-400">Bình luận đã quét</p>
              <p className="mt-1 text-2xl font-bold text-white">
                {formatNumber(summary.scanned)}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
              <p className="text-xs font-medium text-amber-300/90">Câu hỏi / Pain points</p>
              <p className="mt-1 text-2xl font-bold text-amber-300">
                {formatNumber(summary.questionsCount)}
              </p>
            </div>
            <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-4">
              <p className="text-xs font-medium text-indigo-300/90">Tỷ lệ câu hỏi</p>
              <p className="mt-1 text-2xl font-bold text-indigo-300">{summary.questionRatio}%</p>
            </div>
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
              <p className="text-xs font-medium text-emerald-300/90">Tổng lượt thích</p>
              <p className="mt-1 text-2xl font-bold text-emerald-300">
                {formatCompact(summary.totalLikes)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Filter & Export Bar */}
      {comments.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {/* Toggle Switch: Only Questions / Pain points */}
            <button
              type="button"
              role="switch"
              aria-checked={onlyQuestions}
              onClick={() => setOnlyQuestions((prev) => !prev)}
              className={`inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
                onlyQuestions
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  onlyQuestions ? 'bg-amber-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    onlyQuestions ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </span>
              <span>Chỉ hiện câu hỏi / Pain points</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                  onlyQuestions
                    ? 'bg-amber-500/30 text-amber-100'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {summary?.questionsCount ?? 0}
              </span>
            </button>

            {/* Keyword search input */}
            <div className="relative min-w-[240px] flex-1 sm:w-72 sm:flex-initial">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm từ khóa trong bình luận..."
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 py-2 pr-8 pl-9 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={clientSort}
              onChange={(e) => setClientSort(e.target.value)}
              aria-label="Sắp xếp kết quả"
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-xs font-medium text-slate-200 outline-none focus:border-indigo-500"
            >
              <option value="default">Thứ tự gốc</option>
              <option value="likes">Nhiều Like nhất</option>
              <option value="replies">Nhiều Reply nhất</option>
            </select>

            <span className="text-xs text-slate-400">
              Hiển thị <strong className="text-white">{filteredComments.length}</strong> /{' '}
              {comments.length}
            </span>

            <button
              type="button"
              onClick={handleAnalyzeCommentsAi}
              disabled={comments.length === 0 || aiLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-fuchsia-600/20 transition hover:from-violet-500 hover:to-fuchsia-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {aiLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang tổng hợp AI...
                </>
              ) : (
                <>
                  <Bot className="h-3.5 w-3.5" />
                  AI Tổng hợp Pain Points
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredComments.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Xuất CSV
            </button>
          </div>
        </div>
      )}

      {/* AI Insights Card (above comments list) */}
      {aiPanelVisible && (
        <div className="overflow-hidden rounded-2xl border border-violet-500/35 bg-gradient-to-br from-violet-950/40 via-slate-900/90 to-fuchsia-950/30 shadow-xl shadow-black/25">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-500/20 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-fuchsia-400" />
              <h3 className="text-sm font-bold text-white">
                AI Insights - Pain Points &amp; Ý tưởng Video
              </h3>
              {aiMeta?.model && (
                <span className="rounded-md border border-violet-500/30 bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                  {aiMeta.model}
                </span>
              )}
              {aiMeta && (
                <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200">
                  Phân tích {aiMeta.analyzedCount} bình luận ({aiMeta.prioritizedQuestions} câu hỏi ưu tiên)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {aiAnalysis && !aiLoading && (
                <button
                  type="button"
                  onClick={handleCopyAiAnalysis}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-500/35 bg-fuchsia-500/15 px-3 py-1.5 text-xs font-semibold text-fuchsia-200 transition hover:bg-fuchsia-500/25 cursor-pointer"
                >
                  {aiCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Đã copy phân tích!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy phân tích
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setAiPanelExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                {aiPanelExpanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Thu gọn
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Mở rộng
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setAiPanelVisible(false)}
                aria-label="Đóng khung AI Insights"
                className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900/80 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {aiPanelExpanded && (
            <div className="p-5">
              {aiLoading && (
                <div className="flex items-center gap-3 rounded-xl border border-violet-500/25 bg-slate-950/75 p-4 text-sm text-violet-200">
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-fuchsia-400" />
                  <span>
                    Gemini AI đang tổng hợp Top 5 nỗi đau (Pain Points), câu hỏi lặp lại, cảm xúc khán giả và đề xuất 5 ý tưởng video mới...
                  </span>
                </div>
              )}

              {!aiLoading && aiError && (
                <div
                  className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${
                    aiMissingKey
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {aiMissingKey ? (
                    <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                  )}
                  <div className="space-y-1">
                    <p className="font-semibold">{aiError}</p>
                    {aiMissingKey && (
                      <p className="text-xs text-amber-200/90">
                        Vui lòng mở file <code className="rounded bg-slate-900 px-1.5 py-0.5 text-amber-200">backend/.env</code>, thêm API key lấy từ{' '}
                        <a
                          href="https://aistudio.google.com/apikey"
                          target="_blank"
                          rel="noreferrer"
                          className="underline hover:text-white"
                        >
                          Google AI Studio
                        </a>{' '}
                        vào biến <code className="rounded bg-slate-900 px-1.5 py-0.5 text-amber-200">GEMINI_API_KEY=...</code> rồi khởi động lại backend để bật tính năng phân tích AI.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {!aiLoading && aiAnalysis && (
                <div className="max-h-[34rem] overflow-y-auto rounded-xl border border-violet-500/20 bg-slate-950/85 p-5">
                  <AiMarkdown content={aiAnalysis} />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Comments Feed */}
      {comments.length > 0 && (
        <div className="space-y-3">
          {filteredComments.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
              Không tìm thấy bình luận nào khớp với bộ lọc hiện tại.
            </div>
          ) : (
            filteredComments.map((comment) => (
              <article
                key={comment.id}
                className={`rounded-2xl border p-4 transition ${
                  comment.isQuestion
                    ? 'border-amber-500/30 bg-slate-900/85 hover:border-amber-500/50'
                    : 'border-slate-800 bg-slate-900/65 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Avatar */}
                  {comment.authorThumbnail ? (
                    <img
                      src={comment.authorThumbnail}
                      alt={comment.author}
                      loading="lazy"
                      className="h-9 w-9 shrink-0 rounded-full border border-slate-700 object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-xs font-bold text-indigo-300">
                      {(comment.author || '?').slice(0, 1).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    {/* Meta Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            comment.authorIsChannelOwner
                              ? 'rounded-md bg-indigo-500/20 px-2 py-0.5 text-indigo-300'
                              : 'text-slate-200'
                          }`}
                        >
                          {renderHighlightedText(comment.author, searchQuery)}
                        </span>
                        {comment.published && (
                          <span className="text-slate-500">{comment.published}</span>
                        )}
                        {comment.isPinned && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                            <Pin className="h-2.5 w-2.5" />
                            Pinned
                          </span>
                        )}
                        {comment.isHearted && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                            <Heart className="h-2.5 w-2.5 fill-current" />
                            Hearted
                          </span>
                        )}
                      </div>

                      {comment.isQuestion && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                            <HelpCircle className="h-3 w-3" />
                            Question / Pain Point
                          </span>
                          {Array.isArray(comment.matchedTriggers) &&
                            comment.matchedTriggers.slice(0, 3).map((trigger) => (
                              <span
                                key={trigger}
                                className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300/90"
                              >
                                {trigger}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>

                    {/* Comment Text */}
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
                      {renderHighlightedText(comment.text, searchQuery)}
                    </p>

                    {/* Engagement Footer */}
                    <div className="mt-3 flex items-center gap-4 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <ThumbsUp className="h-3.5 w-3.5 text-slate-500" />
                        {formatNumber(comment.likes)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MessageCircle className="h-3.5 w-3.5 text-slate-500" />
                        {formatNumber(comment.replyCount)} phản hồi
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* Empty State */}
      {!loading && comments.length === 0 && !error && (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-400">
            <MessageSquareText className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-white">
            Khai thác câu hỏi &amp; Pain points từ bình luận YouTube
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-400">
            Nhập URL video đối thủ hoặc video chủ đề bạn quan tâm để quét top bình luận, lọc nhanh các câu hỏi người xem đang thắc mắc và xuất CSV chuẩn Excel.
          </p>
        </div>
      )}
    </section>
  );
}
