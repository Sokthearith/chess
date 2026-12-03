import type { Rules } from '../variants'
import type { Color, GameResult, PieceOn, PieceType, Position, Square } from '../types'
import { OUK_START_FEN, OukGame, withOukGame, type Ffish, type OukOutcome } from './core'

/**
 * Ouk Chatrang for the browser: the `Rules` the game hook and board use, on
 * ffish. FENs keep promoted fish marked ("M~"), so the board can draw them.
 * On the board, Ouk pieces sit in the chess piece slots: neang in the queen's,
 * kol in the bishop's (Board draws them with the Ouk set).
 */

const SLOT: Record<string, PieceType> = { k: 'k', m: 'q', s: 'b', n: 'n', r: 'r', p: 'p' }

function gridOf(fen: string): (PieceOn | null)[][] {
  const rows = (fen.split(' ')[0] ?? '').split('/')
  return rows.map((row) => {
    const out: (PieceOn | null)[] = []
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]!
      if (/\d/.test(ch)) {
        // Ranks hold at most 8 squares, so one digit is enough.
        for (let n = 0; n < Number(ch); n++) out.push(null)
        continue
      }
      if (ch === '~') {
        const last = out[out.length - 1]
        if (last) last.promoted = true
        continue
      }
      const type = SLOT[ch.toLowerCase()]
      out.push(type ? { type, color: ch === ch.toUpperCase() ? 'w' : 'b' } : null)
    }
    while (out.length < 8) out.push(null)
    return out.slice(0, 8)
  })
}

const at = (grid: (PieceOn | null)[][], sq: Square) => grid[8 - Number(sq[1])]?.['abcdefgh'.indexOf(sq[0]!)] ?? null

const REASONS: Record<OukOutcome['reason'], { status: GameResult['status']; reason: string }> = {
  checkmate: { status: 'checkmate', reason: 'checkmate' },
  stalemate: { status: 'stalemate', reason: 'stalemate' },
  insufficient: { status: 'draw', reason: 'insufficient material' },
  repetition: { status: 'draw', reason: 'threefold repetition' },
  counting: { status: 'draw', reason: 'counting rule' },
}

export function makeOukRules(ff: Ffish): Rules {
  const game = (fen: string) => new OukGame(ff, fen)
  return {
    variant: 'ouk',
    startFen: OUK_START_FEN,
    positionFromFen(fen, lastMove = null): Position {
      const grid = gridOf(fen)
      const turn: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w'
      const g = game(fen)
      let checkSquare: Square | null = null
      try {
        if (g.isCheck()) {
          grid.forEach((rank, r) =>
            rank.forEach((p, f) => {
              if (p?.type === 'k' && p.color === turn) checkSquare = `${'abcdefgh'[f]}${8 - r}`
            }),
          )
        }
      } finally {
        g.dispose()
      }
      return { fen, grid, turn, lastMove, checkSquare }
    },
    legalTargets(fen, from) {
      const g = game(fen)
      try {
        const grid = gridOf(fen)
        const seen = new Map<string, boolean>()
        for (const m of g.legal()) if (m.startsWith(from)) seen.set(m.slice(2, 4), !!at(grid, m.slice(2, 4)))
        return [...seen].map(([to, capture]) => ({ to, capture }))
      } finally {
        g.dispose()
      }
    },
    needsPromotion: () => false,
    tryMove(fen, intent) {
      const g = game(fen)
      try {
        const uci = g.resolve(intent.from, intent.to)
        if (!uci) return null
        const san = g.san(uci)
        const grid = gridOf(fen)
        const mover = at(grid, intent.from)
        const taken = at(grid, intent.to)
        if (!mover || !g.play(uci)) return null
        const fenAfter = g.displayFen()
        return {
          record: { san, from: intent.from, to: intent.to, color: mover.color, captured: taken?.type, fenAfter, uci },
          fen: fenAfter,
        }
      } finally {
        g.dispose()
      }
    },
    resultOf(startFen, history) {
      const out = withOukGame(ff, startFen, history.map((h) => h.uci ?? h.from + h.to), (g) => g.outcome())
      if (!out) return null
      const r = REASONS[out.reason]
      return { status: r.status, winner: out.winner, reason: r.reason }
    },
    legalMoves(fen) {
      const g = game(fen)
      try {
        return g.legal()
      } finally {
        g.dispose()
      }
    },
  }
}
