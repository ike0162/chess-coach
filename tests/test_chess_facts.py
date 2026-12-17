from __future__ import annotations

import chess

from backend.chess_facts import (
    annotate_line,
    compute_positional_deltas,
    detect_back_rank_threat,
    detect_discovered_attacks,
    detect_forks,
    detect_pins,
    detect_skewers,
    extract_move_facts,
    find_hanging_pieces,
    see,
)


def test_see_and_hanging_pieces():
    # White knight on f3 attacked by Black bishop on g4? No, let's set an undefended knight on e5 attacked by d6 pawn
    board = chess.Board("rnbqkbnr/ppp1pppp/3p4/4N3/8/8/PPPPPPPP/RNBQKB1R b KQkq - 0 1")
    assert see(board, chess.E5) == 3  # Pawn takes knight -> +3
    hanging = find_hanging_pieces(board, chess.WHITE)
    assert any(h["square"] == "e5" and h["piece"] == "knight" for h in hanging)

    # Defended knight by pawn on d4: pawn takes knight (3), pawn recaptures (1) -> gain 2
    board_defended = chess.Board("rnbqkbnr/ppp1pppp/3p4/4N3/3P4/8/PPP1PPPP/RNBQKB1R b KQkq - 0 1")
    assert see(board_defended, chess.E5) == 2

    # Bishop on c4 defended by pawn on b3, attacked by queen on c5 -> queen takes bishop (3), pawn takes queen (9) -> gain 0
    board_safe = chess.Board("rnb1kbnr/pppppppp/8/2q5/2B5/1P6/P1PPPPPP/RNBQK1NR b KQkq - 0 1")
    assert see(board_safe, chess.C4) == 0


def test_detect_pins():
    # White knight on f3 pinned to King on e1? No, White knight on d2 pinned to King on e1 by Black bishop on a5? No, b4!
    # Diagonal e1-d2-c3-b4: White King on e1, White Knight on d2, Black Bishop on b4.
    board = chess.Board("4k3/8/8/8/1b6/8/3N4/4K3 w - - 0 1")
    pins = detect_pins(board, chess.WHITE)
    assert len(pins) == 1
    assert pins[0]["pinned_piece"] == "knight"
    assert pins[0]["pinned_square"] == "d2"
    assert pins[0]["pinner_piece"] == "bishop"
    assert pins[0]["pinner_square"] == "b4"


def test_detect_forks():
    # White knight on c7 forking Black king on e8 and Black rook on a8
    board = chess.Board("r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1")
    forks = detect_forks(board, chess.WHITE, focus_square=chess.C7)
    assert len(forks) == 1
    assert "king on e8" in forks[0]["targets"]
    assert "rook on a8" in forks[0]["targets"]


def test_detect_skewers():
    # White rook on a1 skewering Black king on a5 in front of Black queen on a8
    board = chess.Board("q3k3/8/8/K7/8/8/8/R7 b - - 0 1")
    # Put Black king on a5 instead of White king
    board = chess.Board("q7/8/8/k7/8/8/8/R3K3 b - - 0 1")
    skewers = detect_skewers(board, chess.WHITE, focus_square=chess.A1)
    assert len(skewers) == 1
    assert skewers[0]["front"] == "king on a5"
    assert skewers[0]["back"] == "queen on a8"


def test_detect_discovered_attack():
    # White rook on e1, White knight on e4, Black queen on e8. Moving Ne4-c5 uncovers Re1->Qe8!
    board_before = chess.Board("4q1k1/8/8/8/4N3/8/8/4R1K1 w - - 0 1")
    move = chess.Move.from_uci("e4c5")
    board_after = board_before.copy()
    board_after.push(move)
    disc = detect_discovered_attacks(board_before, board_after, move)
    assert len(disc) == 1
    assert disc[0]["slider"] == "rook on e1"
    assert disc[0]["target"] == "queen on e8"


def test_detect_back_rank_threat():
    board = chess.Board("6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1")
    threat = detect_back_rank_threat(board, chess.BLACK)
    assert threat is not None
    assert threat["king_square"] == "g8"


