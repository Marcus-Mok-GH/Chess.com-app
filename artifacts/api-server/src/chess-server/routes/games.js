import express from 'express';
import { query, withTransaction } from '../db.js';
import { accountIdForPlayer, activeGameMatchesAccount, findActiveGameForAccount, lockAccounts } from '../services/activeGameGuard.js';
import crypto from 'crypto';
import { gameRules, normalizeVariant, startingFenFor } from '../services/chess960.js';
import { errorResponse, handleRouteError } from '../middleware/errors.js';
import { userIdFromPlayerId } from '../services/gameUtils.js';
import { getGameService } from '../services/gameService.js';
import { playManagedBotTurn } from '../services/managedBots.js';
import { getSessionCookieToken, getSessionToken, validateSession } from '../auth.js';
import { getIntegrityReviews, isIntegrityReviewer, scheduleGameAnalysis, recordIntegrityDecision } from '../services/antiCheatService.js';
import { getOnlineGameKv } from '../kv/onlineGameKv.js';
import { getDrawOfferKv, DRAW_OFFER_STORAGE_ERROR } from '../kv/drawOfferKv.js';
import { sanitizeFairPlaySignals, withFairPlayMetadata } from '../services/fairPlayTelemetry.js';
import {
  applyMoveToClock,
  evaluateClock,
  initialClockMs,
  normalizeTimeControl,
  opponentOf,
  sideToMoveFromFen,
} from '../services/chessClock.js';

const router = express.Router();

function getStoredMove(entry) {
  if (entry && typeof entry === 'object') return entry;
  if (typeof entry !== 'string') return null;
  const trimmed = entry.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try { return JSON.parse(trimmed); } catch { return null; }
  }
  return trimmed;
}

function replayStoredHistory(moveHistory, variant, startFen) {
  if (!Array.isArray(moveHistory)) return null;
  // A chess960 game's moves are only legal from its shuffled start.
  const replay = gameRules(startFen, variant);
  try {
    for (const entry of moveHistory) {
      const move = getStoredMove(entry);
      if (!move || !replay.move(move)) return null;
    }
    return replay;
  } catch {
    return null;
  }
}

// Generate a unique game code
function generateGameCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

/**
 * Ends a game whose side to move has flagged on time.
 *
 * Goes through gameService.endGame so a timeout is finalized exactly like any
 * other terminal result: an atomic `WHERE status = 'playing'` transition (at
 * most one concurrent timeout wins), the completed-game snapshot, KV eviction,
 * ranked Elo, and post-game analysis. The reason is annotated afterwards
 * because endGame does not record one.
 *
 * Returns the winner color, or null when the game was already finished.
 */
async function finishGameOnTimeout(gameId, game, flaggedColor) {
  const winner = opponentOf(flaggedColor);
  const ended = await getGameService().endGame(gameId, winner);
  if (!ended) return null;

  await query(
    `UPDATE active_games
     SET end_reason = 'timeout', clock_running_since = NULL, updated_at = CURRENT_TIMESTAMP
     WHERE game_id = $1`,
    [gameId]
  );

  console.log(`[Games] ${gameId} ended on time — ${winner} wins (${flaggedColor} flagged)`);
  return winner;
}

// Match a playerId against a game's seats. Prefers the exact seat string so two
// sessions from the same account do not both resolve (same rule as /:gameId/move);
// falls back to normalized user-id comparison for legacy games without
// session-suffixed player ids.
function seatedPlayerId(game, requestUid, playerId) {
  if (!game || !playerId) return null;
  let isWhite = String(game.white_player_id) === playerId;
  let isBlack = String(game.black_player_id) === playerId;
  if (!isWhite && !isBlack && requestUid != null) {
    const whiteUid = userIdFromPlayerId(game.white_player_id);
    const blackUid = userIdFromPlayerId(game.black_player_id);
    isWhite = whiteUid != null && requestUid === whiteUid;
    isBlack = blackUid != null && requestUid === blackUid;
  }
  if (isWhite) return game.white_player_id;
  if (isBlack) return game.black_player_id;
  return null;
}

// Shared authentication for the local-game endpoints. Prefers the Bearer
// header, but falls back to the httpOnly session cookie: browser clients
// authenticate with the cookie on every credentialed request, and some clients
// mirror a stale/truncated session id as a Bearer token, so a failed Bearer
// must not lock the player out when the cookie is valid. Writes the error
// response itself and returns null when the caller should stop; otherwise
// returns { authUserId, username } for the authenticated account.
async function authenticateLocalPlayer(req, res, requestedUserId) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;
  const cookieToken = getSessionCookieToken(req);
  if (!bearerToken && !cookieToken) {
    errorResponse(res, 401, 'Authentication required');
    return null;
  }
  let authUserId = bearerToken ? await validateSession(bearerToken) : null;
  if (authUserId == null && cookieToken && cookieToken !== bearerToken) {
    authUserId = await validateSession(cookieToken);
  }
  if (!authUserId) {
    errorResponse(res, 401, 'Invalid or expired session');
    return null;
  }
  if (requestedUserId != null && String(requestedUserId) !== String(authUserId)) {
    errorResponse(res, 403, 'Session identity does not match player');
    return null;
  }

  const accountResult = await query('SELECT username FROM users WHERE id = $1', [authUserId]);
  if (accountResult.rows.length === 0) {
    errorResponse(res, 401, 'Authenticated user not found');
    return null;
  }
  return { authUserId, username: accountResult.rows[0].username };
}

// Integrity review endpoints are restricted to CHESS_REVIEW_ADMIN_IDS.
router.get('/integrity/reviews', async (req, res) => {
  try {
    const userId = await validateSession(getSessionToken(req));
    if (!isIntegrityReviewer(userId)) return errorResponse(res, 403, 'Integrity review access denied');
    const reviews = await getIntegrityReviews({ status: req.query.status || null, limit: req.query.limit });
    return res.json({ success: true, reviews });
  } catch (error) { return handleRouteError(res, error, 'Failed to load integrity reviews'); }
});

router.post('/integrity/reviews/:gameId/analyze', async (req, res) => {
  try {
    const userId = await validateSession(getSessionToken(req));
    if (!isIntegrityReviewer(userId)) return errorResponse(res, 403, 'Integrity review access denied');
    const game = await query('SELECT game_code, game_mode, status FROM games WHERE game_code = $1', [req.params.gameId]);
    if (!game.rows[0]) return errorResponse(res, 404, 'Game not found');
    if (game.rows[0].game_mode !== 'ranked' || game.rows[0].status !== 'completed') return errorResponse(res, 409, 'Only completed ranked games can be analyzed');
    scheduleGameAnalysis(game.rows[0].game_code);
    return res.status(202).json({ success: true, queued: true, gameCode: game.rows[0].game_code });
  } catch (error) { return handleRouteError(res, error, 'Failed to queue integrity analysis'); }
});

const FAIR_PLAY_REPORT_REASONS = new Set(['engine_assistance', 'outside_help', 'account_sharing', 'suspicious_behavior', 'other']);

