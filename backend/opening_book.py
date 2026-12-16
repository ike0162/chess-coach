from __future__ import annotations

from typing import Any

# Stockfish depth-16 verified opening book (4-field FEN -> White-perspective eval + PV)
OPENING_BOOK: dict[str, dict[str, Any]] = {
  "r1bqk1nr/pp1pppbp/2n3p1/2p5/2P5/2N3P1/PP1PPPBP/R1BQK1NR w KQkq -": {
    "cp": 16,
    "mate": None,
    "pv": [
      "g1f3",
      "d7d6",
      "e1g1",
      "c8g4",
      "h2h3",
      "g4f3",
      "g2f3",
      "e7e6"
    ]
  },
  "r1bqk1nr/pp1pppbp/2n3p1/2p5/4P3/2N3P1/PPPP1PBP/R1BQK1NR w KQkq -": {
    "cp": 2,
    "mate": None,
    "pv": [
      "d2d3",
      "d7d6"
    ]
  },
  "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq -": {
    "cp": 12,
    "mate": None,
    "pv": [
      "g8f6",
      "d2d3"
    ]
  },
  "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R b KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "g8f6",
      "d2d3"
    ]
  },
  "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "cp": 18,
    "mate": None,
    "pv": [
      "d2d3",
      "g8f6"
    ]
  },
  "r1bqk2r/pppp1ppp/2n2n2/1B2p3/1b2P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq -": {
    "cp": 14,
    "mate": None,
    "pv": [
      "e1g1",
      "e8g8",
      "d2d3",
      "b4c3",
      "b2c3",
      "d7d6",
      "f1e1",
      "a7a6"
    ]
  },
  "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq -": {
    "cp": 12,
    "mate": None,
    "pv": [
      "d2d3",
      "h7h6"
    ]
  },
  "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R w KQkq -": {
    "cp": 24,
    "mate": None,
    "pv": [
      "d2d3",
      "d7d6",
      "e1g1",
      "a7a5",
      "f1e1",
      "e8g8",
      "h2h3",
      "h7h6"
    ]
  },
  "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq -": {
    "cp": 20,
    "mate": None,
    "pv": [
      "c2c3",
      "a7a5",
      "e1g1",
      "d7d6",
      "f1e1",
      "e8g8",
      "h2h3",
      "h7h6"
    ]
  },
  "r1bqk2r/pppp1ppp/2n2n2/4p3/1bB1P3/2NP4/PPP2PPP/R1BQK1NR w KQkq -": {
    "cp": 14,
    "mate": None,
    "pv": [
      "g1f3",
      "e8g8",
      "e1g1",
      "b4c3",
      "b2c3",
      "d7d5",
      "e4d5",
      "f6d5"
    ]
  },
  "r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "e1g1",
      "f6e4"
    ]
  },
  "r1bqkb1r/pp1ppppp/2n2n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 35,
    "mate": None,
    "pv": [
      "b1c3",
      "e7e5",
      "d4b5",
      "d7d6",
      "c3d5",
      "f6d5",
      "e4d5",
      "c6b8"
    ]
  },
  "r1bqkb1r/pp2pppp/2n2n2/2pp4/3P1B2/2P1P3/PP3PPP/RN1QKBNR w KQkq -": {
    "cp": 0,
    "mate": None,
    "pv": [
      "b1d2",
      "c8f5"
    ]
  },
  "r1bqkb1r/ppp2ppp/2n2n2/3pp1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq -": {
    "cp": 12,
    "mate": None,
    "pv": [
      "e4d5",
      "c6a5"
    ]
  },
  "r1bqkb1r/ppp2ppp/2n2n2/3pp3/2P5/2N2NP1/PP1PPP1P/R1BQKB1R w KQkq -": {
    "cp": 16,
    "mate": None,
    "pv": [
      "c4d5",
      "f6d5",
      "f1g2",
      "d5b6",
      "e1g1",
      "f8e7",
      "a2a3",
      "c8e6"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq -": {
    "cp": 5,
    "mate": None,
    "pv": [
      "c6d4",
      "f3d4",
      "e5d4",
      "e4e5",
      "d4c3",
      "e5f6",
      "d8f6",
      "d2c3"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQ1RK1 b kq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "f6e4",
      "f1e1",
      "e4d6",
      "f3e5",
      "c6e5",
      "e1e5",
      "f8e7",
      "b5f1"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "e1g1",
      "f6e4",
      "f1e1",
      "e4d6",
      "f3e5",
      "c6e5",
      "b5f1",
      "f8e7"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq -": {
    "cp": 12,
    "mate": None,
    "pv": [
      "d7d5",
      "e4d5"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/2N5/PPPP1PPP/R1BQK1NR w KQkq -": {
    "cp": -8,
    "mate": None,
    "pv": [
      "d2d3",
      "c6a5",
      "c4b3",
      "a5b3",
      "a2b3",
      "d7d5",
      "g1f3",
      "d5d4"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/2NP4/PPP2PPP/R1BQK1NR b KQkq -": {
    "cp": -1,
    "mate": None,
    "pv": [
      "c6a5",
      "c4b3"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R b KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "f8c5",
      "c2c3",
      "d7d6",
      "e1g1",
      "c5b6",
      "b1d2",
      "h7h6",
      "a2a4"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "cp": 23,
    "mate": None,
    "pv": [
      "d2d3",
      "f8c5",
      "e1g1",
      "d7d6",
      "c2c3",
      "a7a5",
      "b1d2",
      "e8g8"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2P5/2N2N2/PP1PPPPP/R1BQKB1R w KQkq -": {
    "cp": 16,
    "mate": None,
    "pv": [
      "g2g3",
      "f8b4",
      "f1g2",
      "e8g8",
      "c3d5",
      "e5e4",
      "f3h4",
      "b4c5"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2P5/2N2NP1/PP1PPP1P/R1BQKB1R b KQkq -": {
    "cp": 17,
    "mate": None,
    "pv": [
      "f8b4",
      "c3d5"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq -": {
    "cp": 1,
    "mate": None,
    "pv": [
      "f1b5",
      "c6d4",
      "f3d4",
      "e5d4",
      "e4e5",
      "d4c3",
      "e5f6",
      "d8f6"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n2n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 2,
    "mate": None,
    "pv": [
      "d4c6",
      "b7c6"
    ]
  },
  "r1bqkb1r/pppp1ppp/2n5/1B2p3/4n3/5N2/PPPP1PPP/RNBQ1RK1 w kq -": {
    "cp": 24,
    "mate": None,
    "pv": [
      "f1e1",
      "e4d6",
      "f3e5",
      "c6e5",
      "e1e5",
      "f8e7",
      "b5f1",
      "e8g8"
    ]
  },
  "r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "b5a4",
      "g8f6"
    ]
  },
  "r1bqkbnr/1ppp1ppp/p1n5/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "g8f6",
      "e1g1"
    ]
  },
  "r1bqkbnr/pp1ppp1p/2n3p1/2p5/2P5/2N3P1/PP1PPP1P/R1BQKBNR w KQkq -": {
    "cp": 13,
    "mate": None,
    "pv": [
      "e2e3",
      "f8g7"
    ]
  },
  "r1bqkbnr/pp1ppp1p/2n3p1/2p5/2P5/2N3P1/PP1PPPBP/R1BQK1NR b KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "f8g7",
      "g1f3",
      "e7e6",
      "d2d4",
      "c5d4",
      "c3b5",
      "d7d5",
      "c4d5"
    ]
  },
  "r1bqkbnr/pp1ppp1p/2n3p1/2p5/4P3/2N3P1/PPPP1P1P/R1BQKBNR w KQkq -": {
    "cp": -4,
    "mate": None,
    "pv": [
      "a2a4",
      "f8g7",
      "f1g2",
      "d7d6",
      "d2d3",
      "a8b8",
      "c3d5",
      "a7a6"
    ]
  },
  "r1bqkbnr/pp1ppp1p/2n3p1/2p5/4P3/2N3P1/PPPP1PBP/R1BQK1NR b KQkq -": {
    "cp": 0,
    "mate": None,
    "pv": [
      "f8g7",
      "g1e2"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/2p5/2P5/2N3P1/PP1PPP1P/R1BQKBNR b KQkq -": {
    "cp": 14,
    "mate": None,
    "pv": [
      "g7g6",
      "f1g2"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/2p5/2P5/2N5/PP1PPPPP/R1BQKBNR w KQkq -": {
    "cp": 22,
    "mate": None,
    "pv": [
      "g1f3",
      "g7g6"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 41,
    "mate": None,
    "pv": [
      "c5d4",
      "f3d4",
      "g8f6",
      "b1c3",
      "e7e5",
      "d4b5",
      "d7d6",
      "c3d5"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/2p5/4P3/2N3P1/PPPP1P1P/R1BQKBNR b KQkq -": {
    "cp": -3,
    "mate": None,
    "pv": [
      "g7g6",
      "f1g2",
      "f8g7",
      "a2a4",
      "d7d6",
      "g1e2",
      "a8b8",
      "d2d3"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/2p5/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "g1e2",
      "g7g6"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 33,
    "mate": None,
    "pv": [
      "d2d4",
      "c5d4",
      "f3d4",
      "g8f6",
      "b1c3",
      "e7e5",
      "d4b5",
      "d7d6"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "g8f6",
      "b1c3",
      "e7e5",
      "d4b5",
      "d7d6",
      "c3d5",
      "f6d5",
      "e4d5"
    ]
  },
  "r1bqkbnr/pp1ppppp/2n5/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 29,
    "mate": None,
    "pv": [
      "f3d4",
      "g8f6"
    ]
  },
  "r1bqkbnr/pp3ppp/2n1p3/2ppP3/3P4/2P5/PP3PPP/RNBQKBNR w KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "g1f3",
      "d8b6",
      "a2a3",
      "g8e7",
      "d4c5",
      "b6c7",
      "f1b5",
      "a7a6"
    ]
  },
  "r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "g8f6",
      "e1g1",
      "f6e4",
      "f1e1",
      "e4d6",
      "f3e5",
      "f8e7",
      "b5f1"
    ]
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "cp": 18,
    "mate": None,
    "pv": [
      "g8f6",
      "d2d3"
    ]
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 22,
    "mate": None,
    "pv": [
      "e5d4",
      "f3d4"
    ]
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq -": {
    "cp": 10,
    "mate": None,
    "pv": [
      "g8f6",
      "f1b5",
      "c6d4",
      "f3d4",
      "e5d4",
      "e4e5",
      "d4c3",
      "e5f6"
    ]
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 32,
    "mate": None,
    "pv": [
      "f1b5",
      "g8f6",
      "e1g1",
      "f6e4",
      "f1e1",
      "e4d6",
      "b5f1",
      "f8e7"
    ]
  },
  "r1bqkbnr/pppp1ppp/2n5/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 6,
    "mate": None,
    "pv": [
      "g8f6",
      "d4c6"
    ]
  },
  "r1bqkbnr/pppp1ppp/2n5/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 8,
    "mate": None,
    "pv": [
      "f3d4",
      "g8f6"
    ]
  },
  "rn1qkb1r/pbpp1ppp/1p2pn2/8/2PP4/5NP1/PP2PP1P/RNBQKB1R w KQkq -": {
    "cp": 38,
    "mate": None,
    "pv": [
      "f1g2",
      "f8b4"
    ]
  },
  "rn1qkb1r/pp2pppp/2p2n2/3p1b2/8/5NP1/PPPPPPBP/RNBQ1RK1 w kq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "c2c4",
      "e7e6"
    ]
  },
  "rn1qkbnr/pp2pppp/2p5/3pPb2/3P4/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "e7e6",
      "f1e2"
    ]
  },
  "rn1qkbnr/pp2pppp/2p5/3pPb2/3P4/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "cp": 27,
    "mate": None,
    "pv": [
      "f1e2",
      "e7e6"
    ]
  },
  "rn1qkbnr/pp2pppp/2p5/5b2/3PN3/8/PPP2PPP/R1BQKBNR w KQkq -": {
    "cp": 24,
    "mate": None,
    "pv": [
      "e4g3",
      "f5g6"
    ]
  },
  "rn1qkbnr/pp3ppp/2p1p3/3pPb2/3P4/5N2/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 26,
    "mate": None,
    "pv": [
      "c2c3",
      "c6c5"
    ]
  },
  "rn1qkbnr/ppp2ppp/3p4/4P3/4P1b1/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 102,
    "mate": None,
    "pv": [
      "b8c6",
      "e5d6"
    ]
  },
  "rn1qkbnr/ppp2ppp/3p4/4P3/4P3/5b2/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 181,
    "mate": None,
    "pv": [
      "d1f3",
      "d6e5"
    ]
  },
  "rn1qkbnr/ppp2ppp/3p4/4p3/3PP1b1/5N2/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 100,
    "mate": None,
    "pv": [
      "d4e5",
      "b8c6"
    ]
  },
  "rnb1kb1r/ppp1pppp/5n2/q7/3P4/2N5/PPP2PPP/R1BQKBNR w KQkq -": {
    "cp": 74,
    "mate": None,
    "pv": [
      "g1f3",
      "c7c6",
      "f1c4",
      "c8f5",
      "f3e5",
      "e7e6",
      "g2g4",
      "f5g6"
    ]
  },
  "rnb1kbnr/ppp1pppp/8/3q4/8/2N5/PPPP1PPP/R1BQKBNR b KQkq -": {
    "cp": 75,
    "mate": None,
    "pv": [
      "d5d8",
      "d2d4",
      "g8f6",
      "g1f3",
      "e7e6",
      "f1d3",
      "f8e7",
      "c1e3"
    ]
  },
  "rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 74,
    "mate": None,
    "pv": [
      "b1c3",
      "d5d8"
    ]
  },
  "rnb1kbnr/ppp1pppp/8/q7/3P4/2N5/PPP2PPP/R1BQKBNR b KQkq -": {
    "cp": 72,
    "mate": None,
    "pv": [
      "c8f5",
      "g2g4",
      "f5d7",
      "h2h3",
      "h7h5",
      "g4g5",
      "e7e5",
      "g1f3"
    ]
  },
  "rnb1kbnr/ppp1pppp/8/q7/8/2N5/PPPP1PPP/R1BQKBNR w KQkq -": {
    "cp": 68,
    "mate": None,
    "pv": [
      "d2d4",
      "c7c6",
      "g1f3",
      "c8f5",
      "f3e5",
      "b8d7",
      "e5c4",
      "a5d8"
    ]
  },
  "rnbq1rk1/pppp1ppp/4pn2/8/1bPP4/2N1P3/PP3PPP/R1BQKBNR w KQ -": {
    "cp": 13,
    "mate": None,
    "pv": [
      "a2a3",
      "b4c3"
    ]
  },
  "rnbqk1nr/ppp1ppbp/3p2p1/8/3PP3/2N5/PPP2PPP/R1BQKBNR w KQkq -": {
    "cp": 70,
    "mate": None,
    "pv": [
      "c1e3",
      "b8d7"
    ]
  },
  "rnbqk1nr/ppp1ppbp/3p2p1/8/3PPP2/2N5/PPP3PP/R1BQKBNR b KQkq -": {
    "cp": 70,
    "mate": None,
    "pv": [
      "a7a6",
      "g1f3",
      "b7b5",
      "f1d3",
      "b8d7",
      "a2a4",
      "b5b4",
      "c3e2"
    ]
  },
  "rnbqk1nr/ppppppbp/6p1/8/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq -": {
    "cp": 61,
    "mate": None,
    "pv": [
      "d7d5",
      "e4e5"
    ]
  },
  "rnbqk1nr/ppppppbp/6p1/8/3PP3/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "cp": 60,
    "mate": None,
    "pv": [
      "b1c3",
      "d7d5"
    ]
  },
  "rnbqk2r/ppp1bppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR w KQkq -": {
    "cp": 14,
    "mate": None,
    "pv": [
      "e2e3",
      "h7h6"
    ]
  },
  "rnbqk2r/ppp1bppp/4pn2/3p2B1/3PP3/2N5/PPP2PPP/R2QKBNR w KQkq -": {
    "cp": 39,
    "mate": None,
    "pv": [
      "e4e5",
      "f6d7"
    ]
  },
  "rnbqk2r/ppp1ppbp/3p1np1/8/2PPP3/2N5/PP3PPP/R1BQKBNR w KQkq -": {
    "cp": 49,
    "mate": None,
    "pv": [
      "f1e2",
      "b8d7",
      "c1e3",
      "e7e5",
      "d4d5",
      "d7c5",
      "f2f3",
      "f6h5"
    ]
  },
  "rnbqk2r/ppp1ppbp/3p1np1/8/3PP3/2N2N2/PPP2PPP/R1BQKB1R w KQkq -": {
    "cp": 59,
    "mate": None,
    "pv": [
      "c1e3",
      "e8g8",
      "d1d2",
      "c7c5",
      "d4c5",
      "d6c5",
      "e1c1",
      "d8a5"
    ]
  },
  "rnbqk2r/ppp1ppbp/3p1np1/8/3PPP2/2N5/PPP3PP/R1BQKBNR w KQkq -": {
    "cp": 66,
    "mate": None,
    "pv": [
      "g1f3",
      "e8g8",
      "f1d3",
      "b8c6",
      "e4e5",
      "f6d7",
      "h2h4",
      "d6e5"
    ]
  },
  "rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N1P3/PP3PPP/R1BQKBNR b KQkq -": {
    "cp": 18,
    "mate": None,
    "pv": [
      "c7c5",
      "a2a3",
      "b4c3",
      "b2c3",
      "d8a5",
      "c1d2",
      "f6e4",
      "f1d3"
    ]
  },
  "rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "a2a3",
      "b4c3",
      "b2c3",
      "c7c5",
      "e2e3",
      "d8a5",
      "c1d2",
      "f6e4"
    ]
  },
  "rnbqk2r/ppppppbp/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "cp": 47,
    "mate": None,
    "pv": [
      "e2e4",
      "d7d6",
      "h2h3",
      "e8g8",
      "c1e3",
      "c7c5",
      "d4d5",
      "e7e6"
    ]
  },
  "rnbqk2r/ppppppbp/5np1/8/2PPP3/2N5/PP3PPP/R1BQKBNR b KQkq -": {
    "cp": 54,
    "mate": None,
    "pv": [
      "d7d6",
      "h2h3"
    ]
  },
  "rnbqkb1r/p1pp1ppp/1p2pn2/8/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq -": {
    "cp": 32,
    "mate": None,
    "pv": [
      "g2g3",
      "c8b7"
    ]
  },
  "rnbqkb1r/p1pp1ppp/1p2pn2/8/2PP4/5NP1/PP2PP1P/RNBQKB1R b KQkq -": {
    "cp": 42,
    "mate": None,
    "pv": [
      "c8b7",
      "f1g2"
    ]
  },
  "rnbqkb1r/pp1p1ppp/4pn2/2pP4/2P5/2N5/PP2PPPP/R1BQKBNR b KQkq -": {
    "cp": 78,
    "mate": None,
    "pv": [
      "g7g6",
      "e2e4"
    ]
  },
  "rnbqkb1r/pp1p1ppp/4pn2/2pP4/2P5/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "cp": 70,
    "mate": None,
    "pv": [
      "b1c3",
      "d7d6"
    ]
  },
  "rnbqkb1r/pp1p1ppp/5n2/2pp4/2P5/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "cp": 83,
    "mate": None,
    "pv": [
      "c4d5",
      "d7d6"
    ]
  },
  "rnbqkb1r/pp1ppppp/5n2/2p1P3/8/2P5/PP1P1PPP/RNBQKBNR b KQkq -": {
    "cp": 10,
    "mate": None,
    "pv": [
      "f6d5",
      "d2d4",
      "c5d4",
      "g1f3",
      "d7d6",
      "c3d4",
      "b8c6",
      "f1c4"
    ]
  },
  "rnbqkb1r/pp1ppppp/5n2/2p5/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "cp": 47,
    "mate": None,
    "pv": [
      "d4d5",
      "b7b5"
    ]
  },
  "rnbqkb1r/pp1ppppp/5n2/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR w KQkq -": {
    "cp": 16,
    "mate": None,
    "pv": [
      "e4e5",
      "f6d5"
    ]
  },
  "rnbqkb1r/pp1ppppp/5n2/2pP4/2P5/8/PP2PPPP/RNBQKBNR b KQkq -": {
    "cp": 41,
    "mate": None,
    "pv": [
      "b7b5",
      "g1f3"
    ]
  },
  "rnbqkb1r/pp1ppppp/8/2pnP3/3P4/2P5/PP3PPP/RNBQKBNR b KQkq -": {
    "cp": 13,
    "mate": None,
    "pv": [
      "c5d4",
      "g1f3"
    ]
  },
  "rnbqkb1r/pp1ppppp/8/2pnP3/8/2P5/PP1P1PPP/RNBQKBNR w KQkq -": {
    "cp": 9,
    "mate": None,
    "pv": [
      "d2d4",
      "c5d4",
      "c3d4",
      "d7d6",
      "g1f3",
      "b8c6",
      "f1c4",
      "d5b6"
    ]
  },
  "rnbqkb1r/pp1ppppp/8/3nP3/3p4/2P5/PP3PPP/RNBQKBNR w KQkq -": {
    "cp": 3,
    "mate": None,
    "pv": [
      "g1f3",
      "b8c6"
    ]
  },
  "rnbqkb1r/pp2pppp/2p2n2/3p4/2PP4/2N2N2/PP2PPPP/R1BQKB1R b KQkq -": {
    "cp": 22,
    "mate": None,
    "pv": [
      "e7e6",
      "c1g5"
    ]
  },
  "rnbqkb1r/pp2pppp/2p2n2/3p4/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq -": {
    "cp": 27,
    "mate": None,
    "pv": [
      "b1c3",
      "d5c4"
    ]
  },
  "rnbqkb1r/pp2pppp/2p2n2/3p4/8/5NP1/PPPPPPBP/RNBQ1RK1 b kq -": {
    "cp": 17,
    "mate": None,
    "pv": [
      "c8g4",
      "h2h3"
    ]
  },
  "rnbqkb1r/pp2pppp/2p2n2/3p4/8/5NP1/PPPPPPBP/RNBQK2R w KQkq -": {
    "cp": 22,
    "mate": None,
    "pv": [
      "c2c4",
      "c8f5",
      "d1b3",
      "d8b6",
      "d2d3",
      "e7e6",
      "c1e3",
      "b6b3"
    ]
  },
  "rnbqkb1r/pp2pppp/2p2n2/8/2pP4/2N2N2/PP2PPPP/R1BQKB1R w KQkq -": {
    "cp": 36,
    "mate": None,
    "pv": [
      "a2a4",
      "c8f5"
    ]
  },
  "rnbqkb1r/pp2pppp/3p1n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 29,
    "mate": None,
    "pv": [
      "b1c3",
      "a7a6",
      "c1e3",
      "e7e5",
      "d4b3",
      "f6g4",
      "e3d2",
      "g4f6"
    ]
  },
  "rnbqkb1r/pp2pppp/5n2/2pp4/3P1B2/2P1P3/PP3PPP/RN1QKBNR b KQkq -": {
    "cp": 2,
    "mate": None,
    "pv": [
      "b8c6",
      "b1d2",
      "d8b6",
      "d1b3",
      "c5c4",
      "b3c2",
      "g7g6",
      "b2b3"
    ]
  },
  "rnbqkb1r/pp2pppp/5n2/2pp4/3P1B2/4P3/PPP2PPP/RN1QKBNR w KQkq -": {
    "cp": 5,
    "mate": None,
    "pv": [
      "g1f3",
      "b8c6"
    ]
  },
  "rnbqkb1r/ppp1pp1p/3p1np1/8/3PP3/2N2N2/PPP2PPP/R1BQKB1R b KQkq -": {
    "cp": 58,
    "mate": None,
    "pv": [
      "f8g7",
      "c1e3"
    ]
  },
  "rnbqkb1r/ppp1pp1p/3p1np1/8/3PP3/2N5/PPP2PPP/R1BQKBNR w KQkq -": {
    "cp": 62,
    "mate": None,
    "pv": [
      "g1f3",
      "f8g7",
      "c1g5",
      "e8g8",
      "d1d2",
      "c8g4",
      "f1e2"
    ]
  },
  "rnbqkb1r/ppp1pp1p/5np1/3P4/3P4/2N5/PP2PPPP/R1BQKBNR b KQkq -": {
    "cp": 31,
    "mate": None,
    "pv": [
      "f6d5",
      "g1f3",
      "d5c3",
      "b2c3",
      "c7c5",
      "e2e4",
      "f8g7",
      "a1b1"
    ]
  },
  "rnbqkb1r/ppp1pp1p/5np1/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "cp": 32,
    "mate": None,
    "pv": [
      "c4d5",
      "f6d5"
    ]
  },
  "rnbqkb1r/ppp1pp1p/6p1/3n4/3P4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "e2e4",
      "d5c3",
      "b2c3",
      "f8g7",
      "g1f3",
      "c7c5",
      "a1b1",
      "e8g8"
    ]
  },
  "rnbqkb1r/ppp1pppp/3p1n2/8/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq -": {
    "cp": 58,
    "mate": None,
    "pv": [
      "e7e5",
      "g1f3",
      "b8d7",
      "f1c4",
      "f8e7",
      "e1g1",
      "e8g8",
      "a2a4"
    ]
  },
  "rnbqkb1r/ppp1pppp/3p1n2/8/3PP3/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "cp": 59,
    "mate": None,
    "pv": [
      "b1c3",
      "e7e5",
      "g1f3",
      "b8d7",
      "f1c4",
      "f8e7",
      "e1g1",
      "e8g8"
    ]
  },
  "rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq -": {
    "cp": 7,
    "mate": None,
    "pv": [
      "c7c5",
      "g1f3"
    ]
  },
  "rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq -": {
    "cp": 4,
    "mate": None,
    "pv": [
      "e2e3",
      "c7c5",
      "g1f3",
      "b8c6",
      "f1e2",
      "c8g4",
      "c2c3",
      "c5d4"
    ]
  },
  "rnbqkb1r/ppp1pppp/5n2/3p4/8/5NP1/PPPPPP1P/RNBQKB1R w KQkq -": {
    "cp": 12,
    "mate": None,
    "pv": [
      "f1g2",
      "c7c5"
    ]
  },
  "rnbqkb1r/ppp1pppp/5n2/3p4/8/5NP1/PPPPPPBP/RNBQK2R b KQkq -": {
    "cp": 18,
    "mate": None,
    "pv": [
      "g7g6",
      "d2d4"
    ]
  },
  "rnbqkb1r/ppp1pppp/5n2/8/2pP4/4PN2/PP3PPP/RNBQKB1R b KQkq -": {
    "cp": 26,
    "mate": None,
    "pv": [
      "c7c5",
      "f1c4",
      "e7e6",
      "e1g1",
      "a7a6",
      "d4c5",
      "f8c5",
      "d1d8"
    ]
  },
  "rnbqkb1r/ppp1pppp/5n2/8/2pP4/5N2/PP2PPPP/RNBQKB1R w KQkq -": {
    "cp": 27,
    "mate": None,
    "pv": [
      "e2e3",
      "c7c5",
      "f1c4",
      "e7e6",
      "e1g1",
      "a7a6",
      "b2b3",
      "b7b5"
    ]
  },
  "rnbqkb1r/ppp2ppp/3p1n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 40,
    "mate": None,
    "pv": [
      "e5f3",
      "f6e4",
      "d2d4",
      "d6d5",
      "f1d3",
      "b8c6",
      "e1g1",
      "f8e7"
    ]
  },
  "rnbqkb1r/ppp2ppp/3p1n2/8/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -": {
    "cp": 34,
    "mate": None,
    "pv": [
      "f6e4",
      "d2d4",
      "d6d5",
      "f1d3",
      "f8e7",
      "e1g1",
      "b8c6",
      "c2c4"
    ]
  },
  "rnbqkb1r/ppp2ppp/3p4/8/4n3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 40,
    "mate": None,
    "pv": [
      "d2d4",
      "d6d5",
      "f1d3",
      "b8c6",
      "e1g1",
      "f8e7",
      "b1c3",
      "c8f5"
    ]
  },
  "rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR b KQkq -": {
    "cp": 18,
    "mate": None,
    "pv": [
      "c7c5",
      "c4d5",
      "c5d4",
      "d1d4",
      "f8e7",
      "g5f6",
      "e7f6",
      "d4d2"
    ]
  },
  "rnbqkb1r/ppp2ppp/4pn2/3p2B1/3PP3/2N5/PPP2PPP/R2QKBNR b KQkq -": {
    "cp": 33,
    "mate": None,
    "pv": [
      "d5e4",
      "c3e4"
    ]
  },
  "rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "cp": 29,
    "mate": None,
    "pv": [
      "c4d5",
      "e6d5",
      "c1g5",
      "c7c6",
      "e2e3",
      "h7h6",
      "g5h4",
      "c8f5"
    ]
  },
  "rnbqkb1r/ppp2ppp/4pn2/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR w KQkq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "e4e5",
      "f6d7"
    ]
  },
  "rnbqkb1r/ppp2ppp/4pn2/8/2pP4/4PN2/PP3PPP/RNBQKB1R w KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "f1c4",
      "a7a6",
      "e1g1",
      "c7c5",
      "d4c5",
      "f8c5",
      "d1d8",
      "e8d8"
    ]
  },
  "rnbqkb1r/pppp1ppp/4pn2/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq -": {
    "cp": 24,
    "mate": None,
    "pv": [
      "f8b4",
      "e2e3"
    ]
  },
  "rnbqkb1r/pppp1ppp/4pn2/8/2PP4/5N2/PP2PPPP/RNBQKB1R b KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "d7d5",
      "b1c3",
      "c7c5",
      "c4d5",
      "c5d4",
      "d1d4",
      "e6d5",
      "e2e4"
    ]
  },
  "rnbqkb1r/pppp1ppp/4pn2/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "g1f3",
      "b7b6",
      "g2g3",
      "f8b4",
      "c1d2",
      "b4d2",
      "d1d2",
      "c8a6"
    ]
  },
  "rnbqkb1r/pppp1ppp/5n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq -": {
    "cp": 34,
    "mate": None,
    "pv": [
      "d7d6",
      "e5f3",
      "f6e4",
      "d2d4",
      "d6d5",
      "f1d3",
      "f8e7",
      "e1g1"
    ]
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/2B1P3/2N5/PPPP1PPP/R1BQK1NR b KQkq -": {
    "cp": 0,
    "mate": None,
    "pv": [
      "b8c6",
      "d2d3"
    ]
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/2P5/2N2N2/PP1PPPPP/R1BQKB1R b KQkq -": {
    "cp": 17,
    "mate": None,
    "pv": [
      "b8c6",
      "g2g3",
      "f8b4",
      "c3d5",
      "e5e4",
      "f3h4",
      "e8g8",
      "f1g2"
    ]
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/2P5/2N5/PP1PPPPP/R1BQKBNR w KQkq -": {
    "cp": 8,
    "mate": None,
    "pv": [
      "g2g3",
      "f8b4"
    ]
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq -": {
    "cp": 5,
    "mate": None,
    "pv": [
      "g1f3",
      "b8c6",
      "f1b5",
      "c6d4",
      "f3d4",
      "e5d4",
      "e4e5",
      "d4c3"
    ]
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 39,
    "mate": None,
    "pv": [
      "f3e5",
      "d7d6"
    ]
  },
  "rnbqkb1r/pppppp1p/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq -": {
    "cp": 34,
    "mate": None,
    "pv": [
      "d7d5",
      "g1f3",
      "f8g7",
      "d1b3",
      "d5c4",
      "b3c4",
      "e8g8",
      "e2e4"
    ]
  },
  "rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "cp": 36,
    "mate": None,
    "pv": [
      "b1c3",
      "d7d5"
    ]
  },
  "rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "e7e6",
      "g1f3",
      "d7d5",
      "b1c3",
      "c7c5",
      "c4d5",
      "c5d4",
      "d1d4"
    ]
  },
  "rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -": {
    "cp": 18,
    "mate": None,
    "pv": [
      "g1f3",
      "d7d5",
      "c2c4",
      "e7e6",
      "b1c3",
      "d5c4",
      "e2e4",
      "f8b4"
    ]
  },
  "rnbqkbnr/1p1p1ppp/p3p3/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 33,
    "mate": None,
    "pv": [
      "c2c4",
      "g8f6"
    ]
  },
  "rnbqkbnr/pp1p1ppp/4p3/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 47,
    "mate": None,
    "pv": [
      "c5d4",
      "f3d4"
    ]
  },
  "rnbqkbnr/pp1p1ppp/4p3/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 42,
    "mate": None,
    "pv": [
      "d2d4",
      "c5d4"
    ]
  },
  "rnbqkbnr/pp1p1ppp/4p3/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "a7a6",
      "c2c4"
    ]
  },
  "rnbqkbnr/pp1p1ppp/4p3/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 41,
    "mate": None,
    "pv": [
      "f3d4",
      "a7a6"
    ]
  },
  "rnbqkbnr/pp1ppppp/2p5/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "cp": 29,
    "mate": None,
    "pv": [
      "d7d5",
      "e4e5"
    ]
  },
  "rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "d2d4",
      "d7d5",
      "e4e5",
      "c8f5",
      "g2g4",
      "f5e4",
      "f2f3",
      "e4g6"
    ]
  },
  "rnbqkbnr/pp1ppppp/8/2p5/2P5/2N5/PP1PPPPP/R1BQKBNR b KQkq -": {
    "cp": 20,
    "mate": None,
    "pv": [
      "g7g6",
      "g2g3"
    ]
  },
  "rnbqkbnr/pp1ppppp/8/2p5/2P5/8/PP1PPPPP/RNBQKBNR w KQkq -": {
    "cp": 23,
    "mate": None,
    "pv": [
      "b1c3",
      "g7g6"
    ]
  },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq -": {
    "cp": 27,
    "mate": None,
    "pv": [
      "b8c6",
      "g1f3"
    ]
  },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR b KQkq -": {
    "cp": 18,
    "mate": None,
    "pv": [
      "g8f6",
      "e4e5"
    ]
  },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -": {
    "cp": 26,
    "mate": None,
    "pv": [
      "b8c6",
      "d2d4"
    ]
  },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 31,
    "mate": None,
    "pv": [
      "g1f3",
      "b8c6"
    ]
  },
  "rnbqkbnr/pp2pppp/2p5/3p4/2PP4/5N2/PP2PPPP/RNBQKB1R b KQkq -": {
    "cp": 33,
    "mate": None,
    "pv": [
      "g8f6",
      "b1c3"
    ]
  },
  "rnbqkbnr/pp2pppp/2p5/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "b1c3",
      "g8f6",
      "e2e3",
      "c8f5",
      "c4d5",
      "c6d5",
      "d1b3",
      "b8c6"
    ]
  },
  "rnbqkbnr/pp2pppp/2p5/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "d5e4",
      "c3e4",
      "g8f6",
      "e4f6",
      "e7f6",
      "f1c4",
      "a7a5",
      "a2a3"
    ]
  },
  "rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "cp": 26,
    "mate": None,
    "pv": [
      "e4e5",
      "c8f5",
      "f1e2",
      "e7e6",
      "g1f3",
      "c6c5",
      "c2c3",
      "b8c6"
    ]
  },
  "rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "cp": 29,
    "mate": None,
    "pv": [
      "c8f5",
      "g1f3"
    ]
  },
  "rnbqkbnr/pp2pppp/2p5/8/3PN3/8/PPP2PPP/R1BQKBNR b KQkq -": {
    "cp": 14,
    "mate": None,
    "pv": [
      "g8f6",
      "e4f6",
      "e7f6",
      "f1c4",
      "a7a5",
      "g1f3",
      "f8d6",
      "d1e2"
    ]
  },
  "rnbqkbnr/pp2pppp/2p5/8/3Pp3/2N5/PPP2PPP/R1BQKBNR w KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "c3e4",
      "g8f6"
    ]
  },
  "rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 33,
    "mate": None,
    "pv": [
      "c5d4",
      "f3d4"
    ]
  },
  "rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 35,
    "mate": None,
    "pv": [
      "d2d4",
      "g8f6"
    ]
  },
  "rnbqkbnr/pp2pppp/3p4/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "g8f6",
      "b1c3"
    ]
  },
  "rnbqkbnr/pp2pppp/3p4/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq -": {
    "cp": 24,
    "mate": None,
    "pv": [
      "f3d4",
      "g8f6"
    ]
  },
  "rnbqkbnr/pp3ppp/4p3/2pP4/3P4/8/PPPN1PPP/R1BQKBNR b KQkq -": {
    "cp": 15,
    "mate": None,
    "pv": [
      "e6d5",
      "g1f3",
      "g8f6",
      "f1b5",
      "c8d7",
      "b5d7",
      "b8d7",
      "e1g1"
    ]
  },
  "rnbqkbnr/pp3ppp/4p3/2pp4/3PP3/8/PPPN1PPP/R1BQKBNR w KQkq -": {
    "cp": 23,
    "mate": None,
    "pv": [
      "g1f3",
      "b8c6",
      "e4d5",
      "e6d5",
      "f1b5",
      "c5d4",
      "f3d4",
      "c8d7"
    ]
  },
  "rnbqkbnr/pp3ppp/4p3/2ppP3/3P4/2P5/PP3PPP/RNBQKBNR b KQkq -": {
    "cp": 30,
    "mate": None,
    "pv": [
      "b8c6",
      "g1f3"
    ]
  },
  "rnbqkbnr/pp3ppp/4p3/2ppP3/3P4/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "cp": 24,
    "mate": None,
    "pv": [
      "c2c3",
      "b8c6",
      "g1f3",
      "c8d7",
      "f1e2",
      "g8e7",
      "e1g1",
      "e7g6"
    ]
  },
  "rnbqkbnr/pp3ppp/8/2pp4/3P4/8/PPPN1PPP/R1BQKBNR w KQkq -": {
    "cp": 19,
    "mate": None,
    "pv": [
      "g1f3",
      "g8f6",
      "f1b5",
      "c8d7",
      "b5d7",
      "b8d7",
      "e1g1",
      "f8e7"
    ]
  },
  "rnbqkbnr/ppp1pppp/3p4/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "cp": 55,
    "mate": None,
    "pv": [
      "g8f6",
      "b1c3"
    ]
  },
  "rnbqkbnr/ppp1pppp/3p4/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 52,
    "mate": None,
    "pv": [
      "d2d4",
      "g8f6"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq -": {
    "cp": 70,
    "mate": None,
    "pv": [
      "d8d5",
      "b1c3"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq -": {
    "cp": 31,
    "mate": None,
    "pv": [
      "e7e6",
      "b1c3"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq -": {
    "cp": 7,
    "mate": None,
    "pv": [
      "c7c5",
      "e2e3",
      "g8f6",
      "g1f3",
      "b8c6",
      "f1e2",
      "c8f5",
      "c2c4"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -": {
    "cp": 28,
    "mate": None,
    "pv": [
      "c2c4",
      "c7c6",
      "g1f3",
      "e7e6",
      "b1d2",
      "g8f6",
      "d1c2",
      "a7a5"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 64,
    "mate": None,
    "pv": [
      "e4d5",
      "d8d5",
      "b1c3",
      "d5d8",
      "d2d4",
      "g8f6",
      "g1f3",
      "e7e6"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/3p4/8/5N2/PPPPPPPP/RNBQKB1R w KQkq -": {
    "cp": 26,
    "mate": None,
    "pv": [
      "d2d4",
      "e7e6",
      "c2c4",
      "g8f6",
      "g2g3",
      "f8e7",
      "f1g2",
      "d5c4"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/3p4/8/5NP1/PPPPPP1P/RNBQKB1R b KQkq -": {
    "cp": 15,
    "mate": None,
    "pv": [
      "c7c5",
      "f1g2"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/8/2pP4/5N2/PP2PPPP/RNBQKB1R b KQkq -": {
    "cp": 21,
    "mate": None,
    "pv": [
      "g8f6",
      "e2e3",
      "e7e6",
      "f1c4",
      "c7c5",
      "d1e2",
      "a7a6",
      "e1g1"
    ]
  },
  "rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "e2e4",
      "e7e5"
    ]
  },
  "rnbqkbnr/ppp2ppp/3p4/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "cp": 60,
    "mate": None,
    "pv": [
      "g8f6",
      "d4e5"
    ]
  },
  "rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "cp": 40,
    "mate": None,
    "pv": [
      "d2d4",
      "g8f6"
    ]
  },
  "rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq -": {
    "cp": 30,
    "mate": None,
    "pv": [
      "g8f6",
      "c4d5",
      "e6d5",
      "c1g5",
      "c7c6",
      "e2e3",
      "h7h6",
      "g5h4"
    ]
  },
  "rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "cp": 27,
    "mate": None,
    "pv": [
      "b1c3",
      "g8f6",
      "c4d5",
      "e6d5",
      "c1g5",
      "c7c6",
      "e2e3",
      "h7h6"
    ]
  },
  "rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq -": {
    "cp": 33,
    "mate": None,
    "pv": [
      "g8f6",
      "e4e5",
      "f6d7",
      "f2f4",
      "c7c5",
      "g1f3",
      "b8c6",
      "c1e3"
    ]
  },
  "rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "cp": 41,
    "mate": None,
    "pv": [
      "b1c3",
      "g8f6",
      "e4e5",
      "f6d7",
      "f2f4",
      "c7c5",
      "g1f3",
      "b8c6"
    ]
  },
  "rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPPN1PPP/R1BQKBNR b KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "c7c5",
      "e4d5"
    ]
  },
  "rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "cp": 24,
    "mate": None,
    "pv": [
      "c7c5",
      "c2c3"
    ]
  },
  "rnbqkbnr/pppp1p1p/8/6p1/4Pp1P/5N2/PPPP2P1/RNBQKB1R b KQkq -": {
    "cp": -61,
    "mate": None,
    "pv": [
      "g5g4",
      "f3e5"
    ]
  },
  "rnbqkbnr/pppp1p1p/8/6p1/4Pp2/5N2/PPPP2PP/RNBQKB1R w KQkq -": {
    "cp": -52,
    "mate": None,
    "pv": [
      "h2h4",
      "g5g4"
    ]
  },
  "rnbqkbnr/pppp1p1p/8/8/4PppP/5N2/PPPP2P1/RNBQKB1R w KQkq -": {
    "cp": -71,
    "mate": None,
    "pv": [
      "f3e5",
      "g8f6",
      "d2d4",
      "d7d6",
      "e5d3",
      "f6e4",
      "c1f4",
      "d6d5"
    ]
  },
  "rnbqkbnr/pppp1ppp/4p3/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "cp": 45,
    "mate": None,
    "pv": [
      "d7d5",
      "b1c3"
    ]
  },
  "rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 37,
    "mate": None,
    "pv": [
      "d2d4",
      "d7d5",
      "b1c3",
      "g8f6",
      "e4e5",
      "f6d7",
      "f2f4",
      "c7c5"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/4p3/2P5/2N5/PP1PPPPP/R1BQKBNR b KQkq -": {
    "cp": 22,
    "mate": None,
    "pv": [
      "g8f6",
      "g2g3",
      "d7d5",
      "c4d5",
      "f6d5",
      "g1f3",
      "b8c6",
      "f1g2"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/4p3/2P5/8/PP1PPPPP/RNBQKBNR w KQkq -": {
    "cp": 17,
    "mate": None,
    "pv": [
      "b1c3",
      "g8f6"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq -": {
    "cp": 3,
    "mate": None,
    "pv": [
      "b8c6",
      "g1f3"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -": {
    "cp": 35,
    "mate": None,
    "pv": [
      "b8c6",
      "f1b5"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 42,
    "mate": None,
    "pv": [
      "g1f3",
      "g8f6",
      "f3e5",
      "f6e4",
      "d2d4",
      "d7d5",
      "f1d3",
      "b8d7"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b KQkq -": {
    "cp": -37,
    "mate": None,
    "pv": [
      "e5f4",
      "g1f3"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/8/4Pp2/5N2/PPPP2PP/RNBQKB1R b KQkq -": {
    "cp": -48,
    "mate": None,
    "pv": [
      "g7g5",
      "d2d4",
      "g5g4",
      "f3e5",
      "d8h4",
      "g2g3",
      "f4g3",
      "d1g4"
    ]
  },
  "rnbqkbnr/pppp1ppp/8/8/4Pp2/8/PPPP2PP/RNBQKBNR w KQkq -": {
    "cp": -46,
    "mate": None,
    "pv": [
      "g1f3",
      "g7g5",
      "d2d4",
      "g5g4",
      "f3e5",
      "d8h4",
      "g2g3",
      "f4g3"
    ]
  },
  "rnbqkbnr/pppppp1p/6p1/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "cp": 62,
    "mate": None,
    "pv": [
      "d7d6",
      "b1c3",
      "g8f6",
      "c1e3",
      "c7c6",
      "g1f3",
      "f8g7",
      "a2a4"
    ]
  },
  "rnbqkbnr/pppppp1p/6p1/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "cp": 57,
    "mate": None,
    "pv": [
      "d2d4",
      "f8g7"
    ]
  },
  "rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq -": {
    "cp": 14,
    "mate": None,
    "pv": [
      "e7e5",
      "g2g3"
    ]
  },
  "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -": {
    "cp": 17,
    "mate": None,
    "pv": [
      "g8f6",
      "c2c4",
      "e7e6",
      "g1f3",
      "d7d5",
      "b1c3",
      "c7c5",
      "c4d5"
    ]
  },
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": {
    "cp": 40,
    "mate": None,
    "pv": [
      "e7e5",
      "g1f3"
    ]
  },
  "rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq -": {
    "cp": 25,
    "mate": None,
    "pv": [
      "d7d5",
      "d2d4",
      "g8f6",
      "c2c4",
      "e7e6",
      "g2g3",
      "f8e7",
      "f1g2"
    ]
  },
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -": {
    "cp": 34,
    "mate": None,
    "pv": [
      "e2e4",
      "e7e5"
    ]
  }
}


def normalize_fen_4(fen: str) -> str:
    return " ".join((fen or "").strip().split()[:4])


def lookup_opening_book(fen: str) -> dict[str, Any] | None:
    entry = OPENING_BOOK.get(normalize_fen_4(fen))
    if entry is None:
        return None
    return {"cp": entry["cp"], "mate": entry["mate"], "pv": list(entry["pv"])}
