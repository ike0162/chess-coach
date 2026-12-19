import {
  CLS_META,
  COACH_AVATAR_SVG,
  ReviewController,
  bindReviewKeyboard,
  escapeHtml,
  formatEvalText,
  formatMoveLabel,
  formatMoveLabelHtml,
  getKeyMoments,
  hasUserAiKey,
  renderActionBar,
  renderAiCoachPanel,
  renderChesscomEvalChart,
  renderClsBadgeHtml,
  renderCoachSpeechBubble,
  renderEmptyStarter,
  renderFilterChips,
  renderMovesTable,
  renderPositionView,
  renderPracticeAndSandbox,
  renderRichCoachHtml,
  renderSummaryReport,
  toFigurineHtml,
} from "/static/review_ui.js?v=4";
import {
  extractImageFromClipboard,
  extractImageFromDataTransfer,
  looksLikeFen,
  scanBoardImage,
} from "/static/fen_scanner.js?v=1";

const els = {
  main: document.getElementById("studio-main"),
  headerTitle: document.getElementById("header-title"),
  headerSub: document.getElementById("header-sub"),
  btnNextKey: document.getElementById("btn-next-key"),
  btnAiToggle: document.getElementById("btn-ai-toggle"),
  emptyView: document.getElementById("empty-view"),
  summaryView: document.getElementById("summary-view"),
  reviewView: document.getElementById("review-view"),
  positionView: document.getElementById("position-view"),
  openScanBtn: document.getElementById("open-scan-btn"),
  scanModal: document.getElementById("scan-modal"),
  scanDropzone: document.getElementById("scan-dropzone"),
  scanFileInput: document.getElementById("scan-file-input"),
  scanPreviewWrap: document.getElementById("scan-preview-wrap"),
  scanPreviewImg: document.getElementById("scan-preview-img"),
  scanStatus: document.getElementById("scan-status"),
  scanFenInput: document.getElementById("scan-fen-input"),
  scanFenLoadBtn: document.getElementById("scan-fen-load-btn"),
  globalDropOverlay: document.getElementById("global-drop-overlay"),
  scanToast: document.getElementById("scan-toast"),
  coachAvatar: document.getElementById("coach-avatar"),
  bubbleBadge: document.getElementById("bubble-badge"),
  bubbleTitle: document.getElementById("bubble-title"),
  bubbleEval: document.getElementById("bubble-eval"),
  bubbleBody: document.getElementById("bubble-body"),
  bubbleFoot: document.getElementById("bubble-foot"),
  actionBar: document.getElementById("action-bar"),
  tabMomentsBtn: document.getElementById("tab-moments"),
  tabMovesBtn: document.getElementById("tab-moves"),
  tabReportBtn: document.getElementById("tab-report"),
  paneMoments: document.getElementById("pane-moments"),
  paneMoves: document.getElementById("pane-moves"),
  paneReport: document.getElementById("pane-report"),
  filterChips: document.getElementById("filter-chips"),
  movesTableWrap: document.getElementById("moves-table-wrap"),
  evalChart: document.getElementById("eval-chart"),
  btnFirst: document.getElementById("btn-first"),
  btnPrev: document.getElementById("btn-prev"),
  btnNext: document.getElementById("btn-next"),
  btnLast: document.getElementById("btn-last"),
  btnFlip: document.getElementById("btn-flip"),
  btnDrawMode: document.getElementById("btn-draw-mode"),
  btnPractice: document.getElementById("btn-practice"),
  practiceSlot: document.getElementById("practice-slot"),
  aiPanel: document.getElementById("ai-panel"),
  aiHideBtn: document.getElementById("ai-hide"),
  aiMovePill: document.getElementById("ai-move-pill"),
  aiModePill: document.getElementById("ai-mode-pill"),
  aiTabChatBtn: document.getElementById("ai-tab-chat"),
  aiTabDeepBtn: document.getElementById("ai-tab-deep"),
  aiChatPane: document.getElementById("ai-chat-pane"),
  aiDeepPane: document.getElementById("ai-deep-pane"),
  aiNokey: document.getElementById("ai-nokey"),
  chatThread: document.getElementById("chat-thread"),
  chatClear: document.getElementById("chat-clear"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),
  stepAskChip: document.getElementById("step-ask-chip"),
  aiPillars: document.getElementById("ai-pillars"),
  linesStatus: document.getElementById("lines-status"),
  linesList: document.getElementById("lines-list"),
  deepExplainAi: document.getElementById("deep-explain-ai"),
  deepToChat: document.getElementById("deep-to-chat"),
};

