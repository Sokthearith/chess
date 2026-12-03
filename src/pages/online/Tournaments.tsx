import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import { cancelTournament, createTournament, tournaments } from '../../online/api'
import { useOnline } from '../../online/connection'
import { ARENA_LENGTHS, ARENA_NAME_MAX, ONLINE_TIME_CONTROLS, type ArenaInfo, type ArenaList } from '../../online/protocol'

/** "in 4 min", "in 2 h 10 min", or a date further out. */
export function startsIn(at: number, now = Date.now()): string {
  const ms = at - now
  if (ms <= 0) return 'now'
  const min = Math.ceil(ms / 60_000)
  if (min < 60) return `in ${min} min`
  if (min < 24 * 60) return `in ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
  return new Date(at).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const minutesOf = (a: ArenaInfo) => Math.round((a.endsAt - a.startsAt) / 60_000)

function ArenaRow({ a, mod, onCancel }: { a: ArenaInfo; mod: boolean; onCancel: (id: string) => void }) {
  const when = a.status === 'live' ? `ends ${startsIn(a.endsAt)}` : a.status === 'upcoming' ? `starts ${startsIn(a.startsAt)}` : new Date(a.endsAt).toLocaleDateString()
  return (
    <li className={`arenas__row arenas__row--${a.status}`}>
      <Link className="arenas__name" to={`/tournament/${a.id}`}>
        {a.name}
      </Link>
      <span className="arenas__tc display">{a.tc.replace('+', ' + ')}</span>
      <span className="arenas__meta mono mono--sm mono--mute">
        {a.rated ? 'rated' : 'casual'} — {minutesOf(a)} min — {a.players} {a.players === 1 ? 'player' : 'players'} — {when}
        {a.podium?.length ? ` — won by ${a.podium[0]}` : ''}
      </span>
      <span className="arenas__go">
        {a.status === 'live' ? (
          <Link className="btn btn--sm" to={`/tournament/${a.id}`}>
            Join
          </Link>
        ) : a.status === 'upcoming' ? (
          <>
            <Link className="btn btn--quiet btn--sm" to={`/tournament/${a.id}`}>
              Open
            </Link>
            {mod ? (
              <button type="button" className="btn btn--quiet btn--sm" onClick={() => onCancel(a.id)}>
                Cancel
              </button>
            ) : null}
          </>
        ) : (
          <Link className="btn btn--quiet btn--sm" to={`/tournament/${a.id}`}>
            Results
          </Link>
        )}
      </span>
    </li>
  )
}

const STARTS = [
  { id: 'now', label: 'Now', min: 0 },
  { id: '5', label: 'In 5 min', min: 5 },
  { id: '15', label: 'In 15 min', min: 15 },
  { id: '60', label: 'In 1 hour', min: 60 },
  { id: 'at', label: 'At…', min: -1 },
]

/** Moderators: a new arena. */
function CreateForm({ onMade }: { onMade: (id: string) => void }) {
  const [name, setName] = useState('')
  const [tc, setTc] = useState('3+0')
  const [minutes, setMinutes] = useState(45)
  const [rated, setRated] = useState(true)
  const [start, setStart] = useState('5')
  const [at, setAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const s = STARTS.find((x) => x.id === start)!
    const startsAt = s.min >= 0 ? Date.now() + s.min * 60_000 : new Date(at).getTime()
    if (!Number.isFinite(startsAt)) return setError('Pick a start time.')
    setBusy(true)
    setError(null)
    try {
      const r = await createTournament({
        name: name.trim(),
        tc,
        rated,
        startsAt,
        minutes,
      })
      onMade(r.id)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <form className="arenas__create" onSubmit={submit} noValidate aria-labelledby="create-head">
      <div className="shelf__head">
        <h2 id="create-head">New arena</h2>
        <p className="mono mono--sm mono--mute">moderators only</p>
      </div>
      <label className="mono mono--sm" htmlFor="arena-name">
        Name
      </label>
      <input id="arena-name" className="input" value={name} maxLength={ARENA_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="Friday night blitz" required />
      <fieldset className="seg">
        <legend className="mono mono--sm">Time</legend>
        <div className="seg__row seg__row--time">
          {ONLINE_TIME_CONTROLS.map((t) => (
            <label key={t.id} className={`seg__opt${t.id === tc ? ' seg__opt--on' : ''}`}>
              <input type="radio" className="visually-hidden" name="arena-tc" checked={t.id === tc} onChange={() => setTc(t.id)} />
              <span className="seg__label">
                {t.minutes} + {t.increment}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="seg">
        <legend className="mono mono--sm">Length — minutes</legend>
        <div className="seg__row seg__row--time">
          {ARENA_LENGTHS.map((m) => (
            <label key={m} className={`seg__opt${m === minutes ? ' seg__opt--on' : ''}`}>
              <input type="radio" className="visually-hidden" name="arena-len" checked={m === minutes} onChange={() => setMinutes(m)} />
              <span className="seg__label">{m}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="seg">
        <legend className="mono mono--sm">Starts</legend>
        <div className="seg__row seg__row--time">
          {STARTS.map((s) => (
            <label key={s.id} className={`seg__opt${s.id === start ? ' seg__opt--on' : ''}`}>
              <input type="radio" className="visually-hidden" name="arena-start" checked={s.id === start} onChange={() => setStart(s.id)} />
              <span className="seg__label">{s.label}</span>
            </label>
          ))}
        </div>
        {start === 'at' ? <input type="datetime-local" className="input" value={at} onChange={(e) => setAt(e.target.value)} aria-label="Start time" /> : null}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} />
        <span>Rated — games change ratings, as in the lobby</span>
      </label>
      <p className="connect__help connect__help--error mono mono--sm" role="alert">
        {error ?? ''}
      </p>
      <button type="submit" className="btn" disabled={busy || name.trim().length < 3}>
        {busy ? 'Creating' : 'Create arena'}
      </button>
    </form>
  )
}

/** Every arena: live now, coming up, and the latest results. */
export function Tournaments() {
  const { user } = useOnline()
  const navigate = useNavigate()
  const [list, setList] = useState<ArenaList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, setTick] = useState(0)
  const mod = user?.role === 'mod' || user?.role === 'admin'

  const load = () =>
    tournaments()
      .then(setList)
      .catch((e: Error) => setError(e.message))
  useEffect(() => {
    void load()
    // Times say "in 4 min": refresh them, and the list now and then.
    const t = window.setInterval(() => setTick((n) => n + 1), 30_000)
    const r = window.setInterval(() => void load(), 60_000)
    return () => {
      window.clearInterval(t)
      window.clearInterval(r)
    }
  }, [])

  const cancel = async (id: string) => {
    if (!window.confirm('Cancel this arena? Everyone who joined is dropped.')) return
    try {
      await cancelTournament(id)
      void load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const section = (title: string, items: ArenaInfo[], empty: string) => (
    <section className="arenas__section" aria-label={title}>
      <div className="shelf__head">
        <h2>{title}</h2>
        <p className="mono mono--sm mono--mute">{items.length ? `${items.length}` : 'none'}</p>
      </div>
      {items.length ? (
        <ul className="arenas__list">
          {items.map((a) => (
            <ArenaRow key={a.id} a={a} mod={mod} onCancel={cancel} />
          ))}
        </ul>
      ) : (
        <p className="mono mono--sm mono--mute lobby-empty">{empty}</p>
      )}
    </section>
  )

  return (
    <>
      <Nav />
      <main id="main" className="container arenas">
        <header className="online__head">
          <h1>Arenas</h1>
          <p className="lead">
            A tournament against the clock. Join, and you are paired again and again until time runs out, each time with someone near your score. A win is 2 points, a draw 1; win two in a row and
            every win after counts 4 until you stop winning.
          </p>
        </header>
        {error ? (
          <p className="connect__help connect__help--error mono mono--sm" role="alert">
            {error}
          </p>
        ) : null}
        {!list ? (
          <p className="mono mono--mute waiting-dot" role="status">
            Loading
          </p>
        ) : (
          <div className="arenas__grid">
            <div className="arenas__lists">
              {section('Playing now', list.live, 'No arena is running right now.')}
              {section('Coming up', list.upcoming, mod ? 'Nothing planned. Create one.' : 'Nothing planned yet. Arenas are set up by the moderators.')}
              {section('Finished', list.finished, 'No arena has finished yet.')}
            </div>
            {mod ? <CreateForm onMade={(id) => navigate(`/tournament/${id}`)} /> : null}
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}

/** The lobby's line about arenas: those running now and the next one. */
export function ArenaStrip() {
  const [list, setList] = useState<ArenaList | null>(null)
  useEffect(() => {
    let live = true
    const load = () =>
      tournaments()
        .then((l) => live && setList(l))
        .catch(() => {})
    void load()
    const t = window.setInterval(load, 60_000)
    return () => {
      live = false
      window.clearInterval(t)
    }
  }, [])
  if (!list) return null
  const shown = [...list.live, ...list.upcoming.slice(0, list.live.length ? 1 : 2)]
  return (
    <section className="arena-strip" aria-label="Arenas">
      <p className="mono mono--sm arena-strip__label">Arenas —</p>
      {shown.length ? (
        <ul className="arena-strip__list">
          {shown.map((a) => (
            <li key={a.id}>
              <Link to={`/tournament/${a.id}`} className={`arena-strip__item${a.status === 'live' ? ' arena-strip__item--live' : ''}`}>
                <span className="arena-strip__name">{a.name}</span>
                <span className="mono mono--sm">
                  {a.tc.replace('+', ' + ')} — {a.status === 'live' ? `on now, ${a.players} in` : `starts ${startsIn(a.startsAt)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mono mono--sm mono--mute">none running right now</p>
      )}
      <Link className="mono mono--sm" to="/tournaments">
        All arenas
      </Link>
    </section>
  )
}
