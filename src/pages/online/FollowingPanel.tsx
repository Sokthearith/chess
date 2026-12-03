import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChallengeDialog } from '../../components/ChallengeDialog'
import { useOnline } from '../../online/connection'

/**
 * The lobby's list of people you follow: playing first (Watch), then online
 * (Challenge), then offline. It updates live with the lobby.
 */
export function FollowingPanel({ busy }: { busy: boolean }) {
  const { user, lobby } = useOnline()
  const [challenge, setChallenge] = useState<string | null>(null)
  if (!user || user.guest) return null
  const list = lobby?.following ?? []
  const online = list.filter((f) => f.online).length

  return (
    <section className="online__follow" aria-labelledby="follow-head">
      <div className="shelf__head">
        <h2 id="follow-head">Following</h2>
        <p className="mono mono--sm mono--mute">
          {list.length ? `${online} of ${list.length} online` : 'nobody yet'} — <Link to="/leaderboard">Leaderboard</Link>
        </p>
      </div>
      {list.length ? (
        <ul className="lobby-list">
          {list.map((f) => (
            <li key={f.name} className={`lobby-row${f.online ? '' : ' lobby-row--off'}`}>
              <Link className="lobby-row__who mono" to={`/u/${f.name}`}>
                {f.name}
              </Link>
              <span className="mono mono--sm mono--mute">{f.playing ? 'playing now' : f.online ? 'online' : 'offline'}</span>
              {f.playing ? (
                <Link className="btn btn--quiet btn--sm" to={`/game/${f.playing}`}>
                  Watch
                </Link>
              ) : f.online ? (
                <button type="button" className="btn btn--sm" disabled={busy} onClick={() => setChallenge(f.name)}>
                  Challenge
                </button>
              ) : (
                <span aria-hidden="true" />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mono mono--sm mono--mute lobby-empty">Follow players from their profile and they show up here, with whether they are online, so you can challenge them or watch their games.</p>
      )}
      {challenge ? <ChallengeDialog name={challenge} open onClose={() => setChallenge(null)} /> : null}
    </section>
  )
}