router.post('/integrity/report', async (req, res) => {
  try {
    const authUserId = await validateSession(getSessionToken(req));
    if (!authUserId) return errorResponse(res, 401, 'Authentication required');
    const gameCode = String(req.body?.gameId || '').trim().toUpperCase();
    const reason = String(req.body?.reason || '').trim();
    const details = req.body?.details == null ? null : String(req.body.details).trim().slice(0, 1000);
    if (!gameCode || !FAIR_PLAY_REPORT_REASONS.has(reason)) return errorResponse(res, 400, 'Valid game ID and report reason are required');

    const gameResult = await query('SELECT game_code, white_player_id, black_player_id FROM games WHERE game_code = $1 LIMIT 1', [gameCode]);
    const game = gameResult.rows[0];
    if (!game) return errorResponse(res, 404, 'Game not found');
    const reporterId = String(authUserId);
    const isWhite = String(game.white_player_id || '') === reporterId;
    const isBlack = String(game.black_player_id || '') === reporterId;
    if (!isWhite && !isBlack) return errorResponse(res, 403, 'Only a game participant can report it');
    const reportedPlayerId = isWhite ? game.black_player_id : game.white_player_id;
    if (!reportedPlayerId) return errorResponse(res, 400, 'No opponent is attached to this game');

    const report = await query(
      "INSERT INTO fair_play_reports (game_code, reporter_id, reported_player_id, reason, details) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (game_code, reporter_id) DO UPDATE SET reason = EXCLUDED.reason, details = EXCLUDED.details, status = 'open', updated_at = CURRENT_TIMESTAMP RETURNING id, game_code, reason, status, created_at",
      [gameCode, reporterId, String(reportedPlayerId), reason, details]
    );
    return res.status(201).json({ success: true, report: report.rows[0] });
  } catch (error) { return handleRouteError(res, error, 'Failed to submit fair-play report'); }
});

router.get('/integrity/reports', async (req, res) => {
  try {
    const reviewerId = await validateSession(getSessionToken(req));
    if (!isIntegrityReviewer(reviewerId)) return errorResponse(res, 403, 'Integrity review access denied');
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const reports = await query("SELECT * FROM fair_play_reports ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, created_at DESC LIMIT $1", [limit]);
    return res.json({ success: true, reports: reports.rows });
  } catch (error) { return handleRouteError(res, error, 'Failed to load fair-play reports'); }
});

router.patch('/integrity/reviews/:gameId', async (req, res) => {
  try {
    const reviewerId = await validateSession(getSessionToken(req));
    if (!isIntegrityReviewer(reviewerId)) return errorResponse(res, 403, 'Integrity review access denied');
    const decision = String(req.body?.decision || '');
    if (!['confirmed', 'cleared', 'needs_review'].includes(decision)) return errorResponse(res, 400, 'Invalid review decision');
    const review = await recordIntegrityDecision(req.params.gameId.toUpperCase(), { decision, reviewerId, note: req.body?.note });
    if (!review) return errorResponse(res, 404, 'Integrity review not found');
    return res.json({ success: true, review });
  } catch (error) { return handleRouteError(res, error, 'Failed to update integrity review'); }
});

// Save game result
router.post('/save', async (req, res) => {
  try {
    const {
      gameMode = 'local',
      userId: requestedUserId,
      result,
      moveHistory = [],
      opponentName = 'Bot',
      opponentElo,
      playerColor = 'white',
      finalFen,
      gameCode: requestedGameCode,
      fairPlaySignals,
      variant: requestedVariant,
      startFen,
    } = req.body;

    if (!result) return errorResponse(res, 400, 'Result is required');
    if (!Array.isArray(moveHistory)) return errorResponse(res, 400, 'Move history must be an array');
    if (gameMode !== 'local') return errorResponse(res, 400, 'Only local games can be saved through this endpoint');
    if (!['white', 'black'].includes(playerColor)) return errorResponse(res, 400, 'Invalid player color');

    const auth = await authenticateLocalPlayer(req, res, requestedUserId);
    if (!auth) return;
    const { authUserId, username } = auth;

    const gameCode = (requestedGameCode || generateGameCode()).toString().toUpperCase();
    const whiteName = playerColor === 'white' ? username : opponentName;
    const blackName = playerColor === 'black' ? username : opponentName;
    const whiteId = playerColor === 'white' ? authUserId : null;
    const blackId = playerColor === 'black' ? authUserId : null;
    const status = result === 'in_progress' ? 'in_progress' : 'completed';

    const insertResult = await query(
      `INSERT INTO games (
        game_code, white_player_id, black_player_id, white_player_name,
        black_player_name, result, game_mode, fen, move_history, status,
        variant, start_fen
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $12, $13)
      ON CONFLICT (game_code) DO UPDATE SET
        white_player_id = EXCLUDED.white_player_id,
        black_player_id = EXCLUDED.black_player_id,
        white_player_name = EXCLUDED.white_player_name,
        black_player_name = EXCLUDED.black_player_name,
        result = EXCLUDED.result,
        game_mode = EXCLUDED.game_mode,
        fen = EXCLUDED.fen,
        move_history = EXCLUDED.move_history,
        status = EXCLUDED.status,
        variant = EXCLUDED.variant, start_fen = EXCLUDED.start_fen,
        updated_at = CURRENT_TIMESTAMP
      WHERE (games.white_player_id = $11 OR games.black_player_id = $11)
        -- A finished game stays finished: a late in-progress snapshot from the
        -- board must never re-open a match that was resigned or ended.
        AND (games.result IS NULL OR games.result = 'in_progress'
             OR EXCLUDED.result <> 'in_progress')
      RETURNING id, game_code, created_at`,
      [gameCode, whiteId, blackId, whiteName || 'Unknown', blackName || 'Bot',
       result, gameMode, finalFen || null, moveHistory, status, authUserId,
       normalizeVariant(requestedVariant), startFen || null]
    );
    if (insertResult.rows.length === 0) {
      // A late in-progress snapshot of a finished game is refused by the
      // update guard. That is not an error for the owner: report it as a
      // successful no-op so the board does not log a false failure.
      const existing = await query(
        `SELECT id, game_code, result, white_player_id, black_player_id
         FROM games WHERE game_code = $1 LIMIT 1`,
        [gameCode]
      );
      const existingGame = existing.rows[0];
      const isOwner = existingGame && (
        String(existingGame.white_player_id) === String(authUserId) ||
        String(existingGame.black_player_id) === String(authUserId)
      );
      const alreadyFinished = existingGame?.result && existingGame.result !== 'in_progress';
      if (isOwner && alreadyFinished && result === 'in_progress') {
        return res.json({
          success: true,
          message: 'Game already finished',
          gameId: existingGame.id,
          gameCode: existingGame.game_code,
        });
      }
      return errorResponse(res, 409, 'Game code belongs to another player');
    }

    console.log(`[Games] saved – code: ${gameCode}, mode: ${gameMode}, result: ${result}`);

    // Local results are archived but never rated: a local board runs in the
    // browser, so its result and move history are not authoritative enough to
    // mutate server-side ELO or aggregate rated statistics.
    res.json({
      success: true,
      message: 'Game saved successfully',
      gameId: insertResult.rows[0].id,
      gameCode: insertResult.rows[0].game_code,
    });
  } catch (error) {
    console.error('Save game error:', error);
    return handleRouteError(res, error, 'Failed to save game');
  }
});

