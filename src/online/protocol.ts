/**
 * The online-play protocol, shared by the browser (src/online) and the game
 * server (server/). Plain types and pure helpers only: this file must not
 * import anything, so Node can load it directly.
 */

export type Side = 'w' | 'b'
/** Ratings are kept per chess speed, plus one for Ouk Chatrang at any clock. */
export type Speed = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'ouk'
export const SPEEDS: Speed[] = ['bullet', 'blitz', 'rapid', 'classical', 'ouk']
export const SPEED_NAMES: Record<Speed, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', ouk: 'Ouk Chatrang' }

/** The game being played: chess, or Ouk Chatrang (Cambodian chess, Fairy-Stockfish's "cambodian"). */
export type Variant = 'chess' | 'ouk'
export const VARIANTS: Variant[] = ['chess', 'ouk']
export const VARIANT_NAMES: Record<Variant, string> = { chess: 'Chess', ouk: 'Ouk Chatrang' }
export const variantOf = (v: unknown): Variant => (v === 'ouk' ? 'ouk' : 'chess')

export interface OnlineTimeControl {
  id: string
  minutes: number
  increment: number
  speed: Speed
}

/** Lichess's thresholds: estimated game length = base + 40 × increment. */
export function speedOf(minutes: number, increment: number): Speed {
  const est = minutes * 60 + increment * 40
  if (est < 180) return 'bullet'
  if (est < 480) return 'blitz'
  if (est < 1500) return 'rapid'
  return 'classical'
}

/** The rating a game counts for: its speed in chess, or the one Ouk rating. */
export function ratingKey(tc: OnlineTimeControl, variant: Variant = 'chess'): Speed {
  return variant === 'ouk' ? 'ouk' : tc.speed
}

const tc = (minutes: number, increment: number): OnlineTimeControl => ({
  id: `${minutes}+${increment}`,
  minutes,
  increment,
  speed: speedOf(minutes, increment),
})

/** The pool of time controls offered online. Quick pairing matches within one id. */
export const ONLINE_TIME_CONTROLS: OnlineTimeControl[] = [
  tc(1, 0),
  tc(2, 1),
  tc(3, 0),
  tc(3, 2),
  tc(5, 0),
  tc(5, 3),
  tc(10, 0),
  tc(10, 5),
  tc(15, 10),
  tc(30, 0),
]

export function timeControl(id: string): OnlineTimeControl | null {
  return ONLINE_TIME_CONTROLS.find((t) => t.id === id) ?? null
}

export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$/
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128
export const CHAT_MAX = 140

export interface RatingInfo {
  rating: number
  /** Glicko rating deviation: high = uncertain. */
  rd: number
  games: number
  provisional: boolean
}

export interface UserInfo {
  id: string
  name: string
  guest: boolean
  ratings: Record<Speed, RatingInfo> | null
  /** Your own account only: whether a recovery code is set. */
  recovery?: boolean
  /** Your own account only. Moderators and admins see the /mod page. */
  role?: Role
  /** Your own account only: chat is refused until this time (ms). */
  mutedUntil?: number | null
  /** Your own account only: a moderator's warning to acknowledge. */
  notice?: string | null
}

export type Role = 'user' | 'mod' | 'admin'

/** Sign-up and password recovery answer with the account and its new recovery code (shown once). */
export interface WithRecoveryCode {
  user: UserInfo
  recoveryCode: string
}

/** A player as shown at the board or in a list. */
export interface PlayerInfo {
  id: string
  name: string
  guest: boolean
  /** Rating in the game's speed, or null for guests. */
  rating: number | null
  provisional: boolean
}

export type ColorChoice = Side | 'random'

export interface SeekInfo {
  id: string
  by: PlayerInfo
  tc: string
  rated: boolean
  /** Absent means chess. */
  variant?: Variant
  createdAt: number
}

