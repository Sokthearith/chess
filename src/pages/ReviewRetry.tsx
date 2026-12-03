import { useMemo, useState } from 'react'
import { Board, type BoardArrow } from '../board/Board'
import type { PgnMove } from '../analysis/pgn'
import { JUDGEMENT_WORD, winPercent, type Judgement, type MoveReview } from '../analysis/review'
import { playMove } from '../analysis/variation'
import { Corner } from '../components/Corner'
import { Footer } from '../components/Footer'
import { Nav } from '../components/Nav'
import { legalTargets, positionFromFen } from '../game/rules'
import type { Color, MoveIntent, Square } from '../game/types'
import { awardRetry } from '../learn/play'
import { play } from '../sound/sounds'

/**
 * Retry your mistakes (DESIGN.md §19): after a review, step through each
 * position where you went wrong, with the engine's arrow hidden, and find a
 * better move. Stockfish's first choice passes, and so does its second when it
 * is nearly as good. Each mistake fixed first time pays a little XP, once.
 */

const WRONG: Judgement[] = ['blunder', 'miss', 'mistake']

/** The plies (1-based) to retry for `side`: its mistakes, misses and blunders, or its inaccuracies if it made none. */
export function retryPlies(graded: (MoveReview | undefined)[], side: Color): number[] {
  const pick = (kinds: Judgement[]) => graded.flatMap((g, i) => (g && g.color === side && kinds.includes(g.judgement) ? [i + 1] : []))
  const serious = pick(WRONG)
  return serious.length ? serious : pick(['inaccuracy'])
}

