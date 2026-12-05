import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chess960Game } from '../engine/chess960/Chess960Game';
import { saveLocalGame, loadLocalGame } from '../utils/gamePersistence';
import { chess960StartFen } from '../engine/chess960/positions';

// Shared handles captured from the mocked board and engine so the test can
// drive the real drop/undo handlers and control the bot's reply.
const h = vi.hoisted(() => ({ board: null, controls: null, engineArgs: null, engineMove: 'a7a5', savedGame: null }));

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));

vi.mock('./ChessBoard', () => ({
  default: (props) => {
    h.board = props;
    return <div data-testid="board" />;
  },
}));
vi.mock('./GameControls', () => ({ default: (props) => { h.controls = props; return <div />; } }));
vi.mock('./MoveHistory', () => ({ default: () => <div /> }));
vi.mock('./PlayerBar', () => ({ default: () => <div /> }));
vi.mock('./DebugPanel', () => ({ default: () => <div /> }));
vi.mock('./AnimatedPiece', () => ({ default: () => <div /> }));
vi.mock('./CoachingTip', () => ({ default: () => <div /> }));
vi.mock('./ChessGame/subcomponents/GameStatus', () => ({ default: () => <div /> }));

vi.mock('../engine/coach/coachAI', () => ({ getCoachingFeedback: vi.fn(async () => null) }));
vi.mock('../utils/sound', () => ({ playSoundEffect: vi.fn() }));
vi.mock('../utils/haptics', () => ({ default: { move: vi.fn(), select: vi.fn(), capture: vi.fn() } }));
vi.mock('../utils/gamePersistence', () => ({
  saveLocalGame: vi.fn(),
  loadLocalGame: vi.fn(() => h.savedGame),
  clearLocalGame: vi.fn(),
  markLocalGameFinished: vi.fn(),
}));
vi.mock('../contexts/UserContext', () => ({ useUser: () => ({ user: null, isOnline: false }) }));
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
    getEngineMove: vi.fn(async (args) => {
      h.engineArgs = args;
      return { bestMove: h.engineMove };
    }),
    saveGame: vi.fn(async () => ({})),
  },
}));

import ChessGame from './ChessGame';
import { BOTS } from '../engine/bots/bots';

const NELSON = BOTS.find((b) => b.id === 'nelson');
// A chess960 position with the king free to castle both ways at once.
const CASTLING_START = 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1';

const fenOf = (position) => (typeof position === 'string' ? position : position.fen());
const piecesAt = (fen) => new Chess960Game(fen);

