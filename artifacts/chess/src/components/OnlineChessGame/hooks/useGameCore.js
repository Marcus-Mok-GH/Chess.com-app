import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { buildGameFromHistory, normalizeMoveHistory, toStoredMoveHistory } from '../../../engine/game/moveHistory';
import { createGame, VARIANT_STANDARD } from '../../../engine/game/gameFactory';
import { playSoundEffect } from '../../../utils/sound';
import api from '../../../services/api';
import {
  loadOnlineGameState,
  saveOnlineGameState,
  clearOnlineGameState,
  clearOnlineSession,
} from '../../../utils/gamePersistence';

const SESSION_TOKEN_KEY = 'chess_user_token';

function getAuthToken() {
  try { return localStorage.getItem(SESSION_TOKEN_KEY) || null; } catch { return null; }
}

export function useGameCore(gameId, playerId, playerColor, settings) {
  const restored = useMemo(() => {
    if (!gameId) return null;
    return loadOnlineGameState(gameId);
  }, [gameId]);

  const initialHistory = restored ? normalizeMoveHistory(restored.moveHistory) : [];
  // Which rules this game uses. A local snapshot says at once; otherwise the
  // server's game record does once it arrives. A chess960 game's moves are
  // only legal from its shuffled start, so both are needed to replay them.
  const variantRef = useRef(restored?.variant || VARIANT_STANDARD);
  const startFenRef = useRef(restored?.startFen ?? null);
  const gameOptions = () => ({ variant: variantRef.current, startFen: startFenRef.current });
  const setGameVariant = useCallback((variant, startFen) => {
    variantRef.current = variant || VARIANT_STANDARD;
    startFenRef.current = startFen || null;
  }, []);

  const initialGame = (() => {
    try {
      if (restored && (initialHistory.length > 0 || restored.fen)) {
        return buildGameFromHistory(initialHistory, restored.fen, gameOptions());
      }
      return createGame(startFenRef.current, variantRef.current);
    } catch {
      return createGame();
    }
  })();

  const [game, setGame] = useState(initialGame);
  const [moveHistory, setMoveHistory] = useState(initialHistory);
  const [gameStatus, setGameStatus] = useState(restored?.gameStatus || 'playing');
  const [endReason, setEndReason] = useState(null);
  const [winner, setWinner] = useState(null);
  const [moveError, setMoveError] = useState('');

  const moveErrorTimeoutRef = useRef(null);
  const moveInFlightRef = useRef(false);
  const colorCode = playerColor === 'white' ? 'w' : 'b';
  const moveCountRef = useRef(initialHistory.length);
  const turnStartedAtRef = useRef(Date.now());
  const hiddenStartedAtRef = useRef(null);
  const hiddenMsRef = useRef(0);
  const focusLossesRef = useRef(0);

  const persistSnapshot = useCallback((nextGame, nextHistory, status = 'playing') => {
    if (!gameId || !nextGame) return;
    saveOnlineGameState(gameId, {
      fen: nextGame.fen(),
      moveHistory: toStoredMoveHistory(nextHistory),
      gameStatus: status,
      variant: variantRef.current,
      startFen: startFenRef.current,
    });
  }, [gameId]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') hiddenStartedAtRef.current = Date.now();
      else if (hiddenStartedAtRef.current !== null) {
        hiddenMsRef.current += Math.max(0, Date.now() - hiddenStartedAtRef.current);
        hiddenStartedAtRef.current = null;
      }
    };
    const onBlur = () => { focusLossesRef.current += 1; };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    if (game?.turn() === colorCode) turnStartedAtRef.current = Date.now();
  }, [game, colorCode, moveHistory.length]);

  useEffect(() => {
    if (!gameId || !game) return;
    persistSnapshot(game, moveHistory, gameStatus);
  }, [gameId, game, moveHistory, gameStatus, persistSnapshot]);

  useEffect(() => {
    if (gameStatus === 'ended' && gameId) {
      clearOnlineSession();
    }
  }, [gameStatus, gameId]);

  useEffect(() => {
    moveCountRef.current = moveHistory.length;
  }, [moveHistory.length]);

  const makeMove = useCallback(async (moveAttempt) => {
    if (moveInFlightRef.current) return false;
    if (game.turn() !== colorCode || game.isGameOver() || gameStatus !== 'playing') return false;

    const gameCopy = buildGameFromHistory(moveHistory, game.fen(), gameOptions());
    let move;
    try {
      move = gameCopy.move(moveAttempt);
    } catch {
      return false;
    }
    if (!move) return false;

    moveInFlightRef.current = true;

    // Optimistic update: the move appears on the board immediately instead
    // of after the server round-trip. The snapshot below is restored if
    // the server rejects the move, and the poll re-syncs from the server
    // either way.
    const prevGame = game;
    const prevHistory = moveHistory;
    const prevMoveCount = moveCountRef.current;
    const optimisticHistory = [...moveHistory, move];
    setGame(gameCopy);
    setMoveHistory(optimisticHistory);
    moveCountRef.current = optimisticHistory.length;
    turnStartedAtRef.current = Date.now();
    hiddenMsRef.current = 0;
    hiddenStartedAtRef.current = typeof document !== 'undefined' && document.visibilityState === 'hidden' ? Date.now() : null;
    focusLossesRef.current = 0;
    playSoundEffect(settings, { type: move.captured ? 'capture' : 'move' });
    if (gameCopy.inCheck()) playSoundEffect(settings, { type: 'check' });

    const rollback = () => {
      setGame(prevGame);
      setMoveHistory(prevHistory);
      moveCountRef.current = prevMoveCount;
    };

    const hiddenMs = hiddenMsRef.current + (hiddenStartedAtRef.current === null ? 0 : Math.max(0, Date.now() - hiddenStartedAtRef.current));
    const fairPlaySignals = {
      thinkTimeMs: Math.max(0, Date.now() - turnStartedAtRef.current),
      hiddenMs,
      focusLosses: focusLossesRef.current,
      visibility: typeof document === 'undefined' ? 'visible' : document.visibilityState,
    };

    const storedHistory = toStoredMoveHistory(gameCopy.history({ verbose: true }));

    try {
      const result = await api.postMove({
        gameId,
        move: { from: move.from, to: move.to, promotion: move.promotion || 'q', san: move.san },
        playerId,
        expectedMoveCount: prevMoveCount,
        fairPlaySignals,
        token: getAuthToken(),
      });

      // The server refuses a move that arrives after the mover's clock ran
      // out and ends the game instead, so the optimistic move is rolled
      // back and the server's terminal state stands.
      if (result.timedOut) {
        rollback();
        moveInFlightRef.current = false;
        setGameStatus('ended');
        setEndReason(result.endReason || 'timeout');
        if (result.result) setWinner(result.result);
        clearOnlineSession();
        return false;
      }

      if (!result.success) throw new Error(result.error || 'Move rejected');

      const serverHistory = normalizeMoveHistory(result.moveHistory);
      const newGame = buildGameFromHistory(serverHistory, result.fen, gameOptions());

      // Server confirmed: reconcile the optimistic board with the
      // authoritative history (sound and clock trackers already ran on
      // the optimistic apply above).
      setGame(newGame);
      setMoveHistory(serverHistory);
      moveCountRef.current = serverHistory.length;

      if (newGame.isGameOver()) {
        let result2 = 'draw';
        let reason = null;
        if (newGame.isCheckmate()) {
          result2 = newGame.turn() === 'w' ? 'black' : 'white';
          reason = 'checkmate';
        } else if (newGame.isStalemate()) {
          reason = 'stalemate';
        } else if (newGame.isInsufficientMaterial()) {
          reason = 'insufficient_material';
        } else if (newGame.isThreefoldRepetition()) {
          reason = 'threefold_repetition';
        } else if (newGame.isDrawByFiftyMoves()) {
          reason = 'fifty_moves';
        }
        setGameStatus('ended');
        setEndReason(reason);
        setWinner(result2);
        if (reason) {
          try {
            await api.endOnlineGame({
              gameId,
              playerId,
              result: result2,
              reason,
              token: getAuthToken(),
            });
          } catch (endError) {
            setMoveError(endError?.message || 'Game ended locally but could not be synchronized');
            if (moveErrorTimeoutRef.current) clearTimeout(moveErrorTimeoutRef.current);
            moveErrorTimeoutRef.current = setTimeout(() => setMoveError(''), 5000);
          }
        }
        clearOnlineSession();
      }

      moveInFlightRef.current = false;
      return true;
    } catch (err) {
      // Rejected or unreachable: roll the optimistic move back; the poll
      // will deliver the server's version of the position.
      rollback();
      const msg = err?.message || 'Move could not be sent';
      setMoveError(msg);
      if (moveErrorTimeoutRef.current) clearTimeout(moveErrorTimeoutRef.current);
      moveErrorTimeoutRef.current = setTimeout(() => setMoveError(''), 4000);
      moveInFlightRef.current = false;
      return false;
    }
  }, [game, colorCode, gameStatus, moveHistory, gameId, playerId, settings, persistSnapshot]);

  return {
    game, setGame,
    moveHistory, setMoveHistory,
    gameStatus, setGameStatus,
    endReason, setEndReason,
    winner, setWinner,
    moveError, setMoveError,
    makeMove, colorCode,
    moveInFlightRef,
    persistSnapshot,
    setGameVariant,
    restoredMeta: restored,
  };
}
