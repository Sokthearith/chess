import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import { modAction, modReports, modUser } from '../../online/api'
import { useOnline } from '../../online/connection'
import { REASON_WORDS, REPORT_NOTE_MAX, REPORT_REASONS, SPEEDS, type ModActionId, type ModReport, type ModUserView } from '../../online/protocol'

const reasonLabel = (id: string) => REPORT_REASONS.find((r) => r.id === id)?.label ?? id

function when(ms: number) {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function ago(ms: number) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60_000))
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}

const ACTION_WORDS: Record<string, string> = {
  dismiss: 'Dismissed',
  warn: 'Warned',
  'mute-24h': 'Muted 24 h',
  'mute-7d': 'Muted 7 days',
  unmute: 'Unmuted',
  'mark-engine': 'Marked: engine',
  'mark-boost': 'Marked: boosting',
  unmark: 'Mark removed',
  ban: 'Closed account',
  unban: 'Reopened account',
  'make-mod': 'Made moderator',
  'make-user': 'Made player',
}

/** One player as a moderator sees them, with the actions. */
function UserPanel({ view, isAdmin, onChange }: { view: ModUserView; isAdmin: boolean; onChange: (v: ModUserView) => void }) {
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [armed, setArmed] = useState(false)
  const open = view.reports.filter((r) => r.status === 'open')
  const report = view.reports.find((r) => r.id === picked) ?? open[0] ?? null
  const chat = report?.gameId ? view.chats[report.gameId] : undefined

  useEffect(() => {
    setPicked(null)
    setNote('')
    setError(null)
    setArmed(false)
  }, [view.name])

  const act = async (action: ModActionId, reportId?: number) => {
    if (action === 'ban' && !armed) return setArmed(true)
    setBusy(true)
    setError(null)
    setArmed(false)
    try {
      onChange(await modAction(view.name, action, note, reportId ?? (report?.status === 'open' ? report.id : undefined)))
      setNote('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const btn = (action: ModActionId, label: string, strong = false) => (
    <button type="button" className={`btn btn--sm${strong ? '' : ' btn--quiet'}`} disabled={busy} onClick={() => act(action)}>
      {label}
    </button>
  )
  const staff = view.role !== 'user'

  return (
    <section className="mod__panel" aria-labelledby="mod-user-head">
      <div className="mod__who">
        <h2 id="mod-user-head">
          <Link to={`/u/${view.name}`}>{view.name}</Link>
        </h2>
        <p className="mono mono--sm mono--mute">
          Joined {when(view.createdAt)} — {view.record.win} won, {view.record.loss} lost, {view.record.draw} drawn
        </p>
        <ul className="mod__flags mono mono--sm" aria-label="Status">
          {view.role !== 'user' ? <li className="mod__flag">{view.role}</li> : null}
          {view.bannedAt ? <li className="mod__flag mod__flag--ink">Closed {when(view.bannedAt)} — {view.banReason}</li> : null}
          {view.mark ? <li className="mod__flag mod__flag--ink">Marked — {view.mark}</li> : null}
          {view.mutedUntil ? <li className="mod__flag">Muted until {when(view.mutedUntil)}</li> : null}
          {!view.bannedAt && !view.mark && !view.mutedUntil && view.role === 'user' ? <li className="mod__flag">In good standing</li> : null}
        </ul>
        <p className="mono mono--sm">
          {SPEEDS.map((s) => `${s} ${view.ratings[s].rating}${view.ratings[s].provisional ? '?' : ''} (${view.ratings[s].games})`).join(' — ')}
        </p>
      </div>

      {staff && !isAdmin ? (
        <p className="online__banner">This is a {view.role}. Only an admin can act on their account.</p>
      ) : view.role === 'admin' ? (
        <p className="online__banner">Admins cannot be acted on here.</p>
      ) : (
        <div className="mod__actions">
          <div className="field">
            <label htmlFor="mod-note" className="mono mono--sm">
              Note — saved in the log; a warning shows it to the player
            </label>
            <textarea id="mod-note" className="input dialog__note" rows={2} maxLength={REPORT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {report?.status === 'open' ? (
            <p className="mono mono--sm mono--mute">Acting on report #{report.id} ({reasonLabel(report.reason)} from {report.reporter})</p>
          ) : null}
          <div className="play__controls">
            {btn('warn', 'Warn')}
            {view.mutedUntil ? btn('unmute', 'Unmute') : (
              <>
                {btn('mute-24h', 'Mute 24 h')}
                {btn('mute-7d', 'Mute 7 days')}
              </>
            )}
            {view.mark ? btn('unmark', 'Remove mark') : (
              <>
                {btn('mark-engine', 'Mark engine')}
                {btn('mark-boost', 'Mark boosting')}
              </>
            )}
            {view.bannedAt ? (
              btn('unban', 'Reopen account')
            ) : (
              <button type="button" className="btn btn--sm" aria-pressed={armed || undefined} disabled={busy} onClick={() => act('ban')}>
                {armed ? 'Confirm: close account' : 'Close account'}
              </button>
            )}
            {isAdmin ? (view.role === 'mod' ? btn('make-user', 'Remove moderator') : btn('make-mod', 'Make moderator')) : null}
          </div>
          <p className="connect__help connect__help--error mono mono--sm" role="alert">
            {error ?? ''}
          </p>
        </div>
      )}

      <div className="mod__section">
        <h3>Reports against them</h3>
        {view.reports.length === 0 ? <p className="mono mono--sm mono--mute">None.</p> : null}
        <ol className="mod__reports">
          {view.reports.map((r) => (
            <li key={r.id} className={`mod__report${report?.id === r.id ? ' mod__report--on' : ''}`}>
              <button type="button" className="mod__pick" aria-pressed={report?.id === r.id} onClick={() => setPicked(r.id)}>
                <span className="mono mono--sm">
                  #{r.id} — {reasonLabel(r.reason)} — from {r.reporter} — {ago(r.createdAt)}
                </span>
                {r.note ? <span className="mod__note">{r.note}</span> : null}
                <span className="mono mono--sm mono--mute">
                  {r.status === 'open' ? 'Open' : `${ACTION_WORDS[r.outcome ?? ''] ?? r.outcome} by ${r.handledBy ?? '?'}`}
                  {r.gameId ? ` — game ${r.gameId}` : ''}
                </span>
              </button>
              {r.status === 'open' && !(staff && !isAdmin) ? (
                <button type="button" className="btn btn--quiet btn--sm" disabled={busy} onClick={() => act('dismiss', r.id)}>
                  Dismiss
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      </div>

      {report?.gameId ? (
        <div className="mod__section">
          <h3>
            Chat in game <Link to={`/game/${report.gameId}`}>{report.gameId}</Link>
          </h3>
          {chat && chat.length ? (
            <ol className="chat__log mod__chat">
              {chat.map((l, i) => (
                <li key={i}>
                  <span className="chat__who">{l.from}:</span> {l.text}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mono mono--sm mono--mute">No chat was saved for this game.</p>
          )}
        </div>
      ) : null}

      <div className="mod__section">
        <h3>Recent games</h3>
        {view.games.length === 0 ? <p className="mono mono--sm mono--mute">No finished games.</p> : null}
        <ol className="mod__games">
          {view.games.map((g) => {
            const outcome = g.winner === null ? 'draw' : g.winner === g.side ? 'won' : 'lost'
            return (
              <li key={g.id}>
                <Link to={`/game/${g.id}`} className="mono mono--sm">
                  {when(g.endedAt)} — {outcome} v {g.side === 'w' ? g.black : g.white} by {REASON_WORDS[g.reason]} — {g.tc} {g.rated ? 'rated' : 'casual'}
                  {g.diff !== null ? ` (${g.diff >= 0 ? '+' : ''}${g.diff})` : ''}
                </Link>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="mod__section">
        <h3>Moderation log</h3>
        {view.log.length === 0 ? <p className="mono mono--sm mono--mute">Nothing yet.</p> : null}
        <ol className="mod__games">
          {view.log.map((l, i) => (
            <li key={i} className="mono mono--sm">
              {when(l.at)} — {ACTION_WORDS[l.action] ?? l.action} by {l.mod}
              {l.note ? ` — ${l.note}` : ''}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export function Mod() {
  const { user } = useOnline()
  const [params, setParams] = useSearchParams()
  const name = params.get('u') ?? ''
  const [reports, setReports] = useState<ModReport[] | null>(null)
  const [view, setView] = useState<ModUserView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lookup, setLookup] = useState('')
  const isMod = user?.role === 'mod' || user?.role === 'admin'

  const loadReports = useCallback(() => {
    modReports()
      .then(setReports)
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    if (isMod) loadReports()
  }, [isMod, loadReports])

  useEffect(() => {
    if (!isMod || !name) return setView(null)
    let live = true
    setError(null)
    modUser(name)
      .then((v) => live && setView(v))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [isMod, name])

  const go = (e: FormEvent) => {
    e.preventDefault()
    if (lookup.trim()) setParams({ u: lookup.trim() })
  }

  // Group open reports by player: one row each, newest reason shown.
  const byTarget = new Map<string, ModReport[]>()
  for (const r of reports ?? []) byTarget.set(r.target, [...(byTarget.get(r.target) ?? []), r])

  return (
    <>
      <Nav />
      <main id="main" className="container mod">
        {!user ? (
          <p className="mono mono--mute waiting-dot" role="status">
            Loading
          </p>
        ) : !isMod ? (
          <section className="online-empty">
            <h1>Moderation</h1>
            <p className="lead">This page is for moderators.</p>
            <Link className="btn" to="/online">
              Play online
            </Link>
          </section>
        ) : (
          <>
            <header className="online__head">
              <h1>Moderation</h1>
              <p className="mono mono--sm mono--mute">
                Open reports — {reports?.length ?? '…'} — players — {byTarget.size}
              </p>
              <form className="chat__form mod__lookup" onSubmit={go} role="search">
                <label htmlFor="mod-lookup" className="visually-hidden">
                  Look up a player
                </label>
                <input id="mod-lookup" className="input" placeholder="Look up a player" maxLength={20} value={lookup} onChange={(e) => setLookup(e.target.value)} />
                <button type="submit" className="btn btn--sm">
                  Look up
                </button>
              </form>
            </header>
            <div className="mod__grid">
              <section aria-labelledby="mod-queue-head">
                <div className="chat__head">
                  <h2 id="mod-queue-head" className="mod__h2">
                    Queue
                  </h2>
                  <button type="button" className="chat__mute mono mono--sm" onClick={loadReports}>
                    Refresh
                  </button>
                </div>
                {reports && byTarget.size === 0 ? <p className="mono mono--sm mono--mute lobby-empty">No open reports. Nice and quiet.</p> : null}
                <ul className="lobby-list">
                  {[...byTarget].map(([target, list]) => (
                    <li key={target} className={`lobby-row${target.toLowerCase() === name.toLowerCase() ? ' mod__row--on' : ''}`}>
                      <span className="mono">{target}</span>
                      <span className="mono mono--sm mono--mute">
                        {list.length} {list.length === 1 ? 'report' : 'reports'} — {[...new Set(list.map((r) => reasonLabel(r.reason)))].join(', ')} — {ago(list[0].createdAt)}
                      </span>
                      <button type="button" className="btn btn--quiet btn--sm" onClick={() => setParams({ u: target })}>
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <div>
                {error ? (
                  <p className="connect__help connect__help--error mono mono--sm" role="alert">
                    {error}
                  </p>
                ) : null}
                {view ? (
                  <UserPanel
                    view={view}
                    isAdmin={user.role === 'admin'}
                    onChange={(v) => {
                      setView(v)
                      loadReports()
                    }}
                  />
                ) : !error ? (
                  <p className="mono mono--sm mono--mute">Open a report from the queue, or look up a player.</p>
                ) : null}
              </div>
            </div>
          </>
        )}
      </main>
      <Footer />
    </>
  )
}