if (els.coachAvatar) {
  els.coachAvatar.innerHTML = COACH_AVATAR_SVG;
}

let activeReviewTab = "moments"; // "moments" | "moves" | "report"
let activeAiTab = "chat"; // "chat" | "deep"
let aiPanelOpen = window.innerWidth >= 1240;
let lastDividerKey = "";
let hasChatMessages = false;

function syncAiPanelLayout() {
  els.aiPanel?.classList.toggle("collapsed", !aiPanelOpen);
  els.main?.classList.toggle("ai-hidden", !aiPanelOpen);
  els.btnAiToggle?.classList.toggle("active", aiPanelOpen);
  requestAnimationFrame(() => redrawChart());
}

function setAiPanelOpen(open, { focusInput = false } = {}) {
  aiPanelOpen = Boolean(open);
  syncAiPanelLayout();
  if (aiPanelOpen && focusInput && activeAiTab === "chat") {
    setTimeout(() => els.chatInput?.focus(), 140);
  }
}

function setAiSubtab(tab) {
  activeAiTab = tab;
  document.querySelectorAll(".ccr-ai-subtab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.aiTab === tab);
  });
  els.aiChatPane?.classList.toggle("hidden", tab !== "chat");
  els.aiDeepPane?.classList.toggle("hidden", tab !== "deep");
  if (tab === "chat") {
    setTimeout(() => els.chatInput?.focus(), 80);
  }
}

