import express from 'express';
import cors from 'cors';
import keywordsRouter from './routes/keywords.js';
import videosRouter from './routes/videos.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'tubeatlas-clone-backend', timestamp: new Date().toISOString() });
});

app.use('/api/keywords', keywordsRouter);
app.use('/api/videos', videosRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

app.listen(PORT, () => {
  console.log(`TubeAtlas Clone Backend running at http://localhost:${PORT}`);
});
