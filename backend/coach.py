from __future__ import annotations

import json
import re
from typing import Any

import chess
import httpx

from backend.config import settings
from backend.engine import analyzer
from backend.models import CoachExplanation, GameReview, GameSummary, MoveAnalysis

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

COACH_SYSTEM_PROMPT = """You are a clear, supportive, practical chess coach teaching a club-level player.
CRITICAL GROUNDING RULES:
1. You MUST ONLY state chess facts, tactics, piece locations, captures, and variations that are explicitly supported by VERIFIED_ENGINE_FACTS.
2. NEVER invent moves, squares, pieces, pins, forks, or continuations that do not appear in VERIFIED_ENGINE_FACTS.
3. Explain in simple, conversational English. Avoid cryptic engine jargon unless paired with plain words.
4. Always return valid JSON with exact keys:
   - "headline": 5 to 10 word plain-English summary
   - "why_it_hurts": 1 to 3 clear sentences explaining why the played move is weak or strong
   - "what_it_leads_to": concrete walkthrough of the opponent's refutation (or continuation) and what it wins/achieves
   - "what_to_play_instead": the recommended engine move, its continuation, and why it solves the problem
   - "learning_moment": 1 crisp, memorable rule of thumb the student can use in future games
"""

SUMMARY_SYSTEM_PROMPT = """You are a practical chess coach summarizing a completed game.
CRITICAL GROUNDING RULES:
1. Base every claim strictly on VERIFIED_GAME_FACTS. Do not invent moves or events.
2. Return valid JSON with exact keys:
   - "overview": 2-3 sentence summary of how the game unfolded
   - "strengths": list of 2-3 short bullet strings
   - "top_mistakes": list of 2-4 short bullet strings referencing exact move numbers and SANs from VERIFIED_GAME_FACTS
   - "practice_focus": 1-2 sentences on the single highest-value habit to train next
"""

