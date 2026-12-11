import { ChessBoardView, parseFenBoard } from "/static/board.js";
import { renderEvalChart } from "/static/eval_chart.js";
import { formatMoveLabel, renderRichCoachHtml, toFigurine } from "/static/format.js";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const SAMPLE_PGN = `[Event "Sample Training Game"]
[Site "Local Coach"]
[Date "2026.12.11"]
[White "Student"]
[Black "ClubPlayer"]
[WhiteElo "1150"]
[BlackElo "1180"]
[Result "0-1"]
[Opening "Italian Game"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 6. Bg5 h6 7. Bh4 g5
8. Bg3 Bg4 9. h3 Bh5 10. O-O Nd4 11. Na4 Nxf3+ 12. gxf3 Bb6 13. Nxb6 axb6
14. c3 Qd7 15. Kg2 O-O-O 16. Qe2 Rhg8 17. d4 g4 18. fxg4 Nxg4 19. hxg4 Bxg4
20. Qd3 Bh3+ 21. Kh2 Bxf1 22. Rxf1 Qg4 23. Bxf7 Rg7 24. Bd5 h5 25. Rg1 h4 0-1`;

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

const CLS_ICONS = {
  Book: "📖",
  Best: "★",
  Excellent: "✓",
  Good: "✓",
  Inaccuracy: "?!",
  Mistake: "?",
  Blunder: "??",
  "Missed Win": "✕",
};

const BREAKDOWN_ORDER = [
  "Best",
  "Excellent",
  "Good",
  "Book",
  "Inaccuracy",
  "Mistake",
  "Blunder",
  "Missed Win",
];

function applyUciToFen(fen, uci) {
  const { grid, turn } = parseFenBoard(fen);
  const fromFile = FILES.indexOf(uci[0]);
  const fromRank = Number(uci[1]);
  const toFile = FILES.indexOf(uci[2]);
  const toRank = Number(uci[3]);
  const fromRow = 8 - fromRank;
  const toRow = 8 - toRank;

  let piece = grid[fromRow]?.[fromFile];
  if (!piece) return fen;

  const targetBefore = grid[toRow]?.[toFile];
  if ((piece === "P" || piece === "p") && fromFile !== toFile && !targetBefore) {
    grid[fromRow][toFile] = null;
  }

  if (piece === "K" && uci === "e1g1") {
    grid[7][5] = grid[7][7];
    grid[7][7] = null;
  } else if (piece === "K" && uci === "e1c1") {
    grid[7][3] = grid[7][0];
    grid[7][0] = null;
  } else if (piece === "k" && uci === "e8g8") {
    grid[0][5] = grid[0][7];
    grid[0][7] = null;
  } else if (piece === "k" && uci === "e8c8") {
    grid[0][3] = grid[0][0];
    grid[0][0] = null;
  }

  if (uci.length === 5) {
    const promo = uci[4];
    piece = turn === "white" ? promo.toUpperCase() : promo.toLowerCase();
  }

  grid[fromRow][fromFile] = null;
  grid[toRow][toFile] = piece;

  const fenRows = grid.map((row) => {
    let out = "";
    let empty = 0;
    for (const cell of row) {
      if (!cell) {
        empty += 1;
      } else {
        if (empty > 0) {
          out += String(empty);
          empty = 0;
        }
        out += cell;
      }
    }
    if (empty > 0) out += String(empty);
    return out;
  });

  const nextTurn = turn === "white" ? "b" : "w";
  return `${fenRows.join("/")} ${nextTurn} - - 0 1`;
}

function formatEvalText(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return `${mate > 0 ? "+" : "-"}M${Math.abs(mate)}`;
  }
  if (cp === null || cp === undefined) return "0.0";
  const val = cp / 100;
  return `${val >= 0 ? "+" : ""}${val.toFixed(1)}`;
}

function estimateGameRating(accuracy, ownElo, oppElo) {
  const base = Number(oppElo || ownElo || 1200);
  const delta = Math.round((accuracy - 75) * 18);
  return Math.max(200, Math.min(2800, base + delta));
}

const state = {
  review: null,
  ply: 0,
  flipped: false,
  variation: null, // { label, fens: [], movesSan: [], movesUci: [], idx: 0 }
  sandbox: null, // { anchorPly, nodes: [{ fen, moveSan, moveUci, byBot, evalData }] }
  explanations: new Map(),
  posEvalCache: new Map(), // fen -> evalData
  chatHistory: [],
  health: null,
  busyMove: false,
};

