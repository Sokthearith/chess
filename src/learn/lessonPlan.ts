import { Chess } from 'chess.js'
import type { Color } from '../game/types'
import { LESSONS, type LessonStep, type Phase, type StepLesson } from './lessons'
import { MOTIFS } from './motifs'
import type { Puzzle } from './puzzles'

/**
 * A lesson as it is played (DESIGN.md §18): the authored learn, try and solo
 * steps, then a drill of real puzzles on the same theme, then a mixed check
 * that brings back positions from the lessons before it. Pure: no React, so
 * the check script can build every plan too.
 */
export type PlanPhase = Phase | 'drill' | 'check'

export interface PlanStep {
  /** Where the position lives: `<lessonId>:<index>` for authored steps, `pz:<puzzleId>` for puzzles. Review cards use it. */
  ref: string
  /** Where the stars are kept inside this lesson: the ref, prefixed `chk:` for check steps. */
  key: string
  phase: PlanPhase
  /** The lesson the position comes from. */
  lessonId: string
  task: string
  /** Why it works. */
  text?: string
  /** First rung of the hint ladder. */
  hint?: string
  /** Arrows shown from the start (learn steps only), long algebraic squares. */
  arrows?: [string, string][]
  /** Start position, the whole line in long algebraic (both sides), the side the student plays. */
  fen: string
  moves: string[]
  user: Color
  acceptLast?: string[]
  anyMate?: boolean
  done?: string
  /** Wrong moves explained, in long algebraic. */
  why?: { lan: string; reply?: string; text: string }[]
  /** Puzzle rating, for drill and puzzle steps. */
  rating?: number
}

const NAMES: Record<Color, string> = { w: 'White', b: 'Black' }

const lanOf = (fen: string, san: string) => new Chess(fen).move(san).lan

/** An authored step as the trainer needs it. */
export function compileStep(lesson: StepLesson, index: number): PlanStep {
  const step: LessonStep = lesson.steps[index]
  const c = new Chess(step.fen)
  for (const m of step.from ?? []) c.move(m)
  const fen = c.fen()
  const user: Color = c.turn()
  const moves = step.moves.map((san) => c.move(san).lan)
  const back = new Chess(fen)
  for (const lan of moves.slice(0, -1)) back.move(lan)
  const lastFen = back.fen()
  const acceptLast = step.alt?.map((san) => lanOf(lastFen, san))
  const why = step.why?.map((w) => {
    const wrong = new Chess(fen).move(w.move)
    return { lan: wrong.lan, reply: w.reply ? lanOf(wrong.after, w.reply) : undefined, text: w.text }
  })
  const arrows = step.phase === 'learn' ? (step.arrows ?? [[moves[0].slice(0, 2), moves[0].slice(2, 4)]]) : undefined
  const ref = `${lesson.id}:${index}`
  return { ref, key: ref, phase: step.phase, lessonId: lesson.id, task: step.task, text: step.text, hint: step.hint, arrows, fen, moves, user, acceptLast, anyMate: step.anyMate, done: step.done, why }
}

/** The motif a puzzle trains, among the themes asked for: its idea and what to look for. */
function motifFor(p: Puzzle, themes: string[]) {
  const theme = themes.find((t) => p.themes.includes(t))
  return MOTIFS.find((m) => m.theme === theme) ?? null
}

/** A puzzle as a step. The puzzle's first move is the opponent's; the trainer plays it. */
export function puzzleStep(p: Puzzle, phase: PlanPhase, lessonId: string, themes: string[]): PlanStep {
  const user: Color = p.fen.split(' ')[1] === 'w' ? 'b' : 'w'
  const motif = motifFor(p, themes)
  const mate = p.themes.find((t) => /^mateIn\d$/.test(t))
  const task = mate ? `${NAMES[user]} to move: mate in ${mate.slice(-1)}` : motif ? `${NAMES[user]} to move: find the ${motif.title.toLowerCase()}` : `${NAMES[user]} to move: find the best move`
  const ref = `pz:${p.id}`
  return { ref, key: phase === 'check' ? `chk:${ref}` : ref, phase, lessonId, task, text: motif?.idea, hint: motif?.look, fen: p.fen, moves: p.moves, user, anyMate: true, rating: p.rating }
}

/** The puzzles a drill uses, easiest first, the same every time: evenly spread across the window. */
export function drillPuzzles(lesson: StepLesson, all: Puzzle[]): Puzzle[] {
  const d = lesson.drill
  if (!d) return []
  const pool = all.filter((p) => p.rating >= (d.min ?? 0) && p.rating <= d.max && d.themes.some((t) => p.themes.includes(t))).sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id))
  // One extra beyond the drill: the check step from this lesson.
  const want = d.count + 1
  if (pool.length <= want) return pool
  return Array.from({ length: want }, (_, i) => pool[Math.round((i * (pool.length - 1)) / (want - 1))])
}

