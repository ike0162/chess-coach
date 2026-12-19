import { ChessBoardView, parseFenBoard } from "/static/board.js?v=4";
import { browserEngine } from "/static/browser_engine.js?v=2";
import { PIECE_SVGS } from "/static/pieces.js?v=3";
import {
  rotateFen180,
  setFenSquare,
  setFenTurn,
  validatePlayableFen,
} from "/static/fen_scanner.js?v=1";
import {
  BOT_TIERS,
  CLS_META,
  CLS_ORDER,
  COACH_AVATAR_SVG,
  ChesscomSession,
  PHASE_ICONS,
  SAMPLE_GAMES,
  bindSharedModals,
  computeMaterialFromFen,
  formatEvalText,
  formatMoveLabel,
  formatMoveLabelHtml,
  formatPlatformLabel,
  getClassificationCounts,
  getKeyMoments,
  getPhaseStats,
  getRatingEstimates,
  getSavedChessProfile,
  getUserSettings,
  matchesSavedUser,
  renderChesscomEvalChart,
  renderClsBadgeHtml,
  renderRichCoachHtml,
  toFigurineHtml,
} from "/static/chesscom_core.js?v=13";

export function computeEvalBarState({ winProbWhite = 50, evalCp = 0, mate = null, flipped = false } = {}) {
  const wp = Number.isFinite(winProbWhite) ? Math.max(0, Math.min(100, winProbWhite)) : 50;
  const isMate = mate !== null && mate !== undefined;
  let whiteAhead;
  if (isMate) {
    whiteAhead = mate > 0 ? true : mate < 0 ? false : (evalCp ?? wp - 50) >= 0;
  } else if (evalCp !== null && evalCp !== undefined) {
    whiteAhead = evalCp >= 0;
  } else {
    whiteAhead = wp >= 50;
  }

  const blackHeightPct = isMate ? (whiteAhead ? 0 : 100) : Math.max(4, Math.min(96, 100 - wp));
  const scoreText = formatEvalText(evalCp, mate);
  const labelPosition = whiteAhead ? (flipped ? "top" : "bottom") : flipped ? "bottom" : "top";
  const labelTone = whiteAhead ? "on-white" : "on-black";
  const isCompact = scoreText.length >= 5;

  let tooltip;
  if (mate === 0) {
    tooltip = whiteAhead ? "Checkmate — White wins (1-0)" : "Checkmate — Black wins (0-1)";
  } else if (isMate) {
    tooltip = `${whiteAhead ? "White" : "Black"} has Mate in ${Math.abs(mate)} (${scoreText})`;
  } else if (Math.abs(evalCp ?? 0) < 25) {
    tooltip = `Equal position (${scoreText})`;
  } else {
    tooltip = `${whiteAhead ? "White" : "Black"} is ahead (${scoreText})`;
  }

  return {
    flipped: Boolean(flipped),
    blackHeightPct,
    scoreText,
    labelPosition,
    labelTone,
    isCompact,
    tooltip,
  };
}

export {
  BOT_TIERS,
  CLS_META,
  CLS_ORDER,
  COACH_AVATAR_SVG,
  PHASE_ICONS,
  SAMPLE_GAMES,
  formatEvalText,
  formatMoveLabel,
  formatMoveLabelHtml,
  getClassificationCounts,
  getKeyMoments,
  renderChesscomEvalChart,
  renderClsBadgeHtml,
  renderRichCoachHtml,
  toFigurineHtml,
};

export function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function hasUserAiKey() {
  return Boolean((getUserSettings().openrouter_api_key || "").trim());
}

export class ReviewController {
  constructor({
    onRender,
    onStartReview,
    onJumpMoment,
    onAskTriggered,
  } = {}) {
    this.onRender = onRender || (() => {});
    this.onStartReview = onStartReview || (() => {});
    this.onJumpMoment = onJumpMoment || (() => {});
    this.onAskTriggered = onAskTriggered || (() => {});

    const params = new URLSearchParams(window.location.search);
    this._initialViewParam = params.get("view");
    this._initialLoadPending = true;

    this.viewPhase = "empty"; // "empty" | "summary" | "review" | "position"
    this.explainingActive = false;
    this.practiceSetupOpen = false;
    this.editBoardActive = false;
    this.editBrush = "P";
    this.selectedPracticeTier = BOT_TIERS[3]; // Club (1000)
    this.selectedPracticeSide = "white";
    this.activeFilterCls = "ALL";
    this.sandboxExplainState = null; // null | { loading, titleHtml, bodyHtml }
    this.lastSpeechKey = "";
    this.latestLinesKind = "lines";
    this.latestLinesPayload = null;
    this.latestExplainLoading = false;
    this.latestExplainError = null;

    this.els = this._querySharedElements();

    this.session = new ChesscomSession({
      onProgress: (p) => this._handleProgress(p),
      onUpdate: (kind, payload) => this._handleUpdate(kind, payload),
    });

    this.boardView = new ChessBoardView(this.els.boardContainer, {
      onSquareMove: (uci) => this.session.handleBoardMove(uci),
      onAnnotationsChange: (hasAny) => {
        this.els.btnClearDraw?.classList.toggle("hidden", !hasAny);
        if (this.viewPhase === "position") {
          this.onRender("annotations", this);
        }
      },
      onSquareEdit: (sq) => this.handleSquareEdit(sq),
    });

    this.modals = bindSharedModals(this.session, {
      onProfileChange: () => this.onRender("profile", this),
    });

    this._bindCommonEvents();
    this.renderAiKeyState();
  }

  _querySharedElements() {
    return {
      statusLine: document.getElementById("status-line"),
      openSettingsBtn: document.getElementById("open-settings-btn"),
      progressBanner: document.getElementById("progress-banner"),
      progressStage: document.getElementById("progress-stage"),
      progressCount: document.getElementById("progress-count"),
      progressFill: document.getElementById("progress-fill"),
      boardContainer: document.getElementById("chessboard"),
      topAvatar: document.getElementById("top-avatar"),
      topName: document.getElementById("top-player-name"),
      topYouPill: document.getElementById("top-you-pill"),
      topElo: document.getElementById("top-player-elo"),
      topCaptured: document.getElementById("top-captured"),
      topAdv: document.getElementById("top-adv"),
      topAcc: document.getElementById("top-player-acc"),
      bottomAvatar: document.getElementById("bottom-avatar"),
      bottomName: document.getElementById("bottom-player-name"),
      bottomYouPill: document.getElementById("bottom-you-pill"),
      bottomElo: document.getElementById("bottom-player-elo"),
      bottomCaptured: document.getElementById("bottom-captured"),
      bottomAdv: document.getElementById("bottom-adv"),
      bottomAcc: document.getElementById("bottom-player-acc"),
      evalBarWrap:
        document.getElementById("eval-bar-wrap") ||
        document.getElementById("eval-bar-black")?.parentElement ||
        null,
      evalBarBlack: document.getElementById("eval-bar-black"),
      evalScoreLabel: document.getElementById("eval-score-label"),
      btnDrawMode: document.getElementById("btn-draw-mode"),
      btnClearDraw: document.getElementById("btn-clear-draw"),
      turnPill: document.getElementById("turn-pill"),
    };
  }

  _bindCommonEvents() {
    document.addEventListener("click", (e) => {
      const trigger = e.target.closest("[data-open-settings]");
      if (trigger) {
        e.preventDefault();
        this.modals.openSettingsModal();
      }
    });
  }

  async init() {
    await this.session.initFromUrlOrSession();
    this._initialLoadPending = false;
  }

  _handleProgress({ active, stage, progress, total, pct, error }) {
    if (error) {
      this.els.progressBanner?.classList.add("hidden");
      alert(error);
      return;
    }
    if (!this.els.progressBanner) return;
    if (active) {
      this.els.progressBanner.classList.remove("hidden");
      if (this.els.progressStage) this.els.progressStage.textContent = stage || "Analyzing...";
      if (this.els.progressCount) {
        this.els.progressCount.textContent = total ? `${progress} / ${total}` : "";
      }
      if (this.els.progressFill) this.els.progressFill.style.width = `${pct || 10}%`;
    } else {
      if (this.els.progressFill) this.els.progressFill.style.width = "100%";
      setTimeout(() => this.els.progressBanner?.classList.add("hidden"), 240);
    }
  }

