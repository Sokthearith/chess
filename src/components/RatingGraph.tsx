import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { RatingPoint, Speed } from '../online/protocol'

const H = 140
const PAD_Y = 12

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

function day(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

/**
 * A player's rating after each rated game: an ink line on paper in a ruled
 * frame, one tab per speed. Points are spaced by game, not by date, so a busy
 * evening and a quiet month read the same. Hover (or tap) reads a game.
 */
export function RatingGraph({ history, initial }: { history: Partial<Record<Speed, RatingPoint[]>>; initial?: Speed }) {
  const speeds = (Object.keys(history) as Speed[]).filter((s) => (history[s]?.length ?? 0) > 0)
  const [speed, setSpeed] = useState<Speed | null>(initial && speeds.includes(initial) ? initial : (speeds[0] ?? null))
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [speed])

  if (!speed) return <p className="mono mono--sm mono--mute">No rated games yet, so there is no graph to draw.</p>

  const pts = history[speed] ?? []
  const ratings = pts.map((p) => p.rating)
  const lo = Math.min(...ratings)
  const hi = Math.max(...ratings)
  // A flat line still gets some room above and below.
  const span = Math.max(40, hi - lo)
  const mid = (hi + lo) / 2
  const top = mid + span / 2
  const n = Math.max(1, pts.length - 1)
  // A little room at each end so the first and last points are not cut by the frame.
  const PAD_X = 8
  const x = (i: number) => (pts.length === 1 ? width / 2 : PAD_X + (i / n) * (width - 2 * PAD_X))
  const y = (r: number) => PAD_Y + ((top - r) / span) * (H - 2 * PAD_Y)
  const line = width ? pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.rating).toFixed(1)}`).join(' ') : ''
  const area = width && pts.length > 1 ? `${line} L${x(pts.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z` : ''

  const at = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect || !rect.width) return null
    return Math.min(pts.length - 1, Math.max(0, Math.round(((clientX - rect.left) / rect.width) * n)))
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => setHover(at(e.clientX))
  const shown = hover ?? pts.length - 1
  const tip = pts[shown]
  const change = pts.length > 1 ? pts[pts.length - 1].rating - pts[0].rating : 0
  const tipLeft = width ? Math.min(Math.max(0, x(shown) - 70), Math.max(0, width - 140)) : 0

  return (
    <div className="rgraph">
      {speeds.length > 1 ? (
        <div className="seg__row rgraph__tabs" role="tablist" aria-label="Speed">
          {speeds.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={s === speed}
              className={`seg__opt${s === speed ? ' seg__opt--on' : ''}`}
              onClick={() => {
                setSpeed(s)
                setHover(null)
              }}
            >
              <span className="seg__label">{cap(s)}</span>
            </button>
          ))}
        </div>
      ) : null}
      <p className="mono mono--sm">
        {cap(speed)} — {pts.length} rated {pts.length === 1 ? 'game' : 'games'} — high {hi} — low {lo}
        {pts.length > 1 ? ` — ${change >= 0 ? '+' : ''}${change} overall` : ''}
      </p>
      <div
        ref={ref}
        className="rgraph__plot"
        role="img"
        aria-label={`${cap(speed)} rating over ${pts.length} rated games, from ${pts[0].rating} to ${pts[pts.length - 1].rating}; highest ${hi}, lowest ${lo}.`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {width ? (
          <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden="true">
            {area ? <path d={area} className="rgraph__area" /> : null}
            {line ? <path d={line} className="rgraph__line" /> : null}
            <line x1={x(shown)} x2={x(shown)} y1={0} y2={H} className="rgraph__cursor" />
            <circle cx={x(shown)} cy={y(tip.rating)} r={4} className="rgraph__dot" />
          </svg>
        ) : null}
        <span className="rgraph__axis rgraph__axis--hi mono mono--sm">{Math.round(top)}</span>
        <span className="rgraph__axis rgraph__axis--lo mono mono--sm">{Math.round(top - span)}</span>
        {tip ? (
          <span className="rgraph__tip mono mono--sm" style={{ left: tipLeft }}>
            {tip.rating} — {day(tip.at)}
          </span>
        ) : null}
      </div>
    </div>
  )
}