const article = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`

const sameMove = (lan: string, uci: string) => lan.slice(0, 4) === uci.slice(0, 4) && (uci.length < 5 || lan[4] === uci[4])

/** 'best' for the engine's choice, 'excellent' for a second choice within five points of it, otherwise null. */
function judge(lan: string, mr: MoveReview): 'best' | 'excellent' | null {
  const ev = mr.evalBefore
  const best = mr.bestMove ?? ev?.bestMove
  if (best && sameMove(lan, best)) return 'best'
  const second = ev?.second
  if (ev && second?.move && sameMove(lan, second.move)) {
    const mover = (s: Parameters<typeof winPercent>[0]) => (mr.color === 'w' ? winPercent(s) : 100 - winPercent(s))
    if (mover(ev) - mover(second) <= 5) return 'excellent'
  }
  return null
}

type Outcome = 'first' | 'later' | 'shown'

interface Props {
  gameKey: string
  fens: string[]
  moves: PgnMove[]
  graded: (MoveReview | undefined)[]
  side: Color
  onClose: () => void
}

export function ReviewRetry({ gameKey, fens, moves, graded, side, onClose }: Props) {
  const list = useMemo(() => retryPlies(graded, side), [graded, side])
  const [idx, setIdx] = useState(0)
  const [results, setResults] = useState<Record<number, Outcome>>({})
  const [wrong, setWrong] = useState(0)
  const [shown, setShown] = useState(false)
  const [found, setFound] = useState<{ move: PgnMove; kind: 'best' | 'excellent'; xp: number; outcome: Outcome } | null>(null)
  const [note, setNote] = useState('')
  const [selected, setSelected] = useState<Square | null>(null)

  const finished = idx >= list.length
  const ply = list[Math.min(idx, list.length - 1)] ?? 1
  const mr = graded[ply - 1]
  const played = moves[ply - 1]
  const fenBefore = fens[ply - 1]
  const prior = ply > 1 ? moves[ply - 2] : null
  const fen = found ? found.move.fenAfter : fenBefore
  const position = useMemo(
    () => positionFromFen(fen, found ? { from: found.move.from, to: found.move.to } : prior ? { from: prior.from, to: prior.to } : null),
    [fen, found, prior],
  )
  const targets = useMemo(() => (selected && !found ? legalTargets(fen, selected) : []), [selected, found, fen])
  const best = mr?.bestMove ?? mr?.evalBefore?.bestMove
  const arrows: BoardArrow[] = shown && best && !found ? [{ from: best.slice(0, 2), to: best.slice(2, 4), tone: 'best' }] : []

  const attempt = (intent: MoveIntent): boolean => {
    if (!mr || found) return false
    const m = playMove(fenBefore, intent, ply)
    setSelected(null)
    if (!m) return false
    const kind = judge(m.lan, mr)
    if (!kind) {
      play('mistake')
      setWrong((w) => w + 1)
      setNote(
        played && sameMove(m.lan, played.lan)
          ? `That's the move from the game, the ${JUDGEMENT_WORD[mr.judgement]}. Look again.`
          : `Not quite: ${m.san} isn't one of Stockfish's top two moves here. Try again.`,
      )
      return false
    }
    const outcome: Outcome = shown ? 'shown' : wrong ? 'later' : 'first'
    const xp = outcome === 'first' ? awardRetry(gameKey, ply) : 0
    play(kind === 'best' ? 'great' : 'best')
    setFound({ move: m, kind, xp, outcome })
    setResults((r) => ({ ...r, [ply]: outcome }))
    setNote('')
    return true
  }

  const next = () => {
    if (!found) setResults((r) => ({ ...r, [ply]: r[ply] ?? 'shown' }))
    setIdx((i) => i + 1)
    setWrong(0)
    setShown(false)
    setFound(null)
    setNote('')
    setSelected(null)
  }
  const restart = () => {
    setIdx(0)
    setResults({})
    setWrong(0)
    setShown(false)
    setFound(null)
    setNote('')
  }

  const firstTry = Object.values(results).filter((r) => r === 'first').length
  const moveNo = `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'}`
  const sideName = side === 'w' ? 'White' : 'Black'

  return (
    <>
      <Nav />
      <main id="main" className="container play play--review">
        <h1 className="visually-hidden">Retry your mistakes</h1>
        <div className="play__frame">
          <Corner pos="tl" label="Retry" value={finished ? 'done' : `${idx + 1} of ${list.length}`} cross />
          <Corner pos="tr" label="You play" value={sideName} cross />
          <Corner pos="bl" label="Found first try" value={`${firstTry} of ${list.length}`} />
          <Corner pos="br" label="Engine arrow" value={shown ? 'shown' : 'hidden'} mute />

          <div className="play__main play__main--solo">
            <div className="board-stage">
              <Board
                position={position}
                orientation={side}
                selected={selected}
                targets={targets}
                interactive={!found && !finished}
                pendingPromotion={null}
                onSelect={setSelected}
                onMove={attempt}
                onPromote={() => {}}
                onCancelPromotion={() => {}}
                onIllegal={() => play('illegal')}
                arrows={arrows}
                annotation={found ? { square: found.move.to, kind: found.kind, key: `${ply}${found.move.lan}` } : null}
                label={`Position before your move ${moveNo} — find a better move for ${sideName}`}
              />
            </div>
          </div>

          <aside className="play__side retry" aria-label="Retry">
            {finished ? (
              <div className="prompt">
                <p className="prompt__head">All {list.length} retried</p>
                <p>
                  You found {firstTry} of {list.length} on the first try. {firstTry === list.length ? 'A clean sweep.' : 'Run it again and the rest will stick.'}
                </p>
                <div className="play__controls">
                  <button type="button" className="btn btn--sm" onClick={onClose}>
                    Back to the review
                  </button>
                  <button type="button" className="btn btn--quiet btn--sm" onClick={restart}>
                    Again from the start
                  </button>
                </div>
              </div>
            ) : (
              <div className="prompt" role="status" aria-live="polite">
                <p className="prompt__head">{found ? (found.outcome === 'shown' ? 'Played it' : found.kind === 'best' ? 'Found it' : 'Good enough') : `${sideName} to play — move ${moveNo}`}</p>
                <p>
                  {found
                    ? `${found.move.san} ${found.kind === 'best' ? "is Stockfish's choice" : 'is nearly as good as the best move'}.${found.xp ? ` +${found.xp} XP.` : ''}`
                    : mr && played
                      ? `In the game ${sideName} played ${played.san}, ${article(JUDGEMENT_WORD[mr.judgement])}. Find a better move.`
                      : 'Find a better move.'}
                </p>
                {note ? <p className="mono mono--sm prompt__note">{note}</p> : null}
                <div className="play__controls">
                  {found ? (
                    <button type="button" className="btn btn--sm" onClick={next} autoFocus>
                      {idx + 1 < list.length ? 'Next mistake' : 'Finish'}
                    </button>
                  ) : (
                    <>
                      <button type="button" className="btn btn--quiet btn--sm" onClick={() => setShown(true)} disabled={shown || !best}>
                        Show me
                      </button>
                      <button type="button" className="btn btn--quiet btn--sm" onClick={next}>
                        Skip
                      </button>
                    </>
                  )}
                  <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>
                    Back to the review
                  </button>
                </div>
              </div>
            )}
            <ol className="retry__list" aria-label="Your mistakes">
              {list.map((p, i) => {
                const r = results[p]
                return (
                  <li key={p} className={`retry__item${i === idx ? ' retry__item--on' : ''}`}>
                    <span className="mono mono--sm">
                      {Math.ceil(p / 2)}
                      {p % 2 ? '.' : '…'} {moves[p - 1]?.san}
                    </span>
                    <span className="mono mono--sm mono--mute">{r === 'first' ? 'found' : r === 'later' ? 'found, 2nd try' : r === 'shown' ? 'shown' : i === idx ? 'now' : ''}</span>
                  </li>
                )
              })}
            </ol>
          </aside>
        </div>
      </main>
      <Footer />
    </>
  )
}
