import { getDirectPool, getPool, shouldClosePool } from './pool.js';
import { LESSON_CATALOG } from '../lessons/lessonCatalog.js';

// Bump this whenever the schema below changes. Serverless cold starts compare
// it against the stored value and skip the full DDL transaction entirely when
// it matches, so routine cold starts never take locks on the users table.
//
// A stale version is not fatal: any query that hits a missing table or column
// forces a full DDL run (see db/query.js), so a deployment that lands before
// its migration still repairs itself instead of crashing. Bumping this is
// what makes that repair happen up front rather than on the first failure.
export const SCHEMA_VERSION = '11';
const SCHEMA_META_KEY = 'schema_version';
const SCHEMA_META_TABLE = 'schema_meta';
// Fixed advisory-lock key so concurrent serverless inits serialize instead of
// racing each other for the same DDL locks.
const SCHEMA_INIT_ADVISORY_LOCK_KEY = 424242n;
// A stuck lock holder (e.g. a wedged transaction on a recycled instance) must
// fail the DDL fast instead of queueing behind it for the function's lifetime.
const INIT_LOCK_TIMEOUT = '10s';

async function readSchemaVersion(client) {
  const result = await client.query(
    'SELECT value FROM ' + SCHEMA_META_TABLE + ' WHERE key = $1 LIMIT 1',
    [SCHEMA_META_KEY]
  );
  return result.rows[0]?.value || null;
}

async function writeSchemaVersion(client) {
  await client.query(
    'INSERT INTO ' + SCHEMA_META_TABLE + ' (key, value) VALUES ($1, $2) ' +
    'ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [SCHEMA_META_KEY, SCHEMA_VERSION]
  );
}

