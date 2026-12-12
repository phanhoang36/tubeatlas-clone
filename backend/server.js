import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import keywordsRouter from './routes/keywords.js';
import videosRouter from './routes/videos.js';
import channelRouter from './routes/channel.js';
import trendsRouter from './routes/trends.js';
import transcriptRouter from './routes/transcript.js';
import commentsRouter from './routes/comments.js';
import savedRouter from './routes/saved.js';
import aiRouter from './routes/ai.js';
import { getProxyUrl } from './utils/proxy.js';
import { DB_PATH } from './utils/db.js';
import { getGeminiModel, isGeminiConfigured } from './utils/geminiClient.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'tubeatlas-clone-backend',
    proxyEnabled: Boolean(getProxyUrl()),
    geminiConfigured: isGeminiConfigured(),
    geminiModel: getGeminiModel(),
    database: DB_PATH,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/keywords', keywordsRouter);
app.use('/api/videos', videosRouter);
app.use('/api/channel', channelRouter);
app.use('/api/trends', trendsRouter);
app.use('/api/transcript', transcriptRouter);
app.use('/api/comments', commentsRouter);
app.use('/api/saved', savedRouter);
app.use('/api/ai', aiRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

app.listen(PORT, () => {
  console.log(`TubeAtlas Clone Backend running at http://localhost:${PORT}`);
});
