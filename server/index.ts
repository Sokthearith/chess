/**
 * Oukplay's server: the built site, a small JSON API for accounts and
 * profiles, and the WebSocket that runs online games. Run with Node 22.18+
 * (TypeScript is loaded directly): `node server/index.ts`.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { brotliCompressSync, gzipSync, constants as zlib } from 'node:zlib'
import { WebSocketServer } from 'ws'
import { oukBestMove, validOukFen } from './ouk.ts'
import {
  DUMMY_HASH,
  RateLimiter,
  checkPassword,
  clientIp,
  endSession,
  hashPassword,
  identify,
  newGuest,
  newRecoveryCode,
  normalizeCode,
  sessionHashOf,
  startSession,
  type Identity,
} from './auth.ts'
import {
  addReport,
  chatOf,
  closeReport,
  closeReportsAgainst,
  createUser,
  deleteSessionsOf,
  FOLLOW_MAX,
  followerCount,
  gameById,
  leaderboard,
  rankOf,
  ratingHistory,
  setFollow,
  gamesOf,
  hasOpenReport,
  logMod,
  modLogOf,
  openReports,
  purgeSessions,
  recordOf,
  reportById,
  reportsAgainst,
  reportsFiledSince,
  saveProgress,
  setBan,
  setBlock,
  setMark,
  setMute,
  setNotice,
  setPassword,
  setRecovery,
  setRole,
  userById,
  userByName,
  type ReportRow,
  type UserRow,
} from './db.ts'
import { Hub, userInfo } from './hub.ts'
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_RE,
  LEADERBOARD_MAX_RD,
  LEADERBOARD_SIZE,
  REPORT_NOTE_MAX,
  ARENA_LENGTHS,
  ARENA_NAME_MAX,
  ONLINE_TIME_CONTROLS,
  SPEEDS,
  REPORT_REASONS,
  REPORTS_PER_DAY,
  type EndReason,
  type GameSummary,
  type Leaderboard,
  type ModActionId,
  type ModReport,
  type ModUserView,
  type Profile,
  type WithRecoveryCode,
} from '../src/online/protocol.ts'

const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.HOST ?? '0.0.0.0'
const DIST = resolve(process.env.DIST_DIR ?? 'dist')
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const PASSWORD_RULE = `Passwords are ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`
const passwordOk = (p: string) => p.length >= PASSWORD_MIN && p.length <= PASSWORD_MAX
const RESERVED = /^(guest|admin|administrator|mod|moderator|system|oukplay|anonymous|stockfish|support|root)/i

const hub = new Hub()

// The first admins come from the environment: ADMIN_USERS=name1,name2 (they must have signed up).
for (const name of (process.env.ADMIN_USERS ?? '').split(',').map((n) => n.trim()).filter(Boolean)) {
  const user = userByName(name)
  if (!user) console.log(`ADMIN_USERS: no account called ${name} yet`)
  else if (user.role !== 'admin') {
    setRole(user.id, 'admin')
    console.log(`ADMIN_USERS: ${user.username} is now an admin`)
  }
}
// Sign-in, sign-up and recovery attempts per address. AUTH_BURST raises it for the test script only.
const authLimit = new RateLimiter(Number(process.env.AUTH_BURST ?? 10), 10 / 60)
// The Ouk computer opponent: one move per request, a burst for fast games, then about two a second.
const oukLimit = new RateLimiter(30, 2)
const connectLimit = new RateLimiter(30, 0.5)

/* ----------------------------------------------------------------- helpers */

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
}

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

/** Same-origin requests only (or the configured origins): blocks cross-site form posts and sockets. */
function originOk(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  if (!origin) return true
  if (ALLOWED_ORIGINS.includes(origin)) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

async function body(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return null
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > 10_000) return null
    chunks.push(chunk as Buffer)
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString())
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** The signed-in account making this request, or null for guests and strangers. */
function accountOf(req: IncomingMessage): UserRow | null {
  const who = identify(req)
  return who && !who.guest ? userById(who.id) : null
}

