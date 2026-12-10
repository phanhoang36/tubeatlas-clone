import express from 'express';
import cors from 'cors';
import keywordsRouter from './routes/keywords.js';
import videosRouter from './routes/videos.js';
import channelRouter from './routes/channel.js';
import trendsRouter from './routes/trends.js';
import transcriptRouter from './routes/transcript.js';
import commentsRouter from './routes/comments.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'tubeatlas-clone-backend', timestamp: new Date().toISOString() });
});

app.use('/api/keywords', keywordsRouter);
app.use('/api/videos', videosRouter);
app.use('/api/channel', channelRouter);
app.use('/api/trends', trendsRouter);
app.use('/api/transcript', transcriptRouter);
app.use('/api/comments', commentsRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

app.listen(PORT, () => {
  console.log(`TubeAtlas Clone Backend running at http://localhost:${PORT}`);
});
