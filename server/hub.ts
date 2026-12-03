import { randomBytes } from 'node:crypto'
import type { WebSocket } from 'ws'
import { Arenas, type ArenaHost } from './arena.ts'
import { RateLimiter, type Identity } from './auth.ts'
import { filterChat } from './chat-filter.ts'
import { allBlocks, allFollows, chatOf, gameById, liveGames, logMod, markedIds, purgeChat, setMute, userById, userByName } from './db.ts'
import { GameRoom, playerInfo, viewOfRow, type Conn, type RoomHost } from './game.ts'
import { PROVISIONAL_RD } from './glicko.ts'
import {
  SPEEDS,
  timeControl,
  variantOf,
  type ClientMessage,
  type FollowEntry,
  type IncomingChallenge,
  type LiveGameSummary,
  type OnlineTimeControl,
  type PlayerInfo,
  type SeekInfo,
  type ServerMessage,
  type UserInfo,
  type Variant,
} from '../src/online/protocol.ts'

interface Seek {
  info: SeekInfo
  identity: Identity
  tc: OnlineTimeControl
}

const ID_CHARS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ID_RE = /^[A-Za-z0-9]{1,16}$/
const ENDED_KEEP_MS = 10 * 60_000
const CHALLENGE_KEEP_MS = 30 * 60_000
/** A challenge sent to one player waits this long for an answer. */
const DIRECT_KEEP_MS = 3 * 60_000
/** How often players in a live game get a lag probe. */
const LAG_PROBE_MS = 3000
/** Replies slower than this are a stall, not lag: ignored. */
const LAG_SAMPLE_MAX = 5000
/** Filtered words: this many in a day earns an automatic mute of AUTO_MUTE_MS. */
const FILTER_HITS_TO_MUTE = 3
const AUTO_MUTE_MS = 24 * 3600_000

function newId(len = 8): string {
  const bytes = randomBytes(len)
  let s = ''
  for (const b of bytes) s += ID_CHARS[b % ID_CHARS.length]
  return s
}

const identityOf = (p: PlayerInfo): Identity => ({ id: p.id, name: p.name, guest: p.guest })

export function userInfo(identity: Identity): UserInfo {
  if (identity.guest) return { id: identity.id, name: identity.name, guest: true, ratings: null }
  const user = userById(identity.id)
  if (!user) return { id: identity.id, name: identity.name, guest: false, ratings: null }
  const ratings = Object.fromEntries(
    SPEEDS.map((s) => {
      const r = user.ratings[s]
      return [s, { rating: Math.round(r.rating), rd: Math.round(r.rd), games: r.games, provisional: r.rd > PROVISIONAL_RD }]
    }),
  ) as UserInfo['ratings']
  return {
    id: user.id,
    name: user.username,
    guest: false,
    ratings,
    recovery: !!user.recoveryHash,
    role: user.role,
    mutedUntil: user.mutedUntil && user.mutedUntil > Date.now() ? user.mutedUntil : null,
    notice: user.notice,
  }
}

const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16) + ' UTC'

export class Hub implements RoomHost, ArenaHost {
  conns = new Set<Conn>()
  rooms = new Map<string, GameRoom>()
  seeks = new Map<string, Seek>()
  /** user id → the live game they are playing. */
  liveByUser = new Map<string, string>()
  chatLimit = new RateLimiter(5, 0.5)
  msgLimit = new RateLimiter(40, 20)
  lobbyTimer: NodeJS.Timeout | null = null
  lagSeq = 0
  lastChatPurge = 0
  /** user id → the users they have blocked. Loaded at boot, kept in step by the API. */
  blocks = new Map<string, Set<string>>()
  /** Users with a fair-play mark: they are paired only with each other. */
  marked = new Set<string>()
  /** Recent filtered-word times per player, for automatic mutes. */
  filterHits = new Map<string, number[]>()
  /** Guests have no account row, so their mutes live here. */
  guestMutes = new Map<string, number>()
  /** follower id → (followed id → their name). Loaded at boot, kept in step by the API. */
  follows = new Map<string, Map<string, string>>()
  arenas: Arenas
  /** Arenas whose standings changed and are waiting to be sent. */
  arenaDirty = new Set<string>()
  arenaTimer: NodeJS.Timeout | null = null

