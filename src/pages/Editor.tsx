import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Board } from '../board/Board'
import { Piece } from '../board/Piece'
import { PIECE_NAMES } from '../board/pieces'
import { Corner } from '../components/Corner'
import { Footer } from '../components/Footer'
import { Nav } from '../components/Nav'
import { EMPTY_FEN, START_SETUP_FEN, buildFen, castlingFits, epSquares, parseFen, pieceAt, place, swapColours, type Castling, type Setup } from '../game/fen'
import { positionFromFen, positionProblem, resultOf } from '../game/rules'
import type { Color, PieceType, Square } from '../game/types'
import { play } from '../sound/sounds'

/** What a tap on the board does: put down this piece, or clear the square. */
type Tool = { type: PieceType; color: Color } | 'erase'

const TYPES: PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p']
const RIGHTS: { id: keyof Castling; label: string }[] = [
  { id: 'K', label: 'White O-O' },
  { id: 'Q', label: 'White O-O-O' },
  { id: 'k', label: 'Black O-O' },
  { id: 'q', label: 'Black O-O-O' },
]

const sameTool = (a: Tool, b: Tool) => (a === 'erase' || b === 'erase' ? a === b : a.type === b.type && a.color === b.color)

/**
 * The board editor: put pieces where you like, choose who moves, then play
 * from there, explore it with the engine and the opening book, or copy its FEN.
 */
