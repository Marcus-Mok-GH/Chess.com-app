import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { Chess960Game, isCastlingMove } from './Chess960Game';
import {
  CHESS960_POSITION_COUNT,
  chess960BackRankString,
  chess960StartFen,
  randomChess960Index,
} from './positions';

// Deterministic PRNG so every run plays the same games.
function makeRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

const STANDARD_INDEX = 521; // the one 960 position that is ordinary chess
const uciKey = (m) => m.from + m.to + (m.promotion || '');
const byUci = (x, y) => uciKey(x).localeCompare(uciKey(y));
// Black king on a8, away from every white piece and square used below.
const BLACK = 'k7/8/8/8/8/8/8';
const whiteRow = (cells) => {
  const files = Array(8).fill(null);
  for (const [file, piece] of Object.entries(cells)) files[file.charCodeAt(0) - 97] = piece;
  let out = '';
  let run = 0;
  for (const piece of files) {
    if (piece) {
      if (run) { out += run; run = 0; }
      out += piece;
    } else run++;
  }
  return out + (run || '');
};
const rightsFor = (cells) =>
  Object.entries(cells).filter(([, p]) => p === 'R').map(([f]) => f.toUpperCase()).join('');

describe('chess960 positions', () => {
  it('generates exactly 960 distinct, valid starting positions', () => {
    const seen = new Set();
    for (let n = 0; n < CHESS960_POSITION_COUNT; n++) {
      const rank = chess960BackRankString(n);
      seen.add(rank);
      const rooks = [...rank].map((c, i) => (c === 'r' ? i : -1)).filter((i) => i >= 0);
      const king = rank.indexOf('k');
      const bishops = [...rank].map((c, i) => (c === 'b' ? i : -1)).filter((i) => i >= 0);
      expect(rank).toHaveLength(8);
      expect(rooks).toHaveLength(2);
      expect(king).toBeGreaterThan(rooks[0]);
      expect(king).toBeLessThan(rooks[1]);
      expect(bishops).toHaveLength(2);
      expect((bishops[0] + bishops[1]) % 2).toBe(1);
      expect(rank.split('q')).toHaveLength(2);
      expect(rank.split('n')).toHaveLength(3);
    }
    expect(seen.size).toBe(CHESS960_POSITION_COUNT);
  });

  it('includes ordinary chess exactly once', () => {
    const matches = [];
    for (let n = 0; n < CHESS960_POSITION_COUNT; n++) {
      if (chess960BackRankString(n) === 'rnbqkbnr') matches.push(n);
    }
    expect(matches).toEqual([STANDARD_INDEX]);
  });

  it('names the rook files in the castling rights', () => {
    expect(chess960StartFen(0)).toBe('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KFkf - 0 1');
  });

  it('rejects out-of-range positions', () => {
    expect(chess960BackRankString(-1)).toBeNull();
    expect(chess960BackRankString(960)).toBeNull();
    expect(chess960StartFen(1.5)).toBeNull();
  });

  it('picks reproducible random positions from a seed', () => {
    const a = randomChess960Index(makeRandom(7));
    expect(randomChess960Index(makeRandom(7))).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(CHESS960_POSITION_COUNT);
  });
});

