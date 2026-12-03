import type { Color, PieceOn, PieceType, Square } from './types'

// Kept here rather than imported, so the check scripts can run this file in Node directly.
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

/**
 * FEN as plain data, for the board editor and for games that start from a
 * set-up position. No chess.js here: the legality checks live in rules.ts.
 */

/** Rank 8 first, file a first, like chess.js's board(). */
export type Grid = (PieceOn | null)[][]

export interface Castling {
  K: boolean
  Q: boolean
  k: boolean
  q: boolean
}

export interface Setup {
  grid: Grid
  turn: Color
  castling: Castling
  ep: Square | null
  halfmove: number
  fullmove: number
}

export const START_SETUP_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1'

const emptyGrid = (): Grid => Array.from({ length: 8 }, () => Array<PieceOn | null>(8).fill(null))

/** Read a FEN loosely (any board, missing fields get defaults). Null when the board part is not 8 ranks of 8. */
export function parseFen(fen: string): Setup | null {
  const [board, turn = 'w', castling = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/)
  if (!board) return null
  const ranks = board.split('/')
  if (ranks.length !== 8) return null
  const grid = emptyGrid()
  for (let r = 0; r < 8; r++) {
    let f = 0
    for (const ch of ranks[r]) {
      if (/[1-8]/.test(ch)) f += Number(ch)
      else if (/[pnbrqkPNBRQK]/.test(ch)) {
        if (f > 7) return null
        grid[r][f++] = { type: ch.toLowerCase() as PieceType, color: ch === ch.toUpperCase() ? 'w' : 'b' }
      } else return null
    }
    if (f !== 8) return null
  }
  return {
    grid,
    turn: turn === 'b' ? 'b' : 'w',
    castling: { K: castling.includes('K'), Q: castling.includes('Q'), k: castling.includes('k'), q: castling.includes('q') },
    ep: /^[a-h][36]$/.test(ep) ? ep : null,
    halfmove: Math.max(0, Number.parseInt(half, 10) || 0),
    fullmove: Math.max(1, Number.parseInt(full, 10) || 1),
  }
}

const at = (grid: Grid, sq: Square): PieceOn | null => grid[8 - Number(sq[1])][FILES.indexOf(sq[0] as (typeof FILES)[number])] ?? null
const is = (p: PieceOn | null, color: Color, type: PieceType) => !!p && p.color === color && p.type === type

/** Whether a castling right fits the pieces: king and that rook still on their home squares. */
export function castlingFits(grid: Grid, right: keyof Castling): boolean {
  const c: Color = right === right.toUpperCase() ? 'w' : 'b'
  const rank = c === 'w' ? '1' : '8'
  const rookFile = right.toLowerCase() === 'k' ? 'h' : 'a'
  return is(at(grid, `e${rank}`), c, 'k') && is(at(grid, `${rookFile}${rank}`), c, 'r')
}

/**
 * En-passant squares that fit the board: behind an enemy pawn that could just
 * have moved two squares, with both squares it passed empty.
 */
export function epSquares(grid: Grid, turn: Color): Square[] {
  const out: Square[] = []
  // The pawn that just moved belongs to the side NOT to move.
  const mover: Color = turn === 'w' ? 'b' : 'w'
  const pawnRank = mover === 'b' ? '5' : '4'
  const passed = mover === 'b' ? '6' : '3'
  const from = mover === 'b' ? '7' : '2'
  for (const f of FILES) {
    if (is(at(grid, `${f}${pawnRank}`), mover, 'p') && !at(grid, `${f}${passed}`) && !at(grid, `${f}${from}`)) out.push(`${f}${passed}`)
  }
  return out
}

/** Write a FEN. Castling rights and the en-passant square that do not fit the pieces are dropped. */
export function buildFen(s: Setup): string {
  const board = s.grid
    .map((rank) => {
      let out = ''
      let gap = 0
      for (const p of rank) {
        if (!p) {
          gap++
          continue
        }
        if (gap) out += gap
        gap = 0
        out += p.color === 'w' ? p.type.toUpperCase() : p.type
      }
      return gap ? out + gap : out
    })
    .join('/')
  const rights = (['K', 'Q', 'k', 'q'] as const).filter((r) => s.castling[r] && castlingFits(s.grid, r)).join('') || '-'
  const ep = s.ep && epSquares(s.grid, s.turn).includes(s.ep) ? s.ep : '-'
  return `${board} ${s.turn} ${rights} ${ep} ${s.halfmove} ${s.fullmove}`
}

