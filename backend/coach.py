from __future__ import annotations

import json
import re
from typing import Any

import chess
import httpx

from backend.chess_facts import PIECE_NAMES, compute_positional_deltas
from backend.config import DEFAULT_OPENROUTER_MODEL, RETIRED_FREE_MODELS, settings
from backend.models import CoachExplanation, GameReview, GameSummary, MoveAnalysis

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

COACH_SYSTEM_PROMPT = """You are a warm, beginner-friendly chess coach helping a club/improving player learn from their game.
CRITICAL GROUNDING RULES:
1. You MUST ONLY state chess facts, tactics, piece locations, captures, and variations that are explicitly supported by VERIFIED_ENGINE_FACTS.
2. NEVER invent moves, squares, pieces, pins, forks, or continuations that do not appear in VERIFIED_ENGINE_FACTS.
3. Respect `VERIFIED_ENGINE_FACTS.perspective` (`"user"`, `"opponent"`, or `"neutral"`) and `player_color`:
   - If `perspective == "user"`: speak directly to the student as "you" / "your" for the side that moved and "your opponent" for the other side.
   - If `perspective == "opponent"`: refer to the mover by color ("Black" / "White") or "your opponent" and "their" pieces, and refer to the student (the replying side) as "you" / "your". NEVER call the opponent's pieces "your".
   - If `perspective == "neutral"`: use "White" and "Black" consistently in third-person instead of "you" / "your".
4. Always pair chess notation with plain piece names (for example: "your queen jumps to h5 (Qh5+)" or "push your d-pawn to d5").
5. Keep terminology simple and beginner-friendly: avoid unexplained jargon like "centipawns", "win probability", "eval swing", or "forcing line" — explain the actual threat or positional idea in everyday English.
6. Keep move sequences short and easy to follow (highlight the key 1–3 moves clearly with spaces after move numbers, like "5. Qh5+ g6 6. Nxg6").
7. Always return valid JSON with exact keys:
   - "headline": 5 to 10 word plain-English summary
   - "why_it_hurts": 1 to 3 clear sentences explaining why the played move is weak or strong
   - "what_it_leads_to": concrete walkthrough of the opponent's reply and what it wins or threatens
   - "what_to_play_instead": the recommended move, why it helps, and a short 1–3 move follow-up
   - "learning_moment": 1 crisp, memorable habit the student can apply in future games
"""

SUMMARY_SYSTEM_PROMPT = """You are a warm, beginner-friendly chess coach summarizing a completed game.
CRITICAL GROUNDING RULES:
1. Base every claim strictly on VERIFIED_GAME_FACTS. Do not invent moves or events.
2. Explain ideas in simple English without engine jargon (avoid "centipawns" or "win probability swings"). Format move numbers with spaces (e.g., "4... f6", "5. Qh5+").
3. Return valid JSON with exact keys:
   - "overview": 2-3 sentence summary of how the game unfolded
   - "strengths": list of 2-3 short bullet strings
   - "top_mistakes": list of 2-4 short bullet strings referencing exact move numbers and moves from VERIFIED_GAME_FACTS
   - "practice_focus": 1-2 sentences on the single highest-value habit to train next
"""

QA_SYSTEM_PROMPT = """You are a warm, beginner-friendly chess coach answering a student's specific follow-up question about the current board position.
CRITICAL GROUNDING RULES:
1. Directly answer the student's actual question in plain, encouraging English. Respect `VERIFIED_POSITION_CONTEXT.player_color` (if `"white"` or `"black"`): "you" and "your" always refer to the student's color, never the opponent's pieces. If `player_color` is null, use "White" and "Black" cleanly.
2. Always pair chess moves with plain piece names (e.g., "moving your queen to h5 (Qh5+)" or "pushing your pawn to d5") and keep notation spaced cleanly (e.g., "5. Qh5+", "4... f6").
3. Avoid engine jargon like "centipawns", "forcing line", or "eval swing". Explain *why* a move helps or hurts in concrete chess terms (safety, defending pieces, attacking, king safety, controlling the center).
4. Do NOT repeat the game-review card verbatim unless directly asked.
5. Rely ONLY on VERIFIED_POSITION_CONTEXT and (if present) VERIFIED_WHAT_IF_ANALYSIS. Never invent piece locations, squares, or tactics not supported by the context.
6. Keep your answer direct, readable (short paragraphs or 2–3 crisp bullets if comparing moves), and concise (3–6 sentences).
"""


