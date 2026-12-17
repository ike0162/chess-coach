from __future__ import annotations

from typing import Any
import chess

PIECE_VALUES: dict[chess.PieceType, int] = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 100,
}

PIECE_NAMES: dict[chess.PieceType, str] = {
    chess.PAWN: "pawn",
    chess.KNIGHT: "knight",
    chess.BISHOP: "bishop",
    chess.ROOK: "rook",
    chess.QUEEN: "queen",
    chess.KING: "king",
}

CENTER_SQUARES = (chess.D4, chess.D5, chess.E4, chess.E5)
PERSPECTIVE_VERSION = 2


def _resolve_perspective(mover_name: str, player_color: str | None) -> str:
    pc = (player_color or "").strip().lower() or None
    if pc in ("white", "black"):
        return "user" if pc == mover_name else "opponent"
    return "neutral"


def piece_label(piece: chess.Piece, square: chess.Square) -> str:
    return f"{PIECE_NAMES[piece.piece_type]} on {chess.square_name(square)}"


def _format_list(items: list[str]) -> str:
    if not items:
        return ""
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return f"{items[0]} and {items[1]}"
    return f"{', '.join(items[:-1])}, and {items[-1]}"


def material_score(board: chess.Board, color: chess.Color) -> int:
    total = 0
    for pt in (chess.PAWN, chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN):
        total += len(board.pieces(pt, color)) * PIECE_VALUES[pt]
    return total


def game_phase(board: chess.Board, move_number: int) -> str:
    non_pawn = 0
    for color in (chess.WHITE, chess.BLACK):
        for pt in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN):
            non_pawn += len(board.pieces(pt, color)) * PIECE_VALUES[pt]
    if non_pawn <= 24:
        return "endgame"
    if move_number <= 10 and non_pawn >= 54:
        return "opening"
    return "middlegame"


def _see_gain(board: chess.Board, square: chess.Square, depth: int = 0) -> int:
    """Best net material gain for board.turn if capturing on `square`."""
    if depth >= 10:
        return 0
    occupant = board.piece_at(square)
    if occupant is None or occupant.color == board.turn:
        return 0

    candidates = [m for m in board.legal_moves if m.to_square == square]
    if not candidates:
        return 0

    # Pick lowest-value legal attacker (preferring queen promotion if applicable)
    def sort_key(m: chess.Move) -> tuple[int, int]:
        attacker = board.piece_at(m.from_square)
        val = PIECE_VALUES[attacker.piece_type] if attacker else 99
        promo_bias = 0 if m.promotion in (None, chess.QUEEN) else 1
        return (val, promo_bias)

    candidates.sort(key=sort_key)
    best_move = candidates[0]
    captured_val = PIECE_VALUES[occupant.piece_type]
    if best_move.promotion:
        captured_val += PIECE_VALUES[best_move.promotion] - PIECE_VALUES[chess.PAWN]

    b_next = board.copy(stack=False)
    b_next.push(best_move)
    reply = _see_gain(b_next, square, depth + 1)
    return max(0, captured_val - reply)


def see(board: chess.Board, square: chess.Square) -> int:
    """Static exchange evaluation: how much material the opponent wins by capturing on `square`."""
    occupant = board.piece_at(square)
    if occupant is None or occupant.piece_type == chess.KING:
        return 0
    b = board.copy(stack=False)
    b.turn = not occupant.color
    return _see_gain(b, square)


def find_hanging_pieces(board: chess.Board, color: chess.Color) -> list[dict[str, Any]]:
    hanging: list[dict[str, Any]] = []
    for sq in chess.SQUARES:
        piece = board.piece_at(sq)
        if piece is None or piece.color != color or piece.piece_type == chess.KING:
            continue
        gain = see(board, sq)
        if gain > 0:
            attackers = [
                f"{PIECE_NAMES[board.piece_at(a).piece_type]} on {chess.square_name(a)}"
                for a in board.attackers(not color, sq)
                if board.piece_at(a) is not None
            ]
            defenders = list(board.attackers(color, sq))
            hanging.append(
                {
                    "piece": PIECE_NAMES[piece.piece_type],
                    "square": chess.square_name(sq),
                    "value": PIECE_VALUES[piece.piece_type],
                    "see_loss": gain,
                    "undefended": len(defenders) == 0,
                    "attackers": attackers,
                }
            )
    hanging.sort(key=lambda item: (-item["see_loss"], -item["value"]))
    return hanging


