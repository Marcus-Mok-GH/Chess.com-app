/**
 * Chess960 support for the engine and for online games.
 *
 * chess.js cannot load these positions: their castling rights name the rook
 * files, which it rejects. chessops validates them and supplies legal moves
 * for when Stockfish cannot run. Online games carry a `variant` and, for
 * chess960, the shuffled `start_fen` their moves must be replayed from.
 */

import { Chess as OpsChess, makeSquare, SquareSet } from "chessops";
import * as opsFen from "chessops/fen";
// The server already bundles the frontend's bot modules from here; the rules
// engine is shared the same way so client and server cannot disagree.
import {
  createGame,
  VARIANT_CHESS960,
  VARIANT_STANDARD,
} from '../../../../chess/src/engine/game/gameFactory.js';
import {
  chess960StartFen,
  randomChess960Index,
} from '../../../../chess/src/engine/chess960/positions.js';

export { VARIANT_CHESS960, VARIANT_STANDARD };

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** 'chess960' when asked for, otherwise 'standard'. */
export function normalizeVariant(variant) {
  return variant === VARIANT_CHESS960 ? VARIANT_CHESS960 : VARIANT_STANDARD;
}

/** The position a game of `variant` starts from. Chess960 draws one of the 960. */
export function startingFenFor(variant) {
  return normalizeVariant(variant) === VARIANT_CHESS960
    ? chess960StartFen(randomChess960Index())
    : STANDARD_START_FEN;
}

/** The rules engine for a stored position: chessops for chess960, chess.js otherwise. */
export function gameRules(fen, variant) {
  return createGame(fen, normalizeVariant(variant));
}

function loadPosition(fen) {
  const setup = opsFen.parseFen(fen);
  if (!setup.isOk) return null;
  const position = OpsChess.fromSetup(setup.unwrap());
  return position.isOk ? position.unwrap() : null;
}

export function isValidChess960Fen(fen) {
  // The FEN is written on a single UCI line, so newlines are never valid.
  return typeof fen === 'string' && !/[\r\n]/.test(fen) && loadPosition(fen) !== null;
}

/**
 * A legal move as a UCI string, preferring a capture. Castling comes out in
 * the chess960 form (king takes its own rook), which is also what Stockfish
 * returns with UCI_Chess960 enabled.
 */
export function chess960FallbackMove(fen) {
  const position = loadPosition(fen);
  if (!position) return null;
  let first = null;
  for (const [from, dests] of position.allDests()) {
    const pawn = position.board.pawn.has(from);
    for (const to of dests) {
      const promotion = pawn && SquareSet.backranks().has(to) ? "q" : "";
      const uci = makeSquare(from) + makeSquare(to) + promotion;
      if (position.board.get(to)) return uci;
      if (first === null) first = uci;
    }
  }
  return first;
}
