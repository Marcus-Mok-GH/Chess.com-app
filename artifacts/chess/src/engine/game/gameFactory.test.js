import { describe, expect, it } from 'vitest';
import { Chess960Game } from '../chess960/Chess960Game';
import { chess960StartFen } from '../chess960/positions';
import {
  cloneGame,
  createGame,
  isChess960,
  isChess960Fen,
  VARIANT_CHESS960,
  VARIANT_STANDARD,
} from './gameFactory';
import { buildGameFromHistory, toSanHistory } from './moveHistory';
import { isPremoveLegal, premoveTargets } from './premoves';

const START_960 = chess960StartFen(0); // bbqnnrkr: king g1, rooks f1 and h1
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('gameFactory', () => {
  it('keeps ordinary chess on chess.js', () => {
    const game = createGame();
    expect(game.fen()).toBe(START);
    expect(game.constructor.name).toBe('Chess');
    expect(createGame(START).constructor.name).toBe('Chess');
  });

  it('uses the chess960 engine when the variant says so', () => {
    const game = createGame(START_960, VARIANT_CHESS960);
    expect(game.constructor.name).toBe('Chess960Game');
    expect(game.get('g1')).toEqual({ type: 'k', color: 'w' });
  });

  it('draws a shuffled position when a chess960 game is given none', () => {
    expect(createGame(undefined, VARIANT_CHESS960).fen()).toBe('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KFkf - 0 1');
  });

  it('recognises a chess960 FEN by its rook-file castling rights', () => {
    expect(isChess960Fen(START_960)).toBe(true);
    expect(isChess960Fen(START)).toBe(false);
    expect(isChess960Fen(undefined)).toBe(false);
    expect(isChess960(undefined, START_960)).toBe(true);
    expect(isChess960(VARIANT_STANDARD, START)).toBe(false);
  });

  it('recognises a shuffled position whose rooks are on the a- and h-files', () => {
    // King on b1 between rooks on a1 and h1: the castling field reads KQkq,
    // exactly like ordinary chess, but the king is not on the e-file.
    const fen = 'rkbnnqbr/pppppppp/8/8/8/8/PPPPPPPP/RKBNNQBR w KQkq - 0 1';
    expect(isChess960Fen(fen)).toBe(true);
    expect(createGame(fen).constructor.name).toBe('Chess960Game');
  });

  it('treats a position with no castling rights left as ordinary chess', () => {
    const playedOut = 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w - - 0 1';
    expect(isChess960Fen(playedOut)).toBe(false);
  });

  it('refuses to hand a chess960 FEN to chess.js even without a flag', () => {
    const game = createGame(START_960);
    expect(game.constructor.name).toBe('Chess960Game');
  });

  it('copies a chess960 game together with its history', () => {
    const game = createGame(START_960, VARIANT_CHESS960);
    game.move({ from: 'a2', to: 'a4' });
    const copy = cloneGame(game, VARIANT_CHESS960);
    copy.move({ from: 'a7', to: 'a5' });
    expect(copy.history()).toHaveLength(2);
    expect(game.history()).toHaveLength(1);
    copy.undo();
    expect(copy.fen()).toBe(game.fen());
  });

  it('copies an ordinary game from its FEN, as before', () => {
    const game = createGame();
    game.move('e4');
    const copy = cloneGame(game, VARIANT_STANDARD);
    expect(copy.fen()).toBe(game.fen());
    expect(copy.history()).toEqual([]);
  });
});

describe('move history replay', () => {
  it('replays a chess960 game from its shuffled start, including castling', () => {
    const game = createGame('k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1', VARIANT_CHESS960);
    const first = game.move({ from: 'c1', to: 'e1' }); // O-O
    game.move({ from: 'a8', to: 'a7' });
    const history = game.history({ verbose: true });
    const rebuilt = buildGameFromHistory(history, game.fen(), {
      variant: VARIANT_CHESS960,
      startFen: 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1',
    });
    expect(rebuilt.fen()).toBe(game.fen());
    expect(rebuilt.history()).toEqual([first.san, 'Ka7']);

    const sans = toSanHistory(history, VARIANT_CHESS960, 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1');
    expect(sans).toEqual(['O-O', 'Ka7']);
  });

  it('falls back to the saved position when no start is known', () => {
    const game = createGame(START_960, VARIANT_CHESS960);
    game.move({ from: 'a2', to: 'a4' });
    // Without the start FEN the moves cannot be replayed; the position must
    // still come back as chess960 rather than being reinterpreted.
    const rebuilt = buildGameFromHistory(game.history(), game.fen(), { variant: VARIANT_CHESS960 });
    expect(rebuilt.fen()).toBe(game.fen());
    expect(rebuilt.get('g1')).toEqual({ type: 'k', color: 'w' });
  });

  it('still replays ordinary games exactly as before', () => {
    const history = toSanHistory(['e4', 'e5', 'Nf3']);
    expect(history).toEqual(['e4', 'e5', 'Nf3']);
    const game = buildGameFromHistory(history, undefined);
    expect(game.fen()).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
    expect(game.constructor.name).toBe('Chess');
  });
});

describe('premoves in chess960', () => {
  it('offers the king\'s rook squares as premove targets', () => {
    const targets = premoveTargets('k7/8/8/8/8/8/8/1RK1R3 b BE - 0 1', 'w', 'c1');
    expect(targets).toEqual(expect.arrayContaining(['e1', 'b1']));
  });

  it('accepts a queued castling premove in the king-takes-rook form', () => {
    expect(isPremoveLegal('k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1', { from: 'c1', to: 'e1' })).toBe(true);
  });

  it('still works for ordinary positions', () => {
    expect(premoveTargets('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'w', 'h1')).toContain('h8');
    expect(isPremoveLegal('4k3/8/8/8/8/8/8/4K2R w K - 0 1', { from: 'e1', to: 'g1' })).toBe(true);
  });
});
