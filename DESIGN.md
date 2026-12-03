# DESIGN.md — Chess, editorial brutalist poster

Generated with ui-ux-pro-max (`--design-system "chess game website editorial brutalist poster"`,
variance 9 / motion 2 / density 5, stack `react` + `html-tailwind`), then constrained to the
poster reference. Where the tool and the reference disagreed, the reference wins.

Style match: **Brutalism** (raw, stark, high contrast, visible borders, asymmetric).
Accessibility profile from the tool: low risk, but it *requires* text contrast 4.5:1,
full keyboard operation, visible focus, and reduced-motion support. Those four are non-negotiable
below.

---

## 1. Idea

A Swiss poster that happens to be playable. Paper, ink, one drop of red. The page is set like a
printed sheet: a huge condensed headline, a strict column grid broken on purpose, tiny mono
annotations pinned to the corners, crosshair registration marks, and a king cut down the middle,
half light / half dark.

Nothing is decorated. Everything is typeset.

## 2. Palette (locked)

| Token | Hex | Role |
|---|---|---|
| `--paper` | `#E8E4DC` | Page background, light squares, light pieces |
| `--ink` | `#111111` | Text, rules, dark squares, dark pieces, dark panels |
| `--accent` | `#B3201E` | **Only**: last-move squares, selected square, legal-target marks, king in check, the eval marker, a clock under 20 s, and in a review the blunder marks (`??` in the list, squares on the graph, the current blunder's fill, the blunder badge on the board). Nothing else, including the split king, and no other review grade. |
| `--paper-2` | `#DAD5CB` | Hairline fills on paper (hover on light squares, move-list rules) |
| `--ink-2` | `#2A2927` | Hover on dark squares, secondary dark surfaces |
| `--ink-mute` | `#5C5955` | Muted mono labels on paper (5.49:1) |
| `--paper-mute` | `#A8A49B` | Muted mono labels on ink (≥ 4.5:1) |
| `--grain` | SVG feTurbulence, 4–6% opacity | Paper grain overlay, never on the board |

Measured contrast (WCAG 2.2):

| Pair | Ratio | Use |
|---|---|---|
| ink on paper | 14.89 | all body & headline text |
| paper on ink | 14.89 | text on dark panels |
| red on paper | 5.27 | red text allowed (AA) |
| paper on red | 5.27 | cream text on red fill allowed |
| red on ink | 2.83 | **forbidden for text**; red on ink only as a ≥ 3px non-text marker |
| ink-mute on paper | 5.49 | mono micro-copy |

Rules:
- Red is a signal, not a brand colour. If red appears in a place that is not last-move,
  selection, check, or the eval marker, it is a bug.
- No greys other than the four listed. No gradients. No shadows. No rounded corners (0px).
- Dark mode: none. The poster is paper. `color-scheme: light` is declared.

## 3. Typography (locked)

| Role | Font | Weight | Size / tracking | Case |
|---|---|---|---|---|
| Display headline | **Anton** | 400 (single weight) | `clamp(4.5rem, 15vw, 15rem)`, line-height 1.0 (caps that wrap never go under 1.0), tracking −0.005em | UPPER |
| Section headline | Anton | 400 | `clamp(2.25rem, 4.5vw + 0.5rem, 4.75rem)`, line-height 1.0 | UPPER |
| Body | IBM Plex Sans | 400 / 500 | 16px (1rem) – 18px, line-height 1.5, max 62ch | Sentence |
| Micro-copy | **IBM Plex Mono** | 400 / 500 | 11px – 12px, line-height 1.4, tracking **+0.14em** | UPPER |
| Move list / clock | IBM Plex Mono | 400 / 500 | 13px – 14px list, `clamp(1.75rem, 4vw, 2.5rem)` clock, `font-variant-numeric: tabular-nums` | — |
| Board coordinates | IBM Plex Mono | 500 | 10px – 11px, tracking +0.08em | lower a–h, 1–8 |

Fallbacks: Anton → "Bebas Neue" → Impact → sans-serif condensed. IBM Plex Mono → ui-monospace.
Fonts are loaded from Google Fonts with `display=swap`; `size-adjust` fallback metrics are set
so the headline does not reflow on load.

Micro-copy convention: `LABEL — VALUE` with a short dash (U+2014 with hair spaces, rendered as
`—`), e.g. `MOVE — 14`, `CLOCK — 05:00`, `WHITE — YOU`. Never a colon.

Body text minimum 16px. Micro-copy may go to 11px only in mono, uppercase, high contrast.

## 4. Spacing & grid

Base unit 4px. Scale: `4 8 12 16 24 32 48 64 96 128 192`.

- Page gutter: 16px (≤ 640), 24px (641–1024), 40px (> 1024).
- Poster grid: 12 columns on desktop, 6 on tablet, 4 on mobile. Gap 16px / 24px.
- Rules (lines) are 1px ink at 100% opacity, or 2px for the major frame. Rules are the only
  "container" style; no cards, no boxes with fills except pure ink panels.
- Asymmetry: the headline block is offset (cols 1–9 top-left), the king sits cols 8–12
  bottom-right overlapping the headline baseline. Corner micro-copy occupies the four corners of
  the frame at a fixed 16px/24px inset.
- Crosshair ornament: 16×16, 1px ink, with a 3px gap at centre. Used at grid intersections and
  frame corners only. Max four per view.

## 5. Components

### Board
- 8×8, square, `min(92vw, 560px)` on mobile, up to 640px on desktop, never smaller than 320px.
- Light squares `--paper`, dark squares `--ink`. Flat. No texture on the board.
- Pieces: original silhouette SVGs on a 45×45 grid. Light pieces: fill `--paper`, stroke `--ink`
  1.6px. Dark pieces: fill `--ink`, stroke `--paper` 1.6px. The stroke is what makes a dark piece
  readable on a dark square, so it is always present.
- Piece scale: 82% of the square.
- Square states (drawn as inset rules so the colour reads on both square tones):
  - last move: 3px inset `--accent` rule + 18% `--accent` fill on paper squares. On ink squares
    the rule carries a 1px `--paper` edge outside it (red on ink is 2.83:1; the paper edge is
    what makes the mark pass 3:1) and the fill is 30%.
  - selected: 4px inset `--accent` rule, same paper edge on ink squares.
  - legal target: a 28% `--accent` square (empty) with a 2px `--paper` halo on ink squares;
    a 4px `--accent` ring (capture) with the paper edge on ink squares.
  - check: the king's square fills `--accent` mixed 80% with paper, identical on both square
    tones, so it is the brightest thing on the board. The king keeps its stroke.
  - keyboard focus: a 3px ring inset 3px from the square's edge (`outline-offset: −6px`),
    `--ink` on paper squares, `--paper` on ink squares. The gap is what separates the ring
    from the four neighbouring squares. Sits above every other state.
- Coordinates: inside the board, bottom row + left file, mono, never under 10px (11px at
  80px squares), colour inverted to the square.
- Touch target: on phones the board runs edge to edge inside its 2px frame (44px squares at a
  375px viewport, 38px at 320px). WCAG 2.2 Target Size AA (24px) is met everywhere.
- Interaction: tap-to-move (tap origin, tap destination) is the primary pattern. Drag is an
  enhancement for mouse and pen only, never the only way (WCAG 2.5.7); on touch the board
  keeps `touch-action: pan-y` so a swipe still scrolls the page. Tapping the selected piece
  again deselects it, by pointer and by Enter alike. Keyboard: Tab to the board,
  arrows move a cursor, Enter/Space select & move, Esc cancels, each square is a `gridcell`
  with an `aria-label` like "e4, white knight".
- Promotion: four pieces stacked over the destination file, one square wide, hanging from the
  promotion rank. Focus moves into it, Tab cycles inside it, Escape or a tap elsewhere cancels,
  and focus returns to the destination square afterwards.
- Game over: an ink card over the board, Anton headline (`WHITE WINS`, `DRAW`), mono reason,
  one `New game` button that takes focus.

### Move list
- Mono 13–14px, two columns (white / black) per move row, move number in `--ink-mute`.
- Current move: `--ink` fill, `--paper` text. No red.
- Scrolls inside a 1px-ruled column; newest move auto-scrolled into view.

### Clock
- Anton or mono? **Mono**, tabular numerals, `clamp(1.75rem, 4vw, 2.5rem)`.
- Active side: ink fill, paper text. Inactive: paper, ink text. Under 20s: text turns `--accent`
  on paper (5.27:1) — the fourth allowed red (it is a "check"-class warning). Below 10s, also a
  slow 1Hz opacity pulse unless reduced motion.

### Evaluation bar
- Vertical, 12px wide on desktop (full board height), horizontal 8px tall above the board on
  mobile. Two fills: ink (black's share) and paper (white's share), with a 1px ink frame.
- The 50% mark is a 2px `--accent` tick. The bar is driven by an `EngineAdapter`; Stockfish
  19 lite runs in a Web Worker (`VITE_ENGINE_WORKER`). Without it the `NullEngine` returns
  `null` and the bar rests at 50% with the red marker. The fill moves with `transform` only.
- `role="meter"`, `aria-valuemin/-max/-now`, `aria-label="Evaluation"`.

### Buttons
- Primary: ink fill, paper text, mono uppercase 12px, 44px min height, 1px ink border.
- Secondary: paper fill, ink text, 1px ink border.
- Hover: swap fill/text (instant, 0ms is allowed by the style; we use 120ms for comfort).
- Focus-visible: 3px ink outline offset 3px (on ink buttons: 3px paper outline offset −6px inside
  a 1px frame so it reads).
- Disabled: 55% opacity, cursor `not-allowed`, the native attribute.
- Destructive controls (`New game` mid-game, `Resign`) arm on the first press and fire on the
  second within 4 s; the armed state is an ink fill and the label says `Confirm …`.

### Games index (Chess.com archive)
- Rows parted by hairlines, 64px minimum, the whole row one link. Columns on desktop: date (mono
  muted), outcome (Anton, `WIN` / `LOSS` / `DRAW`, loss in `--ink-mute`), who (mono, two lines),
  meta (mono muted). On phones the outcome moves to the right edge and the rest stacks.
- Player card: name in Anton, ratings as four figures with their records, parted by hairlines.
- One `<select>` for the month, mono, zero radius, an ink chevron.
- 50 rows at a time; a quiet "Show more" button after that.

### Review (analysis page)
- Same frame as the play page. The side column holds, top to bottom: far player with accuracy,
  the evaluation graph, the status line (move, judgement, best move, score), the annotated move
  list, the near player with accuracy, the controls.
- Evaluation graph: 120px tall, ink box, paper area from the floor up to White's winning
  chances, a 1px red line at even, 6px red squares with a paper edge on blunders, a paper-and-ink
  cursor at the current ply, a mono tooltip. Click seeks. The move list is its table.
- Judgement marks in the move list: `!!` brilliant (ink tile), `!` great, `?!` inaccuracy,
  `?` mistake (underlined), `×` miss, `??` blunder (red); best, great and brilliant in weight 500;
  book moves in `--ink-mute` with an inline open-book glyph. Excellent and good carry no mark.
- Accuracy is set like a clock: mono, tabular, ruled box, with `acc` as its unit. It counts up
  from zero (1.1 s, ease-out cubic) when a review lands, then settles with one 1.06 pulse.
- The far/near player line lists only the grades that happened, good news first:
  `1 brilliant — 2 great — 1 blunder`, or `no mistakes`.
- The bottom-left corner names the game's opening (`OPENING — C41 PHILIDOR DEFENSE`) once graded.

### Review grades (added 2026-11-02)

Ten grades, decided in this order (`src/analysis/review.ts`):

| Grade | Rule |
|---|---|
| book | the position after the move is on a named line of the lichess `chess-openings` set (CC0), and every move before it was book |
| brilliant | best or excellent, offers ≥ 2 pawns of material (static exchange on the moved piece, or a piece newly left en prise), mover was < 95% before and ≥ 50% after |
| great | the engine's first choice with its second choice ≥ 15 points worse (MultiPV 2); not mate in one, a recapture, a reply to check, or taking material the opponent just blundered |
| miss | an inaccuracy or worse right after the opponent's mistake (≥ 20 points), mover still ≥ 35% |
| best / excellent / good | engine's first choice / < 3 points lost / < 10 |
| inaccuracy / mistake / blunder | ≥ 10 / ≥ 20 / ≥ 30 points of winning chances lost |

### Grade icons (revised 2026-11-02, at the user's request)
The user could not pick out the paper/ink tiles and chose Chess.com's convention instead. This is
a deliberate, scoped exception to §2: a **grade scale** of ten colours, used only on grade icons,
grade markers on the graph, the best-move arrow and engine-line chips. Nowhere else.

| Grade | Token | Hex | Mark |
|---|---|---|---|
| brilliant | `--grade-brilliant` | #26C2A3 | `!!` |
| great | `--grade-great` | #749BBF | `!` |
| best | `--grade-best` | #81B64C | star |
| excellent | `--grade-excellent` | #81B64C | thumb |
| good | `--grade-good` | #95B776 | tick |
| book | `--grade-book` | #A88865 | open book |
| inaccuracy | `--grade-inaccuracy` | #F7C631 | `?!` |
| mistake | `--grade-mistake` | #FFA459 | `?` |
| miss | `--grade-miss` | #FF7769 | × |
| blunder | `--grade-blunder` | #FA412D | `??` |

- A disc (the one place with a radius), white mark, sized by `--g`. The colour is never the only
  channel: every icon sits next to the grade's name or carries it as its accessible label.
- Shown on the board (46% of a square, hung off the destination square, 2px paper ring), beside
  every move in the list and the variation, large (2.4rem) in the verdict line, and in the
  per-player tally table under the review. Moves still waiting for the engine show a dashed ring.
- Text set in a grade colour is mixed ≥ 45% with ink so it keeps 4.5:1 on paper.

### Explore and best moves
- The review board is live: any move from any position opens a variation from that point; the
  game's own move simply steps forward. A paper-2 box lists the variation with its grades and a
  `Back to game` button; Escape or Left at its start also returns.
- Positions the review did not see are analysed live (depth 16, two lines) and graded the same way.
- `Best move — on/off` toggles the arrows: the first choice as a thick green arrow, the second
  as a thinner blue one. The two engine lines sit under the verdict; pressing one plays its move.
- Left/Right always step the game after a mouse click on the board; the board keeps them for its
  own cursor only when it was reached with Tab.

### Learn (added 2026-11-02)
- `/learn` hub: four doors (puzzles, openings, middlegame, endgames) in a 2×2 ruled grid,
  Anton titles, progress line in mono.
- Lists (`.rows`): hairline rows, a mono key column, Anton title, plain body, a ruled state tag.
- Trainers reuse the play frame. The side column holds: a big `.prompt` (Anton, green when
  solved, red and one shudder when a move is refused), notes, then controls.
- Refused moves snap back and flash a mistake icon on the square they tried.
- Roadmap (added 2026-11-04): `/learn/roadmap` lists four stages, each an ordered path of
  steps (lesson, puzzle set, endgame drill, opening, puzzle rating). A 2px ink rule runs down
  the path; each step has an 18px square mark, ink-filled with a tick when done. The next step
  is the one inverted row (ink fill, paper text). Stages not yet reached show an outlined Anton
  numeral. Progress bars are flat 8px ruled meters in ink. No red anywhere on the roadmap.
- The hub leads with an ink roadmap panel (next step, meter, Continue) above the trainer doors;
  the first door spans both columns.
- Step lessons (`/learn/lessons/:id`) use the trainer frame with numbered step pips grouped by phase (see §18).

### Crosshair / ornament
- Pure CSS or inline SVG, `aria-hidden`.

## 6. Motion

Motion dial 5/10 (raised from 2 on 2026-11-02 at the user's request: play should feel physical,
a review should feel like a reveal). Still transform and opacity only, still no scroll animation.

- Page load: headline and king fade/rise 12px over 350ms `cubic-bezier(.2,.7,.2,1)`, staggered
  60ms. That is the only reveal. No scroll-triggered animation.
- Selected piece: lifts (−4% y, scale 1.07) over 120ms.
- Piece move, 200ms (`--dur-move`): picked up at scale 1.08, carried, set down with a 0.95 press,
  released. The board diffs the two positions, so castling moves both pieces, en passant takes
  the right pawn, promotion slides the new piece from the pawn's square, and stepping back
  through a review runs the move in reverse (the taken piece fades back in). A jump of more than
  one move cuts. A piece dropped by drag does not slide.
- Capture: the taken piece shrinks to 0.5 with a −14° turn and fades, starting as the attacker lands.
- Check: the king flinches (three damped shakes, 420ms) and a 1/16-square ink ring closes on it once.
- Checkmate: the mated king falls on its side (760ms, a small bounce) and stays down; the result
  card rises 14px after 700ms so the fall is seen first.
- Legal targets scale in over 120ms; capture rings fade in from 1.25.
- Promotion chooser drops 10px into place.
- Grade badge: pops from 0 with a −20° turn to 1.16, settles (380ms), after the move lands.
  Brilliant throws eight rules out from the square and the glyph glints; great throws eight
  short ones; blunder shudders once.
- Hover: 120ms colour swap.
- `@media (prefers-reduced-motion: reduce)`: all durations → 0ms, pulse off, pieces jump,
  ghosts and rays are not drawn, badges appear without the pop. Sound is unaffected (it has its
  own switch).
- No parallax, no scroll-jacking, no marquee.

### Sound (added 2026-11-02)

All synthesised with Web Audio in `src/sound/sounds.ts`; no audio files. A move is a short
band-passed noise burst (the click of felt on wood) over a falling sine body (the board).

| Event | Sound |
|---|---|
| move | one knock |
| capture | brighter, louder knock and a second small knock 22ms later |
| castle | two knocks 95ms apart |
| check | knock and an A5 bell |
| promote | knock and a rising E5–B5 |
| new game | G4–D5 bells |
| game over | G5–E5–C5 bells, after the mating move |
| clock under 10s | a dry tick each second |
| brilliant | a C-major run of four bells with air on top |
| great | E5–B5 bells |
| best | one G5 bell |
| book | a turned page (noise sweep) |
| inaccuracy / mistake | one dull D4 / falling E4–C4 |
| miss | a falling whoosh |
| blunder | a low thud and a falling three-note line |
| review finished | C–E–G chord |

- A review step sounds the move; stepping forward onto a graded move adds its grade 170ms later.
  Excellent and good are silent so a clean game is not a chorus.
- Repeats of one sound closer than 45ms are dropped (holding an arrow key).
- `SOUND — ON / OFF` in the nav, `aria-pressed`, stored in `localStorage` (`oukplay.sound`).
  Audio starts suspended and is unlocked by the first pointer or key press.

## 7. UX rules for a game board (from the ux domain search, applied)

1. Target size: web AA minimum 24px; we use ≥ 40px squares and ≥ 44px buttons.
2. Adjacent targets: squares are adjacent by nature; selection confirmation (highlight) makes
   mis-taps recoverable. Tap-outside / Esc cancels.
3. Keyboard: complete play without a pointer; tab order = visual order; no traps.
4. Focus: visible on every control, never obscured by sticky UI.
5. Dragging: never the only option.
6. Contrast: all text ≥ 4.5:1, all non-text state indicators ≥ 3:1 against both square tones.
7. Reduced motion respected.
8. Colour is never the only channel: check also sets a text status ("CHECK") in the status line;
   last move is also in the move list; selected square has an outline *and* `aria-selected`.
9. One live region per page: the status line is `role="status"` and announces moves, check
   and results. Corner copy repeats it visually but is not live.
10. Reserve space: board and panels have fixed aspect/height so nothing shifts when fonts load;
    on phones the wrapping status corner sits below the board, never above it.
11. Keyboard: Tab reaches the board once (roving cursor); arrows, Home/End, PageUp/PageDown move
    it; Left/Right outside the board walk the move list.

## 8. Anti-patterns (do not)

- No card UI, no drop shadows, no border radius, no gradients, no 3D.
- No colour other than paper / ink / red / the two muted tones.
- No emoji, no icon fonts; inline SVG only.
- No red for buttons, links, hover, or decoration.
- No grey-on-grey text.
- No animation on scroll.
- No copy from the reference poster.

## 9. Tech constraints

- React 19 + Vite + Tailwind 4 (`@theme` tokens mirror section 2 and 3).
- `chess.js` is the only rules source. The board renders from a FEN/position snapshot and emits
  intents (`{from, to, promotion?}`); it never mutates the game.
- Layers: `src/board/` (presentation), `src/game/` (state, chess.js wrapper, clock), `src/engine/`
  (`EngineAdapter` interface + `NullEngine`; Stockfish WASM Web Worker adapter to plug in later).

## 10. Themes (added 2026-11-10, at the user's request)

The site now ships thirteen themes (seven added 2026-11-10 morning, six more the same afternoon). **Typography** is the system described in §§1–9 and stays the default; the others are alternatives the visitor picks from the nav (`Theme` button → picker panel). The palette and type locks in §2–§3 apply to Typography only.

| Theme | Palette | Type | Board | Pieces |
|---|---|---|---|---|
| Typography | paper `#E8E4DC`, ink `#111`, red `#B3201E` | Anton / IBM Plex | paper and ink | silhouette |
| Clubhouse | ivory, walnut ink, green accent | Fraunces / Source Sans 3 | maple and walnut with grain, 6px frame | silhouette in ivory and ebony, drop shadow |
| Night Shift | midnight, lavender ink, magenta accent | Chakra Petch / Space Grotesk | two midnight blues, magenta glowing frame | silhouette lit cyan (White) and magenta (Black) |
| Bauhaus | bone, black, red, blue, yellow | Outfit / DM Mono | bone and blue | geometric: circle, square, triangle, L, dome, cross |
| Arcade | deep purple, pink-red accent | Pixelify Sans / Space Mono | handheld greens | 12×14 pixel bitmaps with a computed ring |
| Terminal | black, phosphor green, amber accent | VT323 / IBM Plex Mono | dark greens | FEN letters: capitals White, lower case Black |
| Blueprint | drafting blue, white line, yellow accent | Space Grotesk / Space Mono | blue grid, hatched dark squares | silhouette, White solid, Black in outline |
| Tournament | off-white, green accent, sentence case labels | Archivo / Inter | buff and green vinyl | Staunton glyphs (Noto Sans Symbols 2) |
| Marble | stone, gold accent | Cormorant Garamond / Karla | veined white and grey marble, gold frame | silhouette, alabaster and onyx with gold detail |
| Gazette | newsprint, ink-blue accent | Playfair Display / Source Serif 4 | book diagram: plain light squares, hatched dark squares | Staunton glyphs |
| Pop Art | yellow with halftone, red accent | Bangers / Nunito | white and electric blue, hard shadow | silhouette, thick outline, hard shadow |
| Sunset | chocolate, cream, orange accent | Shrikhand / DM Sans | mustard and burnt orange, rounded | silhouette in cream and chocolate |
| High Contrast | black, white, yellow marks and focus | Atkinson Hyperlegible | white and mid grey | silhouette with 4px outlines; labels in sentence case |

**How it works.** `src/theme/themes.ts` lists the themes (piece set, fonts, copy); `src/theme/useTheme.ts` stores the choice in `localStorage` (`oukplay.theme`), sets `<html data-theme>`, loads that theme's Google Fonts on demand, and updates `theme-color`. An inline script in `index.html` sets the attribute before first paint. Every themable token lives in `src/styles/themes.css` in a `:root, [data-theme]` block (Typography values) followed by one block per theme. Derived tokens (board, pieces, eval) are declared in the same block as the palette, so a picker card with `data-theme="arcade"` renders Arcade inside any page. Piece drawings are in `src/board/pieceSets.tsx`; `<Piece>` draws in the active theme's set unless given `set`.

**Rules for adding a theme.** Define every palette, board and piece token; keep White's pieces lighter than Black's in every theme (players read colour by lightness); keep square marks (`--mark`) visible on both square colours; check the hero headline wraps before the king at 1440px; check text contrast for body copy on `--color-paper` and for `--color-paper` on `--color-ink` (inverted bands).

**Copy per theme.** The landing headline, the board sentence, the motto under the statement and the footer colophon come from the theme, so the page never describes a look it is not showing.

**Board options** (in the theme panel, stored in `oukplay.settings.v1`): coordinates, legal-move dots, auto-queen. Coordinates and dots are `data-coords` / `data-hints` switches on `<html>`; auto-queen is read by `Board` when a pawn reaches the last rank.

**Knight arrows** bend like the move: two squares along the long leg, then one to the side (`knightArrowPath` in `Board.tsx`), drawn as one polygon so the translucent fill never doubles at the corner.

## 11. Play and Analysis (added 2026-11-10)

- **Play** opens on a setup form: opponent (computer or a friend on the same device), computer level 1–8 (`src/game/useComputer.ts`: Stockfish Skill Level plus depth/movetime, and a share of random moves at levels 1–3), your colour (White, Black, Random), time control (none, 1+0 to 30+0, with increments), evaluation bar on or off (off by default so it does not play for you). In game: take back (two plies against the computer), flip, draw by agreement (friend games), resign and leave both confirm with a second press. The result card offers Rematch, Review game and New setup.
- **Analysis** home: paste, open a `.pgn` file, or paste from the clipboard; "Recently analysed" (last eight, `src/analysis/library.ts`, kept in localStorage); and a famous-games library (`src/analysis/famousGames.ts`, 20 games 1750–2013) filtered by player chips (world champions plus Morphy and Anderssen), era, or free-text search. `npm run check:famous` replays every game with chess.js and confirms each claimed mate.
- Unknown URLs render a 404 page; phones get a Menu button instead of a three-row nav.

**Drawing on the board** (added 2026-11-10, every board): right-click a square to mark it, right-drag for an arrow (knight jumps draw as an L); Shift, Alt and Ctrl/Cmd switch pen colour (green, blue, yellow; plain is orange). The same mark again removes it; a left-click, Escape or the next move clears all. On touch: press and hold a square (450 ms), then tap another for an arrow or the same one for a mark. Pen colours (`--pen-*`) are fixed across themes, like a felt pen. Lives in `Board.tsx` (`toggleDrawing`, `penOf`); the hint line is `components/DrawHint.tsx`.

## 12. Home, saved games, settings, grading (added 2026-11-10)

- **Home** keeps the poster hero (three actions: Play, Review, Learn) and the live board, and adds: six "ways in" cards (Play, Review, Learn, Puzzles, Famous games, Your games) with live stats; a grade explainer (all ten grade icons, one line each); three featured famous games; a strip of all themes that switches the look on click.
- **Saved games** (`src/library/saved.ts`, localStorage `oukplay.saved.v1`): a star on every Chess.com archive row, a Save button on every review and on the end-of-game card. Each saved game keeps its own PGN (Chess.com games keep their route), so it survives the recent list rolling over. Listed at the top of Your games and beside the Analysis form.
- **Settings** (`/settings`, gear in the nav): theme grid; board (coordinates, legal-move dots, auto-queen, last-move highlight, animation); sound on/off, volume, test sounds; new-game defaults (opponent, level, colour, time, eval bar); review (best-move arrow); your data (reset learning progress, clear saved/recent, forget the Chess.com username, restore defaults), each destructive action confirmed by a second press.
- **Grading** (`src/analysis/review.ts`), checked against real Stockfish on famous games with a node harness: a mating move, a move that keeps the fastest forced mate, or the engine's second line scoring the same as its first is **best**; a sacrifice counts as **brilliant** when the mover would not already be winning without it (judged by the engine's second choice, or it is the only way to a forced mate) and stands no worse than about −0.5 after (Kasparov's 24.Rxd4); a quiet only-move that leaves an attacked piece en prise counts too (Fischer's 17...Be6); a pseudo-sacrifice that wins the material straight back does not (Fischer's 18.Nd4 v Spassky); walking into a forced mate is a **blunder**, softened to mistake below −7 and inaccuracy below −10 (the lichess rule); letting a forced mate go is a **miss** while still above +7, otherwise a blunder.

## 13. Learn, gamified (added 2026-11-10)

Designed from the research on gamified learning: meta-analyses find levels carry most of the effect and points or badges alone little; streaks are the feature learners rate most useful; XP farming is the documented failure mode; leaderboards are contested (and there was no server when this was written; there is one now, for online play, but learning progress still stays in the browser). So:

- **XP pays for new learning** (`src/learn/game.ts`, `award()` is the only way in): a first clean puzzle solve 5–20 XP by difficulty against your rating, a repeat 2, solved after a slip 2; lesson step 3 (1 with a slip), lesson 25 (see §18 for stars and review cards); opening 15, mastered 30 (repeats 4–5); endgame 30 (repeat 6); Arcade 2 per solve + 10 for a personal best; roadmap stages 100–300 once. Existing progress converts to XP on first visit.
- **Levels and ranks**: level n needs 25·n·(n−1) XP in all (50, 150, 300, 500…); ranks every few levels from Pawn to King (5 Knight, 10 Bishop, 15 Rook, 20 Queen, 30 King), shown as a piece medal.
- **Daily goal and streak**: goal 10/25/50/100 XP; the streak counts days the goal was met; a streak freeze is earned every 7 days (hold two) and spent automatically on a missed day.
- **Daily quests**: three a day, seeded by the date (one puzzle quest, one skill quest, one from the rest of the site), +15–20 XP each, +25 for all three.
- **Badges** (`src/learn/badges.ts`): 35, each naming a real skill (rating milestones, roadmap stages, Lucena and Philidor, 25 mating puzzles…), derived from progress so past work counts; progress bars start from the badge's own baseline (ratings from 1200).
- **Arcade** (`/learn/arcade`, unrated): Puzzle Rush, 3:00, difficulty rising with each solve, combo of correct moves adds time at 5/12/20/30 (+3/+5/+7/+10 s), a miss costs 10 s and resets the combo; Puzzle Streak, no clock, harder each puzzle, one miss ends it (the solution is shown), one skip.
- **Feedback**: a HUD on every learn page (rank, XP bar, streak flame, goal ring); toasts for XP (merged when quick), quests, goal, level-ups and badges, with sounds for the big ones. XP gold `--xp`, flame `--flame`, frost `--frost` are fixed colours like the grade scale.

## 14. Online play (added 2026-11-20)

Asked for "playable with people just like chess.com", ahead of a deploy. The user chose: a single Node server (any host), accounts plus guests, and quick pairing, friend links, lobby with spectating, and chat for launch.

**Pages**
- `/online` (the lobby, "Online" in the nav after Play): head (`PLAY ONLINE`, who is online, who you are playing as); a two-column grid on desktop: **Quick pairing** (Rated / Casual switch, ten time-control tiles 1+0 to 30+0 in a 4-up grid, Anton numerals, speed below in mono) and **Play a friend** (time, side, Create a link); then **Open seeks** and **Live games** as ruled lists with one button per row. Phone: everything stacks; the tiles go two-up.
- `/game/:id`: the Play frame (`play__frame`, corners `ONLINE — 3 + 2 RATED BLITZ`, `WATCHING — n`, `STATUS — …`, `SERVER — CONNECTED / RECONNECTING…`), board, both players with name, rating (`?` when provisional) and clock, the move list, controls and a **chat** panel at the foot of the side column. On desktop the side column is a flex column that may grow past the board's height to fit the chat. Waiting challenges use the setup layout: board preview left, the link with Copy, and Cancel (creator), or Accept and play (anyone else).
- `/login` (`?mode=signup`, `?next=` same-site paths only): one card, a two-tab segmented control, username and password, the error line in the existing `connect__help--error`.
- `/u/:name`: the Games-page player card (name at `--text-3xl`, not the page-hero size), four rating tiles (bullet, blitz, rapid, classical) and the finished games in the `index` list, linking back to `/game/:id`.
- Nav gains `ONLINE`, an account link (`SIGN IN` or the username, mono at `--text-xs`) and, while you have a live game elsewhere, an ink-filled `YOUR GAME` link.

**Rules**
- No new colours. Red stays where §2 puts it: board marks, the clock under 20 s, error text. Rating changes are `+12` in weight 600 and `−8` muted, never green or red. Searching pulses the tile's label; waiting states end in a stepped square (`.waiting-dot`); both stop under `prefers-reduced-motion`.
- Controls confirm like Play: Resign and Draw arm on the first press. Abort appears only before both sides have moved; Accept draw / Decline replace Draw while an offer is open; Claim the win appears after the opponent has been gone 30 s.
- The result card is the Play card: You win / You lose / Draw / Aborted, the reason and rating change, then Rematch (or Accept rematch / Rematch offered — cancel), New opponent (re-seeks the same clock), Review game (opens the Stockfish review), View board.
- The sticky start button is a Play-setup rule only; the lobby, login and challenge pages keep it in the flow.

**Game rules (server)**: clocks start after Black's first move; each side has 30 s for its first move or the game is aborted (aborted games are not stored); checkmate, stalemate, threefold, fifty-move and insufficient material end the game at once; a flag against a lone king or king and one minor is a draw; draw offers lapse when the other side moves, one per four plies. Ratings are Glicko-2 per speed, updated each game (lichess's τ 0.75, RD 45–350, provisional above RD 110); guests play casual only. Only players can chat; 140 characters, five lines per ten seconds.

