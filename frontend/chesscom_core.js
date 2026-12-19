import { parseFenBoard } from "/static/board.js?v=4";
import { browserEngine, BrowserEnginePool } from "/static/browser_engine.js?v=2";
import { normalizeFen, validatePlayableFen } from "/static/fen_scanner.js?v=1";
import {
  formatMoveLabel,
  formatMoveLabelHtml,
  renderRichCoachHtml,
  toFigurine,
  toFigurineHtml,
} from "/static/format.js?v=3";
import {
  getCachedExplanation,
  getCachedReview,
  getCachedSummary,
  listCachedReviews,
  saveCachedExplanation,
  saveCachedReview,
  saveCachedSummary,
} from "/static/local_cache.js?v=1";
import {
  isSoundEnabled,
  playIllegal,
  playMove,
  playSoundForSan,
  toggleSound,
} from "/static/sounds.js?v=3";

import {
  DEFAULT_OPENROUTER_MODEL,
  clearSavedChessProfile,
  findMatchingSavedUsernameInPgn,
  formatPlatformLabel,
  getSavedChessProfile,
  getUserSettings,
  matchesSavedUser,
  normalizePlatform,
  resolveCanonicalUsername,
  resolveSavedPlayerColor,
  saveChessProfile,
  saveUserSettings,
  shouldAutoFillUsernameOnPlatformSwitch,
} from "/static/user_profile.js?v=1";

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const BOT_TIERS = [
  { elo: 400, label: "Beginner", tag: "400" },
  { elo: 600, label: "Novice", tag: "600" },
  { elo: 800, label: "Casual", tag: "800" },
  { elo: 1000, label: "Club", tag: "1000" },
  { elo: 1200, label: "Club+", tag: "1200" },
  { elo: 1500, label: "Intermediate", tag: "1500" },
  { elo: 1800, label: "Advanced", tag: "1800" },
  { elo: 2200, label: "Master", tag: "2200" },
  { elo: null, label: "Stockfish", tag: "Max" },
];

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const SAMPLE_GAMES = {
  italian: {
    id: "italian",
    title: "Club Italian Game (Blunders & Attack)",
    username: "Student",
    pgn: `[Event "Sample Training Game"]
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
20. Qd3 Bh3+ 21. Kh2 Bxf1 22. Rxf1 Qg4 23. Bxf7 Rg7 24. Bd5 h5 25. Rg1 h4 0-1`,
  },
  opera: {
    id: "opera",
    title: "The Opera Game (Morphy 1858 — Sacrifices & Mate)",
    username: "Paul Morphy",
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[WhiteElo "2600"]
[BlackElo "1950"]
[Result "1-0"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6
7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8
13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
};

export const CLS_ORDER = [
  "Brilliant",
  "Great",
  "Best",
  "Excellent",
  "Good",
  "Book",
  "Inaccuracy",
  "Mistake",
  "Missed Win",
  "Blunder",
];

export const CLS_META = {
  Brilliant: {
    label: "Brilliant",
    short: "!!",
    color: "#1baca6",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 4h3.2l-.7 10.5H7.2L7.5 4zm0 12.6h3v3h-3v-3zm6-12.6h3.2l-.7 10.5h-2.8L13.5 4zm0 12.6h3v3h-3v-3z"/></svg>`,
  },
  Great: {
    label: "Great",
    short: "!",
    color: "#5c8bb0",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10.2 4h3.6l-.8 10.8h-2L10.2 4zm.1 12.8h3.4v3.2h-3.4v-3.2z"/></svg>`,
  },
  Best: {
    label: "Best",
    short: "★",
    color: "#96bc4b",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.85 5.78 6.38.93-4.61 4.5 1.09 6.35L12 17.06l-5.71 3 1.09-6.35-4.61-4.5 6.38-.93L12 2.5z"/></svg>`,
  },
  Excellent: {
    label: "Excellent",
    short: "✓",
    color: "#96bc4b",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7"/></svg>`,
  },
  Good: {
    label: "Good",
    short: "✓",
    color: "#96af8b",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 12.5 10.5 17 18 8"/></svg>`,
  },
  Book: {
    label: "Book",
    short: "📖",
    color: "#a88865",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 5.5A2.5 2.5 0 016.5 3H11v16H6.5A2.5 2.5 0 004 21.5v-16zM13 3h4.5A2.5 2.5 0 0120 5.5v16a2.5 2.5 0 00-2.5-2.5H13V3z"/></svg>`,
  },
  Inaccuracy: {
    label: "Inaccuracy",
    short: "?!",
    color: "#f7c631",
    textDark: true,
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9.1 8.4c0-1.9 1.4-3.2 3.3-3.2 1.8 0 3.1 1.1 3.1 2.7 0 1.2-.6 2-1.8 2.8-.9.6-1.2 1.1-1.2 2.1v.6h-2.4v-.8c0-1.4.5-2.2 1.6-3 .8-.6 1.2-1 1.2-1.6 0-.7-.5-1.1-1.2-1.1-.8 0-1.3.5-1.4 1.5H9.1zm.6 7.5h2.7v2.7H9.7v-2.7zm6-11.2h2.4l-.4 9.5h-1.6l-.4-9.5zm0 11.2h2.4v2.7h-2.4v-2.7z"/></svg>`,
  },
  Mistake: {
    label: "Mistake",
    short: "?",
    color: "#e6912c",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 8.3c0-2.4 1.8-4 4.2-4 2.3 0 3.9 1.4 3.9 3.4 0 1.5-.8 2.5-2.3 3.5-1.1.7-1.4 1.3-1.4 2.5v.6h-2.9v-.8c0-1.8.6-2.8 2-3.7 1-.7 1.5-1.2 1.5-2 0-.9-.7-1.5-1.6-1.5-1 0-1.7.7-1.8 2H8.5zm1.7 8.4h3.2v3.2h-3.2v-3.2z"/></svg>`,
  },
  "Missed Win": {
    label: "Miss",
    short: "✕",
    color: "#ff7769",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`,
  },
  Blunder: {
    label: "Blunder",
    short: "??",
    color: "#ca3431",
    textDark: false,
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5.2 8.2c0-2 1.5-3.4 3.5-3.4 1.9 0 3.2 1.1 3.2 2.8 0 1.2-.6 2-1.8 2.8-.9.6-1.1 1-1.1 2v.5H6.8v-.7c0-1.4.5-2.3 1.6-3 .8-.6 1.1-1 1.1-1.6 0-.7-.5-1.1-1.2-1.1s-1.2.5-1.3 1.7H5.2zm1.4 8h2.6v2.8H6.6v-2.8zm6.4-8c0-2 1.5-3.4 3.5-3.4 1.9 0 3.2 1.1 3.2 2.8 0 1.2-.6 2-1.8 2.8-.9.6-1.1 1-1.1 2v.5h-2.2v-.7c0-1.4.5-2.3 1.6-3 .8-.6 1.1-1 1.1-1.6 0-.7-.5-1.1-1.2-1.1s-1.2.5-1.3 1.7H13zm1.4 8H17v2.8h-2.6v-2.8z"/></svg>`,
  },
};

export const COACH_AVATAR_SVG = `
<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#273521"/>
  <path d="M14 57c2-11 9-16 18-16s16 5 18 16" fill="#4f7c31"/>
  <path d="M26 41l6 7 6-7" stroke="#f5f4f0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="32" cy="26" r="11" fill="#f3d2b3"/>
  <path d="M21 25c0-7 5-12 11-12s11 5 11 12c-2-3-5-4-11-4s-9 1-11 4z" fill="#d9d6cf"/>
  <rect x="22" y="24" width="8" height="6" rx="2.5" stroke="#262421" stroke-width="2" fill="rgba(255,255,255,0.2)"/>
  <rect x="34" y="24" width="8" height="6" rx="2.5" stroke="#262421" stroke-width="2" fill="rgba(255,255,255,0.2)"/>
  <line x1="30" y1="27" x2="34" y2="27" stroke="#262421" stroke-width="2"/>
  <path d="M27 33c2 2 8 2 10 0" stroke="#7c4f35" stroke-width="2" stroke-linecap="round"/>
  <circle cx="51" cy="14" r="6" fill="#81b64c"/>
  <path d="M48.5 14l1.7 1.8 3.5-3.6" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export const PHASE_ICONS = {
  crown: {
    label: "Masterful",
    color: "#1baca6",
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 18h18v2H3v-2zm0-2l2-9 5 4 2-6 2 6 5-4 2 9H3z"/></svg>`,
  },
  thumbs_up: {
    label: "Strong",
    color: "#81b64c",
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 10h4v11H2V10zm6 11h9.2c1 0 1.8-.6 2.1-1.5l1.6-5.3c.4-1.3-.6-2.7-2-2.7h-4.7l.7-3.6c.1-.7-.1-1.4-.6-1.9L13.2 5 8.6 9.8c-.4.4-.6 1-.6 1.6V21z"/></svg>`,
  },
  check: {
    label: "Solid",
    color: "#96bc4b",
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7"/></svg>`,
  },
  inaccuracy: {
    label: "Uneven",
    color: "#f7c631",
    svg: CLS_META.Inaccuracy.svg,
  },
  mistake: {
    label: "Rocky",
    color: "#e6912c",
    svg: CLS_META.Mistake.svg,
  },
  blunder: {
    label: "Rough",
    color: "#ca3431",
    svg: CLS_META.Blunder.svg,
  },
};

export function renderClsBadgeHtml(classification, sizeClass = "") {
  const meta = CLS_META[classification] || CLS_META.Good;
  const fg = meta.textDark ? "#262421" : "#ffffff";
  return `<span class="cls-badge ${sizeClass}" style="background:${meta.color};color:${fg}" title="${meta.label}">${meta.svg}</span>`;
}

export function getBadgeSpecForMove(move) {
  if (!move || !move.uci || move.uci.length < 4) return null;
  const meta = CLS_META[move.classification] || CLS_META.Good;
  return {
    square: move.uci.slice(2, 4),
    classification: meta.label,
    bgColor: meta.color,
    iconSvg: meta.textDark
      ? `<span style="color:#262421;display:flex;width:100%;height:100%;align-items:center;justify-content:center">${meta.svg}</span>`
      : meta.svg,
  };
}

