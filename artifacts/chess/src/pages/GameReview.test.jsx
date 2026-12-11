import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import GameReview from './GameReview';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../components/ChessBoard', () => ({
  default: () => <div data-testid="review-board" />,
}));

const { mockReviewUser } = vi.hoisted(() => ({
  mockReviewUser: { username: 'whitey', id: 'u1' },
}));

vi.mock('../contexts/UserContext', () => ({
  useUser: () => ({ user: mockReviewUser, isLoggedIn: true, isOnline: true }),
}));

const { mockApi } = vi.hoisted(() => ({ mockApi: { getGameByCode: vi.fn(), getEngineEvaluations: vi.fn(), checkBookMoves: vi.fn() } }));
vi.mock('../services/api', () => ({ default: mockApi }));

const { mockAnalyzeGame, mockGetReviewUsage, mockGetSubscription } = vi.hoisted(() => ({
  mockAnalyzeGame: vi.fn(),
  mockGetReviewUsage: vi.fn(),
  mockGetSubscription: vi.fn(),
}));
vi.mock('../engine/coach/coachAI', () => ({
  analyzeGame: mockAnalyzeGame,
  getReviewUsage: mockGetReviewUsage,
  getSubscription: mockGetSubscription,
  getCoachConnectionUrl: () => 'https://example.test/coach/connect',
}));

const GAME = {
  game_code: 'AB12CD34',
  move_history: [{ san: 'e4' }, { san: 'e5' }, { san: 'Nf3' }],
  result: 'white',
  game_mode: 'casual',
  white_player_name: 'whitey',
  black_player_name: 'blacky',
  created_at: '2026-09-20T10:00:00Z',
};