const els = {
  statusLine: document.getElementById("status-line"),
  platformSelect: document.getElementById("platform-select"),
  usernameInput: document.getElementById("username-input"),
  fetchGamesBtn: document.getElementById("fetch-games-btn"),
  openPgnBtn: document.getElementById("open-pgn-btn"),
  openSettingsBtn: document.getElementById("open-settings-btn"),
  progressBanner: document.getElementById("progress-banner"),
  progressStage: document.getElementById("progress-stage"),
  progressCount: document.getElementById("progress-count"),
  progressFill: document.getElementById("progress-fill"),
  topPlayerName: document.getElementById("top-player-name"),
  topPlayerElo: document.getElementById("top-player-elo"),
  topPlayerAcc: document.getElementById("top-player-acc"),
  bottomPlayerName: document.getElementById("bottom-player-name"),
  bottomPlayerElo: document.getElementById("bottom-player-elo"),
  bottomPlayerAcc: document.getElementById("bottom-player-acc"),
  evalBarBlack: document.getElementById("eval-bar-black"),
  evalScoreLabel: document.getElementById("eval-score-label"),
  boardContainer: document.getElementById("chessboard"),
  btnFirst: document.getElementById("btn-first"),
  btnPrev: document.getElementById("btn-prev"),
  btnNext: document.getElementById("btn-next"),
  btnLast: document.getElementById("btn-last"),
  btnFlip: document.getElementById("btn-flip"),
  btnDrawMode: document.getElementById("btn-draw-mode"),
  btnClearDraw: document.getElementById("btn-clear-draw"),
  turnPill: document.getElementById("turn-pill"),
  botAutoreply: document.getElementById("bot-autoreply"),
  botEloSelect: document.getElementById("bot-elo-select"),
  btnBotMove: document.getElementById("btn-bot-move"),
  sandboxBar: document.getElementById("sandbox-bar"),
  sandboxLine: document.getElementById("sandbox-line"),
  btnSandboxUndo: document.getElementById("btn-sandbox-undo"),
  btnSandboxExplain: document.getElementById("btn-sandbox-explain"),
  btnSandboxExit: document.getElementById("btn-sandbox-exit"),
  sandboxExplainCard: document.getElementById("sandbox-explain-card"),
  sandboxExplainTitle: document.getElementById("sandbox-explain-title"),
  sandboxExplainText: document.getElementById("sandbox-explain-text"),
  closeSandboxExplain: document.getElementById("close-sandbox-explain"),
  variationBar: document.getElementById("variation-bar"),
  btnRetryMove: document.getElementById("btn-retry-move"),
  btnPlayRefutation: document.getElementById("btn-play-refutation"),
  btnPlayBest: document.getElementById("btn-play-best"),
  variationStepper: document.getElementById("variation-stepper"),
  variationLabel: document.getElementById("variation-label"),
  btnVarPrev: document.getElementById("btn-var-prev"),
  btnVarNext: document.getElementById("btn-var-next"),
  btnVarExit: document.getElementById("btn-var-exit"),
  evalChart: document.getElementById("eval-chart"),
  emptyState: document.getElementById("empty-state"),
  loadSampleBtn: document.getElementById("load-sample-btn"),
  emptySettingsBtn: document.getElementById("empty-settings-btn"),
  tabMoves: document.getElementById("tab-moves"),
  tabCoach: document.getElementById("tab-coach"),
  tabSummary: document.getElementById("tab-summary"),
  movesWhiteAcc: document.getElementById("moves-white-acc"),
  movesBlackAcc: document.getElementById("moves-black-acc"),
  movesWhiteRating: document.getElementById("moves-white-rating"),
  movesBlackRating: document.getElementById("moves-black-rating"),
  ckOpening: document.getElementById("ck-opening"),
  ckVerdict: document.getElementById("ck-verdict"),
  ckCoachSnippet: document.getElementById("ck-coach-snippet"),
  ckSnippetMode: document.getElementById("ck-snippet-mode"),
  ckSnippetTitle: document.getElementById("ck-snippet-title"),
  ckSnippetBody: document.getElementById("ck-snippet-body"),
  btnOpenFullCoach: document.getElementById("btn-open-full-coach"),
  ckLinesStatus: document.getElementById("ck-lines-status"),
  ckLinesList: document.getElementById("ck-lines-list"),
  movesList: document.getElementById("moves-list"),
  bdWhiteName: document.getElementById("bd-white-name"),
  bdBlackName: document.getElementById("bd-black-name"),
  ckBreakdownRows: document.getElementById("ck-breakdown-rows"),
  btnPrevMistake: document.getElementById("btn-prev-mistake"),
  btnNextMistake: document.getElementById("btn-next-mistake"),
  criticalCounter: document.getElementById("critical-counter"),
  criticalChips: document.getElementById("critical-chips"),
  moveTitle: document.getElementById("move-title"),
  moveBadge: document.getElementById("move-badge"),
  moveSub: document.getElementById("move-sub"),
  coachNotice: document.getElementById("coach-notice"),
  coachCard: document.getElementById("coach-card"),
  coachHeadline: document.getElementById("coach-headline"),
  coachModePill: document.getElementById("coach-mode-pill"),
  coachWhy: document.getElementById("coach-why"),
  coachLeads: document.getElementById("coach-leads"),
  coachInstead: document.getElementById("coach-instead"),
  coachLesson: document.getElementById("coach-lesson"),
  factsJson: document.getElementById("facts-json"),
  askThread: document.getElementById("ask-thread"),
  askForm: document.getElementById("ask-form"),
  askInput: document.getElementById("ask-input"),
  summaryContent: document.getElementById("summary-content"),
  gamesModal: document.getElementById("games-modal"),
  gamesModalTitle: document.getElementById("games-modal-title"),
  gamesList: document.getElementById("games-list"),
  pgnModal: document.getElementById("pgn-modal"),
  pgnTextarea: document.getElementById("pgn-textarea"),
  pgnSampleBtn: document.getElementById("pgn-sample-btn"),
  pgnAnalyzeBtn: document.getElementById("pgn-analyze-btn"),
  settingsModal: document.getElementById("settings-modal"),
  settingsForm: document.getElementById("settings-form"),
  settingApiKey: document.getElementById("setting-api-key"),
  settingKeyStatus: document.getElementById("setting-key-status"),
  settingModelSelect: document.getElementById("setting-model-select"),
  customModelWrap: document.getElementById("custom-model-wrap"),
  settingCustomModel: document.getElementById("setting-custom-model"),
  settingDepth: document.getElementById("setting-depth"),
  settingDepthVal: document.getElementById("setting-depth-val"),
};

const boardView = new ChessBoardView(els.boardContainer, {
  onSquareMove: handleBoardMove,
  onAnnotationsChange: (hasAny) => {
    els.btnClearDraw.classList.toggle("hidden", !hasAny);
  },
});

async function apiJson(url, options = {}) {
  const resp = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    if (
      resp.status === 404 &&
      (url.startsWith("/api/sandbox") || url.startsWith("/api/position-eval"))
    ) {
      throw new Error(
        "Backend server needs a restart to load new endpoints — press Ctrl+C in your terminal and run ./start.sh again."
      );
    }
    throw new Error(data.detail || `Request failed (${resp.status})`);
  }
  return data;
}

async function refreshHealth() {
  try {
    const h = await apiJson("/api/health");
    state.health = h;
    const sfText = h.stockfish_found ? "Stockfish ready" : "Stockfish missing";
    const aiText = h.openrouter_configured
      ? `AI: ${h.openrouter_model}`
      : "AI: Engine-verified mode (add OpenRouter key in Settings)";
    els.statusLine.textContent = `${sfText} • ${aiText}`;
  } catch (err) {
    els.statusLine.textContent = "Backend unreachable";
  }
}

function getCurrentMove() {
  if (!state.review || state.ply === 0) return null;
  return state.review.moves[state.ply - 1] || null;
}

function getBaseGameFen() {
  if (!state.review || state.ply === 0) {
    return state.review?.moves[0]?.fen_before || START_FEN;
  }
  return getCurrentMove()?.fen_after || START_FEN;
}

