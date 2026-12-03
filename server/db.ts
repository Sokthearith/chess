import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { DEFAULT_GLICKO, type Glicko } from './glicko.ts'
import { SPEEDS, type Speed } from '../src/online/protocol.ts'

/**
 * SQLite through Node's built-in driver (no native module to compile).
 * One file under DATA_DIR; mount that directory on a volume in production.
 */
export const DATA_DIR = resolve(process.env.DATA_DIR ?? 'data')
mkdirSync(DATA_DIR, { recursive: true })

const db = new DatabaseSync(join(DATA_DIR, 'oukplay.db'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`)

/* -------------------------------------------------------------- migrations */

/**
 * The schema, one step per entry. Never edit a step that has shipped: add a
 * new one. `meta.schema_version` records how many have run. Before running
 * any on a database that already has data, a copy goes to DATA_DIR/backups.
 */
const MIGRATIONS: string[] = [
  // 1: the first online release.
  `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pass TEXT NOT NULL,
    ratings TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    white_id TEXT NOT NULL,
    white_name TEXT NOT NULL,
    white_guest INTEGER NOT NULL,
    white_rating INTEGER,
    black_id TEXT NOT NULL,
    black_name TEXT NOT NULL,
    black_guest INTEGER NOT NULL,
    black_rating INTEGER,
    tc TEXT NOT NULL,
    rated INTEGER NOT NULL,
    status TEXT NOT NULL,
    moves TEXT NOT NULL DEFAULT '',
    clock_w INTEGER NOT NULL,
    clock_b INTEGER NOT NULL,
    winner TEXT,
    reason TEXT,
    white_diff INTEGER,
    black_diff INTEGER,
    started_at INTEGER NOT NULL,
    ended_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS games_white ON games(white_id, started_at DESC);
  CREATE INDEX IF NOT EXISTS games_black ON games(black_id, started_at DESC);
  CREATE INDEX IF NOT EXISTS games_status ON games(status);
`,
  // 2: clock after every move, rating history, saved chat, roles for moderation.
  `
  ALTER TABLE games ADD COLUMN clocks TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
  CREATE TABLE rating_history (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    speed TEXT NOT NULL,
    rating INTEGER NOT NULL,
    rd INTEGER NOT NULL,
    game_id TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE INDEX rating_history_user ON rating_history(user_id, speed, at);
  CREATE TABLE chat_lines (
    game_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    side TEXT NOT NULL,
    text TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE INDEX chat_lines_game ON chat_lines(game_id, at);
  `,
  // 3: recovery codes (there is no email, so this is how a forgotten password is reset).
  `
  ALTER TABLE users ADD COLUMN recovery_hash TEXT;
  `,
  // 4: blocks, reports and moderation.
  `
  CREATE TABLE blocks (
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at INTEGER NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
  );
  CREATE TABLE reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    game_id TEXT,
    reason TEXT NOT NULL CHECK (reason IN ('cheating', 'abuse', 'sandbagging', 'other')),
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at INTEGER NOT NULL,
    handled_by TEXT,
    handled_at INTEGER,
    outcome TEXT
  );
  CREATE INDEX reports_status ON reports(status, created_at);
  CREATE INDEX reports_target ON reports(target_id, created_at);
  CREATE INDEX reports_reporter ON reports(reporter_id, created_at);
  CREATE TABLE mod_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mod_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    action TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    at INTEGER NOT NULL
  );
  CREATE INDEX mod_log_target ON mod_log(target_id, at);
  ALTER TABLE users ADD COLUMN muted_until INTEGER;
  ALTER TABLE users ADD COLUMN banned_at INTEGER;
  ALTER TABLE users ADD COLUMN ban_reason TEXT;
  ALTER TABLE users ADD COLUMN mark TEXT;
  ALTER TABLE users ADD COLUMN notice TEXT;
  `,
  // 5: leaderboards (a rating column per speed, read from the ratings JSON) and follows.
  `
  ALTER TABLE users ADD COLUMN bullet_rating REAL GENERATED ALWAYS AS (json_extract(ratings, '$.bullet.rating')) VIRTUAL;
  ALTER TABLE users ADD COLUMN blitz_rating REAL GENERATED ALWAYS AS (json_extract(ratings, '$.blitz.rating')) VIRTUAL;
  ALTER TABLE users ADD COLUMN rapid_rating REAL GENERATED ALWAYS AS (json_extract(ratings, '$.rapid.rating')) VIRTUAL;
  ALTER TABLE users ADD COLUMN classical_rating REAL GENERATED ALWAYS AS (json_extract(ratings, '$.classical.rating')) VIRTUAL;
  CREATE INDEX users_bullet ON users(bullet_rating DESC);
  CREATE INDEX users_blitz ON users(blitz_rating DESC);
  CREATE INDEX users_rapid ON users(rapid_rating DESC);
  CREATE INDEX users_classical ON users(classical_rating DESC);
  CREATE TABLE follows (
    follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at INTEGER NOT NULL,
    PRIMARY KEY (follower_id, followee_id)
  );
  CREATE INDEX follows_followee ON follows(followee_id);
  `,
  // 6: arena tournaments. A player's row keeps their score, streak and the points of each game.
  `
  CREATE TABLE tournaments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    tc TEXT NOT NULL,
    rated INTEGER NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'live', 'finished')),
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX tournaments_status ON tournaments(status, starts_at);
  CREATE TABLE tournament_players (
    tid TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    rating REAL NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    games INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    whites INTEGER NOT NULL DEFAULT 0,
    sheet TEXT NOT NULL DEFAULT '',
    paused INTEGER NOT NULL DEFAULT 0,
    left_at INTEGER,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (tid, user_id)
  );
  CREATE INDEX tournament_players_user ON tournament_players(user_id);
  ALTER TABLE games ADD COLUMN tournament_id TEXT;
  CREATE INDEX games_tournament ON games(tournament_id);
  `,
  // 7: Ouk Chatrang. Games record their variant; the Ouk rating gets a leaderboard column like the chess speeds.
  `
  ALTER TABLE games ADD COLUMN variant TEXT NOT NULL DEFAULT 'chess';
  ALTER TABLE users ADD COLUMN ouk_rating REAL GENERATED ALWAYS AS (json_extract(ratings, '$.ouk.rating')) VIRTUAL;
  CREATE INDEX users_ouk ON users(ouk_rating DESC);
  `,
]

export const SCHEMA_VERSION = MIGRATIONS.length

function migrate() {
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string } | undefined
  // Databases from before migrations existed have the version-1 tables but no number.
  const hasTables = !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'`).get()
  let version = row ? Number(row.value) : hasTables ? 1 : 0
  if (version > MIGRATIONS.length) throw new Error(`The database is schema version ${version}, newer than this server (${MIGRATIONS.length}).`)
  if (version === MIGRATIONS.length) {
    if (!row) setVersion(version)
    return
  }
  if (hasTables) {
    const dir = join(DATA_DIR, 'backups')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `pre-v${version + 1}-${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`)
    console.log(`database backed up to ${file}`)
  }
  while (version < MIGRATIONS.length) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[version])
      version++
      setVersion(version)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    console.log(`database migrated to schema version ${version}`)
  }
}

