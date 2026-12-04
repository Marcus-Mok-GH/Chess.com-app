import { describe, expect, it } from 'vitest';
import http from 'node:http';
import express from 'express';
import { Chess } from 'chess.js';

import engineRouter from './engine.js';
import { evaluateDrawMove, selectDrawMove } from '../../../../chess/src/engine/bots/drawMove.js';
import { drawfish } from '../../../../chess/src/engine/bots/personalities/drawfish.js';
import { BOTS, botRequiresSubscription, getBotById } from '../../../../chess/src/engine/bots/bots.js';

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use('/engine', engineRouter);

const server = http.createServer(app);

async function listen() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

async function post(base, path, body) {
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

// The client (ChessGame.jsx) forwards a whitelisted subset of the personality.
function clientBotPayload(bot) {
  return {
    name: bot.name,
    depth: bot.depth,
    nodes: bot.nodes,
    blunderChance: bot.blunderChance,
    missedTacticsChance: bot.missedTacticsChance,
    maxStrength: bot.maxStrength,
    scriptedOpening: bot.scriptedOpening,
    playStyle: bot.playStyle,
    brilliant: bot.brilliant,
    stall: bot.stall,
    draw: bot.draw,
  };
}

const DRAW_BOT = clientBotPayload(drawfish);

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// A bare back rank: Rd8 is checkmate, and Drawfish refuses to win.
const BACK_RANK_MATE_FEN = '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1';

// White queen b6-c7 leaves the black king on a8 with no move and no check:
// stalemate, which is exactly the draw Drawfish wants.
const STALEMATE_FEN = 'k7/8/1Q6/8/8/8/8/K7 w - - 0 1';

// After 1.f3 e5, g2-g4 walks into ...Qh4#, the classic fool's mate.
const FOOLS_MATE_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2';

// Kxe2 leaves bare kings, an immediate draw by insufficient material.
const BARE_KINGS_FEN = '4k3/8/8/8/8/8/4q3/4K3 w - - 0 1';

// A lone pawn trade in an otherwise empty board, for the equal-trade check.
const PAWN_TRADE_FEN = '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';

const KNIGHT_SHUFFLE_HISTORY = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];

describe('Drawfish roster entry', () => {
  it('is registered as a free bot that only wants draws', () => {
    const bot = getBotById('drawfish');
    expect(bot.id).toBe('drawfish');
    expect(bot.name).toBe('Drawfish');
    expect(bot.draw).toBe(true);
    expect(bot.playStyle.aggression).toBe(0);
    expect(bot.playStyle.drawTolerance).toBe(1);
    expect(bot.blunderChance).toBe(0);
    expect(bot.missedTacticsChance).toBe(0);
    expect(botRequiresSubscription(bot)).toBe(false);
    expect(BOTS.some((candidate) => candidate.id === 'drawfish')).toBe(true);
  });

  it('keeps every quote set the board talks through', () => {
    for (const category of ['start', 'thinking', 'win', 'lose', 'draw', 'check', 'capture', 'goodMove', 'blunder', 'decline']) {
      expect(drawfish.quotes[category]?.length).toBeGreaterThan(0);
    }
  });

  it('does not change which bots are subscription-only', () => {
    const premium = BOTS.filter((bot) => bot.requiresSubscription).map((bot) => bot.id).sort();
    expect(premium).toEqual(['nadia', 'rex']);
  });
});

