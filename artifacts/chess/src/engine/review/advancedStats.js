import {
  accuracyFromWinDelta,
  centipawnLossAt,
  classifyMove,
  winDropFromLoss,
} from './reviewUtils';

/**
 * Advanced stats, modelled on chess.com's Advanced Stats (Diamond feature).
 *
 * Chess.com grades four parts of a player's game — Openings, Tactics,
 * Strategy and Endgames — with a move classification, and shows the share of
 * each move type inside the category. Chess.com does not publish the phase
 * boundaries or the peer ratings behind those grades, and its public API does
 * not return this data at all. So this module uses clear, documented rules on
 * this app's own reviewed games instead:
 *
 *  - Openings: the first 20 plies (10 moves). If the opening book still covers
 *    the play, the phase runs to the end of the book, capped at 30 plies.
 *  - Endgame: from the first ply after which neither side has more than 13
 *    points of non-pawn, non-king material (queens, rooks, bishops, knights).
 *  - Middlegame plies split by the move itself: a capture or a check (played
 *    or recommended by the engine) counts as Tactics, everything else as
 *    Strategy.
 *
 * Each ply keeps the engine's move class and accuracy, so every category can
 * show the percentage of each move type, exactly like the chess.com pages.
 */

/** Cache/storage shape version. Bump when the stored ply records change. */
export const ADVANCED_STATS_VERSION = 2;

/** Phase ids, in the order chess.com lists them. */
export const PHASES = ['openings', 'tactics', 'strategy', 'endgame'];

/** Move classes shown as percentages, best first. */
export const ADVANCED_CLASSES = [
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
];

/** Plies that are always opening, and the cap when the book runs deeper. */
export const OPENING_PLIES = 20;
export const MAX_OPENING_PLIES = 30;

/** Endgame starts when both sides together have this many non-pawn points. */
export const ENDGAME_MATERIAL = 13;

/**
 * Accuracy cut-offs for a category grade. Chess.com compares a player with
 * peers and assigns a move classification; without a peer dataset this uses
 * the same classification names on the category's own accuracy, which is the
 * engine's measure of how well the moves were played.
 */
const GRADE_SCALE = [
  { min: 95, key: 'best' },
  { min: 88, key: 'excellent' },
  { min: 80, key: 'good' },
  { min: 70, key: 'inaccuracy' },
  { min: 55, key: 'mistake' },
  { min: 0, key: 'blunder' },
];

const PIECE_VALUES = { q: 9, r: 5, b: 3, n: 3 };

/**
 * Material points of every piece except pawns and kings, for one FEN.
 * Returns 0 for a FEN it cannot read.
 */
export function nonPawnMaterial(fen) {
  if (typeof fen !== 'string') return 0;
  const placement = fen.split(' ')[0];
  let total = 0;
  for (const char of placement) {
    const value = PIECE_VALUES[char.toLowerCase()];
    if (value) total += value;
  }
  return total;
}