function setReviewTab(tab) {
  activeReviewTab = tab;
  document.querySelectorAll(".ccr-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  els.paneMoments?.classList.toggle("hidden", tab !== "moments");
  els.paneMoves?.classList.toggle("hidden", tab !== "moves");
  els.paneReport?.classList.toggle("hidden", tab !== "report");

  if (tab === "report" && controller.session.review) {
    renderSummaryReport(els.paneReport, controller, { showFooter: false });
  }
}

function renderEmptyChatWelcome() {
  if (!els.chatThread || hasChatMessages) return;
  const move = controller.session.getCurrentMove();
  const moveLabel = move ? formatMoveLabel(move.move_number, move.color, move.san) : "the current board";
  els.chatThread.innerHTML = `
    <div class="ccr-chat-empty">
      <h4>Ask Anything About ${escapeHtml(moveLabel)}</h4>
      <p>
        Watch the board and move list on the left while you chat here. Ask why a move works, compare plans, or test alternatives like
        <em>"What if I played Bg5?"</em>
      </p>
    </div>
  `;
}

function clearChatThread() {
  hasChatMessages = false;
  lastDividerKey = "";
  controller.session.chatHistory = [];
  if (els.chatThread) {
    els.chatThread.innerHTML = "";
  }
  renderEmptyChatWelcome();
}

function maybeInsertMoveDivider(ctrl) {
  if (!els.chatThread || !hasChatMessages) return;
  const move = ctrl.session.getCurrentMove();
  const key = move ? `ply-${move.ply}` : `ply-0`;
  if (key === lastDividerKey) return;
  lastDividerKey = key;
  const label = move
    ? `Now viewing ${formatMoveLabel(move.move_number, move.color, move.san)} (${move.classification})`
    : "Now viewing Starting Position";
  const div = document.createElement("div");
  div.className = "ccr-chat-divider";
  div.textContent = label;
  els.chatThread.appendChild(div);
  els.chatThread.scrollTop = els.chatThread.scrollHeight;
}

async function sendChatQuestion(question) {
  const q = String(question || "").trim();
  if (!q || !els.chatThread) return;

  setAiPanelOpen(true);
  setAiSubtab("chat");

  if (!hasChatMessages) {
    els.chatThread.innerHTML = "";
    hasChatMessages = true;
    const m = controller.session.getCurrentMove();
    lastDividerKey = m ? `ply-${m.ply}` : "ply-0";
  }

  const uMsg = document.createElement("div");
  uMsg.className = "ccr-msg-user";
  uMsg.textContent = q;
  els.chatThread.appendChild(uMsg);

  const cMsg = document.createElement("div");
  cMsg.className = "ccr-msg-coach";
  cMsg.textContent = hasUserAiKey() ? "Thinking with Stockfish + AI Coach..." : "Evaluating with Stockfish...";
  els.chatThread.appendChild(cMsg);
  els.chatThread.scrollTop = els.chatThread.scrollHeight;

  try {
    const res = await controller.session.askCoach(q);
    let html = renderRichCoachHtml(res.answer);
    if (hasUserAiKey() && res.notice) {
      html += `<div class="muted" style="margin-top:6px;font-size:0.74rem;">${escapeHtml(res.notice)}</div>`;
    }
    cMsg.innerHTML = html;
  } catch (err) {
    cMsg.textContent = `Error: ${err.message}`;
  }
  els.chatThread.scrollTop = els.chatThread.scrollHeight;
}

function renderMomentsTab(ctrl) {
  const r = ctrl.session.review;
  if (!r || !els.paneMoments) return;
  const moments = getKeyMoments(r);
  if (els.tabMomentsBtn) {
    els.tabMomentsBtn.textContent = `⚡ Moments (${moments.length})`;
  }

  if (!moments.length) {
    els.paneMoments.innerHTML = `
      <div class="ccr-moments-head">
        <strong style="font-size:0.84rem;">Key Moments</strong>
        <button type="button" class="cc-btn cc-btn-xs" data-goto-moves>View All Moves &rarr;</button>
      </div>
      <p class="muted">No critical mistakes or brilliancies flagged — very clean game!</p>
    `;
    els.paneMoments.querySelector("[data-goto-moves]")?.addEventListener("click", () => setReviewTab("moves"));
    return;
  }

  const cardsHtml = moments
    .map((m) => {
      const meta = CLS_META[m.classification] || CLS_META.Good;
      const isAct = ctrl.session.ply === m.ply && !ctrl.session.sandbox;
      const bestHint =
        m.best_move_san && m.best_move_san !== m.san
          ? `Best: ${toFigurineHtml(m.best_move_san)}`
          : "Top engine choice";
      const evalDelta = `${formatEvalText(m.eval_before_cp, m.mate_before)} → ${formatEvalText(m.eval_after_cp, m.mate_after)}`;
      return `
        <div class="ccr-moment-card ${isAct ? "active" : ""}" data-moment-ply="${m.ply}">
          <div class="ccr-moment-card-left">
            ${renderClsBadgeHtml(m.classification)}
            <div>
              <div class="ccr-moment-card-title">
                ${formatMoveLabelHtml(m.move_number, m.color, m.san)}
                <span class="muted">· ${escapeHtml(meta.label)}</span>
              </div>
              <div class="ccr-moment-card-sub">${bestHint} · ${escapeHtml(evalDelta)}</div>
            </div>
          </div>
          <span class="cc-btn cc-btn-xs">Review</span>
        </div>
      `;
    })
    .join("");

  els.paneMoments.innerHTML = `
    <div class="ccr-moments-head">
      <strong style="font-size:0.8rem;color:#fde68a;">Skip directly to ${moments.length} turning point${moments.length === 1 ? "" : "s"}</strong>
      <button type="button" class="cc-btn cc-btn-xs" data-goto-moves>All Moves</button>
    </div>
    ${cardsHtml}
  `;

  els.paneMoments.querySelector("[data-goto-moves]")?.addEventListener("click", () => setReviewTab("moves"));
  els.paneMoments.querySelectorAll("[data-moment-ply]").forEach((card) => {
    card.addEventListener("click", () => ctrl.goToPly(Number(card.dataset.momentPly)));
  });
}

function redrawChart() {
  if (!els.evalChart || !controller.session.review) return;
  const w = Math.max(220, Math.round(els.evalChart.clientWidth || 360));
  renderChesscomEvalChart(
    els.evalChart,
    controller.session.review.moves,
    controller.session.ply,
    (p) => controller.goToPly(p),
    { width: w, height: 54 }
  );
}

function autoResizeTextarea() {
  const ta = els.chatInput;
  if (!ta) return;
  ta.style.height = "auto";
  ta.style.height = `${Math.min(120, Math.max(44, ta.scrollHeight))}px`;
}

function renderAll(kind, ctrl) {
  const phase = ctrl.viewPhase;
  els.emptyView?.classList.toggle("hidden", phase !== "empty");
  els.summaryView?.classList.toggle("hidden", phase !== "summary");
  els.reviewView?.classList.toggle("hidden", phase !== "review");
  els.positionView?.classList.toggle("hidden", phase !== "position");
  els.btnNextKey?.classList.toggle("hidden", phase !== "review");
  document
    .querySelector('[data-coach-q="Why was this move weak or strong?"]')
    ?.classList.toggle("hidden", phase === "position");

  if (kind === "review" || kind === "position") {
    clearChatThread();
  }

  if (phase === "empty") {
    if (els.headerTitle) els.headerTitle.textContent = "Game Review";
    if (els.headerSub) els.headerSub.textContent = "Key Moments + Step-by-Step";
    renderEmptyStarter(els.emptyView, ctrl);
    renderPracticeAndSandbox(els.practiceSlot, ctrl);
    renderAiCoachPanel(
      {
        modePill: els.aiModePill,
        nokeyBar: els.aiNokey,
        pillarsWrap: els.aiPillars,
        deepExplainBtn: els.deepExplainAi,
        linesStatus: els.linesStatus,
        linesList: els.linesList,
        chatInput: els.chatInput,
      },
      ctrl
    );
    renderEmptyChatWelcome();
    return;
  }

  if (phase === "position") {
    if (els.headerTitle) els.headerTitle.textContent = "Board Position";
    if (els.headerSub) {
      els.headerSub.textContent =
        ctrl.session.position?.source === "scan"
          ? "Scanned Screenshot · Review & Play"
          : "FEN Position · Review & Play";
    }
    const activeTurn = ctrl.session.getCurrentFen().split(" ")[1] === "b" ? "Black" : "White";
    if (els.aiMovePill) {
      els.aiMovePill.textContent = `${activeTurn} to move`;
    }
    if (els.stepAskChip) {
      els.stepAskChip.classList.add("hidden");
    }
    renderAiCoachPanel(
      {
        modePill: els.aiModePill,
        nokeyBar: els.aiNokey,
        pillarsWrap: els.aiPillars,
        deepExplainBtn: els.deepExplainAi,
        linesStatus: els.linesStatus,
        linesList: els.linesList,
        chatInput: els.chatInput,
      },
      ctrl
    );
    renderPositionView(els.positionView, ctrl);
    renderPracticeAndSandbox(els.practiceSlot, ctrl);
    if (!hasChatMessages) renderEmptyChatWelcome();
    return;
  }

  const h = ctrl.session.review?.headers || {};
  if (els.headerTitle) {
    els.headerTitle.textContent = phase === "summary" ? "Game Report" : "Game Review";
  }
  if (els.headerSub) {
    els.headerSub.textContent = `${h.White || "White"} vs ${h.Black || "Black"}`;
  }

  const move = ctrl.session.getCurrentMove();
  if (els.aiMovePill) {
    els.aiMovePill.textContent = move
      ? formatMoveLabel(move.move_number, move.color, move.san)
      : "Start";
  }
  if (els.stepAskChip) {
    els.stepAskChip.classList.toggle("hidden", !ctrl.session.variation);
  }

  renderAiCoachPanel(
    {
      modePill: els.aiModePill,
      nokeyBar: els.aiNokey,
      pillarsWrap: els.aiPillars,
      deepExplainBtn: els.deepExplainAi,
      linesStatus: els.linesStatus,
      linesList: els.linesList,
      chatInput: els.chatInput,
    },
    ctrl
  );

  if (phase === "summary") {
    renderSummaryReport(els.summaryView, ctrl, { showFooter: true });
    renderPracticeAndSandbox(els.practiceSlot, ctrl);
    renderEmptyChatWelcome();
    return;
  }

  const cachedExp = move ? ctrl.session.explanations.get(move.ply)?.explanation : null;
  const showExplainMoveBtn = Boolean(move && !ctrl.session.retry && !ctrl.session.variation);
  const explainMoveActionHtml = !showExplainMoveBtn
    ? ""
    : cachedExp?.mode === "llm"
      ? `<span class="ccr-bubble-ai-tag">✨ AI</span>`
      : ctrl.latestExplainLoading
        ? `<button type="button" class="ccr-bubble-link ccr-bubble-ai-btn" disabled>✨ Explaining...</button>`
        : `<button type="button" class="ccr-bubble-link ccr-bubble-ai-btn" data-explain-ai-move>✨ Explain with AI</button>`;

  renderCoachSpeechBubble(
    {
      badge: els.bubbleBadge,
      title: els.bubbleTitle,
      evalPill: els.bubbleEval,
      body: els.bubbleBody,
      footer: els.bubbleFoot,
    },
    ctrl,
    {
      footerHtml: `<div class="ccr-bubble-foot-actions">${explainMoveActionHtml}<button type="button" class="ccr-bubble-link" data-open-ai-from-bubble>${aiPanelOpen ? "✨ Ask in AI Chat →" : "✨ Open AI Coach"}</button></div>`,
    }
  );
  els.bubbleFoot?.querySelector("[data-explain-ai-move]")?.addEventListener("click", () => {
    if (!hasUserAiKey()) {
      document.getElementById("btn-settings")?.click();
      return;
    }
    const curMove = ctrl.session.getCurrentMove();
    if (curMove) ctrl.session.loadMoveExplanation(curMove, { allowAi: true });
  });
  els.bubbleFoot?.querySelector("[data-open-ai-from-bubble]")?.addEventListener("click", () => {
    setAiPanelOpen(true, { focusInput: true });
    setAiSubtab("chat");
  });

  renderActionBar(els.actionBar, ctrl);
  renderMomentsTab(ctrl);
  renderFilterChips(els.filterChips, ctrl);
  renderMovesTable(els.movesTableWrap, ctrl, { filterCls: ctrl.activeFilterCls });
  renderPracticeAndSandbox(els.practiceSlot, ctrl);

  if (activeReviewTab === "report") {
    renderSummaryReport(els.paneReport, ctrl, { showFooter: false });
  }

  requestAnimationFrame(() => redrawChart());

  if (kind === "ply") {
    if (hasChatMessages) maybeInsertMoveDivider(ctrl);
    else renderEmptyChatWelcome();
  }
}

const controller = new ReviewController({
  onRender: (kind, ctrl) => renderAll(kind, ctrl),
  onStartReview: () => {
    setReviewTab("moments");
  },
  onAskTriggered: () => {
    setAiPanelOpen(true);
    setAiSubtab("chat");
  },
});

syncAiPanelLayout();

document.querySelectorAll(".ccr-tab").forEach((btn) => {
  btn.addEventListener("click", () => setReviewTab(btn.dataset.tab));
});

document.querySelectorAll(".ccr-ai-subtab").forEach((btn) => {
  btn.addEventListener("click", () => setAiSubtab(btn.dataset.aiTab));
});

els.btnAiToggle?.addEventListener("click", () => setAiPanelOpen(!aiPanelOpen, { focusInput: !aiPanelOpen }));
els.aiHideBtn?.addEventListener("click", () => setAiPanelOpen(false));
els.chatClear?.addEventListener("click", clearChatThread);
els.deepExplainAi?.addEventListener("click", () => {
  if (!hasUserAiKey()) {
    document.getElementById("btn-settings")?.click();
    return;
  }
  const curMove = controller.session.getCurrentMove();
  if (curMove) controller.session.loadMoveExplanation(curMove, { allowAi: true });
});
els.deepToChat?.addEventListener("click", () => setAiSubtab("chat"));

els.btnNextKey?.addEventListener("click", () => controller.jumpKeyMoment(1));
els.btnFirst?.addEventListener("click", () => controller.goToPly(0));
els.btnPrev?.addEventListener("click", () => controller.stepMain(-1));
els.btnNext?.addEventListener("click", () => controller.stepMain(1));
els.btnLast?.addEventListener("click", () => controller.goToPly(controller.session.review?.moves?.length || 0));
els.btnFlip?.addEventListener("click", () => controller.toggleFlip());
els.btnDrawMode?.addEventListener("click", () => controller.toggleDrawMode());
els.btnPractice?.addEventListener("click", () => controller.openPracticeSetup());

els.stepAskChip?.addEventListener("click", () => {
  const v = controller.session.variation;
  if (!v) return;
  const step = v.idx > 0 ? v.stepsMeta[v.idx - 1] : null;
  const q = step
    ? `In the ${v.kind === "best" ? "best line" : "refutation"}, explain step ${v.idx} (${step.san}) in plain English.`
    : `Explain why ${v.moveRef?.san || "this move"} creates a problem here.`;
  sendChatQuestion(q);
});

document.querySelectorAll("[data-coach-q]").forEach((btn) => {
  btn.addEventListener("click", () => sendChatQuestion(btn.dataset.coachQ));
});

els.chatInput?.addEventListener("input", autoResizeTextarea);
els.chatInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    els.chatForm?.requestSubmit();
  }
});

