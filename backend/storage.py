from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path
from typing import Any


class CacheStore:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS game_reviews (
                    game_hash TEXT PRIMARY KEY,
                    review_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS move_explanations (
                    game_hash TEXT NOT NULL,
                    ply INTEGER NOT NULL,
                    model TEXT NOT NULL,
                    explanation_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (game_hash, ply, model)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS game_summaries (
                    game_hash TEXT NOT NULL,
                    model TEXT NOT NULL,
                    summary_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (game_hash, model)
                )
                """
            )
            conn.commit()

    def get_review(self, game_hash: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT review_json FROM game_reviews WHERE game_hash = ?",
                (game_hash,),
            ).fetchone()
            return json.loads(row["review_json"]) if row else None

    def save_review(self, game_hash: str, review_data: dict[str, Any]) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO game_reviews (game_hash, review_json)
                VALUES (?, ?)
                ON CONFLICT(game_hash) DO UPDATE SET review_json = excluded.review_json
                """,
                (game_hash, json.dumps(review_data)),
            )
            conn.commit()

    def get_explanation(
        self, game_hash: str, ply: int, model: str
    ) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT explanation_json FROM move_explanations
                WHERE game_hash = ? AND ply = ? AND model = ?
                """,
                (game_hash, ply, model),
            ).fetchone()
            return json.loads(row["explanation_json"]) if row else None

    def save_explanation(
        self, game_hash: str, ply: int, model: str, data: dict[str, Any]
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO move_explanations (game_hash, ply, model, explanation_json)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(game_hash, ply, model) DO UPDATE SET explanation_json = excluded.explanation_json
                """,
                (game_hash, ply, model, json.dumps(data)),
            )
            conn.commit()

    def get_summary(self, game_hash: str, model: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT summary_json FROM game_summaries
                WHERE game_hash = ? AND model = ?
                """,
                (game_hash, model),
            ).fetchone()
            return json.loads(row["summary_json"]) if row else None

    def save_summary(
        self, game_hash: str, model: str, data: dict[str, Any]
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO game_summaries (game_hash, model, summary_json)
                VALUES (?, ?, ?)
                ON CONFLICT(game_hash, model) DO UPDATE SET summary_json = excluded.summary_json
                """,
                (game_hash, model, json.dumps(data)),
            )
            conn.commit()

    def list_reviews(self, limit: int = 20) -> list[dict[str, Any]]:
        bounded = max(1, min(100, limit))
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT game_hash, review_json, created_at FROM game_reviews
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (bounded,),
            ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            try:
                data = json.loads(r["review_json"])
            except Exception:
                continue
            headers = data.get("headers") or {}
            out.append(
                {
                    "game_hash": r["game_hash"],
                    "white": headers.get("White", "White"),
                    "black": headers.get("Black", "Black"),
                    "white_elo": headers.get("WhiteElo", ""),
                    "black_elo": headers.get("BlackElo", ""),
                    "result": headers.get("Result", "*"),
                    "opening": headers.get("Opening", ""),
                    "white_accuracy": data.get("white_accuracy"),
                    "black_accuracy": data.get("black_accuracy"),
                    "move_count": len(data.get("moves") or []),
                    "created_at": r["created_at"],
                }
            )
        return out

    def stats(self) -> dict[str, int]:
        with self._lock, self._connect() as conn:
            reviews = conn.execute("SELECT COUNT(*) FROM game_reviews").fetchone()[0]
            explanations = conn.execute("SELECT COUNT(*) FROM move_explanations").fetchone()[0]
            return {"cached_reviews": reviews, "cached_explanations": explanations}
