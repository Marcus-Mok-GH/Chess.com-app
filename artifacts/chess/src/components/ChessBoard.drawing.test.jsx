import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PIECE_IMAGE_PATHS } from './pieceImages';

// Drives the real react-chessboard inside jsdom. Pieces are stubbed because
// the library's default SVG set needs a layout jsdom cannot provide.
vi.mock('react-chessboard', async (importOriginal) => {
  const actual = await importOriginal();
  const { Chessboard } = actual;
  const pieces = Object.fromEntries(
    Object.keys(PIECE_IMAGE_PATHS).map((piece) => [piece, () => <img alt="" />]),
  );
  return {
    ...actual,
    Chessboard: (props) => <Chessboard options={{ ...props.options, pieces }} />,
  };
});

const ChessBoard = (await import('./ChessBoard')).default;

const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const RIGHT = { button: 2, buttons: 2, cancelable: true, bubbles: true };

const fire = (el, type, init = {}) =>
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  });

function setup(props = {}) {
  const utils = render(<ChessBoard position={FEN} canDragPiece={() => false} {...props} />);
  const square = (name) => utils.container.querySelector(`[data-square="${name}"]`);
  const arrows = () => [...utils.container.querySelectorAll('svg path')];
  const circles = () => [...utils.container.querySelectorAll('svg circle')];
  // A browser fires mousedown, mouseup, then contextmenu for a right-click.
  const rightClick = (name, modifiers = {}) => {
    const init = { ...RIGHT, ...modifiers };
    fire(square(name), 'mousedown', init);
    fire(square(name), 'mouseup', init);
    fire(square(name), 'contextmenu', init);
  };
  const rightDrag = (from, to, modifiers = {}) => {
    const init = { ...RIGHT, ...modifiers };
    fire(square(from), 'mousedown', init);
    fire(square(to), 'mouseover', init);
    fire(square(to), 'mouseup', init);
    fire(square(to), 'contextmenu', init);
  };
  const leftClick = (name) => fire(square(name), 'mousedown', { button: 0, buttons: 1 });
  return { ...utils, square, arrows, circles, rightClick, rightDrag, leftClick };
}

