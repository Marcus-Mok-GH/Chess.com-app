import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OnboardingModal from './OnboardingModal';
import { isOnboardingActive, requestOnboardingTour, setOnboardingActive } from '../utils/onboardingBus';

const mockUseUser = vi.fn();
const nativeGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;

function mockChessboardSquareMeasurements() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function getBoundingClientRect() {
    if (!this.hasAttribute('data-square')) return nativeGetBoundingClientRect.call(this);
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 48,
      bottom: 48,
      width: 48,
      height: 48,
      toJSON: () => ({}),
    };
  });
}

vi.mock('../contexts/UserContext', () => ({
  UserProvider: ({ children }) => children,
  useUser: () => mockUseUser(),
}));

function renderModal(path = '/home') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <OnboardingModal />
    </MemoryRouter>,
  );
}

function squareButton(square) {
  return screen.getByRole('button', { name: new RegExp(`^Square ${square},`) });
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="current-location">{location.pathname}{location.search}</output>;
}

function finishTutorial() {
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(squareButton('e2'));
  fireEvent.click(squareButton('e4'));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
}

describe('OnboardingModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockChessboardSquareMeasurements();
    mockUseUser.mockReturnValue({
      user: { username: 'tester', needsUsername: false },
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setOnboardingActive(false);
  });

  it('shows the personalized setup for a signed-in user who has not seen it', () => {
    renderModal();

    expect(screen.getByRole('dialog', { name: 'Welcome to PlayChess' })).toBeTruthy();
    expect(screen.getByText('Set up your first session')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'What would you like to do first?' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'How comfortable are you with chess?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeTruthy();
  });

  it('stays hidden while the session is loading', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: true });
    renderModal();

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('welcomes anonymous visitors too, with a guest note instead of a sign-in wall', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: false });
    renderModal();

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/playing as a guest/i)).toBeTruthy();
  });

  it('stays out of the way on the landing hero and over a live game', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: false });

    const landing = renderModal('/');
    expect(screen.queryByRole('dialog')).toBeNull();
    landing.unmount();

    const game = renderModal('/game/abc123');
    expect(screen.queryByRole('dialog')).toBeNull();
    game.unmount();

    const online = renderModal('/online/abc123');
    expect(screen.queryByRole('dialog')).toBeNull();
    online.unmount();

    // The landing hero's first move opens Play with a game already starting.
    const quick = renderModal('/play?quick=1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('waits for the username modal instead of stacking two dialogs', () => {
    mockUseUser.mockReturnValue({
      user: { username: null, needsUsername: true },
      isLoading: false,
    });
    renderModal();

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never shows on auth or legal pages', () => {
    renderModal('/login');

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('guides a legal first move and finishes with a personalized bot launch', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Make your first move')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(true);

    fireEvent.click(squareButton('e2'));
    expect(squareButton('e4').className).toContain('is-target');
    fireEvent.click(squareButton('e4'));
    expect(screen.getByText('Nice move! You’ve made your first legal move.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('You’re ready to play')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start with Pip' })).toBeTruthy();
  });

  it('uses the shared green chessboard and its custom SVG pieces', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(document.querySelector('.chess-board-wrapper.theme-green')).toBeTruthy();
    expect(document.querySelector('img[src="/custom-pieces/wP.svg"]')).toBeTruthy();
  });

  it('supports keyboard activation for tutorial squares', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    fireEvent.keyDown(squareButton('e2'), { key: 'Enter' });
    fireEvent.keyDown(squareButton('e4'), { key: ' ' });

    expect(screen.getByText('Nice move! You’ve made your first legal move.')).toBeTruthy();
  });

  it('animates a tutorial move with the shared board transition', async () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(squareButton('e2'));
    fireEvent.click(squareButton('e4'));

    await waitFor(() => {
      const movingPawn = document.getElementById('chessboard-piece-wP-e2');
      expect(movingPawn?.style.transition).toContain('600ms');
    });
  });

  it('goes back a step', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByText('Set up your first session')).toBeTruthy();
  });

  it('marks the tour as seen when skipped and stays hidden afterwards', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem('playchess:onboarding-v2')).toBe('1');

    // A fresh mount in the same browser never shows it again.
    renderModal();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('marks the tour as seen when completed', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(squareButton('e2'));
    fireEvent.click(squareButton('e4'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start with Pip' }));

    expect(window.localStorage.getItem('playchess:onboarding-v2')).toBe('1');
    expect(JSON.parse(window.localStorage.getItem('playchess:onboarding-preferences-v1'))).toEqual({ goal: 'bot', experience: 'beginner' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('uses the selected experience to choose the bot for the first game', () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <OnboardingModal />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }));
    finishTutorial();
    fireEvent.click(screen.getByRole('button', { name: 'Start with Viktor' }));

    expect(screen.getByTestId('current-location').textContent).toBe('/play?quick=1&bot=viktor');
    expect(JSON.parse(window.localStorage.getItem('playchess:onboarding-preferences-v1'))).toEqual({ goal: 'bot', experience: 'advanced' });
  });

  it.each([
    ['Online', 'Find an online game', '/online'],
    ['Puzzles', 'Open puzzles', '/puzzles'],
  ])('takes a player who chooses %s directly to %s', (goalLabel, actionLabel, destination) => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <OnboardingModal />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: goalLabel }));
    finishTutorial();
    fireEvent.click(screen.getByRole('button', { name: actionLabel }));

    expect(screen.getByTestId('current-location').textContent).toBe(destination);
  });

  it('explains that guests need an account before opening puzzles', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: false });
    render(
      <MemoryRouter initialEntries={['/home']}>
        <OnboardingModal />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Puzzles' }));
    finishTutorial();
    expect(screen.getByText('Puzzles need a free account. You’ll return here after sign-in.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to open puzzles' }));

    expect(screen.getByTestId('current-location').textContent).toBe('/puzzles');
  });

  it('survives blocked localStorage without crashing', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    renderModal();
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    getItem.mockRestore();
    setItem.mockRestore();
  });

  it('signals the tour as active while it is up, and inactive once dismissed', () => {
    expect(isOnboardingActive()).toBe(false);

    renderModal();
    expect(isOnboardingActive()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(isOnboardingActive()).toBe(false);
  });

  it('updates the progress indicator as the setup advances without requesting external fonts', () => {
    renderModal();

    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    expect(screen.getByText('Set up your first session')).toBeTruthy();
    expect(document.querySelector('link[data-onboarding-font]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Step 2 of 3')).toBeTruthy();
    expect(screen.getByText('Make your first move')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Interactive chessboard' })).toBeTruthy();
  });

  it('focuses the dialog when it opens and restores focus on dismissal', () => {
    let session = { user: null, isLoading: true };
    mockUseUser.mockImplementation(() => session);

    const tree = () => (
      <>
        <button type="button">outside focus target</button>
        <MemoryRouter initialEntries={['/home']}>
          <OnboardingModal />
        </MemoryRouter>
      </>
    );
    const utils = render(tree());
    const outside = utils.getByRole('button', { name: 'outside focus target' });
    outside.focus();
    expect(document.activeElement).toBe(outside);

    // Signing in opens the tour and moves focus into the dialog.
    session = { user: { username: 'tester', needsUsername: false }, isLoading: false };
    utils.rerender(tree());
    expect(document.activeElement).toBe(screen.getByRole('dialog'));

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(outside);
  });

  it('keeps Tab focus inside the dialog', () => {
    renderModal();

    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(dialog);

    // Tab from the dialog moves to the first focusable control (Skip).
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Skip' }));

    // Shift+Tab from the first control wraps around to the last one.
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Next' }));

    // Tab from the last control wraps back to the first.
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Skip' }));
  });

  it('announces piece identity, selection, and legal destination state', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('button', { name: 'Square e2, White pawn' })).toBeTruthy();
    fireEvent.click(squareButton('e2'));
    expect(screen.getByRole('button', { name: 'Square e2, White pawn, Selected' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Square e4, Empty square, Legal move destination' })).toBeTruthy();
  });

  it('excludes disabled Next from the focus trap while the tutorial move is pending', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const skip = screen.getByRole('button', { name: 'Skip' });
    const back = screen.getByRole('button', { name: 'Back' });
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(true);

    skip.focus();
    fireEvent.keyDown(skip, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(back);

    back.focus();
    fireEvent.keyDown(back, { key: 'Tab' });
    expect(document.activeElement).toBe(skip);
  });

  it('dismisses on Escape and remembers the dismissal', () => {
    renderModal();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem('playchess:onboarding-v2')).toBe('1');
  });

  it('stays dismissed across route changes when storage is blocked', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    function NavigateAway() {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate('/play')}>go elsewhere</button>;
    }

    render(
      <MemoryRouter initialEntries={['/home']}>
        <OnboardingModal />
        <NavigateAway />
      </MemoryRouter>,
    );

    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    // Without the in-memory dismissal marker the blocked-storage tour would
    // reappear on every route change; it must stay dismissed for this visit.
    fireEvent.click(screen.getByRole('button', { name: 'go elsewhere' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    getItem.mockRestore();
    setItem.mockRestore();
  });

  it('opens on demand for an admin replay, even when the tour was already seen', () => {
    window.localStorage.setItem('playchess:onboarding-v2', '1');
    renderModal();
    expect(screen.queryByRole('dialog')).toBeNull();

    act(() => {
      requestOnboardingTour();
    });

    expect(screen.getByText('Step 1 of 3')).toBeTruthy();

    // Dismissing the replay hides it again.
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lets a guest replay the tour from Settings, even after seeing it', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: false });
    window.localStorage.setItem('playchess:onboarding-v2', '1');
    renderModal();
    expect(screen.queryByRole('dialog')).toBeNull();

    act(() => {
      requestOnboardingTour();
    });

    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    expect(screen.getByText(/playing as a guest/i)).toBeTruthy();
  });

  it('ignores an on-demand request while a live game is on screen', () => {
    renderModal('/game/abc123');

    act(() => {
      requestOnboardingTour();
    });

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps a requested replay open across a later session refresh', () => {
    window.localStorage.setItem('playchess:onboarding-v2', '1');
    let session = { user: { username: 'tester', needsUsername: false }, isLoading: false };
    mockUseUser.mockImplementation(() => session);

    const tree = () => (
      <MemoryRouter initialEntries={['/home']}>
        <OnboardingModal />
      </MemoryRouter>
    );
    const utils = render(tree());
    act(() => {
      requestOnboardingTour();
    });
    expect(screen.getByRole('dialog')).toBeTruthy();

    // A background session refresh produces a new user object; the eligibility
    // effect re-runs and must not hide the replay because the flag is set.
    session = { user: { username: 'tester', needsUsername: false, elo: 1300 }, isLoading: false };
    utils.rerender(tree());
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
