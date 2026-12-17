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


def test_best_walkthrough_arrow_navigation_and_eval_bar():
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
  const listeners = new Map();
  let html = "";
  const el = {
    id,
    textContent: "",
    title: "",
    value: "",
    style: {},
    dataset: {},
    classList: makeClassList(),
    options: [],
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      for (const fn of listeners.get(evt.type) || []) fn(evt);
    },
    click() { this.dispatchEvent({ type: "click", preventDefault() {} }); },
    appendChild() {},
    querySelector(sel) {
      if (!html) return null;
      const m = sel.match(/\\[data-act="([^"]+)"\\]/);
      if (m && html.includes(`data-act="${m[1]}"`)) {
        return makeElement(m[1]);
      }
      return null;
    },
    querySelectorAll() { return []; },
    get innerHTML() { return html; },
    set innerHTML(v) { html = String(v); },
  };
  return el;
}

const byId = new Map([
  ["eval-bar-black", makeElement("eval-bar-black")],
  ["eval-score-label", makeElement("eval-score-label")],
  ["turn-pill", makeElement("turn-pill")],
]);
const docListeners = new Map();
globalThis.document = {
  activeElement: { tagName: "BODY" },
  body: makeElement("body"),
  getElementById(id) {
    return byId.get(id) || null;
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return makeElement(); },
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, []);
    docListeners.get(type).push(fn);
  },
  dispatchKey(key) {
    let prevented = false;
    const evt = {
      key,
      preventDefault() { prevented = true; },
    };
    for (const fn of docListeners.get("keydown") || []) fn(evt);
    return prevented;
  },
};

globalThis.window = {
  location: { href: "http://localhost/", search: "" },
  history: {
    replaceState(_s, _t, url) {
      globalThis.window.location.href = String(url);
    },
  },
};

const reviewUiUrl = pathToFileURL(path.join(frontendDir, "review_ui.js")).href;
const {
  ReviewController,
  bindReviewKeyboard,
  getSpeechBubbleData,
  renderActionBar,
} = await import(reviewUiUrl);

const actionContainer = makeElement("action-bar");
const controller = new ReviewController();
bindReviewKeyboard(controller);

// Prevent background network/worker calls when goToPly runs
controller.session.loadMoveExplanation = () => {};
controller.session.refreshCurrentPositionLines = () => {};

const fenBefore = "r3k2r/pppq1ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPPQ1PPP/R3K2R w KQkq - 4 7";
const fenAfter = "r3k2r/pppq1ppp/2np1n2/2b1p3/2B1P3/2NP1NP1/PPPQ1P1P/R3K2R b KQkq - 0 7";

const multiStepMove = {
  ply: 1,
  move_number: 7,
  color: "white",
  san: "g3",
  uci: "g2g3",
  classification: "Blunder",
  fen_before: fenBefore,
  fen_after: fenAfter,
  eval_before_cp: 510,
  eval_after_cp: -380,
  mate_before: null,
  mate_after: null,
  win_prob_before: 94.8,
  win_prob_after: 11.7,
  best_move_san: "Qe2",
  best_move_uci: "d2e2",
  best_line_uci: ["d2e2", "e8g8", "e1g1"],
  best_line_san: ["Qe2", "O-O", "O-O"],
  refutation_line_uci: ["f6g4"],
  refutation_line_san: ["Ng4"],
  facts: {
    deterministic_explanation: {
      why_it_hurts: "g3 weakens the kingside.",
      what_to_play_instead: "Qe2 keeps the position solid.",
    },
    best_move_walkthrough: {
      steps: [
        "Qe2 develops smoothly.",
        "Black castles to safety.",
        "White castles kingside.",
      ],
    },
  },
};

const singleStepMove = {
  ...multiStepMove,
  ply: 2,
  best_line_uci: ["d2e2"],
  best_line_san: ["Qe2"],
  facts: {
    ...multiStepMove.facts,
    best_move_walkthrough: {
      steps: ["Qe2 develops smoothly."],
    },
  },
};

controller.session.review = {
  game_hash: "test-game",
  headers: { White: "Alice", Black: "Bob" },
  white_accuracy: 80,
  black_accuracy: 85,
  moves: [multiStepMove, singleStepMove],
};
controller.viewPhase = "review";
controller.goToPly(1);

