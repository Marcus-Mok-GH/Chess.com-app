/**
 * Draw detection for the Drawfish personality.
 *
 * Drawfish only wants the draw. Every candidate move is judged by how close it
 * brings the game to a half point for both sides:
 *
 *  Immediate draws — a move that ends the game in a draw is the whole plan:
 *  stalemate, threefold repetition, the fifty-move rule, or insufficient
 *  material after a capture. These are accepted with a huge score.
 *
 *  Hard vetoes — moves that hand the game to either side are rejected:
 *   - delivering checkmate (Drawfish refuses to win),
 *   - leaving the opponent a checkmate on the next move (refuses to lose).
 *
 *  Soft preferences — among the surviving moves, the most equal move wins:
 *  even trades that reduce material, engine evaluations closest to zero,
 *  quiet non-forcing moves, more legal replies for the opponent, plenty of
 *  material already off the board, and positions one repetition away from a
 *  threefold draw. Checks, pawn pushes (they reset the fifty-move clock),
 *  hanging material and locked positions are penalised.
 *
 * Everything here is pure and stateless given the FEN, the candidate list and
 * the SAN history, so the same inputs always produce the same pick. The
 * history is replayed once per pick, and repetition checks are skipped when
 * the replay does not land on the given position.
 */

import { Chess } from 'chess.js';
import { applyUciMove } from './brilliantMove.js';
import { positionKey, replayPositionKeys } from './stallMove.js';

/** Centipawn material values, for pricing what a move hangs or takes. */
const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function halfmoveClock(fen) {
  // FEN fields: board, turn, castling, en passant, halfmove clock, fullmove.
  const value = Number.parseInt(String(fen || '').trim().split(/\s+/)[4], 10);
  return Number.isFinite(value) ? value : 0;
}

/**
 * One pass over the opponent's replies: whether any of them is immediate
 * checkmate, and the most material the opponent can win on the spot, net of
 * an immediate recapture on the same square. Only checking replies can be
 * mate and only captures win material, so only those are actually played.
 */
function scanOpponentReplies(chess, replies) {
  let bestNetCapture = 0;
  for (const reply of replies) {
    const givesCheck = /[+#]/.test(reply.san || '');
    if (!givesCheck && !reply.captured) continue;
    const capturedValue = reply.captured ? PIECE_VALUES[reply.captured] || 0 : 0;
    const applied = chess.move(reply);
    if (!applied) continue;
    if (givesCheck && chess.moves().length === 0) {
      chess.undo();
      return { matesInOne: true, bestNetCapture };
    }
    if (capturedValue > 0) {
      let recapture = 0;
      for (const mine of chess.moves({ verbose: true })) {
        if (mine.to === reply.to && mine.captured) {
          recapture = Math.max(recapture, PIECE_VALUES[mine.captured] || 0);
        }
      }
      bestNetCapture = Math.max(bestNetCapture, capturedValue - recapture);
    }
    chess.undo();
  }
  return { matesInOne: false, bestNetCapture };
}

/**
 * Judge a single candidate move for how well it steers toward a draw.
 *
 * @param {string} fen - Position before the move.
 * @param {string} uci - Candidate move in UCI form.
 * @param {object} [options]
 * @param {number} [options.score] - Engine score for the move (side to move's view).
 * @param {number} [options.bestScore] - Engine score of the position's best move.
 * @param {string[]} [options.history] - SAN moves played so far.
 * @param {{ keys: string[] }|null} [options.replay] - Precomputed replay keys,
 *   so selectDrawMove replays the history once for all candidates.
 * @returns {{ draw: boolean, move: string, san?: string, reason: string, drawScore: number }}
 */
export function evaluateDrawMove(fen, uci, options = {}) {
  const { score = null, bestScore = null, history = [] } = options;
  const replay =
    'replay' in options
      ? options.replay
      : (() => {
          const keys = replayPositionKeys(history, fen);
          return keys ? { keys } : null;
        })();

  const rejected = (reason) => ({ draw: false, move: uci, drawScore: -Infinity, reason });
  const finished = (reason) => ({ draw: true, move: uci, san: applied?.san, reason, drawScore: 1000 });

  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return rejected('invalid-fen');
  }
  const halfmoveBefore = halfmoveClock(fen);

  const applied = applyUciMove(chess, uci);
  if (!applied) return rejected('illegal-move');

  const replies = chess.moves({ verbose: true });

  // No legal reply: stalemate is the draw Drawfish is looking for, while
  // checkmate is the win it refuses to take.
  if (replies.length === 0) {
    return chess.isCheck() ? rejected('checkmate') : finished('stalemate');
  }

  // These endings are draws however the position is reached.
  if (chess.isInsufficientMaterial()) return finished('insufficient-material');
  if (halfmoveClock(chess.fen()) >= 100) return finished('fifty-move-draw');

  const resultKey = positionKey(chess.fen());
  const occurrences = replay
    ? replay.keys.reduce((count, key) => count + (key === resultKey ? 1 : 0), 0)
    : 0;
  if (occurrences >= 2) return finished('threefold-repetition');

  // Survival: never hand the opponent a mate on the spot. Losing is not the
  // goal any more than winning is.
  const { matesInOne, bestNetCapture } = scanOpponentReplies(chess, replies);
  if (matesInOne) return rejected('mate-in-1-against');

  let drawScore = 100;

  // Checks force replies and push the game toward a decision. Drawfish keeps
  // it quiet.
  const givesCheck = chess.isCheck();
  if (givesCheck) drawScore -= 30;

  // Trades are the draw-seeker's favourite move: equal value leaves both
  // sides with less to attack with. Only even-or-better trades are good; a
  // capture that drops material tries to lose instead.
  const capturedValue = applied.captured ? PIECE_VALUES[applied.captured] || 0 : 0;
  if (capturedValue > 0) {
    const net = capturedValue - bestNetCapture;
    if (net >= 0) drawScore += 35 + Math.min(25, Math.round(net / 40));
    else drawScore -= Math.min(90, Math.round(-net / 8));
  }

  // Do not hang material for free.
  if (bestNetCapture > 0) drawScore -= Math.min(90, Math.round(bestNetCapture / 8));

  // Pawn pushes are irreversible and, late in the game, reset the fifty-move
  // clock that was about to deliver the draw.
  if (applied.piece === 'p') {
    drawScore -= halfmoveBefore >= 80 ? 55 : 8;
  }

  // The engine score is the side-to-move's view: zero is a drawn position, so
  // the closer to zero the move leaves the game, the better it serves Drawfish.
  if (Number.isFinite(score)) {
    drawScore -= Math.min(70, Math.round(Math.abs(score) / 12));
    // Forced mates on either side are exactly what a draw-seeker avoids.
    if (score <= -90000 || score >= 90000) drawScore -= 200;
  }

  // Keep the opponent swimming in legal replies: a cramped king is how mates
  // (and accidental wins) happen.
  const opponentMoves = replies.length;
  if (opponentMoves <= 2) drawScore -= 60;
  else if (opponentMoves <= 4) drawScore -= 30;
  else if (opponentMoves <= 7) drawScore -= 10;

  // The fewer pieces remain, the closer every draw gets.
  const pieceCount = chess.board().flat().filter(Boolean).length;
  if (pieceCount <= 6) drawScore += 25;
  if (pieceCount <= 4) drawScore += 20;

  // A position that already occurred once is one shuffle away from the
  // threefold repetition Drawfish wants.
  if (occurrences === 1) drawScore += 20;

  return { draw: true, move: uci, san: applied.san, reason: 'equal', drawScore };
}

