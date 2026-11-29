import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUser } from '../contexts/UserContext';
import { useT } from '../i18n/I18nContext';
import { setOnboardingActive, subscribeOnboardingTour } from '../utils/onboardingBus';
import './OnboardingModal.css';

const STORAGE_KEY = 'playchess:onboarding-v1';

const FOCUSABLE_SELECTOR =
  'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Routes where an onboarding tour makes no sense (auth and legal pages). */
function isPublicPath(pathname) {
  return /^\/(login|signup|verify-email|terms|privacy)(\/|$)/.test(pathname || '');
}

function readSeenFlag() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSeenFlag() {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Private mode may block storage; the tour then shows every visit,
    // which is annoying but never blocking — every step is skippable.
  }
}

/**
 * The chalk-style display font is only needed while the tour is on screen,
 * so it is fetched the first time the modal becomes visible instead of
 * adding a render-blocking stylesheet for everyone. Missing font → Nunito.
 */
let chalkFontRequested = false;
function ensureChalkFont() {
  if (chalkFontRequested || typeof document === 'undefined') return;
  chalkFontRequested = true;
  if (document.querySelector('link[data-onboarding-font]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&display=swap';
  link.setAttribute('data-onboarding-font', 'onboarding');
  document.head.appendChild(link);
}

// Hand-drawn step illustrations. Every stroke path carries pathLength="100"
// so a single dash animation "draws" it, whatever its real length.
function BoardDoodle() {
  return (
    <svg className="onboarding-doodle" viewBox="0 0 120 120" aria-hidden="true">
      {/* Chessboard, slightly wonky */}
      <path pathLength="100" className="chalk chalk-1"
        d="M24 28 Q20 28 20 32 L20 92 Q20 96 24 96 L92 96 Q96 96 96 92 L96 32 Q96 28 92 28 Z" />
      <path pathLength="100" className="chalk chalk-2 chalk-fill" d="M34 40 L56 40 L56 62 L34 62 Z" />
      <path pathLength="100" className="chalk chalk-3 chalk-fill" d="M60 62 L82 62 L82 84 L60 84 Z" />
      {/* A pawn standing in front of the board */}
      <circle pathLength="100" className="chalk chalk-4" cx="32" cy="78" r="8" />
      <path pathLength="100" className="chalk chalk-5" d="M24 96 Q25 88 32 84 Q39 88 40 96" />
      <path pathLength="100" className="chalk chalk-6" d="M18 99 L46 99" />
      {/* Chalk sparkles */}
      <path pathLength="100" className="chalk pop-1" d="M102 32 L106 36 L102 40 L98 36 Z" />
      <path pathLength="100" className="chalk pop-2" d="M108 50 L110 52 L108 54 L106 52 Z" />
    </svg>
  );
}

function SwordsDoodle() {
  return (
    <svg className="onboarding-doodle" viewBox="0 0 120 120" aria-hidden="true">
      {/* Two crossed blades with crossguards and pommels */}
      <path pathLength="100" className="chalk chalk-1" d="M30 90 L88 32" />
      <path pathLength="100" className="chalk chalk-2" d="M30 32 L88 90" />
      <path pathLength="100" className="chalk chalk-3" d="M33 73 L47 87" />
      <path pathLength="100" className="chalk chalk-4" d="M33 49 L47 35" />
      <circle pathLength="100" className="chalk chalk-5" cx="30" cy="90" r="4" />
      <circle pathLength="100" className="chalk chalk-6" cx="30" cy="32" r="4" />
      <path pathLength="100" className="chalk pop-1" d="M100 76 L104 80 L100 84 L96 80 Z" />
    </svg>
  );
}

function TrophyDoodle() {
  return (
    <svg className="onboarding-doodle" viewBox="0 0 120 120" aria-hidden="true">
      {/* Trophy with handles, and a rating arrow climbing beside it */}
      <path pathLength="100" className="chalk chalk-1" d="M42 34 L78 34" />
      <path pathLength="100" className="chalk chalk-2" d="M42 34 L42 54 Q42 66 60 66 Q78 66 78 54 L78 34" />
      <path pathLength="100" className="chalk chalk-3" d="M42 40 Q30 40 32 50 Q34 58 42 56" />
      <path pathLength="100" className="chalk chalk-4" d="M78 40 Q90 40 88 50 Q86 58 78 56" />
      <path pathLength="100" className="chalk chalk-5" d="M60 66 L60 82" />
      <path pathLength="100" className="chalk chalk-6" d="M44 88 L76 88" />
      <path pathLength="100" className="chalk pop-1" d="M92 96 L108 78" />
      <path pathLength="100" className="chalk pop-2" d="M108 78 L100 80 M108 78 L106 86" />
    </svg>
  );
}

/** A pawn peeking over the modal's top edge; the container clips its base. */
function PeekPawn() {
  return (
    <div className="onboarding-mascot" aria-hidden="true">
      <svg viewBox="0 0 80 72">
        <circle pathLength="100" className="chalk" cx="40" cy="22" r="13" />
        <path pathLength="100" className="chalk" d="M24 66 Q25 46 40 36 Q55 46 56 66" />
        <path pathLength="100" className="chalk" d="M20 69 L60 69" />
        <circle className="mascot-eye" cx="34" cy="21" r="2.6" />
        <circle className="mascot-eye" cx="46" cy="21" r="2.6" />
        <path pathLength="100" className="chalk" d="M35 28 Q40 32 45 28" />
      </svg>
    </div>
  );
}

const STEPS = [
  {
    title: 'Welcome to PlayChess',
    body: 'Play bots or real opponents, train with puzzles, and track your rating — all in one place. This quick tour shows you around.',
    chips: ['Bots', 'Online play', 'Puzzles'],
    Doodle: BoardDoodle,
  },
  {
    title: 'Play your way',
    body: 'Challenge Stockfish-powered bots at any strength, or queue up for a ranked online game in the time control you choose.',
    chips: ['Any strength', 'Ranked matches', 'You pick the clock'],
    Doodle: SwordsDoodle,
  },
  {
    title: 'Train and improve',
    body: 'Sharpen tactics with daily puzzles, explore openings, review your games, and meet the community in clubs and the leaderboard.',
    chips: ['Daily puzzles', 'Openings', 'Game review', 'Clubs'],
    Doodle: TrophyDoodle,
  },
];

export default function OnboardingModal() {
  const t = useT();
  const { user, isLoading } = useUser();
  const location = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  // When storage is blocked the seen flag cannot persist; this marker keeps
  // the tour dismissed for this component's lifetime so route changes
  // mid-session cannot resurrect it. A fresh page visit shows it again.
  const dismissedForLifetime = useRef(false);
  // An admin replay asked for the tour directly; it overrides the seen flag
  // until dismissed, so a later session refresh cannot hide it mid-tour.
  const replayRequested = useRef(false);
  const dialogRef = useRef(null);

  useEffect(() => {
    // Decide after mount so server rendering and the first client render
    // agree (both render nothing), and localStorage is only touched client-side.
    if (isLoading) return undefined;
    if (!user || user.needsUsername || isPublicPath(location.pathname)) {
      setVisible(false);
      return undefined;
    }
    setVisible(replayRequested.current || (!dismissedForLifetime.current && !readSeenFlag()));
    return undefined;
  }, [user, isLoading, location.pathname]);

  // On-demand opens (the Admin page's replay button) apply the same rules as
  // the natural first showing, but ignore the seen flag.
  useEffect(
    () =>
      subscribeOnboardingTour(() => {
        if (isLoading || !user || user.needsUsername || isPublicPath(location.pathname)) return;
        replayRequested.current = true;
        setStep(0);
        setVisible(true);
      }),
    [user, isLoading, location.pathname],
  );

  // Tell the rest of the app (the coach gate) to hold its own first-run
  // prompts until the tour is dismissed.
  useEffect(() => {
    setOnboardingActive(visible);
    if (visible) ensureChalkFont();
    return () => setOnboardingActive(false);
  }, [visible]);

  // Modal focus management: focus the dialog itself when it opens (screen
  // readers announce its name without arming an action button), and hand
  // focus back to the invoking element when it closes. preventScroll keeps a
  // card taller than the viewport top-aligned, so Skip stays in view.
  useEffect(() => {
    if (!visible) return undefined;
    const previouslyFocused = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      previouslyFocused?.focus?.();
    };
  }, [visible]);

  if (!visible) return null;

  const finish = (target) => {
    // Set the in-memory markers before navigating so the destination route
    // change cannot re-open the tour while the storage write is failing.
    replayRequested.current = false;
    dismissedForLifetime.current = true;
    writeSeenFlag();
    setVisible(false);
    if (target) navigate(target);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      return;
    }
    if (event.key !== 'Tab') return;

    const dialog = dialogRef.current;
    const focusables = dialog ? [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)] : [];
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    // Keep Tab cycling inside the dialog: wrap at the edges and pull focus
    // back in if it somehow sits outside the dialog.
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

  const current = STEPS[step];
  const { Doodle } = current;
  const isLast = step === STEPS.length - 1;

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

        <PeekPawn />

        <p key={`eyebrow-${step}`} className="onboarding-eyebrow">
          {t('Step {n} of 3', { n: step + 1 })}
        </p>

        <div key={`doodle-${step}`} className="onboarding-doodle-wrap">
          <Doodle />
        </div>

        <h2 key={`title-${step}`} className="onboarding-title">{t(current.title)}</h2>

        <svg key={`underline-${step}`} className="onboarding-underline" viewBox="0 0 160 12" aria-hidden="true">
          <path pathLength="100" className="chalk"
            d="M4 7 Q12 2 20 7 T36 7 T52 7 T68 7 T84 7 T100 7 T116 7 T132 7 T148 7" />
        </svg>

        <p key={`body-${step}`} className="onboarding-body">{t(current.body)}</p>

        <div key={`chips-${step}`} className="onboarding-chips">
          {current.chips.map((chip) => (
            <span key={chip} className="onboarding-chip">{t(chip)}</span>
          ))}
        </div>

        <svg className="onboarding-progress" viewBox="0 0 140 26" aria-hidden="true">
          {[0, 1].map((i) => (
            <path
              key={`line-${i}`}
              className={`onboarding-progress-line${i < step ? ' done' : ''}`}
              d={i === 0 ? 'M24 13 L60 13' : 'M80 13 L116 13'}
            />
          ))}
          {STEPS.map((s, i) => (
            <circle
              key={s.title}
              className={`onboarding-progress-node${i < step ? ' done' : ''}${i === step ? ' current' : ''}`}
              cx={14 + i * 56}
              cy="13"
              r="7"
            />
          ))}
        </svg>

        <div className="onboarding-actions">
          {step > 0 ? (
            <button type="button" className="onboarding-btn onboarding-btn--ghost" onClick={() => setStep(step - 1)}>
              {t('Back')}
            </button>
          ) : null}
          {isLast ? (
            <button type="button" className="onboarding-btn onboarding-btn--primary onboarding-btn--cta" onClick={() => finish('/play')}>
              {t("Got it — let's play")}
            </button>
          ) : (
            <button type="button" className="onboarding-btn onboarding-btn--primary" onClick={() => setStep(step + 1)}>
              {t('Next')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
