/**
 * XP from games: the anti-farming rules in src/learn/playXp.ts (DESIGN.md §19).
 * Run with `npm run check:rewards`.
 */
import { GAME_XP_PER_DAY, capXp, gameXp, type GameOutcome } from '../src/learn/playXp.ts'

let failed = 0
function check(name: string, got: number, want: number) {
  const ok = got === want
  if (!ok) failed++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` — got ${got}, want ${want}`}`)
}

const game = (o: Partial<GameOutcome>): GameOutcome => ({ mode: 'computer', result: 'win', level: 4, plies: 60, mate: true, resigned: false, assisted: false, ...o })

console.log('games vs the computer')
check('first unassisted win at level 4 pays 5+4+20+40', gameXp(game({}), false).xp, 69)
check('the first-win bonus is paid once', gameXp(game({}), true).xp, 9)
check('the first-win bonus is reported apart, for the cap', gameXp(game({}), false).bonus, 60)
check('a first win at level 8 still pays in full when the cap is used up', capXp(113 - gameXp(game({ level: 8 }), false).bonus, 60) + gameXp(game({ level: 8 }), false).bonus, 100)
check('an assisted win pays finish XP only', gameXp(game({ assisted: true }), false).xp, 3)
check('an assisted win is never a first win', Number(gameXp(game({ assisted: true }), false).firstWin), 0)
check('a loss pays finish XP', gameXp(game({ result: 'loss' }), false).xp, 3)
check('a draw pays finish XP', gameXp(game({ result: 'draw', mate: false }), false).xp, 3)
check('a short game pays nothing', gameXp(game({ plies: 12, mate: false }), false).xp, 0)
check('a short game ending in mate still pays', gameXp(game({ plies: 7, mate: true, result: 'loss' }), false).xp, 3)
check('resigning before move 10 pays nothing', gameXp(game({ plies: 10, mate: false, resigned: true, result: 'loss' }), false).xp, 0)
check('resigning after move 10 pays finish XP', gameXp(game({ plies: 40, mate: false, resigned: true, result: 'loss' }), false).xp, 3)

console.log('online games')
check('an online win pays 10', gameXp(game({ mode: 'online', level: undefined }), false).xp, 10)
check('an online loss pays 5', gameXp(game({ mode: 'online', level: undefined, result: 'loss' }), false).xp, 5)

console.log('the daily cap')
check(`cap is ${GAME_XP_PER_DAY}`, GAME_XP_PER_DAY, 60)
check('under the cap pays in full', capXp(9, 20), 9)
check('the last payment is cut to fit', capXp(69, 40), 20)
check('at the cap pays nothing', capXp(9, 60), 0)
let today = 0
for (let i = 0; i < 20; i++) today += capXp(9, today)
check('twenty wins in a day add up to the cap, not more', today, 60)

if (failed) {
  console.error(`\n${failed} failed`)
  process.exit(1)
}
console.log('\nall rewards checks passed')