// Create a local game placeholder
router.post('/local/create', async (req, res) => {
  try {
    const { gameCode: requestedGameCode, userId: requestedUserId, opponentName = 'Bot',
            opponentElo, playerColor = 'white', variant: requestedVariant, startFen } = req.body;

    if (!['white', 'black'].includes(playerColor)) return errorResponse(res, 400, 'Invalid player color');

    const auth = await authenticateLocalPlayer(req, res, requestedUserId);
    if (!auth) return;
    const { authUserId, username } = auth;

    const gameCode = (requestedGameCode || generateGameCode()).toString().toUpperCase();
    const whiteName = playerColor === 'white' ? username : opponentName;
    const blackName = playerColor === 'black' ? username : opponentName;
    const whiteId = playerColor === 'white' ? authUserId : null;
    const blackId = playerColor === 'black' ? authUserId : null;

    const createResult = await query(
      `INSERT INTO games (
        game_code, white_player_id, black_player_id, white_player_name,
        black_player_name, result, game_mode, fen, move_history, status,
        variant, start_fen
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $12, $13)
      ON CONFLICT (game_code) DO UPDATE SET
        white_player_id = EXCLUDED.white_player_id,
        black_player_id = EXCLUDED.black_player_id,
        white_player_name = EXCLUDED.white_player_name,
        black_player_name = EXCLUDED.black_player_name,
        result = EXCLUDED.result, game_mode = EXCLUDED.game_mode,
        fen = EXCLUDED.fen, move_history = EXCLUDED.move_history,
        status = EXCLUDED.status, updated_at = CURRENT_TIMESTAMP,
        variant = EXCLUDED.variant, start_fen = EXCLUDED.start_fen
      WHERE games.white_player_id = $11 OR games.black_player_id = $11
      RETURNING game_code`,
      [gameCode, whiteId, blackId, whiteName || 'Unknown', blackName || 'Bot',
       'in_progress', 'local', null, [], 'in_progress', authUserId,
       normalizeVariant(requestedVariant), startFen || null]
    );
    if (createResult.rows.length === 0) {
      return errorResponse(res, 409, 'Game code belongs to another player');
    }

    res.json({ success: true, gameCode });
  } catch (error) {
    console.error('Create local game error:', error);
    return handleRouteError(res, error, 'Failed to create local game');
  }
});

router.get('/local/latest/:username', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const sessionToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : getSessionToken(req);
    if (!sessionToken) return errorResponse(res, 401, 'Authentication required');

    const authUserId = await validateSession(sessionToken);
    if (!authUserId) return errorResponse(res, 401, 'Invalid or expired session');

    const result = await query(
      `SELECT game_code, result, fen, move_history, game_mode, created_at, updated_at,
              white_player_id, black_player_id, white_player_name, black_player_name,
              variant, start_fen
       FROM games
       WHERE game_mode = 'local'
         AND result = 'in_progress'
         AND (white_player_id = $1 OR black_player_id = $1)
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 1`,
      [authUserId]
    );

    res.json(result.rows[0] || null);
  } catch (error) {
    return handleRouteError(res, error, 'Failed to get latest incomplete local game');
  }
});

// Get local game by code for a specific user
router.get('/local/:username/:gameCode', async (req, res) => {
  try {
    const { gameCode } = req.params;
    if (!gameCode) return errorResponse(res, 400, 'Game code is required');

    const authHeader = req.headers.authorization;
    const sessionToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : getSessionToken(req);
    if (!sessionToken) return errorResponse(res, 401, 'Authentication required');

    const authUserId = await validateSession(sessionToken);
    if (!authUserId) return errorResponse(res, 401, 'Invalid or expired session');

    const result = await query(
      `SELECT game_code, result, fen, move_history, game_mode, created_at,
              white_player_id, black_player_id, white_player_name, black_player_name,
              variant, start_fen
       FROM games
       WHERE game_code = $1 AND game_mode = 'local'
         AND (white_player_id = $2 OR black_player_id = $2)
       LIMIT 1`,
      [gameCode.toUpperCase(), authUserId]
    );

    if (result.rows.length === 0) return errorResponse(res, 404, 'Game not found');
    res.json(result.rows[0]);
  } catch (error) {
    return handleRouteError(res, error, 'Failed to get local game');
  }
});

// Create a friendly online game
router.post('/online/create', async (req, res) => {
  try {
    const { gameCode: requestedGameCode, playerId, playerName,
            playerColor = 'white', playerElo, timeControl, variant: requestedVariant } = req.body;
    if (!playerId || !playerName) return errorResponse(res, 400, 'Player id and name are required');
    if (!['white', 'black'].includes(playerColor)) return errorResponse(res, 400, 'Invalid player color');
    const resolvedTimeControl = normalizeTimeControl(timeControl);
    // The rules are fixed when the game is created: a chess960 game draws one
    // of the 960 shuffled positions now and starts from it.
    const variant = normalizeVariant(requestedVariant);
    const startFen = startingFenFor(variant);
    const startingMs = initialClockMs(resolvedTimeControl);
    if (playerElo != null && (!Number.isFinite(playerElo) || playerElo < 0 || playerElo > 4000)) {
      return errorResponse(res, 400, 'Invalid player ELO');
    }

    const gameCode = (requestedGameCode || generateGameCode()).toString().toUpperCase();
    const isWhite = playerColor === 'white';
    const created = await withTransaction(async (client) => {
      await lockAccounts(client, [playerId]);
      const activeGame = await findActiveGameForAccount(client, playerId, { excludeGameId: gameCode });
      if (activeGame) return false;

      await client.query(
        `INSERT INTO active_games (
          game_id, white_player_id, black_player_id, white_player_name,
          black_player_name, white_elo, black_elo, status, game_mode,
          time_control, white_time_ms, black_time_ms, clock_running_since,
          fen, variant, start_fen
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        ON CONFLICT (game_id) DO UPDATE SET
          white_player_id = EXCLUDED.white_player_id,
          black_player_id = EXCLUDED.black_player_id,
          white_player_name = EXCLUDED.white_player_name,
          black_player_name = EXCLUDED.black_player_name,
          white_elo = EXCLUDED.white_elo, black_elo = EXCLUDED.black_elo,
          status = EXCLUDED.status, game_mode = EXCLUDED.game_mode,
          time_control = EXCLUDED.time_control,
          white_time_ms = EXCLUDED.white_time_ms,
          black_time_ms = EXCLUDED.black_time_ms,
          clock_running_since = EXCLUDED.clock_running_since,
          fen = EXCLUDED.fen, variant = EXCLUDED.variant, start_fen = EXCLUDED.start_fen,
          end_reason = NULL,
          updated_at = CURRENT_TIMESTAMP`,
        [gameCode, isWhite ? playerId : null, isWhite ? null : playerId,
         isWhite ? playerName : null, isWhite ? null : playerName,
         isWhite ? playerElo || null : null, isWhite ? null : playerElo || null,
         'waiting', 'friendly',
         resolvedTimeControl, startingMs, startingMs,
         // The clock only starts once an opponent takes the second seat.
         null, startFen, variant, startFen]
      );
      return true;
    });

    if (!created) return errorResponse(res, 409, 'You are already in an active online match');

    const kv = getOnlineGameKv();
    await kv.set(gameCode, {
      game_id: gameCode, game_code: gameCode,
      fen: startFen,
      move_history: [], move_count: 0, status: 'waiting', game_mode: 'friendly',
      variant, start_fen: startFen,
      white_player_id: isWhite ? playerId : null, black_player_id: isWhite ? null : playerId,
      white_player_name: isWhite ? playerName : null, black_player_name: isWhite ? null : playerName,
      white_elo: isWhite ? playerElo || null : null, black_elo: isWhite ? null : playerElo || null,
      time_control: resolvedTimeControl, white_time_ms: startingMs, black_time_ms: startingMs,
      clock_running_since: null,
    });

    res.json({ success: true, gameCode, playerColor, timeControl: resolvedTimeControl, variant, startFen });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to create online game');
  }
});

