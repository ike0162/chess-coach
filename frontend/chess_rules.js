const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const DEFAULT_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const KNIGHT_OFFSETS = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const KING_OFFSETS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

const ORTHO_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const DIAG_DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function coordsToSquare(r, c) {
  return `${FILES[c]}${8 - r}`;
}

function squareToCoords(sq) {
  if (!sq || sq.length !== 2) return null;
  const c = FILES.indexOf(sq[0]);
  const rank = Number(sq[1]);
  if (c < 0 || Number.isNaN(rank) || rank < 1 || rank > 8) return null;
  return { r: 8 - rank, c };
}

function isWhitePiece(ch) {
  return Boolean(ch) && ch === ch.toUpperCase();
}

function isPieceOfColor(ch, color) {
  if (!ch) return false;
  return color === "white" ? isWhitePiece(ch) : !isWhitePiece(ch);
}

function cloneGrid(grid) {
  return grid.map((row) => row.slice());
}

/**
 * Parse a FEN string into an 8x8 board grid and metadata.
 * Row 0 corresponds to rank 8, col 0 corresponds to file 'a'.
 */
export function parseFen(fen) {
  const parts = (fen || DEFAULT_FEN).trim().split(/\s+/);
  const rows = (parts[0] || DEFAULT_FEN.split(" ")[0]).split("/");
  const turn = parts[1] === "b" ? "black" : "white";
  const castling = parts[2] || "-";
  const rawEp = parts[3] || "-";
  const epSquare = /^[a-h][1-8]$/.test(rawEp) ? rawEp : null;

  const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let r = 0; r < 8; r++) {
    let c = 0;
    for (const ch of rows[r] || "") {
      if (/\d/.test(ch)) {
        c += Number(ch);
      } else if (c < 8) {
        grid[r][c] = ch;
        c += 1;
      }
    }
  }

  return { grid, turn, castling, epSquare };
}

/**
 * Return true if (row, col) is attacked by any piece belonging to `byColor`.
 */