describe('evaluateDrawMove', () => {
  it('refuses to deliver checkmate', () => {
    const verdict = evaluateDrawMove(BACK_RANK_MATE_FEN, 'd1d8', { score: 100000, bestScore: 100000 });
    expect(verdict.draw).toBe(false);
    expect(verdict.reason).toBe('checkmate');
  });

  it('accepts stalemate as the draw it wants', () => {
    const verdict = evaluateDrawMove(STALEMATE_FEN, 'b6c7', { score: 10, bestScore: 10 });
    expect(verdict.draw).toBe(true);
    expect(verdict.reason).toBe('stalemate');
  });

  it('refuses a move that allows mate in one', () => {
    const verdict = evaluateDrawMove(FOOLS_MATE_FEN, 'g2g4', { score: 20, bestScore: 20 });
    expect(verdict.draw).toBe(false);
    expect(verdict.reason).toBe('mate-in-1-against');
  });

  it('accepts the capture that leaves insufficient material', () => {
    const verdict = evaluateDrawMove(BARE_KINGS_FEN, 'e1e2', { score: 20, bestScore: 20 });
    expect(verdict.draw).toBe(true);
    expect(verdict.reason).toBe('insufficient-material');
  });

  it('accepts a quiet move that completes the fifty-move rule', () => {
    const lateFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 99 50';
    const verdict = evaluateDrawMove(lateFen, 'g1f3', { score: 10, bestScore: 10 });
    expect(verdict.draw).toBe(true);
    expect(verdict.reason).toBe('fifty-move-draw');
  });

  it('accepts a move that completes a threefold repetition', () => {
    const verdict = evaluateDrawMove(START_FEN, 'g1f3', {
      score: 20,
      bestScore: 20,
      history: KNIGHT_SHUFFLE_HISTORY,
    });
    expect(verdict.draw).toBe(true);
    expect(verdict.reason).toBe('threefold-repetition');
  });

  it('ignores a history that does not replay onto the FEN', () => {
    const verdict = evaluateDrawMove(START_FEN, 'g1f3', {
      score: 20,
      bestScore: 20,
      history: ['e4', 'e5'],
    });
    expect(verdict.draw).toBe(true);
    expect(verdict.reason).toBe('equal');
  });

  it('rejects illegal moves and bad FENs', () => {
    expect(evaluateDrawMove(START_FEN, 'e2e5').reason).toBe('illegal-move');
    expect(evaluateDrawMove('not a fen', 'e2e4').reason).toBe('invalid-fen');
  });
});

describe('selectDrawMove', () => {
  it('prefers a quiet reversible move over the engine best pawn push', () => {
    const pick = selectDrawMove(START_FEN, [
      { move: 'e2e4', score: 30, depth: 10 },
      { move: 'g1f3', score: 20, depth: 10 },
    ]);
    expect(pick.move).toBe('g1f3');
    expect(pick.draw).toBe(true);
    expect(pick.refusedEnding).toBeNull();
  });

  it('plays the quiet rook move and reports the mate it refused', () => {
    const pick = selectDrawMove(BACK_RANK_MATE_FEN, [
      { move: 'd1d8', score: 100000, depth: 10 },
      { move: 'd1d2', score: 0, depth: 10 },
    ]);
    expect(pick.move).toBe('d1d2');
    expect(pick.draw).toBe(true);
    expect(pick.refusedEnding).toBe('checkmate');
  });

  it('takes the even trade that removes material', () => {
    const pick = selectDrawMove(PAWN_TRADE_FEN, [
      { move: 'e1d2', score: 5, depth: 10 },
      { move: 'e4d5', score: 5, depth: 10 },
    ]);
    expect(pick.move).toBe('e4d5');
    expect(pick.draw).toBe(true);
  });

  it('plays the engine move as a last resort when every move ends the game', () => {
    const pick = selectDrawMove(BACK_RANK_MATE_FEN, [{ move: 'd1d8', score: 100000, depth: 10 }]);
    expect(pick.move).toBe('d1d8');
    expect(pick.draw).toBe(false);
    expect(pick.reason).toBe('no-draw-move-available');
  });

  it('returns null without candidates so the caller falls back to the engine', () => {
    expect(selectDrawMove(START_FEN, [])).toBeNull();
    expect(selectDrawMove(START_FEN, undefined)).toBeNull();
  });
});

describe('POST /engine/move for Drawfish', () => {
  it('answers with a legal draw-seeking move', { timeout: 30000 }, async () => {
    const base = await listen();
    const response = await post(base, '/engine/move', { fen: START_FEN, bot: DRAW_BOT, history: [] });
    expect(response.status).toBe(200);
    expect(response.data.draw).toBe(true);
    expect(response.data.refusedEnding).toBeNull();
    expect(response.data.brilliant).toBe(false);

    const chess = new Chess(START_FEN);
    expect(chess.move(response.data.bestMove)).toBeTruthy();
    server.close();
  });

  it('refuses an available checkmate even when it is the engine best move', { timeout: 30000 }, async () => {
    const base = await listen();
    const response = await post(base, '/engine/move', {
      fen: BACK_RANK_MATE_FEN,
      bot: DRAW_BOT,
      history: [],
    });
    expect(response.status).toBe(200);
    expect(response.data.bestMove).not.toBe('d1d8');

    const chess = new Chess(BACK_RANK_MATE_FEN);
    const played = chess.move(response.data.bestMove);
    expect(played).toBeTruthy();
    expect(chess.isCheckmate()).toBe(false);
    server.close();
  });
});
