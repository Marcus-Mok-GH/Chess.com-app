import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OnboardingModal from './OnboardingModal';
import { isOnboardingActive, setOnboardingActive } from '../utils/onboardingBus';

const mockUseUser = vi.fn();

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

describe('OnboardingModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockUseUser.mockReturnValue({
      user: { username: 'tester', needsUsername: false },
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setOnboardingActive(false);
  });

  it('shows the first step for a signed-in user who has not seen it', () => {
    renderModal();

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Welcome to PlayChess')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeTruthy();
  });

  it('stays hidden while the session is loading', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: true });
    renderModal();

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays hidden for anonymous visitors', () => {
    mockUseUser.mockReturnValue({ user: null, isLoading: false });
    renderModal();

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

  it('advances through the steps and finishes on the last one', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Play your way')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Train and improve')).toBeTruthy();
    expect(screen.getByRole('button', { name: /let's play/i })).toBeTruthy();
  });

  it('goes back a step', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByText('Welcome to PlayChess')).toBeTruthy();
  });

  it('marks the tour as seen when skipped and stays hidden afterwards', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem('playchess:onboarding-v1')).toBe('1');

    // A fresh mount in the same browser never shows it again.
    renderModal();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('marks the tour as seen when completed', () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: /let's play/i }));

    expect(window.localStorage.getItem('playchess:onboarding-v1')).toBe('1');
    expect(screen.queryByRole('dialog')).toBeNull();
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
});
