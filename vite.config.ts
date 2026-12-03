import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Plugin } from 'vite'

/**
 * After a build, write the service worker's precache list into dist/sw.js:
 * every file the app needs offline, and a version that changes with them.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist'
  return {
    name: 'oukplay-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir
    },
    closeBundle() {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name)
          if (statSync(full).isDirectory()) walk(full)
          else files.push('/' + relative(outDir, full).split('\\').join('/'))
        }
      }
      walk(outDir)
      const precache = files.filter((f) => f !== '/sw.js' && !f.endsWith('.map') && !f.endsWith('/maskable.svg')).sort()
      const hash = createHash('sha256')
      for (const f of precache) hash.update(f).update(readFileSync(join(outDir, f)))
      const swPath = join(outDir, 'sw.js')
      const sw = readFileSync(swPath, 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('/*__PRECACHE__*/ []', JSON.stringify(precache))
      writeFileSync(swPath, sw)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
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
