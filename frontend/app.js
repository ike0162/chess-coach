import { ChessBoardView } from "/static/board.js?v=3";
import { browserEngine } from "/static/browser_engine.js?v=2";
import { initLayoutResizer } from "/static/layout_resizer.js?v=4";
import {
  BOT_TIERS,
  CLS_META,
  CLS_ORDER,
  ChesscomSession,
  PHASE_ICONS,
  SAMPLE_GAMES,
  bindSharedModals,
  computeMaterialFromFen,
  formatEvalText,
  formatMoveLabel,
  formatMoveLabelHtml,
  getClassificationCounts,
  getKeyMoments,
  getPhaseStats,
  getRatingEstimates,
  getUserSettings,
  renderChesscomEvalChart,
  renderClsBadgeHtml,
  renderRichCoachHtml,
  toFigurine,
  toFigurineHtml,
} from "/static/chesscom_core.js?v=8";

const els = {
  statusLine: document.getElementById("status-line"),
  progressBanner: document.getElementById("progress-banner"),
  progressStage: document.getElementById("progress-stage"),
  progressCount: document.getElementById("progress-count"),
  progressFill: document.getElementById("progress-fill"),
  emptyState: document.getElementById("empty-state"),
  btnLoadOpera: document.getElementById("btn-load-opera"),
  btnLoadItalian: document.getElementById("btn-load-italian"),
  studio: document.getElementById("p2-studio"),
  wName: document.getElementById("p2-w-name"),
  wAcc: document.getElementById("p2-w-acc"),
  wRat: document.getElementById("p2-w-rat"),
  bName: document.getElementById("p2-b-name"),
  bAcc: document.getElementById("p2-b-acc"),
  bRat: document.getElementById("p2-b-rat"),
  phaseMinis: document.getElementById("p2-phase-minis"),
  tallyTable: document.getElementById("p2-tally-table"),
  evalChart: document.getElementById("p2-eval-chart"),
  railMoments: document.getElementById("rail-moments"),
  railMoves: document.getElementById("rail-moves"),
  momentsFeed: document.getElementById("p2-moments-feed"),
  filterPills: document.getElementById("p2-filter-pills"),
  movesList: document.getElementById("p2-moves-list"),
  topAvatar: document.getElementById("top-avatar"),
  topName: document.getElementById("top-player-name"),
  topElo: document.getElementById("top-player-elo"),
  topCaptured: document.getElementById("top-captured"),
  topAdv: document.getElementById("top-adv"),
  topAcc: document.getElementById("top-player-acc"),
  bottomAvatar: document.getElementById("bottom-avatar"),
  bottomName: document.getElementById("bottom-player-name"),
  bottomElo: document.getElementById("bottom-player-elo"),
  bottomCaptured: document.getElementById("bottom-captured"),
  bottomAdv: document.getElementById("bottom-adv"),
  bottomAcc: document.getElementById("bottom-player-acc"),
  evalBarBlack: document.getElementById("eval-bar-black"),
  evalScoreLabel: document.getElementById("eval-score-label"),
  boardContainer: document.getElementById("chessboard"),
  retryBox: document.getElementById("p2-retry-box"),
  retryTitle: document.getElementById("p2-retry-title"),
  retryMsg: document.getElementById("p2-retry-msg"),
  btnRetryHint: document.getElementById("btn-retry-hint"),
  btnRetrySolution: document.getElementById("btn-retry-solution"),
  btnRetryExit: document.getElementById("btn-retry-exit"),
  walkthroughCard: document.getElementById("p2-walkthrough-card"),
  wtBadge: document.getElementById("p2-wt-badge"),
  wtTitle: document.getElementById("p2-wt-title"),
  wtCounter: document.getElementById("p2-wt-counter"),
  wtSteps: document.getElementById("p2-wt-steps"),
  wtNarration: document.getElementById("p2-wt-narration"),
  btnWtAskAi: document.getElementById("btn-wt-ask-ai"),
  btnVarPrev: document.getElementById("btn-var-prev"),
  btnVarAutoplay: document.getElementById("btn-var-autoplay"),
  btnVarNext: document.getElementById("btn-var-next"),
  btnVarExit: document.getElementById("btn-var-exit"),
  practiceSetup: document.getElementById("p2-practice-setup"),
  psSub: document.getElementById("p2-ps-sub"),
  eloGrid: document.getElementById("p2-elo-grid"),
  btnPsCancel: document.getElementById("btn-ps-cancel"),
  btnPsStart: document.getElementById("btn-ps-start"),
  practiceHud: document.getElementById("p2-practice-hud"),
  phTitle: document.getElementById("p2-ph-title"),
  phAnchor: document.getElementById("p2-ph-anchor"),
  phMoves: document.getElementById("p2-ph-moves"),
  btnPracticeStop: document.getElementById("btn-practice-stop"),
  btnPhUndo: document.getElementById("btn-ph-undo"),
  btnPhExplain: document.getElementById("btn-ph-explain"),
  btnPhChangeElo: document.getElementById("btn-ph-change-elo"),
  sandboxBar: document.getElementById("sandbox-bar"),
  sandboxLine: document.getElementById("sandbox-line"),
  btnSandboxUndo: document.getElementById("btn-sandbox-undo"),
  btnSandboxExplain: document.getElementById("btn-sandbox-explain"),
  btnSandboxExit: document.getElementById("btn-sandbox-exit"),
  sandboxExplainCard: document.getElementById("sandbox-explain-card"),
  sandboxExplainTitle: document.getElementById("sandbox-explain-title"),
  sandboxExplainText: document.getElementById("sandbox-explain-text"),
  closeSandboxExplain: document.getElementById("close-sandbox-explain"),
  btnFirst: document.getElementById("btn-first"),
  btnPrev: document.getElementById("btn-prev"),
  btnNext: document.getElementById("btn-next"),
  btnLast: document.getElementById("btn-last"),
  btnFlip: document.getElementById("btn-flip"),
  btnDrawMode: document.getElementById("btn-draw-mode"),
  btnClearDraw: document.getElementById("btn-clear-draw"),
  turnPill: document.getElementById("turn-pill"),
  btnPracticeOpen: document.getElementById("btn-practice-open"),
  clsBadge: document.getElementById("p2-cls-badge"),
  moveLabel: document.getElementById("p2-move-label"),
  evalShift: document.getElementById("p2-eval-shift"),
  modePill: document.getElementById("p2-mode-pill"),
  btnExplain1by1: document.getElementById("btn-explain-1by1"),
  btnBest1by1: document.getElementById("btn-best-1by1"),
  btnRetryMove: document.getElementById("btn-retry-move"),
  btnNextKey: document.getElementById("btn-next-key"),
  bestCallout: document.getElementById("p2-best-callout"),
  bestTitle: document.getElementById("p2-best-title"),
  bestWhy: document.getElementById("p2-best-why"),
  btnBestPreview: document.getElementById("btn-best-preview"),
  notice: document.getElementById("p2-notice"),
  headline: document.getElementById("p2-headline"),
  why: document.getElementById("p2-why"),
  leads: document.getElementById("p2-leads"),
  instead: document.getElementById("p2-instead"),
  lesson: document.getElementById("p2-lesson"),
  linesStatus: document.getElementById("p2-lines-status"),
  linesList: document.getElementById("p2-lines-list"),
  factsJson: document.getElementById("p2-facts-json"),
  chatThread: document.getElementById("p2-chat-thread"),
  chatForm: document.getElementById("p2-chat-form"),
  chatInput: document.getElementById("p2-chat-input"),
};

