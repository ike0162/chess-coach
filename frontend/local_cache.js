const DB_NAME = "chess_coach_local_v1";
const DB_VERSION = 1;

const memReviews = new Map();
const memExplanations = new Map();
const memSummaries = new Map();

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("reviews")) {
          const store = db.createObjectStore("reviews", { keyPath: "game_hash" });
          store.createIndex("created_at", "created_at", { unique: false });
        }
        if (!db.objectStoreNames.contains("explanations")) {
          db.createObjectStore("explanations", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("summaries")) {
          db.createObjectStore("summaries", { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
  return dbPromise;
}

function idbGet(storeName, key) {
  return openDb().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  });
}

function idbPut(storeName, value) {
  return openDb().then((db) => {
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  });
}

function isFreshReview(review) {
  const moves = review?.moves;
  if (!Array.isArray(moves) || moves.length === 0) return Boolean(review);
  return moves[0]?.facts?.perspective_version === 2;
}

export async function getCachedReview(gameHash) {
  if (!gameHash) return null;
  if (memReviews.has(gameHash)) {
    const mem = memReviews.get(gameHash);
    if (isFreshReview(mem)) return mem;
    memReviews.delete(gameHash);
  }
  const row = await idbGet("reviews", gameHash);
  if (row?.review && isFreshReview(row.review)) {
    memReviews.set(gameHash, row.review);
    return row.review;
  }
  return null;
}

export async function saveCachedReview(review) {
  if (!review?.game_hash) return;
  const record = {
    game_hash: review.game_hash,
    review,
    created_at: Date.now(),
  };
  memReviews.set(review.game_hash, review);
  await idbPut("reviews", record);
}

export async function listCachedReviews(limit = 20) {
  const db = await openDb();
  let rows = [];
  if (db) {
    rows = await new Promise((resolve) => {
      try {
        const tx = db.transaction("reviews", "readonly");
        const req = tx.objectStore("reviews").getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (_) {
        resolve([]);
      }
    });
  } else {
    rows = Array.from(memReviews.values()).map((review) => ({
      game_hash: review.game_hash,
      review,
      created_at: 0,
    }));
  }

  rows.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  return rows.slice(0, limit).map((row) => {
    const r = row.review;
    const headers = r.headers || {};
    return {
      game_hash: r.game_hash,
      white: headers.White || "White",
      black: headers.Black || "Black",
      white_elo: headers.WhiteElo || "",
      black_elo: headers.BlackElo || "",
      result: headers.Result || "*",
      opening: headers.Opening || "",
      white_accuracy: r.white_accuracy,
      black_accuracy: r.black_accuracy,
      move_count: (r.moves || []).length,
      created_at: row.created_at || 0,
    };
  });
}

export async function getCachedExplanation(gameHash, ply, model) {
  const key = `${gameHash}|${ply}|${model || "default"}`;
  if (memExplanations.has(key)) return memExplanations.get(key);
  const row = await idbGet("explanations", key);
  if (row?.data) {
    memExplanations.set(key, row.data);
    return row.data;
  }
  return null;
}

export async function saveCachedExplanation(gameHash, ply, model, data) {
  const key = `${gameHash}|${ply}|${model || "default"}`;
  memExplanations.set(key, data);
  await idbPut("explanations", { key, data, created_at: Date.now() });
}

export async function getCachedSummary(gameHash, model) {
  const key = `${gameHash}|${model || "default"}`;
  if (memSummaries.has(key)) return memSummaries.get(key);
  const row = await idbGet("summaries", key);
  if (row?.data) {
    memSummaries.set(key, row.data);
    return row.data;
  }
  return null;
}

export async function saveCachedSummary(gameHash, model, data) {
  const key = `${gameHash}|${model || "default"}`;
  memSummaries.set(key, data);
  await idbPut("summaries", { key, data, created_at: Date.now() });
}