def detect_pins(board: chess.Board, pinned_color: chess.Color) -> list[dict[str, Any]]:
    pins: list[dict[str, Any]] = []
    king_sq = board.king(pinned_color)
    if king_sq is None:
        return pins

    kf, kr = chess.square_file(king_sq), chess.square_rank(king_sq)
    for sq in chess.SQUARES:
        piece = board.piece_at(sq)
        if piece is None or piece.color != pinned_color or piece.piece_type == chess.KING:
            continue
        if not board.is_pinned(pinned_color, sq):
            continue
        pin_mask = board.pin(pinned_color, sq)
        pf, pr = chess.square_file(sq), chess.square_rank(sq)
        df = 0 if pf == kf else (1 if pf > kf else -1)
        dr = 0 if pr == kr else (1 if pr > kr else -1)

        pinner_sq = None
        f, r = pf + df, pr + dr
        while 0 <= f < 8 and 0 <= r < 8:
            cur = chess.square(f, r)
            if (pin_mask & chess.BB_SQUARES[cur]) and board.piece_at(cur) is not None:
                pinner_sq = cur
                break
            f += df
            r += dr

        if pinner_sq is not None:
            pinner = board.piece_at(pinner_sq)
            if pinner is not None and pinner.color != pinned_color:
                pins.append(
                    {
                        "pinned_piece": PIECE_NAMES[piece.piece_type],
                        "pinned_square": chess.square_name(sq),
                        "pinner_piece": PIECE_NAMES[pinner.piece_type],
                        "pinner_square": chess.square_name(pinner_sq),
                    }
                )
    return pins


def detect_forks(
    board: chess.Board, mover_color: chess.Color, focus_square: chess.Square | None = None
) -> list[dict[str, Any]]:
    forks: list[dict[str, Any]] = []
    squares = [focus_square] if focus_square is not None else list(chess.SQUARES)
    for sq in squares:
        if sq is None:
            continue
        piece = board.piece_at(sq)
        if piece is None or piece.color != mover_color or piece.piece_type == chess.KING:
            continue
        attacker_val = PIECE_VALUES[piece.piece_type]
        targets: list[dict[str, Any]] = []
        for target_sq in board.attacks(sq):
            target = board.piece_at(target_sq)
            if target is None or target.color == mover_color:
                continue
            is_king = target.piece_type == chess.KING
            higher_val = PIECE_VALUES[target.piece_type] > attacker_val
            hanging = see(board, target_sq) > 0
            if is_king or higher_val or hanging:
                targets.append(
                    {
                        "piece": PIECE_NAMES[target.piece_type],
                        "square": chess.square_name(target_sq),
                        "is_king": is_king,
                        "value": PIECE_VALUES[target.piece_type],
                        "square_idx": target_sq,
                    }
                )
        if len(targets) >= 2:
            # Verify the forker itself isn't simply taken for free unless checking the king
            attacker_loss = see(board, sq)
            has_king_target = any(t["is_king"] for t in targets)
            if attacker_loss < attacker_val or has_king_target:
                targets.sort(key=lambda t: (-t["value"], t["square_idx"]))
                non_king_targets = [t for t in targets if not t["is_king"]]
                if has_king_target and non_king_targets:
                    estimated_gain = non_king_targets[0]["value"]
                    primary_win_piece = non_king_targets[0]["piece"]
                    primary_win_square = non_king_targets[0]["square"]
                elif len(non_king_targets) >= 2:
                    estimated_gain = non_king_targets[1]["value"]
                    primary_win_piece = non_king_targets[1]["piece"]
                    primary_win_square = non_king_targets[1]["square"]
                elif non_king_targets:
                    estimated_gain = non_king_targets[0]["value"]
                    primary_win_piece = non_king_targets[0]["piece"]
                    primary_win_square = non_king_targets[0]["square"]
                else:
                    estimated_gain = 0
                    primary_win_piece = None
                    primary_win_square = None

                forks.append(
                    {
                        "forker": PIECE_NAMES[piece.piece_type],
                        "square": chess.square_name(sq),
                        "targets": [f"{t['piece']} on {t['square']}" for t in targets],
                        "target_details": [
                            {"piece": t["piece"], "square": t["square"], "is_king": t["is_king"], "value": t["value"]}
                            for t in targets
                        ],
                        "has_king_target": has_king_target,
                        "estimated_gain": estimated_gain,
                        "primary_win_piece": primary_win_piece,
                        "primary_win_square": primary_win_square,
                    }
                )
    return forks


def detect_skewers(
    board: chess.Board, mover_color: chess.Color, focus_square: chess.Square | None = None
) -> list[dict[str, Any]]:
    skewers: list[dict[str, Any]] = []
    squares = [focus_square] if focus_square is not None else list(chess.SQUARES)
    for sq in squares:
        if sq is None:
            continue
        piece = board.piece_at(sq)
        if piece is None or piece.color != mover_color:
            continue
        if piece.piece_type == chess.BISHOP:
            dirs = [(-1, -1), (-1, 1), (1, -1), (1, 1)]
        elif piece.piece_type == chess.ROOK:
            dirs = [(-1, 0), (1, 0), (0, -1), (0, 1)]
        elif piece.piece_type == chess.QUEEN:
            dirs = [
                (-1, -1), (-1, 1), (1, -1), (1, 1),
                (-1, 0), (1, 0), (0, -1), (0, 1),
            ]
        else:
            continue

        sf, sr = chess.square_file(sq), chess.square_rank(sq)
        for df, dr in dirs:
            f, r = sf + df, sr + dr
            found: list[tuple[chess.Square, chess.Piece]] = []
            while 0 <= f < 8 and 0 <= r < 8 and len(found) < 2:
                cur = chess.square(f, r)
                occ = board.piece_at(cur)
                if occ is not None:
                    found.append((cur, occ))
                f += df
                r += dr
            if len(found) == 2:
                (sq1, p1), (sq2, p2) = found
                if p1.color != mover_color and p2.color != mover_color:
                    if PIECE_VALUES[p1.piece_type] > PIECE_VALUES[p2.piece_type] and (
                        p1.piece_type in (chess.KING, chess.QUEEN, chess.ROOK)
                    ):
                        skewers.append(
                            {
                                "skewerer": PIECE_NAMES[piece.piece_type],
                                "square": chess.square_name(sq),
                                "front": f"{PIECE_NAMES[p1.piece_type]} on {chess.square_name(sq1)}",
                                "back": f"{PIECE_NAMES[p2.piece_type]} on {chess.square_name(sq2)}",
                            }
                        )
    return skewers