els.chatForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = els.chatInput?.value.trim();
  if (!q) return;
  if (els.chatInput) {
    els.chatInput.value = "";
    autoResizeTextarea();
  }
  sendChatQuestion(q);
});

bindReviewKeyboard(controller, {
  onToggleAi: () => setAiPanelOpen(!aiPanelOpen, { focusInput: !aiPanelOpen }),
});

// Screenshot & FEN Board Scanner (Paste anywhere, Drop anywhere, or Modal)
let scanningInFlight = false;
let previewObjectUrl = null;
let globalDragDepth = 0;

function showScanToast(message) {
  if (!els.scanToast) return;
  els.scanToast.textContent = message;
  els.scanToast.classList.remove("hidden");
}

function hideScanToast() {
  els.scanToast?.classList.add("hidden");
}

function setScanPreview(fileOrBlob) {
  if (!els.scanPreviewWrap || !els.scanPreviewImg) return;
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  if (!fileOrBlob) {
    els.scanPreviewWrap.classList.add("hidden");
    els.scanPreviewImg.removeAttribute("src");
    return;
  }
  previewObjectUrl = URL.createObjectURL(fileOrBlob);
  els.scanPreviewImg.src = previewObjectUrl;
  els.scanPreviewWrap.classList.remove("hidden");
}

