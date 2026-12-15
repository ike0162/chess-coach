from __future__ import annotations

import hashlib
import threading
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from backend.coach import answer_what_if, ask_coach, explain_move, summarize_game
from backend.config import BASE_DIR, PRESET_MODELS, settings
from backend.engine import analyzer
from backend.importers import fetch_chesscom_games, fetch_lichess_games
from backend.models import (
    AnalyzeRequest,
    AskRequest,
    AskResponse,
    BotMoveRequest,
    CoachExplanation,
    ExplainRequest,
    ExplainResponse,
    GameReview,
    GameSummary,
    PositionEvalRequest,
    SandboxMoveRequest,
    SettingsUpdate,
    SummaryRequest,
    WhatIfRequest,
    WhatIfResponse,
)
from backend.storage import CacheStore

FRONTEND_DIR = BASE_DIR / "frontend"
store = CacheStore(settings.cache_db_path)

_jobs_lock = threading.Lock()
_jobs: dict[str, dict[str, Any]] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    analyzer.close()


app = FastAPI(title="Chess Coach Local", version="1.0.0", lifespan=lifespan)


@app.middleware("http")
async def no_cache_dev_assets(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
        response.headers["Pragma"] = "no-cache"
    return response


if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
async def index() -> FileResponse:
    index_path = FRONTEND_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend not found")
    return FileResponse(str(index_path))


@app.get("/proto/2")
async def proto2_redirect() -> RedirectResponse:
    return RedirectResponse(url="/")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    sf_path = settings.stockfish_path or settings.reload_stockfish_path()
    return {
        "status": "ok",
        "stockfish_found": sf_path is not None,
        "stockfish_path": sf_path,
        "openrouter_configured": bool(settings.openrouter_api_key),
        "openrouter_model": settings.openrouter_model,
        "preset_models": PRESET_MODELS,
        "stockfish_depth": settings.stockfish_depth,
        "cache": store.stats(),
    }


@app.get("/api/games/{platform}/{username}")
async def get_games(platform: str, username: str, limit: int = 20) -> dict[str, Any]:
    bounded = max(1, min(50, limit))
    plat = platform.lower().strip()
    try:
        if plat == "chesscom":
            games = await fetch_chesscom_games(username, limit=bounded)
        elif plat == "lichess":
            games = await fetch_lichess_games(username, limit=bounded)
        else:
            raise HTTPException(status_code=400, detail="Platform must be 'chesscom' or 'lichess'.")
        return {"platform": plat, "username": username, "games": [g.model_dump() for g in games]}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to fetch games: {exc}") from exc


def _run_analysis_job(job_id: str, req: AnalyzeRequest) -> None:
    def on_progress(done: int, total: int, stage: str) -> None:
        with _jobs_lock:
            if job_id in _jobs:
                _jobs[job_id]["progress"] = done
                _jobs[job_id]["total"] = total
                _jobs[job_id]["stage"] = stage

    try:
        review = analyzer.analyze_game(
            pgn_text=req.pgn,
            player_username=req.player_username,
            player_color=req.player_color,
            depth=req.depth,
            progress_cb=on_progress,
        )
        review_dict = review.model_dump()
        store.save_review(review.game_hash, review_dict)
        with _jobs_lock:
            _jobs[job_id]["status"] = "completed"
            _jobs[job_id]["stage"] = "Done"
            _jobs[job_id]["review"] = review_dict
    except Exception as exc:
        with _jobs_lock:
            _jobs[job_id]["status"] = "failed"
            _jobs[job_id]["error"] = str(exc)


@app.post("/api/analyze")
async def analyze_game_endpoint(req: AnalyzeRequest) -> dict[str, Any]:
    target_depth = max(8, min(24, req.depth or settings.stockfish_depth))
    game_hash = hashlib.sha256(f"{req.pgn.strip()}|d={target_depth}".encode()).hexdigest()[:24]

    cached = store.get_review(game_hash)
    if cached is not None:
        return {"status": "completed", "cached": True, "review": cached}

    job_id = uuid.uuid4().hex[:12]
    with _jobs_lock:
        _jobs[job_id] = {
            "job_id": job_id,
            "status": "running",
            "progress": 0,
            "total": 1,
            "stage": "Starting Stockfish analysis...",
            "review": None,
            "error": None,
        }

    thread = threading.Thread(target=_run_analysis_job, args=(job_id, req), daemon=True)
    thread.start()
    return {"job_id": job_id, "status": "running", "cached": False}


@app.get("/api/jobs/{job_id}")
async def get_job(job_id: str) -> dict[str, Any]:
    with _jobs_lock:
        job = _jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Analysis job not found.")
    return job


@app.get("/api/reviews")
async def list_cached_reviews(limit: int = 20) -> dict[str, Any]:
    return {"reviews": store.list_reviews(limit=limit)}


@app.get("/api/reviews/{game_hash}")
async def get_cached_review(game_hash: str) -> dict[str, Any]:
    cached = store.get_review(game_hash)
    if cached is None:
        raise HTTPException(status_code=404, detail="Analyzed game not found in cache.")
    return cached


@app.post("/api/explain", response_model=ExplainResponse)
async def explain_move_endpoint(req: ExplainRequest) -> ExplainResponse:
    active_model = settings.openrouter_model
    cache_model_key = f"{active_model}|v2"
    if not req.force_refresh and settings.openrouter_api_key:
        cached = store.get_explanation(req.game_hash, req.ply, cache_model_key)
        if cached is not None:
            exp = CoachExplanation(**cached)
            review_data = store.get_review(req.game_hash)
            facts = {}
            if review_data:
                for m in review_data.get("moves", []):
                    if m["ply"] == req.ply:
                        facts = m.get("facts", {})
                        break
            return ExplainResponse(ply=req.ply, explanation=exp, facts=facts)

    target_move = req.move
    headers = req.headers
    if target_move is None:
        review_data = store.get_review(req.game_hash)
        if review_data is None:
            raise HTTPException(status_code=404, detail="Analyzed game not found in cache.")
        headers = review_data.get("headers", {})
        for m in review_data.get("moves", []):
            if m["ply"] == req.ply:
                from backend.models import MoveAnalysis
                target_move = MoveAnalysis(**m)
                break

    if target_move is None:
        raise HTTPException(status_code=404, detail=f"Move ply {req.ply} not found.")

    explanation = await explain_move(target_move, headers=headers)
    if explanation.mode == "llm":
        store.save_explanation(req.game_hash, req.ply, cache_model_key, explanation.model_dump())

    return ExplainResponse(
        ply=req.ply,
        explanation=explanation,
        facts=target_move.facts,
    )


@app.post("/api/summary", response_model=GameSummary)
async def summarize_game_endpoint(req: SummaryRequest) -> GameSummary:
    active_model = settings.openrouter_model
    cache_model_key = f"{active_model}|v2"
    if not req.force_refresh and settings.openrouter_api_key:
        cached = store.get_summary(req.game_hash, cache_model_key)
        if cached is not None:
            return GameSummary(**cached)

    review_data = store.get_review(req.game_hash)
    if review_data is None:
        raise HTTPException(status_code=404, detail="Analyzed game not found in cache.")

    review = GameReview(**review_data)
    summary = await summarize_game(review)
    if summary.mode == "llm":
        store.save_summary(req.game_hash, cache_model_key, summary.model_dump())
    return summary


@app.post("/api/what-if", response_model=WhatIfResponse)
async def what_if_endpoint(req: WhatIfRequest) -> WhatIfResponse:
    res = analyzer.evaluate_what_if(
        fen=req.fen,
        candidate_move_str=req.candidate_move,
        actual_move_uci=req.actual_move_uci,
    )
    if not res.get("legal"):
        return WhatIfResponse(legal=False, error=res.get("error", "Illegal move."))

    text, mode, used_model, notice = await answer_what_if(res)
    return WhatIfResponse(
        legal=True,
        candidate_san=res["candidate_san"],
        candidate_uci=res["candidate_uci"],
        fen_after=res["fen_after"],
        eval_before_cp=res["eval_before_cp"],
        eval_after_cp=res["eval_after_cp"],
        mate_before=res["mate_before"],
        mate_after=res["mate_after"],
        win_prob_loss=res["win_prob_loss"],
        classification=res["classification"],
        best_move_san=res["best_move_san"],
        best_move_uci=res["best_move_uci"],
        refutation_line_san=res["refutation_line_san"],
        refutation_line_uci=res["refutation_line_uci"],
        best_line_san=res["best_line_san"],
        facts=res["facts"],
        explanation=text,
        mode=mode,  # type: ignore[arg-type]
        model=used_model,
        notice=notice,
    )


@app.post("/api/ask", response_model=AskResponse)
async def ask_coach_endpoint(req: AskRequest) -> AskResponse:
    move_ctx = dict(req.move_context or {})
    if not move_ctx and req.game_hash and req.ply:
        review_data = store.get_review(req.game_hash)
        if review_data:
            for m in review_data.get("moves", []):
                if m["ply"] == req.ply:
                    move_ctx = m
                    break

    answer, what_if_data, mode, used_model, notice = await ask_coach(
        fen=req.fen,
        question=req.question,
        candidate_move=req.candidate_move,
        move_context=move_ctx,
        history=req.history,
    )
    return AskResponse(
        answer=answer,
        what_if=what_if_data,
        mode=mode,  # type: ignore[arg-type]
        model=used_model,
        notice=notice,
    )


@app.get("/api/settings")
async def get_settings() -> dict[str, Any]:
    return {
        "openrouter_configured": bool(settings.openrouter_api_key),
        "openrouter_model": settings.openrouter_model,
        "preset_models": PRESET_MODELS,
        "stockfish_depth": settings.stockfish_depth,
        "stockfish_path": settings.stockfish_path,
    }


@app.post("/api/settings")
async def update_settings(req: SettingsUpdate) -> dict[str, Any]:
    settings.update(
        openrouter_api_key=req.openrouter_api_key,
        openrouter_model=req.openrouter_model,
        stockfish_depth=req.stockfish_depth,
        persist=True,
    )
    return await get_settings()


@app.post("/api/position-eval")
async def position_eval_endpoint(req: PositionEvalRequest) -> dict[str, Any]:
    try:
        return analyzer.evaluate_position(req.fen, depth=req.depth, multipv=req.multipv)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}") from exc


@app.post("/api/sandbox/move")
async def sandbox_move_endpoint(req: SandboxMoveRequest) -> dict[str, Any]:
    try:
        return analyzer.apply_sandbox_move(
            fen=req.fen,
            move_str=req.move,
            bot_reply=req.bot_reply,
            bot_elo=req.bot_elo,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}") from exc


@app.post("/api/sandbox/bot-move")
async def sandbox_bot_move_endpoint(req: BotMoveRequest) -> dict[str, Any]:
    try:
        return analyzer.play_bot_move(fen=req.fen, elo=req.elo)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}") from exc
