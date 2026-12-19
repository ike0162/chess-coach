from __future__ import annotations

import asyncio
import json
import chess
import httpx

from backend.coach import ask_coach, detect_candidate_move_in_question, explain_move
from backend.config import settings
from backend.engine import build_what_if_from_evals
from backend.models import MoveAnalysis


def _sample_move() -> MoveAnalysis:
    return MoveAnalysis(
        ply=7,
        move_number=4,
        color="white",
        san="Ng5",
        uci="f3g5",
        fen_before="r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
        fen_after="r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4",
        eval_before_cp=25,
        eval_after_cp=-80,
        win_prob_before=52.0,
        win_prob_after=40.0,
        win_prob_loss=12.0,
        accuracy=62.0,
        classification="Mistake",
        best_move_san="d3",
        best_move_uci="d2d3",
        best_line_san=["d3", "Bc5"],
        best_line_uci=["d2d3", "f8c5"],
        refutation_line_san=["d5", "exd5", "Na5"],
        refutation_line_uci=["d7d5", "e4d5", "c6a5"],
        is_critical=True,
        facts={
            "phase": "opening",
            "move_description": "White plays Ng5",
            "summary_tags": ["premature_attack"],
            "played_move_issues": ["allows Black to strike in the center with d5"],
            "deterministic_explanation": {
                "headline": "Premature knight jump allows d5 counterstrike",
                "why_it_hurts": "White plays Ng5 before finishing development.",
                "what_it_leads_to": "Black hits back with d5, opening the center.",
                "what_to_play_instead": "Play d3 to support e4 and develop naturally.",
                "learning_moment": "Develop your pieces and secure the center before attacking.",
            },
        },
    )


def test_explain_move_without_api_key_falls_back_cleanly(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    exp = asyncio.run(explain_move(_sample_move()))
    assert exp.mode == "deterministic"
    assert "d3" in exp.what_to_play_instead
    assert exp.notice is not None


def test_explain_move_calls_openrouter_and_parses_json(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "openrouter_model", "meta/muse-ember-1.1:free")

    captured = {}

    class FakeResponse:
        status_code = 200

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "headline": "Ng5 attacks too early before developing",
                                    "why_it_hurts": "Jumping with Ng5 leaves the center unsupported.",
                                    "what_it_leads_to": "Black plays d5 and gains strong central counterplay.",
                                    "what_to_play_instead": "Play d3 to solidify e4 and open the c1 bishop.",
                                    "learning_moment": "Finish development before launching a flank attack.",
                                }
                            )
                        }
                    }
                ]
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["model"] = json["model"]
            captured["auth"] = headers["Authorization"]
            captured["reasoning"] = json.get("reasoning")
            captured["max_tokens"] = json.get("max_tokens")
            return FakeResponse()

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)

    exp = asyncio.run(explain_move(_sample_move(), api_key="sk-or-test-key"))
    assert exp.mode == "llm"
    assert exp.model == "meta/muse-ember-1.1:free"
    assert captured["model"] == "meta/muse-ember-1.1:free"
    assert captured["auth"] == "Bearer sk-or-test-key"
    assert captured["reasoning"] == {"effort": "minimal", "exclude": True}
    assert 1000 <= captured["max_tokens"] <= 1500
    assert "d5" in exp.what_it_leads_to


def test_explain_move_handles_429_rate_limit(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "openrouter_model", "meta/muse-ember-1.1:free")

    class Fake429:
        status_code = 429

        def json(self):
            return {}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            return Fake429()

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    exp = asyncio.run(explain_move(_sample_move(), api_key="sk-or-test-key"))
    assert exp.mode == "deterministic"
    assert "429" in (exp.notice or "")


