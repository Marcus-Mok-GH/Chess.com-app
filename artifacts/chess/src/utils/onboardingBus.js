/**
 * Tiny synchronous signal shared between the first-run onboarding tour and
 * anything that should wait for it (currently the Pollinations coach gate).
 *
 * A module-level flag rather than window events because both sides mount in
 * the same commit: the gate must be able to read the current state directly
 * (it would otherwise miss an event fired before its listener attached).
 */

let active = false;
const listeners = new Set();

export function setOnboardingActive(value) {
  const next = Boolean(value);
  if (next === active) return;
  active = next;
  for (const listener of listeners) listener(active);
}

export function isOnboardingActive() {
  return active;
}

export function subscribeOnboarding(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
