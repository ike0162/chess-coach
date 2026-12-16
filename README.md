# Chess Coach Studio (Browser Stockfish WASM + Grounded AI Coach)

A fast, privacy-friendly chess game review and learning coach for **Chess.com**, **Lichess**, and **PGN** games — powered by **parallel Stockfish 19 Lite WASM** right in your browser and deployed cleanly on **Vercel**.

Instead of asking an LLM to calculate chess moves (which causes hallucinations), Chess Coach uses a **3-layer grounded pipeline**:

1. **Engine Layer (Browser Stockfish 19 WASM):** Runs in parallel Web Workers inside your browser with reverse-chunk Hash reuse, a Stockfish-verified opening book, and forced-move propagation. Classifies moves (*Book, Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Missed Win*), computes accuracy, and extracts MultiPV lines and refutations.
2. **Deterministic Fact Extractor (`backend/chess_facts.py`):** Uses `python-chess` and Static Exchange Evaluation (SEE) to verify hanging pieces, pins, forks, skewers, discovered attacks, back-rank threats, positional deltas, and exact net material outcomes along Stockfish's refutation and best lines.
3. **Grounded Coach (BYOK OpenRouter):** Turns those verified engine facts into simple English explanations structured around **Why It Hurts → What It Leads To → What To Play Instead → Learning Moment**. Works without an API key using the built-in deterministic engine-verified explainer, or paste your own OpenRouter key and pick any model in **Settings** (saved privately in your browser's `localStorage`).

---

## Run Locally

```bash
./start.sh
```
Then open **http://127.0.0.1:8000** in your browser. No local Stockfish installation required.

---

## Deploy to Vercel

Includes `index.py` and `.vercelignore` for zero-config FastAPI + static asset deployment on Vercel:

```bash
npx vercel --prod
```
Or push to GitHub and import the repository in the Vercel dashboard.

---

## Running Tests

```bash
.venv/bin/pytest -v
```
