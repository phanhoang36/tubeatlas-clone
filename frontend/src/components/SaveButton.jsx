import { useState } from 'react';
import { Bookmark, BookmarkCheck, Loader2 } from 'lucide-react';

export default function SaveButton({
  saved = false,
  onSave,
  label = 'Lưu',
  savedLabel = 'Đã lưu',
  className = '',
}) {
  const [saving, setSaving] = useState(false);

  const handleClick = async () => {
    if (saving || !onSave) return;
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={saving}
      title={saved ? 'Đã lưu vào Ngách (nhấn để cập nhật chỉ số mới nhất)' : 'Lưu vào Ngách'}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer disabled:opacity-60 ${
        saved
          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
          : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-indigo-500/50 hover:bg-indigo-500/15 hover:text-indigo-200'
      } ${className}`}
    >
      {saving ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : saved ? (
        <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" />
      ) : (
        <Bookmark className="h-3.5 w-3.5" />
      )}
      <span>{saved ? savedLabel : label}</span>
    </button>
  );
}