const isMod = (u: UserRow | null): u is UserRow => !!u && (u.role === 'mod' || u.role === 'admin')
const GAME_ID_RE = /^[A-Za-z0-9]{1,16}$/
/** Free text from a form: no control characters except line breaks, trimmed and capped. */
const cleanText = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, max)

function summariesOf(userId: string, limit: number): GameSummary[] {
  return gamesOf(userId, limit).map((g) => {
    const side = g.whiteId === userId ? 'w' : 'b'
    return {
      id: g.id,
      white: g.whiteName,
      black: g.blackName,
      whiteRating: g.whiteRating,
      blackRating: g.blackRating,
      tc: g.tc,
      rated: g.rated,
      variant: g.variant === 'ouk' ? 'ouk' : undefined,
      winner: g.winner,
      reason: (g.reason ?? 'aborted') as EndReason,
      plies: g.moves.length,
      endedAt: g.endedAt ?? g.startedAt,
      side,
      diff: side === 'w' ? g.whiteDiff : g.blackDiff,
    }
  })
}

const toModReport = (r: ReportRow): ModReport => ({
  id: r.id,
  reporter: r.reporterName,
  target: r.targetName,
  gameId: r.gameId,
  reason: r.reason,
  note: r.note,
  status: r.status,
  createdAt: r.createdAt,
  handledBy: r.handledBy,
  handledAt: r.handledAt,
  outcome: r.outcome,
})

function modView(user: UserRow): ModUserView {
  const reports = reportsAgainst(user.id)
  const chats: ModUserView['chats'] = {}
  for (const r of reports) {
    if (r.gameId && !chats[r.gameId]) chats[r.gameId] = chatOf(r.gameId, 200).map((c) => ({ from: c.name, text: c.text, at: c.at }))
  }
  return {
    name: user.username,
    createdAt: user.createdAt,
    role: user.role,
    mark: user.mark,
    mutedUntil: user.mutedUntil && user.mutedUntil > Date.now() ? user.mutedUntil : null,
    bannedAt: user.bannedAt,
    banReason: user.banReason,
    ratings: userInfo({ id: user.id, name: user.username, guest: false }).ratings!,
    record: recordOf(user.id),
    games: summariesOf(user.id, 20),
    reports: reports.map(toModReport),
    chats,
    log: modLogOf(user.id).map((l) => ({ mod: l.modName, action: l.action, note: l.note, at: l.at })),
  }
}

const MOD_ACTIONS: ModActionId[] = ['dismiss', 'warn', 'mute-24h', 'mute-7d', 'unmute', 'mark-engine', 'mark-boost', 'unmark', 'ban', 'unban', 'make-mod', 'make-user']
/** Actions that settle every open report against the player. */
const SETTLES: ModActionId[] = ['warn', 'mute-24h', 'mute-7d', 'mark-engine', 'mark-boost', 'ban']

