import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';

// The Play page shells out to a game component and a few services; none of
// them are needed to check that the chosen variant reaches the game.
const h = vi.hoisted(() => ({ mounted: [] }));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: () => vi.fn() };
});
vi.mock('../components/ChessGame', () => ({
  default: (props) => {
    h.mounted.push(props);
    return <div data-testid="game" />;
  },
}));
vi.mock('../components/GameBottomBar', () => ({ default: () => <div /> }));
vi.mock('../components/BotSelector', () => ({ default: () => <div /> }));
vi.mock('../engine/coach/coachAI', () => ({
  getSubscription: vi.fn(async () => ({ subscription: { active: false } })),
  connectCoach: vi.fn(),
  disconnectCoach: vi.fn(),
  getCoachStatus: vi.fn(),
}));
vi.mock('../contexts/UserContext', () => ({ useUser: () => ({ user: null, isLoggedIn: false, isOnline: false }) }));
vi.mock('../services/api', () => ({ default: { createLocalGame: vi.fn(), getLocalGameByCode: vi.fn() } }));
vi.mock('../utils/gamePersistence', () => ({
  loadLocalGame: vi.fn(() => null),
  saveLocalGame: vi.fn(),
  clearLocalGame: vi.fn(),
}));

import Play from './Play';
import { saveLocalGame } from '../utils/gamePersistence';

const renderPlay = (props = {}) =>
  render(
    <MemoryRouter initialEntries={['/play']}>
      <Play {...props} />
    </MemoryRouter>,
  );

describe('Play page chess960 setup', () => {
  beforeEach(() => {
    h.mounted = [];
  });
  it('starts an ordinary game by default and records the variant', async () => {
    renderPlay();
    fireEvent.click(screen.getByRole('button', { name: /bots/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Start Game' }));

    expect(h.mounted.at(-1).initialVariant).toBe('standard');
    expect(h.mounted.at(-1).initialStartFen).toBeNull();
    const saved = saveLocalGame.mock.calls.at(-1)[0];
    expect(saved.variant).toBe('standard');
    expect(saved.startFen).toBeNull();
    expect(saved.fen).toContain('RNBQKBNR');
  });

  it('starts a chess960 game from a shuffled position', async () => {
    renderPlay();
    fireEvent.click(screen.getByRole('button', { name: /bots/i }));

    const variant = screen.getByRole('group', { name: 'Variant' });
    fireEvent.click(within(variant).getByRole('button', { name: 'Chess960' }));
    expect(within(variant).getByRole('button', { name: 'Chess960' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Start Game' }));

    const saved = saveLocalGame.mock.calls.at(-1)[0];
    expect(saved.variant).toBe('chess960');
    expect(saved.fen).toBe(saved.startFen);
    expect(saved.fen.split(' ')[1]).toBe('w');
    // Not the ordinary starting position: the king is somewhere on the back rank
    // with a rook on each side of it.
    const backRank = saved.fen.split('/')[7];
    const king = backRank.indexOf('K');
    expect(backRank.indexOf('R')).toBeLessThan(king);
    expect(backRank.lastIndexOf('R')).toBeGreaterThan(king);
    expect(h.mounted.at(-1).initialVariant).toBe('chess960');
    expect(h.mounted.at(-1).initialStartFen).toBe(saved.startFen);
  });

  it('starts a game on its own when the landing hero links here with ?quick=1', async () => {
    saveLocalGame.mockClear();
    render(
      <MemoryRouter initialEntries={['/play?quick=1']}>
        <Play />
      </MemoryRouter>,
    );

    // No Bots tap and no Start Game tap: the board opens against the default bot.
    await waitFor(() => expect(saveLocalGame).toHaveBeenCalled());
    const saved = saveLocalGame.mock.calls.at(-1)[0];
    expect(saved.botName).toBe('Nelson');
    expect(saved.result).toBe('in_progress');
    expect(screen.queryByRole('button', { name: /online/i })).toBeNull();
    expect(screen.getByTestId('game')).toBeTruthy();
  });

  it('uses the query-selected opponent when quick-start is added after Play mounts', async () => {
    saveLocalGame.mockClear();
    const router = createMemoryRouter([{ path: '/play', element: <Play /> }], {
      initialEntries: ['/play'],
    });
    render(<RouterProvider router={router} />);

    await act(async () => {
      await router.navigate('/play?quick=1&bot=viktor');
    });
    await waitFor(() => expect(saveLocalGame).toHaveBeenCalled());

    expect(saveLocalGame.mock.calls.at(-1)[0].botId).toBe('viktor');
    expect(h.mounted.at(-1).initialSelectedBot.id).toBe('viktor');
  });

  it('explains the castling rule only when chess960 is selected', async () => {
    renderPlay();
    fireEvent.click(screen.getByRole('button', { name: /bots/i }));
    expect(screen.queryByText(/shuffled position/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Chess960' }));
    expect(screen.getByText(/shuffled position/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Standard' }));
    expect(screen.queryByText(/shuffled position/i)).toBeNull();
  });
});