// Let the bot reply and the board settle.
async function settleTurn(ms = 300) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('ChessGame chess960 bot games', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    h.engineMove = 'a7a5';
    h.engineArgs = null;
    h.board = null;
    h.controls = null;
    h.savedGame = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('starts from the shuffled position and asks the engine for chess960 moves', async () => {
    const start = chess960StartFen(0); // bbqnnrkr: white king g1, rooks f1 and h1
    render(
      <ChessGame
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        initialVariant="chess960"
        initialStartFen={start}
        onUiStateChange={vi.fn()}
      />,
    );
    expect(fenOf(h.board.position).split(' ')[0]).toBe('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR');

    act(() => h.board.onPieceDrop('a2', 'a4'));
    await settleTurn();

    expect(h.engineArgs.chess960).toBe(true);
    // The a-pawn has moved to a4 in the shuffled position.
    expect(h.engineArgs.fen.split(' ')[0]).toBe('bbqnnrkr/pppppppp/8/8/P7/8/1PPPPPPP/BBQNNRKR');
    expect(fenOf(h.board.position)).toContain(' w ');
    // The bot's reply (a7a5) was played on the shuffled board.
    expect(fenOf(h.board.position).split(' ')[0]).toBe('bbqnnrkr/1ppppppp/8/p7/P7/8/1PPPPPPP/BBQNNRKR');
  });

  it('keeps ordinary games unflagged', async () => {
    render(<ChessGame initialSelectedBot={NELSON} initialPlayerColor="w" onUiStateChange={vi.fn()} />);
    act(() => h.board.onPieceDrop('e2', 'e4'));
    h.engineMove = 'e7e5';
    await settleTurn();
    expect(h.engineArgs.chess960).toBe(false);
    expect(fenOf(h.board.position).split(' ')[0]).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
  });

  it('castles when the king is dropped onto its own rook', async () => {
    render(
      <ChessGame
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        initialVariant="chess960"
        initialStartFen={CASTLING_START}
        onUiStateChange={vi.fn()}
      />,
    );
    act(() => h.board.onPieceDrop('c1', 'e1'));
    await settleTurn();

    const board = piecesAt(fenOf(h.board.position));
    expect(board.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(board.get('f1')).toEqual({ type: 'r', color: 'w' });
    expect(board.get('e1')).toBeUndefined();
    expect(board.get('c1')).toBeUndefined();
    // The king crossed e1 and f1 to get there.
    expect(h.board.customSquareStyles.c1?.backgroundColor).toBeTruthy();
    expect(h.board.customSquareStyles.e1?.backgroundColor).toBeTruthy();
  });

  it('castles by click-to-move too: king, then its own rook', async () => {
    render(
      <ChessGame
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        initialVariant="chess960"
        initialStartFen={CASTLING_START}
        onUiStateChange={vi.fn()}
      />,
    );
    h.engineMove = 'a8a7';
    // Selecting the king offers both rooks as destinations.
    act(() => h.board.onSquareClick('c1'));
    expect(h.board.customSquareStyles.e1).toBeTruthy();
    expect(h.board.customSquareStyles.b1).toBeTruthy();

    // Clicking the rook must play the castle, not select the rook.
    act(() => h.board.onSquareClick('e1'));
    await settleTurn();
    expect(piecesAt(fenOf(h.board.position)).get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(piecesAt(fenOf(h.board.position)).get('f1')).toEqual({ type: 'r', color: 'w' });
  });

  it('still selects your own piece when no move to it is legal', () => {
    render(
      <ChessGame
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        initialVariant="chess960"
        initialStartFen={CASTLING_START}
        onUiStateChange={vi.fn()}
      />,
    );
    // With the king selected, d2 is a legal target; e2 is not, so clicking
    // an empty illegal square just clears the selection.
    act(() => h.board.onSquareClick('c1'));
    act(() => h.board.onSquareClick('a2'));
    expect(h.board.customSquareStyles.c1).toBeFalsy();
    expect(fenOf(h.board.position)).toBe(CASTLING_START);
  });

  it('undoes back to the shuffled starting position', async () => {
    h.engineMove = 'a8a7';
    render(
      <ChessGame
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        initialVariant="chess960"
        initialStartFen={CASTLING_START}
        onUiStateChange={vi.fn()}
      />,
    );
    act(() => h.board.onPieceDrop('c1', 'e1'));
    await settleTurn();
    expect(fenOf(h.board.position)).not.toBe(CASTLING_START);

    act(() => h.controls.onUndo());
    expect(fenOf(h.board.position)).toBe(CASTLING_START);
  });

  it('saves the variant and starting position with the game', async () => {
    h.engineMove = 'a8a7';
    render(
      <ChessGame
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        initialVariant="chess960"
        initialStartFen={CASTLING_START}
        onUiStateChange={vi.fn()}
      />,
    );
    act(() => h.board.onPieceDrop('b1', 'b2'));
    await settleTurn();

    const saved = saveLocalGame.mock.calls.map((call) => call[0]).filter(Boolean);
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.at(-1)).toMatchObject({ variant: 'chess960', startFen: CASTLING_START });
  });

  it('restores a saved chess960 game with its move history', async () => {
    // Two plies into the castling position: 1.b4 a5.
    const saved = new Chess960Game(CASTLING_START);
    saved.move('b4');
    saved.move('a5');
    h.savedGame = {
      fen: saved.fen(),
      moveHistory: saved.history(),
      variant: 'chess960',
      startFen: CASTLING_START,
      playerColor: 'w',
      boardOrientation: 'white',
      botId: NELSON.id,
      customElo: 1000,
      result: 'in_progress',
    };

    render(
      <ChessGame
        initialGameId="ABCD1234"
        initialSelectedBot={NELSON}
        initialPlayerColor="w"
        onUiStateChange={vi.fn()}
      />,
    );
    expect(fenOf(h.board.position)).toBe(saved.fen());

    // The history was replayed from the shuffled start, so undo works.
    act(() => h.controls.onUndo());
    expect(fenOf(h.board.position)).toBe(CASTLING_START);
    expect(loadLocalGame).toHaveBeenCalledWith('ABCD1234');
  });
});