// Join a friendly online game
router.post('/online/join', async (req, res) => {
  try {
    const { gameCode, playerId, playerName, playerElo } = req.body;
    if (!gameCode || !playerId || !playerName)
      return errorResponse(res, 400, 'Game code, player id, and name are required');
    if (playerElo != null && (!Number.isFinite(playerElo) || playerElo < 0 || playerElo > 4000)) {
      return errorResponse(res, 400, 'Invalid player ELO');
    }

    const normalizedGameCode = gameCode.toUpperCase();
    const joinResult = await withTransaction(async (client) => {
      await lockAccounts(client, [playerId]);
      const existing = await client.query('SELECT * FROM active_games WHERE game_id = $1', [normalizedGameCode]);
      if (existing.rows.length === 0) return { error: 'not_found' };

      const game = existing.rows[0];
      if (game.status !== 'waiting') return { error: 'not_waiting' };
      if (activeGameMatchesAccount(game, playerId)) return { error: 'already_assigned' };

      const activeGame = await findActiveGameForAccount(client, playerId, { excludeGameId: normalizedGameCode });
      if (activeGame) return { error: 'active' };

      const isWhiteOpen = !game.white_player_id;
      const assignedColor = isWhiteOpen ? 'white' : 'black';
      // A timed game's clock starts the moment the second seat fills, so the
      // creator is not charged for the time spent waiting for an opponent.
      const clockStartsAt = initialClockMs(game.time_control) != null ? new Date() : null;
      const updated = await client.query(
        `UPDATE active_games
         SET white_player_id = COALESCE(white_player_id, $2),
             black_player_id = COALESCE(black_player_id, $3),
             white_player_name = COALESCE(white_player_name, $4),
             black_player_name = COALESCE(black_player_name, $5),
             white_elo = COALESCE(white_elo, $6),
             black_elo = COALESCE(black_elo, $7),
             status = 'playing',
             clock_running_since = $8,
             updated_at = CURRENT_TIMESTAMP
         WHERE game_id = $1 AND status = 'waiting'
           AND ((white_player_id IS NULL AND black_player_id IS NOT NULL)
             OR (white_player_id IS NOT NULL AND black_player_id IS NULL))
         RETURNING *`,
        [normalizedGameCode,
         isWhiteOpen ? playerId : null, isWhiteOpen ? null : playerId,
         isWhiteOpen ? playerName : null, isWhiteOpen ? null : playerName,
         isWhiteOpen ? playerElo || null : null, isWhiteOpen ? null : playerElo || null,
         clockStartsAt]
      );
      if (!updated.rows[0]) return { error: 'join_conflict' };
      return { game, assignedColor };
    });

    if (joinResult.error === 'not_found') return errorResponse(res, 404, 'Game not found');
    if (joinResult.error === 'not_waiting') return errorResponse(res, 400, 'Game already started or ended');
    if (joinResult.error === 'already_assigned') return errorResponse(res, 409, 'You are already assigned to this game');
    if (joinResult.error === 'active') return errorResponse(res, 409, 'You are already in an active online match');
    if (joinResult.error === 'join_conflict') return errorResponse(res, 409, 'Game was joined by another player');

    const { game, assignedColor } = joinResult;
    const isWhiteOpen = assignedColor === 'white';
    const timeControl = normalizeTimeControl(game.time_control);
    const startingMs = initialClockMs(timeControl);
    const timed = startingMs != null;
    await getOnlineGameKv().set(normalizedGameCode, {
      game_id: normalizedGameCode, game_code: normalizedGameCode,
      fen: game.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      move_history: game.move_history || [], move_count: game.move_count || 0,
      status: 'playing', game_mode: game.game_mode || 'friendly',
      white_player_id: isWhiteOpen ? playerId : game.white_player_id,
      black_player_id: isWhiteOpen ? game.black_player_id : playerId,
      white_player_name: isWhiteOpen ? playerName : game.white_player_name,
      black_player_name: isWhiteOpen ? game.black_player_name : playerName,
      white_elo: isWhiteOpen ? playerElo || null : game.white_elo,
      black_elo: isWhiteOpen ? game.black_elo : playerElo || null,
      time_control: timeControl,
      variant: normalizeVariant(game.variant),
      start_fen: game.start_fen || null,
      white_time_ms: timed ? (game.white_time_ms ?? startingMs) : null,
      black_time_ms: timed ? (game.black_time_ms ?? startingMs) : null,
      clock_running_since: timed ? new Date() : null,
    });

    res.json({
      success: true,
      gameCode: normalizedGameCode,
      playerColor: assignedColor,
      timeControl,
      variant: normalizeVariant(game.variant),
      startFen: game.start_fen || null,
    });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to join online game');
  }
});

// Leave/abandon a friendly online game seat.
// Match by account identity so session-suffixed player ids still clear waiting codes.
router.post('/online/leave', async (req, res) => {
  try {
    const { gameCode, playerId } = req.body;
    if (!gameCode || !playerId) return errorResponse(res, 400, 'Game code and player id are required');
    const normalizedGameCode = gameCode.toUpperCase();
    const outcome = await withTransaction(async (client) => {
      await lockAccounts(client, [playerId]);
      const existing = await client.query(
        `SELECT game_id, white_player_id, black_player_id, status
         FROM active_games
         WHERE game_id = $1
         FOR UPDATE`,
        [normalizedGameCode],
      );
      if (existing.rows.length === 0) return { action: 'missing' };

      const game = existing.rows[0];
      if (!activeGameMatchesAccount(game, playerId)) return { action: 'forbidden' };
      if (game.status !== 'waiting' && game.status !== 'playing') return { action: 'inactive' };

      await client.query(
        `UPDATE active_games
         SET status = 'ended',
             end_reason = COALESCE(end_reason, 'abandoned'),
             updated_at = CURRENT_TIMESTAMP
         WHERE game_id = $1 AND status IN ('waiting', 'playing')`,
        [normalizedGameCode],
      );
      return { action: 'left' };
    });

    if (outcome?.action === 'forbidden') {
      return errorResponse(res, 403, 'Unauthorized — not your game');
    }

    if (outcome?.action === 'left') {
      await getOnlineGameKv().del(normalizedGameCode);
    }

    res.json({ success: true });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to leave online game');
  }
});

// Get game history
router.get('/history/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const limit = Math.max(1, Math.min(parseInt(req.query.limit) || 20, 100));
    // The history list only renders summary fields, so keep fen and
    // move_history (a large JSON column) out of the response payload.
    // Resolve the account once up front instead of running per-row
    // username subqueries, which forced a full table scan.
    const userResult = await query(
      `SELECT id, username FROM users
       WHERE id::text = $1 OR LOWER(username) = LOWER($1)
       LIMIT 1`,
      [username]
    );
    const user = userResult.rows[0] || null;
    const userId = user ? user.id : null;
    // Fall back to the raw identifier so name-only rows (guest/friendly
    // games stored by display name) still match when no account exists.
    const name = user ? user.username : username;
    const result = await query(
      `SELECT game_code, result, game_mode, created_at, variant
       FROM games
       WHERE white_player_id = $1
          OR black_player_id = $1
          OR LOWER(white_player_name) = LOWER($2)
          OR LOWER(black_player_name) = LOWER($2)
       ORDER BY created_at DESC LIMIT $3`,
      [userId, name, limit]
    );
    res.json(result.rows);
  } catch (error) {
    return handleRouteError(res, error, 'Failed to get game history');
  }
});

