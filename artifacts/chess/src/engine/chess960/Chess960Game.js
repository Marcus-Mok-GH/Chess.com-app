// Chess960 rules engine: chessops behind the chess.js facade the game
// subsystem consumes. chess.js cannot do 960 castling, so 960 games create
// this instead of `new Chess()`. See createGame in gameFactory.js.
import { Chess as OpsChess, parseSquare, makeSquare, parseUci, makeUci, SquareSet } from 'chessops';
import * as opsFen from 'chessops/fen';
import * as opsSan from 'chessops/san';

const ROLE_TO_TYPE = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
const TYPE_TO_ROLE = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };
const TYPE_FROM_ROLE = { queen: 'q', rook: 'r', bishop: 'b', knight: 'n' };
const PROMOTION_ROLES = ['queen', 'rook', 'bishop', 'knight'];

export function loadOpsPosition(fen) {
  const setup = opsFen.parseFen(fen);
  if (!setup.isOk) throw new Error(`Invalid FEN: ${fen}`);
  const pos = OpsChess.fromSetup(setup.unwrap());
  if (!pos.isOk) throw new Error(`Invalid position: ${fen}`);
  return pos.unwrap();
}

const toJsPiece = (p) => (p ? { type: ROLE_TO_TYPE[p.role], color: p.color === 'white' ? 'w' : 'b' } : undefined);
const toJsColor = (c) => (c === 'white' ? 'w' : 'b');
// A chessops square number for a valid name ('e4') or number, else undefined.
const toSquare = (value) => {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 && value < 64 ? value : undefined;
  if (typeof value === 'string' && /^[a-h][1-8]$/.test(value)) return parseSquare(value);
  return undefined;
};

/**
 * True when a king move is Chess960 castling: the king lands on its own rook
 * and that rook still holds castling rights. chessops handles the rest.
 */
export function isCastlingMove(pos, move) {
  const target = pos.board.get(move.to);
  return !!target && target.color === pos.turn && target.role === 'rook' && pos.castles.castlingRights.has(move.to);
}

/** Legal king+rook pairs as chess.js flags ('k' kingside, 'q' queenside). */
function castlingSide(pos, move) {
  return pos.castles.rook[pos.turn].a === move.to ? 'q' : 'k';
}

const FILE_NAMES = 'abcdefgh';

/**
 * Castling rights in X-FEN: K/Q when the rook stands on the h- or a-file, the
 * rook's file letter otherwise. chessops itself writes K/Q for any rook that
 * is the outermost one on its side of the king, which can make a shuffled
 * position look like ordinary chess; naming inner rooks keeps every chess960
 * position recognisable. Ordinary chess still comes out as KQkq.
 */
function castlingField(pos) {
  const byColor = [[], []];
  for (const square of pos.castles.castlingRights) {
    const file = square & 7;
    const letter = file === 7 ? 'k' : file === 0 ? 'q' : FILE_NAMES[file];
    byColor[square < 8 ? 0 : 1].push({ file, letter });
  }
  // Match chess.js's order (K before Q) and otherwise go by file.
  const format = (entries) => {
    const kingside = entries.filter((e) => e.letter === 'k');
    const rest = entries.filter((e) => e.letter !== 'k').sort((a, b) => a.file - b.file);
    return [...kingside, ...rest].map((e) => e.letter).join('');
  };
  const field = format(byColor[0]).toUpperCase() + format(byColor[1]);
  return field || '-';
}

const toFen = (pos) => {
  const fields = opsFen.makeFen(pos.toSetup()).split(' ');
  fields[2] = castlingField(pos);
  return fields.join(' ');
};

// Two positions are the same for the repetition rule when board, side to
// move, castling rights and any capturable en passant square match. Move
// counters do not count. chessops only records an en passant square when a
// capture is actually legal, which is what the rule requires.
const positionKey = (pos) => toFen(pos).split(' ').slice(0, 4).join(' ');

