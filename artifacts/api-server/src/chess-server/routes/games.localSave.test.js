import { beforeEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import express from 'express';

vi.mock('../db.js', () => ({ query: vi.fn(), withTransaction: vi.fn() }));
vi.mock('../auth.js', () => ({
  getSessionCookieToken: vi.fn(() => null),
  getSessionToken: vi.fn((req) => {
    const auth = req.headers?.authorization || '';
    return typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
  }),
  validateSession: vi.fn(),
}));
vi.mock('../services/antiCheatService.js', () => ({
  getIntegrityReviews: vi.fn(),
  isIntegrityReviewer: vi.fn(),
  scheduleGameAnalysis: vi.fn(),
  recordIntegrityDecision: vi.fn(),
}));

import { query } from '../db.js';
import { validateSession } from '../auth.js';

let routes;

function loopback(app, method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const data = body == null ? null : JSON.stringify(body);
      const reqHeaders = { ...headers };
      if (data != null) {
        reqHeaders['content-type'] = 'application/json';
        reqHeaders['content-length'] = Buffer.byteLength(data);
      }
      const req = http.request({ host: '127.0.0.1', port, path, method, headers: reqHeaders }, (res) => {
        let buf = '';
        res.on('data', (chunk) => { buf += chunk; });
        res.on('end', () => {
          server.close();
          let parsed = null;
          try { parsed = buf ? JSON.parse(buf) : null; } catch { parsed = buf; }
          resolve({ status: res.statusCode, body: parsed });
        });
      });
      req.on('error', (error) => { server.close(); reject(error); });
      if (data != null) req.write(data);
      req.end();
    });
  });
}

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/games', routes);
  return app;
}

function saveGame(body) {
  return loopback(buildApp(), 'POST', '/api/games/save', body, { Authorization: 'Bearer token' });
}

const BASE_BODY = {
  gameCode: 'RESIGN1',
  gameMode: 'local',
  userId: '7',
  opponentName: 'Nelson',
  playerColor: 'white',
  finalFen: 'f',
  moveHistory: [],
};

async function upsertCall(payload) {
  query.mockResolvedValue({ rows: [{ id: 1, game_code: 'RESIGN1' }], rowCount: 1 });
  const res = await saveGame({ ...BASE_BODY, ...payload });
  expect(res.status).toBe(200);
  return query.mock.calls.at(-1);
}

beforeEach(async () => {
  vi.clearAllMocks();
  validateSession.mockResolvedValue('7');
  routes = (await import('./games.js')).default;
});

describe('POST /api/games/save', () => {
  it('writes the winning side when a bot game is resigned', async () => {
    const [sql, params] = await upsertCall({ result: 'black' });

    expect(params).toContain('black');
    expect(params).toContain('completed');
    expect(String(sql)).not.toMatch(/status = 'in_progress'/);
  });

  it('never lets an in-progress snapshot overwrite a finished game', async () => {
    const [sql] = await upsertCall({ result: 'in_progress' });

    // The update only applies while the stored game is unfinished, or when the
    // incoming row itself carries the final result.
    expect(String(sql).replace(/\s+/g, ' ')).toMatch(
      /AND \(games\.result IS NULL OR games\.result = 'in_progress' OR EXCLUDED\.result <> 'in_progress'\)/,
    );
  });

  it('treats a late in-progress snapshot of a finished game as a successful no-op', async () => {
    query
      // username lookup for the authenticated player
      .mockResolvedValueOnce({ rows: [{ username: 'tester' }], rowCount: 1 })
      // the guarded upsert matches nothing
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      // the game already has a final result
      .mockResolvedValueOnce({
        rows: [{
          id: 9,
          game_code: 'RESIGN1',
          result: 'black',
          white_player_id: '7',
          black_player_id: null,
        }],
        rowCount: 1,
      });

    const res = await saveGame({ ...BASE_BODY, result: 'in_progress' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: 'Game already finished',
      gameId: 9,
      gameCode: 'RESIGN1',
    });
  });

  it('still rejects a game code that belongs to another player', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ username: 'tester' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{
          id: 9,
          game_code: 'RESIGN1',
          result: 'in_progress',
          white_player_id: 'someone-else',
          black_player_id: null,
        }],
        rowCount: 1,
      });

    const res = await saveGame({ ...BASE_BODY, result: 'black' });

    expect(res.status).toBe(409);
  });
});