function getCurrentFen() {
  if (state.sandbox && state.sandbox.nodes.length > 0) {
    return state.sandbox.nodes[state.sandbox.nodes.length - 1].fen;
  }
  if (state.variation) {
    return state.variation.fens[state.variation.idx];
  }
  return getBaseGameFen();
}

function getBotEloParam() {
  const val = els.botEloSelect.value;
  return val === "max" ? null : Number(val);
}

function renderPlayers() {
  if (!state.review) return;
  const h = state.review.headers || {};
  const white = {
    name: h.White || "White",
    elo: h.WhiteElo ? `(${h.WhiteElo})` : "",
    acc: `${state.review.white_accuracy}%`,
    color: "white",
  };
  const black = {
    name: h.Black || "Black",
    elo: h.BlackElo ? `(${h.BlackElo})` : "",
    acc: `${state.review.black_accuracy}%`,
    color: "black",
  };

  const top = state.flipped ? white : black;
  const bottom = state.flipped ? black : white;

  els.topPlayerName.textContent = top.name;
  els.topPlayerElo.textContent = top.elo;
  els.topPlayerAcc.textContent = `${top.acc} acc`;
  els.topPlayerAcc.classList.remove("hidden");
  els.topPlayerName.previousElementSibling.className = `color-dot ${top.color}`;

  els.bottomPlayerName.textContent = bottom.name;
  els.bottomPlayerElo.textContent = bottom.elo;
  els.bottomPlayerAcc.textContent = `${bottom.acc} acc`;
  els.bottomPlayerAcc.classList.remove("hidden");
  els.bottomPlayerName.previousElementSibling.className = `color-dot ${bottom.color}`;
}

function renderEvalBar() {
  let wp = 50;
  let scoreText = "0.0";

  if (state.sandbox && state.sandbox.nodes.length > 0) {
    const last = state.sandbox.nodes[state.sandbox.nodes.length - 1];
    if (last.evalData) {
      wp = last.evalData.win_prob_white;
      scoreText = formatEvalText(last.evalData.eval_cp, last.evalData.mate);
    }
  } else {
    const move = getCurrentMove();
    if (move) {
      wp = move.win_prob_after;
      scoreText = formatEvalText(move.eval_after_cp, move.mate_after);
    }
  }

  const blackPct = state.flipped ? wp : 100 - wp;
  els.evalBarBlack.style.height = `${Math.max(4, Math.min(96, blackPct))}%`;
  els.evalScoreLabel.textContent = scoreText;
}

function renderSandboxBar() {
  if (!state.sandbox || state.sandbox.nodes.length <= 1) {
    els.sandboxBar.classList.add("hidden");
    return;
  }
  els.sandboxBar.classList.remove("hidden");
  const anchorMove = state.review && state.sandbox.anchorPly > 0
    ? state.review.moves[state.sandbox.anchorPly - 1]
    : null;
  const anchorLabel = anchorMove
    ? `from ${formatMoveLabel(anchorMove.move_number, anchorMove.color, anchorMove.san)}: `
    : "from start: ";
  const lineText = state.sandbox.nodes
    .slice(1)
    .map((n) => (n.byBot ? `${toFigurine(n.moveSan)} (bot)` : toFigurine(n.moveSan)))
    .join(" ");
  els.sandboxLine.textContent = anchorLabel + lineText;
}

function renderBoardAndVariation() {
  const arrows = [];
  let lastMove = null;

  if (state.sandbox && state.sandbox.nodes.length > 1) {
    const topNode = state.sandbox.nodes[state.sandbox.nodes.length - 1];
    if (topNode.moveUci) {
      lastMove = { from: topNode.moveUci.slice(0, 2), to: topNode.moveUci.slice(2, 4) };
    }
    const bestLine = topNode.evalData?.lines?.[0];
    if (bestLine?.move_uci) {
      arrows.push({ uci: bestLine.move_uci, color: "#22c55e" });
    }
    els.variationBar.classList.add("hidden");
  } else if (state.variation) {
    const idx = state.variation.idx;
    if (idx > 0) {
      const uci = state.variation.movesUci[idx - 1];
      lastMove = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
    }
    const nextUci = state.variation.movesUci[idx];
    if (nextUci) {
      arrows.push({ uci: nextUci, color: "#38bdf8" });
    }
    els.variationBar.classList.remove("hidden");
    els.variationStepper.classList.remove("hidden");
    els.variationLabel.textContent = `${state.variation.label} (${idx}/${state.variation.movesUci.length})`;
  } else {
    const move = getCurrentMove();
    els.variationStepper.classList.add("hidden");
    if (move) {
      lastMove = { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4) };
      if (["Inaccuracy", "Mistake", "Blunder", "Missed Win"].includes(move.classification)) {
        arrows.push({ uci: move.uci, color: "#ef4444" });
        if (move.best_move_uci && move.best_move_uci !== move.uci) {
          arrows.push({ uci: move.best_move_uci, color: "#22c55e" });
        }
      } else if (move.best_move_uci) {
        arrows.push({ uci: move.best_move_uci, color: "#22c55e" });
      }
      if (move.refutation_line_uci?.length || move.best_line_uci?.length) {
        els.variationBar.classList.remove("hidden");
        els.btnPlayRefutation.disabled = !(move.refutation_line_uci && move.refutation_line_uci.length);
        els.btnPlayBest.disabled = !(move.best_line_uci && move.best_line_uci.length);
      } else {
        els.variationBar.classList.add("hidden");
      }
    } else {
      els.variationBar.classList.add("hidden");
    }
  }

  const curFen = getCurrentFen();
  const { turn } = parseFenBoard(curFen);
  els.turnPill.textContent = turn === "white" ? "White to move" : "Black to move";
  els.turnPill.className = `turn-pill ${turn === "white" ? "turn-white" : "turn-black"}`;

  boardView.setState({
    fen: curFen,
    flipped: state.flipped,
    lastMove,
    arrows,
    interactive: true,
  });
}