/** Carry out a moderator's action. Returns an error message, or null. */
function modAction(mod: UserRow, target: UserRow, action: ModActionId, note: string, reportId: number | null): string | null {
  if (!MOD_ACTIONS.includes(action)) return 'Unknown action.'
  if (target.id === mod.id) return 'You cannot act on your own account.'
  const roleAction = action === 'make-mod' || action === 'make-user'
  if (roleAction && mod.role !== 'admin') return 'Only an admin can change roles.'
  if (target.role === 'admin' || (target.role === 'mod' && mod.role !== 'admin')) return 'Only an admin can act on a moderator, and nobody on an admin.'
  const report = reportId ? reportById(reportId) : null
  if (reportId && (!report || report.targetId !== target.id)) return 'That report is not about this player.'
  const now = Date.now()
  switch (action) {
    case 'dismiss':
      if (!report) return 'Pick the report to dismiss.'
      closeReport(report.id, mod.id, 'dismissed')
      break
    case 'warn':
      setNotice(target.id, note || 'A moderator has warned you about your behaviour. Please keep games and chat fair and friendly.')
      break
    case 'mute-24h':
    case 'mute-7d':
      setMute(target.id, now + (action === 'mute-24h' ? 24 : 7 * 24) * 3600_000)
      break
    case 'unmute':
      setMute(target.id, null)
      break
    case 'mark-engine':
    case 'mark-boost':
      setMark(target.id, action === 'mark-engine' ? 'engine' : 'boost')
      hub.setMarked(target.id, true)
      break
    case 'unmark':
      setMark(target.id, null)
      hub.setMarked(target.id, false)
      break
    case 'ban':
      setBan(target.id, note || 'Closed by a moderator')
      deleteSessionsOf(target.id)
      hub.closeAccount(target.id)
      break
    case 'unban':
      setBan(target.id, null)
      break
    case 'make-mod':
    case 'make-user':
      setRole(target.id, action === 'make-mod' ? 'mod' : 'user')
      break
  }
  logMod(mod.id, target.id, action, note)
  if (SETTLES.includes(action)) closeReportsAgainst(target.id, mod.id, action)
  else if (report && action !== 'dismiss') closeReport(report.id, mod.id, action)
  if (action !== 'ban') hub.refreshUser(target.id)
  return null
}

