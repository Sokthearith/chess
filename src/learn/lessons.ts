/**
 * Step lessons: short guided positions that teach one idea at a time, from
 * how the pawn moves up to classic sacrifices. Each step is a position and a
 * task; the student plays their moves, the other side's replies are made for
 * them. `npm run check:learn` replays every line through chess.js, and the
 * tactical steps were checked with Stockfish 19 (the solution is the best
 * move, every alternative listed in `alt` is as good) before they went in.
 *
 * Every lesson walks the same ladder (DESIGN.md §18): one `learn` step with the
 * idea drawn on the board, `try` steps with the text open and hints at hand,
 * then `solo` steps with nothing but the position. `lessonPlan.ts` adds puzzle
 * drills and a mixed check after them.
 */
export type Phase = 'learn' | 'try' | 'solo'

/** A tempting wrong move and why it fails, shown on the board as a detour. */
export interface WrongMove {
  /** The wrong move (SAN). */
  move: string
  /** The opponent's answer that punishes it (SAN), played after it. */
  reply?: string
  /** One line: what goes wrong. */
  text: string
}

export interface LessonStep {
  phase: Phase
  /** The task, as an order: "Capture the knight with the rook". */
  task: string
  /** Why it works. Open while searching in learn and try steps, shown after solving in solo steps. */
  text: string
  /** The first rung of the hint ladder: a nudge that names what to look at, not the move. */
  hint?: string
  /** Arrows for a learn step (from, to). Default: the first move of the line. */
  arrows?: [string, string][]
  /** Tempting wrong moves, explained. */
  why?: WrongMove[]
  /** The position. Either a FEN, or SAN moves from the starting position. */
  fen?: string
  from?: string[]
  /** The line in SAN from the position: the student's move first, replies made for them. */
  moves: string[]
  /** Other moves that also complete a one-move step (SAN). */
  alt?: string[]
  /** Any checkmating move completes the last move. */
  anyMate?: boolean
  /** A word once the step is done. */
  done?: string
}

/** Real puzzles to drill the idea on, from the lichess set (`puzzles.json`). */
export interface LessonDrill {
  /** lichess theme tags; a puzzle with any of them qualifies. */
  themes: string[]
  /** How many puzzles to drill. */
  count: number
  /** Rating window, easiest first. */
  min?: number
  max: number
}

export interface StepLesson {
  id: string
  title: string
  blurb: string
  steps: LessonStep[]
  /** What to carry into your games. */
  takeaways: string[]
  drill?: LessonDrill
}

