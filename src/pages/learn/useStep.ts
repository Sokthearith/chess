import { useEffect, useMemo, useRef, useState } from 'react'
import { playLan } from '../../analysis/variation'
import type { PgnMove } from '../../analysis/pgn'
import type { BoardArrow } from '../../board/Board'
import { createEngine, type EngineAdapter } from '../../engine'
import { positionFromFen, resultOf } from '../../game/rules'
import type { Color, PieceType, Square } from '../../game/types'
import { starsFor, type PlanStep } from '../../learn/lessonPlan'
import { useLineTrainer } from '../../learn/useLineTrainer'
import { moveSound, play } from '../../sound/sounds'

const NAMES: Record<Color, string> = { w: 'White', b: 'Black' }
const PIECE: Record<PieceType, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const HAS_ENGINE = Boolean(import.meta.env.VITE_ENGINE_WORKER)

/** The wrong move left on the board, and the reply that punishes it. */
interface Detour {
  move: PgnMove
  reply: PgnMove | null
  head: string
  text: string
}

export interface StepResult {
  stars: 0 | 1 | 2 | 3
  shown: boolean
  mistakes: number
  hints: number
}

/** The opponent's answer to a wrong move, said plainly. */
function describeReply(wrong: PgnMove, reply: PgnMove): string {
  const who = NAMES[reply.color]
  if (resultOf(reply.fenAfter)?.status === 'checkmate') return `${who} answers ${reply.san}: checkmate.`
  if (reply.captured) return `${who} answers ${reply.san} and wins your ${PIECE[reply.captured]}.`
  if (wrong.captured) return `You win a ${PIECE[wrong.captured]}, but ${who} answers ${reply.san} and the idea is gone.`
  return `${who} answers ${reply.san}. That does not do the job.`
}

/**
 * One lesson step in play (DESIGN.md §18): the line trainer, plus the hint
 * ladder (nudge, piece, arrow), the wrong-move detour with the opponent's
 * reply, and stars for the result. `attemptKey` restarts it.
 */