// Get per-user move history for a match
router.get('/match-moves/:gameId/:username', async (req, res) => {
  try {
    const { gameId, username } = req.params;
    if (!gameId || !username) return errorResponse(res, 400, 'Game ID and username are required');

    const result = await query(
      `SELECT game_id, username, move_history, updated_at
       FROM match_moves
       WHERE game_id = $1 AND LOWER(username) = LOWER($2)
       LIMIT 1`,
      [gameId.trim().toUpperCase(), username.trim()]
    );
    if (result.rows.length === 0) return errorResponse(res, 404, 'Match moves not found');

    const row = result.rows[0];
    return res.json({ gameId: row.game_id, username: row.username,
      moveHistory: row.move_history || [], updatedAt: row.updated_at });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to get match moves');
  }
});

// Normalize a raw DB row or KV state into a consistent response shape
// so clients always receive the same fields regardless of source.
function normalizeGameResponse(row) {
  if (!row) return null;
  const move_history = Array.isArray(row.move_history)
    ? row.move_history
    : [];
  // Live clock state is derived here so clients never have to reason about
  // elapsed time themselves: remaining values are as of this response.
  const clock = evaluateClock(row);
  return {
    game_id: row.game_id || row.game_code || null,
    game_code: row.game_code || row.game_id || null,
    fen: row.fen || null,
    move_history,
    move_count: typeof row.move_count === 'number' ? row.move_count : move_history.length,
    status: row.status || 'unknown',
    game_mode: row.game_mode || 'friendly',
    white_player_id: row.white_player_id || null,
    black_player_id: row.black_player_id || null,
    white_player_name: row.white_player_name || null,
    black_player_name: row.black_player_name || null,
    white_elo: typeof row.white_elo === 'number' ? row.white_elo : null,
    black_elo: typeof row.black_elo === 'number' ? row.black_elo : null,
    result: row.result || null,
    end_reason: row.end_reason || null,
    variant: normalizeVariant(row.variant),
    start_fen: row.start_fen || null,
    time_control: clock.timeControl,
    white_time_ms: clock.whiteMs,
    black_time_ms: clock.blackMs,
    clock_running_since: clock.runningSince || null,
    clock_side: clock.limited ? clock.sideToMove : null,
    created_at: row.created_at || null,
  };
}

// Get game by code — query active_games first; KV serves as fast-path when at
// least as new, otherwise DB is authoritative and repopulates KV.
// DB errors fall back to KV as degraded mode.
router.get('/by-code/:gameCode', async (req, res) => {
  try {
    const { gameCode } = req.params;
    if (!gameCode) return errorResponse(res, 400, 'Game code is required');

    const normalizedCode = gameCode.toUpperCase();
    const kv = getOnlineGameKv();

    const kvState = await kv.get(normalizedCode);

    let dbRow = null;
    try {
      const activeResult = await query(
        `SELECT game_id, game_id AS game_code, result, fen, move_history,
                game_mode, status, created_at, end_reason,
                white_player_id, black_player_id,
                white_player_name, black_player_name,
                white_elo, black_elo, move_count, variant, start_fen,
                time_control, white_time_ms, black_time_ms, clock_running_since
         FROM active_games WHERE game_id = $1 LIMIT 1`,
        [normalizedCode]
      );
      if (activeResult.rows.length > 0) {
        dbRow = activeResult.rows[0];
      }

      // Lazy, server-authoritative flag fall: any read of a live timed game
      // resolves it, so a timeout is finalized even when the flagged player
      // has disconnected and never sends another move. No scheduler needed,
      // which keeps this correct on serverless hosts.
      if (dbRow) {
        const clock = evaluateClock(dbRow);
        if (clock.flagged && dbRow.status === 'playing') {
          const winner = await finishGameOnTimeout(normalizedCode, dbRow, clock.flagged);
          if (winner) {
            const settled = await query(
              `SELECT game_id, game_id AS game_code, result, fen, move_history,
                      game_mode, status, created_at, end_reason,
                      white_player_id, black_player_id,
                      white_player_name, black_player_name,
                      white_elo, black_elo, move_count, variant, start_fen,
                      time_control, white_time_ms, black_time_ms, clock_running_since
               FROM active_games WHERE game_id = $1 LIMIT 1`,
              [normalizedCode]
            );
            dbRow = settled.rows[0] || { ...dbRow, status: 'ended', result: winner, end_reason: 'timeout' };
            return res.json(normalizeGameResponse(dbRow));
          }
        }
      }
    } catch (dbErr) {
      console.error('[Games] active_games query failed (non-fatal):', dbErr?.message);
      if (kvState) return res.json(normalizeGameResponse(kvState));
      return handleRouteError(res, dbErr, 'Failed to get game');
    }

    if (dbRow) {
      if (dbRow.status === 'playing') {
        try {
          dbRow = await playManagedBotTurn(dbRow);
        } catch (error) {
          console.error('[Games] Managed bot turn failed:', error);
        }
      }
      if (kvState && typeof kvState.move_count === 'number' && typeof dbRow.move_count === 'number') {
        if (kvState.status !== dbRow.status) {
          await kv.set(normalizedCode, dbRow);
          return res.json(normalizeGameResponse(dbRow));
        }
        if (kvState.move_count >= dbRow.move_count) {
          return res.json(normalizeGameResponse(kvState));
        }
        await kv.set(normalizedCode, dbRow);
        return res.json(normalizeGameResponse(dbRow));
      }
      await kv.set(normalizedCode, dbRow);
      return res.json(normalizeGameResponse(dbRow));
    }

    let completedRow = null;
    try {
      const result = await query(
        `SELECT game_code, result, fen, move_history, game_mode, status, created_at,
                white_player_id, black_player_id, white_player_name, black_player_name,
                variant, start_fen
         FROM games WHERE game_code = $1 LIMIT 1`,
        [normalizedCode]
      );
      if (result.rows.length > 0) {
        completedRow = result.rows[0];
      }
    } catch (gameErr) {
      console.error('[Games] games query failed (non-fatal):', gameErr?.message);
      if (kvState) return res.json(normalizeGameResponse(kvState));
      return handleRouteError(res, gameErr, 'Failed to get game');
    }

    if (completedRow) return res.json(normalizeGameResponse(completedRow));

    if (kvState) return res.json(normalizeGameResponse(kvState));
    return errorResponse(res, 404, 'Game not found');
  } catch (error) {
    return handleRouteError(res, error, 'Failed to get game');
  }
});