/** True when a SAN move is a capture, a check, or mate. */
export function isTacticalSan(san) {
  return typeof san === 'string' && /[x+#]/.test(san);
}

/**
 * Number of opening plies. The book extends the fixed 10-move opening, but
 * never past `MAX_OPENING_PLIES`.
 */
export function openingEndPly(bookFlags, totalPlies = Infinity) {
  let lastBook = -1;
  if (Array.isArray(bookFlags)) {
    bookFlags.forEach((flag, index) => {
      if (flag) lastBook = index;
    });
  }
  const base = Math.max(OPENING_PLIES, lastBook + 1);
  return Math.min(MAX_OPENING_PLIES, base, totalPlies);
}

/**
 * Ply index where the endgame starts, or null when the game never reaches it.
 * A ply belongs to the endgame when the position after it has no more than
 * `ENDGAME_MATERIAL` non-pawn points on the board.
 */
export function endgameStartPly(fens, fromPly = 0) {
  if (!Array.isArray(fens)) return null;
  for (let ply = Math.max(0, fromPly); ply < fens.length - 1; ply += 1) {
    if (nonPawnMaterial(fens[ply + 1]) <= ENDGAME_MATERIAL) return ply;
  }
  return null;
}

/** Phase id for every ply of a game. */
export function assignPhases(positions, bestMoves = null, bookFlags = null) {
  const { fens = [], sans = [] } = positions || {};
  const openingEnd = openingEndPly(bookFlags, sans.length);
  const endgameStart = endgameStartPly(fens, openingEnd);
  return sans.map((san, ply) => {
    if (ply < openingEnd) return 'openings';
    if (endgameStart != null && ply >= endgameStart) return 'endgame';
    const bestSan = bestMoves?.[ply]?.bestSan;
    return isTacticalSan(san) || isTacticalSan(bestSan) ? 'tactics' : 'strategy';
  });
}

/**
 * One record per reviewed ply: its phase, move class and accuracy.
 * Plies the engine could not score keep `cls: null` and `accuracy: null`;
 * book moves are classified as `book` even before the engine finishes.
 */
export function buildPlyRecords({ positions, evalScores, bestMoves, bookFlags }) {
  if (!positions || !Array.isArray(positions.sans)) return [];
  const phases = assignPhases(positions, bestMoves, bookFlags);
  return positions.sans.map((_, ply) => {
    const cpLoss = centipawnLossAt(evalScores, ply);
    const accuracy = cpLoss == null
      ? null
      : accuracyFromWinDelta(winDropFromLoss(cpLoss));
    let cls = null;
    if (bookFlags?.[ply]) {
      cls = 'book';
    } else if (cpLoss != null) {
      const isBest = Boolean(
        bestMoves?.[ply]?.bestMove && positions.ucis?.[ply] === bestMoves[ply].bestMove,
      );
      cls = classifyMove(cpLoss, isBest);
    }
    return { phase: phases[ply], cls, accuracy };
  });
}

/** Grade key for a category accuracy (0-100), or null when unmeasured. */
export function gradeForAccuracy(accuracy) {
  if (accuracy == null || !Number.isFinite(accuracy)) return null;
  const clamped = Math.max(0, Math.min(100, accuracy));
  return GRADE_SCALE.find((step) => clamped >= step.min).key;
}

function emptyCategory() {
  const counts = {};
  for (const key of ADVANCED_CLASSES) counts[key] = 0;
  return { counts, moves: 0, classified: 0, weightedAccuracy: 0, weight: 0 };
}

/**
 * Aggregate many games into the four categories.
 *
 * `games` must be newest first: `[{ plies: [{ phase, cls, accuracy }] }]`.
 * A recent game weighs more than an old one (0.8 ** index), the same idea as
 * chess.com's recency weighting, so current form shows through.
 *
 * @returns {{
 *   games: number,
 *   moves: number,
 *   categories: Record<string, {
 *     key: string,
 *     grade: string|null,
 *     accuracy: number|null,
 *     moves: number,
 *     classified: number,
 *     counts: Record<string, number>,
 *     percentages: Record<string, number>,
 *   }>,
 * }}
 */
export function summarizeAdvancedStats(games = []) {
  const totals = {};
  for (const phase of PHASES) totals[phase] = emptyCategory();

  let gameCount = 0;
  let moveCount = 0;

  games.forEach((game, gameIndex) => {
    const plies = Array.isArray(game?.plies) ? game.plies : [];
    if (plies.length === 0) return;
    gameCount += 1;
    const weight = 0.8 ** gameIndex;
    const perGame = {};
    for (const phase of PHASES) perGame[phase] = { accuracy: 0, count: 0 };

    for (const ply of plies) {
      const bucket = totals[ply?.phase];
      if (!bucket) continue;
      moveCount += 1;
      bucket.moves += 1;
      if (ply.cls && bucket.counts[ply.cls] != null) bucket.counts[ply.cls] += 1;
      if (ply.cls) bucket.classified += 1;
      if (ply.accuracy != null && Number.isFinite(ply.accuracy)) {
        perGame[ply.phase].accuracy += ply.accuracy;
        perGame[ply.phase].count += 1;
      }
    }

    for (const phase of PHASES) {
      const { accuracy, count } = perGame[phase];
      if (count === 0) continue;
      totals[phase].weightedAccuracy += (accuracy / count) * weight;
      totals[phase].weight += weight;
    }
  });

  const categories = {};
  for (const phase of PHASES) {
    const bucket = totals[phase];
    const accuracy = bucket.weight > 0
      ? bucket.weightedAccuracy / bucket.weight
      : null;
    const percentages = {};
    for (const key of ADVANCED_CLASSES) {
      percentages[key] = bucket.classified > 0
        ? Math.round((bucket.counts[key] / bucket.classified) * 100)
        : 0;
    }
    categories[phase] = {
      key: phase,
      grade: gradeForAccuracy(accuracy),
      accuracy,
      moves: bucket.moves,
      classified: bucket.classified,
      counts: bucket.counts,
      percentages,
    };
  }

  return { games: gameCount, moves: moveCount, categories };
}
