from __future__ import annotations

import chess

from backend.engine import (
    _is_piece_sacrifice,
    apply_move_only,
    build_review_from_evals,
    build_what_if_from_evals,
    classify_move,
    extract_pgn_positions,
    format_position_eval,
    move_accuracy,
    win_prob_white,
)

SAMPLE_BLUNDER_PGN = """[Event "Test Blunder Game"]
[Site "Local"]
[Date "2026.12.11"]
[White "PlayerOne"]
[Black "PlayerTwo"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 6. Bg5 h6 7. Bh4 g5 8. Bg3 h5 9. Nxg5 h4 10. Nxf7 Qe7 11. Nxh8 hxg3 12. hxg3 0-1"""


def test_pure_python_game_review_and_what_if():
    parsed = extract_pgn_positions(SAMPLE_BLUNDER_PGN, player_username="PlayerOne", depth=12)
    fens = parsed["fens"]
    assert len(fens) == 24
    assert parsed["resolved_color"] == "white"

    pass1_evals = []
    for idx, fen in enumerate(fens):
        b = chess.Board(fen)
        if b.is_game_over():
            pass1_evals.append({"cp": 0, "mate": None, "pv": []})
        else:
            mv = next(iter(b.legal_moves)).uci()
            cp = -300 if idx >= 17 else 25
            pass1_evals.append({"cp": cp, "mate": None, "pv": [mv]})

    review = build_review_from_evals(
        SAMPLE_BLUNDER_PGN,
        pass1_evals=pass1_evals,
        player_username="PlayerOne",
        depth=12,
    )
    assert len(review.moves) == 23
    assert review.player_color == "white"
    assert 0.0 <= review.white_accuracy <= 100.0
    assert 0.0 <= review.black_accuracy <= 100.0

    # Test What-If evaluation from starting position
    what_if = build_what_if_from_evals(
        chess.STARTING_FEN,
        "d4",
        multi_before=[{"cp": 25, "mate": None, "pv": ["d2d4", "d7d5"]}],
        post_after={"cp": 25, "mate": None, "pv": ["d7d5", "c2c4"]},
    )
    assert what_if["legal"] is True
    assert what_if["candidate_san"] == "d4"
    assert what_if["candidate_uci"] == "d2d4"
    assert "facts" in what_if

    bad = build_what_if_from_evals(
        chess.STARTING_FEN,
        "e5",
        multi_before=[{"cp": 25, "mate": None, "pv": ["e2e4"]}],
        post_after={"cp": 0, "mate": None, "pv": []},
    )
    assert bad["legal"] is False


def test_win_prob_and_accuracy_math():
    assert abs(win_prob_white(0, None) - 50.0) < 0.01
    assert win_prob_white(None, 3) == 100.0
    assert win_prob_white(None, -2) == 0.0
    assert move_accuracy(0.0) == 100.0
    assert move_accuracy(25.0) < 40.0


def test_format_position_eval_and_apply_move_only():
    ev = format_position_eval(
        chess.STARTING_FEN,
        [
            {"cp": 30, "mate": None, "pv": ["e2e4", "e7e5"]},
            {"cp": 25, "mate": None, "pv": ["d2d4", "d7d5"]},
            {"cp": 20, "mate": None, "pv": ["g1f3", "g8f6"]},
        ],
    )
    assert ev["is_game_over"] is False
    assert len(ev["lines"]) == 3
    assert ev["lines"][0]["move_san"] == "e4"
    assert 40.0 <= ev["win_prob_white"] <= 65.0

    sb = apply_move_only(chess.STARTING_FEN, "e4")
    assert sb["legal"] is True
    assert sb["move_san"] == "e4"
    assert sb["move_uci"] == "e2e4"
    assert sb["is_game_over"] is False

    bad = apply_move_only(chess.STARTING_FEN, "e5")
    assert bad["legal"] is False


def test_brilliant_and_great_classification_logic():
    cls_bril = classify_move(
        played_uci="d1b8",
        best_uci="d1b8",
        win_loss=0.0,
        mover_wp_before=85.0,
        mover_wp_after=85.0,
        had_mate_before=True,
        has_mate_after=True,
        ply=31,
        eval_before_cp=800,
        is_sacrifice=True,
        second_best_wp_gap=20.0,
    )
    assert cls_bril == "Brilliant"

    cls_great = classify_move(
        played_uci="e4e5",
        best_uci="e4e5",
        win_loss=0.0,
        mover_wp_before=65.0,
        mover_wp_after=65.0,
        had_mate_before=False,
        has_mate_after=False,
        ply=14,
        eval_before_cp=80,
        is_sacrifice=False,
        second_best_wp_gap=18.5,
    )
    assert cls_great == "Great"

    opera_qb8 = chess.Board("4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16")
    mv = chess.Move.from_uci("b3b8")
    b_after = opera_qb8.copy()
    b_after.push(mv)
    assert _is_piece_sacrifice(opera_qb8, b_after, mv) is True


def test_phase_stats_and_rating_estimates_populated():
    opera_pgn = """[Event "Paris Opera"]
[White "Paul Morphy"]
[Black "Duke Karl"]
[WhiteElo "2600"]
[BlackElo "1950"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0"""
    parsed = extract_pgn_positions(opera_pgn, player_username="Paul Morphy", depth=12)
    pass1_evals = []
    for fen in parsed["fens"]:
        b = chess.Board(fen)
        if b.is_game_over():
            pass1_evals.append({"cp": 0, "mate": None, "pv": []})
        else:
            mv = next(iter(b.legal_moves)).uci()
            pass1_evals.append({"cp": 50, "mate": None, "pv": [mv]})

    review = build_review_from_evals(
        opera_pgn,
        pass1_evals=pass1_evals,
        player_username="Paul Morphy",
        depth=12,
    )
    assert review.white_rating_est is not None and 200 <= review.white_rating_est <= 2800
    assert review.black_rating_est is not None and 200 <= review.black_rating_est <= 2800
    assert "white" in review.phase_stats and "black" in review.phase_stats
    for phase in ("opening", "middlegame", "endgame"):
        assert phase in review.phase_stats["white"]
        assert phase in review.phase_stats["black"]
