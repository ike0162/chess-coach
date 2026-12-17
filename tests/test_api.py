from __future__ import annotations

import re
import chess
from fastapi.testclient import TestClient

from backend.app import app, store
from backend.config import settings

SAMPLE_PGN = """[Event "API Test Game"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nc3 Bg4 5. h3 Bh5 6. Nxe5 Bxd1 7. Bxf7+ Ke7 8. Nd5# 1-0"""


def test_api_end_to_end(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(store, "db_path", tmp_path / "test_cache.db")
    store._init_db()

    with TestClient(app) as client:
        # 1. Health & Index
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["engine"] == "browser_wasm"
        assert h.json()["browser_wasm_supported"] is True

        idx = client.get("/")
        assert idx.status_code == 200

        # 2. Extract positions + build review (Browser WASM stateless flow)
        pos_resp = client.post("/api/pgn/positions", json={"pgn": SAMPLE_PGN, "depth": 12})
        assert pos_resp.status_code == 200
        fens = pos_resp.json()["fens"]
        assert len(fens) == 16

        pass1_evals = []
        for idx_i, fen in enumerate(fens):
            b = chess.Board(fen)
            if b.is_game_over():
                pass1_evals.append({"cp": 0, "mate": None, "pv": []})
            else:
                mv = next(iter(b.legal_moves)).uci()
                cp = 350 if idx_i == 10 else (-300 if idx_i == 11 else 25)
                pass1_evals.append({"cp": cp, "mate": None, "pv": [mv]})

        build_resp = client.post(
            "/api/review/build",
            json={
                "pgn": SAMPLE_PGN,
                "depth": 12,
                "include_pass2_plan": True,
                "pass1_evals": pass1_evals,
            },
        )
        assert build_resp.status_code == 200
        review = build_resp.json()["review"]
        game_hash = review["game_hash"]
        assert len(review["moves"]) == 15

        # 3. Explain a move
        exp = client.post("/api/explain", json={"game_hash": game_hash, "ply": 11})
        assert exp.status_code == 200
        exp_data = exp.json()
        assert exp_data["explanation"]["mode"] == "deterministic"
        assert exp_data["explanation"]["learning_moment"]

        # 4. Game summary
        summ = client.post("/api/summary", json={"game_hash": game_hash})
        assert summ.status_code == 200
        assert summ.json()["overview"]

        # 5. Interactive What-If (test White's alternative at ply 11 instead of 6. Nxe5)
        fen_ply10 = review["moves"][9]["fen_after"]
        wi = client.post(
            "/api/what-if",
            json={
                "fen": fen_ply10,
                "candidate_move": "Be2",
                "precomputed_before": [{"cp": 35, "mate": None, "pv": ["c4e2"]}],
                "precomputed_after": {"cp": 35, "mate": None, "pv": ["h5g6"]},
            },
        )
        assert wi.status_code == 200
        assert wi.json()["legal"] is True
        assert wi.json()["candidate_san"] == "Be2"

        # 6. Detect-move + Ask endpoint
        det = client.post(
            "/api/detect-move",
            json={"fen": fen_ply10, "question": "What if White played Be2 instead?"},
        )
        assert det.status_code == 200
        assert det.json()["detected"] is True

        ask = client.post(
            "/api/ask",
            json={
                "game_hash": game_hash,
                "ply": 11,
                "fen": fen_ply10,
                "question": "What if White played Be2 instead?",
                "what_if_precomputed": {
                    "candidate_move": "Be2",
                    "before": [{"cp": 35, "mate": None, "pv": ["c4e2"]}],
                    "after": {"cp": 35, "mate": None, "pv": ["h5g6"]},
                },
            },
        )
        assert ask.status_code == 200
        assert ask.json()["what_if"]["candidate_san"] == "Be2"

        # 7. Position eval + Sandbox move endpoints
        pe = client.post(
            "/api/position-eval",
            json={
                "fen": fen_ply10,
                "depth": 14,
                "multipv": 3,
                "precomputed_lines": [
                    {"cp": 35, "mate": None, "pv": ["c4e2"]},
                    {"cp": 15, "mate": None, "pv": ["d2d3"]},
                    {"cp": 10, "mate": None, "pv": ["e1g1"]},
                ],
            },
        )
        assert pe.status_code == 200
        assert len(pe.json()["lines"]) == 3

        sbm = client.post(
            "/api/sandbox/move",
            json={"fen": fen_ply10, "move": "Be2", "skip_eval": True},
        )
        assert sbm.status_code == 200
        assert sbm.json()["legal"] is True
        assert sbm.json()["move_san"] == "Be2"

        # 8. Reviews listing & fetch by hash
        rev_list = client.get("/api/reviews")
        assert rev_list.status_code == 200
        assert any(r["game_hash"] == game_hash for r in rev_list.json()["reviews"])

        rev_one = client.get(f"/api/reviews/{game_hash}")
        assert rev_one.status_code == 200
        assert rev_one.json()["game_hash"] == game_hash
        assert client.get("/api/reviews/nonexistent_hash_123").status_code == 404


def test_frontend_route_and_static_assets():
    with TestClient(app) as client:
        resp = client.get("/")
        assert resp.status_code == 200
        assert "no-store" in resp.headers.get("cache-control", "")

        assets = set(re.findall(r'(?:href|src)="(/static/[^"]+)"', resp.text))
        assert len(assets) > 0
        for asset in assets:
            aresp = client.get(asset)
            assert aresp.status_code == 200, f"Asset {asset} returned {aresp.status_code}"
            assert "no-store" in aresp.headers.get("cache-control", "")

        assert client.get("/static/sounds.js?v=3").status_code == 200
        assert client.get("/static/chess_rules.js?v=3").status_code == 200
        ru_resp = client.get("/static/review_ui.js?v=1")
        assert ru_resp.status_code == 200
        assert "no-store" in ru_resp.headers.get("cache-control", "")
        assert client.get("/static/layout_resizer.js").status_code == 404

        for hid in (
            "brand-home-link",
            "chessboard",
            "studio-main",
            "empty-view",
            "summary-view",
            "review-view",
            "position-view",
            "open-scan-btn",
            "scan-modal",
            "global-drop-overlay",
            "scan-toast",
            "tab-moments",
            "tab-moves",
            "tab-report",
            "ai-panel",
            "ai-tab-chat",
            "ai-tab-deep",
            "chat-thread",
            "chat-input",
            "ai-nokey",
            "games-modal",
            "pgn-modal",
            "recent-modal",
            "settings-modal",
        ):
            assert hid in resp.text, f"Missing element {hid} in index.html"

        for vendor_path, expected_ctype in (
            ("/static/vendor/fenshot/fenshot.mjs", "javascript"),
            ("/static/vendor/fenshot/chess-tiles-v2.onnx", "octet-stream"),
            ("/static/vendor/ort/ort.wasm.min.mjs", "javascript"),
            ("/static/vendor/ort/ort-wasm-simd-threaded.mjs", "javascript"),
            ("/static/vendor/ort/ort-wasm-simd-threaded.wasm", "wasm"),
        ):
            vresp = client.get(vendor_path)
            assert vresp.status_code == 200, f"Vendor asset {vendor_path} returned {vresp.status_code}"
            assert expected_ctype in vresp.headers.get("content-type", "").lower()


def test_ask_standalone_position_mode(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    fen = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3"
    with TestClient(app) as client:
        resp = client.post(
            "/api/ask",
            json={
                "fen": fen,
                "question": "What is the main threat in this position?",
                "move_context": {
                    "fen_before": fen,
                    "best_move_san": "Nf6",
                    "best_move_uci": "g8f6",
                    "best_line_san": ["Nf6", "d3", "Bc5"],
                    "eval_before_cp": 25,
                },
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["mode"] == "deterministic"
        assert "Nf6" in data["answer"]

        for removed_id in (
            "open-benchmark-btn",
            "benchmark-modal",
            "setting-engine-mode",
            "resizer-chat-dock",
            "btn-reset-layout",
            "proto-switcher",
        ):
            assert removed_id not in resp.text, f"Unexpected removed element {removed_id}"

        redir = client.get("/proto/2", follow_redirects=False)
        assert redir.status_code in (302, 307)
        assert redir.headers.get("location") == "/"

        for gone in (
            "/proto/1",
            "/proto/3",
            "/legacy",
            "/prototypes",
            "/prototypes/1",
            "/prototypes/2",
            "/prototypes/3",
            "/prototypes/4",
        ):
            assert client.get(gone).status_code == 404, f"Expected 404 for {gone}"
