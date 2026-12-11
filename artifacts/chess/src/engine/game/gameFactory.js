// Creates the right rules engine for a game. Ordinary chess stays on chess.js,
// exactly as before. Chess960 needs chessops, because chess.js cannot handle
// its castling; see engine/chess960/Chess960Game.js.
import { Chess } from 'chess.js';
import { Chess960Game } from '../chess960/Chess960Game.js';
import { chess960StartFen } from '../chess960/positions.js';

export const VARIANT_STANDARD = 'standard';
export const VARIANT_CHESS960 = 'chess960';

/**
 * Whether a FEN describes a chess960 position rather than ordinary chess.
 * The rook files are named in the castling field (e.g. "BFbf") whenever a
 * rook is not on the a- or h-file. When both rooks are on those files but the
 * king is not on the e-file, the field still reads "KQkq", so the back ranks
 * are checked as well. Positions with no castling rights left are ordinary
 * chess as far as the rules go.
 */
export function isChess960Fen(fen) {
  if (typeof fen !== 'string') return false;
  const fields = fen.split(' ');
  const rights = fields[2] || '';
  if (!rights || rights === '-') return false;
  if (/[A-Ha-h]/.test(rights)) return true;

  const ranks = fields[0].split('/');
  if (ranks.length !== 8) return false;
  const expand = (rank) => rank.replace(/\d/g, (digits) => '.'.repeat(Number(digits)));
  const isStandard = (rank, kingSide, queenSide, king, rook) => {
    const row = expand(rank);
    if (row.length !== 8 || row[4] !== king) return false;
    if (queenSide && row[0] !== rook) return false;
    if (kingSide && row[7] !== rook) return false;
    return true;
  };
  return !(
    isStandard(ranks[7], rights.includes('K'), rights.includes('Q'), 'K', 'R')
    && isStandard(ranks[0], rights.includes('k'), rights.includes('q'), 'k', 'r')
  );
}

export function isChess960(variant, fen) {
  return variant === VARIANT_CHESS960 || isChess960Fen(fen);
}

/**
 * A new game. `variant` is 'standard' (default) or 'chess960'; for chess960,
 * `fen` is the shuffled starting position.
 */
export function createGame(fen, variant) {
  if (isChess960(variant, fen)) {
    return new Chess960Game(fen || chess960StartFen(0));
  }
  return fen ? new Chess(fen) : new Chess();
}

/**
 * An independent copy of a game in progress. chess.js has no clone, so its
 * copy is rebuilt from the FEN as the app has always done; the chess960
 * engine keeps its move history.
 */
export function cloneGame(game, variant) {
  if (isChess960(variant, game?.fen?.())) return game.clone();
  return new Chess(game.fen());
}