export function useStep(step: PlanStep, attemptKey: string, onFinish: (r: StepResult) => void) {
  const keepWrong = HAS_ENGINE || Boolean(step.why?.length)
  const t = useLineTrainer({ key: attemptKey, startFen: step.fen, moves: step.moves, user: step.user, acceptAnyMate: step.anyMate, acceptLast: step.acceptLast, replyDelay: 600, keepWrong })
  const [hintLevel, setHintLevel] = useState(0)
  const [detour, setDetour] = useState<Detour | null>(null)
  const [explain, setExplain] = useState(false)
  const engine = useRef<EngineAdapter | null>(null)
  const finished = useRef(false)
  const abort = useRef<AbortController | null>(null)

  // A new attempt starts clean.
  useEffect(() => {
    setHintLevel(0)
    setDetour(null)
    setExplain(false)
    finished.current = false
    abort.current?.abort()
  }, [attemptKey])

  useEffect(() => () => engine.current?.dispose(), [])

  // Rungs: the nudge (when the step has one), the piece, the arrow.
  const rungs = (step.hint ? ['nudge'] : []).concat(['piece', 'arrow']) as ('nudge' | 'piece' | 'arrow')[]
  const rung = (n: number) => rungs[n - 1]
  const reached = (r: 'nudge' | 'piece' | 'arrow') => rungs.indexOf(r) >= 0 && hintLevel >= rungs.indexOf(r) + 1

  // The piece rung keeps the piece to move selected, move after move.
  useEffect(() => {
    if (reached('piece') && t.expected && !detour && !t.selected) t.select(t.expected.slice(0, 2))
  }, [hintLevel, t.expected, detour]) // eslint-disable-line react-hooks/exhaustive-deps

  // A wrong move: leave it, find the reply, say why.
  useEffect(() => {
    const w = t.wrong
    if (!w || !keepWrong) return
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    const move = w.move
    const stalemate = resultOf(move.fenAfter)?.status === 'stalemate'
    const why = step.why?.find((x) => x.lan === move.lan)
    const head = stalemate ? 'That is stalemate' : 'Not that one'
    const fallback = stalemate ? 'No check and no legal move: the game would be a draw. Find a move that gives check.' : `Look again: ${step.task.toLowerCase()}.`
    setDetour({ move, reply: null, head, text: why?.text ?? (HAS_ENGINE && !stalemate && !resultOf(move.fenAfter) ? 'Watch the reply…' : fallback) })
    const answer = (lan: string, text?: string) => {
      const reply = playLan(move.fenAfter, lan, move.ply + 1)
      if (!reply || ctrl.signal.aborted) return
      play(moveSound(reply.san))
      setDetour({ move, reply, head, text: text ?? describeReply(move, reply) })
    }
    if (why?.reply) {
      const id = window.setTimeout(() => answer(why.reply!, why.text), 600)
      ctrl.signal.addEventListener('abort', () => window.clearTimeout(id))
      return
    }
    if (why || stalemate || resultOf(move.fenAfter) || !HAS_ENGINE) return
    engine.current ??= createEngine()
    const started = Date.now()
    void engine.current
      .init()
      .then(() => engine.current!.analyse(move.fenAfter, { depth: 10, signal: ctrl.signal }))
      .then((ev) => {
        if (ctrl.signal.aborted) return
        if (!ev?.bestMove) return setDetour((d) => (d ? { ...d, text: fallback } : d))
        window.setTimeout(() => answer(ev.bestMove!), Math.max(0, 600 - (Date.now() - started)))
      })
      .catch(() => setDetour((d) => (d ? { ...d, text: fallback } : d)))
  }, [t.wrong]) // eslint-disable-line react-hooks/exhaustive-deps

  const takeBack = () => {
    abort.current?.abort()
    setDetour(null)
  }

  // Solved or shown: stars, once per attempt.
  const stars = starsFor(t.mistakes, hintLevel, t.status === 'revealed')
  useEffect(() => {
    if (t.status === 'playing' || finished.current) return
    finished.current = true
    if (t.status === 'solved') play('great', 180)
    onFinish({ stars, shown: t.status === 'revealed', mistakes: t.mistakes, hints: hintLevel })
  }, [t.status]) // eslint-disable-line react-hooks/exhaustive-deps

  const shownFen = detour ? (detour.reply ?? detour.move).fenAfter : t.fen
  const position = useMemo(() => {
    if (!detour) return t.position
    const last = detour.reply ?? detour.move
    return positionFromFen(last.fenAfter, { from: last.from, to: last.to })
  }, [detour, t.position])

  const toArrow = (lan: string, tone: BoardArrow['tone'] = 'best'): BoardArrow => ({ from: lan.slice(0, 2) as Square, to: lan.slice(2, 4) as Square, tone })
  const arrows: BoardArrow[] = detour || !t.expected ? [] : step.phase === 'learn' ? (t.index === 0 && step.arrows ? step.arrows.map(([f, to], i) => toArrow(f + to, i ? 'alt' : 'best')) : [toArrow(t.expected)]) : reached('arrow') ? [toArrow(t.expected)] : []

  const guided = step.phase === 'learn' || step.phase === 'try'
  const showText = guided || t.status !== 'playing' || explain
  const canExplain = !guided && t.status === 'playing' && !explain && Boolean(step.text) && (t.mistakes > 0 || hintLevel > 0)

  return {
    t,
    position,
    fen: shownFen,
    arrows,
    detour,
    takeBack,
    interactive: !detour && t.status === 'playing' && t.turn === step.user,
    stars,
    /** Hints: how many rungs there are, how many are used, what the next one is. */
    hintLevel,
    hintMax: rungs.length,
    nextRung: rung(hintLevel + 1) ?? null,
    hintUp: () => setHintLevel((n) => Math.min(rungs.length, n + 1)),
    nudge: reached('nudge') ? step.hint! : null,
    showText,
    canExplain,
    explain: () => setExplain(true),
  }
}