// 1. Trigger Best: starts at idx=1, overview mode (explainingActive=false), eval bar = +5.1
controller.triggerBest();
assert.equal(controller.session.variation?.kind, "best");
assert.equal(controller.session.variation?.idx, 1);
assert.equal(controller.explainingActive, false);
assert.equal(byId.get("eval-score-label").textContent, "+5.1");
let bubble = getSpeechBubbleData(controller);
assert.ok(bubble.titleHtml.includes("is Best"));
renderActionBar(actionContainer, controller);
assert.ok(actionContainer.innerHTML.includes("mode-best"));

// 2. Press ArrowRight -> switches into walkthrough at step 2/3 with consistent eval bar +5.1
const rightPrevented = globalThis.document.dispatchKey("ArrowRight");
assert.equal(rightPrevented, true);
assert.equal(controller.explainingActive, true);
assert.equal(controller.session.variation?.idx, 2);
assert.equal(controller.boardView.lastState.animate, true);
assert.equal(byId.get("eval-score-label").textContent, "+5.1");
bubble = getSpeechBubbleData(controller);
assert.equal(bubble.evalText, "Step 2/3");
assert.equal(bubble.bodyText, "Black castles to safety.");
renderActionBar(actionContainer, controller);
assert.ok(actionContainer.innerHTML.includes("Best Line · Step 2 of 3"));

// 3. Press ArrowRight -> step 3/3, still +5.1, shows End of line / Finish
globalThis.document.dispatchKey("ArrowRight");
assert.equal(controller.session.variation?.idx, 3);
assert.equal(controller.boardView.lastState.animate, true);
assert.equal(byId.get("eval-score-label").textContent, "+5.1");
renderActionBar(actionContainer, controller);
assert.ok(actionContainer.innerHTML.includes("Best Line · Step 3 of 3"));
assert.ok(actionContainer.innerHTML.includes("End of line"));

// 4. Press ArrowLeft -> steps back to 2/3 WITHOUT re-gliding previous move, eval stays +5.1
const leftPrevented = globalThis.document.dispatchKey("ArrowLeft");
assert.equal(leftPrevented, true);
assert.equal(controller.session.variation?.idx, 2);
assert.equal(controller.boardView.lastState.animate, false);
assert.equal(byId.get("eval-score-label").textContent, "+5.1");

// 5. Press ArrowLeft -> step 1/3, still +5.1, still in walkthrough
globalThis.document.dispatchKey("ArrowLeft");
assert.equal(controller.session.variation?.idx, 1);
assert.equal(controller.explainingActive, true);
assert.equal(byId.get("eval-score-label").textContent, "+5.1");

// 6. Press ArrowLeft at step 1 -> exits Best back to the game, eval returns to -3.8
globalThis.document.dispatchKey("ArrowLeft");
assert.equal(controller.session.variation, null);
assert.equal(controller.explainingActive, false);
assert.equal(byId.get("eval-score-label").textContent, "-3.8");

// 7. Press ArrowLeft immediately after triggerBest() (at idx=1, explainingActive=false) -> exits cleanly
controller.triggerBest();
assert.equal(controller.session.variation?.idx, 1);
globalThis.document.dispatchKey("ArrowLeft");
assert.equal(controller.session.variation, null);
assert.equal(controller.explainingActive, false);
assert.equal(byId.get("eval-score-label").textContent, "-3.8");

// 8. Stepping past end with ArrowRight exits cleanly back to the game
controller.triggerBest();
globalThis.document.dispatchKey("ArrowRight"); // idx 2
globalThis.document.dispatchKey("ArrowRight"); // idx 3
globalThis.document.dispatchKey("ArrowRight"); // exits
assert.equal(controller.session.variation, null);
assert.equal(controller.explainingActive, false);
assert.equal(byId.get("eval-score-label").textContent, "-3.8");

// 9. Single-move Best line: both ArrowRight and ArrowLeft exit cleanly back to the game
controller.goToPly(2);
controller.triggerBest();
assert.equal(controller.session.variation?.idx, 1);
globalThis.document.dispatchKey("ArrowRight");
assert.equal(controller.session.variation, null);

controller.triggerBest();
assert.equal(controller.session.variation?.idx, 1);
globalThis.document.dispatchKey("ArrowLeft");
assert.equal(controller.session.variation, null);

console.log(JSON.stringify({ ok: true }));
"""
    res = _run_js_test(script)
    assert res == {"ok": True}
