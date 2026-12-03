import type { BadgeKind } from '../../board/Badge'
import { resultOf } from '../../game/rules'
import type { Color, Square } from '../../game/types'
import type { PlanStep } from '../../learn/lessonPlan'
import { Prompt } from './TrainerShell'
import type { useStep } from './useStep'

type Step = ReturnType<typeof useStep>
const NAMES: Record<Color, string> = { w: 'White', b: 'Black' }

export const starString = (n: number) => '★'.repeat(n)

/** The big instruction line for a step in play (DESIGN.md §18). */
export function StepPrompt({ s, step }: { s: Step; step: PlanStep }) {
  const { t, detour } = s
  if (detour) return <Prompt head={detour.head} sub={detour.text} tone="bad" />
  if (t.status === 'solved') return <Prompt head={`${s.stars === 3 ? 'Correct' : 'Got it'} ${starString(s.stars)}`} sub={step.done} tone="done" />
  if (t.status === 'revealed') return <Prompt head="Here is the move" sub={step.done ?? 'Watch it, then play it yourself: a step you were shown earns no star.'} tone="bad" />
  if (t.turn !== step.user) return <Prompt head={t.index ? 'Good. The reply…' : `${NAMES[t.turn]} moves…`} tone={t.index ? 'good' : null} />
  return <Prompt head={step.task} sub={step.phase === 'learn' && t.index === 0 ? 'Play the move the arrow shows.' : undefined} />
}

/** The note under the prompt: the explanation when it is open, the hint line when asked for. */
export function StepNote({ s, step }: { s: Step; step: PlanStep }) {
  if (!s.nudge && !(s.showText && step.text)) return null
  return (
    <div className="trainer__note">
      {s.nudge && s.t.status === 'playing' ? (
        <p className="trainer__hint">
          <span className="mono mono--sm">Hint</span> {s.nudge}
        </p>
      ) : null}
      {s.showText && step.text ? <p>{step.text}</p> : null}
    </div>
  )
}

const RUNG_LABEL = { nudge: 'a nudge', piece: 'the piece to move', arrow: 'the move as an arrow' } as const

/** Controls while the step is open: the hint ladder, Show me, Explain; or Take back during a detour. */
export function StepPlayControls({ s, step }: { s: Step; step: PlanStep }) {
  if (s.detour)
    return (
      <div className="play__controls">
        <button type="button" className="btn btn--sm" onClick={s.takeBack} autoFocus>
          Take back
        </button>
      </div>
    )
  const yourTurn = s.t.turn === step.user
  return (
    <div className="play__controls">
      {step.phase !== 'learn' ? (
        <button type="button" className="btn btn--quiet btn--sm" onClick={s.hintUp} disabled={!yourTurn || !s.nextRung} aria-label={s.nextRung ? `Hint ${s.hintLevel + 1} of ${s.hintMax}: show ${RUNG_LABEL[s.nextRung]}. Costs a star.` : 'No more hints'}>
          Hint {Math.min(s.hintLevel + 1, s.hintMax)}/{s.hintMax}
        </button>
      ) : null}
      <button type="button" className="btn btn--quiet btn--sm" onClick={s.t.reveal}>
        Show me
      </button>
      {s.canExplain ? (
        <button type="button" className="btn btn--quiet btn--sm" onClick={s.explain}>
          Explain
        </button>
      ) : null}
    </div>
  )
}

/** Badge and mate marks for the board. */
export function stepBoard(s: Step, step: PlanStep, key: string) {
  const { t, detour } = s
  const lastUser = [...t.played].reverse().find((m) => m.color === step.user)
  const annotation: { square: Square; kind: BadgeKind; key: string } | null = detour
    ? { square: detour.move.to, kind: 'mistake', key: `w${detour.move.lan}${key}` }
    : lastUser && t.status === 'solved'
      ? { square: lastUser.to, kind: s.stars === 3 ? 'great' : 'best', key }
      : null
  const mated = resultOf(s.fen)?.status === 'checkmate' ? s.position.checkSquare : null
  return { annotation, mated }
}
