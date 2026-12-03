import { resolve } from 'node:path';
import express from 'express';
import { pool } from './db.js';
import { createApp } from './app.js';
const app = createApp(pool);
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(resolve('dist')));
  app.get('*', (_req, res) => res.sendFile(resolve('dist/index.html')));
}
const server = app.listen(Number(process.env.PORT ?? 3001), () => console.log(`API lista en http://localhost:${process.env.PORT ?? 3001}`));
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => { server.closeAllConnections(); server.close(() => { void pool.end(); }); });