export function formatEvalText(cp, mate) {
  if (mate !== null && mate !== undefined) {
    if (mate === 0) {
      if (cp > 0) return "1-0";
      if (cp < 0) return "0-1";
      return "#";
    }
    return `${mate > 0 ? "+" : "-"}M${Math.abs(mate)}`;
  }
  if (cp === null || cp === undefined) return "0.0";
  const val = cp / 100;
  if (Math.abs(val) < 0.05) return "0.0";
  return `${val > 0 ? "+" : ""}${val.toFixed(1)}`;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export function applyUciToFen(fen, uci) {
  const parts = (fen || START_FEN).trim().split(/\s+/);
  let castling = parts[2] || "-";
  const { grid, turn } = parseFenBoard(fen);
  const fromSq = uci.slice(0, 2);
  const toSq = uci.slice(2, 4);
  const fromFile = FILES.indexOf(uci[0]);
  const fromRank = Number(uci[1]);
  const toFile = FILES.indexOf(uci[2]);
  const toRank = Number(uci[3]);
  const fromRow = 8 - fromRank;
  const toRow = 8 - toRank;

  let piece = grid[fromRow]?.[fromFile];
  if (!piece) return fen;
  const movingPiece = piece;

  if (castling !== "-") {
    if (movingPiece === "K" || fromSq === "e1") castling = castling.replace(/[KQ]/g, "");
    if (movingPiece === "k" || fromSq === "e8") castling = castling.replace(/[kq]/g, "");
    if (fromSq === "h1" || toSq === "h1") castling = castling.replace("K", "");
    if (fromSq === "a1" || toSq === "a1") castling = castling.replace("Q", "");
    if (fromSq === "h8" || toSq === "h8") castling = castling.replace("k", "");
    if (fromSq === "a8" || toSq === "a8") castling = castling.replace("q", "");
    if (!castling) castling = "-";
  }

  let ep = "-";
  if (movingPiece === "P" && fromRank === 2 && toRank === 4) {
    ep = `${FILES[fromFile]}3`;
  } else if (movingPiece === "p" && fromRank === 7 && toRank === 5) {
    ep = `${FILES[fromFile]}6`;
  }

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
  return `${fenRows.join("/")} ${nextTurn} ${castling} ${ep} 0 1`;
}

const START_COUNTS = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const PIECE_VALS = { q: 9, r: 5, b: 3, n: 3, p: 1 };
const CAPTURED_GLYPHS = {
  whitePiece: { q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  blackPiece: { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" },
};

export function computeMaterialFromFen(fen) {
  const { grid } = parseFenBoard(fen);
  const onBoardW = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const onBoardB = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const row of grid) {
    for (const cell of row) {
      if (!cell) continue;
      const lower = cell.toLowerCase();
      if (!(lower in START_COUNTS)) continue;
      if (cell === cell.toUpperCase()) onBoardW[lower] += 1;
      else onBoardB[lower] += 1;
    }
  }

  let wScore = 0;
  let bScore = 0;
  const whiteCaptured = []; // Black pieces captured by White
  const blackCaptured = []; // White pieces captured by Black

  for (const pt of ["q", "r", "b", "n", "p"]) {
    wScore += onBoardW[pt] * PIECE_VALS[pt];
    bScore += onBoardB[pt] * PIECE_VALS[pt];
    const missingB = Math.max(0, START_COUNTS[pt] - onBoardB[pt]);
    for (let i = 0; i < missingB; i++) whiteCaptured.push(CAPTURED_GLYPHS.blackPiece[pt]);
    const missingW = Math.max(0, START_COUNTS[pt] - onBoardW[pt]);
    for (let i = 0; i < missingW; i++) blackCaptured.push(CAPTURED_GLYPHS.whitePiece[pt]);
  }

  return {
    whiteCaptured: whiteCaptured.join(""),
    blackCaptured: blackCaptured.join(""),
    whiteAdv: wScore > bScore ? wScore - bScore : 0,
    blackAdv: bScore > wScore ? bScore - wScore : 0,
  };
}

function gradeFromAccuracy(acc) {
  if (acc === null || acc === undefined) return null;
  if (acc >= 92) return "crown";
  if (acc >= 82) return "thumbs_up";
  if (acc >= 70) return "check";
  if (acc >= 58) return "inaccuracy";
  if (acc >= 45) return "mistake";
  return "blunder";
}

export function getPhaseStats(review) {
  if (!review) return null;
  if (review.phase_stats && review.phase_stats.white && review.phase_stats.black) {
    return review.phase_stats;
  }
  const out = { white: {}, black: {} };
  for (const color of ["white", "black"]) {
    for (const phase of ["opening", "middlegame", "endgame"]) {
      const bucket = (review.moves || [])
        .filter((m) => m.color === color && (m.facts?.phase || "middlegame") === phase)
        .map((m) => m.accuracy);
      if (bucket.length) {
        const avg = Math.round((bucket.reduce((a, b) => a + b, 0) / bucket.length) * 10) / 10;
        out[color][phase] = { accuracy: avg, count: bucket.length, grade: gradeFromAccuracy(avg) };
      } else {
        out[color][phase] = { accuracy: null, count: 0, grade: null };
      }
    }
  }
  return out;
}

export function getRatingEstimates(review) {
  if (!review) return { white: 1200, black: 1200 };
  const h = review.headers || {};
  const est = (acc, own, opp) => {
    const base = Number(opp || own || 1200);
    return Math.max(200, Math.min(2800, base + Math.round((acc - 75) * 18)));
  };
  return {
    white: review.white_rating_est || est(review.white_accuracy, h.WhiteElo, h.BlackElo),
    black: review.black_rating_est || est(review.black_accuracy, h.BlackElo, h.WhiteElo),
  };
}

export function getClassificationCounts(review) {
  const counts = {};
  for (const cls of CLS_ORDER) counts[cls] = { white: 0, black: 0 };
  if (!review) return counts;
  for (const m of review.moves || []) {
    if (counts[m.classification]) {
      counts[m.classification][m.color] += 1;
    }
  }
  return counts;
}

export function getKeyMoments(review) {
  if (!review) return [];
  const moves = review.moves || [];
  const critSet = new Set(review.critical_plies || []);
  const moments = moves.filter(
    (m) =>
      critSet.has(m.ply) ||
      ["Brilliant", "Great", "Blunder", "Missed Win", "Mistake"].includes(m.classification)
  );
  return moments;
}

export function renderChesscomEvalChart(svgEl, moves, activePly, onSelectPly, opts = {}) {
  if (!svgEl) return;
  svgEl.innerHTML = "";
  const w = opts.width || 600;
  const h = opts.height || 108;
  svgEl.setAttribute("viewBox", `0 0 ${w} ${h}`);

  if (!moves || moves.length === 0) return;

  const points = [50, ...moves.map((m) => m.win_prob_after)];
  const n = points.length;
  const xFor = (i) => (n <= 1 ? 0 : (i / (n - 1)) * w);
  const yFor = (wp) => h - (Math.max(2, Math.min(98, wp)) / 100) * h;

  const ns = "http://www.w3.org/2000/svg";

  // Optional Opening / Middlegame / Endgame bands (for Prototype 3 Story Arc)
  if (opts.showPhaseBands) {
    const phases = ["opening", "middlegame", "endgame"];
    const bandColors = {
      opening: "rgba(168, 136, 101, 0.14)",
      middlegame: "rgba(92, 139, 176, 0.12)",
      endgame: "rgba(129, 182, 76, 0.12)",
    };
    const spans = [];
    let curPhase = moves[0]?.facts?.phase || "opening";
    let startIdx = 0;
    moves.forEach((m, idx) => {
      const ph = m.facts?.phase || "middlegame";
      if (ph !== curPhase) {
        spans.push({ phase: curPhase, start: startIdx, end: idx });
        curPhase = ph;
        startIdx = idx;
      }
    });
    spans.push({ phase: curPhase, start: startIdx, end: n - 1 });

    spans.forEach((s) => {
      if (!phases.includes(s.phase)) return;
      const x1 = xFor(s.start);
      const x2 = xFor(s.end);
      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", String(x1));
      rect.setAttribute("y", "0");
      rect.setAttribute("width", String(Math.max(4, x2 - x1)));
      rect.setAttribute("height", String(h));
      rect.setAttribute("fill", bandColors[s.phase] || "transparent");
      svgEl.appendChild(rect);

      if (x2 - x1 > 46) {
        const lbl = document.createElementNS(ns, "text");
        lbl.setAttribute("x", String(x1 + 6));
        lbl.setAttribute("y", "13");
        lbl.setAttribute("fill", "#9e9b95");
        lbl.setAttribute("font-size", "9.5");
        lbl.setAttribute("font-weight", "700");
        lbl.textContent = s.phase.toUpperCase();
        svgEl.appendChild(lbl);
      }
    });
  }

  // 50% equilibrium line
  const mid = document.createElementNS(ns, "line");
  mid.setAttribute("x1", "0");
  mid.setAttribute("y1", String(h / 2));
  mid.setAttribute("x2", String(w));
  mid.setAttribute("y2", String(h / 2));
  mid.setAttribute("stroke", "#4a4742");
  mid.setAttribute("stroke-dasharray", "3 3");
  svgEl.appendChild(mid);

  // White area polygon
  const areaCoords = [
    `0,${h}`,
    ...points.map((wp, i) => `${xFor(i).toFixed(1)},${yFor(wp).toFixed(1)}`),
    `${w},${h}`,
  ].join(" ");
  const area = document.createElementNS(ns, "polygon");
  area.setAttribute("points", areaCoords);
  area.setAttribute("fill", "rgba(241, 240, 235, 0.24)");
  svgEl.appendChild(area);

  // Advantage curve line
  const line = document.createElementNS(ns, "polyline");
  line.setAttribute(
    "points",
    points.map((wp, i) => `${xFor(i).toFixed(1)},${yFor(wp).toFixed(1)}`).join(" ")
  );
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "#f1f0eb");
  line.setAttribute("stroke-width", "2");
  svgEl.appendChild(line);

  // Playhead cursor
  if (activePly >= 0 && activePly < n) {
    const cx = xFor(activePly);
    const cursor = document.createElementNS(ns, "line");
    cursor.setAttribute("x1", String(cx));
    cursor.setAttribute("y1", "0");
    cursor.setAttribute("x2", String(cx));
    cursor.setAttribute("y2", String(h));
    cursor.setAttribute("stroke", "#81b64c");
    cursor.setAttribute("stroke-width", "2.2");
    svgEl.appendChild(cursor);
  }

  // Dots for notable classifications
  const notable = new Set(["Brilliant", "Great", "Blunder", "Missed Win", "Mistake", "Inaccuracy"]);
  moves.forEach((m, idx) => {
    if (!notable.has(m.classification)) return;
    const meta = CLS_META[m.classification];
    const cx = xFor(idx + 1);
    const cy = yFor(m.win_prob_after);
    const circle = document.createElementNS(ns, "circle");
    circle.setAttribute("cx", String(cx));
    circle.setAttribute("cy", String(cy));
    const isHighlight = ["Brilliant", "Great", "Blunder", "Missed Win"].includes(m.classification);
    circle.setAttribute("r", isHighlight || m.is_critical ? "4.8" : "3.2");
    circle.setAttribute("fill", meta.color);
    circle.setAttribute("stroke", "#1f1d1a");
    circle.setAttribute("stroke-width", "1.4");
    circle.style.cursor = "pointer";
    const title = document.createElementNS(ns, "title");
    title.textContent = `${m.move_number}${m.color === "white" ? "." : "..."}${m.san} (${meta.label})`;
    circle.appendChild(title);
    circle.addEventListener("click", (e) => {
      e.stopPropagation();
      onSelectPly(m.ply);
    });
    svgEl.appendChild(circle);
  });

  svgEl.onclick = (e) => {
    const rect = svgEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSelectPly(Math.round(ratio * (n - 1)));
  };
}

export async function apiJson(url, options = {}) {
  const us = getUserSettings();
  const extraHeaders = {};
  if (us.openrouter_api_key) {
    extraHeaders["X-OpenRouter-Key"] = us.openrouter_api_key;
  }
  if (us.openrouter_model) {
    extraHeaders["X-OpenRouter-Model"] = us.openrouter_model;
  }
  const resp = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
      ...(options.headers || {}),
    },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.detail || `Request failed (${resp.status})`);
  }
  return data;
}

export class ChesscomSession {
  constructor({ onUpdate, onProgress } = {}) {
    this.onUpdate = onUpdate || (() => {});
    this.onProgress = onProgress || (() => {});

    this.review = null;
    this.position = null; // { fen, source, reliable, orientation, lowConfidenceSquares, evalData, scanNote }
    this.ply = 0;
    this.flipped = false;
    this.boardTheme = localStorage.getItem("cc_board_theme") || "green";
    this.variation = null; // { kind, label, moveRef, fens, movesSan, movesUci, stepsMeta, introText, idx, isAutoPlaying }
    this.sandbox = null; // { anchorPly, nodes: [{ fen, moveSan, moveUci, byBot, evalData }] }
    this.practice = null; // { active, elo, eloLabel, userColor, anchorPly }
    this.retry = null; // { active, targetPly, move, attempts, showHint, solved, result }
    this.explanations = new Map();
    this.summary = null;
    this.summaryLoading = false;
    this._explainInFlight = new Map();
    this._summaryInFlight = null;
    this.posEvalCache = new Map();
    this.chatHistory = [];
    this.health = null;
    this.lastAnalysisTiming = null;
    this.busyMove = false;
    this.shouldAnimateBoard = false;
    this._autoPlayTimer = null;

    this.applyBoardTheme(this.boardTheme);
  }

