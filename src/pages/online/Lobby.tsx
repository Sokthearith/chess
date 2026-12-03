import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import { clearError, onMessage, send, subscribeLobby, useOnline } from '../../online/connection'
import { ONLINE_TIME_CONTROLS, VARIANT_NAMES, timeControl, type ColorChoice, type Variant } from '../../online/protocol'
import { useOffline } from '../../pwa'
import { FollowingPanel } from './FollowingPanel'
import { ArenaStrip } from './Tournaments'
import { playerLabel } from './OnlineGame'

const PREF_KEY = 'oukplay.online.v1'

interface Prefs {
  /** Chess or Ouk Chatrang, for quick pairing and friend links alike. */
  variant: Variant
  rated: boolean
  friendTc: string
  friendColor: ColorChoice
}

function readPrefs(): Prefs {
  const d: Prefs = { variant: 'chess', rated: true, friendTc: '10+0', friendColor: 'random' }
  try {
    return { ...d, ...(JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') as Partial<Prefs>) }
  } catch {
    return d
  }
}

function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p))
  } catch {
    /* private mode */
  }
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const clockText = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

/** Seconds since the current seek started, ticking once a second; null when not seeking. */
function useSearchClock(key: string | null): number | null {
  const [since, setSince] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setSince(key ? Date.now() : null)
    setNow(Date.now())
    if (!key) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [key])
  return since === null ? null : Math.max(0, Math.round((now - since) / 1000))
}

