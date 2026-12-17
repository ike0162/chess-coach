from __future__ import annotations

import hashlib
import math
from typing import Any

import chess
import chess.pgn

from backend.chess_facts import PIECE_VALUES, extract_move_facts, see
from backend.config import settings
from backend.importers import parse_pgn
from backend.models import EngineLine, GameReview, MoveAnalysis
from backend.opening_book import lookup_opening_book


def win_prob_white(cp: int | None, mate: int | None, board: chess.Board | None = None) -> float:
    if mate is not None:
        if mate > 0:
            return 100.0
        if mate < 0:
            return 0.0
        # mate == 0: checkmate already on board
        if board is not None and board.is_checkmate():
            return 100.0 if board.turn == chess.BLACK else 0.0
        return 50.0
    if cp is None:
        return 50.0
    clamped = max(-4000, min(4000, cp))
    return 50.0 + 50.0 * (2.0 / (1.0 + math.exp(-0.00368208 * clamped)) - 1.0)


def move_accuracy(win_loss: float) -> float:
    val = 103.1668 * math.exp(-0.04354 * max(0.0, win_loss)) - 3.1669
    return round(max(0.0, min(100.0, val)), 1)


def _is_piece_sacrifice(board_before: chess.Board, board_after: chess.Board, move: chess.Move) -> bool:
    moving = board_before.piece_at(move.from_square)
    if moving is None or moving.piece_type in (chess.PAWN, chess.KING):
        return False

    captured = board_before.piece_at(move.to_square)
    captured_val = PIECE_VALUES.get(captured.piece_type, 0) if captured else 0
    dest_see = see(board_after, move.to_square)
    if dest_see - captured_val >= 2:
        return True

    mover = moving.color
    for sq in chess.SQUARES:
        if sq == move.to_square:
            continue
        p = board_after.piece_at(sq)
        if p is None or p.color != mover or p.piece_type in (chess.PAWN, chess.KING):
            continue
        if see(board_before, sq) == 0 and see(board_after, sq) >= 3:
            return True
    return False


def classify_move(
    played_uci: str,
    best_uci: str,
    win_loss: float,
    mover_wp_before: float,
    mover_wp_after: float,
    had_mate_before: bool,
    has_mate_after: bool,
    ply: int,
    eval_before_cp: int | None,
    *,
    is_sacrifice: bool = False,
    second_best_wp_gap: float | None = None,
    prev_opp_win_loss: float = 0.0,
) -> str:
    if (
        ply > 6
        and win_loss <= 1.8
        and is_sacrifice
        and mover_wp_after >= 45.0
        and mover_wp_before <= 90.0
    ):
        return "Brilliant"
    if (
        ply > 6
        and win_loss <= 0.8
        and second_best_wp_gap is not None
        and (
            second_best_wp_gap >= 16.0
            or (
                prev_opp_win_loss >= 15.0
                and second_best_wp_gap >= 12.0
                and mover_wp_after >= 60.0
            )
        )
    ):
        return "Great"
    if played_uci == best_uci or win_loss <= 0.6:
        if ply <= 6 and eval_before_cp is not None and abs(eval_before_cp) <= 120:
            return "Book"
        return "Best"
    if (had_mate_before and not has_mate_after and win_loss >= 10.0) or (
        mover_wp_before >= 78.0 and mover_wp_after <= 58.0 and win_loss >= 18.0
    ):
        return "Missed Win"
    if win_loss <= 2.5:
        if ply <= 6 and eval_before_cp is not None and abs(eval_before_cp) <= 120:
            return "Book"
        return "Excellent"
    if win_loss <= 5.0:
        return "Good"
    if win_loss <= 10.0:
        return "Inaccuracy"
    if win_loss <= 20.0:
        return "Mistake"
    return "Blunder"


def _phase_grade(accuracy: float | None) -> str | None:
    if accuracy is None:
        return None
    if accuracy >= 92.0:
        return "crown"
    if accuracy >= 82.0:
        return "thumbs_up"
    if accuracy >= 70.0:
        return "check"
    if accuracy >= 58.0:
        return "inaccuracy"
    if accuracy >= 45.0:
        return "mistake"
    return "blunder"