// chess.js flag letters in their canonical order: n normal, b pawn double
// push, e en passant, c capture, p promotion, k/q castling. A promotion
// that is not a capture keeps `n`; a bare en passant is just `e`.
const FLAG_ORDER = ['n', 'b', 'e', 'c', 'p', 'k', 'q'];
function computeFlags(pos, move, castle) {
  const piece = pos.board.get(move.from);
  const captured = pos.board.get(move.to);
  const enPassant = piece.role === 'pawn' && !captured && pos.epSquare === move.to;
  const capture = !!captured && !castle;
  const flags = new Set();
  if (castle) flags.add(castlingSide(pos, move));
  if (piece.role === 'pawn' && Math.abs(move.to - move.from) === 16) flags.add('b');
  if (enPassant) flags.add('e');
  if (capture) flags.add('c');
  if (move.promotion) flags.add('p');
  if (flags.size === 0 || (!capture && move.promotion)) flags.add('n');
  return FLAG_ORDER.filter((f) => flags.has(f)).join('');
}

export class Chess960Game {
  constructor(fen) {
    this._pos = loadOpsPosition(fen);
    this._history = [];
  }

  fen() {
    return toFen(this._pos);
  }

  turn() {
    return toJsColor(this._pos.turn);
  }

  get(square) {
    const sq = toSquare(square);
    return sq === undefined ? undefined : toJsPiece(this._pos.board.get(sq));
  }

