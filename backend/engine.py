from __future__ import annotations

import atexit
import hashlib
import math
import random
import threading
from typing import Any, Callable

import chess
import chess.engine
import chess.pgn

from backend.chess_facts import extract_move_facts
from backend.config import settings
from backend.importers import parse_pgn
from backend.models import EngineLine, GameReview, MoveAnalysis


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
) -> str:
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


class StockfishAnalyzer:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._engine: chess.engine.SimpleEngine | None = None
        self._engine_path: str | None = None
        self._pos_cache: dict[tuple[str, int, int], dict[str, Any]] = {}
        atexit.register(self.close)

    def _get_engine(self) -> chess.engine.SimpleEngine:
        path = settings.stockfish_path or settings.reload_stockfish_path()
        if not path:
            raise RuntimeError(
                "Stockfish binary not found. Install it with 'brew install stockfish' or set STOCKFISH_PATH."
            )
        if self._engine is None or self._engine_path != path:
            self.close()
            engine = chess.engine.SimpleEngine.popen_uci(path)
            engine.configure(
                {
                    "Threads": settings.stockfish_threads,
                    "Hash": settings.stockfish_hash_mb,
                }
            )
            self._engine = engine
            self._engine_path = path
        return self._engine

    def close(self) -> None:
        if self._engine is not None:
            try:
                self._engine.quit()
            except Exception:
                pass
            self._engine = None
            self._engine_path = None

    def _analyse_position(
        self,
        engine: chess.engine.SimpleEngine,
        board: chess.Board,
        depth: int,
        multipv: int = 1,
        time_limit: float = 1.0,
    ) -> list[dict[str, Any]]:
        if board.is_game_over():
            if board.is_checkmate():
                mate_val = -0 if board.turn == chess.WHITE else 0
                # Positive mate for White if Black is checkmated, negative if White is checkmated
                wp = 100.0 if board.turn == chess.BLACK else 0.0
                cp = 10000 if wp == 100.0 else -10000
                return [{"cp": cp, "mate": mate_val, "pv": []}]
            return [{"cp": 0, "mate": None, "pv": []}]

        raw = engine.analyse(
            board,
            chess.engine.Limit(depth=depth, time=time_limit),
            multipv=multipv,
        )
        items = raw if isinstance(raw, list) else [raw]
        parsed: list[dict[str, Any]] = []
        for info in items:
            cp, mate = _extract_score(info)
            parsed.append(
                {
                    "cp": cp,
                    "mate": mate,
                    "pv": list(info.get("pv") or []),
                }
            )
        return parsed

    def analyze_game(
        self,
        pgn_text: str,
        player_username: str | None = None,
        player_color: str | None = None,
        depth: int | None = None,
        progress_cb: Callable[[int, int, str], None] | None = None,
    ) -> GameReview:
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
        total_plies = len(mainline)
        game_hash = hashlib.sha256(f"{pgn_text.strip()}|d={target_depth}".encode()).hexdigest()[:24]

        board = game.board()
        positions_before: list[chess.Board] = []
        for move in mainline:
            positions_before.append(board.copy(stack=False))
            board.push(move)
        final_board = board.copy(stack=False)

        with self._lock:
            engine = self._get_engine()

            # Pass 1: Evaluate all N+1 board states once each (reusing post-move eval as next pre-move eval)
            evals: list[dict[str, Any]] = []
            all_boards = positions_before + [final_board]
            for idx, b in enumerate(all_boards):
                if progress_cb:
                    progress_cb(idx, total_plies + 1, "Evaluating positions with Stockfish")
                res = self._analyse_position(
                    engine, b, depth=target_depth, multipv=1, time_limit=0.9
                )[0]
                evals.append(res)

            # Build initial move list & identify moves needing deeper MultiPV pass
            prelim: list[dict[str, Any]] = []
            for idx, move in enumerate(mainline):
                b_before = positions_before[idx]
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
                    }
                )

            # Pass 2: Deep MultiPV=3 on non-trivial errors + top swings
            pass2_indices = {
                p["idx"]
                for p in prelim
                if p["cls"] in ("Inaccuracy", "Mistake", "Blunder", "Missed Win")
            }
            # Cap Pass 2 to at most 14 plies so even very messy blitz games finish quickly
            if len(pass2_indices) > 14:
                sorted_err = sorted(
                    [p for p in prelim if p["idx"] in pass2_indices],
                    key=lambda x: -x["win_loss"],
                )
                pass2_indices = {p["idx"] for p in sorted_err[:14]}

            deep_depth = min(20, target_depth + 2)
            sorted_p2 = sorted(pass2_indices)
            moves_out: list[MoveAnalysis] = []

            for p in prelim:
                idx = p["idx"]
                b_before = p["b_before"]
                b_after = p["b_after"]
                move = p["move"]
                pre = p["pre"]
                post = p["post"]
                cls = p["cls"]
                win_loss = p["win_loss"]

                alternatives: list[EngineLine] = []
                best_pv = pre["pv"]
                refutation_pv = post["pv"]

                if idx in pass2_indices:
                    if progress_cb:
                        pos = sorted_p2.index(idx) + 1
                        progress_cb(
                            pos,
                            max(1, len(sorted_p2)),
                            f"Deep-analyzing critical position {pos}/{len(sorted_p2)}",
                        )
                    multi = self._analyse_position(
                        engine, b_before, depth=deep_depth, multipv=3, time_limit=1.4
                    )
                    if multi and multi[0]["pv"]:
                        best_pv = multi[0]["pv"]
                        pre = multi[0]
                    for rank_i, line in enumerate(multi, start=1):
                        if not line["pv"]:
                            continue
                        lsan, luci = _pv_to_san(b_before, line["pv"], max_plies=6)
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
                    ref_res = self._analyse_position(
                        engine, b_after, depth=deep_depth, multipv=1, time_limit=1.2
                    )[0]
                    if ref_res["pv"]:
                        refutation_pv = ref_res["pv"]
                        post = ref_res

                best_move = best_pv[0] if best_pv else move
                best_san = b_before.san(best_move)
                best_line_san, best_line_uci = _pv_to_san(b_before, best_pv, max_plies=8)
                ref_line_san, ref_line_uci = _pv_to_san(b_after, refutation_pv, max_plies=8)

                # Recompute win_prob & accuracy after possible deep refinement
                wp_before_w = win_prob_white(pre["cp"], pre["mate"], b_before)
                wp_after_w = win_prob_white(post["cp"], post["mate"], b_after)
                mover_is_white = b_before.turn == chess.WHITE
                mover_wp_before = wp_before_w if mover_is_white else 100.0 - wp_before_w
                mover_wp_after = wp_after_w if mover_is_white else 100.0 - wp_after_w
                if move == best_move:
                    win_loss = 0.0
                else:
                    win_loss = max(0.0, mover_wp_before - mover_wp_after)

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

        # Pick up to 8 Critical Moments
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
        critical_plies = sorted(m.ply for m in critical_candidates[:8])
        critical_set = set(critical_plies)
        for m in moves_out:
            m.is_critical = m.ply in critical_set

        w_accs = [m.accuracy for m in moves_out if m.color == "white"]
        b_accs = [m.accuracy for m in moves_out if m.color == "black"]
        white_accuracy = round(sum(w_accs) / len(w_accs), 1) if w_accs else 100.0
        black_accuracy = round(sum(b_accs) / len(b_accs), 1) if b_accs else 100.0

        return GameReview(
            game_id=game_hash[:12],
            game_hash=game_hash,
            headers=headers,
            player_color=resolved_color,  # type: ignore[arg-type]
            white_accuracy=white_accuracy,
            black_accuracy=black_accuracy,
            critical_plies=critical_plies,
            moves=moves_out,
        )

    def evaluate_what_if(
        self,
        fen: str,
        candidate_move_str: str,
        actual_move_uci: str | None = None,
    ) -> dict[str, Any]:
        board = chess.Board(fen)
        raw = (candidate_move_str or "").strip()
        move: chess.Move | None = None

        try:
            move = board.parse_san(raw)
        except ValueError:
            try:
                cand = chess.Move.from_uci(raw)
                if cand in board.legal_moves:
                    move = cand
            except ValueError:
                move = None

        if move is None or move not in board.legal_moves:
            return {
                "legal": False,
                "error": f"'{candidate_move_str}' is not a legal move in this position.",
            }

        cand_san = board.san(move)
        board_after = board.copy(stack=False)
        board_after.push(move)

        depth = min(18, settings.stockfish_depth)
        with self._lock:
            engine = self._get_engine()
            multi = self._analyse_position(engine, board, depth=depth, multipv=2, time_limit=1.2)
            post = self._analyse_position(engine, board_after, depth=depth, multipv=1, time_limit=1.2)[0]

        pre = multi[0]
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

        alt_dicts = []
        for rank_i, line in enumerate(multi, start=1):
            if not line["pv"]:
                continue
            lsan, luci = _pv_to_san(board, line["pv"], max_plies=6)
            alt_dicts.append(
                {
                    "rank": rank_i,
                    "move_san": lsan[0],
                    "move_uci": luci[0],
                    "eval_cp": line["cp"],
                    "mate": line["mate"],
                    "line_san": lsan,
                    "line_uci": luci,
                }
            )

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

    def evaluate_position(
        self, fen: str, depth: int = 14, multipv: int = 3
    ) -> dict[str, Any]:
        board = chess.Board(fen)
        bounded_depth = max(6, min(20, depth))
        bounded_pv = max(1, min(5, multipv))
        cache_key = (board.fen(), bounded_depth, bounded_pv)
        if cache_key in self._pos_cache:
            return self._pos_cache[cache_key]

        if board.is_game_over():
            outcome = board.outcome()
            if board.is_checkmate():
                winner = "White" if board.turn == chess.BLACK else "Black"
                outcome_text = f"Checkmate — {winner} wins"
                cp = 10000 if board.turn == chess.BLACK else -10000
                mate = 0
            elif board.is_stalemate():
                outcome_text = "Draw by stalemate"
                cp, mate = 0, None
            elif outcome is not None:
                outcome_text = f"Game over ({outcome.termination.name.replace('_', ' ').title()})"
                cp, mate = 0, None
            else:
                outcome_text = "Game over"
                cp, mate = 0, None
            result = {
                "fen": board.fen(),
                "turn": "white" if board.turn == chess.WHITE else "black",
                "eval_cp": cp,
                "mate": mate,
                "win_prob_white": round(win_prob_white(cp, mate, board), 2),
                "lines": [],
                "is_game_over": True,
                "outcome_text": outcome_text,
            }
            return result

        with self._lock:
            engine = self._get_engine()
            multi = self._analyse_position(
                engine, board, depth=bounded_depth, multipv=bounded_pv, time_limit=0.6
            )

        lines: list[dict[str, Any]] = []
        for rank_i, line in enumerate(multi, start=1):
            if not line["pv"]:
                continue
            lsan, luci = _pv_to_san(board, line["pv"], max_plies=6)
            lines.append(
                {
                    "rank": rank_i,
                    "move_san": lsan[0],
                    "move_uci": luci[0],
                    "eval_cp": line["cp"],
                    "mate": line["mate"],
                    "line_san": lsan,
                    "line_uci": luci,
                }
            )

        top = multi[0] if multi else {"cp": 0, "mate": None}
        result = {
            "fen": board.fen(),
            "turn": "white" if board.turn == chess.WHITE else "black",
            "eval_cp": top["cp"],
            "mate": top["mate"],
            "win_prob_white": round(win_prob_white(top["cp"], top["mate"], board), 2),
            "lines": lines,
            "is_game_over": False,
            "outcome_text": None,
        }
        if len(self._pos_cache) >= 500:
            self._pos_cache.pop(next(iter(self._pos_cache)))
        self._pos_cache[cache_key] = result
        return result

    def play_bot_move(self, fen: str, elo: int | None = 1000) -> dict[str, Any]:
        board = chess.Board(fen)
        if board.is_game_over():
            ev = self.evaluate_position(board.fen())
            return {
                "game_over": True,
                "outcome_text": ev["outcome_text"],
                "eval_after": ev,
            }

        chosen: chess.Move | None = None
        with self._lock:
            engine = self._get_engine()
            if elo is None or elo >= 3200:
                res = engine.play(board, chess.engine.Limit(depth=14, time=0.4))
                chosen = res.move
            elif elo >= 1320:
                try:
                    engine.configure({"UCI_LimitStrength": True, "UCI_Elo": int(elo)})
                    res = engine.play(board, chess.engine.Limit(depth=12, time=0.25))
                    chosen = res.move
                finally:
                    engine.configure({"UCI_LimitStrength": False})
            else:
                legal_count = board.legal_moves.count()
                multi = self._analyse_position(
                    engine, board, depth=6, multipv=min(6, max(1, legal_count)), time_limit=0.15
                )
                candidates: list[tuple[chess.Move, int, int | None]] = []
                for line in multi:
                    pv = line.get("pv") or []
                    if not pv:
                        continue
                    cp_w = line["cp"] if line["cp"] is not None else 0
                    mate_w = line["mate"]
                    score_mover = cp_w if board.turn == chess.WHITE else -cp_w
                    mate_mover = (
                        mate_w
                        if mate_w is None
                        else (mate_w if board.turn == chess.WHITE else -mate_w)
                    )
                    candidates.append((pv[0], score_mover, mate_mover))

                if candidates:
                    non_mate1 = [c for c in candidates if c[2] != -1]
                    pool = non_mate1 if (elo >= 900 and non_mate1) else candidates
                    best_score = max(c[1] for c in pool)
                    clamped_elo = max(400, min(1319, int(elo)))
                    temp = 260.0 - ((clamped_elo - 400) / 920.0) * 215.0
                    weights = [
                        math.exp(-max(0, best_score - c[1]) / max(20.0, temp))
                        for c in pool
                    ]
                    chosen = random.choices([c[0] for c in pool], weights=weights, k=1)[0]

        if chosen is None or chosen not in board.legal_moves:
            chosen = next(iter(board.legal_moves))

        bot_san = board.san(chosen)
        board_after = board.copy(stack=False)
        board_after.push(chosen)
        eval_after = self.evaluate_position(board_after.fen(), depth=14, multipv=3)

        return {
            "game_over": False,
            "bot_move_san": bot_san,
            "bot_move_uci": chosen.uci(),
            "fen_after": board_after.fen(),
            "elo_used": elo,
            "eval_after": eval_after,
        }

    def apply_sandbox_move(
        self,
        fen: str,
        move_str: str,
        bot_reply: bool = False,
        bot_elo: int | None = 1000,
    ) -> dict[str, Any]:
        board = chess.Board(fen)
        raw = (move_str or "").strip()
        move: chess.Move | None = None
        try:
            move = board.parse_san(raw)
        except ValueError:
            try:
                cand = chess.Move.from_uci(raw)
                if cand in board.legal_moves:
                    move = cand
            except ValueError:
                move = None

        if move is None or move not in board.legal_moves:
            return {
                "legal": False,
                "error": f"'{move_str}' is not a legal move in this position.",
            }

        move_san = board.san(move)
        board_after = board.copy(stack=False)
        board_after.push(move)
        eval_after = self.evaluate_position(board_after.fen(), depth=14, multipv=3)

        reply_data: dict[str, Any] | None = None
        if bot_reply and not board_after.is_game_over():
            reply_data = self.play_bot_move(board_after.fen(), elo=bot_elo)

        return {
            "legal": True,
            "move_san": move_san,
            "move_uci": move.uci(),
            "fen_after": board_after.fen(),
            "eval_after": eval_after,
            "bot_reply": reply_data,
        }


analyzer = StockfishAnalyzer()