export const LESSONS: StepLesson[] = [
  // ------------------------------------------------------------- Foundations
  {
    id: 'pawns',
    title: 'The board and the pawn',
    blurb: 'Files, ranks and the humblest piece: how a pawn moves, captures and becomes a queen.',
    takeaways: ['Columns are files (a–h), rows are ranks (1–8). Every square has a name: e4, d5.', 'A pawn moves straight forward, one square, or two from its starting square.', 'It captures one square diagonally forward and cannot move back.', 'On the last rank it promotes, almost always to a queen.'],
    steps: [
      {
        phase: 'learn',
        task: 'Push the e-pawn two squares',
        text: 'The board has eight files (a to h) and eight ranks (1 to 8). The pawn in front of your king stands on e2. From its starting square a pawn may move one or two squares straight ahead.',
        from: [],
        moves: ['e4'],
        done: 'e2 to e4: the most popular first move in chess.',
      },
      {
        phase: 'try',
        task: 'Now one square forward',
        text: 'After its first move a pawn steps one square at a time, always forward, never back.',
        hint: 'Only the pawn’s first move may be two squares.',
        fen: '4k3/8/8/8/4P3/8/8/4K3 w - - 0 1',
        moves: ['e5'],
      },
      {
        phase: 'try',
        task: 'Capture the knight',
        text: 'Pawns capture one square diagonally forward. The pawn on d5 blocks this pawn’s path, and a pawn can never capture straight ahead.',
        hint: 'A pawn captures on the diagonal, one square forward.',
        fen: '4k3/8/8/3pn3/3P4/8/8/4K3 w - - 0 1',
        moves: ['dxe5'],
        done: 'Pawn takes knight: a great trade for White.',
      },
      {
        phase: 'solo',
        task: 'Capture with the pawn',
        text: 'The knight stands right in front of the pawn, and a pawn never captures straight ahead. The bishop on f5 is one square diagonally forward, so it can be taken.',
        hint: 'Which black piece stands diagonally in front of your pawn?',
        fen: '4k3/8/8/4nb2/4P3/8/8/4K3 w - - 0 1',
        moves: ['exf5'],
      },
      {
        phase: 'solo',
        task: 'Promote the pawn to a queen',
        text: 'A pawn that reaches the far rank must become a queen, rook, bishop or knight. The queen is the strongest, so it is nearly always the choice.',
        hint: 'Walk the pawn onto the last rank and pick the strongest piece.',
        fen: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1',
        moves: ['b8=Q+'],
        done: 'A new queen, and it gives check along the back rank.',
      },
      {
        phase: 'solo',
        task: 'Black to move: capture the knight with the pawn',
        text: 'Black’s pawns move down the board, toward rank 1, and capture diagonally forward too: from c3 that means b2 or d2. Take the knight, and nothing can stop the pawn on d1.',
        hint: 'For Black, forward means down the board.',
        fen: '4k3/8/8/8/8/2p5/1P1N4/7K b - - 0 1',
        moves: ['cxd2'],
        done: 'Pawn takes knight, and next move it becomes a queen.',
        why: [{ move: 'cxb2', reply: 'Nb1', text: 'A pawn for a pawn, and the knight stops it on b1. The knight was the bigger prize.' }],
      },
    ],
  },
  {
    id: 'line-pieces',
    title: 'Rook, bishop and queen',
    blurb: 'The long-range pieces: straight lines, diagonals, and both at once.',
    takeaways: ['The rook moves along ranks and files.', 'The bishop moves diagonally and stays on one colour all game.', 'The queen moves like a rook and a bishop together.', 'None of them can jump: a piece in the way stops them.'],
    drill: { themes: ['hangingPiece'], count: 4, max: 1150 },
    steps: [
      {
        phase: 'learn',
        task: 'Capture the knight with the rook',
        text: 'The rook moves any number of squares along a rank or a file, as long as nothing stands in the way.',
        fen: '4k3/8/n7/8/8/8/8/R3K3 w - - 0 1',
        moves: ['Rxa6'],
      },
      {
        phase: 'try',
        task: 'Capture the piece the rook can reach',
        text: 'Pieces cannot jump. Your own pawn on d5 blocks the file, so the bishop on d8 is out of reach. Along the rank the way is clear.',
        hint: 'Look along the rank as well as the file.',
        fen: '3bk3/8/8/3P4/8/3R3n/P7/4K3 w - - 0 1',
        moves: ['Rxh3'],
      },
      {
        phase: 'try',
        task: 'Capture the rook with the bishop',
        text: 'A bishop moves diagonally. This one stands on a dark square, c1, and will stay on dark squares for the whole game.',
        hint: 'Follow the diagonal from c1 all the way up the board.',
        fen: '4k3/8/7r/8/8/8/1P6/2B1K3 w - - 0 1',
        moves: ['Bxh6'],
      },
      {
        phase: 'solo',
        task: 'Capture the knight with the queen',
        text: 'The queen combines the rook and the bishop: any distance, straight or diagonal. That is why she is worth about nine pawns.',
        hint: 'The queen moves along diagonals too.',
        fen: '4k3/8/8/7n/8/8/8/3QK3 w - - 0 1',
        moves: ['Qxh5'],
      },
      {
        phase: 'solo',
        task: 'Capture the piece the bishop can reach',
        text: 'Your own pawn on f6 blocks the long diagonal, so the rook on h8 is safe. The other diagonal, through c5 and b6, is open all the way to the knight.',
        hint: 'One diagonal is blocked by your own pawn. Try the other.',
        fen: '4k2r/n7/5P2/8/3B4/8/8/4K3 w - - 0 1',
        moves: ['Bxa7'],
        why: [{ move: 'f7+', text: 'A clever pawn check, but this step is about the bishop: find the diagonal that is open.' }],
      },
      {
        phase: 'solo',
        task: 'Win the rook with the queen',
        text: 'The queen can take the pawn on d6 straight up the file, or the rook on a4 along the diagonal. Nothing guards either, and a rook is worth five pawns. It even gives check.',
        hint: 'Check both kinds of line from d1: straight and diagonal.',
        fen: '4k3/8/3p4/8/r7/8/8/3QK3 w - - 0 1',
        moves: ['Qxa4+'],
        why: [{ move: 'Qxd6', text: 'A pawn is worth one. The rook on a4 is worth five, and nothing guards it.' }],
      },
    ],
  },
  {
    id: 'knight-king',
    title: 'Knight and king',
    blurb: 'The piece that jumps, and the piece you must never lose.',
    takeaways: ['The knight moves in an L: two squares one way, one square to the side. It jumps over anything.', 'A knight always lands on a square of the other colour.', 'The king moves one square in any direction.', 'The king may never move onto a square the opponent attacks.'],
    drill: { themes: ['fork'], count: 5, max: 1100 },
    steps: [
      {
        phase: 'learn',
        task: 'Capture the bishop with the knight',
        text: 'A knight moves in an L shape: two squares in one direction, then one to the side. It is the only piece that jumps over others.',
        fen: '4k3/8/8/8/8/7b/5PPP/4K1N1 w - - 0 1',
        moves: ['Nxh3'],
        why: [{ move: 'gxh3', text: 'The pawn could take too, but this step is about the knight: jump it over the pawns.' }],
      },
      {
        phase: 'try',
        task: 'Capture the rook with the knight',
        text: 'From d4 the knight reaches eight squares: two one way, one to the side. The rook on f5 is on one of them; the queen on d6 is not.',
        hint: 'Count the L: two squares one way, then one to the side.',
        fen: '4k3/8/3q4/5r2/3N4/8/8/4K3 w - - 0 1',
        moves: ['Nxf5'],
      },
      {
        phase: 'try',
        task: 'Fork the king and the rook',
        text: 'Find the square where the knight checks the king and attacks the rook at the same time. The king must move, and the rook falls.',
        hint: 'Find a square where the knight touches both the king and the rook.',
        fen: 'r3k3/8/8/1N6/8/8/7P/4K3 w - - 0 1',
        moves: ['Nc7+', 'Kd7', 'Nxa8'],
        done: 'A fork: one piece, two targets.',
      },
      {
        phase: 'solo',
        task: 'Capture the pawn that is not defended',
        text: 'The king moves one square in any direction, but never into attack. The d4 pawn is guarded by the pawn on c5, so taking it would walk into check. The f4 pawn has no guard.',
        hint: 'Which pawn has no defender?',
        fen: '4k3/8/8/2p5/3pKp2/8/8/8 w - - 0 1',
        moves: ['Kxf4'],
      },
      {
        phase: 'solo',
        task: 'Fork the king and the queen',
        text: 'Your knight is attacked by the queen, but it can jump to e7: check to the king and an attack on the queen in one move. The king must step aside and the queen is lost.',
        hint: 'The knight is attacked. Is there a square where it checks the king and hits the queen?',
        fen: '6k1/5ppp/2q5/3N4/8/8/5PPP/6K1 w - - 0 1',
        moves: ['Ne7+', 'Kh8', 'Nxc6'],
        why: [{ move: 'Nf6+', reply: 'gxf6', text: 'Check, but the g7 pawn simply takes the knight.' }],
      },
      {
        phase: 'solo',
        task: 'Capture the piece your king can take safely',
        text: 'The knight on d4 is guarded by the pawn on c5, and the rook on f3 by the pawn on g4. Only the bishop on e5 has no defender.',
        hint: 'A king may only take a piece that nothing defends.',
        fen: '7k/8/8/2p1b3/3nK1p1/5r2/8/8 w - - 0 1',
        moves: ['Kxe5'],
      },
    ],
  },
  {
    id: 'special-moves',
    title: 'Castling and en passant',
    blurb: 'Two special moves every player needs: tucking the king away, and the pawn capture nobody expects.',
    takeaways: ['Castle by moving the king two squares toward a rook; the rook jumps over to the other side.', 'You cannot castle out of check, through an attacked square, or onto one.', 'Only the king’s squares must be safe: the rook may pass an attacked square.', 'En passant: a pawn that jumps two squares past an enemy pawn can be captured as if it moved one, on the very next move only.'],
    steps: [
      {
        phase: 'learn',
        task: 'Castle kingside',
        text: 'Move the king two squares toward the h1 rook (drag it to g1). The rook jumps to f1. Castling brings the king to safety and the rook toward the centre in one move.',
        from: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6'],
        moves: ['O-O'],
      },
      {
        phase: 'try',
        task: 'Castle on the side that is allowed',
        text: 'The bishop on a6 watches f1. A king may not pass through an attacked square, so kingside castling is illegal here. Castle queenside: king to c1, rook to d1.',
        hint: 'Kingside, the king would cross a square the bishop on a6 attacks.',
        fen: 'r3k2r/ppp1qppp/b1n2n2/4p3/4P3/2N1BN2/PPPQ1PPP/R3K2R w KQkq - 0 9',
        moves: ['O-O-O'],
      },
      {
        phase: 'try',
        task: 'Capture en passant',
        text: 'Black has just pushed d7-d5, jumping past your e5 pawn. On this move only, your pawn may capture it as if it had stopped on d6: move your pawn to d6.',
        hint: 'Take the pawn as if it had moved only one square.',
        fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
        moves: ['exd6'],
        done: 'En passant, “in passing”. Wait one move and the chance is gone.',
        why: [{ move: 'e6', text: 'That walks past the pawn. The chance to take en passant lasts this one move only.' }],
      },
      {
        phase: 'solo',
        task: 'Black to move: capture en passant',
        text: 'White has just played c2-c4, jumping past your pawn on d4. Take it as if it had stopped on c3: your pawn goes to c3.',
        hint: 'White’s pawn has just jumped two squares, right past yours.',
        fen: '4k3/8/8/8/2Pp4/8/8/4K3 b - c3 0 1',
        moves: ['dxc3'],
        why: [{ move: 'd3', text: 'The chance to take en passant lasts this one move only, and now it is gone.' }],
      },
      {
        phase: 'solo',
        task: 'Castle on the side that is allowed',
        text: 'Black’s rook controls the open d-file. Castling queenside would carry the king across d1, an attacked square: not allowed. Kingside is safe.',
        hint: 'Which squares does the king cross on each side? Is any of them attacked?',
        fen: '3rk3/ppp2ppp/8/8/8/8/PPP2PPP/R3K2R w KQ - 0 1',
        moves: ['O-O'],
      },
      {
        phase: 'solo',
        task: 'Castle, if the rules allow it',
        text: 'The bishop on e4 attacks b1, but that is the rook’s path, not the king’s. Only e1, d1 and c1 must be safe, so queenside castling is legal.',
        hint: 'Only the squares the king stands on, crosses and lands on must be safe.',
        fen: '4k3/ppp3pp/8/5p2/3Pb3/8/PP2QPPP/R3KBNR w KQ - 0 1',
        moves: ['O-O-O'],
      },
    ],
  },
  {
    id: 'check-mate',
    title: 'Check, mate and stalemate',
    blurb: 'How games end: escaping check, delivering checkmate, and the stalemate trap.',
    takeaways: ['Check: the king is attacked. You must deal with it at once.', 'Three ways out: move the king, block the line, or capture the checking piece.', 'Checkmate: in check with no way out. The game is over.', 'Stalemate: not in check but with no legal move. The game is a draw.'],
    drill: { themes: ['mateIn1'], count: 5, max: 1000 },
    steps: [
      {
        phase: 'learn',
        task: 'Escape the check by capturing',
        text: 'Your king is in check from the queen. The queen stands right next to your king and nothing defends her, so the king can take her.',
        fen: '4k3/8/8/8/8/8/4q3/4K3 w - - 0 1',
        moves: ['Kxe2'],
      },
      {
        phase: 'try',
        task: 'Block the check with a protected piece',
        text: 'The rook checks along the first rank and your king has no square. Put the bishop in the way, on the square your king protects, so the rook cannot simply take it.',
        hint: 'Which square between the rook and your king does your king itself guard?',
        fen: '6k1/5ppp/8/8/8/3B4/5PPP/r5K1 w - - 0 1',
        moves: ['Bf1'],
        why: [{ move: 'Bb1', reply: 'Rxb1#', text: 'The bishop blocks, but nothing guards b1: the rook takes it with mate.' }],
      },
      {
        phase: 'try',
        task: 'Give checkmate',
        text: 'Black’s king is boxed in by its own pawns. A rook on the back rank gives a check that cannot be blocked, captured or escaped.',
        hint: 'The pawns in front of the king are a wall. Check it from behind them.',
        fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
        moves: ['Rd8#'],
        anyMate: true,
        done: 'The back-rank mate. Remember it from both sides.',
      },
      {
        phase: 'solo',
        task: 'Mate the king, without stalemate',
        text: 'A move like Qc7 takes away every square but gives no check. That is stalemate, a draw. Check from the back rank instead: your king guards a7 and b7.',
        hint: 'Your king already guards a7 and b7. Find a check that covers b8.',
        fen: 'k7/8/1K6/2Q5/8/8/8/8 w - - 0 1',
        moves: ['Qc8#'],
        anyMate: true,
      },
      {
        phase: 'solo',
        task: 'Get out of check, and win the rook',
        text: 'Blocking on f1 works, but the knight can simply take the checking rook. Capturing the checker is often the best of the three ways out.',
        hint: 'Can any piece capture the rook that gives check?',
        fen: '6k1/5ppp/B7/8/8/8/2N2PPP/4r1K1 w - - 0 1',
        moves: ['Nxe1'],
        why: [{ move: 'Bf1', text: 'Blocking is legal, but your knight could have taken the rook for free.' }],
      },
      {
        phase: 'solo',
        task: 'Give checkmate with the queen',
        text: 'Your king guards d7, e7 and f7. A queen check along the back rank covers d8 and f8 as well, and the black king has nowhere to go.',
        hint: 'Your king already covers the squares in front of Black’s king.',
        fen: '4k3/8/4K3/8/8/8/8/7Q w - - 0 1',
        moves: ['Qh8#'],
        anyMate: true,
      },
    ],
  },
  {
    id: 'piece-values',
    title: 'What the pieces are worth',
    blurb: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9: count before you capture.',
    takeaways: ['Pawn 1, knight 3, bishop 3, rook 5, queen 9. The king is beyond price.', 'Before capturing, ask: is it defended? What do I lose if they take back?', 'Capture with your cheapest piece first.', 'Trading equal pieces is fine. Giving more than you get needs a reason.'],
    drill: { themes: ['hangingPiece'], count: 4, min: 1150, max: 1450 },
    steps: [
      {
        phase: 'learn',
        task: 'Win the most valuable piece',
        text: 'Your bishop can take a pawn on b5 or a rook on h7. Neither is defended. A rook is worth five pawns.',
        fen: '4k3/7r/8/1p6/8/3B4/6P1/4K3 w - - 0 1',
        moves: ['Bxh7'],
      },
      {
        phase: 'try',
        task: 'Take what is free, not what is guarded',
        text: 'The d5 pawn is protected by the e6 pawn: Qxd5 exd5 loses the queen (9) for a pawn (1). The knight on a4 has no defender.',
        hint: 'Before you capture, ask: who takes back?',
        fen: '4k3/8/4p3/3p4/n7/8/8/3QK3 w - - 0 1',
        moves: ['Qxa4'],
        why: [{ move: 'Qxd5', reply: 'exd5', text: 'The e6 pawn takes back: your queen (9) for a pawn (1).' }],
      },
      {
        phase: 'try',
        task: 'Take back: an even trade',
        text: 'Black’s bishop has just taken your knight. Bishop for knight is three for three, so recapture straight away. Qxf3 keeps your pawns healthy and points the queen at f7.',
        hint: 'Black has just taken one of your pieces. Take back.',
        from: ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'Nc6', 'h3', 'Bxf3'],
        moves: ['Qxf3'],
        alt: ['gxf3'],
      },
      {
        phase: 'solo',
        task: 'Win material: which capture is safe?',
        text: 'The knight on d6 is guarded by the e7 pawn: Rxd6 exd6 gives a rook (5) for a knight (3). The bishop on a1 has no defender.',
        hint: 'Count: what do you win, and what can Black take back?',
        fen: '6k1/4pppp/3n4/8/8/8/5PPP/b2R2K1 w - - 0 1',
        moves: ['Rxa1'],
        why: [{ move: 'Rxd6', reply: 'exd6', text: 'The pawn takes back: a rook (5) for a knight (3) is a bad trade.' }],
      },
      {
        phase: 'solo',
        task: 'Recapture with the right piece',
        text: 'Black’s knight on d5 is guarded by the c6 pawn. Take it with your pawn: after …cxd5 you have given a pawn (1) for a knight (3).',
        hint: 'Capture with your cheapest piece first.',
        fen: '3qk3/pp3ppp/2p5/3n4/4P3/8/PPP2PPP/3QK3 w - - 0 1',
        moves: ['exd5'],
        why: [{ move: 'Qxd5', reply: 'cxd5', text: 'The c6 pawn takes back: your queen (9) for a knight (3).' }],
      },
      {
        phase: 'solo',
        task: 'Win the rook, even if the king takes back',
        text: 'The rook on f7 is guarded by the king, but a rook is worth five and your knight three. Taking it wins two points; the d7 pawn wins only one.',
        hint: 'A rook is worth more than a knight, even when it is defended.',
        fen: '6k1/3p1r1p/6p1/4N3/8/8/5PPP/6K1 w - - 0 1',
        moves: ['Nxf7'],
        why: [{ move: 'Nxd7', text: 'A pawn is worth one. The rook on f7 is worth five, more than your knight.' }],
      },
    ],
  },

  // ------------------------------------------------------------- Club player
  {
    id: 'opening-principles',
    title: 'Opening principles',
    blurb: 'Centre, development, king safety. Three rules that make any opening playable.',
    takeaways: ['Put a pawn or two in the centre.', 'Develop knights and bishops toward the centre before moving any piece twice.', 'Castle early.', 'Do not bring the queen out early: it gets chased and you lose time.'],
    steps: [
      {
        phase: 'learn',
        task: 'Take the centre with a pawn',
        text: 'A centre pawn controls the key squares d5 and e5 (or e5 and c5) and opens lines for your bishop and queen.',
        from: [],
        moves: ['e4'],
        alt: ['d4'],
      },
      {
        phase: 'try',
        task: 'Develop a knight toward the centre',
        text: 'Knights before bishops, and toward the middle. A knight on f3 attacks e5 and guards d4. “A knight on the rim is dim.”',
        hint: 'Bring a knight out toward the middle of the board.',
        from: ['e4', 'e5'],
        moves: ['Nf3'],
        alt: ['Nc3'],
        why: [{ move: 'Na3', text: 'A knight on the rim is dim: from a3 it controls only four squares.' }],
      },
      {
        phase: 'try',
        task: 'Develop a bishop to an active square',
        text: 'Bring the bishop out where it does something: on c4 it aims at f7, on b5 it presses the knight that defends e5.',
        hint: 'Your king’s bishop has an open diagonal. Point it at the centre or at f7.',
        from: ['e4', 'e5', 'Nf3', 'Nc6'],
        moves: ['Bc4'],
        alt: ['Bb5'],
      },
      {
        phase: 'solo',
        task: 'Castle',
        text: 'Two pieces out and the way is clear: castle now, before the centre opens. The king is safe and the rook joins the game.',
        hint: 'Your king still stands in the middle, and the squares beside it are empty.',
        from: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
        moves: ['O-O'],
      },
      {
        phase: 'solo',
        task: 'Develop with a threat to the queen',
        text: 'Black’s queen came out on move two. Develop a knight that attacks her: you gain a piece, and Black spends another move running.',
        hint: 'The black queen stands in the open. Develop a piece that attacks her.',
        from: ['e4', 'd5', 'exd5', 'Qxd5'],
        moves: ['Nc3'],
        done: 'Development with tempo: the punishment for an early queen.',
      },
      {
        phase: 'solo',
        task: 'Black to move: take your share of the centre',
        text: 'White’s pawn on e4 claims the centre. Answer in kind: …e5 or …d5 puts a black pawn in the middle, and …c5 hits d4 from the side.',
        hint: 'Put a pawn on a centre square, or hit one.',
        from: ['e4'],
        moves: ['e5'],
        alt: ['d5', 'c5', 'e6', 'c6'],
      },
    ],
  },
  {
    id: 'blunder-check',
    title: 'The blunder check',
    blurb: 'Before every move: what does my opponent threaten? Stop the trick before it happens.',
    takeaways: ['After every opponent move, ask: what does it attack? What does it threaten next?', 'Then check your own move: does it leave anything hanging, or allow a check?', 'Defend the threat first. Counter-attack only if yours is faster.'],
    drill: { themes: ['defensiveMove'], count: 4, max: 1450 },
    steps: [
      {
        phase: 'learn',
        task: 'Stop the mate on f7',
        text: 'White’s queen and bishop both hit f7, and only your king defends it: Qxf7 would be mate. Block the queen with g6, which attacks her too, or add a defender to f7.',
        from: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4'],
        moves: ['g6'],
        alt: ['Qe7', 'Qf6', 'Nh6'],
        done: 'Scholar’s mate stopped. Now the queen must move and you develop with gain of time.',
        why: [{ move: 'Nf6', reply: 'Qxf7#', text: 'The knight attacks the queen, but it does not guard f7: Qxf7 is mate.' }],
      },
      {
        phase: 'try',
        task: 'Your queen is attacked: put her somewhere safe',
        text: 'The knight on c6 hits your queen on d4. She must move, to a square where no piece can hit her again with a gain of time. On d5, for example, …Nf6 would chase her once more.',
        hint: 'Where can the queen stand without being chased again next move?',
        from: ['e4', 'e5', 'd4', 'exd4', 'Qxd4', 'Nc6'],
        moves: ['Qe3'],
        alt: ['Qa4', 'Qd3', 'Qc4', 'Qd2', 'Qd1'],
        done: 'Safe. Now ask the same question after every move.',
      },
      {
        phase: 'try',
        task: 'Stop the mate on h2',
        text: 'Black’s queen and bishop both aim at h2: …Qxh2 would be mate. Bring the knight to f3, where it guards h2 and attacks the queen. Pushing h3 or g3 also blocks the attack.',
        hint: 'Count the black pieces aiming at h2.',
        fen: 'r4rk1/ppp2ppp/3b1n2/3p4/7q/3P4/PPPN1PPP/R1BQ1RK1 w - - 0 9',
        moves: ['Nf3'],
        alt: ['h3', 'g3'],
      },
      {
        phase: 'solo',
        task: 'What does Black threaten? Stop it',
        text: 'Black’s rook owns the open d-file, and your king is walled in by its own pawns: …Rd1 would be mate. Give the king an escape square, or bring the queen back to cover the back rank.',
        hint: 'Look at Black’s rook, then at your back rank.',
        fen: '3r2k1/1Q3ppp/8/8/8/8/PP3PPP/6K1 w - - 0 1',
        moves: ['h3'],
        alt: ['g3', 'h4', 'Kf1', 'f3', 'f4', 'g4', 'Qf3', 'Qb3', 'Qb5', 'Qa6'],
        why: [{ move: 'a3', reply: 'Rd1#', text: 'A move without looking at the threat: the rook mates on d1.' }],
      },
      {
        phase: 'solo',
        task: 'Black to move: stop the attack on f7',
        text: 'The queen on f3 and the bishop on c4 both aim at f7, and only your king guards it. …Nf6 blocks the queen and develops a piece at the same time.',
        hint: 'Two white pieces aim at the same square beside your king.',
        from: ['e4', 'e5', 'Bc4', 'Nc6', 'Qf3'],
        moves: ['Nf6'],
        alt: ['Qf6', 'Qe7', 'f5', 'Nh6'],
        why: [{ move: 'Bc5', reply: 'Qxf7#', text: 'A natural developing move, but f7 is still guarded only by the king: Qxf7 is mate.' }],
      },
    ],
  },
  {
    id: 'pins-skewers',
    title: 'Pins and skewers',
    blurb: 'Line up two pieces on one line: the one in front cannot move (a pin), or must move and give up the one behind (a skewer).',
    takeaways: ['A pin: the piece in front cannot move without exposing something more valuable behind it.', 'Pinned to the king, it cannot move at all. Attack it again, with something cheap.', 'A skewer: check or attack the valuable piece in front; when it moves, take the one behind.', 'Kings and queens on the same line as your rook or bishop are the signal.'],
    drill: { themes: ['pin', 'skewer'], count: 5, max: 1300 },
    steps: [
      {
        phase: 'learn',
        task: 'Attack the pinned knight with a pawn',
        text: 'Your bishop on b5 pins the knight on c6 to the black king: the knight may not move. Push d4-d5 and the pawn attacks it. A pawn for a knight is a fine trade for you.',
        arrows: [['d4', 'd5'], ['b5', 'e8']],
        fen: '4k3/pp3ppp/2n5/1B6/3P4/8/PP3PPP/4K3 w - - 0 1',
        moves: ['d5'],
      },
      {
        phase: 'try',
        task: 'The bishop is pinned: win it',
        text: 'Your rook on e1 pins the bishop on e6 to the king. Taking it with the rook loses the exchange (fxe6). Attack it with the d-pawn instead: the bishop cannot run.',
        hint: 'The bishop cannot move. Attack it with your cheapest piece.',
        fen: '4k3/pp3ppp/4b3/8/3P4/8/5PPP/4R1K1 w - - 0 1',
        moves: ['d5'],
        why: [{ move: 'Rxe6+', reply: 'fxe6', text: 'The rook takes the bishop, but the f7 pawn takes back: five for three.' }],
      },
      {
        phase: 'try',
        task: 'Skewer the king and the queen',
        text: 'The black king and queen stand on the same file. Check the king along it: the king must step off the file, and the queen behind it is yours.',
        hint: 'Check the king along a line that also runs through the queen.',
        fen: '4q3/8/8/8/4k3/8/8/K6R w - - 0 1',
        moves: ['Re1+'],
        why: [{ move: 'Rh4+', text: 'Check, but nothing stands behind the king on that rank.' }],
      },
      {
        phase: 'solo',
        task: 'Skewer the king and the rook',
        text: 'Bishop to f3 gives check along the long diagonal. The rook on a8 stands behind the king on the same line, so when the king moves the rook falls.',
        hint: 'Find a check along a diagonal that has a black piece behind the king.',
        fen: 'r7/8/8/3k4/8/8/8/3B2K1 w - - 0 1',
        moves: ['Bf3+'],
        why: [{ move: 'Bb3+', text: 'Check, but nothing stands behind the king on that diagonal.' }],
      },
      {
        phase: 'solo',
        task: 'Win the queen with a pin',
        text: 'Bishop to c4 lines up the queen and the king on one diagonal. The queen cannot step aside, and if she takes the bishop the b3 pawn takes her.',
        hint: 'Your bishop can line up the queen and the king on one diagonal.',
        fen: '6k1/6pp/8/3q4/8/1P6/4BPPP/6K1 w - - 0 1',
        moves: ['Bc4'],
        why: [{ move: 'Bf3', text: 'That only chases the queen, and she steps away. A pin keeps her stuck.' }],
      },
      {
        phase: 'solo',
        task: 'Pin the queen to the king',
        text: 'Rook to e1 pins the queen on e5 to the king on e8. The rook is guarded by your king, so …Qxe1+ Kxe1 gives a queen for a rook.',
        hint: 'Put a rook on the file where the queen stands in front of her king.',
        fen: '4k3/ppp3pp/8/4q3/8/8/PPP2KPP/R7 w - - 0 1',
        moves: ['Re1'],
      },
    ],
  },

  // ------------------------------------------------------------- Patterns & plans
  {
    id: 'mating-patterns',
    title: 'Mating patterns',
    blurb: 'Six pictures every attacker carries in their head: smothered, Arabian, Opera, Anastasia, Boden and the epaulette.',
    takeaways: ['A king hemmed in by its own pieces needs only one checking piece to be mated.', 'Learn the picture, not the moves: knight plus rook, two bishops, queen in front of a boxed king.', 'Look at which squares around the king are already taken before you search for checks.'],
    drill: { themes: ['smotheredMate', 'arabianMate', 'backRankMate', 'anastasiaMate', 'doubleBishopMate', 'epauletteMate'], count: 5, max: 1400 },
    steps: [
      {
        phase: 'learn',
        task: 'Smothered mate',
        text: 'The king is surrounded by its own rook and pawns. A knight check needs no help when the king has nowhere to go.',
        fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',
        moves: ['Nf7#'],
        anyMate: true,
      },
      {
        phase: 'try',
        task: 'Arabian mate',
        text: 'Rook and knight in the corner: the knight on f6 guards h7 and g8, so the rook can check from right next to the king.',
        hint: 'The knight on f6 guards the rook’s landing square.',
        fen: '7k/1R6/5N2/8/8/8/8/6K1 w - - 0 1',
        moves: ['Rh7#'],
        anyMate: true,
      },
      {
        phase: 'try',
        task: 'Opera mate',
        text: 'The bishop on g5 guards d8 and e7. A rook check on d8 is protected, the f7 pawn and f8 bishop block the rest.',
        hint: 'The bishop on g5 already guards d8 and e7.',
        fen: '4kb2/5p2/8/6B1/8/8/8/3R2K1 w - - 0 1',
        moves: ['Rd8#'],
        anyMate: true,
      },
      {
        phase: 'solo',
        task: 'Anastasia’s mate',
        text: 'The knight on e7 covers g8 and g6; the g7 pawn blocks the rest. A rook on the h-file finishes.',
        hint: 'The knight already guards the king’s escape squares. Check along the edge.',
        fen: '8/4N1pk/8/8/8/8/5K2/R7 w - - 0 1',
        moves: ['Rh1#'],
        anyMate: true,
      },
      {
        phase: 'solo',
        task: 'Boden’s mate',
        text: 'Two bishops on crossing diagonals. The f4 bishop covers b8 and c7; the other bishop checks from a6.',
        hint: 'One bishop already covers b8 and c7. The other gives check.',
        fen: '2kr4/p2n4/2p5/8/5B2/8/4B3/6K1 w - - 0 1',
        moves: ['Ba6#'],
        anyMate: true,
      },
      {
        phase: 'solo',
        task: 'Epaulette mate',
        text: 'Black’s rooks sit on either side of the king like shoulder straps and take away its squares. A queen check from in front ends it.',
        hint: 'The rooks beside the king take its squares. Check it from straight in front.',
        fen: '3rkr2/8/8/8/8/8/Q7/6K1 w - - 0 1',
        moves: ['Qe6#'],
        anyMate: true,
      },
    ],
  },
  {
    id: 'discovered-attacks',
    title: 'Discovered attacks',
    blurb: 'Move one piece out of the way and the piece behind it attacks. Two threats in one move, often with check.',
    takeaways: ['A discovered attack: the piece that moves uncovers an attack by the piece behind it.', 'The moving piece should make its own threat, best of all a check: then there are two at once.', 'A discovered check lets the moving piece go anywhere, even into attack.', 'Pieces facing each other attack each other: only a check makes your attack come first.'],
    drill: { themes: ['discoveredAttack', 'discoveredCheck'], count: 5, min: 1000, max: 1500 },
    steps: [
      {
        phase: 'learn',
        task: 'Move the knight with check, win the queen',
        text: 'Your queen and Black’s queen face each other on the d-file, with your knight between. Knight to f5 gives check and opens the file: Black must answer the check, and your queen takes hers.',
        arrows: [['d4', 'f5'], ['d1', 'd8']],
        fen: '3q4/5pkp/8/8/3N4/8/5PPP/3Q2K1 w - - 0 1',
        moves: ['Nf5+', 'Kg8', 'Qxd8#'],
        why: [{ move: 'Ne6+', reply: 'fxe6', text: 'That opens the file too, but the f7 pawn takes your knight first. On f5 nothing can take it.' }],
      },
      {
        phase: 'try',
        task: 'Win the queen with a discovered check',
        text: 'The bishop is the only thing between your rook and the black king. Move it anywhere and it is check, so let it take something on the way.',
        hint: 'Your bishop blocks your rook’s check. Where can it go to take something?',
        fen: '4k3/7q/8/8/4B3/8/8/4R1K1 w - - 0 1',
        moves: ['Bxh7'],
        alt: ['Bg6+'],
        done: 'Black must answer the check first, so the queen is lost.',
      },
      {
        phase: 'solo',
        task: 'Uncover the rook, with check',
        text: 'Your rook and Black’s queen face each other: whoever moves first takes. Bishop takes h7 with check, so Black has no time, and then the rook takes the queen.',
        hint: 'Rook and queen face each other. Move the bishop out of the way with check.',
        fen: '3q2k1/5ppp/8/8/8/3B4/5PPP/3R2K1 w - - 0 1',
        moves: ['Bxh7+', 'Kxh7', 'Rxd8'],
        why: [{ move: 'Bc4', reply: 'Qxd1+', text: 'Your rook attacks the queen, but the queen attacks your rook too: she takes first, with check.' }],
      },
      {
        phase: 'solo',
        task: 'Discovered check, and the knight hits the queen',
        text: 'Every knight move gives check from the rook on e1. Pick the square that also attacks the queen: c6. Black must answer the check, and the knight takes the queen.',
        hint: 'Any knight move gives check. Which square also attacks the queen?',
        fen: '1q2k3/5ppp/8/4N3/8/8/5PPP/4R1K1 w - - 0 1',
        moves: ['Nc6+', 'Kf8', 'Nxb8'],
        why: [{ move: 'Nxf7+', reply: 'Kxf7', text: 'Discovered check, but the king simply takes the knight.' }],
      },
    ],
  },
  {
    id: 'opposition',
    title: 'Kings and pawns: the opposition',
    blurb: 'In pawn endings a single tempo decides. Learn to take the opposition, defending and attacking, and to judge a pawn race at a glance.',
    takeaways: ['Opposition: kings facing each other with one square between. The side that must move gives way.', 'The defender stays in front of the pawn and takes the opposition.', 'The attacker leads with the king and keeps the pawn back until the king has made way.', 'The square of the pawn tells you at a glance whether a king can catch it.'],
    drill: { themes: ['pawnEndgame'], count: 4, min: 950, max: 1450 },
    steps: [
      {
        phase: 'learn',
        task: 'Take the opposition (defending)',
        text: 'If White’s king reaches c6, d6 or e6, the pawn queens. Step straight in front of White’s king, with one square between. Now White must give way, and you shadow every step.',
        fen: '3k4/8/8/3K4/3P4/8/8/8 b - - 0 1',
        moves: ['Kd7'],
        done: 'Any other move lets White’s king onto the sixth rank and the pawn queens.',
      },
      {
        phase: 'try',
        task: 'Take the opposition (attacking)',
        text: 'Now you are the attacker. Lead with the king, not the pawn: step right in front of Black’s king with one square between. Black must give way and your king walks forward.',
        hint: 'Lead with the king, not the pawn.',
        fen: '8/8/3k4/8/2K5/8/3P4/8 w - - 0 1',
        moves: ['Kd4'],
        done: 'The only winning move. Every other move, pawn pushes included, lets Black hold the draw.',
        why: [{ move: 'd4', reply: 'Kc6', text: 'The pawn goes first, and Black’s king keeps the opposition in front of it: a draw.' }],
      },
      {
        phase: 'solo',
        task: 'Step into the square of the pawn',
        text: 'Draw a square from the pawn to its queening rank: a4-d4-d8-a8. If your king can step inside it, it catches the pawn.',
        hint: 'Draw a box from the pawn to its queening square. Can your king get inside?',
        fen: '8/8/8/4k3/P7/8/8/6K1 b - - 0 1',
        moves: ['Kd5'],
        alt: ['Kd6', 'Kd4'],
      },
      {
        phase: 'solo',
        task: 'Hold the draw: take the opposition',
        text: 'The same picture one file over. Stand straight in front of White’s king with one square between, and White must give way.',
        hint: 'Face White’s king, one square between.',
        fen: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1',
        moves: ['Ke7'],
      },
      {
        phase: 'solo',
        task: 'Catch the pawn',
        text: 'The square of the b3 pawn runs b3-g3-g8-b8. Your king on h4 is one step outside it: step in, and the pawn can never outrun you.',
        hint: 'Draw the pawn’s square. Which step brings your king inside it?',
        fen: '8/8/8/8/7k/1P6/8/6K1 b - - 0 1',
        moves: ['Kg5'],
        alt: ['Kg4', 'Kg3'],
      },
    ],
  },

  // ------------------------------------------------------------- Advanced
  {
    id: 'classic-sacrifices',
    title: 'Classic sacrifices',
    blurb: 'Give material to win more: the queen sacrifice before a smothered mate, the Greek gift, a rook that drags the king into a fork, and Légal’s mate.',
    takeaways: ['Forcing moves first: checks, captures, threats, in that order.', 'A sacrifice is a calculation, not a hope. See the end of the line before you give anything.', 'Attraction: a sacrifice can drag the king onto the square where it is forked or mated.'],
    drill: { themes: ['sacrifice', 'attraction'], count: 5, min: 1300, max: 1700 },
    steps: [
      {
        phase: 'learn',
        task: 'Sacrifice the queen, mate with the knight',
        text: 'Both your queen and knight hit g8. Check there: the king cannot take, so the rook must, and then it smothers its own king.',
        fen: 'r6k/6pp/7N/8/2Q5/8/8/6K1 w - - 0 1',
        moves: ['Qg8+', 'Rxg8', 'Nf7#'],
        done: 'Philidor’s legacy: the oldest smothered mate on record.',
      },
      {
        phase: 'try',
        task: 'The Greek gift',
        text: 'The classic bishop sacrifice on h7. Bishop takes with check, the knight jumps to g5, and the queen joins on h5. The pawn on e5 keeps a black knight off f6, and the bishop on b4 is too far away to help.',
        hint: 'Which black pawn is guarded only by the king?',
        fen: 'r1bq1rk1/pppn1ppp/2n1p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQ1RK1 w - - 0 8',
        moves: ['Bxh7+', 'Kxh7', 'Ng5+'],
        done: 'The queen comes to h5 next, and Black’s king has no safe square left.',
      },
      {
        phase: 'solo',
        task: 'Drag the king into a fork',
        text: 'Rook to f8 is check, and the king must take it. Now the king stands on f8, and knight to d7 checks it and attacks the queen on b6 at once.',
        hint: 'Can you force the king onto a square your knight can fork from d7?',
        fen: '6k1/6pp/1q6/4N3/8/8/6PP/5R1K w - - 0 1',
        moves: ['Rf8+', 'Kxf8', 'Nd7+', 'Ke7', 'Nxb6'],
        why: [{ move: 'Nd7', text: 'The knight attacks the queen, but she simply steps away. First drag the king to f8.' }],
      },
      {
        phase: 'solo',
        task: 'Légal’s mate: give up the queen',
        text: 'The bishop on g4 pins your knight to the queen, or seems to. Take on e5 anyway: if Black grabs the queen, Bxf7+ and Nd5 mate.',
        hint: 'The pin is not real if giving up the queen leads to mate.',
        from: ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6'],
        moves: ['Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'],
        done: 'Légal’s mate, from 1750. Three minor pieces beat a queen.',
      },
    ],
  },
]

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id)