## 15. Name: Oukplay (added 2026-11-20)

The site is called **Oukplay** (after *ouk*, Cambodian chess); it was Counterplay before launch. One word, capital O only, in running text. The wordmark keeps the same treatment (crosshair mark plus the display face); nothing else about the look changes.

- Page titles read `Page, Oukplay`; the home title is just `Oukplay`. Exported PGNs say `Oukplay game` (offline) or `Oukplay rated game` / `Oukplay casual game` (online).
- Browser storage keys start with `oukplay.` and cookies with `op_`. `index.html` moves any old `counterplay.*` keys over once, so nobody loses settings, saved games or Learn progress.

## 16. Premoves and ping (added 2026-11-20)

**Premoves.** In an online game, during the opponent's turn you can pick up your own piece and drop it on any square its pattern reaches (lines are not blocked, since their move may open them). Legal-move dots show those squares as usual.
- A queued premove marks both squares with a **dashed frame and a light diagonal hatch in `--mark`**, the same colour as selection and last move. Dashed means "not played yet". No new colour.
- It plays the instant their move arrives. If it has become illegal, it disappears quietly: no toast, no sound.
- Cancel: click an empty square, pick another piece, press Escape, or right-click the board (when a premove is queued, right-click cancels instead of drawing).
- A pawn premoved to the last rank always becomes a queen.
- A board option in the theme panel, **Premoves** (on by default), next to Auto-queen.