let activeFilterCls = "ALL";
let selectedPracticeTier = BOT_TIERS[3]; // Club (1000)
let selectedPracticeSide = "white";

function renderStatusLine() {
  const h = session.health;
  const us = getUserSettings();
  const engineLabel = `Browser Stockfish (${browserEngine.resolveWorkerCount(us.wasm_workers)}w)`;
  const timing = session.lastAnalysisTiming;
  const timingText = timing
    ? timing.cached
      ? " • cached"
      : timing.refining
        ? ` • ${timing.interactiveSeconds}s (refining...)`
        : ` • ${timing.seconds}s`
    : "";
  const aiLabel = us.openrouter_api_key
    ? `BYOK: ${us.openrouter_model || "custom"}`
    : h?.openrouter_configured
      ? us.openrouter_model || h.openrouter_model
      : "Engine-verified AI";
  els.statusLine.textContent = `${engineLabel}${timingText} • ${aiLabel}`;
}

const session = new ChesscomSession({
  onProgress: ({ active, stage, progress, total, pct, error }) => {
    if (error) {
      els.progressBanner.classList.add("hidden");
      alert(error);
      return;
    }
    if (active) {
      els.progressBanner.classList.remove("hidden");
      els.progressStage.textContent = stage || "Analyzing...";
      els.progressCount.textContent = total ? `${progress} / ${total}` : "";
      els.progressFill.style.width = `${pct || 10}%`;
    } else {
      els.progressFill.style.width = "100%";
      setTimeout(() => els.progressBanner.classList.add("hidden"), 250);
    }
  },
  onUpdate: (kind, payload) => {
    if (kind === "health") {
      renderStatusLine();
      return;
    }
    if (kind === "empty") {
      els.emptyState.classList.remove("hidden");
      els.studio.classList.add("hidden");
      return;
    }
    if (kind === "review") {
      renderStatusLine();
      els.emptyState.classList.add("hidden");
      els.studio.classList.remove("hidden");
      els.practiceSetup.classList.add("hidden");
      activeFilterCls = "ALL";
      renderLeftScoreboard();
      renderFilterPills();
      renderMomentsFeed();
      renderMovesList();
      requestAnimationFrame(() => {
        layoutResizer.applyLayout();
        renderChart();
      });
      return;
    }
    if (kind === "review_refined") {
      renderStatusLine();
      renderLeftScoreboard();
      renderFilterPills();
      renderMomentsFeed();
      renderMovesList();
      renderChart();
      renderBoardAndBars();
      renderCoPilotHeader();
      return;
    }
    if (
      kind === "ply" ||
      kind === "variation" ||
      kind === "sandbox" ||
      kind === "retry" ||
      kind === "practice"
    ) {
      if (kind === "ply" || kind === "variation" || kind === "retry") {
        els.practiceSetup.classList.add("hidden");
      }
      renderBoardAndBars();
      renderWalkthroughCard();
      renderPracticeHud();
      renderChart();
      renderMomentsFeed();
      renderMovesList();
      renderCoPilotHeader();
      renderRetryBanner();
      if (kind === "ply") {
        els.chatThread.innerHTML = "";
        els.sandboxExplainCard.classList.add("hidden");
      }
      return;
    }
    if (kind === "explanation" || kind === "explanation_loading" || kind === "explanation_error") {
      renderCoPilotHeader();
      renderCoPilotLesson(kind === "explanation_loading", kind === "explanation_error" ? payload : null);
      return;
    }
    if (kind === "lines" || kind === "lines_loading" || kind === "lines_error") {
      renderEngineLines(kind, payload);
      return;
    }
    if (kind === "retry_illegal") {
      els.retryMsg.textContent = "That move is not legal in this position.";
    }
    if (kind === "practice_gameover") {
      els.phTitle.textContent = `Match Over — ${payload || "Game ended"}`;
    }
  },
});

