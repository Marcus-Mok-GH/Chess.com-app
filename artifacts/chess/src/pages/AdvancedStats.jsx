import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Compass, Crosshair, Flag, Loader2 } from 'lucide-react';
import api from '../services/api';
import { analyzeGamePositions } from '../services/engineReview';
import { buildReviewPositions, MOVE_CLASSES } from '../engine/review/reviewUtils';
import {
  ADVANCED_CLASSES,
  ADVANCED_STATS_VERSION,
  PHASES,
  buildPlyRecords,
  summarizeAdvancedStats,
} from '../engine/review/advancedStats';
import { useUser } from '../contexts/UserContext';
import AccountRequired from '../components/AccountRequired';
import { useT } from '../i18n/I18nContext';
import { safeGet, safeSet } from '../utils/safeStorage';
import './AdvancedStats.css';

// Each analysed game costs one Stockfish request per 8 positions, so the page
// analyses a short, recent slice rather than the whole archive.
const MAX_GAMES = 5;
const MAX_CACHED_GAMES = 10;
const BOOK_BATCH_SIZE = 64;

const PHASE_META = {
  openings: { icon: BookOpen, label: 'Openings' },
  tactics: { icon: Crosshair, label: 'Tactics' },
  strategy: { icon: Compass, label: 'Strategy' },
  endgame: { icon: Flag, label: 'Endgames' },
};

function cacheKey(username) {
  return `advancedStats:v${ADVANCED_STATS_VERSION}:${String(username || '').toLowerCase()}`;
}

function loadCache(username) {
  const raw = safeGet(cacheKey(username));
  if (!raw) return { games: {} };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.games && typeof parsed.games === 'object') {
      return { games: parsed.games };
    }
  } catch {
    // A corrupt cache is the same as no cache.
  }
  return { games: {} };
}

function saveCache(username, cache) {
  // Keep only the newest entries so localStorage stays small.
  const entries = Object.entries(cache.games)
    .sort((a, b) => (b[1]?.analyzedAt || 0) - (a[1]?.analyzedAt || 0))
    .slice(0, MAX_CACHED_GAMES);
  safeSet(
    cacheKey(username),
    JSON.stringify({ games: Object.fromEntries(entries) }),
    { warn: true, label: 'advancedStats' },
  );
}

async function fetchBookFlags(positions) {
  const pairs = positions.ucis.map((uci, index) => ({ fen: positions.fens[index], uci }));
  const batches = [];
  for (let index = 0; index < pairs.length; index += BOOK_BATCH_SIZE) {
    batches.push(pairs.slice(index, index + BOOK_BATCH_SIZE));
  }
  const responses = await Promise.all(
    batches.map((moves) => api.checkBookMoves(moves).catch(() => null)),
  );
  if (responses.every((response) => response == null)) return null;
  const flags = new Array(positions.ucis.length).fill(false);
  responses.forEach((response, batchIndex) => {
    (response?.results || []).forEach((result, offset) => {
      const index = batchIndex * BOOK_BATCH_SIZE + offset;
      if (index >= 0 && index < flags.length) flags[index] = Boolean(result?.book);
    });
  });
  return flags;
}

function GradeBadge({ grade }) {
  const t = useT();
  if (!grade) return <span className="astats-grade astats-grade--empty">{t('Not enough moves yet.')}</span>;
  const meta = MOVE_CLASSES[grade];
  return (
    <span className="astats-grade" style={{ color: meta.color, borderColor: `${meta.color}66` }}>
      <span aria-hidden="true">{meta.symbol}</span> {t(meta.label)}
    </span>
  );
}