function renderEngineLines(lines, statusText = "") {
  els.ckLinesStatus.textContent = statusText;
  els.ckLinesList.innerHTML = "";

  if (!lines || lines.length === 0) {
    els.ckLinesList.innerHTML = `<p class="muted">${statusText || "No legal moves / game over."}</p>`;
    return;
  }

  lines.slice(0, 3).forEach((line) => {
    const row = document.createElement("div");
    row.className = "engine-line-item";
    const evalStr = formatEvalText(line.eval_cp, line.mate);
    const isNeg = evalStr.startsWith("-");
    const movesText = (line.line_san || [line.move_san]).map(toFigurine).join("  ");
    row.innerHTML = `
      <span class="engine-eval-pill ${isNeg ? "eval-neg" : "eval-pos"}">${evalStr}</span>
      <span class="engine-line-moves">${movesText}</span>
    `;
    row.title = "Click to play this move in Sandbox";
    row.addEventListener("click", () => {
      if (line.move_uci) {
        handleBoardMove(line.move_uci);
      }
    });
    els.ckLinesList.appendChild(row);
  });
}

async function refreshCurrentPositionLines() {
  const fen = getCurrentFen();

  if (state.sandbox && state.sandbox.nodes.length > 0) {
    const last = state.sandbox.nodes[state.sandbox.nodes.length - 1];
    if (last.evalData) {
      renderEngineLines(last.evalData.lines, last.evalData.outcome_text || "Sandbox live");
      return;
    }
  }

  if (state.posEvalCache.has(fen)) {
    const cached = state.posEvalCache.get(fen);
    renderEngineLines(cached.lines, cached.outcome_text || "Stockfish MultiPV=3");
    return;
  }

  renderEngineLines([], "Calculating top 3 lines...");
  try {
    const ev = await apiJson("/api/position-eval", {
      method: "POST",
      body: JSON.stringify({ fen, depth: 14, multipv: 3 }),
    });
    state.posEvalCache.set(fen, ev);
    if (getCurrentFen() === fen) {
      renderEngineLines(ev.lines, ev.outcome_text || "Stockfish MultiPV=3");
    }
  } catch (err) {
    renderEngineLines([], err.message);
  }
}

function renderChesskitOverviewAndBreakdown() {
  if (!state.review) return;
  const h = state.review.headers || {};
  els.movesWhiteAcc.textContent = `${state.review.white_accuracy}%`;
  els.movesBlackAcc.textContent = `${state.review.black_accuracy}%`;
  els.movesWhiteRating.textContent = String(
    estimateGameRating(state.review.white_accuracy, h.WhiteElo, h.BlackElo)
  );
  els.movesBlackRating.textContent = String(
    estimateGameRating(state.review.black_accuracy, h.BlackElo, h.WhiteElo)
  );
  els.ckOpening.textContent = h.Opening ? `Opening: ${h.Opening}` : "";
  els.bdWhiteName.textContent = (h.White || "White").slice(0, 9);
  els.bdBlackName.textContent = (h.Black || "Black").slice(0, 9);

  // Breakdown counts
  const counts = {};
  BREAKDOWN_ORDER.forEach((cls) => {
    counts[cls] = { white: 0, black: 0 };
  });
  state.review.moves.forEach((m) => {
    if (counts[m.classification]) {
      counts[m.classification][m.color] += 1;
    }
  });

  els.ckBreakdownRows.innerHTML = "";
  BREAKDOWN_ORDER.forEach((cls) => {
    const clsNoSpace = cls.replace(/\s+/g, "");
    const row = document.createElement("div");
    row.className = "bd-row";
    row.innerHTML = `
      <span>${counts[cls].white}</span>
      <span class="bd-label"><span class="cls-icon cls-${clsNoSpace}">${CLS_ICONS[cls] || "•"}</span>${cls}</span>
      <span>${counts[cls].black}</span>
    `;
    els.ckBreakdownRows.appendChild(row);
  });
}

function renderVerdictAndSnippet() {
  if (state.sandbox && state.sandbox.nodes.length > 1) {
    const last = state.sandbox.nodes[state.sandbox.nodes.length - 1];
    const evalTxt = last.evalData
      ? formatEvalText(last.evalData.eval_cp, last.evalData.mate)
      : "...";
    els.ckVerdict.innerHTML = `Sandbox: <span class="move-chip">${toFigurine(last.moveSan)}</span>${last.byBot ? " (bot)" : ""} • Eval ${evalTxt}`;
    return;
  }

  const move = getCurrentMove();
  if (!move) {
    els.ckVerdict.textContent = "Starting Position — click any move below or play on the board.";
    els.ckCoachSnippet.classList.add("hidden");
    return;
  }

  const icon = CLS_ICONS[move.classification] || "•";
  const bestPart =
    move.best_move_san && move.best_move_san !== move.san
      ? ` • ★ <span class="move-chip">${toFigurine(move.best_move_san)}</span> was best`
      : " • Top engine choice";
  els.ckVerdict.innerHTML = `${icon} <span class="move-chip">${toFigurine(move.san)}</span> is ${move.classification}${bestPart}`;
}

function renderCriticalNav() {
  if (!state.review) return;
  const crits = state.review.critical_plies || [];
  els.criticalChips.innerHTML = "";

  if (crits.length === 0) {
    els.criticalCounter.textContent = "No major mistakes flagged";
    return;
  }

  els.criticalCounter.textContent = `${crits.length} Critical Turning Point${crits.length > 1 ? "s" : ""}`;
  crits.forEach((p) => {
    const m = state.review.moves[p - 1];
    if (!m) return;
    const btn = document.createElement("button");
    btn.className = `crit-chip ${state.ply === p ? "active" : ""}`;
    btn.textContent = formatMoveLabel(m.move_number, m.color, m.san);
    btn.title = `${m.classification} (-${m.win_prob_loss}% win chance)`;
    btn.addEventListener("click", () => goToPly(p));
    els.criticalChips.appendChild(btn);
  });
}

function renderMovesList() {
  if (!state.review) return;
  els.movesList.innerHTML = "";

  const moves = state.review.moves;
  for (let i = 0; i < moves.length; i += 2) {
    const wMove = moves[i];
    const bMove = moves[i + 1];
    const row = document.createElement("div");
    row.className = "move-row";

    const num = document.createElement("div");
    num.className = "move-num";
    num.textContent = `${wMove.move_number}.`;
    row.appendChild(num);

    row.appendChild(makeMoveCell(wMove));
    row.appendChild(bMove ? makeMoveCell(bMove) : document.createElement("div"));
    els.movesList.appendChild(row);
  }

  const activeEl = els.movesList.querySelector(".move-cell.active");
  if (activeEl) {
    activeEl.scrollIntoView({ block: "nearest" });
  }
}