describe('ChessBoard right-click drawing', () => {
  it('draws a yellow arrow on a right-drag between two squares', () => {
    const board = setup();
    board.rightDrag('e2', 'e4');
    expect(board.arrows()).toHaveLength(1);
    expect(board.arrows()[0].getAttribute('stroke')).toBe('#ffaa00');
    expect(board.circles()).toHaveLength(0);
  });

  it('draws a circle on a single right-click instead of an arrow', () => {
    const board = setup();
    board.rightClick('e4');
    expect(board.arrows()).toHaveLength(0);
    expect(board.circles()).toHaveLength(1);
    expect(board.circles()[0].getAttribute('stroke')).toBe('#ffaa00');
  });

  it('colours circles and arrows by modifier: Shift green, Ctrl red, Alt blue', () => {
    const board = setup();
    board.rightClick('a1', { shiftKey: true });
    board.rightDrag('d2', 'd4', { ctrlKey: true });
    board.rightDrag('b1', 'c3', { altKey: true });
    board.rightClick('h8', { altKey: true });
    expect(board.circles().map((c) => c.getAttribute('stroke'))).toEqual(['#4caf50', '#2196f3']);
    expect(board.arrows().map((a) => a.getAttribute('stroke'))).toEqual(['#f44336', '#2196f3']);
  });

  it('erases a circle or arrow when the same one is drawn again', () => {
    const board = setup();
    board.rightClick('e4');
    board.rightClick('e4');
    expect(board.circles()).toHaveLength(0);

    board.rightDrag('e2', 'e4');
    expect(board.arrows()).toHaveLength(1);
    board.rightDrag('e2', 'e4');
    expect(board.arrows()).toHaveLength(0);
  });

  it('keeps several annotations at once', () => {
    const board = setup();
    board.rightClick('e4');
    board.rightClick('d5');
    board.rightDrag('e2', 'e4');
    board.rightDrag('a2', 'a4');
    expect(board.circles()).toHaveLength(2);
    expect(board.arrows()).toHaveLength(2);
  });

  it('clears everything on a left-click, like chess.com', () => {
    const board = setup();
    board.rightClick('e4');
    board.rightDrag('e2', 'e4');
    expect(board.circles()).toHaveLength(1);
    board.leftClick('a1');
    expect(board.circles()).toHaveLength(0);
    expect(board.arrows()).toHaveLength(0);
  });

  it('clears everything when the position changes', () => {
    const board = setup();
    board.rightClick('e4');
    board.rightDrag('e2', 'e4');
    board.rerender(
      <ChessBoard
        position="rnbqkbnr/pppppppp/8/8/4P3/8/PPPPPPPP/RNBQKBNR b KQkq e3 0 1"
        canDragPiece={() => false}
      />,
    );
    expect(board.circles()).toHaveLength(0);
    expect(board.arrows()).toHaveLength(0);
  });

  it('draws nothing when drawing is disabled', () => {
    const board = setup({ enableDrawing: false });
    board.rightClick('e4');
    board.rightDrag('e2', 'e4');
    expect(board.circles()).toHaveLength(0);
    expect(board.arrows()).toHaveLength(0);
  });

  it('places the circle on the square it belongs to and follows a board flip', () => {
    const white = setup();
    white.rightClick('e4');
    const [cx, cy] = ['cx', 'cy'].map((attr) => Number(white.circles()[0].getAttribute(attr)));
    // e4 is the 5th file from the left and the 4th rank from the bottom.
    expect(cx).toBe(2048 * 4.5 / 8);
    expect(cy).toBe(2048 * 4.5 / 8);

    white.rerender(<ChessBoard position={FEN} boardOrientation="black" canDragPiece={() => false} />);
    const flipped = white.circles()[0];
    expect(Number(flipped.getAttribute('cx'))).toBe(2048 * 3.5 / 8);
    expect(Number(flipped.getAttribute('cy'))).toBe(2048 * 3.5 / 8);
  });

  it('renders the starting position instead of crashing when no position is given', () => {
    // Regression: the fallback used to be the literal 'start', which the
    // library parses as a FEN and crashes on with "Element type is invalid".
    for (const position of [undefined, {}, { fen: 'not-a-fen' }]) {
      const board = setup({ position });
      expect(board.square('e1').querySelector('[data-piece="wK"]')).not.toBeNull();
      expect(board.square('e8').querySelector('[data-piece="bK"]')).not.toBeNull();
    }
  });

  it('reads modifiers for a right-click on an occupied square, through the piece element', () => {
    const board = setup();
    const piece = board.square('d2').querySelector('[data-piece]');
    expect(piece).not.toBeNull();
    const init = { ...RIGHT, altKey: true };
    fire(piece, 'mousedown', init);
    fire(piece, 'mouseup', init);
    fire(piece, 'contextmenu', init);
    expect(board.circles()).toHaveLength(1);
    expect(board.circles()[0].getAttribute('stroke')).toBe('#2196f3');
  });

  it('keeps an Alt-drag blue when the release lands in the same tick as the hover', () => {
    // The library reads the arrow colour inside its own mouseup handler, so
    // Alt must still be "held" when that handler runs even though the wrapper
    // clears it on the very same event.
    const board = setup();
    const init = { ...RIGHT, altKey: true };
    fire(board.square('e2'), 'mousedown', init);
    act(() => {
      board.square('e4').dispatchEvent(new MouseEvent('mouseover', { bubbles: true, ...init }));
      board.square('e4').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, ...init }));
      board.square('e4').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, ...init }));
    });
    expect(board.arrows()[0].getAttribute('stroke')).toBe('#2196f3');
  });

  it('does not let the circle layer intercept clicks on the board', () => {
    const board = setup();
    board.rightClick('e4');
    const layer = board.container.querySelector('.board-annotation-circles');
    expect(layer.style.pointerEvents).toBe('none');
  });

  it('draws arrows with real geometry after a circle has been placed', () => {
    // Regression: a partial arrowOptions object once dropped the library's
    // geometry defaults, so arrows after the first click rendered as NaN.
    const board = setup();
    board.rightClick('a1', { shiftKey: true });
    board.rightDrag('d2', 'd4', { ctrlKey: true });
    const d = board.arrows()[0].getAttribute('d');
    expect(d).toMatch(/^M\d+,\d+ L\d+,\d+$/);
  });
});
