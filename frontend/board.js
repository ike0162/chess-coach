import { PIECE_SVGS } from "/static/pieces.js?v=3";
import { getLegalTargetsForSquare } from "/static/chess_rules.js?v=3";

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

function squareToDisplayPos(sq, flipped) {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankNum = Number(sq[1]);
  const displayRow = flipped ? rankNum - 1 : 8 - rankNum;
  const displayCol = flipped ? 7 - fileIdx : fileIdx;
  return { displayRow, displayCol };
}

function squareToCoords(sq, flipped) {
  const { displayRow, displayCol } = squareToDisplayPos(sq, flipped);
  return {
    x: displayCol * 100 + 50,
    y: displayRow * 100 + 50,
  };
}

function hexToRgba(hex, alpha) {
  if (typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex)) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(245, 158, 11, ${alpha})`;
}

export class ChessBoardView {
  constructor(containerEl, { onSquareMove, onAnnotationsChange, onSquareEdit } = {}) {
    this.container = containerEl;
    this.onSquareMove = onSquareMove || (() => {});
    this.onAnnotationsChange = onAnnotationsChange || (() => {});
    this.onSquareEdit = onSquareEdit || (() => {});
    this.fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    this.flipped = false;
    this.lastMove = null; // { from, to }
    this.arrows = []; // engine arrows: [{ uci, color }]
    this.badge = null; // { square, classification, iconSvg, bgColor }
    this.hintSquare = null; // e.g. "e2"
    this.highlights = []; // coach highlights: [{ square, color, opacity? }]
    this.userArrows = []; // planning arrows: [{ uci, color }]
    this.userHighlights = new Map(); // square -> color
    this.drawMode = false;
    this.editMode = false;
    this.drawClickStart = null;
    this.drawDrag = null; // { fromSq, currentSq, color, button }
    this._suppressNextClick = false;
    this._pendingAnimation = null;
    this.interactive = true;
    this.selectedSquare = null;
    this.dragFromSquare = null;
    this._dragLegalTargets = null;

    this._bindAnnotationEvents();
    this.render();
  }

  _squareAtPoint(clientX, clientY) {
    const rect = this.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
    const displayCol = Math.min(7, Math.max(0, Math.floor((x / rect.width) * 8)));
    const displayRow = Math.min(7, Math.max(0, Math.floor((y / rect.height) * 8)));
    const boardRow = this.flipped ? 7 - displayRow : displayRow;
    const boardCol = this.flipped ? 7 - displayCol : displayCol;
    return `${FILES[boardCol]}${8 - boardRow}`;
  }

  _annotationColor(e) {
    if (e.metaKey || e.ctrlKey) return "#ef4444"; // Red
    if (e.shiftKey) return "#22c55e"; // Green
    if (e.altKey) return "#38bdf8"; // Blue
    return "#f59e0b"; // Amber / Orange
  }

  _toggleUserArrow(uci, color) {
    const idx = this.userArrows.findIndex((a) => a.uci === uci && a.color === color);
    if (idx >= 0) {
      this.userArrows.splice(idx, 1);
    } else {
      const sameUciIdx = this.userArrows.findIndex((a) => a.uci === uci);
      if (sameUciIdx >= 0) {
        this.userArrows[sameUciIdx].color = color;
      } else {
        this.userArrows.push({ uci, color });
      }
    }
    this.onAnnotationsChange(this.hasAnnotations());
  }

  _toggleUserHighlight(sq, color) {
    if (this.userHighlights.get(sq) === color) {
      this.userHighlights.delete(sq);
    } else {
      this.userHighlights.set(sq, color);
    }
    this.onAnnotationsChange(this.hasAnnotations());
  }

  _bindAnnotationEvents() {
    this.container.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });

    this.container.addEventListener("pointerdown", (e) => {
      const isRightClick = e.button === 2;
      const isModifierDraw = e.button === 0 && (e.altKey || e.shiftKey);
      const isDrawModeClick = e.button === 0 && this.drawMode;

      if (!isRightClick && !isModifierDraw && !isDrawModeClick) {
        return;
      }

      const sq = this._squareAtPoint(e.clientX, e.clientY);
      if (!sq) return;

      e.preventDefault();
      this.selectedSquare = null;
      const gridEl = this.container.querySelector(".board-grid");
      if (gridEl) this._applySelectionVisuals(gridEl);
      this.drawDrag = {
        fromSq: sq,
        currentSq: sq,
        color: this._annotationColor(e),
        button: e.button,
        usedDrawMode: isDrawModeClick && !isModifierDraw,
      };
      try {
        this.container.setPointerCapture(e.pointerId);
      } catch (_) {
        // Ignore if pointer capture isn't supported
      }
      this._renderArrowsOverlay();
    });

    this.container.addEventListener("pointermove", (e) => {
      if (!this.drawDrag) return;
      const sq = this._squareAtPoint(e.clientX, e.clientY);
      if (sq && sq !== this.drawDrag.currentSq) {
        this.drawDrag.currentSq = sq;
        this._renderArrowsOverlay();
      }
    });

    const finishDrag = (e) => {
      if (!this.drawDrag) return;
      const drag = this.drawDrag;
      this.drawDrag = null;
      try {
        if (this.container.hasPointerCapture(e.pointerId)) {
          this.container.releasePointerCapture(e.pointerId);
        }
      } catch (_) {
        // Ignore
      }

      const toSq = this._squareAtPoint(e.clientX, e.clientY) || drag.currentSq;
      if (drag.button === 0) {
        this._suppressNextClick = true;
      }

      if (toSq && toSq !== drag.fromSq) {
        this._toggleUserArrow(`${drag.fromSq}${toSq}`, drag.color);
        this.drawClickStart = null;
      } else if (toSq === drag.fromSq) {
        if (drag.usedDrawMode) {
          if (!this.drawClickStart) {
            this.drawClickStart = toSq;
          } else if (this.drawClickStart === toSq) {
            this._toggleUserHighlight(toSq, drag.color);
            this.drawClickStart = null;
          } else {
            this._toggleUserArrow(`${this.drawClickStart}${toSq}`, drag.color);
            this.drawClickStart = null;
          }
        } else {
          this._toggleUserHighlight(toSq, drag.color);
        }
      }
      this.render();
    };

    this.container.addEventListener("pointerup", finishDrag);
    this.container.addEventListener("pointercancel", () => {
      if (this.drawDrag) {
        this.drawDrag = null;
        this._renderArrowsOverlay();
      }
    });
  }

  hasAnnotations() {
    return this.userArrows.length > 0 || this.userHighlights.size > 0;
  }

  setDrawMode(enabled) {
    this.drawMode = Boolean(enabled);
    if (!this.drawMode) {
      this.drawClickStart = null;
      this.drawDrag = null;
    } else {
      this.editMode = false;
      this.selectedSquare = null;
    }
    this.render();
  }

  setEditMode(enabled) {
    this.editMode = Boolean(enabled);
    if (this.editMode) {
      this.drawMode = false;
      this.drawClickStart = null;
      this.drawDrag = null;
      this.selectedSquare = null;
    }
    this.render();
  }

  clearSelection() {
    if (this.selectedSquare !== null) {
      this.selectedSquare = null;
      this.render();
    }
  }

  _getLegalTargets(sqName) {
    if (!sqName || !this.interactive || this.drawMode || this.editMode) return new Set();
    return getLegalTargetsForSquare(this.fen, sqName);
  }

  _applySelectionVisuals(gridEl) {
    if (!gridEl) return;
    const legalTargets = this._getLegalTargets(this.selectedSquare);
    gridEl.querySelectorAll(".square").forEach((sqEl) => {
      const sq = sqEl.dataset.square;
      sqEl.querySelectorAll(".move-hint").forEach((el) => el.remove());
      sqEl.classList.toggle("selected", sq === this.selectedSquare);
      const isLegal = legalTargets.has(sq);
      sqEl.classList.toggle("legal-target", isLegal);
      if (isLegal) {
        const hasPiece = Boolean(sqEl.querySelector(".piece"));
        const hint = document.createElement("div");
        if (hasPiece) {
          hint.className = "move-hint move-hint-capture";
          hint.innerHTML =
            '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" stroke-width="9"/></svg>';
        } else {
          hint.className = "move-hint move-hint-dot";
        }
        sqEl.appendChild(hint);
      }
    });
  }

  clearAnnotations() {
    const hadAny = this.hasAnnotations() || this.drawClickStart !== null;
    this.userArrows = [];
    this.userHighlights.clear();
    this.drawClickStart = null;
    this.drawDrag = null;
    this.onAnnotationsChange(false);
    if (hadAny) this.render();
  }

  setState({ fen, flipped, lastMove, arrows, badge, hintSquare, highlights, interactive, animate = false } = {}) {
    const fenChanged = fen !== undefined && fen !== this.fen;
    if (fen !== undefined) {
      if (fenChanged) {
        this.selectedSquare = null;
      }
      this.fen = fen;
    }
    if (flipped !== undefined) this.flipped = flipped;
    if (lastMove !== undefined) this.lastMove = lastMove;
    if (arrows !== undefined) this.arrows = arrows;
    if (badge !== undefined) this.badge = badge;
    if (hintSquare !== undefined) this.hintSquare = hintSquare;
    if (highlights !== undefined) this.highlights = highlights;
    if (interactive !== undefined) {
      this.interactive = interactive;
      if (!interactive) this.selectedSquare = null;
    }

    const effectiveLastMove = lastMove !== undefined ? lastMove : this.lastMove;
    if (animate && fenChanged && effectiveLastMove?.from && effectiveLastMove?.to) {
      this._pendingAnimation = { from: effectiveLastMove.from, to: effectiveLastMove.to };
    } else {
      this._pendingAnimation = null;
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
    this._dragLegalTargets = null;
    this.render();
    this.onSquareMove(`${fromSq}${toSq}${promo}`);
  }

  _handleSquareClick(sqName, pieceChar, e) {
    if (this._suppressNextClick) {
      this._suppressNextClick = false;
      return;
    }
    if (this.drawMode || e?.altKey || e?.shiftKey) return;
    if (this.editMode) {
      this.onSquareEdit(sqName);
      return;
    }

    if (this.hasAnnotations()) {
      this.clearAnnotations();
    }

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

    const legalTargets = this._getLegalTargets(this.selectedSquare);
    if (legalTargets.has(sqName)) {
      this._emitMove(this.selectedSquare, sqName);
    } else {
      this.selectedSquare = null;
      this.render();
    }
  }

  _renderArrowsOverlay() {
    const existing = this.container.querySelector(".board-arrows");
    if (existing) existing.remove();

    const allArrows = [
      ...(this.arrows || []).map((a) => ({ ...a, opacity: "0.84" })),
      ...this.userArrows.map((a) => ({ ...a, opacity: "0.88" })),
    ];

    if (this.drawDrag && this.drawDrag.currentSq && this.drawDrag.currentSq !== this.drawDrag.fromSq) {
      allArrows.push({
        uci: `${this.drawDrag.fromSq}${this.drawDrag.currentSq}`,
        color: this.drawDrag.color,
        opacity: "0.58",
      });
    }

    if (allArrows.length === 0) return;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 800 800");
    svg.setAttribute("class", "board-arrows");

    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    allArrows.forEach((a, idx) => {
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

    allArrows.forEach((a, idx) => {
      if (!a.uci || a.uci.length < 4) return;
      const fromSq = a.uci.slice(0, 2);
      const toSq = a.uci.slice(2, 4);
      const p1 = squareToCoords(fromSq, this.flipped);
      const p2 = squareToCoords(toSq, this.flipped);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      const isKnight = (absDx === 100 && absDy === 200) || (absDx === 200 && absDy === 100);
      if (isKnight) {
        // L-shaped Knight arrow matching Chess.com
        const elbow = absDy === 200 ? { x: p1.x, y: p2.y } : { x: p2.x, y: p1.y };
        const ex = p2.x - elbow.x;
        const ey = p2.y - elbow.y;
        const edist = Math.hypot(ex, ey) || 1;
        const endX = p2.x - (ex / edist) * 18;
        const endY = p2.y - (ey / edist) * 18;

        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", `M ${p1.x} ${p1.y} L ${elbow.x} ${elbow.y} L ${endX} ${endY}`);
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", a.color);
        path.setAttribute("stroke-width", "14");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        path.setAttribute("stroke-opacity", a.opacity);
        path.setAttribute("marker-end", `url(#arrowhead-${idx})`);
        svg.appendChild(path);
      } else {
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
        line.setAttribute("stroke-opacity", a.opacity);
        line.setAttribute("marker-end", `url(#arrowhead-${idx})`);
        svg.appendChild(line);
      }
    });

    this.container.appendChild(svg);
  }

  render() {
    const { grid } = parseFenBoard(this.fen);
    this.container.innerHTML = "";
    this.container.classList.toggle("interactive-board", this.interactive && !this.drawMode && !this.editMode);
    this.container.classList.toggle("draw-mode-board", this.drawMode);
    this.container.classList.toggle("edit-mode-board", this.editMode);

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
        if (this.drawClickStart === sqName) {
          sqEl.classList.add("draw-origin");
        }
        if (this.hintSquare === sqName) {
          sqEl.classList.add("retry-hint");
        }

        const coachHl = (this.highlights || []).find((h) => h.square === sqName);
        if (coachHl) {
          const chlEl = document.createElement("div");
          chlEl.className = "coach-hl";
          chlEl.style.background = hexToRgba(coachHl.color || "#81b64c", coachHl.opacity ?? 0.42);
          sqEl.appendChild(chlEl);
        }

        const hlColor = this.userHighlights.get(sqName);
        if (hlColor) {
          const hlEl = document.createElement("div");
          hlEl.className = "user-hl";
          hlEl.style.background = hexToRgba(hlColor, 0.45);
          sqEl.appendChild(hlEl);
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
          if (this.interactive && !this.drawMode && !this.editMode && this._isTurnPiece(pieceChar)) {
            pieceEl.draggable = true;
            pieceEl.classList.add("movable-piece");
            pieceEl.addEventListener("dragstart", (e) => {
              if (this.drawMode || e.altKey || e.shiftKey || this.drawDrag) {
                e.preventDefault();
                return;
              }
              this.dragFromSquare = sqName;
              this.selectedSquare = sqName;
              this._dragLegalTargets = this._getLegalTargets(sqName);
              this._applySelectionVisuals(gridEl);
              if (e.dataTransfer) {
                e.dataTransfer.setData("text/plain", sqName);
                e.dataTransfer.effectAllowed = "move";
              }
            });
            pieceEl.addEventListener("dragend", () => {
              this.dragFromSquare = null;
              this._dragLegalTargets = null;
              gridEl.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
            });
          }
          sqEl.appendChild(pieceEl);
        }

        sqEl.addEventListener("dragover", (e) => {
          if (!this.interactive || this.drawMode || this.editMode || !this.dragFromSquare) return;
          e.preventDefault();
          if (!this._dragLegalTargets || this._dragLegalTargets.has(sqName)) {
            sqEl.classList.add("drag-over");
          }
        });
        sqEl.addEventListener("dragleave", () => {
          sqEl.classList.remove("drag-over");
        });
        sqEl.addEventListener("drop", (e) => {
          if (!this.dragFromSquare && e.dataTransfer?.files?.length) return;
          if (!this.interactive || this.drawMode || this.editMode) return;
          e.preventDefault();
          sqEl.classList.remove("drag-over");
          const fromSq = this.dragFromSquare || e.dataTransfer?.getData("text/plain");
          if (fromSq && fromSq !== sqName && this._getLegalTargets(fromSq).has(sqName)) {
            this._dragLegalTargets = null;
            this._emitMove(fromSq, sqName);
          } else {
            this.selectedSquare = null;
            this.dragFromSquare = null;
            this._dragLegalTargets = null;
            this.render();
          }
        });

        sqEl.addEventListener("click", (e) => this._handleSquareClick(sqName, pieceChar, e));

        if (this.badge && this.badge.square === sqName) {
          const badgeEl = document.createElement("div");
          badgeEl.className = "sq-cls-badge";
          badgeEl.style.background = this.badge.bgColor || "#96bc4b";
          badgeEl.title = this.badge.classification || "";
          badgeEl.innerHTML = this.badge.iconSvg || "";
          sqEl.appendChild(badgeEl);
        }

        gridEl.appendChild(sqEl);
      }
    }

    this.container.appendChild(gridEl);
    this._applySelectionVisuals(gridEl);
    this._renderArrowsOverlay();

    if (this._pendingAnimation) {
      const anim = this._pendingAnimation;
      this._pendingAnimation = null;
      this._runPieceGlide(gridEl, grid, anim.from, anim.to);
    }
  }

  _runPieceGlide(gridEl, grid, fromSq, toSq) {
    const sqW = this.container.clientWidth / 8;
    const sqH = this.container.clientHeight / 8;
    if (!sqW || !sqH) return;

    const glideSquare = (fSq, tSq) => {
      const targetCell = gridEl.querySelector(`[data-square="${tSq}"]`);
      const pieceEl = targetCell?.querySelector(".piece");
      if (!pieceEl) return;
      const fromPos = squareToDisplayPos(fSq, this.flipped);
      const toPos = squareToDisplayPos(tSq, this.flipped);
      const dx = (fromPos.displayCol - toPos.displayCol) * sqW;
      const dy = (fromPos.displayRow - toPos.displayRow) * sqH;
      if (!dx && !dy) return;

      pieceEl.style.transition = "none";
      pieceEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      pieceEl.style.zIndex = "6";
      void pieceEl.offsetWidth;
      pieceEl.style.transition = "transform 190ms cubic-bezier(0.22, 1, 0.36, 1)";
      pieceEl.style.transform = "translate3d(0, 0, 0)";
      setTimeout(() => {
        pieceEl.style.zIndex = "";
      }, 210);
    };

    glideSquare(fromSq, toSq);

    // Also glide castling rook if King castled
    const toCol = FILES.indexOf(toSq[0]);
    const toRow = 8 - Number(toSq[1]);
    const destPiece = grid[toRow]?.[toCol];
    const movePair = `${fromSq}${toSq}`;
    if (destPiece === "K" && movePair === "e1g1") glideSquare("h1", "f1");
    else if (destPiece === "K" && movePair === "e1c1") glideSquare("a1", "d1");
    else if (destPiece === "k" && movePair === "e8g8") glideSquare("h8", "f8");
    else if (destPiece === "k" && movePair === "e8c8") glideSquare("a8", "d8");
  }
}
