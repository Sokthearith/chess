import { settlePlayBadges } from './badges'
import { award, dayKey, getGame } from './game'
import { GAME_XP_PER_DAY, capXp, gameXp, type GameOutcome, type GamePay } from './playXp'

export type { GameOutcome, GamePay } from './playXp'

/**
 * XP from games (DESIGN.md §19). Games pay through the same `award()` as
 * learning, behind anti-farming rules: a game must last ten moves (or end in
 * mate), resigning early earns nothing, and games pay at most 60 XP a day.
 * Help (a hint or a takeback) still earns the finish XP, but never a win.
 */

const RUN_KEY = 'oukplay.playrun.v1'
function readRun(): number {
  try {
    return Number(localStorage.getItem(RUN_KEY)) || 0
  } catch {
    return 0
  }
}
function writeRun(n: number) {
  try {
    localStorage.setItem(RUN_KEY, String(n))
  } catch {
    /* private mode */
  }
}

/** Pay for a finished game. Call once per game. */
export function awardGame(o: GameOutcome): GamePay {
  const g = getGame()
  const beatKey = `beat:${o.level ?? 0}`
  const { xp: raw, bonus, why, firstWin } = gameXp(o, !!g.totals[beatKey])
  if (!raw) return { xp: 0, note: `No XP — ${why}` }

  // The daily cap covers the repeatable part only; a first win at a level always pays its bonus.
  const today = g.counts[dayKey()]?.gameXp ?? 0
  const capped = capXp(raw - bonus, today)
  const xp = capped + bonus

  const add: Record<string, number> = { gameXp: capped }
  const max: Record<string, number> = {}
  if (o.mode === 'computer') {
    add.computerGames = 1
    if (o.result === 'win') add.computerWins = 1
    if (firstWin) {
      add[beatKey] = 1
      max.levelBeaten = o.level ?? 1
    }
    // Unassisted wins in a row against the computer.
    const run = o.result === 'win' && !o.assisted ? readRun() + 1 : 0
    writeRun(run)
    if (run) max.winStreak = run
  } else {
    add.onlineGames = 1
    if (o.result === 'win') add.onlineWins = 1
  }
  award({ xp, add, max, label: o.mode === 'online' ? 'Online game' : 'Game' })
  settlePlayBadges()

  if (!xp) return { xp: 0, note: `No XP — today's ${GAME_XP_PER_DAY} XP from games is used up` }
  return { xp, note: `+${xp} XP — ${why}${xp < raw ? ' (daily game cap)' : ''}` }
}

/* ------------------------------------------------------------- reviews */

/** Keys already paid for, kept in a capped list so the store cannot grow forever. */
function firstTime(storeKey: string, key: string, cap = 400): boolean {
  try {
    const seen = JSON.parse(localStorage.getItem(storeKey) ?? '[]') as string[]
    if (seen.includes(key)) return false
    localStorage.setItem(storeKey, JSON.stringify([...seen, key].slice(-cap)))
    return true
  } catch {
    return false
  }
}

/** A freshly finished review: 5 XP for the first three new games a day, and the review quest either way. */
export function awardReview(gameKey: string) {
  if (!firstTime('oukplay.reviewed.v1', gameKey)) return
  const done = getGame().counts[dayKey()]?.reviews ?? 0
  award({ xp: done < 3 ? 5 : 0, add: { reviews: 1 }, label: 'Game reviewed' })
}

/** A mistake from your own game, fixed in Retry: 3 XP the first time for each one. Returns the XP paid. */
export function awardRetry(gameKey: string, ply: number): number {
  if (!firstTime('oukplay.retried.v1', `${gameKey}:${ply}`, 1000)) return 0
  award({ xp: 3, add: { retries: 1 }, label: 'Mistake fixed' })
  return 3
}
