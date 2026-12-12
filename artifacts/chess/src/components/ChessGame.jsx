import haptics from '../utils/haptics';
import { forwardRef, useImperativeHandle, useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { House } from 'lucide-react';
import ChessBoard from './ChessBoard';
import { useSettings } from '../contexts/SettingsContext';
import { playSoundEffect } from '../utils/sound';
import MoveHistory from './MoveHistory';
import GameControls from './GameControls';
import PlayerBar from './PlayerBar';
import DebugPanel from './DebugPanel';
import AnimatedPiece from './AnimatedPiece';
import CoachingTip from './CoachingTip';
import { BOTS, botFromStoredName, getRandomQuote, createCustomBot } from '../engine/bots/bots';
import { resolveActiveBot, hasProvocationTriggered } from '../engine/bots/awakening';
import { getCoachingFeedback } from '../engine/coach/coachAI';
import { generateGameId } from '../engine/game/gameId';
import { normalizeMoveHistory, toSanHistory, toStoredMoveHistory, buildGameFromHistory, lastMoveSquareStyles } from '../engine/game/moveHistory';
import { createGame, cloneGame, VARIANT_STANDARD, VARIANT_CHESS960 } from '../engine/game/gameFactory';
import { chess960StartFen, randomChess960Index } from '../engine/chess960/positions';
import { useUser } from '../contexts/UserContext';
import api from '../services/api';
import {
  saveLocalGame,
  loadLocalGame,
  clearLocalGame,
  markLocalGameFinished,
} from '../utils/gamePersistence';

import { findKingSquare, applyEngineMove, getMoveCoords } from './ChessGame/utils';
import { useCapturedPieces, usePieceAnimations } from './ChessGame/hooks';
import { usePremove } from '../hooks/usePremove';
import { isPremoveLegal, premoveTargets } from '../engine/game/premoves';
import GameStatus from './ChessGame/subcomponents/GameStatus';
import GameResultDialog, { botGameOutcome } from './GameResultDialog';
import './ChessGame.css';
import { useT } from '../i18n/I18nContext';
import { tNow } from '../i18n/translate';

function resolveBotFromPersisted(persisted, fallbackBot) {
  if (persisted?.botId === 'custom') {
    return createCustomBot(persisted.customElo ?? 1000);
  }
  if (persisted?.botId) {
    return BOTS.find((b) => b.id === persisted.botId) || fallbackBot;
  }
  return fallbackBot;
}

function ChessGame(
  {
    initialSelectedBot,
    initialCustomElo,
    initialBoardOrientation,
    initialPlayerColor,
    onUiStateChange,
    initialGameId,
    isLoggedIn,
    // 'standard' (default) or 'chess960'; a chess960 game may be given a fixed
    // starting position, otherwise one of the 960 is drawn at random.
    initialVariant,
    initialStartFen,
    // End-of-game hub actions: rematch the same bot, or go back to the setup
    // screen to pick another opponent. Both are optional so deep links and
    // standalone renders still get the result popup.
    onRematch,
    onChangeOpponent,
  },
  ref,
) {
  const t = useT();
  const { user, isOnline } = useUser();
  const { settings } = useSettings();

  const resolvedGameId = useMemo(
    () => (initialGameId ? String(initialGameId).toUpperCase() : generateGameId()),
    // Only resolve once per mount / game id prop
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialGameId],
  );

  // Synchronous localStorage restore so the board never flashes empty on refresh
  const restoredSnapshot = useMemo(() => {
    if (!initialGameId) return null;
    return loadLocalGame(resolvedGameId);
  }, [initialGameId, resolvedGameId]);

  const defaultBot = initialSelectedBot || BOTS.find((b) => b.id === 'nelson') || BOTS[0];
  const startingBot = resolveBotFromPersisted(restoredSnapshot, defaultBot);
  const startingColor = restoredSnapshot?.playerColor || initialPlayerColor || 'w';
  const startingOrientation =
    restoredSnapshot?.boardOrientation ||
    initialBoardOrientation ||
    (startingColor === 'w' ? 'white' : 'black');
  const startingCustomElo = restoredSnapshot?.customElo ?? initialCustomElo ?? 1000;
  const startingHistory = restoredSnapshot
    ? normalizeMoveHistory(restoredSnapshot.moveHistory)
    : [];
  // The variant is fixed for the life of a game: a chess960 game's moves are
  // only legal from the shuffled position it started from.
  const startingVariant = restoredSnapshot?.variant || initialVariant || VARIANT_STANDARD;
  const startingStartFen = startingVariant === VARIANT_CHESS960
    ? restoredSnapshot?.startFen || initialStartFen || chess960StartFen(randomChess960Index())
    : undefined;
  const startingGame = (() => {
    try {
      if (restoredSnapshot && (startingHistory.length > 0 || restoredSnapshot.fen)) {
        return buildGameFromHistory(startingHistory, restoredSnapshot.fen, {
          variant: startingVariant,
          startFen: startingStartFen,
        });
      }
      return createGame(startingStartFen, startingVariant);
    } catch (error) {
      console.error('Failed to initialize chess game:', error);
      return null;
    }
  })();

  const [game, setGame] = useState(() => startingGame);
  const variantRef = useRef(startingVariant);
  const startFenRef = useRef(startingStartFen);
  const [boardOrientation, setBoardOrientation] = useState(startingOrientation);
  const [playerColor, setPlayerColor] = useState(startingColor);
  const [selectedBot, setSelectedBot] = useState(() => {
    try {
      return startingBot;
    } catch (error) {
      console.error('Failed to initialize bot:', error);
      return null;
    }
  });
  const [customElo, setCustomElo] = useState(startingCustomElo);
  const [isThinking, setIsThinking] = useState(false);
  const [moveHistory, setMoveHistory] = useState(startingHistory);
  const [possibleMoves, setPossibleMoves] = useState([]);
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [botMessage, setBotMessage] = useState('');
  const [hintMove, setHintMove] = useState(null);
  const [gameId, setGameId] = useState(resolvedGameId);
  // If we already restored from localStorage, mark loaded; otherwise wait for DB/local load
  const [hasLoadedPersistedState, setHasLoadedPersistedState] = useState(() => Boolean(restoredSnapshot) || !initialGameId);
  const navigate = useNavigate();
  const [debugInfo, setDebugInfo] = useState(null);
  const [coachingTip, setCoachingTip] = useState(null);
  const [isCoachingLoading, setIsCoachingLoading] = useState(false);
  const [hasResigned, setHasResigned] = useState(() => Boolean(restoredSnapshot?.hasResigned));
  const [showVictory, setShowVictory] = useState(false);
  const [engineError, setEngineError] = useState(null);
  const gameRef = useRef(game);
  const selectedBotRef = useRef(selectedBot);
  const customEloRef = useRef(customElo);
  const settingsRef = useRef(settings);
  const moveHistoryRef = useRef(moveHistory);
  const isThinkingRef = useRef(isThinking);
  const victoryTimeoutRef = useRef(null);
  const lastVictoryKeyRef = useRef(null);

  const engineErrorRef = useRef(false);
  const busyRetryCountRef = useRef(0);

  // Mimic announces its style shift once per game, not on every style-phase
  // move; tracks the last mimic mode so the quote fires only on the change.
  const lastMimicModeRef = useRef(null);

  // Tracks a scheduled bot-move application that has not run yet, so a second
  // bot move can never be requested or applied while one is in flight.
  const botApplyPendingRef = useRef(false);
  const suppressPersistRef = useRef(false);
  // A finished game (resigned, checkmate, draw) stays finished: late snapshots
  // must not mark it in progress again and put it back on the home page.
  const finishedRef = useRef(
    Boolean(restoredSnapshot?.hasResigned) ||
      Boolean(restoredSnapshot?.result && restoredSnapshot.result !== 'in_progress'),
  );
  const playerColorRef = useRef(playerColor);
  const boardOrientationRef = useRef(boardOrientation);

  const { animatingPieces, triggerAnimation, removeAnimation } = usePieceAnimations();
  const capturedPieces = useCapturedPieces(game);

  const getGameStatus = useMemo(() => {
    if (!game) return 'playing';
    if (hasResigned) return 'resigned';
    if (game.isCheckmate()) return 'checkmate';
    if (game.isStalemate()) return 'stalemate';
    if (game.isDraw()) return 'draw';
    if (game.inCheck()) return 'check';
    return 'playing';
  }, [game, hasResigned]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => () => {
    if (victoryTimeoutRef.current) {
      clearTimeout(victoryTimeoutRef.current);
    }
  }, []);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    moveHistoryRef.current = moveHistory;
  }, [moveHistory]);

  useEffect(() => {
    isThinkingRef.current = isThinking;
  }, [isThinking]);

  useEffect(() => {
    playerColorRef.current = playerColor;
  }, [playerColor]);

  useEffect(() => {
    boardOrientationRef.current = boardOrientation;
  }, [boardOrientation]);

  useEffect(() => {
    if (!game) return;

    const isCheckmate = game.isCheckmate();
    const winner = isCheckmate ? (game.turn() === 'w' ? 'b' : 'w') : null;
    const didPlayerWin = isCheckmate && winner === playerColor;

    if (!didPlayerWin) {
      setShowVictory(false);
      return;
    }

    const victoryKey = `${game.fen()}-${winner}`;
    if (lastVictoryKeyRef.current === victoryKey) {
      return;
    }

    lastVictoryKeyRef.current = victoryKey;
    setShowVictory(true);
    if (victoryTimeoutRef.current) {
      clearTimeout(victoryTimeoutRef.current);
    }
    victoryTimeoutRef.current = setTimeout(() => setShowVictory(false), 2200);
  }, [game, playerColor]);

  useEffect(() => {
    selectedBotRef.current = selectedBot;
  }, [selectedBot]);

  useEffect(() => {
    customEloRef.current = customElo;
  }, [customElo]);

  const persistLocalSnapshot = useCallback((currentGame, currentHistory, extra = {}) => {
    if (suppressPersistRef.current || !currentGame) return;
    // Keep the final result when a later render touches the board again.
    if (finishedRef.current && !extra.result) return;

    const bot = selectedBotRef.current;
    const gameResult = extra.result
      || (currentGame.isCheckmate()
        ? (currentGame.turn() === 'w' ? 'black' : 'white')
        : currentGame.isDraw()
          ? 'draw'
          : 'in_progress');

    saveLocalGame({
      gameId,
      fen: currentGame.fen(),
      moveHistory: toStoredMoveHistory(currentHistory),
      playerColor: playerColorRef.current,
      boardOrientation: boardOrientationRef.current,
      variant: variantRef.current,
      startFen: startFenRef.current,
      botId: bot?.id || null,
      botName: bot?.id === 'custom' ? `Custom Bot (${customEloRef.current})` : bot?.name,
      customElo: customEloRef.current,
      hasResigned: Boolean(extra.hasResigned),
      result: gameResult,
    });
  }, [gameId]);

  const persistGame = useCallback(async (currentGame, currentHistory) => {
    if (!hasLoadedPersistedState || !currentGame || suppressPersistRef.current) return;
    if (finishedRef.current) return;

    // Always keep a local snapshot so refresh survives even offline / as guest
    persistLocalSnapshot(currentGame, currentHistory);

    if (!isOnline || !user) return;

    try {
      const gameResult = currentGame.isCheckmate()
        ? (currentGame.turn() === 'w' ? 'black' : 'white')
        : currentGame.isDraw()
          ? 'draw'
          : 'in_progress';

      const bot = selectedBotRef.current;
      const botName = bot.id === 'custom' ? `Custom Bot (${customEloRef.current})` : bot.name;
      const botElo = bot.id === 'custom' ? customEloRef.current : bot.rating;

      const storedHistory = toStoredMoveHistory(currentHistory);

      await api.saveGame({
        gameCode: gameId,
        moveHistory: storedHistory,
        result: gameResult,
        gameMode: 'local',
        userId: user.id,
        opponentName: botName,
        opponentElo: botElo,
        playerColor: playerColor === 'w' ? 'white' : 'black',
        finalFen: currentGame.fen(),
        variant: variantRef.current,
        startFen: startFenRef.current,
      });
      console.log('[ChessGame] Persisted game state to DB');
    } catch (error) {
      console.error('[ChessGame] Failed to persist game state:', error);
    }
  }, [gameId, hasLoadedPersistedState, isOnline, playerColor, user, persistLocalSnapshot]);

  useEffect(() => {
    if (hasLoadedPersistedState) return;

    let isMounted = true;
    const loadState = async () => {
      // 1) Prefer localStorage (instant, works offline / guest)
      const local = loadLocalGame(gameId);
      if (local) {
        const normalizedHistory = normalizeMoveHistory(local.moveHistory);
        const restoredGame = buildGameFromHistory(normalizedHistory, local.fen, {
          variant: local.variant,
          startFen: local.startFen,
        });
        if (!isMounted) return;
        if (local.variant) variantRef.current = local.variant;
        if (local.startFen) startFenRef.current = local.startFen;

        setGame(restoredGame);
        setMoveHistory(normalizedHistory);
        if (local.playerColor) setPlayerColor(local.playerColor);
        if (local.boardOrientation) setBoardOrientation(local.boardOrientation);
        if (local.customElo != null) setCustomElo(local.customElo);
        if (local.hasResigned) setHasResigned(true);
        const bot = resolveBotFromPersisted(local, selectedBotRef.current);
        if (bot) setSelectedBot(bot);

        setHasLoadedPersistedState(true);
        console.log('[ChessGame] Loaded game state from localStorage');
        return;
      }

      // 2) Fall back to DB when logged in
      if (!user || !isOnline) {
        if (isMounted) setHasLoadedPersistedState(true);
        return;
      }

      try {
        const match = await api.getLocalGameByCode(user.username, gameId);
        if (!isMounted) return;

        if (!match) {
          setHasLoadedPersistedState(true);
          return;
        }

        const normalizedHistory = normalizeMoveHistory(match.move_history);
        // A chess960 game can only be replayed from the shuffled start stored with it.
        if (match.variant) variantRef.current = match.variant;
        if (match.start_fen) startFenRef.current = match.start_fen;
        const restoredGame = match.fen
          ? buildGameFromHistory(normalizedHistory, match.fen, {
            variant: match.variant,
            startFen: match.start_fen,
          })
          : buildGameFromHistory(normalizedHistory);

        setGame(restoredGame);
        setMoveHistory(normalizedHistory);

        // The saved row keeps the seats and the opponent's name. Restore the
        // player's colour and the bot they picked, so a game resumed from the
        // server does not fall back to the default bot (Nelson).
        const myId = user?.id != null ? String(user.id) : null;
        const isWhiteSeat = myId != null && String(match.white_player_id) === myId;
        const isBlackSeat = myId != null && String(match.black_player_id) === myId;
        const restoredColor = isWhiteSeat ? 'w' : isBlackSeat ? 'b' : null;
        if (restoredColor) {
          setPlayerColor(restoredColor);
          playerColorRef.current = restoredColor;
          const restoredOrientation = restoredColor === 'w' ? 'white' : 'black';
          setBoardOrientation(restoredOrientation);
          boardOrientationRef.current = restoredOrientation;

          const opponentName = restoredColor === 'w'
            ? match.black_player_name
            : match.white_player_name;
          const restoredBot = botFromStoredName(opponentName);
          if (restoredBot) {
            setSelectedBot(restoredBot);
            // Set the ref now: the mirror below must save the real opponent.
            selectedBotRef.current = restoredBot;
            if (restoredBot.id === 'custom') {
              setCustomElo(restoredBot.rating);
              customEloRef.current = restoredBot.rating;
            }
          }
        }

        setHasLoadedPersistedState(true);
        // Mirror into localStorage for next refresh, now with the real opponent.
        persistLocalSnapshot(restoredGame, normalizedHistory);
        console.log('[ChessGame] Loaded game state from database');
      } catch (error) {
        console.error('[ChessGame] Failed to load saved game state:', error);
        if (isMounted) setHasLoadedPersistedState(true);
      }
    };

    loadState();
    return () => {
      isMounted = false;
    };
  }, [gameId, hasLoadedPersistedState, user, isOnline, persistLocalSnapshot]);

  useEffect(() => {
    if (moveHistory.length === 0 && selectedBot) {
      setBotMessage(getRandomQuote(selectedBot, 'start'));
    }
  }, [selectedBot, moveHistory.length]);

  useEffect(() => {
    if (!onUiStateChange) return;
    onUiStateChange({
      isThinking,
      canUndo: moveHistory.length >= 2,
      gameStatus: getGameStatus,
      botMessage,
      selectedBot,
    });
  }, [isThinking, moveHistory.length, getGameStatus, onUiStateChange, botMessage, selectedBot]);

  const makeAIMove = useCallback(async () => {
    if (
      gameRef.current.isGameOver() ||
      isThinkingRef.current ||
      botApplyPendingRef.current ||
      engineErrorRef.current
    ) {
      return;
    }

    setIsThinking(true);
    isThinkingRef.current = true;

    let bot = selectedBotRef.current;
    if (bot.id === 'custom') {
      bot = createCustomBot(customEloRef.current);
    } else {
      // Phase bots (e.g. Saitama) awaken mid-game once the opponent captures a
      // piece or gives check, so the effective strength comes from the history.
      bot = resolveActiveBot(bot, {
        moveHistory: moveHistoryRef.current,
        playerColor: playerColorRef.current,
      });
    }

    const fen = gameRef.current.fen();
    if (!bot.isCoach) setBotMessage(getRandomQuote(bot, 'thinking'));

    // True only when a move application was scheduled; the finally block must
    // not release the thinking state while an application is still pending.
    let moveScheduled = false;

    try {
      const response = await api.getEngineMove({
        fen,
        bot: {
          name: bot.name,
          depth: bot.depth,
          nodes: bot.nodes,
          blunderChance: bot.blunderChance,
          missedTacticsChance: bot.missedTacticsChance,
          maxStrength: bot.maxStrength,
          scriptedOpening: bot.scriptedOpening,
          playStyle: bot.playStyle,
          brilliant: bot.brilliant,
          stall: bot.stall,
          mimic: bot.mimic,
        },
        debug: settingsRef.current.debugMode,
        // The server enables Stockfish's chess960 mode and skips its
        // standard-chess bot personalities for these positions.
        chess960: variantRef.current === VARIANT_CHESS960,
        history: toSanHistory(moveHistoryRef.current, variantRef.current, startFenRef.current),
      });

      const { bestMove, brilliant: playedBrilliant, refusedEnding, mimic: mimicInfo, debugInfo: newDebugInfo } = response;

      busyRetryCountRef.current = 0;
      setEngineError(null);

      if (newDebugInfo && settingsRef.current.debugMode) {
        setDebugInfo(newDebugInfo);
      }

      if (bestMove) {
        const history = Array.isArray(moveHistoryRef.current) ? moveHistoryRef.current : [];
        const newGame = buildGameFromHistory(history, fen, {
          variant: variantRef.current,
          startFen: startFenRef.current,
        });
        const moveResult = applyEngineMove(newGame, bestMove);

        if (!moveResult) {
          console.warn('[ChessGame] Engine move could not be applied:', bestMove);
          setIsThinking(false);
          isThinkingRef.current = false;
          return;
        }

        // A move is scheduled: keep the thinking state on until it is applied,
        // so the bot-turn effect cannot request a second move in between.
        moveScheduled = true;
        botApplyPendingRef.current = true;
        setTimeout(() => {
          botApplyPendingRef.current = false;

          // Skip stale applies: the board must still be on the position this
          // move was computed for when the application finally runs.
          if (gameRef.current.fen() !== fen) {
            console.warn('[ChessGame] Skipping stale engine move for position:', fen);
            setIsThinking(false);
            isThinkingRef.current = false;
            return;
          }

          if (moveResult.captured) haptics.capture(); else haptics.move();
          setGame(newGame);
          const nextHistory = [...history, moveResult];
          setMoveHistory(nextHistory);
          persistGame(newGame, nextHistory);

          if (!bot.isCoach) {
            if (newGame.isCheckmate()) {
              setBotMessage(getRandomQuote(bot, "win"));
            } else if (newGame.isDraw()) {
              setBotMessage(getRandomQuote(bot, "draw"));
            } else if (newGame.inCheck()) {
              setBotMessage(getRandomQuote(bot, "check"));
            } else if (moveResult.captured) {
              setBotMessage(getRandomQuote(bot, "capture"));
            } else if (refusedEnding) {
              // Stallfish declined an ending (mate, stalemate, draw, ...)
              // the engine wanted to play.
              const stallQuote = getRandomQuote(bot, "stall");
              if (stallQuote) setBotMessage(stallQuote);
            } else if (playedBrilliant) {
              const brilliantQuote = getRandomQuote(bot, "brilliant");
              if (brilliantQuote) setBotMessage(brilliantQuote);
            } else if (mimicInfo) {
              if (mimicInfo.mode === "style") {
                // Announce the switch to the user's style once, when it happens.
                if (lastMimicModeRef.current !== "style") {
                  lastMimicModeRef.current = "style";
                  const styleQuote = getRandomQuote(bot, "styleShift");
                  if (styleQuote) setBotMessage(styleQuote);
                }
              } else if (Math.random() < 0.15) {
                lastMimicModeRef.current = "mirror";
                const mirrorQuote = getRandomQuote(bot, "mirror");
                if (mirrorQuote) setBotMessage(mirrorQuote);
              }
            } else if (Math.random() < 0.15) {
              const categories = ["thinking", "blunder", "goodMove"];
              setBotMessage(getRandomQuote(bot, categories[Math.floor(Math.random() * categories.length)]));
            }
          }

          // The bot move is now committed; release the thinking state only here.
          setIsThinking(false);
          isThinkingRef.current = false;
        }, 50);
      }
    } catch (err) {
      console.error('[ChessGame] Engine error:', err);
      busyRetryCountRef.current = (busyRetryCountRef.current || 0) + 1;
      if (busyRetryCountRef.current >= 3) {
        engineErrorRef.current = true;
        setEngineError(err.message || 'Failed to connect to chess engine');
      } else {
        setEngineError(tNow('Engine error (attempt {attempt}/3): {message}', { attempt: busyRetryCountRef.current, message: err.message }));
      }
    } finally {
      if (!moveScheduled) {
        setIsThinking(false);
        isThinkingRef.current = false;
      }
    }
  }, [triggerAnimation, persistGame]);

  useEffect(() => {
    if (!game || !hasLoadedPersistedState) return;
    if (game.turn() !== playerColor && !game.isGameOver() && !isThinking && !hasResigned) {
      const timer = setTimeout(() => {
        if (
          gameRef.current &&
          gameRef.current.turn() !== playerColor &&
          !gameRef.current.isGameOver() &&
          !isThinkingRef.current &&
          !botApplyPendingRef.current
        ) {
          makeAIMove();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [game, playerColor, isThinking, makeAIMove, hasLoadedPersistedState, hasResigned]);

  const saveGameToDatabase = useCallback(async (reason, winner) => {
    let result;
    if (reason === 'resigned') {
      result = winner;
    } else if (game.isCheckmate()) {
      result = game.turn() === 'w' ? 'black' : 'white';
    } else if (game.isDraw()) {
      result = 'draw';
    } else {
      result = 'unknown';
    }

    // Local persistence first so finished games don't re-open as active on refresh
    finishedRef.current = true;
    persistLocalSnapshot(game, moveHistory, {
      result: reason === 'resigned' ? 'resigned' : result,
      hasResigned: reason === 'resigned',
    });
    markLocalGameFinished(gameId, reason === 'resigned' ? 'resigned' : result);

    if (!isOnline || !user) return;

    try {
      const bot = selectedBotRef.current;
      const botName = bot.id === 'custom' ? `Custom Bot (${customEloRef.current})` : bot.name;
      const botElo = bot.id === 'custom' ? customEloRef.current : bot.rating;

      const storedHistory = toStoredMoveHistory(moveHistory);

      await api.saveGame({
        gameCode: gameId,
        moveHistory: storedHistory,
        result,
        gameMode: 'local',
        userId: user.id,
        opponentName: botName,
        opponentElo: botElo,
        playerColor: playerColor === 'w' ? 'white' : 'black',
        finalFen: game.fen(),
      });

      console.log('✅ Game saved to database');
    } catch (error) {
      console.error('🔸 Failed to save game:', error);
    }
  }, [game, gameId, moveHistory, isOnline, user, playerColor, persistLocalSnapshot]);

  useEffect(() => {
    if (getGameStatus !== 'playing' && !hasResigned && moveHistory.length > 0) {
      let result;
      if (game.isCheckmate()) {
        result = game.turn() === 'w' ? 'black' : 'white';
      } else if (game.isDraw()) {
        result = 'draw';
      } else {
        result = 'unknown';
      }
      saveGameToDatabase('game_end', result);
    }
  }, [getGameStatus, hasResigned, moveHistory.length, game, saveGameToDatabase]);

  const requestCoachingFeedback = useCallback(async (fenBefore, move, history) => {
    if (!selectedBotRef.current.isCoach) return;
    // The coach's server-side analysis assumes ordinary chess, so it stays
    // quiet in chess960 instead of failing on every move.
    if (variantRef.current === VARIANT_CHESS960) return;
    if (!user) {
      navigate('/login');
      return;
    }
    
    setIsCoachingLoading(true);
    setBotMessage('Analyzing your move...');
    try {
      const feedback = await getCoachingFeedback(
        fenBefore,
        move,
        toSanHistory(history),
        (streamedText) => {
          setBotMessage(streamedText);
        },
      );
      if (feedback) {
        setBotMessage(feedback);
        setCoachingTip(feedback);
      }
    } catch (error) {
      console.error('[ChessGame] Coaching feedback error:', error);
      if (error.status === 401 || error.status === 403 || error.message?.toLowerCase().includes('log in') || error.message?.toLowerCase().includes('auth')) {
        navigate('/login');
      } else {
        setBotMessage('Analysis unavailable');
      }
    } finally {
      setIsCoachingLoading(false);
    }
  }, [user, navigate]);

  const resolvePromotion = useCallback((from, to, pieceType) => {
    const isPawn = pieceType === 'p';
    if (!isPawn) return null;

    const promotionRank = (from[1] === '7' && to[1] === '8') || (from[1] === '2' && to[1] === '1');
    if (!promotionRank) return null;

    if (settingsRef.current.autoQueen) {
      return 'q';
    }

    const selection = window.prompt('Promote to (q, r, b, n):', 'q');
    const choice = (selection || 'q').toLowerCase();
    if (['q', 'r', 'b', 'n'].includes(choice)) {
      return choice;
    }
    return 'q';
  }, []);

  // Premoves may be queued whenever the setting is on and the game is live;
  // they are applied only once the turn returns (see the effect below).
  const premovesAvailable = Boolean(
    settings.enablePremoves && game && !hasResigned && !game.isGameOver(),
  );
  const { premove, queuePremove, clearPremove } = usePremove({
    enabled: premovesAvailable,
    resetKey: gameId,
  });

  const handlePieceDrop = useCallback((from, to, promotionOverride) => {
    if (game.isGameOver() || hasResigned) return false;

    const moving_piece = game.get(from);
    if (!moving_piece || moving_piece.color !== playerColor) return false;

    // Off-turn: queue the move as a premove instead of playing it.
    if (game.turn() !== playerColor) {
      if (!premovesAvailable) return false;
      if (queuePremove(from, to, promotionOverride)) {
        haptics.select();
        setSelectedSquare(null);
        setPossibleMoves([]);
      }
      return false;
    }

    if (isThinking) return false;

    const promotion = promotionOverride || resolvePromotion(from, to, moving_piece.type);
    const moveAttempt = {
      from,
      to,
      promotion: promotion || 'q',
    };

    try {
      const gameCopy = cloneGame(game, variantRef.current);
      const move = gameCopy.move(moveAttempt);

      if (move) {
        const fenBefore = game.fen();
        setGame(gameCopy);
        const nextHistory = [...moveHistory, move];
        setMoveHistory(nextHistory);
        persistGame(gameCopy, nextHistory);
        haptics.move();
        setSelectedSquare(null);
        setPossibleMoves([]);

        const baseBot = selectedBotRef.current;
        const botColor = playerColor === 'w' ? 'b' : 'w';
        const awakenedNow =
          Boolean(baseBot?.awakening) &&
          !hasProvocationTriggered(moveHistory, botColor) &&
          hasProvocationTriggered(nextHistory, botColor);
        const bot = resolveActiveBot(baseBot, { moveHistory: nextHistory, playerColor });
        if (gameCopy.isCheckmate()) setBotMessage(getRandomQuote(bot, 'lose'));
        else if (gameCopy.isDraw()) setBotMessage(getRandomQuote(bot, 'draw'));
        else if (awakenedNow) setBotMessage(getRandomQuote(bot, 'awakened'));
        else if (move.captured) setBotMessage(getRandomQuote(bot, 'capture'));

        playSoundEffect(settingsRef.current, { type: move.captured ? 'capture' : 'move' });
        if (gameCopy.inCheck()) playSoundEffect(settingsRef.current, { type: 'check' });

        requestCoachingFeedback(fenBefore, move.san, nextHistory);
        return true;
      }
    } catch (e) {
      console.error("Invalid move", e);
    }

    return false;
  }, [game, playerColor, isThinking, hasResigned, premovesAvailable, queuePremove, requestCoachingFeedback, resolvePromotion, moveHistory, persistGame]);

  // Apply a queued premove once the turn returns; an illegal premove (the
  // opponent's reply changed the position) is discarded instead of played.
  useEffect(() => {
    if (!premove || !premovesAvailable) return;
    if (game.turn() !== playerColor || isThinking || game.isGameOver() || hasResigned) return;
    clearPremove();
    if (!isPremoveLegal(game.fen(), premove)) return;
    handlePieceDrop(premove.from, premove.to, premove.promotion);
  }, [premove, premovesAvailable, game, playerColor, isThinking, hasResigned, handlePieceDrop, clearPremove]);

  const canDragPiece = useCallback((pieceType, square) => {
    if (game.isGameOver() || hasResigned) return false;
    const piece = game.get(square);
    if (!piece || piece.color !== playerColor || pieceType?.[0] !== playerColor) return false;
    if (game.turn() === playerColor) return !isThinking;
    // Allow queueing a premove on the opponent's turn.
    return premovesAvailable;
  }, [game, playerColor, isThinking, hasResigned, premovesAvailable]);

  const onSquareClick = useCallback(
    (square) => {
      const isPlayerTurn = game.turn() === playerColor;
      if (game.isGameOver() || hasResigned) return;
      if (isPlayerTurn && isThinking) return;
      if (!isPlayerTurn && !premovesAvailable) return;

      const piece = game.get(square);

      // 1. Move logic: with a selection, a legal target plays the move, or
      //    queues a premove when it is the opponent's turn. This is checked
      //    before selection because in chess960 castling is the one legal
      //    move whose target holds one of your own pieces: the king moves
      //    onto its rook.
      if (selectedSquare && possibleMoves.includes(square)) {
        handlePieceDrop(selectedSquare, square);
        return;
      }

      // 2. Selection: clicking our own piece selects it.
      if (piece && piece.color === playerColor) {
        if (square === selectedSquare) {
          setSelectedSquare(null);
          setPossibleMoves([]);
          return;
        }
        setSelectedSquare(square);
        haptics.select();
        // On the opponent's turn the rules engine has no moves for our pieces,
        // so preview premove targets from the player's own perspective.
        const moves = isPlayerTurn
          ? game.moves({ square, verbose: true }).map((m) => m.to)
          : premoveTargets(game.fen(), playerColor, square);
        setPossibleMoves(moves);
        return;
      }

      // 3. Deselect if clicking anywhere else or an invalid move.
      setSelectedSquare(null);
      setPossibleMoves([]);
    },
    [game, playerColor, selectedSquare, possibleMoves, isThinking, hasResigned, premovesAvailable, handlePieceDrop]
  );

  const handleNewGame = useCallback(() => {
    const newId = generateGameId();
    suppressPersistRef.current = true;
    finishedRef.current = false;
    clearLocalGame(gameId);
    setGameId(newId);
    navigate('/game/' + newId + '?mode=local', { replace: true });
    // A new chess960 game starts from a freshly shuffled position.
    if (variantRef.current === VARIANT_CHESS960) {
      startFenRef.current = chess960StartFen(randomChess960Index());
    }
    const newGame = createGame(startFenRef.current, variantRef.current);
    setGame(newGame);
    setMoveHistory([]);
    setSelectedSquare(null);
    setPossibleMoves([]);
    setIsThinking(false);
    setBotMessage(getRandomQuote(selectedBot, 'start'));
    setCoachingTip(null);
    setHasResigned(false);
    setHasLoadedPersistedState(true);
    setEngineError(null);
    engineErrorRef.current = false;
    busyRetryCountRef.current = 0;
    lastMimicModeRef.current = null;
    // Allow persistence for the new game after state settles
    setTimeout(() => {
      suppressPersistRef.current = false;
      saveLocalGame({
        gameId: newId,
        fen: newGame.fen(),
        moveHistory: [],
        playerColor: playerColorRef.current,
        boardOrientation: boardOrientationRef.current,
        variant: variantRef.current,
        startFen: startFenRef.current,
        botId: selectedBotRef.current?.id,
        botName: selectedBotRef.current?.name,
        customElo: customEloRef.current,
        result: 'in_progress',
      });
    }, 0);
  }, [selectedBot, gameId, navigate]);

  const handleResign = useCallback(() => {
    if (hasResigned || game.isGameOver()) return;
    setHasResigned(true);
    setBotMessage(
      getRandomQuote(
        resolveActiveBot(selectedBot, { moveHistory: moveHistoryRef.current, playerColor }),
        'win',
      ),
    );
    // Player resigned → opponent (bot) wins
    const winner = playerColor === 'w' ? 'black' : 'white';
    saveGameToDatabase('resigned', winner);
  }, [hasResigned, game, selectedBot, saveGameToDatabase, playerColor]);

  const handleUndo = useCallback(() => {
    const gameCopy = buildGameFromHistory(moveHistory, game.fen(), {
      variant: variantRef.current,
      startFen: startFenRef.current,
    });
    gameCopy.undo();
    gameCopy.undo();
    setGame(gameCopy);
    const nextHistory = gameCopy.history({ verbose: true });
    setMoveHistory(nextHistory);
    persistGame(gameCopy, nextHistory);
    setSelectedSquare(null);
    setPossibleMoves([]);
    clearPremove();
    lastMimicModeRef.current = null;
  }, [game, moveHistory, persistGame, clearPremove]);

  const handleFlipBoard = useCallback(() => {
    const newOrientation = boardOrientation === 'white' ? 'black' : 'white';
    setBoardOrientation(newOrientation);
    boardOrientationRef.current = newOrientation;
    // Flipping the board changes only the viewer's perspective. The player's
    // assigned color and turn ownership must remain fixed for the game.
    if (game) {
      persistLocalSnapshot(game, moveHistory);
    }
  }, [boardOrientation, game, moveHistory, persistLocalSnapshot]);

  const handleSelectBot = useCallback((bot) => {
    setSelectedBot(bot);
    setBotMessage(getRandomQuote(bot, "start"));
  }, []);

  const handleGetHint = useCallback(async () => {
    if (!settingsRef.current.showHints) return;
    if (game.isGameOver() || isThinking) return;
    
    setHintMove(null);
    
    try {
      const response = await api.getEngineMove({
        fen: game.fen(),
        bot: { name: 'Hint', depth: 8, nodes: 5000 },
        chess960: variantRef.current === VARIANT_CHESS960,
        debug: false,
      });

      if (response && response.bestMove) {
        const coords = getMoveCoords(game, response.bestMove);
        if (coords) {
          setHintMove({ from: coords.from, to: coords.to });
          setTimeout(() => setHintMove(null), 3000);
        }
      }
    } catch (err) {
      console.error('[ChessGame] Hint error:', err);
    }
  }, [game, isThinking]);

  useImperativeHandle(
    ref,
    () => ({
      newGame: handleNewGame,
      undo: handleUndo,
      flipBoard: handleFlipBoard,
      hint: handleGetHint,
      resign: handleResign,
      getStatus: () => getGameStatus,
    }),
  );

  if (!game) {
    return (
      <div className="chess-game-error">
        <div className="error-message">
          <h2>{t("⚠️ Game Initialization Error")}</h2>
          <p>{t("Failed to initialize the chess game. Please refresh the page.")}</p>
          <button
            onClick={() => window.location.reload()}
            className="retry-button"
          >
            {t("Refresh Page")}</button>
        </div>
      </div>
    );
  }

  // Memoised: the board skips repainting when none of these inputs changed,
  // which is most of the time during a bot game (thinking, chat, reactions).
  const customSquareStyles = useMemo(() => {
    const styles = settings.highlightMoves ? lastMoveSquareStyles(moveHistory, game) : {};

    if (settings.highlightMoves) {
      if (selectedSquare) {
        styles[selectedSquare] = {
          backgroundColor: 'rgba(247, 247, 105, 0.5)',
        };
      }

      possibleMoves.forEach((square) => {
        const piece = game.get(square);
        styles[square] = {
          background: piece
            ? 'radial-gradient(circle, rgba(0, 0, 0, 0.1) 85%, transparent 85%)'
            : 'radial-gradient(circle, rgba(0, 0, 0, 0.1) 25%, transparent 25%)',
          borderRadius: '50%',
        };
      });
    }

    if (game.inCheck()) {
      const kingSquare = findKingSquare(game, game.turn());
      if (kingSquare) {
        styles[kingSquare] = {
          backgroundColor: 'rgba(255, 0, 0, 0.5)',
        };
      }
    }

    if (hintMove && settings.showHints) {
      styles[hintMove.from] = {
        backgroundColor: 'rgba(0, 255, 0, 0.5)',
      };
      styles[hintMove.to] = {
        backgroundColor: 'rgba(0, 255, 0, 0.5)',
      };
    }

    if (premove) {
      styles[premove.from] = {
        backgroundColor: 'rgba(155, 199, 0, 0.55)',
      };
      styles[premove.to] = {
        backgroundColor: 'rgba(155, 199, 0, 0.55)',
      };
    }

    return styles;
  }, [settings.highlightMoves, settings.showHints, moveHistory, game, selectedSquare, possibleMoves, hintMove, premove]);

  const displayBot = resolveActiveBot(selectedBot, { moveHistory, playerColor });

  // Bot games don't show Elo: your rating isn't on the line here and the bot's
  // strength is picked from the roster, so both player rows stay rating-free.
  const player = { name: 'You', avatar: '👤', isBot: false, color: playerColor, isCoach: false };
  const bot = { name: displayBot?.id === 'custom' ? 'Custom Bot' : displayBot?.name, avatar: displayBot?.avatar, isBot: true, color: playerColor === 'w' ? 'b' : 'w', botColor: displayBot?.color, isCoach: displayBot?.isCoach };
  const topPlayer = boardOrientation === 'white'
    ? (playerColor === 'w' ? bot : player)
    : (playerColor === 'w' ? player : bot);
  const bottomPlayer = boardOrientation === 'white'
    ? (playerColor === 'w' ? player : bot)
    : (playerColor === 'w' ? bot : player);

  return (
    <div className="chess-game">
      <GameResultDialog
        gameId={gameId}
        outcome={botGameOutcome(game, playerColor, hasResigned)}
        onRematch={onRematch}
        onChangeOpponent={onChangeOpponent}
        reviewUrl={user && isOnline ? `/review/${encodeURIComponent(gameId)}` : undefined}
        showSignupNudge={!user}
      />
      <div className="game-container">
          <div className="board-section">
            <PlayerBar
              {...topPlayer}
              isActive={game.turn() === topPlayer.color}
              capturedPieces={capturedPieces[topPlayer.color === 'w' ? 'b' : 'w']}
            />
            <div className="board-wrapper">
              <ChessBoard
                position={game}
                onSquareClick={onSquareClick}
                onPieceDrop={handlePieceDrop}
                canDragPiece={canDragPiece}
                boardOrientation={boardOrientation}
                customSquareStyles={customSquareStyles}
                showCoordinates={settings.showCoordinates}
                enableDrawing={settings.enableDrawing}
                boardTheme={settings.boardTheme}
              />
              {animatingPieces.map((anim) => (
                <AnimatedPiece
                  key={anim.id}
                  piece={anim.piece}
                  fromSquare={anim.fromSquare}
                  toSquare={anim.toSquare}
                  boardOrientation={boardOrientation}
                  captured={anim.captured}
                  onComplete={() => removeAnimation(anim.id)}
                />
              ))}
              {showVictory && (
                <div className="victory-burst" role="status" aria-live="polite">
                  <span className="victory-spark" />
                  <span className="victory-text">{t("Checkmate!")}</span>
                </div>
              )}
            </div>
            <PlayerBar
              {...bottomPlayer}
              isActive={game.turn() === bottomPlayer.color}
              capturedPieces={capturedPieces[bottomPlayer.color === 'w' ? 'b' : 'w']}
            />
            <GameStatus engineError={engineError} />
            {settings.debugMode && (
              <DebugPanel debugInfo={debugInfo} isThinking={isThinking} />
            )}
          </div>

          <div className="sidebar">
            <div className="sidebar-header">
              {/* Game routes hide the app chrome, so the game panel carries its
                  own way back rather than leaving the browser's Back as the
                  only exit. The game itself stays saved where it is. */}
              <button
                type="button"
                className="game-home-btn"
                onClick={() => { haptics.button(); navigate('/home'); }}
              >
                <House size={15} aria-hidden="true" />
                <span>{t("Home")}</span>
              </button>
              <span className="game-id-label" title={t("Game ID")}>{t("Game")}{' '}{gameId}</span>
            </div>
            <GameControls
              gameStatus={getGameStatus}
              turn={game.turn()}
              playerColor={playerColor}
              selectedBot={displayBot}
              botMessage={botMessage}
              onNewGame={handleNewGame}
              onUndo={handleUndo}
              onFlipBoard={handleFlipBoard}
              onGetHint={handleGetHint}
              onResign={handleResign}
              isThinking={isThinking}
              canUndo={moveHistory.length >= 2}
              showHints={settings.showHints}
            />

            {selectedBot.isCoach && (
              <CoachingTip
                tip={coachingTip}
                isLoading={isCoachingLoading}
                onDismiss={() => setCoachingTip(null)}
              />
            )}
            <MoveHistory history={moveHistory} />
          </div>
      </div>

    </div>
  );
}

export default forwardRef(ChessGame);