const boardView = new ChessBoardView(els.boardContainer, {
  onSquareMove: (uci) => {
    session.handleBoardMove(uci);
  },
  onAnnotationsChange: (hasAny) => {
    els.btnClearDraw.classList.toggle("hidden", !hasAny);
  },
});

bindSharedModals(session);

const layoutResizer = initLayoutResizer({
  studioEl: els.studio,
  centerStageEl: document.querySelector(".p2-center-stage"),
  copilotColEl: document.querySelector(".p2-copilot-col"),
  verdictHeaderEl: document.querySelector(".p2-verdict-header"),
  noticeEl: els.notice,
  evalChartEl: els.evalChart,
  topbarResetBtn: document.getElementById("btn-reset-layout"),
  settingsResetBtn: document.getElementById("btn-settings-reset-layout"),
  onChartResize: () => renderChart(),
});

function renderEloGrid() {
  els.eloGrid.innerHTML = "";
  BOT_TIERS.forEach((tier) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isSel = selectedPracticeTier.tag === tier.tag;
    btn.className = `p2-elo-card ${isSel ? "active" : ""}`;
    btn.innerHTML = `<strong>${tier.tag}</strong><span>${tier.label}</span>`;
    btn.addEventListener("click", () => {
      selectedPracticeTier = tier;
      renderEloGrid();
    });
    els.eloGrid.appendChild(btn);
  });
}

function renderSideToggle() {
  document.querySelectorAll(".p2-side-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.side === selectedPracticeSide);
  });
}

function openPracticeSetupPanel() {
  const fen = session.getCurrentFen();
  const turn = fen.split(" ")[1] === "b" ? "black" : "white";
  if (!session.practice?.active) {
    selectedPracticeSide = turn;
  }
  const move = session.getCurrentMove();
  const moveDesc = move
    ? `from ${formatMoveLabel(move.move_number, move.color, move.san)}`
    : "from the current board";
  els.psSub.textContent = `Play ${moveDesc} against a Stockfish bot. Your game review stays saved—stop and return anytime.`;
  renderEloGrid();
  renderSideToggle();
  els.practiceSetup.classList.remove("hidden");
}

function renderLeftScoreboard() {
  const r = session.review;
  if (!r) return;
  const h = r.headers || {};
  const rat = getRatingEstimates(r);
  els.wName.textContent = h.White || "White";
  els.wAcc.textContent = `${r.white_accuracy}%`;
  els.wRat.textContent = `Est. ${rat.white}`;
  els.bName.textContent = h.Black || "Black";
  els.bAcc.textContent = `${r.black_accuracy}%`;
  els.bRat.textContent = `Est. ${rat.black}`;

  const phases = getPhaseStats(r);
  els.phaseMinis.innerHTML = "";
  ["opening", "middlegame", "endgame"].forEach((ph) => {
    const targetSide = r.player_color === "black" ? "black" : "white";
    const info = phases[targetSide]?.[ph] || {};
    const icon = info.grade ? PHASE_ICONS[info.grade] : null;
    const dot = document.createElement("span");
    dot.className = "p2-phase-dot";
    dot.style.background = icon ? icon.color : "#3c3935";
    dot.title = `${ph}: ${info.accuracy ?? "N/A"}%`;
    dot.innerHTML = icon ? icon.svg : "•";
    els.phaseMinis.appendChild(dot);
  });

  const counts = getClassificationCounts(r);
  els.tallyTable.innerHTML = "";
  CLS_ORDER.forEach((cls) => {
    const meta = CLS_META[cls];
    const row = document.createElement("div");
    row.className = "p2-tally-row";
    row.innerHTML = `
      <span class="p2-tally-cnt">${counts[cls].white}</span>
      <span class="p2-tally-lbl">${renderClsBadgeHtml(cls, "cls-badge-sm")}<span>${meta.label}</span></span>
      <span class="p2-tally-cnt">${counts[cls].black}</span>
    `;
    els.tallyTable.appendChild(row);
  });
}

function renderChart() {
  if (!session.review) return;
  const w = Math.max(200, Math.round(els.evalChart.clientWidth || 270));
  const h = Math.max(52, Math.round(els.evalChart.clientHeight || 86));
  renderChesscomEvalChart(
    els.evalChart,
    session.review.moves,
    session.ply,
    (p) => session.goToPly(p),
    { width: w, height: h }
  );
}