QA_SYSTEM_PROMPT = """You are a practical chess coach answering a student's follow-up question about a specific board position.
CRITICAL GROUNDING RULES:
1. Rely ONLY on VERIFIED_POSITION_CONTEXT and (if present) VERIFIED_WHAT_IF_ANALYSIS.
2. NEVER hallucinate tactical lines or claim a move works/fails unless supported by the verified engine output given to you.
3. Keep your answer direct, friendly, and concrete (3-6 sentences max).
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


async def call_openrouter(
    messages: list[dict[str, str]],
    model: str | None = None,
    temperature: float = 0.25,
    max_tokens: int = 700,
) -> tuple[str | None, str | None, str | None]:
    """Returns (content, used_model, error_notice)."""
    api_key = settings.openrouter_api_key
    if not api_key:
        return None, None, "Add an OpenRouter API key in Settings to enable Meta Muse Ember 1.1 coaching."

    used_model = model or settings.openrouter_model
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:8000",
        "X-Title": "Chess Coach Local",
    }
    payload = {
        "model": used_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(OPENROUTER_URL, headers=headers, json=payload)
        if resp.status_code == 429:
            return (
                None,
                used_model,
                f"OpenRouter rate-limited '{used_model}' (429). Showing engine-verified explanation — try switching to 'meta/muse-ember-1.1' in Settings.",
            )
        if resp.status_code == 401:
            return (
                None,
                used_model,
                "OpenRouter rejected the API key (401). Check your key in Settings. Showing engine-verified explanation.",
            )
        if resp.status_code >= 400:
            return (
                None,
                used_model,
                f"OpenRouter returned HTTP {resp.status_code}. Showing engine-verified explanation.",
            )

        data = resp.json()
        choices = data.get("choices") or []
        if not choices:
            return None, used_model, "OpenRouter returned an empty response. Showing engine-verified explanation."
        content = (choices[0].get("message") or {}).get("content") or ""
        return content.strip(), used_model, None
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


def _build_verified_move_context(move: MoveAnalysis, headers: dict[str, str] | None = None) -> dict[str, Any]:
    return {
        "move_number": move.move_number,
        "side_to_move": move.color,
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
            "refutation_walkthrough": move.facts.get("refutation_walkthrough"),
            "best_move_walkthrough": move.facts.get("best_move_walkthrough"),
            "best_move_reasons": move.facts.get("best_move_reasons"),
            "human_alternative": move.facts.get("human_alternative"),
        },
    }


async def explain_move(
    move: MoveAnalysis, headers: dict[str, str] | None = None
) -> CoachExplanation:
    det = (move.facts or {}).get("deterministic_explanation") or {
        "headline": f"{move.classification}: {move.san}",
        "why_it_hurts": f"Played {move.san} instead of {move.best_move_san}.",
        "what_it_leads_to": " ".join(move.refutation_line_san[:5]) or "Opponent improves.",
        "what_to_play_instead": f"Play {move.best_move_san}.",
        "learning_moment": "Check opponent forcing moves before committing.",
    }

    context = _build_verified_move_context(move, headers)
    user_prompt = (
        "Explain this move using ONLY the verified facts below. Return valid JSON.\n\n"
        f"VERIFIED_ENGINE_FACTS:\n{json.dumps(context, indent=2)}"
    )

    content, used_model, notice = await call_openrouter(
        [
            {"role": "system", "content": COACH_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ]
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
        # If LLM responded with plain prose instead of JSON, keep deterministic structure or surface notice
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


async def summarize_game(review: GameReview) -> GameSummary:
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
        "critical_moments": [_build_verified_move_context(m, review.headers) for m in crit_moves],
    }

    content, used_model, notice = await call_openrouter(
        [
            {"role": "system", "content": SUMMARY_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Summarize this chess game using ONLY VERIFIED_GAME_FACTS. Return JSON.\n\nVERIFIED_GAME_FACTS:\n{json.dumps(verified_game, indent=2)}",
            },
        ],
        max_tokens=750,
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
    # Match SAN-like tokens or UCI squares in the student's question
    tokens = re.findall(r"\b(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[a-h][1-8][a-h][1-8][qrbn]?)\b", question)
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


async def answer_what_if(what_if_data: dict[str, Any]) -> tuple[str, str, str | None, str | None]:
    facts = what_if_data["facts"]
    det = facts["deterministic_explanation"]
    det_text = (
        f"{what_if_data['candidate_san']} ({what_if_data['classification']}): "
        f"{det['why_it_hurts']} {det['what_it_leads_to']} {det['what_to_play_instead']}"
    )

    prompt = (
        "A student is testing an alternative 'what-if' move on the board. "
        "Explain clearly in 3-5 sentences what happens if they play it, referencing ONLY the verified facts below.\n\n"
        f"VERIFIED_WHAT_IF_ANALYSIS:\n{json.dumps(what_if_data, indent=2)}"
    )
    content, used_model, notice = await call_openrouter(
        [
            {"role": "system", "content": QA_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        max_tokens=450,
    )
    if content:
        return content, "llm", used_model, notice
    return det_text, "deterministic", used_model, notice


async def ask_coach(
    fen: str,
    question: str,
    candidate_move: str | None = None,
    move_context: dict[str, Any] | None = None,
) -> tuple[str, dict[str, Any] | None, str, str | None, str | None]:
    detected_move = candidate_move or detect_candidate_move_in_question(fen, question)
    what_if_data: dict[str, Any] | None = None

    if detected_move:
        res = analyzer.evaluate_what_if(fen, detected_move)
        if res.get("legal"):
            what_if_data = res

    context_payload = {
        "fen": fen,
        "position_move_context": move_context or {},
        "verified_what_if_analysis": what_if_data,
    }
    prompt = (
        f"Student question: {question}\n\n"
        f"VERIFIED_POSITION_CONTEXT:\n{json.dumps(context_payload, indent=2)}"
    )

    content, used_model, notice = await call_openrouter(
        [
            {"role": "system", "content": QA_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        max_tokens=500,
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
    elif move_context and move_context.get("facts"):
        det = (move_context["facts"] or {}).get("deterministic_explanation") or {}
        fallback = (
            f"{det.get('why_it_hurts', '')} {det.get('what_it_leads_to', '')} "
            f"{det.get('what_to_play_instead', '')}"
        ).strip() or "Check the Stockfish refutation and best line shown on the board."
    else:
        fallback = "Tip: Ask about a specific move like 'What if I played Nf3?' and Stockfish will test it directly on the board."

    return fallback, what_if_data, "deterministic", used_model, notice
