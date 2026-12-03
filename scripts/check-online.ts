/**
 * End-to-end check of the online server: boots `server/index.ts` on a spare
 * port with a throwaway database and plays real games over WebSockets.
 * Run: npm run check:online
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import type { ArenaList, ArenaView, ClientMessage, FollowEntry, GameView, IncomingChallenge, Leaderboard, Profile, ServerMessage, UserInfo } from '../src/online/protocol.ts'

const PORT = 20000 + Math.floor(Math.random() * 20000)
const BASE = `http://127.0.0.1:${PORT}`
const ORIGIN = `http://127.0.0.1:${PORT}`
const dataDir = mkdtempSync(join(tmpdir(), 'oukplay-check-'))
const oldDir = mkdtempSync(join(tmpdir(), 'oukplay-check-v1-'))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let server: ChildProcess | null = null
let failures = 0

function startServer(dir = dataDir): Promise<void> {
  server = spawn(process.execPath, ['server/index.ts'], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: dir, NODE_ENV: 'test', AUTH_BURST: '100', ADMIN_USERS: 'boss_test' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('server did not start')), 10_000)
    server!.stdout!.on('data', (d: Buffer) => {
      if (String(d).includes('Oukplay on')) {
        clearTimeout(t)
        res()
      }
    })
  })
}

function stopServer(): Promise<void> {
  return new Promise((res) => {
    if (!server) return res()
    server.once('exit', () => res())
    server.kill('SIGTERM')
    server = null
  })
}

function check(cond: unknown, what: string) {
  if (cond) console.log(`  ok   ${what}`)
  else {
    failures++
    console.log(`  FAIL ${what}`)
  }
}

/** One browser: a cookie jar and a socket with a message inbox. */
class Client {
  cookie = ''
  ws: WebSocket | null = null
  inbox: ServerMessage[] = []
  waiters: { pred: (m: ServerMessage) => boolean; res: (m: ServerMessage) => void }[] = []
  user: UserInfo | null = null

  async http(path: string, init: { method?: string; body?: unknown; origin?: string } = {}) {
    const headers: Record<string, string> = { Cookie: this.cookie, Origin: init.origin ?? ORIGIN }
    if (init.body) headers['Content-Type'] = 'application/json'
    const r = await fetch(BASE + path, { method: init.method ?? 'GET', headers, body: init.body ? JSON.stringify(init.body) : undefined })
    for (const c of r.headers.getSetCookie()) {
      const [pair] = c.split(';')
      const name = pair.split('=')[0]
      this.cookie = [...this.cookie.split('; ').filter((x) => x && !x.startsWith(name + '=')), pair].join('; ')
    }
    return { status: r.status, body: (await r.json()) as Record<string, unknown> }
  }

  async connect() {
    if (!this.cookie) this.user = (await this.http('/api/me')).body as unknown as UserInfo
    this.inbox = []
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: this.cookie, Origin: ORIGIN } })
    this.ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as ServerMessage
      const i = this.waiters.findIndex((w) => w.pred(m))
      if (i >= 0) this.waiters.splice(i, 1)[0].res(m)
      else this.inbox.push(m)
    })
    await this.next((m) => m.t === 'hello')
  }

  send(m: ClientMessage) {
    this.ws!.send(JSON.stringify(m))
  }

  next<T extends ServerMessage>(pred: (m: ServerMessage) => boolean, ms = 4000): Promise<T> {
    const i = this.inbox.findIndex(pred)
    if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0] as T)
    return new Promise((res, rej) => {
      const w = { pred, res: res as (m: ServerMessage) => void }
      this.waiters.push(w)
      setTimeout(() => {
        const k = this.waiters.indexOf(w)
        if (k >= 0) {
          this.waiters.splice(k, 1)
          rej(new Error('timed out waiting for a message'))
        }
      }, ms)
    })
  }

  /** The next game state for `id` that satisfies `pred`. */
  async game(id: string, pred: (g: GameView) => boolean = () => true): Promise<GameView> {
    const m = await this.next<{ t: 'game'; game: GameView }>((m) => m.t === 'game' && m.game.id === id && pred(m.game))
    return m.game
  }

  close() {
    this.ws?.close()
  }
}

async function pairedGame(a: Client, b: Client, tc: string, rated: boolean) {
  a.send({ t: 'seek', tc, rated })
  b.send({ t: 'seek', tc, rated })
  const sa = await a.next<{ t: 'start'; id: string }>((m) => m.t === 'start')
  const sb = await b.next<{ t: 'start'; id: string }>((m) => m.t === 'start')
  a.send({ t: 'watch', id: sa.id })
  b.send({ t: 'watch', id: sb.id })
  const ga = await a.game(sa.id, (g) => g.connected.w && g.connected.b)
  const white = ga.you === 'w' ? a : b
  const black = white === a ? b : a
  return { id: sa.id, sameId: sa.id === sb.id, white, black }
}

async function play(id: string, white: Client, black: Client, moves: string[]) {
  for (const [i, uci] of moves.entries()) {
    const c = i % 2 === 0 ? white : black
    c.send({ t: 'move', id, uci, ply: i })
    await c.game(id, (g) => g.moves.length === i + 1 || g.status === 'ended')
  }
}

