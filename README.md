# Chess Coach (Stockfish + Meta Muse Ember 1.1)

A local, privacy-friendly chess game review and learning coach for **Chess.com**, **Lichess**, and **PGN** games.

Instead of asking an LLM to calculate chess moves (which causes hallucinations), Chess Coach uses a **3-layer grounded pipeline**:

1. **Engine Layer (Local Stockfish):** Evaluates your game on your Mac, classifies moves (*Book, Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Missed Win*), computes accuracy, and extracts MultiPV lines and refutations.
2. **Deterministic Fact Extractor (`backend/chess_facts.py`):** Uses `python-chess` and Static Exchange Evaluation (SEE) to verify hanging pieces, pins, forks, skewers, discovered attacks, back-rank threats, positional deltas, and exact net material outcomes along Stockfish's refutation and best lines.
3. **Grounded Coach (`Meta Muse Ember 1.1` via OpenRouter):** Turns those verified engine facts into simple English explanations structured around **Why It Hurts → What It Leads To → What To Play Instead → Learning Moment**. Also includes interactive **What-If** testing on the board and a Q&A chat backed by live Stockfish checks.

> Works even without an API key using the built-in deterministic engine-verified explainer, and upgrades smoothly to `meta/muse-ember-1.1:free` (or `meta/muse-ember-1.1`) when you add your OpenRouter key in **Settings**.

---

## Quick Start on macOS (Apple Silicon M1 / Intel)

### 1. Install Stockfish
```bash
brew install stockfish
```

### 2. Run the app
```bash
./start.sh
```
Then open **http://127.0.0.1:8000** in your browser.

### 3. Add your OpenRouter API key (optional, free tier supported)
1. Get an API key from [openrouter.ai/keys](https://openrouter.ai/keys).
2. Click **Settings** in the top bar of the web app, paste your key, and pick **`meta/muse-ember-1.1:free`** (or **`meta/muse-ember-1.1`** if the free tier hits rate limits). Your key is saved locally in `.env` (gitignored).

---

## Features

- **Chess.com & Lichess Sync:** Fetch recent games by username with one click, or paste any PGN.
- **Interactive Critical Moments:** Jump between blunders, mistakes, and missed wins with board arrows showing the mistake vs. Stockfish's best move.
- **Step Through Refutations:** Click **Play Refutation** or **Play Best Line** to step through Stockfish's continuation move by move on the board.
- **Try What-If Moves:** Toggle **Try What-If Move** and click any legal alternative on the board (or ask *"What if I played Bg5?"* in chat) to have Stockfish + the coach explain what would happen.
- **Local Caching:** Analyzed games and AI explanations are cached in `.cache/chess_coach.db` so revisiting a game is instant.

---

## Running Tests

```bash
.venv/bin/pytest -v
```
