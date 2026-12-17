const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const VALID_PIECES = new Set(["P", "N", "B", "R", "Q", "K", "p", "n", "b", "r", "q", "k"]);
const CONFIDENCE_FLOOR_DEFAULT = 0.7;

const MODEL_URL = "/static/vendor/fenshot/chess-tiles-v2.onnx";
const WASM_PATHS = "/static/vendor/ort/";
const FENSHOT_MODULE_URL = "/static/vendor/fenshot/fenshot.mjs";
const ORT_MODULE_URL = "/static/vendor/ort/ort.wasm.min.mjs";

let _fenshotModulePromise = null;
let _recognizerInstance = null;

function _expandPlacementToGrid(placement) {
  const ranks = String(placement || "").split("/");
  if (ranks.length !== 8) {
    throw new Error("FEN must contain 8 ranks separated by '/'.");
  }
  const grid = [];
  for (let r = 0; r < 8; r++) {
    const row = [];
    for (const ch of ranks[r]) {
      if (ch >= "1" && ch <= "8") {
        const count = Number(ch);
        for (let i = 0; i < count; i++) row.push(null);
      } else if (VALID_PIECES.has(ch)) {
        row.push(ch);
      } else {
        throw new Error(`Invalid piece character '${ch}' in FEN.`);
      }
    }
    if (row.length !== 8) {
      throw new Error(`FEN rank ${8 - r} has ${row.length} squares (expected 8).`);
    }
    grid.push(row);
  }
  return grid;
}

function _encodeGridToPlacement(grid) {
  return grid
    .map((row) => {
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
    })
    .join("/");
}

function _inferCastlingFromGrid(grid) {
  let rights = "";
  if (grid[7]?.[4] === "K") {
    if (grid[7]?.[7] === "R") rights += "K";
    if (grid[7]?.[0] === "R") rights += "Q";
  }
  if (grid[0]?.[4] === "k") {
    if (grid[0]?.[7] === "r") rights += "k";
    if (grid[0]?.[0] === "r") rights += "q";
  }
  return rights || "-";
}

function _sanitizeCastlingForGrid(rawCastling, grid) {
  const maxRights = _inferCastlingFromGrid(grid);
  if (rawCastling === undefined || rawCastling === null) {
    return maxRights;
  }
  const trimmed = String(rawCastling).trim();
  if (!trimmed || trimmed === "-") return "-";
  if (!/^[KQkq]+$/.test(trimmed)) {
    throw new Error(`Invalid castling field '${trimmed}' in FEN.`);
  }
  let out = "";
  for (const ch of ["K", "Q", "k", "q"]) {
    if (trimmed.includes(ch) && maxRights.includes(ch)) {
      out += ch;
    }
  }
  return out || "-";
}

/**
 * Validate and canonicalize a 1..6 field FEN string into a clean 6-field FEN.
 * Sanitizes castling rights against actual king/rook squares and defaults missing fields.
 */
export function normalizeFen(rawFen, fallbackTurn = "w") {
  const cleaned = String(rawFen || "").trim();
  if (!cleaned) {
    throw new Error("Empty FEN string.");
  }
  const parts = cleaned.split(/\s+/);
  if (parts.length > 6) {
    throw new Error("FEN has too many fields.");
  }

  const grid = _expandPlacementToGrid(parts[0]);
  const placement = _encodeGridToPlacement(grid);

  let turn = fallbackTurn === "b" || fallbackTurn === "black" ? "b" : "w";
  if (parts[1] !== undefined) {
    if (parts[1] !== "w" && parts[1] !== "b") {
      throw new Error(`Invalid side to move '${parts[1]}' in FEN (expected 'w' or 'b').`);
    }
    turn = parts[1];
  }

  const castling = _sanitizeCastlingForGrid(parts[2], grid);
  const ep = parts[3] && /^[a-h][36]$/.test(parts[3]) ? parts[3] : "-";
  const halfmoveNum = parts[4] !== undefined ? Number(parts[4]) : 0;
  const halfmove =
    Number.isInteger(halfmoveNum) && halfmoveNum >= 0 ? String(halfmoveNum) : "0";
  const fullmoveNum = parts[5] !== undefined ? Number(parts[5]) : 1;
  const fullmove =
    Number.isInteger(fullmoveNum) && fullmoveNum >= 1 ? String(fullmoveNum) : "1";

  return `${placement} ${turn} ${castling} ${ep} ${halfmove} ${fullmove}`;
}

