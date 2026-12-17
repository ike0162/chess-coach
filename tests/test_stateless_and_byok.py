from __future__ import annotations

import json
import os
import chess
import httpx
from fastapi.testclient import TestClient

from backend.app import app, store
from backend.config import settings

SAMPLE_PGN = """[Event "Stateless API Test"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nc3 Bg4 5. h3 Bh5 6. Nxe5 Bxd1 7. Bxf7+ Ke7 8. Nd5# 1-0"""


def test_stateless_pipeline_without_local_stockfish(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(store, "db_path", tmp_path / "stateless_cache.db")
    store._init_db()

    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["engine"] == "browser_wasm"
        assert h.json()["browser_wasm_supported"] is True

        pos_resp = client.post("/api/pgn/positions", json={"pgn": SAMPLE_PGN, "depth": 12})
        assert pos_resp.status_code == 200
        pos_data = pos_resp.json()
        fens = pos_data["fens"]
        assert len(fens) == 16
        assert 15 in pos_data["game_over_indices"]

        pass1_evals = []
        for idx, fen in enumerate(fens):
            board = chess.Board(fen)
            if board.is_game_over():
                pass1_evals.append({"cp": 0, "mate": None, "pv": []})
            else:
                first_legal = next(iter(board.legal_moves)).uci()
                # Inject a deliberate eval swing on ply 10/11 so Pass-2 selects critical moments
                cp = 350 if idx == 10 else (-300 if idx == 11 else 25)
                pass1_evals.append({"cp": cp, "mate": None, "pv": [first_legal]})

        plan_resp = client.post(
            "/api/review/plan-pass2",
            json={"pgn": SAMPLE_PGN, "depth": 12, "pass1_evals": pass1_evals},
        )
        assert plan_resp.status_code == 200
        plan = plan_resp.json()
        assert plan["deep_depth"] == 12
        assert len(plan["pass2_indices"]) >= 1

        pass2_before = {}
        pass2_after = {}
        for idx in plan["pass2_indices"]:
            b_before = chess.Board(fens[idx])
            legal_moves = list(b_before.legal_moves)
            pass2_before[str(idx)] = [
                {"cp": 320, "mate": None, "pv": [mv.uci()]} for mv in legal_moves[:3]
            ]
            b_after = chess.Board(fens[idx + 1])
            if b_after.is_game_over():
                pass2_after[str(idx)] = {"cp": 0, "mate": None, "pv": []}
            else:
                mv_after = next(iter(b_after.legal_moves)).uci()
                pass2_after[str(idx)] = {"cp": -280, "mate": None, "pv": [mv_after]}

        build_resp = client.post(
            "/api/review/build",
            json={
                "pgn": SAMPLE_PGN,
                "depth": 12,
                "pass1_evals": pass1_evals,
                "pass2_before": pass2_before,
                "pass2_after": pass2_after,
                "sharp_before": {},
            },
        )
        assert build_resp.status_code == 200
        review = build_resp.json()
        assert len(review["moves"]) == 15
        assert review["phase_stats"]["white"]["opening"]["count"] > 0

        # Switch to a completely empty server cache DB to prove explain/summary are stateless
        monkeypatch.setattr(store, "db_path", tmp_path / "empty_cache.db")
        store._init_db()

        target_move = review["moves"][10]
        exp_resp = client.post(
            "/api/explain",
            json={
                "game_hash": review["game_hash"],
                "ply": target_move["ply"],
                "move": target_move,
                "headers": review["headers"],
            },
        )
        assert exp_resp.status_code == 200
        assert exp_resp.json()["explanation"]["mode"] == "deterministic"

        sum_resp = client.post(
            "/api/summary",
            json={"game_hash": review["game_hash"], "review": review},
        )
        assert sum_resp.status_code == 200
        assert sum_resp.json()["overview"]

        fen_ply10 = review["moves"][9]["fen_after"]
        pe_resp = client.post(
            "/api/position-eval",
            json={
                "fen": fen_ply10,
                "depth": 14,
                "multipv": 2,
                "precomputed_lines": [
                    {"cp": 30, "mate": None, "pv": ["c4e2", "h5g6"]},
                    {"cp": 10, "mate": None, "pv": ["d2d3"]},
                ],
            },
        )
        assert pe_resp.status_code == 200
        assert pe_resp.json()["lines"][0]["move_san"] == "Be2"

        sb_resp = client.post(
            "/api/sandbox/move",
            json={"fen": fen_ply10, "move": "Be2", "skip_eval": True},
        )
        assert sb_resp.status_code == 200
        sb_data = sb_resp.json()
        assert sb_data["legal"] is True
        assert sb_data["move_san"] == "Be2"
        assert sb_data["eval_after"] is None

        wi_resp = client.post(
            "/api/what-if",
            json={
                "fen": fen_ply10,
                "candidate_move": "Be2",
                "precomputed_before": [{"cp": 35, "mate": None, "pv": ["c4e2"]}],
                "precomputed_after": {"cp": 35, "mate": None, "pv": ["h5g6"]},
            },
        )
        assert wi_resp.status_code == 200
        assert wi_resp.json()["legal"] is True
        assert wi_resp.json()["candidate_san"] == "Be2"

        det_resp = client.post(
            "/api/detect-move",
            json={"fen": fen_ply10, "question": "What if I played Be2 here?"},
        )
        assert det_resp.status_code == 200
        assert det_resp.json()["detected"] is True
        assert det_resp.json()["move_san"] == "Be2"

        ask_resp = client.post(
            "/api/ask",
            json={
                "fen": fen_ply10,
                "question": "What if I played Be2 here?",
                "what_if_precomputed": {
                    "candidate_move": "Be2",
                    "before": [{"cp": 35, "mate": None, "pv": ["c4e2"]}],
                    "after": {"cp": 35, "mate": None, "pv": ["h5g6"]},
                },
            },
        )
        assert ask_resp.status_code == 200
        assert ask_resp.json()["what_if"]["candidate_san"] == "Be2"


def test_byok_headers_override_key_and_model_without_mutating_settings(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "openrouter_model", "meta/muse-ember-1.1:free")
    monkeypatch.setattr(store, "db_path", tmp_path / "byok_cache.db")
    store._init_db()

    calls = []

    class FakeResponse:
        def __init__(self, content_text: str):
            self.status_code = 200
            self._content_text = content_text

        def json(self):
            return {"choices": [{"message": {"content": self._content_text}}]}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            calls.append({"url": url, "headers": headers, "model": json["model"]})
            sys_prompt = json["messages"][0]["content"]
            if "headline" in sys_prompt:
                return FakeResponse(
                    '{"headline": "Solid move", "why_it_hurts": "Develops bishop.", '
                    '"what_it_leads_to": "Balanced play.", "what_to_play_instead": "Be2 is fine.", '
                    '"learning_moment": "Develop pieces smoothly."}'
                )
            if "practice_focus" in sys_prompt:
                return FakeResponse(
                    '{"overview": "Good game.", "strengths": ["Active pieces"], '
                    '"top_mistakes": ["None"], "practice_focus": "Keep developing."}'
                )
            return FakeResponse("Playing Be2 unpins the knight and prepares castling.")

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)

    headers = {
        "X-OpenRouter-Key": "sk-or-friend-key",
        "X-OpenRouter-Model": "openai/gpt-4o-mini",
    }

    with TestClient(app) as client:
        fen = chess.STARTING_FEN
        wi = client.post(
            "/api/what-if",
            headers=headers,
            json={
                "fen": fen,
                "candidate_move": "e4",
                "precomputed_before": [{"cp": 25, "mate": None, "pv": ["e2e4"]}],
                "precomputed_after": {"cp": 25, "mate": None, "pv": ["e7e5"]},
            },
        )
        assert wi.status_code == 200
        assert wi.json()["mode"] == "llm"
        assert wi.json()["model"] == "openai/gpt-4o-mini"

        ask = client.post(
            "/api/ask",
            headers=headers,
            json={
                "fen": fen,
                "question": "Why play e4?",
            },
        )
        assert ask.status_code == 200
        assert ask.json()["mode"] == "llm"
        assert ask.json()["model"] == "openai/gpt-4o-mini"

    assert len(calls) == 2
    for c in calls:
        assert c["headers"]["Authorization"] == "Bearer sk-or-friend-key"
        assert c["model"] == "openai/gpt-4o-mini"

    assert settings.openrouter_api_key == ""
    assert settings.openrouter_model == "meta/muse-ember-1.1:free"


