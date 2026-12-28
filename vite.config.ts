import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { ROUTES, headersFile } from './server/web.ts';
import { GAME_NAME } from './shared/rules.ts';

export default defineConfig({
  root: 'client',
  build: { outDir: '../dist', emptyOutDir: true },
  plugins: [
    react(),
    { name: 'game-name', transformIndexHtml: (html) => html.replaceAll('%GAME_NAME%', GAME_NAME) },
    {
      name: 'cloudflare-files',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile() });
        this.emitFile({ type: 'asset', fileName: '_routes.json', source: JSON.stringify({ version: 1, include: ROUTES, exclude: [] }) });
      },
    },
  ],
  server: { host: true, proxy: { '/ws': { target: 'ws://localhost:3000', ws: true } } },
  test: { root: '.', include: ['tests/*.test.ts'] },
});
