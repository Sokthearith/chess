/**
 * Replays every learning line through chess.js so a typo fails here, not in
 * front of a student: opening lines, step lessons (with their alternatives
 * and explained wrong moves), endgame FENs, and every id the roadmap points
 * at. Also checks the lesson ladder (DESIGN.md §18): a learn step first, a
 * hint on every try and solo step, and enough puzzles for every drill.
 * Run with `npm run check:learn` (Node 23.6+ runs the TypeScript directly).
 */
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { OPENINGS } from '../src/learn/openings.ts'
import { LESSONS } from '../src/learn/lessons.ts'
import { ENDGAMES } from '../src/learn/endgames.ts'
import { MOTIFS, ENDGAME_THEMES } from '../src/learn/motifs.ts'

const errors: string[] = []
const fail = (where: string, why: string) => errors.push(`${where}: ${why}`)

for (const o of OPENINGS) {
  const c = new Chess()
  for (const [i, [san]] of o.line.entries()) {
    try {
      c.move(san)
    } catch {
      fail(`opening ${o.id}`, `move ${i + 1} ${san} is illegal`)
      break
    }
  }
}

const puzzleSet = JSON.parse(readFileSync(new URL('../src/learn/puzzles.json', import.meta.url), 'utf8')) as { themes: string[]; puzzles: [string, string, string, number, number[], number[]][] }

for (const l of LESSONS) {
  if (l.steps[0]?.phase !== 'learn') fail(`lesson ${l.id}`, 'must start with a learn step')
  if (!l.steps.some((s) => s.phase === 'solo')) fail(`lesson ${l.id}`, 'needs at least one solo step')
  const order = ['learn', 'try', 'solo']
  for (let i = 1; i < l.steps.length; i++) if (order.indexOf(l.steps[i].phase) < order.indexOf(l.steps[i - 1].phase)) fail(`lesson ${l.id} step ${i + 1}`, 'phases must run learn, try, solo')
  if (l.drill) {
    const d = l.drill
    const ids = d.themes.map((t) => puzzleSet.themes.indexOf(t))
    if (ids.includes(-1)) fail(`lesson ${l.id}`, `drill theme ${d.themes[ids.indexOf(-1)]} is not in the puzzle set`)
    const pool = puzzleSet.puzzles.filter((p) => p[3] >= (d.min ?? 0) && p[3] <= d.max && ids.some((t) => p[4].includes(t))).length
    // One more than the drill: the mixed check takes a fresh puzzle from the same pool.
    if (pool < d.count + 1) fail(`lesson ${l.id}`, `drill needs ${d.count + 1} puzzles, the pool has ${pool}`)
  }
  for (const [i, s] of l.steps.entries()) {
    const where = `lesson ${l.id} step ${i + 1}`
    if ((s.phase === 'try' || s.phase === 'solo') && !s.hint) fail(where, 'try and solo steps need a hint')
    if (!s.fen === !s.from) fail(where, 'needs exactly one of fen or from')
    let c: Chess
    try {
      c = new Chess(s.fen)
      for (const m of s.from ?? []) c.move(m)
    } catch {
      fail(where, 'bad position')
      continue
    }
    const user = c.turn()
    let before = c.fen()
    for (const [j, san] of s.moves.entries()) {
      before = c.fen()
      try {
        c.move(san)
      } catch {
        fail(where, `line move ${san} is illegal`)
        break
      }
      if (j === 0 && c.history({ verbose: true }).at(-1)?.color !== user) fail(where, 'the line must start with the student’s move')
    }
    for (const alt of s.alt ?? []) {
      try {
        new Chess(before).move(alt)
      } catch {
        fail(where, `alternative ${alt} is illegal`)
      }
    }
    if (s.anyMate && !c.isCheckmate()) fail(where, 'anyMate is set but the line does not end in mate')
    // Explained wrong moves: legal, not an accepted answer, and the reply legal after them.
    const start = new Chess(s.fen)
    for (const m of s.from ?? []) start.move(m)
    const first = new Chess(start.fen()).move(s.moves[0]).lan
    const single = s.moves.length === 1
    for (const w of s.why ?? []) {
      const b = new Chess(start.fen())
      let lan: string
      try {
        lan = b.move(w.move).lan
      } catch {
        fail(where, `wrong move ${w.move} is illegal`)
        continue
      }
      const accepted = lan === first || (single && (s.alt ?? []).some((a) => new Chess(start.fen()).move(a).lan === lan)) || (single && s.anyMate && b.isCheckmate())
      if (accepted) fail(where, `wrong move ${w.move} is an accepted answer`)
      if (w.reply) {
        try {
          b.move(w.reply)
        } catch {
          fail(where, `reply ${w.reply} to ${w.move} is illegal`)
        }
      }
    }
  }
}

for (const d of ENDGAMES) {
  try {
    const c = new Chess(d.fen)
    if (c.isGameOver()) fail(`endgame ${d.id}`, 'position is already over')
  } catch {
    fail(`endgame ${d.id}`, 'bad FEN')
  }
}

// The roadmap module imports React, so read its step calls as text.
const road = readFileSync(new URL('../src/learn/roadmap.ts', import.meta.url), 'utf8')
const themes = new Set([...MOTIFS.map((m) => m.theme), ...ENDGAME_THEMES.map((t) => t.theme)])
const known: Record<string, Set<string>> = {
  lesson: new Set(LESSONS.map((l) => l.id)),
  opening: new Set(OPENINGS.map((o) => o.id)),
  endgame: new Set(ENDGAMES.map((d) => d.id)),
  puzzles: themes,
}
let steps = 0
const roadLessons: string[] = []
for (const [, kind, id] of road.matchAll(/\b(lesson|opening|endgame|puzzles)\('([^']+)'/g)) {
  steps++
  if (!known[kind].has(id)) fail('roadmap', `${kind} ${id} does not exist`)
  if (kind === 'lesson') roadLessons.push(id)
}
// The mixed check reaches back to the lessons before, in LESSONS order: keep it the roadmap's order.
if (roadLessons.join() !== LESSONS.map((l) => l.id).join()) fail('roadmap', `lessons must appear once each, in the order of LESSONS (${LESSONS.map((l) => l.id).join(', ')})`)

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(`ok: ${OPENINGS.length} openings, ${LESSONS.length} lessons (${LESSONS.reduce((n, l) => n + l.steps.length, 0)} steps), ${ENDGAMES.length} endgames, ${steps} roadmap steps`)