  isBrowserEngineActive() {
    return BrowserEnginePool.isSupported();
  }

  getEffectiveModel() {
    const us = getUserSettings();
    return (us.openrouter_model || "").trim() || this.health?.openrouter_model || DEFAULT_OPENROUTER_MODEL;
  }

  goHome() {
    this._stopAutoPlay();
    this.review = null;
    this.position = null;
    this.ply = 0;
    this.variation = null;
    this.sandbox = null;
    this.practice = null;
    this.retry = null;
    this.chatHistory = [];
    this.explanations.clear();
    this.summary = null;
    this.summaryLoading = false;
    this._explainInFlight.clear();
    this._summaryInFlight = null;
    this.lastAnalysisTiming = null;
    this.shouldAnimateBoard = false;
    try {
      sessionStorage.removeItem("cc_last_game_hash");
      sessionStorage.removeItem("cc_last_ply");
    } catch (_) {
      // ignore
    }
    window.history.replaceState({}, "", "/");
    this.onUpdate("empty");
    this.onUpdate("health");
  }

  _stopAutoPlay() {
    if (this._autoPlayTimer) {
      clearInterval(this._autoPlayTimer);
      this._autoPlayTimer = null;
    }
    if (this.variation) {
      this.variation.isAutoPlaying = false;
    }
  }

  applyBoardTheme(theme) {
    const valid = ["green", "walnut", "slate"].includes(theme) ? theme : "green";
    this.boardTheme = valid;
    localStorage.setItem("cc_board_theme", valid);
    document.body.classList.remove("theme-green", "theme-walnut", "theme-slate");
    document.body.classList.add(`theme-${valid}`);
  }

  async refreshHealth() {
    try {
      this.health = await apiJson("/api/health");
    } catch (_) {
      this.health = null;
    }
    this.onUpdate("health");
    return this.health;
  }

  getCurrentMove() {
    if (!this.review || this.ply === 0) return null;
    return this.review.moves[this.ply - 1] || null;
  }

  getBaseGameFen() {
    if (!this.review && this.position) {
      return this.position.fen;
    }
    if (!this.review || this.ply === 0) {
      return this.review?.moves[0]?.fen_before || START_FEN;
    }
    return this.getCurrentMove()?.fen_after || START_FEN;
  }

  getCurrentFen() {
    if (this.retry && this.retry.active) {
      if (this.retry.result && this.retry.result.fen_after) {
        return this.retry.result.fen_after;
      }
      return this.retry.move.fen_before;
    }
    if (this.sandbox && this.sandbox.nodes.length > 0) {
      return this.sandbox.nodes[this.sandbox.nodes.length - 1].fen;
    }
    if (this.variation) {
      return this.variation.fens[this.variation.idx];
    }
    return this.getBaseGameFen();
  }

  _syncUrlAndStorage() {
    if (this.review) {
      sessionStorage.setItem("cc_last_game_hash", this.review.game_hash);
      sessionStorage.setItem("cc_last_ply", String(this.ply));

      const url = new URL(window.location.href);
      url.searchParams.set("game", this.review.game_hash);
      url.searchParams.set("ply", String(this.ply));
      url.searchParams.delete("sample");
      url.searchParams.delete("fen");
      window.history.replaceState({}, "", url.toString());

      document.querySelectorAll("a.proto-pill[data-proto]").forEach((a) => {
        const base = a.dataset.baseHref || a.getAttribute("href").split("?")[0];
        a.dataset.baseHref = base;
        a.setAttribute("href", `${base}?game=${encodeURIComponent(this.review.game_hash)}&ply=${this.ply}`);
      });
      return;
    }
    if (this.position) {
      try {
        sessionStorage.removeItem("cc_last_game_hash");
        sessionStorage.removeItem("cc_last_ply");
      } catch (_) {
        // ignore
      }
      const url = new URL(window.location.href);
      url.searchParams.delete("game");
      url.searchParams.delete("ply");
      url.searchParams.delete("view");
      url.searchParams.delete("sample");
      url.searchParams.set("fen", this.position.fen);
      window.history.replaceState({}, "", url.toString());
    }
  }

  _seedPosEvalCacheFromReview(review) {
    if (!review?.moves) return;
    for (const m of review.moves) {
      if (m.fen_before && Array.isArray(m.alternatives) && m.alternatives.length > 0) {
        this.posEvalCache.set(m.fen_before, {
          fen: m.fen_before,
          turn: m.color,
          eval_cp: m.eval_before_cp,
          mate: m.mate_before,
          win_prob_white: m.win_prob_before,
          lines: m.alternatives,
          is_game_over: false,
          outcome_text: null,
        });
      }
    }
  }

  applyReview(review, initialPly = null) {
    this._stopAutoPlay();
    this.position = null;
    if (!review.player_color && review.headers) {
      const inferredColor = resolveSavedPlayerColor(review.headers);
      if (inferredColor) {
        review.player_color = inferredColor;
      }
    }
    this.review = review;
    this.explanations.clear();
    this.summary = null;
    this.summaryLoading = false;
    this._explainInFlight.clear();
    this._summaryInFlight = null;
    this.variation = null;
    this.sandbox = null;
    this.practice = null;
    this.retry = null;
    this.chatHistory = [];
    this.flipped = review.player_color === "black";
    this._seedPosEvalCacheFromReview(review);

    const maxPly = review.moves?.length || 0;
    let targetPly = initialPly !== null ? Number(initialPly) : null;
    if (targetPly === null || Number.isNaN(targetPly)) {
      targetPly = review.critical_plies?.[0] ?? (maxPly ? 1 : 0);
    }
    this.ply = Math.max(0, Math.min(maxPly, targetPly));
    this.shouldAnimateBoard = false;
    this._syncUrlAndStorage();
    this.onUpdate("review");
    this.goToPly(this.ply, { silent: true, animate: false });
    this.loadGameSummary();
    this.refreshHealth();
  }

  updateReviewInPlace(review) {
    if (!review) return;
    this.review = review;
    for (const [ply, val] of this.explanations.entries()) {
      if (val?.explanation?.mode !== "llm") {
        this.explanations.delete(ply);
      }
    }
    this._seedPosEvalCacheFromReview(review);
    this.onUpdate("review_refined");
    const m = this.getCurrentMove();
    if (m && !this.sandbox && !this.variation && !this.retry) {
      this.loadMoveExplanation(m);
    }
    this.refreshCurrentPositionLines();
  }

  loadFenPosition(
    rawFen,
    {
      source = "fen",
      reliable = true,
      orientation = "white",
      lowConfidenceSquares = [],
      flipped = null,
      scanNote = "",
    } = {}
  ) {
    const fen = normalizeFen(rawFen);
    this._stopAutoPlay();
    this.review = null;
    this.ply = 0;
    this.variation = null;
    this.sandbox = null;
    this.practice = null;
    this.retry = null;
    this.explanations.clear();
    this.summary = null;
    this.chatHistory = [];
    this.shouldAnimateBoard = false;
    this.flipped = flipped !== null ? Boolean(flipped) : orientation === "black";
    this.position = {
      fen,
      source,
      reliable: Boolean(reliable),
      orientation: orientation === "black" ? "black" : "white",
      lowConfidenceSquares: Array.isArray(lowConfidenceSquares) ? [...lowConfidenceSquares] : [],
      evalData: this.posEvalCache.get(fen) || null,
      scanNote: String(scanNote || ""),
    };
    this._syncUrlAndStorage();
    this.onUpdate("position");
    const validity = validatePlayableFen(fen);
    if (validity.ok) {
      this.refreshCurrentPositionLines();
    } else {
      this.onUpdate("lines_error", validity.reason);
    }
    return this.position;
  }

  updatePositionFen(nextFen, { clearLowConfidence = false } = {}) {
    const fen = normalizeFen(nextFen);
    if (!this.position) {
      return this.loadFenPosition(fen, { source: "fen" });
    }
    this._stopAutoPlay();
    this.sandbox = null;
    this.practice = null;
    this.retry = null;
    this.variation = null;
    this.chatHistory = [];
    this.shouldAnimateBoard = false;
    this.position.fen = fen;
    this.position.evalData = this.posEvalCache.get(fen) || null;
    if (clearLowConfidence) {
      this.position.lowConfidenceSquares = [];
      this.position.reliable = true;
    }
    this._syncUrlAndStorage();
    this.onUpdate("position");
    const validity = validatePlayableFen(fen);
    if (validity.ok) {
      this.refreshCurrentPositionLines();
    } else {
      this.onUpdate("lines_error", validity.reason);
    }
    return this.position;
  }

  async initFromUrlOrSession() {
    await this.refreshHealth();
    if (this.isBrowserEngineActive()) {
      browserEngine.idleWarmup(getUserSettings().wasm_workers);
    }
    const params = new URLSearchParams(window.location.search);
    const fenParam = params.get("fen");
    const sampleKey = params.get("sample");
    const gameHash = params.get("game") || sessionStorage.getItem("cc_last_game_hash");
    const plyParam = params.get("ply") || sessionStorage.getItem("cc_last_ply");

    if (fenParam) {
      try {
        this.loadFenPosition(fenParam, { source: "url" });
        return true;
      } catch (_) {
        // Fall through if URL fen is invalid
      }
    }

    if (sampleKey && SAMPLE_GAMES[sampleKey]) {
      const sg = SAMPLE_GAMES[sampleKey];
      await this.analyzePgn(sg.pgn, sg.username);
      return true;
    }

    if (gameHash) {
      try {
        const localCached = await getCachedReview(gameHash);
        if (localCached) {
          this.applyReview(localCached, plyParam !== null ? Number(plyParam) : null);
          return true;
        }
        const cached = await apiJson(`/api/reviews/${encodeURIComponent(gameHash)}`);
        await saveCachedReview(cached);
        this.applyReview(cached, plyParam !== null ? Number(plyParam) : null);
        return true;
      } catch (_) {
        // Fallback if hash not found
      }
    }

    this.onUpdate("empty");
    return false;
  }

  async _analyzePgnBrowser(
    pgn,
    playerUsername,
    depth,
    t0,
    { bypassCache = false, applyToUi = true, progressive = true } = {}
  ) {
    const us = getUserSettings();
    const workerCount = browserEngine.resolveWorkerCount(us.wasm_workers);

    this.onProgress({
      active: true,
      stage: `Preparing positions (${workerCount} browser Stockfish workers)...`,
      progress: 0,
      total: 1,
      pct: 6,
    });

    const posData = await apiJson("/api/pgn/positions", {
      method: "POST",
      body: JSON.stringify({
        pgn,
        player_username: playerUsername || null,
        depth,
      }),
    });

    const cached = bypassCache ? null : await getCachedReview(posData.game_hash);
    if (cached) {
      const effectiveReview =
        posData.player_color && cached.player_color !== posData.player_color
          ? { ...cached, player_color: posData.player_color }
          : cached;
      this.lastAnalysisTiming = {
        mode: "browser",
        workers: workerCount,
        seconds: 0,
        interactiveSeconds: 0,
        pass1Seconds: 0,
        pass2Seconds: 0,
        bookSkips: 0,
        forcedSkips: 0,
        depth: posData.depth,
        moves: effectiveReview.moves?.length || 0,
        cached: true,
        refining: false,
      };
      this.onProgress({ active: false, pct: 100 });
      if (applyToUi) this.applyReview(effectiveReview);
      return effectiveReview;
    }

    const fens = posData.fens || [];
    const gameOverSet = new Set(posData.game_over_indices || []);
    const bookEvals = posData.book_evals || {};
    const singleMoveSet = new Set(posData.single_move_indices || []);
    const singleMoveUci = posData.single_move_uci || {};

    const pass1Evals = fens.map(() => ({ cp: 0, mate: null, pv: [] }));
    let bookSkips = 0;
    for (const [k, v] of Object.entries(bookEvals)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < pass1Evals.length) {
        pass1Evals[idx] = v;
        bookSkips += 1;
      }
    }