**Ping.** The player strip's small mono line adds `· ping 84` for each connected player during a live game. It's quiet, mute text, and never coloured: a bad connection is information, not an alarm.

## 17. Recovery codes and the account page (added 2026-11-20)

There is no email on Oukplay, so a **recovery code** is the only way back into an account after a forgotten password. Its screens are plain and serious; no celebration.

- **The code card** (`src/pages/online/RecoveryCode.tsx`) has:
  - a 2px ink frame, with a mono label "Your recovery code"
  - the code set large in the display face (`XXXX-XXXX-XXXX`, selectable in one tap)
  - one paragraph saying why it matters
  - **Copy** and **Save as a file** buttons
  - a checkbox "I have saved my recovery code"
  - the main button, disabled until the box is ticked
- It appears right after sign-up ("Account made"), after a reset ("Password changed"), and on the account page when a new code is made. A code is shown once and never again.
- **Sign-in page:** a "Forgot your password?" text link under the form switches it to *Reset your password*, with username, recovery code and new password. Codes are accepted in any case and with or without dashes or spaces. A wrong code gets one plain message: "That username and recovery code do not match." The page also says honestly what happens if the code is lost too.
- **`/account`** ("Your account") is one column of sections divided by rules: Recovery code, Change password, Sign out. Each action asks for the current password. Changing the password signs out every other device, and the page says so before you do it.
- **Profile:** your own profile shows an **Account** button (in place of the old Sign out). If you have no recovery code, an ink-framed `online__banner` says so and links to `/account`. No red: it's a warning to act on, not an error.