  _handleUpdate(kind, payload) {
    if (kind === "health") {
      this.renderAiKeyState();
      this.onRender("health", this);
      return;
    }
    if (kind === "empty") {
      this.viewPhase = "empty";
      this.explainingActive = false;
      this.editBoardActive = false;
      this.boardView.setEditMode(false);
      this.renderAiKeyState();
      this.renderBoardAndPlayers();
      this.onRender("empty", this);
      return;
    }
    if (kind === "position") {
      this.viewPhase = "position";
      this.explainingActive = false;
      this.practiceSetupOpen = false;
      this.sandboxExplainState = null;
      this.renderAiKeyState();
      this.syncUrlState();
      this.renderBoardAndPlayers();
      this.onRender("position", this);
      return;
    }
    if (kind === "review") {
      this.explainingActive = false;
      this.practiceSetupOpen = false;
      this.editBoardActive = false;
      this.boardView.setEditMode(false);
      this.activeFilterCls = "ALL";
      this.sandboxExplainState = null;
      this.latestExplainLoading = false;
      this.latestExplainError = null;
      const shouldKeepReview = this._initialLoadPending && this._initialViewParam === "review";
      this._initialLoadPending = false;
      this.viewPhase = shouldKeepReview ? "review" : "summary";
      this.renderAiKeyState();
      this.syncUrlState();
      this.renderBoardAndPlayers();
      this.onRender("review", this);
      return;
    }
    if (kind === "review_refined") {
      this.renderStatusLine();
      this.renderBoardAndPlayers();
      this.onRender("review_refined", this);
      return;
    }
    if (kind === "summary" || kind === "summary_loading" || kind === "summary_error") {
      this.onRender(kind, this);
      return;
    }
    if (kind === "ply" || kind === "variation" || kind === "sandbox" || kind === "retry" || kind === "practice") {
      if (kind === "ply") {
        this.explainingActive = false;
        this.sandboxExplainState = null;
        this.latestExplainLoading = false;
        this.latestExplainError = null;
      }
      if (kind === "variation" && !this.session.variation) {
        this.explainingActive = false;
      }
      if (kind === "ply" || kind === "variation" || kind === "retry") {
        this.practiceSetupOpen = false;
      }
      if ((kind === "sandbox" || kind === "practice") && this.editBoardActive) {
        this.editBoardActive = false;
        this.boardView.setEditMode(false);
      }
      this.syncUrlState();
      this.renderBoardAndPlayers();
      this.onRender(kind, this, payload);
      return;
    }
    if (kind === "explanation" || kind === "explanation_loading" || kind === "explanation_error") {
      this.latestExplainLoading = kind === "explanation_loading";
      this.latestExplainError = kind === "explanation_error" ? payload : null;
      this.onRender(kind, this, payload);
      return;
    }
    if (kind === "lines" || kind === "lines_loading" || kind === "lines_error") {
      this.latestLinesKind = kind;
      this.latestLinesPayload = payload;
      if (this.viewPhase === "position" && kind === "lines") {
        this.renderBoardAndPlayers();
      }
      this.onRender(kind, this, payload);
      return;
    }
    if (kind === "retry_illegal") {
      this.onRender("retry_illegal", this, payload);
      return;
    }
    if (kind === "practice_gameover") {
      this.onRender("practice_gameover", this, payload);
    }
  }

  syncUrlState() {
    if (!this.session.review) return;
    const url = new URL(window.location.href);
    url.searchParams.set("game", this.session.review.game_hash);
    url.searchParams.set("ply", String(this.session.ply));
    url.searchParams.set("view", this.viewPhase === "summary" ? "summary" : "review");
    window.history.replaceState({}, "", url.toString());
  }

  renderStatusLine() {
    if (!this.els.statusLine) return;
    const us = getUserSettings();
    const engineLabel = `Stockfish (${browserEngine.resolveWorkerCount(us.wasm_workers)}w)`;
    const timing = this.session.lastAnalysisTiming;
    const timingText = timing
      ? timing.cached
        ? " · cached"
        : timing.refining
          ? ` · ${timing.interactiveSeconds}s (refining...)`
          : ` · ${timing.seconds}s`
      : "";
    const aiLabel = hasUserAiKey()
      ? `AI: ${us.openrouter_model || "openrouter/free"}`
      : "Stockfish Coach";
    this.els.statusLine.textContent = `${engineLabel}${timingText} · ${aiLabel}`;
  }

  renderAiKeyState() {
    const hasKey = hasUserAiKey();
    this.renderStatusLine();
    if (this.els.openSettingsBtn) {
      this.els.openSettingsBtn.textContent = hasKey ? "Settings" : "🔑 Add AI Key";
      this.els.openSettingsBtn.classList.toggle("cc-btn-gold", !hasKey);
      this.els.openSettingsBtn.title = hasKey
        ? "Coach & Engine Settings"
        : "Add your free or paid OpenRouter API key in Settings";
    }
  }

  startReview({ jumpToFirstMoment = false } = {}) {
    if (!this.session.review) return;
    this.viewPhase = "review";
    this.explainingActive = false;
    const moments = getKeyMoments(this.session.review);
    if (jumpToFirstMoment && moments.length > 0) {
      this.session.goToPly(moments[0].ply);
      this.onJumpMoment(moments[0]);
    } else if (this.session.ply === 0 && this.session.review.moves?.length > 0) {
      this.session.goToPly(1);
    }
    this.syncUrlState();
    this.onStartReview({ jumpToFirstMoment });
    this.onRender("phase", this);
  }

  openSummaryReport() {
    if (!this.session.review) return;
    this.session.exitVariation();
    this.session.exitRetry();
    this.explainingActive = false;
    this.viewPhase = "summary";
    this.syncUrlState();
    this.onRender("phase", this);
  }

  triggerBest() {
    const move = this.session.getCurrentMove();
    if (!move || !move.best_line_uci?.length) return;
    this.explainingActive = false;
    this.session.startVariation("best");
  }

  triggerExplain() {
    const move = this.session.getCurrentMove();
    if (!move) return;
    const v = this.session.variation;
    if (v && v.kind === "best" && !this.explainingActive) {
      this.explainingActive = true;
      if (v.idx < v.movesUci.length) {
        this.session.stepVariation(1);
      } else {
        this.onRender("variation", this);
      }
      return;
    }
    if (!move.refutation_line_uci?.length) {
      if (move.best_line_uci?.length) {
        this.explainingActive = true;
        this.session.startVariation("best");
      }
      return;
    }
    this.explainingActive = true;
    this.session.startVariation("explain");
    if (this.session.variation && this.session.variation.movesUci.length > 0) {
      this.session.stepVariation(1);
    }
  }

  stepExplain(delta) {
    const v = this.session.variation;
    if (!v) return;
    if (delta > 0 && v.idx >= v.movesUci.length) {
      this.resumeGame();
      return;
    }
    if (delta < 0 && v.kind === "best" && v.idx <= 1) {
      this.resumeGame();
      return;
    }
    if (delta > 0 && v.kind === "best" && !this.explainingActive) {
      this.explainingActive = true;
    }
    this.session.stepVariation(delta);
  }

  resumeGame() {
    this.explainingActive = false;
    this.session.exitVariation();
  }

  stepMain(delta) {
    if (this.viewPhase === "summary") {
      this.startReview();
      return;
    }
    if (this.session.sandbox) {
      if (delta < 0) this.session.undoSandboxMove(true);
      return;
    }
    if (this.session.variation) {
      this.stepExplain(delta);
      return;
    }
    this.session.goToPly(this.session.ply + delta);
  }

  goToPly(ply) {
    if (!this.session.review) return;
    if (this.viewPhase !== "review") {
      this.viewPhase = "review";
    }
    this.explainingActive = false;
    this.session.goToPly(ply);
  }

  jumpKeyMoment(delta = 1) {
    if (!this.session.review) return;
    const moments = getKeyMoments(this.session.review);
    if (!moments.length) {
      this.stepMain(delta >= 0 ? 1 : -1);
      return;
    }
    if (this.viewPhase !== "review") {
      this.viewPhase = "review";
    }
    this.explainingActive = false;
    const cur = this.session.ply;
    let target = null;
    if (delta >= 0) {
      target = moments.find((m) => m.ply > cur) || moments[0];
    } else {
      const earlier = moments.filter((m) => m.ply < cur);
      target = earlier.length ? earlier[earlier.length - 1] : moments[moments.length - 1];
    }
    this.session.goToPly(target.ply);
    this.onJumpMoment(target);
  }

  toggleFlip() {
    this.session.flipped = !this.session.flipped;
    this.renderBoardAndPlayers();
  }

  loadScannedPosition(scanResult) {
    this.editBoardActive = false;
    this.boardView.setEditMode(false);
    this.session.loadFenPosition(scanResult.fen, {
      source: "scan",
      reliable: Boolean(scanResult.reliable),
      orientation: scanResult.orientation || "white",
      lowConfidenceSquares: scanResult.lowConfidenceSquares || [],
    });
  }

  loadFenString(rawFen) {
    this.editBoardActive = false;
    this.boardView.setEditMode(false);
    this.session.loadFenPosition(rawFen, { source: "fen" });
  }

  toggleEditBoard(force = null) {
    if (!this.session.position || this.session.review) return;
    const next = force === null ? !this.editBoardActive : Boolean(force);
    this.editBoardActive = next;
    if (next && this.session.sandbox) {
      this.session.exitSandbox();
    }
    this.boardView.setEditMode(next);
    this.onRender("position_edit", this);
  }

  setEditBrush(pieceCharOrNull) {
    this.editBrush = pieceCharOrNull || null;
    this.onRender("position_edit", this);
  }

  handleSquareEdit(sqName) {
    if (!this.editBoardActive || !this.session.position) return;
    const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const col = files.indexOf(sqName[0]);
    const row = 8 - Number(sqName[1]);
    const { grid } = parseFenBoard(this.session.position.fen);
    const currentPiece = grid[row]?.[col] || null;
    const nextPiece = this.editBrush && currentPiece === this.editBrush ? null : this.editBrush;
    const nextFen = setFenSquare(this.session.position.fen, sqName, nextPiece);
    this.session.updatePositionFen(nextFen, { clearLowConfidence: true });
  }