def detect_discovered_attacks(
    board_before: chess.Board, board_after: chess.Board, move: chess.Move
) -> list[dict[str, Any]]:
    mover_color = board_before.turn
    discoveries: list[dict[str, Any]] = []
    for sq in chess.SQUARES:
        if sq == move.to_square:
            continue
        piece = board_after.piece_at(sq)
        if piece is None or piece.color != mover_color:
            continue
        if piece.piece_type not in (chess.BISHOP, chess.ROOK, chess.QUEEN):
            continue
        before_piece = board_before.piece_at(sq)
        if before_piece is None or before_piece.piece_type != piece.piece_type:
            continue

        new_targets = board_after.attacks(sq) & ~board_before.attacks(sq)
        for target_sq in new_targets:
            target = board_after.piece_at(target_sq)
            if target is None or target.color == mover_color:
                continue
            is_check = target.piece_type == chess.KING
            higher_val = PIECE_VALUES[target.piece_type] > PIECE_VALUES[piece.piece_type]
            undefended = len(board_after.attackers(not mover_color, target_sq)) == 0
            if is_check or higher_val or undefended:
                discoveries.append(
                    {
                        "slider": f"{PIECE_NAMES[piece.piece_type]} on {chess.square_name(sq)}",
                        "target": f"{PIECE_NAMES[target.piece_type]} on {chess.square_name(target_sq)}",
                        "is_check": is_check,
                    }
                )
    return discoveries


def detect_back_rank_threat(
    board: chess.Board, vulnerable_color: chess.Color
) -> dict[str, Any] | None:
    king_sq = board.king(vulnerable_color)
    if king_sq is None:
        return None
    back_rank = 0 if vulnerable_color == chess.WHITE else 7
    escape_rank = 1 if vulnerable_color == chess.WHITE else 6
    if chess.square_rank(king_sq) != back_rank:
        return None

    kf = chess.square_file(king_sq)
    # Only flag when king is tucked near corner or blocked in front by own pawns
    blocked_escape = True
    for df in (-1, 0, 1):
        nf = kf + df
        if 0 <= nf < 8:
            front_sq = chess.square(nf, escape_rank)
            p = board.piece_at(front_sq)
            if p is None or p.color != vulnerable_color or p.piece_type != chess.PAWN:
                blocked_escape = False
                break
    if not blocked_escape:
        return None

    opp = not vulnerable_color
    has_heavy = bool(board.pieces(chess.ROOK, opp) or board.pieces(chess.QUEEN, opp))
    if not has_heavy:
        return None

    return {
        "king_square": chess.square_name(king_sq),
        "color": "white" if vulnerable_color == chess.WHITE else "black",
    }


def _king_castled_and_shield(board: chess.Board, color: chess.Color) -> tuple[bool, int]:
    king_sq = board.king(color)
    if king_sq is None:
        return False, 0
    kf, kr = chess.square_file(king_sq), chess.square_rank(king_sq)
    back_rank = 0 if color == chess.WHITE else 7
    shield_rank = 1 if color == chess.WHITE else 6
    is_castled = kr == back_rank and (kf >= 6 or kf <= 2)
    shield_pawns = 0
    for df in (-1, 0, 1):
        nf = kf + df
        if 0 <= nf < 8:
            p = board.piece_at(chess.square(nf, shield_rank))
            if p is not None and p.color == color and p.piece_type == chess.PAWN:
                shield_pawns += 1
    return is_castled, shield_pawns


def _pawn_structure_counts(board: chess.Board, color: chess.Color) -> dict[str, int]:
    pawns = list(board.pieces(chess.PAWN, color))
    files = [chess.square_file(sq) for sq in pawns]
    doubled = sum(max(0, files.count(f) - 1) for f in set(files))
    isolated = 0
    for sq in pawns:
        f = chess.square_file(sq)
        has_neighbor = any((f - 1 == nf or f + 1 == nf) for nf in files)
        if not has_neighbor:
            isolated += 1

    opp_pawns = list(board.pieces(chess.PAWN, not color))
    passed = 0
    for sq in pawns:
        f, r = chess.square_file(sq), chess.square_rank(sq)
        is_passed = True
        for osq in opp_pawns:
            of, orank = chess.square_file(osq), chess.square_rank(osq)
            if abs(of - f) <= 1:
                if (color == chess.WHITE and orank > r) or (color == chess.BLACK and orank < r):
                    is_passed += 0
                    is_passed = False
                    break
        if is_passed:
            passed += 1

    return {"doubled": doubled, "isolated": isolated, "passed": passed}


