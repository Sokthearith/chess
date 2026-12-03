import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Board } from '../board/Board'
import { Footer } from '../components/Footer'
import { Nav } from '../components/Nav'
import { OUK_GUIDE, OUK_START_NOTE, type OukPieceGuide } from '../game/ouk/guide'
import { useOukRules } from '../game/ouk/load'
import { readConfig, saveConfig } from '../game/playConfig'
import { useGame } from '../game/useGame'
import type { Rules } from '../game/variants'
import { play } from '../sound/sounds'

/** One piece on a small live board: its moves are shown, and it can be moved to try them. */
function PieceBoard({ rules, guide }: { rules: Rules; guide: OukPieceGuide }) {
  const game = useGame(guide.fen, 'w', rules)
  const { select } = game
  const atStart = game.state.history.length === 0
  // Show the piece's moves straight away, and again after a reset.
  useEffect(() => {
    if (atStart) select(guide.square)
  }, [atStart, select, guide.square])
  return (
    <div className="ouk-guide__board">
      <Board
        position={game.position}
        orientation="w"
        selected={game.state.selected}
        targets={game.targets}
        interactive={game.canPlay}
        pendingPromotion={null}
        onSelect={game.select}
        onMove={(m) => {
          const ok = game.attemptMove(m)
          if (ok) play('move')
          return ok
        }}
        onPromote={() => {}}
        onCancelPromotion={() => {}}
        variant="ouk"
        label={`${guide.name}: try its moves`}
      />
      {!atStart ? (
        <button type="button" className="link-button mono mono--sm" onClick={game.reset}>
          Put it back
        </button>
      ) : null}
    </div>
  )
}

/**
 * How to play Ouk Chatrang: the start, each piece on a live board (moves come
 * from ffish, and check:ouk holds the words to them), and how games end.
 */
export function OukRules() {
  const navigate = useNavigate()
  const ouk = useOukRules(true)
  const playComputer = () => {
    saveConfig({ ...readConfig(), variant: 'ouk' })
    navigate('/play')
  }
  const playOnline = () => {
    try {
      const key = 'oukplay.online.v1'
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), variant: 'ouk' }))
    } catch {
      /* private mode: the lobby starts on chess */
    }
    navigate('/online')
  }

  return (
    <>
      <Nav />
      <main id="main" className="container ouk-rules">
        <header className="ouk-rules__head">
          <p className="mono mono--sm">
            <Link to="/learn">Learn</Link> — Cambodian chess
          </p>
          <h1>Ouk Chatrang</h1>
          <p className="lead">
            Cambodia’s chess, a close cousin of Thai Makruk. The same board and the same idea, mate the king, but softer pieces: the neang and the kol only step, so games are slow, close fights where every fish matters.
          </p>
          <div className="play__controls">
            <button type="button" className="btn" onClick={playComputer}>
              Play the computer
            </button>
            <button type="button" className="btn btn--quiet" onClick={playOnline}>
              Play online
            </button>
          </div>
        </header>

        {ouk.status === 'failed' ? (
          <p className="connect__help connect__help--error mono mono--sm" role="alert">
            The Ouk rules did not load, so the boards cannot be shown. Check your connection and reload.
          </p>
        ) : !ouk.rules ? (
          <p className="mono mono--mute waiting-dot" role="status">
            Loading the rules
          </p>
        ) : (
          <>
            <section className="ouk-rules__start" aria-labelledby="start-head">
              <div className="ouk-guide__board ouk-guide__board--wide">
                <Board
                  position={ouk.rules.positionFromFen(ouk.rules.startFen)}
                  orientation="w"
                  selected={null}
                  targets={[]}
                  interactive={false}
                  pendingPromotion={null}
                  onSelect={() => {}}
                  onMove={() => false}
                  onPromote={() => {}}
                  onCancelPromotion={() => {}}
                  variant="ouk"
                  label="Ouk Chatrang starting position"
                />
              </div>
              <div>
                <h2 id="start-head">The start</h2>
                <p>{OUK_START_NOTE}</p>
                <p className="mono mono--sm mono--mute">White moves first. Tap a piece on any board below to see where it can go, and move it to try.</p>
              </div>
            </section>

            <section aria-labelledby="pieces-head">
              <div className="shelf__head">
                <h2 id="pieces-head">The pieces</h2>
                <p className="mono mono--sm mono--mute">dots — where it can go</p>
              </div>
              <ol className="ouk-guide">
                {OUK_GUIDE.map((g) => (
                  <li key={g.id} className="ouk-guide__item">
                    <PieceBoard rules={ouk.rules!} guide={g} />
                    <div className="ouk-guide__text">
                      <h3>{g.name}</h3>
                      <p className="mono mono--sm mono--mute">
                        {g.khmer} — like {g.like}
                      </p>
                      <p>{g.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="ouk-rules__ends" aria-labelledby="ends-head">
              <div className="shelf__head">
                <h2 id="ends-head">How a game ends</h2>
              </div>
              <dl className="ouk-rules__list">
                <dt>Checkmate</dt>
                <dd>As in chess: the king is attacked and has no way out.</dd>
                <dt>Stalemate</dt>
                <dd>No legal move but not in check: a draw.</dd>
                <dt>The counting rule</dt>
                <dd>
                  When no unpromoted fish are left, the side that is ahead has to mate within 64 moves, or the game is drawn. Once one side is down to a bare king the count gets shorter and depends on what the other side has: 8 with two boats, 16 with one, up to 64 with less, and it starts from the number of pieces on the board, not from zero. Oukplay keeps the count for you and shows the moves left under the board.
                </dd>
                <dt>Other draws</dt>
                <dd>The same position three times, a king and a lone horse (it cannot mate), or a draw both players agree to.</dd>
              </dl>
            </section>
            <p className="mono mono--sm mono--mute ouk-rules__credit">
              Rules and the computer opponent by Fairy-Stockfish (variant “cambodian”), free software under the GPL. Pieces drawn for this site.
            </p>
          </>
        )}
      </main>
      <Footer />
    </>
  )
}
