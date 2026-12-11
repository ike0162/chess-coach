import { PIECE_SVGS } from "/static/pieces.js";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export function parseFenBoard(fen) {
  const parts = (fen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").split(" ");
  const rows = parts[0].split("/");
  const turn = parts[1] === "b" ? "black" : "white";
  const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let r = 0; r < 8; r++) {
    let c = 0;
    for (const ch of rows[r] || "") {
      if (/\d/.test(ch)) {
        c += Number(ch);
      } else {
        grid[r][c] = ch;
        c += 1;
      }
    }
  }
  return { grid, turn };
}

function squareToCoords(sq, flipped) {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankNum = Number(sq[1]);
  const row = flipped ? rankNum - 1 : 8 - rankNum;
  const col = flipped ? 7 - fileIdx : fileIdx;
  return {
    x: col * 100 + 50,
    y: row * 100 + 50,
  };
}

export class ChessBoardView {
  constructor(containerEl, { onSquareMove } = {}) {
    this.container = containerEl;
    this.onSquareMove = onSquareMove || (() => {});
    this.fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    this.flipped = false;
    this.lastMove = null; // { from, to }
    this.arrows = []; // [{ uci, color }]
    this.interactive = true;
    this.selectedSquare = null;
    this.dragFromSquare = null;
    this.render();
  }

  setState({ fen, flipped, lastMove, arrows, interactive } = {}) {
    if (fen !== undefined) {
      if (fen !== this.fen) {
        this.selectedSquare = null;
      }
      this.fen = fen;
    }
    if (flipped !== undefined) this.flipped = flipped;
    if (lastMove !== undefined) this.lastMove = lastMove;
    if (arrows !== undefined) this.arrows = arrows;
    if (interactive !== undefined) {
      this.interactive = interactive;
      if (!interactive) this.selectedSquare = null;
    }
    this.render();
  }

  _isTurnPiece(pieceChar) {
    if (!pieceChar) return false;
    const { turn } = parseFenBoard(this.fen);
    const isWhitePiece = pieceChar === pieceChar.toUpperCase();
    return (turn === "white" && isWhitePiece) || (turn === "black" && !isWhitePiece);
  }

  _emitMove(fromSq, toSq) {
    if (!fromSq || !toSq || fromSq === toSq) return;
    const { grid, turn } = parseFenBoard(this.fen);
    const fromCol = FILES.indexOf(fromSq[0]);
    const fromRow = 8 - Number(fromSq[1]);
    const movingPiece = grid[fromRow]?.[fromCol];

    let promo = "";
    if (
      (movingPiece === "P" && toSq[1] === "8" && turn === "white") ||
      (movingPiece === "p" && toSq[1] === "1" && turn === "black")
    ) {
      promo = "q";
    }
    this.selectedSquare = null;
    this.dragFromSquare = null;
    this.render();
    this.onSquareMove(`${fromSq}${toSq}${promo}`);
  }

  _handleSquareClick(sqName, pieceChar) {
    if (!this.interactive) return;

    if (!this.selectedSquare) {
      if (this._isTurnPiece(pieceChar)) {
        this.selectedSquare = sqName;
        this.render();
      }
      return;
    }

    if (this.selectedSquare === sqName) {
      this.selectedSquare = null;
      this.render();
      return;
    }

    if (this._isTurnPiece(pieceChar)) {
      this.selectedSquare = sqName;
      this.render();
      return;
    }

    this._emitMove(this.selectedSquare, sqName);
  }

