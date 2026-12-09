import { useEffect, useState } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function initialReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(QUERY).matches;
}

/**
 * Track the user's reduced-motion preference.
 *
 * Most motion in the app is CSS and the global rule in `index.css` already
 * collapses it. The chessboard animates in JavaScript (react-chessboard
 * waits out its animation before committing the new position), so it needs
 * the preference in React state to turn its animation off entirely.
 *
 * @returns {boolean} True when the user asked for reduced motion.
 */
export default function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(initialReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const media = window.matchMedia(QUERY);
    const onChange = () => setReduced(media.matches);
    onChange();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    // Safari < 14 only has the deprecated listener API.
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, []);

  return reduced;
}
