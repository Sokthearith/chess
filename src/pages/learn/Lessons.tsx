import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import { LearnTabs } from './LearnTabs'
import type { Color } from '../../game/types'
import { LESSONS, type StepLesson } from '../../learn/lessons'
import { lessonStarTotal, PHASE_TITLE, planLesson, planReady, stepXp, type PlanPhase, type PlanStep } from '../../learn/lessonPlan'
import { useProgress } from '../../learn/progress'
import { award } from '../../learn/game'
import { loadPuzzles, type Puzzle } from '../../learn/puzzles'
import { addCard, dueCards, useReview } from '../../learn/review'
import { STAGES, useRoadmap } from '../../learn/roadmap'
import { play } from '../../sound/sounds'
import { TrainerShell } from './TrainerShell'
import { starString, stepBoard, StepNote, StepPlayControls, StepPrompt } from './StepParts'
import { useStep, type StepResult } from './useStep'

const NAMES: Record<Color, string> = { w: 'White', b: 'Black' }

/** The stage a lesson sits in on the roadmap. */
const stageOf = (id: string) => STAGES.find((s) => s.steps.some((x) => x.kind === 'lesson' && x.id === id))

/** The ink row that leads the lessons index and the hub while reviews are due. */
export function ReviewRow() {
  const due = dueCards(useReview()).length
  if (!due) return null
  return (
    <Link to="/learn/review" className="reviewrow on-ink">
      <span className="mono mono--sm mono--mute">Before new lessons</span>
      <span className="reviewrow__title">Review — {due} due</span>
      <span className="reviewrow__body">Positions you missed, back at the moment you are about to forget them.</span>
      <span className="reviewrow__go mono mono--sm">start</span>
    </Link>
  )
}

export function LessonsIndex() {
  const [p] = useProgress()
  return (
    <>
      <Nav />
      <LearnTabs />
      <main id="main" className="container learn">
        <header className="learn__head">
          <p className="mono mono--sm">
            <Link to="/learn">Learn</Link> — lessons
          </p>
          <h1>Lessons</h1>
          <p className="lead">One idea per lesson, learned by playing it: watch it once, try it with help, then solve it alone, drill it on real games and mix it with what came before. Missed positions come back for review.</p>
        </header>
        <ReviewRow />
        {STAGES.map((s, si) => {
          const ls = LESSONS.filter((l) => stageOf(l.id)?.id === s.id)
          if (!ls.length) return null
          return (
            <section key={s.id} className="shelf" aria-labelledby={`ls-${s.id}`}>
              <div className="shelf__head">
                <h2 id={`ls-${s.id}`}>
                  {String(si + 1).padStart(2, '0')} {s.title}
                </h2>
                <p className="mono mono--sm mono--mute">{s.band}</p>
              </div>
              <ol className="rows">
                {ls.map((l) => {
                  const done = p.lessons.includes(l.id)
                  const { earned, max } = lessonStarTotal(l, p.lessonStars[l.id])
                  const state = done ? 'done' : earned ? 'in progress' : 'start'
                  return (
                    <li key={l.id}>
                      <Link to={`/learn/lessons/${l.id}`} className="row" aria-label={`${l.title}: ${state}, ${Math.min(earned, max)} of ${max} stars`}>
                        <span className="row__eco mono mono--sm mono--mute">
                          {Math.min(earned, max)}/{max} ★
                        </span>
                        <span className="row__title">{l.title}</span>
                        <span className="row__body">{l.blurb}</span>
                        <span className={`row__state mono mono--sm${done ? '' : ' mono--mute'}`}>{state}</span>
                      </Link>
                    </li>
                  )
                })}
              </ol>
            </section>
          )
        })}
      </main>
      <Footer />
    </>
  )
}

export function LessonPage() {
  const { id = '' } = useParams()
  const lesson = LESSONS.find((l) => l.id === id)
  if (!lesson) return <LessonsIndex />
  return <Lesson key={lesson.id} lesson={lesson} />
}

/** Steps grouped by phase, in order, for the pips. */
function groups(plan: PlanStep[]) {
  const out: { phase: PlanPhase; items: { step: PlanStep; i: number }[] }[] = []
  plan.forEach((step, i) => {
    const g = out.at(-1)
    if (g && g.phase === step.phase) g.items.push({ step, i })
    else out.push({ phase: step.phase, items: [{ step, i }] })
  })
  return out
}

