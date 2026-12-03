import { useEffect, useMemo, useState } from 'react'
import { bookMoves, bookTitle } from '../analysis/explorer'
import { loadOpeningBook, type OpeningBook } from '../analysis/openings'

const SHOWN = 8

/**
 * The opening explorer: which moves from here keep to a named opening line.
 * Ranked by how many named lines carry on after them, not by popularity:
 * this site has no games database, and the panel says so.
 */
export function BookPanel({ fen, onPlay }: { fen: string; onPlay: (lan: string) => void }) {
  const [book, setBook] = useState<OpeningBook | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    let live = true
    void loadOpeningBook().then((b) => live && setBook(b))
    return () => {
      live = false
    }
  }, [])
  useEffect(() => setAll(false), [fen])
  const here = book?.name(fen) ?? null
  const moves = useMemo(() => (book ? bookMoves(book, fen) : []), [book, fen])
  if (!book) return null
  const shown = all ? moves : moves.slice(0, SHOWN)
  const named = here ? bookTitle(here) : null

  return (
    <section className="book" aria-labelledby="book-head">
      <div className="book__head">
        <h2 id="book-head" className="mono mono--sm">
          Book
        </h2>
        <p className="book__here mono mono--sm">{named ? `${named.eco} — ${named.title}` : moves.length ? 'Start of the book' : 'Out of book'}</p>
      </div>
      {moves.length ? (
        <>
          <ul className="book__list">
            {shown.map((m) => {
              const t = bookTitle(m.name)
              return (
                <li key={m.lan}>
                  <button type="button" className="book__move" onClick={() => onPlay(m.lan)} title={m.name}>
                    <span className="book__san mono">{m.san}</span>
                    <span className="book__name">{t.title}</span>
                    <span className="book__lines mono mono--sm mono--mute">{m.lines ? `${m.lines} ${m.lines === 1 ? 'line' : 'lines'}` : 'ends'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {moves.length > SHOWN ? (
            <button type="button" className="link-button mono mono--sm" onClick={() => setAll(!all)}>
              {all ? 'Fewer' : `All ${moves.length} book moves`}
            </button>
          ) : null}
          <p className="book__note mono mono--sm mono--mute">Named lines from the lichess openings list. “Lines” counts the named replies that follow, not how often a move is played.</p>
        </>
      ) : (
        <p className="book__note mono mono--sm mono--mute">No named opening line goes on from here. The engine lines above still do.</p>
      )}
    </section>
  )
}
