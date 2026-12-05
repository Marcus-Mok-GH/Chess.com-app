import { beforeEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import express from 'express';

// Drives the online game routes over HTTP against a faked database, for games
// stored with the chess960 variant.
vi.mock('../db.js', () => ({
  query: vi.fn(),
}));

vi.mock('../auth.js', () => ({
  getSessionCookieToken: vi.fn(() => null),
  validateSession: vi.fn().mockResolvedValue(1),
  createSession: vi.fn(),
  deleteSession: vi.fn(),
  getSessionToken: vi.fn((req) => {
    const authorization = req?.headers?.authorization;
    return typeof authorization === 'string' && authorization.startsWith('Bearer ')
      ? authorization.slice(7).trim() || null
      : null;
  }),
}));

vi.mock('../services/gameUtils.js', () => ({
  userIdFromPlayerId: (pid) => {
    const m = typeof pid === 'string' ? pid.match(/^user_(\d+)/) : null;
    return m ? Number(m[1]) : null;
  },
  hasValidEloPair: () => true,
}));

vi.mock('../kv/onlineGameKv.js', () => ({
  getOnlineGameKv: vi.fn(),
}));

import { query } from '../db.js';
import { validateSession } from '../auth.js';
import { getOnlineGameKv } from '../kv/onlineGameKv.js';
import { Chess960Game } from '../../../../chess/src/engine/chess960/Chess960Game.js';

// White king c1 between rooks b1 and e1, black king a8: white can castle at once.
const START_960 = 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1';

let gameRoutes;
let mockKv;

function chess960Game(overrides = {}) {
  return {
    game_id: 'GAME960',
    status: 'playing',
    fen: START_960,
    move_history: [],
    move_count: 0,
    variant: 'chess960',
    start_fen: START_960,
    white_player_id: 'user_1',
    black_player_id: 'user_2',
    white_player_name: 'Alice',
    black_player_name: 'Bob',
    white_elo: 1200,
    black_elo: 1400,
    game_mode: 'friendly',
    time_control: 'unlimited',
    ...overrides,
  };
}

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/games', gameRoutes);
  return app;
}

function loopback(app, method, path, body) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      const data = body !== undefined ? JSON.stringify(body) : '';
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path,
          method,
          headers: {
            Authorization: 'Bearer test-token',
            ...(body !== undefined ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
          },
        },
        (res) => {
          let buf = '';
          res.on('data', (c) => (buf += c));
          res.on('end', () => server.close(() => {
            let parsed;
            try { parsed = JSON.parse(buf); } catch { parsed = buf; }
            resolve({ status: res.statusCode, body: parsed });
          }));
        },
      );
      req.on('error', (e) => server.close(() => reject(e)));
      if (body !== undefined) req.write(data);
      req.end();
    });
  });
}

beforeEach(async () => {
  vi.resetAllMocks();
  validateSession.mockResolvedValue(1);
  mockKv = {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
  };
  getOnlineGameKv.mockReturnValue(mockKv);
  gameRoutes = (await import('./games.js')).default;
});

describe('online chess960 games', () => {
  it('accepts castling played as the king taking its own rook', async () => {
    const app = buildApp();
    const updated = chess960Game({ move_count: 1 });
    query
      .mockResolvedValueOnce({ rows: [chess960Game()] })
      .mockResolvedValueOnce({ rows: [updated], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await loopback(app, 'POST', '/api/games/GAME960/move', {
      move: { from: 'c1', to: 'e1' }, playerId: 'user_1', expectedMoveCount: 0,
    });

    expect(res.status).toBe(200);
    expect(res.body.moveCount).toBe(1);
    const after = new Chess960Game(res.body.fen);
    expect(after.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(after.get('f1')).toEqual({ type: 'r', color: 'w' });
    expect(JSON.parse(res.body.moveHistory[0]).san).toBe('O-O');

    // The same position is what the database was told to store.
    const update = query.mock.calls.find(([sql]) => /UPDATE active_games/.test(sql));
    expect(update[1][0]).toBe(res.body.fen);
  });

  it('refuses a move that is not legal in the shuffled position', async () => {
    const app = buildApp();
    query.mockResolvedValueOnce({ rows: [chess960Game()] });

    const res = await loopback(app, 'POST', '/api/games/GAME960/move', {
      move: { from: 'c1', to: 'c3' }, playerId: 'user_1', expectedMoveCount: 0,
    });

    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/illegal/i);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('keeps the variant and starting position on the saved record', async () => {
    const app = buildApp();
    query
      .mockResolvedValueOnce({ rows: [chess960Game()] })
      .mockResolvedValueOnce({ rows: [chess960Game({ move_count: 1 })], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    await loopback(app, 'POST', '/api/games/GAME960/move', {
      move: { from: 'b1', to: 'b2' }, playerId: 'user_1', expectedMoveCount: 0,
    });

    const snapshot = query.mock.calls.find(([sql]) => /INSERT INTO games/.test(sql));
    expect(snapshot[0]).toContain('variant, start_fen');
    expect(snapshot[1].slice(-2)).toEqual(['chess960', START_960]);
  });

  it('validates a checkmate claimed in a chess960 game', async () => {
    const app = buildApp();
    // White has just played Rg8#: the black king on a8 is mated by the rook on
    // g8 with the white king on b6 covering the escape squares.
    const mated = new Chess960Game('k7/8/1K6/8/8/8/8/6R1 w - - 0 1');
    mated.move('g1g8');
    // The game began from the shuffled start; the mating position is a later one.
    const played = chess960Game({ fen: mated.fen(), move_count: 1 });
    query
      .mockResolvedValueOnce({ rows: [played] })
      .mockResolvedValueOnce({ rows: [{ ...played, status: 'ended' }], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await loopback(app, 'POST', '/api/games/GAME960/end', {
      playerId: 'user_1', result: 'white', reason: 'checkmate',
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, result: 'white' });
    const saved = query.mock.calls.find(([sql]) => /INSERT INTO games/.test(sql));
    expect(saved[1].slice(-2)).toEqual(['chess960', START_960]);
  });

  it('rejects a checkmate claim when the position is not checkmate', async () => {
    const app = buildApp();
    query.mockResolvedValueOnce({ rows: [chess960Game()] });

    const res = await loopback(app, 'POST', '/api/games/GAME960/end', {
      playerId: 'user_1', result: 'white', reason: 'checkmate',
    });

    expect(res.status).toBe(422);
  });

  it('validates a threefold repetition by replaying from the shuffled start', async () => {
    const app = buildApp();
    const game = new Chess960Game(START_960);
    const cycle = ['e1e2', 'a8a7', 'e2e1', 'a7a8'];
    const stored = [];
    for (let round = 0; round < 3; round++) {
      for (const uci of cycle) {
        const move = game.move(uci);
        stored.push({ san: move.san, from: move.from, to: move.to });
      }
    }
    expect(game.isThreefoldRepetition()).toBe(true);
    query
      .mockResolvedValueOnce({ rows: [chess960Game({ fen: game.fen(), move_history: stored, move_count: 12 })] })
      .mockResolvedValueOnce({ rows: [chess960Game({ fen: game.fen(), status: 'ended' })], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await loopback(app, 'POST', '/api/games/GAME960/end', {
      playerId: 'user_1', result: 'draw', reason: 'threefold_repetition',
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, result: 'draw' });
  });
});
