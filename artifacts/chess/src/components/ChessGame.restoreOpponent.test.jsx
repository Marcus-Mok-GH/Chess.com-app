import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The server-saved game row and the handles from the mocked board/controls.
const h = vi.hoisted(() => ({ board: null, controls: null, match: null }));

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));

vi.mock('./ChessBoard', () => ({
  default: (props) => {
    h.board = props;
    return <div data-testid="board" />;
  },
}));
vi.mock('./GameControls', () => ({
  default: (props) => {
    h.controls = props;
    return <div />;
  },
}));
vi.mock('./MoveHistory', () => ({ default: () => <div /> }));
vi.mock('./PlayerBar', () => ({ default: () => <div /> }));
vi.mock('./DebugPanel', () => ({ default: () => <div /> }));
vi.mock('./AnimatedPiece', () => ({ default: () => <div /> }));
vi.mock('./CoachingTip', () => ({ default: () => <div /> }));
vi.mock('./ChessGame/subcomponents/GameStatus', () => ({ default: () => <div /> }));

vi.mock('../engine/coach/coachAI', () => ({ getCoachingFeedback: vi.fn(async () => null) }));
vi.mock('../utils/sound', () => ({ playSoundEffect: vi.fn() }));
vi.mock('../utils/haptics', () => ({
  default: { move: vi.fn(), select: vi.fn(), capture: vi.fn() },
}));
vi.mock('../utils/gamePersistence', () => ({
  saveLocalGame: vi.fn(),
  // No browser copy: the game must come back from the server.
  loadLocalGame: vi.fn(() => null),
  clearLocalGame: vi.fn(),
  markLocalGameFinished: vi.fn(),
}));
vi.mock('../contexts/UserContext', () => ({
  useUser: () => ({ user: { id: 7, username: 'tester' }, isOnline: true }),
}));
vi.mock('../contexts/SettingsContext', () => ({
  DEFAULT_SETTINGS: {},
  useSettings: () => ({
    settings: {
      showCoordinates: true, highlightMoves: true, boardTheme: 'green', pieceSet: 'default',
      autoQueen: true, confirmMoves: false, showHints: true, enablePremoves: true,
      soundEnabled: false, soundVolume: 0, hapticEnabled: false, debugMode: false,
    },
  }),
}));
vi.mock('../services/api', () => ({
  default: {
    getLocalGameByCode: vi.fn(async () => h.match),
    getEngineMove: vi.fn(async () => ({})),
    saveGame: vi.fn(async () => ({})),
  },
}));

import ChessGame from './ChessGame';
import api from '../services/api';
import { BOTS } from '../engine/bots/bots';
import { saveLocalGame } from '../utils/gamePersistence';

const NELSON = BOTS.find((b) => b.id === 'nelson');
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('ChessGame restores the opponent from the server', () => {
  beforeEach(() => {
    h.board = null;
    h.controls = null;
    h.match = null;
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the chosen bot and colour instead of falling back to Nelson', async () => {
    // The player was Black against Magnus.
    h.match = {
      game_code: 'RESTORE1',
      result: 'in_progress',
      fen: START_FEN,
      move_history: [],
      white_player_id: 42,
      white_player_name: 'Magnus',
      black_player_id: 7,
      black_player_name: 'tester',
      variant: null,
      start_fen: null,
    };

    render(
      <ChessGame
        initialGameId="RESTORE1"
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        onUiStateChange={vi.fn()}
      />,
    );

    await waitFor(() => expect(api.getLocalGameByCode).toHaveBeenCalledWith('tester', 'RESTORE1'));
    await waitFor(() => expect(h.controls?.selectedBot?.id).toBe('magnus'));

    // The board comes back on the player's own side.
    expect(h.controls.playerColor).toBe('b');
    expect(h.board.boardOrientation).toBe('black');

    // The browser copy is rewritten with the real opponent, not the default.
    await waitFor(() => {
      const saved = saveLocalGame.mock.calls.map((call) => call[0]).filter(Boolean);
      expect(saved.at(-1)).toMatchObject({ gameId: 'RESTORE1', botId: 'magnus' });
    });
  });

  it('restores a custom opponent with its Elo', async () => {
    // The player was White against a custom bot set to 1200.
    h.match = {
      game_code: 'RESTORE2',
      result: 'in_progress',
      fen: START_FEN,
      move_history: [],
      white_player_id: 7,
      white_player_name: 'tester',
      black_player_id: 42,
      black_player_name: 'Custom Bot (1200)',
      variant: null,
      start_fen: null,
    };

    render(
      <ChessGame
        initialGameId="RESTORE2"
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        onUiStateChange={vi.fn()}
      />,
    );

    await waitFor(() => expect(h.controls?.selectedBot?.id).toBe('custom'));
    expect(h.controls.selectedBot.rating).toBe(1200);

    await waitFor(() => {
      const saved = saveLocalGame.mock.calls.map((call) => call[0]).filter(Boolean);
      expect(saved.at(-1)).toMatchObject({
        gameId: 'RESTORE2',
        botId: 'custom',
        botName: 'Custom Bot (1200)',
        customElo: 1200,
      });
    });
  });
});
