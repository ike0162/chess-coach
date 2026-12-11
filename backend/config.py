from __future__ import annotations

import os
import shutil
from pathlib import Path
from dotenv import load_dotenv, set_key

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"

load_dotenv(ENV_PATH, override=False)

PRESET_MODELS = [
    {
        "id": "meta/muse-ember-1.1:free",
        "label": "Meta Muse Ember 1.1 (Free)",
    },
    {
        "id": "meta/muse-ember-1.1",
        "label": "Meta Muse Ember 1.1 (Standard)",
    },
]


def detect_stockfish_path() -> str | None:
    env_path = os.getenv("STOCKFISH_PATH", "").strip()
    if env_path and Path(env_path).is_file():
        return env_path

    which_path = shutil.which("stockfish")
    if which_path:
        return which_path

    for candidate in (
        "/opt/homebrew/bin/stockfish",
        "/usr/local/bin/stockfish",
        "/usr/bin/stockfish",
    ):
        if Path(candidate).is_file():
            return candidate
    return None


class Settings:
    def __init__(self) -> None:
        self.stockfish_path: str | None = detect_stockfish_path()
        self.openrouter_api_key: str = os.getenv("OPENROUTER_API_KEY", "").strip()
        self.openrouter_model: str = (
            os.getenv("OPENROUTER_MODEL", "meta/muse-ember-1.1:free").strip()
            or "meta/muse-ember-1.1:free"
        )
        try:
            self.stockfish_depth: int = max(8, min(24, int(os.getenv("STOCKFISH_DEPTH", "16"))))
        except ValueError:
            self.stockfish_depth = 16
        self.stockfish_threads: int = min(4, os.cpu_count() or 2)
        self.stockfish_hash_mb: int = 128
        self.cache_db_path: Path = BASE_DIR / ".cache" / "chess_coach.db"

    def reload_stockfish_path(self) -> str | None:
        self.stockfish_path = detect_stockfish_path()
        return self.stockfish_path

    def update(
        self,
        openrouter_api_key: str | None = None,
        openrouter_model: str | None = None,
        stockfish_depth: int | None = None,
        persist: bool = True,
    ) -> None:
        if persist and not ENV_PATH.exists():
            ENV_PATH.touch()

        if openrouter_api_key is not None:
            cleaned_key = openrouter_api_key.strip()
            self.openrouter_api_key = cleaned_key
            os.environ["OPENROUTER_API_KEY"] = cleaned_key
            if persist:
                set_key(str(ENV_PATH), "OPENROUTER_API_KEY", cleaned_key)

        if openrouter_model is not None and openrouter_model.strip():
            cleaned_model = openrouter_model.strip()
            self.openrouter_model = cleaned_model
            os.environ["OPENROUTER_MODEL"] = cleaned_model
            if persist:
                set_key(str(ENV_PATH), "OPENROUTER_MODEL", cleaned_model)

        if stockfish_depth is not None:
            bounded_depth = max(8, min(24, int(stockfish_depth)))
            self.stockfish_depth = bounded_depth
            os.environ["STOCKFISH_DEPTH"] = str(bounded_depth)
            if persist:
                set_key(str(ENV_PATH), "STOCKFISH_DEPTH", str(bounded_depth))


settings = Settings()