  constructor() {
    this.arenas = new Arenas(this)
    for (const b of allBlocks()) this.setBlocked(b.blocker, b.blocked, true)
    for (const id of markedIds()) this.marked.add(id)
    for (const f of allFollows()) this.setFollowing(f.follower, f.followee, f.name, true)
    for (const row of liveGames()) {
      const room = GameRoom.restore(row, this)
      if (!room) continue
      this.rooms.set(room.id, room)
      this.liveByUser.set(room.white!.id, room.id)
      this.liveByUser.set(room.black!.id, room.id)
      if (row.tournamentId) this.arenas.adopt(room, row.tournamentId)
    }
    if (this.rooms.size) console.log(`restored ${this.rooms.size} live game(s)`)
    setInterval(() => this.matchmake(), 2000).unref()
    setInterval(() => this.sweep(), 60_000).unref()
    setInterval(() => this.probeLag(), LAG_PROBE_MS).unref()
  }

  /* ---------------------------------------------------------- connections */

  connect(ws: WebSocket, identity: Identity, ip: string) {
    const conn: Conn = {
      ws,
      identity,
      ip,
      watching: new Set(),
      lobby: false,
      arena: null,
      alive: true,
      rtt: null,
      lagProbe: null,
      send(msg: ServerMessage) {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
      },
    }
    this.conns.add(conn)
    conn.send({ t: 'hello', user: userInfo(identity) })
    const seek = [...this.seeks.values()].find((s) => s.identity.id === identity.id)
    conn.send({ t: 'seeking', seek: seek?.info ?? null })
    const live = this.liveByUser.get(identity.id)
    if (live) conn.send({ t: 'start', id: live, resume: true })
    for (const room of this.rooms.values()) {
      if (room.status === 'waiting' && room.target?.id === identity.id) conn.send({ t: 'challenge.incoming', challenge: this.incomingOf(room) })
    }

    ws.on('pong', () => (conn.alive = true))
    ws.on('message', (data, isBinary) => {
      if (isBinary) return
      if (!this.msgLimit.take(`${identity.id}:${ip}`)) return
      let msg: ClientMessage
      try {
        msg = JSON.parse(String(data)) as ClientMessage
      } catch {
        return
      }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return
      try {
        this.handle(conn, msg)
      } catch (e) {
        console.error('message failed', msg.t, e)
        conn.send({ t: 'error', message: 'Something went wrong on the server.' })
      }
    })
    ws.on('close', () => this.disconnect(conn))
    this.lobbyChanged()
  }

  disconnect(conn: Conn) {
    this.conns.delete(conn)
    for (const id of [...conn.watching]) this.rooms.get(id)?.leave(conn)
    if (!this.isOnline(conn.identity.id)) {
      this.cancelSeek(conn.identity.id)
      // A challenge sent to someone is withdrawn when its sender leaves.
      for (const room of [...this.rooms.values()]) {
        if (room.status === 'waiting' && room.target && room.creator?.id === conn.identity.id) this.closeChallenge(room)
      }
    }
    this.lobbyChanged()
  }

  /** Drop connections that stopped answering pings. */
  heartbeat() {
    for (const c of this.conns) {
      if (!c.alive) {
        c.ws.terminate()
        continue
      }
      c.alive = false
      c.ws.ping()
    }
  }

