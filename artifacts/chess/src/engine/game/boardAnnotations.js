// Chess.com-style board drawing. The board library already handles arrows
// (right-drag, Shift = green, Ctrl = red, redraw to erase, cleared by a
// left-click or a new position); this module adds what it lacks: the circle
// a single right-click draws, and the Alt = blue variant for both.

export const ARROW_COLORS = Object.freeze({
  default: '#ffaa00',
  shift: '#4caf50',
  ctrl: '#f44336',
  alt: '#2196f3',
});

export const EMPTY_ANNOTATIONS = Object.freeze({
  arrows: Object.freeze([]),
  circles: Object.freeze([]),
});

/**
 * Picks the annotation colour for the modifiers held when the button came
 * up. Shift wins, then Ctrl, then Alt, matching chess.com. `metaKey` is
 * treated as Ctrl so Mac users get red too.
 */
export function annotationColor(modifiers = {}) {
  if (modifiers.shiftKey) return ARROW_COLORS.shift;
  if (modifiers.ctrlKey || modifiers.metaKey) return ARROW_COLORS.ctrl;
  if (modifiers.altKey) return ARROW_COLORS.alt;
  return ARROW_COLORS.default;
}

/**
 * The library reads `arrowOptions.color` when a drag finishes, so pointing it
 * at the Alt colour for the duration of an Alt-drag gives a blue arrow without
 * the library having to know about Alt. `defaults` is the library's own
 * `defaultArrowOptions`: the option object replaces those defaults wholesale,
 * so the geometry keys must be carried along or every arrow renders as NaN.
 */
export function arrowOptionsFor(altHeld, defaults = {}) {
  return { ...defaults, color: altHeld ? ARROW_COLORS.alt : ARROW_COLORS.default };
}

/** Toggles a circle on `square`: the same colour removes it, a new colour recolours it. */
export function toggleCircle(annotations, circle) {
  const existing = annotations.circles.find((c) => c.square === circle.square);
  if (!existing) return { ...annotations, circles: [...annotations.circles, circle] };
  if (existing.color === circle.color) {
    return { ...annotations, circles: annotations.circles.filter((c) => c !== existing) };
  }
  return {
    ...annotations,
    circles: annotations.circles.map((c) => (c === existing ? circle : c)),
  };
}

/**
 * The library owns its arrows and reports every change, including the empty
 * list it emits when a left-click or a new position clears them. Circles are
 * keyed to that same signal so all annotations disappear together.
 */
export function syncArrows(annotations, arrows) {
  const next = arrows ?? [];
  if (next.length === 0) {
    return annotations.arrows.length === 0 && annotations.circles.length === 0
      ? annotations
      : EMPTY_ANNOTATIONS;
  }
  return { ...annotations, arrows: next };
}
