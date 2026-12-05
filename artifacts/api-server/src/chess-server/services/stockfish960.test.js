import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { Chess as OpsChess, makeSquare } from 'chessops';
import * as opsFen from 'chessops/fen';
import { isStockfishConfigured, WORKER_SCRIPT } from './engineWorker.js';

// Stockfish and chessops must agree on what is legal, because the engine's
// chosen move is played on a chessops position. In chess960 mode Stockfish
// reports castling as the king taking its own rook, the same form chessops
// accepts. Skipped where the Stockfish binary is not installed.

const require = createRequire(import.meta.url);
function stockfishBinary() {
  let pkgDir;
  try {
    pkgDir = path.dirname(require.resolve('stockfish/package.json'));
  } catch {
    pkgDir = path.resolve(process.cwd(), 'node_modules', 'stockfish');
  }
  return ['stockfish-18-lite-single.js', 'stockfish-18-single.js', 'stockfish-18.js']
    .map((file) => path.join(pkgDir, 'bin', file))
    .find((candidate) => existsSync(candidate));
}

const BIN = stockfishBinary();
const configured = Boolean(BIN && WORKER_SCRIPT && isStockfishConfigured());

/** Every legal move Stockfish counts at depth one, as UCI strings. */
function stockfishMoves(fen) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER_SCRIPT, BIN], { stdio: ['pipe', 'pipe', 'pipe'] });
    const moves = new Set();
    const finish = () => {
      clearTimeout(timer);
      child.kill('SIGKILL');
      resolve(moves);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Stockfish did not answer for ${fen}`));
    }, 45000);
    child.stdout.on('data', (data) => {
      for (const line of data.toString().split('\n')) {
        const move = line.match(/^([a-h][1-8][a-h][1-8][qrbn]?):\s/);
        if (move) moves.add(move[1]);
        if (/^Nodes searched/.test(line) || /^bestmove \(none\)/.test(line)) finish();
      }
    });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    for (const command of ['setoption name UCI_Chess960 value true', 'uci', `position fen ${fen}`, 'go perft 1']) {
      child.stdin.write(command + '\n');
    }
  });
}

function chessopsMoves(fen) {
  const position = OpsChess.fromSetup(opsFen.parseFen(fen).unwrap()).unwrap();
  const moves = new Set();
  for (const [from, dests] of position.allDests()) {
    const pawn = position.board.pawn.has(from);
    for (const to of dests) {
      const base = makeSquare(from) + makeSquare(to);
      if (pawn && (position.turn === 'white' ? to >= 56 : to < 8)) {
        for (const promotion of ['q', 'r', 'b', 'n']) moves.add(base + promotion);
      } else {
        moves.add(base);
      }
    }
  }
  return moves;
}

const POSITIONS = [
  ['a shuffled start', 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KFkf - 0 1'],
  ['a shuffled start with rooks on the a- and h-files', 'rnqbbknr/pppppppp/8/8/8/8/PPPPPPPP/RNQBBKNR w HAha - 0 1'],
  ['white able to castle both ways', 'k7/8/8/8/8/8/8/1RK1R3 w BE - 0 1'],
  ['a rook directly beside the king', 'k7/8/8/8/8/8/8/1RKR4 w BD - 0 1'],
  ['black able to castle both ways', '1rk1r3/8/8/8/8/8/8/K7 b be - 0 1'],
  ['a promotion with and without capture', '1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1'],
  ['an en passant capture', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'],
];

describe.skipIf(!configured)('Stockfish and chessops agree on legal chess960 moves', () => {
  let results;
  beforeAll(async () => {
    results = await Promise.all(POSITIONS.map(async ([name, fen]) => ({
      name,
      stockfish: await stockfishMoves(fen),
      chessops: chessopsMoves(fen),
    })));
  }, 120000);
  afterAll(() => { results = null; });

  for (const [name] of POSITIONS) {
    it(`agree on ${name}`, () => {
      const { stockfish, chessops } = results.find((result) => result.name === name);
      expect([...chessops].filter((move) => !stockfish.has(move))).toEqual([]);
      expect([...stockfish].filter((move) => !chessops.has(move))).toEqual([]);
      expect(stockfish.size).toBeGreaterThan(0);
    });
  }

  it('both offer castling as the king taking its own rook', () => {
    const castling = results.find((result) => result.name === 'white able to castle both ways');
    expect([...castling.chessops]).toEqual(expect.arrayContaining(['c1e1', 'c1b1']));
    expect(castling.stockfish.has('c1e1')).toBe(true);
    expect(castling.stockfish.has('c1b1')).toBe(true);
  });
});
