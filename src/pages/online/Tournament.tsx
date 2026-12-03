import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import { onMessage, send, subscribeArena, useOnline } from '../../online/connection'
import { ARENA_FIRE_WIN, type ArenaStanding, type ArenaView } from '../../online/protocol'
import { play } from '../../sound/sounds'

const pad = (n: number) => String(n).padStart(2, '0')
/** 1:04:09 or 4:09. */
function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** The points of each game: 4s (wins on fire) stand out, losses are a dash. */
function Sheet({ sheet }: { sheet: number[] }) {
  if (!sheet.length) return <span className="arena__sheet mono mono--sm mono--mute">no games yet</span>
  return (
    <span className="arena__sheet mono mono--sm" aria-label={`Points per game: ${sheet.join(', ')}`}>
      {sheet.map((p, i) => (
        <span key={i} className={`arena__pt arena__pt--${p}`} aria-hidden="true">
          {p === 0 ? '–' : p}
        </span>
      ))}
    </span>
  )
}

function Row({ s, me }: { s: ArenaStanding; me: boolean }) {
  return (
    <li className={`arena__row${me ? ' arena__row--you' : ''}${s.paused || s.left ? ' arena__row--off' : ''}`}>
      <span className="arena__rank display">{s.rank}</span>
      <span className="arena__who">
        <Link className="arena__name" to={`/u/${s.name}`}>
          {s.name}
        </Link>
        <span className="mono mono--sm mono--mute">
          {s.rating}
          {s.fire ? ' — on fire' : ''}
          {s.left ? ' — left' : s.paused ? ' — paused' : ''}
          {s.playing ? (
            <>
              {' — '}
              <Link to={`/game/${s.playing}`}>playing</Link>
            </>
          ) : null}
        </span>
      </span>
      <Sheet sheet={s.sheet} />
      <span className={`arena__score display${s.fire ? ' arena__score--fire' : ''}`}>
        {s.score}
        {s.fire ? (
          <span className="arena__fire" aria-label="on fire: the next win counts double" title="On fire: the next win counts double">
            ×2
          </span>
        ) : null}
      </span>
    </li>
  )
}

