import { describe, expect, it } from 'vitest';
import { buildReviewPositions } from './reviewUtils';

const START_960 = 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1';

describe('buildReviewPositions for chess960 games', () => {
  it('replays the moves from the shuffled start the game was given', () => {
    const { fens, sans, ucis } = buildReviewPositions(
      [{ san: 'O-O', from: 'c1', to: 'e1' }],
      { variant: 'chess960', startFen: START_960 },
    );

    expect(fens).toHaveLength(2);
    expect(fens[0]).toBe(START_960);
    // After castling the b1 rook stays put, the king is on g1 and the e1 rook on f1.
    expect(fens[1].split(' ')[0].split('/').pop()).toBe('1R3RK1');
    expect(sans).toEqual(['O-O']);
    // Castling is reported in the form Stockfish uses for chess960.
    expect(ucis).toEqual(['c1e1']);
  });

  it('cannot replay a chess960 game without its start, rather than showing wrong positions', () => {
    // A chess960 game always stores its shuffled start with it. If it were
    // missing, the moves would be replayed from some other position, where the
    // same squares mean something else; the replay must then stop instead of
    // inventing moves that were never played.
    const { fens, sans } = buildReviewPositions(
      [{ san: 'O-O', from: 'c1', to: 'e1' }],
      { variant: 'chess960' },
    );
    expect(fens).toHaveLength(1);
    expect(sans).toEqual([]);
  });

  it('still replays ordinary games from the ordinary start', () => {
    const { fens, sans } = buildReviewPositions(['e4', 'e5', 'Nf3']);
    expect(fens).toHaveLength(4);
    expect(fens[0]).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(sans).toEqual(['e4', 'e5', 'Nf3']);
  });
});
