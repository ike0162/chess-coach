from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


Classification = Literal[
    "Brilliant",
    "Great",
    "Book",
    "Best",
    "Excellent",
    "Good",
    "Inaccuracy",
    "Mistake",
    "Blunder",
    "Missed Win",
]


class GameListItem(BaseModel):
    id: str
    source: Literal["chesscom", "lichess", "pgn"]
    url: str = ""
    white: str = "White"
    black: str = "Black"
    white_elo: int | None = None
    black_elo: int | None = None
    result: str = "*"
    time_control: str = ""
    date: str = ""
    opening: str = ""
    pgn: str


class EngineLine(BaseModel):
    rank: int
    move_san: str
    move_uci: str
    eval_cp: int | None = None
    mate: int | None = None
    line_san: list[str] = Field(default_factory=list)
    line_uci: list[str] = Field(default_factory=list)


class MoveAnalysis(BaseModel):
    ply: int
    move_number: int
    color: Literal["white", "black"]
    san: str
    uci: str
    fen_before: str
    fen_after: str
    eval_before_cp: int | None = None
    eval_after_cp: int | None = None
    mate_before: int | None = None
    mate_after: int | None = None
    win_prob_before: float
    win_prob_after: float
    win_prob_loss: float
    accuracy: float
    classification: Classification
    best_move_san: str
    best_move_uci: str
    best_line_san: list[str] = Field(default_factory=list)
    best_line_uci: list[str] = Field(default_factory=list)
    refutation_line_san: list[str] = Field(default_factory=list)
    refutation_line_uci: list[str] = Field(default_factory=list)
    alternatives: list[EngineLine] = Field(default_factory=list)
    is_critical: bool = False
    facts: dict[str, Any] = Field(default_factory=dict)


class GameReview(BaseModel):
    game_id: str
    game_hash: str
    headers: dict[str, str] = Field(default_factory=dict)
    player_color: Literal["white", "black"] | None = None
    white_accuracy: float
    black_accuracy: float
    white_rating_est: int | None = None
    black_rating_est: int | None = None
    phase_stats: dict[str, Any] = Field(default_factory=dict)
    critical_plies: list[int] = Field(default_factory=list)
    moves: list[MoveAnalysis] = Field(default_factory=list)
    summary: dict[str, Any] | None = None


class ExplainRequest(BaseModel):
    game_hash: str
    ply: int
    pgn: str | None = None
    move: MoveAnalysis | None = None
    headers: dict[str, str] = Field(default_factory=dict)
    player_color: Literal["white", "black"] | None = None
    force_refresh: bool = False


class CoachExplanation(BaseModel):
    headline: str
    why_it_hurts: str
    what_it_leads_to: str
    what_to_play_instead: str
    learning_moment: str
    mode: Literal["llm", "deterministic"]
    model: str | None = None
    notice: str | None = None


class ExplainResponse(BaseModel):
    ply: int
    explanation: CoachExplanation
    facts: dict[str, Any] = Field(default_factory=dict)


class RawEvalLine(BaseModel):
    cp: int | None = None
    mate: int | None = None
    pv: list[str] = Field(default_factory=list)


class PgnPositionsRequest(BaseModel):
    pgn: str
    player_username: str | None = None
    player_color: Literal["white", "black"] | None = None
    depth: int | None = None


class PlanPass2Request(BaseModel):
    pgn: str
    depth: int | None = None
    pass1_evals: list[RawEvalLine]
    max_pass2: int = 8
    max_sharp: int = 4
    fast_mode: bool = True


class BuildReviewRequest(BaseModel):
    pgn: str
    player_username: str | None = None
    player_color: Literal["white", "black"] | None = None
    depth: int | None = None
    bypass_cache: bool = False
    include_pass2_plan: bool = False
    max_pass2: int = 8
    max_sharp: int = 4
    fast_mode: bool = True
    pass1_evals: list[RawEvalLine]
    pass2_before: dict[str, list[RawEvalLine]] = Field(default_factory=dict)
    pass2_after: dict[str, RawEvalLine] = Field(default_factory=dict)
    sharp_before: dict[str, list[RawEvalLine]] = Field(default_factory=dict)


class DetectMoveRequest(BaseModel):
    fen: str
    question: str


class PrecomputedWhatIfPayload(BaseModel):
    candidate_move: str
    before: list[RawEvalLine]
    after: RawEvalLine


class SummaryRequest(BaseModel):
    game_hash: str
    force_refresh: bool = False
    review: GameReview | None = None


class GameSummary(BaseModel):
    overview: str
    strengths: list[str] = Field(default_factory=list)
    top_mistakes: list[str] = Field(default_factory=list)
    practice_focus: str
    mode: Literal["llm", "deterministic"]
    model: str | None = None
    notice: str | None = None


class AskRequest(BaseModel):
    game_hash: str | None = None
    ply: int | None = None
    fen: str
    question: str
    candidate_move: str | None = None
    player_color: Literal["white", "black"] | None = None
    move_context: dict[str, Any] = Field(default_factory=dict)
    history: list[dict[str, str]] = Field(default_factory=list)
    what_if_precomputed: PrecomputedWhatIfPayload | None = None


class AskResponse(BaseModel):
    answer: str
    what_if: dict[str, Any] | None = None
    mode: Literal["llm", "deterministic"]
    model: str | None = None
    notice: str | None = None


class WhatIfRequest(BaseModel):
    fen: str
    candidate_move: str
    actual_move_uci: str | None = None
    game_hash: str | None = None
    ply: int | None = None
    precomputed_before: list[RawEvalLine] | None = None
    precomputed_after: RawEvalLine | None = None


class WhatIfResponse(BaseModel):
    legal: bool
    error: str | None = None
    candidate_san: str | None = None
    candidate_uci: str | None = None
    fen_after: str | None = None
    eval_before_cp: int | None = None
    eval_after_cp: int | None = None
    mate_before: int | None = None
    mate_after: int | None = None
    win_prob_loss: float | None = None
    classification: str | None = None
    best_move_san: str | None = None
    best_move_uci: str | None = None
    refutation_line_san: list[str] = Field(default_factory=list)
    refutation_line_uci: list[str] = Field(default_factory=list)
    best_line_san: list[str] = Field(default_factory=list)
    facts: dict[str, Any] = Field(default_factory=dict)
    explanation: str | None = None
    mode: Literal["llm", "deterministic"] = "deterministic"
    model: str | None = None
    notice: str | None = None


class SettingsUpdate(BaseModel):
    openrouter_api_key: str | None = None
    openrouter_model: str | None = None
    stockfish_depth: int | None = None


class PositionEvalRequest(BaseModel):
    fen: str
    depth: int = 14
    multipv: int = 3
    precomputed_lines: list[RawEvalLine] | None = None


class SandboxMoveRequest(BaseModel):
    fen: str
    move: str
    bot_reply: bool = False
    bot_elo: int | None = 1000
    skip_eval: bool = False
    precomputed_eval_after: list[RawEvalLine] | None = None
