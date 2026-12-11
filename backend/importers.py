from __future__ import annotations

import datetime as dt
import hashlib
import io
import json
import re
from typing import Any

import chess.pgn
import httpx

from backend.models import GameListItem

CHESSCOM_USER_AGENT = "ChessCoachLocal/1.0 (https://github.com/ike0162/chess-coach)"


def _extract_opening_from_headers(headers: dict[str, str]) -> str:
    if headers.get("Opening"):
        return headers["Opening"]
    eco_url = headers.get("ECOUrl", "")
    if eco_url:
        slug = eco_url.rstrip("/").split("/")[-1]
        slug = re.sub(r"-\d+(\.\.\.)?.*$", "", slug)
        return slug.replace("-", " ").strip()
    return headers.get("ECO", "")


def parse_pgn(pgn_text: str) -> tuple[dict[str, str], chess.pgn.Game]:
    cleaned = (pgn_text or "").strip()
    if not cleaned:
        raise ValueError("PGN is empty.")
    game = chess.pgn.read_game(io.StringIO(cleaned))
    if game is None:
        raise ValueError("Could not parse valid PGN data.")
    moves = list(game.mainline_moves())
    if not moves:
        raise ValueError("PGN contains no moves.")
    headers = {str(k): str(v) for k, v in game.headers.items()}
    return headers, game


def parse_chesscom_archive_games(
    archive_json: dict[str, Any], limit: int = 25
) -> list[GameListItem]:
    raw_games = archive_json.get("games") or []
    items: list[GameListItem] = []
    for g in reversed(raw_games):
        if g.get("rules", "chess") != "chess":
            continue
        pgn = (g.get("pgn") or "").strip()
        if not pgn:
            continue
        white_obj = g.get("white") or {}
        black_obj = g.get("black") or {}
        end_ts = g.get("end_time")
        date_str = (
            dt.datetime.fromtimestamp(end_ts, tz=dt.timezone.utc).strftime("%Y-%m-%d")
            if isinstance(end_ts, (int, float))
            else ""
        )
        white_res = white_obj.get("result", "")
        black_res = black_obj.get("result", "")
        if white_res == "win":
            result = "1-0"
        elif black_res == "win":
            result = "0-1"
        elif white_res or black_res:
            result = "1/2-1/2"
        else:
            result = "*"

        opening = ""
        try:
            headers, _ = parse_pgn(pgn)
            opening = _extract_opening_from_headers(headers)
            if result == "*" and headers.get("Result"):
                result = headers["Result"]
        except ValueError:
            pass

        url = g.get("url", "")
        game_id = url.rstrip("/").split("/")[-1] if url else hashlib.sha1(pgn.encode()).hexdigest()[:12]
        items.append(
            GameListItem(
                id=f"chesscom-{game_id}",
                source="chesscom",
                url=url,
                white=white_obj.get("username", "White"),
                black=black_obj.get("username", "Black"),
                white_elo=white_obj.get("rating"),
                black_elo=black_obj.get("rating"),
                result=result,
                time_control=str(g.get("time_class") or g.get("time_control") or ""),
                date=date_str,
                opening=opening,
                pgn=pgn,
            )
        )
        if len(items) >= limit:
            break
    return items


async def fetch_chesscom_games(username: str, limit: int = 25) -> list[GameListItem]:
    clean_user = username.strip().lower()
    if not clean_user:
        raise ValueError("Username cannot be empty.")

    headers = {"User-Agent": CHESSCOM_USER_AGENT, "Accept": "application/json"}
    async with httpx.AsyncClient(timeout=15.0, headers=headers) as client:
        arch_resp = await client.get(
            f"https://api.chess.com/pub/player/{clean_user}/games/archives"
        )
        if arch_resp.status_code == 404:
            raise ValueError(f"Chess.com user '{username}' not found.")
        arch_resp.raise_for_status()
        archives = arch_resp.json().get("archives") or []
        if not archives:
            return []

        collected: list[GameListItem] = []
        # Check newest archives first (up to 3 months back) until we reach limit
        for archive_url in reversed(archives[-3:]):
            resp = await client.get(archive_url)
            if resp.status_code != 200:
                continue
            batch = parse_chesscom_archive_games(resp.json(), limit=limit - len(collected))
            collected.extend(batch)
            if len(collected) >= limit:
                break
        return collected[:limit]


def parse_lichess_ndjson(ndjson_text: str, limit: int = 25) -> list[GameListItem]:
    items: list[GameListItem] = []
    for line in ndjson_text.splitlines():
        line = line.strip()
        if not line:
            continue
        g = json.loads(line)
        if g.get("variant", "standard") != "standard":
            continue
        pgn = (g.get("pgn") or "").strip()
        if not pgn:
            continue
        players = g.get("players") or {}
        w = players.get("white") or {}
        b = players.get("black") or {}
        w_user = (w.get("user") or {}).get("name") or "White"
        b_user = (b.get("user") or {}).get("name") or "Black"

        winner = g.get("winner")
        status = g.get("status", "")
        if winner == "white":
            result = "1-0"
        elif winner == "black":
            result = "0-1"
        elif status in {"draw", "stalemate", "repetition", "insufficientMaterial"}:
            result = "1/2-1/2"
        else:
            result = "*"

        created_ms = g.get("createdAt")
        date_str = (
            dt.datetime.fromtimestamp(created_ms / 1000.0, tz=dt.timezone.utc).strftime("%Y-%m-%d")
            if isinstance(created_ms, (int, float))
            else ""
        )
        opening = (g.get("opening") or {}).get("name", "")
        gid = g.get("id") or hashlib.sha1(pgn.encode()).hexdigest()[:12]
        items.append(
            GameListItem(
                id=f"lichess-{gid}",
                source="lichess",
                url=f"https://lichess.org/{gid}" if g.get("id") else "",
                white=w_user,
                black=b_user,
                white_elo=w.get("rating"),
                black_elo=b.get("rating"),
                result=result,
                time_control=str(g.get("speed") or ""),
                date=date_str,
                opening=opening,
                pgn=pgn,
            )
        )
        if len(items) >= limit:
            break
    return items


async def fetch_lichess_games(username: str, limit: int = 25) -> list[GameListItem]:
    clean_user = username.strip()
    if not clean_user:
        raise ValueError("Username cannot be empty.")

    headers = {"Accept": "application/x-ndjson", "User-Agent": CHESSCOM_USER_AGENT}
    params = {
        "max": str(limit),
        "pgnInJson": "true",
        "opening": "true",
        "evals": "false",
        "clocks": "false",
    }
    async with httpx.AsyncClient(timeout=20.0, headers=headers) as client:
        resp = await client.get(
            f"https://lichess.org/api/games/user/{clean_user}", params=params
        )
        if resp.status_code == 404:
            raise ValueError(f"Lichess user '{username}' not found.")
        resp.raise_for_status()
        return parse_lichess_ndjson(resp.text, limit=limit)
