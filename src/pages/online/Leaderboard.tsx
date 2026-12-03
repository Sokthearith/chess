import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import { leaderboard } from '../../online/api'
import { useOnline } from '../../online/connection'
import { LEADERBOARD_SIZE, SPEEDS, type Leaderboard as Board, type Speed } from '../../online/protocol'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** The top players per speed. Only settled ratings count, so a lucky first week does not top the table. */
export function Leaderboard() {
  const [params, setParams] = useSearchParams()
  const speed: Speed = SPEEDS.find((s) => s === params.get('speed')) ?? 'blitz'
  const { user } = useOnline()
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setBoard(null)
    setError(null)
    leaderboard(speed)
      .then((b) => live && setBoard(b))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [speed])

  const me = user && !user.guest ? user.name.toLowerCase() : null

  return (
    <>
      <Nav />
      <main id="main" className="container leaders">
        <header className="online__head">
          <h1>Leaderboard</h1>
          <p className="lead">The top {LEADERBOARD_SIZE} players in each speed. Only settled ratings count: a rating marked “?” is still provisional and joins once it settles.</p>
        </header>
        <div className="seg__row leaders__tabs" role="tablist" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={s === speed} className={`seg__opt${s === speed ? ' seg__opt--on' : ''}`} onClick={() => setParams({ speed: s })}>
              <span className="seg__label">{cap(s)}</span>
            </button>
          ))}
        </div>
        {error ? (
          <p className="connect__help connect__help--error mono mono--sm" role="alert">
            {error}
          </p>
        ) : !board ? (
          <p className="mono mono--mute waiting-dot" role="status">
            Loading
          </p>
        ) : (
          <>
            <p className="mono mono--sm">
              {board.you
                ? `You — #${board.you.rank} in ${speed} — ${board.you.rating}`
                : user && !user.guest
                  ? `You — not ranked in ${speed} yet: keep playing rated ${speed} games`
                  : 'Sign in and play rated games to join the table'}
            </p>
            {board.players.length === 0 ? (
              <section className="online-empty">
                <h2>Nobody yet</h2>
                <p className="lead">No one has a settled {speed} rating yet. Be the first: play rated {speed} games until your rating loses its “?”.</p>
                <Link className="btn" to="/online">
                  Play online
                </Link>
              </section>
            ) : (
              <ol className="leaders__list" aria-label={`${cap(speed)} leaderboard`}>
                {board.players.map((p) => (
                  <li key={p.name} className={`leaders__row${p.name.toLowerCase() === me ? ' leaders__row--you' : ''}${p.rank <= 3 ? ' leaders__row--top' : ''}`}>
                    <span className="leaders__rank display">{p.rank}</span>
                    <Link className="leaders__name" to={`/u/${p.name}`}>
                      {p.name}
                    </Link>
                    <span className="leaders__meta mono mono--sm mono--mute">
                      {p.games} {p.games === 1 ? 'game' : 'games'}
                      {p.online ? ' — online' : ''}
                    </span>
                    <span className="leaders__rating display">{p.rating}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </main>
      <Footer />
    </>
  )
}
