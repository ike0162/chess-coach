export const USER_SETTINGS_KEY = "cc_user_settings_v1";
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";
export const RETIRED_FREE_MODELS = new Set([
  "meta/muse-ember-1.1:free",
  "deepseek/deepseek-chat-v3-0324:free",
]);

export const DEFAULT_USER_SETTINGS = {
  openrouter_api_key: "",
  openrouter_model: DEFAULT_OPENROUTER_MODEL,
  stockfish_depth: 16,
  wasm_workers: "auto",
  chess_platform: "chesscom",
  chess_username: "",
  chess_usernames: {
    chesscom: "",
    lichess: "",
  },
};

function defaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch (_) {
    return null;
  }
}

export function normalizePlatform(platform) {
  return String(platform || "").trim().toLowerCase() === "lichess" ? "lichess" : "chesscom";
}

export function formatPlatformLabel(platform) {
  return normalizePlatform(platform) === "lichess" ? "Lichess" : "Chess.com";
}

function reconcileUserSettings(rawParsed) {
  const parsed = rawParsed && typeof rawParsed === "object" ? rawParsed : {};
  const merged = {
    ...DEFAULT_USER_SETTINGS,
    ...parsed,
  };
  const platform = normalizePlatform(merged.chess_platform);
  const rawUsernames =
    parsed.chess_usernames && typeof parsed.chess_usernames === "object"
      ? parsed.chess_usernames
      : {};
  const usernames = {
    chesscom: String(rawUsernames.chesscom || "").trim(),
    lichess: String(rawUsernames.lichess || "").trim(),
  };
  let username = String(merged.chess_username || "").trim();

  if (username && !usernames[platform]) {
    usernames[platform] = username;
  } else if (!username && usernames[platform]) {
    username = usernames[platform];
  }

  merged.chess_platform = platform;
  merged.chess_username = username;
  merged.chess_usernames = usernames;
  return merged;
}

export function getUserSettings(storage = defaultStorage()) {
  try {
    if (!storage) return reconcileUserSettings(null);
    const raw = storage.getItem(USER_SETTINGS_KEY);
    if (!raw) return reconcileUserSettings(null);
    const parsed = JSON.parse(raw);
    const merged = reconcileUserSettings(parsed);
    if (RETIRED_FREE_MODELS.has((merged.openrouter_model || "").trim())) {
      merged.openrouter_model = DEFAULT_OPENROUTER_MODEL;
      storage.setItem(USER_SETTINGS_KEY, JSON.stringify(merged));
    }
    return merged;
  } catch (_) {
    return reconcileUserSettings(null);
  }
}

export function saveUserSettings(patch, storage = defaultStorage()) {
  const current = getUserSettings(storage);
  const safePatch = patch && typeof patch === "object" ? patch : {};
  const mergedRaw = {
    ...current,
    ...safePatch,
    chess_usernames: {
      ...current.chess_usernames,
      ...(safePatch.chess_usernames && typeof safePatch.chess_usernames === "object"
        ? safePatch.chess_usernames
        : {}),
    },
  };
  const next = reconcileUserSettings(mergedRaw);
  try {
    storage?.setItem(USER_SETTINGS_KEY, JSON.stringify(next));
  } catch (_) {
    // ignore storage quota errors
  }
  return next;
}

export function getSavedChessProfile(storage = defaultStorage()) {
  const us = getUserSettings(storage);
  return {
    platform: normalizePlatform(us.chess_platform),
    username: String(us.chess_username || "").trim(),
    usernames: {
      chesscom: String(us.chess_usernames?.chesscom || "").trim(),
      lichess: String(us.chess_usernames?.lichess || "").trim(),
    },
  };
}

export function saveChessProfile(platform, username, storage = defaultStorage()) {
  const clean = String(username || "").trim();
  if (!clean) {
    return getSavedChessProfile(storage);
  }
  const normPlatform = normalizePlatform(platform);
  const current = getUserSettings(storage);
  saveUserSettings(
    {
      chess_platform: normPlatform,
      chess_username: clean,
      chess_usernames: {
        ...current.chess_usernames,
        [normPlatform]: clean,
      },
    },
    storage
  );
  return getSavedChessProfile(storage);
}