  setPositionTurn(turn) {
    const curFen = this.session.position?.fen || this.session.getCurrentFen();
    const nextFen = setFenTurn(curFen, turn);
    this.session.updatePositionFen(nextFen);
  }

  rotatePositionBoard() {
    if (!this.session.position) return;
    const rotatedFen = rotateFen180(this.session.position.fen);
    this.session.flipped = !this.session.flipped;
    this.session.updatePositionFen(rotatedFen, { clearLowConfidence: true });
  }

  toggleDrawMode(force = null) {
    const next = force === null ? !this.boardView.drawMode : Boolean(force);
    this.boardView.setDrawMode(next);
    if (this.els.btnDrawMode) {
      this.els.btnDrawMode.classList.toggle("btn-draw-active", next);
      this.els.btnDrawMode.textContent = next ? "Drawing (D)" : "Draw (D)";
    }
    if (this.viewPhase === "position") {
      this.onRender("draw_mode", this);
    }
  }

  openPracticeSetup() {
    const fen = this.session.getCurrentFen();
    const turn = fen.split(" ")[1] === "b" ? "black" : "white";
    if (!this.session.practice?.active) {
      this.selectedPracticeSide = turn;
    }
    this.practiceSetupOpen = true;
    this.onRender("practice_setup", this);
  }

  closePracticeSetup() {
    this.practiceSetupOpen = false;
    this.onRender("practice_setup", this);
  }

  async launchPracticeMatch() {
    this.practiceSetupOpen = false;
    await this.session.startPracticeVsBot({
      elo: this.selectedPracticeTier.elo,
      eloLabel: `${this.selectedPracticeTier.label} (${this.selectedPracticeTier.tag})`,
      userColor: this.selectedPracticeSide,
    });
  }

  async explainLastSandboxMove() {
    this.sandboxExplainState = {
      loading: true,
      titleHtml: "Analyzing Your Move...",
      bodyHtml: hasUserAiKey() ? "Running Stockfish + AI Coach..." : "Running Stockfish...",
    };
    this.onRender("sandbox_explain", this);
    try {
      const res = await this.session.explainLastSandboxMove();
      if (!res || !res.legal) {
        this.sandboxExplainState = {
          loading: false,
          titleHtml: "Analysis",
          bodyHtml: escapeHtml(res?.error || "Unable to evaluate."),
        };
      } else {
        this.sandboxExplainState = {
          loading: false,
          titleHtml: `${renderClsBadgeHtml(res.classification, "cls-badge-sm")} ${toFigurineHtml(res.candidate_san)} (${escapeHtml(res.classification)})`,
          bodyHtml: renderRichCoachHtml(res.explanation),
        };
      }
    } catch (err) {
      this.sandboxExplainState = {
        loading: false,
        titleHtml: "Error",
        bodyHtml: escapeHtml(err.message),
      };
    }
    this.onRender("sandbox_explain", this);
  }

  renderBoardAndPlayers() {
    const spec = this.session.getBoardRenderSpec();
    this.boardView.setState(spec);

    if (this.els.turnPill) {
      const turn = spec.fen.split(" ")[1] === "b" ? "black" : "white";
      this.els.turnPill.textContent = turn === "white" ? "White" : "Black";
      this.els.turnPill.className = `cc-turn-pill ${turn}`;
    }

    let wp = 50;
    let evalCp = 0;
    let evalMate = null;
    const posEval =
      !this.session.review && this.session.position
        ? this.session.posEvalCache.get(spec.fen) || this.session.position.evalData
        : null;
    if (
      this.session.sandbox &&
      this.session.sandbox.nodes.length > 0 &&
      this.session.sandbox.nodes[this.session.sandbox.nodes.length - 1].evalData
    ) {
      const last = this.session.sandbox.nodes[this.session.sandbox.nodes.length - 1];
      wp = last.evalData.win_prob_white;
      evalCp = last.evalData.eval_cp;
      evalMate = last.evalData.mate;
    } else if (posEval) {
      wp = posEval.win_prob_white;
      evalCp = posEval.eval_cp;
      evalMate = posEval.mate;
    } else if (this.session.variation && this.session.variation.kind === "best") {
      const rm = this.session.variation.moveRef;
      wp = rm.win_prob_before;
      evalCp = rm.eval_before_cp;
      evalMate = rm.mate_before;
    } else {
      const m = this.session.getCurrentMove();
      if (m) {
        wp = m.win_prob_after;
        evalCp = m.eval_after_cp;
        evalMate = m.mate_after;
      }
    }

    const bar = computeEvalBarState({
      winProbWhite: wp,
      evalCp,
      mate: evalMate,
      flipped: Boolean(this.session.flipped),
    });

    if (this.els.evalBarWrap) {
      this.els.evalBarWrap.classList.toggle("flipped", bar.flipped);
      this.els.evalBarWrap.title = bar.tooltip;
    }
    if (this.els.evalBarBlack) {
      this.els.evalBarBlack.style.height = `${bar.blackHeightPct}%`;
    }
    if (this.els.evalScoreLabel) {
      this.els.evalScoreLabel.textContent = bar.scoreText;
      this.els.evalScoreLabel.classList.toggle("pos-top", bar.labelPosition === "top");
      this.els.evalScoreLabel.classList.toggle("pos-bottom", bar.labelPosition === "bottom");
      this.els.evalScoreLabel.classList.toggle("on-white", bar.labelTone === "on-white");
      this.els.evalScoreLabel.classList.toggle("on-black", bar.labelTone === "on-black");
      this.els.evalScoreLabel.classList.toggle("compact", bar.isCompact);
    }

    const h = this.session.review?.headers || {};
    const mat = computeMaterialFromFen(spec.fen);
    const white = {
      name: h.White || "White",
      elo: h.WhiteElo ? `(${h.WhiteElo})` : "",
      acc: this.session.review ? `${this.session.review.white_accuracy}%` : "",
      captured: mat.whiteCaptured,
      adv: mat.whiteAdv,
      color: "white",
      letter: "W",
    };
    const black = {
      name: h.Black || "Black",
      elo: h.BlackElo ? `(${h.BlackElo})` : "",
      acc: this.session.review ? `${this.session.review.black_accuracy}%` : "",
      captured: mat.blackCaptured,
      adv: mat.blackAdv,
      color: "black",
      letter: "B",
    };
    const top = this.session.flipped ? white : black;
    const bottom = this.session.flipped ? black : white;

    const applyBar = (prefix, side) => {
      const avatar = this.els[`${prefix}Avatar`];
      const name = this.els[`${prefix}Name`];
      const you = this.els[`${prefix}YouPill`];
      const elo = this.els[`${prefix}Elo`];
      const cap = this.els[`${prefix}Captured`];
      const adv = this.els[`${prefix}Adv`];
      const acc = this.els[`${prefix}Acc`];
      if (avatar) {
        avatar.className = `cc-avatar-sq ${side.color}`;
        avatar.textContent = side.letter;
      }
      if (name) name.textContent = side.name;
      if (you) you.classList.toggle("hidden", !matchesSavedUser(side.name));
      if (elo) elo.textContent = side.elo;
      if (cap) cap.textContent = side.captured;
      if (adv) {
        adv.textContent = side.adv > 0 ? `+${side.adv}` : "";
        adv.classList.toggle("hidden", side.adv <= 0);
      }
      if (acc) {
        acc.textContent = side.acc ? `${side.acc} acc` : "";
        acc.classList.toggle("hidden", !side.acc);
      }
    };

    applyBar("top", top);
    applyBar("bottom", bottom);
  }
}