function setVersion(v: number) {
  db.prepare(`INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(String(v))
}

migrate()

/* -------------------------------------------------------------------- meta */

/** A per-install secret for signing guest cookies, unless SESSION_SECRET is set. */
export function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get('secret') as { value: string } | undefined
  if (row) return row.value
  const value = randomBytes(32).toString('hex')
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('secret', value)
  return value
}

/* ------------------------------------------------------------------- users */

export type Ratings = Record<Speed, Glicko>
export type Role = 'user' | 'mod' | 'admin'
/** A fair-play mark: 'engine' (computer help) or 'boost' (sandbagging or boosting). */
export type Mark = 'engine' | 'boost'

export interface UserRow {
  id: string
  username: string
  pass: string
  ratings: Ratings
  createdAt: number
  /** scrypt hash of the account's recovery code, or null if it never made one. */
  recoveryHash: string | null
  role: Role
  mark: Mark | null
  /** Chat is refused until this time (ms), if set. */
  mutedUntil: number | null
  bannedAt: number | null
  banReason: string | null
  /** A moderator's warning the player has not acknowledged yet. */
  notice: string | null
}

function freshRatings(): Ratings {
  return Object.fromEntries(SPEEDS.map((s) => [s, { ...DEFAULT_GLICKO }])) as Ratings
}

function toUser(row: Record<string, unknown> | undefined): UserRow | null {
  if (!row) return null
  const stored = JSON.parse(String(row.ratings)) as Partial<Ratings>
  return {
    id: String(row.id),
    username: String(row.username),
    pass: String(row.pass),
    ratings: { ...freshRatings(), ...stored },
    createdAt: Number(row.created_at),
    recoveryHash: row.recovery_hash ? String(row.recovery_hash) : null,
    role: row.role === 'admin' || row.role === 'mod' ? row.role : 'user',
    mark: row.mark === 'engine' || row.mark === 'boost' ? row.mark : null,
    mutedUntil: row.muted_until === null || row.muted_until === undefined ? null : Number(row.muted_until),
    bannedAt: row.banned_at === null || row.banned_at === undefined ? null : Number(row.banned_at),
    banReason: row.ban_reason ? String(row.ban_reason) : null,
    notice: row.notice ? String(row.notice) : null,
  }
}

export function createUser(username: string, pass: string): UserRow | null {
  const id = 'u' + randomBytes(8).toString('hex')
  try {
    db.prepare('INSERT INTO users (id, username, pass, ratings, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      username,
      pass,
      JSON.stringify(freshRatings()),
      Date.now(),
    )
  } catch (e) {
    if (String(e).includes('UNIQUE')) return null
    throw e
  }
  return userById(id)
}

export function userById(id: string): UserRow | null {
  return toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined)
}

export function userByName(username: string): UserRow | null {
  return toUser(db.prepare('SELECT * FROM users WHERE username = ?').get(username) as Record<string, unknown> | undefined)
}

export function saveRatings(id: string, ratings: Ratings) {
  db.prepare('UPDATE users SET ratings = ? WHERE id = ?').run(JSON.stringify(ratings), id)
}

export function setPassword(id: string, passHash: string) {
  db.prepare('UPDATE users SET pass = ? WHERE id = ?').run(passHash, id)
}

export function setRecovery(id: string, recoveryHash: string) {
  db.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').run(recoveryHash, id)
}

export function setRole(id: string, role: Role) {
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id)
}

export function setMute(id: string, until: number | null) {
  db.prepare('UPDATE users SET muted_until = ? WHERE id = ?').run(until, id)
}

export function setBan(id: string, reason: string | null) {
  db.prepare('UPDATE users SET banned_at = ?, ban_reason = ? WHERE id = ?').run(reason === null ? null : Date.now(), reason, id)
}

export function setMark(id: string, mark: Mark | null) {
  db.prepare('UPDATE users SET mark = ? WHERE id = ?').run(mark, id)
}

export function setNotice(id: string, notice: string | null) {
  db.prepare('UPDATE users SET notice = ? WHERE id = ?').run(notice, id)
}

/** Everyone with a fair-play mark, for the pairing pools. */
export function markedIds(): string[] {
  return (db.prepare('SELECT id FROM users WHERE mark IS NOT NULL').all() as { id: string }[]).map((r) => r.id)
}

/** One point on a player's rating graph, written after every rated game. */
export function addRatingHistory(userId: string, speed: Speed, g: Glicko, gameId: string) {
  db.prepare('INSERT INTO rating_history (user_id, speed, rating, rd, game_id, at) VALUES (?, ?, ?, ?, ?, ?)').run(
    userId,
    speed,
    Math.round(g.rating),
    Math.round(g.rd),
    gameId,
    Date.now(),
  )
}

/** A player's rating after each rated game in one speed, oldest first (the latest `limit`). */
export function ratingHistory(userId: string, speed: Speed, limit = 1000): { rating: number; at: number }[] {
  const rows = db
    .prepare('SELECT rating, at FROM rating_history WHERE user_id = ? AND speed = ? ORDER BY at DESC, rowid DESC LIMIT ?')
    .all(userId, speed, limit) as { rating: number; at: number }[]
  return rows.reverse()
}

/* ------------------------------------------------------------- leaderboard */

export interface LeaderRow {
  id: string
  username: string
  rating: number
  rd: number
  games: number
}

/** The top established players in one speed: settled rating (rd under `maxRd`), not closed, not marked. */
export function leaderboard(speed: Speed, maxRd: number, limit: number): LeaderRow[] {
  if (!SPEEDS.includes(speed)) return []
  const col = `${speed}_rating`
  const rows = db
    .prepare(
      `SELECT id, username, ${col} AS rating, json_extract(ratings, '$.${speed}.rd') AS rd, json_extract(ratings, '$.${speed}.games') AS games
       FROM users WHERE ${col} IS NOT NULL AND json_extract(ratings, '$.${speed}.rd') < ? AND banned_at IS NULL AND mark IS NULL
       ORDER BY ${col} DESC, username LIMIT ?`,
    )
    .all(maxRd, limit) as Record<string, unknown>[]
  return rows.map((r) => ({ id: String(r.id), username: String(r.username), rating: Number(r.rating), rd: Number(r.rd), games: Number(r.games ?? 0) }))
}

/** Where a rating would rank among the established players (1 = top). */
export function rankOf(speed: Speed, rating: number, maxRd: number): number {
  if (!SPEEDS.includes(speed)) return 0
  const col = `${speed}_rating`
  const r = db
    .prepare(
      `SELECT COUNT(*) AS n FROM users WHERE ${col} > ? AND json_extract(ratings, '$.${speed}.rd') < ? AND banned_at IS NULL AND mark IS NULL`,
    )
    .get(rating, maxRd) as { n: number }
  return r.n + 1
}

/* ----------------------------------------------------------------- follows */

/** Players may follow this many others at most. */
export const FOLLOW_MAX = 500

export function setFollow(followerId: string, followeeId: string, on: boolean) {
  if (on) db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, at) VALUES (?, ?, ?)').run(followerId, followeeId, Date.now())
  else db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(followerId, followeeId)
}

/** Every follow with the followed player's name, for the hub's in-memory map. */
export function allFollows(): { follower: string; followee: string; name: string }[] {
  return db
    .prepare('SELECT f.follower_id AS follower, f.followee_id AS followee, u.username AS name FROM follows f JOIN users u ON u.id = f.followee_id')
    .all() as { follower: string; followee: string; name: string }[]
}

export function followerCount(userId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?').get(userId) as { n: number }).n
}

/* ---------------------------------------------------------------- sessions */

export function createSession(tokenHash: string, userId: string, expiresAt: number) {
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(tokenHash, userId, expiresAt)
}

export function sessionUser(tokenHash: string): string | null {
  const row = db.prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?').get(tokenHash) as
    | { user_id: string; expires_at: number }
    | undefined
  if (!row) return null
  if (row.expires_at < Date.now()) {
    deleteSession(tokenHash)
    return null
  }
  return row.user_id
}

export function deleteSession(tokenHash: string) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
}

/** Sign a user out everywhere, except (optionally) the session making the request. */
export function deleteSessionsOf(userId: string, keepTokenHash?: string) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, keepTokenHash ?? '')
}

export function purgeSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now())
}

/* ------------------------------------------------------------------- games */

export interface GameRow {
  id: string
  whiteId: string
  whiteName: string
  whiteGuest: boolean
  whiteRating: number | null
  blackId: string
  blackName: string
  blackGuest: boolean
  blackRating: number | null
  tc: string
  rated: boolean
  status: 'live' | 'ended'
  moves: string[]
  /** The mover's clock (ms) after each move, one per entry in `moves`. */
  times: number[]
  clockW: number
  clockB: number
  winner: 'w' | 'b' | null
  reason: string | null
  whiteDiff: number | null
  blackDiff: number | null
  startedAt: number
  endedAt: number | null
  /** The arena this game counts for. */
  tournamentId?: string | null
  /** Absent or 'chess' for chess. */
  variant?: string
}

function toGame(r: Record<string, unknown>): GameRow {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return {
    id: String(r.id),
    whiteId: String(r.white_id),
    whiteName: String(r.white_name),
    whiteGuest: Boolean(r.white_guest),
    whiteRating: num(r.white_rating),
    blackId: String(r.black_id),
    blackName: String(r.black_name),
    blackGuest: Boolean(r.black_guest),
    blackRating: num(r.black_rating),
    tc: String(r.tc),
    rated: Boolean(r.rated),
    status: r.status === 'live' ? 'live' : 'ended',
    moves: r.moves ? String(r.moves).split(' ') : [],
    times: r.clocks ? String(r.clocks).split(' ').map((c) => Number(c) * 10) : [],
    clockW: Number(r.clock_w),
    clockB: Number(r.clock_b),
    winner: r.winner === 'w' || r.winner === 'b' ? r.winner : null,
    reason: r.reason ? String(r.reason) : null,
    whiteDiff: num(r.white_diff),
    blackDiff: num(r.black_diff),
    startedAt: Number(r.started_at),
    endedAt: num(r.ended_at),
    tournamentId: r.tournament_id ? String(r.tournament_id) : null,
    variant: r.variant ? String(r.variant) : 'chess',
  }
}

export function insertGame(g: GameRow) {
  db.prepare(
    `INSERT INTO games (id, white_id, white_name, white_guest, white_rating, black_id, black_name, black_guest, black_rating,
      tc, rated, status, moves, clocks, clock_w, clock_b, started_at, tournament_id, variant)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    g.id,
    g.whiteId,
    g.whiteName,
    g.whiteGuest ? 1 : 0,
    g.whiteRating,
    g.blackId,
    g.blackName,
    g.blackGuest ? 1 : 0,
    g.blackRating,
    g.tc,
    g.rated ? 1 : 0,
    g.status,
    g.moves.join(' '),
    centis(g.times),
    Math.round(g.clockW),
    Math.round(g.clockB),
    g.startedAt,
    g.tournamentId ?? null,
    g.variant ?? 'chess',
  )
}

