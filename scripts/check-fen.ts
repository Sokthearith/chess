/**
 * Set-up positions (DESIGN.md §22): the board editor's FEN reading and
 * writing, the playable-position check, move numbering and PGN export from a
 * FEN, the opening explorer, and the service worker's precache list.
 * Run with `npm run check:fen` (after `npm run build` for the last part).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { Chess } from 'chess.js'
import { bookMoves } from '../src/analysis/explorer.ts'
import { parsePgn } from '../src/analysis/pgn.ts'
import { EMPTY_FEN, START_SETUP_FEN, buildFen, epSquares, moveNumberOf, moveRows, parseFen, pgnMovetext, place, plyOffset, setupHeaders, swapColours } from '../src/game/fen.ts'
import { positionProblem } from '../src/game/rules.ts'

let failed = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failed++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`)
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)

console.log('FEN in and out')
eq('start round-trips', buildFen(parseFen(START_SETUP_FEN)!), START_SETUP_FEN)
eq('empty round-trips', buildFen(parseFen(EMPTY_FEN)!), EMPTY_FEN)
const ruy = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4'
eq('a middle position round-trips', buildFen(parseFen(ruy)!), ruy)
eq('missing fields get defaults', buildFen(parseFen('8/8/8/4k3/8/8/8/4K3')!), '8/8/8/4k3/8/8/8/4K3 w - - 0 1')
check('seven ranks is refused', parseFen('8/8/8/8/8/8/8 w - - 0 1') === null)
check('nine squares in a rank is refused', parseFen('ppppppppp/8/8/8/8/8/8/8 w - - 0 1') === null)
check('a stray letter is refused', parseFen('8/8/8/8/8/8/8/7x w - - 0 1') === null)
{
  // Lift the h1 rook: White's short castling right must go.
  const s = parseFen(START_SETUP_FEN)!
  eq('castling right dropped when its rook moves', buildFen({ ...s, grid: place(s.grid, 'h1', null) }).split(' ')[2], 'Qkq')
  eq('all rights dropped when the king moves', buildFen({ ...s, grid: place(place(s.grid, 'e1', null), 'e2', { type: 'k', color: 'w' }) }).split(' ')[2], 'kq')
}
{
  const after = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'
  const s = parseFen(after)!
  eq('en passant square read', s.ep, 'e6')
  eq('en passant candidates', epSquares(s.grid, 'w'), ['e6'])
  eq('a fitting en passant square stays', buildFen(s).split(' ')[3], 'e6')
  eq('an en passant square that does not fit goes', buildFen({ ...s, ep: 'd6' }).split(' ')[3], '-')
}
eq('swapping colours mirrors the board', buildFen(swapColours(parseFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')!)), '4k3/4p3/8/8/8/8/8/4K3 b - - 0 1')

console.log('Playable positions')
check('the start is playable', positionProblem(START_SETUP_FEN) === null)
check('kings only is playable', positionProblem('8/8/8/4k3/8/8/8/4K3 w - - 0 1') === null)
check('no white king', positionProblem('8/8/8/4k3/8/8/8/8 w - - 0 1') === 'White needs a king.')
check('two black kings', positionProblem('k7/8/8/4k3/8/8/8/4K3 w - - 0 1') === 'Black has more than one king.')
check('pawn on the last rank', positionProblem('P3k3/8/8/8/8/8/8/4K3 w - - 0 1')?.startsWith('Pawns') === true)
check('nine pawns', positionProblem('4k3/8/8/8/8/P7/PPPPPPPP/4K3 w - - 0 1')?.includes('eight pawns') === true)
check('side not to move in check', positionProblem('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')?.includes('Black is in check') === true)
check('side to move in check is fine', positionProblem('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1') === null)

console.log('Move numbers from a set-up position')
eq('normal start rows', moveRows(3), [{ n: 1, w: 1, b: 2 }, { n: 2, w: 3, b: undefined }])
const bFen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 30'
eq('black first at move 30', moveRows(3, bFen), [{ n: 30, b: 1 }, { n: 31, w: 2, b: 3 }])
eq('ply 1 is 30…', moveNumberOf(1, bFen), { n: 30, white: false })
eq('ply 2 is 31.', moveNumberOf(2, bFen), { n: 31, white: true })
eq('ply offset agrees', [1, 2, 3].map((p) => Math.ceil((p + plyOffset(bFen)) / 2)), [30, 31, 31])
eq('PGN move text from black', pgnMovetext(['Kd7', 'e4', 'Ke6'], bFen), '30... Kd7 31. e4 Ke6')
eq('normal start has no setup headers', setupHeaders(START_SETUP_FEN), '')

console.log('PGN from a set-up position reads back')
{
  const c = new Chess(bFen)
  const sans = ['Kd7', 'e4', 'Ke6', 'Kd2']
  for (const s of sans) c.move(s)
  const pgn = `[Event "Oukplay game"]\n[Result "*"]\n${setupHeaders(bFen)}\n${pgnMovetext(sans, bFen)} *`
  try {
    const g = parsePgn(pgn)
    eq('start position kept', g.startFen, bFen)
    eq('moves kept', g.moves.map((m) => m.san), sans)
    eq('final position matches', g.fens[g.fens.length - 1], c.fen())
  } catch (e) {
    check('parses', false, (e as Error).message)
  }
}

console.log('Opening explorer')
{
  const raw = JSON.parse(readFileSync(new URL('../src/analysis/openings.json', import.meta.url), 'utf8')) as { names: string[]; positions: Record<string, number> }
  const book = { name: (f: string) => (raw.positions[f.split(' ').slice(0, 3).join(' ')] === undefined ? null : raw.names[raw.positions[f.split(' ').slice(0, 3).join(' ')]]) }
  const first = bookMoves(book, START_SETUP_FEN)
  check('every first move that names an opening is listed, e4 and d4 among them', ['e4', 'd4', 'c4', 'Nf3'].every((s) => first.some((m) => m.san === s)))
  check('e4 and d4 rank above the Grob', first.findIndex((m) => m.san === 'e4') < first.findIndex((m) => m.san === 'g4') && first.findIndex((m) => m.san === 'd4') < first.findIndex((m) => m.san === 'g4'))
  const ruyMoves = bookMoves(book, 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3')
  check('the Berlin is a book reply to the Ruy Lopez', ruyMoves.some((m) => m.san === 'Nf6' && m.title.includes('Berlin')))
  check('every listed move is legal here', ruyMoves.every((m) => new Chess('r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3').moves().includes(m.san)))
  eq('a random middlegame is out of book', bookMoves(book, '2r3k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 30').length, 0)
}

console.log('Service worker precache (dist/)')
const dist = new URL('../dist/', import.meta.url)
if (!existsSync(new URL('sw.js', dist))) console.log('  skip — no build; run npm run build first')
else {
  const sw = readFileSync(new URL('sw.js', dist), 'utf8')
  const m = /const PRECACHE = (\[.*?\])/.exec(sw)
  const list: string[] = m ? JSON.parse(m[1]) : []
  check('the version was filled in', !sw.includes('__VERSION__'))
  check('the app shell is listed', list.includes('/index.html'))
  const assets = readdirSync(new URL('assets/', dist)).map((f) => `/assets/${f}`)
  const missing = assets.filter((a) => !list.includes(a))
  check(`every bundle chunk is listed (${assets.length}), the lazy puzzle and book chunks too`, missing.length === 0, `missing ${missing.join(', ')}`)
  check('the engine is listed', list.some((f) => f.startsWith('/engine/') && f.endsWith('.wasm')))
  check('the manifest and icons are listed', list.includes('/manifest.webmanifest') && list.includes('/icons/icon-192.png'))
  check('nothing listed is missing from dist', list.every((f) => existsSync(new URL(`.${f}`, dist))))
}

if (failed) {
  console.error(`\n${failed} fen checks failed`)
  process.exit(1)
}
console.log('\nall fen checks passed')