/* --------------------------------------------------------------------- api */

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  const method = req.method ?? 'GET'
  if (method !== 'GET' && !originOk(req)) return json(res, 403, { error: 'Cross-site request refused.' })

  if (path === '/api/me' && method === 'GET') {
    const who = identify(req)
    if (who) return json(res, 200, userInfo(who))
    const guest = newGuest()
    return json(res, 200, userInfo(guest.identity), { 'Set-Cookie': guest.setCookie })
  }

  if ((path === '/api/register' || path === '/api/login') && method === 'POST') {
    if (!authLimit.take(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Wait a minute and try again.' })
    const b = await body(req)
    const username = typeof b?.username === 'string' ? b.username.trim() : ''
    const password = typeof b?.password === 'string' ? b.password : ''
    if (path === '/api/register') {
      if (!USERNAME_RE.test(username)) return json(res, 400, { error: 'Usernames are 3 to 20 letters, digits, - or _, starting with a letter or digit.' })
      if (RESERVED.test(username)) return json(res, 400, { error: 'That username is reserved. Pick another.' })
      if (!passwordOk(password)) return json(res, 400, { error: PASSWORD_RULE })
      const user = createUser(username, await hashPassword(password))
      if (!user) return json(res, 409, { error: 'That username is taken.' })
      const recoveryCode = newRecoveryCode()
      setRecovery(user.id, await hashPassword(normalizeCode(recoveryCode)))
      const who: Identity = { id: user.id, name: user.username, guest: false }
      const out: WithRecoveryCode = { user: userInfo(who), recoveryCode }
      return json(res, 201, out, { 'Set-Cookie': startSession(user.id) })
    }
    const user = username && password.length <= PASSWORD_MAX ? userByName(username) : null
    const ok = await checkPassword(password, user?.pass ?? DUMMY_HASH)
    if (!user || !ok) return json(res, 401, { error: 'Wrong username or password.' })
    if (user.bannedAt) return json(res, 403, { error: 'This account has been closed by a moderator.' })
    return json(res, 200, userInfo({ id: user.id, name: user.username, guest: false }), { 'Set-Cookie': startSession(user.id) })
  }

  // Forgotten password: username + recovery code + a new password. Signs out everywhere, issues a new code.
  if (path === '/api/recover' && method === 'POST') {
    if (!authLimit.take(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Wait a minute and try again.' })
    const b = await body(req)
    const username = typeof b?.username === 'string' ? b.username.trim() : ''
    const code = typeof b?.code === 'string' ? normalizeCode(b.code) : ''
    const password = typeof b?.password === 'string' ? b.password : ''
    if (!passwordOk(password)) return json(res, 400, { error: PASSWORD_RULE })
    const user = username ? userByName(username) : null
    const ok = await checkPassword(code, user?.recoveryHash ?? DUMMY_HASH)
    if (!user || !user.recoveryHash || !ok) return json(res, 401, { error: 'That username and recovery code do not match.' })
    if (user.bannedAt) return json(res, 403, { error: 'This account has been closed by a moderator.' })
    setPassword(user.id, await hashPassword(password))
    const recoveryCode = newRecoveryCode()
    setRecovery(user.id, await hashPassword(normalizeCode(recoveryCode)))
    deleteSessionsOf(user.id)
    hub.kickUser(user.id)
    const out: WithRecoveryCode = { user: userInfo({ id: user.id, name: user.username, guest: false }), recoveryCode }
    return json(res, 200, out, { 'Set-Cookie': startSession(user.id) })
  }

  // Signed in: change the password (other sessions end), or make a new recovery code. Both need the current password.
  if ((path === '/api/password' || path === '/api/recovery-code') && method === 'POST') {
    if (!authLimit.take(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Wait a minute and try again.' })
    const who = identify(req)
    const user = who && !who.guest ? userById(who.id) : null
    if (!user) return json(res, 401, { error: 'Sign in first.' })
    const b = await body(req)
    const current = typeof b?.current === 'string' ? b.current : ''
    if (current.length > PASSWORD_MAX || !(await checkPassword(current, user.pass))) return json(res, 401, { error: 'Your current password is not right.' })
    if (path === '/api/password') {
      const next = typeof b?.password === 'string' ? b.password : ''
      if (!passwordOk(next)) return json(res, 400, { error: PASSWORD_RULE })
      setPassword(user.id, await hashPassword(next))
      const keep = sessionHashOf(req)
      deleteSessionsOf(user.id, keep)
      hub.kickUser(user.id, keep)
      return json(res, 200, { ok: true })
    }
    const recoveryCode = newRecoveryCode()
    setRecovery(user.id, await hashPassword(normalizeCode(recoveryCode)))
    return json(res, 200, { recoveryCode })
  }

  if (path === '/api/logout' && method === 'POST') {
    return json(res, 200, { ok: true }, { 'Set-Cookie': endSession(req) })
  }

  const profile = /^\/api\/users\/([A-Za-z0-9_-]{1,20})$/.exec(path)
  if (profile && method === 'GET') {
    const user = userByName(profile[1])
    if (!user) return json(res, 404, { error: 'No player by that name.' })
    const info = userInfo({ id: user.id, name: user.username, guest: false })
    const viewer = identify(req)
    const body: Profile = {
      name: user.username,
      createdAt: user.createdAt,
      ratings: info.ratings!,
      record: recordOf(user.id),
      games: user.bannedAt ? [] : summariesOf(user.id, 50),
      online: hub.isOnline(user.id),
      playing: hub.liveByUser.get(user.id) ?? null,
      marked: !!user.mark,
      closed: !!user.bannedAt,
      blocked: viewer && !viewer.guest ? !!hub.blocks.get(viewer.id)?.has(user.id) : undefined,
      following: viewer && !viewer.guest ? hub.isFollowing(viewer.id, user.id) : undefined,
      followers: followerCount(user.id),
      history: user.mark || user.bannedAt ? undefined : Object.fromEntries(SPEEDS.map((sp) => [sp, ratingHistory(user.id, sp, 200)])),
    }
    return json(res, 200, body)
  }

  if (path === '/api/follow' && method === 'POST') {
    const me = accountOf(req)
    if (!me) return json(res, 401, { error: 'Sign in to follow players.' })
    const b = await body(req)
    const target = typeof b?.name === 'string' ? userByName(b.name) : null
    if (!target || target.bannedAt) return json(res, 404, { error: 'No player by that name.' })
    if (target.id === me.id) return json(res, 400, { error: 'You cannot follow yourself.' })
    const on = b?.on !== false
    if (on && !hub.isFollowing(me.id, target.id) && (hub.follows.get(me.id)?.size ?? 0) >= FOLLOW_MAX)
      return json(res, 400, { error: `You can follow up to ${FOLLOW_MAX} players.` })
    setFollow(me.id, target.id, on)
    hub.setFollowing(me.id, target.id, target.username, on)
    return json(res, 200, { following: on, followers: followerCount(target.id) })
  }

  if (path === '/api/following' && method === 'GET') {
    const me = accountOf(req)
    return json(res, 200, me ? hub.followingOf(me.id) : [])
  }

  // Ouk Chatrang against the computer: Fairy-Stockfish runs here, because its browser build needs cross-origin isolation.
  if (path === '/api/ouk/move' && method === 'POST') {
    if (!oukLimit.take(clientIp(req))) return json(res, 429, { error: 'Too many moves asked for. Wait a moment.' })
    const b = await body(req)
    const fen = typeof b?.fen === 'string' ? b.fen : ''
    if (!validOukFen(fen)) return json(res, 400, { error: 'That is not an Ouk Chatrang position.' })
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
    const search = oukBestMove(fen, { skill: num(b?.skill) ?? 20, depth: num(b?.depth), movetime: num(b?.movetime) })
    if (!search) return json(res, 503, { error: 'The computer is busy. Try again in a moment.' })
    const move = await search
    if (!move) return json(res, 503, { error: 'The computer could not answer.' })
    return json(res, 200, { move })
  }

  if (path === '/api/leaderboard' && method === 'GET') {
    const speed = SPEEDS.find((sp) => sp === new URL(req.url ?? '/', 'http://x').searchParams.get('speed')) ?? 'blitz'
    const rows = leaderboard(speed, LEADERBOARD_MAX_RD, LEADERBOARD_SIZE)
    const me = accountOf(req)
    let you: Leaderboard['you'] = null
    const mine = me?.ratings[speed]
    if (me && mine && mine.rd < LEADERBOARD_MAX_RD && !me.mark) you = { rank: rankOf(speed, mine.rating, LEADERBOARD_MAX_RD), rating: Math.round(mine.rating) }
    const out: Leaderboard = {
      speed,
      players: rows.map((r, i) => ({ rank: i + 1, name: r.username, rating: Math.round(r.rating), games: r.games, online: hub.isOnline(r.id) })),
      you,
    }
    return json(res, 200, out)
  }

  // Arena tournaments: anyone can list them; moderators create and cancel them.
  if (path === '/api/tournaments' && method === 'GET') return json(res, 200, hub.arenas.list())
  if (path === '/api/tournaments' && method === 'POST') {
    const me = accountOf(req)
    if (!isMod(me)) return json(res, 403, { error: 'Moderators only.' })
    const b = await body(req)
    const name = cleanText(b?.name, ARENA_NAME_MAX)
    if (name.length < 3) return json(res, 400, { error: 'Give the arena a name of at least 3 letters.' })
    const tc = ONLINE_TIME_CONTROLS.find((t) => t.id === b?.tc)
    if (!tc) return json(res, 400, { error: 'Pick a time control.' })
    const minutes = Number(b?.minutes)
    if (!ARENA_LENGTHS.includes(minutes)) return json(res, 400, { error: 'Pick a length.' })
    const now = Date.now()
    const asked = Number(b?.startsAt)
    if (!Number.isFinite(asked) || asked > now + 30 * 24 * 3600_000) return json(res, 400, { error: 'Start it within the next 30 days.' })
    // A start time a moment in the past means "now".
    const startsAt = Math.max(now, Math.round(asked))
    const id = hub.arenas.create(me!.id, name, tc.id, b?.rated !== false, startsAt, minutes)
    return json(res, 201, { id })
  }
  const cancelArena = /^\/api\/tournaments\/([A-Za-z0-9]{1,16})\/cancel$/.exec(path)
  if (cancelArena && method === 'POST') {
    if (!isMod(accountOf(req))) return json(res, 403, { error: 'Moderators only.' })
    const problem = hub.arenas.cancel(cancelArena[1])
    return problem ? json(res, 400, { error: problem }) : json(res, 200, { ok: true })
  }

  // Block or unblock a player: no pairing, no challenges, no chat between you.
  if (path === '/api/block' && method === 'POST') {
    const me = accountOf(req)
    if (!me) return json(res, 401, { error: 'Sign in to block players.' })
    const b = await body(req)
    const target = typeof b?.name === 'string' ? userByName(b.name) : null
    if (!target) return json(res, 404, { error: 'No player by that name.' })
    if (target.id === me.id) return json(res, 400, { error: 'You cannot block yourself.' })
    const on = b?.on !== false
    setBlock(me.id, target.id, on)
    hub.setBlocked(me.id, target.id, on)
    return json(res, 200, { blocked: on })
  }

  if (path === '/api/report' && method === 'POST') {
    const me = accountOf(req)
    if (!me) return json(res, 401, { error: 'Sign in to report a player.' })
    const b = await body(req)
    const target = typeof b?.name === 'string' ? userByName(b.name) : null
    if (!target) return json(res, 404, { error: 'No player by that name.' })
    if (target.id === me.id) return json(res, 400, { error: 'You cannot report yourself.' })
    const reason = REPORT_REASONS.find((r) => r.id === b?.reason)?.id
    if (!reason) return json(res, 400, { error: 'Pick a reason.' })
    const note = cleanText(b?.note, REPORT_NOTE_MAX)
    if (reason === 'other' && !note) return json(res, 400, { error: 'Say what happened.' })
    let gameId: string | null = null
    if (b?.gameId !== undefined && b?.gameId !== null) {
      const g = typeof b.gameId === 'string' && GAME_ID_RE.test(b.gameId) ? gameById(b.gameId) : null
      if (!g || (g.whiteId !== target.id && g.blackId !== target.id)) return json(res, 400, { error: 'That game is not one of theirs.' })
      gameId = g.id
    }
    if (hasOpenReport(me.id, target.id)) return json(res, 409, { error: 'You have already reported this player. A moderator will look at it.' })
    if (reportsFiledSince(me.id, Date.now() - 24 * 3600_000) >= REPORTS_PER_DAY)
      return json(res, 429, { error: `You can file ${REPORTS_PER_DAY} reports a day. Try again tomorrow.` })
    addReport(me.id, target.id, gameId, reason, note)
    return json(res, 201, { ok: true })
  }

  // A moderator's warning, read and dismissed by the player.
  if (path === '/api/notice' && method === 'POST') {
    const me = accountOf(req)
    if (!me) return json(res, 401, { error: 'Sign in first.' })
    setNotice(me.id, null)
    return json(res, 200, userInfo({ id: me.id, name: me.username, guest: false }))
  }

  if (path.startsWith('/api/mod/')) {
    const mod = accountOf(req)
    if (!isMod(mod)) return json(res, 403, { error: 'Moderators only.' })
    if (path === '/api/mod/reports' && method === 'GET') return json(res, 200, openReports().map(toModReport))
    const look = /^\/api\/mod\/user\/([A-Za-z0-9_-]{1,20})$/.exec(path)
    if (look && method === 'GET') {
      const user = userByName(look[1])
      return user ? json(res, 200, modView(user)) : json(res, 404, { error: 'No player by that name.' })
    }
    if (path === '/api/mod/action' && method === 'POST') {
      const b = await body(req)
      const target = typeof b?.name === 'string' ? userByName(b.name) : null
      if (!target) return json(res, 404, { error: 'No player by that name.' })
      const reportId = typeof b?.reportId === 'number' && Number.isInteger(b.reportId) ? b.reportId : null
      const problem = modAction(mod, target, String(b?.action) as ModActionId, cleanText(b?.note, REPORT_NOTE_MAX), reportId)
      if (problem) return json(res, 400, { error: problem })
      return json(res, 200, modView(userById(target.id)!))
    }
  }

  return json(res, 404, { error: 'Not found.' })
}

/* ------------------------------------------------------------------ static */

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
}
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.wasm', '.txt', '.webmanifest'])
const cache = new Map<string, { raw: Buffer; br?: Buffer; gz?: Buffer; mtime: number }>()

async function serveStatic(req: IncomingMessage, res: ServerResponse, path: string) {
  let rel = normalize(decodeURIComponent(path)).replace(/^([/\\])+/, '')
  let file = join(DIST, rel)
  if (!file.startsWith(DIST + sep) && file !== DIST) return json(res, 400, { error: 'Bad path.' })
  let info = await stat(file).catch(() => null)
  if (!info || info.isDirectory()) {
    // The app's own routes all render index.html; a missing asset is a real 404.
    if (extname(rel)) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' })
      return res.end('Not found')
    }
    rel = 'index.html'
    file = join(DIST, rel)
    info = await stat(file).catch(() => null)
    if (!info) {
      res.writeHead(503, { 'Content-Type': 'text/plain' })
      return res.end('The site is not built yet: run npm run build.')
    }
  }
  const ext = extname(file)
  let entry = cache.get(file)
  if (!entry || entry.mtime !== info.mtimeMs) {
    entry = { raw: await readFile(file), mtime: info.mtimeMs }
    if (COMPRESSIBLE.has(ext) && entry.raw.length > 1024) {
      entry.br = brotliCompressSync(entry.raw, { params: { [zlib.BROTLI_PARAM_QUALITY]: 9 } })
      entry.gz = gzipSync(entry.raw, { level: 9 })
    }
    cache.set(file, entry)
  }
  const accept = String(req.headers['accept-encoding'] ?? '')
  const headers: Record<string, string> = {
    ...SECURITY_HEADERS,
    'Content-Type': TYPES[ext] ?? 'application/octet-stream',
    // Vite fingerprints everything under assets/; the rest must be revalidated.
    'Cache-Control': rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    Vary: 'Accept-Encoding',
  }
  let out = entry.raw
  if (entry.br && /\bbr\b/.test(accept)) {
    out = entry.br
    headers['Content-Encoding'] = 'br'
  } else if (entry.gz && /\bgzip\b/.test(accept)) {
    out = entry.gz
    headers['Content-Encoding'] = 'gzip'
  }
  headers['Content-Length'] = String(out.length)
  res.writeHead(200, headers)
  res.end(req.method === 'HEAD' ? undefined : out)
}

/* ------------------------------------------------------------------ server */

const server = createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0]
  try {
    if (path === '/healthz') return json(res, 200, { ok: true, games: hub.liveByUser.size / 2, online: hub.conns.size })
    if (path.startsWith('/api/')) return await api(req, res, path)
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed.' })
    return await serveStatic(req, res, path)
  } catch (e) {
    console.error(req.method, path, e)
    if (!res.headersSent) json(res, 500, { error: 'Server error.' })
    else res.end()
  }
})

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })

