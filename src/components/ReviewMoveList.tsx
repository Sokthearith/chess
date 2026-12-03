import { useEffect, useRef } from 'react'
import { JUDGEMENT_WORD, type MoveReview } from '../analysis/review'
import { GradeIcon } from '../board/GradeIcon'
import { moveRows } from '../game/fen'

interface Props {
  sans: string[]
  /** Grades so far (index = ply - 1); may be shorter than `sans` while a review runs. */
  reviews: MoveReview[]
  /** True while the engine is still working, so ungraded moves show as pending. */
  grading: boolean
  /** The ply on the main line being shown, or null while a variation is open. */
  current: number | null
  onSeek: (ply: number) => void
  /** A set-up start position, for numbering. */
  startFen?: string
}

export function ReviewMoveList({ sans, reviews, grading, current, onSeek, startFen }: Props) {
  const ref = useRef<HTMLOListElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const rows = moveRows(sans.length, startFen)

  const ply = (p: number) => {
    const r = reviews[p - 1]
    const cls = ['moves__ply', r ? `moves__ply--${r.judgement}` : grading ? 'moves__ply--pending' : ''].filter(Boolean).join(' ')
    return (
      <button type="button" className={cls} aria-current={current === p ? 'true' : undefined} onClick={() => onSeek(p)} aria-label={`${sans[p - 1]}${r ? `, ${JUDGEMENT_WORD[r.judgement]}` : ''}`}>
        {r ? <GradeIcon kind={r.judgement} /> : null}
        {sans[p - 1]}
      </button>
    )
  }

  return (
    <ol ref={ref} className="moves moves--review" aria-label="Moves">
      {rows.map((r) => (
        <li key={r.n} className="moves__row">
          <span className="moves__num">{r.n}.</span>
          {r.w ? ply(r.w) : <span className="moves__ply moves__ply--gap" aria-hidden="true">…</span>}
          {r.b ? ply(r.b) : <span />}
        </li>
      ))}
    </ol>
  )
}