    const pass1Depth = Math.max(10, posData.depth - 2);
    const earlyOpeningDepth = Math.max(10, posData.depth - 3);
    const pass1Tasks = [];
    for (let i = 0; i < fens.length; i++) {
      if (gameOverSet.has(i) || bookEvals[String(i)] || singleMoveSet.has(i)) {
        continue;
      }
      const isEarlyOpening = i < 10;
      pass1Tasks.push({
        idx: i,
        fen: fens[i],
        depth: isEarlyOpening ? earlyOpeningDepth : pass1Depth,
        multipv: 1,
        movetimeMs: isEarlyOpening ? 220 : 320,
      });
    }

    const p1Start = performance.now();
    const pass1Results = await browserEngine.evaluateBatch(pass1Tasks, {
      workers: us.wasm_workers,
      strategy: "reverse-chunks",
      onProgress: (done, total) => {
        const pct = total > 0 ? 10 + Math.round((done / total) * 65) : 75;
        this.onProgress({
          active: true,
          stage: `Fast scan (${workerCount} workers${bookSkips ? ` • ${bookSkips} book skipped` : ""})`,
          progress: done,
          total,
          pct,
        });
      },
    });
    const pass1Seconds = Number(((performance.now() - p1Start) / 1000).toFixed(2));

    pass1Tasks.forEach((task, taskIdx) => {
      const lines = pass1Results[taskIdx];
      if (lines && lines.length > 0) {
        pass1Evals[task.idx] = lines[0];
      }
    });

    // Propagate forced single-legal-move positions backwards in 0ms
    const forcedSkips = singleMoveSet.size;
    for (let i = fens.length - 2; i >= 0; i--) {
      if (singleMoveSet.has(i)) {
        const nxt = pass1Evals[i + 1] || { cp: 0, mate: null, pv: [] };
        const forcedUci = singleMoveUci[String(i)];
        const pv = forcedUci ? [forcedUci, ...(nxt.pv || []).slice(0, 7)] : [...(nxt.pv || [])];
        pass1Evals[i] = { cp: nxt.cp, mate: nxt.mate, pv };
      }
    }

    const useProgressive = Boolean(applyToUi && progressive);
    const build1Res = await apiJson("/api/review/build", {
      method: "POST",
      body: JSON.stringify({
        pgn,
        player_username: playerUsername || null,
        player_color: posData.player_color || null,
        depth: posData.depth,
        bypass_cache: true,
        include_pass2_plan: true,
        max_pass2: 8,
        max_sharp: 4,
        fast_mode: true,
        pass1_evals: pass1Evals,
      }),
    });

    const pass1Review = build1Res.review;
    const plan = build1Res.pass2_plan || {};
    const interactiveSeconds = Number(((performance.now() - t0) / 1000).toFixed(2));

    if (useProgressive) {
      this.lastAnalysisTiming = {
        mode: "browser",
        workers: workerCount,
        seconds: interactiveSeconds,
        interactiveSeconds,
        pass1Seconds,
        pass2Seconds: 0,
        bookSkips,
        forcedSkips,
        depth: posData.depth,
        moves: pass1Review.moves?.length || 0,
        cached: false,
        refining: true,
      };
      this.onProgress({ active: false, pct: 100 });
      this.applyReview(pass1Review);
    }

    const skipP2aSet = new Set(plan.skip_p2a_indices || []);
    const pass2Tasks = [];
    for (const idx of plan.pass2_indices || []) {
      const p2bTask = {
        kind: "p2b",
        idx,
        fen: fens[idx],
        depth: plan.deep_depth,
        multipv: 3,
        movetimeMs: 550,
      };
      const needsP2a = !skipP2aSet.has(idx) && !gameOverSet.has(idx + 1) && Boolean(fens[idx + 1]);
      if (needsP2a) {
        const p2aTask = {
          kind: "p2a",
          idx,
          fen: fens[idx + 1],
          depth: plan.deep_depth,
          multipv: 1,
          movetimeMs: 400,
        };
        // Pair before + after on the same worker so p2a reuses p2b's MultiPV=3 transposition table
        pass2Tasks.push({ kind: "pair", idx, subtasks: [p2bTask, p2aTask] });
      } else {
        pass2Tasks.push(p2bTask);
      }
    }
    for (const idx of plan.sharp_best_indices || []) {
      pass2Tasks.push({
        kind: "sh",
        idx,
        fen: fens[idx],
        depth: Math.min(16, posData.depth),
        multipv: 2,
        movetimeMs: 250,
      });
    }

    let finalReview = pass1Review;
    let pass2Seconds = 0;

    if (pass2Tasks.length > 0) {
      const p2Start = performance.now();
      const pass2Results = await browserEngine.evaluateBatch(pass2Tasks, {
        workers: us.wasm_workers,
        strategy: "fifo",
        onProgress: useProgressive
          ? null
          : (done, total) => {
              const pct = total > 0 ? 76 + Math.round((done / total) * 20) : 96;
              this.onProgress({
                active: true,
                stage: `Refining critical moments (${workerCount} workers)`,
                progress: done,
                total,
                pct,
              });
            },
      });
      pass2Seconds = Number(((performance.now() - p2Start) / 1000).toFixed(2));

      const pass2Before = {};
      const pass2After = {};
      const sharpBefore = {};
      pass2Tasks.forEach((task, taskIdx) => {
        const key = String(task.idx);
        if (task.kind === "pair") {
          const [resB, resA] = pass2Results[taskIdx] || [];
          pass2Before[key] = resB || [];
          pass2After[key] = resA?.[0] || { cp: 0, mate: null, pv: [] };
        } else if (task.kind === "p2b") {
          pass2Before[key] = pass2Results[taskIdx] || [];
        } else if (task.kind === "sh") {
          sharpBefore[key] = pass2Results[taskIdx] || [];
        }
      });

      finalReview = await apiJson("/api/review/build", {
        method: "POST",
        body: JSON.stringify({
          pgn,
          player_username: playerUsername || null,
          player_color: posData.player_color || null,
          depth: posData.depth,
          bypass_cache: bypassCache,
          include_pass2_plan: false,
          max_pass2: 8,
          max_sharp: 4,
          fast_mode: true,
          pass1_evals: pass1Evals,
          pass2_before: pass2Before,
          pass2_after: pass2After,
          sharp_before: sharpBefore,
        }),
      });
    } else if (!bypassCache) {
      // Persist directly if there were no Pass-2 tasks
      apiJson("/api/review/build", {
        method: "POST",
        body: JSON.stringify({
          pgn,
          player_username: playerUsername || null,
          player_color: posData.player_color || null,
          depth: posData.depth,
          bypass_cache: false,
          include_pass2_plan: false,
          max_pass2: 8,
          max_sharp: 4,
          fast_mode: true,
          pass1_evals: pass1Evals,
        }),
      }).catch(() => {});
    }

