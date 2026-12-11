from __future__ import annotations

import chess
import pytest

from backend.config import settings
from backend.engine import StockfishAnalyzer, move_accuracy, win_prob_white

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