server.on('upgrade', (req, socket, head) => {
  const reject = (code: number, text: string) => {
    socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`)
    socket.destroy()
  }
  if ((req.url ?? '').split('?')[0] !== '/ws') return reject(404, 'Not Found')
  if (!originOk(req)) return reject(403, 'Forbidden')
  const ip = clientIp(req)
  if (!connectLimit.take(ip)) return reject(429, 'Too Many Requests')
  const who = identify(req)
  if (!who) return reject(401, 'Unauthorized')
  wss.handleUpgrade(req, socket, head, (ws) => hub.connect(ws, who, ip))
})

setInterval(() => hub.heartbeat(), 30_000).unref()
setInterval(() => purgeSessions(), 6 * 3600_000).unref()

server.listen(PORT, HOST, () => console.log(`Oukplay on http://localhost:${PORT} (serving ${DIST})`))

/** On a deploy: save every live game's clocks, tell clients to reconnect, and stop. */
function shutdown(signal: string) {
  console.log(`${signal}: saving live games and closing`)
  for (const room of hub.rooms.values()) {
    if (room.status !== 'live') continue
    const c = room.currentClocks()
    saveProgress(room.id, room.moves, room.times, c.w, c.b)
  }
  for (const c of hub.conns) c.ws.close(1012, 'Server restarting')
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 3000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
