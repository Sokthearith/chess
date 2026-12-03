/**
 * The rules of one online game, behind one small interface so the game room
 * does not care which game it is: chess (chess.js) or Ouk Chatrang (ffish).
 */
import { Chess } from 'chess.js'
import type { EndReason, Side, Variant } from '../src/online/protocol.ts'
import { OukGame } from '../src/game/ouk/core.ts'
import { ff } from './ouk.ts'

export interface Referee {
  readonly turn: Side
  /** Plays a move given in long algebraic notation; false if it is not legal (nothing changes). */
  play(uci: string): boolean
  /** How the game ended after the last move, or null while it goes on. */
  outcome(): { winner: Side | null; reason: EndReason } | null
  /** True when this side alone could never mate: a flag against it is a draw. */
  cannotMate(side: Side): boolean
  dispose(): void
}

const CHESS_UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/

class ChessReferee implements Referee {
  chess = new Chess()

  get turn(): Side {
    return this.chess.turn()
  }

  play(uci: string): boolean {
    if (!CHESS_UCI.test(uci)) return false
    try {
      this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      return true
    } catch {
      return false
    }
  }

  outcome(): { winner: Side | null; reason: EndReason } | null {
    const c = this.chess
    if (c.isCheckmate()) return { winner: c.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' }
    if (c.isStalemate()) return { winner: null, reason: 'stalemate' }
    if (c.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' }
    if (c.isThreefoldRepetition()) return { winner: null, reason: 'repetition' }
    if (c.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty-move' }
    return null
  }

  /** A bare king, or king and one minor piece. */
  cannotMate(side: Side): boolean {
    const pieces = this.chess
      .board()
      .flat()
      .filter((p) => p && p.color === side && p.type !== 'k')
    if (pieces.length === 0) return true
    return pieces.length === 1 && (pieces[0]!.type === 'b' || pieces[0]!.type === 'n')
  }

  dispose() {}
}

class OukReferee implements Referee {
  game = new OukGame(ff)

  get turn(): Side {
    return this.game.turn
  }

  play(uci: string): boolean {
    return this.game.play(uci)
  }

  outcome() {
    return this.game.outcome()
  }

  cannotMate(side: Side): boolean {
    return this.game.cannotMate(side)
  }

  dispose() {
    this.game.dispose()
  }
}

export function referee(variant: Variant): Referee {
  return variant === 'ouk' ? new OukReferee() : new ChessReferee()
}
