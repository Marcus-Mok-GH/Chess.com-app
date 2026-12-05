import { describe, expect, it } from 'vitest';
import { chess960FallbackMove, isValidChess960Fen } from './chess960.js';
import { Chess } from 'chess.js';

describe('chess960 engine helpers', () => {
  it('accepts a chess960 position that chess.js rejects', () => {
    const fen = 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w FHfh - 0 1';
    expect(() => new Chess(fen)).toThrow();
    expect(isValidChess960Fen(fen)).toBe(true);
  });

  it('accepts ordinary positions too', () => {
    expect(isValidChess960Fen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(true);
  });

  it('rejects malformed input', () => {
    expect(isValidChess960Fen('not a fen')).toBe(false);
    expect(isValidChess960Fen('')).toBe(false);
    expect(isValidChess960Fen('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(false);
    expect(isValidChess960Fen(null)).toBe(false);
    // The FEN is sent to Stockfish on one line.
    expect(isValidChess960Fen('4k3/8/8/8/8/8/8/4K3 w - - 0 1\ngo infinite')).toBe(false);
  });

  it('returns a legal fallback move, preferring a capture', () => {
    // White bishop on c4 can take the black pawn on f7.
    expect(chess960FallbackMove('4k3/5p2/8/8/2B5/8/8/4K3 w - - 0 1')).toBe('c4f7');
    expect(chess960FallbackMove('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w FHfh - 0 1')).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  });

  it('promotes to a queen when the chosen move is a pawn reaching the last rank', () => {
    // Taking the rook is a capture, so it is preferred over the plain a8 promotion.
    expect(chess960FallbackMove('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1')).toBe('a7b8q');
  });

  it('returns null when there is no legal move or the position is invalid', () => {
    // Stalemate: the black king on a8 has no move.
    expect(chess960FallbackMove('k7/1Q6/1K6/8/8/8/8/8 b - - 0 1')).toBeNull();
    expect(chess960FallbackMove('not a fen')).toBeNull();
  });
});
