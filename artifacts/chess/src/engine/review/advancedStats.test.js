import { describe, expect, it } from 'vitest';
import {
  ADVANCED_CLASSES,
  assignPhases,
  buildPlyRecords,
  endgameStartPly,
  gradeForAccuracy,
  nonPawnMaterial,
  openingEndPly,
  summarizeAdvancedStats,
} from './advancedStats';

const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function fenWith(pieces) {
  return `${pieces} w - - 0 1`;
}

function fensOf(length, fen = EMPTY_FEN) {
  return new Array(length).fill(fen);
}

describe('nonPawnMaterial', () => {
  it('ignores pawns and kings', () => {
    // 31 points a side: two rooks (10), two knights (6), two bishops (6), queen (9).
    expect(nonPawnMaterial(START_FEN)).toBe(62);
  });

  it('counts queens, rooks, bishops and knights for both sides', () => {
    // Both queens (18) plus two rooks (10) plus one knight (3).
    expect(nonPawnMaterial(fenWith('q3k2r/8/8/8/8/8/8/Q3K2R'))).toBe(5 + 9 + 5 + 9);
    expect(nonPawnMaterial(fenWith('4k3/8/8/8/8/8/8/4K1n1'))).toBe(3);
  });

  it('returns 0 for a value it cannot read', () => {
    expect(nonPawnMaterial(null)).toBe(0);
    expect(nonPawnMaterial('')).toBe(0);
  });
});

describe('openingEndPly', () => {
  it('uses ten moves when the book adds nothing', () => {
    expect(openingEndPly(null)).toBe(20);
    expect(openingEndPly([])).toBe(20);
  });

  it('extends to the end of the book', () => {
    const flags = [...new Array(24).fill(false)];
    flags[23] = true;
    expect(openingEndPly(flags)).toBe(24);
  });

  it('caps the book extension at 30 plies', () => {
    expect(openingEndPly(new Array(60).fill(true))).toBe(30);
  });

  it('never passes the end of the game', () => {
    expect(openingEndPly(null, 8)).toBe(8);
  });
});

describe('endgameStartPly', () => {
  it('finds the first ply with little non-pawn material left', () => {
    const fens = [
      fenWith('q3k2r/8/8/8/8/8/8/Q3K2R'),
      fenWith('q3k2r/8/8/8/8/8/8/Q3K2R'),
      fenWith('4k3/8/8/8/8/8/8/4K2R'),
    ];
    expect(endgameStartPly(fens)).toBe(1);
  });

  it('returns null when the game never reaches the endgame', () => {
    expect(endgameStartPly(fensOf(10, START_FEN))).toBe(null);
  });

  it('does not look before the given ply', () => {
    const fens = [EMPTY_FEN, EMPTY_FEN, EMPTY_FEN];
    expect(endgameStartPly(fens, 2)).toBe(null);
  });
});

describe('assignPhases', () => {
  it('marks the opening, splits the middlegame, then marks the endgame', () => {
    const sans = new Array(24).fill('Nf3');
    sans[20] = 'Nf3';
    sans[21] = 'Bxf7+';
    const fens = fensOf(25, START_FEN);
    fens[23] = EMPTY_FEN; // after ply 22 only kings are left
    fens[24] = EMPTY_FEN;

    const phases = assignPhases({ fens, sans }, null, null);

    expect(phases.slice(0, 20).every((phase) => phase === 'openings')).toBe(true);
    expect(phases[20]).toBe('strategy');
    expect(phases[21]).toBe('tactics');
    expect(phases[22]).toBe('endgame');
    expect(phases[23]).toBe('endgame');
  });

  it('treats an engine-recommended capture as tactics', () => {
    const sans = new Array(21).fill('Nf3');
    const bestMoves = new Array(21).fill(null);
    bestMoves[20] = { bestMove: 'd1h5', bestSan: 'Qxh5' };
    const phases = assignPhases({ fens: fensOf(22, START_FEN), sans }, bestMoves, null);
    expect(phases[20]).toBe('tactics');
  });
});