export function renderEmptyStarter(container, controller) {
  if (!container) return;
  const profile = getSavedChessProfile();
  const savedUser = (profile?.username || "").trim();
  const hasSaved = Boolean(savedUser);
  const hasKey = hasUserAiKey();

  container.innerHTML = `
    <div class="ccr-empty-card">
      <div class="ccr-empty-hero">
        <div class="ccr-avatar">${COACH_AVATAR_SVG}</div>
        <div>
          <h2>Welcome to Coach Studio</h2>
          <p>Review every move step-by-step with fluid board glides, Key Moments skipping, and your grounded AI Coach.</p>
        </div>
      </div>

      <div class="ccr-empty-actions">
        ${
          hasSaved
            ? `<button type="button" class="ccr-btn-big-green" data-starter-action="saved">Load ${escapeHtml(savedUser)}'s Games (${escapeHtml(formatPlatformLabel(profile.platform))})</button>`
            : ""
        }
        <button type="button" class="${hasSaved ? "ccr-btn-soft" : "ccr-btn-big-green"}" data-starter-action="italian">
          Analyze Club Italian Game (Tactics &amp; Turning Points)
        </button>
        <button type="button" class="ccr-btn-soft" data-starter-action="opera">
          Analyze Opera Game (Morphy 1858)
        </button>
        <button type="button" class="ccr-btn-soft" data-starter-action="scan">
          📷 Scan Board Screenshot / Paste FEN (Ctrl+V)
        </button>
        <button type="button" class="ccr-btn-soft" data-starter-action="pgn">
          Paste Custom PGN
        </button>
      </div>

      ${
        !hasKey
          ? `
        <div class="ccr-byok-box">
          <strong>Bring Your Own OpenRouter Key (Optional)</strong>
          <span class="muted">Stockfish review, accuracy, Explain &amp; Best walkthroughs, and bot practice work right away. Add a free OpenRouter key in Settings for live AI Coach Q&amp;A.</span>
          <div>
            <button type="button" class="cc-btn cc-btn-xs cc-btn-gold" data-open-settings>Add OpenRouter Key</button>
          </div>
        </div>`
          : ""
      }
    </div>
  `;

  container.querySelector('[data-starter-action="saved"]')?.addEventListener("click", () => {
    controller.modals.fetchGames({
      platformOverride: profile.platform,
      usernameOverride: profile.username,
    });
  });
  container.querySelector('[data-starter-action="italian"]')?.addEventListener("click", () => {
    controller.session
      .analyzePgn(SAMPLE_GAMES.italian.pgn, SAMPLE_GAMES.italian.username)
      .catch((e) => alert(e.message));
  });
  container.querySelector('[data-starter-action="opera"]')?.addEventListener("click", () => {
    controller.session
      .analyzePgn(SAMPLE_GAMES.opera.pgn, SAMPLE_GAMES.opera.username)
      .catch((e) => alert(e.message));
  });
  container.querySelector('[data-starter-action="scan"]')?.addEventListener("click", () => {
    document.getElementById("open-scan-btn")?.click();
  });
  container.querySelector('[data-starter-action="pgn"]')?.addEventListener("click", () => {
    document.getElementById("open-pgn-btn")?.click();
  });
}

const EDIT_PALETTE_WHITE = ["K", "Q", "R", "B", "N", "P"];
const EDIT_PALETTE_BLACK = ["k", "q", "r", "b", "n", "p"];

export function renderPositionView(container, controller) {
  if (!container) return;
  const session = controller.session;
  const pos = session.position;
  if (!pos) return;

  const activeFen = session.getCurrentFen();
  const turn = activeFen.split(" ")[1] === "b" ? "black" : "white";
  const validity = validatePlayableFen(activeFen);
  const posEval = session.posEvalCache.get(activeFen) || (!session.sandbox && pos.evalData) || null;
  const evalText = posEval
    ? formatEvalText(posEval.eval_cp, posEval.mate)
    : controller.latestLinesKind === "lines_loading"
      ? "..."
      : "0.0";
  const isDarkEval = posEval ? (posEval.eval_cp ?? 0) < 0 : false;
  const sourceLabel =
    pos.source === "scan"
      ? "Scanned Screenshot"
      : pos.source === "url"
        ? "Shared Position"
        : "FEN Position";

  let alertHtml = "";
  if (!validity.ok) {
    alertHtml = `
      <div class="ccr-pos-alert danger">
        <span><strong>Needs a quick fix:</strong> ${escapeHtml(validity.reason)}</span>
        ${
          !controller.editBoardActive
            ? `<button type="button" class="cc-btn cc-btn-xs" data-pos-act="edit">Edit Pieces</button>`
            : ""
        }
      </div>
    `;
  } else if (pos.source === "scan" && !pos.reliable && !controller.editBoardActive) {
    const sqNote =
      pos.lowConfidenceSquares?.length > 0
        ? ` Highlighted ${pos.lowConfidenceSquares.length} uncertain square${pos.lowConfidenceSquares.length === 1 ? "" : "s"} in amber.`
        : "";
    alertHtml = `
      <div class="ccr-pos-alert warn">
        <span><strong>Double-check board:</strong> Some squares were hard to read.${escapeHtml(sqNote)}</span>
        <button type="button" class="cc-btn cc-btn-xs" data-pos-act="edit">Edit Pieces</button>
      </div>
    `;
  }

  let editorHtml = "";
  if (controller.editBoardActive) {
    const renderBtn = (p) => `
      <button type="button" class="ccr-edit-piece-btn ${controller.editBrush === p ? "active" : ""}" data-brush="${p}" title="Place ${p}">
        ${PIECE_SVGS[p] || escapeHtml(p)}
      </button>
    `;
    editorHtml = `
      <div class="ccr-pos-editor">
        <div class="ccr-pos-editor-head">
          <span>Click any square on the board to place or clear pieces</span>
          <button type="button" class="cc-btn cc-btn-xs cc-btn-green" data-pos-act="edit-done">✓ Done</button>
        </div>
        <div class="ccr-edit-palette-row">${EDIT_PALETTE_WHITE.map(renderBtn).join("")}</div>
        <div class="ccr-edit-palette-row">
          ${EDIT_PALETTE_BLACK.map(renderBtn).join("")}
          <button type="button" class="ccr-edit-piece-btn eraser ${controller.editBrush === null ? "active" : ""}" data-brush="" title="Erase piece">✕</button>
        </div>
      </div>
    `;
  }

  let linesBodyHtml = `<p class="muted">Play moves directly on the board or check Stockfish lines below.</p>`;
  const linesKind = controller.latestLinesKind;
  const linesPayload = controller.latestLinesPayload;
  if (!validity.ok) {
    linesBodyHtml = `<p class="muted">${escapeHtml(validity.reason)}</p>`;
  } else if (linesKind === "lines_loading") {
    linesBodyHtml = `<p class="muted">Calculating top Stockfish moves...</p>`;
  } else if (linesKind === "lines_error") {
    linesBodyHtml = `<p class="muted">${escapeHtml(linesPayload || "Unable to evaluate position.")}</p>`;
  } else if (linesPayload?.is_game_over) {
    linesBodyHtml = `<p class="muted">${escapeHtml(linesPayload.outcome_text || "Game over")}</p>`;
  } else if (linesPayload?.lines?.length) {
    linesBodyHtml = linesPayload.lines
      .slice(0, 3)
      .map((line) => {
        const ev = formatEvalText(line.eval_cp, line.mate);
        const mvHtml = (line.line_san || [line.move_san]).map(toFigurineHtml).join("  ");
        return `
          <div class="ccr-line-row" data-pos-line-uci="${escapeHtml(line.move_uci || "")}">
            <span class="ccr-line-ev ${ev.startsWith("-") ? "neg" : ""}">${ev}</span>
            <span class="ccr-line-mv">${mvHtml}</span>
          </div>
        `;
      })
      .join("");
  }

  const hasSandboxMoves = Boolean(session.sandbox && session.sandbox.nodes.length > 1);
  const hasAnnotations = controller.boardView.hasAnnotations();

  container.innerHTML = `
    <div class="ccr-pos-scroll">
      <div class="ccr-pos-status-card">
        <div>
          <div class="ccr-pos-source">${escapeHtml(sourceLabel)}</div>
          <div class="ccr-pos-sub">${turn === "white" ? "White to move" : "Black to move"} · Play moves on the board or vs Bot</div>
        </div>
        <span class="ccr-bubble-eval ${isDarkEval ? "dark" : ""}">${escapeHtml(evalText)}</span>
      </div>

      ${alertHtml}

      <div class="ccr-pos-turn-toggle" role="group" aria-label="Side to move">
        <button type="button" class="ccr-pos-turn-btn ${turn === "white" ? "active" : ""}" data-pos-turn="w">♔ White to move</button>
        <button type="button" class="ccr-pos-turn-btn ${turn === "black" ? "active" : ""}" data-pos-turn="b">♚ Black to move</button>
      </div>

      <div class="ccr-pos-actions-grid">
        <button type="button" class="ccr-act-btn primary" data-pos-act="practice" ${validity.ok ? "" : "disabled"}>🤖 Practice vs Bot</button>
        <button type="button" class="ccr-act-btn" data-pos-act="rotate" title="Rotate board 180° if upside down">🔄 Rotate 180°</button>
        <button type="button" class="ccr-act-btn ${controller.editBoardActive ? "accent" : ""}" data-pos-act="edit">✏️ ${controller.editBoardActive ? "Editing" : "Edit Pieces"}</button>
        <button type="button" class="ccr-act-btn" data-pos-act="scan-new">📷 Scan New</button>
      </div>

      ${editorHtml}

      <div class="ccr-lines-box">
        <div class="ccr-pos-lines-head">
          <span>Top Stockfish Lines</span>
          <span class="muted">${escapeHtml(posEval?.outcome_text || "Click a line to play")}</span>
        </div>
        <div class="ccr-lines-list">${linesBodyHtml}</div>
      </div>

      <div class="ccr-pos-fen-box">
        <label for="pos-fen-input">FEN</label>
        <div class="ccr-pos-fen-row">
          <input id="pos-fen-input" type="text" value="${escapeHtml(activeFen)}" spellcheck="false" />
          <button type="button" class="cc-btn cc-btn-xs" data-pos-act="apply-fen">Apply</button>
          <button type="button" class="cc-btn cc-btn-xs" data-pos-act="copy-fen">Copy</button>
        </div>
      </div>
    </div>

    <div class="ccr-bottom-dock">
      <div class="ccr-transport">
        <div class="ccr-transport-group">
          <button type="button" class="ccr-nav-btn" data-pos-act="flip" title="Flip Board (F)">⇅ Flip</button>
          <button type="button" class="ccr-nav-btn ${controller.boardView.drawMode ? "btn-draw-active" : ""}" data-pos-act="draw" title="Draw Arrows (D)">Draw</button>
          ${hasAnnotations ? `<button type="button" class="ccr-nav-btn" data-pos-act="clear-draw">Clear</button>` : ""}
          ${hasSandboxMoves ? `<button type="button" class="ccr-nav-btn" data-pos-act="reset-pos">↩ Reset</button>` : ""}
        </div>
        <div class="ccr-transport-group">
          <span class="cc-turn-pill ${turn}">${turn === "white" ? "White" : "Black"}</span>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-pos-turn]").forEach((btn) => {
    btn.addEventListener("click", () => controller.setPositionTurn(btn.dataset.posTurn));
  });
  container.querySelector('[data-pos-act="practice"]')?.addEventListener("click", () => controller.openPracticeSetup());
  container.querySelector('[data-pos-act="rotate"]')?.addEventListener("click", () => controller.rotatePositionBoard());
  container.querySelector('[data-pos-act="edit"]')?.addEventListener("click", () => controller.toggleEditBoard());
  container.querySelector('[data-pos-act="edit-done"]')?.addEventListener("click", () => controller.toggleEditBoard(false));
  container.querySelector('[data-pos-act="scan-new"]')?.addEventListener("click", () => {
    document.getElementById("open-scan-btn")?.click();
  });
  container.querySelectorAll("[data-brush]").forEach((btn) => {
    btn.addEventListener("click", () => controller.setEditBrush(btn.dataset.brush || null));
  });
  container.querySelectorAll("[data-pos-line-uci]").forEach((row) => {
    row.addEventListener("click", () => {
      const uci = row.dataset.posLineUci;
      if (uci) session.handleBoardMove(uci);
    });
  });

  const fenInput = container.querySelector("#pos-fen-input");
  const applyFen = () => {
    const val = (fenInput?.value || "").trim();
    if (!val) return;
    try {
      controller.loadFenString(val);
    } catch (err) {
      alert(err.message);
    }
  };
  container.querySelector('[data-pos-act="apply-fen"]')?.addEventListener("click", applyFen);
  fenInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyFen();
    }
  });
  const copyBtn = container.querySelector('[data-pos-act="copy-fen"]');
  copyBtn?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(activeFen);
      copyBtn.textContent = "Copied!";
      setTimeout(() => {
        copyBtn.textContent = "Copy";
      }, 1400);
    } catch (_) {
      fenInput?.select();
    }
  });

  container.querySelector('[data-pos-act="flip"]')?.addEventListener("click", () => controller.toggleFlip());
  container.querySelector('[data-pos-act="draw"]')?.addEventListener("click", () => controller.toggleDrawMode());
  container.querySelector('[data-pos-act="clear-draw"]')?.addEventListener("click", () => controller.boardView.clearAnnotations());
  container.querySelector('[data-pos-act="reset-pos"]')?.addEventListener("click", () => session.exitSandbox());
}

