import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { diffBoard, squareOverlayPosition } from './boardMotion';
import { PIECE_IMAGE_PATHS } from './pieceImages';

// The board is server rendered; a layout effect would warn there and never run.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Transient effects layered over the board: captured pieces shrink away,
 * promotions flash, and a checked king pulses.
 *
 * Everything is driven by the incoming FEN rather than by the move handler,
 * so effects fire the same way for a local drag, a bot reply, or a snapshot
 * pushed by the online server. Each effect removes itself on `animationend`
 * and announces nothing to assistive tech; it is pure decoration.
 *
 * @param {object} props
 * @param {string} props.fen - Current board position.
 * @param {'white'|'black'} [props.boardOrientation='white'] - Side at the bottom.
 * @param {string|null} [props.checkSquare] - King square that is in check.
 * @param {boolean} [props.enabled=true] - False when reduced motion is on.
 */
export default function BoardMotion({
  fen,
  boardOrientation = 'white',
  checkSquare = null,
  enabled = true,
}) {
  const previousFenRef = useRef(fen);
  const effectIdRef = useRef(0);
  const previousCheckRef = useRef(null);
  const [effects, setEffects] = useState([]);
  const [checkPulse, setCheckPulse] = useState(0);

  useIsomorphicLayoutEffect(() => {
    const previousFen = previousFenRef.current;
    previousFenRef.current = fen;
    if (!enabled || !previousFen || previousFen === fen) return;

    const diff = diffBoard(previousFen, fen);
    if (!diff) return;

    const nextEffects = diff.captures.map((capture) => ({
      id: effectIdRef.current++,
      kind: 'capture',
      square: capture.square,
      piece: capture.piece,
    }));
    if (diff.promotion) {
      nextEffects.push({
        id: effectIdRef.current++,
        kind: 'promotion',
        square: diff.promotion.square,
        piece: diff.promotion.piece,
      });
    }
    if (nextEffects.length > 0) {
      setEffects((current) => [...current, ...nextEffects]);
    }
  }, [fen, enabled]);

  useEffect(() => {
    if (!enabled || !checkSquare) {
      previousCheckRef.current = null;
      return;
    }
    if (previousCheckRef.current === checkSquare) return;
    previousCheckRef.current = checkSquare;
    setCheckPulse((pulse) => pulse + 1);
  }, [checkSquare, enabled]);

  if (!enabled) return null;

  const removeEffect = (id) => {
    setEffects((current) => current.filter((effect) => effect.id !== id));
  };

  return (
    <div className="board-motion" aria-hidden="true">
      {effects.map((effect) => {
        const position = squareOverlayPosition(effect.square, boardOrientation);
        if (effect.kind === 'promotion') {
          // The library swaps the pawn for the new piece in one commit. A
          // flash and an expanding ring cover that swap so it reads as a
          // promotion rather than a piece teleporting into existence.
          return (
            <div
              key={effect.id}
              className="board-motion-promotion"
              style={position}
            >
              <span
                className="board-motion-promotion-ring"
                onAnimationEnd={() => removeEffect(effect.id)}
              />
            </div>
          );
        }
        const src = PIECE_IMAGE_PATHS[effect.piece];
        if (!src) return null;
        return (
          <div
            key={effect.id}
            className="board-motion-capture"
            style={position}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget) removeEffect(effect.id);
            }}
          >
            <img src={src} alt="" draggable={false} />
          </div>
        );
      })}
      {checkSquare && checkPulse > 0 && (
        <div
          key={`${checkSquare}-${checkPulse}`}
          className="board-motion-check"
          style={squareOverlayPosition(checkSquare, boardOrientation)}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) setCheckPulse(0);
          }}
        />
      )}
    </div>
  );
}