def _compute_phase_stats(moves: list[MoveAnalysis]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for color in ("white", "black"):
        color_stats: dict[str, Any] = {}
        for phase in ("opening", "middlegame", "endgame"):
            bucket = [
                m.accuracy
                for m in moves
                if m.color == color and (m.facts or {}).get("phase", "middlegame") == phase
            ]
            if bucket:
                avg = round(sum(bucket) / len(bucket), 1)
                color_stats[phase] = {
                    "accuracy": avg,
                    "count": len(bucket),
                    "grade": _phase_grade(avg),
                }
            else:
                color_stats[phase] = {
                    "accuracy": None,
                    "count": 0,
                    "grade": None,
                }
        out[color] = color_stats
    return out


def _parse_elo(val: str | None) -> int | None:
    if not val:
        return None
    try:
        num = int(str(val).strip())
        return num if 100 <= num <= 3500 else None
    except ValueError:
        return None


def _estimate_game_rating(accuracy: float, own_elo: int | None, opp_elo: int | None) -> int:
    base = opp_elo or own_elo or 1200
    delta = round((accuracy - 75.0) * 18.0)
    return max(200, min(2800, base + delta))


def _extract_score(info: dict[str, Any]) -> tuple[int | None, int | None]:
    score = info.get("score")
    if score is None:
        return 0, None
    white_score = score.white()
    mate = white_score.mate()
    cp = white_score.score(mate_score=10000)
    return cp, mate


def _pv_to_san(board: chess.Board, pv: list[chess.Move], max_plies: int = 8) -> tuple[list[str], list[str]]:
    b = board.copy(stack=False)
    sans: list[str] = []
    ucis: list[str] = []
    for move in pv[:max_plies]:
        if move not in b.legal_moves:
            break
        sans.append(b.san(move))
        ucis.append(move.uci())
        b.push(move)
    return sans, ucis


def _terminal_eval(board: chess.Board) -> dict[str, Any]:
    """Return exact engine-free evaluation for checkmate or draw positions."""
    if board.is_checkmate():
        mate_val = -0 if board.turn == chess.WHITE else 0
        wp = 100.0 if board.turn == chess.BLACK else 0.0
        cp = 10000 if wp == 100.0 else -10000
        return {"cp": cp, "mate": mate_val, "pv": []}
    return {"cp": 0, "mate": None, "pv": []}


def _parse_uci_pv(board: chess.Board, pv_uci: list[str]) -> list[chess.Move]:
    """Parse UCI move strings into validated chess.Move objects along a board."""
    b = board.copy(stack=False)
    moves: list[chess.Move] = []
    for raw in pv_uci:
        if not isinstance(raw, str):
            break
        try:
            mv = chess.Move.from_uci(raw.strip())
        except ValueError:
            break
        if mv not in b.legal_moves:
            break
        moves.append(mv)
        b.push(mv)
    return moves


def _normalize_raw_eval(board: chess.Board, raw: Any) -> dict[str, Any]:
    """Normalize a raw eval dict or Pydantic model into internal cp/mate/Move-PV format."""
    if board.is_game_over():
        return _terminal_eval(board)
    if raw is None:
        return {"cp": 0, "mate": None, "pv": []}
    if hasattr(raw, "model_dump"):
        raw = raw.model_dump()
    cp = raw.get("cp")
    mate = raw.get("mate")
    raw_pv = list(raw.get("pv") or [])
    if raw_pv and isinstance(raw_pv[0], chess.Move):
        pv = raw_pv
    else:
        pv = _parse_uci_pv(board, [str(x) for x in raw_pv])
    return {"cp": cp, "mate": mate, "pv": pv}


def _game_over_outcome_text(board: chess.Board) -> tuple[str | None, int | None, int | None]:
    """Return (outcome_text, cp, mate) for a terminal board, or (None, None, None)."""
    if not board.is_game_over():
        return None, None, None
    outcome = board.outcome()
    if board.is_checkmate():
        winner = "White" if board.turn == chess.BLACK else "Black"
        cp = 10000 if board.turn == chess.BLACK else -10000
        return f"Checkmate — {winner} wins", cp, 0
    if board.is_stalemate():
        return "Draw by stalemate", 0, None
    if outcome is not None:
        return f"Game over ({outcome.termination.name.replace('_', ' ').title()})", 0, None
    return "Game over", 0, None


def _parse_move_on_board(board: chess.Board, move_str: str) -> chess.Move | None:
    """Parse a SAN or UCI move string and verify legality on `board`."""
    raw = (move_str or "").strip()
    if not raw:
        return None
    try:
        cand = board.parse_san(raw)
        if cand in board.legal_moves:
            return cand
    except ValueError:
        pass
    try:
        cand = chess.Move.from_uci(raw)
        if cand in board.legal_moves:
            return cand
    except ValueError:
        pass
    return None


def _build_alternatives(board: chess.Board, multi: list[dict[str, Any]], max_plies: int = 6) -> list[EngineLine]:
    """Convert normalized MultiPV lines into EngineLine objects."""
    alternatives: list[EngineLine] = []
    for rank_i, line in enumerate(multi, start=1):
        if not line.get("pv"):
            continue
        lsan, luci = _pv_to_san(board, line["pv"], max_plies=max_plies)
        if not lsan:
            continue
        alternatives.append(
            EngineLine(
                rank=rank_i,
                move_san=lsan[0],
                move_uci=luci[0],
                eval_cp=line["cp"],
                mate=line["mate"],
                line_san=lsan,
                line_uci=luci,
            )
        )
    return alternatives


def _second_best_gap(board: chess.Board, multi: list[dict[str, Any]]) -> float | None:
    """Compute win-probability gap between top-1 and top-2 moves for the side to move."""
    if len(multi) < 2:
        return None
    mover_is_white = board.turn == chess.WHITE
    wp1_w = win_prob_white(multi[0]["cp"], multi[0]["mate"], board)
    wp2_w = win_prob_white(multi[1]["cp"], multi[1]["mate"], board)
    wp1_m = wp1_w if mover_is_white else 100.0 - wp1_w
    wp2_m = wp2_w if mover_is_white else 100.0 - wp2_w
    return max(0.0, wp1_m - wp2_m)


def extract_pgn_positions(
    pgn_text: str,
    player_username: str | None = None,
    player_color: str | None = None,
    depth: int | None = None,
) -> dict[str, Any]:
    """Parse PGN and extract all N+1 board states, FENs, and metadata without running Stockfish."""
    headers, game = parse_pgn(pgn_text)
    target_depth = max(8, min(24, depth or settings.stockfish_depth))

    resolved_color = player_color
    if resolved_color is None and player_username:
        u = player_username.strip().lower()
        if headers.get("White", "").strip().lower() == u:
            resolved_color = "white"
        elif headers.get("Black", "").strip().lower() == u:
            resolved_color = "black"

    mainline = list(game.mainline_moves())
    game_hash = hashlib.sha256(
        f"{pgn_text.strip()}|d={target_depth}|pc={resolved_color or 'none'}|v=2".encode()
    ).hexdigest()[:24]

    board = game.board()
    positions_before: list[chess.Board] = []
    for move in mainline:
        positions_before.append(board.copy(stack=False))
        board.push(move)
    final_board = board.copy(stack=False)
    all_boards = positions_before + [final_board]

    book_evals: dict[int, dict[str, Any]] = {}
    for i in range(min(8, len(all_boards))):
        b = all_boards[i]
        if b.is_game_over():
            break
        hit = lookup_opening_book(b.fen())
        if hit is None:
            break
        book_evals[i] = hit

    single_move_indices: list[int] = []
    single_move_uci: dict[int, str] = {}
    for i in range(len(mainline)):
        if i in book_evals:
            continue
        b = all_boards[i]
        if not b.is_game_over() and b.legal_moves.count() == 1:
            single_move_indices.append(i)
            single_move_uci[i] = mainline[i].uci()

    return {
        "headers": headers,
        "resolved_color": resolved_color,
        "game_hash": game_hash,
        "target_depth": target_depth,
        "mainline": mainline,
        "all_boards": all_boards,
        "fens": [b.fen() for b in all_boards],
        "moves_uci": [m.uci() for m in mainline],
        "game_over_indices": [i for i, b in enumerate(all_boards) if b.is_game_over()],
        "book_evals": book_evals,
        "single_move_indices": single_move_indices,
        "single_move_uci": single_move_uci,
    }


def _compute_prelim_and_pass2_plan(
    mainline: list[chess.Move],
    all_boards: list[chess.Board],
    evals: list[dict[str, Any]],
    target_depth: int,
    *,
    max_pass2: int = 14,
    max_sharp: int = 6,
    fast_mode: bool = False,
) -> tuple[list[dict[str, Any]], set[int], set[int], int]:
    """Build initial Pass-1 classifications and select plies for Pass-2 MultiPV refinement."""
    prelim: list[dict[str, Any]] = []
    prev_opp_win_loss = 0.0
    for idx, move in enumerate(mainline):
        b_before = all_boards[idx]
        b_after = all_boards[idx + 1]
        pre = evals[idx]
        post = evals[idx + 1]

        wp_before_w = win_prob_white(pre["cp"], pre["mate"], b_before)
        wp_after_w = win_prob_white(post["cp"], post["mate"], b_after)
        mover_is_white = b_before.turn == chess.WHITE
        mover_wp_before = wp_before_w if mover_is_white else 100.0 - wp_before_w
        mover_wp_after = wp_after_w if mover_is_white else 100.0 - wp_after_w

        best_pv = pre["pv"]
        best_move = best_pv[0] if best_pv else move
        if move == best_move:
            win_loss = 0.0
        else:
            win_loss = max(0.0, mover_wp_before - mover_wp_after)

        had_mate_before = pre["mate"] is not None and (
            (mover_is_white and pre["mate"] > 0) or (not mover_is_white and pre["mate"] < 0)
        )
        has_mate_after = post["mate"] is not None and (
            (mover_is_white and post["mate"] > 0) or (not mover_is_white and post["mate"] < 0)
        )
        is_sac = _is_piece_sacrifice(b_before, b_after, move)

        cls = classify_move(
            played_uci=move.uci(),
            best_uci=best_move.uci(),
            win_loss=win_loss,
            mover_wp_before=mover_wp_before,
            mover_wp_after=mover_wp_after,
            had_mate_before=had_mate_before,
            has_mate_after=has_mate_after,
            ply=idx + 1,
            eval_before_cp=pre["cp"],
            is_sacrifice=is_sac,
            prev_opp_win_loss=prev_opp_win_loss,
        )
        prelim.append(
            {
                "idx": idx,
                "move": move,
                "b_before": b_before,
                "b_after": b_after,
                "pre": pre,
                "post": post,
                "wp_before_w": wp_before_w,
                "wp_after_w": wp_after_w,
                "win_loss": win_loss,
                "cls": cls,
                "is_sac": is_sac,
                "had_mate_before": had_mate_before,
                "has_mate_after": has_mate_after,
                "prev_opp_win_loss": prev_opp_win_loss,
            }
        )
        prev_opp_win_loss = win_loss

    pass2_indices = {
        p["idx"]
        for p in prelim
        if p["cls"] in ("Inaccuracy", "Mistake", "Blunder", "Missed Win")
    }
    bounded_max_p2 = max(1, min(24, max_pass2))
    if len(pass2_indices) > bounded_max_p2:
        sorted_err = sorted(
            [p for p in prelim if p["idx"] in pass2_indices],
            key=lambda x: -x["win_loss"],
        )
        pass2_indices = {p["idx"] for p in sorted_err[:bounded_max_p2]}

    sharp_candidates = [
        p
        for p in prelim
        if p["idx"] not in pass2_indices
        and (p["idx"] + 1) > 6
        and p["win_loss"] <= 1.8
        and (
            p["is_sac"]
            or p["prev_opp_win_loss"] >= 15.0
            or p["b_before"].is_capture(p["move"])
            or p["b_after"].is_check()
        )
    ]
    sharp_candidates.sort(
        key=lambda x: (
            0 if x["is_sac"] else 1,
            -x["prev_opp_win_loss"],
            x["win_loss"],
        )
    )
    bounded_max_sharp = max(0, min(10, max_sharp))
    sharp_best_indices = {p["idx"] for p in sharp_candidates[:bounded_max_sharp]}
    deep_depth = min(18, target_depth) if fast_mode else min(20, target_depth + 2)
    return prelim, pass2_indices, sharp_best_indices, deep_depth


def _format_pass2_plan(
    all_boards: list[chess.Board],
    evals: list[dict[str, Any]],
    pass2_indices: set[int],
    sharp_best_indices: set[int],
    deep_depth: int,
) -> dict[str, Any]:
    skip_p2a_indices = [
        idx
        for idx in sorted(pass2_indices)
        if all_boards[idx + 1].is_game_over() or len(evals[idx + 1]["pv"]) >= 4
    ]
    return {
        "pass2_indices": sorted(pass2_indices),
        "sharp_best_indices": sorted(sharp_best_indices),
        "skip_p2a_indices": skip_p2a_indices,
        "deep_depth": deep_depth,
    }


def plan_pass2_from_evals(
    pgn_text: str,
    pass1_evals: list[Any],
    depth: int | None = None,
    *,
    max_pass2: int = 8,
    max_sharp: int = 4,
    fast_mode: bool = True,
) -> dict[str, Any]:
    """Compute Pass-2 MultiPV indices and sharp highlight indices from Pass-1 browser/engine evals."""
    parsed = extract_pgn_positions(pgn_text, depth=depth)
    all_boards: list[chess.Board] = parsed["all_boards"]
    mainline: list[chess.Move] = parsed["mainline"]
    evals = [
        _normalize_raw_eval(b, pass1_evals[i] if i < len(pass1_evals) else None)
        for i, b in enumerate(all_boards)
    ]
    _, pass2_indices, sharp_best_indices, deep_depth = _compute_prelim_and_pass2_plan(
        mainline,
        all_boards,
        evals,
        parsed["target_depth"],
        max_pass2=max_pass2,
        max_sharp=max_sharp,
        fast_mode=fast_mode,
    )
    return _format_pass2_plan(all_boards, evals, pass2_indices, sharp_best_indices, deep_depth)


def _lookup_idx(mapping: dict[Any, Any] | None, idx: int) -> Any:
    if not mapping:
        return None
    if idx in mapping:
        return mapping[idx]
    return mapping.get(str(idx))


def _assemble_review_from_prelim(
    *,
    headers: dict[str, str],
    resolved_color: str | None,
    game_hash: str,
    prelim: list[dict[str, Any]],
    pass2_indices: set[int],
    sharp_best_indices: set[int],
    pass2_before: dict[Any, list[Any]] | None = None,
    pass2_after: dict[Any, Any] | None = None,
    sharp_before: dict[Any, list[Any]] | None = None,
) -> GameReview:
    """Construct full GameReview with tactical/positional facts from Pass-1 + Pass-2 evals."""
    moves_out: list[MoveAnalysis] = []

    for p in prelim:
        idx = p["idx"]
        b_before: chess.Board = p["b_before"]
        b_after: chess.Board = p["b_after"]
        move: chess.Move = p["move"]
        pre = p["pre"]
        post = p["post"]
        cls = p["cls"]
        mover_is_white = b_before.turn == chess.WHITE

        alternatives: list[EngineLine] = []
        best_pv = pre["pv"]
        refutation_pv = post["pv"]
        second_best_wp_gap: float | None = None

        if idx in pass2_indices:
            raw_multi = _lookup_idx(pass2_before, idx) or []
            multi = [_normalize_raw_eval(b_before, item) for item in raw_multi]
            if multi and multi[0]["pv"]:
                best_pv = multi[0]["pv"]
                pre = multi[0]
            second_best_wp_gap = _second_best_gap(b_before, multi)
            alternatives = _build_alternatives(b_before, multi, max_plies=6)

            raw_ref = _lookup_idx(pass2_after, idx)
            if raw_ref is not None:
                ref_res = _normalize_raw_eval(b_after, raw_ref)
                if ref_res["pv"]:
                    refutation_pv = ref_res["pv"]
                    post = ref_res
        elif idx in sharp_best_indices:
            raw_multi = _lookup_idx(sharp_before, idx) or []
            multi = [_normalize_raw_eval(b_before, item) for item in raw_multi]
            if multi and multi[0]["pv"]:
                best_pv = multi[0]["pv"]
                pre = multi[0]
            second_best_wp_gap = _second_best_gap(b_before, multi)
            alternatives = _build_alternatives(b_before, multi, max_plies=6)

        best_move = best_pv[0] if best_pv else move
        best_san = b_before.san(best_move)
        best_line_san, best_line_uci = _pv_to_san(b_before, best_pv, max_plies=8)
        ref_line_san, ref_line_uci = _pv_to_san(b_after, refutation_pv, max_plies=8)

        wp_before_w = win_prob_white(pre["cp"], pre["mate"], b_before)
        wp_after_w = win_prob_white(post["cp"], post["mate"], b_after)
        mover_wp_before = wp_before_w if mover_is_white else 100.0 - wp_before_w
        mover_wp_after = wp_after_w if mover_is_white else 100.0 - wp_after_w
        win_loss = 0.0 if move == best_move else max(0.0, mover_wp_before - mover_wp_after)

        if idx in sharp_best_indices:
            cls = classify_move(
                played_uci=move.uci(),
                best_uci=best_move.uci(),
                win_loss=win_loss,
                mover_wp_before=mover_wp_before,
                mover_wp_after=mover_wp_after,
                had_mate_before=p["had_mate_before"],
                has_mate_after=p["has_mate_after"],
                ply=idx + 1,
                eval_before_cp=pre["cp"],
                is_sacrifice=p["is_sac"],
                second_best_wp_gap=second_best_wp_gap,
                prev_opp_win_loss=p["prev_opp_win_loss"],
            )

        alt_dicts = [a.model_dump() for a in alternatives]
        facts = extract_move_facts(
            board_before=b_before,
            played_move=move,
            best_move=best_move,
            best_line_uci=best_line_uci,
            refutation_line_uci=ref_line_uci,
            eval_before_cp=pre["cp"],
            eval_after_cp=post["cp"],
            mate_before=pre["mate"],
            mate_after=post["mate"],
            win_prob_loss=win_loss,
            classification=cls,
            alternatives=alt_dicts,
            player_color=resolved_color,
        )

        moves_out.append(
            MoveAnalysis(
                ply=idx + 1,
                move_number=b_before.fullmove_number,
                color="white" if mover_is_white else "black",
                san=b_before.san(move),
                uci=move.uci(),
                fen_before=b_before.fen(),
                fen_after=b_after.fen(),
                eval_before_cp=pre["cp"],
                eval_after_cp=post["cp"],
                mate_before=pre["mate"],
                mate_after=post["mate"],
                win_prob_before=round(wp_before_w, 2),
                win_prob_after=round(wp_after_w, 2),
                win_prob_loss=round(win_loss, 2),
                accuracy=move_accuracy(win_loss),
                classification=cls,  # type: ignore[arg-type]
                best_move_san=best_san,
                best_move_uci=best_move.uci(),
                best_line_san=best_line_san,
                best_line_uci=best_line_uci,
                refutation_line_san=ref_line_san,
                refutation_line_uci=ref_line_uci,
                alternatives=alternatives,
                is_critical=False,
                facts=facts,
            )
        )

    critical_candidates = [
        m
        for m in moves_out
        if m.classification in ("Inaccuracy", "Mistake", "Blunder", "Missed Win")
        and (resolved_color is None or m.color == resolved_color)
    ]
    if not critical_candidates:
        critical_candidates = [
            m
            for m in moves_out
            if m.classification in ("Inaccuracy", "Mistake", "Blunder", "Missed Win")
        ]
    critical_candidates.sort(key=lambda m: -m.win_prob_loss)
    chosen_critical = list(critical_candidates[:8])
    if len(chosen_critical) < 8:
        highlights = [
            m
            for m in moves_out
            if m.classification in ("Brilliant", "Great")
            and (resolved_color is None or m.color == resolved_color)
            and m not in chosen_critical
        ]
        if not highlights:
            highlights = [
                m
                for m in moves_out
                if m.classification in ("Brilliant", "Great") and m not in chosen_critical
            ]
        highlights.sort(key=lambda m: (0 if m.classification == "Brilliant" else 1, m.ply))
        slots = min(2, 8 - len(chosen_critical))
        chosen_critical.extend(highlights[:slots])

    critical_plies = sorted(m.ply for m in chosen_critical)
    critical_set = set(critical_plies)
    for m in moves_out:
        m.is_critical = m.ply in critical_set

    w_accs = [m.accuracy for m in moves_out if m.color == "white"]
    b_accs = [m.accuracy for m in moves_out if m.color == "black"]
    white_accuracy = round(sum(w_accs) / len(w_accs), 1) if w_accs else 100.0
    black_accuracy = round(sum(b_accs) / len(b_accs), 1) if b_accs else 100.0

    w_elo = _parse_elo(headers.get("WhiteElo"))
    b_elo = _parse_elo(headers.get("BlackElo"))

    return GameReview(
        game_id=game_hash[:12],
        game_hash=game_hash,
        headers=headers,
        player_color=resolved_color,  # type: ignore[arg-type]
        white_accuracy=white_accuracy,
        black_accuracy=black_accuracy,
        white_rating_est=_estimate_game_rating(white_accuracy, w_elo, b_elo),
        black_rating_est=_estimate_game_rating(black_accuracy, b_elo, w_elo),
        phase_stats=_compute_phase_stats(moves_out),
        critical_plies=critical_plies,
        moves=moves_out,
    )


def build_review_from_evals(
    pgn_text: str,
    pass1_evals: list[Any],
    pass2_before: dict[Any, list[Any]] | None = None,
    pass2_after: dict[Any, Any] | None = None,
    sharp_before: dict[Any, list[Any]] | None = None,
    player_username: str | None = None,
    player_color: str | None = None,
    depth: int | None = None,
    *,
    max_pass2: int = 14,
    max_sharp: int = 6,
    fast_mode: bool = False,
) -> GameReview:
    """Build a full grounded GameReview purely from precomputed engine evaluations."""
    review, _ = build_review_and_plan_from_evals(
        pgn_text=pgn_text,
        pass1_evals=pass1_evals,
        pass2_before=pass2_before,
        pass2_after=pass2_after,
        sharp_before=sharp_before,
        player_username=player_username,
        player_color=player_color,
        depth=depth,
        max_pass2=max_pass2,
        max_sharp=max_sharp,
        fast_mode=fast_mode,
    )
    return review


def build_review_and_plan_from_evals(
    pgn_text: str,
    pass1_evals: list[Any],
    pass2_before: dict[Any, list[Any]] | None = None,
    pass2_after: dict[Any, Any] | None = None,
    sharp_before: dict[Any, list[Any]] | None = None,
    player_username: str | None = None,
    player_color: str | None = None,
    depth: int | None = None,
    *,
    max_pass2: int = 8,
    max_sharp: int = 4,
    fast_mode: bool = True,
) -> tuple[GameReview, dict[str, Any]]:
    """Build a GameReview and return its Pass-2 plan in one parse pass."""
    parsed = extract_pgn_positions(
        pgn_text,
        player_username=player_username,
        player_color=player_color,
        depth=depth,
    )
    all_boards: list[chess.Board] = parsed["all_boards"]
    mainline: list[chess.Move] = parsed["mainline"]
    evals = [
        _normalize_raw_eval(b, pass1_evals[i] if i < len(pass1_evals) else None)
        for i, b in enumerate(all_boards)
    ]
    prelim, pass2_indices, sharp_best_indices, deep_depth = _compute_prelim_and_pass2_plan(
        mainline,
        all_boards,
        evals,
        parsed["target_depth"],
        max_pass2=max_pass2,
        max_sharp=max_sharp,
        fast_mode=fast_mode,
    )
    review = _assemble_review_from_prelim(
        headers=parsed["headers"],
        resolved_color=parsed["resolved_color"],
        game_hash=parsed["game_hash"],
        prelim=prelim,
        pass2_indices=pass2_indices,
        sharp_best_indices=sharp_best_indices,
        pass2_before=pass2_before,
        pass2_after=pass2_after,
        sharp_before=sharp_before,
    )
    plan = _format_pass2_plan(all_boards, evals, pass2_indices, sharp_best_indices, deep_depth)
    return review, plan


def build_what_if_from_evals(
    fen: str,
    candidate_move_str: str,
    multi_before: list[Any],
    post_after: Any,
    actual_move_uci: str | None = None,
) -> dict[str, Any]:
    """Compute grounded What-If move analysis from precomputed before/after engine evals."""
    board = chess.Board(fen)
    move = _parse_move_on_board(board, candidate_move_str)
    if move is None:
        return {
            "legal": False,
            "error": f"'{candidate_move_str}' is not a legal move in this position.",
        }

    cand_san = board.san(move)
    board_after = board.copy(stack=False)
    board_after.push(move)

    norm_multi = [_normalize_raw_eval(board, item) for item in (multi_before or [])]
    if not norm_multi:
        norm_multi = [_normalize_raw_eval(board, None)]
    pre = norm_multi[0]
    post = _normalize_raw_eval(board_after, post_after)

    best_pv = pre["pv"]
    best_move = best_pv[0] if best_pv else move
    best_san = board.san(best_move)
    best_line_san, best_line_uci = _pv_to_san(board, best_pv, max_plies=8)
    ref_line_san, ref_line_uci = _pv_to_san(board_after, post["pv"], max_plies=8)

    wp_before_w = win_prob_white(pre["cp"], pre["mate"], board)
    wp_after_w = win_prob_white(post["cp"], post["mate"], board_after)
    mover_is_white = board.turn == chess.WHITE
    mover_wp_before = wp_before_w if mover_is_white else 100.0 - wp_before_w
    mover_wp_after = wp_after_w if mover_is_white else 100.0 - wp_after_w
    win_loss = 0.0 if move == best_move else max(0.0, mover_wp_before - mover_wp_after)

    had_mate_before = pre["mate"] is not None and (
        (mover_is_white and pre["mate"] > 0) or (not mover_is_white and pre["mate"] < 0)
    )
    has_mate_after = post["mate"] is not None and (
        (mover_is_white and post["mate"] > 0) or (not mover_is_white and post["mate"] < 0)
    )

    cls = classify_move(
        played_uci=move.uci(),
        best_uci=best_move.uci(),
        win_loss=win_loss,
        mover_wp_before=mover_wp_before,
        mover_wp_after=mover_wp_after,
        had_mate_before=had_mate_before,
        has_mate_after=has_mate_after,
        ply=board.fullmove_number * 2,
        eval_before_cp=pre["cp"],
    )

    alt_dicts = [a.model_dump() for a in _build_alternatives(board, norm_multi, max_plies=6)]
    facts = extract_move_facts(
        board_before=board,
        played_move=move,
        best_move=best_move,
        best_line_uci=best_line_uci,
        refutation_line_uci=ref_line_uci,
        eval_before_cp=pre["cp"],
        eval_after_cp=post["cp"],
        mate_before=pre["mate"],
        mate_after=post["mate"],
        win_prob_loss=win_loss,
        classification=cls,
        alternatives=alt_dicts,
        player_color="white" if board.turn == chess.WHITE else "black",
    )

    return {
        "legal": True,
        "candidate_san": cand_san,
        "candidate_uci": move.uci(),
        "fen_after": board_after.fen(),
        "eval_before_cp": pre["cp"],
        "eval_after_cp": post["cp"],
        "mate_before": pre["mate"],
        "mate_after": post["mate"],
        "win_prob_loss": round(win_loss, 2),
        "classification": cls,
        "best_move_san": best_san,
        "best_move_uci": best_move.uci(),
        "refutation_line_san": ref_line_san,
        "refutation_line_uci": ref_line_uci,
        "best_line_san": best_line_san,
        "actual_move_uci": actual_move_uci,
        "facts": facts,
    }


def format_position_eval(fen: str, multi_lines: list[Any]) -> dict[str, Any]:
    """Format precomputed MultiPV position evaluations into the frontend eval-bar contract."""
    board = chess.Board(fen)
    outcome_text, term_cp, term_mate = _game_over_outcome_text(board)
    if outcome_text is not None:
        return {
            "fen": board.fen(),
            "turn": "white" if board.turn == chess.WHITE else "black",
            "eval_cp": term_cp,
            "mate": term_mate,
            "win_prob_white": round(win_prob_white(term_cp, term_mate, board), 2),
            "lines": [],
            "is_game_over": True,
            "outcome_text": outcome_text,
        }

    norm_multi = [_normalize_raw_eval(board, item) for item in (multi_lines or [])]
    lines = [a.model_dump() for a in _build_alternatives(board, norm_multi, max_plies=6)]
    top = norm_multi[0] if norm_multi else {"cp": 0, "mate": None}
    return {
        "fen": board.fen(),
        "turn": "white" if board.turn == chess.WHITE else "black",
        "eval_cp": top["cp"],
        "mate": top["mate"],
        "win_prob_white": round(win_prob_white(top["cp"], top["mate"], board), 2),
        "lines": lines,
        "is_game_over": False,
        "outcome_text": None,
    }


def apply_move_only(fen: str, move_str: str) -> dict[str, Any]:
    """Validate and apply a move on `fen` without invoking Stockfish."""
    board = chess.Board(fen)
    move = _parse_move_on_board(board, move_str)
    if move is None:
        return {
            "legal": False,
            "error": f"'{move_str}' is not a legal move in this position.",
        }
    move_san = board.san(move)
    board_after = board.copy(stack=False)
    board_after.push(move)
    outcome_text, _, _ = _game_over_outcome_text(board_after)
    return {
        "legal": True,
        "move_san": move_san,
        "move_uci": move.uci(),
        "fen_after": board_after.fen(),
        "is_game_over": outcome_text is not None,
        "outcome_text": outcome_text,
    }