export function Lobby() {
  const online = useOnline()
  const offline = useOffline()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs)
  const setPrefs = (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p }
    setPrefsState(next)
    savePrefs(next)
  }
  const user = online.user
  const guest = !user || user.guest
  const rated = prefs.rated && !guest
  const variant: Variant = prefs.variant === 'ouk' ? 'ouk' : 'chess'
  const ouk = variant === 'ouk'
  const sameVariant = (v?: Variant) => (v ?? 'chess') === variant

  useEffect(() => subscribeLobby(), [])
  useEffect(() => clearError, [])

  // A friend challenge was created: go to its page, which shows the link.
  useEffect(
    () =>
      onMessage((m) => {
        if (m.t === 'challenge.created') navigate(`/game/${m.id}`)
      }),
    [navigate],
  )

  // "New opponent" from a finished game arrives as ?seek=3+2&rated=1.
  const seekParam = params.get('seek')
  const ratedParam = params.get('rated')
  useEffect(() => {
    if (!seekParam || !user) return
    if (timeControl(seekParam)) send({ t: 'seek', tc: seekParam, rated: ratedParam === '1' && !user.guest })
    setParams({}, { replace: true })
  }, [seekParam, ratedParam, user, setParams])

  const seeking = online.seeking
  const searched = useSearchClock(seeking ? `${seeking.tc}:${seeking.rated}:${seeking.variant ?? 'chess'}` : null)
  const playComputer = () => {
    if (seeking) send({ t: 'seek.cancel' })
    navigate('/play?now')
  }
  const seek = (tc: string) => {
    clearError()
    if (seeking && seeking.tc === tc && seeking.rated === rated && sameVariant(seeking.variant)) send({ t: 'seek.cancel' })
    else send({ t: 'seek', tc, rated, variant })
  }
  const challenge = () => {
    clearError()
    send({ t: 'challenge', tc: prefs.friendTc, rated, color: prefs.friendColor, variant })
  }

  const lobby = online.lobby
  const others = lobby?.seeks.filter((s) => s.by.id !== user?.id) ?? []
  const playingNow = online.current

  return (
    <>
      <Nav />
      <main id="main" className="container online">
        <section className="online__head">
          <h1>Play online</h1>
          <p className="lead">
            Pick a clock and we find you an opponent, or send a friend a link. {lobby ? `${lobby.online} online, ${lobby.playing} playing now.` : ''}
          </p>
          <p className="mono mono--sm online__who">
            {offline || online.status === 'open' || online.status === 'connecting' ? null : <span className="online__warn">Server — reconnecting. </span>}
            {user ? (
              guest ? (
                <>
                  Playing as {user.name} — casual games only. <Link to="/login?next=/online">Sign in</Link> or <Link to="/login?mode=signup&next=/online">create an account</Link> to play rated.
                </>
              ) : (
                <>
                  Signed in as <Link to={`/u/${user.name}`}>{user.name}</Link>
                  {user.ratings ? ` — bullet ${user.ratings.bullet.rating}, blitz ${user.ratings.blitz.rating}, rapid ${user.ratings.rapid.rating}` : ''}
                </>
              )
            ) : (
              'Connecting…'
            )}
          </p>
          {offline ? (
            <p className="online__banner" role="status">
              You are offline. Online play comes back when the connection does; the <Link to="/play">computer</Link>, <Link to="/learn/puzzles">puzzles</Link> and <Link to="/learn">lessons</Link> work without one.
            </p>
          ) : null}
          {playingNow ? (
            <p className="online__banner">
              You have a game in progress. <Link to={`/game/${playingNow}`}>Return to it</Link>
            </p>
          ) : null}
          {online.error ? (
            <p className="connect__help--error mono mono--sm" role="alert">
              {online.error}
            </p>
          ) : null}
        </section>

        <ArenaStrip />

        <section className="online__grid">
          <div className="quick" aria-labelledby="quick-head">
            <div className="shelf__head">
              <h2 id="quick-head">Quick pairing</h2>
              <div className="seg__row online__mode" role="radiogroup" aria-label="Game type">
                <label className={`seg__opt${rated ? ' seg__opt--on' : ''}${guest ? ' seg__opt--off' : ''}`} title={guest ? 'Sign in to play rated games' : undefined}>
                  <input type="radio" className="visually-hidden" name="mode" checked={rated} disabled={guest} onChange={() => setPrefs({ rated: true })} />
                  <span className="seg__label">Rated</span>
                </label>
                <label className={`seg__opt${!rated ? ' seg__opt--on' : ''}`}>
                  <input type="radio" className="visually-hidden" name="mode" checked={!rated} onChange={() => setPrefs({ rated: false })} />
                  <span className="seg__label">Casual</span>
                </label>
              </div>
            </div>
            <div className="seg__row online__variant" role="radiogroup" aria-label="Game — for quick pairing and friend links">
              {(['chess', 'ouk'] as Variant[]).map((v) => (
                <label key={v} className={`seg__opt${v === variant ? ' seg__opt--on' : ''}`}>
                  <input type="radio" className="visually-hidden" name="variant" checked={v === variant} onChange={() => setPrefs({ variant: v })} />
                  <span className="seg__label">{VARIANT_NAMES[v]}</span>
                  {v === 'ouk' ? <span className="seg__sub">Cambodian chess</span> : null}
                </label>
              ))}
            </div>
            {ouk ? (
              <p className="mono mono--sm mono--mute">
                Ouk Chatrang has its own rating. New to it? <Link to="/learn/ouk">How the pieces move</Link>
              </p>
            ) : null}
            {guest && user ? (
              <p className="mono mono--sm mono--mute">
                Guests play casual games. <Link to="/login?next=/online">Sign in to play rated</Link>
              </p>
            ) : null}
            <ul className="quick__grid">
              {ONLINE_TIME_CONTROLS.map((tc) => {
                const on = seeking?.tc === tc.id && seeking.rated === rated && sameVariant(seeking.variant)
                const waiting = lobby?.seeks.filter((s) => s.tc === tc.id && s.rated === rated && sameVariant(s.variant) && s.by.id !== user?.id).length ?? 0
                return (
                  <li key={tc.id}>
                    <button type="button" className={`quick__tile${on ? ' quick__tile--on' : ''}`} aria-pressed={on} onClick={() => seek(tc.id)} disabled={!!playingNow}>
                      <span className="quick__tc display">
                        {tc.minutes} + {tc.increment}
                      </span>
                      {on ? (
                        <span className="quick__search mono mono--sm">
                          <span>Searching — {clockText(searched ?? 0)}</span>
                          <span className="quick__stop">tap to stop</span>
                        </span>
                      ) : (
                        <span className="mono mono--sm">{ouk ? 'Ouk' : cap(tc.speed)}</span>
                      )}
                      {!on && waiting ? <span className="quick__wait mono mono--sm">{waiting} waiting</span> : null}
                    </button>
                    {on && searched !== null && searched >= 30 ? (
                      <button type="button" className="link-button quick__fallback mono mono--sm" onClick={playComputer}>
                        Quiet? Play the computer
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            {seeking ? (
              <p className="mono mono--sm waiting-dot" role="status">
                Looking for a {seeking.rated ? 'rated' : 'casual'} {seeking.tc} {seeking.variant === 'ouk' ? 'Ouk Chatrang ' : ''}opponent
                {seeking.rated ? ' near your rating' : ''}. Keep this tab open.
              </p>
            ) : null}
          </div>

          <form
            className="friend"
            aria-labelledby="friend-head"
            onSubmit={(e) => {
              e.preventDefault()
              challenge()
            }}
          >
            <div className="shelf__head">
              <h2 id="friend-head">Play a friend</h2>
            </div>
            <fieldset className="seg">
              <legend className="mono mono--sm">Time</legend>
              <div className="seg__row seg__row--time">
                {ONLINE_TIME_CONTROLS.map((tc) => (
                  <label key={tc.id} className={`seg__opt${tc.id === prefs.friendTc ? ' seg__opt--on' : ''}`}>
                    <input type="radio" className="visually-hidden" name="friend-tc" checked={tc.id === prefs.friendTc} onChange={() => setPrefs({ friendTc: tc.id })} />
                    <span className="seg__label">
                      {tc.minutes} + {tc.increment}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="seg">
              <legend className="mono mono--sm">You play</legend>
              <div className="seg__row">
                {(['w', 'random', 'b'] as ColorChoice[]).map((c) => (
                  <label key={c} className={`seg__opt${c === prefs.friendColor ? ' seg__opt--on' : ''}`}>
                    <input type="radio" className="visually-hidden" name="friend-color" checked={c === prefs.friendColor} onChange={() => setPrefs({ friendColor: c })} />
                    <span className="seg__label">{c === 'w' ? 'White' : c === 'b' ? 'Black' : 'Random'}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="mono mono--sm mono--mute">
              {ouk ? 'Ouk Chatrang — ' : ''}
              {rated ? 'Rated — both of you need accounts.' : 'Casual — no rating change. Anyone can join.'}
            </p>
            <button type="submit" className="btn setup__start" disabled={!!playingNow}>
              Create a link
            </button>
          </form>
        </section>

        <section className="online__lists">
          <div aria-labelledby="seeks-head">
            <div className="shelf__head">
              <h2 id="seeks-head">Players waiting</h2>
              <p className="mono mono--sm mono--mute">{others.length ? `${others.length} waiting` : 'none right now'}</p>
            </div>
            {others.length ? (
              <ul className="lobby-list">
                {others.map((s) => {
                  const blocked = (s.rated && guest) || !!playingNow
                  return (
                    <li key={s.id} className="lobby-row">
                      <span className="lobby-row__who mono">{playerLabel(s.by)}</span>
                      <span className="mono mono--sm mono--mute">
                        {s.variant === 'ouk' ? <span className="tag-ouk">Ouk</span> : null}
                        {s.tc} {s.rated ? 'rated' : 'casual'}
                      </span>
                      <button type="button" className="btn btn--sm" disabled={blocked} title={s.rated && guest ? 'Sign in to play rated games' : undefined} onClick={() => send({ t: 'seek.accept', id: s.id })}>
                        Play
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="mono mono--sm mono--mute lobby-empty">
                When someone is waiting for a game, they show up here. Pick a clock above and others will see you.{' '}
                <button type="button" className="link-button" onClick={playComputer}>
                  Or play the computer now
                </button>
              </p>
            )}
          </div>
          <div aria-labelledby="live-head">
            <div className="shelf__head">
              <h2 id="live-head">Live games</h2>
              <p className="mono mono--sm mono--mute">{lobby?.games.length ? `${lobby.games.length} on` : 'none right now'}</p>
            </div>
            {lobby?.games.length ? (
              <ul className="lobby-list">
                {lobby.games.map((g) => (
                  <li key={g.id} className="lobby-row">
                    <span className="lobby-row__who mono">
                      {playerLabel(g.white)} v {playerLabel(g.black)}
                    </span>
                    <span className="mono mono--sm mono--mute">
                      {g.variant === 'ouk' ? <span className="tag-ouk">Ouk</span> : null}
                      {g.tc} {g.rated ? 'rated' : 'casual'} — move {Math.floor(g.plies / 2) + 1}
                      {g.spectators ? ` — ${g.spectators} watching` : ''}
                    </span>
                    <Link className="btn btn--quiet btn--sm" to={`/game/${g.id}`}>
                      Watch
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mono mono--sm mono--mute lobby-empty">No games being played. Be the first.</p>
            )}
          </div>
        </section>
        <FollowingPanel busy={!!playingNow} />
        {user?.guest ? (
          <p className="mono mono--sm">
            <Link to="/leaderboard">See the leaderboard</Link>
          </p>
        ) : null}
      </main>
      <Footer />
    </>
  )
}
