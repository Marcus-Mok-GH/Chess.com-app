import { query } from '../db.js';
import { userIdFromPlayerId, hasValidEloPair } from './gameUtils.js';
import { normalizeVariant } from './chess960.js';
import { ratingColumnFor } from './ratingPools.js';
import { getOnlineGameKv } from '../kv/onlineGameKv.js';
import { scheduleGameAnalysis } from './antiCheatService.js';

export class GameService {
  async getGame(gameId) {
    try {
      const result = await query(
        'SELECT * FROM active_games WHERE game_id = $1',
        [gameId]
      );
      return result.rows[0] || null;
    } catch (error) {
      console.error('[Game] Error getting game:', error);
      return null;
    }
  }

  async getGameForSocket(socketId) {
    try {
      const result = await query(
        `SELECT * FROM active_games
         WHERE white_socket_id = $1 OR black_socket_id = $1`,
        [socketId]
      );
      return result.rows[0] || null;
    } catch (error) {
      console.error('[Game] Error getting game for socket:', error);
      return null;
    }
  }

  async persistGameSnapshot(game, result = null, status = 'active') {
    if (!game) return null;

    const whiteUserId = userIdFromPlayerId(game.white_player_id);
    const blackUserId = userIdFromPlayerId(game.black_player_id);

    try {
      const saved = await query(
        `INSERT INTO games (
          game_code, white_player_id, black_player_id,
          white_player_name, black_player_name, result,
          fen, move_history, status, game_mode,
          time_control, white_elo, black_elo, variant, start_fen
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (game_code)
        DO UPDATE SET
          white_player_id = EXCLUDED.white_player_id,
          black_player_id = EXCLUDED.black_player_id,
          white_player_name = EXCLUDED.white_player_name,
          black_player_name = EXCLUDED.black_player_name,
          result = COALESCE(EXCLUDED.result, games.result),
          fen = EXCLUDED.fen,
          move_history = EXCLUDED.move_history,
          status = EXCLUDED.status,
          game_mode = EXCLUDED.game_mode,
          time_control = COALESCE(games.time_control, EXCLUDED.time_control),
          white_elo = COALESCE(games.white_elo, EXCLUDED.white_elo),
          black_elo = COALESCE(games.black_elo, EXCLUDED.black_elo),
          variant = EXCLUDED.variant, start_fen = COALESCE(EXCLUDED.start_fen, games.start_fen),
          updated_at = CURRENT_TIMESTAMP
        RETURNING *`,
        [
          game.game_id,
          whiteUserId,
          blackUserId,
          game.white_player_name,
          game.black_player_name,
          result,
          game.fen,
          game.move_history || [],
          status,
          game.game_mode,
          game.time_control ?? null,
          game.white_elo ?? null,
          game.black_elo ?? null,
          normalizeVariant(game.variant),
          game.start_fen ?? null
        ]
      );

      return saved.rows[0] || null;
    } catch (error) {
      console.error('[Game] Error persisting game snapshot:', error);
      return null;
    }
  }

  async updateGameState(gameId, fen, lastMove, moveHistory) {
    try {
      const result = await query(
        `UPDATE active_games
         SET fen = $1, move_history = $2, move_count = COALESCE(array_length($2, 1), 0), updated_at = CURRENT_TIMESTAMP
         WHERE game_id = $3
         RETURNING *`,
        [fen, moveHistory, gameId]
      );

      const game = result.rows[0] || null;
      if (game) {
        await this.persistGameSnapshot(game, null, game.status === 'ended' ? 'completed' : game.status);
      }

      return game;
    } catch (error) {
      console.error('[Game] Error updating game state:', error);
      return null;
    }
  }

  async updateGameStateCAS(gameId, fen, moveHistory, expectedMoveCount) {
    try {
      const result = await query(
        `UPDATE active_games
         SET fen = $1, move_history = $2, move_count = move_count + 1, updated_at = CURRENT_TIMESTAMP
         WHERE game_id = $3 AND move_count = $4 AND status = 'playing'
         RETURNING *`,
        [fen, moveHistory, gameId, expectedMoveCount]
      );

      const game = result.rows[0] || null;
      if (game) {
        await this.persistGameSnapshot(game, null, game.status);

        const kv = getOnlineGameKv();
        await kv.set(gameId, {
          game_id: gameId, game_code: gameId,
          fen, move_history: moveHistory,
          move_count: expectedMoveCount + 1,
          status: game.status, game_mode: game.game_mode,
          white_player_id: game.white_player_id,
          black_player_id: game.black_player_id,
          white_player_name: game.white_player_name,
          black_player_name: game.black_player_name,
          white_elo: game.white_elo,
          black_elo: game.black_elo,
        });
      }

      return game;
    } catch (error) {
      console.error('[Game] CAS update failed:', error);
      return null;
    }
  }