// Server-authoritative move endpoint for online games.
// Accepts only the attempted move + player identity + expected move_count.
// Validates with chess.js from stored FEN, atomically compare-and-set updates.
router.post('/:gameId/move', async (req, res) => {
  try {
    const gameId = (req.params.gameId || '').toUpperCase();
    const { move, playerId, expectedMoveCount, fairPlaySignals } = req.body;

    if (!gameId || typeof gameId !== 'string' || gameId.length < 2) {
      return errorResponse(res, 400, 'Invalid game ID');
    }
    if (!playerId || typeof playerId !== 'string') {
      return errorResponse(res, 400, 'Invalid player ID');
    }
    if (!move || typeof move !== 'object') {
      return errorResponse(res, 400, 'Invalid move payload');
    }
    if (typeof expectedMoveCount !== 'number') {
      return errorResponse(res, 400, 'Invalid expected move count');
    }

    const authHeader = req.headers.authorization;
    // Prefer the Bearer header, but fall back to the httpOnly session cookie.
    // Some clients mirror a stale/truncated session id as a Bearer token; a
    // failed Bearer must not lock the player out when the cookie is valid.
    const bearerToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : null;
    const cookieToken = getSessionCookieToken(req);
    if (!bearerToken && !cookieToken) {
      return errorResponse(res, 401, 'Authentication required');
    }
    let authUserId = bearerToken ? await validateSession(bearerToken) : null;
    if (authUserId == null && cookieToken && cookieToken !== bearerToken) {
      authUserId = await validateSession(cookieToken);
    }
    if (!authUserId) {
      return errorResponse(res, 401, 'Invalid or expired session');
    }
    const requestUid = userIdFromPlayerId(playerId);
    if (requestUid == null || String(authUserId) !== String(requestUid)) {
      return errorResponse(res, 403, 'Session identity does not match player');
    }

    const activeResult = await query(
      `SELECT * FROM active_games WHERE game_id = $1`,
      [gameId]
    );
    const game = activeResult.rows[0];

    if (!game || game.status !== 'playing') {
      return errorResponse(res, 404, 'Game not found or not active');
    }

    const whiteUid = userIdFromPlayerId(game.white_player_id);
    const blackUid = userIdFromPlayerId(game.black_player_id);

    // Matchmaking player IDs include a session suffix. Prefer the exact seat
    // so two sessions from the same account do not both resolve as White.
    let isWhite = String(game.white_player_id) === playerId;
    let isBlack = String(game.black_player_id) === playerId;

    // Keep normalized-ID fallback for legacy games without session-specific IDs.
    if (!isWhite && !isBlack) {
      isWhite = requestUid != null && whiteUid != null && requestUid === whiteUid;
      isBlack = requestUid != null && blackUid != null && requestUid === blackUid;
    }
    if (!isWhite && !isBlack) {
      return errorResponse(res, 403, 'Unauthorized — not your game');
    }

    const activeColor = game.fen && typeof game.fen === 'string'
      ? game.fen.trim().split(/\s+/)[1]
      : 'w';
    const expectedColor = activeColor === 'w' ? 'white' : 'black';
    if ((isWhite ? 'white' : 'black') !== expectedColor) {
      return errorResponse(res, 409, 'Not your turn');
    }

    // Server-authoritative clock: a move that arrives after the mover's time
    // expired is not applied — the game ends with the opponent winning on
    // time. This is checked before any board state changes.
    const clockMove = applyMoveToClock(game, expectedColor);
    if (clockMove.flagged) {
      const winner = await finishGameOnTimeout(gameId, game, clockMove.flagged);
      if (winner) {
        return res.json({
          success: false,
          timedOut: true,
          status: 'ended',
          result: winner,
          endReason: 'timeout',
        });
      }
      // Another request already finished the game — report the ended state.
      const settled = await query(
        'SELECT status, result, end_reason FROM active_games WHERE game_id = $1',
        [gameId]
      );
      return res.json({
        success: false,
        timedOut: true,
        status: settled?.rows?.[0]?.status || 'ended',
        result: settled?.rows?.[0]?.result || null,
        endReason: settled?.rows?.[0]?.end_reason || 'timeout',
      });
    }

    const serverMoveCount = Number.isInteger(game.move_count)
      ? game.move_count
      : (Array.isArray(game.move_history) ? game.move_history.length : 0);
    if (expectedMoveCount !== serverMoveCount) {
      return errorResponse(res, 409, 'Stale move: state changed since you last saw it');
    }

    let chess;
    try {
      // The stored variant picks the rules: chessops for chess960, chess.js otherwise.
      chess = gameRules(game.fen, game.variant);
    } catch {
      return errorResponse(res, 500, 'Server game state invalid');
    }

    let applied;
    try {
      const moveSpec = (move.from && move.to)
        ? { from: move.from, to: move.to, promotion: move.promotion || 'q' }
        : (move.san || move);
      applied = chess.move(moveSpec);
    } catch {
      applied = null;
    }
    if (!applied) {
      return errorResponse(res, 422, 'Illegal move');
    }

    const newMove = withFairPlayMetadata({
      san: applied.san, from: applied.from, to: applied.to, promotion: applied.promotion,
      captured: applied.captured || null, color: applied.color, piece: applied.piece,
    }, { playerId, signals: sanitizeFairPlaySignals(fairPlaySignals) });
    const newHistory = Array.isArray(game.move_history)
      ? [...game.move_history, JSON.stringify(newMove)]
      : [JSON.stringify(newMove)];

    const casResult = await query(
      `UPDATE active_games
       SET fen = $1, move_history = $2, move_count = move_count + 1,
           white_time_ms = $5, black_time_ms = $6, clock_running_since = $7,
           updated_at = CURRENT_TIMESTAMP
       WHERE game_id = $3 AND move_count = $4 AND status = 'playing'
       RETURNING *`,
      [chess.fen(), newHistory, gameId, serverMoveCount,
       clockMove.whiteMs, clockMove.blackMs, clockMove.runningSince]
    );

    if (!casResult?.rows?.[0]) {
      return errorResponse(res, 409, 'Stale move: concurrent state change');
    }

    const updatedGame = casResult.rows[0];

    // Persist snapshot to games table
    try {
      const whiteUserId = userIdFromPlayerId(game.white_player_id);
      const blackUserId = userIdFromPlayerId(game.black_player_id);
      await query(
        `INSERT INTO games (
          game_code, white_player_id, black_player_id,
          white_player_name, black_player_name,
          fen, move_history, status, game_mode,
          time_control, white_elo, black_elo, variant, start_fen
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (game_code)
        DO UPDATE SET
          fen = EXCLUDED.fen, move_history = EXCLUDED.move_history,
          status = EXCLUDED.status,
          time_control = COALESCE(games.time_control, EXCLUDED.time_control),
          white_elo = COALESCE(games.white_elo, EXCLUDED.white_elo),
          black_elo = COALESCE(games.black_elo, EXCLUDED.black_elo),
          variant = EXCLUDED.variant, start_fen = COALESCE(EXCLUDED.start_fen, games.start_fen),
          updated_at = CURRENT_TIMESTAMP`,
        [gameId, whiteUserId, blackUserId,
         game.white_player_name, game.black_player_name,
         chess.fen(), newHistory, game.status, game.game_mode,
         game.time_control ?? null, game.white_elo ?? null, game.black_elo ?? null,
         normalizeVariant(game.variant), game.start_fen ?? null]
      );
    } catch (snapErr) {
      console.error('[Games] Persist snapshot failed (non-fatal):', snapErr?.message);
    }

    console.log(`[Games] HTTP move in ${gameId} by ${playerId} (count ${serverMoveCount} → ${serverMoveCount + 1})`);

    const kv = getOnlineGameKv();
    await kv.set(gameId, {
      game_id: gameId, game_code: gameId,
      fen: chess.fen(), move_history: newHistory,
      move_count: serverMoveCount + 1,
      status: updatedGame.status || game.status,
      game_mode: game.game_mode,
      variant: normalizeVariant(game.variant),
      start_fen: game.start_fen || null,
      white_player_id: game.white_player_id,
      black_player_id: game.black_player_id,
      white_player_name: game.white_player_name,
      black_player_name: game.black_player_name,
      white_elo: game.white_elo,
      black_elo: game.black_elo,
      time_control: normalizeTimeControl(game.time_control),
      white_time_ms: clockMove.whiteMs,
      black_time_ms: clockMove.blackMs,
      clock_running_since: clockMove.runningSince,
    });

    return res.json({
      success: true,
      fen: chess.fen(),
      moveCount: serverMoveCount + 1,
      moveHistory: newHistory,
      time_control: normalizeTimeControl(game.time_control),
      white_time_ms: clockMove.whiteMs,
      black_time_ms: clockMove.blackMs,
      clock_running_since: clockMove.runningSince,
    });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to submit move');
  }
});


