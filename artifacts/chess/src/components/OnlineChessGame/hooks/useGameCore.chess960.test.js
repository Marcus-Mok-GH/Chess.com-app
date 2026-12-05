import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useGameCore } from './useGameCore';

vi.mock('../../../services/api', () => ({
  default: {
    postMove: vi.fn(),
    endOnlineGame: vi.fn(),
  },
}));

const h = vi.hoisted(() => ({ snapshot: null }));

vi.mock('../../../utils/gamePersistence', () => ({
  loadOnlineGameState: vi.fn(() => h.snapshot),
  saveOnlineGameState: vi.fn(),
  clearOnlineGameState: vi.fn(),
  clearOnlineSession: vi.fn(),
}));

vi.mock('../../../utils/sound', () => ({
  playSoundEffect: vi.fn(),
}));

import api from '../../../services/api';
import { saveOnlineGameState } from '../../../utils/gamePersistence';
import { buildGameFromHistory } from '../../../engine/game/moveHistory';

// White king c1 between rooks b1 and e1: white can castle at once, and the
// board is obviously not the ordinary starting position.
const START_960 = 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1';
const CASTLE = { san: 'O-O', from: 'c1', to: 'e1' };
// After castling: the b1 rook stays, the king is on g1 and the e1 rook on f1.
const AFTER_CASTLE = 'k7/8/8/8/8/8/8/1R3RK1 b - - 1 1';

const snapshotOf = (extra = {}) => ({
  fen: START_960,
  moveHistory: [],
  gameStatus: 'playing',
  variant: 'chess960',
  startFen: START_960,
  ...extra,
});

function renderCore() {
  return renderHook(() => useGameCore('GAME960', 'player_white', 'white', {}));
}

describe('useGameCore chess960 games', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.snapshot = null;
  });

  it('builds the board with the chess960 rules when the saved game says so', () => {
    h.snapshot = snapshotOf();
    const { result } = renderCore();

    expect(result.current.game.constructor.name).toBe('Chess960Game');
    expect(result.current.game.fen()).toBe(START_960);
    expect(result.current.game.get('c1')).toEqual({ type: 'k', color: 'w' });
  });

  it('sends castling as the king taking its own rook', async () => {
    h.snapshot = snapshotOf();
    api.postMove.mockResolvedValue({ success: true, moveHistory: [CASTLE], fen: AFTER_CASTLE });
    const { result } = renderCore();

    let moved;
    await act(async () => {
      moved = await result.current.makeMove({ from: 'c1', to: 'e1' });
    });

    expect(moved).toBe(true);
    expect(api.postMove).toHaveBeenCalledWith(
      expect.objectContaining({
        move: expect.objectContaining({ from: 'c1', to: 'e1', san: 'O-O' }),
      }),
    );
    // Reconciled with the server's position: the king is on g1 and the rook on f1.
    expect(result.current.game.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(result.current.game.get('f1')).toEqual({ type: 'r', color: 'w' });
    expect(result.current.game.constructor.name).toBe('Chess960Game');
  });

  it('refuses a move that is illegal in the shuffled position without asking the server', async () => {
    h.snapshot = snapshotOf();
    const { result } = renderCore();

    let moved;
    await act(async () => {
      moved = await result.current.makeMove({ from: 'c1', to: 'c3' });
    });

    expect(moved).toBe(false);
    expect(api.postMove).not.toHaveBeenCalled();
  });

  it('replays a saved chess960 game from its shuffled start', () => {
    h.snapshot = snapshotOf({ fen: AFTER_CASTLE, moveHistory: [CASTLE] });
    const { result } = renderCore();

    expect(result.current.game.fen()).toBe(AFTER_CASTLE);
    expect(result.current.game.history()).toEqual(['O-O']);
  });

  it('keeps the variant and starting position in the device snapshot', async () => {
    h.snapshot = snapshotOf();
    api.postMove.mockResolvedValue({ success: true, moveHistory: [CASTLE], fen: AFTER_CASTLE });
    const { result } = renderCore();

    await act(async () => {
      await result.current.makeMove({ from: 'c1', to: 'e1' });
    });

    const saved = saveOnlineGameState.mock.calls.map((call) => call[1]).filter(Boolean);
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.at(-1)).toMatchObject({ variant: 'chess960', startFen: START_960 });
  });

  it('learns the variant from the server when no snapshot exists', () => {
    const { result } = renderCore();
    // Before the server answers, an ordinary board is shown.
    expect(result.current.game.fen().split(' ')[0]).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');

    // The page then replays the server's record with the same helper the hook uses.
    act(() => {
      result.current.setGameVariant('chess960', START_960);
      result.current.setGame(buildGameFromHistory([], START_960, { variant: 'chess960', startFen: START_960 }));
    });
    expect(result.current.game.constructor.name).toBe('Chess960Game');
    expect(result.current.game.get('c1')).toEqual({ type: 'k', color: 'w' });
  });
});
