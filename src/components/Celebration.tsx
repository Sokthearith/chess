import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { holdToasts } from '../learn/toasts'

export type CelebrationTone = 'win' | 'draw' | 'small'

interface Props {
  /** The word set across the board: "Checkmate", "You win", "5 in a row". */
  word: string
  tone: CelebrationTone
  /** Wait before the slam, so a mated king can fall first. */
  delay?: number
  /** How long the word stays before it clears. */
  hold?: number
  onDone?: () => void
}

/**
 * A typographic slam over the board (DESIGN.md §19): the word drops in from
 * 1.6× with a press, and ink rules fly out behind it. A win throws a few red
 * ones. It is decoration only; the status line already announces the result.
 */
export function Celebration({ word, tone, delay = 0, hold = 1500, onDone }: Props) {
  const done = useRef(onDone)
  done.current = onDone
  // Pop-ups that arrive during the slam wait for it to clear.
  useLayoutEffect(() => holdToasts(delay + hold), [delay, hold])
  useEffect(() => {
    const t = window.setTimeout(() => done.current?.(), delay + hold)
    return () => window.clearTimeout(t)
  }, [delay, hold])
  const rays = tone === 'small' ? 8 : 12
  // The word is sized to fit the board on one line, whatever the theme's display face.
  const style = { '--delay': `${delay}ms`, '--hold': `${hold}ms`, '--len': Math.max(5, word.length) } as CSSProperties
  return (
    <div className={`celebrate celebrate--${tone}`} style={style} aria-hidden="true">
      {Array.from({ length: rays }, (_, i) => (
        <span key={i} className="celebrate__ray" style={{ '--a': `${(360 / rays) * i + 15}deg` } as CSSProperties} />
      ))}
      <span className="celebrate__word">{word}</span>
    </div>
  )
}