/**
 * Check whether a FEN represents a playable legal-style chess position
 * (exactly one white king, one black king, and no pawns on the 1st/8th ranks).
 */
export function validatePlayableFen(fen) {
  let grid;
  try {
    grid = _expandPlacementToGrid(String(fen || "").trim().split(/\s+/)[0]);
  } catch (err) {
    return { ok: false, reason: err.message };
  }

  let whiteKings = 0;
  let blackKings = 0;
  let invalidPawns = false;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = grid[r][c];
      if (p === "K") whiteKings += 1;
      else if (p === "k") blackKings += 1;
      else if ((p === "P" || p === "p") && (r === 0 || r === 7)) {
        invalidPawns = true;
      }
    }
  }

  if (whiteKings !== 1) {
    return {
      ok: false,
      reason:
        whiteKings === 0
          ? "Position needs a White king before Stockfish can analyze it."
          : "Position has multiple White kings. Use Edit Pieces to fix it.",
    };
  }
  if (blackKings !== 1) {
    return {
      ok: false,
      reason:
        blackKings === 0
          ? "Position needs a Black king before Stockfish can analyze it."
          : "Position has multiple Black kings. Use Edit Pieces to fix it.",
    };
  }
  if (invalidPawns) {
    return {
      ok: false,
      reason: "Pawns cannot sit on the 1st or 8th rank. Use Edit Pieces to adjust.",
    };
  }
  return { ok: true, reason: null };
}

/**
 * Return a normalized FEN with the active turn updated and en passant reset.
 */
export function setFenTurn(fen, turn) {
  const norm = normalizeFen(fen);
  const parts = norm.split(" ");
  const nextTurn = turn === "b" || turn === "black" ? "b" : "w";
  return `${parts[0]} ${nextTurn} ${parts[2]} - ${parts[4]} ${parts[5]}`;
}

/**
 * Rotate a FEN board 180 degrees (useful when correcting board perspective)
 * and recompute castling rights from home squares.
 */
export function rotateFen180(fen) {
  const norm = normalizeFen(fen);
  const parts = norm.split(" ");
  const grid = _expandPlacementToGrid(parts[0]);
  const rotatedGrid = grid
    .slice()
    .reverse()
    .map((row) => row.slice().reverse());
  const placement = _encodeGridToPlacement(rotatedGrid);
  const castling = _inferCastlingFromGrid(rotatedGrid);
  return `${placement} ${parts[1]} ${castling} - ${parts[4]} ${parts[5]}`;
}

/**
 * Place or clear a piece on a single algebraic square and recompute castling rights.
 */
export function setFenSquare(fen, square, pieceCharOrNull) {
  const sq = String(square || "").toLowerCase();
  if (!/^[a-h][1-8]$/.test(sq)) {
    throw new Error(`Invalid square '${square}'.`);
  }
  if (pieceCharOrNull !== null && pieceCharOrNull !== "" && !VALID_PIECES.has(pieceCharOrNull)) {
    throw new Error(`Invalid piece '${pieceCharOrNull}'.`);
  }
  const norm = normalizeFen(fen);
  const parts = norm.split(" ");
  const grid = _expandPlacementToGrid(parts[0]);
  const col = FILES.indexOf(sq[0]);
  const row = 8 - Number(sq[1]);
  grid[row][col] = pieceCharOrNull || null;
  const placement = _encodeGridToPlacement(grid);
  const castling = _inferCastlingFromGrid(grid);
  return `${placement} ${parts[1]} ${castling} - ${parts[4]} ${parts[5]}`;
}

/**
 * Heuristic check for whether pasted plain text is a FEN position.
 */