def _extract_json_block(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        brace = re.search(r"(\{.*\})", cleaned, re.DOTALL)
        if brace:
            cleaned = brace.group(1)
    try:
        data = json.loads(cleaned)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _prune_empty(obj: Any) -> Any:
    if isinstance(obj, dict):
        cleaned: dict[str, Any] = {}
        for k, v in obj.items():
            pv = _prune_empty(v)
            if pv is None or pv == "" or pv == [] or pv == {}:
                continue
            cleaned[k] = pv
        return cleaned
    if isinstance(obj, list):
        cleaned_list = []
        for item in obj:
            pi = _prune_empty(item)
            if pi is None or pi == "":
                continue
            cleaned_list.append(pi)
        return cleaned_list
    return obj


def _compact_json(obj: Any) -> str:
    return json.dumps(_prune_empty(obj), separators=(",", ":"), ensure_ascii=False)


def _is_reasoning_model(model_id: str) -> bool:
    lower = model_id.lower()
    return "muse" in lower or "ember" in lower


def _extract_openrouter_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
    except Exception:
        return ""
    if not isinstance(data, dict):
        return ""
    err = data.get("error")
    if isinstance(err, dict):
        msg = str(err.get("message") or "").strip()
    elif isinstance(err, str):
        msg = err.strip()
    else:
        msg = ""
    return msg[:180]


async def call_openrouter(
    messages: list[dict[str, str]],
    model: str | None = None,
    api_key: str | None = None,
    referer: str | None = None,
    temperature: float = 0.25,
    max_tokens: int = 1200,
) -> tuple[str | None, str | None, str | None]:
    """Returns (content, used_model, error_notice)."""
    effective_key = (api_key or "").strip()
    if not effective_key:
        return (
            None,
            None,
            "No OpenRouter API key set. Add your own key in Settings for free AI coaching (or choose a paid model) — showing Stockfish-only explanation.",
        )

    used_model = (model or "").strip() or settings.openrouter_model

    headers = {
        "Authorization": f"Bearer {effective_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": (referer or "").strip() or "http://localhost:8000",
        "X-Title": "Chess Coach Studio",
    }
    use_reasoning = _is_reasoning_model(used_model)
    payload: dict[str, Any] = {
        "model": used_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max(1200, max_tokens) if use_reasoning else max(600, max_tokens),
    }
    if use_reasoning:
        payload["reasoning"] = {"effort": "minimal", "exclude": True}

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(OPENROUTER_URL, headers=headers, json=payload)
            if resp.status_code == 400 and "reasoning" in payload:
                if isinstance(payload.get("reasoning"), dict) and "exclude" in payload["reasoning"]:
                    retry_min_payload = dict(payload)
                    retry_min_payload["reasoning"] = {"effort": "minimal"}
                    resp = await client.post(OPENROUTER_URL, headers=headers, json=retry_min_payload)
                if resp.status_code == 400:
                    retry_payload = {k: v for k, v in payload.items() if k != "reasoning"}
                    resp = await client.post(OPENROUTER_URL, headers=headers, json=retry_payload)
            if (
                resp.status_code == 404
                and used_model != DEFAULT_OPENROUTER_MODEL
                and (used_model.endswith(":free") or used_model in RETIRED_FREE_MODELS)
            ):
                used_model = DEFAULT_OPENROUTER_MODEL
                fallback_payload = {
                    k: v for k, v in payload.items() if k != "reasoning"
                }
                fallback_payload["model"] = used_model
                resp = await client.post(OPENROUTER_URL, headers=headers, json=fallback_payload)

        if resp.status_code == 429:
            return (
                None,
                used_model,
                f"OpenRouter rate-limited '{used_model}' (429). Showing engine-verified explanation — try switching models in Settings.",
            )
        if resp.status_code == 401:
            return (
                None,
                used_model,
                "OpenRouter rejected the API key (401). Check your key in Settings. Showing engine-verified explanation.",
            )
        if resp.status_code == 404:
            detail = _extract_openrouter_error(resp)
            if "data policy" in detail.lower() or "privacy" in detail.lower():
                return (
                    None,
                    used_model,
                    f"OpenRouter returned HTTP 404 ({detail}). Allow free-model endpoints in openrouter.ai/settings/privacy or switch models in Settings. Showing engine-verified explanation.",
                )
            suffix = f" ({detail})" if detail else ""
            return (
                None,
                used_model,
                f"OpenRouter returned HTTP 404 for '{used_model}'{suffix}. Try switching models in Settings. Showing engine-verified explanation.",
            )
        if resp.status_code >= 400:
            detail = _extract_openrouter_error(resp)
            suffix = f" ({detail})" if detail else ""
            return (
                None,
                used_model,
                f"OpenRouter returned HTTP {resp.status_code} for '{used_model}'{suffix}. Showing engine-verified explanation.",
            )

        data = resp.json()
        choices = data.get("choices") or []
        if not choices:
            return None, used_model, "OpenRouter returned an empty response. Showing engine-verified explanation."

        choice = choices[0]
        finish_reason = choice.get("finish_reason")
        content = ((choice.get("message") or {}).get("content") or "").strip()
        if not content:
            return (
                None,
                used_model,
                f"OpenRouter returned empty content (finish_reason={finish_reason}). Showing engine-verified explanation.",
            )
        return content, used_model, None
    except httpx.TimeoutException:
        return None, used_model, "OpenRouter request timed out. Showing engine-verified explanation."
    except Exception as exc:
        return None, used_model, f"OpenRouter request error ({exc.__class__.__name__}). Showing engine-verified explanation."


def _format_eval(cp: int | None, mate: int | None) -> str:
    if mate is not None:
        return f"Mate in {abs(mate)} for {'White' if mate > 0 else 'Black'}"
    if cp is None:
        return "0.0"
    return f"{cp / 100.0:+.2f}"


def _build_verified_move_context(
    move: MoveAnalysis,
    headers: dict[str, str] | None = None,
    player_color: str | None = None,
) -> dict[str, Any]:
    effective_pc = player_color or (move.facts or {}).get("player_color")
    if effective_pc not in ("white", "black"):
        effective_pc = None
    if effective_pc == move.color:
        perspective = "user"
    elif effective_pc in ("white", "black"):
        perspective = "opponent"
    else:
        perspective = "neutral"

    return {
        "move_number": move.move_number,
        "side_to_move": move.color,
        "player_color": effective_pc,
        "perspective": perspective,
        "played_move": move.san,
        "classification": move.classification,
        "eval_before": _format_eval(move.eval_before_cp, move.mate_before),
        "eval_after": _format_eval(move.eval_after_cp, move.mate_after),
        "win_prob_loss_percent": move.win_prob_loss,
        "best_move": move.best_move_san,
        "best_line_san": move.best_line_san,
        "refutation_line_san": move.refutation_line_san,
        "opening": (headers or {}).get("Opening", ""),
        "facts": {
            "phase": move.facts.get("phase"),
            "move_description": move.facts.get("move_description"),
            "summary_tags": move.facts.get("summary_tags"),
            "played_move_issues": move.facts.get("played_move_issues"),
            "positional_notes": move.facts.get("positional_notes"),
            "hanging_own_pieces": move.facts.get("hanging_own_pieces"),
            "pins_on_own": move.facts.get("pins_on_own"),
            "opp_forks_in_refutation": move.facts.get("opp_forks_in_refutation"),
            "refutation_walkthrough": move.facts.get("refutation_walkthrough"),
            "best_move_walkthrough": move.facts.get("best_move_walkthrough"),
            "best_move_reasons": move.facts.get("best_move_reasons"),
            "human_alternative": move.facts.get("human_alternative"),
        },
    }


def _compute_best_move_details(move_context: dict[str, Any] | None) -> dict[str, Any] | None:
    if not move_context:
        return None
    fen_before = move_context.get("fen_before")
    best_uci = move_context.get("best_move_uci")
    if not fen_before or not best_uci:
        return None

    try:
        board_before = chess.Board(fen_before)
        best_move = chess.Move.from_uci(best_uci)
        if best_move not in board_before.legal_moves:
            return None
    except ValueError:
        return None

    mover = board_before.turn
    best_san = board_before.san(best_move)
    moving_piece = board_before.piece_at(best_move.from_square)
    board_after = board_before.copy(stack=False)
    board_after.push(best_move)

    defended_pieces: list[str] = []
    attacked_enemy_pieces: list[str] = []
    controlled_squares: list[str] = []

    for sq in board_after.attacks(best_move.to_square):
        sq_name = chess.square_name(sq)
        controlled_squares.append(sq_name)
        occ = board_after.piece_at(sq)
        if occ is not None:
            label = f"{PIECE_NAMES[occ.piece_type]} on {sq_name}"
            if occ.color == mover:
                defended_pieces.append(label)
            else:
                attacked_enemy_pieces.append(label)

    # Also note if the move leaves behind any piece that was previously hanging vs keeps own pieces safe
    positional_benefits = compute_positional_deltas(board_before, board_after, mover)
    if moving_piece is not None and moving_piece.piece_type in (chess.KNIGHT, chess.BISHOP):
        home_rank = 0 if mover == chess.WHITE else 7
        if chess.square_rank(best_move.from_square) == home_rank and chess.square_rank(best_move.to_square) != home_rank:
            positional_benefits.insert(0, f"develops the {PIECE_NAMES[moving_piece.piece_type]} from the back rank")

    return {
        "best_move_san": best_san,
        "piece": PIECE_NAMES[moving_piece.piece_type] if moving_piece else "piece",
        "from_square": chess.square_name(best_move.from_square),
        "to_square": chess.square_name(best_move.to_square),
        "defends_own_pieces": defended_pieces,
        "attacks_enemy_pieces": attacked_enemy_pieces,
        "controls_squares": controlled_squares,
        "positional_benefits": positional_benefits,
        "gives_check": board_after.is_check(),
    }


def _build_compact_summary_move(
    move: MoveAnalysis,
    headers: dict[str, str] | None = None,
    player_color: str | None = None,
) -> dict[str, Any]:
    effective_pc = player_color or (move.facts or {}).get("player_color")
    if effective_pc not in ("white", "black"):
        effective_pc = None
    if effective_pc == move.color:
        perspective = "user"
    elif effective_pc in ("white", "black"):
        perspective = "opponent"
    else:
        perspective = "neutral"
    facts = move.facts or {}
    return {
        "move_number": move.move_number,
        "side_to_move": move.color,
        "perspective": perspective,
        "played_move": move.san,
        "classification": move.classification,
        "eval_before": _format_eval(move.eval_before_cp, move.mate_before),
        "eval_after": _format_eval(move.eval_after_cp, move.mate_after),
        "best_move": move.best_move_san,
        "best_line_san": (move.best_line_san or [])[:4],
        "refutation_line_san": (move.refutation_line_san or [])[:4],
        "facts": {
            "move_description": facts.get("move_description"),
            "summary_tags": facts.get("summary_tags"),
            "played_move_issues": facts.get("played_move_issues"),
            "best_move_reasons": facts.get("best_move_reasons"),
        },
    }


def _compact_move_context_for_qa(move_context: dict[str, Any] | None) -> dict[str, Any]:
    if not move_context:
        return {}
    facts = move_context.get("facts") if isinstance(move_context.get("facts"), dict) else {}
    trimmed_facts = {k: v for k, v in facts.items() if k != "deterministic_explanation"}
    compact: dict[str, Any] = {
        "move_number": move_context.get("move_number"),
        "color": move_context.get("color"),
        "san": move_context.get("san"),
        "classification": move_context.get("classification"),
        "eval_before_cp": move_context.get("eval_before_cp"),
        "eval_after_cp": move_context.get("eval_after_cp"),
        "mate_before": move_context.get("mate_before"),
        "mate_after": move_context.get("mate_after"),
        "best_move_san": move_context.get("best_move_san"),
        "best_line_san": (move_context.get("best_line_san") or [])[:5],
        "refutation_line_san": (move_context.get("refutation_line_san") or [])[:5],
        "alternatives": move_context.get("alternatives"),
        "facts": trimmed_facts,
    }
    return compact


async def explain_move(
    move: MoveAnalysis,
    headers: dict[str, str] | None = None,
    *,
    player_color: str | None = None,
    api_key: str | None = None,
    model: str | None = None,
    referer: str | None = None,
) -> CoachExplanation:
    det = (move.facts or {}).get("deterministic_explanation") or {
        "headline": f"{move.classification}: {move.san}",
        "why_it_hurts": f"Played {move.san} instead of {move.best_move_san}.",
        "what_it_leads_to": " ".join(move.refutation_line_san[:5]) or "Opponent improves.",
        "what_to_play_instead": f"Play {move.best_move_san}.",
        "learning_moment": "Check opponent forcing moves before committing.",
    }

    context = _build_verified_move_context(move, headers, player_color=player_color)
    user_prompt = (
        "Explain this move using ONLY the verified facts below. Return valid JSON.\n\n"
        f"VERIFIED_ENGINE_FACTS:\n{_compact_json(context)}"
    )

    content, used_model, notice = await call_openrouter(
        [
            {"role": "system", "content": COACH_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        model=model,
        api_key=api_key,
        referer=referer,
        max_tokens=1200,
    )

    if content:
        parsed = _extract_json_block(content)
        if parsed and all(
            isinstance(parsed.get(k), str) and parsed.get(k).strip()
            for k in ("headline", "why_it_hurts", "what_it_leads_to", "what_to_play_instead", "learning_moment")
        ):
            return CoachExplanation(
                headline=parsed["headline"].strip(),
                why_it_hurts=parsed["why_it_hurts"].strip(),
                what_it_leads_to=parsed["what_it_leads_to"].strip(),
                what_to_play_instead=parsed["what_to_play_instead"].strip(),
                learning_moment=parsed["learning_moment"].strip(),
                mode="llm",
                model=used_model,
                notice=notice,
            )
        notice = notice or "Model response wasn't structured JSON; showing engine-verified coaching."

    return CoachExplanation(
        headline=det["headline"],
        why_it_hurts=det["why_it_hurts"],
        what_it_leads_to=det["what_it_leads_to"],
        what_to_play_instead=det["what_to_play_instead"],
        learning_moment=det["learning_moment"],
        mode="deterministic",
        model=used_model,
        notice=notice,
    )


def build_deterministic_summary(review: GameReview) -> GameSummary:
    white = review.headers.get("White", "White")
    black = review.headers.get("Black", "Black")
    result = review.headers.get("Result", "*")
    opening = review.headers.get("Opening", "")

    crit_moves = [m for m in review.moves if m.ply in set(review.critical_plies)]
    top_mistakes = []
    for m in crit_moves[:4]:
        prefix = f"{m.move_number}." if m.color == "white" else f"{m.move_number}..."
        det = (m.facts or {}).get("deterministic_explanation") or {}
        top_mistakes.append(
            f"{prefix}{m.san} ({m.classification}) — {det.get('headline', f'better was {m.best_move_san}')}"
        )

    strengths = [
        f"White accuracy: {review.white_accuracy}% | Black accuracy: {review.black_accuracy}%.",
    ]
    best_count = sum(1 for m in review.moves if m.classification in ("Best", "Excellent"))
    strengths.append(f"{best_count} moves matched top or near-top engine choices.")

    overview = (
        f"{white} vs {black} ({result})"
        + (f" in the {opening}" if opening else "")
        + f". {len(review.critical_plies)} critical turning point(s) were flagged for review."
    )

    all_tags = [t for m in crit_moves for t in (m.facts or {}).get("summary_tags", [])]
    if any("hanging" in t for t in all_tags):
        focus = "Before every move, do a 2-second blunder check for undefended pieces."
    elif any(t in ("allows_fork", "allows_skewer", "allows_discovered_attack") for t in all_tags):
        focus = "Practice spotting opponent checks, captures, and double attacks before finalizing your move."
    else:
        focus = "Step through each flagged turning point and test alternative moves interactively on the board."

    return GameSummary(
        overview=overview,
        strengths=strengths,
        top_mistakes=top_mistakes or ["No major blunders detected — solid game overall!"],
        practice_focus=focus,
        mode="deterministic",
    )


async def summarize_game(
    review: GameReview,
    *,
    api_key: str | None = None,
    model: str | None = None,
    referer: str | None = None,
) -> GameSummary:
    det = build_deterministic_summary(review)
    crit_moves = [m for m in review.moves if m.ply in set(review.critical_plies)]
    verified_game = {
        "white": review.headers.get("White", "White"),
        "black": review.headers.get("Black", "Black"),
        "result": review.headers.get("Result", "*"),
        "opening": review.headers.get("Opening", ""),
        "player_color": review.player_color,
        "white_accuracy": review.white_accuracy,
        "black_accuracy": review.black_accuracy,
        "total_moves": len(review.moves),
        "critical_moments": [
            _build_compact_summary_move(m, review.headers, player_color=review.player_color)
            for m in crit_moves
        ],
    }

    content, used_model, notice = await call_openrouter(
        [
            {"role": "system", "content": SUMMARY_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Summarize this chess game using ONLY VERIFIED_GAME_FACTS. Return JSON.\n\nVERIFIED_GAME_FACTS:\n{_compact_json(verified_game)}",
            },
        ],
        model=model,
        api_key=api_key,
        referer=referer,
        max_tokens=1200,
    )

    if content:
        parsed = _extract_json_block(content)
        if (
            parsed
            and isinstance(parsed.get("overview"), str)
            and isinstance(parsed.get("strengths"), list)
            and isinstance(parsed.get("top_mistakes"), list)
            and isinstance(parsed.get("practice_focus"), str)
        ):
            return GameSummary(
                overview=parsed["overview"].strip(),
                strengths=[str(x).strip() for x in parsed["strengths"][:4]],
                top_mistakes=[str(x).strip() for x in parsed["top_mistakes"][:5]],
                practice_focus=parsed["practice_focus"].strip(),
                mode="llm",
                model=used_model,
                notice=notice,
            )
        notice = notice or "Model response wasn't structured JSON; showing engine-verified summary."

    det.model = used_model
    det.notice = notice
    return det


def detect_candidate_move_in_question(fen: str, question: str) -> str | None:
    board = chess.Board(fen)
    tokens = re.findall(
        r"\b(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[a-h][1-8][a-h][1-8][qrbn]?)\b",
        question,
    )
    for tok in tokens:
        clean = tok.rstrip("+#?!")
        try:
            m = board.parse_san(clean)
            return board.san(m)
        except ValueError:
            try:
                m = chess.Move.from_uci(clean.lower())
                if m in board.legal_moves:
                    return board.san(m)
            except ValueError:
                continue
    return None


async def answer_what_if(
    what_if_data: dict[str, Any],
    *,
    api_key: str | None = None,
    model: str | None = None,
    referer: str | None = None,
) -> tuple[str, str, str | None, str | None]:
    facts = what_if_data["facts"]
    det = facts["deterministic_explanation"]
    det_text = (
        f"{what_if_data['candidate_san']} ({what_if_data['classification']}): "
        f"{det['why_it_hurts']} {det['what_it_leads_to']} {det['what_to_play_instead']}"
    )

    trimmed_facts = {k: v for k, v in facts.items() if k != "deterministic_explanation"}
    compact_what_if = {
        "candidate_san": what_if_data.get("candidate_san"),
        "classification": what_if_data.get("classification"),
        "eval_before_cp": what_if_data.get("eval_before_cp"),
        "eval_after_cp": what_if_data.get("eval_after_cp"),
        "mate_before": what_if_data.get("mate_before"),
        "mate_after": what_if_data.get("mate_after"),
        "win_prob_loss": what_if_data.get("win_prob_loss"),
        "best_move_san": what_if_data.get("best_move_san"),
        "best_line_san": (what_if_data.get("best_line_san") or [])[:5],
        "refutation_line_san": (what_if_data.get("refutation_line_san") or [])[:5],
        "facts": trimmed_facts,
    }
    prompt = (
        "A student is testing an alternative 'what-if' move on the board. "
        "Explain clearly in 3-5 sentences what happens if they play it, referencing ONLY the verified facts below.\n\n"
        f"VERIFIED_WHAT_IF_ANALYSIS:\n{_compact_json(compact_what_if)}"
    )
    content, used_model, notice = await call_openrouter(
        [
            {"role": "system", "content": QA_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        model=model,
        api_key=api_key,
        referer=referer,
        max_tokens=1000,
    )
    if content:
        return content, "llm", used_model, notice
    return det_text, "deterministic", used_model, notice


async def ask_coach(
    fen: str,
    question: str,
    candidate_move: str | None = None,
    move_context: dict[str, Any] | None = None,
    history: list[dict[str, str]] | None = None,
    *,
    player_color: str | None = None,
    precomputed_what_if: dict[str, Any] | None = None,
    api_key: str | None = None,
    model: str | None = None,
    referer: str | None = None,
) -> tuple[str, dict[str, Any] | None, str, str | None, str | None]:
    what_if_data: dict[str, Any] | None = None
    if precomputed_what_if is not None and precomputed_what_if.get("legal"):
        what_if_data = precomputed_what_if

    effective_pc = player_color or ((move_context or {}).get("facts") or {}).get("player_color")
    if effective_pc not in ("white", "black"):
        effective_pc = None

    best_move_details = _compute_best_move_details(move_context)
    compact_ctx = _compact_move_context_for_qa(move_context)
    compact_wi = None
    if what_if_data is not None:
        wi_facts = what_if_data.get("facts") if isinstance(what_if_data.get("facts"), dict) else {}
        compact_wi = {
            "candidate_san": what_if_data.get("candidate_san"),
            "classification": what_if_data.get("classification"),
            "eval_before_cp": what_if_data.get("eval_before_cp"),
            "eval_after_cp": what_if_data.get("eval_after_cp"),
            "mate_before": what_if_data.get("mate_before"),
            "mate_after": what_if_data.get("mate_after"),
            "win_prob_loss": what_if_data.get("win_prob_loss"),
            "best_move_san": what_if_data.get("best_move_san"),
            "best_line_san": (what_if_data.get("best_line_san") or [])[:5],
            "refutation_line_san": (what_if_data.get("refutation_line_san") or [])[:5],
            "facts": {k: v for k, v in wi_facts.items() if k != "deterministic_explanation"},
        }
    context_payload = {
        "fen": fen,
        "player_color": effective_pc,
        "position_move_context": compact_ctx,
        "best_move_details": best_move_details,
        "verified_what_if_analysis": compact_wi,
    }
    messages: list[dict[str, str]] = [
        {"role": "system", "content": QA_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"VERIFIED_POSITION_CONTEXT:\n{_compact_json(context_payload)}",
        },
    ]

    for item in (history or [])[-4:]:
        role = item.get("role")
        text = (item.get("content") or "").strip()
        if role in ("user", "assistant") and text:
            messages.append({"role": role, "content": text})

    messages.append({"role": "user", "content": question})

    content, used_model, notice = await call_openrouter(
        messages,
        model=model,
        api_key=api_key,
        referer=referer,
        max_tokens=1000,
    )
    if content:
        return content, what_if_data, "llm", used_model, notice

    # Deterministic fallback answer
    if what_if_data:
        det = what_if_data["facts"]["deterministic_explanation"]
        fallback = (
            f"Testing {what_if_data['candidate_san']} ({what_if_data['classification']}): "
            f"{det['why_it_hurts']} {det['what_it_leads_to']} {det['what_to_play_instead']}"
        )
    elif best_move_details and (
        not (move_context and move_context.get("facts"))
        or any(
            w in question.lower()
            for w in (best_move_details["piece"], best_move_details["best_move_san"].lower(), "instead", "best")
        )
    ):
        parts = [
            f"Top Stockfish move is {best_move_details['best_move_san']}, moving the {best_move_details['piece']} from {best_move_details['from_square']} to {best_move_details['to_square']}."
            if not (move_context and move_context.get("facts"))
            else f"{best_move_details['best_move_san']} moves the {best_move_details['piece']} from {best_move_details['from_square']} to {best_move_details['to_square']}."
        ]
        if best_move_details["gives_check"]:
            parts.append("It delivers check.")
        if best_move_details["defends_own_pieces"]:
            parts.append(f"It reinforces {', '.join(best_move_details['defends_own_pieces'][:3])}.")
        if best_move_details["attacks_enemy_pieces"]:
            parts.append(f"It puts pressure on {', '.join(best_move_details['attacks_enemy_pieces'][:3])}.")
        if best_move_details["positional_benefits"]:
            parts.append(f"Positionally, it {', '.join(best_move_details['positional_benefits'][:2])}.")
        best_line = (move_context or {}).get("best_line_san") or []
        if not (move_context and move_context.get("facts")) and len(best_line) > 1:
            parts.append(f"Main continuation: {' '.join(best_line[:5])}.")
        fallback = " ".join(parts)
    elif move_context and move_context.get("facts"):
        det = (move_context["facts"] or {}).get("deterministic_explanation") or {}
        fallback = (
            f"{det.get('why_it_hurts', '')} {det.get('what_it_leads_to', '')} "
            f"{det.get('what_to_play_instead', '')}"
        ).strip() or "Check the Stockfish refutation and best line shown on the board."
    else:
        fallback = "Tip: Ask about a specific move like 'What if I played Nf3?' and Stockfish will test it directly on the board."

    return fallback, what_if_data, "deterministic", used_model, notice