def test_positional_deltas_and_annotate_line():
    # Castling kingside
    b1 = chess.Board("r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4")
    b2 = b1.copy()
    b2.push_san("O-O")
    notes = compute_positional_deltas(b1, b2, chess.WHITE)
    assert any("castles" in n for n in notes)

    # Annotate line with mate & check clean move-number spacing
    mate_board = chess.Board("6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1")
    walk = annotate_line(mate_board, ["d1d8"])
    assert walk["ends_in_checkmate"] is True
    assert walk["mate_winner"] == "white"
    assert walk["steps"][0].startswith("1. Rd8# ")

    # 8-ply refutation depth captures full sequence (e.g., 5. Qh5+ g6 6. Nxg6 d5 7. Nxh8+ Kd7 8. Qxd5+ Nd6)
    f6_board = chess.Board("rnbqkb1r/pppp2pp/5p2/4N3/2B1n3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5")
    walk_f6 = annotate_line(
        f6_board,
        ["d1h5", "g7g6", "e5g6", "d7d5", "g6h8", "e8d7", "h5d5", "e4d6"],
        max_plies=8,
    )
    assert len(walk_f6["steps"]) == 8
    assert walk_f6["net_material_for_mover"] == 7


def test_extract_move_facts_produces_grounded_deterministic_output():
    # White plays Qxf7# vs blunder: let's test White playing Nf3->g5 leaving something hanging or allowing fork
    board = chess.Board("r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4")
    # Suppose White plays Nxe5? (loses knight for pawn if defended by Nxe5 -> Actually Nxe5 Nxe5 loses 2 points)
    played = chess.Move.from_uci("f3e5")
    best = chess.Move.from_uci("d2d3")
    facts = extract_move_facts(
        board_before=board,
        played_move=played,
        best_move=best,
        best_line_uci=["d2d3", "f8c5"],
        refutation_line_uci=["c6e5", "d2d4", "e5c4"],
        eval_before_cp=20,
        eval_after_cp=-220,
        mate_before=None,
        mate_after=None,
        win_prob_loss=22.5,
        classification="Blunder",
    )
    assert facts["played_san"] == "Nxe5"
    assert facts["best_san"] == "d3"
    assert "deterministic_explanation" in facts
    det = facts["deterministic_explanation"]
    assert "why_it_hurts" in det and "learning_moment" in det
    assert facts["refutation_walkthrough"]["net_material_for_mover"] >= 2


def test_royal_fork_on_queen_prioritized_and_walkthrough_shows_queen():
    # Exact game position: 5. Qe3 allows 5... Nxc2+ forking king on e1, queen on e3, and rook on a1
    board_before = chess.Board("r1b1kbnr/pppp1ppp/5q2/4p3/2BnP3/3P1Q2/PPP2PPP/RNB1K1NR w KQkq - 0 5")
    played_move = chess.Move.from_uci("f3e3")
    best_move = chess.Move.from_uci("f3f6")
    ref_line = ["d4c2", "e1d1", "c2e3", "f2e3"]

    board_after_ref1 = board_before.copy()
    board_after_ref1.push(played_move)
    board_after_ref1.push(chess.Move.from_uci("d4c2"))
    forks = detect_forks(board_after_ref1, chess.BLACK, focus_square=chess.C2)
    assert len(forks) == 1
    assert forks[0]["targets"] == ["king on e1", "queen on e3", "rook on a1"]

    facts = extract_move_facts(
        board_before=board_before,
        played_move=played_move,
        best_move=best_move,
        best_line_uci=["f3f6", "g8f6"],
        refutation_line_uci=ref_line,
        eval_before_cp=-60,
        eval_after_cp=-620,
        mate_before=None,
        mate_after=None,
        win_prob_loss=38.0,
        classification="Blunder",
    )

    step0 = facts["refutation_walkthrough"]["steps"][0]
    assert "king on e1" in step0
    assert "queen on e3" in step0
    assert "rook on a1" in step0
    assert "winning the queen" in step0

    assert "fork" in facts["played_move_issues"][0]
    assert "queen" in facts["played_move_issues"][0]
    assert not any("pawn on c2" in issue for issue in facts["played_move_issues"])

    det = facts["deterministic_explanation"]
    assert "fork" in det["headline"].lower()
    assert "queen" in det["headline"].lower()
    assert "pawn on c2" not in det["headline"].lower()
    assert "double-attacks" in det["learning_moment"].lower()