def test_ask_coach_runs_what_if_for_mentioned_move(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    detected = detect_candidate_move_in_question(chess.STARTING_FEN, "What if I played d4 here?")
    assert detected == "d4"
    pre_wi = build_what_if_from_evals(
        chess.STARTING_FEN,
        detected,
        multi_before=[{"cp": 25, "mate": None, "pv": ["d2d4", "d7d5"]}],
        post_after={"cp": 25, "mate": None, "pv": ["d7d5"]},
    )
    ans, what_if, mode, _, _ = asyncio.run(
        ask_coach(
            fen=chess.STARTING_FEN,
            question="What if I played d4 here?",
            precomputed_what_if=pre_wi,
        )
    )
    assert mode == "deterministic"
    assert what_if is not None
    assert what_if["candidate_san"] == "d4"
    assert "d4" in ans


def test_explain_move_empty_content_with_length_sets_notice(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "openrouter_model", "meta/muse-ember-1.1:free")

    class FakeLengthEmpty:
        status_code = 200

        def json(self):
            return {
                "choices": [
                    {
                        "finish_reason": "length",
                        "message": {"role": "assistant", "content": None},
                    }
                ]
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            return FakeLengthEmpty()

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    exp = asyncio.run(explain_move(_sample_move(), api_key="sk-or-test-key"))
    assert exp.mode == "deterministic"
    assert "length" in (exp.notice or "")


def test_ask_coach_deterministic_best_move_details(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    # Position where White plays Bc1-e3 (c1e3)
    fen_before = "r2qkbnr/pbpp1ppp/1pn5/4p3/2BPP3/2N2N2/PPP2PPP/R1BQK2R w KQkq - 0 6"
    ans, what_if, mode, _, _ = asyncio.run(
        ask_coach(
            fen=fen_before,
            question="what does moving the bishop do here",
            move_context={
                "fen_before": fen_before,
                "best_move_uci": "c1e3",
                "best_move_san": "Be3",
            },
        )
    )
    assert mode == "deterministic"
    assert what_if is None
    assert "Be3" in ans
    assert "bishop" in ans.lower()
    assert "d4" in ans or "c1" in ans


def test_prompts_enforce_beginner_friendly_language_and_spacing():
    from backend.coach import COACH_SYSTEM_PROMPT, QA_SYSTEM_PROMPT

    assert "you" in COACH_SYSTEM_PROMPT.lower()
    assert "centipawns" in COACH_SYSTEM_PROMPT.lower()
    assert "5. Qh5+" in COACH_SYSTEM_PROMPT
    assert "5. Qh5+" in QA_SYSTEM_PROMPT
    assert "VERIFIED_POSITION_CONTEXT" in QA_SYSTEM_PROMPT


def test_explain_move_404_on_free_model_retries_openrouter_free(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "openrouter_model", "google/some-retired-model:free")

    requested_models = []

    class FakeResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body

        def json(self):
            return self._body

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            requested_models.append(json["model"])
            if len(requested_models) == 1:
                return FakeResp(404, {"error": {"message": "No endpoints found for model"}})
            return FakeResp(
                200,
                {
                    "choices": [
                        {
                            "message": {
                                "content": (
                                    '{"headline": "Ng5 allows d5", '
                                    '"why_it_hurts": "Ng5 moves twice before developing.", '
                                    '"what_it_leads_to": "Black strikes with 4... d5.", '
                                    '"what_to_play_instead": "Play 4. d3 instead.", '
                                    '"learning_moment": "Develop before attacking."}'
                                )
                            }
                        }
                    ]
                },
            )

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    exp = asyncio.run(explain_move(_sample_move(), api_key="sk-or-test-key"))
    assert requested_models == ["google/some-retired-model:free", "openrouter/free"]
    assert exp.mode == "llm"
    assert exp.model == "openrouter/free"


def test_explain_move_404_surfaces_data_policy_detail(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "openrouter_model", "openrouter/free")

    class Fake404:
        status_code = 404

        def json(self):
            return {"error": {"message": "No endpoints found matching your data policy (Free model publication)"}}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            return Fake404()

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    exp = asyncio.run(explain_move(_sample_move(), api_key="sk-or-test-key"))
    assert exp.mode == "deterministic"
    assert "data policy" in (exp.notice or "").lower()
    assert "openrouter.ai/settings/privacy" in (exp.notice or "")


def test_explain_and_ask_include_player_color_and_opponent_perspective(monkeypatch):
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "openrouter_model", "openrouter/free")

    sent_payloads = []

    class FakeResp:
        status_code = 200

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "headline": "Black blunders g4",
                                    "why_it_hurts": "Black leaves their g4 pawn exposed.",
                                    "what_it_leads_to": "You can capture with fxg4.",
                                    "what_to_play_instead": "Black needed d5.",
                                    "learning_moment": "Look for hanging enemy pawns.",
                                }
                            )
                        }
                    }
                ]
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            sent_payloads.append(json)
            return FakeResp()

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)

    black_move = _sample_move().model_copy(update={"color": "black", "san": "g4"})
    exp = asyncio.run(
        explain_move(black_move, player_color="white", api_key="sk-or-test-key")
    )
    assert exp.mode == "llm"
    user_prompt = sent_payloads[0]["messages"][1]["content"]
    assert '"player_color":"white"' in user_prompt
    assert '"perspective":"opponent"' in user_prompt

    asyncio.run(
        ask_coach(
            fen=black_move.fen_after,
            question="Why was g4 bad?",
            move_context=black_move.model_dump(),
            player_color="white",
            api_key="sk-or-test-key",
        )
    )
    ask_ctx_prompt = sent_payloads[1]["messages"][1]["content"]
    assert '"player_color":"white"' in ask_ctx_prompt