function makeMoveCell(m) {
  const cell = document.createElement("div");
  cell.className = `move-cell ${state.ply === m.ply && !state.sandbox ? "active" : ""}`;
  const clsNoSpace = m.classification.replace(/\s+/g, "");
  const icon = CLS_ICONS[m.classification] || "•";
  cell.innerHTML = `<span class="cls-icon cls-${clsNoSpace}">${icon}</span><span class="move-san">${toFigurine(m.san)}</span>`;
  cell.title = `${m.classification} (Win loss: ${m.win_prob_loss}%)`;
  cell.addEventListener("click", () => {
    goToPly(m.ply);
  });
  return cell;
}

async function loadMoveExplanation(move) {
  els.coachNotice.classList.add("hidden");
  if (!move) {
    els.coachCard.classList.add("hidden");
    els.ckCoachSnippet.classList.add("hidden");
    return;
  }

  const cached = state.explanations.get(move.ply);
  if (cached) {
    showExplanation(cached, false);
    return;
  }

  const det = move.facts?.deterministic_explanation;
  if (det) {
    showExplanation(
      {
        ply: move.ply,
        facts: move.facts,
        explanation: { ...det, mode: "deterministic", model: null, notice: null },
      },
      true
    );
  }

  try {
    const res = await apiJson("/api/explain", {
      method: "POST",
      body: JSON.stringify({
        game_hash: state.review.game_hash,
        ply: move.ply,
      }),
    });
    state.explanations.set(move.ply, res);
    if (state.ply === move.ply) {
      showExplanation(res, false);
    }
  } catch (err) {
    els.coachNotice.textContent = err.message;
    els.coachNotice.classList.remove("hidden");
  }
}

function showExplanation(res, loadingAi = false) {
  const exp = res.explanation;
  els.coachCard.classList.remove("hidden");
  els.coachHeadline.textContent = exp.headline;

  const modeLabel =
    loadingAi && state.health?.openrouter_configured
      ? "Refining with Muse Ember 1.1..."
      : exp.mode === "llm"
      ? exp.model || "Muse Ember 1.1"
      : "Engine-Verified";
  els.coachModePill.textContent = modeLabel;

  els.coachWhy.innerHTML = renderRichCoachHtml(exp.why_it_hurts);
  els.coachLeads.innerHTML = renderRichCoachHtml(exp.what_it_leads_to);
  els.coachInstead.innerHTML = renderRichCoachHtml(exp.what_to_play_instead);
  els.coachLesson.innerHTML = renderRichCoachHtml(exp.learning_moment);
  els.factsJson.textContent = JSON.stringify(res.facts || {}, null, 2);

  // Sync compact Coach Insight right above Moves list
  els.ckCoachSnippet.classList.remove("hidden");
  els.ckSnippetMode.textContent = `Coach • ${modeLabel}`;
  els.ckSnippetTitle.innerHTML = renderRichCoachHtml(exp.headline);
  els.ckSnippetBody.innerHTML = renderRichCoachHtml(`${exp.why_it_hurts}\n${exp.learning_moment}`);

  if (exp.notice && !loadingAi) {
    els.coachNotice.textContent = exp.notice;
    els.coachNotice.classList.remove("hidden");
  } else {
    els.coachNotice.classList.add("hidden");
  }
}

async function loadGameSummary() {
  if (!state.review) return;
  els.summaryContent.innerHTML = `<p class="muted">Generating coaching summary...</p>`;
  try {
    const s = await apiJson("/api/summary", {
      method: "POST",
      body: JSON.stringify({ game_hash: state.review.game_hash }),
    });
    els.summaryContent.innerHTML = `
      ${s.notice ? `<div class="notice-banner">${s.notice}</div>` : ""}
      <div class="summary-section">
        <h4>Game Overview (${s.mode === "llm" ? s.model : "Engine-Verified"})</h4>
        <div class="rich-text">${renderRichCoachHtml(s.overview)}</div>
      </div>
      <div class="summary-section">
        <h4>What Went Well</h4>
        <ul>${s.strengths.map((x) => `<li>${renderRichCoachHtml(x)}</li>`).join("")}</ul>
      </div>
      <div class="summary-section">
        <h4>Key Turning Points</h4>
        <ul>${s.top_mistakes.map((x) => `<li>${renderRichCoachHtml(x)}</li>`).join("")}</ul>
      </div>
      <div class="summary-section">
        <h4>What To Practice Next</h4>
        <div class="rich-text">${renderRichCoachHtml(s.practice_focus)}</div>
      </div>
    `;
  } catch (err) {
    els.summaryContent.innerHTML = `<div class="notice-banner">${err.message}</div>`;
  }
}

function renderMoveHeader() {
  const move = getCurrentMove();
  if (!move) {
    els.moveTitle.textContent = "Starting Position";
    els.moveBadge.className = "badge hidden";
    els.moveSub.textContent = "Use > or Next Mistake to inspect the game.";
    return;
  }
  els.moveTitle.textContent = formatMoveLabel(move.move_number, move.color, move.san);
  const clsNoSpace = move.classification.replace(/\s+/g, "");
  els.moveBadge.textContent = move.classification;
  els.moveBadge.className = `badge badge-${clsNoSpace}`;
  els.moveSub.textContent = `Eval: ${formatEvalText(move.eval_before_cp, move.mate_before)} → ${formatEvalText(move.eval_after_cp, move.mate_after)} • Best: ${toFigurine(move.best_move_san)}`;
}

function goToPly(newPly) {
  if (!state.review) return;
  const maxPly = state.review.moves.length;
  state.ply = Math.max(0, Math.min(maxPly, newPly));
  state.variation = null;
  state.sandbox = null;
  state.chatHistory = [];
  boardView.clearAnnotations();
  els.askThread.innerHTML = "";
  els.sandboxExplainCard.classList.add("hidden");

  renderEvalBar();
  renderSandboxBar();
  renderBoardAndVariation();
  renderCriticalNav();
  renderMoveHeader();
  renderVerdictAndSnippet();
  renderMovesList();
  renderEvalChart(els.evalChart, state.review.moves, state.ply, goToPly);
  loadMoveExplanation(getCurrentMove());
  refreshCurrentPositionLines();
}