function setScanModalStatus(message, kind = "info") {
  if (!els.scanStatus) return;
  if (!message) {
    els.scanStatus.classList.add("hidden");
    els.scanStatus.textContent = "";
    els.scanStatus.className = "scan-status hidden";
    return;
  }
  els.scanStatus.textContent = message;
  els.scanStatus.className = `scan-status ${kind}`;
}

function openScanModal() {
  setScanModalStatus("");
  setScanPreview(null);
  if (els.scanFenInput && controller.session.position) {
    els.scanFenInput.value = controller.session.position.fen;
  }
  controller.modals.openModal(els.scanModal);
}

async function handleImageScan(fileOrBlob) {
  if (!fileOrBlob || scanningInFlight) return;
  scanningInFlight = true;
  const modalOpen = els.scanModal && !els.scanModal.classList.contains("hidden");
  if (modalOpen) {
    setScanPreview(fileOrBlob);
    setScanModalStatus("Scanning chessboard in your browser...", "info");
  }
  showScanToast("Scanning chessboard...");

  try {
    const result = await scanBoardImage(fileOrBlob, {
      onStatus: (msg) => {
        showScanToast(msg);
        if (modalOpen) setScanModalStatus(msg, "info");
      },
    });
    hideScanToast();
    if (!result.found) {
      setScanPreview(fileOrBlob);
      setScanModalStatus(
        "No chessboard detected in that image. Try cropping closer to the board or paste a FEN below.",
        "error"
      );
      controller.modals.openModal(els.scanModal);
      return;
    }
    setScanModalStatus("");
    setScanPreview(null);
    controller.modals.closeModals();
    controller.loadScannedPosition(result);
  } catch (err) {
    hideScanToast();
    setScanPreview(fileOrBlob);
    setScanModalStatus(`Could not scan image: ${err.message}`, "error");
    controller.modals.openModal(els.scanModal);
  } finally {
    scanningInFlight = false;
    if (els.scanFileInput) els.scanFileInput.value = "";
  }
}

