import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import LoginModal from "../components/LoginModal";
import OnlineChessGame from "../components/OnlineChessGame";
import { useSettings } from "../contexts/SettingsContext";
import { useUser } from "../contexts/UserContext";
import api from "../services/api";
import pollingService from "../services/matchmakingPolling";
import { startHeartbeat, stopHeartbeat } from "../services/presence";
import {
    clearOnlineGameState,
    clearOnlineSession,
    loadOnlineSession,
    saveOnlineSession,
} from "../utils/gamePersistence";
import { playMatchFoundSound } from "../utils/sound";

import { useMatchmaking } from "./OnlinePlay/hooks/useMatchmaking";
import LobbyUI from "./OnlinePlay/subcomponents/LobbyUI";
import { resolveOnlinePlayerColor } from "../utils/playerColor";
import {
    TIME_CONTROLS,
    DEFAULT_TIME_CONTROL,
    timeControlLabel,
    controlRating,
} from "../utils/timeControls";
import "./OnlinePlay.css";

import { resolveOnlinePlayerSeat } from "./OnlinePlay/seatResolution";
import { VARIANT_STANDARD } from '../engine/game/gameFactory';
import { useT } from '../i18n/I18nContext';
import { tNow } from '../i18n/translate';
export default function OnlinePlay() {
  const t = useT();
    const [searchParams] = useSearchParams();
    const { gameId: routeGameId } = useParams();
    const navigate = useNavigate();
    const { settings } = useSettings();
    const { user, isLoggedIn } = useUser();
    const isGuest = !isLoggedIn;

    const restoredSession = useRef(null);
    if (restoredSession.current === null) {
        restoredSession.current = loadOnlineSession();
    }
    const savedSession = restoredSession.current;

    const [view, setView] = useState(() => {
        if (routeGameId) return "playing";
        // Resume active online session after refresh when still on /online
        if (savedSession?.gameId && !routeGameId) return "playing";
        return "mode-select";
    });
    const [gameMode, setGameMode] = useState(null);
    const [gameId, setGameId] = useState(() => {
        if (routeGameId) return routeGameId.toUpperCase();
        if (savedSession?.gameId) return savedSession.gameId;
        return null;
    });
    const [playerColor, setPlayerColor] = useState(() => {
        // A route/session refresh must resolve the seat from the server.
        if (routeGameId || savedSession?.gameId) return null;
        try {
            return localStorage.getItem("last_chess_color") || null;
        } catch {
            return null;
        }
    });
    const [joinCode, setJoinCode] = useState("");
    const [selectedColor, setSelectedColor] = useState("random");
    const [selectedTimeControl, setSelectedTimeControl] = useState(
        DEFAULT_TIME_CONTROL,
    );
    // Ordinary chess or chess960; ranked seeks and friendly games both use it.
    const [selectedVariant, setSelectedVariant] = useState(VARIANT_STANDARD);
    const [playerElo, setPlayerElo] = useState(() => user?.elo || 1200);
    const [showLoginModal, setShowLoginModal] = useState(false);
    const [pendingMode, setPendingMode] = useState(null);
    const [showMatchFoundAnimation, setShowMatchFoundAnimation] =
        useState(false);
    const [foundOpponent, setFoundOpponent] = useState(null);
    const [opponentInfo, setOpponentInfo] = useState(
        () => savedSession?.opponentInfo || null,
    );
    const [isWaiting, setIsWaiting] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [isJoining, setIsJoining] = useState(false);
    const [copiedGameCode, setCopiedGameCode] = useState(false);
    const copyFeedbackTimeoutRef = useRef(null);
    const pendingCreateRef = useRef(false);
    const pendingJoinRef = useRef(false);

    const [playerId, setPlayerId] = useState(() => {
        if (user) return `user_${user.id}`;
        if (savedSession?.playerId) return savedSession.playerId;
        try {
            return localStorage.getItem("last_chess_player_id") || null;
        } catch {
            return null;
        }
    });

    const {
        error,
        setError,
        searchTime,
        playersInQueue,
        setPlayersInQueue,
        matchmakingTransport,
        setMatchmakingTransport,
        matchFound,
        setMatchFound,
        startMatchmaking,
        handleCancelMatchmaking,
        pendingMatchmakingRef,
        clearMatchmakingTimers,
        generationRef,
        activePlayerIdRef,
    } = useMatchmaking(user, isLoggedIn, settings);

    const gameSessionRef = useRef({
        gameId: gameId,
        playerId: playerId,
        playerColor: playerColor,
        opponentInfo: opponentInfo,
    });

    const persistGameSession = useCallback((session) => {
        gameSessionRef.current = { ...gameSessionRef.current, ...session };
        saveOnlineSession(gameSessionRef.current);
    }, []);

    const clearGameSession = useCallback(() => {
        const currentId = gameSessionRef.current.gameId;
        gameSessionRef.current = {
            gameId: null,
            playerId: null,
            playerColor: null,
            opponentInfo: null,
        };
        clearOnlineSession();
        if (currentId) clearOnlineGameState(currentId);
        try {
            localStorage.removeItem("last_chess_player_id");
            localStorage.removeItem("last_chess_color");
        } catch {
            // ignore
        }
    }, []);

    useEffect(() => {
        if (user) {
            const id = `user_${user.id}`;
            setPlayerId(id);
            try {
                localStorage.setItem("last_chess_player_id", id);
            } catch {
                // ignore
            }
        }
    }, [user]);

    useEffect(() => {
        if (user?.elo) setPlayerElo(user.elo);
    }, [user]);

    useEffect(() => {
        startHeartbeat();
        return () => {
            stopHeartbeat();
            pollingService.disconnect();
        };
    }, []);

    // Redirect /online → /online/:gameId when resuming a saved session
    useEffect(() => {
        if (!routeGameId && savedSession?.gameId && view === "playing") {
            navigate(`/online/${savedSession.gameId}`, { replace: true });
        }
    }, [routeGameId, savedSession, view, navigate]);

    useEffect(() => {
        if (routeGameId) {
            const code = routeGameId.toUpperCase();
            setGameId(code);
            setView("playing");
            setPlayerColor(null);

            const session = loadOnlineSession();
            const sessionMatches = session?.gameId === code;
            if (sessionMatches && session.opponentInfo)
                setOpponentInfo(session.opponentInfo);

            // Never trust a cached color on refresh. Resolve the current seat from
            // the server using the authenticated user or this match's saved player id.
            // Prefer the match-specific ID saved when the game was created. The
            // account ID is only a fallback for legacy games; using it first can
            // match both seats when the same account has two matchmaking sessions.
            const candidatePlayerIds = [
                sessionMatches ? session.playerId : null,
                user ? `user_${user.id}` : null,
            ].filter(Boolean);
            let cancelled = false;

            api.getGameByCode(code)
                .then((data) => {
                    if (cancelled || !data) return;
                    const resolvedSeat = resolveOnlinePlayerSeat(
                        data,
                        candidatePlayerIds,
                    );

                    if (!resolvedSeat) {
                        setError(tNow('Could not restore your seat in this match.'));
                        return;
                    }

                    const { playerId: resolvedPlayerId, color: resolvedColor } =
                        resolvedSeat;

                    const opponentName =
                        resolvedColor === "white"
                            ? data.black_player_name
                            : data.white_player_name;
                    const opponentElo =
                        resolvedColor === "white"
                            ? data.black_elo
                            : data.white_elo;
                    const nextOpponentInfo = opponentName
                        ? { name: opponentName, elo: opponentElo }
                        : session?.opponentInfo || null;

                    setPlayerId(resolvedPlayerId);
                    setPlayerColor(resolvedColor);
                    if (nextOpponentInfo) setOpponentInfo(nextOpponentInfo);
                    persistGameSession({
                        gameId: code,
                        playerId: resolvedPlayerId,
                        playerColor: resolvedColor,
                        opponentInfo: nextOpponentInfo,
                    });
                })
                .catch(() => {
                    if (!cancelled) setError(tNow('Could not restore this match.'));
                });

            return () => {
                cancelled = true;
            };
        }

        const codeFromUrl = searchParams.get("code");
        if (codeFromUrl) {
            setJoinCode(codeFromUrl.toUpperCase());
            setGameMode("friendly");
            setView("lobby");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [routeGameId, searchParams, user, isLoggedIn]);

    useEffect(() => {
        // Capture this listener's matchmaking generation so events from a
        // cancelled or superseded search cannot start a stale game.
        const registeredGeneration = generationRef.current;
        const handleMatchFound = (data) => {
            if (view !== "matchmaking") return;
            if (generationRef.current !== registeredGeneration) return;
            clearMatchmakingTimers();
            pendingMatchmakingRef.current = false;
            const { gameId: matchedGameId, yourColor, yourId, players } = data;
            const opponent =
                yourColor === "white" ? players.black : players.white;
            setFoundOpponent(opponent);
            setShowMatchFoundAnimation(true);
            playMatchFoundSound(settings);
            setGameId(matchedGameId);
            setPlayerId(yourId);
            setPlayerColor(yourColor);
            setMatchFound(true);
            setOpponentInfo(opponent);
            setTimeout(() => setShowMatchFoundAnimation(false), 2000);
            persistGameSession({
                gameId: matchedGameId,
                playerId: yourId,
                playerColor: yourColor,
                opponentInfo: opponent,
            });
            setView("playing");
            navigate(`/online/${matchedGameId}`, { replace: true });
        };

        const handleMatchmakingError = (data) => {
            if (view === "matchmaking") {
                setError(data?.message || "Matchmaking error occurred.");
                handleCancelMatchmaking();
            }
        };

        const handleQueueDetails = (data) => {
            // The server scopes this to the player's time-control pool.
            if (data?.playersInQueue !== undefined)
                setPlayersInQueue(data.playersInQueue);
            else if (data?.total !== undefined) setPlayersInQueue(data.total);
        };

        pollingService.on("match_found", handleMatchFound);
        pollingService.on("matchmaking_error", handleMatchmakingError);
        pollingService.on("queue_details", handleQueueDetails);

        return () => {
            pollingService.off("match_found", handleMatchFound);
            pollingService.off("matchmaking_error", handleMatchmakingError);
            pollingService.off("queue_details", handleQueueDetails);
        };
    }, [
        view,
        clearMatchmakingTimers,
        navigate,
        persistGameSession,
        settings,
        handleCancelMatchmaking,
        setError,
        setPlayersInQueue,
        setMatchFound,
        pendingMatchmakingRef,
        generationRef,
    ]);

    // Poll for opponent joining a friendly game while in the waiting view.
    // The creator needs to know when the opponent has filled in the second seat.
    useEffect(() => {
        if (view !== "waiting" || !gameId || !playerId) return;
        let cancelled = false;
        let inFlight = false;
        const pollId = setInterval(async () => {
            if (cancelled || inFlight) return;
            inFlight = true;
            try {
                const data = await api.getGameByCode(gameId);
                if (cancelled || !data) {
                    inFlight = false;
                    return;
                }
                // Detect opponent: someone other than us has a seat
                const isWhite = data.white_player_id === playerId;
                const hasOpponent = isWhite
                    ? !!data.black_player_id
                    : !!data.white_player_id;
                if (hasOpponent) {
                    const opponentName = isWhite
                        ? data.black_player_name
                        : data.white_player_name;
                    const opponentElo = isWhite
                        ? data.black_elo
                        : data.white_elo;
                    const oppColor = isWhite ? "black" : "white";
                    setOpponentInfo({
                        name: opponentName || "Opponent",
                        elo: opponentElo,
                    });
                    setPlayerColor(isWhite ? "white" : "black");
                    persistGameSession({
                        opponentInfo: {
                            name: opponentName || "Opponent",
                            elo: opponentElo,
                        },
                    });
                    setView("playing");
                    navigate(`/online/${gameId}`, { replace: true });
                }
            } catch {
                // Transient blip — keep polling
            } finally {
                inFlight = false;
            }
        }, 3000);
        return () => {
            cancelled = true;
            clearInterval(pollId);
        };
    }, [view, gameId, playerId, navigate, persistGameSession]);

    const handleSelectMode = useCallback(
        async (mode) => {
            if (!isLoggedIn) {
                setPendingMode(mode);
                setShowLoginModal(true);
                return;
            }
            // Clear pending mode once we act on it so stale callbacks can't re-trigger
            setPendingMode(null);
            if (mode === "ranked") {
                const started = await startMatchmaking(selectedTimeControl, selectedVariant);
                if (started) setView("matchmaking");
            } else {
                setGameMode(mode);
                setView("lobby");
            }
        },
        [isLoggedIn, startMatchmaking, selectedTimeControl, selectedVariant],
    );

    const handleCreateGame = useCallback(async () => {
        if (pendingCreateRef.current) return;
        if (!isLoggedIn || !user) return setError(tNow('Sign in required.'));
        pendingCreateRef.current = true;
        setIsCreating(true);
        try {
            // 'random' resolves to a concrete color here because the server
            // assigns the creator's seat from the submitted playerColor.
            const resolvedColor = resolveOnlinePlayerColor(selectedColor);
            const res = await api.createOnlineGame({
                playerId: `user_${user.id}`,
                playerName: user.username,
                playerColor: resolvedColor,
                playerElo: controlRating(user, selectedTimeControl),
                timeControl: selectedTimeControl,
                variant: selectedVariant,
            });
            setGameId(res.gameCode);
            const id = `user_${user.id}`;
            setPlayerId(id);
            setPlayerColor(res.playerColor);
            persistGameSession({
                gameId: res.gameCode,
                playerId: id,
                playerColor: res.playerColor,
            });
            setView("waiting");
            setIsWaiting(true);
        } catch (e) {
            setError(tNow('Failed to create game.'));
        } finally {
            pendingCreateRef.current = false;
            setIsCreating(false);
        }
    }, [selectedColor, selectedTimeControl, selectedVariant, isLoggedIn, user, setError, persistGameSession]);

    const handleJoinGame = useCallback(async () => {
        if (pendingJoinRef.current) return;
        const code = joinCode.trim().toUpperCase();
        if (!code) return setError(tNow('Please enter a game code'));
        if (!isLoggedIn || !user) return setError(tNow('Sign in required.'));
        pendingJoinRef.current = true;
        setIsJoining(true);
        try {
            const res = await api.joinOnlineGame({
                gameCode: code,
                playerId: `user_${user.id}`,
                playerName: user.username,
                playerElo: controlRating(user, selectedTimeControl),
            });
            setGameId(res.gameCode);
            const id = `user_${user.id}`;
            setPlayerId(id);
            setPlayerColor(res.playerColor);
            persistGameSession({
                gameId: res.gameCode,
                playerId: id,
                playerColor: res.playerColor,
            });
            setView("playing");
            navigate(`/online/${res.gameCode}`, { replace: true });
        } catch (e) {
            setError(tNow('Game not found or full.'));
        } finally {
            pendingJoinRef.current = false;
            setIsJoining(false);
        }
    }, [joinCode, isLoggedIn, user, setError, persistGameSession, navigate]);

    const handleCopyGameCode = useCallback(async () => {
        if (!gameId || !navigator.clipboard) return;
        try {
            await navigator.clipboard.writeText(gameId);
            setCopiedGameCode(true);
            if (copyFeedbackTimeoutRef.current)
                window.clearTimeout(copyFeedbackTimeoutRef.current);
            copyFeedbackTimeoutRef.current = window.setTimeout(() => {
                setCopiedGameCode(false);
                copyFeedbackTimeoutRef.current = null;
            }, 1800);
        } catch {
            setCopiedGameCode(false);
        }
    }, [gameId]);

    useEffect(
        () => () => {
            if (copyFeedbackTimeoutRef.current)
                window.clearTimeout(copyFeedbackTimeoutRef.current);
        },
        [],
    );

    const handleCancelFriendlyGame = useCallback(() => {
        if (gameId && playerId) {
            api.leaveOnlineGame({ gameCode: gameId, playerId }).catch(() => {});
        }
        setGameMode(null);
        setGameId(null);
        setOpponentInfo(null);
        setIsWaiting(false);
        clearGameSession();
        setView("lobby");
    }, [gameId, playerId, clearGameSession]);

    const handleLeaveGame = useCallback(() => {
        if (gameId && playerId) {
            api.leaveOnlineGame({ gameCode: gameId, playerId }).catch(() => {});
        }
        setView("mode-select");
        setGameMode(null);
        setGameId(null);
        setOpponentInfo(null);
        clearGameSession();
        navigate("/online");
    }, [gameId, playerId, navigate, clearGameSession]);

    return (
        <div className={`online-play-page ${isGuest ? "guest" : ""}`}>
            {isGuest && (
                <div className="guest-banner" role="status">
                    <div className="guest-banner-content">
                        <div className="guest-banner-icon">🔒</div>
                        <div className="guest-banner-text">
                            <strong>{t("Guest mode.")}</strong> {' '}{t("Sign in for online games.")}</div>
                        <button
                            className="btn btn-primary"
                            onClick={() => navigate("/login")}
                        >
                            {t("Sign In")}</button>
                    </div>
                </div>
            )}
            {showMatchFoundAnimation && foundOpponent && (
                <div className="match-found-animation active">
                    <div className="match-found-content">
                        <h2>{t("MATCH FOUND!")}</h2>
                        <div className="opponent-preview">
                            <div className="opponent-avatar">
                                {foundOpponent.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                                {foundOpponent.name} {' '}{t("(Rating:")}{" "}
                                {foundOpponent.elo})
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {view === "mode-select" && (
                <LobbyUI
                    isLoggedIn={isLoggedIn}
                    user={user}
                    playerElo={
                        isLoggedIn
                            ? controlRating(user, selectedTimeControl)
                            : playerElo
                    }
                    error={error}
                    handleSelectMode={handleSelectMode}
                    navigate={navigate}
                    timeControl={selectedTimeControl}
                    onSelectTimeControl={setSelectedTimeControl}
                    variant={selectedVariant}
                    onSelectVariant={setSelectedVariant}
                />
            )}
            {view === "matchmaking" && (
                <div className="waiting-container">
                    <div className="waiting-content">
                        <h2>{t("Finding Opponent")}</h2>
                        <p>
                            {t("Searching...")}{' '}{Math.floor(searchTime / 60)}:
                            {(searchTime % 60).toString().padStart(2, "0")}
                        </p>
                        <p>
                            {t("Players in")}{' '}{timeControlLabel(selectedTimeControl)}{" "}
                            pool: {playersInQueue}
                        </p>
                        <button
                            className="btn btn-ghost"
                            onClick={() => {
                                handleCancelMatchmaking();
                                setView("mode-select");
                            }}
                        >
                            {t("Cancel")}</button>
                    </div>
                </div>
            )}
            {view === "lobby" && (
                <div className="lobby-container">
                    <div className="lobby-content">
                        <h2>{t("Friendly Game")}</h2>
                        <div
                            className="online-color-choice"
                            role="group"
                            aria-label={t("Choose your color")}
                        >
                            <button
                                type="button"
                                className={`online-color-btn${selectedColor === "white" ? " selected" : ""}`}
                                onClick={() => setSelectedColor("white")}
                                aria-pressed={selectedColor === "white"}
                            >
                                <span aria-hidden="true">♔</span> {' '}{t("White")}</button>
                            <button
                                type="button"
                                className={`online-color-btn${selectedColor === "random" ? " selected" : ""}`}
                                onClick={() => setSelectedColor("random")}
                                aria-pressed={selectedColor === "random"}
                            >
                                <span aria-hidden="true">🎲</span> {' '}{t("Random")}</button>
                            <button
                                type="button"
                                className={`online-color-btn${selectedColor === "black" ? " selected" : ""}`}
                                onClick={() => setSelectedColor("black")}
                                aria-pressed={selectedColor === "black"}
                            >
                                <span aria-hidden="true">♚</span> {' '}{t("Black")}</button>
                        </div>
                        <label className="select-field">
                            <span className="select-field-label">
                                {t("Time control")}</span>
                            <select
                                aria-label={t("Time control")}
                                value={selectedTimeControl}
                                onChange={(event) =>
                                    setSelectedTimeControl(event.target.value)
                                }
                            >
                                {TIME_CONTROLS.map((option) => (
                                    <option key={option.id} value={option.id}>
                                        {t(option.label)} — {t(option.description)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <button
                            className="btn btn-primary"
                            onClick={handleCreateGame}
                            disabled={isCreating}
                        >
                            {t(isCreating ? "Creating..." : "Create Game")}
                        </button>
                        <div className="join-form">
                            <input
                                value={joinCode}
                                onChange={(e) =>
                                    setJoinCode(e.target.value.toUpperCase())
                                }
                                placeholder={t("Game Code")}
                            />
                            <button
                                className="btn btn-secondary"
                                onClick={handleJoinGame}
                                disabled={isJoining || !joinCode.trim()}
                            >
                                {t(isJoining ? "Joining..." : "Join")}
                            </button>
                        </div>
                        <button
                            className="btn btn-ghost"
                            onClick={() => setView("mode-select")}
                        >
                            {t("Back")}</button>
                    </div>
                </div>
            )}
            {view === "waiting" && (
                <div className="waiting-container">
                    <div className="waiting-content code-request-panel">
                        <div className="waiting-status" aria-hidden="true">
                            <span className="waiting-status-dot" />
                            <span>{t("Game ready")}</span>
                        </div>
                        <h2>{t("Invite a friend to play")}</h2>
                        <p className="waiting-description">
                            {t("Share this code with your opponent. We’ll start the game as soon as they join.")}</p>
                        <div className="game-code-box">
                            <div className="game-code-heading">
                                <span className="game-code-label">
                                    {t("Game code")}</span>
                                <span className="game-code-hint">
                                    {t("One-time invite")}</span>
                            </div>
                            <span
                                className="game-code-value"
                                aria-label={t("Game code {code}", { code: gameId })}
                            >
                                {gameId}
                            </span>
                        </div>
                        <button
                            className={`copy-code-btn${copiedGameCode ? " copied" : ""}`}
                            type="button"
                            onClick={handleCopyGameCode}
                            aria-live="polite"
                        >
                            <span aria-hidden="true">
                                {copiedGameCode ? "✓" : "⧉"}
                            </span>
                            {t(copiedGameCode ? "Code copied" : "Copy game code")}
                        </button>
                        <div className="waiting-divider" aria-hidden="true">
                            <span>{t("or")}</span>
                        </div>
                        <p className="waiting-footnote">
                            {t("Keep this window open while your opponent joins.")}</p>
                        <button
                            className="btn btn-ghost"
                            onClick={handleCancelFriendlyGame}
                        >
                            {t("Cancel game")}</button>
                    </div>
                </div>
            )}
            {view === "playing" && gameId && playerId && playerColor && (
                <OnlineChessGame
                    gameId={gameId}
                    playerId={playerId}
                    playerColor={playerColor}
                    opponentInfo={opponentInfo}
                    onLeave={handleLeaveGame}
                />
            )}
            {view === "playing" && gameId && (!playerId || !playerColor) && (
                <div className="waiting-container">
                    <div className="waiting-content">
                        <h2>{t("Restoring game")}</h2>
                        <p>{error || "Confirming your player seat…"}</p>
                    </div>
                </div>
            )}
            {showLoginModal && (
                <LoginModal
                    onClose={() => {
                        setShowLoginModal(false);
                        const mode = pendingMode;
                        setPendingMode(null);
                        // Only re-trigger mode selection if the user is now logged in.
                        // If they just verified OTP, UserContext may not have re-rendered
                        // yet — in that case, skip to avoid re-opening the modal.
                        if (mode && isLoggedIn) {
                            handleSelectMode(mode);
                        }
                    }}
                />
            )}
        </div>
    );
}
