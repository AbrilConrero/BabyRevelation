import { resolve } from 'node:path';
import express from 'express';
import { pool } from './db.js';
import { createApp } from './app.js';
const app = createApp(pool);
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(resolve('dist')));
  app.get('*', (_req, res) => res.sendFile(resolve('dist/index.html')));
}
const host = process.env.HOST ?? '192.168.0.146';
const port = Number(process.env.PORT ?? 3001);
const server = app.listen(port, host, () => console.log(`API lista en http://${host}:${port}`));
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => { server.closeAllConnections(); server.close(() => { void pool.end(); }); });
