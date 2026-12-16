from __future__ import annotations

import mimetypes
import os
from typing import Any

mimetypes.add_type("application/wasm", ".wasm")

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from backend.coach import (
    answer_what_if,
    ask_coach,
    detect_candidate_move_in_question,
    explain_move,
    summarize_game,
)
from backend.config import BASE_DIR, PRESET_MODELS, settings
from backend.engine import (
    apply_move_only,
    build_review_and_plan_from_evals,
    build_what_if_from_evals,
    extract_pgn_positions,
    format_position_eval,
    plan_pass2_from_evals,
)
from backend.importers import fetch_chesscom_games, fetch_lichess_games
from backend.models import (
    AskRequest,
    AskResponse,
    BuildReviewRequest,
    CoachExplanation,
    DetectMoveRequest,
    ExplainRequest,
    ExplainResponse,
    GameReview,
    GameSummary,
    PgnPositionsRequest,
    PlanPass2Request,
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

app = FastAPI(title="Chess Coach Studio", version="2.0.0")


@app.middleware("http")
async def no_cache_dev_assets(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path.startswith("/static/vendor/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif path == "/" or path.startswith("/static/"):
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


def _extract_byok(request: Request) -> tuple[str | None, str | None, str | None]:
    byok_key = (request.headers.get("X-OpenRouter-Key") or "").strip() or None
    byok_model = (request.headers.get("X-OpenRouter-Model") or "").strip() or None
    referer = (request.headers.get("Origin") or request.headers.get("Referer") or "").strip() or None
    return byok_key, byok_model, referer


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "engine": "browser_wasm",
        "browser_wasm_supported": True,
        "vercel_mode": bool(os.getenv("VERCEL")),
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


@app.get("/api/reviews")
async def list_cached_reviews(limit: int = 20) -> dict[str, Any]:
    return {"reviews": store.list_reviews(limit=limit)}


@app.get("/api/reviews/{game_hash}")
async def get_cached_review(game_hash: str) -> dict[str, Any]:
    cached = store.get_review(game_hash)
    if cached is None:
        raise HTTPException(status_code=404, detail="Analyzed game not found in cache.")
    return cached


@app.post("/api/pgn/positions")
async def pgn_positions_endpoint(req: PgnPositionsRequest) -> dict[str, Any]:
    try:
        parsed = extract_pgn_positions(
            req.pgn,
            player_username=req.player_username,
            player_color=req.player_color,
            depth=req.depth,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "game_hash": parsed["game_hash"],
        "headers": parsed["headers"],
        "player_color": parsed["resolved_color"],
        "depth": parsed["target_depth"],
        "fens": parsed["fens"],
        "moves_uci": parsed["moves_uci"],
        "game_over_indices": parsed["game_over_indices"],
        "book_evals": {str(k): v for k, v in parsed["book_evals"].items()},
        "single_move_indices": parsed["single_move_indices"],
        "single_move_uci": {str(k): v for k, v in parsed["single_move_uci"].items()},
    }


@app.post("/api/review/plan-pass2")
async def review_plan_pass2_endpoint(req: PlanPass2Request) -> dict[str, Any]:
    try:
        return plan_pass2_from_evals(
            req.pgn,
            [e.model_dump() for e in req.pass1_evals],
            depth=req.depth,
            max_pass2=req.max_pass2,
            max_sharp=req.max_sharp,
            fast_mode=req.fast_mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/review/build")
async def review_build_endpoint(req: BuildReviewRequest) -> dict[str, Any]:
    try:
        review, plan = build_review_and_plan_from_evals(
            pgn_text=req.pgn,
            pass1_evals=[e.model_dump() for e in req.pass1_evals],
            pass2_before={k: [x.model_dump() for x in v] for k, v in req.pass2_before.items()},
            pass2_after={k: v.model_dump() for k, v in req.pass2_after.items()},
            sharp_before={k: [x.model_dump() for x in v] for k, v in req.sharp_before.items()},
            player_username=req.player_username,
            player_color=req.player_color,
            depth=req.depth,
            max_pass2=req.max_pass2,
            max_sharp=req.max_sharp,
            fast_mode=req.fast_mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    review_dict = review.model_dump()
    if not req.bypass_cache:
        try:
            store.save_review(review.game_hash, review_dict)
        except Exception:
            pass
    if req.include_pass2_plan:
        return {"review": review_dict, "pass2_plan": plan}
    return review_dict


@app.post("/api/detect-move")
async def detect_move_endpoint(req: DetectMoveRequest) -> dict[str, Any]:
    try:
        san = detect_candidate_move_in_question(req.fen, req.question)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}") from exc
    if not san:
        return {"detected": False}
    applied = apply_move_only(req.fen, san)
    if not applied.get("legal"):
        return {"detected": False}
    return {
        "detected": True,
        "move_san": applied["move_san"],
        "move_uci": applied["move_uci"],
        "fen_after": applied["fen_after"],
    }


@app.post("/api/explain", response_model=ExplainResponse)
async def explain_move_endpoint(req: ExplainRequest, request: Request) -> ExplainResponse:
    byok_key, byok_model, referer = _extract_byok(request)
    effective_key = byok_key or settings.openrouter_api_key
    active_model = byok_model or settings.openrouter_model
    cache_model_key = f"{active_model}|v2"
    if not req.force_refresh and not byok_key and effective_key:
        cached = store.get_explanation(req.game_hash, req.ply, cache_model_key)
        if cached is not None:
            exp = CoachExplanation(**cached)
            facts = req.move.facts if req.move else {}
            if not facts:
                review_data = store.get_review(req.game_hash)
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

    explanation = await explain_move(
        target_move,
        headers=headers,
        api_key=byok_key,
        model=byok_model,
        referer=referer,
    )
    if explanation.mode == "llm" and not byok_key:
        try:
            store.save_explanation(req.game_hash, req.ply, cache_model_key, explanation.model_dump())
        except Exception:
            pass

    return ExplainResponse(
        ply=req.ply,
        explanation=explanation,
        facts=target_move.facts,
    )


@app.post("/api/summary", response_model=GameSummary)
async def summarize_game_endpoint(req: SummaryRequest, request: Request) -> GameSummary:
    byok_key, byok_model, referer = _extract_byok(request)
    effective_key = byok_key or settings.openrouter_api_key
    active_model = byok_model or settings.openrouter_model
    cache_model_key = f"{active_model}|v2"
    if not req.force_refresh and not byok_key and effective_key:
        cached = store.get_summary(req.game_hash, cache_model_key)
        if cached is not None:
            return GameSummary(**cached)

    review = req.review
    if review is None:
        review_data = store.get_review(req.game_hash)
        if review_data is None:
            raise HTTPException(status_code=404, detail="Analyzed game not found in cache.")
        review = GameReview(**review_data)

    summary = await summarize_game(
        review,
        api_key=byok_key,
        model=byok_model,
        referer=referer,
    )
    if summary.mode == "llm" and not byok_key:
        try:
            store.save_summary(req.game_hash, cache_model_key, summary.model_dump())
        except Exception:
            pass
    return summary


@app.post("/api/what-if", response_model=WhatIfResponse)
async def what_if_endpoint(req: WhatIfRequest, request: Request) -> WhatIfResponse:
    byok_key, byok_model, referer = _extract_byok(request)
    res = build_what_if_from_evals(
        fen=req.fen,
        candidate_move_str=req.candidate_move,
        multi_before=[x.model_dump() for x in (req.precomputed_before or [])],
        post_after=req.precomputed_after.model_dump() if req.precomputed_after else None,
        actual_move_uci=req.actual_move_uci,
    )
    if not res.get("legal"):
        return WhatIfResponse(legal=False, error=res.get("error", "Illegal move."))

    text, mode, used_model, notice = await answer_what_if(
        res,
        api_key=byok_key,
        model=byok_model,
        referer=referer,
    )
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
async def ask_coach_endpoint(req: AskRequest, request: Request) -> AskResponse:
    byok_key, byok_model, referer = _extract_byok(request)
    move_ctx = dict(req.move_context or {})
    if not move_ctx and req.game_hash and req.ply:
        review_data = store.get_review(req.game_hash)
        if review_data:
            for m in review_data.get("moves", []):
                if m["ply"] == req.ply:
                    move_ctx = m
                    break

    precomputed_what_if: dict[str, Any] | None = None
    if req.what_if_precomputed is not None:
        precomputed_what_if = build_what_if_from_evals(
            fen=req.fen,
            candidate_move_str=req.what_if_precomputed.candidate_move,
            multi_before=[x.model_dump() for x in req.what_if_precomputed.before],
            post_after=req.what_if_precomputed.after.model_dump(),
        )

    answer, what_if_data, mode, used_model, notice = await ask_coach(
        fen=req.fen,
        question=req.question,
        candidate_move=req.candidate_move,
        move_context=move_ctx,
        history=req.history,
        precomputed_what_if=precomputed_what_if,
        api_key=byok_key,
        model=byok_model,
        referer=referer,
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
        return format_position_eval(
            req.fen, [line.model_dump() for line in (req.precomputed_lines or [])]
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}") from exc


@app.post("/api/sandbox/move")
async def sandbox_move_endpoint(req: SandboxMoveRequest) -> dict[str, Any]:
    try:
        applied = apply_move_only(req.fen, req.move)
        if not applied.get("legal"):
            return applied
        eval_after = (
            format_position_eval(
                applied["fen_after"],
                [line.model_dump() for line in req.precomputed_eval_after],
            )
            if req.precomputed_eval_after is not None
            else None
        )
        return {
            "legal": True,
            "move_san": applied["move_san"],
            "move_uci": applied["move_uci"],
            "fen_after": applied["fen_after"],
            "is_game_over": applied["is_game_over"],
            "outcome_text": applied["outcome_text"],
            "eval_after": eval_after,
            "bot_reply": None,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}") from exc