def compute_positional_deltas(
    board_before: chess.Board, board_after: chess.Board, mover_color: chess.Color
) -> list[str]:
    notes: list[str] = []

    # King safety
    castled_before, shield_before = _king_castled_and_shield(board_before, mover_color)
    castled_after, shield_after = _king_castled_and_shield(board_after, mover_color)
    if not castled_before and castled_after:
        notes.append("castles the king to safety")
    elif castled_before and shield_after < shield_before:
        notes.append("weakens the pawn shield in front of the castled king")

    lost_castle = (
        board_before.has_castling_rights(mover_color)
        and not board_after.has_castling_rights(mover_color)
        and not castled_after
    )
    if lost_castle:
        notes.append("forfeits castling rights, leaving the king in the center")

    # Pawn structure
    ps_before = _pawn_structure_counts(board_before, mover_color)
    ps_after = _pawn_structure_counts(board_after, mover_color)
    if ps_after["isolated"] > ps_before["isolated"]:
        notes.append("creates an isolated pawn")
    if ps_after["doubled"] > ps_before["doubled"]:
        notes.append("creates doubled pawns")
    if ps_after["passed"] > ps_before["passed"]:
        notes.append("creates a passed pawn")

    # Bishop pair
    b_before = len(board_before.pieces(chess.BISHOP, mover_color))
    b_after = len(board_after.pieces(chess.BISHOP, mover_color))
    if b_before >= 2 and b_after < 2:
        notes.append("gives up the bishop pair")

    # Center control
    ctrl_before = sum(len(board_before.attackers(mover_color, sq)) for sq in CENTER_SQUARES)
    ctrl_after = sum(len(board_after.attackers(mover_color, sq)) for sq in CENTER_SQUARES)
    if ctrl_after >= ctrl_before + 2:
        notes.append("increases control over the central squares")
    elif ctrl_after <= ctrl_before - 2:
        notes.append("reduces central square control")

    # Open file for rooks
    for sq in board_after.pieces(chess.ROOK, mover_color):
        f = chess.square_file(sq)
        own_pawns_on_file = any(
            chess.square_file(p) == f for p in board_after.pieces(chess.PAWN, mover_color)
        )
        opp_pawns_on_file = any(
            chess.square_file(p) == f for p in board_after.pieces(chess.PAWN, not mover_color)
        )
        # Check if this rook just landed on `sq`
        if not board_before.piece_at(sq) == chess.Piece(chess.ROOK, mover_color):
            if not own_pawns_on_file and not opp_pawns_on_file:
                notes.append(f"places a rook on the open {chess.FILE_NAMES[f]}-file")
            elif not own_pawns_on_file:
                notes.append(f"places a rook on the semi-open {chess.FILE_NAMES[f]}-file")

    return notes


def annotate_line(
    board_start: chess.Board, uci_moves: list[str], max_plies: int = 8
) -> dict[str, Any]:
    mover_color = board_start.turn
    start_diff = material_score(board_start, mover_color) - material_score(
        board_start, not mover_color
    )
    b = board_start.copy(stack=False)
    records: list[dict[str, Any]] = []
    san_list: list[str] = []
    ends_in_mate = False
    mate_winner: str | None = None

    for raw_uci in uci_moves[:max_plies]:
        try:
            move = chess.Move.from_uci(raw_uci)
        except ValueError:
            break
        if move not in b.legal_moves:
            break

        move_num = b.fullmove_number
        prefix = f"{move_num}. " if b.turn == chess.WHITE else f"{move_num}... "
        moving_piece = b.piece_at(move.from_square)
        captured_piece = b.piece_at(move.to_square)
        is_en_passant = b.is_en_passant(move)
        san = b.san(move)
        san_list.append(san)

        turn_before = b.turn
        b.push(move)

        is_mate = b.is_checkmate()
        is_check = False if is_mate else b.is_check()
        forks = detect_forks(b, turn_before, focus_square=move.to_square)

        records.append(
            {
                "prefix": prefix,
                "san": san,
                "move": move,
                "turn_before": turn_before,
                "moving_piece": moving_piece,
                "captured_piece": captured_piece,
                "is_en_passant": is_en_passant,
                "is_checkmate": is_mate,
                "is_check": is_check,
                "forks": forks,
            }
        )
        if is_mate:
            ends_in_mate = True
            mate_winner = "white" if turn_before == chess.WHITE else "black"
            break

    steps: list[str] = []
    first_move_fork_win: dict[str, Any] | None = None

    for i, rec in enumerate(records):
        move = rec["move"]
        moving_piece = rec["moving_piece"]
        captured_piece = rec["captured_piece"]
        details: list[str] = []

        if rec["is_en_passant"]:
            details.append("captures pawn en passant")
        elif captured_piece is not None:
            details.append(
                f"captures {PIECE_NAMES[captured_piece.piece_type]} on {chess.square_name(move.to_square)}"
            )
        elif moving_piece is not None:
            details.append(
                f"moves {PIECE_NAMES[moving_piece.piece_type]} to {chess.square_name(move.to_square)}"
            )

        if move.promotion:
            details.append(f"promotes to {PIECE_NAMES[move.promotion]}")

        if rec["is_checkmate"]:
            details.append("delivers checkmate")
        elif rec["is_check"]:
            details.append("gives check")

        forks = rec["forks"]
        if forks:
            fork0 = forks[0]
            forked_squares = {
                t["square"] for t in fork0.get("target_details", []) if not t.get("is_king")
            }
            won_piece: str | None = None
            won_value = 0
            for j in (i + 2, i + 4):
                if j >= len(records):
                    continue
                later = records[j]
                if later["turn_before"] != rec["turn_before"] or later["captured_piece"] is None:
                    continue
                later_cap = later["captured_piece"]
                later_val = PIECE_VALUES[later_cap.piece_type]
                if later_val < 3:
                    continue
                later_to = chess.square_name(later["move"].to_square)
                if later_to in forked_squares or later["move"].from_square == move.to_square:
                    if later_val > won_value:
                        won_value = later_val
                        won_piece = PIECE_NAMES[later_cap.piece_type]

            if i == 0 and won_piece:
                first_move_fork_win = {"piece": won_piece, "value": won_value}

            fork_str = f"forks {_format_list(fork0['targets'][:3])}"
            if won_piece:
                fork_str += f" — winning the {won_piece}"
            details.append(fork_str)

        steps.append(f"{rec['prefix']}{rec['san']} ({', '.join(details)})")

    end_diff = material_score(b, mover_color) - material_score(b, not mover_color)
    net_material_for_mover = end_diff - start_diff

    return {
        "san_line": san_list,
        "steps": steps,
        "net_material_for_mover": net_material_for_mover,
        "ends_in_checkmate": ends_in_mate,
        "mate_winner": mate_winner,
        "first_move_fork_win": first_move_fork_win,
    }