function startVariation(kind) {
  const move = getCurrentMove();
  if (!move) return;
  state.sandbox = null;
  renderSandboxBar();
  const isRef = kind === "refutation";
  const ucis = isRef ? move.refutation_line_uci : move.best_line_uci;
  const sans = isRef ? move.refutation_line_san : move.best_line_san;
  if (!ucis || ucis.length === 0) return;

  const startFen = isRef ? move.fen_after : move.fen_before;
  const fens = [startFen];
  let cur = startFen;
  for (const uci of ucis) {
    cur = applyUciToFen(cur, uci);
    fens.push(cur);
  }
  state.variation = {
    label: isRef ? "Refutation Line" : "Best Engine Line",
    fens,
    movesSan: sans,
    movesUci: ucis,
    idx: Math.min(1, ucis.length),
  };
  renderBoardAndVariation();
}

async function handleBoardMove(uciMove) {
  if (state.busyMove) return;
  state.busyMove = true;
  const currentFen = getCurrentFen();
  const autoReply = els.botAutoreply.checked;
  const botElo = getBotEloParam();

  els.ckLinesStatus.textContent = "Recalculating...";
  try {
    const res = await apiJson("/api/sandbox/move", {
      method: "POST",
      body: JSON.stringify({
        fen: currentFen,
        move: uciMove,
        bot_reply: autoReply,
        bot_elo: botElo,
      }),
    });

    if (!res.legal) {
      els.ckLinesStatus.textContent = res.error || "Illegal move";
      return;
    }

    state.variation = null;
    if (!state.sandbox) {
      state.sandbox = {
        anchorPly: state.ply,
        nodes: [{ fen: currentFen, moveSan: null, moveUci: null, byBot: false, evalData: null }],
      };
    }

    state.sandbox.nodes.push({
      fen: res.fen_after,
      moveSan: res.move_san,
      moveUci: res.move_uci,
      byBot: false,
      evalData: res.eval_after,
    });

    if (res.bot_reply && !res.bot_reply.game_over) {
      const br = res.bot_reply;
      state.sandbox.nodes.push({
        fen: br.fen_after,
        moveSan: br.bot_move_san,
        moveUci: br.bot_move_uci,
        byBot: true,
        evalData: br.eval_after,
      });
    }

    els.sandboxExplainCard.classList.add("hidden");
    renderEvalBar();
    renderSandboxBar();
    renderBoardAndVariation();
    renderVerdictAndSnippet();
    renderMovesList();
    refreshCurrentPositionLines();
  } catch (err) {
    els.ckLinesStatus.textContent = err.message;
  } finally {
    state.busyMove = false;
  }
}

async function handleBotMoveClick() {
  if (state.busyMove) return;
  state.busyMove = true;
  els.btnBotMove.disabled = true;
  const currentFen = getCurrentFen();
  try {
    const res = await apiJson("/api/sandbox/bot-move", {
      method: "POST",
      body: JSON.stringify({ fen: currentFen, elo: getBotEloParam() }),
    });
    if (res.game_over) {
      els.ckVerdict.textContent = res.outcome_text || "Game over";
      return;
    }
    state.variation = null;
    if (!state.sandbox) {
      state.sandbox = {
        anchorPly: state.ply,
        nodes: [{ fen: currentFen, moveSan: null, moveUci: null, byBot: false, evalData: null }],
      };
    }
    state.sandbox.nodes.push({
      fen: res.fen_after,
      moveSan: res.bot_move_san,
      moveUci: res.bot_move_uci,
      byBot: true,
      evalData: res.eval_after,
    });
    renderEvalBar();
    renderSandboxBar();
    renderBoardAndVariation();
    renderVerdictAndSnippet();
    renderMovesList();
    refreshCurrentPositionLines();
  } catch (err) {
    alert(err.message);
  } finally {
    state.busyMove = false;
    els.btnBotMove.disabled = false;
  }
}

function undoSandboxMove() {
  if (!state.sandbox || state.sandbox.nodes.length <= 1) return;
  const top = state.sandbox.nodes[state.sandbox.nodes.length - 1];
  // If Auto-Reply is on and bot made the last move, undo both bot reply and user's move
  if (els.botAutoreply.checked && top.byBot && state.sandbox.nodes.length > 2) {
    state.sandbox.nodes.pop();
    state.sandbox.nodes.pop();
  } else {
    state.sandbox.nodes.pop();
  }

  if (state.sandbox.nodes.length <= 1) {
    exitSandbox();
    return;
  }

  els.sandboxExplainCard.classList.add("hidden");
  renderEvalBar();
  renderSandboxBar();
  renderBoardAndVariation();
  renderVerdictAndSnippet();
  refreshCurrentPositionLines();
}

function exitSandbox() {
  if (!state.sandbox) return;
  const anchor = state.sandbox.anchorPly;
  state.sandbox = null;
  els.sandboxExplainCard.classList.add("hidden");
  if (state.review) {
    goToPly(anchor);
  } else {
    renderEvalBar();
    renderSandboxBar();
    renderBoardAndVariation();
    refreshCurrentPositionLines();
  }
}

async function explainLastSandboxMove() {
  if (!state.sandbox || state.sandbox.nodes.length < 2) return;
  // Find last user move (or last move if bot moved)
  let targetIdx = state.sandbox.nodes.length - 1;
  if (state.sandbox.nodes[targetIdx].byBot && targetIdx >= 2) {
    targetIdx -= 1;
  }
  const prevNode = state.sandbox.nodes[targetIdx - 1];
  const moveNode = state.sandbox.nodes[targetIdx];

  els.sandboxExplainCard.classList.remove("hidden");
  els.sandboxExplainTitle.textContent = `Explaining ${moveNode.moveSan}...`;
  els.sandboxExplainText.textContent = "Analyzing with Stockfish + Muse Ember 1.1...";

  try {
    const res = await apiJson("/api/what-if", {
      method: "POST",
      body: JSON.stringify({
        fen: prevNode.fen,
        candidate_move: moveNode.moveUci,
      }),
    });
    if (!res.legal) {
      els.sandboxExplainText.textContent = res.error || "Could not evaluate move.";
      return;
    }
    els.sandboxExplainTitle.innerHTML = `<span class="move-chip">${toFigurine(res.candidate_san)}</span> (${res.classification})`;
    els.sandboxExplainText.innerHTML = renderRichCoachHtml(res.explanation);
  } catch (err) {
    els.sandboxExplainText.textContent = err.message;
  }
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === name);
  });
  els.tabMoves.classList.toggle("hidden", name !== "moves");
  els.tabCoach.classList.toggle("hidden", name !== "coach");
  els.tabSummary.classList.toggle("hidden", name !== "summary");
}

