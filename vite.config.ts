import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    // Three.js makes the game's script about 670 KB. It loads only when the
    // game is opened, never with the splash in the feed.
    devvit({ client: { build: { chunkSizeWarningLimit: 1024 } } }),
  ],
});
