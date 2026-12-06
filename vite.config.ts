import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const host = process.env.HOST ?? env.HOST ?? '127.0.0.1';
  const port = process.env.PORT ?? env.PORT ?? '3001';
  const proxyHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  return { plugins: [react()], server: { proxy: { '/api': `http://${proxyHost}:${port}` } } };
});
