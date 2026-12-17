from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv, set_key

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"

load_dotenv(ENV_PATH, override=False)

DEFAULT_OPENROUTER_MODEL = "openrouter/free"
RETIRED_FREE_MODELS = {
    "meta/muse-ember-1.1:free",
    "deepseek/deepseek-chat-v3-0324:free",
}

PRESET_MODELS = [
    {
        "id": "openrouter/free",
        "label": "OpenRouter Free (Auto)",
    },
    {
        "id": "google/gemma-4-31b-it:free",
        "label": "Gemma 4 31B (Free)",
    },
    {
        "id": "meta/muse-ember-1.1",
        "label": "Meta Muse Ember 1.1",
    },
    {
        "id": "google/gemini-3.5-flash",
        "label": "Gemini 3.5 Flash",
    },
    {
        "id": "openai/gpt-4o-mini",
        "label": "GPT-4o mini",
    },
    {
        "id": "anthropic/claude-sonnet-4.6",
        "label": "Claude Sonnet 4.6",
    },
]


class Settings:
    def __init__(self) -> None:
        self.openrouter_api_key: str = os.getenv("OPENROUTER_API_KEY", "").strip()
        raw_model = os.getenv("OPENROUTER_MODEL", DEFAULT_OPENROUTER_MODEL).strip()
        if not raw_model or raw_model in RETIRED_FREE_MODELS:
            raw_model = DEFAULT_OPENROUTER_MODEL
        self.openrouter_model: str = raw_model
        try:
            self.stockfish_depth: int = max(8, min(24, int(os.getenv("STOCKFISH_DEPTH", "16"))))
        except ValueError:
            self.stockfish_depth = 16
        if os.getenv("VERCEL"):
            self.cache_db_path: Path = Path("/tmp/chess_coach.db")
        else:
            self.cache_db_path: Path = BASE_DIR / ".cache" / "chess_coach.db"

    def update(
        self,
        openrouter_api_key: str | None = None,
        openrouter_model: str | None = None,
        stockfish_depth: int | None = None,
        persist: bool = True,
    ) -> None:
        if os.getenv("VERCEL"):
            persist = False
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