def _describe_played_move(
    board_before: chess.Board,
    move: chess.Move,
    san: str,
    perspective: str = "neutral",
) -> str:
    piece = board_before.piece_at(move.from_square)
    captured = board_before.piece_at(move.to_square)
    side = "White" if board_before.turn == chess.WHITE else "Black"
    is_user = perspective == "user"
    if board_before.is_kingside_castling(move):
        desc = f"You castle kingside ({san})" if is_user else f"{side} castles kingside ({san})"
    elif board_before.is_queenside_castling(move):
        desc = f"You castle queenside ({san})" if is_user else f"{side} castles queenside ({san})"
    elif piece is not None:
        verb = "You play" if is_user else f"{side} plays"
        desc = f"{verb} {san} ({PIECE_NAMES[piece.piece_type]} from {chess.square_name(move.from_square)} to {chess.square_name(move.to_square)})"
    else:
        desc = f"You play {san}" if is_user else f"{side} plays {san}"
    if board_before.is_en_passant(move):
        desc += ", capturing a pawn en passant"
    elif captured is not None:
        desc += f", capturing the {PIECE_NAMES[captured.piece_type]}"
    if move.promotion:
        desc += f" and promoting to a {PIECE_NAMES[move.promotion]}"
    return desc


def extract_move_facts(
    board_before: chess.Board,
    played_move: chess.Move,
    best_move: chess.Move,
    best_line_uci: list[str],
    refutation_line_uci: list[str],
    eval_before_cp: int | None,
    eval_after_cp: int | None,
    mate_before: int | None,
    mate_after: int | None,
    win_prob_loss: float,
    classification: str,
    alternatives: list[dict[str, Any]] | None = None,
    player_color: str | None = None,
) -> dict[str, Any]:
    mover = board_before.turn
    opponent = not mover
    mover_name = "white" if mover == chess.WHITE else "black"
    opp_name = "black" if mover == chess.WHITE else "white"
    mover_cap = "White" if mover == chess.WHITE else "Black"
    normalized_player_color = (player_color or "").strip().lower() or None
    if normalized_player_color not in ("white", "black"):
        normalized_player_color = None
    perspective = _resolve_perspective(mover_name, normalized_player_color)
    mover_poss = "your" if perspective == "user" else ("their" if perspective == "opponent" else f"{mover_cap}'s")

    played_san = board_before.san(played_move)
    best_san = board_before.san(best_move)

    board_after_played = board_before.copy(stack=False)
    board_after_played.push(played_move)

    board_after_best = board_before.copy(stack=False)
    board_after_best.push(best_move)

    phase = game_phase(board_before, board_before.fullmove_number)
    move_desc = _describe_played_move(board_before, played_move, played_san, perspective=perspective)

    # Tactical state after played move
    hanging_own = find_hanging_pieces(board_after_played, mover)
    hanging_opp_before = find_hanging_pieces(board_before, opponent)
    hanging_opp_after = find_hanging_pieces(board_after_played, opponent)
    pins_on_own = detect_pins(board_after_played, mover)
    back_rank_own = detect_back_rank_threat(board_after_played, mover)
    positional_notes = compute_positional_deltas(board_before, board_after_played, mover)

    # Check if opponent's first refutation move immediately creates a fork, skewer, pin, or discovery
    opp_forks_in_refutation: list[dict[str, Any]] = []
    opp_skewers_in_refutation: list[dict[str, Any]] = []
    opp_discoveries_in_refutation: list[dict[str, Any]] = []
    if refutation_line_uci:
        try:
            ref_move = chess.Move.from_uci(refutation_line_uci[0])
            if ref_move in board_after_played.legal_moves:
                b_ref1 = board_after_played.copy(stack=False)
                b_ref1.push(ref_move)
                opp_forks_in_refutation = detect_forks(b_ref1, opponent, focus_square=ref_move.to_square)
                opp_skewers_in_refutation = detect_skewers(b_ref1, opponent, focus_square=ref_move.to_square)
                opp_discoveries_in_refutation = detect_discovered_attacks(
                    board_after_played, b_ref1, ref_move
                )
        except ValueError:
            pass

    # Refutation & Best Line walkthroughs
    refutation_walk = annotate_line(board_after_played, refutation_line_uci, max_plies=8)
    best_walk = annotate_line(board_before, best_line_uci, max_plies=8)

    if opp_forks_in_refutation and refutation_walk.get("first_move_fork_win"):
        fw = refutation_walk["first_move_fork_win"]
        opp_forks_in_refutation[0]["won_piece"] = fw["piece"]
        opp_forks_in_refutation[0]["won_value"] = fw["value"]

    # Best move tactical bonuses
    best_forks = detect_forks(board_after_best, mover, focus_square=best_move.to_square)
    best_skewers = detect_skewers(board_after_best, mover, focus_square=best_move.to_square)
    best_discoveries = detect_discovered_attacks(board_before, board_after_best, best_move)
    best_pins = detect_pins(board_after_best, opponent)
    best_positional = compute_positional_deltas(board_before, board_after_best, mover)

    tags: list[str] = []
    ranked_issues: list[tuple[int, str]] = []

    # Missed forced mate
    mover_had_mate = (
        mate_before is not None
        and ((mover == chess.WHITE and mate_before > 0) or (mover == chess.BLACK and mate_before < 0))
    )
    mover_still_has_mate = (
        mate_after is not None
        and ((mover == chess.WHITE and mate_after > 0) or (mover == chess.BLACK and mate_after < 0))
    )
    opp_got_mate = (
        mate_after is not None
        and ((mover == chess.WHITE and mate_after < 0) or (mover == chess.BLACK and mate_after > 0))
    )

    if mover_had_mate and not mover_still_has_mate:
        mate_len = abs(mate_before)
        tags.append(f"missed_mate_in_{mate_len}")
        ranked_issues.append((1000, f"misses a forced checkmate in {mate_len} starting with {best_san}"))

    if opp_got_mate and mate_after is not None:
        mate_len = abs(mate_after)
        tags.append(f"allows_mate_in_{mate_len}")
        ranked_issues.append((1000, f"walks into a forced checkmate in {mate_len}"))

    for f in opp_forks_in_refutation:
        tags.append("allows_fork")
        fork_val = f.get("won_value") or f.get("estimated_gain") or 3
        targets_str = _format_list(f["targets"][:3])
        if f.get("won_piece"):
            issue_text = (
                f"allows a {f['forker']} fork on {f['square']} hitting {targets_str}, winning {mover_poss} {f['won_piece']}"
            )
        else:
            issue_text = f"allows a {f['forker']} fork on {f['square']} hitting {targets_str}"
        ranked_issues.append((100 + fork_val * 10, issue_text))

    for s in opp_skewers_in_refutation:
        tags.append("allows_skewer")
        back_piece_name = s["back"].split(" on ")[0]
        back_piece_type = next((k for k, v in PIECE_NAMES.items() if v == back_piece_name), None)
        skewer_val = PIECE_VALUES[back_piece_type] if back_piece_type is not None else 4
        ranked_issues.append(
            (100 + skewer_val * 10, f"allows a {s['skewerer']} skewer on {s['square']} against {s['front']} and {s['back']}")
        )

    for d in opp_discoveries_in_refutation:
        tags.append("allows_discovered_attack")
        kind = "discovered check" if d["is_check"] else "discovered attack"
        prio = 160 if d["is_check"] else 120
        ranked_issues.append((prio, f"allows a {kind} from the {d['slider']} onto the {d['target']}"))

    for h in hanging_own[:2]:
        if h["piece"] == "pawn" and any(
            f["square"] == h["square"] and (f.get("won_value") or f.get("estimated_gain") or 0) >= 3
            for f in opp_forks_in_refutation
        ):
            continue
        tags.append(f"leaves_{h['piece']}_on_{h['square']}_hanging")
        status = "unprotected" if h["undefended"] else "lightly defended"
        ranked_issues.append(
            (
                50 + h["see_loss"] * 10,
                f"leaves {mover_poss} {h['piece']} on {h['square']} {status} (losing about {h['see_loss']} point(s) of material)",
            )
        )

    for p in pins_on_own[:2]:
        tags.append(f"pinned_{p['pinned_piece']}_on_{p['pinned_square']}")
        ranked_issues.append(
            (
                75,
                f"leaves the {p['pinned_piece']} on {p['pinned_square']} pinned to the king by the {p['pinner_piece']} on {p['pinner_square']}",
            )
        )

    if back_rank_own is not None and (opp_got_mate or win_prob_loss >= 10.0):
        tags.append("back_rank_vulnerability")
        ranked_issues.append(
            (85, f"leaves the king on {back_rank_own['king_square']} vulnerable on the back rank")
        )

    # Check missed free capture that was available before the move
    if best_move != played_move and hanging_opp_before:
        best_cap = board_before.piece_at(best_move.to_square)
        if best_cap is not None and any(
            h["square"] == chess.square_name(best_move.to_square) for h in hanging_opp_before
        ):
            tags.append(f"missed_capturing_{PIECE_NAMES[best_cap.piece_type]}")
            ranked_issues.append(
                (
                    50 + PIECE_VALUES[best_cap.piece_type] * 10,
                    f"misses capturing the vulnerable {PIECE_NAMES[best_cap.piece_type]} on {chess.square_name(best_move.to_square)} with {best_san}",
                )
            )

    ranked_issues.sort(key=lambda item: -item[0])
    issues = [text for _, text in ranked_issues]

    # If opponent had hanging piece after played move (i.e. didn't lose material directly, maybe missed better move)
    if not issues and refutation_walk["net_material_for_mover"] > 0:
        # From opponent's perspective, opponent gains material
        opp_gain = refutation_walk["net_material_for_mover"]
        tags.append("loses_material_in_tactics")
        issues.append(f"allows {opp_name} to win {opp_gain} point(s) of material in the sequence")

    if not issues and positional_notes:
        issues.extend(positional_notes[:2])

    # Best move reasons
    best_reasons: list[str] = []
    if best_forks:
        best_reasons.append(f"creates a fork attacking {_format_list(best_forks[0]['targets'][:3])}")
    if best_skewers:
        best_reasons.append(f"sets up a skewer hitting {best_skewers[0]['front']} and {best_skewers[0]['back']}")
    if best_discoveries:
        best_reasons.append(f"unleashes a discovered attack on the {best_discoveries[0]['target']}")
    if best_pins:
        best_reasons.append(
            f"pins the opponent's {best_pins[0]['pinned_piece']} on {best_pins[0]['pinned_square']}"
        )
    if best_walk["ends_in_checkmate"]:
        best_reasons.append("forces checkmate")
    elif best_walk["net_material_for_mover"] > 0:
        best_reasons.append(f"wins ~{best_walk['net_material_for_mover']} pawn(s) of material")
    if best_positional:
        best_reasons.extend(best_positional[:2])

    # Check if there is a simpler human alternative within ~35cp of best move
    human_alt = None
    if alternatives and len(alternatives) > 1:
        top = alternatives[0]
        for alt in alternatives[1:]:
            if alt["move_uci"] == best_move.uci():
                continue
            if top.get("eval_cp") is not None and alt.get("eval_cp") is not None:
                diff = abs(top["eval_cp"] - alt["eval_cp"])
                if diff <= 35:
                    human_alt = {
                        "move_san": alt["move_san"],
                        "eval_cp": alt["eval_cp"],
                        "diff_cp": diff,
                    }
                    break

    facts: dict[str, Any] = {
        "phase": phase,
        "mover": mover_name,
        "player_color": normalized_player_color,
        "perspective": perspective,
        "perspective_version": PERSPECTIVE_VERSION,
        "played_san": played_san,
        "best_san": best_san,
        "classification": classification,
        "win_prob_loss": round(win_prob_loss, 1),
        "move_description": move_desc,
        "summary_tags": tags,
        "played_move_issues": issues,
        "positional_notes": positional_notes,
        "hanging_own_pieces": hanging_own,
        "hanging_opponent_pieces_after": hanging_opp_after,
        "pins_on_own": pins_on_own,
        "opp_forks_in_refutation": opp_forks_in_refutation,
        "refutation_walkthrough": refutation_walk,
        "best_move_walkthrough": best_walk,
        "best_move_reasons": best_reasons,
        "human_alternative": human_alt,
    }
    facts["deterministic_explanation"] = build_deterministic_explanation(facts)
    return facts