  async updateGameStatus(gameId, status) {
    try {
      const result = await query(
        `UPDATE active_games
         SET status = $1, updated_at = CURRENT_TIMESTAMP
         WHERE game_id = $2
         RETURNING *`,
        [status, gameId]
      );

      return result.rows[0] || null;
    } catch (error) {
      console.error('[Game] Error updating game status:', error);
      return null;
    }
  }

  async endGame(gameId, result) {
    try {
      if (!['white', 'black', 'draw'].includes(result)) return null;
      const gameResult = await query(
        `UPDATE active_games
         SET status = 'ended', result = $2, updated_at = CURRENT_TIMESTAMP
         WHERE game_id = $1 AND status = 'playing'
         RETURNING *`,
        [gameId, result]
      );

      if (gameResult.rows.length > 0) {
        const game = gameResult.rows[0];
        await this.persistGameSnapshot(game, result, 'completed');

        const kv = getOnlineGameKv();
        await kv.del(gameId);

        if (game.game_mode === 'ranked') {
          await this.updatePlayerElos(game, result);
          void scheduleGameAnalysis(gameId);
        }
      }

      return gameResult.rows[0] || null;
    } catch (error) {
      console.error('[Game] Error ending game:', error);
      return null;
    }
  }

  async updatePlayerElos(game, result) {
    if (!hasValidEloPair(game)) {
      console.warn('[Game] Missing ELOs for ranked game; skipping ELO update.');
      return;
    }

    const whiteUserId = userIdFromPlayerId(game.white_player_id);
    const blackUserId = userIdFromPlayerId(game.black_player_id);

    if (!whiteUserId || !blackUserId) {
      console.warn('[Game] Missing user IDs for ranked game; skipping ELO update.');
      return;
    }
    if (whiteUserId === blackUserId) {
      console.warn('[Game] Same user matched on both sides; skipping ELO update.');
      return;
    }

    // Each time control has its own rating pool, so the result only moves the
    // column for the control that was actually played.
    const ratingColumn = ratingColumnFor(game.time_control);

    // ELO calculation using standard formula
    const calculateNewElo = (playerElo, opponentElo, score) => {
      const expectedScore = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
      return Math.max(100, Math.min(4000, Math.round(playerElo + 32 * (score - expectedScore))));
    };

    try {
      let whiteScore, blackScore;

      if (result === 'white') {
        whiteScore = 1;
        blackScore = 0;
      } else if (result === 'black') {
        whiteScore = 0;
        blackScore = 1;
      } else {
        whiteScore = 0.5;
        blackScore = 0.5;
      }

      const newWhiteElo = calculateNewElo(game.white_elo, game.black_elo, whiteScore);
      const newBlackElo = calculateNewElo(game.black_elo, game.white_elo, blackScore);

      // Update in database if they have user accounts (convert to integer for query)
      if (whiteUserId) {
        await query(
          `UPDATE users
           SET ${ratingColumn} = $1, games_played = games_played + 1,
               wins = wins + $2, losses = losses + $3, draws = draws + $4,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $5`,
          [
            newWhiteElo,
            result === 'white' ? 1 : 0,
            result === 'black' ? 1 : 0,
            result === 'draw' ? 1 : 0,
            whiteUserId
          ]
        );
      }

      if (blackUserId) {
        await query(
          `UPDATE users
           SET ${ratingColumn} = $1, games_played = games_played + 1,
               wins = wins + $2, losses = losses + $3, draws = draws + $4,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $5`,
          [
            newBlackElo,
            result === 'black' ? 1 : 0,
            result === 'white' ? 1 : 0,
            result === 'draw' ? 1 : 0,
            blackUserId
          ]
        );
      }

      console.log(`[Game] ELO updated (${ratingColumn}): white ${game.white_elo} → ${newWhiteElo}, black ${game.black_elo} → ${newBlackElo} (result: ${result})`);
    } catch (error) {
      console.error('[Game] Error updating player ELOs:', error);
    }
  }
}

let gameServiceInstance = null;

export function getGameService() {
  if (!gameServiceInstance) {
    gameServiceInstance = new GameService();
  }
  return gameServiceInstance;
}