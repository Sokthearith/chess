/**
 * Ouk Chatrang (Cambodian chess) on top of ffish, Fairy-Stockfish's rules
 * library (variant "cambodian"). Shared by the browser and the game server, so
 * it imports nothing: the caller loads ffish and passes it in.
 *
 * Pieces in ffish's FEN: k king (sdech), m neang (met), s kol, n horse (ses),
 * r boat (tuk), p fish (trey); a promoted fish is "m~" with promoted shown.
 * Fairy-Stockfish enforces the whole rule set, the counting rule included:
 * a game that would end by counting ends through isGameOver(true).
 */

export interface FfishBoard {
  legalMoves(): string
  push(uci: string): boolean
  pop(): void
  fen(showPromoted?: boolean): string
  turn(): boolean
  isCheck(): boolean
  isGameOver(claimDraw?: boolean): boolean
  isInsufficientMaterial(): boolean
  result(claimDraw?: boolean): string
  sanMove(uci: string): string
  isCapture(uci: string): boolean
  delete(): void
}

export interface Ffish {
  Board: new (variant?: string, fen?: string, is960?: boolean) => FfishBoard
  validateFen(fen: string, variant?: string): number
}

export const OUK_VARIANT = 'cambodian'
export const OUK_START_FEN = 'rnsmksnr/8/pppppppp/8/8/PPPPPPPP/8/RNSKMSNR w DEde - 0 1'
/** An Ouk move: a fish reaching the sixth rank carries an "m" (it becomes a neang). */
export const OUK_UCI_RE = /^[a-h][1-8][a-h][1-8]m?$/

export type OukSide = 'w' | 'b'
export type OukReason = 'checkmate' | 'stalemate' | 'insufficient' | 'repetition' | 'counting'
export interface OukOutcome {
  winner: OukSide | null
  reason: OukReason
}

/** The counting rule's state, read from the FEN: plies counted so far and the limit, or null when no count runs. */
export function countOf(fen: string): { ply: number; limit: number } | null {
  const f = fen.split(' ')
  // While a count runs, ffish writes "<limit> <ply>" where the en-passant square and half-move clock would be.
  if (f.length < 6 || !/^\d+$/.test(f[3] ?? '')) return null
  const limit = Number(f[3])
  const ply = Number(f[4])
  return limit > 0 ? { ply, limit } : null
}

/** Moves (not plies) the side that is ahead has left before the count draws the game. */
export function countMovesLeft(fen: string): number | null {
  const c = countOf(fen)
  return c ? Math.max(0, Math.ceil((c.limit - c.ply) / 2)) : null
}

/**
 * One game, move by move. Must be closed with `dispose()` (ffish boards live
 * in wasm memory and are not garbage-collected).
 */
export class OukGame {
  private board: FfishBoard
  readonly moves: string[] = []

  constructor(ff: Ffish, startFen: string = OUK_START_FEN) {
    this.board = new ff.Board(OUK_VARIANT, startFen)
  }

  get turn(): OukSide {
    return this.board.turn() ? 'w' : 'b'
  }

  fen(): string {
    return this.board.fen()
  }

  /** With promoted fish shown as "m~", for drawing. */
  displayFen(): string {
    return this.board.fen(true)
  }

  legal(): string[] {
    const s = this.board.legalMoves().trim()
    return s ? s.split(' ') : []
  }

  /** The full move for a from-to pair, adding the promotion mark when the move needs one. */
  resolve(from: string, to: string): string | null {
    return this.legal().find((m) => m.slice(0, 4) === from + to) ?? null
  }

  san(uci: string): string {
    return this.board.sanMove(uci)
  }

  isCapture(uci: string): boolean {
    return this.board.isCapture(uci)
  }

  isCheck(): boolean {
    return this.board.isCheck()
  }

  /** Plays a legal move; false (and nothing changes) otherwise. */
  play(uci: string): boolean {
    if (!OUK_UCI_RE.test(uci) || !this.legal().includes(uci)) return false
    this.board.push(uci)
    this.moves.push(uci)
    return true
  }

  undo(): void {
    if (!this.moves.length) return
    this.board.pop()
    this.moves.pop()
  }

  outcome(): OukOutcome | null {
    const b = this.board
    if (!this.legal().length) {
      // No legal move: mate if in check, otherwise stalemate (a draw in Ouk).
      return b.isCheck() ? { winner: this.turn === 'w' ? 'b' : 'w', reason: 'checkmate' } : { winner: null, reason: 'stalemate' }
    }
    if (b.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' }
    if (!b.isGameOver(true)) return null
    const c = countOf(b.fen())
    return { winner: null, reason: c && c.ply > c.limit ? 'counting' : 'repetition' }
  }

  /** True when this side alone could never mate (a bare king, or a king and one horse). */
  cannotMate(side: OukSide): boolean {
    const board = this.board.fen().split(' ')[0] ?? ''
    const mine = [...board].filter((ch) => /[a-z]/i.test(ch) && (side === 'w' ? ch === ch.toUpperCase() : ch === ch.toLowerCase()) && ch.toLowerCase() !== 'k')
    return mine.length === 0 || (mine.length === 1 && mine[0]!.toLowerCase() === 'n')
  }

  dispose(): void {
    this.board.delete()
  }
}

/** Replays `moves` from `startFen` and hands the game to `fn`, then frees it. */
export function withOukGame<T>(ff: Ffish, startFen: string, moves: readonly string[], fn: (g: OukGame) => T): T {
  const g = new OukGame(ff, startFen)
  try {
    for (const m of moves) if (!g.play(m)) break
    return fn(g)
  } finally {
    g.dispose()
  }
}
