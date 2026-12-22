import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

// Dev-only preview of the side panel and the companion, with a mocked chrome.* API.
// Not part of the extension: the production build (vite.config.ts) never touches dev/.
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: { alias: { '@': resolve(__dirname, '../src') } },
  css: { postcss: resolve(__dirname, '..') },
  server: { port: 5199, strictPort: true, host: '127.0.0.1' },
});