export default function AdvancedStats() {
  const t = useT();
  const { user, isLoggedIn, isOnline } = useUser();
  const [games, setGames] = useState([]);
  const [cache, setCache] = useState(() => loadCache(user?.username));
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, game: null });
  const [analysisError, setAnalysisError] = useState('');
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    return () => { cancelledRef.current = true; };
  }, []);

  useEffect(() => {
    setCache(loadCache(user?.username));
  }, [user?.username]);

  useEffect(() => {
    if (!isLoggedIn || !isOnline || !user) {
      setGames([]);
      setLoadingHistory(false);
      return undefined;
    }
    let cancelled = false;
    setLoadingHistory(true);
    setHistoryError('');
    api.getGameHistory(user.id || user.username)
      .then((history) => {
        if (!cancelled) setGames(Array.isArray(history) ? history : []);
      })
      .catch(() => {
        if (!cancelled) setHistoryError('Failed to load game history');
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => { cancelled = true; };
  }, [isLoggedIn, isOnline, user]);

  // Newest first, cache only: history order is already newest first.
  const analyzedGames = useMemo(() => (
    games
      .map((game) => ({ code: game.game_code, entry: cache.games[game.game_code] }))
      .filter((item) => item.entry && Array.isArray(item.entry.plies))
      .slice(0, MAX_CACHED_GAMES)
      .map((item) => ({ plies: item.entry.plies }))
  ), [games, cache]);

  const stats = useMemo(() => summarizeAdvancedStats(analyzedGames), [analyzedGames]);

  const pendingGames = useMemo(() => (
    games
      .slice(0, MAX_GAMES)
      .filter((game) => !cache.games[game.game_code] || cache.games[game.game_code].complete === false)
  ), [games, cache]);

  const analyzeGame = useCallback(async (gameCode, onEngineProgress) => {
    const record = await api.getGameByCode(gameCode);
    if (!record || !Array.isArray(record.move_history)) return null;
    const positions = buildReviewPositions(record.move_history, {
      variant: record.variant,
      startFen: record.start_fen,
    });
    if (positions.sans.length === 0) return null;
    const [engine, bookFlags] = await Promise.all([
      analyzeGamePositions(positions.fens, {
        // Keep each serverless request well inside the engine time budget.
        // A partial batch is still useful: opening/book moves and the other
        // successfully scored plies can contribute to the aggregate stats.
        chunkSize: 4,
        parallel: 1,
        movetimeMs: 100,
        allowPartial: true,
        chess960: record.variant === 'chess960',
        onProgress: onEngineProgress,
      }),
      fetchBookFlags(positions),
    ]);
    const plies = buildPlyRecords({
      positions,
      evalScores: engine.scores,
      bestMoves: engine.bestMoves,
      bookFlags,
    });
    return {
      plies: plies.filter((ply) => ply.cls != null || ply.accuracy != null),
      complete: engine.complete !== false,
    };
  }, []);

  const runAnalysis = useCallback(async () => {
    if (running || pendingGames.length === 0) return;
    setRunning(true);
    setAnalysisError('');
    setProgress({ done: 0, total: pendingGames.length, game: null });

    let nextCache = cache;
    for (let index = 0; index < pendingGames.length; index += 1) {
      if (cancelledRef.current) break;
      const game = pendingGames[index];
      setProgress({ done: index, total: pendingGames.length, game: game.game_code });
      try {
        const result = await analyzeGame(game.game_code, () => {});
        if (cancelledRef.current) break;
        if (!result?.plies?.length) {
          setAnalysisError('Analysis produced no usable results. You can try again.');
          break;
        }
        if (result.plies.length > 0) {
          nextCache = {
            games: {
              ...nextCache.games,
              [game.game_code]: {
                analyzedAt: Date.now(),
                plies: result.plies,
                complete: result.complete,
              },
            },
          };
          setCache(nextCache);
          saveCache(user?.username, nextCache);
        }
      } catch {
        setAnalysisError('Analysis stopped. You can try again.');
        break;
      }
    }

    if (!cancelledRef.current) {
      setProgress({ done: pendingGames.length, total: pendingGames.length, game: null });
      setRunning(false);
    }
  }, [running, pendingGames, cache, analyzeGame, user?.username]);

  if (!isLoggedIn) {
    return (
      <div className="advanced-stats-page">
        <div className="advanced-stats-container">
          <header className="astats-header">
            <h1>{t('Advanced Stats')}</h1>
          </header>
          <AccountRequired
            title={t('Your advanced stats are tied to your account')}
            message={t('Openings, tactics, strategy and endgames are graded from your saved games. Log in to see them.')}
          />
        </div>
      </div>
    );
  }

  if (!isOnline) {
    return (
      <div className="advanced-stats-page">
        <div className="advanced-stats-container">
          <header className="astats-header">
            <h1>{t('Advanced Stats')}</h1>
          </header>
          <div className="astats-message">{t('Advanced stats are only available when online.')}</div>
        </div>
      </div>
    );
  }

  const progressPercent = progress.total > 0
    ? Math.round((progress.done / progress.total) * 100)
    : 0;

  return (
    <div className="advanced-stats-page">
      <div className="advanced-stats-container">
        <header className="astats-header">
          <span className="astats-eyebrow">
            <Crosshair size={13} aria-hidden="true" />
            <span>{t('Advanced Stats')}</span>
          </span>
          <h1>{t('Advanced Stats')}</h1>
          <p className="astats-subtitle">
            {t('Openings, tactics, strategy and endgames — graded from your own games.')}
          </p>
        </header>

        <div className="astats-toolbar">
          <span className="astats-count">
            {t('Games analyzed')}: <strong>{stats.games}</strong>
          </span>
          <button
            type="button"
            className="astats-run"
            onClick={runAnalysis}
            disabled={running || pendingGames.length === 0}
          >
            {running ? <Loader2 className="spin" size={15} /> : null}
            {running
              ? t('Analyzing games…')
              : pendingGames.length === 0
                ? t('All recent games analyzed')
                : t('Analyze my games')}
          </button>
        </div>

        {running && (
          <div className="astats-progress" role="status">
            <div className="astats-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax={progress.total} aria-valuenow={progress.done}>
              <div className="astats-progress-fill" style={{ width: `${progressPercent}%` }} />
            </div>
            <span className="astats-progress-text">
              {progress.game
                ? t('Analyzing game {done} of {total}', { done: Math.min(progress.done + 1, progress.total), total: progress.total })
                : t('Finishing up…')}
            </span>
          </div>
        )}

        {historyError && <p className="astats-error" role="alert">{t(historyError)}</p>}
        {analysisError && <p className="astats-error" role="alert">{t(analysisError)}</p>}

        {!loadingHistory && games.length === 0 && (
          <div className="astats-empty">
            <p>{t('No games to analyze yet.')}</p>
            <p>{t('Play a few games, then come back to see your ratings.')}</p>
          </div>
        )}

        {stats.games === 0 && games.length > 0 && (
          <div className="astats-empty">
            <p>{t('Analyze your latest games to see how you play in each phase of the game.')}</p>
            <p>{t('Recent games count more than old games.')}</p>
          </div>
        )}

        <section className="astats-grid" aria-label={t('Advanced Stats')}>
          {PHASES.map((phase) => {
            const category = stats.categories[phase];
            const meta = PHASE_META[phase];
            const Icon = meta.icon;
            const hasData = category.classified > 0;
            return (
              <article key={phase} className={`astats-card astats-card--${phase}`}>
                <div className="astats-card-head">
                  <span className="astats-card-icon" aria-hidden="true"><Icon size={16} /></span>
                  <h2>{t(meta.label)}</h2>
                  <GradeBadge grade={category.grade} />
                </div>

                <div className="astats-card-accuracy">
                  <span className="astats-accuracy-value">
                    {category.accuracy != null ? `${category.accuracy.toFixed(1)}%` : '—'}
                  </span>
                  <span className="astats-accuracy-label">{t('Accuracy')}</span>
                  <span className="astats-accuracy-moves">
                    {t('Moves analyzed')}: {category.classified}
                  </span>
                </div>

                {hasData ? (
                  <ul className="astats-classes">
                    {ADVANCED_CLASSES.filter((cls) => category.counts[cls] > 0).map((cls) => (
                      <li key={cls} className="astats-class-row">
                        <span className="astats-class-dot" style={{ background: MOVE_CLASSES[cls].color }} aria-hidden="true" />
                        <span className="astats-class-name">{t(MOVE_CLASSES[cls].label)}</span>
                        <span className="astats-class-bar" aria-hidden="true">
                          <span
                            className="astats-class-fill"
                            style={{ width: `${category.percentages[cls]}%`, background: MOVE_CLASSES[cls].color }}
                          />
                        </span>
                        <span className="astats-class-pct">{category.percentages[cls]}%</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="astats-card-empty">{t('Not enough moves yet.')}</p>
                )}
              </article>
            );
          })}
        </section>

        <p className="astats-note">
          {t('Your advanced stats come from your own saved games, rated by Stockfish.')}
          {' '}
          <Link to="/history">{t('Game History')}</Link>
        </p>
      </div>
    </div>
  );
}