function Lesson({ lesson }: { lesson: StepLesson }) {
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null)
  useEffect(() => {
    if (!lesson.drill) return
    void loadPuzzles()
      .then(setPuzzles)
      .catch(() => setPuzzles([]))
  }, [lesson.drill])
  const plan = useMemo(() => planLesson(lesson, puzzles), [lesson, puzzles])
  const ready = planReady(lesson, puzzles)
  const [progress, update] = useProgress()
  const stars = useMemo(() => progress.lessonStars[lesson.id] ?? {}, [progress.lessonStars, lesson.id])
  const starOf = (s: PlanStep) => stars[s.key] ?? 0
  const road = useRoadmap()

  // Open where you left off: the first step without a star.
  const [chosen, setChosen] = useState<number | null>(null)
  const firstOpen = plan.findIndex((s) => !starOf(s))
  const stepIndex = Math.min(chosen ?? (firstOpen < 0 ? 0 : firstOpen), plan.length - 1)
  const [attempt, setAttempt] = useState(0)
  const step = plan[stepIndex]
  const complete = ready && plan.every((s) => starOf(s) > 0)
  const stage = stageOf(lesson.id)

  const finish = (r: StepResult) => {
    // Stay on this step: its new star must not move "where you left off" under the student.
    setChosen(stepIndex)
    const before = starOf(step)
    if (r.stars > before) {
      update((p) => ({ ...p, lessonStars: { ...p.lessonStars, [lesson.id]: { ...(p.lessonStars[lesson.id] ?? {}), [step.key]: r.stars } } }))
      const xp = stepXp(r.stars) - stepXp(before)
      award({ xp, add: before ? {} : { lessonSteps: 1 }, label: r.stars === 3 ? 'Lesson step, first try' : 'Lesson step' })
    }
    // Missed on your own: it comes back for review.
    if ((step.phase === 'solo' || step.phase === 'drill' || step.phase === 'check') && r.stars < 3) addCard(step.ref, step.lessonId)
  }
  const s = useStep(step, `${lesson.id}:${step.key}:${attempt}`, finish)

  // Every step starred: the lesson is done.
  useEffect(() => {
    if (!complete || progress.lessons.includes(lesson.id)) return
    play('brilliant', 260)
    award({ xp: 25, add: { lessons: 1 }, label: `Lesson — ${lesson.title}` })
    update((p) => ({ ...p, lessons: p.lessons.includes(lesson.id) ? p.lessons : [...p.lessons, lesson.id] }))
  }, [complete]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => {
    setChosen(i)
    setAttempt((a) => a + 1)
  }
  const lastStep = stepIndex === plan.length - 1
  const nextOpen = plan.findIndex((x, i) => !starOf(x) && i !== stepIndex)
  const after = road.next && road.next.step.key !== `l:${lesson.id}` ? road.next.step : null
  const { annotation, mated } = stepBoard(s, step, `${step.key}:${attempt}`)
  const t = s.t
  const showTakeaways = complete && t.status === 'solved' && (lastStep || nextOpen < 0)

  return (
    <TrainerShell
      title={lesson.title}
      corners={{ tl: ['Lesson', lesson.title], tr: ['You play', NAMES[step.user]], bl: [PHASE_TITLE[step.phase], `step ${stepIndex + 1} of ${plan.length}`], br: ['Stage', stage?.title ?? '—'] }}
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
      boardLabel={`${lesson.title}, ${PHASE_TITLE[step.phase].toLowerCase()} step ${stepIndex + 1}: ${step.task}. You play ${NAMES[step.user]}.`}
      side={
        <>
          <p className="mono mono--sm">
            <Link to="/learn/lessons">Lessons</Link> — <Link to="/learn/roadmap">{stage?.title.toLowerCase() ?? 'roadmap'}</Link>
          </p>
          <h2 className="trainer__title">{lesson.title}</h2>
          <div className="phases" role="group" aria-label="Steps">
            {groups(plan).map((g) => (
              <div key={g.phase} className="phases__group">
                <p className="mono mono--sm mono--mute phases__label">{PHASE_TITLE[g.phase]}</p>
                <ol className="steps">
                  {g.items.map(({ step: x, i }) => {
                    const n = starOf(x)
                    return (
                      <li key={x.key}>
                        <button
                          type="button"
                          className={`steps__pip${i === stepIndex ? ' steps__pip--on' : ''}${n ? ' steps__pip--done' : ''}`}
                          aria-current={i === stepIndex ? 'step' : undefined}
                          aria-label={`Step ${i + 1}, ${PHASE_TITLE[x.phase]}: ${x.task}${n ? `, ${n} of 3 stars` : ''}`}
                          onClick={() => go(i)}
                        >
                          <span>{i + 1}</span>
                          {n ? (
                            <span className="steps__stars" aria-hidden="true">
                              {starString(n)}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    )
                  })}
                </ol>
              </div>
            ))}
            {!ready ? <p className="mono mono--sm mono--mute phases__label">Drill — loading puzzles…</p> : null}
          </div>
          <StepPrompt s={s} step={step} />
          {showTakeaways ? (
            <div className="trainer__note">
              <p className="mono mono--sm">Lesson complete — remember</p>
              <ul className="ideas">
                {lesson.takeaways.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          ) : (
            <StepNote s={s} step={step} />
          )}
          {t.status === 'playing' ? (
            <StepPlayControls s={s} step={step} />
          ) : t.status === 'revealed' ? (
            <div className="play__controls">
              <button type="button" className="btn btn--sm" onClick={() => go(stepIndex)} autoFocus>
                Now you try
              </button>
              {!lastStep ? (
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => go(stepIndex + 1)}>
                  Skip for now
                </button>
              ) : null}
            </div>
          ) : (
            <div className="play__controls">
              {!lastStep ? (
                <button type="button" className="btn btn--sm" onClick={() => go(stepIndex + 1)} autoFocus>
                  Next step
                </button>
              ) : nextOpen >= 0 ? (
                <button type="button" className="btn btn--sm" onClick={() => go(nextOpen)} autoFocus>
                  Step {nextOpen + 1} is left
                </button>
              ) : after ? (
                <Link className="btn btn--sm" to={after.to} autoFocus>
                  Next — {after.title}
                </Link>
              ) : (
                <Link className="btn btn--sm" to="/learn/roadmap" autoFocus>
                  Back to the roadmap
                </Link>
              )}
              <button type="button" className="btn btn--quiet btn--sm" onClick={() => go(stepIndex)}>
                Again
              </button>
            </div>
          )}
        </>
      }
    />
  )
}