/** Clocks are stored in centiseconds: plenty for a PGN `%clk`, and half the text. */
const centis = (times: number[]) => times.map((t) => Math.max(0, Math.round(t / 10))).join(' ')

export function saveProgress(id: string, moves: string[], times: number[], clockW: number, clockB: number) {
  db.prepare('UPDATE games SET moves = ?, clocks = ?, clock_w = ?, clock_b = ? WHERE id = ?').run(
    moves.join(' '),
    centis(times),
    Math.round(clockW),
    Math.round(clockB),
    id,
  )
}

export function finishGame(
  id: string,
  f: {
    moves: string[]
    times: number[]
    clockW: number
    clockB: number
    winner: 'w' | 'b' | null
    reason: string
    whiteDiff: number | null
    blackDiff: number | null
  },
) {
  db.prepare(
    `UPDATE games SET status = 'ended', moves = ?, clocks = ?, clock_w = ?, clock_b = ?, winner = ?, reason = ?, white_diff = ?, black_diff = ?, ended_at = ?
     WHERE id = ?`,
  ).run(f.moves.join(' '), centis(f.times), Math.round(f.clockW), Math.round(f.clockB), f.winner, f.reason, f.whiteDiff, f.blackDiff, Date.now(), id)
}

/** An aborted game leaves no record, and no chat. */
export function deleteGame(id: string) {
  db.prepare('DELETE FROM games WHERE id = ?').run(id)
  db.prepare('DELETE FROM chat_lines WHERE game_id = ?').run(id)
}