export function renderSummaryReport(container, controller, { showFooter = true } = {}) {
  const r = controller.session.review;
  if (!container || !r) return;

  const h = r.headers || {};
  const wName = h.White || "White";
  const bName = h.Black || "Black";
  const rat = getRatingEstimates(r);
  const counts = getClassificationCounts(r);
  const phases = getPhaseStats(r);
  const moments = getKeyMoments(r);
  const targetSide = r.player_color === "black" ? "black" : "white";
  const aiSummary = controller.session.summary?.mode === "llm" ? controller.session.summary : null;
  const summaryText =
    controller.session.summary?.overview ||
    `Game review complete: ${moments.length} key turning point${moments.length === 1 ? "" : "s"} found. Step through the game or jump straight to a key moment.`;
  const summaryExtraHtml =
    aiSummary?.practice_focus
      ? `<div class="muted" style="margin-top:6px;font-size:0.78rem;"><strong>Focus:</strong> ${renderRichCoachHtml(aiSummary.practice_focus)}</div>`
      : "";
  const summaryFooterActionHtml = aiSummary
    ? `<span class="ccr-bubble-ai-tag">✨ AI Summary</span>`
    : controller.session.summaryLoading
      ? `<button type="button" class="ccr-bubble-link ccr-bubble-ai-btn" disabled>✨ Generating AI Summary...</button>`
      : hasUserAiKey()
        ? `<button type="button" class="ccr-bubble-link ccr-bubble-ai-btn" data-action="ai-summary">✨ AI Summary</button>`
        : `<button type="button" class="ccr-bubble-link" data-action="ai-summary-nokey">🔑 Add Key for AI Summary</button>`;

  const phaseDotsHtml = ["opening", "middlegame", "endgame"]
    .map((ph) => {
      const info = phases[targetSide]?.[ph] || {};
      const icon = info.grade ? PHASE_ICONS[info.grade] : null;
      const bg = icon ? icon.color : "#3c3935";
      const label = ph.charAt(0).toUpperCase() + ph.slice(1);
      return `<span class="ccr-phase-dot" style="background:${bg}" title="${label}: ${info.accuracy ?? "N/A"}% (${icon?.label || "—"})">${icon ? icon.svg : "•"}</span>`;
    })
    .join("");

  const tallyRowsHtml = CLS_ORDER.map((cls) => {
    const meta = CLS_META[cls];
    return `
      <div class="ccr-tally-row">
        <span class="ccr-tally-cnt">${counts[cls].white}</span>
        <span class="ccr-tally-lbl">${renderClsBadgeHtml(cls, "cls-badge-sm")}<span>${meta.label}</span></span>
        <span class="ccr-tally-cnt">${counts[cls].black}</span>
      </div>
    `;
  }).join("");

  const momentsPreviewHtml = moments.length
    ? moments
        .slice(0, 6)
        .map(
          (m) => `
          <button type="button" class="ccr-moment-chip" data-summary-ply="${m.ply}">
            ${renderClsBadgeHtml(m.classification, "cls-badge-sm")}
            <span>${formatMoveLabelHtml(m.move_number, m.color, m.san)}</span>
          </button>`
        )
        .join("")
    : `<span class="muted">Clean game — no critical mistakes flagged!</span>`;

  container.innerHTML = `
    <div class="ccr-summary-scroll">
      <div class="ccr-speech-wrap">
        <div class="ccr-avatar">${COACH_AVATAR_SVG}</div>
        <div class="ccr-bubble">
          <div class="ccr-bubble-head">
            <span class="ccr-bubble-verdict">Game Review Summary</span>
            <span class="ccr-bubble-eval">${escapeHtml(h.Result || "*")}</span>
          </div>
          <div class="ccr-bubble-body animate-in">${renderRichCoachHtml(summaryText)}${summaryExtraHtml}</div>
          <div class="ccr-bubble-foot">
            <span></span>
            <div class="ccr-bubble-foot-actions">${summaryFooterActionHtml}</div>
          </div>
        </div>
      </div>

      <div class="ccr-summary-chart-box">
        <svg class="ccr-summary-svg"></svg>
      </div>

      <div class="ccr-acc-grid">
        <div class="ccr-acc-card white">
          <span class="name">${escapeHtml(wName)}${matchesSavedUser(wName) ? " (You)" : ""}</span>
          <span class="val">${r.white_accuracy}%</span>
          <span class="est">Game Rating ~${rat.white}</span>
        </div>
        <div class="ccr-acc-mid">
          <span>Accuracy</span>
          <div class="ccr-phase-dots">${phaseDotsHtml}</div>
        </div>
        <div class="ccr-acc-card black">
          <span class="name">${escapeHtml(bName)}${matchesSavedUser(bName) ? " (You)" : ""}</span>
          <span class="val">${r.black_accuracy}%</span>
          <span class="est">Game Rating ~${rat.black}</span>
        </div>
      </div>

      <div class="ccr-tally-box">${tallyRowsHtml}</div>

      <div class="ccr-moments-preview">
        <div class="ccr-moments-preview-head">
          <span>⚡ Key Moments to Skip To (${moments.length})</span>
        </div>
        <div class="ccr-moment-chip-row">${momentsPreviewHtml}</div>
      </div>
    </div>

    ${
      showFooter
        ? `
      <div class="ccr-summary-footer">
        <button type="button" class="ccr-btn-big-green" data-action="start-review">Start Review</button>
        ${
          moments.length
            ? `<button type="button" class="ccr-btn-soft" data-action="jump-first-moment">⚡ Jump to 1st Key Moment (${formatMoveLabelHtml(moments[0].move_number, moments[0].color, moments[0].san)})</button>`
            : ""
        }
      </div>`
        : ""
    }
  `;

  const svg = container.querySelector(".ccr-summary-svg");
  requestAnimationFrame(() => {
    if (!svg) return;
    const w = Math.max(240, Math.round(svg.clientWidth || 360));
    renderChesscomEvalChart(svg, r.moves, controller.session.ply, (p) => controller.goToPly(p), {
      width: w,
      height: 76,
      showPhaseBands: true,
    });
  });

  container.querySelectorAll("[data-summary-ply]").forEach((btn) => {
    btn.addEventListener("click", () => {
      controller.goToPly(Number(btn.dataset.summaryPly));
    });
  });
  container.querySelector('[data-action="start-review"]')?.addEventListener("click", () => {
    controller.startReview({ jumpToFirstMoment: false });
  });
  container.querySelector('[data-action="jump-first-moment"]')?.addEventListener("click", () => {
    controller.startReview({ jumpToFirstMoment: true });
  });
  container.querySelector('[data-action="ai-summary"]')?.addEventListener("click", () => {
    controller.session.loadGameSummary({ allowAi: true });
  });
  container.querySelector('[data-action="ai-summary-nokey"]')?.addEventListener("click", () => {
    document.getElementById("btn-settings")?.click();
  });
}

