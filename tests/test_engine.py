from __future__ import annotations

import chess
import pytest

from backend.config import settings
from backend.engine import StockfishAnalyzer, _is_piece_sacrifice, classify_move, move_accuracy, win_prob_white

SAMPLE_BLUNDER_PGN = """[Event "Test Blunder Game"]
[Site "Local"]
[Date "2026.12.11"]
[White "PlayerOne"]
[Black "PlayerTwo"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 6. Bg5 h6 7. Bh4 g5 8. Bg3 h5 9. Nxg5 h4 10. Nxf7 Qe7 11. Nxh8 hxg3 12. hxg3 0-1"""


@pytest.mark.skipif(not settings.stockfish_path, reason="Stockfish binary not installed")
def test_real_stockfish_game_analysis_and_what_if():
    analyzer = StockfishAnalyzer()
    try:
        review = analyzer.analyze_game(SAMPLE_BLUNDER_PGN, player_username="PlayerOne", depth=10)
        assert len(review.moves) == 23
        assert review.player_color == "white"
        assert 0.0 <= review.white_accuracy <= 100.0
        assert 0.0 <= review.black_accuracy <= 100.0

        # Check win_prob sign consistency: after 1. e4 eval is near balanced
        m1 = review.moves[0]
        assert 40.0 <= m1.win_prob_after <= 65.0

        # Test What-If evaluation from starting position
        start_fen = review.moves[0].fen_before
        what_if = analyzer.evaluate_what_if(start_fen, "d4")
        assert what_if["legal"] is True
        assert what_if["candidate_san"] == "d4"
        assert what_if["candidate_uci"] == "d2d4"
        assert "facts" in what_if

        bad = analyzer.evaluate_what_if(start_fen, "e5")
        assert bad["legal"] is False
    finally:
        analyzer.close()


def test_win_prob_and_accuracy_math():
    assert abs(win_prob_white(0, None) - 50.0) < 0.01
    assert win_prob_white(None, 3) == 100.0
    assert win_prob_white(None, -2) == 0.0
    assert move_accuracy(0.0) == 100.0
    assert move_accuracy(25.0) < 40.0


@pytest.mark.skipif(not settings.stockfish_path, reason="Stockfish binary not installed")
def test_sandbox_evaluate_and_adjustable_elo_bot():
    analyzer = StockfishAnalyzer()
    try:
        # 1. evaluate_position returns MultiPV=3 lines
        ev = analyzer.evaluate_position(chess.STARTING_FEN, depth=10, multipv=3)
        assert ev["is_game_over"] is False
        assert len(ev["lines"]) == 3
        assert 40.0 <= ev["win_prob_white"] <= 65.0

        # 2. Bot at 600 Elo (human-calibrated MultiPV sampling)
        b600 = analyzer.play_bot_move(chess.STARTING_FEN, elo=600)
        assert b600["game_over"] is False
        assert b600["bot_move_san"]
        assert b600["eval_after"]["lines"]

        # 3. Bot at 1500 Elo (native UCI_LimitStrength) and verify strength is restored afterward
        b1500 = analyzer.play_bot_move(chess.STARTING_FEN, elo=1500)
        assert b1500["game_over"] is False
        assert b1500["bot_move_san"]
        engine = analyzer._get_engine()
        assert engine.options["UCI_LimitStrength"].default is False

        # 4. Bot at Max strength (elo=None)
        bmax = analyzer.play_bot_move(chess.STARTING_FEN, elo=None)
        assert bmax["game_over"] is False

        # 5. apply_sandbox_move with bot_reply=True & illegal move handling
        sb = analyzer.apply_sandbox_move(chess.STARTING_FEN, "e4", bot_reply=True, bot_elo=800)
        assert sb["legal"] is True
        assert sb["move_san"] == "e4"
        assert sb["bot_reply"] is not None
        assert sb["bot_reply"]["bot_move_san"]

        bad = analyzer.apply_sandbox_move(chess.STARTING_FEN, "e5", bot_reply=False)
        assert bad["legal"] is False
    finally:
        analyzer.close()


def test_brilliant_and_great_classification_logic():
    # Brilliant: sound sacrifice after ply 6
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

    # Great: only good move (large gap to 2nd best) without sacrifice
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

    # Sacrifice detector on Morphy's 16. Qb8+ Nxb8 (after 15. Bxd7+ Nxd7)
    opera_qb8 = chess.Board("4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16")
    mv = chess.Move.from_uci("b3b8")
    b_after = opera_qb8.copy()
    b_after.push(mv)
    assert _is_piece_sacrifice(opera_qb8, b_after, mv) is True


@pytest.mark.skipif(not settings.stockfish_path, reason="Stockfish binary not installed")
def test_phase_stats_and_rating_estimates_populated():
    opera_pgn = """[Event "Paris Opera"]
[White "Paul Morphy"]
[Black "Duke Karl"]
[WhiteElo "2600"]
[BlackElo "1950"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0"""
    analyzer = StockfishAnalyzer()
    try:
        review = analyzer.analyze_game(opera_pgn, player_username="Paul Morphy", depth=10)
        assert review.white_rating_est is not None and 200 <= review.white_rating_est <= 2800
        assert review.black_rating_est is not None and 200 <= review.black_rating_est <= 2800
        assert "white" in review.phase_stats and "black" in review.phase_stats
        for phase in ("opening", "middlegame", "endgame"):
            assert phase in review.phase_stats["white"]
            assert phase in review.phase_stats["black"]
        assert any(m.classification in ("Brilliant", "Great", "Best") for m in review.moves)
    finally:
        analyzer.close()
