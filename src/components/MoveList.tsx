import { useEffect, useRef } from 'react'
import { moveRows } from '../game/fen'
import type { MoveRecord } from '../game/types'

interface Props {
  history: MoveRecord[]
  /** null = live; else the ply index being viewed. */
  viewPly: number | null
  onView: (ply: number | null) => void
  /** A set-up start position: numbering then follows its move number and side to move. */
  startFen?: string
}

export function MoveList({ history, viewPly, onView, startFen }: Props) {
  const ref = useRef<HTMLOListElement>(null)
  const currentPly = viewPly ?? history.length

  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-current="true"]')
    el?.scrollIntoView({ block: 'nearest' })
  }, [currentPly, history.length])

  // wPly is the ply index of the row's White move (one before Black's, even when White's cell is empty).
  const rows = moveRows(history.length, startFen).map((r) => ({
    n: r.n,
    w: r.w ? history[r.w - 1] : undefined,
    b: r.b ? history[r.b - 1] : undefined,
    wPly: r.w ?? (r.b ?? 1) - 1,
  }))

  if (!rows.length) {
    return (
      <div className="moves" aria-label="Moves">
        <p className="moves__empty mono mono--mute">Moves — none yet</p>
      </div>
    )
  }

  return (
    <ol ref={ref} className="moves" aria-label="Moves">
      {rows.map((r) => (
        <li key={r.n} className="moves__row">
          <span className="moves__num">{r.n}.</span>
          {r.w ? (
            <button
              type="button"
              className="moves__ply"
              aria-current={currentPly === r.wPly ? 'true' : undefined}
              onClick={() => onView(r.wPly === history.length ? null : r.wPly)}
            >
              {r.w.san}
            </button>
          ) : (
            <span className="moves__ply moves__ply--gap" aria-hidden="true">
              …
            </span>
          )}
          {r.b ? (
            <button
              type="button"
              className="moves__ply"
              aria-current={currentPly === r.wPly + 1 ? 'true' : undefined}
              onClick={() => onView(r.wPly + 1 === history.length ? null : r.wPly + 1)}
            >
              {r.b.san}
            </button>
          ) : (
            <span />
          )}
        </li>
      ))}
    </ol>
  )
}