  /** Measure the round trip to every tab that is playing a live game. One probe in flight per tab. */
  probeLag() {
    const now = Date.now()
    for (const c of this.conns) {
      let playing = false
      for (const id of c.watching) {
        const room = this.rooms.get(id)
        if (room?.status === 'live' && room.sideOf(c.identity.id)) playing = true
      }
      if (!playing) continue
      // An unanswered probe counts as a slow reply once it is older than the cap.
      if (c.lagProbe && now - c.lagProbe.at < LAG_SAMPLE_MAX) continue
      c.lagProbe = { n: ++this.lagSeq, at: now }
      c.send({ t: 'lag', n: c.lagProbe.n })
    }
  }

  lagReply(conn: Conn, n: number) {
    const probe = conn.lagProbe
    if (!probe || probe.n !== n) return
    conn.lagProbe = null
    const sample = Date.now() - probe.at
    if (sample > LAG_SAMPLE_MAX) return
    conn.rtt = conn.rtt === null ? sample : conn.rtt * 0.75 + sample * 0.25
  }

  /** Close a user's sockets (after a password change or reset), except those on the session to keep. */
  kickUser(userId: string, keepSession?: string) {
    for (const c of this.conns) {
      if (c.identity.id === userId && (!keepSession || c.identity.session !== keepSession)) c.ws.close(4001, 'Signed out')
    }
  }

  isOnline(userId: string): boolean {
    for (const c of this.conns) if (c.identity.id === userId) return true
    return false
  }

  toUser(userId: string, msg: ServerMessage) {
    for (const c of this.conns) if (c.identity.id === userId) c.send(msg)
  }

  /** Send fresh account details to every tab of a user (after a mod action, a mute). */
  refreshUser(userId: string) {
    const user = userById(userId)
    if (user) this.toUser(userId, { t: 'hello', user: userInfo({ id: user.id, name: user.username, guest: false }) })
  }

  /* -------------------------------------------------------- blocks, marks */

  setBlocked(blocker: string, blocked: string, on: boolean) {
    let set = this.blocks.get(blocker)
    if (on) {
      if (!set) this.blocks.set(blocker, (set = new Set()))
      set.add(blocked)
    } else set?.delete(blocked)
    this.lobbyChanged()
  }

  /** A block in either direction keeps two players apart. */
  blockedPair(a: string, b: string): boolean {
    return !!this.blocks.get(a)?.has(b) || !!this.blocks.get(b)?.has(a)
  }

  chatHidden(fromId: string, toId: string): boolean {
    return fromId !== toId && this.blockedPair(fromId, toId)
  }

  isMarked(userId: string): boolean {
    return this.marked.has(userId)
  }

  setMarked(userId: string, on: boolean) {
    if (on) this.marked.add(userId)
    else this.marked.delete(userId)
    this.lobbyChanged()
  }

  setFollowing(follower: string, followee: string, name: string, on: boolean) {
    let map = this.follows.get(follower)
    if (on) {
      if (!map) this.follows.set(follower, (map = new Map()))
      map.set(followee, name)
    } else map?.delete(followee)
    this.lobbyChanged()
  }

  isFollowing(follower: string, followee: string): boolean {
    return !!this.follows.get(follower)?.has(followee)
  }

  /** The people this user follows: online and playing first, then by name. */
  followingOf(userId: string): FollowEntry[] {
    const map = this.follows.get(userId)
    if (!map) return []
    const list: FollowEntry[] = [...map].map(([id, name]) => ({ name, online: this.isOnline(id), playing: this.liveByUser.get(id) ?? null }))
    const weight = (f: FollowEntry) => (f.playing ? 0 : f.online ? 1 : 2)
    return list.sort((a, b) => weight(a) - weight(b) || a.name.localeCompare(b.name))
  }

  /** Whether two players may be paired: no block between them, and the same fair-play pool. */
  canMeet(a: string, b: string): boolean {
    return !this.blockedPair(a, b) && this.isMarked(a) === this.isMarked(b)
  }

