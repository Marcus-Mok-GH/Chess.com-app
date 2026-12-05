import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LobbyUI from './LobbyUI';

const baseProps = {
  isLoggedIn: true,
  user: { username: 'tester', elo: 1200 },
  playerElo: 1200,
  error: '',
  handleSelectMode: vi.fn(),
  navigate: vi.fn(),
  timeControl: 'unlimited',
  onSelectTimeControl: vi.fn(),
};

function variantSelect() {
  return screen.getByRole('combobox', { name: /variant/i });
}

describe('LobbyUI rules variant', () => {
  it('offers ordinary chess and chess960, defaulting to ordinary chess', () => {
    render(<LobbyUI {...baseProps} />);

    const options = Array.from(variantSelect().options).map((option) => option.value);
    expect(options).toEqual(['standard', 'chess960']);
    expect(variantSelect().value).toBe('standard');
  });

  it('reports a new selection', () => {
    const onSelectVariant = vi.fn();
    render(<LobbyUI {...baseProps} onSelectVariant={onSelectVariant} />);

    fireEvent.change(variantSelect(), { target: { value: 'chess960' } });

    expect(onSelectVariant).toHaveBeenCalledWith('chess960');
  });

  it('explains the castling rule only for chess960', () => {
    const { rerender } = render(<LobbyUI {...baseProps} variant="chess960" />);
    expect(screen.getByText(/shuffled position/i)).toBeTruthy();

    rerender(<LobbyUI {...baseProps} variant="standard" />);
    expect(screen.queryByText(/shuffled position/i)).toBeNull();
  });
});
