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


def test_on_demand_ai_calls_and_deduplication():
    script = """
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { registerHooks } from "node:module";

const [frontendDir] = process.argv.slice(2);

const idbExplCache = new Map();
const idbSumCache = new Map();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("/static/")) {
      const clean = specifier.replace(/^\\/static\\//, "").split("?")[0];
      if (clean === "board.js" || clean === "browser_engine.js" || clean === "sounds.js" || clean === "local_cache.js") {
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
          export function parseFenBoard() { return { grid: [], turn: "white" }; }
          export class ChessBoardView { setState() {} setDrawMode() {} clearSelection() {} clearAnnotations() {} }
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
          export class BrowserEnginePool { static isSupported() { return false; } }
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
    if (url === "stub:///local_cache.js") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export async function getCachedExplanation(gh, ply, modelKey) {
            return globalThis.__idbExplCache.get(gh + ":" + ply + ":" + modelKey) || null;
          }
          export async function saveCachedExplanation(gh, ply, modelKey, val) {
            globalThis.__idbExplCache.set(gh + ":" + ply + ":" + modelKey, val);
          }
          export async function getCachedSummary(gh, modelKey) {
            return globalThis.__idbSumCache.get(gh + ":" + modelKey) || null;
          }
          export async function saveCachedSummary(gh, modelKey, val) {
            globalThis.__idbSumCache.set(gh + ":" + modelKey, val);
          }
          export async function getCachedReview() { return null; }
          export async function saveCachedReview() {}
          export async function listCachedReviews() { return []; }
        `,
      };
    }
    return nextLoad(url, context);
  },
});

globalThis.__idbExplCache = idbExplCache;
globalThis.__idbSumCache = idbSumCache;

const makeStorage = (initial = {}) => {
  const m = new Map(Object.entries(initial));
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
};

// User HAS an OpenRouter key and paid model configured!
globalThis.localStorage = makeStorage({
  cc_user_settings_v1: JSON.stringify({
    openrouter_api_key: "sk-or-test-key",
    openrouter_model: "meta/muse-ember-1.1",
    stockfish_depth: 16,
  }),
});
globalThis.sessionStorage = makeStorage();
globalThis.document = {
  body: { classList: { remove() {}, add() {} } },
  querySelectorAll() { return []; },
  getElementById() { return null; },
};
globalThis.window = {
  location: { href: "http://localhost/", search: "" },
  history: { replaceState(_s, _t, url) { globalThis.window.location.href = String(url); } },
};

const apiCalls = [];
globalThis.fetch = async (url, opts = {}) => {
  apiCalls.push(String(url));
  await new Promise((r) => setTimeout(r, 15));
  if (String(url).includes("/api/explain")) {
    const body = JSON.parse(opts.body || "{}");
    return {
      ok: true,
      async json() {
        return {
          ply: body.ply,
          explanation: {
            headline: "AI headline",
            why_it_hurts: "AI why",
            what_it_leads_to: "AI leads",
            what_to_play_instead: "AI instead",
            learning_moment: "AI lesson",
            mode: "llm",
            model: "meta/muse-ember-1.1",
            notice: null,
          },
          facts: {},
        };
      },
    };
  }
  if (String(url).includes("/api/summary")) {
    return {
      ok: true,
      async json() {
        return {
          overview: "AI summary overview",
          strengths: ["Good opening"],
          top_mistakes: ["4. Ng5"],
          practice_focus: "Develop pieces",
          mode: "llm",
          model: "meta/muse-ember-1.1",
          notice: null,
        };
      },
    };
  }
  if (String(url).includes("/api/health")) {
    return { ok: true, async json() { return { status: "ok", openrouter_model: "openrouter/free" }; } };
  }
  return { ok: true, async json() { return { lines: [] }; } };
};

const coreUrl = pathToFileURL(path.join(frontendDir, "chesscom_core.js")).href;
const { ChesscomSession } = await import(coreUrl);

const events = [];
const session = new ChesscomSession({
  onUpdate(kind) { events.push(kind); },
});
session.refreshCurrentPositionLines = async () => null;

const makeMove = (ply, san, cls) => ({
  ply,
  move_number: Math.ceil(ply / 2),
  color: ply % 2 === 1 ? "white" : "black",
  san,
  uci: "e2e4",
  fen_before: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  fen_after: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
  classification: cls,
  eval_before_cp: 20,
  eval_after_cp: -120,
  best_move_san: "d4",
  facts: {
    deterministic_explanation: {
      headline: `Det ${san}`,
      why_it_hurts: `Det why ${san}`,
      what_it_leads_to: "Det leads",
      what_to_play_instead: "Det instead",
      learning_moment: "Det lesson",
    },
  },
});

const review = {
  game_hash: "hash-on-demand-1",
  headers: { White: "A", Black: "B", Result: "1-0" },
  player_color: "white",
  white_accuracy: 80,
  black_accuracy: 70,
  critical_plies: [1, 2],
  moves: [makeMove(1, "e4", "Best"), makeMove(2, "g5", "Blunder")],
};

// 1. Loading game & stepping through moves triggers 0 /api/explain or /api/summary calls
session.applyReview(review);
await new Promise((r) => setTimeout(r, 20));
session.goToPly(2);
await new Promise((r) => setTimeout(r, 20));
session.goToPly(1);
await new Promise((r) => setTimeout(r, 20));
assert.equal(apiCalls.filter((u) => u.includes("/api/explain")).length, 0);
assert.equal(apiCalls.filter((u) => u.includes("/api/summary")).length, 0);
assert.equal(session.explanations.get(1)?.explanation?.mode, "deterministic");
assert.equal(session.explanations.get(2)?.explanation?.mode, "deterministic");

// 2. Explicit allowAi=true fires exactly ONCE even when clicked concurrently
const [r1, r2] = await Promise.all([
  session.loadMoveExplanation(review.moves[0], { allowAi: true }),
  session.loadMoveExplanation(review.moves[0], { allowAi: true }),
]);
assert.equal(apiCalls.filter((u) => u.includes("/api/explain")).length, 1);
assert.equal(r1?.explanation?.mode, "llm");
assert.equal(r2?.explanation?.mode, "llm");

// 3. updateReviewInPlace preserves cached LLM explanation and drops deterministic ones without calling AI
session.updateReviewInPlace({ ...review });
await new Promise((r) => setTimeout(r, 20));
assert.equal(session.explanations.get(1)?.explanation?.mode, "llm");
assert.equal(session.explanations.has(2), false);
assert.equal(apiCalls.filter((u) => u.includes("/api/explain")).length, 1);

// 4. Revisiting ply 1 uses cached LLM explanation with 0 extra calls
await session.loadMoveExplanation(review.moves[0], { allowAi: true });
assert.equal(apiCalls.filter((u) => u.includes("/api/explain")).length, 1);

// 5. On-demand game summary deduplicates concurrent clicks and caches result
const [s1, s2] = await Promise.all([
  session.loadGameSummary({ allowAi: true }),
  session.loadGameSummary({ allowAi: true }),
]);
assert.equal(apiCalls.filter((u) => u.includes("/api/summary")).length, 1);
assert.equal(s1?.mode, "llm");
assert.equal(s2?.mode, "llm");
assert.equal(session.summaryLoading, false);
assert.ok(events.includes("summary_loading"));

// Re-calling summary reuses cache with 0 extra calls
await session.loadGameSummary({ allowAi: true });
assert.equal(apiCalls.filter((u) => u.includes("/api/summary")).length, 1);

process.stdout.write(JSON.stringify({ ok: true }));
"""
    res = _run_js_test(script)
    assert res == {"ok": True}
