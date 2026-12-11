#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if ! command -v stockfish >/dev/null 2>&1 && [[ ! -x /opt/homebrew/bin/stockfish ]] && [[ ! -x /usr/local/bin/stockfish ]]; then
  echo "Stockfish binary not found."
  echo "Install it on macOS with: brew install stockfish"
  exit 1
fi

if [[ ! -d .venv ]]; then
  echo "Creating Python virtual environment in .venv..."
  python3 -m venv .venv
fi

if ! .venv/bin/python -c "import fastapi, chess, httpx, dotenv" >/dev/null 2>&1; then
  echo "Installing Python dependencies..."
  .venv/bin/pip install --upgrade pip
  .venv/bin/pip install -r requirements.txt
fi

if [[ ! -f .env && -f .env.example ]]; then
  cp .env.example .env
fi

echo ""
echo "Starting Chess Coach on http://127.0.0.1:8000"
echo "Press Ctrl+C to stop."
echo ""

exec .venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload
