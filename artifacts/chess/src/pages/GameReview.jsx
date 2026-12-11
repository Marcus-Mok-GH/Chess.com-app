import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import { analyzeGamePositions } from '../services/engineReview';
import ChessBoard from '../components/ChessBoard';
import { useUser } from '../contexts/UserContext';
import { useSettings } from '../contexts/SettingsContext';
import {
  analyzeGame,
  getCoachConnectionUrl,
  getReviewUsage,
  getSubscription,
} from '../engine/coach/coachAI';
import {
  buildReviewPositions,
  centipawnLossAt,
  classifyMove,
  formatEval,
  MOVE_CLASSES,
  summarizeSide,
  winPercentFromCp,
} from '../engine/review/reviewUtils';
import './GameReview.css';
import { useT } from '../i18n/I18nContext';
import { tNow } from '../i18n/translate';
import { formatGameDate as formatDate } from '../utils/dateFormat';

// The openings API caps book-move batches at 64 pairs per request.
const BOOK_BATCH_SIZE = 64;

function resultText(result, orientation, t, isParticipant = true) {
  if (result === 'white') return isParticipant ? t(orientation === 'white' ? 'You won' : 'You lost') : t('White wins');
  if (result === 'black') return isParticipant ? t(orientation === 'black' ? 'You won' : 'You lost') : t('Black wins');
  if (result === 'draw') return t('Draw');
  return t(result || 'Unknown');
}

/**
 * Chess.com-style evaluation graph: white's win chance over the whole game,
 * with a cursor at the move being viewed. Click any point to jump there.
 */
