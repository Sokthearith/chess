import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Board, type BoardArrow } from '../board/Board'
import { Celebration, type CelebrationTone } from '../components/Celebration'
import { Clock } from '../components/Clock'
import { Corner } from '../components/Corner'
import { DrawHint } from '../components/DrawHint'
import { SaveToggle } from '../components/SaveToggle'
import { EvalBar } from '../components/EvalBar'
import { MoveList } from '../components/MoveList'
import { Nav } from '../components/Nav'
import { formatEvaluation } from '../engine'
import { useEngine } from '../engine/useEngine'
import { START_FEN, positionFromFen, positionProblem, resultOf } from '../game/rules'
import { moveNumberOf, pgnMovetext, setupHeaders } from '../game/fen'
import type { Color } from '../game/types'
import { useClock } from '../game/useClock'
import { LEVELS, levelOf, useComputer } from '../game/useComputer'
import { useGame } from '../game/useGame'
import { TIME_CONTROLS, hasSavedConfig, readConfig, saveConfig, type PlayConfig } from '../game/playConfig'
import { moveSound, play } from '../sound/sounds'
import { storePgn } from '../analysis/library'
import { useLiveEval } from '../analysis/useLiveEval'
import { awardGame, type GamePay } from '../learn/play'
import { ShortcutSheet } from '../components/ShortcutSheet'

const PLAY_KEYS: [string, string][] = [
  ['Tab', 'Reach the board (once), then the buttons'],
  ['Arrows', 'On the board: move between squares'],
  ['Enter / Space', 'On the board: pick a piece up, put it down'],
  ['Esc', 'On the board: drop the piece, clear drawings'],
  ['← / →', 'Off the board: step back and forward through the moves'],
  ['Right-click / long press', 'Mark a square; drag to draw an arrow'],
  ['?', 'Show these keys'],
]

const NAMES: Record<Color, string> = { w: 'White', b: 'Black' }
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')

/* ------------------------------------------------------------------ setup */

