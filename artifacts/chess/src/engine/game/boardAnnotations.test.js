import { describe, expect, it } from 'vitest';
import {
  ARROW_COLORS,
  EMPTY_ANNOTATIONS,
  annotationColor,
  arrowOptionsFor,
  syncArrows,
  toggleCircle,
} from './boardAnnotations';

const mod = (modifiers) => ({ shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...modifiers });

describe('annotationColor', () => {
  it('is yellow with no modifiers, like chess.com', () => {
    expect(annotationColor({})).toBe(ARROW_COLORS.default);
    expect(annotationColor()).toBe(ARROW_COLORS.default);
  });

  it('maps Shift to green, Ctrl to red and Alt to blue', () => {
    expect(annotationColor(mod({ shiftKey: true }))).toBe(ARROW_COLORS.shift);
    expect(annotationColor(mod({ ctrlKey: true }))).toBe(ARROW_COLORS.ctrl);
    expect(annotationColor(mod({ altKey: true }))).toBe(ARROW_COLORS.alt);
  });

  it('treats the Mac Cmd key as Ctrl', () => {
    expect(annotationColor(mod({ metaKey: true }))).toBe(ARROW_COLORS.ctrl);
  });

  it('resolves several held modifiers in chess.com order: Shift, Ctrl, Alt', () => {
    expect(annotationColor(mod({ shiftKey: true, ctrlKey: true, altKey: true }))).toBe(ARROW_COLORS.shift);
    expect(annotationColor(mod({ ctrlKey: true, altKey: true }))).toBe(ARROW_COLORS.ctrl);
  });
});

describe('arrowOptionsFor', () => {
  const defaults = { color: '#ffaa00', arrowWidthDenominator: 5, opacity: 0.65 };

  it('only switches the library default colour, so Shift/Ctrl stay native', () => {
    expect(arrowOptionsFor(false, defaults).color).toBe(ARROW_COLORS.default);
    expect(arrowOptionsFor(true, defaults).color).toBe(ARROW_COLORS.alt);
  });

  it('carries the library geometry keys along, since the option object replaces its defaults', () => {
    // Without these every arrow is computed from undefined and renders as NaN.
    expect(arrowOptionsFor(true, defaults)).toEqual({
      color: ARROW_COLORS.alt,
      arrowWidthDenominator: 5,
      opacity: 0.65,
    });
  });
});

describe('toggleCircle', () => {
  const withCircle = toggleCircle(EMPTY_ANNOTATIONS, { square: 'e4', color: ARROW_COLORS.default });

  it('adds a circle and does not mutate the previous state', () => {
    expect(EMPTY_ANNOTATIONS.circles).toEqual([]);
    expect(withCircle.circles).toEqual([{ square: 'e4', color: ARROW_COLORS.default }]);
  });

  it('replaces an existing circle on the same square in a different colour', () => {
    const red = toggleCircle(withCircle, { square: 'e4', color: ARROW_COLORS.ctrl });
    expect(red.circles).toEqual([{ square: 'e4', color: ARROW_COLORS.ctrl }]);
  });

  it('removes the circle when the same colour is drawn again', () => {
    const toggled = toggleCircle(withCircle, { square: 'e4', color: ARROW_COLORS.default });
    expect(toggled.circles).toEqual([]);
  });

  it('keeps circles on other squares', () => {
    const two = toggleCircle(withCircle, { square: 'd5', color: ARROW_COLORS.shift });
    expect(two.circles.map((c) => c.square)).toEqual(['e4', 'd5']);
  });
});

describe('syncArrows', () => {
  const arrow = { startSquare: 'e2', endSquare: 'e4', color: ARROW_COLORS.default };
  const drawn = { arrows: [arrow], circles: [{ square: 'd5', color: ARROW_COLORS.default }] };

  it('mirrors the arrows the library reports', () => {
    expect(syncArrows(EMPTY_ANNOTATIONS, [arrow])).toEqual({ arrows: [arrow], circles: [] });
  });

  it('clears circles together with the arrows when the library empties its list', () => {
    expect(syncArrows(drawn, [])).toBe(EMPTY_ANNOTATIONS);
    expect(syncArrows(drawn, undefined)).toBe(EMPTY_ANNOTATIONS);
  });

  it('keeps circles when arrows merely change', () => {
    const other = { startSquare: 'd2', endSquare: 'd4', color: ARROW_COLORS.shift };
    const next = syncArrows(drawn, [arrow, other]);
    expect(next.arrows).toEqual([arrow, other]);
    expect(next.circles).toEqual(drawn.circles);
  });

  it('returns the same object when nothing would change', () => {
    expect(syncArrows(EMPTY_ANNOTATIONS, [])).toBe(EMPTY_ANNOTATIONS);
  });
});