  /** A closed account: drop its seek, resign its live game and close its tabs. */
  closeAccount(userId: string) {
    this.cancelSeek(userId)
    const live = this.liveByUser.get(userId)
    const room = live ? this.rooms.get(live) : null
    const side = room?.sideOf(userId)
    if (room && side && room.status === 'live') room.end({ winner: side === 'w' ? 'b' : 'w', reason: room.moves.length < 2 ? 'aborted' : 'resignation' })
    this.kickUser(userId)
  }

  /** Why this person may not chat right now, or null. */
  muteOf(identity: Identity): string | null {
    const until = identity.guest ? this.guestMutes.get(identity.id) : userById(identity.id)?.mutedUntil
    return until && until > Date.now() ? `You are muted until ${clock(until)}.` : null
  }

  /** Mask filtered words; enough of them in a day mutes the writer for a day. */
  filter(identity: Identity, text: string): string {
    const { text: clean, hits } = filterChat(text)
    if (!hits) return clean
    const now = Date.now()
    const recent = (this.filterHits.get(identity.id) ?? []).filter((t) => now - t < 24 * 3600_000)
    for (let i = 0; i < hits; i++) recent.push(now)
    this.filterHits.set(identity.id, recent)
    if (recent.length >= FILTER_HITS_TO_MUTE) {
      this.filterHits.delete(identity.id)
      const until = now + AUTO_MUTE_MS
      if (identity.guest) this.guestMutes.set(identity.id, until)
      else {
        setMute(identity.id, until)
        logMod('system', identity.id, 'mute-24h', 'Automatic: filtered words in chat')
        this.refreshUser(identity.id)
      }
    }
    return clean
  }

  /* ------------------------------------------------------------- dispatch */

