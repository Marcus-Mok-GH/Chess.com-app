import express from 'express';
import { queueAvailableBot } from '../services/managedBots.js';
import { query, withTransaction } from '../db.js';
import { findActiveGameForAccount, lockAccounts } from '../services/activeGameGuard.js';
import { processMatchmakingOnce } from '../services/matchmakingService.js';
import { handleRouteError } from '../middleware/errors.js';
import { requireSession } from '../auth.js';
import { TIME_CONTROL_IDS, normalizeTimeControl } from '../services/chessClock.js';
import { ratingForControl } from '../services/ratingPools.js';
import { normalizeVariant } from '../services/chess960.js';

const router = express.Router();

// Enhanced configuration for serverless environments
const MATCHMAKING_CONFIG = {
  // Time to keep players in queue before removing as stale
  QUEUE_TIMEOUT_SECONDS: 45,
  // Time to consider an active game as stale
  GAME_TIMEOUT_SECONDS: 300,
  // Whether to always process matchmaking on heartbeat
  PROCESS_ON_HEARTBEAT: true,
  // Enable queue size logging
  LOG_QUEUE_SIZE: true
};

// Queue rows are isolated into one pool per time control. This expression
// mirrors normalizeTimeControl (unknown/NULL is untimed) so a legacy row can
// never fall outside every pool.
const QUEUE_POOL_EXPR = "COALESCE(NULLIF(time_control, ''), 'unlimited')";

// One live count column per time-control pool. The ids are the fixed
// TIME_CONTROL_IDS constant, so interpolating them into the query is safe.
const POOL_COUNT_COLUMNS = TIME_CONTROL_IDS.map(
  (id) => `COUNT(*) FILTER (WHERE ${QUEUE_POOL_EXPR} = '${id}') AS "${id}"`
).join(',\n      ');

// The pool a request is asking about, or null for the whole queue.
function requestedPool(req) {
  const raw = req.query?.timeControl;
  return typeof raw === 'string' && raw ? normalizeTimeControl(raw) : null;
}

// Live (heartbeating) player counts per time-control pool.
async function getQueuePoolCounts() {
  const result = await query(`
    SELECT
      ${POOL_COUNT_COLUMNS},
      COUNT(*) AS total
    FROM matchmaking_queue
    WHERE last_heartbeat > NOW() - INTERVAL '45 seconds'
  `);
  const row = result.rows[0] || {};
  const toInt = (value) => parseInt(value, 10) || 0;
  const counts = { total: toInt(row.total) };
  for (const id of TIME_CONTROL_IDS) counts[id] = toInt(row[id]);
  return counts;
}

