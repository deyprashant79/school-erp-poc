import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import authRoutes from './routes/auth.js';
import superAdminRoutes from './routes/superAdmin.js';
import schoolRoutes from './routes/school.js';
import { pool } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check (for Cloud Run / uptime probes)
app.get('/api/health', async (_req, res) => {
  try {
    const r = await pool.query('SELECT current_user AS db_role, version() AS pg_version');
    res.json({
      status: 'ok',
      db: 'connected',
      dbRole: r.rows[0].db_role,
      pgVersion: r.rows[0].pg_version.split(' ').slice(0, 2).join(' '),
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/super-admin', superAdminRoutes);
app.use('/api/school', schoolRoutes);

// Serve built Vite React frontend in production
const distPath = path.resolve(__dirname, '../dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[API ERROR]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`CloudBase School ERP API running on http://localhost:${PORT}`);
});