function applyReview(review) {
  state.review = review;
  state.explanations.clear();
  state.variation = null;
  state.sandbox = null;
  els.emptyState.classList.add("hidden");
  switchTab("moves");

  state.flipped = review.player_color === "black";

  renderPlayers();
  renderChesskitOverviewAndBreakdown();
  renderMovesList();

  const firstCrit = review.critical_plies?.[0] ?? (review.moves.length ? 1 : 0);
  goToPly(firstCrit);
  loadGameSummary();
  refreshHealth();
}

async function analyzePgn(pgn, playerUsername = null) {
  els.progressBanner.classList.remove("hidden");
  els.progressStage.textContent = "Starting Stockfish analysis...";
  els.progressCount.textContent = "";
  els.progressFill.style.width = "10%";

  try {
    const startRes = await apiJson("/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        pgn,
        player_username: playerUsername || null,
      }),
    });

    if (startRes.status === "completed" && startRes.review) {
      els.progressFill.style.width = "100%";
      setTimeout(() => els.progressBanner.classList.add("hidden"), 250);
      applyReview(startRes.review);
      return;
    }

    const jobId = startRes.job_id;
    while (true) {
      await new Promise((r) => setTimeout(r, 350));
      const job = await apiJson(`/api/jobs/${jobId}`);
      const pct = job.total > 0 ? Math.round((job.progress / job.total) * 100) : 15;
      els.progressStage.textContent = job.stage || "Analyzing...";
      els.progressCount.textContent = `${job.progress} / ${job.total}`;
      els.progressFill.style.width = `${Math.max(8, Math.min(98, pct))}%`;

      if (job.status === "completed" && job.review) {
        els.progressFill.style.width = "100%";
        setTimeout(() => els.progressBanner.classList.add("hidden"), 250);
        applyReview(job.review);
        return;
      }
      if (job.status === "failed") {
        throw new Error(job.error || "Analysis failed.");
      }
    }
  } catch (err) {
    els.progressBanner.classList.add("hidden");
    alert(err.message);
  }
}

async function fetchGames() {
  const platform = els.platformSelect.value;
  const username = els.usernameInput.value.trim();
  if (!username) {
    alert("Enter a Chess.com or Lichess username first.");
    return;
  }

  els.fetchGamesBtn.disabled = true;
  els.fetchGamesBtn.textContent = "Loading...";
  try {
    const data = await apiJson(`/api/games/${platform}/${encodeURIComponent(username)}?limit=20`);
    els.gamesModalTitle.textContent = `${platform === "chesscom" ? "Chess.com" : "Lichess"} games for ${username}`;
    els.gamesList.innerHTML = "";

    if (!data.games || data.games.length === 0) {
      els.gamesList.innerHTML = `<p class="muted">No standard games found for this account.</p>`;
    } else {
      data.games.forEach((g) => {
        const item = document.createElement("div");
        item.className = "game-item";
        const wElo = g.white_elo ? ` (${g.white_elo})` : "";
        const bElo = g.black_elo ? ` (${g.black_elo})` : "";
        item.innerHTML = `
          <div>
            <div class="game-item-title">${g.white}${wElo} vs ${g.black}${bElo}</div>
            <div class="game-item-sub">${g.result} • ${g.time_control || "standard"} • ${g.opening || "Opening"} • ${g.date}</div>
          </div>
          <button class="btn btn-xs btn-primary">Review</button>
        `;
        item.addEventListener("click", () => {
          closeModals();
          analyzePgn(g.pgn, username);
        });
        els.gamesList.appendChild(item);
      });
    }
    openModal(els.gamesModal);
  } catch (err) {
    alert(err.message);
  } finally {
    els.fetchGamesBtn.disabled = false;
    els.fetchGamesBtn.textContent = "Load Games";
  }
}

function openModal(modal) { modal.classList.remove("hidden"); }
function closeModals() {
  document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
}

async function openSettingsModal() {
  const s = await apiJson("/api/settings");
  els.settingApiKey.value = "";
  els.settingKeyStatus.textContent = s.openrouter_configured
    ? "An OpenRouter API key is currently saved in .env."
    : "No OpenRouter API key saved yet (using engine-verified mode).";
  const presets = ["meta/muse-ember-1.1:free", "meta/muse-ember"];
  if (presets.includes(s.openrouter_model)) {
    els.settingModelSelect.value = s.openrouter_model;
    els.customModelWrap.classList.add("hidden");
  } else {
    els.settingModelSelect.value = "custom";
    els.customModelWrap.classList.remove("hidden");
    els.settingCustomModel.value = s.openrouter_model;
  }
  els.settingDepth.value = String(s.stockfish_depth || 16);
  els.settingDepthVal.textContent = els.settingDepth.value;
  openModal(els.settingsModal);
}

// Event Listeners
document.querySelectorAll(".tab").forEach((t) => {
  t.addEventListener("click", () => switchTab(t.dataset.tab));
});

els.btnOpenFullCoach.addEventListener("click", () => switchTab("coach"));

document.querySelectorAll(".modal-close, .modal-backdrop").forEach((el) => {
  el.addEventListener("click", closeModals);
});

els.fetchGamesBtn.addEventListener("click", fetchGames);
els.usernameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") fetchGames();
});

els.openPgnBtn.addEventListener("click", () => openModal(els.pgnModal));
els.pgnSampleBtn.addEventListener("click", () => { els.pgnTextarea.value = SAMPLE_PGN; });
els.pgnAnalyzeBtn.addEventListener("click", () => {
  const pgn = els.pgnTextarea.value.trim();
  if (!pgn) return;
  closeModals();
  analyzePgn(pgn);
});

els.loadSampleBtn.addEventListener("click", () => analyzePgn(SAMPLE_PGN, "Student"));
els.emptySettingsBtn.addEventListener("click", openSettingsModal);
els.openSettingsBtn.addEventListener("click", openSettingsModal);