export function isSquareAttacked(grid, row, col, byColor) {
  const isWhite = byColor === "white";

  // Pawn attacks (white pawns move toward row 0, so they attack from row + 1)
  const pawnRow = isWhite ? row + 1 : row - 1;
  const pawnChar = isWhite ? "P" : "p";
  if (inBounds(pawnRow, col - 1) && grid[pawnRow][col - 1] === pawnChar) return true;
  if (inBounds(pawnRow, col + 1) && grid[pawnRow][col + 1] === pawnChar) return true;

  // Knight attacks
  const knightChar = isWhite ? "N" : "n";
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const r = row + dr;
    const c = col + dc;
    if (inBounds(r, c) && grid[r][c] === knightChar) return true;
  }

  // King attacks
  const kingChar = isWhite ? "K" : "k";
  for (const [dr, dc] of KING_OFFSETS) {
    const r = row + dr;
    const c = col + dc;
    if (inBounds(r, c) && grid[r][c] === kingChar) return true;
  }

  // Orthogonal rays (rook / queen)
  const rookChar = isWhite ? "R" : "r";
  const queenChar = isWhite ? "Q" : "q";
  for (const [dr, dc] of ORTHO_DIRS) {
    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c)) {
      const ch = grid[r][c];
      if (ch) {
        if (ch === rookChar || ch === queenChar) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Diagonal rays (bishop / queen)
  const bishopChar = isWhite ? "B" : "b";
  for (const [dr, dc] of DIAG_DIRS) {
    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c)) {
      const ch = grid[r][c];
      if (ch) {
        if (ch === bishopChar || ch === queenChar) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

/**
 * Return true if `color`'s king is currently in check.
 */
export function isKingInCheck(grid, color) {
  const kingChar = color === "white" ? "K" : "k";
  const enemyColor = color === "white" ? "black" : "white";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (grid[r][c] === kingChar) {
        return isSquareAttacked(grid, r, c, enemyColor);
      }
    }
  }
  return false;
}

function applyPseudoMove(grid, move) {
  const next = cloneGrid(grid);
  const piece = next[move.fromR][move.fromC];
  next[move.fromR][move.fromC] = null;
  next[move.toR][move.toC] = piece;

  if (move.ep) {
    next[move.fromR][move.toC] = null;
  }

  if (move.castle) {
    if (move.toC === 6) {
      next[move.fromR][5] = next[move.fromR][7];
      next[move.fromR][7] = null;
    } else if (move.toC === 2) {
      next[move.fromR][3] = next[move.fromR][0];
      next[move.fromR][0] = null;
    }
  }

  return next;
}

/**
 * Generate all legal moves for the side to move in `fen`.
 * Returns an array of `{ from, to, capture, ep, castle, promotion }`.
 */
export function getLegalMoves(fen) {
  const { grid, turn, castling, epSquare } = parseFen(fen);
  const enemy = turn === "white" ? "black" : "white";
  const epCoords = epSquare ? squareToCoords(epSquare) : null;
  const pseudoMoves = [];

  const pushSlidingMoves = (r, c, dirs) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = grid[nr][nc];
        if (!target) {
          pseudoMoves.push({
            fromR: r,
            fromC: c,
            toR: nr,
            toC: nc,
            capture: false,
            ep: false,
            castle: false,
            promotion: false,
          });
        } else {
          if (isPieceOfColor(target, enemy)) {
            pseudoMoves.push({
              fromR: r,
              fromC: c,
              toR: nr,
              toC: nc,
              capture: true,
              ep: false,
              castle: false,
              promotion: false,
            });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = grid[r][c];
      if (!isPieceOfColor(piece, turn)) continue;
      const lower = piece.toLowerCase();

      if (lower === "p") {
        const dir = turn === "white" ? -1 : 1;
        const startRow = turn === "white" ? 6 : 1;
        const promoRow = turn === "white" ? 0 : 7;
        const enemyPawn = turn === "white" ? "p" : "P";

        const oneR = r + dir;
        if (inBounds(oneR, c) && !grid[oneR][c]) {
          pseudoMoves.push({
            fromR: r,
            fromC: c,
            toR: oneR,
            toC: c,
            capture: false,
            ep: false,
            castle: false,
            promotion: oneR === promoRow,
          });
          const twoR = r + 2 * dir;
          if (r === startRow && inBounds(twoR, c) && !grid[twoR][c]) {
            pseudoMoves.push({
              fromR: r,
              fromC: c,
              toR: twoR,
              toC: c,
              capture: false,
              ep: false,
              castle: false,
              promotion: false,
            });
          }
        }

        for (const dc of [-1, 1]) {
          const capC = c + dc;
          if (!inBounds(oneR, capC)) continue;
          const target = grid[oneR][capC];
          if (target && isPieceOfColor(target, enemy)) {
            pseudoMoves.push({
              fromR: r,
              fromC: c,
              toR: oneR,
              toC: capC,
              capture: true,
              ep: false,
              castle: false,
              promotion: oneR === promoRow,
            });
          } else if (
            epCoords &&
            epCoords.r === oneR &&
            epCoords.c === capC &&
            !target &&
            grid[r][capC] === enemyPawn
          ) {
            pseudoMoves.push({
              fromR: r,
              fromC: c,
              toR: oneR,
              toC: capC,
              capture: true,
              ep: true,
              castle: false,
              promotion: false,
            });
          }
        }
      } else if (lower === "n") {
        for (const [dr, dc] of KNIGHT_OFFSETS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = grid[nr][nc];
          if (!target || isPieceOfColor(target, enemy)) {
            pseudoMoves.push({
              fromR: r,
              fromC: c,
              toR: nr,
              toC: nc,
              capture: Boolean(target),
              ep: false,
              castle: false,
              promotion: false,
            });
          }
        }
      } else if (lower === "b") {
        pushSlidingMoves(r, c, DIAG_DIRS);
      } else if (lower === "r") {
        pushSlidingMoves(r, c, ORTHO_DIRS);
      } else if (lower === "q") {
        pushSlidingMoves(r, c, [...ORTHO_DIRS, ...DIAG_DIRS]);
      } else if (lower === "k") {
        for (const [dr, dc] of KING_OFFSETS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = grid[nr][nc];
          if (!target || isPieceOfColor(target, enemy)) {
            pseudoMoves.push({
              fromR: r,
              fromC: c,
              toR: nr,
              toC: nc,
              capture: Boolean(target),
              ep: false,
              castle: false,
              promotion: false,
            });
          }
        }

        const homeRow = turn === "white" ? 7 : 0;
        const kRight = turn === "white" ? "K" : "k";
        const qRight = turn === "white" ? "Q" : "q";
        const rookChar = turn === "white" ? "R" : "r";

        if (r === homeRow && c === 4 && !isKingInCheck(grid, turn)) {
          if (
            castling.includes(kRight) &&
            grid[homeRow][7] === rookChar &&
            !grid[homeRow][5] &&
            !grid[homeRow][6] &&
            !isSquareAttacked(grid, homeRow, 5, enemy) &&
            !isSquareAttacked(grid, homeRow, 6, enemy)
          ) {
            pseudoMoves.push({
              fromR: homeRow,
              fromC: 4,
              toR: homeRow,
              toC: 6,
              capture: false,
              ep: false,
              castle: true,
              promotion: false,
            });
          }
          if (
            castling.includes(qRight) &&
            grid[homeRow][0] === rookChar &&
            !grid[homeRow][3] &&
            !grid[homeRow][2] &&
            !grid[homeRow][1] &&
            !isSquareAttacked(grid, homeRow, 3, enemy) &&
            !isSquareAttacked(grid, homeRow, 2, enemy)
          ) {
            pseudoMoves.push({
              fromR: homeRow,
              fromC: 4,
              toR: homeRow,
              toC: 2,
              capture: false,
              ep: false,
              castle: true,
              promotion: false,
            });
          }
        }
      }
    }
  }

  const legalMoves = [];
  for (const m of pseudoMoves) {
    const nextGrid = applyPseudoMove(grid, m);
    if (!isKingInCheck(nextGrid, turn)) {
      legalMoves.push({
        from: coordsToSquare(m.fromR, m.fromC),
        to: coordsToSquare(m.toR, m.toC),
        capture: m.capture,
        ep: m.ep,
        castle: m.castle,
        promotion: m.promotion,
      });
    }
  }

  return legalMoves;
}

/**
 * Return a Set of legal destination square names (e.g. Set { "e3", "e4" })
 * for the piece on `fromSq` in `fen`.
 */
export function getLegalTargetsForSquare(fen, fromSq) {
  if (!fromSq) return new Set();
  const coords = squareToCoords(fromSq);
  if (!coords) return new Set();
  const { grid, turn } = parseFen(fen);
  const piece = grid[coords.r]?.[coords.c];
  if (!isPieceOfColor(piece, turn)) return new Set();

  const targets = new Set();
  for (const move of getLegalMoves(fen)) {
    if (move.from === fromSq) {
      targets.add(move.to);
    }
  }
  return targets;
}