function renderMomentsFeed() {
  if (!session.review) return;
  const moments = getKeyMoments(session.review);
  els.momentsFeed.innerHTML = "";
  if (!moments.length) {
    els.momentsFeed.innerHTML = `<p class="muted">No critical mistakes or brilliancies flagged — very clean game!</p>`;
    return;
  }
  moments.forEach((m) => {
    const meta = CLS_META[m.classification] || CLS_META.Good;
    const item = document.createElement("div");
    item.className = `p2-moment-item ${session.ply === m.ply && !session.sandbox ? "active" : ""}`;
    item.innerHTML = `
      <div class="p2-moment-left">
        ${renderClsBadgeHtml(m.classification)}
        <div>
          <div class="p2-moment-move">${formatMoveLabelHtml(m.move_number, m.color, m.san)} <span class="muted">(${meta.label})</span></div>
          <div class="p2-moment-sub">${m.best_move_san !== m.san ? `Best: ${toFigurineHtml(m.best_move_san)}` : "Top engine choice"}</div>
        </div>
      </div>
      <span class="muted">${formatEvalText(m.eval_after_cp, m.mate_after)}</span>
    `;
    item.addEventListener("click", () => session.goToPly(m.ply));
    els.momentsFeed.appendChild(item);
  });
}

function renderFilterPills() {
  if (!session.review) return;
  const counts = getClassificationCounts(session.review);
  els.filterPills.innerHTML = "";
  const makePill = (key, label) => {
    const btn = document.createElement("button");
    btn.className = `p2-filter-pill ${activeFilterCls === key ? "active" : ""}`;
    btn.textContent = label;
    btn.addEventListener("click", () => {
      activeFilterCls = key;
      renderFilterPills();
      renderMovesList();
    });
    els.filterPills.appendChild(btn);
  };
  makePill("ALL", "All");
  CLS_ORDER.forEach((cls) => {
    const total = counts[cls].white + counts[cls].black;
    if (total > 0) makePill(cls, `${CLS_META[cls].label} (${total})`);
  });
}

function renderMovesList() {
  if (!session.review) return;
  els.movesList.innerHTML = "";
  const moves = session.review.moves || [];

  if (activeFilterCls !== "ALL") {
    moves
      .filter((m) => m.classification === activeFilterCls)
      .forEach((m) => {
        const cell = document.createElement("div");
        cell.className = `p2-move-cell ${session.ply === m.ply ? "active" : ""}`;
        cell.style.marginBottom = "4px";
        cell.innerHTML = `${renderClsBadgeHtml(m.classification, "cls-badge-sm")}<span>${formatMoveLabelHtml(m.move_number, m.color, m.san)}</span>`;
        cell.addEventListener("click", () => session.goToPly(m.ply));
        els.movesList.appendChild(cell);
      });
    return;
  }

  for (let i = 0; i < moves.length; i += 2) {
    const w = moves[i];
    const b = moves[i + 1];
    const row = document.createElement("div");
    row.className = "p2-move-row";
    const num = document.createElement("div");
    num.className = "p2-move-num";
    num.textContent = `${w.move_number}.`;
    row.appendChild(num);

    const makeCell = (m) => {
      const c = document.createElement("div");
      c.className = `p2-move-cell ${session.ply === m.ply && !session.sandbox ? "active" : ""}`;
      c.innerHTML = `${renderClsBadgeHtml(m.classification, "cls-badge-sm")}<span>${toFigurineHtml(m.san)}</span>`;
      c.addEventListener("click", () => session.goToPly(m.ply));
      return c;
    };
    row.appendChild(makeCell(w));
    row.appendChild(b ? makeCell(b) : document.createElement("div"));
    els.movesList.appendChild(row);
  }
}