/** One arena: the clock, your place and buttons, and the live standings. */
export function Tournament() {
  const { id = '' } = useParams()
  const { user, status: conn } = useOnline()
  const [arena, setArena] = useState<ArenaView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  /** Server time minus ours, so the countdown matches the server. */
  const skew = useRef(0)
  const lastStatus = useRef<string | null>(null)

  useEffect(() => {
    setArena(null)
    setError(null)
    const off = onMessage((m) => {
      if (m.t === 'arena' && m.arena.id === id) {
        skew.current = m.arena.now - Date.now()
        setArena(m.arena)
        setError(null)
        if (lastStatus.current === 'upcoming' && m.arena.status === 'live') play('start')
        lastStatus.current = m.arena.status
      } else if (m.t === 'error' && m.id === id) setError(m.message)
    })
    const unsub = subscribeArena(id)
    return () => {
      off()
      unsub()
    }
  }, [id])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const guest = !user || user.guest
  const serverNow = now + skew.current

  if (!arena)
    return (
      <>
        <Nav />
        <main id="main" className="container arena">
          <p className={`mono${error ? ' connect__help--error' : ' mono--mute waiting-dot'}`} role="status">
            {error ?? 'Loading the arena'}
          </p>
          {error ? (
            <p className="mono">
              <Link to="/tournaments">All arenas</Link>
            </p>
          ) : null}
        </main>
        <Footer />
      </>
    )

  const you = arena.you
  const minutes = Math.round((arena.endsAt - arena.startsAt) / 60_000)
  const clock =
    arena.status === 'upcoming'
      ? { label: 'Starts in', value: countdown(arena.startsAt - serverNow) }
      : arena.status === 'live'
        ? { label: 'Ends in', value: countdown(arena.endsAt - serverNow) }
        : {
            label: 'Finished',
            value: new Date(arena.endsAt).toLocaleDateString(),
          }
  const top = arena.standings.filter((s) => s.games > 0).slice(0, 3)

  const yourLine = (() => {
    if (guest) return null
    if (!you?.joined) return arena.status === 'finished' ? null : 'Join to be paired as soon as the arena runs.'
    if (you.left) return 'You left. Join again to carry on with the same score.'
    if (you.playing) return 'You are in a game.'
    if (arena.status === 'upcoming') return 'You are in. Stay on this page: your first game starts by itself when the clock runs out.'
    if (arena.status === 'finished') return null
    if (you.paused) return 'Paused: no new games until you carry on.'
    return 'Waiting for an opponent — stay on this page.'
  })()

  return (
    <>
      <Nav />
      <main id="main" className="container arena">
        <header className="arena__head">
          <div>
            <p className="mono mono--sm">
              <Link to="/tournaments">Arenas</Link> — {arena.tc.replace('+', ' + ')} {arena.rated ? 'rated' : 'casual'} — {minutes} minutes — by {arena.createdBy}
            </p>
            <h1>{arena.name}</h1>
          </div>
          <div className={`arena__clock arena__clock--${arena.status}`} role="timer" aria-live="off">
            <span className="mono mono--sm">{clock.label}</span>
            <span className="arena__time display">{clock.value}</span>
            <span className="mono mono--sm mono--mute">
              {arena.players} {arena.players === 1 ? 'player' : 'players'}
              {arena.live ? ` — ${arena.live} ${arena.live === 1 ? 'game' : 'games'} on` : ''}
            </span>
          </div>
        </header>

        {arena.status === 'finished' && !you?.joined ? null : (
          <section className="arena__you" aria-label="You in this arena">
            {guest ? (
              <p className="lead">
                <Link to={`/login?next=/tournament/${arena.id}`}>Sign in</Link> to play in arenas. Anyone can watch.
              </p>
            ) : (
              <>
                {you?.joined && !you.left ? (
                  <p className="arena__mine">
                    <span className="display arena__mine-score">{you.score}</span>
                    <span className="mono mono--sm">
                      {you.score === 1 ? 'point' : 'points'}
                      {you.rank ? ` — #${you.rank} of ${arena.players}` : ''}
                    </span>
                  </p>
                ) : null}
                <p className={`mono mono--sm${you?.waiting ? ' waiting-dot' : ''}`} role="status">
                  {yourLine}
                </p>
                <div className="play__controls">
                  {you?.playing ? (
                    <Link className="btn" to={`/game/${you.playing}`}>
                      Go to your game
                    </Link>
                  ) : null}
                  {arena.status !== 'finished' && (!you?.joined || you.left) ? (
                    <button type="button" className="btn" onClick={() => send({ t: 'arena.join', id: arena.id })} disabled={conn !== 'open'}>
                      {you?.left ? 'Join again' : 'Join the arena'}
                    </button>
                  ) : null}
                  {arena.status === 'live' && you?.joined && !you.left ? (
                    <button
                      type="button"
                      className="btn btn--quiet"
                      onClick={() =>
                        send({
                          t: 'arena.pause',
                          id: arena.id,
                          on: !you.paused,
                        })
                      }
                    >
                      {you.paused ? 'Carry on' : 'Pause'}
                    </button>
                  ) : null}
                  {arena.status !== 'finished' && you?.joined && !you.left ? (
                    <button type="button" className="btn btn--quiet" onClick={() => send({ t: 'arena.leave', id: arena.id })}>
                      {arena.status === 'upcoming' ? 'Leave' : 'Leave for good'}
                    </button>
                  ) : null}
                </div>
              </>
            )}
            {error ? (
              <p className="connect__help connect__help--error mono mono--sm" role="alert">
                {error}
              </p>
            ) : null}
          </section>
        )}

        {arena.status === 'finished' && top.length ? (
          <ol className="arena__podium" aria-label="Podium">
            {top.map((s) => (
              <li key={s.name} className={`arena__step arena__step--${s.rank}`}>
                <span className="display arena__step-rank">{s.rank}</span>
                <Link className="arena__step-name" to={`/u/${s.name}`}>
                  {s.name}
                </Link>
                <span className="mono mono--sm">
                  {s.score} points — {s.games} games
                </span>
              </li>
            ))}
          </ol>
        ) : null}

        <section aria-labelledby="standings-head">
          <div className="shelf__head">
            <h2 id="standings-head">Standings</h2>
            <p className="mono mono--sm mono--mute">win 2 — draw 1 — two wins in a row, then each win {ARENA_FIRE_WIN}</p>
          </div>
          {arena.standings.length ? (
            <ol className="arena__list">
              {arena.standings.map((s) => (
                <Row key={s.name} s={s} me={!!user && s.name === user.name} />
              ))}
            </ol>
          ) : (
            <p className="mono mono--sm mono--mute lobby-empty">Nobody has joined yet.</p>
          )}
        </section>
      </main>
      <Footer />
    </>
  )
}
