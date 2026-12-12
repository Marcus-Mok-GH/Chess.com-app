import { render, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Handles from the mocked board controls and the server row the game loads.
const h = vi.hoisted(() => ({ controls: null, match: null }));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }) => <span>{children}</span>,
}));
vi.mock('./ChessBoard', () => ({ default: () => <div /> }));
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
  default: { move: vi.fn(), select: vi.fn(), capture: vi.fn(), button: vi.fn() },
}));
vi.mock('../utils/gamePersistence', () => ({
  saveLocalGame: vi.fn(),
  // No browser copy: the game must come back from the server.
  loadLocalGame: vi.fn(() => null),
  clearLocalGame: vi.fn(),
  markLocalGameFinished: vi.fn(),
  isLocalGameFinished: vi.fn(() => false),
}));
vi.mock('../contexts/UserContext', () => ({
  useUser: () => ({ user: { id: '7', username: 'tester' }, isOnline: true }),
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
import { saveLocalGame, markLocalGameFinished } from '../utils/gamePersistence';

const NELSON = BOTS.find((b) => b.id === 'nelson');
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('resigning a bot game', () => {
  beforeEach(() => {
    h.controls = null;
    h.match = {
      game_code: 'RESIGN1',
      result: 'in_progress',
      fen: START_FEN,
      move_history: [],
      white_player_id: '7',
      white_player_name: 'tester',
      black_player_id: null,
      black_player_name: 'Nelson',
      variant: null,
      start_fen: null,
    };
    vi.clearAllMocks();
  });

  it('stores the final result and does not let a later board action re-open the game', async () => {
    render(
      <ChessGame
        initialGameId="RESIGN1"
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
      />,
    );

    await waitFor(() => expect(h.controls).toBeTruthy());

    await act(async () => { h.controls.onResign(); });
    await waitFor(() => expect(api.saveGame).toHaveBeenCalled());

    // The server gets the finished result, not an in-progress snapshot.
    expect(api.saveGame).toHaveBeenCalledWith(expect.objectContaining({
      gameCode: 'RESIGN1',
      result: 'black',
    }));
    expect(markLocalGameFinished).toHaveBeenCalledWith('RESIGN1', 'resigned');
    expect(saveLocalGame).toHaveBeenCalledWith(expect.objectContaining({
      gameId: 'RESIGN1',
      hasResigned: true,
      result: 'resigned',
    }));

    const savesAfterResign = saveLocalGame.mock.calls.length;
    const apiCallsAfterResign = api.saveGame.mock.calls.length;

    // Flipping the board after the loss must not write an active snapshot.
    await act(async () => { h.controls.onFlipBoard(); });

    expect(saveLocalGame.mock.calls.length).toBe(savesAfterResign);
    expect(api.saveGame.mock.calls.length).toBe(apiCallsAfterResign);
    expect(api.saveGame.mock.calls.some((call) => call[0].result === 'in_progress')).toBe(false);
  });
});
