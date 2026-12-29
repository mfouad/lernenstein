import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { aiGlosses } from './scripts/ai/devServer.ts';
import { lrclibPublisher } from './scripts/lrclibServer.ts';
import { libraryFile } from './scripts/libraryServer.ts';
import { ownLyricsFiles } from './scripts/lyricsServer.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), aiGlosses(), libraryFile(), lrclibPublisher(), ownLyricsFiles()],
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
