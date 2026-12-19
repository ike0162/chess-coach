from __future__ import annotations

import json
import subprocess
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


def _run_js_test(script: str) -> dict:
    proc = subprocess.run(
        ["node", "--input-type=module", "-", str(FRONTEND_DIR)],
        input=script,
        text=True,
        capture_output=True,
    )
    if proc.returncode != 0:
        raise AssertionError(f"Node test failed (exit {proc.returncode}):\n{proc.stderr}")
    return json.loads(proc.stdout)


def test_eval_bar_formatting_orientation_and_labels():
    script = """
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { registerHooks } from "node:module";

const [frontendDir] = process.argv.slice(2);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("/static/")) {
      const clean = specifier.replace(/^\\/static\\//, "").split("?")[0];
      if (clean === "board.js" || clean === "browser_engine.js" || clean === "sounds.js") {
        return { url: `stub:///${clean}`, shortCircuit: true };
      }
      const absPath = path.join(frontendDir, clean);
      return { url: pathToFileURL(absPath).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:///board.js") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export function parseFenBoard(fen) {
            const parts = (fen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").split(" ");
            const rows = parts[0].split("/");
            const turn = parts[1] === "b" ? "black" : "white";
            const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
            for (let r = 0; r < 8; r++) {
              let c = 0;
              for (const ch of rows[r] || "") {
                if (/\\d/.test(ch)) c += Number(ch);
                else { grid[r][c] = ch; c += 1; }
              }
            }
            return { grid, turn };
          }
          export class ChessBoardView {
            constructor() {
              this.drawMode = false;
              this.lastState = null;
            }
            setState(spec) { this.lastState = spec; }
            setDrawMode(v) { this.drawMode = Boolean(v); }
            clearSelection() {}
            clearAnnotations() {}
          }
        `,
      };
    }
    if (url === "stub:///browser_engine.js") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const browserEngine = {
            resolveWorkerCount() { return 2; },
            async evaluate() { return { lines: [], eval_cp: 0, mate: null, win_prob_white: 50 }; },
          };
          export class BrowserEnginePool {}
        `,
      };
    }
    if (url === "stub:///sounds.js") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export function isSoundEnabled() { return false; }
          export function playIllegal() {}
          export function playMove() {}
          export function playSoundForSan() {}
          export function toggleSound() { return false; }
        `,
      };
    }
    return nextLoad(url, context);
  },
});

const storageMap = new Map();
const makeStorage = () => {
  const m = new Map();
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
};
globalThis.localStorage = {
  getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
  setItem(k, v) { storageMap.set(k, String(v)); },
  removeItem(k) { storageMap.delete(k); },
};
globalThis.sessionStorage = makeStorage();

function makeClassList() {
  const set = new Set();
  return {
    add(...cls) { cls.forEach((c) => set.add(c)); },
    remove(...cls) { cls.forEach((c) => set.delete(c)); },
    toggle(c, force) {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    },
    contains(c) { return set.has(c); },
  };
}

function makeElement(id = "") {
  return {
    id,
    textContent: "",
    title: "",
    value: "",
    style: {},
    dataset: {},
    classList: makeClassList(),
    options: [],
    addEventListener() {},
    dispatchEvent() {},
    appendChild() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    innerHTML: "",
  };
}

const byId = new Map([
  ["eval-bar-wrap", makeElement("eval-bar-wrap")],
  ["eval-bar-black", makeElement("eval-bar-black")],
  ["eval-score-label", makeElement("eval-score-label")],
  ["turn-pill", makeElement("turn-pill")],
]);
globalThis.document = {
  activeElement: { tagName: "BODY" },
  body: makeElement("body"),
  getElementById(id) {
    return byId.get(id) || null;
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return makeElement(); },
  addEventListener() {},
};
globalThis.window = {
  location: { href: "http://localhost/", search: "" },
  history: { replaceState() {} },
};

const reviewUiUrl = pathToFileURL(path.join(frontendDir, "review_ui.js")).href;
const { ReviewController, computeEvalBarState, formatEvalText } = await import(reviewUiUrl);

// 1. formatEvalText checks
assert.equal(formatEvalText(0, null), "0.0");
assert.equal(formatEvalText(2, null), "0.0");
assert.equal(formatEvalText(-3, null), "0.0");
assert.equal(formatEvalText(510, null), "+5.1");
assert.equal(formatEvalText(-380, null), "-3.8");
assert.equal(formatEvalText(10000, 3), "+M3");
assert.equal(formatEvalText(-10000, -12), "-M12");
assert.equal(formatEvalText(10000, 0), "1-0");
assert.equal(formatEvalText(-10000, 0), "0-1");
assert.equal(formatEvalText(null, 0), "#");

// 2. computeEvalBarState direct checks
assert.deepEqual(
  computeEvalBarState({ winProbWhite: 100, evalCp: 10000, mate: 0, flipped: true }),
  {
    flipped: true,
    blackHeightPct: 0,
    scoreText: "1-0",
    labelPosition: "top",
    labelTone: "on-white",
    isCompact: false,
    tooltip: "Checkmate — White wins (1-0)",
  }
);
assert.equal(
  computeEvalBarState({ winProbWhite: 50, evalCp: 0, mate: null, flipped: false }).tooltip,
  "Equal position (0.0)"
);
assert.equal(
  computeEvalBarState({ winProbWhite: 100, evalCp: 10000, mate: 5, flipped: false }).tooltip,
  "White has Mate in 5 (+M5)"
);

// 3. ReviewController.renderBoardAndPlayers() DOM updates
const controller = new ReviewController();
const wrap = byId.get("eval-bar-wrap");
const blackFill = byId.get("eval-bar-black");
const scoreLabel = byId.get("eval-score-label");
const baseFen = "6k1/8/6K1/8/8/8/8/7R b - - 0 1";

const renderWithEval = (evalData, flipped) => {
  controller.session.flipped = flipped;
  controller.session.sandbox = {
    anchorPly: 0,
    nodes: [{ fen: baseFen, moveSan: null, moveUci: null, byBot: false, evalData }],
  };
  controller.renderBoardAndPlayers();
};

// Flipped (Black at bottom, White at top) + White checkmate
renderWithEval({ win_prob_white: 100, eval_cp: 10000, mate: 0 }, true);
assert.equal(wrap.classList.contains("flipped"), true);
assert.equal(blackFill.style.height, "0%");
assert.equal(scoreLabel.textContent, "1-0");
assert.equal(scoreLabel.classList.contains("pos-top"), true);
assert.equal(scoreLabel.classList.contains("pos-bottom"), false);
assert.equal(scoreLabel.classList.contains("on-white"), true);
assert.equal(scoreLabel.classList.contains("on-black"), false);

// Flipped + Black checkmate
renderWithEval({ win_prob_white: 0, eval_cp: -10000, mate: 0 }, true);
assert.equal(wrap.classList.contains("flipped"), true);
assert.equal(blackFill.style.height, "100%");
assert.equal(scoreLabel.textContent, "0-1");
assert.equal(scoreLabel.classList.contains("pos-bottom"), true);
assert.equal(scoreLabel.classList.contains("on-black"), true);

// Flipped + Black ahead
renderWithEval({ win_prob_white: 20, eval_cp: -350, mate: null }, true);
assert.equal(wrap.classList.contains("flipped"), true);
assert.equal(blackFill.style.height, "80%");
assert.equal(scoreLabel.textContent, "-3.5");
assert.equal(scoreLabel.classList.contains("pos-bottom"), true);
assert.equal(scoreLabel.classList.contains("on-black"), true);

// Unflipped + White ahead
renderWithEval({ win_prob_white: 85, eval_cp: 320, mate: null }, false);
assert.equal(wrap.classList.contains("flipped"), false);
assert.equal(blackFill.style.height, "15%");
assert.equal(scoreLabel.textContent, "+3.2");
assert.equal(scoreLabel.classList.contains("pos-bottom"), true);
assert.equal(scoreLabel.classList.contains("on-white"), true);

// Unflipped + Black forced mate
renderWithEval({ win_prob_white: 0, eval_cp: -10000, mate: -12 }, false);
assert.equal(wrap.classList.contains("flipped"), false);
assert.equal(blackFill.style.height, "100%");
assert.equal(scoreLabel.textContent, "-M12");
assert.equal(scoreLabel.classList.contains("pos-top"), true);
assert.equal(scoreLabel.classList.contains("on-black"), true);

// Long centipawn text gets compact class
renderWithEval({ win_prob_white: 99, eval_cp: 1240, mate: null }, false);
assert.equal(scoreLabel.textContent, "+12.4");
assert.equal(scoreLabel.classList.contains("compact"), true);

console.log(JSON.stringify({ ok: true }));
"""
    res = _run_js_test(script)
    assert res == {"ok": True}