/**
 * Pick the move for a draw-seeking bot from the scored candidates. Returns
 * `null` when there is nothing to choose from, otherwise
 * `{ move, draw, reason, drawScore, score, refusedEnding }`:
 *
 *  - the most drawish (highest-scoring) move wins,
 *  - `refusedEnding` is 'checkmate' when the engine's best move would have
 *    won and Drawfish declined it in favour of keeping the game level,
 *  - when every candidate ends the game anyway, the engine's best move is
 *    played as a last resort.
 */
export function selectDrawMove(fen, candidates, options = {}) {
  const { history = [] } = options;
  const keys = replayPositionKeys(history, fen);
  const replay = keys ? { keys } : null;

  const seen = new Set();
  const ranked = [];
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    if (!candidate || typeof candidate.move !== 'string' || seen.has(candidate.move)) continue;
    seen.add(candidate.move);
    ranked.push({
      move: candidate.move,
      score: Number.isFinite(Number(candidate.score)) ? Number(candidate.score) : null,
      depth: Number(candidate.depth) || 0,
    });
  }
  if (ranked.length === 0) return null;

  const scored = ranked
    .filter((candidate) => Number.isFinite(candidate.score))
    .sort((a, b) => b.score - a.score || b.depth - a.depth);
  const best = scored[0] || null;

  const verdicts = new Map();
  const accepted = [];
  for (const candidate of ranked) {
    const verdict = evaluateDrawMove(fen, candidate.move, {
      score: candidate.score,
      bestScore: best?.score ?? null,
      replay,
    });
    verdicts.set(candidate.move, verdict);
    if (verdict.draw) accepted.push({ ...candidate, drawScore: verdict.drawScore });
  }

  if (accepted.length === 0) {
    const fallback = best || ranked[0];
    return {
      move: fallback.move,
      draw: false,
      reason: 'no-draw-move-available',
      drawScore: null,
      score: fallback.score,
      refusedEnding: null,
    };
  }

  accepted.sort(
    (a, b) =>
      b.drawScore - a.drawScore ||
      Math.abs(a.score ?? Infinity) - Math.abs(b.score ?? Infinity) ||
      (a.move < b.move ? -1 : a.move > b.move ? 1 : 0),
  );
  const chosen = accepted[0];

  const bestVerdict = best ? verdicts.get(best.move) : null;
  const refusedEnding =
    best && bestVerdict && !bestVerdict.draw && bestVerdict.reason === 'checkmate' && chosen.move !== best.move
      ? 'checkmate'
      : null;

  return {
    move: chosen.move,
    draw: true,
    reason: 'draw',
    drawScore: chosen.drawScore,
    score: chosen.score,
    refusedEnding,
    alternatives: accepted.slice(1).map(({ move, score, drawScore }) => ({ move, score, drawScore })),
  };
}

export default { selectDrawMove, evaluateDrawMove };