export function getSpeechBubbleData(controller) {
  const session = controller.session;
  const move = session.getCurrentMove();

  if (session.retry && session.retry.active) {
    const rm = session.retry.move;
    const side = rm.color === "white" ? "White" : "Black";
    const pc = session.review?.player_color;
    const isUserMove = pc && rm.color === pc;
    if (!session.retry.result) {
      return {
        key: `retry-${rm.ply}-${session.retry.showHint}`,
        badgeHtml: renderClsBadgeHtml(rm.classification),
        titleHtml: `Find a stronger move for ${side}`,
        evalText: formatEvalText(rm.eval_before_cp, rm.mate_before),
        isDarkEval: (rm.eval_before_cp ?? 0) < 0,
        bodyText: session.retry.showHint
          ? `Hint: Look at moving the piece on ${rm.best_move_uci.slice(0, 2).toUpperCase()}.`
          : isUserMove
            ? `You played ${rm.san}. Try playing a better move directly on the board!`
            : `${side} played ${rm.san}. Try finding a stronger move for ${side} directly on the board!`,
        opening: null,
      };
    }
    return {
      key: `retry-res-${rm.ply}-${session.retry.result.candidate_uci}`,
      badgeHtml: renderClsBadgeHtml(session.retry.result.classification),
      titleHtml: session.retry.solved
        ? `${toFigurineHtml(session.retry.result.candidate_san)} — Great find!`
        : `${toFigurineHtml(session.retry.result.candidate_san)} — ${escapeHtml(session.retry.result.classification)}`,
      evalText: formatEvalText(session.retry.result.eval_after_cp, session.retry.result.mate_after),
      isDarkEval: (session.retry.result.eval_after_cp ?? 0) < 0,
      bodyText: session.retry.result.explanation,
      opening: null,
    };
  }

  if (session.variation) {
    const v = session.variation;
    const rm = v.moveRef;
    if (v.kind === "best" && !controller.explainingActive) {
      return {
        key: `var-best-${rm?.ply}`,
        badgeHtml: renderClsBadgeHtml("Best"),
        titleHtml: `${toFigurineHtml(rm.best_move_san)} is Best`,
        evalText: formatEvalText(rm.eval_before_cp, rm.mate_before),
        isDarkEval: (rm.eval_before_cp ?? 0) < 0,
        bodyText: v.introText,
        opening: null,
      };
    }
    const stepText =
      v.idx > 0 && v.stepsMeta[v.idx - 1] ? v.stepsMeta[v.idx - 1].narration : v.introText;
    const stepBadge =
      v.kind === "best" ? renderClsBadgeHtml("Best") : renderClsBadgeHtml("Great");
    return {
      key: `var-exp-${rm?.ply}-${v.kind}-${v.idx}`,
      badgeHtml: stepBadge,
      titleHtml: v.kind === "best" ? `Explaining ${toFigurineHtml(rm.best_move_san)}` : "Explaining",
      evalText: `Step ${v.idx}/${v.movesUci.length}`,
      isDarkEval: false,
      bodyText: stepText,
      opening: null,
    };
  }

  if (!move) {
    return {
      key: "start-pos",
      badgeHtml: "",
      titleHtml: "Starting Position",
      evalText: "0.0",
      isDarkEval: false,
      bodyText: "Step forward with Next, or skip directly to any Key Moment.",
      opening: session.review?.headers?.Opening || null,
    };
  }

  const meta = CLS_META[move.classification] || CLS_META.Good;
  const cachedExp = session.explanations.get(move.ply)?.explanation;
  const detExp = move.facts?.deterministic_explanation || {};
  const exp = cachedExp || detExp;
  const isMistake = ["Inaccuracy", "Mistake", "Blunder", "Missed Win"].includes(move.classification);

  const pc = session.review?.player_color;
  const moveSideCap = move.color === "white" ? "White" : "Black";
  let conciseText = "";
  if (isMistake) {
    conciseText = exp.why_it_hurts || exp.headline || `${move.san} gives away an advantage.`;
    if (move.best_move_san && move.best_move_san !== move.san) {
      conciseText +=
        pc && move.color !== pc
          ? ` Best for ${moveSideCap} was ${move.best_move_san}.`
          : ` Best was ${move.best_move_san}.`;
    }
  } else {
    conciseText =
      exp.why_it_hurts || exp.headline || `${move.san} is ${meta.label.toLowerCase()}.`;
  }

  return {
    key: `ply-${move.ply}-${cachedExp ? "ai" : "det"}`,
    badgeHtml: renderClsBadgeHtml(move.classification),
    titleHtml: `${toFigurineHtml(move.san)} is ${escapeHtml(meta.label)}`,
    evalText: formatEvalText(move.eval_after_cp, move.mate_after),
    isDarkEval: (move.eval_after_cp ?? 0) < 0,
    bodyText: conciseText,
    opening: move.ply <= 12 ? session.review?.headers?.Opening || null : null,
  };
}

export function renderCoachSpeechBubble(bubbleEls, controller, { footerHtml = "" } = {}) {
  if (!bubbleEls) return;
  const data = getSpeechBubbleData(controller);
  if (bubbleEls.badge) bubbleEls.badge.innerHTML = data.badgeHtml;
  if (bubbleEls.title) bubbleEls.title.innerHTML = data.titleHtml;
  if (bubbleEls.evalPill) {
    bubbleEls.evalPill.textContent = data.evalText;
    bubbleEls.evalPill.classList.toggle("dark", Boolean(data.isDarkEval));
  }
  if (bubbleEls.body) {
    bubbleEls.body.innerHTML = renderRichCoachHtml(data.bodyText);
    if (controller.lastSpeechKey !== data.key) {
      controller.lastSpeechKey = data.key;
      bubbleEls.body.classList.remove("animate-in");
      void bubbleEls.body.offsetWidth;
      bubbleEls.body.classList.add("animate-in");
    }
  }
  if (bubbleEls.footer) {
    const openingHtml = data.opening
      ? `<span class="ccr-opening-tag">📖 ${escapeHtml(data.opening)}</span>`
      : `<span></span>`;
    if (data.opening || footerHtml) {
      bubbleEls.footer.classList.remove("hidden");
      bubbleEls.footer.innerHTML = `${openingHtml}${footerHtml}`;
    } else {
      bubbleEls.footer.classList.add("hidden");
      bubbleEls.footer.innerHTML = "";
    }
  }
}

export function renderActionBar(container, controller) {
  if (!container) return;
  const session = controller.session;
  const move = session.getCurrentMove();

  if (session.retry && session.retry.active) {
    container.innerHTML = `
      <div class="ccr-action-bar mode-retry">
        <button type="button" class="ccr-act-btn gold" data-act="retry-hint">💡 Hint</button>
        <button type="button" class="ccr-act-btn accent" data-act="retry-solution">👁 Solution</button>
        <button type="button" class="ccr-act-btn" data-act="retry-exit">Skip</button>
      </div>
    `;
    container.querySelector('[data-act="retry-hint"]')?.addEventListener("click", () => session.triggerRetryHint());
    container.querySelector('[data-act="retry-solution"]')?.addEventListener("click", () => session.revealRetrySolution());
    container.querySelector('[data-act="retry-exit"]')?.addEventListener("click", () => session.exitRetry());
    return;
  }

  if (session.variation) {
    const v = session.variation;
    if (v.kind === "best" && !controller.explainingActive) {
      container.innerHTML = `
        <div class="ccr-action-bar mode-best">
          <button type="button" class="ccr-act-btn accent" data-act="explain">💡 Explain</button>
          <button type="button" class="ccr-act-btn primary" data-act="resume">▶ Resume</button>
        </div>
      `;
      container.querySelector('[data-act="explain"]')?.addEventListener("click", () => controller.triggerExplain());
      container.querySelector('[data-act="resume"]')?.addEventListener("click", () => controller.resumeGame());
      return;
    }

    const atLast = v.idx >= v.movesUci.length;
    const atMin = v.kind === "explain" ? v.idx <= 0 : false;
    const prevTitle = v.kind === "best" && v.idx <= 1 ? "Return to game" : "Previous step";
    container.innerHTML = `
      <div class="ccr-step-counter">
        <span>${v.kind === "best" ? "Best Line" : "Refutation"} · Step ${v.idx} of ${v.movesUci.length}</span>
        <span>${atLast ? "End of line" : "Use ← → or Next"}</span>
      </div>
      <div class="ccr-action-bar mode-explain">
        <button type="button" class="ccr-act-btn" data-act="step-prev" ${atMin ? "disabled" : ""} title="${prevTitle}">&lt;</button>
        <button type="button" class="ccr-act-btn primary" data-act="step-next" title="${atLast ? "Finish walkthrough" : "Next step"}">${atLast ? "✓ Finish" : "Next &gt;"}</button>
        <button type="button" class="ccr-act-btn" data-act="resume" title="Return to game">✓ Done</button>
      </div>
    `;
    container.querySelector('[data-act="step-prev"]')?.addEventListener("click", () => controller.stepExplain(-1));
    container.querySelector('[data-act="step-next"]')?.addEventListener("click", () => controller.stepExplain(1));
    container.querySelector('[data-act="resume"]')?.addEventListener("click", () => controller.resumeGame());
    return;
  }

  const canExplain = Boolean(move && (move.refutation_line_uci?.length || move.best_line_uci?.length));
  const canBest = Boolean(move && move.best_line_uci?.length);
  const canRetry = Boolean(move);
  const maxPly = session.review?.moves?.length || 0;
  const atEnd = session.ply >= maxPly;

  container.innerHTML = `
    <div class="ccr-action-bar mode-normal">
      <button type="button" class="ccr-act-btn accent" data-act="explain" ${canExplain ? "" : "disabled"} title="Step through why (E)">💡 Explain</button>
      <button type="button" class="ccr-act-btn" data-act="best" ${canBest ? "" : "disabled"} title="Show best move (B)">★ Best</button>
      <button type="button" class="ccr-act-btn gold" data-act="retry" ${canRetry ? "" : "disabled"} title="Try finding a better move">↻ Retry</button>
      <button type="button" class="ccr-act-btn primary" data-act="next" ${atEnd ? "disabled" : ""} title="Next move (→)">Next &rarr;</button>
    </div>
  `;
  container.querySelector('[data-act="explain"]')?.addEventListener("click", () => controller.triggerExplain());
  container.querySelector('[data-act="best"]')?.addEventListener("click", () => controller.triggerBest());
  container.querySelector('[data-act="retry"]')?.addEventListener("click", () => session.startRetry());
  container.querySelector('[data-act="next"]')?.addEventListener("click", () => controller.stepMain(1));
}

