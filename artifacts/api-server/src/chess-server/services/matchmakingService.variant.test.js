import { describe, expect, it, vi, beforeEach } from 'vitest';

// The matchmaking service is exercised against a fake queue so the pairing
// rules can be checked without a database.
const h = vi.hoisted(() => ({ rows: [], queries: [], txQueries: [] }));

vi.mock('../db.js', () => ({
  query: vi.fn(async (text, params) => {
    h.queries.push({ text, params });
    return { rows: h.rows, rowCount: h.rows.length };
  }),
  withTransaction: vi.fn(async (fn) => fn({
    query: vi.fn(async (text, params) => {
      h.txQueries.push({ text, params });
      // createMatch first confirms both players are still queued.
      if (/SELECT count\(\*\) FROM matchmaking_queue/.test(text)) {
        return { rows: [{ count: String(h.rows.length) }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }),
  })),
}));

import { MatchmakingService } from './matchmakingService.js';
import { findActiveGameForAccount } from './activeGameGuard.js';

vi.mock('./activeGameGuard.js', () => ({
  accountIdForPlayer: (id) => id,
  findActiveGameForAccount: vi.fn(async () => null),
  lockAccounts: vi.fn(async () => {}),
}));

const seeker = (id, extra = {}) => ({
  id,
  player_id: `p${id}`,
  player_name: `Player ${id}`,
  elo: 1500,
  is_ranked: true,
  time_control: 'blitz',
  variant: 'standard',
  joined_at: new Date(Date.now() - 60000).toISOString(),
  socket_id: `s${id}`,
  ...extra,
});

async function pair(rows) {
  h.rows = rows;
  h.queries = [];
  h.txQueries = [];
  await new MatchmakingService().processPool('blitz');
  const insert = h.txQueries.find((q) => /INSERT INTO active_games/.test(q.text));
  return insert ? insert.params : null;
}

describe('matchmaking pairs by rules variant', () => {
  beforeEach(() => {
    vi.mocked(findActiveGameForAccount).mockResolvedValue(null);
  });

  it('never pairs a chess960 seeker with an ordinary-chess seeker', async () => {
    expect(await pair([seeker(1, { variant: 'chess960' }), seeker(2, { variant: 'standard' })])).toBeNull();
  });

  it('pairs two chess960 seekers and starts their game from a shuffled position', async () => {
    const params = await pair([seeker(1, { variant: 'chess960' }), seeker(2, { variant: 'chess960' })]);
    expect(params).toHaveLength(18);
    const [, , , , , , , , , , , timeControl, , , , startFen, variant] = params;
    expect(variant).toBe('chess960');
    expect(timeControl).toBe('blitz');
    expect(startFen.split(' ')[1]).toBe('w');
    // Not the ordinary starting position: the king sits between the rooks
    // somewhere on the back rank.
    const backRank = startFen.split('/')[7];
    const king = backRank.indexOf('K');
    expect(backRank.indexOf('R')).toBeLessThan(king);
    expect(backRank.lastIndexOf('R')).toBeGreaterThan(king);
    expect(startFen).not.toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  });

  it('keeps ordinary games on the ordinary starting position', async () => {
    const params = await pair([seeker(1), seeker(2)]);
    expect(params).toHaveLength(18);
    expect(params[16]).toBe('standard');
    expect(params[15]).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  });

  it('treats a queue row with no variant, from before chess960 existed, as ordinary chess', async () => {
    const legacy = seeker(2);
    delete legacy.variant;
    expect(await pair([seeker(1, { variant: 'chess960' }), legacy])).toBeNull();
    expect(await pair([seeker(1), legacy])).toHaveLength(18);
  });

  it('records the variant when a player joins the queue', async () => {
    h.rows = [];
    h.queries = [];
    await new MatchmakingService().joinQueue('s1', 'p1', 'Player 1', 1500, true, 'blitz', 'chess960');
    const insert = h.queries.find((q) => /INSERT INTO matchmaking_queue/.test(q.text));
    expect(insert.text).toContain('variant');
    expect(insert.params.at(-1)).toBe('chess960');
  });
});