function renderBoardAndBars() {
  const spec = session.getBoardRenderSpec();
  boardView.setState(spec);

  const turn = spec.fen.split(" ")[1] === "b" ? "black" : "white";
  els.turnPill.textContent = turn === "white" ? "White" : "Black";
  els.turnPill.className = `cc-turn-pill ${turn}`;

  let wp = 50;
  let scoreText = "0.0";
  if (session.sandbox && session.sandbox.nodes.length > 0) {
    const last = session.sandbox.nodes[session.sandbox.nodes.length - 1];
    if (last.evalData) {
      wp = last.evalData.win_prob_white;
      scoreText = formatEvalText(last.evalData.eval_cp, last.evalData.mate);
    }
  } else if (session.variation && session.variation.kind === "best" && session.variation.idx === 1) {
    const rm = session.variation.moveRef;
    const isW = rm.color === "white";
    wp = rm.win_prob_before;
    scoreText = formatEvalText(rm.eval_before_cp, rm.mate_before);
    if (!isW && wp === undefined) wp = 50;
  } else {
    const m = session.getCurrentMove();
    if (m) {
      wp = m.win_prob_after;
      scoreText = formatEvalText(m.eval_after_cp, m.mate_after);
    }
  }
  const blackPct = session.flipped ? wp : 100 - wp;
  els.evalBarBlack.style.height = `${Math.max(4, Math.min(96, blackPct))}%`;
  els.evalScoreLabel.textContent = scoreText;

  const h = session.review?.headers || {};
  const mat = computeMaterialFromFen(spec.fen);
  const white = {
    name: h.White || "White",
    elo: h.WhiteElo ? `(${h.WhiteElo})` : "",
    acc: session.review ? `${session.review.white_accuracy}%` : "",
    captured: mat.whiteCaptured,
    adv: mat.whiteAdv,
    color: "white",
    letter: "W",
  };
  const black = {
    name: h.Black || "Black",
    elo: h.BlackElo ? `(${h.BlackElo})` : "",
    acc: session.review ? `${session.review.black_accuracy}%` : "",
    captured: mat.blackCaptured,
    adv: mat.blackAdv,
    color: "black",
    letter: "B",
  };
  const top = session.flipped ? white : black;
  const bottom = session.flipped ? black : white;

  els.topAvatar.className = `cc-avatar-sq ${top.color}`;
  els.topAvatar.textContent = top.letter;
  els.topName.textContent = top.name;
  els.topElo.textContent = top.elo;
  els.topCaptured.textContent = top.captured;
  els.topAdv.textContent = top.adv > 0 ? `+${top.adv}` : "";
  els.topAdv.classList.toggle("hidden", top.adv <= 0);
  els.topAcc.textContent = top.acc ? `${top.acc} acc` : "";
  els.topAcc.classList.toggle("hidden", !top.acc);

  els.bottomAvatar.className = `cc-avatar-sq ${bottom.color}`;
  els.bottomAvatar.textContent = bottom.letter;
  els.bottomName.textContent = bottom.name;
  els.bottomElo.textContent = bottom.elo;
  els.bottomCaptured.textContent = bottom.captured;
  els.bottomAdv.textContent = bottom.adv > 0 ? `+${bottom.adv}` : "";
  els.bottomAdv.classList.toggle("hidden", bottom.adv <= 0);
  els.bottomAcc.textContent = bottom.acc ? `${bottom.acc} acc` : "";
  els.bottomAcc.classList.toggle("hidden", !bottom.acc);

  // Free Sandbox bar (only shown when NOT in a guided Practice Match)
  if (session.sandbox && session.sandbox.nodes.length > 1 && !session.practice?.active) {
    els.sandboxBar.classList.remove("hidden");
    els.sandboxLine.innerHTML = session.sandbox.nodes
      .slice(1)
      .map((n) => `<span class="move-chip">${toFigurineHtml(n.moveSan)}</span>`)
      .join(" ");
  } else {
    els.sandboxBar.classList.add("hidden");
  }
}

function renderWalkthroughCard() {
  const v = session.variation;
  if (!v) {
    els.walkthroughCard.classList.add("hidden");
    return;
  }
  els.walkthroughCard.classList.remove("hidden", "best-mode");
  const isExplain = v.kind === "explain";
  if (!isExplain) els.walkthroughCard.classList.add("best-mode");

  els.wtBadge.className = `p2-wt-badge ${isExplain ? "explain" : "best"}`;
  els.wtBadge.textContent = isExplain ? "💡 EXPLAINING WHY IT HURTS" : "★ BEST MOVE + WHY";
  els.wtTitle.textContent = v.label;
  els.wtCounter.textContent = `Step ${v.idx} of ${v.movesUci.length}`;

  // Step pills (1-by-1)
  els.wtSteps.innerHTML = "";
  if (isExplain) {
    const startBtn = document.createElement("button");
    startBtn.className = `p2-wt-step-pill ${v.idx === 0 ? "active" : "played"}`;
    startBtn.textContent = "0 · Setup";
    startBtn.addEventListener("click", () => session.jumpVariationStep(0));
    els.wtSteps.appendChild(startBtn);
  }

  v.stepsMeta.forEach((step, i) => {
    const stepNum = i + 1;
    const btn = document.createElement("button");
    const cls = v.idx === stepNum ? "active" : stepNum < v.idx ? "played" : "";
    btn.className = `p2-wt-step-pill ${cls}`;
    btn.innerHTML = `<span>${stepNum}.</span> ${toFigurineHtml(step.san)}`;
    btn.addEventListener("click", () => session.jumpVariationStep(stepNum));
    els.wtSteps.appendChild(btn);
  });

  // Active Step Narration
  let narrationText = v.introText;
  if (v.idx > 0 && v.stepsMeta[v.idx - 1]) {
    narrationText = v.stepsMeta[v.idx - 1].narration;
  }
  els.wtNarration.innerHTML = renderRichCoachHtml(narrationText);

  els.btnVarPrev.disabled = v.idx <= (isExplain ? 0 : 1);
  els.btnVarNext.disabled = v.idx >= v.movesUci.length;
  els.btnVarAutoplay.textContent = v.isAutoPlaying ? "⏸ Pause" : "▶ Auto-Play";
}

function renderPracticeHud() {
  const p = session.practice;
  if (!p || !p.active) {
    els.practiceHud.classList.add("hidden");
    return;
  }
  els.practiceHud.classList.remove("hidden");
  const anchorMove =
    session.review && p.anchorPly > 0 ? session.review.moves[p.anchorPly - 1] : null;
  els.phTitle.textContent = `Playing vs ${p.eloLabel} as ${p.userColor === "white" ? "White" : "Black"}`;
  els.phAnchor.textContent = anchorMove
    ? `• From ${formatMoveLabel(anchorMove.move_number, anchorMove.color, anchorMove.san)}`
    : "• From start";

  const nodes = session.sandbox?.nodes?.slice(1) || [];
  if (!nodes.length) {
    els.phMoves.innerHTML = `<span class="muted">Make a move on the board to begin!</span>`;
  } else {
    els.phMoves.innerHTML = nodes
      .map(
        (n) =>
          `<span class="move-chip">${toFigurineHtml(n.moveSan)}${n.byBot ? " 🤖" : ""}</span>`
      )
      .join("");
  }
  els.btnPhUndo.disabled = nodes.length === 0;
  els.btnPhExplain.disabled = nodes.length === 0;
}