describe('Chess960Game matches chess.js on ordinary chess', () => {
  // Long on this host: chess.js's verbose move generation dominates, and the
  // loop asserts about a dozen fields on every ply.
  it('plays identical move records and positions across random games', { timeout: 60_000 }, () => {
    const rnd = makeRandom(777);
    let plies = 0;
    let castles = 0;
    let undos = 0;
    for (let g = 0; g < 14; g++) {
      const ref = new Chess();
      const game = new Chess960Game(chess960StartFen(STANDARD_INDEX));
      for (let p = 0; p < 100; p++) {
        const legal = ref.moves({ verbose: true });
        if (ref.isGameOver()) break;
        // Random play rarely castles, so take a castle whenever one is on offer.
        const castle = legal.find((m) => m.flags.includes('k') || m.flags.includes('q'));
        const pick = castle || legal[Math.floor(rnd() * legal.length)];
        const isCastle = pick === castle;
        // chess.js describes castling by the king's landing square; the 960
        // engine by the king taking its own rook.
        const rookFile = pick.flags.includes('k') ? 'h' : 'a';
        const refRightRook = rookFile + pick.from[1];
        const want = isCastle ? pick.from + refRightRook : pick.lan;
        const found = game.moves().find((m) => uciKey(m) === want);
        expect(found, `move ${want} should be legal`).toBeTruthy();

        const a = ref.move({ from: pick.from, to: pick.to, promotion: pick.promotion });
        const b = game.move({ from: found.from, to: found.to, promotion: pick.promotion });
        plies++;
        // The two engines describe castling differently: chess.js by where
        // the king lands, the 960 engine by the king taking its own rook.
        const { lan, from, to, ...rest } = b;
        expect(rest).toMatchObject({
          san: a.san,
          piece: a.piece,
          captured: a.captured,
          promotion: a.promotion,
          color: a.color,
          flags: a.flags,
          before: a.before,
          after: a.after,
        });
        expect(game.fen()).toBe(ref.fen());
        if (isCastle) {
          castles++;
          // The 960 record says where both pieces end up instead.
          expect(lan).toBe(`${a.from}${refRightRook}`);
          expect(to).toBe(refRightRook);
          expect(b.kingTo).toBe(a.to);
        } else {
          expect(lan).toBe(a.lan);
          expect(from).toBe(a.from);
          expect(to).toBe(a.to);
        }

        if (p % 7 === 6) {
          ref.undo();
          game.undo();
          undos++;
          expect(game.fen()).toBe(ref.fen());
          ref.move({ from: pick.from, to: pick.to, promotion: pick.promotion });
          game.move({ from: found.from, to: found.to, promotion: pick.promotion });
        }
      }
      expect(game.history()).toEqual(ref.history());
      expect(game.isGameOver()).toBe(ref.isGameOver());
      expect(game.isCheckmate()).toBe(ref.isCheckmate());
      expect(game.isDraw()).toBe(ref.isDraw());
      expect(game.isStalemate()).toBe(ref.isStalemate());
      expect(game.inCheck()).toBe(ref.inCheck());
      expect(game.isInsufficientMaterial()).toBe(ref.isInsufficientMaterial());
    }
    // Guard against a vacuous pass: the games must exercise the tricky rules.
    expect(plies).toBeGreaterThan(1000);
    expect(castles).toBeGreaterThan(0);
    expect(undos).toBeGreaterThan(0);
  });

  it('reports the same board, pieces and moves through the read methods', () => {
    const ref = new Chess();
    const game = new Chess960Game(chess960StartFen(STANDARD_INDEX));
    expect(game.board()).toEqual(ref.board());
    expect(game.turn()).toBe(ref.turn());
    expect(game.get('e1')).toEqual(ref.get('e1'));
    expect(game.get('e4')).toBe(ref.get('e4'));

    game.move('e4');
    ref.move('e4');
    expect(game.fen()).toBe(ref.fen());
    // Listed moves match chess.js field for field, except that chess.js also
    // computes an `after` FEN per legal move, which nothing in the app reads.
    const withoutAfter = (moves) => moves.sort(byUci).map(({ after, ...rest }) => rest);
    expect(withoutAfter(game.moves({ square: 'e7' }))).toEqual(withoutAfter(ref.moves({ square: 'e7', verbose: true })));
    expect(game.moves({ square: 'e7', verbose: false }).sort()).toEqual(ref.moves({ square: 'e7' }).sort());
    expect(game.moves({ square: 'z9' })).toEqual([]);
  });
});

describe('Chess960Game draw rules', () => {
  // White king c1 with rooks b1/e1, black king a8: rook and king moves can be
  // shuffled back and forth without touching any pawn.
  const START = 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1';
  const CYCLE = ['e1e2', 'a8a7', 'e2e1', 'a7a8'];

  it('reports a threefold repetition after the position recurs three times', () => {
    const game = new Chess960Game(START);
    for (let round = 0; round < 2; round++) {
      for (const uci of CYCLE) game.move(uci);
      expect(game.isThreefoldRepetition()).toBe(false);
    }
    for (const uci of CYCLE) game.move(uci);
    expect(game.isThreefoldRepetition()).toBe(true);
    expect(game.isDraw()).toBe(true);
    expect(game.isGameOver()).toBe(true);
    expect(game.isFivefoldRepetition()).toBe(false);
  });

  it('does not confuse positions that differ in castling rights', () => {
    const game = new Chess960Game(START);
    // Moving the e1 rook gives up that side's castling right, so the position
    // after one cycle is not the same as the starting position.
    for (const uci of CYCLE) game.move(uci);
    expect(game.fen().split(' ')[2]).toBe('B');
    expect(game.isThreefoldRepetition()).toBe(false);
  });

  it('keeps the repetition count through undo', () => {
    const game = new Chess960Game(START);
    for (let round = 0; round < 3; round++) for (const uci of CYCLE) game.move(uci);
    expect(game.isThreefoldRepetition()).toBe(true);
    // Every position of the cycle has now recurred three times, so one step
    // back is still a repetition; stepping out of the last round is not.
    game.undo();
    expect(game.isThreefoldRepetition()).toBe(true);
    for (let i = 0; i < 4; i++) game.undo();
    expect(game.isThreefoldRepetition()).toBe(false);
  });

  it('applies the fifty-move rule from the halfmove clock, unless it is checkmate', () => {
    // Black is stalemated-or-mated material aside, use a bare rook shuffle.
    const game = new Chess960Game('k7/8/8/8/8/8/8/K6R w - - 99 60');
    expect(game.isDrawByFiftyMoves()).toBe(false);
    game.move('h1h2');
    expect(game.isDrawByFiftyMoves()).toBe(true);
    expect(game.isDraw()).toBe(true);
    expect(game.isDrawBySeventyfiveMoves()).toBe(false);

    // The hundredth halfmove delivering checkmate is still a win: the white
    // king on b6 covers a7 and b7, so the rook's arrival on g8 mates.
    const mate = new Chess960Game('k7/8/1K6/8/8/8/8/6R1 w - - 99 60');
    mate.move('g1g8');
    expect(mate.isCheckmate()).toBe(true);
    expect(mate.isDrawByFiftyMoves()).toBe(false);
    expect(mate.isDraw()).toBe(false);
  });

  it('treats a position loaded from a FEN as occurring once', () => {
    const game = new Chess960Game('k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1');
    expect(game.isThreefoldRepetition()).toBe(false);
    expect(game.isFivefoldRepetition()).toBe(false);
    expect(game.isDrawByFiftyMoves()).toBe(false);
  });
});