def build_deterministic_explanation(facts: dict[str, Any]) -> dict[str, str]:
    played_san = facts["played_san"]
    best_san = facts["best_san"]
    cls = facts["classification"]
    issues = facts.get("played_move_issues") or []
    ref_walk = facts.get("refutation_walkthrough") or {}
    best_walk = facts.get("best_move_walkthrough") or {}
    best_reasons = facts.get("best_move_reasons") or []
    loss = facts.get("win_prob_loss", 0)

    mover_name = facts.get("mover") or "white"
    mover_cap = "White" if mover_name == "white" else "Black"
    opp_cap = "Black" if mover_name == "white" else "White"
    perspective = facts.get("perspective") or _resolve_perspective(mover_name, facts.get("player_color"))

    mover_poss = "your" if perspective == "user" else ("their" if perspective == "opponent" else f"{mover_cap}'s")
    solid_poss = "your" if perspective == "user" else f"{mover_cap}'s"
    opp_subj_cap = "Your opponent" if perspective == "user" else ("You" if perspective == "opponent" else opp_cap)
    opp_subj_low = "your opponent" if perspective == "user" else ("you" if perspective == "opponent" else opp_cap)
    opp_comes_out = (
        "your opponent comes out"
        if perspective == "user"
        else ("you come out" if perspective == "opponent" else f"{opp_cap} comes out")
    )

    if cls in ("Brilliant", "Great", "Best", "Excellent", "Good", "Book"):
        if cls == "Brilliant":
            headline = f"Brilliant sacrifice! {played_san} finds a winning tactical idea"
            lesson = "Look for bold sacrifices when opponent pieces are overloaded or the king is exposed."
        elif cls == "Great":
            headline = f"Great move! {played_san} is the only move that keeps control"
            lesson = "In sharp positions, calculate carefully to find the single move that holds or wins."
        else:
            headline = f"{played_san} is a strong {facts['phase']} move"
            lesson = "Keep checking forcing responses and piece coordination on every turn."
        why = f"{facts['move_description']}."
        if best_reasons:
            why += f" It {' and '.join(best_reasons[:2])}."
        leads = (
            "Continuation: " + " → ".join(best_walk.get("steps", [])[:4])
            if best_walk.get("steps")
            else f"Keeps {solid_poss} position solid with no tactical weaknesses."
        )
        instead = f"{played_san} already matches the top engine choice."
        return {
            "headline": headline,
            "why_it_hurts": why,
            "what_it_leads_to": leads,
            "what_to_play_instead": instead,
            "learning_moment": lesson,
        }

    # Mistake / Blunder / Inaccuracy / Missed Win
    opp_forks = facts.get("opp_forks_in_refutation") or []
    if issues:
        if opp_forks and "allows a " in issues[0] and "fork" in issues[0]:
            f0 = opp_forks[0]
            if f0.get("won_piece"):
                headline = f"{played_san} allows a {f0['forker']} fork winning {mover_poss} {f0['won_piece']}"
            else:
                headline = f"{played_san} allows a {f0['forker']} fork on {f0['square']}"
        else:
            headline = f"{played_san} {issues[0]}"
            if len(headline) > 96:
                headline = f"{cls}: {played_san} loses the advantage"
        why = f"{facts['move_description']}, which " + "; ".join(issues[:2]) + "."
    else:
        headline = f"{cls}: {played_san} misses a stronger option ({best_san})"
        why = f"{facts['move_description']}. This gives {opp_subj_low} more counterplay than {best_san}."

    ref_steps = ref_walk.get("steps") or []
    if ref_steps:
        if perspective == "opponent":
            leads = "You can punish this with: " + " → ".join(ref_steps[:4]) + "."
        else:
            leads = f"{opp_subj_cap} can reply with: " + " → ".join(ref_steps[:4]) + "."
        if ref_walk.get("ends_in_checkmate"):
            leads += " This leads to checkmate."
        elif ref_walk.get("net_material_for_mover", 0) > 0:
            leads += f" By the end, {opp_comes_out} {ref_walk['net_material_for_mover']} point(s) of material ahead."
    else:
        leads = f"{opp_subj_cap} can immediately take the initiative and create threats."

    best_steps = best_walk.get("steps") or []
    if perspective == "user":
        instead = f"Play {best_san}"
    elif perspective == "opponent":
        instead = f"{mover_cap}'s best move was {best_san}"
    else:
        instead = f"Best was {best_san}"
    if best_reasons:
        instead += f", which {' and '.join(best_reasons[:2])}"
    if best_steps:
        instead += f". A strong follow-up is: {' → '.join(best_steps[:4])}."
    else:
        instead += "."

    human_alt = facts.get("human_alternative")
    if human_alt:
        instead += f" (Another practical option is {human_alt['move_san']}.)"

    tags = facts.get("summary_tags") or []
    tactical_tag = "allows_fork" in tags or "allows_skewer" in tags or "allows_discovered_attack" in tags
    leads_with_tactic = bool(issues and issues[0].startswith("allows a "))
    if perspective == "opponent":
        if tactical_tag and (leads_with_tactic or not any("hanging" in t for t in tags)):
            lesson = "Watch for opponent mistakes that allow checks, captures, and double-attacks."
        elif any("hanging" in t for t in tags):
            lesson = "Scan for unprotected opponent pieces right away so you can punish hanging material."
        elif any("missed_mate" in t for t in tags):
            lesson = "When the opponent misses a mate threat, stay alert and shore up your king safety."
        elif any("back_rank" in t for t in tags):
            lesson = "Watch for back-rank weaknesses on the opponent's side—forcing checks can win on the spot."
        else:
            lesson = f"In the {facts['phase']}, look for tactical ways to punish opponent inaccuracies and seize the initiative."
    else:
        if tactical_tag and (leads_with_tactic or not any("hanging" in t for t in tags)):
            lesson = "Always check your opponent's checks, captures, and double-attacks before moving."
        elif any("hanging" in t for t in tags):
            lesson = "Before moving, scan your pieces and make sure none are left unprotected."
        elif any("missed_mate" in t for t in tags):
            lesson = "When the enemy king is exposed, look for checks and checkmate patterns first."
        elif any("back_rank" in t for t in tags):
            lesson = "Watch out for back-rank mates—give your king an escape square or keep a rook guarding the back rank."
        else:
            lesson = f"In the {facts['phase']}, ask how your opponent will respond before committing to your move."

    return {
        "headline": headline,
        "why_it_hurts": why,
        "what_it_leads_to": leads,
        "what_to_play_instead": instead,
        "learning_moment": lesson,
    }
