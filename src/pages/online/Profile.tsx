import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChallengeDialog } from '../../components/ChallengeDialog'
import { Footer } from '../../components/Footer'
import { Nav } from '../../components/Nav'
import { RatingGraph } from '../../components/RatingGraph'
import { ReportDialog } from '../../components/ReportDialog'
import { block, follow, profile as fetchProfile } from '../../online/api'
import { useOnline } from '../../online/connection'
import { REASON_WORDS, SPEEDS, SPEED_NAMES, type Profile as ProfileData } from '../../online/protocol'


function dateOf(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

export function Profile() {
  const { name = '' } = useParams()
  const { user } = useOnline()
  const [data, setData] = useState<ProfileData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reporting, setReporting] = useState(false)
  const [blockBusy, setBlockBusy] = useState(false)
  const [blockError, setBlockError] = useState<string | null>(null)
  const [challenging, setChallenging] = useState(false)

  useEffect(() => {
    let live = true
    setData(null)
    setError(null)
    fetchProfile(name)
      .then((p) => live && setData(p))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [name])

  const mine = !!user && !user.guest && user.name.toLowerCase() === name.toLowerCase()
  const signedIn = !!user && !user.guest
  const isMod = user?.role === 'mod' || user?.role === 'admin'
  const hideRatings = !!data && (data.marked || data.closed)

  const toggleFollow = async () => {
    if (!data) return
    setBlockBusy(true)
    setBlockError(null)
    try {
      const r = await follow(data.name, !data.following)
      setData({ ...data, following: r.following, followers: r.followers })
    } catch (e) {
      setBlockError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBlockBusy(false)
    }
  }

  const toggleBlock = async () => {
    if (!data) return
    setBlockBusy(true)
    setBlockError(null)
    try {
      const blocked = await block(data.name, !data.blocked)
      setData({ ...data, blocked })
    } catch (e) {
      setBlockError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBlockBusy(false)
    }
  }

  return (
    <>
      <Nav />
      <main id="main" className="container games">
        {error ? (
          <section className="online-empty">
            <h1>{name}</h1>
            <p className="lead">{error}</p>
            <Link className="btn" to="/online">
              Play online
            </Link>
          </section>
        ) : !data ? (
          <p className="mono mono--mute waiting-dot" role="status">
            Loading {name}
          </p>
        ) : (
          <>
            <section className="player-card" aria-labelledby="player-head">
              <div className="player-card__who">
                <h1 id="player-head">{data.name}</h1>
                <p className="mono mono--mute">
                  Joined {dateOf(data.createdAt)} — {data.record.win} won, {data.record.loss} lost, {data.record.draw} drawn
                  {data.online ? ' — online now' : ''}
                </p>
                <p className="mono mono--sm mono--mute">
                  {data.followers} {data.followers === 1 ? 'follower' : 'followers'}
                </p>
                <div className="play__controls">
                  {data.playing ? (
                    <Link className="btn btn--sm" to={`/game/${data.playing}`}>
                      {mine ? 'Return to your game' : 'Watch their game'}
                    </Link>
                  ) : null}
                  {mine ? (
                    <Link className="btn btn--quiet btn--sm" to="/account">
                      Account
                    </Link>
                  ) : null}
                  {signedIn && !mine && !data.closed && !data.blocked && data.online && !data.playing ? (
                    <button type="button" className="btn btn--sm" onClick={() => setChallenging(true)}>
                      Challenge
                    </button>
                  ) : null}
                  {signedIn && !mine && !data.closed ? (
                    <>
                      <button type="button" className="btn btn--quiet btn--sm" aria-pressed={!!data.following} disabled={blockBusy} onClick={toggleFollow}>
                        {data.following ? 'Following' : 'Follow'}
                      </button>
                      <button type="button" className="btn btn--quiet btn--sm" aria-pressed={!!data.blocked} disabled={blockBusy} onClick={toggleBlock}>
                        {data.blocked ? 'Unblock' : 'Block'}
                      </button>
                      <button type="button" className="btn btn--quiet btn--sm" onClick={() => setReporting(true)}>
                        Report
                      </button>
                    </>
                  ) : null}
                  {isMod && !mine ? (
                    <Link className="btn btn--quiet btn--sm" to={`/mod?u=${encodeURIComponent(data.name)}`}>
                      Moderate
                    </Link>
                  ) : null}
                </div>
                {blockError ? (
                  <p className="connect__help connect__help--error mono mono--sm" role="alert">
                    {blockError}
                  </p>
                ) : null}
                {signedIn && !mine && !data.closed && !data.blocked && !data.online ? (
                  <p className="mono mono--sm mono--mute">Offline — you can challenge {data.name} when they are online{data.following ? '' : '. Follow them to see when that is'}.</p>
                ) : null}
                {data.blocked ? (
                  <p className="mono mono--sm mono--mute">Blocked — you will not be paired, challenged or see each other’s chat.</p>
                ) : null}
                {data.closed ? <p className="online__banner">This account has been closed by a moderator.</p> : null}
                {data.marked && !data.closed ? (
                  <p className="online__banner">This player broke the fair-play rules. Their ratings are hidden, and games against them do not change yours.</p>
                ) : null}
                {mine && user && user.recovery === false ? (
                  <p className="online__banner">
                    You have no recovery code, so a forgotten password would lose this account. <Link to="/account">Make one now</Link>
                  </p>
                ) : null}
              </div>
              {hideRatings ? null : (
              <div className="stats">
                {SPEEDS.map((s) => {
                  const r = data.ratings[s]
                  return (
                    <div key={s} className="stat">
                      <span className="stat__figure display">
                        {r.rating}
                        {r.provisional ? '?' : ''}
                      </span>
                      <span className="mono mono--sm">{SPEED_NAMES[s]}</span>
                      <span className="mono mono--sm mono--mute">
                        {r.games} {r.games === 1 ? 'game' : 'games'}
                        {r.provisional ? ' — provisional' : ''}
                      </span>
                    </div>
                  )
                })}
              </div>
              )}
            </section>

            {data.history && !hideRatings ? (
              <section className="archive" aria-labelledby="graph-head">
                <div className="archive__bar">
                  <h2 id="graph-head">Rating</h2>
                  <Link className="mono mono--sm" to="/leaderboard">
                    Leaderboard
                  </Link>
                </div>
                <RatingGraph history={data.history} initial={SPEEDS.reduce((a, b) => (data.ratings[b].games > data.ratings[a].games ? b : a))} />
              </section>
            ) : null}

            <section className="archive" aria-labelledby="hist-head">
              <div className="archive__bar">
                <h2 id="hist-head">Recent games</h2>
              </div>
              {data.games.length === 0 ? <p className="mono mono--mute archive__empty">No finished games yet.</p> : null}
              {data.games.length ? (
                <ol className="index" aria-label="Games">
                  {data.games.map((g) => {
                    const outcome = g.winner === null ? 'draw' : g.winner === g.side ? 'win' : 'loss'
                    const opp = g.side === 'w' ? g.black : g.white
                    const oppRating = g.side === 'w' ? g.blackRating : g.whiteRating
                    return (
                      <li key={g.id} className={`index__row index__row--${outcome}`}>
                        <Link to={`/game/${g.id}`} className="index__link">
                          <span className="index__date mono mono--sm mono--mute">{dateOf(g.endedAt)}</span>
                          <span className="index__outcome display">{outcome}</span>
                          <span className="index__who">
                            <span className="mono">
                              {g.side === 'w' ? 'White' : 'Black'} v {opp}
                              {oppRating ? ` (${oppRating})` : ''}
                            </span>
                            <span className="mono mono--sm mono--mute">
                              {g.winner === 'w' ? '1-0' : g.winner === 'b' ? '0-1' : '½-½'} by {REASON_WORDS[g.reason]} — {Math.ceil(g.plies / 2)} moves
                            </span>
                          </span>
                          <span className="index__meta mono mono--sm mono--mute">
                            {g.variant === 'ouk' ? 'Ouk — ' : ''}
                            {g.tc} {g.rated ? 'rated' : 'casual'}
                            {g.diff !== null ? ` — ${g.diff >= 0 ? '+' : ''}${g.diff}` : ''}
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              ) : null}
            </section>
          </>
        )}
        {data && signedIn && !mine ? <ReportDialog name={data.name} open={reporting} onClose={() => setReporting(false)} /> : null}
        {data && signedIn && !mine ? <ChallengeDialog name={data.name} open={challenging} onClose={() => setChallenging(false)} /> : null}
      </main>
      <Footer />
    </>
  )
}