export interface LiveGameSummary {
  id: string
  white: PlayerInfo
  black: PlayerInfo
  tc: string
  rated: boolean
  variant?: Variant
  plies: number
  spectators: number
}

export type EndReason =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'timeout-insufficient'
  | 'stalemate'
  | 'agreement'
  | 'repetition'
  | 'insufficient'
  | 'fifty-move'
  /** Ouk Chatrang: the side ahead did not mate within the count. */
  | 'counting'
  | 'abandoned'
  | 'aborted'

export interface GameResultInfo {
  winner: Side | null
  reason: EndReason
  /** Rating change per side, rated games only. */
  ratingDiff?: Record<Side, number>
}

export type GameStatus = 'waiting' | 'live' | 'ended'

export interface GameView {
  id: string
  status: GameStatus
  tc: string
  rated: boolean
  /** Absent means chess. */
  variant?: Variant
  /** Waiting challenges only: who made it and which side they asked for; `to` for a challenge sent to one player. */
  challenge?: { by: PlayerInfo; color: ColorChoice; to?: string; declined?: boolean }
  white: PlayerInfo | null
  black: PlayerInfo | null
  /** Every move so far in long algebraic notation (e2e4, e7e8q; in Ouk a promotion is c5c6m). */
  moves: string[]
  /** The mover's clock (ms) after each move, one per entry in `moves` (may be empty for old games). */
  times: number[]
  /** Milliseconds left per side at the moment the server sent this. */
  clocks: Record<Side, number>
  /** The side whose clock is running, if any. Clocks start after Black's first move. */
  running: Side | null
  /** Before both sides have moved: when the side to move will be aborted (ms from send). */
  firstMoveMs: number | null
  drawOffer: Side | null
  rematchOffer: Side | null
  /** Set once both players asked for a rematch: the new game. */
  rematchId: string | null
  result: GameResultInfo | null
  connected: Record<Side, boolean>
  /** Each player's measured round trip to the server, in ms (null until measured, or when offline). */
  ping: Record<Side, number | null>
  /** A player whose opponent has been gone this long can claim the win (ms from send), or 0 if they can now. */
  claimInMs: number | null
  spectators: number
  /** Your side, if you are playing in this game. */
  you: Side | null
  /** An arena game: the tournament it counts for. */
  arena?: { id: string; name: string }
}

/** A challenge sent straight to you. `color` is the side the challenger asked for. */
export interface IncomingChallenge {
  id: string
  from: PlayerInfo
  tc: string
  rated: boolean
  color: ColorChoice
  variant?: Variant
}

/** Someone you follow, as the lobby shows them. */
export interface FollowEntry {
  name: string
  online: boolean
  /** The live game they are playing, if any. */
  playing: string | null
}

export interface ChatLine {
  /** Display name, or "Spectator" lines from people not playing. */
  from: string
  side: Side | null
  text: string
  at: number
}

/* ---------------------------------------------------------------- messages */

export type ClientMessage =
  | { t: 'ping' }
  /** The answer to the server's lag probe, sent straight back. */
  | { t: 'lag'; n: number }
  | { t: 'lobby.sub' }
  | { t: 'lobby.unsub' }
  | { t: 'seek'; tc: string; rated: boolean; variant?: Variant }
  | { t: 'seek.cancel' }
  | { t: 'seek.accept'; id: string }
  /** A challenge link, or with `to` a challenge sent straight to one signed-in player who is online. */
  | { t: 'challenge'; tc: string; rated: boolean; color: ColorChoice; to?: string; variant?: Variant }
  | { t: 'challenge.decline'; id: string }
  | { t: 'challenge.accept'; id: string }
  | { t: 'challenge.cancel'; id: string }
  | { t: 'watch'; id: string }
  | { t: 'unwatch'; id: string }
  | { t: 'move'; id: string; uci: string; ply: number }
  | { t: 'resign'; id: string }
  | { t: 'abort'; id: string }
  | { t: 'draw'; id: string; accept: boolean }
  | { t: 'rematch'; id: string; accept: boolean }
  | { t: 'claim'; id: string }
  | { t: 'chat'; id: string; text: string }
  /** Follow one arena's standings live (any status). */
  | { t: 'arena.sub'; id: string }
  | { t: 'arena.unsub'; id: string }
  | { t: 'arena.join'; id: string }
  /** Pause (no new pairings) or carry on. */
  | { t: 'arena.pause'; id: string; on: boolean }
  /** Before the start: leave the list. Once it runs: stop for good (the score stays). */
  | { t: 'arena.leave'; id: string }

