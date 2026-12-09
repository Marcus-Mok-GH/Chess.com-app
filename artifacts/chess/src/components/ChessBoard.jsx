import { Chessboard, defaultArrowOptions, getRelativeCoords } from 'react-chessboard';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import BoardMotion from './BoardMotion';
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion';
import { PIECE_IMAGE_PATHS } from './pieceImages';
import {
  EMPTY_ANNOTATIONS,
  annotationColor,
  arrowOptionsFor,
  syncArrows,
  toggleCircle,
} from '../engine/game/boardAnnotations';

// Stable, module-level defaults. Inline `{}` / `[]` defaults allocate a new
// reference on every render, which defeats the memoised options below.
const EMPTY_SQUARE_STYLES = Object.freeze({});

// What the board shows when `position` is missing or malformed. The library
// parses this string as a FEN, so a sentinel like 'start' would crash it.
const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

// Matches the library's own arrow layer, so circles sit exactly where its
// arrow tips and tails are computed from.
const OVERLAY_VIEWBOX_WIDTH = 2048;
const CIRCLE_INNER_RADIUS = 0.41; // fraction of a square, leaves the piece visible
const CIRCLE_STROKE_WIDTH = 0.11;

// Define static custom piece components outside render so the board receives
// one stable `pieces` object and never rebuilds its 64 squares on a repaint.
const CUSTOM_PIECES = Object.fromEntries(
  Object.entries(PIECE_IMAGE_PATHS).map(([piece, src]) => [
    piece,
    ({ svgStyle }) => (
      <img
        src={src}
        alt={piece}
        style={{ ...svgStyle, display: 'block', pointerEvents: 'none' }}
        draggable={false}
      />
    ),
  ]),
);

const themeColors = {
  green: { light: '#ebecd0', dark: '#779556' },
  brown: { light: '#f0d9b5', dark: '#b58863' },
  blue: { light: '#dee3e6', dark: '#8ca2ad' },
  purple: { light: '#efdcf5', dark: '#8877b7' },
};

/**
 * Renders a themed chessboard with shared custom piece images and move callbacks.
 *
 * @param {Object} props - Board configuration and interaction handlers.
 * @param {string|Object} [props.position] - FEN string or object with a fen() method; defaults to the starting position.
 * @param {Function} [props.onSquareClick] - Receives the clicked square.
 * @param {Function} [props.onPieceDrop] - Receives source and target squares; must return a synchronous truthy value to accept a move.
 * @param {Function} [props.canDragPiece] - Receives piece type and square; defaults to allowing dragging when absent or returning null/undefined.
 * @param {'white'|'black'} [props.boardOrientation='white'] - Side displayed at the bottom.
 * @param {Object} [props.customSquareStyles={}] - Styles keyed by square name.
 * @param {boolean} [props.showCoordinates=true] - Whether to display board coordinates.
 * @param {'green'|'brown'|'blue'|'purple'} [props.boardTheme='green'] - Board palette; unknown values use green colors.
 * @param {boolean} [props.enableDrawing=true] - Whether right-click drawing (arrows and square circles) is allowed.
 * @param {string|null} [props.checkSquare=null] - Square of the king currently in check; pulses the square.
 * @returns {import('react').ReactElement} The board inside its styled wrapper.
 */