export async function initDatabase({ force = false } = {}) {
  const pool = getDirectPool();
  const isDuplicateTypeError = (error) =>
    error?.code === '23505' && error?.constraint === 'pg_type_typname_nsp_index';

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const client = await pool.connect();
  try {
    // Session-level: also bounds the advisory-lock wait itself, so a stuck
    // schema transaction on another instance can never wedge this cold start.
    await client.query(`SET lock_timeout = '${INIT_LOCK_TIMEOUT}'`);
    // The version table only ever locks itself; this is safe to run on every
    // cold start, and reading the version lets warm schema skips happen.
    await client.query(
      'CREATE TABLE IF NOT EXISTS ' + SCHEMA_META_TABLE + ' (key TEXT PRIMARY KEY, value TEXT NOT NULL)'
    );

    if (!force) {
      const storedVersion = await readSchemaVersion(client);
      if (storedVersion === SCHEMA_VERSION) {
        console.log('[DB] Schema already at version', SCHEMA_VERSION, '- skipping DDL warm-up');
        return;
      }
    }

    const runInit = async () => {
      await client.query('BEGIN');
      try {
        // Serialize concurrent schema work across serverless instances.
        await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [SCHEMA_INIT_ADVISORY_LOCK_KEY]);
        // Another instance may have finished the migration while we waited
        // for the advisory lock; re-check before touching DDL.
        if (!force) {
          const currentVersion = await readSchemaVersion(client);
          if (currentVersion === SCHEMA_VERSION) {
            await client.query('COMMIT');
            console.log('[DB] Schema already at version', SCHEMA_VERSION, '- migration completed by another instance');
            return;
          }
        }

        // Ensure UUID extension is available
        await client.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');

        // Users table
        await client.query(`
          CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
            username VARCHAR(20) UNIQUE NOT NULL,
            email VARCHAR(255) UNIQUE,
            email_verified BOOLEAN DEFAULT FALSE,
            image TEXT,
            avatar VARCHAR(10) DEFAULT '♟️',
            password_hash TEXT,
            is_bot BOOLEAN DEFAULT FALSE,
            bot_config_id VARCHAR(100),
            elo INTEGER DEFAULT 1200,
            rapid_elo INTEGER DEFAULT 1200,
            classical_elo INTEGER DEFAULT 1200,
            blitz_elo INTEGER DEFAULT 1200,
            bullet_elo INTEGER DEFAULT 1200,
            games_played INTEGER DEFAULT 0,
            wins INTEGER DEFAULT 0,
            losses INTEGER DEFAULT 0,
            draws INTEGER DEFAULT 0,
            is_banned BOOLEAN DEFAULT FALSE,
            banned_at TIMESTAMP,
            banned_reason TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Ensure missing columns in users if it existed before
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS rapid_elo INTEGER DEFAULT 1200');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS classical_elo INTEGER DEFAULT 1200');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS blitz_elo INTEGER DEFAULT 1200');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS bullet_elo INTEGER DEFAULT 1200');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255)');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS image TEXT');
        await client.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar VARCHAR(10) DEFAULT '♟️'");
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_bot BOOLEAN DEFAULT FALSE');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS bot_config_id VARCHAR(100)');

        await client.query(`
          CREATE TABLE IF NOT EXISTS bot_configs (
            bot_user_id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            config JSONB NOT NULL DEFAULT '{}'::JSONB,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN DEFAULT FALSE');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_at TIMESTAMP');
        await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_reason TEXT');
        
        // Games table
        await client.query(`
          CREATE TABLE IF NOT EXISTS games (
            id SERIAL PRIMARY KEY,
            game_code VARCHAR(20) UNIQUE NOT NULL,
            white_player_id VARCHAR(100) REFERENCES users(id),
            black_player_id VARCHAR(100) REFERENCES users(id),
            white_player_name VARCHAR(50),
            black_player_name VARCHAR(50),
            result VARCHAR(20),
            game_mode VARCHAR(20) DEFAULT 'friendly',
            fen TEXT,
            move_history TEXT[],
            status VARCHAR(20) DEFAULT 'waiting',
            time_control VARCHAR(20),
            white_elo INTEGER,
            black_elo INTEGER,
            variant VARCHAR(20) DEFAULT 'standard',
            start_fen TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Keep existing installations compatible with the current games schema.
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS game_code VARCHAR(20)');
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS white_player_id VARCHAR(100)');
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS black_player_id VARCHAR(100)');
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS white_player_name VARCHAR(50)');
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS black_player_name VARCHAR(50)');
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS result VARCHAR(20)');
        await client.query("ALTER TABLE games ADD COLUMN IF NOT EXISTS game_mode VARCHAR(20) DEFAULT 'friendly'");
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS fen TEXT');
        await client.query("ALTER TABLE games ADD COLUMN IF NOT EXISTS move_history TEXT[] DEFAULT '{}'");
        await client.query("ALTER TABLE games ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'waiting'");
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        // Rating context of the game as it was played: which pool it belonged
        // to and the Elo each side sat on. Kept on the durable games row because
        // active_games is cleaned up within hours, and fair-play notifications
        // need the rating long after the game ended.
        await client.query("ALTER TABLE games ADD COLUMN IF NOT EXISTS time_control VARCHAR(20)");
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS white_elo INTEGER');
        // Which rules a game was played under, and where a chess960 game started.
        // A chess960 game's moves can only be replayed from its shuffled start.
        await client.query("ALTER TABLE games ADD COLUMN IF NOT EXISTS variant VARCHAR(20) DEFAULT 'standard'");
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS start_fen TEXT');
        await client.query('ALTER TABLE games ADD COLUMN IF NOT EXISTS black_elo INTEGER');
        await client.query('ALTER TABLE games ALTER COLUMN game_code TYPE VARCHAR(20)');
        await client.query('ALTER TABLE games ALTER COLUMN result TYPE VARCHAR(20)');

        await client.query("CREATE TABLE IF NOT EXISTS game_integrity_reviews (game_code VARCHAR(20) PRIMARY KEY REFERENCES games(game_code) ON DELETE CASCADE, status VARCHAR(20) NOT NULL DEFAULT 'queued', error_message TEXT, analyzed_moves INTEGER NOT NULL DEFAULT 0, white_analyzed_moves INTEGER NOT NULL DEFAULT 0, black_analyzed_moves INTEGER NOT NULL DEFAULT 0, white_accuracy NUMERIC(6,2), black_accuracy NUMERIC(6,2), white_centipawn_loss NUMERIC(8,2), black_centipawn_loss NUMERIC(8,2), white_best_move_rate NUMERIC(8,4), black_best_move_rate NUMERIC(8,4), suspicious_score INTEGER NOT NULL DEFAULT 0, flagged_players TEXT[] NOT NULL DEFAULT '{}', analysis_json JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
        await client.query('CREATE INDEX IF NOT EXISTS idx_integrity_reviews_status_score ON game_integrity_reviews(status, suspicious_score DESC)');
        await client.query('ALTER TABLE game_integrity_reviews ADD COLUMN IF NOT EXISTS review_decision VARCHAR(20)');
        await client.query('ALTER TABLE game_integrity_reviews ADD COLUMN IF NOT EXISTS reviewer_id VARCHAR(100)');
        await client.query('ALTER TABLE game_integrity_reviews ADD COLUMN IF NOT EXISTS review_note TEXT');
        await client.query('ALTER TABLE game_integrity_reviews ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP');
        await client.query("CREATE TABLE IF NOT EXISTS fair_play_reports (id BIGSERIAL PRIMARY KEY, game_code VARCHAR(20) NOT NULL REFERENCES games(game_code) ON DELETE CASCADE, reporter_id VARCHAR(100) NOT NULL, reported_player_id VARCHAR(100) NOT NULL, reason VARCHAR(40) NOT NULL, details TEXT, status VARCHAR(20) NOT NULL DEFAULT 'open', reviewer_id VARCHAR(100), review_note TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (game_code, reporter_id))");
        await client.query('CREATE INDEX IF NOT EXISTS idx_fair_play_reports_status_created ON fair_play_reports(status, created_at DESC)');

        // Per-user notification inbox. Rows are created by the server (fair-play
        // outcomes today) and only ever read/cleared by their recipient.
        await client.query(`
          CREATE TABLE IF NOT EXISTS notifications (
            id BIGSERIAL PRIMARY KEY,
            recipient_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            type VARCHAR(40) NOT NULL DEFAULT 'system',
            game_code VARCHAR(20) REFERENCES games(game_code) ON DELETE CASCADE,
            title VARCHAR(200) NOT NULL,
            body TEXT NOT NULL,
            payload JSONB NOT NULL DEFAULT '{}'::jsonb,
            read_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        // One inbox entry per recipient/type/game, so re-confirming a review
        // updates the original notice instead of stacking duplicates.
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_recipient_type_game ON notifications(recipient_id, type, game_code)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON notifications(recipient_id, created_at DESC)');

        // User settings table
        await client.query(`
          CREATE TABLE IF NOT EXISTS user_settings (
            user_id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            settings JSONB DEFAULT '{}'::jsonb,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Sessions table
        await client.query(`
          CREATE TABLE IF NOT EXISTS sessions (
            id VARCHAR(100) PRIMARY KEY,
            user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            token VARCHAR(100) UNIQUE NOT NULL,
            expires_at TIMESTAMP NOT NULL,
            ip_address VARCHAR(100),
            user_agent TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Accounts table (Better Auth/Neon Auth requirements)
        await client.query(`
          CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            account_id TEXT NOT NULL,
            provider_id TEXT NOT NULL,
            access_token TEXT,
            refresh_token TEXT,
            access_token_expires_at TIMESTAMP,
            refresh_token_expires_at TIMESTAMP,
            scope TEXT,
            password TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // OTP verifications (native email-OTP flow)
        await client.query(`
          CREATE TABLE IF NOT EXISTS verifications (
            id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
            identifier VARCHAR(255) NOT NULL,
            code_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            value TEXT,
            expires_at TIMESTAMP NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            consumed_at TIMESTAMP,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS identifier VARCHAR(255)');
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS code_hash TEXT');
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS salt TEXT');
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP');
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0');
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS consumed_at TIMESTAMP');
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP');
        // Self-heal: earlier deploys created the `verifications` table without a
        // DEFAULT on `id`, which makes the OTP `INSERT` fail with
        // "null value in column 'id' violates not-null constraint".
        // CREATE TABLE IF NOT EXISTS is a no-op on an existing table, so the
        // default never gets backfilled. This ALTER is idempotent and safe to
        // run on every cold start.
        await client.query('ALTER TABLE verifications ALTER COLUMN id SET DEFAULT gen_random_uuid()::TEXT');
        // Self-heal: the table may have been provisioned by Better Auth with a
        // `value TEXT NOT NULL` column. We don't read `value` (the OTP code lives
        // in `code_hash` + `salt`), but the constraint still rejects INSERTs that
        // omit it. Add the column if missing so the OTP flow works on every
        // existing install. The route supplies the literal `'native-email-otp'`.
        await client.query('ALTER TABLE verifications ADD COLUMN IF NOT EXISTS value TEXT');
        await client.query('CREATE INDEX IF NOT EXISTS idx_verifications_identifier ON verifications(identifier)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_verifications_expires_at ON verifications(expires_at)');

        // Other tables
        await client.query(`
          CREATE TABLE IF NOT EXISTS matchmaking_queue (
            id SERIAL PRIMARY KEY,
            socket_id VARCHAR(100) NOT NULL,
            player_id VARCHAR(100) NOT NULL,
            player_name VARCHAR(50) NOT NULL,
            elo INTEGER DEFAULT 1200,
            is_ranked BOOLEAN DEFAULT true,
            time_control VARCHAR(20) DEFAULT 'unlimited',
            variant VARCHAR(20) DEFAULT 'standard',
            joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        // A chess960 seeker must only be paired with another chess960 seeker.
        await client.query("ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS variant VARCHAR(20) DEFAULT 'standard'");

        await client.query(`
          CREATE TABLE IF NOT EXISTS active_games (
            id SERIAL PRIMARY KEY,
            game_id VARCHAR(20) UNIQUE NOT NULL,
            white_player_id VARCHAR(100),
            black_player_id VARCHAR(100),
            white_socket_id VARCHAR(100),
            black_socket_id VARCHAR(100),
            white_player_name VARCHAR(50),
            black_player_name VARCHAR(50),
            white_elo INTEGER,
            black_elo INTEGER,
            result VARCHAR(20),
            fen TEXT DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            move_history TEXT[] DEFAULT '{}',
            status VARCHAR(20) DEFAULT 'waiting',
            game_mode VARCHAR(20) DEFAULT 'ranked',
            time_control VARCHAR(20) DEFAULT 'unlimited',
            variant VARCHAR(20) DEFAULT 'standard',
            start_fen TEXT,
            white_time_ms INTEGER,
            black_time_ms INTEGER,
            clock_running_since TIMESTAMP,
            end_reason VARCHAR(30),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Keep active game recovery tables self-healing if they were created by an older deploy.
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS game_id VARCHAR(20)');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS white_player_id VARCHAR(100)');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS black_player_id VARCHAR(100)');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS white_socket_id VARCHAR(100)');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS black_socket_id VARCHAR(100)');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS white_player_name VARCHAR(50)');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS black_player_name VARCHAR(50)');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS white_elo INTEGER');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS black_elo INTEGER');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS result VARCHAR(20)');
        await client.query("ALTER TABLE active_games ADD COLUMN IF NOT EXISTS fen TEXT DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'");
        await client.query("ALTER TABLE active_games ADD COLUMN IF NOT EXISTS move_history TEXT[] DEFAULT '{}'");
        await client.query("ALTER TABLE active_games ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'waiting'");
        await client.query("ALTER TABLE active_games ADD COLUMN IF NOT EXISTS game_mode VARCHAR(20) DEFAULT 'ranked'");
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        await client.query("ALTER TABLE active_games ADD COLUMN IF NOT EXISTS move_count INTEGER DEFAULT 0");
        await client.query("ALTER TABLE active_games ADD COLUMN IF NOT EXISTS time_control VARCHAR(20) DEFAULT 'unlimited'");
        await client.query("ALTER TABLE active_games ADD COLUMN IF NOT EXISTS variant VARCHAR(20) DEFAULT 'standard'");
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS start_fen TEXT');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS white_time_ms INTEGER');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS black_time_ms INTEGER');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS clock_running_since TIMESTAMP');
        await client.query('ALTER TABLE active_games ADD COLUMN IF NOT EXISTS end_reason VARCHAR(30)');

        await client.query(`
          CREATE TABLE IF NOT EXISTS match_moves (
            game_id VARCHAR(20) NOT NULL,
            username VARCHAR(20) NOT NULL REFERENCES users(username) ON DELETE CASCADE,
            move_history TEXT[] DEFAULT '{}',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (game_id, username)
          )
        `);

        await client.query('ALTER TABLE match_moves ADD COLUMN IF NOT EXISTS game_id VARCHAR(20)');
        await client.query('ALTER TABLE match_moves ADD COLUMN IF NOT EXISTS username VARCHAR(20)');
        await client.query("ALTER TABLE match_moves ADD COLUMN IF NOT EXISTS move_history TEXT[] DEFAULT '{}'");
        await client.query('ALTER TABLE match_moves ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        await client.query('ALTER TABLE match_moves ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');

        // Opening explorer book positions
        await client.query(`
          CREATE TABLE IF NOT EXISTS openings (
            id VARCHAR(255) PRIMARY KEY,
            eco VARCHAR(10),
            name VARCHAR(255),
            fen TEXT,
            move_san VARCHAR(10),
            parent_fen TEXT,
            moves_count INTEGER DEFAULT 0,
            white_wins INTEGER DEFAULT 0,
            draws INTEGER DEFAULT 0,
            black_wins INTEGER DEFAULT 0,
            pgn TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Self-heal columns for openings tables created by earlier deploys.
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS id VARCHAR(255)');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS eco VARCHAR(10)');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS name VARCHAR(255)');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS fen TEXT');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS move_san VARCHAR(10)');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS parent_fen TEXT');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS moves_count INTEGER DEFAULT 0');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS white_wins INTEGER DEFAULT 0');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS draws INTEGER DEFAULT 0');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS black_wins INTEGER DEFAULT 0');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS pgn TEXT');
        await client.query('ALTER TABLE openings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_openings_fen ON openings(fen)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_openings_parent_fen ON openings(parent_fen)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_openings_eco ON openings(eco)');

        await client.query(`
          CREATE TABLE IF NOT EXISTS elo_history (
            id SERIAL PRIMARY KEY,
            user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            elo INTEGER NOT NULL,
            change INTEGER NOT NULL DEFAULT 0,
            game_code VARCHAR(20),
            game_mode VARCHAR(20) DEFAULT 'ranked',
            opponent_elo INTEGER,
            result VARCHAR(20),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Pollinations BYOP OAuth state and encrypted delegated keys.
        await client.query(`
          CREATE TABLE IF NOT EXISTS pollinations_oauth_states (
            state VARCHAR(200) PRIMARY KEY,
            user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            code_verifier TEXT NOT NULL,
            redirect_uri TEXT NOT NULL,
            expires_at TIMESTAMP NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query(`
          CREATE TABLE IF NOT EXISTS pollinations_coach_tokens (
            user_id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            encrypted_token TEXT NOT NULL,
            expires_at TIMESTAMP NOT NULL,
            scope TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query('CREATE INDEX IF NOT EXISTS idx_pollinations_oauth_states_expires_at ON pollinations_oauth_states(expires_at)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_pollinations_coach_tokens_expires_at ON pollinations_coach_tokens(expires_at)');
        // Social layer: friends
        await client.query(`
          CREATE TABLE IF NOT EXISTS friends (
            user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            friend_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status VARCHAR(20) DEFAULT 'pending',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, friend_id),
            CONSTRAINT friends_not_self CHECK (user_id <> friend_id)
          )
        `);
        await client.query("ALTER TABLE friends ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'pending'");

        // Social layer: lobby/global chat
        await client.query(`
          CREATE TABLE IF NOT EXISTS chat_messages (
            id SERIAL PRIMARY KEY,
            user_id VARCHAR(100) REFERENCES users(id) ON DELETE SET NULL,
            username VARCHAR(50),
            room VARCHAR(500) NOT NULL,
            body TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query("ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS username VARCHAR(50)");
        await client.query("ALTER TABLE chat_messages ALTER COLUMN room TYPE VARCHAR(500)");

        // Social layer: clubs
        await client.query(`
          CREATE TABLE IF NOT EXISTS clubs (
            id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
            slug VARCHAR(50) UNIQUE NOT NULL,
            name VARCHAR(80) NOT NULL,
            description TEXT,
            created_by VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Social layer: club membership
        await client.query(`
          CREATE TABLE IF NOT EXISTS club_members (
            club_id VARCHAR(100) NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
            user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            role VARCHAR(20) DEFAULT 'member',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (club_id, user_id)
          )
        `);
        
        // AI Bots (admin-managed bot accounts that behave like human players)
        await client.query(`
          CREATE TABLE IF NOT EXISTS bots (
            id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            name VARCHAR(50) NOT NULL,
            avatar VARCHAR(10) DEFAULT '🤖',
            personality TEXT NOT NULL,
            system_prompt TEXT NOT NULL,
            model VARCHAR(255),
            elo INTEGER DEFAULT 1200,
            is_active BOOLEAN DEFAULT TRUE,
            play_style VARCHAR(20) DEFAULT 'balanced',
            chat_frequency DECIMAL(3,2) DEFAULT 0.30,
            community_creator BOOLEAN DEFAULT FALSE,
            username VARCHAR(20),
            display_name VARCHAR(50),
            chat_style VARCHAR(30) DEFAULT 'friendly',
            join_communities BOOLEAN DEFAULT FALSE,
            create_communities BOOLEAN DEFAULT FALSE,
            auto_join_matches BOOLEAN DEFAULT FALSE,
            is_public BOOLEAN DEFAULT TRUE,
            games_played INTEGER DEFAULT 0,
            wins INTEGER DEFAULT 0,
            losses INTEGER DEFAULT 0,
            draws INTEGER DEFAULT 0,
            win_rate DECIMAL(5,2) DEFAULT 0,
            messages_sent INTEGER DEFAULT 0,
            communities_joined INTEGER DEFAULT 0,
            created_by VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS name VARCHAR(50)");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS avatar VARCHAR(10) DEFAULT '🤖'");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS personality TEXT");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS system_prompt TEXT");
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS model VARCHAR(255)');
        await client.query('ALTER TABLE bots ALTER COLUMN model TYPE VARCHAR(255)');
        await client.query('ALTER TABLE bots ALTER COLUMN model DROP DEFAULT');
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS elo INTEGER DEFAULT 1200");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS play_style VARCHAR(20) DEFAULT 'balanced'");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS chat_frequency DECIMAL(3,2) DEFAULT 0.30");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS community_creator BOOLEAN DEFAULT FALSE");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS created_by VARCHAR(100)");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP");
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP");
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS username VARCHAR(20)');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS display_name VARCHAR(50)');
        await client.query("ALTER TABLE bots ADD COLUMN IF NOT EXISTS chat_style VARCHAR(30) DEFAULT 'friendly'");
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS join_communities BOOLEAN DEFAULT FALSE');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS create_communities BOOLEAN DEFAULT FALSE');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS auto_join_matches BOOLEAN DEFAULT FALSE');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT TRUE');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS games_played INTEGER DEFAULT 0');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS wins INTEGER DEFAULT 0');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS losses INTEGER DEFAULT 0');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS draws INTEGER DEFAULT 0');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS win_rate DECIMAL(5,2) DEFAULT 0');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS messages_sent INTEGER DEFAULT 0');
        await client.query('ALTER TABLE bots ADD COLUMN IF NOT EXISTS communities_joined INTEGER DEFAULT 0');
        await client.query(`
          UPDATE bots b
          SET username = COALESCE(NULLIF(b.username, ''), u.username),
              display_name = COALESCE(NULLIF(b.display_name, ''), NULLIF(b.name, ''), u.username),
              name = COALESCE(NULLIF(b.name, ''), NULLIF(b.display_name, ''), u.username),
              win_rate = CASE WHEN COALESCE(b.games_played, 0) > 0
                THEN ROUND(100.0 * COALESCE(b.wins, 0) / b.games_played, 2)
                ELSE 0 END
          FROM users u
          WHERE u.id = b.id
        `);
        await client.query('UPDATE users SET is_bot = TRUE WHERE id IN (SELECT id FROM bots)');


        // Bot activity log for debugging
        await client.query(`
          CREATE TABLE IF NOT EXISTS bot_activity (
            id SERIAL PRIMARY KEY,
            bot_id VARCHAR(100) NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
            action VARCHAR(50) NOT NULL,
            details JSONB,
            activity_type VARCHAR(50),
            game_id VARCHAR(100),
            metadata JSONB,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);


        await client.query('ALTER TABLE bot_activity ADD COLUMN IF NOT EXISTS activity_type VARCHAR(50)');
        await client.query('ALTER TABLE bot_activity ADD COLUMN IF NOT EXISTS game_id VARCHAR(100)');
        await client.query('ALTER TABLE bot_activity ADD COLUMN IF NOT EXISTS metadata JSONB');
        await client.query('ALTER TABLE bot_activity ALTER COLUMN action DROP NOT NULL');
        await client.query('UPDATE bot_activity SET activity_type = action WHERE activity_type IS NULL');
        await client.query('UPDATE bot_activity SET metadata = details WHERE metadata IS NULL');

        // Lessons (curated learning content)
        await client.query(`
          CREATE TABLE IF NOT EXISTS lessons (
            id VARCHAR(100) PRIMARY KEY,
            title VARCHAR(200) NOT NULL,
            topic VARCHAR(100) NOT NULL,
            difficulty VARCHAR(20) NOT NULL,
            sort_order INTEGER NOT NULL,
            content TEXT NOT NULL,
            example_fen TEXT,
            example_pgn TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS title VARCHAR(200)');
        await client.query('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS topic VARCHAR(100)');
        await client.query("ALTER TABLE lessons ADD COLUMN IF NOT EXISTS difficulty VARCHAR(20)");
        await client.query('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS sort_order INTEGER');
        await client.query('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS content TEXT');
        await client.query('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS example_fen TEXT');
        await client.query('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS example_pgn TEXT');
        await client.query('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');

        // Lesson progress (per-user, one row per lesson)
        await client.query(`
          CREATE TABLE IF NOT EXISTS lesson_progress (
            user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            lesson_id VARCHAR(100) NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            completed BOOLEAN NOT NULL DEFAULT FALSE,
            score INTEGER,
            completed_at TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, lesson_id)
          )
        `);
        await client.query('ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS user_id VARCHAR(100)');
        await client.query('ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS lesson_id VARCHAR(100)');
        await client.query('ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS completed BOOLEAN NOT NULL DEFAULT FALSE');
        await client.query('ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS score INTEGER');
        await client.query('ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP');
        await client.query('ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');

        // Per-user puzzle stats (solved/streak/best/rating) so progress
        // survives reloads and devices; one row per user.
        await client.query(`
          CREATE TABLE IF NOT EXISTS puzzle_stats (
            user_id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            solved_count INTEGER NOT NULL DEFAULT 0,
            attempted_count INTEGER NOT NULL DEFAULT 0,
            current_streak INTEGER NOT NULL DEFAULT 0,
            best_streak INTEGER NOT NULL DEFAULT 0,
            rating INTEGER NOT NULL DEFAULT 400,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query('ALTER TABLE puzzle_stats ADD COLUMN IF NOT EXISTS solved_count INTEGER NOT NULL DEFAULT 0');
        await client.query('ALTER TABLE puzzle_stats ADD COLUMN IF NOT EXISTS attempted_count INTEGER NOT NULL DEFAULT 0');
        await client.query('ALTER TABLE puzzle_stats ADD COLUMN IF NOT EXISTS current_streak INTEGER NOT NULL DEFAULT 0');
        await client.query('ALTER TABLE puzzle_stats ADD COLUMN IF NOT EXISTS best_streak INTEGER NOT NULL DEFAULT 0');
        await client.query('ALTER TABLE puzzle_stats ADD COLUMN IF NOT EXISTS rating INTEGER NOT NULL DEFAULT 400');
        await client.query('ALTER TABLE puzzle_stats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        // Daily game-review consumption for the free tier. One row per user per
        // day; the primary key makes the increment atomic under concurrency.
        await client.query(`
          CREATE TABLE IF NOT EXISTS review_usage (
            user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            usage_date DATE NOT NULL,
            count INTEGER NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, usage_date)
          )
        `);

        // Daily puzzle consumption for the free tier. Owner keys are
        // `user:<id>` or `anon:<device id>`; one row per owner per day and the
        // primary key makes the increment atomic under concurrency.
        await client.query(`
          CREATE TABLE IF NOT EXISTS puzzle_usage (
            owner_key VARCHAR(140) NOT NULL,
            usage_date DATE NOT NULL,
            count INTEGER NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (owner_key, usage_date)
          )
        `);

        // Account-level daily puzzle streak. One row per user: the current run,
        // the best run ever, and the day of the last counted solve. Kept in the
        // database rather than device storage so it follows the account.
        await client.query(`
          CREATE TABLE IF NOT EXISTS puzzle_streak (
            user_id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            current_streak INTEGER NOT NULL DEFAULT 0,
            best_streak INTEGER NOT NULL DEFAULT 0,
            last_solved_on DATE,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Whop membership mirror. Written only by the signed webhook handler;
        // a row with status 'active' lifts the daily review limit.
        await client.query(`
          CREATE TABLE IF NOT EXISTS subscriptions (
            user_id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            whop_membership_id TEXT UNIQUE,
            whop_plan_id TEXT,
            status TEXT NOT NULL DEFAULT 'inactive',
            current_period_end TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        await client.query('ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS whop_membership_id TEXT');
        await client.query('ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS whop_plan_id TEXT');
        await client.query('ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT \'inactive\'');
        await client.query('ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMP');
        await client.query('ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_membership ON subscriptions(whop_membership_id)');

        // Seed the lessons catalog idempotently so progress rows can be tied to
        // known lesson ids even on existing installations.
        for (const lesson of LESSON_CATALOG) {
          await client.query(
            `INSERT INTO lessons (id, title, topic, difficulty, sort_order, content, example_fen, example_pgn)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (id) DO UPDATE SET
               title = EXCLUDED.title,
               topic = EXCLUDED.topic,
               difficulty = EXCLUDED.difficulty,
               sort_order = EXCLUDED.sort_order,
               content = EXCLUDED.content,
               example_fen = EXCLUDED.example_fen,
               example_pgn = EXCLUDED.example_pgn`,
            [lesson.id, lesson.title, lesson.topic, lesson.difficulty, lesson.order, lesson.content, lesson.exampleFen ?? null, lesson.examplePgn ?? null]
          );
        }

        // Indexes
        await client.query('CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)');
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_games_code_unique ON games(game_code)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_games_code ON games(game_code)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_games_white_player_id ON games(white_player_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_games_black_player_id ON games(black_player_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_user_settings_user_id ON user_settings(user_id)');
        // Self-heal queue rows created before selectable time controls existed.
        await client.query("ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS time_control VARCHAR(20) DEFAULT 'unlimited'");

        await client.query('CREATE INDEX IF NOT EXISTS idx_matchmaking_player_id ON matchmaking_queue(player_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_matchmaking_elo ON matchmaking_queue(elo)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_friends_user_id ON friends(user_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_friends_friend_id ON friends(friend_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_chat_messages_room_created ON chat_messages(room, created_at)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_clubs_slug ON clubs(slug)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_club_members_club_id ON club_members(club_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_club_members_user_id ON club_members(user_id)');

        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_active_games_game_id_unique ON active_games(game_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_active_games_game_id ON active_games(game_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_active_games_status ON active_games(status)');
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_match_moves_game_username_unique ON match_moves(game_id, username)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_match_moves_game_id ON match_moves(game_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_match_moves_username ON match_moves(username)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_elo_history_user_id ON elo_history(user_id)');
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_elo_history_user_game ON elo_history(user_id, game_code)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_lessons_order ON lessons(sort_order)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_lesson_progress_user ON lesson_progress(user_id)');

        await writeSchemaVersion(client);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    };

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        await runInit();
        console.log('Database schema ensured');
        break;
      } catch (error) {
        if (isDuplicateTypeError(error) && attempt < 2) {
          console.warn('[DB] Detected concurrent init, retrying...');
          await delay(200);
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    console.error('Error initializing database:', error);
    throw error;
  } finally {
    client.release();
    if (shouldClosePool) {
      await pool.end();
    }
  }
}

export async function checkDatabaseConnection() {
  const pool = getPool();
  try {
    await pool.query('SELECT 1');
    return true;
  } catch (error) {
    console.error('Database connection check failed:', error.message);
    return false;
  } finally {
    if (shouldClosePool) {
      await pool.end();
    }
  }
}