/** A row of mutually exclusive buttons, announced as a radio group. */
function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; sub?: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="seg">
      <legend className="mono mono--sm">{label}</legend>
      <div className="seg__row">
        {options.map((o) => (
          <label key={String(o.value)} className={`seg__opt${o.value === value ? ' seg__opt--on' : ''}`}>
            <input type="radio" className="visually-hidden" name={label} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span className="seg__label">{o.label}</span>
            {o.sub ? <span className="seg__sub">{o.sub}</span> : null}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Setup({ config, onChange, onStart, returning, startFen, onClearFen }: { config: PlayConfig; onChange: (c: PlayConfig) => void; onStart: () => void; returning: boolean; startFen: string; onClearFen: () => void }) {
  const set = <K extends keyof PlayConfig>(k: K, v: PlayConfig[K]) => onChange({ ...config, [k]: v })
  const level = levelOf(config.level)
  const custom = startFen !== START_FEN
  const preview = useMemo(() => positionFromFen(startFen), [startFen])
  const tc = TIME_CONTROLS.find((t) => t.id === config.time) ?? TIME_CONTROLS[0]
  return (
    <>
      <Nav />
      <main id="main" className="container play">
        <h1 className="visually-hidden">Play: set up a game</h1>
        <div className="play__frame">
          <Corner pos="tl" label="New game" value={config.opponent === 'computer' ? `v Stockfish, level ${level.level}` : 'v a friend'} cross />
          <Corner pos="tr" label="Clock" value={tc.id === 'none' ? 'none' : tc.label} cross />
          <div className="play__main play__main--solo setup__preview">
            <div className="board-stage">
              <Board
                position={preview}
                orientation={config.side === 'b' ? 'b' : 'w'}
                selected={null}
                targets={[]}
                interactive={false}
                pendingPromotion={null}
                onSelect={() => {}}
                onMove={() => false}
                onPromote={() => {}}
                onCancelPromotion={() => {}}
                label={custom ? 'The set-up position' : 'Starting position'}
              />
            </div>
          </div>
          <form
            className="play__side setup"
            aria-label="Game setup"
            onSubmit={(e) => {
              e.preventDefault()
              onStart()
            }}
          >
            <h2 className="setup__title">New game</h2>
            {custom ? (
              <p className="setup__fen mono mono--sm">
                From a set-up position — {preview.turn === 'w' ? 'White' : 'Black'} to move. No XP for these games.{' '}
                <Link to={`/editor?fen=${encodeURIComponent(startFen)}`}>Edit it</Link> or{' '}
                <button type="button" className="link-button" onClick={onClearFen}>
                  use the normal start
                </button>
              </p>
            ) : null}
            {returning ? (
              <button type="button" className="btn setup__again" onClick={onStart}>
                Play again — {config.opponent === 'computer' ? `level ${level.level}` : 'a friend'} · {tc.id === 'none' ? 'no clock' : tc.label}
              </button>
            ) : null}
            <p className="setup__note setup__online">
              Want a human opponent? <Link to="/online">Play online</Link> against anyone, or send a friend a link. Or start from any position: <Link to="/editor">set one up</Link>.
            </p>
            <Segmented
              label="Opponent"
              value={config.opponent}
              onChange={(v) => set('opponent', v)}
              options={[
                { value: 'computer', label: 'Computer', sub: 'Stockfish, 8 levels' },
                { value: 'friend', label: 'A friend', sub: 'Same device, take turns' },
              ]}
            />
            {config.opponent === 'computer' ? (
              <>
                <fieldset className="seg">
                  <legend className="mono mono--sm">
                    Level — {level.level}, {level.name}
                  </legend>
                  <div className="seg__row seg__row--levels">
                    {LEVELS.map((l) => (
                      <label key={l.level} className={`seg__opt seg__opt--num${l.level === config.level ? ' seg__opt--on' : ''}`} title={l.name}>
                        <input type="radio" className="visually-hidden" name="level" checked={l.level === config.level} onChange={() => set('level', l.level)} />
                        <span className="seg__label">{l.level}</span>
                        <span className="visually-hidden">{l.name}</span>
                      </label>
                    ))}
                  </div>
                  <p className="setup__note">{level.note}</p>
                </fieldset>
                <Segmented
                  label="You play"
                  value={config.side}
                  onChange={(v) => set('side', v)}
                  options={[
                    { value: 'w', label: 'White' },
                    { value: 'random', label: 'Random' },
                    { value: 'b', label: 'Black' },
                  ]}
                />
              </>
            ) : null}
            <fieldset className="seg">
              <legend className="mono mono--sm">Time — minutes + seconds a move</legend>
              <div className="seg__row seg__row--time">
                {TIME_CONTROLS.map((t) => (
                  <label key={t.id} className={`seg__opt${t.id === config.time ? ' seg__opt--on' : ''}`}>
                    <input type="radio" className="visually-hidden" name="time" checked={t.id === config.time} onChange={() => set('time', t.id)} />
                    <span className="seg__label">{t.label}</span>
                    <span className="seg__sub">{t.kind}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="check">
              <input type="checkbox" checked={config.showEval} onChange={(e) => set('showEval', e.target.checked)} />
              <span>Show the evaluation bar while playing</span>
            </label>
            <button type="submit" className="btn setup__start">
              Start game
            </button>
          </form>
        </div>
      </main>
    </>
  )
}

/* ------------------------------------------------------------------- game */

function statusLine(game: ReturnType<typeof useGame>, thinking: boolean): string {
  const { state, position, isLive } = game
  if (state.result) {
    const r = state.result
    if (r.winner) return `${NAMES[r.winner]} wins by ${r.reason}`
    return `Draw by ${r.reason}`
  }
  if (!isLive) return `Viewing ${state.viewPly ? `move ${moveNumberOf(state.viewPly, state.startFen).n}` : 'the start'} — press Back to live to play on`
  if (thinking) return 'Stockfish is thinking…'
  const side = NAMES[position.turn]
  if (position.checkSquare) return `${side} to move, in check`
  return `${side} to move`
}

/** A button that asks once: first press arms it, second press within 4s fires. */
function useArmed(timeoutMs = 4000) {
  const [armed, setArmed] = useState<string | null>(null)
  useEffect(() => {
    if (!armed) return
    const t = window.setTimeout(() => setArmed(null), timeoutMs)
    return () => window.clearTimeout(t)
  }, [armed, timeoutMs])
  return { armed, arm: setArmed, disarm: () => setArmed(null) }
}

interface GameProps {
  config: PlayConfig
  /** The side the player has (computer games); in friend games, the side at the bottom. */
  you: Color
  /** Play again; against the computer `levelStep` makes it one level easier (−1) or harder (+1). */
  onRematch: (levelStep?: number) => void
  onSetup: () => void
  /** The position the game starts from: the normal start, or one set up in the editor. */
  startFen: string
}

/** The result's cause in plain words, for the card. */
function reasonWords(reason: string, vsComputer: boolean, youLost: boolean, loser: Color | null): string {
  switch (reason) {
    case 'checkmate':
      return 'Checkmate'
    case 'time':
      return vsComputer && youLost ? 'Your clock ran out' : `${loser ? NAMES[loser] : 'A'} clock ran out`.replace('White clock', "White's clock").replace('Black clock', "Black's clock")
    case 'resignation':
      return vsComputer ? 'You resigned' : `${loser ? NAMES[loser] : 'A player'} resigned`
    case 'agreement':
      return 'Draw agreed'
    case 'stalemate':
      return 'Stalemate'
    case 'threefold repetition':
      return 'The same position three times'
    case 'insufficient material':
      return 'Not enough pieces left to mate'
    case 'fifty-move rule':
      return 'Fifty moves without a capture or pawn move'
    default:
      return reason.charAt(0).toUpperCase() + reason.slice(1)
  }
}

function Game({ config, you, onRematch, onSetup, startFen }: GameProps) {
  const navigate = useNavigate()
  const game = useGame(startFen, you)
  const custom = startFen !== START_FEN
  const { state, position } = game
  const vsComputer = config.opponent === 'computer'
  const tc = TIME_CONTROLS.find((t) => t.id === config.time) ?? TIME_CONTROLS[0]
  const timed = tc.minutes > 0
  const level = levelOf(config.level)

  const onFlag = useCallback(
    (loser: Color) => game.end({ status: 'timeout', winner: other(loser), reason: 'time' }),
    [game],
  )
  const { clock, press, pause } = useClock({ initialMs: Math.max(1, tc.minutes) * 60_000, incrementMs: tc.increment * 1000 }, timed ? onFlag : undefined)
  const { evaluation, engineName, engineStatus } = useEngine(state.fen, game.isLive && config.showEval)
  const { armed, arm, disarm } = useArmed()
  const resultButton = useRef<HTMLButtonElement>(null)
  const startedAt = useRef(Date.now())
  const plies = state.history.length
  /** A hint or takeback was used: the game still pays finish XP, never a win. */
  const assisted = useRef(false)
  /** XP is paid once per game, even if a lost game is taken back and finished again. */
  const paid = useRef(false)
  const [pay, setPay] = useState<GamePay | null>(null)
  const [celebration, setCelebration] = useState<{ word: string; tone: CelebrationTone; delay: number } | null>(null)
  const [cardDelay, setCardDelay] = useState<number | null>(null)
  const [cardOpen, setCardOpen] = useState(true)
  /** The position a hint was asked for; the arrow goes as soon as anyone moves. */
  const [hintFor, setHintFor] = useState<string | null>(null)
  const hint = useLiveEval(state.fen, hintFor === state.fen)

  const computerSide: Color | null = vsComputer ? other(you) : null
  const computerToMove = !!computerSide && position.turn === computerSide && game.isLive && !state.result && !state.pendingPromotion
  // The live turn, not the viewed one: the computer only ever moves in the live position.
  const liveTurn: Color = state.fen.split(' ')[1] === 'b' ? 'b' : 'w'
  const computerActive = !!computerSide && liveTurn === computerSide && !state.result
  const { thinking, fallback } = useComputer(state.fen, computerActive, config.level, (m) => {
    game.attemptMove(m)
  })

  // The clock follows the game: it starts on White's first move and stops when the game ends.
  useEffect(() => {
    if (plies === 0 || !timed) return
    press(state.history[plies - 1].color)
  }, [plies]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (state.result) {
      pause()
      resultButton.current?.focus()
    }
  }, [state.result, pause])

  // Sound follows the game.
  const prevPlies = useRef(plies)
  useEffect(() => {
    const prev = prevPlies.current
    prevPlies.current = plies
    if (plies > prev) play(moveSound(state.history[plies - 1].san))
    else if (plies < prev) play('move')
  }, [plies]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const r = state.result
    if (!r) {
      setCelebration(null)
      setCardDelay(null)
      return
    }
    setCardOpen(true)
    const mate = r.status === 'checkmate'
    const outcome = !r.winner ? 'draw' : !vsComputer || r.winner === you ? 'win' : 'loss'
    play(vsComputer ? outcome : r.winner ? 'end' : 'draw', mate ? 420 : 120)

    // Win or draw: the word slams across the board once the mated king has fallen. A loss gets no fanfare.
    if (outcome !== 'loss') {
      const delay = mate ? 700 : 150
      const word = mate ? 'Checkmate' : !r.winner ? 'Draw' : vsComputer ? 'You win' : `${NAMES[r.winner]} wins`
      setCelebration({ word, tone: r.winner ? 'win' : 'draw', delay })
      setCardDelay(delay + 1500)
    }

    if (!vsComputer || !plies) return
    try {
      storePgn(pgn(), `You v Stockfish level ${level.level}`, 'Played here')
    } catch {
      /* storage refused: the game is still on the board */
    }
    if (custom) {
      setPay({ xp: 0, note: 'No XP — this game started from a set-up position' })
      return
    }
    if (paid.current) {
      setPay({ xp: 0, note: 'No more XP — this game was already scored' })
      return
    }
    paid.current = true
    setPay(awardGame({ mode: 'computer', result: outcome, level: config.level, plies, mate, resigned: r.status === 'resigned', assisted: assisted.current }))
  }, [state.result]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (state.viewPly === null) return
    if (state.viewPly > 0) play(moveSound(state.history[state.viewPly - 1].san))
  }, [state.viewPly]) // eslint-disable-line react-hooks/exhaustive-deps
  const runningSide = state.result || !timed ? null : clock.running
  const secondsLeft = runningSide ? Math.ceil(clock[runningSide] / 1000) : null
  useEffect(() => {
    if (secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 10) play('tick')
  }, [secondsLeft])

  // Left and right arrows walk the move list when focus is outside the board.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const t = e.target as HTMLElement | null
      if (t?.closest('[role="grid"], [role="dialog"], dialog, input, textarea, select')) return
      e.preventDefault()
      const current = state.viewPly ?? plies
      const next = e.key === 'ArrowLeft' ? Math.max(0, current - 1) : Math.min(plies, current + 1)
      game.view(next === plies ? null : next)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [game, plies, state.viewPly])

  const inProgress = plies > 0 && !state.result

  const takeback = () => {
    if (!game.isLive || !plies) return
    if (vsComputer) assisted.current = true
    // Against the computer, take back your own last move too, so it is your turn again.
    if (vsComputer && liveTurn === you && plies >= 2) {
      game.undo()
      game.undo()
    } else game.undo()
  }
  const leave = (then: () => void) => {
    if (inProgress && armed !== 'leave') {
      arm('leave')
      return
    }
    disarm()
    then()
  }
  const resign = () => {
    if (!inProgress) return
    if (armed !== 'resign') {
      arm('resign')
      return
    }
    disarm()
    const loser = vsComputer ? you : liveTurn
    game.end({ status: 'resigned', winner: other(loser), reason: 'resignation' })
  }
  const offerDraw = () => {
    if (!inProgress) return
    if (armed !== 'draw') {
      arm('draw')
      return
    }
    disarm()
    game.end({ status: 'draw', winner: null, reason: 'agreement' })
  }

  const nameOf = (c: Color) => (vsComputer ? (c === you ? 'You' : `Stockfish — level ${level.level}`) : NAMES[c])
  const pgn = () => {
    const r = state.result
    const res = r ? (r.winner === 'w' ? '1-0' : r.winner === 'b' ? '0-1' : '1/2-1/2') : '*'
    const white = vsComputer ? (you === 'w' ? 'You' : `Stockfish level ${level.level}`) : 'White'
    const black = vsComputer ? (you === 'b' ? 'You' : `Stockfish level ${level.level}`) : 'Black'
    const moves = pgnMovetext(state.history.map((m) => m.san), startFen)
    const d = new Date()
    const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
    return `[Event "Oukplay game"]\n[Date "${date}"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${res}"]\n${setupHeaders(startFen)}\n${moves} ${res}`
  }
  const review = () => {
    const text = pgn()
    const title = vsComputer ? `You v Stockfish level ${level.level}` : 'White v Black'
    try {
      navigate(`/analysis/pgn/${storePgn(text, title, 'Played here')}`)
    } catch {
      /* storage refused: stay on the board */
    }
  }

  const top: Color = other(state.orientation)
  const bottom: Color = state.orientation
  const running = state.result ? null : plies ? liveTurn : null
  const status = statusLine(game, thinking)
  const moveNo = moveNumberOf(plies + 1, startFen).n

  const result = state.result
  const player = (c: Color, slot: 'top' | 'bottom') => (
    <div className={`player player--${slot}`}>
      <div className="player__name">
        <span className="mono">
          {nameOf(c)}
          {vsComputer ? <span className="mono--mute"> · {NAMES[c].toLowerCase()}</span> : null}
        </span>
        <span className="mono mono--sm mono--mute">{!result && liveTurn === c ? (vsComputer && c === computerSide ? 'thinking' : 'to move') : 'waiting'}</span>
      </div>
      {timed ? <Clock ms={clock[c]} active={running === c} label={NAMES[c]} /> : null}
    </div>
  )

  const youWon = vsComputer && result?.winner === you
  const youLost = vsComputer && !!result?.winner && result.winner !== you
  const headline = !result ? '' : result.winner ? (vsComputer ? (youWon ? 'You win' : 'You lost') : `${NAMES[result.winner]} wins`) : 'Draw'
  const loser: Color | null = result?.winner ? other(result.winner) : null
  const why = result ? `${reasonWords(result.reason, vsComputer, youLost, loser)} on move ${Math.max(1, Math.ceil(plies / 2))}` : ''

  const yourTurnToPlay = vsComputer && game.canPlay && liveTurn === you && !thinking && !state.pendingPromotion
  const hintShown = hintFor === state.fen
  const askHint = () => {
    if (!yourTurnToPlay) return
    assisted.current = true
    setHintFor(state.fen)
  }
  const best = hintShown ? hint.evaluation?.bestMove : undefined
  const arrows: BoardArrow[] = best ? [{ from: best.slice(0, 2), to: best.slice(2, 4), tone: 'best' }] : []
  const hintLabel = !hintShown ? 'Hint' : hint.thinking ? 'Thinking…' : best ? 'Hint shown' : 'No hint'
  const takebackLoss = () => {
    setCelebration(null)
    takeback()
  }
  const engineLabel = !config.showEval
    ? 'bar off'
    : engineStatus === 'loading'
      ? `${engineName}, loading`
      : engineStatus === 'failed'
        ? 'failed to load'
        : engineStatus === 'ready' && evaluation
          ? `${formatEvaluation(evaluation)}${evaluation.depth ? ` at depth ${evaluation.depth}` : ''}`
          : engineName

  return (
    <>
      <Nav />
      <main id="main" className="container play">
        <h1 className="visually-hidden">Play</h1>
        <div className="play__frame">
          <Corner pos="tl" label="Move" value={String(moveNo)} cross />
          <Corner pos="tr" label={vsComputer ? `Level ${level.level}` : 'Clock'} value={timed ? tc.label : 'no clock'} cross />
          <Corner pos="bl" label="Status" value={status} />
          <Corner pos="br" label="Eval bar" value={fallback && vsComputer ? "engine didn't load — the computer plays random moves" : engineLabel} mute />

          <div className={`play__main${config.showEval ? '' : ' play__main--solo'}`}>
            <div className="board-stage">
              <Board
                position={position}
                orientation={state.orientation}
                selected={state.selected}
                targets={game.targets}
                interactive={game.canPlay && !computerToMove && !thinking}
                pendingPromotion={state.pendingPromotion}
                onSelect={game.select}
                onMove={game.attemptMove}
                onPromote={game.promote}
                onCancelPromotion={game.cancelPromotion}
                mated={result?.status === 'checkmate' && game.isLive ? position.checkSquare : null}
                arrows={arrows}
                onIllegal={() => play('illegal')}
              />
              {celebration ? <Celebration key={celebration.word + plies} word={celebration.word} tone={celebration.tone} delay={celebration.delay} onDone={() => setCelebration(null)} /> : null}
              {result && cardOpen ? (
                <div
                  className={`result${cardDelay ? ' result--late' : ''}`}
                  style={cardDelay ? ({ '--card-delay': `${cardDelay}ms` } as CSSProperties) : undefined}
                  role="dialog"
                  aria-labelledby="result-head"
                  aria-describedby="result-why"
                >
                  <div className="result__card on-ink">
                    <h2 id="result-head">{headline}</h2>
                    <p id="result-why" className="mono mono--mute">
                      {why}
                    </p>
                    {pay ? <p className="mono mono--sm result__xp">{pay.note}</p> : null}
                    <div className="result__actions">
                      <button ref={resultButton} type="button" className="btn" onClick={() => onRematch()}>
                        Rematch
                      </button>
                      {vsComputer && config.level > 1 ? (
                        <button type="button" className="btn btn--quiet" onClick={() => onRematch(-1)}>
                          Easier
                        </button>
                      ) : null}
                      {vsComputer && config.level < 8 ? (
                        <button type="button" className="btn btn--quiet" onClick={() => onRematch(1)}>
                          Harder
                        </button>
                      ) : null}
                      {youLost && result.status === 'checkmate' && plies >= 2 ? (
                        <button type="button" className="btn btn--quiet" onClick={takebackLoss}>
                          Take back last move
                        </button>
                      ) : null}
                      {plies ? (
                        <button type="button" className="btn btn--quiet" onClick={review}>
                          Review game
                        </button>
                      ) : null}
                      <button type="button" className="btn btn--quiet" onClick={() => setCardOpen(false)}>
                        View board
                      </button>
                      <button type="button" className="btn btn--quiet" onClick={onSetup}>
                        New setup
                      </button>
                      {plies ? <SaveToggle game={{ id: `played:${startedAt.current}`, title: vsComputer ? `You v Stockfish level ${level.level}` : 'White v Black', source: 'Played here', pgn: pgn(), result: result.winner === 'w' ? '1-0' : result.winner === 'b' ? '0-1' : '½-½', date: new Date(startedAt.current).toISOString().slice(0, 10) }} /> : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
            {config.showEval ? <EvalBar evaluation={evaluation} orientation={state.orientation} /> : null}
          </div>

          <aside className="play__side" aria-label="Game">
            {player(top, 'top')}
            <p className="status mono mono--sm mono--mute" role="status" aria-live="polite">
              {status}
            </p>
            <MoveList history={state.history} viewPly={state.viewPly} onView={game.view} startFen={startFen} />
            {player(bottom, 'bottom')}
            <div className="play__controls">
              {!game.isLive ? (
                <button type="button" className="btn btn--sm" onClick={() => game.view(null)}>
                  Back to live
                </button>
              ) : null}
              {result && !cardOpen ? (
                <button type="button" className="btn btn--sm" onClick={() => setCardOpen(true)}>
                  Show result
                </button>
              ) : null}
              {vsComputer ? (
                <button type="button" className="btn btn--quiet btn--sm" onClick={askHint} disabled={!yourTurnToPlay || hintShown} title="Shows Stockfish's best move. A game with a hint earns finish XP only.">
                  {hintLabel}
                </button>
              ) : null}
              <button type="button" className="btn btn--quiet btn--sm" onClick={takeback} disabled={!plies || !game.isLive || !!result}>
                Take back
              </button>
              <button type="button" className="btn btn--quiet btn--sm" onClick={game.flip}>
                Flip
              </button>
              {!vsComputer ? (
                <button type="button" className="btn btn--quiet btn--sm" onClick={offerDraw} disabled={!inProgress} aria-pressed={armed === 'draw' || undefined}>
                  {armed === 'draw' ? 'Confirm draw' : 'Draw'}
                </button>
              ) : null}
              <button type="button" className="btn btn--quiet btn--sm" onClick={resign} disabled={!inProgress} aria-pressed={armed === 'resign' || undefined}>
                {armed === 'resign' ? 'Confirm resign' : 'Resign'}
              </button>
              <button type="button" className="btn btn--quiet btn--sm" onClick={() => leave(onSetup)} aria-pressed={armed === 'leave' || undefined}>
                {armed === 'leave' ? 'Leave this game?' : 'New game'}
              </button>
              {plies && result ? (
                <button type="button" className="btn btn--quiet btn--sm" onClick={review}>
                  Review game
                </button>
              ) : null}
              <ShortcutSheet keys={PLAY_KEYS} />
            </div>
            {armed ? (
              <p className="mono mono--sm mono--mute" role="status">
                Press again to confirm.
              </p>
            ) : null}
            <DrawHint />
          </aside>
        </div>
      </main>
    </>
  )
}

/* ------------------------------------------------------------------- page */

const sideFor = (c: PlayConfig): Color => (c.opponent === 'friend' ? 'w' : c.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : c.side)

export function Play() {
  const location = useLocation()
  const navigate = useNavigate()
  // `/play?now` (the home page's Play now) skips the form and starts with the last settings.
  const [now] = useState(() => new URLSearchParams(location.search).has('now'))
  const [config, setConfig] = useState<PlayConfig>(readConfig)
  const [returning] = useState(hasSavedConfig)
  const [phase, setPhase] = useState<'setup' | 'playing'>(now ? 'playing' : 'setup')
  const [round, setRound] = useState(0)
  const [you, setYou] = useState<Color>(() => sideFor(config))
  // `/play?fen=…` (from the board editor) starts from that position, if it can be played.
  const [startFen, setStartFen] = useState(() => {
    const f = new URLSearchParams(location.search).get('fen')
    return f && !positionProblem(f) && !resultOf(f) ? f : START_FEN
  })
  const clearFen = () => {
    setStartFen(START_FEN)
    navigate('/play', { replace: true })
  }

  useEffect(() => {
    if (!now) return
    saveConfig(config)
    play('start')
    navigate('/play', { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const save = (c: PlayConfig) => {
    setConfig(c)
    saveConfig(c)
  }
  const start = () => {
    saveConfig(config)
    setYou(sideFor(config))
    setRound((r) => r + 1)
    setPhase('playing')
    play('start')
  }
  const rematch = (levelStep = 0) => {
    if (levelStep) save({ ...config, level: Math.max(1, Math.min(8, config.level + levelStep)) })
    // Against the computer a rematch swaps colours when the side was random.
    if (config.opponent === 'computer' && config.side === 'random') setYou((y) => other(y))
    setRound((r) => r + 1)
    play('start')
  }

  if (phase === 'setup') return <Setup config={config} onChange={save} onStart={start} returning={returning} startFen={startFen} onClearFen={clearFen} />
  return <Game key={round} config={config} you={you} onRematch={rematch} onSetup={() => setPhase('setup')} startFen={startFen} />
}