function ChessBoard({
  position,
  onSquareClick,
  onPieceDrop,
  canDragPiece,
  boardOrientation = 'white',
  customSquareStyles = EMPTY_SQUARE_STYLES,
  showCoordinates = true,
  boardTheme = 'green',
  enableDrawing = true,
  checkSquare = null,
}) {
  const colors = themeColors[boardTheme] || themeColors.green;
  const reducedMotion = usePrefersReducedMotion();

  const currentFen = useMemo(() => {
    if (!position) return STARTING_FEN;
    if (typeof position === 'string') return position;
    if (typeof position.fen === 'function') return position.fen();
    return STARTING_FEN;
  }, [position]);

  // ── Right-click drawing ───────────────────────────────────────────
  // The library draws arrows itself; it has no notion of a circle, so a
  // single right-click (which it reports through onSquareRightClick) is
  // drawn here as an SVG ring. The library reports no modifier keys, so the
  // last right-button release is kept from a native listener on the wrapper.
  const [annotations, setAnnotations] = useState(EMPTY_ANNOTATIONS);
  const [altHeld, setAltHeld] = useState(false);
  const releaseModifiersRef = useRef({});

  const handleArrowsChange = useCallback(({ arrows }) => {
    setAnnotations((prev) => syncArrows(prev, arrows));
  }, []);

  const handleMouseUp = useCallback((e) => {
    if (e.button !== 2) return;
    releaseModifiersRef.current = {
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
    };
    setAltHeld(false);
  }, []);

  const handleMouseDown = useCallback((e) => {
    if (e.button === 2) setAltHeld(e.altKey);
  }, []);

  const handleSquareRightClick = useCallback(({ square }) => {
    if (!enableDrawing || !square) return;
    const color = annotationColor(releaseModifiersRef.current);
    setAnnotations((prev) => toggleCircle(prev, { square, color }));
  }, [enableDrawing]);

  const arrowOptions = useMemo(
    () => arrowOptionsFor(altHeld, defaultArrowOptions),
    [altHeld],
  );

  const chessboardOptions = useMemo(() => ({
    position: currentFen,
    boardOrientation,
    showNotation: showCoordinates,
    // Short enough that a move never feels queued, long enough to read as a
    // slide. Reduced motion switches the library's timer off entirely, not
    // just the CSS transition, so the position commits immediately.
    animationDurationInMs: reducedMotion ? 0 : 220,
    showAnimations: !reducedMotion,
    pieces: CUSTOM_PIECES,
    squareStyles: customSquareStyles,
    darkSquareStyle: { backgroundColor: colors.dark },
    lightSquareStyle: { backgroundColor: colors.light },
    allowDragging: true,
    allowDrawingArrows: enableDrawing,
    arrowOptions,
    onArrowsChange: handleArrowsChange,
    onSquareRightClick: handleSquareRightClick,
    onSquareClick: (args = {}) => {
      // args: { square: string, piece: PieceDataType | null }
      if (args.square) onSquareClick?.(args.square);
    },
    onPieceDrop: (args = {}) => {
      // args: { sourceSquare: string, targetSquare: string | null, piece: DraggingPieceDataType }
      if (!args.sourceSquare || !args.targetSquare) return false;
      const dropResult = onPieceDrop?.(args.sourceSquare, args.targetSquare) ?? false;
      // react-chessboard expects a synchronous boolean. Async move handlers
      // must leave the controlled board unchanged until the server confirms.
      if (dropResult && typeof dropResult.then === 'function') return false;
      return Boolean(dropResult);
    },
    canDragPiece: (args = {}) => {
      // The library supplies `piece.pieceType`; normalize defensively so a
      // malformed callback can never disable all pieces on the board.
      const pieceType = args.piece?.pieceType || args.pieceType;
      return canDragPiece?.(pieceType, args.square) ?? true;
    }
  }), [
    currentFen,
    boardOrientation,
    showCoordinates,
    customSquareStyles,
    colors,
    enableDrawing,
    reducedMotion,
    arrowOptions,
    handleArrowsChange,
    handleSquareRightClick,
    onSquareClick,
    onPieceDrop,
    canDragPiece
  ]);

  const circles = useMemo(() => annotations.circles.map((circle) => ({
    ...circle,
    ...getRelativeCoords(
      boardOrientation,
      OVERLAY_VIEWBOX_WIDTH,
      8,
      8,
      circle.square,
    ),
  })), [annotations.circles, boardOrientation]);

  return (
    <div 
      className={`chess-board-wrapper theme-${boardTheme}`}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      style={{ 
        width: '100%', 
        height: '100%', 
        position: 'absolute', 
        top: 0, 
        left: 0,
        boxShadow: '0 0 40px rgba(0,0,0,0.3)',
        borderRadius: '8px',
        overflow: 'hidden',
        touchAction: 'none'
      }}
    >
      <Chessboard options={chessboardOptions} />
      <BoardMotion
        fen={currentFen}
        boardOrientation={boardOrientation}
        checkSquare={checkSquare}
        enabled={!reducedMotion}
      />
      {circles.length > 0 && (
        <svg
          className="board-annotation-circles"
          viewBox={`0 0 ${OVERLAY_VIEWBOX_WIDTH} ${OVERLAY_VIEWBOX_WIDTH}`}
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 20,
          }}
        >
          {circles.map((circle) => (
            <circle
              key={circle.square}
              cx={circle.x}
              cy={circle.y}
              r={(OVERLAY_VIEWBOX_WIDTH / 8) * CIRCLE_INNER_RADIUS}
              fill="none"
              stroke={circle.color}
              strokeWidth={(OVERLAY_VIEWBOX_WIDTH / 8) * CIRCLE_STROKE_WIDTH}
              opacity={0.8}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

// The board is the most expensive subtree in a game screen: every parent
// repaint (a clock tick, a chat message, a reaction) would otherwise rebuild
// all 64 squares. Props come from stable callbacks and memoised styles, so a
// shallow compare is enough to skip those repaints.
export default memo(ChessBoard);