// Clear every active online game that still blocks matchmaking for this account.
// Waiting friendly codes and in-progress ranked/friendly games all count, because
// findActiveGameForAccount treats any playing/waiting seat as a lock.
router.post('/resign-all-live', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const sessionToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : getSessionToken(req);
    if (!sessionToken) return errorResponse(res, 401, 'Authentication required');

    const authUserId = await validateSession(sessionToken);
    if (!authUserId) return errorResponse(res, 401, 'Invalid or expired session');

    const accountId = String(authUserId);
    const service = getGameService();
    const kv = getOnlineGameKv();
    const clearedGameIds = [];

    const activeGames = await query(
      `SELECT game_id, white_player_id, black_player_id, status, game_mode
       FROM active_games
       WHERE status IN ('playing', 'waiting')
       ORDER BY created_at ASC`,
    );

    const userGames = activeGames.rows.filter((game) => activeGameMatchesAccount(game, accountId));

    for (const game of userGames) {
      if (game.status === 'playing') {
        const whiteAccount = accountIdForPlayer(game.white_player_id);
        const winner = whiteAccount != null && String(whiteAccount) === accountId
          ? 'black'
          : 'white';
        const endedGame = await service.endGame(game.game_id, winner);
        if (!endedGame) continue;

        await query(
          `UPDATE active_games
           SET end_reason = 'resignation', updated_at = CURRENT_TIMESTAMP
           WHERE game_id = $1`,
          [game.game_id],
        );
        await kv.del(game.game_id);
        clearedGameIds.push(game.game_id);
        continue;
      }

      // Waiting seats (usually abandoned friendly codes) never went live, so
      // cancel without a result or Elo change.
      const cancelled = await query(
        `UPDATE active_games
         SET status = 'ended',
             end_reason = 'abandoned',
             result = NULL,
             clock_running_since = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE game_id = $1 AND status = 'waiting'
         RETURNING game_id`,
        [game.game_id],
      );
      if (cancelled.rowCount > 0) {
        await kv.del(game.game_id);
        clearedGameIds.push(game.game_id);
      }
    }

    // Drop leftover queue seats for bare ids and session-suffixed player ids.
    await query(
      `DELETE FROM matchmaking_queue
       WHERE player_id = $1
          OR player_id = $2
          OR player_id LIKE $3`,
      [accountId, `user_${accountId}`, `user_${accountId}_%`],
    );

    return res.json({
      success: true,
      resignedCount: clearedGameIds.length,
      gameIds: clearedGameIds,
    });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to resign live games');
  }
});
router.post('/:gameId/draw-offer', async (req, res) => {
  try {
    const gameId = (req.params.gameId || '').toUpperCase();
    const { playerId } = req.body || {};
    if (!gameId || !playerId) return errorResponse(res, 400, 'Valid game ID and player ID are required');

    const authUserId = await validateSession(getSessionToken(req));
    if (authUserId == null) return errorResponse(res, 401, 'Invalid or expired session');
    const requestUid = userIdFromPlayerId(playerId);
    if (requestUid == null || String(authUserId) !== String(requestUid)) {
      return errorResponse(res, 403, 'Session identity does not match player');
    }

    const activeResult = await query('SELECT * FROM active_games WHERE game_id = $1', [gameId]);
    const game = activeResult.rows[0];
    if (!game || game.status !== 'playing') return errorResponse(res, 404, 'Game not found or not active');

    const seated = seatedPlayerId(game, requestUid, playerId);
    if (!seated) return errorResponse(res, 403, 'Unauthorized — not your game');

    const kv = getDrawOfferKv();
    const created = await kv.createIfAbsent(gameId, { offeredBy: seated, createdAt: new Date().toISOString() });
    if (created === DRAW_OFFER_STORAGE_ERROR) {
      return errorResponse(res, 503, 'Draw offer could not be stored');
    }
    if (created) return errorResponse(res, 409, 'A draw offer already exists for this game');
    return res.json({ success: true, offeredBy: seated });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to offer draw');
  }
});

// Read the current draw offer for a game. No side effects.
router.get('/:gameId/draw-offer', async (req, res) => {
  try {
    const gameId = (req.params.gameId || '').toUpperCase();
    if (!gameId) return errorResponse(res, 400, 'Game ID is required');

    const authUserId = await validateSession(getSessionToken(req));
    if (!authUserId) return errorResponse(res, 401, 'Authentication required');

    const activeResult = await query('SELECT * FROM active_games WHERE game_id = $1', [gameId]);
    const game = activeResult.rows[0];
    if (!game || game.status !== 'playing') return errorResponse(res, 404, 'Game not found or not active');

    const whiteUid = userIdFromPlayerId(game.white_player_id);
    const blackUid = userIdFromPlayerId(game.black_player_id);
    const isWhite = whiteUid != null && String(whiteUid) === String(authUserId);
    const isBlack = blackUid != null && String(blackUid) === String(authUserId);
    if (!isWhite && !isBlack) return errorResponse(res, 403, 'Unauthorized — not your game');

    const offer = await getDrawOfferKv().get(gameId);
    return res.json({ success: true, offer: offer || null });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to get draw offer');
  }
});

// Accept or decline a standing draw offer. On acceptance the game is ended as a
// draw (status 'draw', never a resignation) with ELO applied as a draw by the
// shared end-game service. The offer is removed from KV in both cases.
router.post('/:gameId/draw-respond', async (req, res) => {
  try {
    const gameId = (req.params.gameId || '').toUpperCase();
    const { playerId, accept } = req.body || {};
    // `token` is accepted for legacy client compatibility but identity always
    // resolves from the session (Bearer header or cookie), like every /api route.
    if (!gameId || !playerId) return errorResponse(res, 400, 'Valid game ID and player ID are required');
    if (typeof accept !== 'boolean') return errorResponse(res, 400, 'Draw response must be a boolean');

    const authUserId = await validateSession(getSessionToken(req));
    if (authUserId == null) return errorResponse(res, 401, 'Invalid or expired session');
    const requestUid = userIdFromPlayerId(playerId);
    if (requestUid == null || String(authUserId) !== String(requestUid)) {
      return errorResponse(res, 403, 'Session identity does not match player');
    }

    const activeResult = await query('SELECT * FROM active_games WHERE game_id = $1', [gameId]);
    const game = activeResult.rows[0];
    if (!game || game.status !== 'playing') return errorResponse(res, 404, 'Game not found or not active');

    const seated = seatedPlayerId(game, requestUid, playerId);
    if (!seated) return errorResponse(res, 403, 'Unauthorized — not your game');

    const kv = getDrawOfferKv();
    const offer = await kv.get(gameId);
    if (!offer) return errorResponse(res, 409, 'No active draw offer');
    if (offer.offeredBy === seated) return errorResponse(res, 409, 'No active draw offer from your opponent');

    if (accept === true) {
      // Accept: end the game first, then clear the offer. endGame is the atomic
      // gate here (UPDATE ... WHERE status = 'playing'), so at most one accept
      // transition succeeds; the offer is destroyed only after a successful
      // terminal transition and is left intact when endGame reports no playing row.
      const endedGame = await getGameService().endGame(gameId, 'draw');
      if (!endedGame) return errorResponse(res, 409, 'Game already ended');
      await kv.del(gameId);
      return res.json({ success: true, status: 'draw' });
    }

    // Decline: atomically consume the offer so exactly one decline succeeds.
    const consumed = await kv.consumeIfMatches(gameId, offer.offeredBy);
    if (!consumed) return errorResponse(res, 409, 'No active draw offer');
    return res.json({ success: true, status: 'declined' });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to respond to draw offer');
  }
});