els.settingModelSelect.addEventListener("change", () => {
  els.customModelWrap.classList.toggle("hidden", els.settingModelSelect.value !== "custom");
});
els.settingDepth.addEventListener("input", () => {
  els.settingDepthVal.textContent = els.settingDepth.value;
});
els.settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const model =
    els.settingModelSelect.value === "custom"
      ? els.settingCustomModel.value.trim()
      : els.settingModelSelect.value;
  const payload = {
    openrouter_model: model || "meta/muse-ember-1.1:free",
    stockfish_depth: Number(els.settingDepth.value),
  };
  if (els.settingApiKey.value.trim()) {
    payload.openrouter_api_key = els.settingApiKey.value.trim();
  }
  await apiJson("/api/settings", { method: "POST", body: JSON.stringify(payload) });
  state.explanations.clear();
  closeModals();
  await refreshHealth();
  if (state.review) {
    loadMoveExplanation(getCurrentMove());
    loadGameSummary();
  }
});

els.btnFirst.addEventListener("click", () => goToPly(0));
els.btnPrev.addEventListener("click", () => {
  if (state.sandbox) undoSandboxMove();
  else goToPly(state.ply - 1);
});
els.btnNext.addEventListener("click", () => goToPly(state.ply + 1));
els.btnLast.addEventListener("click", () => goToPly(state.review?.moves.length || 0));
els.btnFlip.addEventListener("click", () => {
  state.flipped = !state.flipped;
  renderPlayers();
  renderEvalBar();
  renderBoardAndVariation();
});

function toggleDrawMode(forceState = null) {
  const next = forceState === null ? !boardView.drawMode : Boolean(forceState);
  boardView.setDrawMode(next);
  els.btnDrawMode.classList.toggle("btn-draw-active", next);
  els.btnDrawMode.textContent = next ? "Drawing (D)" : "Draw (D)";
}

els.btnDrawMode.addEventListener("click", () => toggleDrawMode());
els.btnClearDraw.addEventListener("click", () => boardView.clearAnnotations());

function retryCurrentMove() {
  const move = getCurrentMove();
  if (!move) return;
  const targetPly = Math.max(0, state.ply - 1);
  goToPly(targetPly);
  const labelSide = move.color === "white" ? "White" : "Black";
  els.ckVerdict.textContent = `Retry ${move.move_number}${move.color === "white" ? "." : "..."}${move.san}: drag or click any ${labelSide} piece to test an alternative!`;
}

els.btnBotMove.addEventListener("click", handleBotMoveClick);
els.btnRetryMove.addEventListener("click", retryCurrentMove);
els.btnSandboxUndo.addEventListener("click", undoSandboxMove);
els.btnSandboxExplain.addEventListener("click", explainLastSandboxMove);
els.btnSandboxExit.addEventListener("click", exitSandbox);
els.closeSandboxExplain.addEventListener("click", () => {
  els.sandboxExplainCard.classList.add("hidden");
});

els.btnPlayRefutation.addEventListener("click", () => startVariation("refutation"));
els.btnPlayBest.addEventListener("click", () => startVariation("best"));
els.btnVarPrev.addEventListener("click", () => {
  if (!state.variation) return;
  state.variation.idx = Math.max(0, state.variation.idx - 1);
  renderBoardAndVariation();
});
els.btnVarNext.addEventListener("click", () => {
  if (!state.variation) return;
  state.variation.idx = Math.min(state.variation.movesUci.length, state.variation.idx + 1);
  renderBoardAndVariation();
});
els.btnVarExit.addEventListener("click", () => {
  state.variation = null;
  renderBoardAndVariation();
});

els.btnPrevMistake.addEventListener("click", () => {
  const crits = state.review?.critical_plies || [];
  const prev = [...crits].reverse().find((p) => p < state.ply);
  if (prev !== undefined) goToPly(prev);
});
els.btnNextMistake.addEventListener("click", () => {
  const crits = state.review?.critical_plies || [];
  const next = crits.find((p) => p > state.ply);
  if (next !== undefined) goToPly(next);
});

els.askForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = els.askInput.value.trim();
  if (!q) return;
  els.askInput.value = "";

  const userBubble = document.createElement("div");
  userBubble.className = "msg msg-user";
  userBubble.textContent = q;
  els.askThread.appendChild(userBubble);

  const coachBubble = document.createElement("div");
  coachBubble.className = "msg msg-coach";
  coachBubble.textContent = "Thinking...";
  els.askThread.appendChild(coachBubble);
  els.askThread.scrollTop = els.askThread.scrollHeight;

  try {
    const move = state.sandbox ? null : getCurrentMove();
    const res = await apiJson("/api/ask", {
      method: "POST",
      body: JSON.stringify({
        game_hash: state.sandbox ? null : (state.review?.game_hash || null),
        ply: state.sandbox ? null : (state.ply || null),
        fen: getCurrentFen(),
        question: q,
        move_context: move || {},
        history: state.chatHistory,
      }),
    });
    coachBubble.innerHTML = renderRichCoachHtml(res.answer);
    state.chatHistory.push({ role: "user", content: q });
    state.chatHistory.push({ role: "assistant", content: res.answer });
    if (res.notice) {
      const noteEl = document.createElement("div");
      noteEl.className = "muted";
      noteEl.style.marginTop = "4px";
      noteEl.textContent = `Note: ${res.notice}`;
      coachBubble.appendChild(noteEl);
      els.coachNotice.textContent = res.notice;
      els.coachNotice.classList.remove("hidden");
    }
  } catch (err) {
    coachBubble.textContent = `Error: ${err.message}`;
  }
  els.askThread.scrollTop = els.askThread.scrollHeight;
});

document.addEventListener("keydown", (e) => {
  const tag = (document.activeElement?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if (e.key === "ArrowLeft") {
    if (state.sandbox) {
      undoSandboxMove();
    } else if (state.variation) {
      state.variation.idx = Math.max(0, state.variation.idx - 1);
      renderBoardAndVariation();
    } else {
      goToPly(state.ply - 1);
    }
  } else if (e.key === "ArrowRight") {
    if (state.variation) {
      state.variation.idx = Math.min(state.variation.movesUci.length, state.variation.idx + 1);
      renderBoardAndVariation();
    } else if (!state.sandbox) {
      goToPly(state.ply + 1);
    }
  } else if (e.key === "Home") {
    goToPly(0);
  } else if (e.key === "End") {
    goToPly(state.review?.moves.length || 0);
  } else if (e.key === "f" || e.key === "F") {
    els.btnFlip.click();
  } else if (e.key === "d" || e.key === "D") {
    toggleDrawMode();
  } else if (e.key === "Escape") {
    if (boardView.drawMode) toggleDrawMode(false);
    boardView.clearAnnotations();
  }
});

refreshHealth();
