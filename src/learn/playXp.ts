/**
 * The XP rules for games, with no imports so `npm run check:rewards` can run
 * them under node. `play.ts` applies them (DESIGN.md §19).
 */

export const GAME_XP_PER_DAY = 60
/** Plies in ten full moves, counting White's tenth. */
const MIN_PLIES = 19

export interface GameOutcome {
  mode: 'computer' | 'online'
  result: 'win' | 'draw' | 'loss'
  /** Computer level, 1 to 8. */
  level?: number
  plies: number
  mate: boolean
  /** You resigned (as opposed to losing on the board or the clock). */
  resigned: boolean
  /** A hint or a takeback was used. */
  assisted: boolean
}

export interface GamePay {
  xp: number
  /** One line for the result card. */
  note: string
}

/** What a game is worth before the daily cap: pure, so it can be checked on its own. */
export interface GameWorth {
  /** Everything the game is worth, bonus included. */
  xp: number
  /** The once-per-level first-win bonus. It cannot be farmed, so the daily cap leaves it alone. */
  bonus: number
  why: string
  firstWin: boolean
}

export function gameXp(o: GameOutcome, beatenBefore: boolean): GameWorth {
  // Resigning early is never paid.
  if (o.resigned && o.plies < MIN_PLIES) return { xp: 0, why: 'resigned before move 10', bonus: 0, firstWin: false }
  if (o.plies < MIN_PLIES && !o.mate) return { xp: 0, why: "games under 10 moves don't earn XP", bonus: 0, firstWin: false }
  const won = o.result === 'win'
  if (o.mode === 'online') return won ? { xp: 10, why: 'online win', bonus: 0, firstWin: false } : { xp: 5, why: 'online game finished', bonus: 0, firstWin: false }
  const level = o.level ?? 1
  if (o.assisted) return { xp: 3, why: 'game finished with help', bonus: 0, firstWin: false }
  if (!won) return { xp: 3, why: o.result === 'draw' ? 'draw' : 'game finished', bonus: 0, firstWin: false }
  if (!beatenBefore) return { xp: 5 + level + 20 + 10 * level, bonus: 20 + 10 * level, why: `first win at level ${level}`, firstWin: true }
  return { xp: 5 + level, why: `win at level ${level}`, bonus: 0, firstWin: false }
}

/** What is left of today's game allowance: the last payment is cut to fit. */
export function capXp(raw: number, earnedToday: number): number {
  return Math.max(0, Math.min(raw, GAME_XP_PER_DAY - earnedToday))
}
