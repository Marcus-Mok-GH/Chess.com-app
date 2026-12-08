import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n/I18nContext';

/**
 * Resolve a finished bot game's outcome for the end-of-game hub.
 *
 * A resignation is always a loss for the player; otherwise the position decides
 * it: checkmate wins or loses depending on whose turn is stuck, and any drawn
 * ending (stalemate, insufficient material, repetition, fifty moves) is a draw.
 *
 * @returns {'won'|'lost'|'drawn'|null}
 */
export function botGameOutcome(game, playerColor, hasResigned) {
  if (hasResigned) return 'lost';
  if (!game) return null;
  if (game.isCheckmate?.()) return game.turn() === playerColor ? 'lost' : 'won';
  if (game.isDraw?.() || game.isStalemate?.() || game.isInsufficientMaterial?.()) {
    return 'drawn';
  }
  return null;
}

/**
 * Resolve a finished online game's outcome. The server reports the winner
 * ('white', 'black' or 'draw'), so timeouts and abandoned games reach the hub
 * the same way checkmates and resignations do.
 *
 * @returns {'won'|'lost'|'drawn'|null}
 */
export function onlineGameOutcome(gameStatus, winner, playerColor) {
  if (gameStatus !== 'ended') return null;
  if (winner === 'draw') return 'drawn';
  if (winner !== 'white' && winner !== 'black') return null;
  return winner === playerColor ? 'won' : 'lost';
}

/**
 * End-of-game hub: the result plus what to do next. Rematch, change opponent,
 * review the game (signed-in players) or create an account (guests) turn the
 * highest-intent moment in the app into another game instead of a dead end.
 */
export default function GameResultDialog({
  gameId,
  outcome,
  onRematch,
  rematchLabel,
  onChangeOpponent,
  reviewUrl,
  showSignupNudge = false,
}) {
  const t = useT();
  const [dismissedKey, setDismissedKey] = useState(null);
  const [wasActive, setWasActive] = useState(false);
  const key = `${gameId}:${outcome}`;

  const dismiss = () => setDismissedKey(key);

  useEffect(() => {
    if (!outcome) setWasActive(true);
  }, [outcome, gameId]);

  useEffect(() => {
    if (!outcome || dismissedKey === key) return;
    const onEscape = (event) => {
      if (event.key === 'Escape') setDismissedKey(key);
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [key, outcome, dismissedKey]);

  if (!outcome || !wasActive || dismissedKey === key) return null;

  const headline =
    outcome === 'won' ? `${t('You won')}!` : outcome === 'drawn' ? t('Draw') : t('You lost');
  const symbol = outcome === 'won' ? '♕' : outcome === 'drawn' ? '½' : '♟';

  return (
    <div className="game-result-backdrop">
      <div className="game-result-dialog" role="dialog" aria-modal="true" aria-labelledby="game-result-heading">
        <div className={`game-result-symbol ${outcome}`} aria-hidden="true">{symbol}</div>
        <h2 id="game-result-heading">{headline}</h2>
        <div className="game-result-actions">
          {onRematch && (
            <button type="button" onClick={onRematch}>{t(rematchLabel || 'Rematch')}</button>
          )}
          {onChangeOpponent && (
            <button type="button" className="game-result-secondary" onClick={onChangeOpponent}>
              {t('Change opponent')}
            </button>
          )}
          {reviewUrl && (
            <Link className="game-result-secondary" to={reviewUrl}>
              {t('Review this game')}
            </Link>
          )}
          <button type="button" className="game-result-secondary" onClick={dismiss}>
            {t('Close')}
          </button>
        </div>
        {showSignupNudge && (
          <p className="game-result-nudge">
            {t('Create a free account to save your games and review them later.')}{' '}
            <Link to="/login?mode=signup">{t('Create a free account')}</Link>
          </p>
        )}
      </div>
    </div>
  );
}
