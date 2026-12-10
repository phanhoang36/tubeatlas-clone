import { useCallback, useEffect, useMemo, useState } from 'react';
import Navbar from './components/Navbar.jsx';
import KeywordGenerator from './components/KeywordGenerator.jsx';
import VideoAnalyzer from './components/VideoAnalyzer.jsx';
import ChannelAnalyzer from './components/ChannelAnalyzer.jsx';
import TrendsAnalyzer from './components/TrendsAnalyzer.jsx';
import TranscriptExtractor from './components/TranscriptExtractor.jsx';
import CommentAnalyzer from './components/CommentAnalyzer.jsx';
import SavedNiches from './components/SavedNiches.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('keywords');
  const [gl, setGl] = useState('US');
  const [hl, setHl] = useState('en');
  const [pendingVideoKeyword, setPendingVideoKeyword] = useState('');

  const [savedItems, setSavedItems] = useState([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, tone = 'success') => {
    setToast({ message, tone, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev && prev.message === message ? null : prev));
    }, 2400);
  }, []);

  const refreshSavedItems = useCallback(async () => {
    setSavedLoading(true);
    try {
      const res = await fetch('/api/saved');
      if (!res.ok) return;
      const data = await res.json();
      setSavedItems(data.items || []);
    } catch {
      // Non-fatal if backend hasn't booted yet
    } finally {
      setSavedLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSavedItems();
  }, [refreshSavedItems]);

  const savedKeySet = useMemo(
    () => new Set(savedItems.map((item) => `${item.type}:${item.item_id}`)),
    [savedItems]
  );

  const handleSaveItem = useCallback(
    async (payload) => {
      try {
        const res = await fetch('/api/saved', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Không thể lưu mục này.');
        }

        const saved = data.item;
        if (saved) {
          setSavedItems((prev) => {
            const exists = prev.some((i) => i.id === saved.id);
            return exists
              ? prev.map((i) => (i.id === saved.id ? saved : i))
              : [saved, ...prev];
          });
          showToast(
            data.alreadyExists
              ? `Đã cập nhật "${saved.title}" trong Đã lưu.`
              : `Đã lưu "${saved.title}" vào Ngách!`,
            'success'
          );
        }
        return true;
      } catch (err) {
        showToast(err.message || 'Lỗi khi lưu vào SQLite.', 'error');
        return false;
      }
    },
    [showToast]
  );

  const handleUpdateSavedNote = useCallback(
    async (id, note) => {
      try {
        const res = await fetch(`/api/saved/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Không thể cập nhật ghi chú.');
        }
        if (data.item) {
          setSavedItems((prev) => prev.map((i) => (i.id === id ? data.item : i)));
        }
        showToast('Đã lưu ghi chú vào cơ sở dữ liệu.', 'success');
        return true;
      } catch (err) {
        showToast(err.message || 'Lỗi khi cập nhật ghi chú.', 'error');
        return false;
      }
    },
    [showToast]
  );

  const handleDeleteSavedItem = useCallback(
    async (id) => {
      try {
        const res = await fetch(`/api/saved/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Không thể xóa mục đã lưu.');
        }
        setSavedItems((prev) => prev.filter((i) => i.id !== id));
        showToast('Đã xóa mục khỏi danh sách Đã lưu.', 'success');
        return true;
      } catch (err) {
        showToast(err.message || 'Lỗi khi xóa mục đã lưu.', 'error');
        return false;
      }
    },
    [showToast]
  );

  const handleAnalyzeKeyword = (keyword) => {
    setPendingVideoKeyword(keyword);
    setActiveTab('videos');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Subtle background glow */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-96 w-[44rem] -translate-x-1/2 rounded-full bg-indigo-600/10 blur-3xl" />
      </div>

      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        savedCount={savedItems.length}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {/* Keep all tabs mounted so switching preserves fetched data */}
        <div className={activeTab === 'keywords' ? 'block' : 'hidden'}>
          <KeywordGenerator
            gl={gl}
            onGlChange={setGl}
            hl={hl}
            onHlChange={setHl}
            onAnalyzeKeyword={handleAnalyzeKeyword}
            savedKeySet={savedKeySet}
            onSaveItem={handleSaveItem}
          />
        </div>

        <div className={activeTab === 'videos' ? 'block' : 'hidden'}>
          <VideoAnalyzer
            gl={gl}
            onGlChange={setGl}
            hl={hl}
            onHlChange={setHl}
            incomingKeyword={pendingVideoKeyword}
            onConsumeIncomingKeyword={() => setPendingVideoKeyword('')}
            savedKeySet={savedKeySet}
            onSaveItem={handleSaveItem}
          />
        </div>

        <div className={activeTab === 'channel' ? 'block' : 'hidden'}>
          <ChannelAnalyzer
            gl={gl}
            hl={hl}
            savedKeySet={savedKeySet}
            onSaveItem={handleSaveItem}
          />
        </div>

        <div className={activeTab === 'trends' ? 'block' : 'hidden'}>
          <TrendsAnalyzer savedKeySet={savedKeySet} onSaveItem={handleSaveItem} />
        </div>

        <div className={activeTab === 'transcript' ? 'block' : 'hidden'}>
          <TranscriptExtractor gl={gl} hl={hl} />
        </div>

        <div className={activeTab === 'comments' ? 'block' : 'hidden'}>
          <CommentAnalyzer gl={gl} hl={hl} />
        </div>

        <div className={activeTab === 'saved' ? 'block' : 'hidden'}>
          <SavedNiches
            items={savedItems}
            loading={savedLoading}
            onRefresh={refreshSavedItems}
            onUpdateNote={handleUpdateSavedNote}
            onDeleteItem={handleDeleteSavedItem}
            onAnalyzeKeyword={handleAnalyzeKeyword}
          />
        </div>
      </main>

      {/* Subtle floating toast */}
      {toast && (
        <div
          role="status"
          className={`fixed right-5 bottom-5 z-50 max-w-sm rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
            toast.tone === 'error'
              ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
              : 'border-emerald-500/40 bg-slate-900/95 text-emerald-200'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
