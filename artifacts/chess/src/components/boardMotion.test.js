import { describe, expect, it } from 'vitest';
import { diffBoard, squareOverlayPosition, squaresFromFen } from './boardMotion';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('squaresFromFen', () => {
  it('maps the starting position', () => {
    const squares = squaresFromFen(START);
    expect(squares.a1).toBe('wR');
    expect(squares.e1).toBe('wK');
    expect(squares.d8).toBe('bQ');
    expect(Object.keys(squares)).toHaveLength(32);
  });

  it('rejects a board field that is not 8x8', () => {
    expect(squaresFromFen('8/8/8 w - - 0 1')).toBeNull();
    expect(squaresFromFen(null)).toBeNull();
  });
});

describe('diffBoard', () => {
  it('describes a quiet pawn move', () => {
    const next = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    expect(diffBoard(START, next)).toEqual({
      captures: [],
      promotion: null,
      to: 'e4',
    });
  });

  it('reports the captured piece on a normal capture', () => {
    const before = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1';
    const after = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(diffBoard(before, after)).toEqual({
      captures: [{ square: 'd5', piece: 'bP' }],
      promotion: null,
      to: 'd5',
    });
  });

  it('finds the pawn captured en passant on the destination file', () => {
    const before = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
    const after = 'rnbqkbnr/ppp1pppp/3P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3';
    expect(diffBoard(before, after)).toEqual({
      captures: [{ square: 'd5', piece: 'bP' }],
      promotion: null,
      to: 'd6',
    });
  });

  it('recognises a promotion', () => {
    const before = '8/P7/8/8/8/8/8/K6k w - - 0 1';
    const after = 'Q7/8/8/8/8/8/8/K6k b - - 0 1';
    expect(diffBoard(before, after)).toEqual({
      captures: [],
      promotion: { square: 'a8', piece: 'wQ' },
      to: 'a8',
    });
  });

  it('treats castling as one move and reports the king square', () => {
    const before = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const after = 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1';
    expect(diffBoard(before, after)).toEqual({
      captures: [],
      promotion: null,
      to: 'g1',
    });
  });

  it('refuses to guess when several pieces changed at once', () => {
    const jump = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
    expect(diffBoard(START, jump)).toBeNull();
    expect(diffBoard(START, START)).toBeNull();
    expect(diffBoard('not a fen', START)).toBeNull();
  });
});

describe('squareOverlayPosition', () => {
  it('places squares for both board orientations', () => {
    expect(squareOverlayPosition('a8', 'white')).toEqual({ left: '0%', top: '0%' });
    expect(squareOverlayPosition('h1', 'white')).toEqual({ left: '87.5%', top: '87.5%' });
    expect(squareOverlayPosition('a8', 'black')).toEqual({ left: '87.5%', top: '87.5%' });
    expect(squareOverlayPosition('h1', 'black')).toEqual({ left: '0%', top: '0%' });
  });
});
