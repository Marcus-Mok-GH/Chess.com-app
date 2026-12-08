import "./ChessGame.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "../contexts/SettingsContext";
import { useUser } from "../contexts/UserContext";
import { useT } from "../i18n/I18nContext";
import {
    buildGameFromHistory,
    normalizeMoveHistory,
    lastMoveSquareStyles,
} from "../engine/game/moveHistory";
import api from "../services/api";
import { startHeartbeat, stopHeartbeat } from "../services/presence";
import {
    clearOnlineGameState,
    clearOnlineSession,
    saveOnlineSession,
} from "../utils/gamePersistence";
import haptics from "../utils/haptics";
import { findKingSquare } from "./ChessGame/utils";
import { usePremove } from "../hooks/usePremove";
import { isPremoveLegal, premoveTargets } from "../engine/game/premoves";
import { useGameCore } from "./OnlineChessGame/hooks/useGameCore";
import GameUI from "./OnlineChessGame/subcomponents/GameUI";
import GameResultDialog, { onlineGameOutcome } from "./GameResultDialog";
import {
    REACTION_BURST_MS,
    findNewReactionMessages,
    makeBurst,
    pruneBursts,
} from "./OnlineChessGame/reactionBursts";
import { reactionEmoji } from "./OnlineChessGame/onlineReactions";

