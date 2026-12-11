from __future__ import annotations

import time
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
        assert h.json()["stockfish_found"] is True

        idx = client.get("/")
        assert idx.status_code == 200

        # 2. Analyze game
        res = client.post("/api/analyze", json={"pgn": SAMPLE_PGN, "depth": 10})
        assert res.status_code == 200
        body = res.json()

        if body["status"] == "running":
            job_id = body["job_id"]
            review = None
            for _ in range(60):
                jr = client.get(f"/api/jobs/{job_id}").json()
                if jr["status"] == "completed":
                    review = jr["review"]
                    break
                assert jr["status"] != "failed", jr.get("error")
                time.sleep(0.2)
            assert review is not None
        else:
            review = body["review"]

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
        wi = client.post("/api/what-if", json={"fen": fen_ply10, "candidate_move": "Be2"})
        assert wi.status_code == 200
        assert wi.json()["legal"] is True
        assert wi.json()["candidate_san"] == "Be2"

        # 6. Ask endpoint
        ask = client.post(
            "/api/ask",
            json={
                "game_hash": game_hash,
                "ply": 11,
                "fen": fen_ply10,
                "question": "What if White played Be2 instead?",
            },
        )
        assert ask.status_code == 200
        assert ask.json()["what_if"]["candidate_san"] == "Be2"

        # 7. Position eval + Sandbox move + Bot move endpoints
        pe = client.post("/api/position-eval", json={"fen": fen_ply10, "depth": 10, "multipv": 3})
        assert pe.status_code == 200
        assert len(pe.json()["lines"]) == 3

        sbm = client.post(
            "/api/sandbox/move",
            json={"fen": fen_ply10, "move": "Be2", "bot_reply": True, "bot_elo": 800},
        )
        assert sbm.status_code == 200
        assert sbm.json()["legal"] is True
        assert sbm.json()["move_san"] == "Be2"
        assert sbm.json()["bot_reply"]["bot_move_san"]

        bot_only = client.post(
            "/api/sandbox/bot-move",
            json={"fen": sbm.json()["bot_reply"]["fen_after"], "elo": 1500},
        )
        assert bot_only.status_code == 200
        assert bot_only.json()["bot_move_san"]