function renderRetryBanner() {
  if (!session.retry || !session.retry.active) {
    els.retryBox.classList.add("hidden");
    return;
  }
  els.retryBox.classList.remove("hidden", "success", "wrong");
  const rm = session.retry.move;
  const side = rm.color === "white" ? "White" : "Black";
  if (!session.retry.result) {
    els.retryTitle.innerHTML = `Retry ${formatMoveLabelHtml(rm.move_number, rm.color, rm.san)} — Find a stronger move for ${side}`;
    els.retryMsg.textContent = session.retry.showHint
      ? `Hint: Consider moving your piece from ${rm.best_move_uci.slice(0, 2).toUpperCase()}.`
      : "Play your move directly on the board.";
  } else if (session.retry.solved) {
    els.retryBox.classList.add("success");
    els.retryTitle.innerHTML = `${toFigurineHtml(session.retry.result.candidate_san)} (${session.retry.result.classification}) — Great find!`;
    els.retryMsg.innerHTML = renderRichCoachHtml(session.retry.result.explanation);
  } else {
    els.retryBox.classList.add("wrong");
    els.retryTitle.innerHTML = `${toFigurineHtml(session.retry.result.candidate_san)} (${session.retry.result.classification}) — Not quite`;
    els.retryMsg.innerHTML = renderRichCoachHtml(session.retry.result.explanation);
  }
}

function renderCoPilotHeader() {
  const move = session.getCurrentMove();
  if (!move) {
    els.clsBadge.innerHTML = "";
    els.moveLabel.textContent = "Starting Position";
    els.evalShift.textContent = "Step forward or click any Key Moment on the left";
    els.btnExplain1by1.disabled = true;
    els.btnBest1by1.disabled = true;
    els.btnRetryMove.disabled = true;
    els.bestCallout.classList.add("hidden");
    return;
  }

  const meta = CLS_META[move.classification] || CLS_META.Good;
  els.clsBadge.innerHTML = renderClsBadgeHtml(move.classification, "cls-badge-lg");
  els.moveLabel.innerHTML = `${formatMoveLabelHtml(move.move_number, move.color, move.san)} <span>• ${meta.label}</span>`;
  els.evalShift.textContent = `Eval: ${formatEvalText(move.eval_before_cp, move.mate_before)} → ${formatEvalText(move.eval_after_cp, move.mate_after)}`;
  els.btnExplain1by1.disabled = !(move.refutation_line_uci && move.refutation_line_uci.length);
  els.btnBest1by1.disabled = !(move.best_line_uci && move.best_line_uci.length);
  els.btnRetryMove.disabled = false;

  // Always-On Best Move Callout (with WHY!)
  els.bestCallout.classList.remove("hidden", "already-best");
  const cachedExp = session.explanations.get(move.ply)?.explanation;
  const detExp = move.facts?.deterministic_explanation || {};
  const exp = cachedExp || detExp;
  const bestReasons = move.facts?.best_move_reasons || [];

  const isTopMove =
    move.uci === move.best_move_uci ||
    ["Best", "Book", "Brilliant", "Great"].includes(move.classification);

  if (isTopMove) {
    els.bestCallout.classList.add("already-best");
    els.bestTitle.innerHTML = `★ ${toFigurineHtml(move.san)} is the Best Move`;
    const whyTxt =
      exp.why_it_hurts ||
      (bestReasons.length ? `It ${bestReasons.slice(0, 2).join(" and ")}.` : "Matches Stockfish's top choice.");
    els.bestWhy.innerHTML = renderRichCoachHtml(whyTxt);
    els.btnBestPreview.textContent = "Walkthrough →";
  } else {
    const evalBest = formatEvalText(move.eval_before_cp, move.mate_before);
    const evalPlayed = formatEvalText(move.eval_after_cp, move.mate_after);
    els.bestTitle.innerHTML = `★ Best was ${toFigurineHtml(move.best_move_san)} <span class="muted">(${evalBest} vs ${evalPlayed})</span>`;
    const whyTxt =
      exp.what_to_play_instead ||
      (bestReasons.length
        ? `${move.best_move_san} ${bestReasons.slice(0, 2).join(" and ")}.`
        : `Play ${move.best_move_san} instead of ${move.san}.`);
    els.bestWhy.innerHTML = renderRichCoachHtml(whyTxt);
    els.btnBestPreview.textContent = "Preview 1-by-1 →";
  }
}