export function clearSavedChessProfile(platform = null, storage = defaultStorage()) {
  const current = getUserSettings(storage);
  if (platform !== null && platform !== undefined) {
    const norm = normalizePlatform(platform);
    const patch = {
      chess_usernames: {
        ...current.chess_usernames,
        [norm]: "",
      },
    };
    if (current.chess_platform === norm) {
      patch.chess_username = "";
    }
    saveUserSettings(patch, storage);
  } else {
    saveUserSettings(
      {
        chess_username: "",
        chess_usernames: { chesscom: "", lichess: "" },
      },
      storage
    );
  }
  return getSavedChessProfile(storage);
}

export function resolveCanonicalUsername(username, games = []) {
  const clean = String(username || "").trim();
  if (!clean) return "";
  const lower = clean.toLowerCase();
  for (const g of games || []) {
    if (!g) continue;
    const w = String(g.white || "").trim();
    if (w && w.toLowerCase() === lower) return w;
    const b = String(g.black || "").trim();
    if (b && b.toLowerCase() === lower) return b;
  }
  return clean;
}

export function matchesSavedUser(name, profile = getSavedChessProfile()) {
  const clean = String(name || "").trim().toLowerCase();
  if (!clean || !profile) return false;
  const candidates = [
    profile.username,
    profile.usernames?.chesscom,
    profile.usernames?.lichess,
  ];
  return candidates.some((c) => {
    const norm = String(c || "").trim().toLowerCase();
    return Boolean(norm) && norm === clean;
  });
}

export function resolveSavedPlayerColor(headers, profile = getSavedChessProfile()) {
  if (!headers || !profile) return null;
  const whiteLower = String(headers.White || "").trim().toLowerCase();
  const blackLower = String(headers.Black || "").trim().toLowerCase();
  if (!whiteLower && !blackLower) return null;

  const orderedCandidates = [
    profile.username,
    profile.usernames?.chesscom,
    profile.usernames?.lichess,
  ];
  for (const cand of orderedCandidates) {
    const norm = String(cand || "").trim().toLowerCase();
    if (!norm) continue;
    if (whiteLower === norm) return "white";
    if (blackLower === norm) return "black";
  }
  return null;
}

export function findMatchingSavedUsernameInPgn(pgnText, profile = getSavedChessProfile()) {
  if (!profile) return null;
  const text = String(pgnText || "");
  const whiteMatch = text.match(/^\s*\[White\s+"([^"]*)"\]/im);
  const blackMatch = text.match(/^\s*\[Black\s+"([^"]*)"\]/im);
  const whiteLower = whiteMatch ? whiteMatch[1].trim().toLowerCase() : "";
  const blackLower = blackMatch ? blackMatch[1].trim().toLowerCase() : "";

  const orderedCandidates = [
    profile.username,
    profile.usernames?.chesscom,
    profile.usernames?.lichess,
  ];
  for (const cand of orderedCandidates) {
    const trimmed = String(cand || "").trim();
    if (!trimmed) continue;
    const norm = trimmed.toLowerCase();
    if (norm === whiteLower || norm === blackLower) {
      return trimmed;
    }
  }
  const active = String(profile.username || "").trim();
  return active || null;
}

export function shouldAutoFillUsernameOnPlatformSwitch(
  currentInputValue,
  previousPlatform,
  nextPlatform,
  profile = getSavedChessProfile()
) {
  const prev = normalizePlatform(previousPlatform);
  const next = normalizePlatform(nextPlatform);
  const currentTrimmed = String(currentInputValue || "").trim();
  const savedPrev = String(profile?.usernames?.[prev] || "").trim();
  const savedNext = String(profile?.usernames?.[next] || "").trim();

  if (!currentTrimmed || (savedPrev && currentTrimmed.toLowerCase() === savedPrev.toLowerCase())) {
    return { shouldReplace: true, nextValue: savedNext };
  }
  return { shouldReplace: false, nextValue: currentInputValue };
}