export type ServerMessage =
  | { t: 'pong' }
  /** A lag probe during a game: answer at once with the same n. */
  | { t: 'lag'; n: number }
  | { t: 'hello'; user: UserInfo }
  | { t: 'lobby'; seeks: SeekInfo[]; games: LiveGameSummary[]; online: number; playing: number; following?: FollowEntry[] }
  | { t: 'seeking'; seek: SeekInfo | null }
  | { t: 'start'; id: string; resume?: boolean }
  | { t: 'challenge.created'; id: string }
  /** Someone challenged you directly. */
  | { t: 'challenge.incoming'; challenge: IncomingChallenge }
  /** A challenge sent to you was accepted, cancelled or expired: drop it. */
  | { t: 'challenge.gone'; id: string }
  | { t: 'game'; game: GameView }
  | { t: 'gone'; id: string }
  | { t: 'chat.history'; id: string; lines: ChatLine[] }
  | { t: 'chat'; id: string; line: ChatLine }
  | { t: 'error'; message: string; id?: string }
  | { t: 'arena'; arena: ArenaView }

export const REASON_WORDS: Record<EndReason, string> = {
  checkmate: 'checkmate',
  resignation: 'resignation',
  timeout: 'time',
  'timeout-insufficient': 'time against insufficient material',
  stalemate: 'stalemate',
  agreement: 'agreement',
  repetition: 'threefold repetition',
  insufficient: 'insufficient material',
  'fifty-move': 'the fifty-move rule',
  counting: 'the counting rule',
  abandoned: 'abandonment',
  aborted: 'abort',
}

/* -------------------------------------------------------------------- http */

/** One finished game in a player's history, from that player's side. */
export interface GameSummary {
  id: string
  white: string
  black: string
  whiteRating: number | null
  blackRating: number | null
  tc: string
  rated: boolean
  variant?: Variant
  winner: Side | null
  reason: EndReason
  plies: number
  endedAt: number
  /** The profile owner's side and rating change. */
  side: Side
  diff: number | null
}

export interface Profile {
  name: string
  createdAt: number
  ratings: Record<Speed, RatingInfo>
  record: { win: number; loss: number; draw: number }
  games: GameSummary[]
  online: boolean
  /** The live game they are in right now, if any. */
  playing: string | null
  /** Marked for breaking fair-play rules: ratings are hidden. */
  marked?: boolean
  /** The account was closed by a moderator. */
  closed?: boolean
  /** Signed-in viewers: whether you have blocked this player. */
  blocked?: boolean
  /** Signed-in viewers: whether you follow this player. */
  following?: boolean
  followers: number
  /** Rating after each rated game, per speed (the latest 200; absent when ratings are hidden). */
  history?: Partial<Record<Speed, RatingPoint[]>>
}

export interface RatingPoint {
  rating: number
  at: number
}

/* ------------------------------------------------------------- leaderboard */

/** Only settled ratings make the leaderboard (the same line as "provisional"). */
export const LEADERBOARD_MAX_RD = 110
export const LEADERBOARD_SIZE = 50

export interface LeaderboardEntry {
  rank: number
  name: string
  rating: number
  games: number
  online: boolean
}

export interface Leaderboard {
  speed: Speed
  players: LeaderboardEntry[]
  /** Signed-in viewers with a settled rating in this speed: where they stand. */
  you?: { rank: number; rating: number } | null
}

