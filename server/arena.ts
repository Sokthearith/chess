import { randomBytes } from 'node:crypto'
import type { Identity } from './auth.ts'
import {
  activeTournaments,
  countEntrants,
  deleteTournament,
  entrantsOf,
  finishedTournaments,
  insertTournament,
  podiumOf,
  removeEntrant,
  saveEntrant,
  setTournamentStatus,
  tournamentById,
  userById,
  type EntrantRow,
  type TournamentRow,
} from './db.ts'
import type { GameRoom } from './game.ts'
import {
  ARENA_DRAW,
  ARENA_FIRE_AFTER,
  ARENA_FIRE_WIN,
  ARENA_STANDINGS_SHOWN,
  ARENA_WIN,
  timeControl,
  type ArenaInfo,
  type ArenaList,
  type ArenaStanding,
  type ArenaView,
} from '../src/online/protocol.ts'

/**
 * Arena tournaments, a simplified lichess arena. For a fixed time, players
 * who are free get paired again and again, near their own score. A win is 2,
 * a draw 1; after two wins in a row a win is 4 until the streak breaks.
 *
 * Everything that matters is in the database (the arena, every entrant's
 * score, streak and sheet, and `games.tournament_id`), so an arena carries on
 * after a restart: its live games are restored with the rest and still score
 * when they end. Only pairing niceties (who just played whom) live in memory.
 */

/** After a game, a short rest so both players see the result before the next pairing. */
const REST_MS = 4000
/** Two players are not paired twice in a row, unless they are the only two and have waited this long. */
const REMATCH_AFTER_MS = 20_000
const SHEET_KEEP = 24
const FINISHED_LISTED = 20

export interface ArenaHost {
  isOnline(userId: string): boolean
  /** On the arena's page, or on the page of their last game in it. */
  isPresent(userId: string, tid: string): boolean
  liveGameOf(userId: string): string | null
  canMeet(a: string, b: string): boolean
  /** Create and start an arena game: `white` plays White. */
  startArenaGame(arena: { id: string; name: string }, tc: string, rated: boolean, white: Identity, black: Identity): GameRoom
  /** Standings changed: tell the people watching. */
  arenaChanged(tid: string): void
}

interface Arena {
  row: TournamentRow
  entrants: Map<string, EntrantRow>
  /** user id → their last opponent here. */
  lastOpp: Map<string, string>
  /** user id → when they last became free (joined, or a game ended). */
  freeSince: Map<string, number>
  /** Live games of this arena (room id → room). */
  games: Map<string, GameRoom>
}

/** Points for one game, and the streak after it. */
export function scoreGame(streak: number, result: 'win' | 'draw' | 'loss'): { points: number; streak: number } {
  if (result === 'win')
    return {
      points: streak >= ARENA_FIRE_AFTER ? ARENA_FIRE_WIN : ARENA_WIN,
      streak: streak + 1,
    }
  return { points: result === 'draw' ? ARENA_DRAW : 0, streak: 0 }
}

/** Score first; then fewer games (the same score in fewer games is better), then rating, then who joined first. */
const byRank = (a: EntrantRow, b: EntrantRow) => b.score - a.score || a.games - b.games || b.rating - a.rating || a.joinedAt - b.joinedAt

const newId = () => {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return [...randomBytes(8)].map((b) => chars[b % chars.length]).join('')
}

export class Arenas {
  host: ArenaHost
  /** Upcoming and live arenas, plus finished ones that still have games running or were just looked at. */
  map = new Map<string, Arena>()

  constructor(host: ArenaHost) {
    this.host = host
    for (const row of activeTournaments()) this.load(row)
  }

  load(row: TournamentRow): Arena {
    const arena: Arena = {
      row,
      entrants: new Map(entrantsOf(row.id).map((e) => [e.userId, e])),
      lastOpp: new Map(),
      freeSince: new Map(),
      games: new Map(),
    }
    this.map.set(row.id, arena)
    return arena
  }

  get(id: string): Arena | null {
    const hit = this.map.get(id)
    if (hit) return hit
    const row = tournamentById(id)
    return row ? this.load(row) : null
  }

  infoOf(id: string | null | undefined): { id: string; name: string } | null {
    if (!id) return null
    const a = this.get(id)
    return a ? { id: a.row.id, name: a.row.name } : null
  }

  /** A game restored after a restart: it still counts for its arena. */
  adopt(room: GameRoom, tid: string) {
    const a = this.get(tid)
    if (!a) return
    room.arena = { id: a.row.id, name: a.row.name }
    a.games.set(room.id, room)
  }

  /* -------------------------------------------------------------- admin */

  create(by: string, name: string, tc: string, rated: boolean, startsAt: number, minutes: number): string {
    const row: TournamentRow = {
      id: newId(),
      name,
      tc,
      rated,
      startsAt,
      endsAt: startsAt + minutes * 60_000,
      status: 'upcoming',
      createdBy: by,
      createdAt: Date.now(),
    }
    insertTournament(row)
    this.load(row)
    this.tick()
    return row.id
  }

