/**
 * The Ouk Chatrang rules page, as data: one small position per piece, the
 * square to look at, and the moves the text promises. The page shows ffish's
 * own legal moves; `npm run check:ouk` checks they match `moves` exactly, so
 * the words cannot drift from the rules. Imports nothing (the check script
 * loads it directly).
 */

export interface OukPieceGuide {
  id: string
  name: string
  /** The Khmer name, in Latin letters. */
  khmer: string
  /** The chess piece it is closest to, for players who know chess. */
  like: string
  text: string
  fen: string
  square: string
  /** Every destination of the piece on `square`, sorted. */
  moves: string[]
}

export const OUK_GUIDE: OukPieceGuide[] = [
  {
    id: 'king',
    name: 'King',
    khmer: 'Sdech',
    like: 'the chess king',
    text: 'One square in any direction. Once, on its very first move and only when it is not in check, it may instead jump like a horse to b2 or f2 (c7 or g7 for Black’s king on e8).',
    fen: '4k3/8/8/8/8/8/8/3K4 w Dd - 0 1',
    square: 'd1',
    moves: ['b2', 'c1', 'c2', 'd2', 'e1', 'e2', 'f2'],
  },
  {
    id: 'neang',
    name: 'Neang',
    khmer: 'Neang (the queen)',
    like: 'a much weaker queen',
    text: 'One square diagonally, in any of the four directions. On its first move it may instead go two squares straight ahead, if the square in between is empty.',
    fen: '4k3/8/8/8/8/8/8/3KM3 w E - 0 1',
    square: 'e1',
    moves: ['d2', 'e3', 'f2'],
  },
  {
    id: 'kol',
    name: 'Kol',
    khmer: 'Kol (the pillar)',
    like: 'a bishop that only steps',
    text: 'One square diagonally in any direction, or one square straight ahead: five squares in all. It cannot step sideways or straight back.',
    fen: '4k3/8/8/8/3S4/8/8/3K4 w - - 0 1',
    square: 'd4',
    moves: ['c3', 'c5', 'd5', 'e3', 'e5'],
  },
  {
    id: 'horse',
    name: 'Horse',
    khmer: 'Ses',
    like: 'the knight',
    text: 'Exactly like a knight: two squares one way and one to the side, jumping over anything in between.',
    fen: '4k3/8/8/8/3N4/8/8/3K4 w - - 0 1',
    square: 'd4',
    moves: ['b3', 'b5', 'c2', 'c6', 'e2', 'e6', 'f3', 'f5'],
  },
  {
    id: 'boat',
    name: 'Boat',
    khmer: 'Tuk',
    like: 'the rook',
    text: 'Exactly like a rook: any number of empty squares along a rank or a file. It is the strongest piece on the board.',
    fen: '4k3/8/8/8/3R4/8/8/K7 w - - 0 1',
    square: 'd4',
    moves: ['a4', 'b4', 'c4', 'd1', 'd2', 'd3', 'd5', 'd6', 'd7', 'd8', 'e4', 'f4', 'g4', 'h4'],
  },
  {
    id: 'fish',
    name: 'Fish',
    khmer: 'Trey',
    like: 'the pawn',
    text: 'One square straight ahead, never two, and it takes one square diagonally ahead (here the black fish on c5). Fish start on the third rank.',
    fen: '4k3/8/8/2p5/3P4/8/8/3K4 w - - 0 1',
    square: 'd4',
    moves: ['c5', 'd5'],
  },
  {
    id: 'promotion',
    name: 'A fish comes of age',
    khmer: 'Promotion',
    like: 'promotion, but sooner',
    text: 'A fish that reaches the sixth rank (the third, for Black) becomes a neang at once. There is no choice to make, and the board marks the promoted fish with a bud.',
    fen: '4k3/8/8/2P5/8/8/8/3K4 w - - 0 1',
    square: 'c5',
    moves: ['c6'],
  },
]

/** The starting position: kings on d1 and e8, so they do not face each other; neangs beside them. */
export const OUK_START_NOTE =
  'The back rank, from a1: boat, horse, kol, king, neang, kol, horse, boat. Black mirrors it with the king and neang swapped, so the two kings do not stand on the same file. Fish start on the third rank, leaving the second empty.'