/* -------------------------------------------------------------------- chat */

export interface StoredChat {
  userId: string
  name: string
  side: 'w' | 'b'
  text: string
  at: number
}

export function addChat(gameId: string, c: StoredChat) {
  db.prepare('INSERT INTO chat_lines (game_id, user_id, name, side, text, at) VALUES (?, ?, ?, ?, ?, ?)').run(gameId, c.userId, c.name, c.side, c.text, c.at)
}

export function chatOf(gameId: string, limit: number): StoredChat[] {
  const rows = db
    .prepare('SELECT user_id, name, side, text, at FROM chat_lines WHERE game_id = ? ORDER BY at DESC, rowid DESC LIMIT ?')
    .all(gameId, limit) as { user_id: string; name: string; side: string; text: string; at: number }[]
  return rows.reverse().map((r) => ({ userId: r.user_id, name: r.name, side: r.side === 'b' ? 'b' : 'w', text: r.text, at: r.at }))
}

/** Chat is kept for a while after a game (for reports), then deleted, unless the game has an open report. */
export const CHAT_RETAIN_MS = 30 * 24 * 3600_000

export function purgeChat(now = Date.now()): number {
  const r = db
    .prepare(
      `DELETE FROM chat_lines WHERE game_id IN (SELECT id FROM games WHERE status = 'ended' AND ended_at < ?)
       AND game_id NOT IN (SELECT game_id FROM reports WHERE status = 'open' AND game_id IS NOT NULL)`,
    )
    .run(now - CHAT_RETAIN_MS)
  return Number(r.changes)
}

