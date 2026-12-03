import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { connect, onMessage, send } from '../online/connection'
import { ONLINE_TIME_CONTROLS, type ColorChoice } from '../online/protocol'

/** The lobby's "Play a friend" choices, shared so a challenge starts from the same settings. */
const PREF_KEY = 'oukplay.online.v1'
interface Prefs {
  rated: boolean
  friendTc: string
  friendColor: ColorChoice
}

function readPrefs(): Prefs {
  const d: Prefs = { rated: true, friendTc: '10+0', friendColor: 'random' }
  try {
    return { ...d, ...(JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') as Partial<Prefs>) }
  } catch {
    return d
  }
}

function savePrefs(p: Partial<Prefs>) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ ...readPrefs(), ...p }))
  } catch {
    /* private mode */
  }
}

const COLORS: { id: ColorChoice; label: string }[] = [
  { id: 'w', label: 'White' },
  { id: 'random', label: 'Random' },
  { id: 'b', label: 'Black' },
]

/**
 * Challenge one player directly: clock, rated or casual, and your side. On
 * send, the server tells them wherever they are on the site, and you wait on
 * the challenge's page.
 */
export function ChallengeDialog({ name, open, onClose }: { name: string; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const navigate = useNavigate()
  const [prefs, setPrefs] = useState<Prefs>(readPrefs)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      setPrefs(readPrefs())
      setError(null)
      setBusy(false)
      connect()
      d.showModal()
    } else if (!open && d.open) d.close()
  }, [open])

  useEffect(() => {
    if (!busy) return
    return onMessage((m) => {
      if (m.t === 'challenge.created') {
        setBusy(false)
        onClose()
        navigate(`/game/${m.id}`)
      } else if (m.t === 'error' && !m.id) {
        setBusy(false)
        setError(m.message)
      }
    })
  }, [busy, navigate, onClose])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    savePrefs(prefs)
    setError(null)
    setBusy(true)
    send({ t: 'challenge', tc: prefs.friendTc, rated: prefs.rated, color: prefs.friendColor, to: name })
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="challenge-head" onClose={onClose}>
      <form className="dialog__body" onSubmit={submit} noValidate>
        <h2 id="challenge-head">Challenge {name}</h2>
        <fieldset className="seg">
          <legend className="mono mono--sm">Time</legend>
          <div className="seg__row seg__row--time">
            {ONLINE_TIME_CONTROLS.map((tc) => (
              <label key={tc.id} className={`seg__opt${tc.id === prefs.friendTc ? ' seg__opt--on' : ''}`}>
                <input type="radio" className="visually-hidden" name="ch-tc" checked={tc.id === prefs.friendTc} onChange={() => setPrefs({ ...prefs, friendTc: tc.id })} />
                <span className="seg__label">
                  {tc.minutes} + {tc.increment}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="seg">
          <legend className="mono mono--sm">Game</legend>
          <div className="seg__row dialog__reasons">
            {[true, false].map((r) => (
              <label key={String(r)} className={`seg__opt${prefs.rated === r ? ' seg__opt--on' : ''}`}>
                <input type="radio" className="visually-hidden" name="ch-rated" checked={prefs.rated === r} onChange={() => setPrefs({ ...prefs, rated: r })} />
                <span className="seg__label">{r ? 'Rated' : 'Casual'}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="seg">
          <legend className="mono mono--sm">You play</legend>
          <div className="seg__row">
            {COLORS.map((c) => (
              <label key={c.id} className={`seg__opt${c.id === prefs.friendColor ? ' seg__opt--on' : ''}`}>
                <input type="radio" className="visually-hidden" name="ch-color" checked={c.id === prefs.friendColor} onChange={() => setPrefs({ ...prefs, friendColor: c.id })} />
                <span className="seg__label">{c.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="connect__help connect__help--error mono mono--sm" role="alert">
          {error ?? ''}
        </p>
        <div className="play__controls">
          <button type="submit" className="btn btn--sm" disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Sending' : 'Send challenge'}
          </button>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  )
}
