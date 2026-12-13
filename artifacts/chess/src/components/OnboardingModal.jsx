import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUser } from '../contexts/UserContext';
import { useT } from '../i18n/I18nContext';
import { setOnboardingActive, subscribeOnboardingTour } from '../utils/onboardingBus';
import './OnboardingModal.css';

const STORAGE_KEY = 'playchess:onboarding-v1';

const FOCUSABLE_SELECTOR =
  'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Routes where the tour would get in the way: the auth and legal pages, the
 * landing hero (it has its own first-move invitation), and anything showing a
 * live board — a dialog over a running game is never welcome.
 */
function isBlockedPath(pathname, search = '') {
  const path = pathname || '';
  if (/^\/(login|signup|verify-email|terms|privacy)(\/|$)/.test(path)) return true;
  if (path === '/') return true;
  if (/^\/game(\/|$)/.test(path)) return true;
  if (/^\/online\/.+/.test(path)) return true;
  if (/^\/review(\/|$)/.test(path)) return true;
  // A visitor's first landing-board move opens Play with a game already
  // starting; a welcome dialog on top of that would break the flow.
  if (/[?&]quick=1(&|$)/.test(search || '')) return true;
  return false;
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

function CoachDoodle() {
  return (
    <svg className="onboarding-doodle" viewBox="0 0 120 120" aria-hidden="true">
      {/* Speech bubble with a lightbulb inside it */}
      <path pathLength="100" className="chalk chalk-1"
        d="M22 34 Q20 24 30 24 L90 24 Q100 24 100 34 L100 64 Q100 74 90 74 L58 74 L44 88 L46 74 L30 74 Q20 74 22 64 Z" />
      <path pathLength="100" className="chalk chalk-2"
        d="M53 44 Q53 36 60 36 Q67 36 67 44 Q67 48 63 51 L63 55 L57 55 L57 51 Q53 48 53 44 Z" />
      <path pathLength="100" className="chalk chalk-3" d="M57 60 L63 60" />
      <path pathLength="100" className="chalk chalk-4" d="M60 18 L60 12 M44 20 L40 15 M76 20 L80 15" />
      <path pathLength="100" className="chalk chalk-5" d="M18 92 L44 92" />
      <path pathLength="100" className="chalk pop-1" d="M102 88 L106 92 L102 96 L98 92 Z" />
    </svg>
  );
}

function CommunityDoodle() {
  return (
    <svg className="onboarding-doodle" viewBox="0 0 120 120" aria-hidden="true">
      {/* A little podium, a flag on the winner's step, and two neighbours */}
      <path pathLength="100" className="chalk chalk-1" d="M26 94 L94 94" />
      <path pathLength="100" className="chalk chalk-2" d="M34 94 L34 72 L50 72 L50 94" />
      <path pathLength="100" className="chalk chalk-3" d="M52 94 L52 56 L72 56 L72 94" />
      <path pathLength="100" className="chalk chalk-4" d="M74 94 L74 78 L90 78 L90 94" />
      <path pathLength="100" className="chalk chalk-5" d="M62 56 L62 36 L78 40 L62 46" />
      <circle pathLength="100" className="chalk chalk-6" cx="42" cy="62" r="5" />
      <path pathLength="100" className="chalk pop-1" d="M104 74 L108 78 L104 82 L100 78 Z" />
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
    body: 'Real chess in your browser: bots at any strength, ranked online games, puzzles, and a coach that explains why a move works. This quick tour shows you around.',
    chips: ['Bots', 'Online play', 'Puzzles'],
    Doodle: BoardDoodle,
  },
  {
    title: 'Play your way',
    body: 'Challenge a Stockfish-powered bot at the strength you like, or queue for a ranked game in your time control. Chess960 is there when you want a brand-new start.',
    chips: ['Any strength', 'Ranked matches', 'Chess960'],
    Doodle: SwordsDoodle,
  },
  {
    title: 'Train and improve',
    body: 'Solve daily puzzles, study openings, and review any game move by move to see the moment it turned. Free play gets three puzzles a day; subscribers get no limits.',
    chips: ['Daily puzzles', 'Openings', 'Game review'],
    Doodle: TrophyDoodle,
  },
  {
    title: 'Meet your coach',
    body: 'Connect a Pollinations AI account and the coach talks through the position with you: the idea behind a move, the plan, and how to punish a mistake.',
    chips: ['Explains moves', 'Plan ideas', 'Your own account'],
    Doodle: CoachDoodle,
  },
  {
    title: 'Join the community',
    body: 'Clubs, friends and the leaderboard are one tap away. Sign in whenever you want your rating, streaks and game history kept.',
    chips: ['Clubs', 'Friends', 'Leaderboard'],
    Doodle: CommunityDoodle,
  },
];

// Progress dots are drawn on a fixed 44px rhythm; the SVG grows with the
// number of steps so the component never needs a second layout rule.
const PROGRESS_SPACING = 44;
const PROGRESS_PADDING = 14;
const PROGRESS_WIDTH = PROGRESS_PADDING * 2 + PROGRESS_SPACING * (STEPS.length - 1);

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
    if (user?.needsUsername || isBlockedPath(location.pathname, location.search)) {
      setVisible(false);
      return undefined;
    }
    setVisible(replayRequested.current || (!dismissedForLifetime.current && !readSeenFlag()));
    return undefined;
  }, [user, isLoading, location.pathname, location.search]);

  // On-demand opens (the Admin page and the Settings row) apply the same rules
  // as the natural first showing, but ignore the seen flag.
  useEffect(
    () =>
      subscribeOnboardingTour(() => {
        if (isLoading || user?.needsUsername || isBlockedPath(location.pathname, location.search)) return;
        replayRequested.current = true;
        setStep(0);
        setVisible(true);
      }),
    [user, isLoading, location.pathname, location.search],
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
    if (target && location.pathname !== target) navigate(target);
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
  const isGuest = !user;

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
          {t('Step {n} of {total}', { n: step + 1, total: STEPS.length })}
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

        <svg
          className="onboarding-progress"
          viewBox={`0 0 ${PROGRESS_WIDTH} 26`}
          style={{ width: `${PROGRESS_WIDTH}px` }}
          aria-hidden="true"
        >
          {STEPS.slice(0, -1).map((s, i) => {
            const x = PROGRESS_PADDING + i * PROGRESS_SPACING;
            return (
              <path
                key={`line-${s.title}`}
                className={`onboarding-progress-line${i < step ? ' done' : ''}`}
                d={`M${x + 9} 13 L${x + PROGRESS_SPACING - 9} 13`}
              />
            );
          })}
          {STEPS.map((s, i) => (
            <circle
              key={s.title}
              className={`onboarding-progress-node${i < step ? ' done' : ''}${i === step ? ' current' : ''}`}
              cx={PROGRESS_PADDING + i * PROGRESS_SPACING}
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

        {isGuest ? (
          <p className="onboarding-guest-note">
            {t('You are playing as a guest. Sign in any time to keep your rating and streaks.')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
