import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUser } from '../contexts/UserContext';
import { useT } from '../i18n/I18nContext';
import ChessBoard from './ChessBoard';
import { setOnboardingActive, subscribeOnboardingTour } from '../utils/onboardingBus';
import './OnboardingModal.css';

const STORAGE_KEY = 'playchess:onboarding-v2';
const PREFERENCES_KEY = 'playchess:onboarding-preferences-v1';
const FOCUSABLE_SELECTOR =
  'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const DEFAULT_PREFERENCES = { goal: 'bot', experience: 'beginner' };

const GOALS = [
  { id: 'bot', label: 'Bots', icon: '♟' },
  { id: 'online', label: 'Online', icon: '↗' },
  { id: 'puzzles', label: 'Puzzles', icon: '◇' },
];

const EXPERIENCES = [
  { id: 'beginner', label: 'Beginner', botId: 'pip', botName: 'Pip' },
  { id: 'intermediate', label: 'Intermediate', botId: 'elena', botName: 'Elena' },
  { id: 'advanced', label: 'Advanced', botId: 'viktor', botName: 'Viktor' },
];

const PIECE_NAMES = {
  w: { p: 'White pawn', n: 'White knight', b: 'White bishop', r: 'White rook', q: 'White queen', k: 'White king' },
  b: { p: 'Black pawn', n: 'Black knight', b: 'Black bishop', r: 'Black rook', q: 'Black queen', k: 'Black king' },
};

function isBlockedPath(pathname, search = '') {
  const path = pathname || '';
  if (/^\/(login|signup|verify-email|terms|privacy)(\/|$)/.test(path)) return true;
  if (path === '/') return true;
  if (/^\/game(\/|$)/.test(path)) return true;
  if (/^\/online\/.+/.test(path)) return true;
  if (/^\/review(\/|$)/.test(path)) return true;
  // The landing-page quick start is already launching a game; don't cover it.
  if (/[?&]quick=1(&|$)/.test(search || '')) return true;
  return false;
}

function readSeenFlag() {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSeenFlag() {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // A memory marker still prevents the tour reappearing during this visit.
  }
}