## 18. Lessons: learn → try → solo (added 2026-12-03)

The user asked for lessons that are easier to learn from, backed by research. So every lesson follows what the research supports: you play the move yourself instead of reading it (retrieval practice), you get many short positions per idea (chunking, the Steps Method), help fades from a demo to doing it alone (worked examples, then fading), a wrong move shows the punishing reply on the board (task-focused feedback), missed positions come back over days (spaced repetition), and each lesson ends on a mixed check (interleaving). Stars reward accuracy, never clicking through.

**Phases** (`src/learn/lessonPlan.ts` builds them from `lessons.ts` and the puzzle set):
- **Learn**: one demo step. The move is drawn as a green arrow (any second arrow, such as a pin line, in the blue alt tone) and the text is open.
- **Try**: the same idea in a new position. The text is open and the hint ladder is available.
- **Solo**: two to four fresh positions. No text and no arrows. The explanation opens after you solve the step, or on "Explain" after a slip or a hint. Drill steps borrow the motif's idea and "look for" line from `motifs.ts`.
- **Drill**: up to five lichess puzzles tagged with the lesson's theme, easiest first, picked the same way every time.
- **Check**: three mixed positions: Solo steps from the two lessons before this one, plus one new puzzle (or Solo step) from this one.

**Step pips** are grouped under mono phase labels (`LEARN`, `TRY`, `SOLO`, `DRILL`, `CHECK`), still 44px squares. A solved pip is filled `--color-paper-2`, and its stars sit under the number in mono (`★★★`, `★★`, `★`). The current pip is inverted. Stars use the display glyph `★`, not an icon, and never red.