def test_skewer_refutation_extract_move_facts():
    board_before = chess.Board("6k1/7r/8/8/1P6/4K3/8/8 w - - 0 1")
    played_move = chess.Move.from_uci("e3e4")
    best_move = chess.Move.from_uci("e3d4")
    facts = extract_move_facts(
        board_before=board_before,
        played_move=played_move,
        best_move=best_move,
        best_line_uci=["e3d4", "h7h5"],
        refutation_line_uci=["h7h4", "e4d5", "h4b4"],
        eval_before_cp=80,
        eval_after_cp=0,
        mate_before=None,
        mate_after=None,
        win_prob_loss=12.0,
        classification="Mistake",
    )
    assert "allows_skewer" in facts["summary_tags"]
    assert any(
        "skewer" in issue and "king on e4" in issue and "pawn on b4" in issue
        for issue in facts["played_move_issues"]
    )


def _club_italian_before_g4() -> chess.Board:
    b = chess.Board()
    for san in (
        "e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "Nc3", "Nf6", "d3", "d6",
        "Bg5", "h6", "Bh4", "g5", "Bg3", "Bg4", "h3", "Bh5", "O-O", "Nd4",
        "Na4", "Nxf3+", "gxf3", "Bb6", "Nxb6", "axb6", "c3", "Qd7", "Kg2",
        "O-O-O", "Qe2", "Rhg8", "d4",
    ):
        b.push_san(san)
    return b


def test_perspective_opponent_blunder_does_not_say_your_pawn():
    board_before = _club_italian_before_g4()
    played = board_before.parse_san("g4")
    best = board_before.parse_san("d5")
    facts = extract_move_facts(
        board_before=board_before,
        played_move=played,
        best_move=best,
        best_line_uci=["d6d5", "e4d5"],
        refutation_line_uci=["f3g4", "f6g4", "h3g4", "h5g4"],
        eval_before_cp=20,
        eval_after_cp=190,
        mate_before=None,
        mate_after=None,
        win_prob_loss=18.0,
        classification="Blunder",
        player_color="white",
    )
    assert facts["perspective"] == "opponent"
    assert facts["perspective_version"] == 2
    assert facts["move_description"].startswith("Black plays g4")
    assert all("your pawn" not in issue.lower() for issue in facts["played_move_issues"])
    assert any("their pawn" in issue.lower() for issue in facts["played_move_issues"])

    det = facts["deterministic_explanation"]
    assert "Black plays g4" in det["why_it_hurts"]
    assert "your pawn" not in det["why_it_hurts"].lower()
    assert "their pawn" in det["why_it_hurts"].lower()
    assert "you can punish this with:" in det["what_it_leads_to"].lower()
    assert "Black's best move was d5" in det["what_to_play_instead"]


def test_perspective_user_blunder_uses_you_and_your():
    board = chess.Board("r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4")
    played = chess.Move.from_uci("f3e5")
    best = chess.Move.from_uci("d2d3")
    facts = extract_move_facts(
        board_before=board,
        played_move=played,
        best_move=best,
        best_line_uci=["d2d3", "f8c5"],
        refutation_line_uci=["c6e5", "d2d4", "e5c4"],
        eval_before_cp=20,
        eval_after_cp=-220,
        mate_before=None,
        mate_after=None,
        win_prob_loss=22.5,
        classification="Blunder",
        player_color="white",
    )
    assert facts["perspective"] == "user"
    assert facts["move_description"].startswith("You play Nxe5")
    det = facts["deterministic_explanation"]
    assert det["why_it_hurts"].startswith("You play Nxe5")
    assert "Your opponent can reply with:" in det["what_it_leads_to"]
    assert det["what_to_play_instead"].startswith("Play d3")


def test_perspective_neutral_uses_third_person():
    board_before = _club_italian_before_g4()
    played = board_before.parse_san("g4")
    best = board_before.parse_san("d5")
    facts = extract_move_facts(
        board_before=board_before,
        played_move=played,
        best_move=best,
        best_line_uci=["d6d5", "e4d5"],
        refutation_line_uci=["f3g4", "f6g4"],
        eval_before_cp=20,
        eval_after_cp=190,
        mate_before=None,
        mate_after=None,
        win_prob_loss=18.0,
        classification="Blunder",
        player_color=None,
    )
    assert facts["perspective"] == "neutral"
    assert all("your " not in issue.lower() for issue in facts["played_move_issues"])
    det = facts["deterministic_explanation"]
    assert "your " not in det["why_it_hurts"].lower()
    assert "you " not in det["what_it_leads_to"].lower()
    assert det["what_it_leads_to"].startswith("White can reply with:")
    assert "Best was d5" in det["what_to_play_instead"]