/* -------------------------------------------------------------- moderation */

export type ReportReason = 'cheating' | 'abuse' | 'sandbagging' | 'other'
export const REPORT_REASONS: { id: ReportReason; label: string; hint: string }[] = [
  { id: 'cheating', label: 'Cheating', hint: 'Computer help during a game' },
  { id: 'abuse', label: 'Abuse', hint: 'Insults, threats or spam in chat' },
  { id: 'sandbagging', label: 'Sandbagging', hint: 'Losing on purpose, or boosting a friend' },
  { id: 'other', label: 'Other', hint: 'Anything else: say what happened' },
]
export const REPORT_NOTE_MAX = 500
/** Reports one player may file in 24 hours. */
export const REPORTS_PER_DAY = 5

export type ModActionId =
  | 'dismiss'
  | 'warn'
  | 'mute-24h'
  | 'mute-7d'
  | 'unmute'
  | 'mark-engine'
  | 'mark-boost'
  | 'unmark'
  | 'ban'
  | 'unban'
  | 'make-mod'
  | 'make-user'

export interface ModReport {
  id: number
  reporter: string
  target: string
  gameId: string | null
  reason: ReportReason
  note: string
  status: 'open' | 'closed'
  createdAt: number
  handledBy: string | null
  handledAt: number | null
  outcome: string | null
}

export interface ModChatLine {
  from: string
  text: string
  at: number
}

export interface ModUserView {
  name: string
  createdAt: number
  role: Role
  mark: 'engine' | 'boost' | null
  mutedUntil: number | null
  bannedAt: number | null
  banReason: string | null
  ratings: Record<Speed, RatingInfo>
  record: { win: number; loss: number; draw: number }
  games: GameSummary[]
  reports: ModReport[]
  /** Saved chat of every reported game, by game id (kept while a report is open). */
  chats: Record<string, ModChatLine[]>
  log: { mod: string; action: string; note: string; at: number }[]
}

/* ------------------------------------------------------------------ arenas */

/** Arena scoring: a win is 2, a draw 1, a loss 0; after two wins in a row a win is 4 until the streak breaks. */
export const ARENA_WIN = 2
export const ARENA_DRAW = 1
export const ARENA_FIRE_WIN = 4
/** Wins in a row before wins count double. */
export const ARENA_FIRE_AFTER = 2
export const ARENA_NAME_MAX = 40
/** Lengths a moderator can pick, in minutes. */
export const ARENA_LENGTHS = [20, 30, 45, 60, 90, 120]
export const ARENA_STANDINGS_SHOWN = 100

export type ArenaStatus = 'upcoming' | 'live' | 'finished'

export interface ArenaInfo {
  id: string
  name: string
  tc: string
  rated: boolean
  startsAt: number
  endsAt: number
  status: ArenaStatus
  players: number
  createdBy: string
  /** Finished arenas: the top three. */
  podium?: string[]
}

export interface ArenaStanding {
  rank: number
  name: string
  /** Rating in the arena's speed when they joined. */
  rating: number
  score: number
  games: number
  /** Two or more wins in a row: the next win counts double. */
  fire: boolean
  /** Points per game, oldest first (0, 1, 2 or 4); the last 24. */
  sheet: number[]
  paused: boolean
  /** Left for good: still ranked, never paired. */
  left: boolean
  /** Their live arena game, if any. */
  playing: string | null
}

export interface ArenaView extends ArenaInfo {
  standings: ArenaStanding[]
  /** Server time when sent, so countdowns match the server's clock. */
  now: number
  /** Games still being played in this arena. */
  live: number
  you: { joined: boolean; paused: boolean; left: boolean; rank: number | null; score: number; playing: string | null; waiting: boolean } | null
}

export interface ArenaList {
  live: ArenaInfo[]
  upcoming: ArenaInfo[]
  finished: ArenaInfo[]
}