export function looksLikeFen(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed || trimmed.includes("\n")) return false;
  const parts = trimmed.split(/\s+/);
  if (parts.length > 6) return false;
  if (parts.length >= 2 && parts[1] !== "w" && parts[1] !== "b") return false;
  try {
    _expandPlacementToGrid(parts[0]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Map Fenshot's A1..H8 per-tile confidences onto algebraic square names
 * matching the resolved board orientation.
 */
export function extractLowConfidenceSquares(
  rawResult,
  orientation = "white",
  threshold = CONFIDENCE_FLOOR_DEFAULT
) {
  const confs = rawResult?.confidences;
  if (!Array.isArray(confs) || confs.length !== 64) {
    return [];
  }
  const isBlackBottom = orientation === "black";
  const squares = [];
  for (let i = 0; i < 64; i++) {
    if (typeof confs[i] === "number" && confs[i] < threshold) {
      const rawRankIdx = Math.floor(i / 8); // 0 = rank 1, 7 = rank 8
      const rawFileIdx = i % 8; // 0 = a, 7 = h
      const r = isBlackBottom ? 7 - rawRankIdx : rawRankIdx;
      const c = isBlackBottom ? 7 - rawFileIdx : rawFileIdx;
      squares.push(`${FILES[c]}${r + 1}`);
    }
  }
  return squares;
}

async function _getRecognizer() {
  if (_recognizerInstance) return _recognizerInstance;
  if (!_fenshotModulePromise) {
    _fenshotModulePromise = (async () => {
      const [fenshotMod, ortMod] = await Promise.all([
        import(FENSHOT_MODULE_URL),
        import(ORT_MODULE_URL),
      ]);
      if (ortMod?.env?.wasm) {
        ortMod.env.wasm.wasmPaths = WASM_PATHS;
        if (!globalThis.crossOriginIsolated) {
          ortMod.env.wasm.numThreads = 1;
        }
      }
      return fenshotMod;
    })();
  }
  const mod = await _fenshotModulePromise;
  if (!_recognizerInstance) {
    _recognizerInstance = mod.createRecognizer({
      modelUrl: MODEL_URL,
      wasmPaths: WASM_PATHS,
    });
  }
  return _recognizerInstance;
}

/**
 * Scan a screenshot/image File, Blob, HTMLImageElement, or ImageBitmap locally
 * in the browser via @scoriiu/fenshot.
 */
export async function scanBoardImage(source, { onStatus } = {}) {
  if (!source) {
    return { found: false, reason: "No image provided." };
  }
  if (onStatus) onStatus("Loading board scanner...");
  const recognizer = await _getRecognizer();
  const fenshotMod = await _fenshotModulePromise;

  if (onStatus) onStatus("Scanning chessboard...");
  const result = await recognizer.recognize(source);
  if (!result) {
    return { found: false };
  }

  const { placement, orientation } = fenshotMod.resolveOrientation(result.placement);
  const rawFen = fenshotMod.placementToFen(placement, "w");
  const fen = normalizeFen(rawFen, "w");
  const threshold =
    typeof fenshotMod.CONFIDENCE_FLOOR === "number"
      ? fenshotMod.CONFIDENCE_FLOOR
      : CONFIDENCE_FLOOR_DEFAULT;
  const lowConfidenceSquares = extractLowConfidenceSquares(result, orientation, threshold);

  return {
    found: true,
    fen,
    orientation,
    reliable: Boolean(result.reliable),
    plausible: Boolean(result.plausible),
    minConfidence: result.minConfidence,
    meanConfidence: result.meanConfidence,
    lowConfidenceSquares,
  };
}

/**
 * Extract the first image File/Blob from a ClipboardEvent's clipboardData.
 */
export function extractImageFromClipboard(clipboardData) {
  if (!clipboardData) return null;
  const items = Array.from(clipboardData.items || []);
  for (const item of items) {
    if (item.kind === "file" && item.type && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  const files = Array.from(clipboardData.files || []);
  return files.find((f) => f.type && f.type.startsWith("image/")) || null;
}

/**
 * Extract the first image File from a DragEvent's dataTransfer.
 */
export function extractImageFromDataTransfer(dataTransfer) {
  if (!dataTransfer) return null;
  const files = Array.from(dataTransfer.files || []);
  return files.find((f) => f.type && f.type.startsWith("image/")) || null;
}
