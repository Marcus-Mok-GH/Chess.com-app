import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import ChessGame from '../components/ChessGame';
import { useSettings } from '../contexts/SettingsContext';
import { useUser } from '../contexts/UserContext';
import { useT } from '../i18n/I18nContext';
import GameBottomBar from '../components/GameBottomBar';
import PlayModeSelect from '../components/PlayModeSelect';
import PlaySetup from '../components/PlaySetup';
import { BOTS, botFromStoredName, botRequiresSubscription, canAccessBot, createCustomBot } from '../engine/bots/bots';
import { getSubscription } from '../engine/coach/coachAI';
import { generateGameId } from '../engine/game/gameId';
import { VARIANT_STANDARD, VARIANT_CHESS960 } from '../engine/game/gameFactory';
import { Chess } from 'chess.js';
import { chess960StartFen, randomChess960Index } from '../engine/chess960/positions';
import { resolvePlayerColor } from '../utils/playerColor';
import api from '../services/api';
import {
  loadLocalGame,
  saveLocalGame,
  clearLocalGame,
} from '../utils/gamePersistence';

import './Play.css';

const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function isValidFen(fen) {
  try {
    // eslint-disable-next-line no-new
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

function botFromSetup(setup) {
  if (!setup) return BOTS.find((b) => b.id === 'nelson') || BOTS[0];
  if (setup.selectedBot) return setup.selectedBot;
  if (setup.botId === 'custom') return createCustomBot(setup.customElo ?? 1000);
  if (setup.botId) return BOTS.find((b) => b.id === setup.botId) || BOTS[0];
  // Older records, or a server save, can hold only the opponent's name.
  const byName = botFromStoredName(setup.botName);
  if (byName) return byName;
  return BOTS.find((b) => b.id === 'nelson') || BOTS[0];
}

/**
 * Play tab page. Starts on the Bots vs Online choice (PlayModeSelect); once
 * Bots is picked — or a local game is resumed from a link — it runs the
 * existing computer setup (PlaySetup) and local game flow.
 *
 * @param {object} [props]
 * @param {string|null} [props.initialGameId] - Resume this local game directly.
 * @param {object|null} [props.initialSetup] - Bot/color state for a resumed game.
 */
export default function Play({ initialGameId = null, initialSetup = null }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const t = useT();
  const { settings } = useSettings();
  const { user, isLoggedIn, isOnline } = useUser();
  const [hasSubscription, setHasSubscription] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) {
      setHasSubscription(false);
      return undefined;
    }
    let cancelled = false;
    getSubscription()
      .then((data) => {
        if (!cancelled) setHasSubscription(Boolean(data?.subscription?.active));
      })
      .catch(() => {
        if (!cancelled) setHasSubscription(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, user?.id]);

  const resumedFromStorage = useMemo(
    () => (initialGameId ? loadLocalGame(initialGameId) : null),
    [initialGameId],
  );

  const effectiveGameId = initialGameId ? String(initialGameId).toUpperCase() : null;

  const mergedSetup = useMemo(() => {
    if (initialSetup?.selectedBot || initialSetup?.playerColor) {
      return {
        selectedBot: initialSetup.selectedBot,
        customElo: initialSetup.customElo,
        playerColor: initialSetup.playerColor,
        variant: initialSetup.variant,
        startFen: initialSetup.startFen,
      };
    }
    if (resumedFromStorage) {
      return {
        selectedBot: botFromSetup(resumedFromStorage),
        customElo: resumedFromStorage.customElo ?? 1000,
        playerColor: resumedFromStorage.playerColor || 'w',
        variant: resumedFromStorage.variant,
        startFen: resumedFromStorage.startFen,
      };
    }
    return null;
  }, [initialSetup, resumedFromStorage]);

  const [phase, setPhase] = useState(effectiveGameId ? 'game' : 'setup');
  // null → show the Bots / Online choice; 'bots' → the computer setup screen.
  // Games resumed from a link skip the choice so New Game returns to bot setup.
  const [playMode, setPlayMode] = useState(effectiveGameId ? 'bots' : null);
  const [playerColor, setPlayerColor] = useState(mergedSetup?.playerColor || 'w');
  const [variant, setVariant] = useState(mergedSetup?.variant || VARIANT_STANDARD);
  // The shuffled position drawn for the game being started; kept in state so
  // the game can be mounted in place, not only through navigation state.
  const [startFen, setStartFen] = useState(mergedSetup?.startFen ?? null);
  const [customElo, setCustomElo] = useState(mergedSetup?.customElo ?? 1000);
  const [selectedBot, setSelectedBot] = useState(() => {
    if (mergedSetup?.selectedBot) return mergedSetup.selectedBot;
    // The landing page's bot cards link here with ?quick=1&bot=<id> and expect
    // that opponent. Premium bots stay behind the paywall: a hand-typed id must
    // not unlock them, so those links fall back to the default opponent.
    const requestedId = searchParams.get('bot');
    const requestedBot = requestedId ? BOTS.find((b) => b.id === requestedId) : null;
    const quickBotLink =
      !initialGameId && searchParams.get('quick') === '1' && requestedBot;
    if (quickBotLink && !botRequiresSubscription(requestedBot)) return requestedBot;
    return BOTS.find((b) => b.id === 'nelson') || BOTS[0];
  });
  const [activeGameId, setActiveGameId] = useState(effectiveGameId);

  // The landing hero's "Play a Bot" links here with ?quick=1: the visitor has
  // already chosen a bot game, so skip the Bots/Online chooser and the long
  // opponent/setup card and put them straight on a board against the default
  // opponent. The full setup stays one tap away (New in the game bar, and the
  // Play tab).
  const quickStart = !initialGameId && searchParams.get('quick') === '1';
  // Optional starting position passed by the landing board: the visitor's first
  // move, so the bot game continues from that position instead of a fresh one.
  const fenParam = searchParams.get('fen');
  const quickStartFen =
    quickStart && fenParam && isValidFen(fenParam) ? fenParam : null;
  const [quickStarting, setQuickStarting] = useState(quickStart);
  const quickStartedRef = useRef(false);

  const boardOrientation = useMemo(
    () => (playerColor === 'w' ? 'white' : 'black'),
    [playerColor],
  );

  useEffect(() => {
    // Start at once rather than waiting on the session check: a visitor must
    // never be parked on a loading card because the account API is slow or
    // down. A signed-in visitor already has their user from SSR/localStorage,
    // so their game is still recorded against their account.
    if (!quickStart || quickStartedRef.current) return;
    // The ref keeps the start idempotent against re-renders and StrictMode.
    quickStartedRef.current = true;
    startGame(generateGameId(), true, quickStartFen).finally(() => setQuickStarting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickStart]);

  async function startGame(startGameId, replace = false, overrideStartFen = null) {
    const gameId = startGameId;
    // 'random' resolves to a concrete color at start (rerolled on every New Game)
    const resolvedColor = resolvePlayerColor(playerColor);
    // A chess960 game draws one of the 960 starting positions now; the game
    // keeps it for its whole lifetime. An override (e.g. the visitor's first
    // move from the landing board) takes precedence and starts the game from
    // that position instead.
    const startFen =
      overrideStartFen ||
      (variant === VARIANT_CHESS960 ? chess960StartFen(randomChess960Index()) : null);
    setStartFen(startFen);
    const startingFen = startFen || STANDARD_START_FEN;
    if (!user) {
        // Seed localStorage so a mid-game refresh restores setup + empty board
      saveLocalGame({
        gameId,
        fen: startingFen,
        variant,
        startFen,
        moveHistory: [],
        playerColor: resolvedColor,
        boardOrientation: resolvedColor === 'w' ? 'white' : 'black',
        botId: selectedBot.id,
        botName: selectedBot.id === 'custom' ? `Custom Bot (${customElo})` : selectedBot.name,
        customElo,
        result: 'in_progress',
      });

      navigate(`/game/${gameId}?mode=local`, {
        replace,
        state: {
          selectedBot,
          customElo,
          playerColor: resolvedColor,
          variant,
          startFen,
        },
      });

      setActiveGameId(gameId);
      setPhase('game');
      return;
    }

    if (!isOnline) {
      window.alert('You are offline. Game progress will be saved locally on this device.');
    }


    const botName = selectedBot.id === 'custom' ? `Custom Bot (${customElo})` : selectedBot.name;
    const botElo = selectedBot.id === 'custom' ? customElo : selectedBot.rating;

    saveLocalGame({
      gameId,
      fen: startingFen,
      variant,
      startFen,
      moveHistory: [],
      playerColor: resolvedColor,
      boardOrientation: resolvedColor === 'w' ? 'white' : 'black',
      botId: selectedBot.id,
      botName,
      customElo,
      result: 'in_progress',
    });

    if (isOnline) {
      try {
        await api.createLocalGame({
          gameCode: gameId,
          userId: user.id,
          username: user.username,
          opponentName: botName,
          opponentElo: botElo,
          playerColor: resolvedColor === 'w' ? 'white' : 'black',
          variant,
          startFen,
        });
      } catch (error) {
        console.error('[Play] Failed to create local game:', error);
      }
    }

    navigate(`/game/${gameId}?mode=local`, {
      replace,
      state: {
        selectedBot,
        customElo,
        playerColor: resolvedColor,
        variant,
        startFen,
      },
    });

    setActiveGameId(gameId);
    setPhase('game');
  }

  async function handleStart() {
    if (!canAccessBot(selectedBot, hasSubscription)) {
      return;
    }
    await startGame(activeGameId || generateGameId(), Boolean(activeGameId));
  }

  // Rematch from the end-of-game hub: a fresh game against the same bot, same
  // colour and variant, without bouncing through the setup screen.
  async function handleRematch() {
    if (activeGameId) clearLocalGame(activeGameId);
    const nextGameId = generateGameId();
    setActiveGameId(nextGameId);
    await startGame(nextGameId);
  }

  const gameRef = useRef(null);
  const [uiState, setUiState] = useState({
    canUndo: false,
    isThinking: false,
    gameStatus: 'playing',
    showHints: true,
  });

  function handleSetup() {
    if (activeGameId) {
      clearLocalGame(activeGameId);
    }
    setPhase('setup');
    setActiveGameId(null);
    setStartFen(null);
    navigate('/play', { replace: true });
  }

  function handleUndo() {
    gameRef.current?.undo?.();
  }

  function handleFlipBoard() {
    gameRef.current?.flipBoard?.();
  }

  function handleHint() {
    gameRef.current?.hint?.();
  }

  function handleResign() {
    gameRef.current?.resign?.();
  }

  return (
    <div className="play-page">
      {phase === 'setup' ? (
        quickStarting ? (
          <div className="play-setup">
            <div className="play-setup-card">
              <p className="play-setup-subtitle" role="status">{t("Loading...")}</p>
            </div>
          </div>
        ) : playMode === 'bots' ? (
          <PlaySetup
            selectedBot={selectedBot}
            onSelectBot={setSelectedBot}
            customElo={customElo}
            onCustomEloChange={setCustomElo}
            playerColor={playerColor}
            onSelectColor={setPlayerColor}
            variant={variant}
            onSelectVariant={setVariant}
            onStart={handleStart}
            onBack={() => setPlayMode(null)}
            isLoggedIn={isLoggedIn}
            hasSubscription={hasSubscription}
          />
        ) : (
          <PlayModeSelect
            onSelectBots={() => setPlayMode('bots')}
            onSelectOnline={() => navigate('/online')}
            onlineDisabled={!isOnline}
          />
        )
      ) : (
        <>
          <ChessGame
            key={activeGameId || effectiveGameId}
            ref={gameRef}
            initialGameId={activeGameId || effectiveGameId}
            initialSelectedBot={selectedBot}
            initialCustomElo={customElo}
            initialBoardOrientation={boardOrientation}
            initialPlayerColor={playerColor}
            initialVariant={mergedSetup?.variant || variant}
            initialStartFen={mergedSetup?.startFen || startFen}
            onUiStateChange={setUiState}
            isLoggedIn={isLoggedIn}
            onRematch={handleRematch}
            onChangeOpponent={handleSetup}
          />
          <GameBottomBar
            onNew={handleSetup}
            onUndo={handleUndo}
            onFlipBoard={handleFlipBoard}
            onHint={handleHint}
            onResign={handleResign}
            canUndo={uiState.canUndo}
            isThinking={uiState.isThinking}
            showHints={settings.showHints}
            botMessage={uiState.botMessage}
            selectedBot={uiState.selectedBot}
          />
        </>
      )}
    </div>
  );
}