/* -------------------------------------------------------------- moderation */

export function setBlock(blockerId: string, blockedId: string, on: boolean) {
  if (on) db.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, at) VALUES (?, ?, ?)').run(blockerId, blockedId, Date.now())
  else db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(blockerId, blockedId)
}

/** Every block, for the hub's in-memory set. */
export function allBlocks(): { blocker: string; blocked: string }[] {
  return db.prepare('SELECT blocker_id AS blocker, blocked_id AS blocked FROM blocks').all() as { blocker: string; blocked: string }[]
}

export type ReportReason = 'cheating' | 'abuse' | 'sandbagging' | 'other'

export interface ReportRow {
  id: number
  reporterId: string
  reporterName: string
  targetId: string
  targetName: string
  gameId: string | null
  reason: ReportReason
  note: string
  status: 'open' | 'closed'
  createdAt: number
  handledBy: string | null
  handledAt: number | null
  outcome: string | null
}

const REPORT_SELECT = `SELECT r.*, COALESCE(a.username, '?') AS reporter_name, COALESCE(t.username, '?') AS target_name, h.username AS handler_name
  FROM reports r LEFT JOIN users a ON a.id = r.reporter_id LEFT JOIN users t ON t.id = r.target_id LEFT JOIN users h ON h.id = r.handled_by`