**Hint ladder**: one quiet button, "Hint 1/3", "Hint 2/3", "Hint 3/3", then disabled. Rung 1 shows the nudge line in the note, rung 2 selects the piece to move, rung 3 draws the arrow. **Show me** stays beside it. A step solved without hints or slips earns ★★★, one hint or one slip ★★, more ★, and Show me earns nothing: the step stays open with **Now you try**.

**Wrong move** (the detour): the move stays on the board, the opponent's reply plays 600 ms later, and the prompt turns red ("Not that one") with the one-line reason. The authored `why` text comes first; otherwise Stockfish finds the reply. The board locks and the only control is **Take back** (autofocused). With no engine, the move snaps back as in every other trainer.

**Review**: Solo, Drill and Check steps solved with a hint, a slip, or Show me become review cards (`src/learn/review.ts`, localStorage `oukplay.review.v1`), in Leitner boxes at 1, 3, 7, 16 and 35 days. Getting a card right moves it up a box. A mistake sends it back to box one, and passing the last box retires it. `/learn/review` plays the due cards in the lesson frame, mixed across lessons. The Lessons index and the Learn hub lead with an ink "Review — N due" row while cards are due (no red: due is not an error).

**Lessons index**: each row's key column reads `12/27 ★` (stars earned out of three per step). The state tag reads `start`, `in progress` or `done`.

**XP** (replaces the lesson line in §13): a step pays 3 for ★★★ and 1 for ★★ or ★, once per step ever (improving from ★ to ★★★ pays the difference). A lesson pays 25 the first time every step has a star. A review card pays 2. The old "5 for replaying a lesson" is gone, because the review queue now does that job.