/** Put a piece (or null to clear) on a square, returning a new grid. */
export function place(grid: Grid, sq: Square, piece: PieceOn | null): Grid {
  const next = grid.map((r) => [...r])
  next[8 - Number(sq[1])][FILES.indexOf(sq[0] as (typeof FILES)[number])] = piece
  return next
}

export function pieceAt(grid: Grid, sq: Square): PieceOn | null {
  return at(grid, sq)
}

/** Mirror the board top to bottom and swap colours, so the same position is seen from the other side. */
export function swapColours(s: Setup): Setup {
  const grid = [...s.grid].reverse().map((r) => r.map((p) => (p ? { ...p, color: (p.color === 'w' ? 'b' : 'w') as Color } : null)))
  return { ...s, grid, turn: s.turn === 'w' ? 'b' : 'w', castling: { K: s.castling.k, Q: s.castling.q, k: s.castling.K, q: s.castling.Q }, ep: null }
}

/* ------------------------------------------------------- move numbering */

/** Who moves first and the move number, from a FEN's last fields. */
export function startOf(fen: string): { blackFirst: boolean; first: number } {
  const parts = fen.trim().split(/\s+/)
  return { blackFirst: parts[1] === 'b', first: Math.max(1, Number.parseInt(parts[5] ?? '1', 10) || 1) }
}

export interface MoveRow {
  n: number
  /** 1-based ply indexes into the game's moves; missing on a row that starts with Black. */
  w?: number
  b?: number
}

/** Rows of a move list for `count` plies played from `startFen` (so a game can start with Black, or at move 30). */
export function moveRows(count: number, startFen?: string): MoveRow[] {
  const { blackFirst, first } = startFen ? startOf(startFen) : { blackFirst: false, first: 1 }
  const rows: MoveRow[] = []
  let ply = 1
  let n = first
  if (blackFirst && count) {
    rows.push({ n, b: 1 })
    ply = 2
    n++
  }
  for (; ply <= count; ply += 2, n++) rows.push({ n, w: ply, b: ply + 1 <= count ? ply + 1 : undefined })
  return rows
}

/** "12." or "12…" for a ply played from `startFen`. */
export function moveNumberOf(ply: number, startFen?: string): { n: number; white: boolean } {
  const { blackFirst, first } = startFen ? startOf(startFen) : { blackFirst: false, first: 1 }
  const k = ply - 1 + (blackFirst ? 1 : 0)
  return { n: first + Math.floor(k / 2), white: k % 2 === 0 }
}

/** PGN move text: "1. e4 e5 2. Nf3", or "12... Kd7 13. Rc1" from a set-up position. */
export function pgnMovetext(sans: string[], startFen?: string, annotate: (i: number) => string = () => ''): string {
  return sans
    .map((san, i) => {
      const { n, white } = moveNumberOf(i + 1, startFen)
      const text = san + annotate(i)
      return white ? `${n}. ${text}` : i === 0 ? `${n}... ${text}` : text
    })
    .join(' ')
}

/** The two headers a PGN needs when it does not start from the usual position. */
export function setupHeaders(startFen: string): string {
  return startFen.split(' ').slice(0, 4).join(' ') === START_SETUP_FEN.split(' ').slice(0, 4).join(' ') ? '' : `[SetUp "1"]\n[FEN "${startFen}"]\n`
}

/**
 * Plies to add so that the usual "ceil(ply / 2), odd is White" numbering
 * works for a game from `startFen`: 1 when Black moves first, plus two for
 * every move before the start.
 */
export function plyOffset(startFen?: string): number {
  if (!startFen) return 0
  const { blackFirst, first } = startOf(startFen)
  return 2 * (first - 1) + (blackFirst ? 1 : 0)
}