function toReport(r: Record<string, unknown>): ReportRow {
  return {
    id: Number(r.id),
    reporterId: String(r.reporter_id),
    reporterName: String(r.reporter_name),
    targetId: String(r.target_id),
    targetName: String(r.target_name),
    gameId: r.game_id ? String(r.game_id) : null,
    reason: String(r.reason) as ReportReason,
    note: String(r.note ?? ''),
    status: r.status === 'closed' ? 'closed' : 'open',
    createdAt: Number(r.created_at),
    handledBy: r.handler_name ? String(r.handler_name) : null,
    handledAt: r.handled_at === null || r.handled_at === undefined ? null : Number(r.handled_at),
    outcome: r.outcome ? String(r.outcome) : null,
  }
}

export function addReport(reporterId: string, targetId: string, gameId: string | null, reason: ReportReason, note: string): number {
  const r = db
    .prepare('INSERT INTO reports (reporter_id, target_id, game_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(reporterId, targetId, gameId, reason, note, Date.now())
  return Number(r.lastInsertRowid)
}

/** How many reports this player filed since `since`. */
export function reportsFiledSince(reporterId: string, since: number): number {
  const r = db.prepare('SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ? AND created_at >= ?').get(reporterId, since) as { n: number }
  return r.n
}

export function hasOpenReport(reporterId: string, targetId: string): boolean {
  return !!db.prepare(`SELECT 1 FROM reports WHERE reporter_id = ? AND target_id = ? AND status = 'open'`).get(reporterId, targetId)
}

export function openReports(limit = 200): ReportRow[] {
  return (db.prepare(`${REPORT_SELECT} WHERE r.status = 'open' ORDER BY r.created_at LIMIT ?`).all(limit) as Record<string, unknown>[]).map(toReport)
}

export function reportById(id: number): ReportRow | null {
  const r = db.prepare(`${REPORT_SELECT} WHERE r.id = ?`).get(id) as Record<string, unknown> | undefined
  return r ? toReport(r) : null
}

export function reportsAgainst(targetId: string, limit = 50): ReportRow[] {
  return (db.prepare(`${REPORT_SELECT} WHERE r.target_id = ? ORDER BY r.created_at DESC LIMIT ?`).all(targetId, limit) as Record<string, unknown>[]).map(
    toReport,
  )
}

export function closeReport(id: number, modId: string, outcome: string) {
  db.prepare(`UPDATE reports SET status = 'closed', handled_by = ?, handled_at = ?, outcome = ? WHERE id = ? AND status = 'open'`).run(
    modId,
    Date.now(),
    outcome,
    id,
  )
}

/** Close every open report against a player (after an action that settles them). */
export function closeReportsAgainst(targetId: string, modId: string, outcome: string) {
  db.prepare(`UPDATE reports SET status = 'closed', handled_by = ?, handled_at = ?, outcome = ? WHERE target_id = ? AND status = 'open'`).run(
    modId,
    Date.now(),
    outcome,
    targetId,
  )
}

export interface ModLogRow {
  modName: string
  action: string
  note: string
  at: number
}

export function logMod(modId: string, targetId: string, action: string, note: string) {
  db.prepare('INSERT INTO mod_log (mod_id, target_id, action, note, at) VALUES (?, ?, ?, ?, ?)').run(modId, targetId, action, note, Date.now())
}

export function modLogOf(targetId: string, limit = 50): ModLogRow[] {
  return (
    db
      .prepare(
        `SELECT COALESCE(u.username, 'system') AS mod_name, l.action, l.note, l.at FROM mod_log l LEFT JOIN users u ON u.id = l.mod_id
         WHERE l.target_id = ? ORDER BY l.at DESC, l.id DESC LIMIT ?`,
      )
      .all(targetId, limit) as { mod_name: string; action: string; note: string; at: number }[]
  ).map((r) => ({ modName: r.mod_name, action: r.action, note: r.note, at: r.at }))
}

export function gameById(id: string): GameRow | null {
  const r = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as Record<string, unknown> | undefined
  return r ? toGame(r) : null
}

export function liveGames(): GameRow[] {
  return (db.prepare(`SELECT * FROM games WHERE status = 'live'`).all() as Record<string, unknown>[]).map(toGame)
}

export function gamesOf(userId: string, limit: number, before?: number): GameRow[] {
  const cutoff = before ?? Number.MAX_SAFE_INTEGER
  return (
    db
      .prepare(
        `SELECT * FROM games WHERE status = 'ended' AND (white_id = ? OR black_id = ?) AND started_at < ?
         ORDER BY started_at DESC LIMIT ?`,
      )
      .all(userId, userId, cutoff, limit) as Record<string, unknown>[]
  ).map(toGame)
}

export function recordOf(userId: string): { win: number; loss: number; draw: number } {
  const r = db
    .prepare(
      `SELECT
        SUM(CASE WHEN (white_id = ?1 AND winner = 'w') OR (black_id = ?1 AND winner = 'b') THEN 1 ELSE 0 END) AS win,
        SUM(CASE WHEN (white_id = ?1 AND winner = 'b') OR (black_id = ?1 AND winner = 'w') THEN 1 ELSE 0 END) AS loss,
        SUM(CASE WHEN winner IS NULL THEN 1 ELSE 0 END) AS draw
       FROM games WHERE status = 'ended' AND (white_id = ?1 OR black_id = ?1)`,
    )
    .get(userId) as { win: number | null; loss: number | null; draw: number | null }
  return { win: r.win ?? 0, loss: r.loss ?? 0, draw: r.draw ?? 0 }
}

/* ------------------------------------------------------------- tournaments */

export interface TournamentRow {
  id: string
  name: string
  tc: string
  rated: boolean
  startsAt: number
  endsAt: number
  status: 'upcoming' | 'live' | 'finished'
  createdBy: string
  createdAt: number
}

export interface EntrantRow {
  userId: string
  name: string
  rating: number
  score: number
  games: number
  streak: number
  whites: number
  /** Points per game, oldest first. */
  sheet: number[]
  paused: boolean
  leftAt: number | null
  joinedAt: number
}

function toTournament(r: Record<string, unknown>): TournamentRow {
  return {
    id: String(r.id),
    name: String(r.name),
    tc: String(r.tc),
    rated: Boolean(r.rated),
    startsAt: Number(r.starts_at),
    endsAt: Number(r.ends_at),
    status: r.status === 'live' ? 'live' : r.status === 'finished' ? 'finished' : 'upcoming',
    createdBy: String(r.created_by),
    createdAt: Number(r.created_at),
  }
}

function toEntrant(r: Record<string, unknown>): EntrantRow {
  return {
    userId: String(r.user_id),
    name: String(r.name),
    rating: Number(r.rating),
    score: Number(r.score),
    games: Number(r.games),
    streak: Number(r.streak),
    whites: Number(r.whites),
    sheet: r.sheet ? String(r.sheet).split(' ').map(Number) : [],
    paused: Boolean(r.paused),
    leftAt: r.left_at === null || r.left_at === undefined ? null : Number(r.left_at),
    joinedAt: Number(r.joined_at),
  }
}

export function insertTournament(t: TournamentRow) {
  db.prepare('INSERT INTO tournaments (id, name, tc, rated, starts_at, ends_at, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    t.id,
    t.name,
    t.tc,
    t.rated ? 1 : 0,
    t.startsAt,
    t.endsAt,
    t.status,
    t.createdBy,
    t.createdAt,
  )
}

export function tournamentById(id: string): TournamentRow | null {
  const r = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as Record<string, unknown> | undefined
  return r ? toTournament(r) : null
}

/** Upcoming and live arenas, and the latest finished ones. */
export function activeTournaments(): TournamentRow[] {
  return (db.prepare(`SELECT * FROM tournaments WHERE status != 'finished' ORDER BY starts_at`).all() as Record<string, unknown>[]).map(toTournament)
}

export function finishedTournaments(limit: number): TournamentRow[] {
  return (db.prepare(`SELECT * FROM tournaments WHERE status = 'finished' ORDER BY ends_at DESC LIMIT ?`).all(limit) as Record<string, unknown>[]).map(toTournament)
}

export function setTournamentStatus(id: string, status: TournamentRow['status']) {
  db.prepare('UPDATE tournaments SET status = ? WHERE id = ?').run(status, id)
}

export function deleteTournament(id: string) {
  db.prepare('DELETE FROM tournaments WHERE id = ?').run(id)
}

export function entrantsOf(tid: string): EntrantRow[] {
  return (db.prepare('SELECT * FROM tournament_players WHERE tid = ?').all(tid) as Record<string, unknown>[]).map(toEntrant)
}

export function countEntrants(tid: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM tournament_players WHERE tid = ?').get(tid) as { n: number }).n
}

/** The top names of a finished arena, best first. */
export function podiumOf(tid: string): string[] {
  return (
    db.prepare('SELECT name FROM tournament_players WHERE tid = ? AND games > 0 ORDER BY score DESC, games ASC, rating DESC LIMIT 3').all(tid) as { name: string }[]
  ).map((r) => r.name)
}

export function saveEntrant(tid: string, e: EntrantRow) {
  db.prepare(
    `INSERT INTO tournament_players (tid, user_id, name, rating, score, games, streak, whites, sheet, paused, left_at, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tid, user_id) DO UPDATE SET score = excluded.score, games = excluded.games, streak = excluded.streak,
       whites = excluded.whites, sheet = excluded.sheet, paused = excluded.paused, left_at = excluded.left_at`,
  ).run(tid, e.userId, e.name, e.rating, e.score, e.games, e.streak, e.whites, e.sheet.join(' '), e.paused ? 1 : 0, e.leftAt, e.joinedAt)
}

export function removeEntrant(tid: string, userId: string) {
  db.prepare('DELETE FROM tournament_players WHERE tid = ? AND user_id = ?').run(tid, userId)
}