**The eighteen lessons** (five added later on 2026-12-03, the same day): pawns, line pieces, knight and king, special moves, check and mate, piece values, opening principles, blunder check, **forks**, pins and skewers, **mate in two**, mating patterns, discovered attacks, **remove the defender**, **trapped pieces**, opposition, **passed pawns**, classic sacrifices. Each new lesson sits on the roadmap just before the puzzle set with the same theme (`fork`, `mateIn2`, `deflection`, `trappedPiece`) or after opposition (passed pawns). Some Solo steps are the easiest lichess puzzles of the theme. The lesson's drill window starts above their ratings, so the drill never repeats them.

## 19. Easier and more fun (added 2026-12-03)

The user asked for the site to be "more easy and fun to use". An audit found two kinds of problem.
- **Not easy:** extra steps before you can play, dead ends after a finish, and hidden keys.
- **Not fun enough:** move-level feedback was rich, but the big moments were flat. A win, a draw and a loss looked and sounded the same, and games earned nothing.

The user chose bold but on-brand, so celebrations are typographic, with no confetti and no new colours. Play and XP from games come first; Review, Learn, Online and the home page follow at the end of this section.

**Fewer steps**
- Landing "Play now" opens `/play?now`, which starts at once with the last settings.
- The setup form starts with a **Play again** button whenever there are saved settings.
- A first-time visitor starts at level 1 ("For your first games"), not level 3.

**The result card has three moods.** Same card, same place:
- **You win**: the celebration first, then the card.
- **Draw**: the celebration in ink only.
- **You lost**: no celebration. The card fades in as before, and the copy stays plain ("Checkmate on move 31").

The card's buttons (revised 2026-12-04 after the impeccable critique): **at most three buttons, chosen for how the game went**, then one quiet line of underlined mono links.

| Outcome | Buttons (first one filled) | Link line |
|---|---|---|
| You win | Rematch · Harder · Review game | View board · New setup · Save game |
| You lost by mate | **Take back last move** · Rematch · Easier | Review game · View board · New setup · Save game |
| You lost otherwise | Rematch · Easier | Review game · View board · New setup · Save game |
| Draw, or a friend game | Rematch · Review game | View board · New setup · Save game |
| Online | Rematch · New opponent · Review game | View board (and **Play the computer instead** on an aborted game) |

- Easier and Harder move the level by one and save it. Take back reopens the game and marks it *assisted*. View board hides the card; "Show result" in the controls brings it back.
- **You win** keeps the slam's red rule (a 0.1em `--color-accent` bar under the headline, drawn with `::after`, not a shadow). **You lost** is set a size smaller than the other two.
- Link-line links are 44px tall tap targets.
- **On phones** (under 48rem) the card docks under the board instead of covering it, so you can still see how the game ended.
- Once the game is over, the sidebar drops Hint, Take back, Draw and Resign, and hides its own Review game while the card is open.
- The same words are used in Play and online games: "You win / You lost / Draw" and "Checkmate on move 31". The move number counts from the starting position.

The XP earned shows as one mono line under the reason: `+25 XP — first win at level 4`.

**The celebration (`src/components/Celebration.tsx`)**
- The word ("Checkmate", "You win", "Draw") is set across the board in the display face and the theme's display case, as paper on an ink block.
- It scales 1.6 → 0.96 → 1 over 420 ms.
- Twelve rules (ink, with a 2px paper edge so they read on dark squares) fly out from behind it over 1 s (`fly` keyframes, a slower and shorter cousin of the brilliant `ray`). A win draws every third rule in `--color-accent`, the one drop of red.
- It starts 700 ms after the mating move (once the king has fallen) and clears after 1.5 s. The result card then rises, so its rise delay is 2.2 s after a celebrated result.
- Under reduced motion, the word shows for the same time with no movement and no rules.
- Every colour comes from theme tokens.

**Hint.** Against the computer, a **Hint** button runs the review engine (`useLiveEval`) on the live position and draws its best move as the `best` arrow until the next move. A game with a hint is assisted.

**Sounds** (added to the §6 table)

| Event | Sound |
|---|---|
| win | rising C5–E5–G5–C6 bells |
| draw | two level G5 bells |
| loss | a soft falling E5–C5 pair, quieter than the end bells |
| illegal tap or drop in Play | the existing `illegal` buzz; the selected piece shudders once |

The old `end` bells stay for a decisive friend game on one device (there is no "you" to cheer) and for watching.

**Games earn XP** (`src/learn/play.ts`, `awardGame()`, which goes through `award()` as §13 requires). Anti-farming rules come first. A game pays only if:
- it reached move 10 or ended in mate;
- you didn't resign before move 10;
- your XP from games today is under 60 (the last payment is cut to fit). The first-win bonus is outside the cap, since each level pays it only once.

| Event | XP |
|---|---|
| Finish a game vs the computer | 3 |
| Win vs the computer | 5 + level |
| First unassisted win at a level (once per level) | 20 + 10 × level |
| Finish an online game *(when online is wired)* | 5 |
| Online win | 10 |

- Assisted games get the finish XP only. Friend games on one device earn nothing.
- New quests in the "rest of the site" pool: *Win a game against the computer* and *Finish a game against the computer*.
- New **Play** badges, one for each computer level beaten (1, 3, 5, 7, 8), plus *Hat trick* (three unassisted wins in a row vs the computer). `awardGame()` checks them right away, so they're announced on the Play page too.
- Finished games vs the computer go into Analysis "Recent" automatically, so "Review game" isn't the only way back to them.

**Keys sheet (`src/components/ShortcutSheet.tsx`)**
- A quiet **Keys** button in the controls, or the **?** key, opens a native `<dialog>`: a 2px ink frame on paper, the heading "Keys", then a ruled two-column list. Keys are in mono label case.
- The backdrop is ink at 45%. Escape, Close or a click outside shuts it.
- On Play, Review and Puzzles.

**Review**
- While Stockfish grades, a 3px ink rule fills across the top of the board, the scan to four fifths and the deep check the rest. It is a `progressbar`; the corner text stays.
- **Prev key move / Next key move** buttons (also Shift+← / →) jump between the bottom side's blunders, misses, mistakes, inaccuracies, brilliant moves and great moves. Flip to follow the other player.
- When the review is done, each player who has mistakes, misses or blunders (inaccuracies if there are none) gets a filled **Retry 2 mistakes** or **Retry 1 inaccuracy** button, named with the real grade word. It sits under that player's summary line, next to their accuracy, so it is in view whichever way the board faces. (Revised 2026-12-04; it used to sit in the bottom control row and only for the bottom side.) It opens Retry (`src/pages/ReviewRetry.tsx`). This is the play frame with:
  - corners: `RETRY — 1 OF 3`, `YOU PLAY — BLACK`, `FOUND FIRST TRY — 0 OF 3`, `ENGINE ARROW — HIDDEN`;
  - the position before the mistake, with the opponent's last move marked;
  - a prompt such as "In the game you played Nf6, an inaccuracy. Find a better move."
- The engine's first choice passes ("Found it", the `great` sound and the best badge). So does its second choice when it is within 5 win-percentage points ("Good enough"). Anything else gets the `mistake` sound and one plain line. Replaying the game's own move is called out by name.
- **Show me** draws the best-move arrow; **Skip** moves on. A ruled list below tracks each mistake: found, found on the 2nd try, or shown.
- XP: a mistake fixed on the first try pays 3, once per game and move. A freshly finished review pays 5, for the first three new games a day. A new quest: *Review one of your games*.

**Learn**
- The Learn tabs go from ten to eight: Overview, Roadmap, Lessons, Review, Puzzles, Arcade, Openings, Endgames. Middlegame (the puzzle themes) lights Puzzles, and Badges lights Overview. Both pages are still linked from the hub.
- The hub opens with the **Continue** card and the review row, then the player band. The daily-goal picker folds to one line, `Goal — Regular, 25 XP a day · change`.
- Puzzles:
  - The first slip says "Missed — that counts for your rating. Keep going for practice".
  - **Solution** asks once ("Show it? Counts as a miss"), unless a slip has already cost the puzzle.
  - A checkbox, *Next puzzle by itself after a clean solve* (setting `autoNext`, off by default).
  - **Next step — …** appears once a roadmap goal is met.
  - Rated streaks of 3, 5, 10, 20, 30 and 50 get the small celebration ("5 in a row", 8 rules).
  - Keys: N next, H hint, R retry, S solution.