export function Editor() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [setup, setSetup] = useState<Setup>(() => parseFen(params.get('fen') ?? '') ?? parseFen(START_SETUP_FEN)!)
  const [tool, setTool] = useState<Tool>({ type: 'p', color: 'w' })
  const [orientation, setOrientation] = useState<Color>(setup.turn === 'b' && params.get('fen') ? 'b' : 'w')
  const fen = buildFen(setup)
  const [draft, setDraft] = useState(fen)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  // The FEN box follows the board, and the URL keeps the position so a reload or a shared link brings it back.
  useEffect(() => {
    setDraft(fen)
    setDraftError(null)
    setParams({ fen }, { replace: true })
  }, [fen]) // eslint-disable-line react-hooks/exhaustive-deps

  const position = useMemo(() => {
    try {
      return positionFromFen(fen)
    } catch {
      // chess.js refuses some boards (no king, say): show the pieces anyway, with no check marker.
      return { fen, grid: setup.grid, turn: setup.turn, lastMove: null, checkSquare: null }
    }
  }, [fen, setup.grid, setup.turn])
  const problem = positionProblem(fen)
  const over = problem ? null : resultOf(fen)
  const eps = epSquares(setup.grid, setup.turn)

  const tap = (sq: Square) => {
    const here = pieceAt(setup.grid, sq)
    let next: Tool | null = tool
    // Tapping a square that already holds the chosen piece clears it, so one tool can both place and remove.
    if (tool !== 'erase' && here && here.type === tool.type && here.color === tool.color) next = 'erase'
    if (next === 'erase' && !here) return
    let grid = place(setup.grid, sq, next === 'erase' ? null : next)
    // One king a side: putting a king down lifts the old one.
    if (next !== 'erase' && next.type === 'k') {
      for (let r = 0; r < 8; r++)
        for (let f = 0; f < 8; f++) {
          const p = grid[r][f]
          const s = `${'abcdefgh'[f]}${8 - r}`
          if (p && s !== sq && p.type === 'k' && p.color === next.color) grid = place(grid, s, null)
        }
    }
    setSetup({ ...setup, grid, halfmove: 0 })
    play(next === 'erase' ? 'move' : 'capture')
  }

  const load = (text: string) => {
    const s = parseFen(text)
    if (!s) {
      setDraftError('That is not a FEN: it needs eight ranks of eight squares, like the one shown.')
      return
    }
    setSetup(s)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fen)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setDraftError('The browser would not copy. Select the FEN and copy it by hand.')
    }
  }

  const go = (to: 'play' | 'explore') => navigate(to === 'play' ? `/play?fen=${encodeURIComponent(fen)}` : `/analysis/fen?fen=${encodeURIComponent(fen)}`)

  const count = setup.grid.flat().filter(Boolean).length
  const status = problem ?? (over ? `Already over — ${over.reason}. You can still explore it.` : `Ready — ${setup.turn === 'w' ? 'White' : 'Black'} to move`)

  const palette = (color: Color) => (
    <div className="editor__row" role="group" aria-label={color === 'w' ? 'White pieces' : 'Black pieces'}>
      {TYPES.map((type) => {
        const t: Tool = { type, color }
        const on = sameTool(tool, t)
        return (
          <button key={type} type="button" className={`editor__tool${on ? ' editor__tool--on' : ''}`} aria-pressed={on} onClick={() => setTool(t)} aria-label={`${color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[type]}`} title={`${color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[type]}`}>
            <Piece type={type} color={color} />
          </button>
        )
      })}
    </div>
  )

  return (
    <>
      <Nav />
      <main id="main" className="container play editor">
        <h1 className="visually-hidden">Board editor</h1>
        <div className="play__frame">
          <Corner pos="tl" label="Board editor" value={`${count} ${count === 1 ? 'piece' : 'pieces'}`} cross />
          <Corner pos="tr" label="To move" value={setup.turn === 'w' ? 'White' : 'Black'} cross />
          <div className="play__main play__main--solo">
            <div className="board-stage">
              <Board
                position={position}
                orientation={orientation}
                selected={null}
                targets={[]}
                interactive={false}
                pendingPromotion={null}
                onSelect={() => {}}
                onMove={() => false}
                onPromote={() => {}}
                onCancelPromotion={() => {}}
                onSquareTap={tap}
                label={`Board editor — tap a square to ${tool === 'erase' ? 'clear it' : `put down a ${tool.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[tool.type]}`}`}
              />
            </div>
          </div>
          <div className="play__side setup editor__side">
            <h2 className="setup__title">Set up a position</h2>
            <p className="setup__note">Pick a piece, then tap squares to put it down. Tap a piece of the same kind again to lift it.</p>
            <div className="editor__palette">
              {palette('w')}
              {palette('b')}
              <div className="editor__row">
                <button type="button" className={`btn btn--quiet btn--sm editor__erase${tool === 'erase' ? ' editor__tool--on' : ''}`} aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>
                  Eraser
                </button>
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => load(START_SETUP_FEN)}>
                  Start position
                </button>
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => load(EMPTY_FEN)}>
                  Clear
                </button>
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}>
                  Flip
                </button>
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => setSetup(swapColours(setup))} title="Mirror the board and swap the colours">
                  Swap colours
                </button>
              </div>
            </div>

            <fieldset className="seg">
              <legend className="mono mono--sm">To move</legend>
              <div className="seg__row">
                {(['w', 'b'] as Color[]).map((c) => (
                  <label key={c} className={`seg__opt${setup.turn === c ? ' seg__opt--on' : ''}`}>
                    <input type="radio" className="visually-hidden" name="turn" checked={setup.turn === c} onChange={() => setSetup({ ...setup, turn: c, ep: null })} />
                    <span className="seg__label">{c === 'w' ? 'White' : 'Black'}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="seg editor__more">
              <legend className="mono mono--sm">Castling</legend>
              <div className="editor__checks">
                {RIGHTS.map((r) => {
                  const fits = castlingFits(setup.grid, r.id)
                  return (
                    <label key={r.id} className={`check${fits ? '' : ' check--off'}`} title={fits ? undefined : 'The king and that rook must be on their starting squares'}>
                      <input type="checkbox" checked={setup.castling[r.id] && fits} disabled={!fits} onChange={(e) => setSetup({ ...setup, castling: { ...setup.castling, [r.id]: e.target.checked } })} />
                      <span>{r.label}</span>
                    </label>
                  )
                })}
              </div>
              {eps.length ? (
                <label className="editor__ep mono mono--sm">
                  En passant —{' '}
                  <select className="input input--inline" value={setup.ep ?? ''} onChange={(e) => setSetup({ ...setup, ep: e.target.value || null })}>
                    <option value="">none</option>
                    {eps.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </fieldset>

            <form
              className="editor__fen"
              onSubmit={(e) => {
                e.preventDefault()
                load(draft)
              }}
              noValidate
            >
              <label htmlFor="editor-fen" className="mono mono--sm">
                FEN
              </label>
              <div className="fen-form__row">
                <input
                  id="editor-fen"
                  className="input mono"
                  value={draft}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(e) => {
                    setDraft(e.target.value)
                    setDraftError(null)
                  }}
                  onBlur={() => draft.trim() !== fen && load(draft)}
                  aria-invalid={!!draftError || undefined}
                  aria-describedby="editor-fen-help"
                />
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => void copy()}>
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p id="editor-fen-help" className={`connect__help mono mono--sm${draftError ? ' connect__help--error' : ' mono--mute'}`} aria-live="polite">
                {draftError ?? 'Paste a FEN and press Enter to load it.'}
              </p>
            </form>

            <p className={`editor__status mono mono--sm${problem ? ' editor__status--bad' : ''}`} role="status" aria-live="polite">
              {status}
            </p>
            <div className="editor__go">
              <button type="button" className="btn setup__start" disabled={!!problem || !!over} onClick={() => go('play')}>
                Play from here
              </button>
              <button type="button" className="btn btn--quiet" disabled={!!problem} onClick={() => go('explore')}>
                Explore with Stockfish
              </button>
            </div>
            <p className="setup__note">
              Play from here opens the game setup: the computer at any level, or a friend on this device. Want the opening book instead? Try the <Link to="/analysis/fen">opening explorer</Link>.
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