export function renderMovesTable(container, controller, { filterCls = "ALL" } = {}) {
  const r = controller.session.review;
  if (!container || !r) return;
  const moves = r.moves || [];
  const activePly = controller.session.ply;
  const variation = controller.session.variation;

  if (filterCls !== "ALL") {
    const filtered = moves.filter((m) => m.classification === filterCls);
    if (!filtered.length) {
      container.innerHTML = `<p class="muted" style="padding:8px;">No ${escapeHtml(filterCls)} moves in this game.</p>`;
      return;
    }
    container.innerHTML = `<div class="ccr-moves-table">${filtered
      .map(
        (m) => `
      <button type="button" class="ccr-move-cell ${activePly === m.ply && !controller.session.sandbox ? "active" : ""}" data-ply="${m.ply}">
        <span class="ccr-move-cell-main">${renderClsBadgeHtml(m.classification, "cls-badge-sm")} <span>${formatMoveLabelHtml(m.move_number, m.color, m.san)}</span></span>
        <span class="muted">${formatEvalText(m.eval_after_cp, m.mate_after)}</span>
      </button>`
      )
      .join("")}</div>`;
    container.querySelectorAll("[data-ply]").forEach((btn) => {
      btn.addEventListener("click", () => controller.goToPly(Number(btn.dataset.ply)));
    });
    return;
  }

  let html = `<div class="ccr-moves-table">`;
  for (let i = 0; i < moves.length; i += 2) {
    const w = moves[i];
    const b = moves[i + 1];
    const wActive = activePly === w.ply && !controller.session.sandbox;
    const bActive = b && activePly === b.ply && !controller.session.sandbox;

    html += `<div class="ccr-move-row">`;
    html += `<div class="ccr-move-num">${w.move_number}.</div>`;
    html += `
      <button type="button" class="ccr-move-cell ${wActive ? "active" : ""}" data-ply="${w.ply}">
        <span class="ccr-move-cell-main">${renderClsBadgeHtml(w.classification, "cls-badge-sm")}<span>${toFigurineHtml(w.san)}</span></span>
      </button>
    `;
    if (b) {
      html += `
        <button type="button" class="ccr-move-cell ${bActive ? "active" : ""}" data-ply="${b.ply}">
          <span class="ccr-move-cell-main">${renderClsBadgeHtml(b.classification, "cls-badge-sm")}<span>${toFigurineHtml(b.san)}</span></span>
        </button>
      `;
    } else {
      html += `<div></div>`;
    }
    html += `</div>`;

    if (variation && (wActive || bActive)) {
      const isExp = variation.kind === "explain";
      html += `<div class="ccr-inline-variation ${isExp ? "explain-branch" : ""}">`;
      html += `<span class="ccr-var-prefix">${isExp ? "↳ Refutation:" : "↳ Best:"}</span>`;
      variation.stepsMeta.forEach((step, idx) => {
        const stepNum = idx + 1;
        html += `<button type="button" class="ccr-var-chip ${variation.idx === stepNum ? "active" : ""}" data-var-step="${stepNum}">${stepNum}. ${toFigurineHtml(step.san)}</button>`;
      });
      html += `</div>`;
    }
  }
  html += `</div>`;
  container.innerHTML = html;

  container.querySelectorAll("[data-ply]").forEach((btn) => {
    btn.addEventListener("click", () => controller.goToPly(Number(btn.dataset.ply)));
  });
  container.querySelectorAll("[data-var-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      controller.explainingActive = true;
      controller.session.jumpVariationStep(Number(btn.dataset.varStep));
    });
  });

  const activeEl = container.querySelector(".ccr-move-cell.active");
  if (activeEl) {
    activeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

export function renderFilterChips(container, controller) {
  const r = controller.session.review;
  if (!container || !r) return;
  const counts = getClassificationCounts(r);
  let html = `<button type="button" class="ccr-filter-pill ${controller.activeFilterCls === "ALL" ? "active" : ""}" data-cls="ALL">All</button>`;
  CLS_ORDER.forEach((cls) => {
    const total = counts[cls].white + counts[cls].black;
    if (total > 0) {
      html += `<button type="button" class="ccr-filter-pill ${controller.activeFilterCls === cls ? "active" : ""}" data-cls="${cls}">${CLS_META[cls].label} (${total})</button>`;
    }
  });
  container.innerHTML = html;
  container.querySelectorAll("[data-cls]").forEach((btn) => {
    btn.addEventListener("click", () => {
      controller.activeFilterCls = btn.dataset.cls;
      controller.onRender("filter", controller);
    });
  });
}

export function renderAiCoachPanel(aiEls, controller) {
  if (!aiEls) return;
  const session = controller.session;
  const move = session.getCurrentMove();
  const hasKey = hasUserAiKey();

  if (aiEls.nokeyBar) {
    aiEls.nokeyBar.classList.toggle("hidden", hasKey);
  }
  if (aiEls.chatInput) {
    aiEls.chatInput.placeholder = hasKey
      ? "Ask your AI coach anything, or test 'What if I played Bg5?' (Enter to send, Shift+Enter for new line)"
      : "Test 'What if I played Bg5?' (add a free OpenRouter key in Settings for AI chat)";
  }

  if (aiEls.pillarsWrap) {
    if (!move && session.position) {
      if (aiEls.deepExplainBtn) aiEls.deepExplainBtn.classList.add("hidden");
      const activeFen = session.getCurrentFen();
      const posEval = session.posEvalCache.get(activeFen) || (!session.sandbox && session.position.evalData) || null;
      const topLine = posEval?.lines?.[0];
      const turnCap = activeFen.split(" ")[1] === "b" ? "Black" : "White";
      if (aiEls.modePill) {
        aiEls.modePill.textContent = hasKey ? "AI Coach" : "Stockfish Coach";
      }
      const evLabel = posEval ? formatEvalText(posEval.eval_cp, posEval.mate) : "Calculating...";
      const bestSummary = topLine
        ? `Top Stockfish move for ${turnCap}: **${topLine.move_san}** (${(topLine.line_san || []).slice(0, 4).join(" ")}).`
        : "Evaluating this position with Stockfish...";
      aiEls.pillarsWrap.innerHTML = `
        <div class="ccr-pillar instead">
          <span class="ccr-pillar-label">Position Insight · ${escapeHtml(evLabel)}</span>
          <div class="ccr-pillar-body">${renderRichCoachHtml(bestSummary)} Ask in Chat to explore threats, plans, or test moves like *"What if I played Nf3?"*.</div>
        </div>
      `;
    } else if (!move) {
      if (aiEls.deepExplainBtn) aiEls.deepExplainBtn.classList.add("hidden");
      aiEls.pillarsWrap.innerHTML = `<div class="ccr-pillar"><span class="ccr-pillar-label">Position Insight</span><div class="ccr-pillar-body">Step to any move to inspect the 4-pillar Stockfish &amp; AI breakdown.</div></div>`;
    } else {
      const cached = session.explanations.get(move.ply);
      const det = move.facts?.deterministic_explanation;
      const exp = cached?.explanation || (det ? { ...det, mode: "deterministic" } : null);
      if (aiEls.deepExplainBtn) {
        if (exp?.mode === "llm") {
          aiEls.deepExplainBtn.classList.add("hidden");
          aiEls.deepExplainBtn.disabled = false;
        } else {
          aiEls.deepExplainBtn.classList.remove("hidden");
          aiEls.deepExplainBtn.disabled = Boolean(controller.latestExplainLoading && hasKey);
          aiEls.deepExplainBtn.textContent =
            controller.latestExplainLoading && hasKey ? "✨ Explaining..." : "✨ Explain with AI";
        }
      }
      if (aiEls.modePill) {
        aiEls.modePill.textContent =
          controller.latestExplainLoading && hasKey
            ? "Refining AI..."
            : exp?.mode === "llm"
              ? exp.model || "AI Coach"
              : "Stockfish Facts";
      }
      if (exp) {
        aiEls.pillarsWrap.innerHTML = `
          <div class="ccr-pillar hurts">
            <span class="ccr-pillar-label">Why It Hurts / Works</span>
            <div class="ccr-pillar-body">${renderRichCoachHtml(exp.why_it_hurts)}</div>
          </div>
          <div class="ccr-pillar leads">
            <span class="ccr-pillar-label">What It Leads To</span>
            <div class="ccr-pillar-body">${renderRichCoachHtml(exp.what_it_leads_to)}</div>
          </div>
          <div class="ccr-pillar instead">
            <span class="ccr-pillar-label">What To Play Instead</span>
            <div class="ccr-pillar-body">${renderRichCoachHtml(exp.what_to_play_instead)}</div>
          </div>
          <div class="ccr-pillar lesson">
            <span class="ccr-pillar-label">Learning Moment</span>
            <div class="ccr-pillar-body">${renderRichCoachHtml(exp.learning_moment)}</div>
          </div>
        `;
      }
    }
  }

  if (aiEls.linesList && aiEls.linesStatus) {
    const kind = controller.latestLinesKind;
    const payload = controller.latestLinesPayload;
    if (kind === "lines_loading") {
      aiEls.linesStatus.textContent = "Calculating...";
      aiEls.linesList.innerHTML = `<p class="muted">Running Stockfish MultiPV=3...</p>`;
    } else if (kind === "lines_error") {
      aiEls.linesStatus.textContent = "Error";
      aiEls.linesList.innerHTML = `<p class="muted">${escapeHtml(payload)}</p>`;
    } else {
      const lines = payload?.lines || [];
      aiEls.linesStatus.textContent = payload?.outcome_text || "MultiPV=3";
      aiEls.linesList.innerHTML = "";
      lines.slice(0, 3).forEach((line) => {
        const row = document.createElement("div");
        row.className = "ccr-line-row";
        const ev = formatEvalText(line.eval_cp, line.mate);
        row.innerHTML = `
          <span class="ccr-line-ev ${ev.startsWith("-") ? "neg" : ""}">${ev}</span>
          <span class="ccr-line-mv">${(line.line_san || [line.move_san]).map(toFigurineHtml).join("  ")}</span>
        `;
        row.addEventListener("click", () => {
          if (line.move_uci) session.handleBoardMove(line.move_uci);
        });
        aiEls.linesList.appendChild(row);
      });
    }
  }
}

export function renderPracticeAndSandbox(slotEl, controller) {
  if (!slotEl) return;
  const session = controller.session;
  const pieces = [];

  if (controller.practiceSetupOpen) {
    const move = session.getCurrentMove();
    const moveDesc = move ? `from ${formatMoveLabel(move.move_number, move.color, move.san)}` : "from this position";
    pieces.push(`
      <div class="ccr-practice-setup">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong>🤖 Practice ${escapeHtml(moveDesc)} vs Bot</strong>
          <button type="button" class="cc-btn cc-btn-xs" data-ps="cancel">Cancel</button>
        </div>
        <div class="ccr-elo-grid">
          ${BOT_TIERS.map(
            (t) => `<button type="button" class="ccr-elo-card ${controller.selectedPracticeTier.tag === t.tag ? "active" : ""}" data-elo="${t.tag}"><strong>${t.tag}</strong><span class="muted">${t.label}</span></button>`
          ).join("")}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div class="ccr-side-toggle">
            <button type="button" class="ccr-side-btn ${controller.selectedPracticeSide === "white" ? "active" : ""}" data-side="white">♔ White</button>
            <button type="button" class="ccr-side-btn ${controller.selectedPracticeSide === "black" ? "active" : ""}" data-side="black">♚ Black</button>
          </div>
          <button type="button" class="cc-btn cc-btn-xs cc-btn-green" data-ps="start">Start Practice &rarr;</button>
        </div>
      </div>
    `);
  }

  if (session.practice && session.practice.active) {
    const nodes = session.sandbox?.nodes?.slice(1) || [];
    const movesHtml = nodes.length
      ? nodes.map((n) => `<span class="move-chip">${toFigurineHtml(n.moveSan)}${n.byBot ? " 🤖" : ""}</span>`).join(" ")
      : `<span class="muted">Play a move on the board to begin!</span>`;
    pieces.push(`
      <div class="ccr-practice-hud">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>🤖 Playing vs ${escapeHtml(session.practice.eloLabel)} (${session.practice.userColor})</strong>
          <button type="button" class="cc-btn cc-btn-xs cc-btn-danger" data-ph="stop">↩ Stop Practice</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;">${movesHtml}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="cc-btn cc-btn-xs" data-ph="undo" ${nodes.length ? "" : "disabled"}>Undo</button>
          <button type="button" class="cc-btn cc-btn-xs cc-btn-green" data-ph="explain" ${nodes.length ? "" : "disabled"}>💡 Explain My Move</button>
          <button type="button" class="cc-btn cc-btn-xs" data-ph="elo">Change Elo</button>
        </div>
      </div>
    `);
  } else if (session.sandbox && session.sandbox.nodes.length > 1) {
    const lineHtml = session.sandbox.nodes
      .slice(1)
      .map((n) => `<span class="move-chip">${toFigurineHtml(n.moveSan)}</span>`)
      .join(" ");
    pieces.push(`
      <div class="ccr-sandbox-bar">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="ccr-sb-tag">WHAT-IF</span>
          ${lineHtml}
        </div>
        <div style="display:flex;gap:5px;">
          <button type="button" class="cc-btn cc-btn-xs" data-sb="undo">Undo</button>
          <button type="button" class="cc-btn cc-btn-xs cc-btn-green" data-sb="explain">💡 Explain</button>
          <button type="button" class="cc-btn cc-btn-xs cc-btn-danger" data-sb="exit">↩ Game</button>
        </div>
      </div>
    `);
  }

  if (controller.sandboxExplainState) {
    pieces.push(`
      <div class="ccr-practice-setup" style="border-color:var(--ccr-green);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong>${controller.sandboxExplainState.titleHtml}</strong>
          <button type="button" class="cc-btn cc-btn-xs" data-sb="close-exp">Close</button>
        </div>
        <div style="font-size:0.8rem;">${controller.sandboxExplainState.bodyHtml}</div>
      </div>
    `);
  }

  slotEl.innerHTML = pieces.join("");

  slotEl.querySelector('[data-ps="cancel"]')?.addEventListener("click", () => controller.closePracticeSetup());
  slotEl.querySelector('[data-ps="start"]')?.addEventListener("click", () => controller.launchPracticeMatch());
  slotEl.querySelectorAll("[data-elo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = BOT_TIERS.find((t) => t.tag === btn.dataset.elo);
      if (found) {
        controller.selectedPracticeTier = found;
        renderPracticeAndSandbox(slotEl, controller);
      }
    });
  });
  slotEl.querySelectorAll("[data-side]").forEach((btn) => {
    btn.addEventListener("click", () => {
      controller.selectedPracticeSide = btn.dataset.side;
      renderPracticeAndSandbox(slotEl, controller);
    });
  });

  slotEl.querySelector('[data-ph="stop"]')?.addEventListener("click", () => session.stopPracticeAndReturn());
  slotEl.querySelector('[data-ph="undo"]')?.addEventListener("click", () => session.undoSandboxMove(true));
  slotEl.querySelector('[data-ph="explain"]')?.addEventListener("click", () => controller.explainLastSandboxMove());
  slotEl.querySelector('[data-ph="elo"]')?.addEventListener("click", () => controller.openPracticeSetup());

  slotEl.querySelector('[data-sb="undo"]')?.addEventListener("click", () => session.undoSandboxMove(false));
  slotEl.querySelector('[data-sb="explain"]')?.addEventListener("click", () => controller.explainLastSandboxMove());
  slotEl.querySelector('[data-sb="exit"]')?.addEventListener("click", () => session.exitSandbox());
  slotEl.querySelector('[data-sb="close-exp"]')?.addEventListener("click", () => {
    controller.sandboxExplainState = null;
    renderPracticeAndSandbox(slotEl, controller);
  });
}

export function bindReviewKeyboard(controller, { onToggleAi } = {}) {
  document.addEventListener("keydown", (e) => {
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      controller.stepMain(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      controller.stepMain(1);
    } else if (e.key === " ") {
      e.preventDefault();
      controller.jumpKeyMoment(1);
    } else if (e.key === "Home") {
      controller.goToPly(0);
    } else if (e.key === "End") {
      controller.goToPly(controller.session.review?.moves?.length || 0);
    } else if (e.key === "f" || e.key === "F") {
      controller.toggleFlip();
    } else if (e.key === "d" || e.key === "D") {
      controller.toggleDrawMode();
    } else if (e.key === "e" || e.key === "E") {
      controller.triggerExplain();
    } else if (e.key === "b" || e.key === "B") {
      controller.triggerBest();
    } else if ((e.key === "a" || e.key === "A") && onToggleAi) {
      onToggleAi();
    } else if (e.key === "Escape") {
      if (controller.editBoardActive) controller.toggleEditBoard(false);
      if (controller.boardView.drawMode) controller.toggleDrawMode(false);
      controller.boardView.clearSelection();
      controller.boardView.clearAnnotations();
      controller.closePracticeSetup();
    }
  });
}
