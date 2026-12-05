import { describe, expect, it, vi, beforeEach } from 'vitest';

// Stockfish is never actually spawned here: the child process is faked so the
// test can read the exact UCI commands the worker client would send.
const spawnMock = vi.fn();
vi.mock('node:child_process', () => ({
  spawn: (...args) => spawnMock(...args),
  default: { spawn: (...args) => spawnMock(...args) },
}));

import { runEngine, WORKER_SCRIPT } from './engineWorker.js';

function fakeEngine() {
  const listeners = {};
  const written = [];
  const child = {
    stdin: { on: vi.fn(), writable: true, end: (data) => written.push(String(data)) },
    stdout: { on: (event, handler) => { listeners.stdout = handler; } },
    stderr: { on: vi.fn() },
    on: (event, handler) => { listeners[event] = handler; },
    kill: vi.fn(),
  };
  spawnMock.mockReturnValue(child);
  const reply = () => {
    listeners.stdout(Buffer.from('info depth 3 seldepth 4 multipv 1 score cp 35 pv e2e4 e7e5\n'));
    listeners.stdout(Buffer.from('bestmove e2e4 ponder e7e5\n'));
  };
  return { written, reply };
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const START_960 = 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w FHfh - 0 1';

describe('engineWorker chess960 option', () => {
  beforeEach(() => { spawnMock.mockReset(); });

  it('sends UCI_Chess960 before uci for a chess960 position', async () => {
    const engine = fakeEngine();
    const search = runEngine(START_960, { depth: 4, chess960: true });
    engine.reply();
    const result = await search;
    expect(result.bestMove).toBe('e2e4');
    const commands = engine.written.join('').split('\n');
    expect(commands).toContain('setoption name UCI_Chess960 value true');
    expect(commands.indexOf('setoption name UCI_Chess960 value true')).toBeLessThan(commands.indexOf('uci'));
    expect(commands).toContain(`position fen ${START_960}`);
  });

  it('leaves the option out for ordinary chess', async () => {
    const engine = fakeEngine();
    const search = runEngine(START, { depth: 4 });
    engine.reply();
    await search;
    expect(engine.written.join('')).not.toContain('UCI_Chess960');
  });

  it('refuses a chess960 position without the flag, since chess.js cannot load it', async () => {
    await expect(runEngine(START_960, { depth: 4 })).rejects.toThrow('Invalid FEN');
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it('refuses a malformed chess960 position even with the flag', async () => {
    await expect(runEngine('not a fen', { depth: 4, chess960: true })).rejects.toThrow('Invalid FEN');
    await expect(runEngine(`${START_960}\ngo infinite`, { depth: 4, chess960: true })).rejects.toThrow('Invalid FEN');
    expect(spawnMock).not.toHaveBeenCalled();
  });
});

void WORKER_SCRIPT;
