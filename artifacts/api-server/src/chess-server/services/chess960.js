/**
 * Chess960 support for the engine.
 *
 * chess.js cannot load these positions: their castling rights name the rook
 * files, which it rejects. chessops validates them and supplies legal moves
 * for when Stockfish cannot run.
 */

import { Chess as OpsChess, makeSquare, SquareSet } from "chessops";
import * as opsFen from "chessops/fen";

function loadPosition(fen) {
  const setup = opsFen.parseFen(fen);
  if (!setup.isOk) return null;
  const position = OpsChess.fromSetup(setup.unwrap());
  return position.isOk ? position.unwrap() : null;
}

export function isValidChess960Fen(fen) {
  // The FEN is written on a single UCI line, so newlines are never valid.
  return typeof fen === "string" && !/[\r\n]/.test(fen) && loadPosition(fen) !== null;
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
