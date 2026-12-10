import { useState } from 'react';
import Navbar from './components/Navbar.jsx';
import KeywordGenerator from './components/KeywordGenerator.jsx';
import VideoAnalyzer from './components/VideoAnalyzer.jsx';
import ChannelAnalyzer from './components/ChannelAnalyzer.jsx';
import TrendsAnalyzer from './components/TrendsAnalyzer.jsx';
import TranscriptExtractor from './components/TranscriptExtractor.jsx';
import CommentAnalyzer from './components/CommentAnalyzer.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('keywords');
  const [gl, setGl] = useState('US');
  const [hl, setHl] = useState('en');
  const [pendingVideoKeyword, setPendingVideoKeyword] = useState('');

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

      <Navbar activeTab={activeTab} onTabChange={setActiveTab} />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {/* Keep all tabs mounted so switching preserves fetched data */}
        <div className={activeTab === 'keywords' ? 'block' : 'hidden'}>
          <KeywordGenerator
            gl={gl}
            onGlChange={setGl}
            hl={hl}
            onHlChange={setHl}
            onAnalyzeKeyword={handleAnalyzeKeyword}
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
          />
        </div>

        <div className={activeTab === 'channel' ? 'block' : 'hidden'}>
          <ChannelAnalyzer gl={gl} hl={hl} />
        </div>

        <div className={activeTab === 'trends' ? 'block' : 'hidden'}>
          <TrendsAnalyzer />
        </div>

        <div className={activeTab === 'transcript' ? 'block' : 'hidden'}>
          <TranscriptExtractor gl={gl} hl={hl} />
        </div>

        <div className={activeTab === 'comments' ? 'block' : 'hidden'}>
          <CommentAnalyzer gl={gl} hl={hl} />
        </div>
      </main>
    </div>
  );
}