function readPreferences() {
  try {
    if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
    const saved = JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) || 'null');
    return {
      goal: GOALS.some((goal) => goal.id === saved?.goal) ? saved.goal : DEFAULT_PREFERENCES.goal,
      experience: EXPERIENCES.some((level) => level.id === saved?.experience)
        ? saved.experience
        : DEFAULT_PREFERENCES.experience,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function writePreferences(preferences) {
  try {
    window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
  } catch {
    // Preferences are a convenience only; the chosen destination still works.
  }
}

function getDestination(preferences) {
  if (preferences.goal === 'online') return '/online';
  if (preferences.goal === 'puzzles') return '/puzzles';
  const level = EXPERIENCES.find((option) => option.id === preferences.experience) || EXPERIENCES[0];
  return `/play?quick=1&bot=${level.botId}`;
}

function getSelectedLevel(preferences) {
  return EXPERIENCES.find((option) => option.id === preferences.experience) || EXPERIENCES[0];
}

export default function OnboardingModal() {
  const t = useT();
  const { user, isLoading } = useUser();
  const location = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [preferences, setPreferences] = useState(readPreferences);
  const [visible, setVisible] = useState(false);
  const [boardFen, setBoardFen] = useState(null);
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [legalTargets, setLegalTargets] = useState([]);
  const [lastMove, setLastMove] = useState([]);
  const [moveComplete, setMoveComplete] = useState(false);
  const [moveMessage, setMoveMessage] = useState('Choose a white piece to see its legal moves.');
  const dismissedForLifetime = useRef(false);
  const replayRequested = useRef(false);
  const dialogRef = useRef(null);
  const chessRef = useRef(null);

  useEffect(() => {
    if (isLoading) return undefined;
    if (user?.needsUsername || isBlockedPath(location.pathname, location.search)) {
      setVisible(false);
      return undefined;
    }
    setVisible(replayRequested.current || (!dismissedForLifetime.current && !readSeenFlag()));
    return undefined;
  }, [user, isLoading, location.pathname, location.search]);

  useEffect(
    () =>
      subscribeOnboardingTour(() => {
        if (isLoading || user?.needsUsername || isBlockedPath(location.pathname, location.search)) return;
        replayRequested.current = true;
        setPreferences(readPreferences());
        setStep(0);
        setVisible(true);
      }),
    [user, isLoading, location.pathname, location.search],
  );

  useEffect(() => {
    setOnboardingActive(visible);
    return () => setOnboardingActive(false);
  }, [visible]);

  useEffect(() => {
    if (!visible) return undefined;
    const previouslyFocused = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return () => previouslyFocused?.focus?.();
  }, [visible]);

  useEffect(() => {
    if (step !== 1) return;
    const game = new Chess();
    chessRef.current = game;
    setBoardFen(game.fen());
    setSelectedSquare(null);
    setLegalTargets([]);
    setLastMove([]);
    setMoveComplete(false);
    setMoveMessage('Choose a white piece to see its legal moves.');
  }, [step]);

  if (!visible) return null;

  const finish = (target) => {
    replayRequested.current = false;
    dismissedForLifetime.current = true;
    writeSeenFlag();
    setVisible(false);
    if (target && location.pathname + location.search !== target) navigate(target);
  };

  const completeOnboarding = () => {
    writePreferences(preferences);
    finish(getDestination(preferences));
  };

  const handleSquareClick = (square) => {
    if (moveComplete || !chessRef.current) return;
    const game = chessRef.current;

    if (selectedSquare) {
      const move = game.moves({ square: selectedSquare, verbose: true }).find((candidate) => candidate.to === square);
      if (move) {
        game.move({ from: selectedSquare, to: square, promotion: 'q' });
        setBoardFen(game.fen());
        setLastMove([selectedSquare, square]);
        setSelectedSquare(null);
        setLegalTargets([]);
        setMoveComplete(true);
        setMoveMessage('Nice move! You’ve made your first legal move.');
        return;
      }
    }

    const piece = game.get(square);
    if (piece?.color === 'w') {
      const moves = game.moves({ square, verbose: true });
      if (moves.length) {
        setSelectedSquare(square);
        setLegalTargets(moves.map((move) => move.to));
        setMoveMessage('Select a white piece to move.');
        return;
      }
    }

    setSelectedSquare(null);
    setLegalTargets([]);
    setMoveMessage('Choose a white piece to see its legal moves.');
  };

  const resetTutorial = () => {
    const game = new Chess();
    chessRef.current = game;
    setBoardFen(game.fen());
    setSelectedSquare(null);
    setLegalTargets([]);
    setLastMove([]);
    setMoveComplete(false);
    setMoveMessage('Choose a white piece to see its legal moves.');
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      return;
    }
    if (event.key !== 'Tab') return;

    const dialog = dialogRef.current;
    const focusables = dialog
      ? [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)].filter((element) => !element.disabled)
      : [];
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (!dialog.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    const atStart = active === dialog || active === first;
    const atEnd = active === dialog || active === last;
    if (event.shiftKey && atStart) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && atEnd) {
      event.preventDefault();
      first.focus();
    }
  };

  const level = getSelectedLevel(preferences);
  const isLastStep = step === 2;
  const primaryLabel = preferences.goal === 'online'
    ? t('Find an online game')
    : preferences.goal === 'puzzles'
      ? user ? t('Open puzzles') : t('Sign in to open puzzles')
      : t('Start with {bot}', { bot: level.botName });
  return (
    <div className="onboarding-overlay">
      <div
        ref={dialogRef}
        className="onboarding-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Welcome to PlayChess')}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <button type="button" className="onboarding-skip" onClick={() => finish()}>
          {t('Skip')}
        </button>

        <div className="onboarding-header">
          <span className="onboarding-brand-mark" aria-hidden="true">♟</span>
          <p className="onboarding-eyebrow">{t('Step {n} of {total}', { n: step + 1, total: 3 })}</p>
          <div className="onboarding-progress" role="progressbar" aria-label={t('Onboarding progress')} aria-valuemin="1" aria-valuemax="3" aria-valuenow={step + 1}>
            {[0, 1, 2].map((item) => <span key={item} className={`onboarding-progress-segment${item <= step ? ' is-active' : ''}`} />)}
          </div>
        </div>

        {step === 0 ? (
          <section className="onboarding-stage" aria-labelledby="onboarding-title">
            <h2 id="onboarding-title" className="onboarding-title">{t('Set up your first session')}</h2>
            <p className="onboarding-body">{t('Choose how to start and your chess experience.')}</p>

            <fieldset className="onboarding-fieldset">
              <legend>{t('What would you like to do first?')}</legend>
              <div className="onboarding-choice-grid onboarding-choice-grid--goals">
                {GOALS.map((goal) => (
                  <button
                    key={goal.id}
                    type="button"
                    className={`onboarding-choice-card${preferences.goal === goal.id ? ' is-selected' : ''}`}
                    aria-pressed={preferences.goal === goal.id}
                    onClick={() => setPreferences((current) => ({ ...current, goal: goal.id }))}
                  >
                    <span className="onboarding-choice-icon" aria-hidden="true">{goal.icon}</span>
                    <span className="onboarding-choice-title">{t(goal.label)}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="onboarding-fieldset onboarding-fieldset--level">
              <legend>{t('How comfortable are you with chess?')}</legend>
              <div className="onboarding-choice-grid onboarding-choice-grid--levels">
                {EXPERIENCES.map((experience) => (
                  <button
                    key={experience.id}
                    type="button"
                    className={`onboarding-level-choice${preferences.experience === experience.id ? ' is-selected' : ''}`}
                    aria-pressed={preferences.experience === experience.id}
                    onClick={() => setPreferences((current) => ({ ...current, experience: experience.id }))}
                  >
                    <span>{t(experience.label)}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <p className="onboarding-local-note">{t('Your picks stay on this device.')}</p>
          </section>
        ) : null}

        {step === 1 ? (
          <section className="onboarding-stage onboarding-stage--tutorial" aria-labelledby="onboarding-title">
            <h2 id="onboarding-title" className="onboarding-title">{t('Make your first move')}</h2>
            <p className="onboarding-body">{t('Select a white piece and a highlighted legal square. Try e2 to e4.')}</p>
            <div className="onboarding-board-frame">
              <div className="onboarding-board" role="group" aria-label={t('Interactive chessboard')}>
                <ChessBoard
                  position={boardFen || undefined}
                  onSquareClick={handleSquareClick}
                  canDragPiece={() => false}
                  showAnimations={false}
                  enableDrawing={false}
                  squareRenderer={({ piece, square, children }) => {
                    const color = piece?.pieceType?.[0]?.toLowerCase();
                    const type = piece?.pieceType?.[1]?.toLowerCase();
                    const pieceName = PIECE_NAMES[color]?.[type];
                    const isSelected = selectedSquare === square;
                    const isTarget = legalTargets.includes(square);
                    const isLastMoveSquare = lastMove.includes(square);
                    const className = [
                      'onboarding-square',
                      piece ? 'has-piece' : '',
                      isSelected ? 'is-selected' : '',
                      isTarget ? 'is-target' : '',
                      isLastMoveSquare ? 'is-last-move' : '',
                    ].filter(Boolean).join(' ');

                    return (
                      <div
                        className={className}
                        role="button"
                        tabIndex={moveComplete ? -1 : 0}
                        aria-label={[
                          t('Square {square}', { square }),
                          t(pieceName || 'Empty square'),
                          ...(isSelected ? [t('Selected')] : []),
                          ...(isTarget ? [t('Legal destination')] : []),
                        ].join(', ')}
                        aria-pressed={isSelected}
                        aria-disabled={moveComplete || undefined}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return;
                          event.preventDefault();
                          event.stopPropagation();
                          handleSquareClick(square);
                        }}
                        style={{ width: '100%', height: '100%' }}
                      >
                        {children}
                      </div>
                    );
                  }}
                />
              </div>
            </div>
            <p className={`onboarding-move-message${moveComplete ? ' is-success' : ''}`} role="status" aria-live="polite">{t(moveMessage)}</p>
            {moveComplete ? (
              <button type="button" className="onboarding-reset-link" onClick={resetTutorial}>{t('Try another move')}</button>
            ) : null}
          </section>
        ) : null}

        {isLastStep ? (
          <section className="onboarding-stage onboarding-stage--ready" aria-labelledby="onboarding-title">
            <div className="onboarding-ready-icon" aria-hidden="true">✓</div>
            <h2 id="onboarding-title" className="onboarding-title">{t('You’re ready to play')}</h2>
            <p className="onboarding-body">{t('Your first stop')}: <strong>{t(GOALS.find((goal) => goal.id === preferences.goal)?.label || 'Bots')}</strong></p>
            <div className="onboarding-recommendation">
              <span className="onboarding-recommendation-label">{t('Starting level')}</span>
              <strong>{t(level.label)}</strong>
              {preferences.goal === 'bot' ? (
                <p>{t('For your first bot game, we’ll start with {bot}. You can change opponents any time.', { bot: level.botName })}</p>
              ) : preferences.goal === 'puzzles' && !user ? (
                <p>{t('Puzzles need a free account. You’ll return here after sign-in.')}</p>
              ) : (
                <p>{t('Your level is only a starting point—you can change it later.')}</p>
              )}
            </div>
            <p className="onboarding-local-note">{t('Your picks stay on this device.')}</p>
          </section>
        ) : null}

        <div className="onboarding-actions">
          {step > 0 ? (
            <button type="button" className="onboarding-btn onboarding-btn--ghost" onClick={() => setStep(step - 1)}>
              {t('Back')}
            </button>
          ) : null}
          {isLastStep ? (
            <button type="button" className="onboarding-btn onboarding-btn--primary" onClick={completeOnboarding}>
              {primaryLabel}
            </button>
          ) : (
            <button
              type="button"
              className="onboarding-btn onboarding-btn--primary"
              disabled={step === 1 && !moveComplete}
              onClick={() => setStep(step + 1)}
            >
              {t('Next')}
            </button>
          )}
        </div>

        {!user ? (
          <p className="onboarding-guest-note">
            {t('You are playing as a guest. Sign in any time to keep your rating and streaks.')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