function EvaluationGraph({ points, currentPly, label, value, valueText, ariaLabel, onSelect }) {
  if (!points || points.length < 2) return null;
  const WIDTH = 100;
  const HEIGHT = 40;
  let last = 50;
  const coords = points.map((value, index) => {
    if (value != null) last = value;
    return {
      x: (index / (points.length - 1)) * WIDTH,
      y: HEIGHT - (Math.max(0, Math.min(100, last)) / 100) * HEIGHT,
    };
  });
  const line = coords.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');
  const area = `${line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`;
  const lastIndex = points.length - 1;
  const cursorIndex = Math.max(0, Math.min(currentPly, lastIndex));
  const cursor = coords[cursorIndex];

  const jumpToPoint = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onSelect(Math.round(ratio * lastIndex));
  };

  // The graph acts as a slider: arrow keys step through the game and Home/End
  // jump to the ends, the same as clicking a point on the graph.
  const onKeyDown = (event) => {
    let next = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(0, cursorIndex - 1);
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(lastIndex, cursorIndex + 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = lastIndex;
    if (next == null) return;
    event.preventDefault();
    // The page listens for arrow keys too; do not step twice.
    event.stopPropagation();
    onSelect(next);
  };

  return (
    <div className="review-graph-card">
      <div className="review-graph-head">
        <span className="review-graph-title">{label}</span>
        {value != null && <span className="review-graph-value">{value}</span>}
      </div>
      <div
        className="review-graph-body"
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={lastIndex}
        aria-valuenow={cursorIndex}
        aria-valuetext={valueText}
        onClick={jumpToPoint}
        onKeyDown={onKeyDown}
      >
        <svg
          className="review-graph"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill="#2c2c2e" />
          <path d={area} fill="#e8e8e8" opacity="0.9" />
          <line x1="0" y1={HEIGHT / 2} x2={WIDTH} y2={HEIGHT / 2} stroke="rgba(0,0,0,0.25)" strokeWidth="0.4" />
          <path d={line} fill="none" stroke="#ffffff" strokeWidth="0.7" />
        </svg>
        <div
          className="review-graph-cursor"
          style={{ left: `${(cursor.x / WIDTH) * 100}%`, top: `${(cursor.y / HEIGHT) * 100}%` }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

export default function GameReview() {
  const t = useT();
  const { gameCode } = useParams();
  const navigate = useNavigate();
  const { user } = useUser();
  const { settings } = useSettings();

  const [game, setGame] = useState(null);
  const [loadError, setLoadError] = useState('');

  const [currentPly, setCurrentPly] = useState(0);
  const [evalScores, setEvalScores] = useState(null);
  const [bestMoves, setBestMoves] = useState(null);
  const [engineProgress, setEngineProgress] = useState({ done: 0, total: 0 });
  const [engineError, setEngineError] = useState('');
  const [bookFlags, setBookFlags] = useState(null);
  const [coachComments, setCoachComments] = useState(null);
  const [coachState, setCoachState] = useState('loading'); // loading | ready | unavailable | connect | paywall
  const [reviewUsage, setReviewUsage] = useState(null);
  const [plan, setPlan] = useState(null);
  const [coachAttempt, setCoachAttempt] = useState(0);

  const moveListRef = useRef(null);
  const activeMoveRef = useRef(null);

  // ── Load the game record ─────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setGame(null);
    setLoadError('');
    setCurrentPly(0);
    setEvalScores(null);
    setBestMoves(null);
    setBookFlags(null);
    setEngineError('');
    setCoachComments(null);
    setCoachState('loading');
    setReviewUsage(null);

    api.getGameByCode(gameCode)
      .then((record) => {
        if (cancelled) return;
        if (!record || !Array.isArray(record.move_history)) {
          setLoadError(tNow('Game not found.'));
          return;
        }
        setGame(record);
      })
      .catch(() => {
        if (!cancelled) setLoadError(tNow('Could not load this game. It may have been removed.'));
      });

    return () => { cancelled = true; };
  }, [gameCode]);

  const positions = useMemo(() => {
    if (!game) return null;
    // A chess960 game's moves are only legal from its shuffled start.
    return buildReviewPositions(game.move_history, {
      variant: game.variant,
      startFen: game.start_fen,
    });
  }, [game]);

  const isChess960 = game?.variant === 'chess960';

  // Viewer identity, normalized: the account id (DB rows may store it with a
  // "user_" prefix on active games) plus the display name, lowercased.
  const viewerIdentity = useMemo(() => {
    if (!user) return null;
    const ids = new Set();
    if (user.id != null) {
      ids.add(String(user.id));
      ids.add(`user_${user.id}`);
    }
    if (user.username) ids.add(String(user.username).toLowerCase());
    if (user.name) ids.add(String(user.name).toLowerCase());
    return ids;
  }, [user]);

  const matchesViewer = useCallback((playerId, playerName) => {
    if (!viewerIdentity || viewerIdentity.size === 0) return false;
    const candidates = [playerId, playerName];
    return candidates.some((value) => {
      if (value == null || value === '') return false;
      const raw = String(value);
      const normalizedId = raw.replace(/^user_/, '');
      return viewerIdentity.has(raw) || viewerIdentity.has(normalizedId) ||
        viewerIdentity.has(raw.toLowerCase());
    });
  }, [viewerIdentity]);

  // Participation decides both the board orientation and the result wording:
  // only a recorded player should see "You won" / a flipped board. Anyone else
  // (including logged-in users) gets a neutral spectator view.
  const isParticipant = useMemo(() => {
    if (!game) return false;
    return matchesViewer(game.white_player_id, game.white_player_name) ||
      matchesViewer(game.black_player_id, game.black_player_name);
  }, [game, matchesViewer]);

  const orientation = useMemo(() => {
    if (!game || !isParticipant) return 'white';
    if (matchesViewer(game.black_player_id, game.black_player_name)) return 'black';
    return 'white';
  }, [game, isParticipant, matchesViewer]);

  // ── Stockfish analysis (progressive) ─────────────────────────────────────
  useEffect(() => {
    if (!positions || positions.fens.length < 2) return undefined;
    let cancelled = false;
    setEngineProgress({ done: 0, total: positions.fens.length });
    setEngineError('');

    analyzeGamePositions(positions.fens, {
      chess960: isChess960,
      onProgress: (done, total) => { if (!cancelled) setEngineProgress({ done, total }); },
    })
      .then(({ scores, bestMoves: engineBest }) => {
        if (cancelled) return;
        setEvalScores(scores);
        setBestMoves(engineBest);
      })
      .catch((error) => {
        if (cancelled) return;
        setEngineError(error?.message || 'Stockfish analysis is unavailable right now.');
      });

    return () => { cancelled = true; };
  }, [positions, isChess960]);

  // ── Opening-book moves (chess.com-style "Book move") ─────────────────────
  // Consulted separately from the engine so a book lookup failure only drops
  // the Book classification; engine classifications keep working as before.
  useEffect(() => {
    if (!positions || positions.ucis.length === 0) return undefined;
    let cancelled = false;
    setBookFlags(null);

    const pairs = positions.ucis.map((uci, i) => ({ fen: positions.fens[i], uci }));
    const batches = [];
    for (let i = 0; i < pairs.length; i += BOOK_BATCH_SIZE) {
      batches.push(pairs.slice(i, i + BOOK_BATCH_SIZE));
    }

    Promise.all(batches.map((moves) => api.checkBookMoves(moves)))
      .then((responses) => {
        if (cancelled) return;
        const flags = new Array(positions.ucis.length).fill(false);
        responses.forEach((response, batchIndex) => {
          (response?.results || []).forEach((result, offset) => {
            const index = batchIndex * BOOK_BATCH_SIZE + offset;
            if (index >= 0 && index < flags.length) flags[index] = Boolean(result?.book);
          });
        });
        setBookFlags(flags);
      })
      .catch(() => {
        if (!cancelled) setBookFlags(null);
      });

    return () => { cancelled = true; };
  }, [positions]);

  // ── LLM coach commentary ─────────────────────────────────────────────────
  useEffect(() => {
    if (!game) return undefined;
    let cancelled = false;
    setCoachState('loading');

    analyzeGame(null, game.result, game.game_code)
      .then((analysis) => {
        if (cancelled) return;
        if (analysis && analysis.format === 'move_review' && Array.isArray(analysis.moves)) {
          const byPly = new Map();
          analysis.moves.forEach((entry, index) => {
            const ply = Number.isFinite(entry.ply) ? entry.ply : index + 1;
            if (entry.review) byPly.set(ply, entry.review);
          });
          setCoachComments(byPly);
          setCoachState('ready');
          // A finished coach review uses today's free review. Re-read the
          // quota so the page shows the new count instead of a stale one.
          getReviewUsage()
            .then((usage) => { if (!cancelled && usage) setReviewUsage(usage); })
            .catch(() => {});
        } else {
          setCoachState('unavailable');
        }
      })
      .catch((error) => {
        if (cancelled) return;
        if (error?.status === 402 && error?.code === 'REVIEW_LIMIT_REACHED') {
          setCoachState('paywall');
        } else {
          setCoachState('connect');
        }
      });

    return () => { cancelled = true; };
  }, [game, coachAttempt]);

  // ── Daily quota and plan for the status card; purchases live on /subscription ──
  useEffect(() => {
    let cancelled = false;

    Promise.all([
      getReviewUsage().catch(() => null),
      getSubscription().catch(() => null),
    ]).then(([usage, subscription]) => {
      if (cancelled) return;
      if (usage) setReviewUsage(usage);
      if (subscription) setPlan(subscription);
    });

    return () => { cancelled = true; };
  }, []);

  // ── Derived review data ──────────────────────────────────────────────────
  const losses = useMemo(() => {
    if (!positions || !evalScores) return null;
    return positions.sans.map((_, i) => centipawnLossAt(evalScores, i));
  }, [positions, evalScores]);

  const classes = useMemo(() => {
    if (!positions) return null;
    return positions.sans.map((_, i) => {
      // A book move supersedes the engine classification, even before the
      // engine finishes analyzing.
      if (bookFlags?.[i]) return 'book';
      if (!losses) return null;
      const isBest = Boolean(bestMoves?.[i]?.bestMove && positions.ucis[i] === bestMoves[i].bestMove);
      return classifyMove(losses[i], isBest);
    });
  }, [positions, losses, bestMoves, bookFlags]);

  const whiteSummary = useMemo(() => {
    if (!losses) return null;
    const plies = positions.sans.map((_, i) => i).filter((i) => i % 2 === 0);
    return summarizeSide(losses, plies, bookFlags);
  }, [losses, positions, bookFlags]);

  const blackSummary = useMemo(() => {
    if (!losses) return null;
    const plies = positions.sans.map((_, i) => i).filter((i) => i % 2 === 1);
    return summarizeSide(losses, plies, bookFlags);
  }, [losses, positions, bookFlags]);

  const whiteEval = useMemo(() => {
    if (!positions || !evalScores) return null;
    const score = evalScores[currentPly];
    if (score == null) return null;
    return currentPly % 2 === 0 ? score : -score;
  }, [positions, evalScores, currentPly]);

  // White win chance after every position, for the evaluation graph.
  const evalSeries = useMemo(() => {
    if (!evalScores) return null;
    return evalScores.map((score, index) => {
      if (score == null) return null;
      return winPercentFromCp(index % 2 === 0 ? score : -score);
    });
  }, [evalScores]);

  const currentEvalText = useMemo(() => {
    const isGameOverNow = positions && currentPly === positions.fens.length - 1 && game?.result;
    if (isGameOverNow) {
      if (game.result === 'white') return '1-0';
      if (game.result === 'black') return '0-1';
      if (game.result === 'draw') return '½-½';
    }
    return formatEval(whiteEval);
  }, [positions, currentPly, game, whiteEval]);

  const moveRows = useMemo(() => {
    if (!positions) return [];
    const rows = [];
    for (let i = 0; i < positions.sans.length; i += 2) {
      rows.push({
        number: Math.floor(i / 2) + 1,
        white: { ply: i + 1, san: positions.sans[i], cls: classes?.[i] || null },
        black: positions.sans[i + 1]
          ? { ply: i + 2, san: positions.sans[i + 1], cls: classes?.[i + 1] || null }
          : null,
      });
    }
    return rows;
  }, [positions, classes]);

  const currentComment = useMemo(() => {
    if (!coachComments || currentPly === 0) return null;
    return coachComments.get(currentPly) || null;
  }, [coachComments, currentPly]);

  const currentEngineNote = useMemo(() => {
    if (!positions || !bestMoves || currentPly === 0 || currentPly > positions.sans.length) return null;
    const played = positions.ucis[currentPly - 1];
    const best = bestMoves[currentPly - 1];
    if (!best || !best.bestMove) return null;
    if (played === best.bestMove) return { text: 'Engine best move.', isBest: true };
    const evalText = losses && losses[currentPly - 1] != null && losses[currentPly - 1] > 50
      ? `Better was ${best.bestSan || best.bestMove}.`
      : `Engine preferred ${best.bestSan || best.bestMove}.`;
    return { text: evalText, isBest: false };
  }, [positions, bestMoves, currentPly, losses]);

  // The three costliest non-best moves, so a user can jump straight to what
  // matters instead of stepping through the whole game.
  const keyMoments = useMemo(() => {
    if (!positions || !classes) return [];
    const ranked = [];
    positions.sans.forEach((san, index) => {
      const cls = classes[index];
      if (cls !== 'inaccuracy' && cls !== 'mistake' && cls !== 'blunder') return;
      ranked.push({
        ply: index + 1,
        moveNumber: Math.floor(index / 2) + 1,
        side: index % 2 === 0 ? 'white' : 'black',
        san,
        cls,
        loss: losses?.[index] ?? 0,
      });
    });
    return ranked.sort((a, b) => b.loss - a.loss).slice(0, 3);
  }, [positions, classes, losses]);

  const moveLabel = useCallback((moment) => (
    `${moment.moveNumber}${moment.side === 'white' ? '.' : '…'} ${moment.san}`
  ), []);

  // The spoken name for a move button: move number, SAN, and the rating in
  // words. The visual rating glyph is CSS-only, so it never reaches a reader.
  const moveSpokenName = (number, san, cls) => (
    cls
      ? t('Move {number}, {move}, {classification}', {
        number,
        move: san,
        classification: t(MOVE_CLASSES[cls].label),
      })
      : t('Move {number}, {move}', { number, move: san })
  );

  // ── Navigation ────────────────────────────────────────────────────────────
  const totalPlies = positions ? positions.sans.length : 0;
  // Read live from the key handler so it never goes stale between a moves
  // render and the effect that re-subscribes it: a key pressed in that
  // window used to be clamped against the pre-load total and silently dropped.
  const totalPliesRef = useRef(0);
  totalPliesRef.current = totalPlies;
  const goToPly = useCallback((ply) => {
    setCurrentPly(Math.max(0, Math.min(ply, totalPlies)));
  }, [totalPlies]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const total = totalPliesRef.current;
      if (event.key === 'ArrowLeft') { event.preventDefault(); setCurrentPly((p) => Math.max(0, p - 1)); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); setCurrentPly((p) => Math.min(total, p + 1)); }
      else if (event.key === 'Home') { event.preventDefault(); setCurrentPly(0); }
      else if (event.key === 'End') { event.preventDefault(); setCurrentPly(total); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Scroll only the move list itself. scrollIntoView also scrolls every
  // scrollable ancestor (including the window), which dragged the page down to
  // the move list whenever the position changed.
  useEffect(() => {
    const list = moveListRef.current;
    const active = activeMoveRef.current;
    if (!list || !active) return;
    const listRect = list.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const activeTop = activeRect.top - listRect.top + list.scrollTop;
    const activeBottom = activeTop + activeRect.height;
    if (activeTop < list.scrollTop) {
      list.scrollTop = activeTop;
    } else if (activeBottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = activeBottom - list.clientHeight;
    }
  }, [currentPly]);

  const lastMoveSquares = useMemo(() => {
    if (!positions || currentPly === 0) return {};
    const uci = positions.ucis[currentPly - 1];
    if (!uci) return {};
    const styles = {};
    styles[uci.slice(0, 2)] = { boxShadow: 'inset 0 0 0 4px rgba(255, 213, 79, 0.55)' };
    styles[uci.slice(2, 4)] = { boxShadow: 'inset 0 0 0 4px rgba(255, 213, 79, 0.75)' };
    return styles;
  }, [positions, currentPly]);

  // ── Render ────────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <div className="game-review-page">
        <div className="game-review-container">
          <button type="button" className="review-back-link" onClick={() => navigate('/history')}>
            {t("← Back to Game History")}</button>
          <div className="review-error">{t(loadError)}</div>
        </div>
      </div>
    );
  }

  if (!game || !positions) {
    return (
      <div className="game-review-page">
        <div className="game-review-container">
          <h1 className="review-heading">{t("Game Review")}</h1>
          <div className="review-loading"><div className="spinner" /> {' '}{t("Loading game…")}</div>
        </div>
      </div>
    );
  }

  const winPercent = whiteEval == null ? 50 : winPercentFromCp(whiteEval);
  const engineDone = evalScores != null || positions.fens.length < 2;
  const engineActive = !engineDone && !engineError;
  const showFinalPosition = game.result && currentPly === positions.fens.length - 1;
  const engineTotal = engineProgress.total || positions.sans.length;
  const enginePercent = engineTotal
    ? Math.min(100, Math.round((engineProgress.done / engineTotal) * 100))
    : 0;
  const coachBadge = {
    loading: t('Coach is writing comments'),
    ready: t('Coach comments ready'),
    connect: t('Coach offline'),
    unavailable: t('Coach unavailable'),
    paywall: t('Coach locked'),
  }[coachState] || t('Coach status');
  const offer = plan?.offer;
  const offerPrice = offer?.price != null
    ? `${offer.currency || 'SGD'} ${Number(offer.price).toFixed(2)}`
    : null;
  const freeLimit = reviewUsage?.limit ?? 1;
  const freeUsed = reviewUsage?.used ?? 0;
  const isPremium = Boolean(reviewUsage?.unlimited || plan?.subscription?.active);
  const quotaPercent = isPremium
    ? 100
    : Math.min(100, Math.round((freeUsed / Math.max(1, freeLimit)) * 100));

  const playerName = (side) => t(
    side === 'white'
      ? (game.white_player_name || 'White')
      : (game.black_player_name || 'Black')
  );

  const playerBar = (side, summary) => (
    <div className={`review-player-bar review-player-${side}`}>
      <span className={`review-player-avatar review-player-avatar-${side}`} aria-hidden="true">
        {side === 'white' ? '♔' : '♚'}
      </span>
      <span className="review-player-name">{playerName(side)}</span>
      {summary && summary.accuracy != null && (
        <span className="review-player-accuracy" title={t('Accuracy')}>
          <strong>{summary.accuracy.toFixed(1)}%</strong>
          <small>{t('Accuracy')}</small>
        </span>
      )}
    </div>
  );

  const reportRow = (side, summary) => (
    <div className="review-report-row">
      <span className="review-report-side">
        <span className={`review-report-piece review-report-piece-${side}`} aria-hidden="true">
          {side === 'white' ? '♔' : '♚'}
        </span>
        {t(side === 'white' ? 'White' : 'Black')}
      </span>
      <span className="review-report-accuracy">
        {summary && summary.accuracy != null ? `${summary.accuracy.toFixed(1)}%` : '—'}
      </span>
      <span className="review-report-counts">
        {summary && summary.counts
          ? Object.entries(summary.counts)
            .filter(([, count]) => count > 0)
            .map(([key, count]) => (
              <span key={key} className="review-report-count">
                <span className="review-count-dot" style={{ background: MOVE_CLASSES[key].color }} aria-hidden="true" />
                {count} {t(MOVE_CLASSES[key].label).toLowerCase()}
              </span>
            ))
          : null}
      </span>
    </div>
  );

  const summaryFor = (side) => (side === 'white' ? whiteSummary : blackSummary);
  const topSide = orientation === 'white' ? 'black' : 'white';
  const bottomSide = orientation === 'white' ? 'white' : 'black';

  return (
    <div className="game-review-page">
      <div className="game-review-container">
        <button type="button" className="review-back-link" onClick={() => navigate('/history')}>
          {t("← Back to Game History")}</button>

        <div className="review-header">
          <div>
            <h1 className="review-heading">{t("Game Review")}</h1>
            <p className="review-subtitle">
              {t(game.white_player_name || 'White')} {t('vs')} {t(game.black_player_name || 'Black')} · {resultText(game.result, orientation, t, isParticipant)}
            </p>
          </div>
          <div className="review-meta">
            <span className="review-chip">{game.game_mode || 'friendly'}</span>
            <span className="review-chip">{game.game_code}</span>
            <span className="review-chip">{formatDate(game.created_at)}</span>
          </div>
        </div>

        <div className={`review-status ${engineError ? 'review-status-error' : ''}`} aria-live="polite">
          <div className="review-status-head">
            <span
              className={`review-status-dot ${engineError ? 'is-error' : engineActive ? 'is-running' : 'is-done'}`}
              aria-hidden="true"
            />
            <p className="review-status-text">
              {engineError
                ? t('Stockfish could not finish. Some move ratings may be missing.')
                : engineActive
                  ? t('Stockfish is checking each position. {done} of {total} done.', { done: engineProgress.done, total: engineTotal })
                  : t('Stockfish checked every position. Move ratings and accuracy are ready.')}
            </p>
            <span className="review-coach-badge-wrap">
              <span className={`review-coach-badge review-coach-${coachState}`}>
                {coachBadge}
              </span>
            </span>
          </div>
          {engineActive && (
            <div
              className="review-progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={engineTotal}
              aria-valuenow={engineProgress.done}
            >
              <div className="review-progress-fill" style={{ width: `${enginePercent}%` }} />
            </div>
          )}
          {engineError && <p className="review-status-note">{t(engineError)}</p>}
          <p className="review-status-note">
            {t('Stockfish rates every move. The AI coach explains the key ones.')}
          </p>
        </div>

        <div className="review-layout">
          <div className="review-board-column">
            {playerBar(topSide, summaryFor(topSide))}

            <div className="review-board-wrap">
              <div className={`review-eval-bar ${orientation === 'black' ? 'review-eval-bar-flipped' : ''}`}>
                <div className="review-eval-white" style={{ height: `${showFinalPosition && game.result !== 'white' ? (game.result === 'draw' ? 50 : 0) : winPercent}%` }} />
                <span className="review-eval-text">{currentEvalText}</span>
              </div>
              <div className="review-board">
                <ChessBoard
                  position={positions.fens[currentPly]}
                  boardOrientation={orientation}
                  canDragPiece={() => false}
                  customSquareStyles={lastMoveSquares}
                  enableDrawing={settings.enableDrawing}
                />
              </div>
            </div>

            {playerBar(bottomSide, summaryFor(bottomSide))}

            {evalSeries ? (
              <EvaluationGraph
                points={evalSeries}
                currentPly={currentPly}
                label={t('Eval')}
                value={currentEvalText}
                valueText={currentPly === 0
                  ? t('Start')
                  : t('Move {number}{suffix}', { number: Math.ceil(currentPly / 2), suffix: currentPly % 2 === 1 ? '' : '…' })}
                ariaLabel={t('Evaluation graph')}
                onSelect={goToPly}
              />
            ) : (
              <div className="review-graph-card review-graph-card-loading">
                <div className="review-graph-head">
                  <span className="review-graph-title">{t('Eval')}</span>
                </div>
                <div className="review-graph-loading">
                  {engineError ? t('Evaluation graph unavailable.') : t('Building the evaluation graph…')}
                </div>
              </div>
            )}

            <div className="review-controls">
              <button type="button" className="review-control-btn" onClick={() => goToPly(0)} aria-label={t("First move")} disabled={currentPly === 0}>⏮</button>
              <button type="button" className="review-control-btn" onClick={() => goToPly(currentPly - 1)} aria-label={t("Previous move")} disabled={currentPly === 0}>◀</button>
              <span className="review-ply-indicator">{currentPly === 0 ? t('Start') : t('Move {number}{suffix}', { number: Math.ceil(currentPly / 2), suffix: currentPly % 2 === 1 ? '' : '…' })}</span>
              <button type="button" className="review-control-btn" onClick={() => goToPly(currentPly + 1)} aria-label={t("Next move")} disabled={currentPly >= totalPlies}>▶</button>
              <button type="button" className="review-control-btn" onClick={() => goToPly(totalPlies)} aria-label={t("Last move")} disabled={currentPly >= totalPlies}>⏭</button>
            </div>
          </div>

          <div className="review-panel">
            <div className="review-report">
              <div className="review-report-head">
                <h2 className="review-report-title">{t('Game report')}</h2>
                <span className="review-report-sub">{t('Accuracy')}</span>
              </div>
              <div className="review-report-rows">
                {reportRow('white', whiteSummary)}
                {reportRow('black', blackSummary)}
              </div>
              <p className="review-summary-note">
                {t('Accuracy and move ratings come from Stockfish.')}
              </p>
            </div>

            {keyMoments.length > 0 && (
              <div className="review-key-moments">
                <h3 className="review-comment-title">{t('Key moments')}</h3>
                <p className="review-key-hint">{t('Jump to the moves that changed the game.')}</p>
                <div className="review-key-list">
                  {keyMoments.map((moment) => (
                    <button
                      key={moment.ply}
                      type="button"
                      className="review-key-item"
                      onClick={() => goToPly(moment.ply)}
                    >
                      <span
                        className="review-key-dot"
                        style={{ background: MOVE_CLASSES[moment.cls].color }}
                        aria-hidden="true"
                      />
                      <span className="review-key-move">{moveLabel(moment)}</span>
                      <span className="review-key-label">{t(MOVE_CLASSES[moment.cls].label)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="review-comment-box">
              <h3 className="review-comment-title">{t("Coach commentary")}</h3>
              {currentPly === 0 ? (
                <p className="review-comment-hint">{t("Step through the moves to see Stockfish notes and coach comments.")}</p>
              ) : (
                <>
                  {currentEngineNote && (
                    <p className={`review-engine-note ${currentEngineNote.isBest ? 'review-engine-note-best' : ''}`}>
                      <span className="review-engine-tag">{t("Stockfish")}</span> {currentEngineNote.text}
                    </p>
                  )}
                  {coachState === 'loading' && (
                    <div className="review-comment-skeleton" aria-label={t('Coach is reviewing this game…')}>
                      <span className="review-skeleton-line" />
                      <span className="review-skeleton-line review-skeleton-short" />
                      <p className="review-comment-hint">{t("Coach is reviewing this game…")}</p>
                    </div>
                  )}
                  {coachState === 'connect' && (
                    <p className="review-comment-hint">
                      {t("The AI coach is not connected.")}{' '}<a href={getCoachConnectionUrl()}>{t("Connect your coach")}</a> {' '}{t("to get move-by-move comments.")}</p>
                  )}
                  {coachState === 'unavailable' && (
                    <div className="review-comment-retry">
                      <p className="review-comment-hint">{t("Coach comments are unavailable right now.")}</p>
                      <button
                        type="button"
                        className="review-retry-button"
                        onClick={() => setCoachAttempt((value) => value + 1)}
                      >
                        {t('Try again')}
                      </button>
                    </div>
                  )}
                  {coachState === 'paywall' && (
                    <div className="review-paywall" role="region" aria-label={t('Upgrade to Premium')}>
                      <h4 className="review-paywall-title">{t("You've used today's free review")}</h4>
                      <p className="review-paywall-copy">
                        {t('Your move ratings are complete. Premium adds coach comments on every move, unlimited reviews, and the premium bots.')}
                      </p>
                      <ul className="review-paywall-benefits">
                        <li>{t('Unlimited game reviews')}</li>
                        <li>{t('Move-by-move coach comments')}</li>
                        <li>{t('Access to premium bots Rex and Nadia')}</li>
                      </ul>
                      <Link className="review-paywall-button" to="/subscription">
                        {offerPrice
                          ? t('Unlock Premium — {price}/month', { price: offerPrice })
                          : t('See Premium plans')}
                      </Link>
                      {reviewUsage && reviewUsage.resetsAt && (
                        <p className="review-paywall-reset">
                          {t("Free reviews reset at {time}.", { time: new Date(reviewUsage.resetsAt).toLocaleString() })}
                        </p>
                      )}
                    </div>
                  )}
                  {currentComment && (
                    <p key={currentPly} className="review-comment-text review-fade">{currentComment}</p>
                  )}
                </>
              )}
            </div>

            <div className="review-moves" ref={moveListRef}>
              {moveRows.map((row) => (
                <div key={row.number} className="review-move-row">
                  <span className="review-move-number">{row.number}.</span>
                  <button
                    type="button"
                    ref={row.white.ply === currentPly ? activeMoveRef : undefined}
                    className={`review-move ${row.white.cls ? `review-move-${row.white.cls}` : ''} ${row.white.ply === currentPly ? 'review-move-active' : ''}`}
                    data-symbol={row.white.cls ? MOVE_CLASSES[row.white.cls].symbol : undefined}
                    style={row.white.cls ? { '--move-color': MOVE_CLASSES[row.white.cls].color } : undefined}
                    title={row.white.cls ? t(MOVE_CLASSES[row.white.cls].label) : undefined}
                    aria-label={moveSpokenName(row.number, row.white.san, row.white.cls)}
                    onClick={() => goToPly(row.white.ply)}
                  >
                    <span className="review-move-san">{row.white.san}</span>
                  </button>
                  {row.black ? (
                    <button
                      type="button"
                      ref={row.black.ply === currentPly ? activeMoveRef : undefined}
                      className={`review-move ${row.black.cls ? `review-move-${row.black.cls}` : ''} ${row.black.ply === currentPly ? 'review-move-active' : ''}`}
                      data-symbol={row.black.cls ? MOVE_CLASSES[row.black.cls].symbol : undefined}
                      style={row.black.cls ? { '--move-color': MOVE_CLASSES[row.black.cls].color } : undefined}
                      title={row.black.cls ? t(MOVE_CLASSES[row.black.cls].label) : undefined}
                      aria-label={moveSpokenName(row.number, row.black.san, row.black.cls)}
                      onClick={() => goToPly(row.black.ply)}
                    >
                      <span className="review-move-san">{row.black.san}</span>
                    </button>
                  ) : <span className="review-move review-move-empty" />}
                </div>
              ))}
              {moveRows.length === 0 && <p className="review-comment-hint">{t("This game has no recorded moves.")}</p>}
            </div>

            {classes && engineDone && (
              <div className="review-legend">
                {Object.entries(MOVE_CLASSES).map(([key, cls]) => (
                  <span key={key} className="review-legend-item">
                    <span className="review-legend-icon" style={{ background: cls.color }}>
                      {cls.symbol}
                    </span>{' '}
                    {t(cls.label)}
                  </span>
                ))}
              </div>
            )}

            <div className={`review-plan ${isPremium ? 'review-plan-pro' : ''}`}>
              <div className="review-plan-head">
                <span className="review-plan-name">
                  {isPremium ? t('Premium plan') : t('Free plan')}
                </span>
                <Link className="review-plan-link" to="/subscription">
                  {isPremium ? t('Manage subscription') : t('See Premium →')}
                </Link>
              </div>
              {isPremium ? (
                <p className="review-plan-copy review-plan-copy-pro">
                  {t('Unlimited game reviews are active.')}
                </p>
              ) : (
                <>
                  <p className="review-plan-copy">
                    {t('{used} of {limit} free review used today', {
                      used: freeUsed,
                      limit: freeLimit,
                    })}
                  </p>
                  <div className="review-plan-meter" aria-hidden="true">
                    <div className="review-plan-meter-fill" style={{ width: `${quotaPercent}%` }} />
                  </div>
                  {reviewUsage?.resetsAt && (
                    <p className="review-plan-reset">
                      {t('Resets at {time}.', { time: new Date(reviewUsage.resetsAt).toLocaleString() })}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
