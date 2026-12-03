import { START_FEN, legalTargets, needsPromotion, positionFromFen, resultOf, tryMove } from './rules'
import type { GameResult, MoveIntent, MoveRecord, Position, Square } from './types'

/**
 * The rules a game is played by, so the board, the game hook and the play
 * pages need not know which game it is. Chess wraps chess.js (rules.ts); Ouk
 * Chatrang wraps ffish (ouk/rules.ts) once its wasm has loaded.
 */
export type Variant = 'chess' | 'ouk'

export interface Rules {
  variant: Variant
  startFen: string
  positionFromFen(fen: string, lastMove?: Position['lastMove']): Position
  legalTargets(fen: string, from: Square): { to: Square; capture: boolean }[]
  /** True when the player must pick a piece (chess promotion). Ouk promotes by itself. */
  needsPromotion(fen: string, intent: MoveIntent): boolean
  tryMove(fen: string, intent: MoveIntent): { record: MoveRecord; fen: string } | null
  /** The game's result after `history`, from `startFen` (Ouk needs the moves for repetition and counting). */
  resultOf(startFen: string, history: MoveRecord[]): GameResult | null
  /** Every legal move in long algebraic notation, for the computer's random share. */
  legalMoves(fen: string): string[]
}

export const chessRules: Rules = {
  variant: 'chess',
  startFen: START_FEN,
  positionFromFen,
  legalTargets,
  needsPromotion,
  tryMove,
  resultOf: (startFen, history) => resultOf(history.length ? history[history.length - 1].fenAfter : startFen),
  legalMoves: (fen) => {
    const out: string[] = []
    const pos = positionFromFen(fen)
    pos.grid.forEach((rank, r) =>
      rank.forEach((p, f) => {
        if (!p || p.color !== pos.turn) return
        const from = `${'abcdefgh'[f]}${8 - r}`
        for (const t of legalTargets(fen, from)) out.push(from + t.to)
      }),
    )
    return out
  },
}