  board() {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      const row = [];
      for (let c = 0; c < 8; c++) {
        const square = r * 8 + c;
        const piece = this._pos.board.get(square);
        row.push(piece ? { square: makeSquare(square), ...toJsPiece(piece) } : null);
      }
      rows.push(row);
    }
    return rows;
  }

  isCheck() {
    return this._pos.isCheck();
  }

  inCheck() {
    return this._pos.isCheck();
  }

  isCheckmate() {
    return this._pos.isCheckmate();
  }

  isStalemate() {
    return this._pos.isStalemate();
  }

  isInsufficientMaterial() {
    return this._pos.isInsufficientMaterial();
  }

  /** Times the current position has occurred, counting this one. */
  _repetitions() {
    const key = positionKey(this._pos);
    let count = 1;
    for (const entry of this._history) {
      if (positionKey(entry.position) === key) count += 1;
    }
    return count;
  }

  isThreefoldRepetition() {
    return this._repetitions() >= 3;
  }

  isFivefoldRepetition() {
    return this._repetitions() >= 5;
  }

  isDrawByFiftyMoves() {
    return this._pos.halfmoves >= 100 && !this.isCheckmate();
  }

  isDrawBySeventyfiveMoves() {
    return this._pos.halfmoves >= 150 && !this.isCheckmate();
  }

  // Same definition as chess.js: a claimable draw (repetition or the fifty-
  // move rule) counts, not only stalemate and insufficient material.
  isDraw() {
    const outcome = this._pos.outcome();
    return (!!outcome && !outcome.winner) || this.isDrawByFiftyMoves() || this.isThreefoldRepetition();
  }

  isGameOver() {
    return this.isCheckmate() || this.isStalemate() || this.isDraw();
  }

  /**
   * Legal moves as chess.js verbose objects. Castling appears as the king
   * moving onto its own rook (the 960 convention), which is exactly what the
   * board sends when a player drags the king onto the rook.
   *
   * Unlike chess.js, listed moves carry no `after` FEN: computing one per
   * legal move means replaying every move on a copy, and nothing in the app
   * reads it. Played moves (from `move()`) do have `after`.
   */
  moves({ square, verbose = true } = {}) {
    const pos = this._pos;
    const fromSquare = square === undefined ? undefined : toSquare(square);
    if (square !== undefined && fromSquare === undefined) return [];
    const white = pos.turn === 'white';
    const out = [];
    for (const [from, dests] of pos.allDests()) {
      if (fromSquare !== undefined && from !== fromSquare) continue;
      const pawn = pos.board.pawn.has(from);
      for (const to of dests) {
        const move = { from, to };
        // A pawn reaching the last rank promotes; chessops wants the role.
        if (pawn && (white ? to >= 56 : to < 8)) {
          for (const promotion of PROMOTION_ROLES) out.push({ ...move, promotion });
        } else {
          out.push(move);
        }
      }
    }
    if (!verbose) return out.map((m) => this._sanOf(m));
    return out.map((m) => this._record(m));
  }

  /** Applies a move ({from,to,promotion}, a UCI string or SAN). Returns the record, or null if illegal. */
  move(input) {
    let move = null;
    let san = null;
    if (typeof input === 'string') {
      if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(input)) move = parseUci(input);
      else {
        // parseSan returns the move itself, or undefined when the SAN is illegal.
        const parsed = opsSan.parseSan(this._pos, input);
        if (parsed) { move = parsed; san = input; }
      }
    } else if (input && input.from !== undefined && input.to !== undefined) {
      // Accept chess.js-style square names or chessops numeric squares. A
      // name that is not a square must be refused, not passed to chessops.
      const from = toSquare(input.from);
      const to = toSquare(input.to);
      if (from === undefined || to === undefined) return null;
      move = { from, to };
      // The board sends `promotion` with every move; like chess.js, only a
      // pawn actually reaching the last rank uses it.
      if (this._pos.board.pawn.has(from) && SquareSet.backranks().has(to)) {
        move.promotion = TYPE_TO_ROLE[input.promotion] || 'queen';
      }
    }
    if (!move || !this._pos.isLegal(move)) return null;
    const record = this._record(move, san);
    // chessops positions are immutable-style: no undo, so snapshot first.
    this._history.push({ record, position: this._pos });
    this._pos = this._pos.clone();
    this._pos.play(move);
    record.after = this.fen();
    return record;
  }

  undo() {
    const last = this._history.pop();
    if (!last) return null;
    this._pos = last.position;
    return last.record;
  }

  /** An independent copy, including the move history. */
  clone() {
    const copy = new Chess960Game(this.fen());
    copy._pos = this._pos;
    copy._history = this._history.slice();
    return copy;
  }

  history({ verbose = false } = {}) {
    const records = this._history.map((h) => h.record);
    return verbose ? records : records.map((r) => r.san);
  }

  // ── internals ───────────────────────────────────────────────────────

  _sanOf(move) {
    return opsSan.makeSan(this._pos, move);
  }

  /** chess.js-shaped description of a legal move about to be played. */
  _record(move, san) {
    const pos = this._pos;
    const piece = pos.board.get(move.from);
    const captured = pos.board.get(move.to);
    const castle = isCastlingMove(pos, move);
    // En passant has no piece on the destination square: the captured pawn
    // sits beside the moving pawn, on the rank it left.
    const enPassant = piece.role === 'pawn' && !captured && pos.epSquare === move.to;
    const capturedType = captured && !castle ? ROLE_TO_TYPE[captured.role] : enPassant ? 'p' : undefined;
    return {
      san: san || opsSan.makeSan(pos, move),
      lan: makeUci(move),
      from: makeSquare(move.from),
      to: makeSquare(move.to),
      piece: ROLE_TO_TYPE[piece.role],
      color: toJsColor(pos.turn),
      captured: capturedType,
      promotion: move.promotion ? TYPE_FROM_ROLE[move.promotion] : undefined,
      flags: computeFlags(pos, move, castle),
      before: toFen(pos),
      after: undefined,
      ...(castle ? this._castlingRecord(move) : {}),
    };
  }

  /** Where the king and rook end up after castling, for the two-piece animation. */
  _castlingRecord(move) {
    const white = this._pos.turn === 'white';
    const queenside = castlingSide(this._pos, move) === 'q';
    const rank = white ? '1' : '8';
    return {
      kingTo: (queenside ? 'c' : 'g') + rank,
      rookFrom: makeSquare(move.to),
      rookTo: (queenside ? 'd' : 'f') + rank,
    };
  }
}

export { ROLE_TO_TYPE, TYPE_TO_ROLE, toJsPiece, toJsColor };
