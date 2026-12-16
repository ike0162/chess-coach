from __future__ import annotations

import json
import subprocess
from pathlib import Path

import chess

RULES_PATH = Path(__file__).resolve().parent.parent / "frontend" / "chess_rules.js"

TEST_FENS = [
    # 1. Starting position
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
    # 2. Castling: both sides legal (white and black)
    "r3k2r/pppq1ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPPQ1PPP/R3K2R w KQkq - 4 7",
    "r3k2r/pppq1ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPPQ1PPP/R3K2R b KQkq - 4 7",
    # 3. Castling: kingside blocked by own piece, queenside legal even when b1/b8 is attacked
    "r3k2r/8/8/8/8/8/1q6/R3K1NR w KQkq - 0 1",
    "r3k2r/1Q6/8/8/8/8/8/R3K2R b KQkq - 0 1",
    # 4. Castling: illegal while in check
    "r3k2r/8/8/8/8/8/4r3/R3K2R w KQkq - 0 1",
    # 5. Castling: illegal through check (f1 or d1 attacked)
    "r3k2r/8/8/8/8/5r2/8/R3K2R w KQkq - 0 1",
    "r3k2r/8/8/8/8/3r4/8/R3K2R w KQkq - 0 1",
    # 6. Castling: illegal into check (g1 or c1 attacked)
    "r3k2r/8/8/8/8/6r1/8/R3K2R w KQkq - 0 1",
    "r3k2r/8/8/8/8/2r5/8/R3K2R w KQkq - 0 1",
    # 7. Castling rights missing
    "r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1",
    # 8. En passant: normal legal en passant (white and black)
    "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3",
    "rnbqkbnr/pppp1ppp/8/8/3Pp3/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 3",
    # 9. En passant: horizontal-pin en passant (illegal because exposes king to rook)
    "8/8/8/K2pP2r/8/8/8/7k w - d6 0 1",
    # 10. En passant: diagonal-pin en passant (illegal because exposes king to bishop)
    "8/8/1b6/3pP3/8/8/6K1/7k w - d6 0 1",
    # 11. Absolute pins (orthogonal & diagonal)
    "4r1k1/8/8/8/2b5/8/3N4/4K3 w - - 0 1",
    "4r1k1/8/8/8/1b6/8/3Q4/4K3 w - - 0 1",
    # 12. Single check evasions (capture, block, king move) & double check (king moves only)
    "4r1k1/8/8/8/8/8/3R4/4K3 w - - 0 1",
    "4r1k1/8/8/8/1b6/8/8/4K3 w - - 0 1",
    # 13. Promotions (white & black, push & capture)
    "1n2k3/P7/8/8/8/8/7p/4K1N1 w - - 0 1",
    "1n2k3/P7/8/8/8/8/7p/4K1N1 b - - 0 1",
    # 14. Checkmate & stalemate
    "7k/6Q1/6K1/8/8/8/8/8 b - - 0 1",
    "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1",
    # 15. Realistic middlegame positions (Opera Game & Italian Game)
    "rn1qkbnr/ppp2ppp/3p4/4p3/4P1b1/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 2 4",
    "r2q1rk1/ppp2ppp/2n1bn2/2bpp3/4P3/2PP1N2/PPB2PPP/RNBQ1RK1 w - - 4 8",
    "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 14",
]


def _js_legal_targets_batch(fens: list[str]) -> list[dict[str, list[str]]]:
    script = """
import { pathToFileURL } from "node:url";

const [rulesPath, fensJson] = process.argv.slice(2);
const { getLegalTargetsForSquare } = await import(pathToFileURL(rulesPath).href);
const fens = JSON.parse(fensJson);
const files = ["a", "b", "c", "d", "e", "f", "g", "h"];

const out = fens.map((fen) => {
  const bySquare = {};
  for (const f of files) {
    for (let r = 1; r <= 8; r++) {
      const sq = `${f}${r}`;
      const targets = Array.from(getLegalTargetsForSquare(fen, sq)).sort();
      if (targets.length > 0) {
        bySquare[sq] = targets;
      }
    }
  }
  return bySquare;
});

process.stdout.write(JSON.stringify(out));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-", str(RULES_PATH), json.dumps(fens)],
        input=script,
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(proc.stdout)


def test_js_legal_targets_match_python_chess():
    js_results = _js_legal_targets_batch(TEST_FENS)

    for fen, js_by_sq in zip(TEST_FENS, js_results):
        board = chess.Board(fen)
        expected_by_sq: dict[str, list[str]] = {}
        for move in board.legal_moves:
            from_sq = chess.square_name(move.from_square)
            to_sq = chess.square_name(move.to_square)
            expected_by_sq.setdefault(from_sq, set()).add(to_sq)
        expected_sorted = {sq: sorted(dests) for sq, dests in expected_by_sq.items()}

        assert js_by_sq == expected_sorted, f"Mismatch for FEN: {fen}"