export default function OnlineChessGame({
    gameId,
    playerId,
    playerColor,
    opponentInfo,
    onLeave,
}) {
    const { settings } = useSettings();
    const t = useT();
    const { user } = useUser();
    const {
        game,
        setGame,
        moveHistory,
        setMoveHistory,
        gameStatus,
        setGameStatus,
        endReason,
        setEndReason,
        winner,
        setWinner,
        moveError,
        setMoveError,
        makeMove,
        colorCode,
        moveInFlightRef,
        setGameVariant,
        restoredMeta,
    } = useGameCore(gameId, playerId, playerColor, settings);

    const [chatMessages, setChatMessages] = useState([]);
    const [reactionBursts, setReactionBursts] = useState([]);
    const [serverClock, setServerClock] = useState(null);
    const chatMessagesRef = useRef([]);
    const [selectedSquare, setSelectedSquare] = useState(null);
    const [possibleMoves, setPossibleMoves] = useState([]);
    const [animatingPieces, setAnimatingPieces] = useState([]);
    const [opponentStatus, setOpponentStatus] = useState("connected");
    const [whitePlayer, setWhitePlayer] = useState(
        () => restoredMeta?.whitePlayer || { name: "White", elo: null },
    );
    const [blackPlayer, setBlackPlayer] = useState(
        () => restoredMeta?.blackPlayer || { name: "Black", elo: null },
    );
    const [eloChange, setEloChange] = useState(null);
    const [drawOffered, setDrawOffered] = useState(false);
    const [showVictory, setShowVictory] = useState(false);
    const lastVictoryKeyRef = useRef(null);
    const victoryTimeoutRef = useRef(null);
    const hasHydratedFromDb = useRef(false);
    // Tracks the newest server snapshot applied locally so delayed socket
    // snapshots cannot roll the board back to an earlier turn.
    const animationIdRef = useRef(0);
    // Use the server's monotonic move count for synchronization. The stored
    // history can arrive in different serialized shapes, but move_count is the
    // authoritative version used by the move endpoint.
    const appliedMoveCountRef = useRef(moveHistory.length);
    const eloFetchedRef = useRef(false);
    // Becomes true once the poll loop has applied a server-confirmed "ended"
    // snapshot (winner, profile/Elo fetch, endReason). While false, polling
    // continues even when the game has ended locally so the terminal player
    // who set "ended" before api.endOnlineGame resolved still gets the
    // terminal sync. Once synced, polling stops to match prior behavior.
    const terminalSyncDoneRef = useRef(false);
    const chatTickRef = useRef(0);
    const presenceTickRef = useRef(0);
    const [boardOrientation, setBoardOrientation] = useState(playerColor || "white");
    useEffect(() => {
        setBoardOrientation(playerColor || "white");
    }, [gameId, playerColor]);
    // The clock is read inside TimedPlayerBar, so its 250 ms tick no longer
    // re-renders the board and side panels.

    // Premoves are only available while the game is live; the queued move is
    // applied on the player's turn (see the effect next to handlePieceDrop).
    const premovesEnabled = Boolean(settings.enablePremoves) && gameStatus === "playing";
    const { premove, queuePremove, clearPremove } = usePremove({
        enabled: premovesEnabled,
        resetKey: gameId,
    });

    // Expire floating reaction bursts without waiting for the next chat poll.
    const pruneIntervalRef = useRef(null);
    useEffect(() => {
        pruneIntervalRef.current = setInterval(() => {
            setReactionBursts((prev) => {
                const next = pruneBursts(prev);
                return next.length === prev.length ? prev : next;
            });
        }, 400);
        return () => clearInterval(pruneIntervalRef.current);
    }, []);

    useEffect(() => {
        if (!gameId || !playerId) return;
        saveOnlineSession({
            gameId,
            playerId,
            playerColor,
            opponentInfo,
        });
    }, [gameId, playerId, playerColor, opponentInfo]);

    useEffect(() => {
        if (!gameId || hasHydratedFromDb.current) return;
        let cancelled = false;

        api.getGameByCode(gameId)
            .then((data) => {
                if (cancelled || !data) return;
                const history = normalizeMoveHistory(data.move_history);
                const serverMoveCount = Number.isInteger(data.move_count)
                    ? data.move_count
                    : history.length;
                // The server is authoritative for the first hydration. Local storage can
                // contain a snapshot from a previous match when a game code is reused,
                // so stale client history must never veto a fresh server snapshot.
                appliedMoveCountRef.current = serverMoveCount;
                // The server record says which rules apply before its moves are replayed.
                setGameVariant(data.variant, data.start_fen);
                setGame(buildGameFromHistory(history, data.fen, {
                    variant: data.variant,
                    startFen: data.start_fen,
                }));
                setMoveHistory(history);
                if (data.status === "ended" || data.status === "completed") {
                    setGameStatus("ended");
                    if (data.result) setWinner(data.result);
                    setEndReason(data.end_reason || (data.result === "draw" ? "draw" : null));
                } else if (data.status) {
                    setGameStatus(
                        data.status === "playing" ||
                            data.status === "in_progress"
                            ? "playing"
                            : data.status,
                    );
                }
                if (data.white_player_name || data.black_player_name) {
                    if (data.white_player_name) {
                        setWhitePlayer((prev) => ({
                            name: data.white_player_name || prev.name,
                            elo: data.white_elo ?? prev.elo,
                        }));
                    }
                    if (data.black_player_name) {
                        setBlackPlayer((prev) => ({
                            name: data.black_player_name || prev.name,
                            elo: data.black_elo ?? prev.elo,
                        }));
                    }
                }
                hasHydratedFromDb.current = true;
            })
            .catch(() => {
                hasHydratedFromDb.current = true;
            });

        return () => {
            cancelled = true;
        };
    }, [gameId]);

    useEffect(() => {
        if (gameId && user) startHeartbeat();
        return () => stopHeartbeat();
    }, [gameId, user]);

    // HTTP polling — primary source of truth for opponent moves.
    // Local player's own moves are confirmed via the POST response, but opponent
    // moves arrive only through this poll.  The interval avoids overlapping polls
    // via the inFlight guard and stops when the game ends. The 500ms tick keeps
    // opponent moves feeling near-instant.
    const gameStatusRef = useRef(gameStatus);

    useEffect(() => {
        appliedMoveCountRef.current = Math.max(
            appliedMoveCountRef.current,
            moveHistory.length,
        );
    }, [moveHistory.length]);

    useEffect(() => {
        gameStatusRef.current = gameStatus;
    }, [gameStatus]);

    useEffect(() => {
        if (!gameId || !playerId) return;

        let cancelled = false;
        let inFlight = false;
        const intervalId = setInterval(async () => {
            if (cancelled || inFlight) return;
            if (
                gameStatusRef.current === "ended" &&
                terminalSyncDoneRef.current
            )
                return;
            inFlight = true;
            try {
                const data = await api.getGameByCode(gameId);
                if (cancelled || !data) return;

                // Authoritative clock snapshot for this poll; the hook ticks it
                // locally until the next one arrives.
                setServerClock({
                    timeControl: data.time_control,
                    status: data.status,
                    whiteMs: data.white_time_ms ?? null,
                    blackMs: data.black_time_ms ?? null,
                    side: data.clock_side ?? null,
                    receivedAt: Date.now(),
                });

                const serverHistory = normalizeMoveHistory(data.move_history);
                const serverMoveCount = Number.isInteger(data.move_count)
                    ? data.move_count
                    : serverHistory.length;
                const knownCount = appliedMoveCountRef.current;
                const hasNewMoves = serverMoveCount > knownCount;

                const serverStatus =
                    data.status === "ended" || data.status === "completed"
                        ? "ended"
                        : data.status || "playing";
                if (serverStatus === "ended") {
                    setGameStatus("ended");
                    setDrawOffered(false);
                    if (data.result) setWinner(data.result);
                    // The server now records why a game ended (timeout, resignation,
                    // …) so the result line can name it for both players.
                    setEndReason(data.end_reason || (data.result === "draw" ? "draw" : null));
                    clearOnlineSession();

                    // Elo change: fetch profile after game ends (once)
                    if (
                        !eloFetchedRef.current &&
                        data.game_mode === "ranked" &&
                        user?.username
                    ) {
                        eloFetchedRef.current = true;
                        try {
                            const snapElo =
                                playerColor === "white"
                                    ? data.white_elo
                                    : data.black_elo;
                            if (snapElo != null) {
                                const profile = await api.getUserProfile(
                                    user.username,
                                );
                                setEloChange(
                                    (profile?.elo ?? snapElo) - snapElo,
                                );
                            }
                        } catch {
                            /* non-fatal */
                        }
                    }
                    // Terminal snapshot fully applied — stop polling.
                    terminalSyncDoneRef.current = true;
                } else if (
                    gameStatusRef.current !== "ended" &&
                    (data.status === "playing" || data.status === "in_progress")
                ) {
                    setGameStatus("playing");
                }

                // ── Throttled sub-polls (run only every N ticks to avoid flooding) ─────────
                const tick = ++chatTickRef.current; // monotonically increments every poll cycle

                // Draw offer — every ~4 ticks (~2s)
                if (tick % 4 === 0) {
                    try {
                        const draw = await api.getDrawOffer(gameId);
                        const offer = draw?.offer;
                        setDrawOffered(
                            Boolean(offer && offer.offeredBy !== playerId),
                        );
                    } catch {
                        /* transient */
                    }
                }

                // Chat — every ~4 ticks (~2s). Guests have no session and the
                // server chat routes 401 without one, so skip for guests.
                if (tick % 4 === 0 && user) {
                    try {
                        const myUid = playerId.split("_")[1];
                        const room = gameId.toLowerCase();
                        const chatData = await api.getMessages(room, 50);
                        const oppId =
                            data.white_player_id && data.black_player_id
                                ? playerColor === "white"
                                    ? data.black_player_id
                                    : data.white_player_id
                                : null;
                        const msgs = (chatData?.messages || []).map((m) => ({
                            id: m.id,
                            playerId:
                                String(m.userId) === String(myUid)
                                    ? playerId
                                    : oppId,
                            message: m.body,
                        }));
                        // Float a burst over the board for every reaction
                        // that is new since the last poll (opponent's and own
                        // reactions echoed back by the poll).
                        const fresh = findNewReactionMessages(
                            chatMessagesRef.current,
                            msgs,
                        );
                        if (fresh.length > 0) {
                            setReactionBursts((prev) =>
                                [
                                    ...prev,
                                    ...fresh.map((m) =>
                                        makeBurst(
                                            m,
                                            reactionEmoji(m.message),
                                            {
                                                mine:
                                                    String(m.playerId) ===
                                                    String(playerId),
                                            },
                                        ),
                                    ),
                                ].slice(-12),
                            );
                        }
                        chatMessagesRef.current = msgs;
                        setChatMessages(msgs);
                    } catch {
                        /* transient */
                    }
                }

                // Opponent presence — every ~10 ticks (~5s), only if logged in
                if (++presenceTickRef.current % 10 === 0 && user) {
                    try {
                        const oppId =
                            data.white_player_id && data.black_player_id
                                ? playerColor === "white"
                                    ? data.black_player_id
                                    : data.white_player_id
                                : null;
                        if (oppId) {
                            const oppUid = oppId.split("_")[1];
                            const pRes = await api.getPresence(oppUid);
                            setOpponentStatus(
                                pRes?.online ? "connected" : "disconnected",
                            );
                        }
                    } catch {
                        /* transient or 401 for guests — leave status unchanged */
                    }
                }

                if (!hasNewMoves) return;

                appliedMoveCountRef.current = serverMoveCount;

                setGame(buildGameFromHistory(serverHistory, data.fen, {
                    variant: data.variant,
                    startFen: data.start_fen,
                }));
                setMoveHistory(serverHistory);

                const lastEntry = serverHistory[serverHistory.length - 1];
                let lastEntryObj = null;
                if (typeof lastEntry === "object" && lastEntry)
                    lastEntryObj = lastEntry;
                else if (typeof lastEntry === "string") {
                    try {
                        lastEntryObj = JSON.parse(lastEntry);
                    } catch {
                        lastEntryObj = null;
                    }
                }
                if (lastEntryObj && lastEntryObj.captured) haptics.capture();
                else haptics.move();
            } catch {
                // Transient network blip — keep polling
            } finally {
                inFlight = false;
            }
        }, 500);

        return () => {
            cancelled = true;
            clearInterval(intervalId);
        };
    }, [
        gameId,
        playerId,
        playerColor,
        setGame,
        setMoveHistory,
        setGameStatus,
        setWinner,
    ]);

    useEffect(() => {
        if (opponentInfo) {
            if (playerColor === "white")
                setBlackPlayer({
                    name: opponentInfo.name,
                    elo: opponentInfo.elo,
                });
            else
                setWhitePlayer({
                    name: opponentInfo.name,
                    elo: opponentInfo.elo,
                });
        }
    }, [opponentInfo, playerColor]);

    useEffect(() => {
        if (!game) return;
        const isCheckmate = game.isCheckmate();
        const winningColor = isCheckmate
            ? game.turn() === "w"
                ? "black"
                : "white"
            : null;
        const didPlayerWin = isCheckmate && winningColor === playerColor;
        if (!didPlayerWin) {
            setShowVictory(false);
            return;
        }
        const victoryKey = `${game.fen()}-${winningColor}`;
        if (lastVictoryKeyRef.current === victoryKey) return;
        lastVictoryKeyRef.current = victoryKey;
        setShowVictory(true);
        if (victoryTimeoutRef.current) clearTimeout(victoryTimeoutRef.current);
        victoryTimeoutRef.current = setTimeout(
            () => setShowVictory(false),
            2200,
        );
    }, [game, playerColor]);

    const triggerAnimation = useCallback((move) => {
        const animations = [];
        // Castling moves two pieces. chess.js only flags it, so the rook is
        // assumed to start on the a- or h-file; the chess960 engine also
        // reports where each piece ends up, because its rooks start anywhere.
        const castle = move.flags && (move.flags.includes("k") || move.flags.includes("q"));
        if (castle) {
            const queenSide = move.flags.includes("q");
            const rank = move.color === "w" ? "1" : "8";
            animations.push(
                {
                    piece: { type: "k", color: move.color },
                    fromSquare: move.from,
                    toSquare: move.kingTo || (queenSide ? "c" : "g") + rank,
                },
                {
                    piece: { type: "r", color: move.color },
                    fromSquare: move.rookFrom || (queenSide ? "a" : "h") + rank,
                    toSquare: move.rookTo || (queenSide ? "d" : "f") + rank,
                },
            );
        } else {
            animations.push({
                piece: { type: move.piece, color: move.color },
                fromSquare: move.from,
                toSquare: move.to,
            });
        }
        setAnimatingPieces((prev) => [
            ...prev,
            ...animations.map((animation) => ({ ...animation, id: animationIdRef.current++ })),
        ]);
    }, []);

    const handlePieceDrop = useCallback(
        async (from, to, promotionOverride) => {
            const piece = game.get(from);
            if (!piece || piece.color !== colorCode) return false;

            // Off-turn: queue the move as a premove instead of sending it.
            if (game.turn() !== colorCode) {
                if (gameStatus !== "playing" || !premovesEnabled) return false;
                if (queuePremove(from, to, promotionOverride)) {
                    haptics.select();
                    setSelectedSquare(null);
                    setPossibleMoves([]);
                    setDrawOffered(false);
                }
                return false;
            }

            if (moveInFlightRef.current) return false;
            if (gameStatus !== "playing") return false;
            const moved = await makeMove({
                from,
                to,
                promotion: promotionOverride || "q",
            });
            if (moved) {
                haptics.move();
                setSelectedSquare(null);
                setPossibleMoves([]);
                setDrawOffered(false);
            }
            return moved;
        },
        [
            game,
            colorCode,
            gameStatus,
            premovesEnabled,
            queuePremove,
            makeMove,
            moveInFlightRef,
        ],
    );

    // Apply a queued premove once it is the player's turn; an illegal premove
    // (the opponent's reply changed the position) is discarded instead.
    useEffect(() => {
        if (!premove || !premovesEnabled) return;
        if (gameStatus !== "playing" || game.turn() !== colorCode) return;
        if (moveInFlightRef.current) return;
        clearPremove();
        if (!isPremoveLegal(game.fen(), premove)) return;
        handlePieceDrop(premove.from, premove.to, premove.promotion);
    }, [
        premove,
        premovesEnabled,
        game,
        gameStatus,
        colorCode,
        handlePieceDrop,
        clearPremove,
        moveInFlightRef,
    ]);

    const canDragPiece = useCallback(
        (pieceType, square) => {
            if (gameStatus !== "playing") return false;
            const piece = game.get(square);
            if (
                !piece ||
                piece.color !== colorCode ||
                pieceType?.[0] !== colorCode
            )
                return false;
            if (game.turn() === colorCode) return true;
            // Allow queueing a premove on the opponent's turn.
            return premovesEnabled;
        },
        [game, colorCode, gameStatus, premovesEnabled],
    );

    const onSquareClick = useCallback(
        (square) => {
            if (gameStatus !== "playing") return;
            const isPlayerTurn = game.turn() === colorCode;
            if (!isPlayerTurn && !premovesEnabled) return;
            const piece = game.get(square);
            // A legal target plays the move even when it holds one of your own
            // pieces: in chess960 castling is the king moving onto its rook.
            // This is checked before selecting, which would just select the rook.
            if (selectedSquare && possibleMoves.includes(square)) {
                handlePieceDrop(selectedSquare, square);
                return;
            }
            if (piece && piece.color === colorCode) {
                if (square === selectedSquare) {
                    setSelectedSquare(null);
                    setPossibleMoves([]);
                    return;
                }
                setSelectedSquare(square);
                haptics.select();
                // On the opponent's turn chess.js has no moves for our pieces,
                // so preview premove targets from the player's perspective.
                setPossibleMoves(
                    isPlayerTurn
                        ? game.moves({ square, verbose: true }).map((m) => m.to)
                        : premoveTargets(game.fen(), colorCode, square),
                );
                return;
            }
            setSelectedSquare(null);
            setPossibleMoves([]);
        },
        [
            game,
            colorCode,
            gameStatus,
            premovesEnabled,
            selectedSquare,
            possibleMoves,
            handlePieceDrop,
        ],
    );

    const customSquareStyles = useMemo(() => {
        const styles = settings.highlightMoves ? lastMoveSquareStyles(moveHistory, game) : {};
        if (selectedSquare)
            styles[selectedSquare] = {
                backgroundColor: "rgba(255, 255, 0, 0.4)",
            };
        possibleMoves.forEach((s) => {
            const isCapture = game.get(s);
            styles[s] = {
                background: isCapture
                    ? "radial-gradient(circle, rgba(0, 0, 0, 0.1) 85%, transparent 85%)"
                    : "radial-gradient(circle, rgba(0, 0, 0, 0.2) 25%, transparent 25%)",
                borderRadius: "50%",
            };
        });
        if (game.inCheck()) {
            const king = findKingSquare(game, game.turn());
            if (king)
                styles[king] = { backgroundColor: "rgba(255, 0, 0, 0.5)" };
        }
        if (premove) {
            styles[premove.from] = { backgroundColor: "rgba(155, 199, 0, 0.55)" };
            styles[premove.to] = { backgroundColor: "rgba(155, 199, 0, 0.55)" };
        }
        return styles;
    }, [selectedSquare, possibleMoves, game, premove, moveHistory, settings.highlightMoves]);

    const capturedPieces = useMemo(() => {
        const current = {
            w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
            b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
        };
        game.board().forEach((row) =>
            row.forEach(
                (p) => p && p.type !== "k" && current[p.color][p.type]++,
            ),
        );
        const captured = { w: [], b: [] };
        const initial = { p: 8, n: 2, b: 2, r: 2, q: 1 };
        ["w", "b"].forEach((c) =>
            ["q", "r", "b", "n", "p"].forEach((p) => {
                for (let i = 0; i < initial[p] - current[c][p]; i++)
                    captured[c].push(p);
            }),
        );
        return captured;
    }, [game]);

    const getStatusMessage = () => {
        if (gameStatus === "ended") {
            if (winner === "draw") return t("Draw");
            const winningSide = winner === "white" ? t("White") : winner === "black" ? t("Black") : t(winner || "");
            if (endReason === "resignation") return t("{winner} wins by resignation", { winner: winningSide });
            if (endReason === "timeout") return t("{winner} wins on time", { winner: winningSide });
            return t("{winner} wins", { winner: winningSide });
        }
        if (game.inCheck()) return t("Check!");
        return t(game.turn() === colorCode ? "Your turn" : "Opponent's turn");
    };

    // Leaving a finished game cleanups the session snapshot and hands control
    // back to the lobby; the end-of-game hub's "Play again" uses the same path.
    const leaveToLobby = useCallback(() => {
        setDrawOffered(false);
        clearOnlineSession();
        if (gameId) clearOnlineGameState(gameId);
        onLeave?.();
    }, [gameId, onLeave]);

    return (
        <div className="online-chess-game">
            <GameResultDialog
                gameId={gameId}
                outcome={onlineGameOutcome(gameStatus, winner, playerColor)}
                onRematch={leaveToLobby}
                rematchLabel="Play again"
                reviewUrl={gameStatus === "ended" ? `/review/${encodeURIComponent(gameId)}` : undefined}
            />
            <GameUI
                topPlayer={
                    boardOrientation === "white"
                        ? { ...blackPlayer, color: "b" }
                        : { ...whitePlayer, color: "w" }
                }
                bottomPlayer={
                    boardOrientation === "white"
                        ? { ...whitePlayer, color: "w" }
                        : { ...blackPlayer, color: "b" }
                }
                game={game}
                onSquareClick={onSquareClick}
                onPieceDrop={handlePieceDrop}
                canDragPiece={canDragPiece}
                boardOrientation={boardOrientation}
                onFlipBoard={() => setBoardOrientation((current) => current === "white" ? "black" : "white")}
                customSquareStyles={customSquareStyles}
                settings={settings}
                animatingPieces={animatingPieces}
                removeAnimation={(id) =>
                    setAnimatingPieces((prev) =>
                        prev.filter((a) => a.id !== id),
                    )
                }
                showVictory={showVictory}
                reactionBursts={reactionBursts}
                serverClock={serverClock}
                timeControl={serverClock?.timeControl || null}
                gameId={gameId}
                opponentStatus={opponentStatus}
                eloChange={eloChange}
                moveError={moveError}
                getStatusMessage={getStatusMessage}
                drawOffered={drawOffered}
                handleRespondDraw={(acc) => {
                    setDrawOffered(false);
                    api.respondDraw(gameId, playerId, acc).catch((e) =>
                        setMoveError(e.message),
                    );
                }}
                handleSendReaction={(r) => {
                    if (!user) return;
                    const room = gameId.toLowerCase();
                    api.sendMessage(room, r)
                        .then((res) => {
                            if (res?.message) {
                                const entry = { playerId, message: r };
                                setChatMessages((prev) => [...prev, entry]);
                                chatMessagesRef.current = [
                                    ...chatMessagesRef.current,
                                    entry,
                                ];
                                // Own reaction bursts immediately — no poll wait.
                                setReactionBursts((prev) =>
                                    [
                                        ...prev,
                                        makeBurst(entry, reactionEmoji(r), {
                                            mine: true,
                                        }),
                                    ].slice(-12),
                                );
                            }
                        })
                        .catch(() => {});
                }}
                chatMessages={chatMessages}
                handleSendMessage={(m) => {
                    if (!user) return;
                    const room = gameId.toLowerCase();
                    api.sendMessage(room, m)
                        .then((res) => {
                            if (res?.message) {
                                setChatMessages((prev) => [
                                    ...prev,
                                    { playerId, message: res.message.body },
                                ]);
                            }
                        })
                        .catch(() => {});
                }}
                playerId={playerId}
                moveHistory={moveHistory}
                gameStatus={gameStatus}
                chatEnabled={Boolean(user)}
                handleOfferDraw={() => {
                    api.offerDraw(gameId, playerId).catch((e) =>
                        setMoveError(e.message),
                    );
                }}
                handleResign={async () => {
                    setDrawOffered(false);
                    const opponentColor =
                        playerColor === "white" ? "black" : "white";
                    try {
                        await api.endOnlineGame({
                            gameId,
                            playerId,
                            result: opponentColor,
                            reason: "resignation",
                            token: localStorage.getItem("chess_user_token"),
                        });
                        setWinner(opponentColor);
                        setEndReason("resignation");
                        setGameStatus("ended");
                        clearOnlineSession();
                        if (gameId) clearOnlineGameState(gameId);
                    } catch (e) {
                        setMoveError(e.message);
                    }
                }}
                canLeave={gameStatus === "ended"}
                onLeave={leaveToLobby}
                capturedPieces={capturedPieces}
            />
        </div>
    );
}