function loadFenFromInput() {
  const raw = (els.scanFenInput?.value || "").trim();
  if (!raw) {
    setScanModalStatus("Paste a FEN string first.", "error");
    return;
  }
  try {
    controller.loadFenString(raw);
    setScanModalStatus("");
    controller.modals.closeModals();
  } catch (err) {
    setScanModalStatus(err.message, "error");
  }
}

els.openScanBtn?.addEventListener("click", openScanModal);
els.scanDropzone?.addEventListener("click", () => els.scanFileInput?.click());
els.scanDropzone?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    els.scanFileInput?.click();
  }
});
els.scanFileInput?.addEventListener("change", () => {
  const file = els.scanFileInput.files?.[0];
  if (file) handleImageScan(file);
});
els.scanDropzone?.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.scanDropzone.classList.add("drag-hover");
});
els.scanDropzone?.addEventListener("dragleave", () => {
  els.scanDropzone.classList.remove("drag-hover");
});
els.scanDropzone?.addEventListener("drop", (e) => {
  e.preventDefault();
  e.stopPropagation();
  els.scanDropzone.classList.remove("drag-hover");
  const file = extractImageFromDataTransfer(e.dataTransfer);
  if (file) handleImageScan(file);
});
els.scanFenLoadBtn?.addEventListener("click", loadFenFromInput);
els.scanFenInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    loadFenFromInput();
  }
});

