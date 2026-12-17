from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCANNER_PATH = ROOT / "frontend" / "fen_scanner.js"
FENSHOT_PATH = ROOT / "frontend" / "vendor" / "fenshot" / "fenshot.mjs"


def test_fen_scanner_helpers_and_vendored_fenshot():
    for rel in (
        "frontend/vendor/fenshot/fenshot.mjs",
        "frontend/vendor/fenshot/chess-tiles-v2.onnx",
        "frontend/vendor/ort/ort.wasm.min.mjs",
        "frontend/vendor/ort/ort-wasm-simd-threaded.mjs",
        "frontend/vendor/ort/ort-wasm-simd-threaded.wasm",
    ):
        assert (ROOT / rel).is_file(), f"Missing vendored asset: {rel}"

    script = """
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const [scannerPath, fenshotPath] = process.argv.slice(2);
const scanner = await import(pathToFileURL(scannerPath).href);
const fenshot = await import(pathToFileURL(fenshotPath).href);

// 1. Vendored fenshot exports
assert.equal(typeof fenshot.createRecognizer, "function");
assert.equal(typeof fenshot.resolveOrientation, "function");
assert.equal(typeof fenshot.placementToFen, "function");
assert.equal(typeof fenshot.CONFIDENCE_FLOOR, "number");

// 2. normalizeFen: full FEN, placement-only FEN, castling sanitization, invalid input
assert.equal(
  scanner.normalizeFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR"),
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1"
);
assert.equal(
  scanner.normalizeFen("4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1"),
  "4k3/8/8/8/8/8/8/4K3 w - - 0 1"
);
assert.equal(
  scanner.normalizeFen("r3k2r/8/8/8/8/8/8/R3K2R b Kq - 4 12"),
  "r3k2r/8/8/8/8/8/8/R3K2R b Kq - 4 12"
);
assert.throws(() => scanner.normalizeFen("invalid/fen"), /8 ranks/);
assert.throws(() => scanner.normalizeFen("8/8/8/8/8/8/8/7 w - - 0 1"), /7 squares/);

// 3. validatePlayableFen
assert.deepEqual(
  scanner.validatePlayableFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1"),
  { ok: true, reason: null }
);
assert.equal(scanner.validatePlayableFen("8/8/8/8/8/8/8/4K3 w - - 0 1").ok, false);
assert.equal(scanner.validatePlayableFen("4k3/8/8/8/8/8/8/4KK2 w - - 0 1").ok, false);
assert.equal(scanner.validatePlayableFen("4k2P/8/8/8/8/8/8/4K3 w - - 0 1").ok, false);
assert.equal(scanner.validatePlayableFen("4k3/8/8/8/8/8/8/p3K3 w - - 0 1").ok, false);

// 4. setFenTurn, rotateFen180, setFenSquare, looksLikeFen
assert.equal(
  scanner.setFenTurn("4k3/8/8/8/8/8/8/4K3 w - e3 0 1", "b"),
  "4k3/8/8/8/8/8/8/4K3 b - - 0 1"
);
assert.equal(
  scanner.rotateFen180("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"),
  "3K4/3P4/8/8/8/8/8/3k4 w - - 0 1"
);
assert.equal(
  scanner.setFenSquare("4k3/8/8/8/8/8/8/4K3 w - - 0 1", "e4", "Q"),
  "4k3/8/8/8/4Q3/8/8/4K3 w - - 0 1"
);
assert.equal(
  scanner.setFenSquare("4k3/8/8/8/4Q3/8/8/4K3 w - - 0 1", "e4", null),
  "4k3/8/8/8/8/8/8/4K3 w - - 0 1"
);
assert.equal(scanner.looksLikeFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"), true);
assert.equal(scanner.looksLikeFen("1. e4 e5 2. Nf3"), false);
assert.equal(scanner.looksLikeFen("hello world"), false);

// 5. extractLowConfidenceSquares (A1..H8 rank order, white & black orientation)
const confidences = new Array(64).fill(0.99);
confidences[0] = 0.45;  // raw a1
confidences[63] = 0.52; // raw h8
assert.deepEqual(
  scanner.extractLowConfidenceSquares({ confidences }, "white", 0.7),
  ["a1", "h8"]
);
assert.deepEqual(
  scanner.extractLowConfidenceSquares({ confidences }, "black", 0.7),
  ["h8", "a1"]
);

// 6. fenshot resolveOrientation + placementToFen round-trip
const startPlacement = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
const flippedPlacement = fenshot.flipPlacement(startPlacement);
const resolved = fenshot.resolveOrientation(flippedPlacement);
assert.equal(resolved.orientation, "black");
assert.equal(resolved.placement, startPlacement);
assert.equal(
  fenshot.placementToFen(resolved.placement, "w"),
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
);
"""
    subprocess.run(
        ["node", "--input-type=module", "-", str(SCANNER_PATH), str(FENSHOT_PATH)],
        input=script,
        text=True,
        capture_output=True,
        check=True,
    )