  handle(conn: Conn, msg: ClientMessage) {
    const fail = (message: string | null, id?: string) => {
      if (message) conn.send({ t: 'error', message, id })
    }
    const roomFor = (id: unknown): GameRoom | null => (typeof id === 'string' && ID_RE.test(id) ? (this.rooms.get(id) ?? null) : null)

    switch (msg.t) {
      case 'ping':
        return conn.send({ t: 'pong' })
      case 'lag':
        return this.lagReply(conn, Number(msg.n))
      case 'lobby.sub':
        conn.lobby = true
        return conn.send(this.lobbyFor(conn, this.lobbyMessage()))
      case 'lobby.unsub':
        conn.lobby = false
        return
      case 'seek':
        return fail(this.seek(conn.identity, String(msg.tc), Boolean(msg.rated), variantOf(msg.variant)))
      case 'seek.cancel':
        this.cancelSeek(conn.identity.id)
        return
      case 'seek.accept':
        return fail(this.acceptSeek(conn.identity, String(msg.id)))
      case 'challenge':
        return fail(this.challenge(conn, String(msg.tc), Boolean(msg.rated), msg.color, typeof msg.to === 'string' ? msg.to : undefined, variantOf(msg.variant)))
      case 'challenge.decline': {
        const room = roomFor(msg.id)
        if (room && room.status === 'waiting' && room.target?.id === conn.identity.id) this.closeChallenge(room, true)
        return
      }
      case 'challenge.accept': {
        const room = roomFor(msg.id)
        return fail(room ? this.acceptChallenge(conn.identity, room) : 'That challenge has gone.', msg.id)
      }
      case 'challenge.cancel': {
        const room = roomFor(msg.id)
        if (room && room.status === 'waiting' && room.creator?.id === conn.identity.id) this.closeChallenge(room)
        return
      }
      case 'watch': {
        if (typeof msg.id !== 'string' || !ID_RE.test(msg.id)) return conn.send({ t: 'gone', id: String(msg.id) })
        const room = this.rooms.get(msg.id)
        if (room) return room.join(conn)
        const row = gameById(msg.id)
        if (row && row.status === 'ended') {
          conn.send({ t: 'game', game: { ...viewOfRow(row, conn.identity.id), arena: this.arenas.infoOf(row.tournamentId) ?? undefined } })
          const lines = chatOf(row.id, 200)
            .filter((c) => !this.chatHidden(c.userId, conn.identity.id))
            .map((c) => ({ from: c.name, side: c.side, text: c.text, at: c.at }))
          return conn.send({ t: 'chat.history', id: row.id, lines })
        }
        return conn.send({ t: 'gone', id: msg.id })
      }
      case 'unwatch':
        roomFor(msg.id)?.leave(conn)
        return
      case 'move': {
        const room = roomFor(msg.id)
        return fail(room ? room.move(conn, msg.uci, Number(msg.ply)) : 'That game has ended.', msg.id)
      }
      case 'resign':
        return fail(roomFor(msg.id)?.resign(conn) ?? null, msg.id)
      case 'abort':
        return fail(roomFor(msg.id)?.abort(conn) ?? null, msg.id)
      case 'draw':
        return fail(roomFor(msg.id)?.draw(conn, Boolean(msg.accept)) ?? null, msg.id)
      case 'rematch':
        return fail(roomFor(msg.id)?.rematch(conn, Boolean(msg.accept)) ?? 'The rematch window has closed.', msg.id)
      case 'claim':
        return fail(roomFor(msg.id)?.claim(conn) ?? null, msg.id)
      case 'arena.sub': {
        const id = String(msg.id)
        if (!ID_RE.test(id)) return
        const view = this.arenas.view(id, conn.identity.guest ? null : conn.identity.id)
        if (!view) return fail('That arena does not exist.', id)
        conn.arena = id
        return conn.send({ t: 'arena', arena: view })
      }
      case 'arena.unsub':
        if (conn.arena === String(msg.id)) conn.arena = null
        return
      case 'arena.join': {
        const id = String(msg.id)
        const err = this.arenas.join(conn.identity, id)
        if (!err) conn.arena = id
        return fail(err, id)
      }
      case 'arena.pause':
        return fail(this.arenas.pause(conn.identity.id, String(msg.id), Boolean(msg.on)), String(msg.id))
      case 'arena.leave':
        return fail(this.arenas.leave(conn.identity.id, String(msg.id)), String(msg.id))
      case 'chat': {
        const room = roomFor(msg.id)
        if (!room) return
        if (!this.chatLimit.take(conn.identity.id)) return fail('Slow down a little.', msg.id)
        const muted = this.muteOf(conn.identity)
        if (muted) return fail(muted, msg.id)
        if (!room.sideOf(conn.identity.id)) return fail('Only the players can chat in a game.', msg.id)
        return fail(room.say(conn, this.filter(conn.identity, String(msg.text ?? ''))), msg.id)
      }
    }
  }

  /* ---------------------------------------------------------------- seeks */

  busy(identity: Identity): string | null {
    const live = this.liveByUser.get(identity.id)
    return live ? 'Finish your current game first.' : null
  }

  seek(identity: Identity, tcId: string, rated: boolean, variant: Variant = 'chess'): string | null {
    const tc = timeControl(tcId)
    if (!tc) return 'Unknown time control.'
    if (rated && identity.guest) return 'Sign in to play rated games.'
    const busy = this.busy(identity)
    if (busy) return busy
    this.cancelSeek(identity.id, false)
    const info: SeekInfo = { id: newId(), by: playerInfo(identity, tc, variant), tc: tc.id, rated, variant: variant === 'chess' ? undefined : variant, createdAt: Date.now() }
    this.seeks.set(info.id, { info, identity, tc })
    this.toUser(identity.id, { t: 'seeking', seek: info })
    this.matchmake()
    this.lobbyChanged()
    return null
  }

  cancelSeek(userId: string, notify = true) {
    for (const [id, s] of this.seeks) {
      if (s.identity.id !== userId) continue
      this.seeks.delete(id)
      if (notify) this.toUser(userId, { t: 'seeking', seek: null })
      this.lobbyChanged()
    }
  }

