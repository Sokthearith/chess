import { useEffect, useRef, useState, type FormEvent } from 'react'
import { report } from '../online/api'
import { REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason } from '../online/protocol'

/**
 * Report a player to the moderators: a reason, an optional note, and the game
 * it is about (when opened from a game). A native modal dialog, so focus stays
 * inside and Escape closes it.
 */
export function ReportDialog({ name, gameId, open, onClose }: { name: string; gameId?: string; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      setReason(null)
      setNote('')
      setError(null)
      setSent(false)
      d.showModal()
    } else if (!open && d.open) d.close()
  }, [open])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason) return setError('Pick a reason.')
    if (reason === 'other' && !note.trim()) return setError('Say what happened.')
    setBusy(true)
    setError(null)
    try {
      await report(name, reason, note, gameId)
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="report-head" onClose={onClose}>
      {sent ? (
        <div className="dialog__body" role="status">
          <h2 id="report-head">Report sent</h2>
          <p>Thank you. A moderator will look at it. You can also block {name} from their profile, so you never meet again.</p>
          <div className="play__controls">
            <button type="button" className="btn btn--sm" onClick={onClose} autoFocus>
              Close
            </button>
          </div>
        </div>
      ) : (
        <form className="dialog__body" onSubmit={submit} noValidate>
          <h2 id="report-head">Report {name}</h2>
          <p className="mono mono--sm mono--mute">{gameId ? `About game — ${gameId}` : 'About this player'}</p>
          <fieldset className="seg">
            <legend className="mono mono--sm">Reason</legend>
            <div className="seg__row dialog__reasons">
              {REPORT_REASONS.map((r) => (
                <label key={r.id} className={`seg__opt${reason === r.id ? ' seg__opt--on' : ''}`}>
                  <input type="radio" className="visually-hidden" name="report-reason" checked={reason === r.id} onChange={() => setReason(r.id)} />
                  <span className="seg__label">{r.label}</span>
                  <span className="seg__sub">{r.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="report-note" className="mono mono--sm">
              What happened {reason === 'other' ? '' : '— optional'}
            </label>
            <textarea id="report-note" className="input dialog__note" maxLength={REPORT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} rows={4} />
            <span className="mono mono--sm mono--mute">
              {note.length} / {REPORT_NOTE_MAX}
            </span>
          </div>
          <p className="connect__help connect__help--error mono mono--sm" role="alert">
            {error ?? ''}
          </p>
          <div className="play__controls">
            <button type="submit" className="btn btn--sm" disabled={busy} aria-busy={busy || undefined}>
              {busy ? 'Sending' : 'Send report'}
            </button>
            <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}
