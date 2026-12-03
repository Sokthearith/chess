import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { play } from '../sound/sounds'
import { ackNotice } from './api'
import { connect, loadMe, onMessage, send, useOnline } from './connection'
import { timeControl, type IncomingChallenge } from './protocol'

/**
 * App-wide online behaviour: learn who we are for the nav, and when a game
 * starts for us (a seek matched, a challenge accepted, a rematch), go to it
 * from whatever page we are on. Also shows a moderator's warning until the
 * player says they have read it, and challenges sent straight to us.
 * Signed-in players stay connected on every page, so friends see them online
 * and their challenges arrive wherever they are.
 */
export function OnlineEvents() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { user } = useOnline()
  useEffect(() => loadMe(), [])
  const signedIn = !!user && !user.guest
  useEffect(() => {
    if (signedIn) connect()
  }, [signedIn])
  useEffect(
    () =>
      onMessage((m) => {
        if (m.t === 'start' && !m.resume && pathname !== `/game/${m.id}`) navigate(`/game/${m.id}`)
      }),
    [navigate, pathname],
  )
  return (
    <>
      <Notice />
      <Incoming />
    </>
  )
}

const SIDE: Record<string, string> = { w: 'Black', b: 'White' }

/** Challenges sent to us: a card each, bottom left, with Accept and Decline. */
function Incoming() {
  const { incoming } = useOnline()
  const seen = useRef(new Set<string>())
  const [errors, setErrors] = useState<Record<string, string>>({})
  useEffect(() => {
    for (const c of incoming) {
      if (seen.current.has(c.id)) continue
      seen.current.add(c.id)
      play('start')
    }
  }, [incoming])
  useEffect(
    () =>
      onMessage((m) => {
        if (m.t === 'error' && m.id && incoming.some((c) => c.id === m.id)) setErrors((e) => ({ ...e, [m.id!]: m.message }))
      }),
    [incoming],
  )
  if (!incoming.length) return null
  return (
    <div className="incoming" aria-live="polite">
      {incoming.map((c: IncomingChallenge) => {
        const tc = timeControl(c.tc)
        // The challenger asked for a side; you get the other one.
        const yours = c.color === 'random' ? 'a random side' : SIDE[c.color]
        return (
          <section key={c.id} className="incoming__card" aria-labelledby={`inc-${c.id}`}>
            <p id={`inc-${c.id}`} className="incoming__who">
              {c.from.name}
              {c.from.rating ? ` (${c.from.rating}${c.from.provisional ? '?' : ''})` : ''} challenges you
            </p>
            <p className="mono mono--sm incoming__what">
              {c.variant === 'ouk' ? 'Ouk Chatrang — ' : ''}
              {tc ? `${tc.minutes}+${tc.increment}` : c.tc} {c.rated ? 'rated' : 'casual'} — you play {yours}
            </p>
            {errors[c.id] ? <p className="mono mono--sm incoming__err">{errors[c.id]}</p> : null}
            <div className="incoming__actions">
              <button type="button" className="btn btn--sm incoming__accept" onClick={() => send({ t: 'challenge.accept', id: c.id })}>
                Accept
              </button>
              <button type="button" className="btn btn--sm btn--quiet incoming__decline" onClick={() => send({ t: 'challenge.decline', id: c.id })}>
                Decline
              </button>
            </div>
          </section>
        )
      })}
    </div>
  )
}

function Notice() {
  const { user } = useOnline()
  const [busy, setBusy] = useState(false)
  if (!user?.notice) return null
  return (
    <div className="notice" role="alert" aria-labelledby="notice-head">
      <div className="container notice__row">
        <p>
          <span id="notice-head" className="mono mono--sm notice__label">
            From the moderators —
          </span>{' '}
          {user.notice}
        </p>
        <button
          type="button"
          className="btn btn--sm notice__ok"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            ackNotice()
              .catch(() => {})
              .finally(() => setBusy(false))
          }}
        >
          I understand
        </button>
      </div>
    </div>
  )
}
