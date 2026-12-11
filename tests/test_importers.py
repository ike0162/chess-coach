from __future__ import annotations

import json
import pytest

from backend.importers import (
    parse_chesscom_archive_games,
    parse_lichess_ndjson,
    parse_pgn,
)


def test_parse_chesscom_archive_games():
    sample_archive = {
        "games": [
            {
                "url": "https://www.chess.com/game/live/12345",
                "rules": "chess",
                "time_class": "rapid",
                "end_time": 1700000000,
                "white": {"username": "ike0162", "rating": 1250, "result": "win"},
                "black": {"username": "opponent", "rating": 1240, "result": "checkmated"},
                "pgn": '[Event "Live Chess"]\n[ECOUrl "https://www.chess.com/openings/Italian-Game"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 1-0',
            }
        ]
    }
    games = parse_chesscom_archive_games(sample_archive, limit=10)
    assert len(games) == 1
    assert games[0].source == "chesscom"
    assert games[0].white == "ike0162"
    assert games[0].result == "1-0"
    assert "Italian Game" in games[0].opening


def test_parse_lichess_ndjson():
    line = json.dumps(
        {
            "id": "abc12345",
            "variant": "standard",
            "speed": "blitz",
            "createdAt": 1700000000000,
            "winner": "black",
            "opening": {"name": "Sicilian Defense"},
            "players": {
                "white": {"user": {"name": "Alice"}, "rating": 1500},
                "black": {"user": {"name": "Bob"}, "rating": 1520},
            },
            "pgn": "1. e4 c5 2. Nf3 d6 0-1",
        }
    )
    games = parse_lichess_ndjson(line, limit=10)
    assert len(games) == 1
    assert games[0].source == "lichess"
    assert games[0].result == "0-1"
    assert games[0].opening == "Sicilian Defense"


def test_parse_pgn_validation():
    with pytest.raises(ValueError):
        parse_pgn("")
    with pytest.raises(ValueError):
        parse_pgn('[Event "Empty"]\n\n*')
    headers, game = parse_pgn('[White "A"]\n[Black "B"]\n\n1. e4 e5 *')
    assert headers["White"] == "A"
    assert len(list(game.mainline_moves())) == 2
