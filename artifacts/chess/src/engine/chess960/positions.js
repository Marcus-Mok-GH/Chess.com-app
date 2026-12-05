// Chess960 starting positions by the standard numbering (0–959), so a game
// can be replayed from "position #N" alone. Pieces are placed onto the
// back rank by the classic scheme: bishops on opposite-coloured squares,
// queen on a free square, two knights among the remaining, then king and
// rooks fill the last three squares in that order (king always between the
// rooks). Both colours mirror, pawns go on the second/seventh rank.

const BACK_RANK_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
// On rank 1, a1 is a dark square: light squares are the odd-numbered files.
const LIGHT_FILES = [1, 3, 5, 7];
const DARK_FILES = [0, 2, 4, 6];

export const CHESS960_POSITION_COUNT = 960;

/**
 * Returns the 0-based file indices of [king, queen, rook1, rook2, bishop1,
 * bishop2, knight1, knight2] for position `n`, or null if n is out of range.
 */
export function chess960BackRank(n) {
  if (!Number.isInteger(n) || n < 0 || n >= CHESS960_POSITION_COUNT) return null;
  // Canonical S-Fisher decomposition:
  //   n2 = n % 4  -> dark bishop among 4 dark squares
  //   n3 = (n / 4) % 4 -> light bishop among 4 light squares
  //   n4 = (n / 16) % 6 -> queen among 6 remaining
  //   n5 = (n / 96) % 10 -> knights among the 5 remaining squares (C(5,2) = 10)
  //   remainder picks nothing else: king & rooks fill the final 3 squares (K between R's).
  const n2 = n % 4;
  const n3 = Math.floor(n / 4) % 4;
  const n4 = Math.floor(n / 16) % 6;
  const n5 = Math.floor(n / 96) % 10;

  const squares = new Array(8).fill(null);
  squares[DARK_FILES[n2]] = 'b';
  squares[LIGHT_FILES[n3]] = 'b';

  const free = () => squares.map((s, i) => (s === null ? i : -1)).filter((i) => i >= 0);
  let open = free();
  squares[open[n4]] = 'q';

  open = free();
  // The knight pair is the n5-th 2-combination of the 5 open squares.
  const combos = [];
  for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) combos.push([open[i], open[j]]);
  for (const f of combos[n5]) squares[f] = 'n';

  open = free();
  squares[open[0]] = 'r';
  squares[open[1]] = 'k';
  squares[open[2]] = 'r';
  return squares;
}

/** The back-rank piece string (e.g. "nrkbqrbn") for position n, lowercase. */
export function chess960BackRankString(n) {
  const files = chess960BackRank(n);
  return files ? files.join('') : null;
}

/** Full starting FEN for position n. Castling rights name the rook files. */
export function chess960StartFen(n) {
  const files = chess960BackRank(n);
  if (!files) return null;
  const white = files.map((p) => p.toUpperCase()).join('');
  const black = files.join('');
  return `${black}/pppppppp/8/8/8/8/PPPPPPPP/${white} w ${castlingRights(files)} - 0 1`;
}

/**
 * Castling rights for a back rank, in the same form the chess960 engine
 * writes: the h-file rook as K, the a-file rook as Q, any other rook by its
 * file letter, with the h-file rook first. This matches ordinary chess's
 * KQkq while keeping inner rooks identifiable.
 */
function castlingRights(files) {
  const order = (file) => (file === 7 ? -1 : file);
  const rookFiles = files
    .map((piece, file) => (piece === 'r' ? file : null))
    .filter((file) => file !== null)
    .sort((a, b) => order(a) - order(b));
  const letter = (file) => (file === 7 ? 'k' : file === 0 ? 'q' : BACK_RANK_FILES[file]);
  const white = rookFiles.map((file) => letter(file).toUpperCase()).join('');
  const black = rookFiles.map((file) => letter(file)).join('');
  return white + black;
}

/** Uniform integer in [0, 960) from a seeded generator, for reproducible picks. */
export function randomChess960Index(random = Math.random) {
  return Math.floor(random() * CHESS960_POSITION_COUNT);
}