  /** Only an arena that has not started can be cancelled. */
  cancel(id: string): string | null {
    const a = this.get(id)
    if (!a) return 'No such arena.'
    if (a.row.status !== 'upcoming') return 'An arena that has started cannot be cancelled.'
    deleteTournament(id)
    this.map.delete(id)
    this.host.arenaChanged(id)
    return null
  }

  /* ------------------------------------------------------------ players */

  join(identity: Identity, id: string): string | null {
    if (identity.guest) return 'Sign in to play in arenas.'
    const a = this.get(id)
    if (!a) return 'No such arena.'
    if (a.row.status === 'finished') return 'This arena has finished.'
    const user = userById(identity.id)
    if (!user || user.bannedAt) return 'Sign in to play in arenas.'
    const tc = timeControl(a.row.tc)!
    const now = Date.now()
    const had = a.entrants.get(identity.id)
    // Coming back after leaving or pausing: same score, playing again.
    const e: EntrantRow = had
      ? { ...had, paused: false, leftAt: null }
      : {
          userId: user.id,
          name: user.username,
          rating: Math.round(user.ratings[tc.speed].rating),
          score: 0,
          games: 0,
          streak: 0,
          whites: 0,
          sheet: [],
          paused: false,
          leftAt: null,
          joinedAt: now,
        }
    a.entrants.set(e.userId, e)
    saveEntrant(id, e)
    a.freeSince.set(e.userId, now - REST_MS)
    this.host.arenaChanged(id)
    return null
  }

  pause(userId: string, id: string, on: boolean): string | null {
    const a = this.get(id)
    const e = a?.entrants.get(userId)
    if (!a || !e) return 'You are not in this arena.'
    if (e.leftAt) return 'You left this arena: join again to play.'
    e.paused = on
    saveEntrant(id, e)
    if (!on) a.freeSince.set(userId, Date.now() - REST_MS)
    this.host.arenaChanged(id)
    return null
  }

  /** Before the start the entry is removed; afterwards the score stays and no new pairings come. */
  leave(userId: string, id: string): string | null {
    const a = this.get(id)
    const e = a?.entrants.get(userId)
    if (!a || !e) return null
    if (a.row.status === 'upcoming') {
      a.entrants.delete(userId)
      removeEntrant(id, userId)
    } else {
      e.leftAt = Date.now()
      e.paused = false
      saveEntrant(id, e)
    }
    this.host.arenaChanged(id)
    return null
  }

  /* --------------------------------------------------------------- time */

  /** Start and finish arenas on time, and pair free players. Runs on the hub's matchmaking tick. */
  tick(now = Date.now()) {
    for (const a of [...this.map.values()]) {
      if (a.row.status === 'upcoming' && now >= a.row.startsAt) {
        a.row.status = 'live'
        setTournamentStatus(a.row.id, 'live')
        for (const id of a.entrants.keys()) a.freeSince.set(id, now - REST_MS)
        this.host.arenaChanged(a.row.id)
      }
      if (a.row.status === 'live' && now >= a.row.endsAt) {
        // No new pairings from here; games already running still count when they end.
        a.row.status = 'finished'
        setTournamentStatus(a.row.id, 'finished')
        this.host.arenaChanged(a.row.id)
      }
      if (a.row.status === 'live') this.pair(a, now)
      // A finished arena with nothing running and nobody looking is dropped from memory.
      else if (a.row.status === 'finished' && a.games.size === 0 && now - a.row.endsAt > 10 * 60_000) this.map.delete(a.row.id)
    }
  }

  /**
   * Free players are paired near their own score: sorted by score, each takes
   * the nearest player below who can meet them and was not their last opponent.
   */
  pair(a: Arena, now: number) {
    const free = [...a.entrants.values()].filter(
      (e) => !e.paused && !e.leftAt && now - (a.freeSince.get(e.userId) ?? 0) >= REST_MS && !this.host.liveGameOf(e.userId) && this.host.isOnline(e.userId) && this.host.isPresent(e.userId, a.row.id),
    )
    if (free.length < 2) return
    free.sort(byRank)
    const used = new Set<string>()
    for (let i = 0; i < free.length; i++) {
      const p = free[i]
      if (used.has(p.userId)) continue
      for (let j = i + 1; j < free.length; j++) {
        const q = free[j]
        if (used.has(q.userId) || !this.host.canMeet(p.userId, q.userId)) continue
        const again = a.lastOpp.get(p.userId) === q.userId && a.lastOpp.get(q.userId) === p.userId
        if (again) {
          const waited = Math.min(now - (a.freeSince.get(p.userId) ?? now), now - (a.freeSince.get(q.userId) ?? now))
          if (free.length > 2 || waited < REMATCH_AFTER_MS) continue
        }
        used.add(p.userId)
        used.add(q.userId)
        this.startGame(a, p, q)
        break
      }
    }
  }

