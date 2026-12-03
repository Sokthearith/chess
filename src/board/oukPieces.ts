import type { PieceType } from '../game/types'
import { PIECES, type PieceShape } from './pieces'

/**
 * Ouk Chatrang pieces, drawn for this site on the same 45 x 45 grid as the
 * chess silhouettes (same base, same halo trick). On the board they use the
 * chess slots: neang in the queen's, kol in the bishop's. Shapes lean on
 * Khmer forms: a tiered stupa for the king, a lotus bud for the neang, a
 * stepped pagoda for the kol, a hull and cabin for the boat, a low shell for
 * the fish. The horse is the chess knight's head.
 */

const BASE = 'M11 39h23v-6h-23z'
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`
const FISH_BODY = [BASE, 'M13 34c0-6.5 4.3-11 9.5-11s9.5 4.5 9.5 11z']

export const OUK_PIECES: Record<PieceType, PieceShape> = {
  k: {
    body: [BASE, 'M15 34l2-13h11l2 13z', 'M15.5 21.5h14v-3.5h-14z', 'M17.5 18l1.5-5h7l1.5 5z', 'M21 13.5l1.5-8 1.5 8z', circle(22.5, 5.2, 1.9)].join(''),
    detail: 'M18.5 27.5h8',
  },
  q: {
    body: [BASE, 'M15 34h15l-1.5-4h-12z', 'M15.5 30.5c0-7 2.5-12 7-17.5 4.5 5.5 7 10.5 7 17.5z'].join(''),
    detail: 'M22.5 19v8.5',
  },
  b: {
    body: [BASE, 'M14.5 34h16v-4.5h-16z', 'M16.5 29.8h12v-5.3h-12z', 'M18.5 24.8h8v-5.3h-8z', 'M20.5 19.8l2-11.5 2 11.5z'].join(''),
    detail: 'M19 27.2h7',
  },
  n: PIECES.n,
  r: {
    body: [BASE, 'M9.5 33.5h26l-4-6.5h-18z', 'M16 27.5v-9h13v9z', 'M13.5 19l9-6.5 9 6.5z'].join(''),
    detail: 'M19 22.8h7',
  },
  p: {
    body: FISH_BODY.join(''),
    detail: 'M17.5 29.5h10',
  },
}

/** A fish that reached the sixth rank: the shell with a bud on top. It moves as a neang. */
export const OUK_PROMOTED: PieceShape = {
  body: [...FISH_BODY, 'M21.2 24h2.6v-2.5h-2.6z', circle(22.5, 18.8, 3.3)].join(''),
  detail: 'M17.5 29.5h10',
}

/** FEN letters (as ffish writes them), for the letter themes. */
export const OUK_LETTERS: Record<PieceType, string> = { k: 'k', q: 'm', b: 's', n: 'n', r: 'r', p: 'p' }

export const OUK_NAMES: Record<PieceType, string> = { k: 'king', q: 'neang', b: 'kol', n: 'horse', r: 'boat', p: 'fish' }