function renderCoPilotLesson(loading = false, errMsg = null) {
  const move = session.getCurrentMove();
  els.notice.classList.add("hidden");
  if (!move) {
    els.headline.textContent = "Starting Position";
    els.why.textContent = "Step to any move to inspect the grounded AI explanation.";
    els.leads.textContent = "—";
    els.instead.textContent = "—";
    els.lesson.textContent = "—";
    return;
  }

  const cached = session.explanations.get(move.ply);
  const det = move.facts?.deterministic_explanation;
  const exp = cached?.explanation || (det ? { ...det, mode: "deterministic" } : null);
  if (!exp) return;

  const hasAiKey = Boolean(session.health?.openrouter_configured || getUserSettings().openrouter_api_key);
  els.modePill.textContent =
    loading && hasAiKey
      ? "Refining with AI Coach..."
      : exp.mode === "llm"
      ? exp.model || "AI Coach"
      : "Engine-Verified";
  els.headline.textContent = exp.headline;
  els.why.innerHTML = renderRichCoachHtml(exp.why_it_hurts);
  els.leads.innerHTML = renderRichCoachHtml(exp.what_it_leads_to);
  els.instead.innerHTML = renderRichCoachHtml(exp.what_to_play_instead);
  els.lesson.innerHTML = renderRichCoachHtml(exp.learning_moment);
  els.factsJson.textContent = JSON.stringify(cached?.facts || move.facts || {}, null, 2);

  if (errMsg) {
    els.notice.textContent = errMsg;
    els.notice.classList.remove("hidden");
  } else if (exp.notice && !loading) {
    els.notice.textContent = exp.notice;
    els.notice.classList.remove("hidden");
  }
}

function renderEngineLines(kind, payload) {
  if (kind === "lines_loading") {
    els.linesStatus.textContent = "Calculating...";
    els.linesList.innerHTML = `<p class="muted">Running Stockfish MultiPV=3...</p>`;
    return;
  }
  if (kind === "lines_error") {
    els.linesStatus.textContent = "Error";
    els.linesList.innerHTML = `<p class="muted">${payload}</p>`;
    return;
  }
  const lines = payload?.lines || [];
  els.linesStatus.textContent = payload?.outcome_text || "MultiPV=3";
  els.linesList.innerHTML = "";
  lines.slice(0, 3).forEach((line) => {
    const row = document.createElement("div");
    row.className = "p2-line-row";
    const ev = formatEvalText(line.eval_cp, line.mate);
    row.innerHTML = `
      <span class="p2-line-ev ${ev.startsWith("-") ? "neg" : ""}">${ev}</span>
      <span class="p2-line-mv">${(line.line_san || [line.move_san]).map(toFigurineHtml).join("  ")}</span>
    `;
    row.addEventListener("click", () => {
      if (line.move_uci) {
        session.handleBoardMove(line.move_uci);
      }
    });
    els.linesList.appendChild(row);
  });
}

async function submitChat(q) {
  if (!q) return;
  const uMsg = document.createElement("div");
  uMsg.className = "cc-msg cc-msg-user";
  uMsg.textContent = q;
  els.chatThread.appendChild(uMsg);

  const cMsg = document.createElement("div");
  cMsg.className = "cc-msg cc-msg-coach";
  cMsg.textContent = "Thinking...";
  els.chatThread.appendChild(cMsg);
  els.chatThread.scrollTop = els.chatThread.scrollHeight;

  try {
    const res = await session.askCoach(q);
    cMsg.innerHTML = renderRichCoachHtml(res.answer);
  } catch (err) {
    cMsg.textContent = `Error: ${err.message}`;
  }
  els.chatThread.scrollTop = els.chatThread.scrollHeight;
}

async function explainLastSandboxOrPracticeMove() {
  els.sandboxExplainCard.classList.remove("hidden");
  els.sandboxExplainTitle.textContent = "Analyzing Your Move...";
  els.sandboxExplainText.textContent = "Running Stockfish + AI Coach...";
  try {
    const res = await session.explainLastSandboxMove();
    if (!res || !res.legal) {
      els.sandboxExplainText.textContent = res?.error || "Unable to evaluate.";
      return;
    }
    els.sandboxExplainTitle.innerHTML = `${renderClsBadgeHtml(res.classification, "cls-badge-sm")} ${toFigurineHtml(res.candidate_san)} (${res.classification})`;
    els.sandboxExplainText.innerHTML = renderRichCoachHtml(res.explanation);
  } catch (err) {
    els.sandboxExplainText.textContent = err.message;
  }
}

// Event Listeners
document.querySelectorAll(".p2-rail-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".p2-rail-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const target = btn.dataset.rail;
    els.railMoments.classList.toggle("hidden", target !== "moments");
    els.railMoves.classList.toggle("hidden", target !== "moves");
  });
});

document.querySelectorAll(".p2-side-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedPracticeSide = btn.dataset.side;
    renderSideToggle();
  });
});

els.btnLoadOpera.addEventListener("click", () => {
  session.analyzePgn(SAMPLE_GAMES.opera.pgn, SAMPLE_GAMES.opera.username).catch((e) => alert(e.message));
});
els.btnLoadItalian.addEventListener("click", () => {
  session.analyzePgn(SAMPLE_GAMES.italian.pgn, SAMPLE_GAMES.italian.username).catch((e) => alert(e.message));
});