  render() {
    const { grid } = parseFenBoard(this.fen);
    this.container.innerHTML = "";
    this.container.classList.toggle("interactive-board", this.interactive);

    const gridEl = document.createElement("div");
    gridEl.className = "board-grid";

    for (let displayRow = 0; displayRow < 8; displayRow++) {
      for (let displayCol = 0; displayCol < 8; displayCol++) {
        const boardRow = this.flipped ? 7 - displayRow : displayRow;
        const boardCol = this.flipped ? 7 - displayCol : displayCol;
        const rankNum = 8 - boardRow;
        const fileChar = FILES[boardCol];
        const sqName = `${fileChar}${rankNum}`;
        const isLight = (boardRow + boardCol) % 2 === 0;

        const sqEl = document.createElement("div");
        sqEl.className = `square ${isLight ? "light" : "dark"}`;
        sqEl.dataset.square = sqName;

        if (this.lastMove && (this.lastMove.from === sqName || this.lastMove.to === sqName)) {
          sqEl.classList.add("last-move");
        }
        if (this.selectedSquare === sqName) {
          sqEl.classList.add("selected");
        }

        if (displayCol === 0) {
          const rankLabel = document.createElement("span");
          rankLabel.className = "coord-rank";
          rankLabel.textContent = String(rankNum);
          sqEl.appendChild(rankLabel);
        }
        if (displayRow === 7) {
          const fileLabel = document.createElement("span");
          fileLabel.className = "coord-file";
          fileLabel.textContent = fileChar;
          sqEl.appendChild(fileLabel);
        }

        const pieceChar = grid[boardRow][boardCol];
        if (pieceChar && PIECE_SVGS[pieceChar]) {
          const pieceEl = document.createElement("div");
          pieceEl.className = "piece";
          pieceEl.innerHTML = PIECE_SVGS[pieceChar];
          if (this.interactive && this._isTurnPiece(pieceChar)) {
            pieceEl.draggable = true;
            pieceEl.classList.add("movable-piece");
            pieceEl.addEventListener("dragstart", (e) => {
              this.dragFromSquare = sqName;
              this.selectedSquare = sqName;
              if (e.dataTransfer) {
                e.dataTransfer.setData("text/plain", sqName);
                e.dataTransfer.effectAllowed = "move";
              }
            });
            pieceEl.addEventListener("dragend", () => {
              this.dragFromSquare = null;
              gridEl.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
            });
          }
          sqEl.appendChild(pieceEl);
        }

        sqEl.addEventListener("dragover", (e) => {
          if (!this.interactive || !this.dragFromSquare) return;
          e.preventDefault();
          sqEl.classList.add("drag-over");
        });
        sqEl.addEventListener("dragleave", () => {
          sqEl.classList.remove("drag-over");
        });
        sqEl.addEventListener("drop", (e) => {
          if (!this.interactive) return;
          e.preventDefault();
          sqEl.classList.remove("drag-over");
          const fromSq = this.dragFromSquare || e.dataTransfer?.getData("text/plain");
          if (fromSq && fromSq !== sqName) {
            this._emitMove(fromSq, sqName);
          }
        });

        sqEl.addEventListener("click", () => this._handleSquareClick(sqName, pieceChar));
        gridEl.appendChild(sqEl);
      }
    }

    this.container.appendChild(gridEl);

    // SVG Arrow Overlay
    if (this.arrows && this.arrows.length > 0) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 800 800");
      svg.setAttribute("class", "board-arrows");

      const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
      this.arrows.forEach((a, idx) => {
        const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
        marker.setAttribute("id", `arrowhead-${idx}`);
        marker.setAttribute("markerWidth", "4");
        marker.setAttribute("markerHeight", "4");
        marker.setAttribute("refX", "2.6");
        marker.setAttribute("refY", "2");
        marker.setAttribute("orient", "auto");
        const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        poly.setAttribute("points", "0 0, 4 2, 0 4");
        poly.setAttribute("fill", a.color);
        marker.appendChild(poly);
        defs.appendChild(marker);
      });
      svg.appendChild(defs);

      this.arrows.forEach((a, idx) => {
        if (!a.uci || a.uci.length < 4) return;
        const fromSq = a.uci.slice(0, 2);
        const toSq = a.uci.slice(2, 4);
        const p1 = squareToCoords(fromSq, this.flipped);
        const p2 = squareToCoords(toSq, this.flipped);
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy) || 1;
        const endX = p2.x - (dx / dist) * 18;
        const endY = p2.y - (dy / dist) * 18;

        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(p1.x));
        line.setAttribute("y1", String(p1.y));
        line.setAttribute("x2", String(endX));
        line.setAttribute("y2", String(endY));
        line.setAttribute("stroke", a.color);
        line.setAttribute("stroke-width", "14");
        line.setAttribute("stroke-linecap", "round");
        line.setAttribute("stroke-opacity", "0.84");
        line.setAttribute("marker-end", `url(#arrowhead-${idx})`);
        svg.appendChild(line);
      });

      this.container.appendChild(svg);
    }
  }
}
