import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  // Online play: `npm run dev:server` runs the game server on 8787; Vite forwards to it.
  // Keep the browser's Host header: the server only accepts same-origin posts and sockets.
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: false },
      '/ws': { target: 'ws://localhost:8787', ws: true, changeOrigin: false },
    },
  },
  // The opening book (src/analysis/openings.json, ~100 kB gzipped) is its own
  // lazy chunk, loaded only by the review page.
  build: { chunkSizeWarningLimit: 750 },
})
