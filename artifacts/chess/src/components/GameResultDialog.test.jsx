import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Chess } from 'chess.js';
import GameResultDialog, { botGameOutcome, onlineGameOutcome } from './GameResultDialog';

function renderDialog(props) {
  return render(
    <MemoryRouter>
      <GameResultDialog gameId="abc" {...props} />
    </MemoryRouter>,
  );
}

// The hub only opens on a live result: it waits for an outcome to arrive while
// the game is on screen, so tests move from a running game to the result.
function openDialog({ outcome, ...props }) {
  const view = (result) => (
    <MemoryRouter>
      <GameResultDialog gameId="abc" outcome={result} {...props} />
    </MemoryRouter>
  );
  const utils = render(view(null));
  utils.rerender(view(outcome));
  return utils;
}

describe('game result popup', () => {
  it('resolves bot resignation and either side of checkmate', () => {
    const game = new Chess();
    expect(botGameOutcome(game, 'w', false)).toBeNull();
    expect(botGameOutcome(game, 'w', true)).toBe('lost');
    game.load('7k/6Q1/5K2/8/8/8/8/8 b - - 0 1');
    expect(botGameOutcome(game, 'w', false)).toBe('won');
    expect(botGameOutcome(game, 'b', false)).toBe('lost');
  });

  it('resolves bot draws so the hub opens on stalemate and dead positions', () => {
    const game = new Chess();
    game.load('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(game.isStalemate()).toBe(true);
    expect(botGameOutcome(game, 'w', false)).toBe('drawn');
    expect(botGameOutcome(game, 'b', false)).toBe('drawn');

    const bareKings = new Chess('8/8/8/8/8/8/8/K6k w - - 0 1');
    expect(botGameOutcome(bareKings, 'w', false)).toBe('drawn');
  });

  it('resolves online wins, losses, draws and timeouts once the game has ended', () => {
    expect(onlineGameOutcome('playing', 'white', 'white')).toBeNull();
    expect(onlineGameOutcome('ended', null, 'white')).toBeNull();
    expect(onlineGameOutcome('ended', 'white', 'white')).toBe('won');
    expect(onlineGameOutcome('ended', 'white', 'black')).toBe('lost');
    expect(onlineGameOutcome('ended', 'black', 'white')).toBe('lost');
    expect(onlineGameOutcome('ended', 'draw', 'white')).toBe('drawn');
    expect(onlineGameOutcome('ended', 'black', 'black')).toBe('won');
  });

  it('opens on a live result, dismisses, and stays dismissed for the same game', () => {
    const { rerender } = render(
      <MemoryRouter>
        <GameResultDialog gameId="abc" outcome={null} />
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <GameResultDialog gameId="abc" outcome="won" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('dialog').textContent).toContain('You won!');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <MemoryRouter>
        <GameResultDialog gameId="abc" outcome="won" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <MemoryRouter>
        <GameResultDialog gameId="def" outcome={null} />
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <GameResultDialog gameId="def" outcome="lost" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('dialog').textContent).toContain('You lost');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers rematch, change opponent and a review link, and runs their handlers', () => {
    const onRematch = vi.fn();
    const onChangeOpponent = vi.fn();
    openDialog({
      outcome: 'lost',
      onRematch,
      onChangeOpponent,
      reviewUrl: '/review/ABC123',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Rematch' }));
    expect(onRematch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Change opponent' }));
    expect(onChangeOpponent).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Review this game' }).getAttribute('href')).toBe(
      '/review/ABC123',
    );
    expect(screen.queryByText('Create a free account')).toBeNull();
  });

  it('uses a custom rematch label and nudges guests to create an account', () => {
    openDialog({ outcome: 'drawn', onRematch: vi.fn(), rematchLabel: 'Play again', showSignupNudge: true });

    expect(screen.getByRole('dialog').textContent).toContain('Draw');
    expect(screen.getByRole('button', { name: 'Play again' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Create a free account' }).getAttribute('href'),
    ).toBe('/login?mode=signup');
  });

  it('does not interrupt an already finished game on first render', () => {
    renderDialog({ gameId: 'old', outcome: 'lost' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