def test_call_openrouter_400_retries_minimal_then_no_reasoning(monkeypatch):
    from backend.coach import call_openrouter

    monkeypatch.setattr(settings, "openrouter_api_key", "")
    attempts = []

    class FakeResp:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body

        def json(self):
            return self._body

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            attempts.append(json.get("reasoning"))
            if len(attempts) < 3:
                return FakeResp(400, {"error": {"message": "unsupported reasoning parameter"}})
            return FakeResp(200, {"choices": [{"message": {"content": "ok"}}]})

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    content, model, notice = asyncio.run(
        call_openrouter(
            [{"role": "user", "content": "hi"}],
            model="meta/muse-ember-1.1",
            api_key="sk-or-test-key",
        )
    )
    assert content == "ok"
    assert model == "meta/muse-ember-1.1"
    assert notice is None
    assert attempts == [{"effort": "minimal", "exclude": True}, {"effort": "minimal"}, None]


def test_compact_prompts_prune_empty_fields_and_walkthroughs(monkeypatch):
    from backend.coach import summarize_game
    from backend.models import GameReview

    monkeypatch.setattr(settings, "openrouter_api_key", "")
    sent_payloads = []

    class FakeResp:
        status_code = 200

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "overview": "Sharp game decided in the middlegame.",
                                    "strengths": ["Active pieces"],
                                    "top_mistakes": ["4. Ng5 allowed d5"],
                                    "practice_focus": "Develop before attacking.",
                                }
                            )
                        }
                    }
                ]
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            sent_payloads.append(json)
            return FakeResp()

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)

    mv = _sample_move().model_copy(
        update={
            "facts": {
                "phase": "opening",
                "move_description": "White plays Ng5",
                "summary_tags": ["premature_attack"],
                "played_move_issues": ["allows d5"],
                "positional_notes": [],
                "hanging_own_pieces": [],
                "pins_on_own": [],
                "opp_forks_in_refutation": [],
                "refutation_walkthrough": {"steps": ["very verbose refutation walkthrough step 1"]},
                "best_move_walkthrough": {"steps": ["very verbose best walkthrough step 1"]},
                "human_alternative": None,
                "deterministic_explanation": {
                    "headline": "dup",
                    "why_it_hurts": "dup",
                    "what_it_leads_to": "dup",
                    "what_to_play_instead": "dup",
                    "learning_moment": "dup",
                },
            }
        }
    )

    exp = asyncio.run(explain_move(mv, api_key="sk-or-test-key", model="meta/muse-ember-1.1"))
    explain_prompt = sent_payloads[0]["messages"][1]["content"]
    assert "Ng5" in explain_prompt
    assert exp.mode == "deterministic"
    assert "\n  " not in explain_prompt
    assert "positional_notes" not in explain_prompt
    assert "human_alternative" not in explain_prompt

    review = GameReview(
        game_id="test123",
        game_hash="test123",
        headers={"White": "Alice", "Black": "Bob", "Result": "1-0"},
        player_color="white",
        white_accuracy=80.0,
        black_accuracy=75.0,
        critical_plies=[mv.ply],
        moves=[mv],
    )
    summary = asyncio.run(summarize_game(review, api_key="sk-or-test-key", model="meta/muse-ember-1.1"))
    assert summary.mode == "llm"
    assert sent_payloads[1]["reasoning"] == {"effort": "minimal", "exclude": True}
    assert sent_payloads[1]["max_tokens"] == 1200
    summary_prompt = sent_payloads[1]["messages"][1]["content"]
    assert "\n  " not in summary_prompt
    assert "refutation_walkthrough" not in summary_prompt
    assert "best_move_walkthrough" not in summary_prompt
    assert "deterministic_explanation" not in summary_prompt

    asyncio.run(
        ask_coach(
            fen=mv.fen_after,
            question="Why was Ng5 weak?",
            move_context=mv.model_dump(),
            player_color="white",
            history=[
                {"role": "user", "content": "turn1"},
                {"role": "assistant", "content": "resp1"},
                {"role": "user", "content": "turn2"},
                {"role": "assistant", "content": "resp2"},
                {"role": "user", "content": "turn3"},
                {"role": "assistant", "content": "resp3"},
            ],
            api_key="sk-or-test-key",
            model="meta/muse-ember-1.1",
        )
    )
    ask_payload = sent_payloads[2]
    assert ask_payload["max_tokens"] == 1200
    ask_ctx_prompt = ask_payload["messages"][1]["content"]
    assert "\n  " not in ask_ctx_prompt
    assert "deterministic_explanation" not in ask_ctx_prompt
    assert "fen_before" not in ask_ctx_prompt
    # System + context + last 4 history turns + current question = 7 messages
    assert len(ask_payload["messages"]) == 7