- Openings: a finished line offers **Practise from memory** (or **Once more, no slips**) and **Next opening — …**.
- Arcade: **Back to modes** in the middle of a scoring run asks once ("Leave? The run is scored"), then ends the run with its XP instead of throwing it away.

**Online and home**
- Home hero: Play now, **Play online**, Review a game, Start learning. The Famous games door becomes an **Online** door; famous games keep their featured row lower down.
- Lobby:
  - The searching tile counts up: `Searching — 0:42 · tap to stop`.
  - After 30 s, and in the empty "Players waiting" list (renamed from "Open seeks"), a text button offers the computer. It cancels the seek and goes to `/play?now`.
  - Guests see "Guests play casual games. Sign in to play rated" under the Rated / Casual switch.
- Online game:
  - The same result sounds, celebration (players and spectators alike, none for a loss) and `awardGame()` (online 5 / 10).
  - The provisional `?` has a "New rating" tooltip.
  - A one-time premove tip sits under the status line ("Got it" dismisses it for good).
- `.link-button` is a plain button styled as underlined running text, for actions inside sentences.

**Critique fixes (added 2026-12-04).** An impeccable critique of this section scored 27/40. The card table above and the Retry placement come from it. The other fixes:
- **Keys:** Play gains **H** hint, **F** flip and **R** rematch (once the game is over), all listed in its Keys sheet. In Puzzles, **N** no longer throws away a live puzzle; Skip does that on purpose. The Keys button hides on touch screens (`hover: none`).
- **Puzzles:** the armed Solution button stays short (**Show it?**, filled) and the warning goes on a line under the controls ("Press again to see it — it counts as a miss"), so the buttons don't jump.
- **Toasts wait for a celebration.** `holdToasts(ms)` in `src/learn/toasts.ts` holds new toasts while a `Celebration` is on the board, then lets them through together. A puzzle that is about to cheer holds its own XP toast too.
- **Retry:** the headline says "Played it" (not "Found it") when the answer was shown first, and the prompt names the side ("In the game Black played Nf6"), since either player's moves can be retried.
- **Lobby:**
  - After 30 s, "Quiet? Play the computer" sits directly under the tile you are searching on.
  - The tile's two lines are `Searching — 0:42` and `tap to stop`.
  - Its pulse dips only to 0.72 opacity, which keeps the 11px text above 4.5:1.
  - The Rated / Casual switch and the empty-list link are 44px tall.
- **Online:** the premove tip waits until you have made your first move. The first-move countdown in the status line is no longer muted.
- **Learn tabs:** on a phone the strip scrolls the current tab into view.
- **Case:** long sentences set in mono (the drawing hint, the empty lobby) use sentence case. Mono caps are for labels.
- The slam's red underline is drawn with `::after` too, so nothing in §19 uses a shadow.

## 20. Block, report, moderate (added 2026-12-03)

Safety tools for online play, ready before real players arrive (ROADMAP.md Phase 3). Like the rest of the online pages: ink frames and rules, mono `LABEL — VALUE` micro-copy, **no red**. A report or a sanction is serious, but it is not an error state.

- **Block** (profile button, `aria-pressed`): blocked pairs are never paired, can't take each other's seeks or challenge links, don't see each other's seeks, and their chat isn't delivered to each other (it's still saved, for reports). A mono line under the buttons says what a block does.
- **Report dialog** (`ReportDialog`, a native `<dialog>` so focus stays inside and Escape closes it): paper card in a 2px ink frame with a paper outline, on a 45% ink backdrop. Four reasons as a 2-column segmented control (label plus a one-line hint), an optional note (500 characters, required for "Other") with a live counter, then Send report / Cancel. Opened from a profile, or from a finished game's controls (with the game attached). Afterwards: "Report sent", plus a pointer to Block. Accounts only; 5 a day; one open report per pair.
- **Marked and closed profiles:** an ink-framed `online__banner`: "This player broke the fair-play rules…" (ratings hidden) or "This account has been closed by a moderator" (no games listed).
- **A moderator’s warning** shows on every page as a full-width ink bar above the nav: "From the moderators — …" and a paper "I understand" button that clears it.
- **`/mod` (Moderation)**, linked as "Mod" in the nav for mods and admins only:
  - Header with counts and a "Look up a player" search.
  - Two columns on desktop (4/8): the **queue**, open reports grouped one row per player (count, reasons, age, Open); and the **player panel**.
  - Player panel: name, join date and record, status **flags** (outlined chips; a standing sanction, closed or marked, is an ink-filled chip), ratings in one mono line; an ink-framed **actions** box (note, then Warn, Mute 24 h / 7 days or Unmute, Mark engine / boosting or Remove mark, Close account (two-step confirm) or Reopen, and for admins Make / Remove moderator); then reports against them (the selected one has an ink left rule and a Dismiss button), the selected report's saved game chat, recent games and the moderation log.
  - Every action is logged. Warn, mute, mark and close settle all of the player's open reports; dismiss closes one.
- **Rules that aren't visible:** a mark pairs the player only with other marked players, and their games no longer move opponents' ratings. A chat filter masks a short list of slurs (first letter kept); three in a day earn an automatic 24-hour mute, logged as "system". Chat of a game with an open report is kept past the usual 30 days. The first admins come from `ADMIN_USERS`; admins appoint moderators on `/mod`.

## 21. Rating graph, leaderboard, follows, direct challenges (added 2026-12-03)

ROADMAP.md Phase 4. Same online language: ink rules and frames, mono `LABEL — VALUE` lines, display numerals, no red.

- **Rating graph** (`RatingGraph`, on profiles under a **Rating** heading with a Leaderboard link): one tab per speed that has rated games (opens on the speed with the most games). A 2px ink line over an 8% ink wash in a 1px ink frame, 140px tall. Points are spaced **by game, not by date**, so a busy evening and a quiet month read the same. High and low labels sit in a mono gutter left of the frame; a dashed cursor and a paper dot with an ink ring follow the pointer, and the reading (`1687 — 2026.11.27`) sits under the frame. A mono summary above: games, high, low, change overall. Hidden for marked and closed accounts, like their ratings.
- **Leaderboard** (`/leaderboard`): four speed tabs (in the URL as `?speed=`), then "You — #3 in blitz — 1687" (or how to get ranked), then a ruled list of the top 50: big muted rank numeral (ink for the top three), name, mono games and "online", big rating numeral on the right. Your own row gets a paper-2 fill and an ink left rule. Only **settled** ratings count (rd under 110, the same line as the "?" provisional mark); closed and marked accounts never appear. Empty speeds get a short "Nobody yet" with Play online. Linked from profiles, the lobby's Following panel and (for guests) under the lobby lists; not in the main nav, which is full.
- **Follow** (profile button, `aria-pressed`, reads "Following" when on) with a follower count under the join line. The lobby gets a **Following** panel after the lists: playing first (Watch), then online (Challenge), then offline rows at 60% opacity; live, because it rides on the lobby message.
- **Direct challenge:** a **Challenge** button (solid, the first in the row) on the profiles of signed-in players who are online and not playing; otherwise a mono line says you can challenge them when they're online. It opens a dialog (the report dialog's frame): time, rated or casual, your side. It shares the lobby's "Play a friend" choices, so the last settings stick. The sender waits on the challenge page ("Challenge sent to dan — waiting for dan to answer", three minutes, withdrawn if they leave the site); a decline turns it into "dan declined". Anyone else opening the link sees "This challenge is for dan".
- **Incoming challenge card:** ink card, paper border and ink outline, **bottom left** (the Learn toasts own bottom right), on every page: "eve (1460) challenges you", a mono line with the clock and your side, a paper Accept and an outlined Decline. The "start" sound plays once when it arrives. Accepting goes straight to the game.
- **Signed-in players now stay connected on every page** (guests still connect only on the online pages), so followers see them online and challenges reach them while they read a lesson.

## 22. Board editor, set-up positions, opening explorer, installable app (added 2026-12-03)

