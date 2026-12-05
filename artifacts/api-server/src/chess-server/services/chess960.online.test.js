import { describe, expect, it } from 'vitest';
import {
  STANDARD_START_FEN,
  gameRules,
  normalizeVariant,
  startingFenFor,
} from './chess960.js';
import { Chess960Game } from '../../../../chess/src/engine/chess960/Chess960Game.js';
import { chess960StartFen } from '../../../../chess/src/engine/chess960/positions.js';
import { isChess960Fen } from '../../../../chess/src/engine/game/gameFactory.js';
import { Chess } from 'chess.js';

describe('online game variant helpers', () => {
  it('treats anything but chess960 as ordinary chess', () => {
    expect(normalizeVariant('chess960')).toBe('chess960');
    expect(normalizeVariant('standard')).toBe('standard');
    expect(normalizeVariant(undefined)).toBe('standard');
    expect(normalizeVariant('nonsense')).toBe('standard');
  });

  it('starts ordinary games from the usual position', () => {
    expect(startingFenFor('standard')).toBe(STANDARD_START_FEN);
    expect(startingFenFor(undefined)).toBe(STANDARD_START_FEN);
  });

  it('draws a different shuffled position for each chess960 game', () => {
    const seen = new Set();
    for (let i = 0; i < 12; i++) {
      const fen = startingFenFor('chess960');
      seen.add(fen);
      // Every drawn position loads in the chess960 engine. The FEN alone
      // identifies it as chess960 unless it is laid out exactly like ordinary
      // chess (king on e1 and both rooks on the a- and h-files); the full
      // classification of all 960 positions is covered below.
      expect(gameRules(fen, 'chess960').fen()).toBe(fen);
      const ordinaryLayout = !/[B-Gb-g]/.test(fen.split(' ')[2]) && fen.split('/')[7][4] === 'K';
      expect(isChess960Fen(fen)).toBe(!ordinaryLayout);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('recognises every one of the 960 starting positions, however the pieces sit', () => {
    const kingTakesRook = (move) => `${move.from}${move.kingTo || move.to}${move.promotion || ''}`;
    let withInnerRook = 0;
    let laidOutLikeOrdinaryChess = 0;
    for (let index = 0; index < 960; index += 1) {
      const fen = chess960StartFen(index);
      const where = `position ${index}`;
      // The chess960 engine plays every one of them.
      expect(gameRules(fen, 'chess960').fen(), where).toBe(fen);

      const rights = fen.split(' ')[2];
      const innerRook = /[B-Gb-g]/.test(rights);
      const kingOnEFile = fen.split('/')[7][4] === 'K';
      if (innerRook) {
        // chess.js rejects a position whose rooks stand on inner files,
        // because their castling rights name the files.
        withInnerRook += 1;
        expect(() => new Chess(fen), where).toThrow();
        expect(isChess960Fen(fen), where).toBe(true);
      } else if (!kingOnEFile) {
        // Both rooks are on the a- and h-files, so the field reads KQkq and
        // chess.js loads it, but it cannot handle castling with the king off
        // the e-file. The FEN alone still gives that away.
        expect(() => new Chess(fen), where).not.toThrow();
        expect(isChess960Fen(fen), where).toBe(true);
      } else {
        // King on e1 between rooks on a1 and h1: castling works exactly as in
        // ordinary chess, whichever other pieces surround it. The ordinary
        // engine is correct here, so the FEN alone does not flag it; the two
        // engines must agree on every legal move.
        laidOutLikeOrdinaryChess += 1;
        expect(isChess960Fen(fen), where).toBe(false);
        const ordinary = new Chess(fen).moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion || ''}`).sort();
        const shuffled = gameRules(fen, 'chess960').moves().map(kingTakesRook).sort();
        expect(shuffled, where).toEqual(ordinary);
      }
    }
    // All three kinds of position exist, so every branch above really ran.
    expect(withInnerRook).toBeGreaterThan(0);
    expect(laidOutLikeOrdinaryChess).toBe(18);
  });

  it('picks the rules engine from the stored variant', () => {
    const start = startingFenFor('chess960');
    expect(gameRules(start, 'chess960').constructor.name).toBe('Chess960Game');
    expect(gameRules(start, undefined).constructor.name).toBe('Chess960Game');
    expect(gameRules(STANDARD_START_FEN, 'standard').constructor.name).toBe('Chess');
    // An old row with no variant is an ordinary game.
    expect(gameRules(STANDARD_START_FEN, undefined).constructor.name).toBe('Chess');
  });

  it('applies a chess960 move, including castling, the way the move route needs', () => {
    // King c1, rooks b1/e1: the king castles by taking its own rook.
    const rules = gameRules('k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1', 'chess960');
    // The route always sends a promotion field; an ordinary move must ignore it.
    const castle = rules.move({ from: 'c1', to: 'e1', promotion: 'q' });
    expect(castle).toMatchObject({ san: 'O-O', from: 'c1', to: 'e1', piece: 'k', color: 'w' });
    // No piece was captured: the engine reports no capture as undefined, and
    // the move route is what stores it as null.
    expect(castle.captured).toBeUndefined();
    expect(rules.get('g1')).toEqual({ type: 'k', color: 'w' });

    expect(rules.move({ from: 'g1', to: 'g4', promotion: 'q' })).toBeNull();
  });

  it('detects the results the end route validates', () => {
    const rules = gameRules('k7/8/1K6/8/8/8/8/6R1 w - - 0 1', 'chess960');
    expect(rules.isCheckmate()).toBe(false);
    rules.move('g1g8');
    expect(rules.isCheckmate()).toBe(true);
    expect(rules.isStalemate()).toBe(false);
    expect(rules.isDrawByFiftyMoves()).toBe(false);
    expect(rules.isThreefoldRepetition()).toBe(false);
    expect(typeof rules.isFivefoldRepetition).toBe('function');
    expect(typeof rules.isInsufficientMaterial).toBe('function');
  });
});
