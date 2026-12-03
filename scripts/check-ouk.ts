/**
 * Ouk Chatrang rules, checked against ffish (Fairy-Stockfish's rules, variant
 * "cambodian"): the start, every promise on the rules page, the moves only
 * Ouk has, how games end, and the counting rule. Run: npm run check:ouk
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as ffishModule from 'ffish-es6'
import { OUK_START_FEN, OukGame, countMovesLeft, countOf, withOukGame, type Ffish } from '../src/game/ouk/core.ts'
import { OUK_GUIDE } from '../src/game/ouk/guide.ts'

const require = createRequire(import.meta.url)
const Module = (ffishModule as unknown as { default: (o: object) => Promise<unknown> }).default
const ff = (await Module({ wasmBinary: readFileSync(require.resolve('ffish-es6/ffish.wasm')), print: () => {}, printErr: () => {} })) as Ffish

let failed = 0
function check(ok: boolean, what: string) {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) failed++
}
const targets = (fen: string, from: string) =>
  withOukGame(ff, fen, [], (g) => [...new Set(g.legal().filter((m) => m.startsWith(from)).map((m) => m.slice(2, 4)))].sort())
const same = (a: string[], b: string[]) => a.join(' ') === [...b].sort().join(' ')

console.log('the start')
withOukGame(ff, OUK_START_FEN, [], (g) => {
  check(g.legal().length === 25, `25 legal first moves (${g.legal().length})`)
  check(g.turn === 'w' && !g.isCheck() && g.outcome() === null, 'White to move, nothing over')
})

console.log('the rules page')
for (const p of OUK_GUIDE) {
  const got = targets(p.fen, p.square)
  check(same(got, p.moves), `${p.name} on ${p.square}: ${got.join(' ')}`)
}

console.log('moves only Ouk has')
check(!targets('4k3/8/8/8/8/8/8/3K4 w - - 0 1', 'd1').includes('b2'), 'no king leap once the right is gone')
check(!targets('3k4/8/8/8/8/8/8/r2K4 w Dd - 0 1', 'd1').some((t) => t === 'b2' || t === 'f2'), 'no king leap while in check')
withOukGame(ff, OUK_START_FEN, ['d1d2', 'a6a5', 'd2d1', 'a5a4'], (g) => {
  check(!g.legal().some((m) => m === 'd1b2' || m === 'd1f2'), 'a king that has moved cannot leap')
})
check(!targets('4k3/8/8/8/8/4P3/8/3KM3 w E - 0 1', 'e1').includes('e3'), 'the neang’s two-step needs a free square')
withOukGame(ff, '4k3/8/8/2P5/8/8/8/3K4 w - - 0 1', [], (g) => {
  check(g.resolve('c5', 'c6') === 'c5c6m', 'a fish reaching the sixth rank is written c5c6m')
  g.play('c5c6m')
  check(g.displayFen().startsWith('4k3/8/2M~5'), 'and becomes a (marked) neang')
})
check(same(targets('4k3/8/8/8/3p4/8/8/K7 b - - 0 1', 'd4'), ['d3']) && withOukGame(ff, '4k3/8/8/8/3p4/8/8/K7 b - - 0 1', [], (g) => g.resolve('d4', 'd3') === 'd4d3m'), 'a black fish promotes on the third rank')
check(!targets('4k3/8/8/8/8/2P5/8/3K4 w - - 0 1', 'c3').includes('c5'), 'a fish never moves two squares')

console.log('how games end')
withOukGame(ff, '3k4/8/3K4/8/8/8/8/R7 w - - 0 1', ['a1a8'], (g) => check(g.moves.length === 1 && g.outcome()?.reason === 'checkmate' && g.outcome()?.winner === 'w', 'a back-rank mate by a boat'))
withOukGame(ff, '3k4/3M4/3K4/8/8/8/8/8 b - - 0 1', [], (g) => check(g.outcome()?.reason === 'stalemate' && g.outcome()?.winner === null, 'stalemate is a draw'))
withOukGame(ff, '3k4/8/8/8/8/8/8/N2K4 w - - 0 1', [], (g) => check(g.outcome()?.reason === 'insufficient', 'king and horse cannot mate: a draw'))
withOukGame(ff, '3k4/8/8/8/8/8/8/R2K4 w - - 0 1', ['a1a2', 'd8c8', 'a2a1', 'c8d8', 'a1a2', 'd8c8', 'a2a1', 'c8d8'], (g) => check(g.outcome()?.reason === 'repetition', 'the same position three times: a draw'))
withOukGame(ff, OUK_START_FEN, [], (g) => {
  check(g.cannotMate('w') === false, 'a full army can mate')
})
withOukGame(ff, '3k4/8/8/8/8/8/8/N2K4 w - - 0 1', [], (g) => check(g.cannotMate('w') && g.cannotMate('b'), 'a lone horse or bare king cannot mate'))

console.log('the counting rule')
// King and boat against a bare king: Fairy-Stockfish starts the count at once. Walk without repeating until it ends.
{
  const g = new OukGame(ff, '3k4/8/8/8/8/8/8/R2K4 w - - 0 1')
  g.play('a1a2')
  const left = countMovesLeft(g.fen())
  check(left !== null && left > 8 && left <= 16, `a count runs with a bare king (${left} moves left)`)
  const seen = new Set<string>()
  const key = () => g.fen().split(' ').slice(0, 2).join(' ')
  let plies = 1
  while (!g.outcome() && plies < 200) {
    const m =
      g.legal().find((mv) => {
        if (g.isCapture(mv)) return false
        g.play(mv)
        const k = key()
        const mate = g.outcome()?.reason === 'checkmate'
        g.undo()
        return !seen.has(k) && !mate
      }) ?? g.legal()[0]!
    g.play(m)
    seen.add(key())
    plies++
  }
  const c = countOf(g.fen())
  check(g.outcome()?.reason === 'counting' && !!c && c.ply > c.limit, `no mate within the count: drawn by counting after ${plies} plies`)
  g.dispose()
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall Ouk checks passed')
process.exit(failed ? 1 : 0)
