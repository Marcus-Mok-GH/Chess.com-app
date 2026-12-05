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
  }, [game]);

  // ── Daily quota for the usage line; purchases live on /subscription ─────
  useEffect(() => {
    let cancelled = false;

    getReviewUsage()
      .then((usage) => {
        if (!cancelled) setReviewUsage(usage);
      })
      .catch(() => {
        if (!cancelled) setReviewUsage(null);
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

  const accuracyCard = (summary, label, side) => (
    <div className={`review-accuracy-card ${side === 'black' ? 'review-accuracy-black' : ''}`}>
      <span className="review-accuracy-label">{label}</span>
      <span className="review-accuracy-value">
        {summary && summary.accuracy != null ? `${summary.accuracy.toFixed(1)}%` : '—'}
      </span>
      {summary && summary.counts ? (
        <span className="review-accuracy-counts">
          {Object.entries(summary.counts)
            .filter(([, count]) => count > 0)
            .map(([key, count]) => (
              <span key={key} className="review-count-pill" style={{ background: MOVE_CLASSES[key].color }}>
                {count} {t(MOVE_CLASSES[key].label).toLowerCase()}
              </span>
            ))}
        </span>
      ) : null}
    </div>
  );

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

        {engineError && <div className="review-banner review-banner-error">{t("Stockfish analysis is unavailable:")}{' '}{t(engineError)}</div>}
        {engineActive && (
          <div className="review-banner review-banner-progress">
            <div className="review-progress-track">
              <div
                className="review-progress-fill"
                style={{ width: `${engineProgress.total ? Math.round((engineProgress.done / engineProgress.total) * 100) : 0}%` }}
              />
            </div>
            {t("Analyzing with Stockfish…")}{' '}{engineProgress.done}/{engineProgress.total} positions
          </div>
        )}

        <div className="review-layout">
          <div className="review-board-column">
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

            <div className="review-controls">
              <button type="button" className="review-control-btn" onClick={() => goToPly(0)} aria-label={t("First move")} disabled={currentPly === 0}>⏮</button>
              <button type="button" className="review-control-btn" onClick={() => goToPly(currentPly - 1)} aria-label={t("Previous move")} disabled={currentPly === 0}>◀</button>
              <span className="review-ply-indicator">{currentPly === 0 ? t('Start') : t('Move {number}{suffix}', { number: Math.ceil(currentPly / 2), suffix: currentPly % 2 === 1 ? '' : '…' })}</span>
              <button type="button" className="review-control-btn" onClick={() => goToPly(currentPly + 1)} aria-label={t("Next move")} disabled={currentPly >= totalPlies}>▶</button>
              <button type="button" className="review-control-btn" onClick={() => goToPly(totalPlies)} aria-label={t("Last move")} disabled={currentPly >= totalPlies}>⏭</button>
            </div>
          </div>

          <div className="review-panel">
            <div className="review-summary">
              {accuracyCard(whiteSummary, t(game.white_player_name || 'White'), 'white')}
              {accuracyCard(blackSummary, t(game.black_player_name || 'Black'), 'black')}
            </div>
            {reviewUsage && !reviewUsage.unlimited && reviewUsage.limit != null && (
              <p className="review-usage-line">
                {t("Free review {used} of {limit} used today", {
                  used: reviewUsage.used ?? 0,
                  limit: reviewUsage.limit,
                })}
              </p>
            )}
            {reviewUsage && reviewUsage.unlimited && (
              <p className="review-usage-line review-usage-line-pro">{t("Unlimited reviews — subscribed")}</p>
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
                  {coachState === 'loading' && <p className="review-comment-hint">{t("Coach is reviewing this game…")}</p>}
                  {coachState === 'connect' && (
                    <p className="review-comment-hint">
                      {t("The AI coach is not connected.")}{' '}<a href={getCoachConnectionUrl()}>{t("Connect your coach")}</a> {' '}{t("to get move-by-move comments.")}</p>
                  )}
                  {coachState === 'unavailable' && <p className="review-comment-hint">{t("Coach comments are unavailable right now.")}</p>}
                  {coachState === 'paywall' && (
                    <div className="review-paywall">
                      <h4 className="review-paywall-title">{t("You've used today's free review")}</h4>
                      <p className="review-paywall-copy">
                        {t("Free accounts get 1 game review per day.")}
                      </p>
                      <Link className="review-paywall-button" to="/subscription">
                        {t("Manage subscription")}
                      </Link>
                      {reviewUsage && reviewUsage.resetsAt && (
                        <p className="review-paywall-reset">
                          {t("Free reviews reset at {time}.", { time: new Date(reviewUsage.resetsAt).toLocaleString() })}
                        </p>
                      )}
                    </div>
                  )}
                  {currentComment && <p className="review-comment-text">{currentComment}</p>}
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
                    className={`review-move ${row.white.ply === currentPly ? 'review-move-active' : ''}`}
                    onClick={() => goToPly(row.white.ply)}
                  >
                    {row.white.san}
                    {row.white.cls && <span className="review-move-dot" style={{ background: MOVE_CLASSES[row.white.cls].color }} title={t(MOVE_CLASSES[row.white.cls].label)} />}
                  </button>
                  {row.black ? (
                    <button
                      type="button"
                      ref={row.black.ply === currentPly ? activeMoveRef : undefined}
                      className={`review-move ${row.black.ply === currentPly ? 'review-move-active' : ''}`}
                      onClick={() => goToPly(row.black.ply)}
                    >
                      {row.black.san}
                      {row.black.cls && <span className="review-move-dot" style={{ background: MOVE_CLASSES[row.black.cls].color }} title={t(MOVE_CLASSES[row.black.cls].label)} />}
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
                    <span className="review-move-dot" style={{ background: cls.color }} /> {t(cls.label)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
