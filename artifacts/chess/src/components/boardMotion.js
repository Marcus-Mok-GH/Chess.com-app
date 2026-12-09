const FILES = 'abcdefgh';
const PIECE = /^[prnbqk]$/i;

/**
 * Turn a FEN placement field into a square -> piece map.
 *
 * Only the board field is read, so a FEN with any halfmove, castling or
 * variant suffix parses the same way. Chess960 positions use the same
 * placement syntax, which is all this needs.
 *
 * @param {string} fen - Any FEN.
 * @returns {Object<string, string>|null} Piece keys like `wP` / `bK` keyed by
 *   square, or null when the board field is not a standard 8x8 placement.
 */
export function squaresFromFen(fen) {
  if (typeof fen !== 'string') return null;
  const placement = fen.trim().split(/\s+/)[0];
  if (!placement) return null;
  const ranks = placement.split('/');
  if (ranks.length !== 8) return null;

  const squares = {};
  for (let row = 0; row < 8; row += 1) {
    let file = 0;
    for (const char of ranks[row]) {
      if (char >= '1' && char <= '8') {
        file += Number(char);
        continue;
      }
      if (!PIECE.test(char) || file > 7) return null;
      const color = char === char.toUpperCase() ? 'w' : 'b';
      squares[`${FILES[file]}${8 - row}`] = color + char.toUpperCase();
      file += 1;
    }
    if (file !== 8) return null;
  }
  return squares;
}

/**
 * Describe the visual events of a single position change.
 *
 * The board only receives FENs, so captures and promotions are recovered by
 * comparing two adjacent positions. Anything that does not look like exactly
 * one move (a new game, a review jump, a resync after a lost poll) is
 * rejected instead of guessed, which keeps the effects from firing on
 * non-move rerenders.
 *
 * @param {string} previousFen - Position before the change.
 * @param {string} nextFen - Position after the change.
 * @returns {{captures: Array<{square: string, piece: string}>,
 *   promotion: ({square: string, piece: string}|null),
 *   to: (string|null)}|null}
 *   Null when the change is not a single plausible move.
 */
export function diffBoard(previousFen, nextFen) {
  if (!previousFen || !nextFen || previousFen === nextFen) return null;
  const previous = squaresFromFen(previousFen);
  const next = squaresFromFen(nextFen);
  if (!previous || !next) return null;

  const added = [];
  const removed = [];
  const replaced = [];
  const squares = new Set([...Object.keys(previous), ...Object.keys(next)]);

  for (const square of squares) {
    const before = previous[square];
    const after = next[square];
    if (before === after) continue;
    if (!after) removed.push(square);
    else if (!before) added.push(square);
    else replaced.push(square);
  }

  // The mover arrives on an empty square (added) or on a captured piece's
  // square (replaced with the other colour). Castling is the only move that
  // produces two arrivals: the king and its own rook.
  const arrivals = [
    ...added,
    ...replaced.filter((square) => previous[square][0] !== next[square][0]),
  ];
  const castled =
    arrivals.length === 2
    && arrivals.every((square) => next[square][0] === next[arrivals[0]][0])
    && arrivals.some((square) => next[square][1] === 'K')
    && arrivals.some((square) => next[square][1] === 'R');
  if (arrivals.length !== 1 && !castled) return null;

  const captures = [];
  for (const square of replaced) {
    if (previous[square][0] !== next[square][0]) {
      captures.push({ square, piece: previous[square] });
    }
  }

  if (!castled) {
    const to = arrivals[0];
    const mover = next[to];

    // En passant: the captured pawn stands directly behind the square the
    // moving pawn lands on, one rank back, and that landing square was empty.
    // A normal capture is already covered above; requiring an empty
    // destination keeps the two from double counting.
    if (!previous[to] && mover[1] === 'P') {
      const expectedRank = Number(to[1]) + (mover[0] === 'w' ? -1 : 1);
      for (const square of removed) {
        const piece = previous[square];
        if (piece[1] !== 'P' || piece[0] === mover[0]) continue;
        if (Number(square[1]) !== expectedRank) continue;
        // The captured pawn stands directly behind the landing square, on the
        // same file; the moving pawn came from the file beside it.
        if (square[0] !== to[0]) continue;
        captures.push({ square, piece });
      }
    }
  }

  // A pawn that vanished from the board while a stronger piece of the same
  // colour appeared on its promotion rank to take its place.
  const vanishedPawns = { w: 0, b: 0 };
  for (const square of removed) {
    if (previous[square][1] === 'P') vanishedPawns[previous[square][0]] += 1;
  }
  let promotion = null;
  for (const square of [...added, ...replaced]) {
    const piece = next[square];
    if (!piece || piece[1] === 'P' || piece[1] === 'K') continue;
    const lastRank = piece[0] === 'w' ? '8' : '1';
    if (square[1] !== lastRank || vanishedPawns[piece[0]] === 0) continue;
    promotion = { square, piece };
    break;
  }

  return {
    captures,
    promotion,
    to: castled
      ? arrivals.find((square) => next[square][1] === 'K') || arrivals[0]
      : arrivals[0],
  };
}

/**
 * Board-relative position of a square as percentages, for an overlay that
 * mirrors the board orientation without measuring the DOM.
 *
 * @param {string} square - Algebraic square name.
 * @param {'white'|'black'} orientation - Side at the bottom of the board.
 * @returns {{left: string, top: string}} Percentage offsets.
 */
export function squareOverlayPosition(square, orientation) {
  const file = square.charCodeAt(0) - 'a'.charCodeAt(0);
  const rank = 8 - Number(square[1]);
  const column = orientation === 'black' ? 7 - file : file;
  const row = orientation === 'black' ? 7 - rank : rank;
  return { left: `${column * 12.5}%`, top: `${row * 12.5}%` };
}
