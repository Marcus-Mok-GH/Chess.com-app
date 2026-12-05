import { useCallback, useEffect, useRef, useState } from "react";
import pollingService from "../../../services/matchmakingPolling";
import { tNow } from '../../../i18n/translate';

export function useMatchmaking(user, isLoggedIn, settings) {
    const [error, setError] = useState("");
    const [isWaiting, setIsWaiting] = useState(false);
    const [searchTime, setSearchTime] = useState(0);
    const [playersInQueue, setPlayersInQueue] = useState("--");
    const [matchmakingTransport, setMatchmakingTransport] = useState("polling");
    const [matchFound, setMatchFound] = useState(false);

    const searchTimeInterval = useRef(null);
    const matchmakingSessionId = useRef(
        typeof crypto !== "undefined"
            ? crypto.randomUUID()
            : `${Date.now()}_${Math.random().toString(36).slice(2)}`,
    );
    const pendingMatchmakingRef = useRef(false);
    const activePlayerIdRef = useRef(null);
    // Incremented on every start/cancel so stale match_found callbacks
    // arriving after a cancel are ignored.
    const generationRef = useRef(0);
    // Tracks the generation of the most recent startMatchmaking() call. Used
    // to decide whether it is safe to clean up a stale join that resolved
    // after the generation moved on.
    const lastJoinGenRef = useRef(0);

    const clearMatchmakingTimers = useCallback(() => {
        if (searchTimeInterval.current) {
            clearInterval(searchTimeInterval.current);
            searchTimeInterval.current = null;
        }
    }, []);

    const handleCancelMatchmaking = useCallback(async () => {
        // Immediately invalidate any in-flight match_found events
        generationRef.current++;
        pendingMatchmakingRef.current = false;
        clearMatchmakingTimers();

        // Reset UI state synchronously before the async leave
        setSearchTime(0);
        setError("");
        setMatchFound(false);
        setPlayersInQueue("--");
        setIsWaiting(false);

        const pid = activePlayerIdRef.current;
        activePlayerIdRef.current = null;

        if (pid) {
            // Fire-and-forget: leave is best-effort; don't block UI on network
            pollingService.leaveMatchmaking(pid).catch(() => {});
        }
    }, [clearMatchmakingTimers]);

    const startMatchmaking = useCallback(async (timeControl = "unlimited", variant = "standard") => {
        const gen = ++generationRef.current;
        lastJoinGenRef.current = gen;
        setMatchmakingTransport("polling");
        setError("");
        setSearchTime(0);
        setMatchFound(false);

        if (!isLoggedIn || !user) {
            setError(tNow('Sign in required for matchmaking.'));
            return false;
        }

        const currentName = String(user.username || "").trim();
        const parsedElo = Number(user.elo);
        const currentElo = Number.isFinite(parsedElo) ? parsedElo : 1200;
        const newPlayerId = `user_${user.id}_${matchmakingSessionId.current}`;

        activePlayerIdRef.current = newPlayerId;

        const joinResult = await pollingService.joinMatchmaking(
            newPlayerId,
            currentName,
            currentElo,
            true,
            timeControl,
            variant,
        );
        // If generation changed while we were awaiting, user already cancelled.
        // The server keys matchmaking_queue rows on the authenticated user (one
        // row per user) and its leave route cannot scope to a specific client
        // playerId, so blindly calling leaveMatchmaking here could delete a
        // newer generation's row. Only clean up this stale join when no newer
        // join was started after it — otherwise leave the row to be replaced by
        // the newer join's insert.
        if (gen !== generationRef.current) {
            if (lastJoinGenRef.current === gen) {
                pollingService.leaveMatchmaking(newPlayerId).catch(() => {});
            }
            return false;
        }

        if (joinResult?.playerId)
            activePlayerIdRef.current = joinResult.playerId;

        if (!joinResult?.success) {
            setError(
                joinResult?.message ||
                    "Failed to join matchmaking. Please try again.",
            );
            activePlayerIdRef.current = null;
            return false;
        }

        pendingMatchmakingRef.current = true;

        searchTimeInterval.current = setInterval(() => {
            setSearchTime((prev) => prev + 1);
        }, 1000);

        return true;
    }, [isLoggedIn, user]);

    useEffect(() => {
        return () => {
            // Cleanup on unmount — leave queue, clear timers
            if (searchTimeInterval.current)
                clearInterval(searchTimeInterval.current);
            const pid = activePlayerIdRef.current;
            if (pid) {
                pollingService.leaveMatchmaking(pid).catch(() => {});
            }
        };
    }, []);

    return {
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
    };
}