router.post('/:gameId/end', async (req, res) => {
  try {
    const gameId = (req.params.gameId || '').toUpperCase();
    const { result, reason, playerId } = req.body;
    if (!gameId || !playerId || !['white', 'black', 'draw'].includes(result)) {
      return errorResponse(res, 400, 'Invalid game result payload');
    }
    if (!['checkmate', 'stalemate', 'draw', 'resignation', 'agreement', 'timeout', 'threefold_repetition', 'fivefold_repetition', 'insufficient_material', 'fifty_moves', 'seventyfive_moves'].includes(reason)) {
      return errorResponse(res, 400, 'Invalid game end reason');
    }

    const authHeader = req.headers.authorization;
    // Prefer the Bearer header, but fall back to the httpOnly session cookie:
    // browser clients authenticate with the cookie on every credentialed request.
    // Some clients mirror a stale/truncated session id as a Bearer token; a
    // failed Bearer must not lock the player out when the cookie is valid.
    const bearerToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : null;
    const cookieToken = getSessionCookieToken(req);
    if (!bearerToken && !cookieToken) return errorResponse(res, 401, 'Authentication required');
    let authUserId = bearerToken ? await validateSession(bearerToken) : null;
    if (authUserId == null && cookieToken && cookieToken !== bearerToken) {
      authUserId = await validateSession(cookieToken);
    }
    if (authUserId == null) {
      return errorResponse(res, 401, 'Invalid or expired session');
    }
    const requestUid = userIdFromPlayerId(playerId);
    if (requestUid == null || String(authUserId) != String(requestUid)) {
      return errorResponse(res, 403, 'Session identity does not match player');
    }
    if (reason === 'draw' || reason === 'agreement') {
      return errorResponse(res, 400, 'Use the dedicated draw endpoints for agreed draws');
    }

    const activeResult = await query('SELECT * FROM active_games WHERE game_id = $1', [gameId]);
    const game = activeResult.rows[0];
    if (!game) return errorResponse(res, 404, 'Game not found');

    const isWhite = userIdFromPlayerId(game.white_player_id) === requestUid;
    const isBlack = userIdFromPlayerId(game.black_player_id) === requestUid;
    if (!isWhite && !isBlack) return errorResponse(res, 403, 'Unauthorized — not your game');

    if (game.status === 'ended') {
      return res.json({ success: true, status: 'ended', result: game.result || null, alreadyEnded: true });
    }
    if (game.status !== 'playing') return errorResponse(res, 409, 'Game is not active');

    let chess;
    try { chess = gameRules(game.fen, game.variant); } catch { return errorResponse(res, 500, 'Server game state invalid'); }

    if (reason === 'checkmate') {
      const winner = chess.turn() === 'w' ? 'black' : 'white';
      if (!chess.isCheckmate() || result !== winner) return errorResponse(res, 422, 'Invalid checkmate result');
    }
    if (reason === 'stalemate' && (!chess.isStalemate() || result !== 'draw')) {
      return errorResponse(res, 422, 'Invalid stalemate result');
    }
    if (reason === 'insufficient_material' && (!chess.isInsufficientMaterial() || result !== 'draw')) {
      return errorResponse(res, 422, 'Invalid insufficient-material result');
    }
    if (reason === 'threefold_repetition') {
      const replay = replayStoredHistory(game.move_history, game.variant, game.start_fen);
      if (!replay || replay.fen() !== game.fen || !replay.isThreefoldRepetition() || result !== 'draw') {
        return errorResponse(res, 422, 'Invalid threefold-repetition result');
      }
    }
    if (reason === 'fifty_moves' && (!chess.isDrawByFiftyMoves() || result !== 'draw')) {
      return errorResponse(res, 422, 'Invalid fifty-move result');
    }
    if (reason === 'seventyfive_moves') {
      const halfmoveClock = Number(chess.fen().split(/\s+/)[4]);
      if (!Number.isInteger(halfmoveClock) || halfmoveClock < 150 || result !== 'draw') {
        return errorResponse(res, 422, 'Invalid seventy-five-move result');
      }
    }
    if (reason === 'fivefold_repetition') {
      const replay = replayStoredHistory(game.move_history, game.variant, game.start_fen);
      if (!replay || replay.fen() !== game.fen || !replay.isFivefoldRepetition?.() || result !== 'draw') {
        return errorResponse(res, 422, 'Invalid fivefold-repetition result');
      }
    }
    if (reason === 'resignation') {
      const winner = isWhite ? 'black' : 'white';
      if (result !== winner) return errorResponse(res, 422, 'Invalid resignation result');
    }
    if (reason === 'timeout') {
      // The clock is server-authoritative: a client may report a timeout, but
      // only when the server's own clock agrees the side to move has flagged.
      const clock = evaluateClock(game);
      const flagged = clock.flagged;
      if (!clock.limited || !flagged || result !== opponentOf(flagged)) {
        return errorResponse(res, 422, 'Invalid timeout result');
      }
    }

    const updated = await query(
      `UPDATE active_games
       SET status = 'ended', result = $2, end_reason = $3,
           clock_running_since = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE game_id = $1 AND status = 'playing' RETURNING *`,
      [gameId, result, reason]
    );
    if (!updated?.rows?.[0]) {
      const current = await query('SELECT status, result FROM active_games WHERE game_id = $1', [gameId]);
      return res.json({ success: true, status: current?.rows?.[0]?.status || 'ended', result: current?.rows?.[0]?.result || null, alreadyEnded: true });
    }

    const finished = updated.rows[0];
    await query(
      `INSERT INTO games (
        game_code, white_player_id, black_player_id, white_player_name, black_player_name,
        result, fen, move_history, status, game_mode,
        time_control, white_elo, black_elo, variant, start_fen
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'completed', $9, $10, $11, $12, $13, $14)
      ON CONFLICT (game_code) DO UPDATE SET
        result = EXCLUDED.result, fen = EXCLUDED.fen, move_history = EXCLUDED.move_history,
        status = 'completed',
        time_control = COALESCE(games.time_control, EXCLUDED.time_control),
        white_elo = COALESCE(games.white_elo, EXCLUDED.white_elo),
        black_elo = COALESCE(games.black_elo, EXCLUDED.black_elo),
        variant = EXCLUDED.variant, start_fen = COALESCE(EXCLUDED.start_fen, games.start_fen),
        updated_at = CURRENT_TIMESTAMP`,
      [gameId, userIdFromPlayerId(finished.white_player_id), userIdFromPlayerId(finished.black_player_id),
       finished.white_player_name, finished.black_player_name, result, finished.fen,
       finished.move_history || [], finished.game_mode,
       finished.time_control ?? null, finished.white_elo ?? null, finished.black_elo ?? null,
       normalizeVariant(finished.variant), finished.start_fen ?? null]
    );
    await getOnlineGameKv().del(gameId);
    if (finished.game_mode === 'ranked') scheduleGameAnalysis(gameId);
    return res.json({ success: true, status: 'ended', result, alreadyEnded: false });
  } catch (error) {
    return handleRouteError(res, error, 'Failed to end game');
  }
});

export default router;