describe('Chess960Game on shuffled positions', () => {
  it('reads the starting position correctly', () => {
    const game = new Chess960Game(chess960StartFen(0)); // bbqnnrkr
    expect(game.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(game.get('f1')).toEqual({ type: 'r', color: 'w' });
    expect(game.get('h1')).toEqual({ type: 'r', color: 'w' });
    expect(game.get('a1')).toEqual({ type: 'b', color: 'w' });
    expect(game.get('a8')).toEqual({ type: 'b', color: 'b' });
    // Inner rooks are named by file, so the position cannot be mistaken for
    // ordinary chess (chessops alone would write this one as KQkq).
    expect(game.fen()).toBe('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KFkf - 0 1');
    expect(game.board()).toHaveLength(8);
    expect(game.board()[0]).toHaveLength(8);
    expect(game.turn()).toBe('w');
  });

  it('casts by moving the king onto its own rook and lands on the standard squares', () => {
    const cells = { b: 'R', c: 'K', e: 'R' };
    const game = new Chess960Game(`${BLACK}/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    expect(game.moves({ square: 'c1' }).map(uciKey)).toEqual(
      expect.arrayContaining(['c1e1', 'c1b1']),
    );

    const kingside = game.move({ from: 'c1', to: 'e1' });
    expect(kingside).toMatchObject({ san: 'O-O', flags: 'k', rookFrom: 'e1', rookTo: 'f1' });
    expect(kingside.captured).toBeUndefined();
    expect(game.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(game.get('f1')).toEqual({ type: 'r', color: 'w' });
    expect(game.get('b1')).toEqual({ type: 'r', color: 'w' });
    expect(game.get('e1')).toBeUndefined();

    game.undo();
    const queenside = game.move({ from: 'c1', to: 'b1' });
    expect(queenside).toMatchObject({ san: 'O-O-O', flags: 'q', rookFrom: 'b1', rookTo: 'd1' });
    expect(game.get('c1')).toEqual({ type: 'k', color: 'w' });
    expect(game.get('d1')).toEqual({ type: 'r', color: 'w' });
    expect(game.get('b1')).toBeUndefined();
  });

  it('also accepts the two-square king form for castling', () => {
    const cells = { b: 'R', c: 'K', e: 'R' };
    const game = new Chess960Game(`${BLACK}/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    const twoStep = game.move({ from: 'c1', to: 'e1' });
    expect(twoStep.san).toBe('O-O');
    expect(game.get('g1')).toEqual({ type: 'k', color: 'w' });
  });

  it('casts with a rook next to the king, since the king still travels to the g-file', () => {
    const cells = { b: 'R', c: 'K', d: 'R' };
    const game = new Chess960Game(`${BLACK}/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    const castle = game.move({ from: 'c1', to: 'd1' });
    expect(castle).toMatchObject({ san: 'O-O', flags: 'k', kingTo: 'g1', rookFrom: 'd1', rookTo: 'f1' });
    expect(game.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(game.get('f1')).toEqual({ type: 'r', color: 'w' });
  });

  it('does not treat a one-square king step onto an empty square as castling', () => {
    const cells = { b: 'R', c: 'K', f: 'R' };
    const game = new Chess960Game(`${BLACK}/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    const step = game.move({ from: 'c1', to: 'd1' });
    expect(step.flags).toBe('n');
    expect(step.rookFrom).toBeUndefined();
    expect(step.kingTo).toBeUndefined();
    expect(game.get('d1')).toEqual({ type: 'k', color: 'w' });
    expect(game.get('f1')).toEqual({ type: 'r', color: 'w' });
  });

  it('loses one side of castling when that rook moves away and returns', () => {
    const cells = { b: 'R', c: 'K', e: 'R' };
    const game = new Chess960Game(`${BLACK}/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    for (const uci of ['b1b2', 'a8a7', 'b2b1', 'a7a8']) expect(game.move(uci)).toBeTruthy();

    const kingMoves = game.moves({ square: 'c1' }).map(uciKey);
    expect(kingMoves).not.toContain('c1b1');
    expect(kingMoves).toContain('c1e1');
  });

  it('cannot castle through an attacked square, but can still castle the other way', () => {
    const cells = { b: 'R', c: 'K', e: 'R' };
    // The black rook on f8 covers f1, which the king crosses on the h-side.
    const game = new Chess960Game(`k5r1/8/8/8/8/8/8/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    const kingMoves = game.moves({ square: 'c1' }).map(uciKey);
    expect(kingMoves).not.toContain('c1e1');
    expect(kingMoves).toContain('c1b1');
  });

  it('cannot castle at all while in check', () => {
    const cells = { b: 'R', c: 'K', e: 'R' };
    // A black rook on c8 checks the king along the c-file.
    const game = new Chess960Game(`k1r5/8/8/8/8/8/8/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    expect(game.inCheck()).toBe(true);
    const kingMoves = game.moves({ square: 'c1' }).map(uciKey);
    expect(kingMoves).not.toContain('c1e1');
    expect(kingMoves).not.toContain('c1b1');
  });

  it('replays a game from its SAN history', () => {
    const game = new Chess960Game(chess960StartFen(314));
    for (let i = 0; i < 20; i++) {
      const legal = game.moves();
      game.move(legal[i % legal.length]);
    }
    const history = game.history();
    expect(history).toHaveLength(20);

    const replay = new Chess960Game(chess960StartFen(314));
    history.forEach((san) => expect(replay.move(san)).toBeTruthy());
    expect(replay.fen()).toBe(game.fen());
  });

  it('rejects illegal input without changing the position', () => {
    const game = new Chess960Game(chess960StartFen(0));
    const before = game.fen();
    expect(game.move({ from: 'a1', to: 'a3' })).toBeNull();
    expect(game.move('O-O-O-O')).toBeNull();
    expect(game.move('Qxh7')).toBeNull();
    expect(game.move({ from: 'a2', to: 'a6' })).toBeNull();
    expect(game.move({ from: 'z9', to: 'a1' })).toBeNull();
    expect(game.move({ from: 'a2', to: 'nope' })).toBeNull();
    expect(game.move({ from: 99, to: 0 })).toBeNull();
    expect(game.get('z9')).toBeUndefined();
    expect(game.move(null)).toBeNull();
    expect(game.fen()).toBe(before);
    expect(game.history()).toEqual([]);
  });

  it('undoes back to the starting position and reports the undone move', () => {
    const game = new Chess960Game(chess960StartFen(0));
    const start = game.fen();
    const first = game.move({ from: 'a2', to: 'a4' });
    game.move({ from: 'a7', to: 'a5' });
    expect(game.undo().san).toBe('a5');
    expect(game.undo().san).toBe(first.san);
    expect(game.fen()).toBe(start);
    expect(game.undo()).toBeNull();
  });

  it('throws on an unparseable position instead of failing later', () => {
    expect(() => new Chess960Game('not a fen')).toThrow(/Invalid FEN/);
    expect(() => new Chess960Game('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(/Invalid position/);
  });

  it('identifies castling by the destination holding the king\'s own rook', () => {
    const cells = { b: 'R', c: 'K', e: 'R' };
    const game = new Chess960Game(`${BLACK}/${whiteRow(cells)} w ${rightsFor(cells)} - 0 1`);
    const move = (from, to) => ({
      from: from.charCodeAt(0) - 97 + (Number(from[1]) - 1) * 8,
      to: to.charCodeAt(0) - 97 + (Number(to[1]) - 1) * 8,
    });
    expect(isCastlingMove(game._pos, move('c1', 'e1'))).toBe(true);
    expect(isCastlingMove(game._pos, move('c1', 'b1'))).toBe(true);
    expect(isCastlingMove(game._pos, move('c1', 'd1'))).toBe(false);
    expect(isCastlingMove(game._pos, move('c1', 'c2'))).toBe(false);
  });
});