    if (!bypassCache) {
      await saveCachedReview(finalReview);
    }
    const seconds = Number(((performance.now() - t0) / 1000).toFixed(2));
    this.lastAnalysisTiming = {
      mode: "browser",
      workers: workerCount,
      seconds,
      interactiveSeconds,
      pass1Seconds,
      pass2Seconds,
      bookSkips,
      forcedSkips,
      depth: posData.depth,
      moves: finalReview.moves?.length || 0,
      cached: false,
      refining: false,
    };
    if (!useProgressive) {
      this.onProgress({ active: false, pct: 100 });
      if (applyToUi) {
        this.applyReview(finalReview);
      }
    } else {
      this.updateReviewInPlace(finalReview);
    }
    return finalReview;
  }

  async analyzePgn(pgn, playerUsername = null) {
    const t0 = performance.now();
    const us = getUserSettings();
    const depth = Math.max(10, Math.min(22, Number(us.stockfish_depth) || 16));

    try {
      if (!BrowserEnginePool.isSupported()) {
        throw new Error("Browser WebAssembly/Workers are not supported in this browser.");
      }
      return await this._analyzePgnBrowser(pgn, playerUsername, depth, t0);
    } catch (err) {
      this.onProgress({ active: false, error: err.message });
      throw err;
    }
  }

  goToPly(newPly, { silent = false, animate = null } = {}) {
    if (!this.review) return;
    this._stopAutoPlay();
    const oldPly = this.ply;
    const maxPly = this.review.moves.length;
    this.ply = Math.max(0, Math.min(maxPly, newPly));
    const delta = this.ply - oldPly;
    this.shouldAnimateBoard = animate !== null ? animate : Math.abs(delta) === 1;

    this.variation = null;
    this.sandbox = null;
    this.practice = null;
    this.retry = null;
    this.chatHistory = [];
    this._syncUrlAndStorage();

    if (!silent) {
      if (delta === 1) {
        const played = this.review.moves[this.ply - 1];
        playSoundForSan(played?.san || "");
      } else if (delta === -1) {
        const undone = this.review.moves[oldPly - 1];
        playSoundForSan(undone?.san || "");
      }
    }

    this.onUpdate("ply");

    const move = this.getCurrentMove();
    if (move) this.loadMoveExplanation(move);
    this.refreshCurrentPositionLines();
  }

  startVariation(kind, moveOverride = null) {
    const move = moveOverride || this.getCurrentMove();
    if (!move) return;
    this._stopAutoPlay();
    this.sandbox = null;
    this.practice = null;
    this.retry = null;

    const isExplain = kind === "explain" || kind === "refutation";
    const ucis = isExplain ? move.refutation_line_uci : move.best_line_uci;
    const sans = isExplain ? move.refutation_line_san : move.best_line_san;
    if (!ucis || ucis.length === 0) return;

    const startFen = isExplain ? move.fen_after : move.fen_before;
    const fens = [startFen];
    let cur = startFen;
    for (const uci of ucis) {
      cur = applyUciToFen(cur, uci);
      fens.push(cur);
    }

    const cachedExp = this.explanations.get(move.ply)?.explanation;
    const detExp = move.facts?.deterministic_explanation || {};
    const exp = cachedExp || detExp;

    let introText = "";
    const stepsMeta = [];

    if (isExplain) {
      const refSteps = move.facts?.refutation_walkthrough?.steps || [];
      introText =
        exp.why_it_hurts ||
        (move.facts?.played_move_issues?.length
          ? `After ${move.san}, this ${move.facts.played_move_issues[0]}.`
          : `Step forward 1 move at a time to see how the opponent punishes ${move.san}.`);
      for (let i = 0; i < ucis.length; i++) {
        stepsMeta.push({
          san: sans[i] || ucis[i],
          uci: ucis[i],
          narration: refSteps[i] || `Follow-up move: ${sans[i] || ucis[i]}.`,
        });
      }
    } else {
      const bestSteps = move.facts?.best_move_walkthrough?.steps || [];
      const bestReasons = move.facts?.best_move_reasons || [];
      const whySummary =
        exp.what_to_play_instead ||
        (bestReasons.length
          ? `${move.best_move_san} is best because it ${bestReasons.slice(0, 2).join(" and ")}.`
          : `${move.best_move_san} is the top Stockfish choice here.`);
      introText = whySummary;
      for (let i = 0; i < ucis.length; i++) {
        const rawStep = bestSteps[i] || `Follow-up: ${sans[i] || ucis[i]}.`;
        const narration = i === 0 ? `${whySummary}` : rawStep;
        stepsMeta.push({
          san: sans[i] || ucis[i],
          uci: ucis[i],
          narration,
        });
      }
    }

    // Explain starts at idx 0 (immediately after played move, before opponent reply).
    // Best starts at idx 1 (glides ONLY the 1st Best move onto the board from fen_before).
    const startIdx = isExplain ? 0 : Math.min(1, ucis.length);
    this.shouldAnimateBoard = !isExplain && startIdx === 1;
    if (!isExplain && sans[0]) {
      playSoundForSan(sans[0]);
    }

    this.variation = {
      kind: isExplain ? "explain" : "best",
      label: isExplain ? `Explaining ${move.san}` : `Why ${move.best_move_san} is Best`,
      moveRef: move,
      fens,
      movesSan: sans,
      movesUci: ucis,
      stepsMeta,
      introText,
      idx: startIdx,
      isAutoPlaying: false,
    };
    this.onUpdate("variation");
  }

  stepVariation(delta) {
    if (!this.variation) return;
    const prevIdx = this.variation.idx;
    const nextIdx = Math.max(0, Math.min(this.variation.movesUci.length, prevIdx + delta));
    if (nextIdx === prevIdx) {
      this._stopAutoPlay();
      this.onUpdate("variation");
      return;
    }
    this.variation.idx = nextIdx;
    this.shouldAnimateBoard = nextIdx - prevIdx === 1;
    if (delta > 0 && nextIdx > 0) {
      playSoundForSan(this.variation.movesSan[nextIdx - 1] || "");
    } else if (delta < 0) {
      playSoundForSan(this.variation.movesSan[prevIdx - 1] || "");
    }
    this.onUpdate("variation");
  }

  jumpVariationStep(targetIdx) {
    if (!this.variation) return;
    this._stopAutoPlay();
    const prevIdx = this.variation.idx;
    const clamped = Math.max(0, Math.min(this.variation.movesUci.length, targetIdx));
    this.variation.idx = clamped;
    this.shouldAnimateBoard = clamped - prevIdx === 1;
    if (clamped > 0) {
      playSoundForSan(this.variation.movesSan[clamped - 1] || "");
    }
    this.onUpdate("variation");
  }

  toggleVariationAutoPlay() {
    if (!this.variation) return;
    if (this._autoPlayTimer) {
      this._stopAutoPlay();
      this.onUpdate("variation");
      return;
    }
    if (this.variation.idx >= this.variation.movesUci.length) {
      this.variation.idx = this.variation.kind === "best" ? 1 : 0;
      this.shouldAnimateBoard = false;
      this.onUpdate("variation");
    }
    this.variation.isAutoPlaying = true;
    this.onUpdate("variation");
    this._autoPlayTimer = setInterval(() => {
      if (!this.variation || this.variation.idx >= this.variation.movesUci.length) {
        this._stopAutoPlay();
        this.onUpdate("variation");
        return;
      }
      this.stepVariation(1);
    }, 1250);
  }

  exitVariation() {
    this._stopAutoPlay();
    this.variation = null;
    this.shouldAnimateBoard = false;
    this.onUpdate("variation");
  }

  startRetry(moveOverride = null) {
    const move = moveOverride || this.getCurrentMove();
    if (!move) return;
    this._stopAutoPlay();
    this.variation = null;
    this.sandbox = null;
    this.practice = null;
    this.shouldAnimateBoard = false;
    this.retry = {
      active: true,
      targetPly: move.ply,
      move,
      attempts: 0,
      showHint: false,
      solved: false,
      revealed: false,
      result: null,
    };
    this.onUpdate("retry");
  }

  triggerRetryHint() {
    if (!this.retry) return;
    this.retry.showHint = true;
    this.onUpdate("retry");
  }

  revealRetrySolution() {
    if (!this.retry) return;
    const move = this.retry.move;
    this.retry.revealed = true;
    this.retry.solved = true;
    this.retry.showHint = false;
    this.shouldAnimateBoard = true;
    playSoundForSan(move.best_move_san);
    const bestUci = move.best_move_uci;
    this.retry.result = {
      legal: true,
      candidate_san: move.best_move_san,
      candidate_uci: bestUci,
      fen_after: applyUciToFen(move.fen_before, bestUci),
      classification: "Best",
      explanation: `Solution: **${move.best_move_san}** was the strongest move. ${move.facts?.deterministic_explanation?.what_to_play_instead || ""}`,
      isSolutionReveal: true,
    };
    this.onUpdate("retry");
  }

  exitRetry() {
    this.retry = null;
    this.shouldAnimateBoard = false;
    this.onUpdate("retry");
  }

  async startPracticeVsBot({ elo = 1000, eloLabel = "Club (1000)", userColor = null } = {}) {
    this._stopAutoPlay();
    this.variation = null;
    this.retry = null;
    const baseFen = this.getCurrentFen();
    const validity = validatePlayableFen(baseFen);
    if (!validity.ok) {
      alert(validity.reason);
      return;
    }
    const boardTurn = baseFen.split(" ")[1] === "b" ? "black" : "white";
    const resolvedUserColor = userColor || boardTurn;

    if (!this.sandbox) {
      this.sandbox = {
        anchorPly: this.ply,
        nodes: [{ fen: baseFen, moveSan: null, moveUci: null, byBot: false, evalData: null }],
      };
    }
    this.practice = {
      active: true,
      elo,
      eloLabel,
      userColor: resolvedUserColor,
      anchorPly: this.sandbox.anchorPly,
    };
    this.flipped = resolvedUserColor === "black";
    this.onUpdate("practice");

    if (boardTurn !== resolvedUserColor) {
      await new Promise((r) => setTimeout(r, 320));
      if (this.practice?.active) {
        await this.playBotMove(elo);
      }
    }
  }

  stopPracticeAndReturn() {
    this.practice = null;
    this.exitSandbox();
  }

  async _evalAndFormatPositionBrowser(fen, { depth = 14, multipv = 3, movetimeMs = 500, cancelPrevious = true } = {}) {
    const lines = await browserEngine.evaluateSingle(fen, {
      depth,
      multipv,
      movetimeMs,
      cancelPrevious,
    });
    return await apiJson("/api/position-eval", {
      method: "POST",
      body: JSON.stringify({
        fen,
        depth,
        multipv,
        precomputed_lines: lines,
      }),
    });
  }

  async _evalWhatIfBrowser(fen, candidateMove, actualMoveUci = null) {
    const applied = await apiJson("/api/sandbox/move", {
      method: "POST",
      body: JSON.stringify({ fen, move: candidateMove, skip_eval: true }),
    });
    if (!applied.legal) {
      return { legal: false, error: applied.error };
    }
    const us = getUserSettings();
    const depth = Math.min(18, Math.max(10, Number(us.stockfish_depth) || 16));
    const tasks = [{ fen, depth, multipv: 2, movetimeMs: 900 }];
    if (!applied.is_game_over) {
      tasks.push({ fen: applied.fen_after, depth, multipv: 1, movetimeMs: 900 });
    }
    const batch = await browserEngine.evaluateBatch(tasks, { workers: 2 });
    const beforeLines = batch[0] || [];
    const afterLine = batch[1]?.[0] || { cp: 0, mate: null, pv: [] };
    return await apiJson("/api/what-if", {
      method: "POST",
      body: JSON.stringify({
        fen,
        candidate_move: candidateMove,
        actual_move_uci: actualMoveUci,
        precomputed_before: beforeLines,
        precomputed_after: afterLine,
      }),
    });
  }

  async _playBotMoveBrowser(fen, elo = 1000) {
    const checkEv = await apiJson("/api/position-eval", {
      method: "POST",
      body: JSON.stringify({ fen, depth: 14, multipv: 1, precomputed_lines: [] }),
    });
    if (checkEv.is_game_over) {
      return {
        game_over: true,
        outcome_text: checkEv.outcome_text,
        eval_after: checkEv,
      };
    }

    const botUci = await browserEngine.pickBotMove(fen, { elo });
    if (!botUci) {
      return { game_over: true, outcome_text: "Game over", eval_after: null };
    }
    const applied = await apiJson("/api/sandbox/move", {
      method: "POST",
      body: JSON.stringify({ fen, move: botUci, skip_eval: true }),
    });
    if (!applied.legal) {
      return { game_over: true, outcome_text: "Game over", eval_after: null };
    }
    const evalAfter = await this._evalAndFormatPositionBrowser(applied.fen_after, {
      depth: 14,
      multipv: 3,
      movetimeMs: 450,
      cancelPrevious: false,
    });
    return {
      game_over: false,
      bot_move_san: applied.move_san,
      bot_move_uci: applied.move_uci,
      fen_after: applied.fen_after,
      elo_used: elo,
      eval_after: evalAfter,
    };
  }

  async handleBoardMove(uciMove, { botReply = false, botElo = 1000 } = {}) {
    if (this.busyMove) return;
    this.busyMove = true;

    try {
      if (this.retry && this.retry.active) {
        if (this.retry.solved) {
          this.retry.result = null;
          this.retry.solved = false;
          this.retry.revealed = false;
        }
        const res = await this._evalWhatIfBrowser(
          this.retry.move.fen_before,
          uciMove,
          this.retry.move.uci
        );
        if (!res.legal) {
          playIllegal();
          this.onUpdate("retry_illegal");
          return;
        }
        this.retry.attempts += 1;
        this.retry.result = res;
        const goodSet = new Set(["Brilliant", "Great", "Best", "Excellent"]);
        const isBest = res.candidate_uci === this.retry.move.best_move_uci;
        this.retry.solved = isBest || goodSet.has(res.classification);
        this.shouldAnimateBoard = true;
        playSoundForSan(res.candidate_san);
        this.onUpdate("retry");
        return;
      }

      const effectiveBotReply = this.practice?.active ? true : botReply;
      const effectiveBotElo = this.practice?.active ? this.practice.elo : botElo;
      const currentFen = this.getCurrentFen();
      const validity = validatePlayableFen(currentFen);
      if (!validity.ok) {
        playIllegal();
        this.onUpdate("sandbox_illegal", validity.reason);
        return;
      }
      const res = await apiJson("/api/sandbox/move", {
        method: "POST",
        body: JSON.stringify({
          fen: currentFen,
          move: uciMove,
          skip_eval: true,
        }),
      });
      if (!res.legal) {
        playIllegal();
        this.onUpdate("sandbox_illegal");
        return;
      }
      res.eval_after = await this._evalAndFormatPositionBrowser(res.fen_after, {
        depth: 14,
        multipv: 3,
        movetimeMs: 450,
        cancelPrevious: false,
      });
      this._stopAutoPlay();
      this.variation = null;
      if (!this.sandbox) {
        this.sandbox = {
          anchorPly: this.ply,
          nodes: [{ fen: currentFen, moveSan: null, moveUci: null, byBot: false, evalData: null }],
        };
      }
      this.sandbox.nodes.push({
        fen: res.fen_after,
        moveSan: res.move_san,
        moveUci: res.move_uci,
        byBot: false,
        evalData: res.eval_after,
      });
      this.shouldAnimateBoard = true;
      playSoundForSan(res.move_san, { isGameOver: Boolean(res.eval_after?.is_game_over) });
      this.onUpdate("sandbox");
      this.refreshCurrentPositionLines();

      if (effectiveBotReply && !res.eval_after?.is_game_over) {
        await new Promise((r) => setTimeout(r, 320));
        const botRes = await this._playBotMoveBrowser(res.fen_after, effectiveBotElo);
        if (!botRes.game_over && this.sandbox) {
          this.sandbox.nodes.push({
            fen: botRes.fen_after,
            moveSan: botRes.bot_move_san,
            moveUci: botRes.bot_move_uci,
            byBot: true,
            evalData: botRes.eval_after,
          });
          this.shouldAnimateBoard = true;
          playSoundForSan(botRes.bot_move_san, {
            isGameOver: Boolean(botRes.eval_after?.is_game_over),
          });
          this.onUpdate("sandbox");
          this.refreshCurrentPositionLines();
        } else if (botRes.game_over) {
          this.onUpdate("practice_gameover", botRes.outcome_text);
        }
      }
    } finally {
      this.busyMove = false;
    }
  }

  async playBotMove(botElo = 1000) {
    if (this.busyMove) return null;
    this.busyMove = true;
    try {
      const currentFen = this.getCurrentFen();
      const res = await this._playBotMoveBrowser(currentFen, botElo);
      if (res.game_over) {
        this.onUpdate("practice_gameover", res.outcome_text);
        return res;
      }
      this._stopAutoPlay();
      this.variation = null;
      this.retry = null;
      if (!this.sandbox) {
        this.sandbox = {
          anchorPly: this.ply,
          nodes: [{ fen: currentFen, moveSan: null, moveUci: null, byBot: false, evalData: null }],
        };
      }
      this.sandbox.nodes.push({
        fen: res.fen_after,
        moveSan: res.bot_move_san,
        moveUci: res.bot_move_uci,
        byBot: true,
        evalData: res.eval_after,
      });
      this.shouldAnimateBoard = true;
      playSoundForSan(res.bot_move_san, { isGameOver: Boolean(res.eval_after?.is_game_over) });
      this.onUpdate("sandbox");
      this.refreshCurrentPositionLines();
      return res;
    } finally {
      this.busyMove = false;
    }
  }

  undoSandboxMove(autoReplyActive = false) {
    if (!this.sandbox || this.sandbox.nodes.length <= 1) return;
    const top = this.sandbox.nodes[this.sandbox.nodes.length - 1];
    const shouldPopTwo = (autoReplyActive || this.practice?.active) && top.byBot && this.sandbox.nodes.length > 2;
    if (shouldPopTwo) {
      this.sandbox.nodes.pop();
      this.sandbox.nodes.pop();
    } else {
      this.sandbox.nodes.pop();
    }
    if (this.sandbox.nodes.length <= 1) {
      if (this.practice?.active) {
        this.shouldAnimateBoard = false;
        this.onUpdate("sandbox");
        this.refreshCurrentPositionLines();
        return;
      }
      this.exitSandbox();
      return;
    }
    this.shouldAnimateBoard = false;
    playMove();
    this.onUpdate("sandbox");
    this.refreshCurrentPositionLines();
  }

  exitSandbox() {
    this.practice = null;
    if (!this.sandbox) {
      this.onUpdate("sandbox");
      return;
    }
    const anchor = this.sandbox.anchorPly;
    this.sandbox = null;
    if (this.review) {
      this.goToPly(anchor, { silent: true, animate: false });
    } else {
      this.onUpdate("sandbox");
      this.refreshCurrentPositionLines();
    }
  }

  async explainLastSandboxMove() {
    if (!this.sandbox || this.sandbox.nodes.length < 2) return null;
    let targetIdx = this.sandbox.nodes.length - 1;
    if (this.sandbox.nodes[targetIdx].byBot && targetIdx >= 2) targetIdx -= 1;
    const prevNode = this.sandbox.nodes[targetIdx - 1];
    const moveNode = this.sandbox.nodes[targetIdx];
    return await this._evalWhatIfBrowser(prevNode.fen, moveNode.moveUci);
  }

  async loadMoveExplanation(move, { allowAi = false } = {}) {
    if (!move || !this.review) return null;
    const existing = this.explanations.get(move.ply);
    if (existing && (!allowAi || existing.explanation?.mode === "llm")) {
      this.onUpdate("explanation");
      return existing;
    }
    const modelKey = `${this.getEffectiveModel()}|pc=${this.review.player_color || "none"}|v2`;
    const cachedIdb = await getCachedExplanation(this.review.game_hash, move.ply, modelKey);
    if (cachedIdb) {
      this.explanations.set(move.ply, cachedIdb);
      if (this.ply === move.ply) {
        this.onUpdate("explanation");
      }
      return cachedIdb;
    }
    const det = move.facts?.deterministic_explanation;
    const localRes = det
      ? {
          ply: move.ply,
          explanation: {
            ...det,
            mode: "deterministic",
            model: null,
            notice: null,
          },
          facts: move.facts || {},
        }
      : null;

    if (!allowAi) {
      if (localRes) {
        this.explanations.set(move.ply, localRes);
      }
      if (this.ply === move.ply) {
        this.onUpdate("explanation");
      }
      return localRes;
    }

    const hasUserKey = Boolean(getUserSettings().openrouter_api_key);
    if (!hasUserKey) {
      if (localRes) {
        this.explanations.set(move.ply, localRes);
      }
      if (this.ply === move.ply) {
        this.onUpdate("explanation");
      }
      return localRes;
    }

    const inFlightKey = `${this.review.game_hash}:${move.ply}:${modelKey}`;
    if (this._explainInFlight.has(inFlightKey)) {
      return this._explainInFlight.get(inFlightKey);
    }

    if (this.ply === move.ply) {
      this.onUpdate("explanation_loading");
    }

    const targetGameHash = this.review.game_hash;
    const reqPromise = (async () => {
      try {
        const res = await apiJson("/api/explain", {
          method: "POST",
          body: JSON.stringify({
            game_hash: targetGameHash,
            ply: move.ply,
            move,
            headers: this.review.headers || {},
            player_color: this.review.player_color || null,
          }),
        });
        if (this.review?.game_hash === targetGameHash) {
          this.explanations.set(move.ply, res);
        }
        if (res.explanation?.mode === "llm") {
          await saveCachedExplanation(targetGameHash, move.ply, modelKey, res);
        }
        if (this.review?.game_hash === targetGameHash && this.ply === move.ply) {
          this.onUpdate("explanation");
        }
        return res;
      } catch (err) {
        if (this.review?.game_hash === targetGameHash && this.ply === move.ply) {
          this.onUpdate("explanation_error", err.message);
        }
        return null;
      } finally {
        this._explainInFlight.delete(inFlightKey);
      }
    })();

    this._explainInFlight.set(inFlightKey, reqPromise);
    return reqPromise;
  }

  async loadGameSummary({ allowAi = false } = {}) {
    if (!this.review) return null;
    if (this.summary && (!allowAi || this.summary.mode === "llm")) {
      this.onUpdate("summary");
      return this.summary;
    }
    const modelKey = this.getEffectiveModel();
    const cachedIdb = await getCachedSummary(this.review.game_hash, modelKey);
    if (cachedIdb) {
      this.summary = cachedIdb;
      this.onUpdate("summary");
      return cachedIdb;
    }
    if (!allowAi) {
      return null;
    }
    const hasUserKey = Boolean(getUserSettings().openrouter_api_key);
    if (!hasUserKey) {
      return null;
    }
    if (this._summaryInFlight) {
      return this._summaryInFlight;
    }

    const targetGameHash = this.review.game_hash;
    this.summaryLoading = true;
    this.onUpdate("summary_loading");

    const reqPromise = (async () => {
      try {
        const s = await apiJson("/api/summary", {
          method: "POST",
          body: JSON.stringify({
            game_hash: targetGameHash,
            review: this.review,
          }),
        });
        if (this.review?.game_hash === targetGameHash) {
          this.summary = s;
        }
        if (s.mode === "llm") {
          await saveCachedSummary(targetGameHash, modelKey, s);
        }
        return s;
      } catch (err) {
        if (this.review?.game_hash === targetGameHash) {
          this.onUpdate("summary_error", err.message);
        }
        return null;
      } finally {
        this._summaryInFlight = null;
        this.summaryLoading = false;
        if (this.review?.game_hash === targetGameHash) {
          this.onUpdate("summary");
        }
      }
    })();

    this._summaryInFlight = reqPromise;
    return reqPromise;
  }

  async refreshCurrentPositionLines() {
    const fen = this.getCurrentFen();
    const validity = validatePlayableFen(fen);
    if (!validity.ok) {
      this.onUpdate("lines_error", validity.reason);
      return null;
    }
    if (this.sandbox && this.sandbox.nodes.length > 0) {
      const last = this.sandbox.nodes[this.sandbox.nodes.length - 1];
      if (last.evalData) {
        this.onUpdate("lines", last.evalData);
        return last.evalData;
      }
    }
    if (this.posEvalCache.has(fen)) {
      const cached = this.posEvalCache.get(fen);
      if (!this.review && this.position && fen === this.position.fen) {
        this.position.evalData = cached;
      }
      this.onUpdate("lines", cached);
      return cached;
    }
    this.onUpdate("lines_loading");
    try {
      const ev = await this._evalAndFormatPositionBrowser(fen, {
        depth: 14,
        multipv: 3,
        movetimeMs: 500,
      });
      this.posEvalCache.set(fen, ev);
      if (!this.review && this.position && fen === this.position.fen) {
        this.position.evalData = ev;
      }
      if (this.getCurrentFen() === fen) {
        this.onUpdate("lines", ev);
      }
      return ev;
    } catch (err) {
      if (err?.name === "AbortError") {
        return null;
      }
      this.onUpdate("lines_error", err.message);
      return null;
    }
  }

  async askCoach(question) {
    const move = this.sandbox || this.retry ? null : this.getCurrentMove();
    const fen = this.getCurrentFen();
    let whatIfPrecomputed = null;

    const det = await apiJson("/api/detect-move", {
      method: "POST",
      body: JSON.stringify({ fen, question }),
    });
    if (det.detected) {
      const us = getUserSettings();
      const depth = Math.min(18, Math.max(10, Number(us.stockfish_depth) || 16));
      const batch = await browserEngine.evaluateBatch(
        [
          { fen, depth, multipv: 2, movetimeMs: 850 },
          { fen: det.fen_after, depth, multipv: 1, movetimeMs: 850 },
        ],
        { workers: 2 }
      );
      whatIfPrecomputed = {
        candidate_move: det.move_san,
        before: batch[0] || [],
        after: batch[1]?.[0] || { cp: 0, mate: null, pv: [] },
      };
    }

    let moveCtx = move || {};
    if (!move) {
      const evalData = this.posEvalCache.get(fen) || (!this.sandbox && this.position?.evalData) || null;
      const topLine = evalData?.lines?.[0];
      if (topLine) {
        moveCtx = {
          fen_before: fen,
          best_move_san: topLine.move_san,
          best_move_uci: topLine.move_uci,
          best_line_san: topLine.line_san || [],
          eval_before_cp: evalData.eval_cp,
          mate_before: evalData.mate,
          alternatives: evalData.lines,
        };
      }
    }

    const res = await apiJson("/api/ask", {
      method: "POST",
      body: JSON.stringify({
        game_hash: this.sandbox || this.retry ? null : this.review?.game_hash || null,
        ply: this.sandbox || this.retry ? null : this.ply || null,
        fen,
        question,
        player_color: this.review?.player_color || (this.practice?.active ? this.practice.userColor : null),
        move_context: moveCtx,
        history: this.chatHistory,
        what_if_precomputed: whatIfPrecomputed,
      }),
    });
    this.chatHistory.push({ role: "user", content: question });
    this.chatHistory.push({ role: "assistant", content: res.answer });
    return res;
  }

  getBoardRenderSpec() {
    const arrows = [];
    const highlights = [];
    let lastMove = null;
    let badge = null;
    let hintSquare = null;
    const animate = Boolean(this.shouldAnimateBoard);
    this.shouldAnimateBoard = false;

    if (this.retry && this.retry.active) {
      const rm = this.retry.move;
      if (this.retry.showHint && rm.best_move_uci) {
        hintSquare = rm.best_move_uci.slice(0, 2);
      }
      if (this.retry.result && this.retry.result.candidate_uci) {
        const uci = this.retry.result.candidate_uci;
        lastMove = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
        badge = {
          square: uci.slice(2, 4),
          classification: this.retry.result.classification,
          bgColor: (CLS_META[this.retry.result.classification] || CLS_META.Good).color,
          iconSvg: (CLS_META[this.retry.result.classification] || CLS_META.Good).svg,
        };
        if (this.retry.solved && rm.best_move_uci) {
          arrows.push({ uci: rm.best_move_uci, color: "#81b64c" });
        }
      }
    } else if (this.sandbox && this.sandbox.nodes.length > 1) {
      const topNode = this.sandbox.nodes[this.sandbox.nodes.length - 1];
      if (topNode.moveUci) {
        lastMove = { from: topNode.moveUci.slice(0, 2), to: topNode.moveUci.slice(2, 4) };
      }
      const bestLine = topNode.evalData?.lines?.[0];
      if (bestLine?.move_uci && !this.practice?.active) {
        arrows.push({ uci: bestLine.move_uci, color: "#81b64c" });
      }
    } else if (this.variation) {
      const idx = this.variation.idx;
      const isExplain = this.variation.kind === "explain";
      const rm = this.variation.moveRef;

      if (idx === 0 && isExplain && rm) {
        lastMove = { from: rm.uci.slice(0, 2), to: rm.uci.slice(2, 4) };
        badge = getBadgeSpecForMove(rm);
        const hang = rm.facts?.hanging_own_pieces?.[0]?.square;
        if (hang) {
          highlights.push({ square: hang, color: "#ca3431", opacity: 0.36 });
        }
      } else if (idx > 0) {
        const uci = this.variation.movesUci[idx - 1];
        lastMove = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
        if (!isExplain && idx === 1) {
          badge = {
            square: uci.slice(2, 4),
            classification: "Best",
            bgColor: CLS_META.Best.color,
            iconSvg: CLS_META.Best.svg,
          };
        }
      }

      const nextUci = this.variation.movesUci[idx];
      if (nextUci) {
        arrows.push({ uci: nextUci, color: isExplain ? "#5c8bb0" : "#81b64c" });
      }
    } else if (!this.review && this.position) {
      const evalData = this.posEvalCache.get(this.position.fen) || this.position.evalData;
      const bestLine = evalData?.lines?.[0];
      if (bestLine?.move_uci && !this.practice?.active) {
        arrows.push({ uci: bestLine.move_uci, color: "#81b64c" });
      }
      for (const sq of this.position.lowConfidenceSquares || []) {
        highlights.push({ square: sq, color: "#f7c631", opacity: 0.34 });
      }
    } else {
      const move = this.getCurrentMove();
      if (move) {
        lastMove = { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4) };
        badge = getBadgeSpecForMove(move);
        if (["Inaccuracy", "Mistake", "Blunder", "Missed Win"].includes(move.classification)) {
          if (move.best_move_uci && move.best_move_uci !== move.uci) {
            arrows.push({ uci: move.best_move_uci, color: "#81b64c" });
          }
          const ref0 = move.refutation_line_uci?.[0];
          if (ref0) {
            arrows.push({ uci: ref0, color: "#5c8bb0" });
            highlights.push({ square: ref0.slice(2, 4), color: "#81b64c", opacity: 0.32 });
          }
        } else if (move.best_move_uci) {
          arrows.push({ uci: move.best_move_uci, color: "#81b64c" });
        }
      }
    }

    return {
      fen: this.getCurrentFen(),
      flipped: this.flipped,
      lastMove,
      arrows,
      badge,
      hintSquare,
      highlights,
      animate,
      interactive: true,
    };
  }
}