// Engine scores in side-to-move perspective: start(+30) after e4(-30)
// after e5(+40) after Nf3(-25). Losses: e4 -> 30-30=0 (best), e5 -> -30+40... etc.
const ENGINE_RESPONSE = {
  results: [
    { fen: 'start', gameOver: false, scoreCp: 30, mate: null, bestMove: 'e2e4', bestSan: 'e4' },
    { fen: 'f1', gameOver: false, scoreCp: -30, mate: null, bestMove: 'e7e5', bestSan: 'e5' },
    { fen: 'f2', gameOver: false, scoreCp: 40, mate: null, bestMove: 'b8c6', bestSan: 'Nc6' },
    { fen: 'f3', gameOver: true, scoreCp: null, mate: null, bestMove: null, bestSan: null },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/review/AB12CD34']}>
      <Routes>
        <Route path="/review/:gameCode" element={<GameReview />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('GameReview page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReviewUser.username = 'whitey';
    mockReviewUser.id = 'u1';
    mockApi.getGameByCode.mockResolvedValue(GAME);
    mockApi.getEngineEvaluations.mockResolvedValue(ENGINE_RESPONSE);
    mockApi.checkBookMoves.mockImplementation(async (moves) => ({
      results: moves.map((pair) => ({ fen: pair.fen, uci: pair.uci, san: null, book: false })),
    }));
    mockAnalyzeGame.mockResolvedValue({
      format: 'move_review',
      moves: [
        { ply: 1, san: 'e4', review: 'Strong central start.' },
        { ply: 2, san: 'e5', review: 'Fine symmetric reply.' },
      ],
    });
    mockGetReviewUsage.mockResolvedValue({
      used: 0,
      limit: 1,
      remaining: 1,
      unlimited: false,
      resetsAt: '2026-10-29T00:00:00.000Z',
    });
    mockGetSubscription.mockResolvedValue({
      subscription: { active: false, status: 'inactive', currentPeriodEnd: null },
      offer: { price: 7.99, currency: 'SGD', interval: 'month', checkoutUrl: 'https://example.test/checkout' },
    });
  });

  it('renders game header and move list', async () => {
    renderPage();
    expect(await screen.findByText('Game Review')).toBeTruthy();
    expect(screen.getByText(/whitey vs blacky/)).toBeTruthy();
    expect(await screen.findByText('e4')).toBeTruthy();
    expect(screen.getByText('e5')).toBeTruthy();
    expect(screen.getByText('Nf3')).toBeTruthy();
  });

  it('shows per-side accuracy once the engine finishes', async () => {
    renderPage();
    await screen.findByText('e4');
    await waitFor(() => {
      const accuracies = screen.getAllByText(/^\d+\.\d%$/);
      expect(accuracies.length).toBeGreaterThanOrEqual(2);
    }, { timeout: 3000 });
    expect(screen.getByText('whitey')).toBeTruthy();
    expect(screen.getByText('blacky')).toBeTruthy();
  });

  it('navigates moves with next/prev buttons', async () => {
    renderPage();
    await screen.findByText('e4');
    const next = screen.getByRole('button', { name: 'Next move' });
    fireEvent.click(next);
    expect(screen.getByText('Move 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }));
    expect(screen.getByText('Start')).toBeTruthy();
  });

  it('shows the back link to game history', async () => {
    renderPage();
    expect(await screen.findByText('← Back to Game History')).toBeTruthy();
  });

  it('shows coach commentary for the selected move', async () => {
    renderPage();
    await screen.findByText('e4');
    fireEvent.click(screen.getByText('e4'));
    await waitFor(() => {
      expect(screen.getByText('Strong central start.')).toBeTruthy();
    });
  });

  it('handles a missing game gracefully', async () => {
    mockApi.getGameByCode.mockResolvedValue(null);
    renderPage();
    await waitFor(() => {
      expect(screen.getByText('Game not found.')).toBeTruthy();
    });
  });
  it('shows neutral result wording to a logged-in non-participant', async () => {
    mockReviewUser.username = 'onlooker';
    mockReviewUser.id = 'u9';

    renderPage();
    await screen.findByText('Game Review');
    await waitFor(() => {
      expect(screen.getByText(/whitey vs blacky/)).toBeTruthy();
    });
    expect(screen.getByText(/White wins/)).toBeTruthy();
    expect(screen.queryByText('You won')).toBeNull();
  });

  it('classifies opening theory moves as Book move while non-book moves keep engine classes', async () => {
    // e4 (ply 1) is flagged as book theory; e5 and Nf3 stay engine-classified.
    mockApi.checkBookMoves.mockImplementation(async (moves) => ({
      results: moves.map((pair, index) => ({ book: index === 0, san: null })),
    }));

    renderPage();
    expect(await screen.findByText('e4')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTitle('Book move')).toBeTruthy();
    });
    // The e5 dot still carries the engine "Best" classification.
    expect(screen.getAllByTitle('Best').length).toBeGreaterThan(0);
    // The book move shows up in the classification counts and legend.
    await waitFor(() => {
      expect(screen.getByText('1 book move')).toBeTruthy();
    });
  });

  it('gives each move button a spoken name without the rating symbol', async () => {
    renderPage();
    await screen.findByText('e4');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Move 1, e4, Best' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Move 1, e5, Best' })).toBeTruthy();
    }, { timeout: 3000 });
    // The third move has no rating, so its name has no rating part.
    expect(screen.getByRole('button', { name: 'Move 2, Nf3' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /★/ })).toBeNull();
  });

  it('lets the keyboard step and jump on the evaluation graph', async () => {
    renderPage();
    await screen.findByText('e4');
    const graph = await screen.findByRole('slider', { name: 'Evaluation graph' });
    expect(graph.getAttribute('tabindex')).toBe('0');
    expect(graph.getAttribute('aria-valuemax')).toBe('3');
    fireEvent.keyDown(graph, { key: 'End' });
    expect(graph.getAttribute('aria-valuenow')).toBe('3');
    fireEvent.keyDown(graph, { key: 'ArrowLeft' });
    expect(graph.getAttribute('aria-valuenow')).toBe('2');
    fireEvent.keyDown(graph, { key: 'Home' });
    expect(graph.getAttribute('aria-valuenow')).toBe('0');
  });

  it('keeps engine classifications unchanged when the book lookup fails', async () => {
    mockApi.checkBookMoves.mockRejectedValue(new Error('book unavailable'));

    renderPage();
    expect(await screen.findByText('e4')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getAllByTitle('Best').length).toBeGreaterThan(0);
    });
    expect(screen.queryByTitle('Book move')).toBeNull();
  });

});