import { API_BASE_URL, isNetworkError } from "./apiBase";

class ApiService {
    async request(endpoint, options = {}) {
        const url = `${API_BASE_URL}${endpoint}`;
        const token = null;
        const config = {
            ...options,
            credentials: "include",
            headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...options.headers,
            },
        };

        try {
            const response = await fetch(url, config);
            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                const errorMessage =
                    data.error?.message ||
                    data.error ||
                    `HTTP error ${response.status}`;
                const error = new Error(errorMessage);
                error.status = response.status;
                error.code = data?.code || null;
                error.payload = data;
                throw error;
            }

            return data;
        } catch (error) {
            if (isNetworkError(error)) {
                throw new Error(
                    "Cannot reach server. Please check your connection.",
                );
            }
            throw error;
        }
    }

    async updateUsername(username, token = null) {
        return this.request("/auth/update-username", {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: JSON.stringify({ username }),
        });
    }

    async getUserSettings(username, token = null) {
        return this.request(`/users/${encodeURIComponent(username)}/settings`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
    }

    async updateUserSettings(username, settings, token = null) {
        return this.request(`/users/${encodeURIComponent(username)}/settings`, {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: JSON.stringify({ settings }),
        });
    }

    async getLeaderboard(limit = 10, timeControl = null) {
        const pool = timeControl
            ? `&timeControl=${encodeURIComponent(timeControl)}`
            : "";
        return this.request(`/users/leaderboard/top?limit=${limit}${pool}`);
    }

    async getEloHistory(username, limit = 100) {
        return this.request(
            `/users/${encodeURIComponent(username)}/elo-history?limit=${limit}`,
        );
    }

    async getQueueStatus(timeControl = null) {
        const query = timeControl
            ? `?timeControl=${encodeURIComponent(timeControl)}`
            : "";
        return this.request(`/matchmaking/status${query}`);
    }

    async getPublicStats() {
        return this.request("/stats/public");
    }

    async saveGame(payload) {
        return this.request("/games/save", {
            method: "POST",
            body: JSON.stringify(payload),
        });
    }

    async getGameHistory(username, limit = 20) {
        return this.request(
            `/games/history/${encodeURIComponent(username)}?limit=${limit}`,
        );
    }

    async getLocalGameByCode(username, gameCode) {
        return this.request(
            `/games/local/${encodeURIComponent(username)}/${encodeURIComponent(gameCode)}`,
        );
    }

    async getLatestIncompleteLocalGame(username) {
        return this.request(
            `/games/local/latest/${encodeURIComponent(username)}`,
        );
    }

    async createLocalGame({
        gameCode,
        userId,
        username,
        opponentName,
        opponentElo,
        playerColor,
    }) {
        return this.request("/games/local/create", {
            method: "POST",
            body: JSON.stringify({
                gameCode,
                userId,
                username,
                opponentName,
                opponentElo,
                playerColor,
            }),
        });
    }

    async createOnlineGame({
        playerId,
        playerName,
        playerColor,
        playerElo,
        gameCode,
        timeControl,
        variant,
    }) {
        return this.request("/games/online/create", {
            method: "POST",
            body: JSON.stringify({
                playerId,
                playerName,
                playerColor,
                playerElo,
                gameCode,
                timeControl,
                variant,
            }),
        });
    }

    async joinOnlineGame({ gameCode, playerId, playerName, playerElo }) {
        return this.request("/games/online/join", {
            method: "POST",
            body: JSON.stringify({ gameCode, playerId, playerName, playerElo }),
        });
    }

    async leaveOnlineGame({ gameCode, playerId }) {
        return this.request("/games/online/leave", {
            method: "POST",
            body: JSON.stringify({ gameCode, playerId }),
        });
    }

    async getGameByCode(gameCode) {
        return this.request(`/games/by-code/${encodeURIComponent(gameCode)}`);
    }

    async postMove({
        gameId,
        move,
        playerId,
        expectedMoveCount,
        fairPlaySignals,
        token,
    }) {
        const headers = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        return this.request(`/games/${encodeURIComponent(gameId)}/move`, {
            method: "POST",
            headers,
            body: JSON.stringify({
                move,
                playerId,
                expectedMoveCount,
                fairPlaySignals,
            }),
            signal: controller.signal,
        }).finally(() => clearTimeout(timeoutId));
    }

    async adminSearchUsers(query) {
        return this.request(`/admin/users?q=${encodeURIComponent(query)}`);
    }

    async adminBanUser(userId, reason) {
        return this.request(`/admin/users/${encodeURIComponent(userId)}/ban`, {
            method: "POST",
            body: JSON.stringify({ reason }),
        });
    }

    async adminUnbanUser(userId) {
        return this.request(`/admin/users/${encodeURIComponent(userId)}/unban`, {
            method: "POST",
        });
    }

    async adminGetUserAnalytics(userId) {
        return this.request(`/admin/users/${encodeURIComponent(userId)}/analytics`);
    }

    async adminSetUserElo(userId, elo) {
        return this.request(`/admin/users/${encodeURIComponent(userId)}/elo`, {
            method: "PATCH",
            body: JSON.stringify({ elo }),
        });
    }

    async adminDeleteUser(userId) {
        return this.request(`/admin/users/${encodeURIComponent(userId)}`, {
            method: "DELETE",
        });
    }

    // ─── Bot Builder ─────────────────────────────────────────────────────
    async adminListBots() {
        return this.request("/admin/bots");
    }

    async adminListBotModels() {
        return this.request("/admin/bots/models");
    }

    async adminGetBot(botId) {
        return this.request(`/admin/bots/${encodeURIComponent(botId)}`);
    }

    async adminCreateBot(botData) {
        return this.request("/admin/bots", {
            method: "POST",
            body: JSON.stringify(botData),
        });
    }

    async adminUpdateBot(botId, botData) {
        return this.request(`/admin/bots/${encodeURIComponent(botId)}`, {
            method: "PATCH",
            body: JSON.stringify(botData),
        });
    }

    async adminDeleteBot(botId) {
        return this.request(`/admin/bots/${encodeURIComponent(botId)}`, {
            method: "DELETE",
        });
    }

    async adminGetBotActivity(botId, limit = 50) {
        return this.request(`/admin/bots/${encodeURIComponent(botId)}/activity?limit=${limit}`);
    }

    async adminStartBot(botId) {
        return this.request(`/admin/bots/${encodeURIComponent(botId)}/start`, {
            method: "POST",
        });
    }

    async adminStopBot(botId) {
        return this.request(`/admin/bots/${encodeURIComponent(botId)}/stop`, {
            method: "POST",
        });
    }

    async reportFairPlay({ gameId, reason, details, token }) {
        const headers = {};
        if (token) headers["Authorization"] = "Bearer " + token;
        return this.request("/games/integrity/report", {
            method: "POST",
            headers,
            body: JSON.stringify({ gameId, reason, details }),
        });
    }

    // ── Notification inbox ─────────────────────────────────────────────────────
    // Identity always comes from the httpOnly session cookie.
    async getNotifications() {
        return this.request("/notifications");
    }

    // `{ all: true }` clears the inbox, otherwise only the listed ids are read.
    async markNotificationsRead({ all = false, ids = [] } = {}) {
        return this.request("/notifications/read", {
            method: "POST",
            body: JSON.stringify({ all, ids }),
        });
    }

    async endOnlineGame({ gameId, playerId, result, reason, token }) {
        const headers = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        return this.request(`/games/${encodeURIComponent(gameId)}/end`, {
            method: "POST",
            headers,
            body: JSON.stringify({ playerId, result, reason }),
            signal: controller.signal,
        }).finally(() => clearTimeout(timeoutId));
    }

    async resignAllLiveGames(token = null) {
        const headers = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        return this.request("/games/resign-all-live", {
            method: "POST",
            headers,
        });
    }
    async getEngineMove({ fen, bot, debug, history, chess960 = false }) {
        return this.request("/engine/move", {
            method: "POST",
            body: JSON.stringify({ fen, bot, debug, history, chess960 }),
        });
    }

    async getEngineEvaluations({ fens, movetimeMs, chess960 = false }) {
        return this.request("/engine/evaluate-positions", {
            method: "POST",
            body: JSON.stringify({ fens, movetimeMs, chess960 }),
        });
    }

    // ── Puzzle Stats ───────────────────────────────────────────────────────────
    async getPuzzleStats() {
        return this.request("/puzzles/stats/user");
    }

    // Daily puzzle allowance for the current account or device.
    async getPuzzleUsage() {
        return this.request("/puzzles/usage");
    }

    // Account-level daily puzzle streak (stored in the database, not the device).
    async getPuzzleStreak() {
        return this.request("/puzzles/streak");
    }

    // Record today's daily-puzzle solve. Idempotent per day.
    async recordPuzzleStreak() {
        return this.request("/puzzles/streak", { method: "POST" });
    }

    async savePuzzleStats(stats) {
        return this.request("/puzzles/stats/user", {
            method: "PUT",
            body: JSON.stringify(stats),
        });
    }

    // ── Puzzle Generation ─────────────────────────────────────────────────────
    // Server-side generation keeps slow devices responsive: the puzzle is
    // built once on the server (same shared builder as the SSR render) instead
    // of on the user's CPU. The page falls back to local generation when this
    // request is unavailable.
    async generateLessonPuzzle({ lessonId, difficulty, seed }) {
        const params = new URLSearchParams({ lesson: lessonId });
        if (difficulty) params.set("difficulty", difficulty);
        if (Number.isFinite(seed)) params.set("seed", String(seed));
        return this.request(`/puzzles/lesson?${params.toString()}`);
    }

    // ── Learning ─────────────────────────────────────────────────────────────
    async getLessons() {
        return this.request("/lessons");
    }

    async getLesson(lessonId) {
        return this.request(`/lessons/${encodeURIComponent(lessonId)}`);
    }

    async getLessonProgress() {
        return this.request("/lessons/progress");
    }

    async saveLessonProgress(lessonId, progress) {
        return this.request(
            `/lessons/${encodeURIComponent(lessonId)}/progress`,
            {
                method: "POST",
                body: JSON.stringify(progress),
            },
        );
    }

    // ── Opening explorer ─────────────────────────────────────────────────────
    async getOpeningRoots() {
        return this.request("/openings");
    }

    async getOpeningChildren(fen) {
        return this.request(
            `/openings/children?fen=${encodeURIComponent(fen)}`,
        );
    }

    // Book-move lookup for game review: `moves` is a list of
    // `{ fen, uci }` pairs in ply order; the results keep that order.
    async checkBookMoves(moves) {
        return this.request("/openings/book-moves", {
            method: "POST",
            body: JSON.stringify({ moves }),
        });
    }

    async searchOpenings(query) {
        return this.request(`/openings/search?q=${encodeURIComponent(query)}`);
    }

    // ── Social layer: friends ─────────────────────────────────────────────────
    async getFriends() {
        return this.request("/social/friends");
    }

    async addFriend(username) {
        return this.request(`/social/friends/${encodeURIComponent(username)}`, {
            method: "POST",
        });
    }

    async removeFriend(username) {
        return this.request(`/social/friends/${encodeURIComponent(username)}`, {
            method: "DELETE",
        });
    }

    // ── Social layer: lobby / room chat ───────────────────────────────────────
    async getMessages(room, limit = 50) {
        return this.request(
            `/social/chat/${encodeURIComponent(room)}?limit=${limit}`,
        );
    }

    async sendMessage(room, body) {
        return this.request(`/social/chat/${encodeURIComponent(room)}`, {
            method: "POST",
            body: JSON.stringify({ body }),
        });
    }

    // ── Social layer: clubs ───────────────────────────────────────────────────
    async getClubs() {
        return this.request("/social/clubs");
    }

    async createClub({ name, description, slug }) {
        return this.request("/social/clubs", {
            method: "POST",
            body: JSON.stringify({ name, description, slug }),
        });
    }

    async joinClub(slug) {
        return this.request(`/social/clubs/${encodeURIComponent(slug)}/join`, {
            method: "POST",
        });
    }

    // ── Social layer: draw offers & presence ─────────────────────────────────
    async offerDraw(gameId, playerId) {
        return this.request(`/games/${encodeURIComponent(gameId)}/draw-offer`, {
            method: "POST",
            body: JSON.stringify({ playerId }),
        });
    }

    async getDrawOffer(gameId) {
        return this.request(`/games/${encodeURIComponent(gameId)}/draw-offer`);
    }

    async respondDraw(gameId, playerId, accept) {
        return this.request(
            `/games/${encodeURIComponent(gameId)}/draw-respond`,
            {
                method: "POST",
                body: JSON.stringify({ playerId, accept }),
            },
        );
    }

    async presenceHeartbeat() {
        return this.request("/social/presence/heartbeat", { method: "POST" });
    }

    async getPresence(userId) {
        return this.request(`/social/presence/${encodeURIComponent(userId)}`);
    }

    async getUserProfile(username) {
        return this.request(`/users/${encodeURIComponent(username)}`);
    }
}

export const api = new ApiService();
export default api;