// Get queue status — overall, or scoped to ?timeControl=<one of TIME_CONTROL_IDS>.
router.get('/status', async (req, res) => {
  try {
    const pools = await getQueuePoolCounts();
    const pool = requestedPool(req);
    res.json({
      // The caller's pool when one is named, otherwise the whole live queue.
      playersInQueue: pool ? pools[pool] : pools.total,
      timeControl: pool,
      total: pools.total,
      pools: Object.fromEntries(TIME_CONTROL_IDS.map((id) => [id, pools[id]])),
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to get queue status');
  }
});

// Get queue details (enhanced with active players only), scoped to a pool
// with ?timeControl=<one of TIME_CONTROL_IDS>.
router.get('/details', async (req, res) => {
  try {
    const pool = requestedPool(req);
    const result = await query(`
      SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE elo < 1000) as below_1000,
        COUNT(*) FILTER (WHERE elo BETWEEN 1000 AND 1500) as range_1000_1500,
        COUNT(*) FILTER (WHERE elo BETWEEN 1500 AND 2000) as range_1500_2000,
        COUNT(*) FILTER (WHERE elo >= 2000) as above_2000
      FROM matchmaking_queue
      WHERE last_heartbeat > NOW() - INTERVAL '45 seconds'
        AND ($1::text IS NULL OR ${QUEUE_POOL_EXPR} = $1)
    `, [pool]);

    res.json({
      total: parseInt(result.rows[0].total, 10),
      timeControl: pool,
      distribution: {
        below_1000: parseInt(result.rows[0].below_1000, 10),
        range_1000_1500: parseInt(result.rows[0].range_1000_1500, 10),
        range_1500_2000: parseInt(result.rows[0].range_1500_2000, 10),
        above_2000: parseInt(result.rows[0].above_2000, 10)
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to get queue details');
  }
});

// Join matchmaking queue (polling-based - primary method)
router.post('/join', requireSession, async (req, res) => {
  try {
    const { isRanked, timeControl, variant } = req.body || {};
    const playerId = String(req.userId);
    const playerResult = await query('SELECT id, username, elo, bullet_elo, rapid_elo, classical_elo, blitz_elo FROM users WHERE id = $1', [playerId]);
    if (playerResult.rowCount === 0) {
      return res.status(401).json({ success: false, message: 'User account not found' });
    }
    const player = playerResult.rows[0];
    const trimmedName = String(player.username || '').trim();

    // Matchmaking names are display values. Keep the same length boundary as
    // the database column, but do not reject valid names containing spaces,
    // dots, or hyphens. Authenticated usernames can contain those characters.
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      return res.status(400).json({ success: false, message: 'Player name must be between 2 and 50 characters' });
    }

    const isRankedValue = typeof isRanked === 'boolean' ? isRanked : true;
    // Unknown values fall back to an untimed game rather than silently
    // dropping a player into a clock they did not ask for.
    const timeControlValue = normalizeTimeControl(timeControl);
    // Ordinary chess and chess960 are queued and paired separately.
    const variantValue = normalizeVariant(variant);
    // Seed the queue entry from the rating for the pool being played, so a
    // player's rapid and untimed ratings stay independent.
    const serverElo = ratingForControl(player, timeControlValue);

    // Lock the account while checking active games and entering the queue.
    // This closes the race where two tabs submit /join at the same time.
    const joined = await withTransaction(async (client) => {
      await lockAccounts(client, [playerId]);
      const existingGame = await findActiveGameForAccount(client, playerId);
      if (existingGame) return false;

      // Remove any existing entry for this player to avoid duplicates.
      await client.query('DELETE FROM matchmaking_queue WHERE player_id = $1', [playerId]);

      const socketId = `polling-${playerId}`;
      await client.query(
        `INSERT INTO matchmaking_queue (socket_id, player_id, player_name, elo, is_ranked, time_control, variant)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [socketId, playerId, trimmedName, serverElo, isRankedValue, timeControlValue, variantValue]
      );
      return true;
    });

    if (!joined) {
      return res.status(409).json({ success: false, message: 'You are already in an active online match.' });
    }

    // Always process matchmaking immediately after join
    if (MATCHMAKING_CONFIG.PROCESS_ON_HEARTBEAT) {
      console.log(`[Matchmaking/HTTP] Processing matchmaking after join`);
      await processMatchmakingOnce().catch(err => {
        console.error('[Matchmaking/HTTP] Error processing matchmaking on join:', err);
      });
      try {
        const stillWaiting = await query('SELECT 1 FROM matchmaking_queue WHERE player_id = $1', [playerId]);
        if (stillWaiting.rows.length && await queueAvailableBot(timeControlValue, isRankedValue, playerId, serverElo, variantValue)) {
          await processMatchmakingOnce();
        }
      } catch (error) {
        console.error('[Matchmaking/HTTP] Managed bot pairing failed:', error);
      }
    }

    // Log queue size for monitoring
    if (MATCHMAKING_CONFIG.LOG_QUEUE_SIZE) {
      const queueSizeResult = await query('SELECT COUNT(*) as count FROM matchmaking_queue');
      const queueSize = parseInt(queueSizeResult.rows[0].count, 10);
      console.log(`[Matchmaking/HTTP] Player ${trimmedName} (${serverElo}, ${timeControlValue}, ${variantValue}) joined queue (total: ${queueSize})`);
    }
    
    res.json({ success: true, message: 'Joined matchmaking queue', playerId });
  } catch (error) {
    handleRouteError(res, error, 'Failed to join matchmaking queue');
  }
});

// Leave matchmaking queue (polling-based)
router.post('/leave', requireSession, async (req, res) => {
  try {
    const playerId = String(req.userId);

    await query('DELETE FROM matchmaking_queue WHERE player_id = $1', [playerId]);

    console.log(`[Matchmaking/HTTP] Player left queue`);
    res.json({ success: true, message: 'Left matchmaking queue' });
  } catch (error) {
    handleRouteError(res, error, 'Failed to leave matchmaking queue');
  }
});

// Check for match (polling-based - primary method)
router.get('/check-match', requireSession, async (req, res) => {
  try {
    const playerId = String(req.userId);

    // First, verify player is still in queue and alive
    const queueCheck = await query(
      'SELECT * FROM matchmaking_queue WHERE player_id = $1 AND last_heartbeat > NOW() - INTERVAL \'45 seconds\'',
      [playerId]
    );
    
    const stillInQueue = queueCheck.rowCount > 0;
    // Report the size of the pool the player is actually in, not the aggregate
    // queue across every time control.
    const pool = stillInQueue
      ? normalizeTimeControl(queueCheck.rows[0].time_control)
      : null;

    // Check if player is in an active game
    const activeGame = await query(
      `SELECT game_id, white_player_id, black_player_id, white_player_name, black_player_name,
              white_elo, black_elo, status, game_mode,
              time_control, white_time_ms, black_time_ms, clock_running_since
       FROM active_games
       WHERE (white_player_id = $1 OR black_player_id = $1)
       AND status IN ('playing', 'waiting')
       LIMIT 1`,
      [playerId]
    );

    if (activeGame.rowCount === 0) {
      // No match found yet, return status
      res.json({ 
        matchFound: false,
        stillInQueue,
        timeControl: pool,
        queueSize: await getQueueSize(pool)
      });
      return;
    }

    const game = activeGame.rows[0];
    const isWhite = game.white_player_id === playerId;

    // Remove from queue if still there
    if (stillInQueue) {
      await query('DELETE FROM matchmaking_queue WHERE player_id = $1', [playerId]);
      console.log(`[Matchmaking/HTTP] Removed matched player ${playerId} from queue`);
    }

    console.log(`[Matchmaking/HTTP] Match found for ${playerId}: ${game.game_id}`);
    
    res.json({
      matchFound: true,
      gameId: game.game_id,
      yourColor: isWhite ? 'white' : 'black',
      yourId: playerId,
      players: {
        white: {
          id: game.white_player_id,
          name: game.white_player_name,
          elo: game.white_elo
        },
        black: {
          id: game.black_player_id,
          name: game.black_player_name,
          elo: game.black_elo
        }
      },
      gameMode: game.game_mode || 'ranked',
      timeControl: normalizeTimeControl(game.time_control),
      variant: normalizeVariant(game.variant),
      startFen: game.start_fen || null,
    });
  } catch (error) {
    handleRouteError(res, error, 'Failed to check for match');
  }
});

// Helper function to get queue size, optionally scoped to one pool.
async function getQueueSize(timeControl = null) {
  try {
    const result = timeControl
      ? await query(
          `SELECT COUNT(*) as count FROM matchmaking_queue
           WHERE last_heartbeat > NOW() - INTERVAL '45 seconds'
             AND ${QUEUE_POOL_EXPR} = $1`,
          [timeControl]
        )
      : await query(
          `SELECT COUNT(*) as count FROM matchmaking_queue
           WHERE last_heartbeat > NOW() - INTERVAL '45 seconds'`
        );
    return parseInt(result.rows[0].count, 10);
  } catch {
    return 0;
  }
}

// Send heartbeat (polling-based)
router.post('/heartbeat', requireSession, async (req, res) => {
  try {
    const playerId = String(req.userId);

    const updateResult = await query(
      'UPDATE matchmaking_queue SET last_heartbeat = CURRENT_TIMESTAMP WHERE player_id = $1 RETURNING player_name, elo',
      [playerId]
    );
    
    if (updateResult.rowCount === 0) {
      // Player not in queue anymore, they might have been matched
      return res.json({ success: true, message: 'Not in queue (may have been matched)' });
    }

    // Always trigger matchmaking on heartbeat to ensure matches are processed
    if (MATCHMAKING_CONFIG.PROCESS_ON_HEARTBEAT) {
      console.log(`[Matchmaking/HTTP] Heartbeat from ${playerId}, triggering matchmaking`);
      await processMatchmakingOnce().catch(err => {
        console.error('[Matchmaking/HTTP] Error processing matchmaking on heartbeat:', err);
      });
    }

    res.json({ success: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update heartbeat');
  }
});

export default router;