def test_strict_byok_ignores_server_env_key(monkeypatch, tmp_path):
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-env-should-not-be-used")
    monkeypatch.setattr(settings, "openrouter_api_key", "sk-or-server-should-not-be-used")
    monkeypatch.setattr(store, "db_path", tmp_path / "strict_byok.db")
    store._init_db()

    def fail_if_called(*args, **kwargs):
        raise AssertionError("OpenRouter HTTP client must not be called without a user BYOK key")

    monkeypatch.setattr(httpx, "AsyncClient", fail_if_called)

    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["openrouter_configured"] is False
        assert h.json()["byok_only"] is True

        s = client.get("/api/settings")
        assert s.status_code == 200
        assert s.json()["openrouter_configured"] is False
        assert s.json()["byok_only"] is True

        post_s = client.post(
            "/api/settings",
            json={"openrouter_api_key": "sk-or-attempted-server-save", "stockfish_depth": 16},
        )
        assert post_s.status_code == 200
        assert post_s.json()["openrouter_configured"] is False
        assert settings.openrouter_api_key == ""

        fen = chess.STARTING_FEN
        wi = client.post(
            "/api/what-if",
            json={
                "fen": fen,
                "candidate_move": "e4",
                "precomputed_before": [{"cp": 25, "mate": None, "pv": ["e2e4"]}],
                "precomputed_after": {"cp": 25, "mate": None, "pv": ["e7e5"]},
            },
        )
        assert wi.status_code == 200
        assert wi.json()["mode"] == "deterministic"

        ask = client.post(
            "/api/ask",
            json={
                "fen": fen,
                "question": "Why play e4?",
            },
        )
        assert ask.status_code == 200
        assert ask.json()["mode"] == "deterministic"


