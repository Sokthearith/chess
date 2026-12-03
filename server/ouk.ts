/**
 * Ouk Chatrang on the server: ffish for the rules (loaded once, at boot) and
 * Fairy-Stockfish for the computer opponent. The engine build needs threads
 * (SharedArrayBuffer), which browsers only allow on cross-origin-isolated
 * pages, so it runs here instead, started on first use, one search at a time.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import * as ffishModule from 'ffish-es6'
import { OUK_START_FEN, OUK_VARIANT, type Ffish } from '../src/game/ouk/core.ts'

const require = createRequire(import.meta.url)

// ffish.js is an ES module without "type": "module"; Node loads it as one, TypeScript reads it as CommonJS.
const Module = (ffishModule as unknown as { default: (opts: object) => Promise<unknown> }).default
// ffish prints its own complaints about bad FENs; the callers already handle the failure.
export const ff = (await Module({ wasmBinary: readFileSync(require.resolve('ffish-es6/ffish.wasm')), print: () => {}, printErr: () => {} })) as Ffish

/** True for a FEN ffish accepts as an Ouk position. */
export function validOukFen(fen: string): boolean {
  if (typeof fen !== 'string' || fen.length > 120) return false
  try {
    return ff.validateFen(fen, OUK_VARIANT) === 1
  } catch {
    return false
  }
}

interface Engine {
  postMessage(cmd: string): void
  addMessageListener(fn: (line: string) => void): void
}

interface Search {
  fen: string
  skill: number
  depth?: number
  movetime?: number
  resolve: (move: string | null) => void
}

const QUEUE_MAX = 12
const MOVETIME_MAX = 1500
const DEPTH_MAX = 12
const SEARCH_TIMEOUT_MS = 8000

let engine: Promise<Engine> | null = null
let busy: Search | null = null
let onBest: ((line: string) => void) | null = null
const queue: Search[] = []

function startEngine(): Promise<Engine> {
  if (engine) return engine
  const dir = dirname(require.resolve('fairy-stockfish-nnue.wasm/stockfish.js'))
  const Stockfish = require('fairy-stockfish-nnue.wasm/stockfish.js') as (opts: object) => Promise<Engine>
  engine = Stockfish({ wasmBinary: readFileSync(join(dir, 'stockfish.wasm')), locateFile: (f: string) => join(dir, f) }).then((sf) => {
    sf.addMessageListener((line) => {
      if (line.startsWith('bestmove')) onBest?.(line)
    })
    sf.postMessage('uci')
    sf.postMessage(`setoption name UCI_Variant value ${OUK_VARIANT}`)
    sf.postMessage('setoption name Use NNUE value false')
    sf.postMessage('setoption name Threads value 1')
    sf.postMessage('setoption name Hash value 16')
    return sf
  })
  engine.catch(() => {
    engine = null
  })
  return engine
}

async function next() {
  if (busy || !queue.length) return
  const s = queue.shift()!
  busy = s
  let sf: Engine
  try {
    sf = await startEngine()
  } catch {
    busy = null
    s.resolve(null)
    void next()
    return
  }
  const done = (move: string | null) => {
    clearTimeout(timer)
    onBest = null
    busy = null
    s.resolve(move)
    void next()
  }
  const timer = setTimeout(() => {
    sf.postMessage('stop')
    // Give the engine a moment to answer the stop; if it never does, give up on this search.
    setTimeout(() => busy === s && done(null), 1000)
  }, SEARCH_TIMEOUT_MS)
  onBest = (line) => {
    const m = line.split(' ')[1]
    done(m && m !== '(none)' ? m : null)
  }
  sf.postMessage(`setoption name Skill Level value ${s.skill}`)
  sf.postMessage('ucinewgame')
  sf.postMessage(`position fen ${s.fen}`)
  sf.postMessage(s.movetime ? `go movetime ${s.movetime}` : `go depth ${s.depth ?? 6}`)
}

/**
 * The engine's move in an Ouk position, or null when it cannot answer (the
 * queue is full, or the engine failed to load). `skill` is -20..20.
 */
export function oukBestMove(fen: string, opts: { skill: number; depth?: number; movetime?: number }): Promise<string | null> | null {
  if (queue.length >= QUEUE_MAX) return null
  return new Promise((resolve) => {
    queue.push({
      fen,
      skill: Math.max(-20, Math.min(20, Math.round(opts.skill))),
      depth: opts.depth ? Math.max(1, Math.min(DEPTH_MAX, Math.round(opts.depth))) : undefined,
      movetime: opts.movetime ? Math.max(50, Math.min(MOVETIME_MAX, Math.round(opts.movetime))) : undefined,
      resolve,
    })
    void next()
  })
}

export { OUK_START_FEN }