ROADMAP.md Phase 5. No new colours: everything is ink, paper and paper-2, and the "position cannot happen" state is bold and underlined, not red.

- **Board editor** (`/editor`): the play frame, with the board on the left and a setup-style panel on the right ("Set up a position").
  - Palette: two rows of six piece buttons (52px squares; on phones they shrink to fit six across), drawn in the active theme's piece set, so letter themes show letters. The chosen piece gets a heavy inset ink frame on paper-2, which keeps both colours readable.
  - Then a row of quiet buttons: Eraser (solid ink when on), Start position, Clear, Flip, Swap colours.
  - Tapping a square puts down the chosen piece. Tapping the same kind of piece again lifts it, and a new king replaces the old one. `Board` has an `onSquareTap` prop for this: pieces never pick up.
  - To move (segmented), castling checkboxes (greyed and disabled when that king or rook is not at home), en passant as a select that only appears when a square fits, and a FEN box shown in true case (never in the mono labels' capitals) with Copy.
  - A status strip with an ink left rule: "Ready — Black to move", or the plain-words reason the position cannot be played (`positionProblem` in rules.ts).
  - **Play from here** (solid) and **Explore with Stockfish** (quiet). The URL always holds the FEN, so a reload or a shared link brings the position back.
- **Playing from a set-up position:** `/play?fen=` shows the set-up position in the preview, with a dashed note: "From a set-up position — Black to move. No XP for these games. Edit it or use the normal start". These games pay no XP, so nobody can farm a won position. Move numbers, the move list (an empty "…" cell when Black starts), the corner and the PGN (`[SetUp]`/`[FEN]`, "30... Kd7") all follow the FEN. Rematch keeps the position, and Reset goes back to it, not to the usual start.
- **Explore a position** (`/analysis/fen?fen=`; with no FEN, the start, titled "Opening explorer"): the review page in explore mode. There is no grading, accuracy, graph or move list. The corners read Explore, To move and "free — move any piece", and Edit position goes back to the editor. The Analysis page has a FEN box under the PGN form, with links to the explorer and the editor. Opening lessons (`/learn/openings/:id`) also link to it: a quiet **Explore this position** button beside Analyse this line opens the explorer at the position on the board (added 2026-12-03).
- **Book panel** (every review page, under the engine lines; after the controls on phones): a small mono "BOOK" heading with the current opening's ECO and name on the right, or "Out of book". Below it, a ruled list of book moves: bold SAN, the opening name, and a muted "11 lines". Eight are shown; "All 18 book moves" shows the rest, and a tap plays the move as a variation. Moves are ranked by how many named replies follow, and the panel says plainly that this is not popularity, because the site has no games database.
- **Installable app:** `manifest.webmanifest`, with the crosshair mark as icons (ink on cream; the maskable one has the mark at 72%), and shortcuts to Play, Online, Puzzles and Analyse. `public/sw.js` precaches what the build lists: every chunk (the lazy puzzle and opening-book chunks included), the engine and the icons. So the computer, puzzles, lessons and analysis work offline.
  - A new version shows an ink bar above the nav: "New version — Oukplay has been updated. Reload to use it…", with Reload (paper) and Later (outlined).
  - Offline, the lobby says so in its banner and points to the computer, puzzles and lessons.

## 23. Arena tournaments (added 2026-12-03)

ROADMAP.md Phase 6. No new colours. "On fire" is shown with ink, not red, because red stays reserved for the board's signals.

- **Arenas** (`/tournaments`): the online page's head ("Arenas", plus one lead paragraph that explains the scoring in plain words). Three ruled lists, each with a `shelf__head` and its count: Playing now, Coming up, Finished.
  - A row shows the name (bold), the clock in the display face on the right, and a mono line: "rated — 45 min — 6 players — ends in 12 min", plus "— won by …" once finished.
  - A live row gets a 4px ink rule on its left. Its button is a solid Join; upcoming rows get a quiet Open (and Cancel, for moderators); finished rows get a quiet Results.
  - Moderators see a "New arena" form in a 2px ink frame to the right (below on phones). It has a name field and segmented choices for time, length (20–120 minutes) and start (Now, In 5, 15 or 60 minutes, or At… with a date and time), plus a Rated checkbox.
- **One arena** (`/tournament/:id`):
  - Head: a mono breadcrumb line ("Arenas — 3 + 0 rated — 60 minutes — by …"), then the name as h1, sized down to fit two lines. On the right, a big countdown in the display face ("Starts in" or "Ends in", ticking every second and corrected to the server's clock), with "6 players — 2 games on" under it. Finished arenas show the date in its place.
  - "You" panel: paper-2 in a 1px ink frame. It shows your score, big, with "points — #3 of 6", and one status line: waiting (with the waiting dot), in a game, paused, left, or upcoming ("your first game starts by itself"). Then the buttons: Go to your game, Join the arena / Join again, Pause / Carry on, Leave / Leave for good. Guests get "Sign in to play in arenas. Anyone can watch."
  - Podium (finished only): three frames in 2, 1, 3 order. First is the tallest and filled with ink. Each shows the rank in the display face, the name, and "18 points — 9 games".
  - Standings: rank (display, muted), the name with a mono line (rating, "on fire", "paused" or "left", and a "playing" link to watch), the score sheet, and the score.
    - The sheet is one small box per game: 2 and 1 outlined, 4 filled with ink, a loss a pale dash.
    - A player on fire gets an ink "×2" badge by their score.
    - Your own row gets paper-2 and a 3px ink rule. Paused and departed players are dimmed.
    - On phones the sheet drops under the name.
- **Arena games:** the game page's top-left corner reads "Arena — Friday night blitz — 3 + 0 rated blitz". The result card has no Rematch. It says "Your next arena game starts by itself in a few seconds — stay on this page or the arena's", and offers "Back to the arena" in place of New opponent.
- **Lobby strip:** under the lobby's head, a strip between two ink rules: "ARENAS —", then live arenas as ink-filled tags ("3 + 0 — on now, 6 in") and the next one or two upcoming as outlined tags, then "All arenas". When nothing is planned, it says "none running right now".

## 24. Ouk Chatrang (added 2026-12-04)

ROADMAP.md Phase 7. No new colours; red stays on the board's signals only.

- **Pieces** (`src/board/oukPieces.ts`): an original set drawn for this site, on the same 45-unit grid and with the same fill and detail strokes as the silhouette chess set, so every theme's piece colours apply. King: a stupa with a finial. Neang: a lotus bud. Kol: a stepped pagoda. Horse: the chess horse. Boat: a hull with a cabin roof. Fish: a low shell. A promoted fish is the neang with a small bud on its tip. Themes whose pieces are letters, pixels or glyphs show Ouk letters (K, M, S, N, R, P), with a dot after a promoted fish's letter. Screen readers hear "white neang on e1", "white promoted fish".
- **Choosing the game:** a "Game" segmented control heads the Play setup (Chess / Ouk Chatrang, "Cambodian chess" as its sub-line) and the lobby's quick pairing. Choosing Ouk adds one plain note under it with a link to the rules page; the lobby's clock tiles say "Ouk" under the time. Ouk seeks and games in the lobby lists carry a small ink "Ouk" tag.
- **During a game:** the top-left corner reads "Ouk — move 3"; the computer is named Fairy-Stockfish ("on the server" in the corner). While the counting rule runs, the status line adds "— counting, 12 moves left to mate". No eval bar, hints, premoves or review.
- **Rules page** (`/learn/ouk`): a learn breadcrumb, "Ouk Chatrang" as h1, one lead paragraph, then Play the computer (solid) and Play online (quiet), which open those pages already set to Ouk. Then the start position (a 22rem board beside its paragraph; stacked on phones), "The pieces" as a grid of cards (auto-fill, 17rem min): each a 2px ink rule, a small live board with the piece already selected and its moves dotted, the name in the display face, a mono line ("Kol (the pillar) — like a bishop that only steps"), and two or three sentences. Moving a piece shows "Put it back". "How a game ends" is a two-column definition list (one column on phones). A muted mono credit names Fairy-Stockfish and its licence.