export function bindSharedModals(session, { onAfterTheme, onProfileChange } = {}) {
  const openModal = (m) => m?.classList.remove("hidden");
  const closeModals = () => document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));

  document.querySelectorAll(".modal-close, .modal-backdrop").forEach((el) => {
    el.addEventListener("click", closeModals);
  });

  const brandHomeLink = document.getElementById("brand-home-link") || document.querySelector(".proto-brand");
  brandHomeLink?.addEventListener("click", (e) => {
    e.preventDefault();
    closeModals();
    session.goHome();
  });

  const themeSelect = document.getElementById("board-theme-select");
  if (themeSelect) {
    themeSelect.value = session.boardTheme;
    themeSelect.addEventListener("change", () => {
      session.applyBoardTheme(themeSelect.value);
      if (onAfterTheme) onAfterTheme();
    });
  }

  const soundBtn = document.getElementById("btn-sound-toggle");
  if (soundBtn) {
    const syncSoundBtn = () => {
      const on = isSoundEnabled();
      soundBtn.textContent = on ? "🔊 Sound" : "🔇 Muted";
      soundBtn.classList.toggle("cc-btn-accent", on);
      soundBtn.title = on ? "Click to mute chess sounds" : "Click to turn chess sounds on";
    };
    syncSoundBtn();
    soundBtn.addEventListener("click", () => {
      const nowOn = toggleSound();
      syncSoundBtn();
      if (nowOn) playMove();
    });
  }

  // Chess.com / Lichess Fetch & Saved Username Memory
  const platformSelect = document.getElementById("platform-select");
  const usernameInput = document.getElementById("username-input");
  const fetchBtn = document.getElementById("fetch-games-btn");
  const gamesModal = document.getElementById("games-modal");
  const gamesModalTitle = document.getElementById("games-modal-title");
  const gamesModalProfileBar = document.getElementById("games-modal-profile-bar");
  const gamesList = document.getElementById("games-list");

  const initProfile = getSavedChessProfile();
  let lastSelectedPlatform = normalizePlatform(platformSelect?.value || initProfile.platform);

  function syncTopbarSavedState(profile = getSavedChessProfile()) {
    const plat = normalizePlatform(platformSelect?.value || profile.platform);
    const savedForPlat = profile.usernames?.[plat] || "";
    const currentVal = (usernameInput?.value || "").trim();
    const isSaved = Boolean(
      savedForPlat && currentVal && currentVal.toLowerCase() === savedForPlat.toLowerCase()
    );
    usernameInput?.classList.toggle("is-saved-user", isSaved);
    if (usernameInput) {
      usernameInput.title = isSaved
        ? `Saved as your ${formatPlatformLabel(plat)} username (reused automatically)`
        : "Enter your Chess.com or Lichess username";
    }
  }

  function syncProfileUi({ overwriteInputs = false } = {}) {
    const profile = getSavedChessProfile();
    if (overwriteInputs) {
      if (platformSelect) {
        platformSelect.value = profile.platform;
        lastSelectedPlatform = profile.platform;
      }
      if (usernameInput) {
        usernameInput.value = profile.usernames?.[profile.platform] || profile.username || "";
      }
    }
    syncTopbarSavedState(profile);
    if (onProfileChange) onProfileChange(profile);
    return profile;
  }

  if (platformSelect) {
    platformSelect.value = initProfile.platform;
    lastSelectedPlatform = initProfile.platform;
  }
  if (usernameInput) {
    usernameInput.value = initProfile.usernames?.[initProfile.platform] || initProfile.username || "";
  }
  syncTopbarSavedState(initProfile);

  platformSelect?.addEventListener("change", () => {
    const nextPlat = normalizePlatform(platformSelect.value);
    const swap = shouldAutoFillUsernameOnPlatformSwitch(
      usernameInput?.value || "",
      lastSelectedPlatform,
      nextPlat,
      getSavedChessProfile()
    );
    if (swap.shouldReplace && usernameInput) {
      usernameInput.value = swap.nextValue;
    }
    lastSelectedPlatform = nextPlat;
    syncTopbarSavedState();
  });

  usernameInput?.addEventListener("input", () => {
    syncTopbarSavedState();
  });

  async function doFetchGames({ platformOverride = null, usernameOverride = null } = {}) {
    const platform = normalizePlatform(platformOverride || platformSelect?.value || "chesscom");
    if (platformSelect && platformSelect.value !== platform) {
      platformSelect.value = platform;
      lastSelectedPlatform = platform;
    }
    if (usernameOverride !== null && usernameOverride !== undefined && usernameInput) {
      usernameInput.value = String(usernameOverride).trim();
    }
    const username = String(
      usernameOverride !== null && usernameOverride !== undefined
        ? usernameOverride
        : usernameInput?.value || ""
    ).trim();
    if (!username) {
      alert("Enter a Chess.com or Lichess username first.");
      return;
    }
    if (fetchBtn) {
      fetchBtn.disabled = true;
      fetchBtn.textContent = "Loading...";
    }
    try {
      const data = await apiJson(`/api/games/${platform}/${encodeURIComponent(username)}?limit=20`);
      const games = data.games || [];
      const canonicalUsername = resolveCanonicalUsername(username, games);
      if (games.length > 0) {
        if (usernameInput) usernameInput.value = canonicalUsername;
        const existingProfile = getSavedChessProfile();
        if (!existingProfile.usernames?.[platform]) {
          saveChessProfile(platform, canonicalUsername);
          syncProfileUi();
        } else {
          syncTopbarSavedState(existingProfile);
        }
      }

      const currentProfile = getSavedChessProfile();
      const savedForPlat = currentProfile.usernames?.[platform] || "";
      const isAlreadySaved = Boolean(
        savedForPlat && savedForPlat.toLowerCase() === canonicalUsername.toLowerCase()
      );

      if (gamesModalTitle) {
        gamesModalTitle.textContent = `${formatPlatformLabel(platform)} games for ${canonicalUsername}`;
      }
      if (gamesModalProfileBar) {
        if (isAlreadySaved) {
          gamesModalProfileBar.classList.remove("hidden");
          gamesModalProfileBar.classList.add("is-saved");
          gamesModalProfileBar.textContent = `✓ Saved as your ${formatPlatformLabel(platform)} username for reuse`;
        } else if (games.length > 0) {
          gamesModalProfileBar.classList.remove("hidden", "is-saved");
          gamesModalProfileBar.textContent = `Click any game to review it and save ${canonicalUsername} as your ${formatPlatformLabel(platform)} username.`;
        } else {
          gamesModalProfileBar.classList.add("hidden");
          gamesModalProfileBar.classList.remove("is-saved");
        }
      }

      if (gamesList) {
        gamesList.innerHTML = "";
        if (!games.length) {
          gamesList.innerHTML = `<p class="muted">No standard games found for ${escapeHtml(canonicalUsername)}.</p>`;
        } else {
          games.forEach((g) => {
            const item = document.createElement("div");
            item.className = "game-item";
            const wElo = g.white_elo ? ` (${escapeHtml(g.white_elo)})` : "";
            const bElo = g.black_elo ? ` (${escapeHtml(g.black_elo)})` : "";
            const wYou = matchesSavedUser(g.white, currentProfile)
              ? ` <span class="cc-you-pill">You</span>`
              : "";
            const bYou = matchesSavedUser(g.black, currentProfile)
              ? ` <span class="cc-you-pill">You</span>`
              : "";
            item.innerHTML = `
              <div>
                <div class="game-item-title">${escapeHtml(g.white)}${wYou}${wElo} vs ${escapeHtml(g.black)}${bYou}${bElo}</div>
                <div class="game-item-sub">${escapeHtml(g.result)} • ${escapeHtml(g.time_control || "standard")} • ${escapeHtml(g.opening || "Opening")} • ${escapeHtml(g.date)}</div>
              </div>
              <button class="cc-btn cc-btn-xs cc-btn-green">Review</button>
            `;
            item.addEventListener("click", () => {
              saveChessProfile(platform, canonicalUsername);
              syncProfileUi({ overwriteInputs: true });
              closeModals();
              session.analyzePgn(g.pgn, canonicalUsername).catch((e) => alert(e.message));
            });
            gamesList.appendChild(item);
          });
        }
      }
      openModal(gamesModal);
    } catch (err) {
      alert(err.message);
    } finally {
      if (fetchBtn) {
        fetchBtn.disabled = false;
        fetchBtn.textContent = "Load";
      }
    }
  }

  fetchBtn?.addEventListener("click", () => doFetchGames());
  usernameInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doFetchGames();
  });

  // Paste PGN modal
  const openPgnBtn = document.getElementById("open-pgn-btn");
  const pgnModal = document.getElementById("pgn-modal");
  const pgnTextarea = document.getElementById("pgn-textarea");
  const pgnSampleBtn = document.getElementById("pgn-sample-btn");
  const pgnOperaBtn = document.getElementById("pgn-opera-btn");
  const pgnAnalyzeBtn = document.getElementById("pgn-analyze-btn");

  openPgnBtn?.addEventListener("click", () => openModal(pgnModal));
  pgnSampleBtn?.addEventListener("click", () => {
    if (pgnTextarea) pgnTextarea.value = SAMPLE_GAMES.italian.pgn;
  });
  pgnOperaBtn?.addEventListener("click", () => {
    if (pgnTextarea) pgnTextarea.value = SAMPLE_GAMES.opera.pgn;
  });
  pgnAnalyzeBtn?.addEventListener("click", () => {
    const pgn = (pgnTextarea?.value || "").trim();
    if (!pgn) return;
    const matchedUser = findMatchingSavedUsernameInPgn(pgn);
    closeModals();
    session.analyzePgn(pgn, matchedUser).catch((e) => alert(e.message));
  });

  // Recent / Cached Reviews modal
  const openRecentBtn = document.getElementById("open-recent-btn");
  const recentModal = document.getElementById("recent-modal");
  const recentList = document.getElementById("recent-list");

  openRecentBtn?.addEventListener("click", async () => {
    openModal(recentModal);
    if (!recentList) return;
    recentList.innerHTML = `<p class="muted">Loading cached games...</p>`;
    try {
      const [localRows, serverData] = await Promise.all([
        listCachedReviews(20).catch(() => []),
        apiJson("/api/reviews?limit=20").catch(() => ({ reviews: [] })),
      ]);
      const seen = new Set();
      const merged = [];
      for (const r of [...localRows, ...(serverData.reviews || [])]) {
        if (!r?.game_hash || seen.has(r.game_hash)) continue;
        seen.add(r.game_hash);
        merged.push(r);
      }
      recentList.innerHTML = "";
      if (!merged.length) {
        recentList.innerHTML = `<p class="muted">No analyzed games cached yet. Load a sample game or fetch from Chess.com!</p>`;
        return;
      }
      const savedProfile = getSavedChessProfile();
      merged.slice(0, 20).forEach((r) => {
        const item = document.createElement("div");
        item.className = "game-item";
        const wYou = matchesSavedUser(r.white, savedProfile)
          ? ` <span class="cc-you-pill">You</span>`
          : "";
        const bYou = matchesSavedUser(r.black, savedProfile)
          ? ` <span class="cc-you-pill">You</span>`
          : "";
        item.innerHTML = `
          <div>
            <div class="game-item-title">${escapeHtml(r.white)}${wYou} (${escapeHtml(r.white_accuracy)}%) vs ${escapeHtml(r.black)}${bYou} (${escapeHtml(r.black_accuracy)}%)</div>
            <div class="game-item-sub">${escapeHtml(r.result)} • ${escapeHtml(r.move_count)} plies • ${escapeHtml(r.opening || "Chess Game")}</div>
          </div>
          <button class="cc-btn cc-btn-xs cc-btn-green">Open</button>
        `;
        item.addEventListener("click", async () => {
          closeModals();
          try {
            const localFull = await getCachedReview(r.game_hash);
            if (localFull) {
              session.applyReview(localFull);
              return;
            }
            const full = await apiJson(`/api/reviews/${encodeURIComponent(r.game_hash)}`);
            await saveCachedReview(full);
            session.applyReview(full);
          } catch (err) {
            alert(err.message);
          }
        });
        recentList.appendChild(item);
      });
    } catch (err) {
      recentList.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
    }
  });

  // Settings Modal
  const openSettingsBtn = document.getElementById("open-settings-btn");
  const settingsModal = document.getElementById("settings-modal");
  const settingsForm = document.getElementById("settings-form");
  const settingChessPlatform = document.getElementById("setting-chess-platform");
  const settingChessUsername = document.getElementById("setting-chess-username");
  const btnClearChessUsername = document.getElementById("btn-clear-chess-username");
  const settingChessStatus = document.getElementById("setting-chess-status");
  const settingApiKey = document.getElementById("setting-api-key");
  const btnClearApiKey = document.getElementById("btn-clear-api-key");
  const settingKeyStatus = document.getElementById("setting-key-status");
  const settingModelSelect = document.getElementById("setting-model-select");
  const customModelWrap = document.getElementById("custom-model-wrap");
  const settingCustomModel = document.getElementById("setting-custom-model");
  const settingWasmWorkers = document.getElementById("setting-wasm-workers");
  const settingDepth = document.getElementById("setting-depth");
  const settingDepthVal = document.getElementById("setting-depth-val");

  let settingsLastPlatform = "chesscom";

  function renderSettingChessStatus(platform, value, profile = getSavedChessProfile()) {
    const norm = normalizePlatform(platform);
    const label = formatPlatformLabel(norm);
    const savedForPlat = profile.usernames?.[norm] || "";
    const trimmed = String(value || "").trim();
    if (savedForPlat && trimmed.toLowerCase() === savedForPlat.toLowerCase()) {
      return `Saved as your ${label} username — reused automatically for future games.`;
    }
    if (trimmed) {
      return `Click Save Settings to save ${trimmed} as your ${label} username.`;
    }
    return `No ${label} username saved yet. Checking a game automatically saves it.`;
  }

  async function openSettingsModal() {
    let s = { openrouter_configured: false, openrouter_model: DEFAULT_OPENROUTER_MODEL, stockfish_depth: 16, preset_models: [] };
    try {
      s = await apiJson("/api/settings");
    } catch (_) {
      // ignore if offline
    }
    const us = getUserSettings();
    const profile = getSavedChessProfile();

    if (settingChessPlatform) {
      settingChessPlatform.value = profile.platform;
    }
    settingsLastPlatform = profile.platform;
    if (settingChessUsername) {
      settingChessUsername.value = profile.usernames?.[profile.platform] || profile.username || "";
    }
    if (settingChessStatus) {
      settingChessStatus.textContent = renderSettingChessStatus(
        profile.platform,
        settingChessUsername?.value || "",
        profile
      );
    }

    if (settingApiKey) {
      settingApiKey.value = us.openrouter_api_key || "";
    }
    if (settingKeyStatus) {
      if (us.openrouter_api_key) {
        settingKeyStatus.textContent = "Key saved privately in this browser — AI requests use your own OpenRouter key.";
      } else {
        settingKeyStatus.textContent = "No key saved — currently in Stockfish-only mode. Paste a free or paid OpenRouter key above to enable AI coaching.";
      }
    }

    const activeModel = (us.openrouter_model || "").trim() || s.openrouter_model || DEFAULT_OPENROUTER_MODEL;
    if (settingModelSelect) {
      const optionValues = Array.from(settingModelSelect.options).map((o) => o.value).filter((v) => v !== "custom");
      if (optionValues.includes(activeModel)) {
        settingModelSelect.value = activeModel;
        customModelWrap?.classList.add("hidden");
      } else {
        settingModelSelect.value = "custom";
        customModelWrap?.classList.remove("hidden");
        if (settingCustomModel) settingCustomModel.value = activeModel;
      }
    }

    if (settingWasmWorkers) {
      settingWasmWorkers.value = String(us.wasm_workers || "auto");
    }

    const depthVal = Number(us.stockfish_depth || s.stockfish_depth || 16);
    if (settingDepth) settingDepth.value = String(depthVal);
    if (settingDepthVal) settingDepthVal.textContent = String(depthVal);
    openModal(settingsModal);
  }

  openSettingsBtn?.addEventListener("click", openSettingsModal);
  settingChessPlatform?.addEventListener("change", () => {
    const profile = getSavedChessProfile();
    const nextPlat = normalizePlatform(settingChessPlatform.value);
    const swap = shouldAutoFillUsernameOnPlatformSwitch(
      settingChessUsername?.value || "",
      settingsLastPlatform,
      nextPlat,
      profile
    );
    if (swap.shouldReplace && settingChessUsername) {
      settingChessUsername.value = swap.nextValue;
    }
    settingsLastPlatform = nextPlat;
    if (settingChessStatus) {
      settingChessStatus.textContent = renderSettingChessStatus(
        nextPlat,
        settingChessUsername?.value || "",
        profile
      );
    }
  });
  settingChessUsername?.addEventListener("input", () => {
    if (settingChessStatus) {
      settingChessStatus.textContent = renderSettingChessStatus(
        settingChessPlatform?.value || "chesscom",
        settingChessUsername.value
      );
    }
  });
  btnClearChessUsername?.addEventListener("click", () => {
    const plat = normalizePlatform(settingChessPlatform?.value || "chesscom");
    const updatedProfile = clearSavedChessProfile(plat);
    if (settingChessUsername) settingChessUsername.value = "";
    if (settingChessStatus) {
      settingChessStatus.textContent = renderSettingChessStatus(plat, "", updatedProfile);
    }
    syncProfileUi({ overwriteInputs: true });
  });
  settingModelSelect?.addEventListener("change", () => {
    customModelWrap?.classList.toggle("hidden", settingModelSelect.value !== "custom");
  });
  settingDepth?.addEventListener("input", () => {
    if (settingDepthVal) settingDepthVal.textContent = settingDepth.value;
  });
  btnClearApiKey?.addEventListener("click", () => {
    if (settingApiKey) settingApiKey.value = "";
    saveUserSettings({ openrouter_api_key: "" });
    session.explanations.clear();
    session.summary = null;
    session.onUpdate("health");
    if (settingKeyStatus) {
      settingKeyStatus.textContent = "Browser key cleared — Stockfish-only mode active.";
    }
  });

  settingsForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const model =
      settingModelSelect?.value === "custom"
        ? (settingCustomModel?.value || "").trim()
        : settingModelSelect?.value;

    saveUserSettings({
      openrouter_api_key: (settingApiKey?.value || "").trim(),
      openrouter_model: model || DEFAULT_OPENROUTER_MODEL,
      stockfish_depth: Number(settingDepth?.value || 16),
      wasm_workers: settingWasmWorkers?.value || "auto",
    });

    if (settingChessPlatform || settingChessUsername) {
      const chessPlat = normalizePlatform(settingChessPlatform?.value || "chesscom");
      const chessUser = (settingChessUsername?.value || "").trim();
      if (chessUser) {
        saveChessProfile(chessPlat, chessUser);
      } else {
        clearSavedChessProfile(chessPlat);
      }
      syncProfileUi({ overwriteInputs: true });
    }

    session.explanations.clear();
    session.summary = null;
    session.posEvalCache.clear();
    closeModals();
    session.onUpdate("health");
    if (session.review) {
      const m = session.getCurrentMove();
      if (m) session.loadMoveExplanation(m);
      session.loadGameSummary();
      session.refreshCurrentPositionLines();
    }
  });

  return { openModal, closeModals, openSettingsModal, fetchGames: doFetchGames, syncProfileUi };
}

export {
  clearSavedChessProfile,
  findMatchingSavedUsernameInPgn,
  formatMoveLabel,
  formatMoveLabelHtml,
  formatPlatformLabel,
  getSavedChessProfile,
  getUserSettings,
  isSoundEnabled,
  matchesSavedUser,
  normalizePlatform,
  renderRichCoachHtml,
  resolveCanonicalUsername,
  resolveSavedPlayerColor,
  saveChessProfile,
  saveUserSettings,
  shouldAutoFillUsernameOnPlatformSwitch,
  toFigurine,
  toFigurineHtml,
  toggleSound,
};
