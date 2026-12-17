from __future__ import annotations

import json
import subprocess
from pathlib import Path

PROFILE_PATH = Path(__file__).resolve().parent.parent / "frontend" / "user_profile.js"


def _run_js_test(script: str) -> dict:
    proc = subprocess.run(
        ["node", "--input-type=module", "-", str(PROFILE_PATH)],
        input=script,
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(proc.stdout)


def test_user_profile_persistence_and_helpers():
    script = """
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const [profilePath] = process.argv.slice(2);
const mod = await import(pathToFileURL(profilePath).href);

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

// 1. Empty storage defaults
const s1 = makeStorage();
const defSettings = mod.getUserSettings(s1);
assert.equal(defSettings.chess_platform, "chesscom");
assert.equal(defSettings.chess_username, "");
assert.deepEqual(defSettings.chess_usernames, { chesscom: "", lichess: "" });
assert.deepEqual(mod.getSavedChessProfile(s1), {
  platform: "chesscom",
  username: "",
  usernames: { chesscom: "", lichess: "" },
});

// 2. Preserves existing BYOK settings and upgrades retired models
const s2 = makeStorage({
  [mod.USER_SETTINGS_KEY]: JSON.stringify({
    openrouter_api_key: "sk-or-test-123",
    openrouter_model: "meta/muse-ember-1.1:free",
    stockfish_depth: 18,
  }),
});
const upgraded = mod.getUserSettings(s2);
assert.equal(upgraded.openrouter_api_key, "sk-or-test-123");
assert.equal(upgraded.openrouter_model, mod.DEFAULT_OPENROUTER_MODEL);
assert.equal(upgraded.stockfish_depth, 18);
assert.equal(upgraded.chess_platform, "chesscom");

// 3. Saving Chess.com and Lichess independently without clobbering other settings
mod.saveChessProfile("chesscom", "  Hikaru  ", s2);
let prof = mod.getSavedChessProfile(s2);
assert.equal(prof.platform, "chesscom");
assert.equal(prof.username, "Hikaru");
assert.deepEqual(prof.usernames, { chesscom: "Hikaru", lichess: "" });

mod.saveChessProfile("Lichess", "DrNykterstein", s2);
prof = mod.getSavedChessProfile(s2);
assert.equal(prof.platform, "lichess");
assert.equal(prof.username, "DrNykterstein");
assert.deepEqual(prof.usernames, { chesscom: "Hikaru", lichess: "DrNykterstein" });
assert.equal(mod.getUserSettings(s2).openrouter_api_key, "sk-or-test-123");
assert.equal(mod.getUserSettings(s2).stockfish_depth, 18);

// 4. Blank saves are ignored
const beforeBlank = mod.getSavedChessProfile(s2);
const afterBlank = mod.saveChessProfile("chesscom", "   ", s2);
assert.deepEqual(afterBlank, beforeBlank);

// 5. Canonical username casing resolution
assert.equal(
  mod.resolveCanonicalUsername("hikaru", [
    { white: "MagnusCarlsen", black: "Hikaru" },
  ]),
  "Hikaru"
);
assert.equal(mod.resolveCanonicalUsername("  NewUser ", []), "NewUser");

// 6. Platform switch auto-fill guard
assert.deepEqual(
  mod.shouldAutoFillUsernameOnPlatformSwitch("drnykterstein", "lichess", "chesscom", prof),
  { shouldReplace: true, nextValue: "Hikaru" }
);
assert.deepEqual(
  mod.shouldAutoFillUsernameOnPlatformSwitch("", "chesscom", "lichess", prof),
  { shouldReplace: true, nextValue: "DrNykterstein" }
);
assert.deepEqual(
  mod.shouldAutoFillUsernameOnPlatformSwitch("CustomTypedName", "lichess", "chesscom", prof),
  { shouldReplace: false, nextValue: "CustomTypedName" }
);

// 7. Case-insensitive matching and player color resolution
assert.equal(mod.matchesSavedUser("hikaru", prof), true);
assert.equal(mod.matchesSavedUser("drnykterstein", prof), true);
assert.equal(mod.matchesSavedUser("SomeoneElse", prof), false);

assert.equal(
  mod.resolveSavedPlayerColor({ White: "Opponent", Black: "drnykterstein" }, prof),
  "black"
);
assert.equal(
  mod.resolveSavedPlayerColor({ White: "hikaru", Black: "Opponent" }, prof),
  "white"
);
assert.equal(
  mod.resolveSavedPlayerColor({ White: "A", Black: "B" }, prof),
  null
);

// 8. PGN username matching & fallback
const pgnMatch = '[White "SomePlayer"]\\n[Black "hikaru"]\\n\\n1. e4 e5 *';
assert.equal(mod.findMatchingSavedUsernameInPgn(pgnMatch, prof), "Hikaru");
const pgnNoMatch = '[White "Alpha"]\\n[Black "Beta"]\\n\\n1. e4 e5 *';
assert.equal(mod.findMatchingSavedUsernameInPgn(pgnNoMatch, prof), "DrNykterstein");

// 9. Clearing one platform vs clearing all
const afterClearLichess = mod.clearSavedChessProfile("lichess", s2);
assert.equal(afterClearLichess.username, "");
assert.deepEqual(afterClearLichess.usernames, { chesscom: "Hikaru", lichess: "" });

const afterClearAll = mod.clearSavedChessProfile(null, s2);
assert.equal(afterClearAll.username, "");
assert.deepEqual(afterClearAll.usernames, { chesscom: "", lichess: "" });

process.stdout.write(JSON.stringify({ ok: true }));
"""
    res = _run_js_test(script)
    assert res == {"ok": True}
