import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import type { Color } from '../../game/types'
import { award, dayKey } from '../../learn/game'
import { LESSONS } from '../../learn/lessons'
import { stepByRef, type PlanStep } from '../../learn/lessonPlan'
import { loadPuzzles, type Puzzle } from '../../learn/puzzles'
import { dueCards, getReviewSnapshot, grade, INTERVALS, removeCard, useReview, type ReviewCard } from '../../learn/review'
import { LearnTabs } from './LearnTabs'
import { TrainerShell } from './TrainerShell'
import { stepBoard, StepNote, StepPlayControls, StepPrompt } from './StepParts'
import { useStep, type StepResult } from './useStep'

const NAMES: Record<Color, string> = { w: 'White', b: 'Black' }
const titleOf = (id: string) => LESSONS.find((l) => l.id === id)?.title ?? 'Puzzle'

/** Mix the due cards across lessons, so one idea never runs twice in a row when it can be helped (interleaving). */
function interleave(cards: ReviewCard[]): ReviewCard[] {
  const by = new Map<string, ReviewCard[]>()
  for (const c of cards) by.set(c.lessonId, [...(by.get(c.lessonId) ?? []), c])
  const queues = [...by.values()]
  const out: ReviewCard[] = []
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift()!)
  return out
}

/**
 * `/learn/review`: the positions you missed, due today (DESIGN.md §18). The
 * session is fixed when the page opens, so grading a card does not reshuffle it.
 */
export function ReviewPage() {
  const [session] = useState(() => interleave(dueCards(getReviewSnapshot())))
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null)
  const needPuzzles = session.some((c) => c.ref.startsWith('pz:'))
  useEffect(() => {
    if (!needPuzzles) return
    void loadPuzzles()
      .then(setPuzzles)
      .catch(() => setPuzzles([]))
  }, [needPuzzles])
  const loading = needPuzzles && puzzles === null
  const steps = useMemo(() => (loading ? [] : session.map((c) => ({ card: c, step: stepByRef(c.ref, puzzles, c.lessonId) }))), [session, puzzles, loading])

  // Cards whose position is gone are dropped quietly.
  useEffect(() => {
    for (const { card, step } of steps) if (!step) removeCard(card.ref)
  }, [steps])
  const playable = steps.filter((x): x is { card: ReviewCard; step: PlanStep } => !!x.step)

  if (loading) return <ReviewShell>Loading puzzles…</ReviewShell>
  if (!playable.length) return <ReviewEmpty />
  return <ReviewRun items={playable} />
}

function ReviewShell({ children }: { children: ReactNode }) {
  return (
    <>
      <Nav />
      <LearnTabs />
      <main id="main" className="container learn">
        <header className="learn__head">
          <p className="mono mono--sm">
            <Link to="/learn">Learn</Link> — <Link to="/learn/lessons">lessons</Link> — review
          </p>
          <h1>Review</h1>
          <div className="lead">{children}</div>
        </header>
      </main>
      <Footer />
    </>
  )
}

function ReviewEmpty() {
  const cards = useReview()
  const next = [...cards].sort((a, b) => a.due.localeCompare(b.due))[0]
  return (
    <ReviewShell>
      <p>Nothing is due today.{next ? ` ${cards.length} position${cards.length === 1 ? '' : 's'} waiting; the next is due ${next.due === dayKey() ? 'today' : `on ${next.due}`}.` : ' Positions you miss in a lesson’s Solo, Drill and Check steps come back here, spaced out over days.'}</p>
      <p className="play__controls">
        <Link className="btn btn--sm" to="/learn/lessons">
          Lessons
        </Link>
      </p>
    </ReviewShell>
  )
}

function ReviewRun({ items }: { items: { card: ReviewCard; step: PlanStep }[] }) {
  const [at, setAt] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const done = at >= items.length
  const { card, step } = items[Math.min(at, items.length - 1)]
  const graded = results.length > at

  const finish = (r: StepResult) => {
    if (graded) return
    const right = r.stars === 3
    grade(card.ref, right)
    if (right) award({ xp: 2, add: { reviews: 1 }, label: 'Review' })
    setResults((xs) => [...xs, right])
  }
  const s = useStep(step, `review:${card.ref}:${at}:${attempt}`, finish)
  const { annotation, mated } = stepBoard(s, step, `${card.ref}:${attempt}`)
  const t = s.t

  if (done) {
    const right = results.filter(Boolean).length
    return (
      <ReviewShell>
        <p>
          {right} of {results.length} right on the first go. Right answers come back later ({INTERVALS.slice(1).join(', ')} days as they stick); misses come back tomorrow.
        </p>
        <p className="play__controls">
          <Link className="btn btn--sm" to="/learn/lessons">
            Lessons
          </Link>
          <Link className="btn btn--quiet btn--sm" to="/learn">
            Learn
          </Link>
        </p>
      </ReviewShell>
    )
  }

  const next = () => {
    setAt((n) => n + 1)
    setAttempt(0)
  }
  return (
    <TrainerShell
      title="Review"
      corners={{ tl: ['Review', titleOf(card.lessonId)], tr: ['You play', NAMES[step.user]], bl: ['Card', `${at + 1} of ${items.length}`], br: ['Box', `${card.box + 1} of ${INTERVALS.length}`] }}
      position={s.position}
      orientation={step.user}
      selected={s.detour ? null : t.selected}
      targets={s.detour ? [] : t.targets}
      interactive={s.interactive}
      pendingPromotion={t.pendingPromotion}
      onSelect={t.select}
      onMove={t.attemptMove}
      onPromote={t.promote}
      onCancelPromotion={t.cancelPromotion}
      annotation={annotation}
      arrows={s.arrows}
      mated={mated}
      boardLabel={`Review card ${at + 1} of ${items.length}, from ${titleOf(card.lessonId)}: ${step.task}. You play ${NAMES[step.user]}.`}
      side={
        <>
          <p className="mono mono--sm">
            <Link to="/learn/lessons">Lessons</Link> — review
          </p>
          <h2 className="trainer__title">Review</h2>
          <p className="mono mono--sm mono--mute">
            From {titleOf(card.lessonId)} · {results.filter(Boolean).length} right so far
          </p>
          <StepPrompt s={s} step={step} />
          <StepNote s={s} step={step} />
          {t.status === 'playing' ? (
            <StepPlayControls s={s} step={step} />
          ) : (
            <div className="play__controls">
              <button type="button" className="btn btn--sm" onClick={next} autoFocus>
                {at + 1 < items.length ? 'Next card' : 'Finish'}
              </button>
              {t.status === 'revealed' ? (
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => setAttempt((a) => a + 1)}>
                  Now you try
                </button>
              ) : null}
            </div>
          )}
        </>
      }
    />
  )
}