document.addEventListener("paste", (e) => {
  const imgFile = extractImageFromClipboard(e.clipboardData);
  if (imgFile) {
    e.preventDefault();
    handleImageScan(imgFile);
    return;
  }
  const activeTag = (document.activeElement?.tagName || "").toLowerCase();
  const isEditable =
    activeTag === "input" ||
    activeTag === "textarea" ||
    activeTag === "select" ||
    document.activeElement?.isContentEditable;
  if (isEditable) return;

  const text = (e.clipboardData?.getData("text/plain") || "").trim();
  if (looksLikeFen(text)) {
    e.preventDefault();
    try {
      controller.modals.closeModals();
      controller.loadFenString(text);
    } catch (_) {
      // Ignore if invalid FEN
    }
  }
});

function hasDraggedFiles(e) {
  const types = e.dataTransfer?.types;
  return Boolean(types && Array.from(types).includes("Files"));
}

window.addEventListener("dragenter", (e) => {
  if (!hasDraggedFiles(e)) return;
  e.preventDefault();
  globalDragDepth += 1;
  els.globalDropOverlay?.classList.remove("hidden");
});

window.addEventListener("dragover", (e) => {
  if (!hasDraggedFiles(e)) return;
  e.preventDefault();
});

window.addEventListener("dragleave", (e) => {
  if (!hasDraggedFiles(e)) return;
  globalDragDepth = Math.max(0, globalDragDepth - 1);
  if (globalDragDepth === 0) {
    els.globalDropOverlay?.classList.add("hidden");
  }
});

window.addEventListener("drop", (e) => {
  if (!hasDraggedFiles(e)) return;
  e.preventDefault();
  globalDragDepth = 0;
  els.globalDropOverlay?.classList.add("hidden");
  const file = extractImageFromDataTransfer(e.dataTransfer);
  if (file) {
    handleImageScan(file);
  }
});

controller.init();