def test_wasm_vendor_assets_served_with_correct_mime_and_cache():
    with TestClient(app) as client:
        js_resp = client.get("/static/vendor/stockfish/stockfish-19-lite-single.js")
        assert js_resp.status_code == 200

        wasm_resp = client.get("/static/vendor/stockfish/stockfish-19-lite-single.wasm")
        assert wasm_resp.status_code == 200
        assert "application/wasm" in wasm_resp.headers.get("content-type", "")
        assert "immutable" in wasm_resp.headers.get("cache-control", "")


def test_opening_book_and_merged_build_plan(monkeypatch, tmp_path):
    from backend.opening_book import lookup_opening_book

    assert lookup_opening_book(chess.STARTING_FEN) is not None
    assert lookup_opening_book("8/8/8/8/8/8/4K3/4k2R w - - 0 1") is None

    monkeypatch.setattr(store, "db_path", tmp_path / "merged_plan.db")
    store._init_db()

    italian_pgn = (
        '[White "A"]\n[Black "B"]\n[Result "*"]\n\n'
        "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 *"
    )
    with TestClient(app) as client:
        pos = client.post("/api/pgn/positions", json={"pgn": italian_pgn, "depth": 16})
        assert pos.status_code == 200
        pdata = pos.json()
        # First 8 plies of the Italian Game are in the verified opening book
        assert len(pdata["book_evals"]) >= 8
        assert "0" in pdata["book_evals"]

        pass1_evals = []
        for idx, fen in enumerate(pdata["fens"]):
            if str(idx) in pdata["book_evals"]:
                pass1_evals.append(pdata["book_evals"][str(idx)])
            else:
                b = chess.Board(fen)
                mv = next(iter(b.legal_moves)).uci()
                cp = 250 if idx == 8 else (-200 if idx == 9 else 20)
                pass1_evals.append({"cp": cp, "mate": None, "pv": [mv, "a7a6", "h2h3", "b7b6"]})

        merged = client.post(
            "/api/review/build",
            json={
                "pgn": italian_pgn,
                "depth": 16,
                "bypass_cache": True,
                "include_pass2_plan": True,
                "max_pass2": 8,
                "max_sharp": 4,
                "fast_mode": True,
                "pass1_evals": pass1_evals,
            },
        )
        assert merged.status_code == 200
        mdata = merged.json()
        assert "review" in mdata
        assert "pass2_plan" in mdata
        assert mdata["pass2_plan"]["deep_depth"] == 16
        assert isinstance(mdata["pass2_plan"]["skip_p2a_indices"], list)