els.btnFirst.addEventListener("click", () => session.goToPly(0));
els.btnPrev.addEventListener("click", () => {
  if (session.sandbox) session.undoSandboxMove(true);
  else if (session.variation) session.stepVariation(-1);
  else session.goToPly(session.ply - 1);
});
els.btnNext.addEventListener("click", () => {
  if (session.variation) session.stepVariation(1);
  else session.goToPly(session.ply + 1);
});
els.btnLast.addEventListener("click", () => session.goToPly(session.review?.moves.length || 0));
els.btnNextKey.addEventListener("click", () => {
  const crits = session.review?.critical_plies || [];
  const next = crits.find((p) => p > session.ply);
  if (next !== undefined) session.goToPly(next);
  else if (crits.length) session.goToPly(crits[0]);
  else session.goToPly(session.ply + 1);
});

els.btnFlip.addEventListener("click", () => {
  session.flipped = !session.flipped;
  renderBoardAndBars();
});

function toggleDrawMode(force = null) {
  const next = force === null ? !boardView.drawMode : Boolean(force);
  boardView.setDrawMode(next);
  els.btnDrawMode.classList.toggle("btn-draw-active", next);
  els.btnDrawMode.textContent = next ? "Drawing (D)" : "Draw (D)";
}
els.btnDrawMode.addEventListener("click", () => toggleDrawMode());
els.btnClearDraw.addEventListener("click", () => boardView.clearAnnotations());

// 1-by-1 Explain & Best Walkthroughs
els.btnExplain1by1.addEventListener("click", () => session.startVariation("explain"));
els.btnBest1by1.addEventListener("click", () => session.startVariation("best"));
els.btnBestPreview.addEventListener("click", () => session.startVariation("best"));
els.btnVarPrev.addEventListener("click", () => session.stepVariation(-1));
els.btnVarNext.addEventListener("click", () => session.stepVariation(1));
els.btnVarAutoplay.addEventListener("click", () => session.toggleVariationAutoPlay());
els.btnVarExit.addEventListener("click", () => session.exitVariation());
els.btnWtAskAi.addEventListener("click", () => {
  const v = session.variation;
  if (!v) return;
  const step = v.idx > 0 ? v.stepsMeta[v.idx - 1] : null;
  const q = step
    ? `In the ${v.kind === "best" ? "best line" : "refutation"}, explain step ${v.idx} (${step.san}) in plain English.`
    : `Explain why ${v.moveRef?.san || "this move"} creates a problem here.`;
  submitChat(q);
});

// Retry
els.btnRetryMove.addEventListener("click", () => session.startRetry());
els.btnRetryHint.addEventListener("click", () => session.triggerRetryHint());
els.btnRetrySolution.addEventListener("click", () => session.revealRetrySolution());
els.btnRetryExit.addEventListener("click", () => session.exitRetry());

// Intuitive Practice vs Bot
els.btnPracticeOpen.addEventListener("click", openPracticeSetupPanel);
els.btnPsCancel.addEventListener("click", () => els.practiceSetup.classList.add("hidden"));
els.btnPsStart.addEventListener("click", async () => {
  els.practiceSetup.classList.add("hidden");
  await session.startPracticeVsBot({
    elo: selectedPracticeTier.elo,
    eloLabel: `${selectedPracticeTier.label} (${selectedPracticeTier.tag})`,
    userColor: selectedPracticeSide,
  });
});
els.btnPracticeStop.addEventListener("click", () => session.stopPracticeAndReturn());
els.btnPhUndo.addEventListener("click", () => session.undoSandboxMove(true));
els.btnPhExplain.addEventListener("click", explainLastSandboxOrPracticeMove);
els.btnPhChangeElo.addEventListener("click", openPracticeSetupPanel);

// Free Sandbox
els.btnSandboxUndo.addEventListener("click", () => session.undoSandboxMove(false));
els.btnSandboxExit.addEventListener("click", () => session.exitSandbox());
els.btnSandboxExplain.addEventListener("click", explainLastSandboxOrPracticeMove);
els.closeSandboxExplain.addEventListener("click", () => els.sandboxExplainCard.classList.add("hidden"));

els.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = els.chatInput.value.trim();
  els.chatInput.value = "";
  submitChat(q);
});

document.querySelectorAll(".p2-chip").forEach((btn) => {
  btn.addEventListener("click", () => submitChat(btn.dataset.q));
});

document.addEventListener("keydown", (e) => {
  const tag = (document.activeElement?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if (document.activeElement?.matches(".p2-resizer, .p2-board-resizer")) return;
  if (e.key === "ArrowLeft") {
    if (session.sandbox) session.undoSandboxMove(true);
    else if (session.variation) session.stepVariation(-1);
    else session.goToPly(session.ply - 1);
  } else if (e.key === "ArrowRight") {
    if (session.variation) session.stepVariation(1);
    else if (!session.sandbox) session.goToPly(session.ply + 1);
  } else if (e.key === " ") {
    e.preventDefault();
    els.btnNextKey.click();
  } else if (e.key === "Home") {
    session.goToPly(0);
  } else if (e.key === "End") {
    session.goToPly(session.review?.moves.length || 0);
  } else if (e.key === "f" || e.key === "F") {
    els.btnFlip.click();
  } else if (e.key === "d" || e.key === "D") {
    toggleDrawMode();
  } else if (e.key === "Escape") {
    if (boardView.drawMode) toggleDrawMode(false);
    boardView.clearSelection();
    boardView.clearAnnotations();
    els.practiceSetup.classList.add("hidden");
  }
});

session.initFromUrlOrSession();