describe('buildPlyRecords', () => {
  const positions = {
    fens: fensOf(3, START_FEN),
    sans: ['e4', 'e5', 'Nf3'],
    ucis: ['e2e4', 'e7e5', 'g1f3'],
  };

  it('keeps a book move as book and scores the rest from the engine', () => {
    const records = buildPlyRecords({
      positions,
      evalScores: [0, 0, 0, 0],
      bestMoves: [null, null, null],
      bookFlags: [true, false, false],
    });

    expect(records).toHaveLength(3);
    expect(records[0]).toEqual({ phase: 'openings', cls: 'book', accuracy: 100 });
    expect(records[1].cls).toBe('best');
    expect(records[1].accuracy).toBeCloseTo(100, 5);
  });

  it('leaves unanalyzed plies unclassified', () => {
    const records = buildPlyRecords({
      positions,
      evalScores: null,
      bestMoves: null,
      bookFlags: null,
    });
    expect(records.every((record) => record.cls == null && record.accuracy == null)).toBe(true);
  });
});

describe('gradeForAccuracy', () => {
  it('maps accuracy onto the move classification names', () => {
    expect(gradeForAccuracy(97)).toBe('best');
    expect(gradeForAccuracy(95)).toBe('best');
    expect(gradeForAccuracy(90)).toBe('excellent');
    expect(gradeForAccuracy(82)).toBe('good');
    expect(gradeForAccuracy(72)).toBe('inaccuracy');
    expect(gradeForAccuracy(60)).toBe('mistake');
    expect(gradeForAccuracy(20)).toBe('blunder');
  });

  it('returns null without a measurement', () => {
    expect(gradeForAccuracy(null)).toBe(null);
    expect(gradeForAccuracy(Number.NaN)).toBe(null);
  });
});

describe('summarizeAdvancedStats', () => {
  it('counts classes, percentages and accuracy per category', () => {
    const games = [{
      plies: [
        { phase: 'openings', cls: 'best', accuracy: 100 },
        { phase: 'openings', cls: 'good', accuracy: 80 },
        { phase: 'endgame', cls: 'blunder', accuracy: 20 },
      ],
    }];

    const stats = summarizeAdvancedStats(games);

    expect(stats.games).toBe(1);
    expect(stats.moves).toBe(3);

    const openings = stats.categories.openings;
    expect(openings.moves).toBe(2);
    expect(openings.classified).toBe(2);
    expect(openings.counts.best).toBe(1);
    expect(openings.counts.mistake).toBe(0);
    expect(openings.percentages.best).toBe(50);
    expect(openings.percentages.good).toBe(50);
    expect(openings.accuracy).toBeCloseTo(90, 5);
    expect(openings.grade).toBe('excellent');

    const endgame = stats.categories.endgame;
    expect(endgame.percentages.blunder).toBe(100);
    expect(endgame.grade).toBe('blunder');
  });

  it('gives newer games more weight', () => {
    const games = [
      { plies: [{ phase: 'tactics', cls: 'best', accuracy: 90 }] },
      { plies: [{ phase: 'tactics', cls: 'blunder', accuracy: 10 }] },
    ];
    const stats = summarizeAdvancedStats(games);
    // 0.8 weight on 90 and 1.0 weight on 10 would give 45.6; equal weights give 50.
    const expected = (90 * 1 + 10 * 0.8) / (1 + 0.8);
    expect(stats.categories.tactics.accuracy).toBeCloseTo(expected, 5);
    expect(stats.categories.tactics.accuracy).toBeGreaterThan(50);
  });

  it('reports empty categories without data', () => {
    const stats = summarizeAdvancedStats([]);
    expect(stats.games).toBe(0);
    expect(stats.moves).toBe(0);
    for (const phase of Object.keys(stats.categories)) {
      expect(stats.categories[phase].grade).toBe(null);
      expect(stats.categories[phase].accuracy).toBe(null);
      for (const cls of ADVANCED_CLASSES) {
        expect(stats.categories[phase].percentages[cls]).toBe(0);
      }
    }
  });
});