const lessonIndex = (id: string) => LESSONS.findIndex((l) => l.id === id)
const soloIndexes = (l: StepLesson) => l.steps.flatMap((s, i) => (s.phase === 'solo' ? [i] : []))

/** A stable pick from a list, by a string seed. */
function pick<T>(xs: T[], seed: string): T | undefined {
  if (!xs.length) return undefined
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return xs[h % xs.length]
}

const asCheck = (s: PlanStep): PlanStep => ({ ...s, phase: 'check', key: `chk:${s.ref}`, arrows: undefined })

/** The mixed check: a Solo step from each of the two lessons before, and one new position from this one. */
export function checkSteps(lesson: StepLesson, drill: Puzzle[]): PlanStep[] {
  const at = lessonIndex(lesson.id)
  const earlier = LESSONS.slice(Math.max(0, at - 2), at)
  const out: PlanStep[] = []
  for (const l of earlier) {
    const i = pick(soloIndexes(l), lesson.id)
    if (i !== undefined) out.push(asCheck(compileStep(l, i)))
  }
  const fresh = lesson.drill && drill.length > lesson.drill.count ? drill[drill.length - 1] : null
  if (fresh) out.push(puzzleStep(fresh, 'check', lesson.id, lesson.drill!.themes))
  else {
    const solos = soloIndexes(lesson)
    const i = solos[0]
    if (i !== undefined) out.push(asCheck(compileStep(lesson, i)))
  }
  // Interleave: this lesson's position in the middle when there are three.
  if (out.length === 3) return [out[0], out[2], out[1]]
  return out
}

/**
 * The whole lesson. Without the puzzle set (still loading, or failed), the
 * drill is left out and the check uses Solo steps only.
 */
export function planLesson(lesson: StepLesson, puzzles: Puzzle[] | null): PlanStep[] {
  const authored = lesson.steps.map((_, i) => compileStep(lesson, i))
  const pz = puzzles ? drillPuzzles(lesson, puzzles) : []
  const drillCount = lesson.drill ? Math.min(lesson.drill.count, pz.length) : 0
  const drill = pz.slice(0, drillCount).map((p) => puzzleStep(p, 'drill', lesson.id, lesson.drill!.themes))
  return [...authored, ...drill, ...checkSteps(lesson, puzzles ? pz : [])]
}

/** How many steps the full plan has, without loading the puzzles (the check script makes sure the drill pools are big enough). */
export function planSize(lesson: StepLesson): number {
  const at = lessonIndex(lesson.id)
  const earlier = LESSONS.slice(Math.max(0, at - 2), at).filter((l) => soloIndexes(l).length).length
  const own = lesson.drill || soloIndexes(lesson).length ? 1 : 0
  return lesson.steps.length + (lesson.drill?.count ?? 0) + earlier + own
}

/** Stars earned in a lesson, out of three per step. */
export function lessonStarTotal(lesson: StepLesson, stars: Record<string, number> | undefined) {
  return { earned: Object.values(stars ?? {}).reduce((n, v) => n + v, 0), max: planSize(lesson) * 3 }
}

/** Whether the plan is final (the drill is in, or the lesson has none). */
export const planReady = (lesson: StepLesson, puzzles: Puzzle[] | null) => !lesson.drill || puzzles !== null

/** Find a position again by its ref, for the review queue. */
export function stepByRef(ref: string, puzzles: Puzzle[] | null, lessonId?: string): PlanStep | null {
  if (ref.startsWith('pz:')) {
    const p = puzzles?.find((x) => x.id === ref.slice(3))
    if (!p) return null
    const owner = LESSONS.find((l) => l.id === lessonId) ?? LESSONS.find((l) => l.drill?.themes.some((t) => p.themes.includes(t)))
    return puzzleStep(p, 'drill', owner?.id ?? '', owner?.drill?.themes ?? p.themes)
  }
  const [id, n] = ref.split(':')
  const l = LESSONS.find((x) => x.id === id)
  const i = Number(n)
  if (!l || !Number.isInteger(i) || !l.steps[i]) return null
  return compileStep(l, i)
}

export const PHASE_TITLE: Record<PlanPhase, string> = { learn: 'Learn', try: 'Try', solo: 'Solo', drill: 'Drill', check: 'Check' }

/** Stars for one go at a step: three clean, two after one hint or slip, one after more, none when shown. */
export function starsFor(mistakes: number, hints: number, shown: boolean): 0 | 1 | 2 | 3 {
  if (shown) return 0
  const cost = mistakes + hints
  return cost === 0 ? 3 : cost === 1 ? 2 : 1
}

/** XP a step is worth at a star count (DESIGN.md §18). */
export const stepXp = (stars: number) => (stars >= 3 ? 3 : stars >= 1 ? 1 : 0)