  acceptSeek(identity: Identity, id: string): string | null {
    const s = this.seeks.get(id)
    if (!s) return 'That seek has gone: someone else took it.'
    if (s.identity.id === identity.id) return 'That is your own seek.'
    if (s.info.rated && identity.guest) return 'Sign in to play rated games.'
    if (this.blockedPair(s.identity.id, identity.id)) return 'You cannot play this player.'
    if (!this.canMeet(s.identity.id, identity.id)) return 'That seek has gone: someone else took it.'
    const busy = this.busy(identity)
    if (busy) return busy
    this.pair(s, identity)
    return null
  }

  /**
   * Quick pairing: oldest seeks first, same time control and rated flag.
   * Rated seeks only meet within a rating window that widens the longer they wait.
   */
  matchmake() {
    this.arenas.tick()
    const list = [...this.seeks.values()].sort((a, b) => a.info.createdAt - b.info.createdAt)
    const now = Date.now()
    const window = (s: Seek) => Math.min(800, 150 + ((now - s.info.createdAt) / 1000) * 25)
    const used = new Set<string>()
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (used.has(a.info.id)) continue
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (used.has(b.info.id) || a.identity.id === b.identity.id) continue
        if (a.info.tc !== b.info.tc || a.info.rated !== b.info.rated || variantOf(a.info.variant) !== variantOf(b.info.variant)) continue
        if (!this.canMeet(a.identity.id, b.identity.id)) continue
        if (a.info.rated) {
          const gap = Math.abs((a.info.by.rating ?? 1500) - (b.info.by.rating ?? 1500))
          if (gap > Math.max(window(a), window(b))) continue
        }
        used.add(a.info.id)
        used.add(b.info.id)
        this.pair(a, b.identity)
        break
      }
    }
  }

  pair(s: Seek, opponent: Identity) {
    this.cancelSeek(s.identity.id)
    this.cancelSeek(opponent.id)
    const room = new GameRoom(this.freshId(), s.tc, s.info.rated, this, variantOf(s.info.variant))
    this.rooms.set(room.id, room)
    room.start(s.identity, opponent, 'random')
  }

  /* ----------------------------------------------------------- challenges */

  challenge(conn: Conn, tcId: string, rated: boolean, color: unknown, to?: string, variant: Variant = 'chess'): string | null {
    const tc = timeControl(tcId)
    if (!tc) return 'Unknown time control.'
    if (rated && conn.identity.guest) return 'Sign in to play rated games.'
    const busy = this.busy(conn.identity)
    if (busy) return busy
    const choice = color === 'w' || color === 'b' ? color : 'random'
    let target: Identity | null = null
    if (to !== undefined) {
      if (conn.identity.guest) return 'Sign in to challenge a player.'
      const user = userByName(to)
      if (!user || user.bannedAt) return 'No player by that name.'
      if (user.id === conn.identity.id) return 'You cannot challenge yourself.'
      if (this.blockedPair(user.id, conn.identity.id)) return 'You cannot challenge this player.'
      if (!this.isOnline(user.id)) return `${user.username} is not online right now.`
      if (this.liveByUser.has(user.id)) return `${user.username} is playing a game right now.`
      target = { id: user.id, name: user.username, guest: false }
      // One open direct challenge per sender: a new one replaces the last.
      for (const room of [...this.rooms.values()]) {
        if (room.status === 'waiting' && room.target && room.creator?.id === conn.identity.id) this.closeChallenge(room)
      }
    }
    const room = GameRoom.challenge(this.freshId(), tc, rated, conn.identity, choice, this, variant)
    room.target = target
    this.rooms.set(room.id, room)
    conn.send({ t: 'challenge.created', id: room.id })
    if (target) this.toUser(target.id, { t: 'challenge.incoming', challenge: this.incomingOf(room) })
    return null
  }

  /** Forget a room, freeing its rules (an Ouk board lives in wasm memory). */
  dropRoom(id: string) {
    this.rooms.get(id)?.rules.dispose()
    this.rooms.delete(id)
  }

  incomingOf(room: GameRoom): IncomingChallenge {
    return { id: room.id, from: room.creator!, tc: room.tc.id, rated: room.rated, color: room.colorChoice, variant: room.variant === 'chess' ? undefined : room.variant }
  }

  /** End a waiting challenge (cancelled, declined or expired) and clear it from the target's screen. */
  closeChallenge(room: GameRoom, declined = false) {
    if (room.status !== 'waiting') return
    room.status = 'ended'
    room.declined = declined
    room.result = { winner: null, reason: 'aborted' }
    room.broadcast()
    if (room.target) this.toUser(room.target.id, { t: 'challenge.gone', id: room.id })
    // Keep a declined one a moment so the sender's page can say so.
    if (declined) setTimeout(() => this.dropRoom(room.id), 60_000).unref()
    else this.dropRoom(room.id)
  }

  acceptChallenge(identity: Identity, room: GameRoom): string | null {
    if (room.status !== 'waiting' || !room.creator) return 'That challenge has already been taken.'
    if (room.creator.id === identity.id) return 'Send the link to a friend: you cannot accept your own challenge.'
    if (room.target && room.target.id !== identity.id) return `This challenge is for ${room.target.name}.`
    if (room.rated && identity.guest) return 'This challenge is rated: sign in to accept it.'
    const busy = this.busy(identity)
    if (busy) return busy
    const creator = identityOf(room.creator)
    if (this.blockedPair(creator.id, identity.id)) return 'You cannot play this player.'
    if (!this.isOnline(creator.id)) return 'The player who made this challenge has left.'
    if (this.liveByUser.has(creator.id)) return 'The player who made this challenge is in another game.'
    room.start(creator, identity, room.colorChoice)
    return null
  }

  /* --------------------------------------------------------- room events */

  started(room: GameRoom) {
    if (room.target) this.toUser(room.target.id, { t: 'challenge.gone', id: room.id })
    for (const p of [room.white!, room.black!]) {
      this.liveByUser.set(p.id, room.id)
      this.cancelSeek(p.id)
      this.toUser(p.id, { t: 'start', id: room.id })
    }
    this.lobbyChanged()
  }

  ended(room: GameRoom) {
    for (const p of [room.white, room.black]) if (p && this.liveByUser.get(p.id) === room.id) this.liveByUser.delete(p.id)
    if (room.arena) this.arenas.ended(room)
    // Fresh ratings for both players' open tabs.
    if (room.rated) for (const p of [room.white!, room.black!]) this.toUser(p.id, { t: 'hello', user: userInfo(identityOf(p)) })
    if (room.result?.reason === 'aborted') {
      // An aborted game never existed; keep it a moment so the players see why.
      setTimeout(() => this.dropRoom(room.id), 60_000).unref()
    }
    this.lobbyChanged()
  }

  rematch(room: GameRoom): GameRoom | null {
    if (this.liveByUser.has(room.white!.id) || this.liveByUser.has(room.black!.id)) return null
    if (this.blockedPair(room.white!.id, room.black!.id)) return null
    const next = new GameRoom(this.freshId(), room.tc, room.rated, this, room.variant)
    this.rooms.set(next.id, next)
    next.start(identityOf(room.black!), identityOf(room.white!), 'w')
    return next
  }

  /* --------------------------------------------------------------- arenas */

  isPresent(userId: string, tid: string): boolean {
    for (const c of this.conns) {
      if (c.identity.id !== userId) continue
      if (c.arena === tid) return true
      for (const id of c.watching) if (this.rooms.get(id)?.arena?.id === tid) return true
    }
    return false
  }

  liveGameOf(userId: string): string | null {
    return this.liveByUser.get(userId) ?? null
  }

  startArenaGame(arena: { id: string; name: string }, tcId: string, rated: boolean, white: Identity, black: Identity): GameRoom {
    this.cancelSeek(white.id)
    this.cancelSeek(black.id)
    const room = new GameRoom(this.freshId(), timeControl(tcId)!, rated, this)
    room.arena = arena
    this.rooms.set(room.id, room)
    room.start(white, black, 'w')
    return room
  }

  /** Standings go out at most twice a second per arena, each person seeing their own line. */
  arenaChanged(tid: string) {
    this.arenaDirty.add(tid)
    if (this.arenaTimer) return
    this.arenaTimer = setTimeout(() => {
      this.arenaTimer = null
      const ids = [...this.arenaDirty]
      this.arenaDirty.clear()
      for (const id of ids) {
        for (const c of this.conns) {
          if (c.arena !== id) continue
          const view = this.arenas.view(id, c.identity.guest ? null : c.identity.id)
          if (view) c.send({ t: 'arena', arena: view })
          else c.send({ t: 'error', message: 'This arena was cancelled.', id })
        }
      }
    }, 500)
  }

  freshId(): string {
    for (;;) {
      const id = newId()
      if (!this.rooms.has(id) && !gameById(id)) return id
    }
  }

  /** Forget finished games nobody is looking at, and stale challenges. */
  sweep() {
    const now = Date.now()
    if (now - this.lastChatPurge > 3600_000) {
      this.lastChatPurge = now
      const n = purgeChat(now)
      if (n) console.log(`deleted ${n} old chat line(s)`)
    }
    for (const [id, room] of this.rooms) {
      if (room.status === 'ended' && now - room.endedAt > ENDED_KEEP_MS && room.watchers.size === 0) this.dropRoom(id)
      if (room.status === 'waiting' && now - room.createdAt > (room.target ? DIRECT_KEEP_MS : CHALLENGE_KEEP_MS)) this.closeChallenge(room)
    }
  }

  /* ---------------------------------------------------------------- lobby */

  lobbyChanged() {
    if (this.lobbyTimer) return
    this.lobbyTimer = setTimeout(() => {
      this.lobbyTimer = null
      const msg = this.lobbyMessage()
      for (const c of this.conns) if (c.lobby) c.send(this.lobbyFor(c, msg))
    }, 400)
  }

  /** The lobby as one person sees it: seeks from players they cannot meet are left out. */
  lobbyFor(conn: Conn, msg: Extract<ServerMessage, { t: 'lobby' }>): ServerMessage {
    const me = conn.identity.id
    const following = this.follows.get(me)?.size ? this.followingOf(me) : undefined
    const hasBlocks = this.blocks.has(me) || [...this.blocks.values()].some((set) => set.has(me))
    const seeks = !hasBlocks && !this.isMarked(me) && this.marked.size === 0 ? msg.seeks : msg.seeks.filter((s) => s.by.id === me || this.canMeet(me, s.by.id))
    return following || seeks !== msg.seeks ? { ...msg, seeks, following } : msg
  }

  lobbyMessage(): Extract<ServerMessage, { t: 'lobby' }> {
    const seeks = [...this.seeks.values()].map((s) => s.info).sort((a, b) => a.createdAt - b.createdAt).slice(0, 60)
    const games: LiveGameSummary[] = []
    for (const r of this.rooms.values()) {
      if (r.status !== 'live') continue
      games.push({ id: r.id, white: r.white!, black: r.black!, tc: r.tc.id, rated: r.rated, variant: r.variant === 'chess' ? undefined : r.variant, plies: r.moves.length, spectators: r.spectatorCount() })
    }
    const strength = (g: LiveGameSummary) => (g.white.rating ?? 1200) + (g.black.rating ?? 1200)
    games.sort((a, b) => strength(b) - strength(a))
    const online = new Set([...this.conns].map((c) => c.identity.id)).size
    return { t: 'lobby', seeks, games: games.slice(0, 30), online, playing: this.liveByUser.size }
  }
}