/** A database as the first online release left it: schema 1, no version number, one live game. */
function makeV1Database(dir: string) {
  const db = new DatabaseSync(join(dir, 'oukplay.db'))
  db.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT NOT NULL, ratings TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
    CREATE TABLE games (id TEXT PRIMARY KEY, white_id TEXT NOT NULL, white_name TEXT NOT NULL, white_guest INTEGER NOT NULL, white_rating INTEGER,
      black_id TEXT NOT NULL, black_name TEXT NOT NULL, black_guest INTEGER NOT NULL, black_rating INTEGER, tc TEXT NOT NULL, rated INTEGER NOT NULL,
      status TEXT NOT NULL, moves TEXT NOT NULL DEFAULT '', clock_w INTEGER NOT NULL, clock_b INTEGER NOT NULL, winner TEXT, reason TEXT,
      white_diff INTEGER, black_diff INTEGER, started_at INTEGER NOT NULL, ended_at INTEGER);
    CREATE INDEX games_white ON games(white_id, started_at DESC);
    CREATE INDEX games_black ON games(black_id, started_at DESC);
    CREATE INDEX games_status ON games(status);
  `)
  db.prepare(
    `INSERT INTO games (id, white_id, white_name, white_guest, black_id, black_name, black_guest, tc, rated, status, moves, clock_w, clock_b, started_at)
     VALUES ('OldGame1', 'g1', 'Guest11111', 1, 'g2', 'Guest22222', 1, '5+0', 0, 'live', 'e2e4 e7e5 g1f3', 290000, 280000, ?)`,
  ).run(Date.now())
  db.close()
}

async function main() {
  console.log('upgrading a database from the first release')
  makeV1Database(oldDir)
  await startServer(oldDir)
  const peek = new Client()
  await peek.connect()
  peek.send({ t: 'watch', id: 'OldGame1' })
  const old = await peek.game('OldGame1')
  check(old.status === 'live' && old.moves.length === 3, 'a live game from the old schema is still playable')
  check(old.times.length === 3 && old.times[0] === 290000 && old.times[1] === 280000, 'old games get their clock list filled in')
  peek.close()
  await stopServer()
  const migrated = new DatabaseSync(join(oldDir, 'oukplay.db'), { readOnly: true })
  const version = migrated.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string } | undefined
  check(Number(version?.value) >= 6, `the schema version is recorded (${version?.value})`)
  migrated.close()
  const backups = existsSync(join(oldDir, 'backups')) ? readdirSync(join(oldDir, 'backups')) : []
  check(backups.some((f) => f.startsWith('pre-v2-')), 'a backup is taken before migrating')

  await startServer()

  console.log('guests: quick pairing and checkmate')
  const g1 = new Client()
  const g2 = new Client()
  await g1.connect()
  await g2.connect()
  check(g1.user?.guest && g1.user.name.startsWith('Guest'), 'a visitor becomes a guest')
  g1.send({ t: 'seek', tc: '3+0', rated: true })
  const refused = await g1.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/sign in/i.test(refused.message), 'guests cannot seek rated games')
  const p = await pairedGame(g1, g2, '3+0', false)
  check(p.sameId, 'both guests are sent to the same game')
  p.white.send({ t: 'move', id: p.id, uci: 'e2e5', ply: 0 })
  const bad = await p.white.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/legal/.test(bad.message), 'an illegal move is refused')
  p.black.send({ t: 'move', id: p.id, uci: 'e7e5', ply: 0 })
  const resent = await p.black.game(p.id)
  check(resent.moves.length === 0, 'moving out of turn changes nothing')
  p.white.send({ t: 'chat', id: p.id, text: 'good luck' })
  const line = await p.black.next<{ t: 'chat'; line: { text: string } }>((m) => m.t === 'chat')
  check(line.line.text === 'good luck', 'chat reaches the opponent')
  await play(p.id, p.white, p.black, ['f2f3', 'e7e5', 'g2g4', 'd8h4'])
  const mate = await p.white.game(p.id, (g) => g.status === 'ended')
  check(mate.result?.winner === 'b' && mate.result.reason === 'checkmate', "fool's mate ends the game, Black wins")
  check(mate.running === null, 'clocks stop at the end')

  console.log('rematch')
  p.white.send({ t: 'rematch', id: p.id, accept: true })
  p.black.send({ t: 'rematch', id: p.id, accept: true })
  const re = await p.white.game(p.id, (g) => !!g.rematchId)
  const reStart = await p.black.next<{ t: 'start'; id: string }>((m) => m.t === 'start')
  check(re.rematchId === reStart.id, 'both accepting starts a rematch')
  p.white.send({ t: 'watch', id: re.rematchId! })
  const reGame = await p.white.game(re.rematchId!)
  check(reGame.you === 'b', 'colours swap in the rematch')
  p.white.send({ t: 'abort', id: re.rematchId! })
  const aborted = await p.white.game(re.rematchId!, (g) => g.status === 'ended')
  check(aborted.result?.reason === 'aborted', 'a game can be aborted before both have moved')

  console.log('accounts and rated games')
  const alice = new Client()
  const bob = new Client()
  const reg = await alice.http('/api/register', { method: 'POST', body: { username: 'alice_test', password: 'correct horse' } })
  check(reg.status === 201, 'register')
  const regCode = String(reg.body.recoveryCode ?? '')
  check(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/.test(regCode), `sign-up hands out a recovery code (${regCode})`)
  check((reg.body.user as UserInfo | undefined)?.recovery === true, 'the account knows it has a recovery code')
  check((await bob.http('/api/register', { method: 'POST', body: { username: 'ALICE_test', password: 'whatever123' } })).status === 409, 'usernames are unique ignoring case')
  check((await bob.http('/api/register', { method: 'POST', body: { username: 'guest99', password: 'whatever123' } })).status === 400, 'guest-like usernames are reserved')
  check((await bob.http('/api/register', { method: 'POST', body: { username: 'bob_test', password: 'short' } })).status === 400, 'short passwords are refused')
  check((await bob.http('/api/register', { method: 'POST', body: { username: 'bob_test', password: 'battery staple' }, origin: 'https://evil.example' })).status === 403, 'cross-site posts are refused')
  check((await bob.http('/api/register', { method: 'POST', body: { username: 'bob_test', password: 'battery staple' } })).status === 201, 'second account')
  const fresh = new Client()
  check((await fresh.http('/api/login', { method: 'POST', body: { username: 'alice_test', password: 'wrong password' } })).status === 401, 'a wrong password is refused')
  const login = await fresh.http('/api/login', { method: 'POST', body: { username: 'Alice_Test', password: 'correct horse' } })
  check(login.status === 200 && (login.body as unknown as UserInfo).name === 'alice_test', 'log in, any case')
  await alice.connect()
  await bob.connect()
  check(alice.user === null || !alice.user.guest, 'a signed-in socket is not a guest')
  const r = await pairedGame(alice, bob, '5+0', true)
  await play(r.id, r.white, r.black, ['e2e4', 'e7e5'])
  const running = await r.white.game(r.id, (g) => g.moves.length === 2)
  check(running.running === 'w' && running.rated, 'the clock runs after both first moves; the game is rated')
  r.white.send({ t: 'draw', id: r.id, accept: true })
  const offered = await r.black.game(r.id, (g) => g.drawOffer === 'w')
  check(offered.drawOffer === 'w', 'a draw offer reaches the opponent')
  r.black.send({ t: 'draw', id: r.id, accept: false })
  await r.black.game(r.id, (g) => g.drawOffer === null)
  r.black.send({ t: 'resign', id: r.id })
  const resigned = await r.white.game(r.id, (g) => g.status === 'ended')
  check(resigned.result?.reason === 'resignation' && resigned.result.winner === 'w', 'resigning ends the game')
  const diff = resigned.result?.ratingDiff
  check(!!diff && diff.w > 0 && diff.b < 0, `ratings move (${diff?.w}, ${diff?.b})`)
  const db = new DatabaseSync(join(dataDir, 'oukplay.db'), { readOnly: true })
  const hist = db.prepare('SELECT user_id, rating FROM rating_history WHERE game_id = ?').all(r.id) as { rating: number }[]
  check(hist.length === 2, 'a rated game adds a rating-history point for each player')
  const stored = db.prepare('SELECT clocks FROM games WHERE id = ?').get(r.id) as { clocks: string }
  check(stored.clocks.split(' ').length === 2, 'the clock after every move is saved')
  db.close()
  const winnerName = r.white === alice ? 'alice_test' : 'bob_test'
  const prof = (await alice.http(`/api/users/${winnerName}`)).body as unknown as Profile
  check(prof.games?.length === 1 && prof.record.win === 1 && prof.ratings.blitz.rating > 1500, 'the profile shows the game and new blitz rating')

  console.log('recovery codes and passwords')
  const carol = new Client()
  const carolReg = await carol.http('/api/register', { method: 'POST', body: { username: 'carol_test', password: 'first password' } })
  const carolCode = String(carolReg.body.recoveryCode)
  await carol.connect()
  const carolClosed = new Promise<number>((res) => carol.ws!.on('close', (c) => res(c)))
  const thief = new Client()
  check(
    (await thief.http('/api/recover', { method: 'POST', body: { username: 'carol_test', code: 'AAAA-BBBB-CCCC', password: 'new password 1' } })).status === 401,
    'a wrong recovery code is refused',
  )
  const typed = carolCode.toLowerCase().replace(/-/g, ' ')
  const rec = await thief.http('/api/recover', { method: 'POST', body: { username: 'CAROL_TEST', code: typed, password: 'new password 1' } })
  const newCode = String(rec.body.recoveryCode ?? '')
  check(rec.status === 200 && newCode && newCode !== carolCode, 'the code resets the password, typed in any case and spacing, and a new code is issued')
  check(!(await thief.http('/api/me')).body.guest, 'the reset signs you in')
  check((await Promise.race([carolClosed, sleep(2000).then(() => -1)])) === 4001, "the account's open sockets are closed")
  check((await carol.http('/api/me')).body.guest === true, 'every other session is signed out')
  check(
    (await new Client().http('/api/recover', { method: 'POST', body: { username: 'carol_test', code: carolCode, password: 'new password 2' } })).status === 401,
    'a used recovery code stops working',
  )
  const laptop = new Client()
  check((await laptop.http('/api/login', { method: 'POST', body: { username: 'carol_test', password: 'new password 1' } })).status === 200, 'the new password signs in')
  check((await thief.http('/api/password', { method: 'POST', body: { current: 'wrong', password: 'new password 3' } })).status === 401, 'changing the password needs the current one')
  check((await thief.http('/api/password', { method: 'POST', body: { current: 'new password 1', password: 'new password 3' } })).status === 200, 'change the password')
  check((await thief.http('/api/me')).body.guest === false, 'the session that changed it stays signed in')
  check((await laptop.http('/api/me')).body.guest === true, 'other sessions are signed out by a password change')
  check((await thief.http('/api/recovery-code', { method: 'POST', body: { current: 'nope' } })).status === 401, 'a new recovery code needs the current password')
  const again = await thief.http('/api/recovery-code', { method: 'POST', body: { current: 'new password 3' } })
  check(again.status === 200 && String(again.body.recoveryCode) !== newCode, 'make a new recovery code')
  check(
    (await new Client().http('/api/recover', { method: 'POST', body: { username: 'carol_test', code: newCode, password: 'new password 4' } })).status === 401,
    'the replaced code stops working',
  )
  check((await new Client().http('/api/password', { method: 'POST', body: { current: 'x', password: 'new password 5' } })).status === 401, 'guests have no password to change')

  console.log('challenge links and spectators')
  alice.send({ t: 'challenge', tc: '10+0', rated: false, color: 'w' })
  const ch = await alice.next<{ t: 'challenge.created'; id: string }>((m) => m.t === 'challenge.created')
  alice.send({ t: 'watch', id: ch.id })
  await alice.game(ch.id, (g) => g.status === 'waiting')
  const guest = new Client()
  await guest.connect()
  guest.send({ t: 'watch', id: ch.id })
  const waiting = await guest.game(ch.id)
  check(waiting.status === 'waiting' && waiting.challenge?.by.name === 'alice_test', 'a friend opening the link sees the challenge')
  guest.send({ t: 'challenge.accept', id: ch.id })
  const live = await guest.game(ch.id, (g) => g.status === 'live')
  check(live.you === 'b' && live.white?.name === 'alice_test', 'accepting seats the friend; the creator got the side they asked for')
  const watcher = new Client()
  await watcher.connect()
  watcher.send({ t: 'watch', id: ch.id })
  const seen = await watcher.game(ch.id)
  check(seen.you === null && seen.status === 'live', 'anyone can watch a live game')
  const lobbyFan = new Client()
  await lobbyFan.connect()
  lobbyFan.send({ t: 'lobby.sub' })
  const lobby = await lobbyFan.next<{ t: 'lobby'; games: { id: string }[] }>((m) => m.t === 'lobby')
  check(lobby.games.some((g) => g.id === ch.id), 'the lobby lists live games')
  watcher.send({ t: 'chat', id: ch.id, text: 'hi' })
  const noChat = await watcher.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/players/.test(noChat.message), 'spectators cannot chat')
  alice.send({ t: 'move', id: ch.id, uci: 'd2d4', ply: 0 })
  await guest.game(ch.id, (g) => g.moves.length === 1)
  guest.send({ t: 'move', id: ch.id, uci: 'd7d5', ply: 1 })
  await alice.game(ch.id, (g) => g.moves.length === 2)
  alice.send({ t: 'chat', id: ch.id, text: 'back after the restart' })
  await guest.next((m) => m.t === 'chat')

  console.log('a restart keeps live games')
  for (const c of [g1, g2, alice, bob, guest, watcher, lobbyFan]) c.close()
  await stopServer()
  await startServer()
  const back = new Client()
  back.cookie = alice.cookie
  await back.connect()
  const startAgain = await back.next<{ t: 'start'; id: string }>((m) => m.t === 'start')
  check(startAgain.id === ch.id, 'a player reconnecting is sent back to their game')
  back.send({ t: 'watch', id: ch.id })
  const restored = await back.game(ch.id)
  check(restored.status === 'live' && restored.moves.join(' ') === 'd2d4 d7d5', 'the game survives the restart with its moves')
  check(restored.clocks.w > 590_000 && restored.clocks.w <= 600_000, 'downtime is not charged to the clock')
  check(restored.times.length === 2, 'the clock list survives the restart')
  const history = await back.next<{ t: 'chat.history'; lines: { text: string }[] }>((m) => m.t === 'chat.history')
  check(history.lines.some((l) => l.text === 'back after the restart'), 'chat survives the restart')
  back.close()

  console.log('lag compensation')
  const l1 = new Client()
  const l2 = new Client()
  await l1.connect()
  await l2.connect()
  const lg = await pairedGame(l1, l2, '1+0', false)
  // Answer the first probe at once, then the next one 2 s late: the smoothed round trip is then about 500 ms.
  const first = await lg.white.next<{ t: 'lag'; n: number }>((m) => m.t === 'lag', 6000)
  lg.white.send({ t: 'lag', n: first.n })
  const second = await lg.white.next<{ t: 'lag'; n: number }>((m) => m.t === 'lag', 6000)
  await sleep(2000)
  lg.white.send({ t: 'lag', n: second.n })
  await play(lg.id, lg.white, lg.black, ['e2e4', 'e7e5'])
  await lg.white.game(lg.id, (g) => g.moves.length === 2)
  const t0 = Date.now()
  await sleep(1000)
  lg.white.send({ t: 'move', id: lg.id, uci: 'g1f3', ply: 2 })
  const after = await lg.black.game(lg.id, (g) => g.moves.length === 3)
  const elapsed = Date.now() - t0
  const used = 60_000 - after.times[2]
  const credit = elapsed - used
  check(credit > 150 && credit < 400, `a laggy player gets about half their round trip back (${credit} ms)`)
  check((after.ping.w ?? 0) > 300, `the measured ping is shown to both players (${after.ping.w} ms)`)
  l1.close()
  l2.close()

  await moderation()
  await social()
  await arenas()
  await oukChatrang()

  await stopServer()
}

/** An account, signed in and connected. */
async function account(name: string): Promise<Client> {
  const c = new Client()
  const r = await c.http('/api/register', { method: 'POST', body: { username: name, password: 'long enough pw' } })
  if (r.status !== 201) throw new Error(`could not register ${name}: ${JSON.stringify(r.body)}`)
  await c.connect()
  return c
}

/** Nothing arrives that matches within `ms`. */
async function silent(c: Client, pred: (m: ServerMessage) => boolean, ms = 2500): Promise<boolean> {
  try {
    await c.next(pred, ms)
    return false
  } catch {
    return true
  }
}

async function moderation() {
  console.log('blocks, reports and moderation')
  // The admin comes from ADMIN_USERS, applied at boot: sign up, then restart.
  const signup = new Client()
  await signup.http('/api/register', { method: 'POST', body: { username: 'boss_test', password: 'long enough pw' } })
  await stopServer()
  await startServer()
  const boss = new Client()
  await boss.http('/api/login', { method: 'POST', body: { username: 'boss_test', password: 'long enough pw' } })
  await boss.connect()
  const me = (await boss.http('/api/me')).body as unknown as UserInfo
  check(me.role === 'admin', 'ADMIN_USERS makes an admin at boot')

  const dan = await account('dan_test')
  const eve = await account('eve_test')
  const fay = await account('fay_test')

  // Blocks: never paired, seeks hidden, no challenges, no chat.
  check((await dan.http('/api/block', { method: 'POST', body: { name: 'eve_test', on: true } })).status === 200, 'block a player')
  const prof = (await dan.http('/api/users/eve_test')).body as unknown as Profile
  check(prof.blocked === true, 'the profile shows the block')
  dan.send({ t: 'seek', tc: '10+5', rated: false })
  eve.send({ t: 'seek', tc: '10+5', rated: false })
  check(await silent(dan, (m) => m.t === 'start', 3000), 'blocked players are never paired')
  eve.send({ t: 'lobby.sub' })
  const lob = await eve.next<{ t: 'lobby'; seeks: { by: { name: string } }[] }>((m) => m.t === 'lobby')
  check(!lob.seeks.some((x) => x.by.name === 'dan_test'), 'the blocker’s seeks are hidden from the blocked player')
  eve.send({ t: 'lobby.unsub' })
  dan.send({ t: 'seek.cancel' })
  eve.send({ t: 'seek.cancel' })
  dan.send({ t: 'challenge', tc: '10+5', rated: false, color: 'w' })
  const ch = await dan.next<{ t: 'challenge.created'; id: string }>((m) => m.t === 'challenge.created')
  eve.send({ t: 'challenge.accept', id: ch.id })
  const chErr = await eve.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/cannot play/i.test(chErr.message), 'a blocked player cannot accept a challenge link')
  dan.send({ t: 'challenge.cancel', id: ch.id })
  await dan.http('/api/block', { method: 'POST', body: { name: 'eve_test', on: false } })
  const de = await pairedGame(dan, eve, '10+5', false)
  check(de.sameId, 'after unblocking they can be paired')
  await dan.http('/api/block', { method: 'POST', body: { name: 'eve_test', on: true } })
  de.white.send({ t: 'chat', id: de.id, text: 'hello?' })
  check(await silent(de.black, (m) => m.t === 'chat'), 'chat between blocked players is not delivered')

  // The chat filter masks slurs, and three in a day mute the writer.
  await dan.http('/api/block', { method: 'POST', body: { name: 'eve_test', on: false } })
  de.white.send({ t: 'chat', id: de.id, text: 'you retard' })
  const masked = await de.black.next<{ t: 'chat'; line: { text: string } }>((m) => m.t === 'chat')
  check(masked.line.text === 'you r*****', `filtered words are masked (${masked.line.text})`)
  de.white.send({ t: 'chat', id: de.id, text: 'retard retard' })
  await de.black.next((m) => m.t === 'chat')
  de.white.send({ t: 'chat', id: de.id, text: 'gg' })
  const mutedErr = await de.white.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/muted/i.test(mutedErr.message), 'three filtered words mute the writer')
  const offender = de.white === dan ? 'dan_test' : 'eve_test'
  const victim = de.white === dan ? eve : dan
  await play(de.id, de.white, de.black, ['e2e4', 'e7e5'])
  de.white.send({ t: 'resign', id: de.id })
  await de.black.game(de.id, (g) => g.status === 'ended')

  // Reports: accounts only, a reason, one open report per pair, five a day.
  const guest = new Client()
  await guest.connect()
  check((await guest.http('/api/report', { method: 'POST', body: { name: offender, reason: 'abuse' } })).status === 401, 'guests cannot report')
  check((await victim.http('/api/report', { method: 'POST', body: { name: offender, reason: 'nonsense' } })).status === 400, 'a report needs a known reason')
  check((await victim.http('/api/report', { method: 'POST', body: { name: offender, reason: 'abuse', gameId: 'NoSuchGame' } })).status === 400, 'a report’s game must be one of theirs')
  const rep = await victim.http('/api/report', { method: 'POST', body: { name: offender, reason: 'abuse', note: 'slurs in chat', gameId: de.id } })
  check(rep.status === 201, 'report a player for a game')
  check((await victim.http('/api/report', { method: 'POST', body: { name: offender, reason: 'abuse' } })).status === 409, 'one open report per player')
  for (const n of ['g1_test', 'g2_test', 'g3_test', 'g4_test', 'g5_test']) await fay.http('/api/register', { method: 'POST', body: { username: n, password: 'long enough pw' } }).then(() => 0)
  // fay's cookie now belongs to the last account made; sign back in as fay.
  await fay.http('/api/login', { method: 'POST', body: { username: 'fay_test', password: 'long enough pw' } })
  let last = 0
  for (const n of ['g1_test', 'g2_test', 'g3_test', 'g4_test', 'g5_test', 'dan_test']) last = (await fay.http('/api/report', { method: 'POST', body: { name: n, reason: 'cheating' } })).status
  check(last === 429, 'at most five reports a day')

  // The mod page: only for moderators.
  check((await victim.http('/api/mod/reports')).status === 403, 'players cannot open the mod page')
  const open = (await boss.http('/api/mod/reports')).body as unknown as { id: number; target: string; gameId: string | null }[]
  const theReport = open.find((r) => r.target === offender && r.gameId === de.id)
  check(!!theReport, 'the admin sees the open report')
  const view = (await boss.http(`/api/mod/user/${offender}`)).body as unknown as { chats: Record<string, { text: string }[]>; mutedUntil: number | null; log: { action: string }[] }
  check(view.chats[de.id]?.some((l) => l.text.includes('r*****')), 'the report shows the game’s saved chat')
  check(!!view.mutedUntil && view.log.some((l) => l.action === 'mute-24h'), 'the automatic mute is in the mod log')

  // Make fay a moderator, then she acts.
  check((await boss.http('/api/mod/action', { method: 'POST', body: { name: 'fay_test', action: 'make-mod' } })).status === 200, 'the admin makes a moderator')
  check((await fay.http('/api/mod/action', { method: 'POST', body: { name: 'boss_test', action: 'ban' } })).status === 400, 'a moderator cannot act on an admin')
  const warned = await fay.http('/api/mod/action', { method: 'POST', body: { name: offender, action: 'warn', note: 'Keep chat friendly.', reportId: theReport?.id } })
  check(warned.status === 200, 'a moderator warns the player')
  const hello = await (offender === 'dan_test' ? dan : eve).next<{ t: 'hello'; user: UserInfo }>((m) => m.t === 'hello' && !!m.user.notice)
  check(hello.user.notice === 'Keep chat friendly.', 'the warning reaches the player at once')
  const stillOpen = (await fay.http('/api/mod/reports')).body as unknown as { id: number }[]
  check(!stillOpen.some((r) => r.id === theReport?.id), 'acting on a report closes it')

  // A fair-play mark: separate pool, opponents' ratings untouched.
  const gil = await account('gil_test')
  const hal = await account('hal_test')
  await fay.http('/api/mod/action', { method: 'POST', body: { name: 'gil_test', action: 'mark-engine' } })
  const marked = (await hal.http('/api/users/gil_test')).body as unknown as Profile
  check(marked.marked === true, 'a marked player’s profile says so')
  gil.send({ t: 'seek', tc: '15+10', rated: true })
  hal.send({ t: 'seek', tc: '15+10', rated: true })
  check(await silent(gil, (m) => m.t === 'start', 3000), 'marked players are not paired with others')
  gil.send({ t: 'seek.cancel' })
  hal.send({ t: 'seek.cancel' })
  gil.send({ t: 'challenge', tc: '15+10', rated: true, color: 'w' })
  const gch = await gil.next<{ t: 'challenge.created'; id: string }>((m) => m.t === 'challenge.created')
  gil.send({ t: 'watch', id: gch.id })
  hal.send({ t: 'challenge.accept', id: gch.id })
  await hal.next((m) => m.t === 'start')
  hal.send({ t: 'watch', id: gch.id })
  await play(gch.id, gil, hal, ['f2f3', 'e7e5', 'g2g4', 'd8h4'])
  const gend = await gil.game(gch.id, (g) => g.status === 'ended')
  check(gend.result?.ratingDiff?.b === 0 && (gend.result?.ratingDiff?.w ?? 0) < 0, 'beating a marked player leaves your rating alone')

  // A ban: the tabs close, the session ends, signing in is refused.
  const hadSocket = new Promise<number>((res) => gil.ws!.once('close', (code) => res(code)))
  check((await fay.http('/api/mod/action', { method: 'POST', body: { name: 'gil_test', action: 'ban', note: 'engine use' } })).status === 200, 'a moderator bans a player')
  check((await hadSocket) === 4001, 'the banned player’s tabs are closed')
  check(((await gil.http('/api/me')).body as unknown as UserInfo).guest === true, 'their session has ended')
  check((await gil.http('/api/login', { method: 'POST', body: { username: 'gil_test', password: 'long enough pw' } })).status === 403, 'a banned player cannot sign in')
  const closed = (await hal.http('/api/users/gil_test')).body as unknown as Profile
  check(closed.closed === true && closed.games.length === 0, 'a closed account’s profile says so')

  for (const c of [boss, dan, eve, fay, gil, hal, guest]) c.close()
}

async function social() {
  console.log('follows, leaderboard, rating graph and direct challenges')
  const ivy = await account('ivy_test')
  const jon = await account('jon_test')
  const kim = await account('kim_test')

  // Rating history: alice played rated games earlier.
  const alice = (await ivy.http('/api/users/alice_test')).body as unknown as Profile
  check(Object.values(alice.history ?? {}).some((pts) => pts.length > 0), 'a profile carries the rating history for the graph')

  // Follows.
  const f = await jon.http('/api/follow', { method: 'POST', body: { name: 'ivy_test', on: true } })
  check(f.status === 200 && f.body.followers === 1, 'follow a player')
  check((await jon.http('/api/follow', { method: 'POST', body: { name: 'jon_test' } })).status === 400, 'you cannot follow yourself')
  const ivyProf = (await jon.http('/api/users/ivy_test')).body as unknown as Profile
  check(ivyProf.following === true && ivyProf.followers === 1, 'the profile shows the follow and the count')
  jon.send({ t: 'lobby.sub' })
  const lob = await jon.next<{ t: 'lobby'; following?: FollowEntry[] }>((m) => m.t === 'lobby')
  check(lob.following?.some((x) => x.name === 'ivy_test' && x.online), 'the lobby lists who you follow, online')
  jon.send({ t: 'lobby.unsub' })
  const list = (await jon.http('/api/following')).body as unknown as FollowEntry[]
  check(Array.isArray(list) && list.length === 1, 'the following list')

  // Leaderboard: only settled ratings, never closed or marked accounts.
  const db = new DatabaseSync(join(dataDir, 'oukplay.db'))
  db.exec('PRAGMA busy_timeout = 3000')
  const settle = (name: string, rating: number, rd: number) =>
    db.prepare(`UPDATE users SET ratings = json_set(ratings, '$.blitz.rating', ?, '$.blitz.rd', ?, '$.blitz.games', 30) WHERE username = ?`).run(rating, rd, name)
  settle('ivy_test', 1800, 60)
  settle('kim_test', 1700, 80)
  settle('jon_test', 2600, 200)
  settle('gil_test', 2500, 50) // closed earlier
  db.close()
  const board = (await kim.http('/api/leaderboard?speed=blitz')).body as unknown as Leaderboard
  const names = board.players.map((p) => p.name)
  check(names[0] === 'ivy_test' && names.includes('kim_test'), `settled players are ranked (${names.slice(0, 3).join(', ')})`)
  check(!names.includes('jon_test'), 'provisional ratings are left out')
  check(!names.includes('gil_test'), 'closed accounts are left out')
  check(board.you?.rank === 2 && board.you.rating === 1700, 'you see your own rank')

  // Direct challenges.
  jon.send({ t: 'challenge', tc: '5+3', rated: false, color: 'w', to: 'ivy_test' })
  const made = await jon.next<{ t: 'challenge.created'; id: string }>((m) => m.t === 'challenge.created')
  const inc = await ivy.next<{ t: 'challenge.incoming'; challenge: IncomingChallenge }>((m) => m.t === 'challenge.incoming')
  check(inc.challenge.id === made.id && inc.challenge.from.name === 'jon_test', 'the challenged player is told at once')
  kim.send({ t: 'challenge.accept', id: made.id })
  const notYours = await kim.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/for ivy/i.test(notYours.message), 'nobody else can take a direct challenge')
  jon.send({ t: 'watch', id: made.id })
  await jon.game(made.id, (g) => g.challenge?.to === 'ivy_test')
  ivy.send({ t: 'challenge.decline', id: made.id })
  const declined = await jon.game(made.id, (g) => !!g.challenge?.declined)
  check(declined.status === 'ended', 'declining tells the challenger')
  check(!!(await ivy.next((m) => m.t === 'challenge.gone' && m.id === made.id)), 'a declined challenge leaves the target’s screen')

  jon.send({ t: 'challenge', tc: '5+3', rated: false, color: 'b', to: 'ivy_test' })
  const again = await jon.next<{ t: 'challenge.created'; id: string }>((m) => m.t === 'challenge.created')
  await ivy.next((m) => m.t === 'challenge.incoming')
  ivy.send({ t: 'challenge.accept', id: again.id })
  const st = await jon.next<{ t: 'start'; id: string }>((m) => m.t === 'start')
  check(st.id === again.id, 'accepting starts the game')
  ivy.send({ t: 'watch', id: again.id })
  const g = await ivy.game(again.id, (v) => v.status === 'live')
  check(g.black?.name === 'jon_test', 'the challenger gets the side they asked for')
  ivy.send({ t: 'abort', id: again.id })
  await ivy.game(again.id, (v) => v.status === 'ended')

  await ivy.http('/api/block', { method: 'POST', body: { name: 'kim_test', on: true } })
  kim.send({ t: 'challenge', tc: '5+3', rated: false, color: 'w', to: 'ivy_test' })
  const blockedErr = await kim.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/cannot challenge/i.test(blockedErr.message), 'blocked players cannot challenge each other')
  kim.send({ t: 'challenge', tc: '5+3', rated: false, color: 'w', to: 'alice_test' })
  const offline = await kim.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/not online/i.test(offline.message), 'you can only challenge players who are online')
  const guest = new Client()
  await guest.connect()
  guest.send({ t: 'challenge', tc: '5+3', rated: false, color: 'w', to: 'ivy_test' })
  const guestErr = await guest.next<{ t: 'error'; message: string }>((m) => m.t === 'error')
  check(/sign in/i.test(guestErr.message), 'guests cannot challenge players directly')

  jon.send({ t: 'challenge', tc: '5+3', rated: false, color: 'w', to: 'ivy_test' })
  await ivy.next((m) => m.t === 'challenge.incoming')
  const withdrawn = await jon.next<{ t: 'challenge.created'; id: string }>((m) => m.t === 'challenge.created')
  jon.close()
  check(!!(await ivy.next((m) => m.t === 'challenge.gone' && m.id === withdrawn.id)), 'a challenge is withdrawn when its sender leaves')

  for (const c of [ivy, kim, guest]) c.close()
}

/** Arena tournaments: create, join, pair near score, streak scoring, restart, finish. */
async function arenas() {
  console.log('arena tournaments')
  const boss = new Client()
  await boss.http('/api/login', { method: 'POST', body: { username: 'boss_test', password: 'long enough pw' } })
  await boss.connect()
  const ann = await account('ann_arena')
  const bob = await account('bob_arena')
  const cat = await account('cat_arena')
  const guest = new Client()
  await guest.connect()

  const make = (c: Client, body: Record<string, unknown>) => c.http('/api/tournaments', { method: 'POST', body })
  check((await make(ann, { name: 'Mine', tc: '1+0', minutes: 20, startsAt: Date.now() })).status === 403, 'only moderators create arenas')
  check((await make(boss, { name: 'x', tc: '1+0', minutes: 20, startsAt: Date.now() })).status === 400, 'an arena needs a real name')
  check((await make(boss, { name: 'Odd', tc: '1+0', minutes: 7, startsAt: Date.now() })).status === 400, 'only the offered lengths')
  const later = await make(boss, { name: 'Sunday arena', tc: '3+0', minutes: 60, startsAt: Date.now() + 3600_000 })
  const made = await make(boss, { name: 'Test arena', tc: '1+0', minutes: 20, rated: true, startsAt: Date.now() + 2500 })
  check(made.status === 201 && typeof made.body.id === 'string', 'a moderator creates an arena')
  const id = String(made.body.id)
  const list = (await ann.http('/api/tournaments')).body as unknown as ArenaList
  check(list.upcoming.some((a) => a.id === id && a.name === 'Test arena'), 'it is listed as upcoming')

  const view = async (c: Client, pred: (a: ArenaView) => boolean = () => true, ms = 9000) =>
    (await c.next<{ t: 'arena'; arena: ArenaView }>((m) => m.t === 'arena' && m.arena.id === id && pred(m.arena), ms)).arena
  guest.send({ t: 'arena.join', id })
  check(/sign in/i.test((await guest.next<{ t: 'error'; message: string }>((m) => m.t === 'error')).message), 'guests cannot join')
  for (const c of [ann, bob, cat]) c.send({ t: 'arena.join', id })
  const joined = await view(cat, (a) => a.players === 3)
  check(joined.status === 'upcoming' && joined.you?.joined === true, 'players join before the start')
  await view(ann, (a) => a.status === 'live')
  check(true, 'the arena starts on time')

  // Three present players: two are paired, the third waits.
  const starts = async () => {
    const got: { c: Client; id: string }[] = []
    for (const c of [ann, bob, cat]) {
      const m = await c.next<{ t: 'start'; id: string }>((m) => m.t === 'start', 9000).catch(() => null)
      if (m) got.push({ c, id: m.id })
      if (got.length === 2) break
    }
    return got
  }
  /** Play the game so that `winner` wins at once (Scholar's mate as White, Fool's mate as Black). */
  const win = async (gid: string, a: Client, b: Client, winner: Client) => {
    a.send({ t: 'watch', id: gid })
    b.send({ t: 'watch', id: gid })
    const g = await a.game(gid, (v) => v.connected.w && v.connected.b)
    const white = g.you === 'w' ? a : b
    const black = white === a ? b : a
    await play(gid, white, black, winner === white ? ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'] : ['f2f3', 'e7e5', 'g2g4', 'd8h4'])
    // play() takes the last mover's copy of the final state, and the winner moves last: read the loser's.
    return (winner === white ? black : white).game(gid, (v) => v.status === 'ended')
  }

  const g1 = await starts()
  check(g1.length === 2 && g1[0].id === g1[1].id, 'two free players are paired')
  const [p, q] = [g1[0].c, g1[1].c]
  const third = [ann, bob, cat].find((c) => c !== p && c !== q)!
  const ended1 = await win(g1[0].id, p, q, p)
  check(ended1.arena?.name === 'Test arena', 'the game knows its arena')
  check(ended1.result?.reason === 'checkmate', 'the first arena game is played')
  p.send({ t: 'rematch', id: g1[0].id, accept: true })
  check(/arena/i.test((await p.next<{ t: 'error'; message: string }>((m) => m.t === 'error')).message), 'arena games have no rematch')
  const after1 = await view(third, (a) => a.standings.some((s) => s.score === 2))
  check(after1.standings[0].score === 2 && after1.standings[0].sheet.join() === '2', 'a win scores 2')

  // Next round: the winner meets the player who has not played, not the same opponent again.
  const g2 = await starts()
  check(g2.length === 2 && g2.some((x) => x.c === p) && g2.some((x) => x.c === third), 'the winner is paired with someone new')
  await win(g2[0].id, p, third, p)
  const after2 = await view(q, (a) => a.standings[0].games === 2)
  check(after2.standings[0].score === 4 && after2.standings[0].fire, 'two wins in a row: on fire')

  const g3 = await starts()
  check(g3.length === 2 && g3.some((x) => x.c === p), 'pairing goes on')
  const other = g3.find((x) => x.c !== p)!.c
  await win(g3[0].id, p, other, p)
  const after3 = await view(q, (a) => a.standings[0].games === 3)
  check(after3.standings[0].score === 8 && after3.standings[0].sheet.join() === '2,2,4', 'a win on fire scores 4')

  // Pause: no new pairings for a paused player.
  for (const c of [ann, bob, cat]) c.send({ t: 'arena.pause', id, on: true })
  const paused = await view(p, (a) => a.standings.every((s) => s.paused))
  check(!!paused.you?.paused, 'players can pause')
  check(await silent(p, (m) => m.t === 'start', 7000), 'paused players are not paired')

  // Restart: the arena and its scores survive; then it finishes on time with a podium.
  const winnerName = after3.standings[0].name
  for (const c of [boss, ann, bob, cat, guest]) c.close()
  await stopServer()
  const db = new DatabaseSync(join(dataDir, 'oukplay.db'))
  db.prepare('UPDATE tournaments SET ends_at = ? WHERE id = ?').run(Date.now() + 1500, id)
  db.close()
  await startServer()
  const look = new Client()
  await look.connect()
  look.send({ t: 'arena.sub', id })
  const back = await view(look)
  check(back.status === 'live' && back.standings[0].name === winnerName && back.standings[0].score === 8, 'standings survive a restart')
  await view(look, (a) => a.status === 'finished')
  const done = (await look.http('/api/tournaments')).body as unknown as ArenaList
  const fin = done.finished.find((a) => a.id === id)
  check(fin?.podium?.[0] === winnerName, 'a finished arena lists its podium')

  // Only an arena that has not started can be cancelled.
  const boss2 = new Client()
  await boss2.http('/api/login', { method: 'POST', body: { username: 'boss_test', password: 'long enough pw' } })
  check((await boss2.http(`/api/tournaments/${id}/cancel`, { method: 'POST' })).status === 400, 'a started arena cannot be cancelled')
  check((await boss2.http(`/api/tournaments/${String(later.body.id)}/cancel`, { method: 'POST' })).status === 200, 'an upcoming arena can be cancelled')
  look.close()
}

/** Ouk Chatrang online: its own seeks and rating, its own rules, rematch and restart; and the computer endpoint. */
async function oukChatrang() {
  console.log('ouk chatrang')
  const OUK_START = 'rnsmksnr/8/pppppppp/8/8/PPPPPPPP/8/RNSKMSNR w DEde - 0 1'
  const login = async (name: string) => {
    const c = new Client()
    await c.http('/api/login', { method: 'POST', body: { username: name, password: 'long enough pw' } })
    await c.connect()
    return c
  }
  const ann = await account('ann_ouk')
  const bob = await account('bob_ouk')

  // A chess seek and an Ouk seek at the same clock never meet.
  ann.send({ t: 'seek', tc: '3+0', rated: true })
  bob.send({ t: 'seek', tc: '3+0', rated: true, variant: 'ouk' })
  check(await silent(ann, (m) => m.t === 'start', 4500), 'a chess seek and an Ouk seek are not paired')
  const lobby = new Client()
  await lobby.connect()
  lobby.send({ t: 'lobby.sub' })
  const seen = await lobby.next<{ t: 'lobby'; seeks: { variant?: string; by: { name: string } }[] }>((m) => m.t === 'lobby' && m.seeks.length >= 2)
  check(seen.seeks.some((x) => x.by.name === 'bob_ouk' && x.variant === 'ouk'), 'the lobby marks Ouk seeks')
  lobby.close()
  ann.send({ t: 'seek', tc: '3+0', rated: true, variant: 'ouk' })
  const sa = await ann.next<{ t: 'start'; id: string }>((m) => m.t === 'start')
  const sb = await bob.next<{ t: 'start'; id: string }>((m) => m.t === 'start')
  check(sa.id === sb.id, 'two Ouk seeks are paired')
  ann.send({ t: 'watch', id: sa.id })
  bob.send({ t: 'watch', id: sa.id })
  const g = await ann.game(sa.id, (v) => v.connected.w && v.connected.b)
  check(g.variant === 'ouk', 'the game is Ouk Chatrang')
  const white = g.you === 'w' ? ann : bob
  const black = white === ann ? bob : ann

  white.send({ t: 'move', id: sa.id, uci: 'e2e4', ply: 0 })
  check(/not legal/.test((await white.next<{ t: 'error'; message: string }>((m) => m.t === 'error')).message), 'a chess opening move is not legal in Ouk')
  white.send({ t: 'move', id: sa.id, uci: 'e3e5', ply: 0 })
  check(/not legal/.test((await white.next<{ t: 'error'; message: string }>((m) => m.t === 'error')).message), 'a fish never moves two squares')
  // The king's one-time leap, a fish capture, and a neang move.
  await play(sa.id, white, black, ['d1b2', 'd6d5', 'e3e4', 'd5e4', 'f3f4'])
  const mid = await black.game(sa.id, (v) => v.moves.length === 5)
  check(mid.moves.join(' ') === 'd1b2 d6d5 e3e4 d5e4 f3f4' && mid.status === 'live', 'Ouk moves are played: the king leaps, a fish takes')
  black.send({ t: 'resign', id: sa.id })
  const over = await white.game(sa.id, (v) => v.status === 'ended')
  check(over.result?.winner === g.you && over.result?.reason === 'resignation' && !!over.result?.ratingDiff, 'the Ouk game ends and is rated')
  const prof = (await ann.http('/api/users/ann_ouk')).body as unknown as Profile
  check(prof.ratings.ouk.games === 1 && prof.ratings.blitz.games === 0, 'it counts for the Ouk rating, not blitz')
  check(prof.games[0]?.variant === 'ouk', 'the profile lists it as Ouk')

  // Rematch: still Ouk. Then a restart in the middle of it.
  ann.send({ t: 'rematch', id: sa.id, accept: true })
  bob.send({ t: 'rematch', id: sa.id, accept: true })
  const re = await ann.game(sa.id, (v) => !!v.rematchId)
  const rid = re.rematchId!
  ann.send({ t: 'watch', id: rid })
  bob.send({ t: 'watch', id: rid })
  const r1 = await ann.game(rid, (v) => v.status === 'live')
  check(r1.variant === 'ouk', 'the rematch is Ouk too')
  const rw = r1.you === 'w' ? ann : bob
  const rb = rw === ann ? bob : ann
  await play(rid, rw, rb, ['e1d2', 'd8e7'])
  for (const c of [ann, bob]) c.close()
  await stopServer()
  await startServer()
  const a2 = await login('ann_ouk')
  const b2 = await login('bob_ouk')
  a2.send({ t: 'watch', id: rid })
  b2.send({ t: 'watch', id: rid })
  const back = await a2.game(rid, (v) => v.status === 'live')
  check(back.variant === 'ouk' && back.moves.join(' ') === 'e1d2 d8e7', 'a live Ouk game survives a restart')
  const w2 = (back.you === 'w' ? a2 : b2)
  w2.send({ t: 'move', id: rid, uci: 'e3e4', ply: 2 })
  check((await a2.game(rid, (v) => v.moves.length === 3)).moves[2] === 'e3e4', 'and goes on with Ouk rules')
  for (const c of [a2, b2]) c.close()

  // The computer opponent.
  const guest = new Client()
  const best = await guest.http('/api/ouk/move', { method: 'POST', body: { fen: OUK_START, skill: 0, depth: 3 } })
  check(best.status === 200 && /^[a-h][1-8][a-h][1-8]m?$/.test(String(best.body.move)), `the computer answers an Ouk position (${String(best.body.move)})`)
  const bad = await guest.http('/api/ouk/move', { method: 'POST', body: { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' } })
  check(bad.status === 400, 'it refuses a position that is not Ouk')
}

main()
  .catch((e) => {
    failures++
    console.error(e)
  })
  .finally(async () => {
    await stopServer()
    rmSync(dataDir, { recursive: true, force: true })
    rmSync(oldDir, { recursive: true, force: true })
    console.log(failures ? `\n${failures} check(s) failed` : '\nall online checks passed')
    process.exit(failures ? 1 : 0)
  })
