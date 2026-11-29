import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PollinationsCoachGate } from '../App';
import { setOnboardingActive } from '../utils/onboardingBus';

const mockUseUser = vi.fn();

vi.mock('../contexts/UserContext', () => ({
  UserProvider: ({ children }) => children,
  useUser: () => mockUseUser(),
}));

vi.mock('../services/api', () => ({
  default: {
    getUserSettings: vi.fn().mockResolvedValue({ settings: {} }),
    updateUserSettings: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../hooks/usePuter', () => ({
  usePuter: () => ({ isReady: true, error: null, chat: vi.fn(), isLoading: false }),
}));

function renderGate() {
  return render(
    <MemoryRouter>
      <PollinationsCoachGate />
    </MemoryRouter>
  );
}

describe('PollinationsCoachGate', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUseUser.mockReset();
    window.history.replaceState({}, '', '/');
  });

  it('does not show the coach prompt for anonymous users', async () => {
    mockUseUser.mockReturnValue({ user: null, token: null, isLoggedIn: false, isLoading: false });
    renderGate();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('shows the coach prompt for a logged-in user who has not seen it', async () => {
    mockUseUser.mockReturnValue({
      user: { username: 'magnus' },
      token: 'test-token',
      isLoggedIn: true,
      isLoading: false,
    });
    renderGate();
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeDefined();
    });
    expect(screen.getByText(/Connect AI Coach/)).toBeDefined();
  });

  it('does not show the prompt when it was already seen locally', async () => {
    localStorage.setItem('pollinationsCoachPromptSeen:magnus', 'true');
    mockUseUser.mockReturnValue({
      user: { username: 'magnus' },
      token: 'test-token',
      isLoggedIn: true,
      isLoading: false,
    });
    renderGate();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('holds the prompt while the onboarding tour is up, then shows it', async () => {
    mockUseUser.mockReturnValue({
      user: { username: 'magnus' },
      token: 'test-token',
      isLoggedIn: true,
      isLoading: false,
    });
    setOnboardingActive(true);
    renderGate();

    // While the tour is up, the coach prompt must stay hidden.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    // Once the tour is dismissed, the prompt appears.
    act(() => {
      setOnboardingActive(false);
    });
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeDefined();
    });
  });

  it('keeps a coach error raised during the tour hidden until the tour closes', async () => {
    window.history.replaceState({}, '', '/?coach_error=boom');
    mockUseUser.mockReturnValue({
      user: { username: 'magnus' },
      token: 'test-token',
      isLoggedIn: true,
      isLoading: false,
    });
    setOnboardingActive(true);
    renderGate();

    // The OAuth error effect captured the failure while the tour was up,
    // but the prompt must not render on top of the tour.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    act(() => {
      setOnboardingActive(false);
    });
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeDefined();
    });
    expect(screen.getByText(/Pollinations connection failed: boom/)).toBeDefined();
  });
});