  startGame(a: Arena, p: EntrantRow, q: EntrantRow) {
    // White to whoever has had it less.
    const pWhite = p.whites < q.whites || (p.whites === q.whites && Math.random() < 0.5)
    const [w, b] = pWhite ? [p, q] : [q, p]
    const room = this.host.startArenaGame({ id: a.row.id, name: a.row.name }, a.row.tc, a.row.rated, { id: w.userId, name: w.name, guest: false }, { id: b.userId, name: b.name, guest: false })
    a.games.set(room.id, room)
    a.lastOpp.set(p.userId, q.userId)
    a.lastOpp.set(q.userId, p.userId)
    this.host.arenaChanged(a.row.id)
  }

  /** An arena game ended: score it. */
  ended(room: GameRoom) {
    if (!room.arena) return
    const a = this.get(room.arena.id)
    if (!a) return
    a.games.delete(room.id)
    const now = Date.now()
    const w = a.entrants.get(room.white!.id)
    const b = a.entrants.get(room.black!.id)
    for (const e of [w, b]) if (e) a.freeSince.set(e.userId, now)
    const result = room.result
    if (!result || result.reason === 'aborted') {
      // Whoever did not make their first move is probably away: pause them.
      const idle = room.moves.length === 0 ? w : room.moves.length === 1 ? b : null
      if (idle && !idle.leftAt) {
        idle.paused = true
        saveEntrant(a.row.id, idle)
      }
      this.host.arenaChanged(a.row.id)
      return
    }
    for (const [e, side] of [
      [w, 'w'],
      [b, 'b'],
    ] as const) {
      if (!e) continue
      const outcome = result.winner === null ? 'draw' : result.winner === side ? 'win' : 'loss'
      const s = scoreGame(e.streak, outcome)
      e.score += s.points
      e.streak = s.streak
      e.games++
      if (side === 'w') e.whites++
      e.sheet = [...e.sheet, s.points].slice(-SHEET_KEEP)
      saveEntrant(a.row.id, e)
    }
    this.host.arenaChanged(a.row.id)
  }

  /* -------------------------------------------------------------- views */

  info(a: Arena): ArenaInfo {
    return {
      id: a.row.id,
      name: a.row.name,
      tc: a.row.tc,
      rated: a.row.rated,
      startsAt: a.row.startsAt,
      endsAt: a.row.endsAt,
      status: a.row.status,
      players: a.entrants.size,
      createdBy: userById(a.row.createdBy)?.username ?? 'a moderator',
      podium:
        a.row.status === 'finished'
          ? [...a.entrants.values()]
              .filter((e) => e.games > 0)
              .sort(byRank)
              .slice(0, 3)
              .map((e) => e.name)
          : undefined,
    }
  }

  view(id: string, viewerId: string | null): ArenaView | null {
    const a = this.get(id)
    if (!a) return null
    const playing = new Map<string, string>()
    for (const room of a.games.values()) if (room.status === 'live') for (const p of [room.white!, room.black!]) playing.set(p.id, room.id)
    const ranked = [...a.entrants.values()].sort(byRank)
    const standing = (e: EntrantRow, i: number): ArenaStanding => ({
      rank: i + 1,
      name: e.name,
      rating: e.rating,
      score: e.score,
      games: e.games,
      fire: e.streak >= ARENA_FIRE_AFTER,
      sheet: e.sheet,
      paused: e.paused,
      left: !!e.leftAt,
      playing: playing.get(e.userId) ?? null,
    })
    const mine = viewerId ? a.entrants.get(viewerId) : undefined
    const myIndex = mine ? ranked.indexOf(mine) : -1
    return {
      ...this.info(a),
      standings: ranked.slice(0, ARENA_STANDINGS_SHOWN).map(standing),
      now: Date.now(),
      live: [...a.games.values()].filter((r) => r.status === 'live').length,
      you: mine
        ? {
            joined: true,
            paused: mine.paused,
            left: !!mine.leftAt,
            rank: mine.games > 0 || a.row.status !== 'upcoming' ? myIndex + 1 : null,
            score: mine.score,
            playing: playing.get(mine.userId) ?? null,
            waiting: a.row.status === 'live' && !mine.paused && !mine.leftAt && !playing.has(mine.userId),
          }
        : viewerId
          ? {
              joined: false,
              paused: false,
              left: false,
              rank: null,
              score: 0,
              playing: null,
              waiting: false,
            }
          : null,
    }
  }

  list(): ArenaList {
    const out: ArenaList = { live: [], upcoming: [], finished: [] }
    for (const a of this.map.values()) {
      if (a.row.status === 'live') out.live.push(this.info(a))
      else if (a.row.status === 'upcoming') out.upcoming.push(this.info(a))
    }
    for (const row of finishedTournaments(FINISHED_LISTED)) {
      const cached = this.map.get(row.id)
      out.finished.push(
        cached
          ? this.info(cached)
          : {
              id: row.id,
              name: row.name,
              tc: row.tc,
              rated: row.rated,
              startsAt: row.startsAt,
              endsAt: row.endsAt,
              status: 'finished',
              players: countEntrants(row.id),
              createdBy: userById(row.createdBy)?.username ?? 'a moderator',
              podium: podiumOf(row.id),
            },
      )
    }
    out.upcoming.sort((x, y) => x.startsAt - y.startsAt)
    out.live.sort((x, y) => x.endsAt - y.endsAt)
    return out
  }
}
