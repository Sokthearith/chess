import { Chess } from 'chess.js'
import type { OpeningBook } from './openings'

export interface BookMove {
  san: string
  lan: string
  /** "C60 Ruy Lopez" */
  name: string
  eco: string
  /** The opening's name without the ECO code. */
  title: string
  /** How many replies stay in the book: a rough guide to how much theory follows (there is no games database). */
  lines: number
}

const split = (name: string) => {
  const m = /^([A-E]\d\d) (.*)$/.exec(name)
  return m ? { eco: m[1], title: m[2] } : { eco: '', title: name }
}

/**
 * The moves from `fen` that reach a named opening position, most theory first.
 * It looks one reply further to count the named lines that continue.
 */
export function bookMoves(book: OpeningBook, fen: string): BookMove[] {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return []
  }
  const out: BookMove[] = []
  for (const m of chess.moves({ verbose: true })) {
    const name = book.name(m.after)
    if (!name) continue
    const next = new Chess(m.after)
    const lines = next.moves({ verbose: true }).filter((r) => book.name(r.after)).length
    out.push({ san: m.san, lan: m.lan, name, lines, ...split(name) })
  }
  return out.sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name))
}

export function bookTitle(name: string): { eco: string; title: string } {
  return split(name)
}
