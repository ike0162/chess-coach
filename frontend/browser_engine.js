const STOCKFISH_WORKER_URL = "/static/vendor/stockfish/stockfish-19-lite-single.js";

function cleanZero(n) {
  return n === 0 ? 0 : n;
}

class UciWorker {
  constructor() {
    this._worker = null;
    this._readyPromise = null;
    this._queue = Promise.resolve();
    this._lineListeners = new Set();
    this._lastMultiPv = 1;
    this._limitStrength = false;
    this._terminated = false;
  }

  _ensureStarted() {
    if (this._terminated) {
      throw new Error("Worker was terminated");
    }
    if (this._readyPromise) {
      return this._readyPromise;
    }

    this._readyPromise = new Promise((resolve, reject) => {
      try {
        const worker = new Worker(STOCKFISH_WORKER_URL);
        this._worker = worker;

        let uciOk = false;
        let initDone = false;

        const onError = (err) => {
          const msg = err?.message || "Failed to initialize Stockfish WASM worker";
          if (!initDone) {
            this._readyPromise = null;
            reject(new Error(msg));
          }
          for (const fn of Array.from(this._lineListeners)) {
            fn(null, new Error(msg));
          }
        };

        worker.onerror = onError;
        worker.onmessage = (ev) => {
          const raw = typeof ev.data === "string" ? ev.data : String(ev.data || "");
          const lines = raw.split(/\r?\n/);
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            if (!initDone) {
              if (!uciOk && line === "uciok") {
                uciOk = true;
                worker.postMessage("isready");
                continue;
              }
              if (uciOk && line === "readyok") {
                initDone = true;
                resolve();
                continue;
              }
            }

            for (const fn of Array.from(this._lineListeners)) {
              fn(line, null);
            }
          }
        };

        worker.postMessage("uci");
      } catch (err) {
        this._readyPromise = null;
        reject(err);
      }
    });

    return this._readyPromise;
  }

  _runSerialized(fn) {
    const next = this._queue.then(fn, fn);
    this._queue = next.catch(() => {});
    return next;
  }

  _waitForToken(token, timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      let timer = null;
      const onLine = (line, err) => {
        if (err) {
          cleanup();
          reject(err);
          return;
        }
        if (line === token) {
          cleanup();
          resolve();
        }
      };
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this._lineListeners.delete(onLine);
      };
      timer = setTimeout(() => {
        cleanup();
        reject(new Error(`Stockfish worker timed out waiting for ${token}`));
      }, timeoutMs);
      this._lineListeners.add(onLine);
    });
  }

  async _setMultiPv(multipv) {
    const bounded = Math.max(1, Math.min(8, Number(multipv) || 1));
    if (this._lastMultiPv === bounded) return;
    const waitReady = this._waitForToken("readyok", 3000);
    this._worker.postMessage(`setoption name MultiPV value ${bounded}`);
    this._worker.postMessage("isready");
    await waitReady;
    this._lastMultiPv = bounded;
  }

  async _setLimitStrength(enabled, elo = null) {
    if (enabled) {
      const targetElo = Math.max(1320, Math.min(3190, Math.round(elo)));
      const waitReady = this._waitForToken("readyok", 3000);
      this._worker.postMessage("setoption name UCI_LimitStrength value true");
      this._worker.postMessage(`setoption name UCI_Elo value ${targetElo}`);
      this._worker.postMessage("isready");
      await waitReady;
      this._limitStrength = true;
    } else if (this._limitStrength) {
      const waitReady = this._waitForToken("readyok", 3000);
      this._worker.postMessage("setoption name UCI_LimitStrength value false");
      this._worker.postMessage("isready");
      await waitReady;
      this._limitStrength = false;
    }
  }

  evaluate(fen, { depth = 16, multipv = 1, movetimeMs = 800, signal = null } = {}) {
    if (signal?.aborted) {
      return Promise.reject(new DOMException("Aborted", "AbortError"));
    }
    return this._runSerialized(async () => {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      await this._ensureStarted();
      if (this._limitStrength) {
        await this._setLimitStrength(false);
      }
      await this._setMultiPv(multipv);

      const boundedDepth = Math.max(1, Math.min(24, Number(depth) || 16));
      const boundedTime = Math.max(50, Math.min(10000, Number(movetimeMs) || 800));
      const sideToMove = (fen.split(/\s+/)[1] || "w").toLowerCase();
      const sign = sideToMove === "b" ? -1 : 1;

      return await new Promise((resolve, reject) => {
        const linesByRank = new Map();
        let finished = false;
        let stopSent = false;
        let safetyTimer = null;

        const sendStop = () => {
          if (!stopSent && !finished && this._worker) {
            stopSent = true;
            try {
              this._worker.postMessage("stop");
            } catch (_) {
              // ignore
            }
          }
        };

        const onAbort = () => {
          sendStop();
        };

        const cleanup = () => {
          if (safetyTimer) clearTimeout(safetyTimer);
          if (signal) signal.removeEventListener("abort", onAbort);
          this._lineListeners.delete(onLine);
        };

        const onLine = (line, err) => {
          if (finished) return;
          if (err) {
            finished = true;
            cleanup();
            reject(err);
            return;
          }

          if (line.startsWith("info ") && line.includes(" pv ") && line.includes(" score ")) {
            const mpvMatch = /\bmultipv\s+(\d+)/.exec(line);
            const rank = mpvMatch ? Number(mpvMatch[1]) : 1;
            const depthMatch = /\bdepth\s+(\d+)/.exec(line);
            const lineDepth = depthMatch ? Number(depthMatch[1]) : 0;
            const scoreMatch = /\bscore\s+(cp|mate)\s+(-?\d+)/.exec(line);
            const pvMatch = /\bpv\s+(.+)$/.exec(line);
            if (!scoreMatch || !pvMatch) return;

            const isBound = /\b(?:upperbound|lowerbound)\b/.test(line);
            const prev = linesByRank.get(rank);
            if (isBound && prev && prev.depth >= lineDepth && !prev.isBound) {
              return;
            }

            const kind = scoreMatch[1];
            const rawVal = Number(scoreMatch[2]);
            let cp = null;
            let mate = null;
            if (kind === "cp") {
              cp = cleanZero(rawVal * sign);
            } else {
              mate = cleanZero(rawVal * sign);
              cp = mate > 0 ? 10000 : mate < 0 ? -10000 : 0;
            }

            const pv = pvMatch[1].trim().split(/\s+/).filter(Boolean);
            if (!pv.length) return;

            linesByRank.set(rank, {
              depth: lineDepth,
              isBound,
              cp,
              mate,
              pv,
            });
            return;
          }

          if (line.startsWith("bestmove")) {
            finished = true;
            cleanup();
            if (signal?.aborted) {
              reject(new DOMException("Aborted", "AbortError"));
              return;
            }
            const bmMatch = /^bestmove\s+(\S+)/.exec(line);
            const bestMove = bmMatch ? bmMatch[1] : null;

            const out = [];
            const ranks = Array.from(linesByRank.keys()).sort((a, b) => a - b);
            for (const r of ranks) {
              const entry = linesByRank.get(r);
              out.push({ cp: entry.cp, mate: entry.mate, pv: entry.pv });
            }
            if (!out.length && bestMove && bestMove !== "(none)" && bestMove !== "0000") {
              out.push({ cp: 0, mate: null, pv: [bestMove] });
            }
            resolve(out);
          }
        };

        if (signal) {
          signal.addEventListener("abort", onAbort, { once: true });
        }

        safetyTimer = setTimeout(() => {
          sendStop();
          setTimeout(() => {
            if (!finished) {
              finished = true;
              cleanup();
              reject(new Error("Stockfish WASM evaluation timed out"));
            }
          }, 1500);
        }, boundedTime + 2500);

        this._lineListeners.add(onLine);
        this._worker.postMessage(`position fen ${fen}`);
        this._worker.postMessage(`go depth ${boundedDepth} movetime ${boundedTime}`);
      });
    });
  }

  pickBotMove(fen, { elo = 1000 } = {}) {
    return this._runSerialized(async () => {
      await this._ensureStarted();
      const numericElo = elo == null ? 3200 : Number(elo);

      if (numericElo >= 3200) {
        await this._setLimitStrength(false);
        await this._setMultiPv(1);
        const lines = await this._rawGo(fen, { depth: 14, movetimeMs: 400 });
        return lines[0]?.pv?.[0] || null;
      }

      if (numericElo >= 1320) {
        try {
          await this._setLimitStrength(true, numericElo);
          await this._setMultiPv(1);
          const lines = await this._rawGo(fen, { depth: 12, movetimeMs: 250 });
          return lines[0]?.pv?.[0] || null;
        } finally {
          await this._setLimitStrength(false);
        }
      }

      await this._setLimitStrength(false);
      await this._setMultiPv(6);
      const lines = await this._rawGo(fen, { depth: 6, movetimeMs: 200 });
      if (!lines.length) return null;

      const sideToMove = (fen.split(/\s+/)[1] || "w").toLowerCase();
      const moverSign = sideToMove === "b" ? -1 : 1;
      const candidates = lines
        .filter((l) => l.pv && l.pv.length > 0)
        .map((l) => ({
          uci: l.pv[0],
          scoreMover: (l.cp ?? 0) * moverSign,
          mateMover: l.mate == null ? null : l.mate * moverSign,
        }));

      if (!candidates.length) return null;
      const nonMate1 = candidates.filter((c) => c.mateMover !== -1);
      const pool = numericElo >= 900 && nonMate1.length ? nonMate1 : candidates;
      const bestScore = Math.max(...pool.map((c) => c.scoreMover));
      const clampedElo = Math.max(400, Math.min(1319, numericElo));
      const temp = 260.0 - ((clampedElo - 400) / 920.0) * 215.0;
      const weights = pool.map((c) =>
        Math.exp(-Math.max(0, bestScore - c.scoreMover) / Math.max(20.0, temp))
      );
      const totalW = weights.reduce((a, b) => a + b, 0);
      let r = Math.random() * totalW;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) return pool[i].uci;
      }
      return pool[pool.length - 1].uci;
    });
  }

  _rawGo(fen, { depth = 12, movetimeMs = 300 } = {}) {
    const sideToMove = (fen.split(/\s+/)[1] || "w").toLowerCase();
    const sign = sideToMove === "b" ? -1 : 1;

    return new Promise((resolve, reject) => {
      const linesByRank = new Map();
      let finished = false;
      let safetyTimer = null;

      const cleanup = () => {
        if (safetyTimer) clearTimeout(safetyTimer);
        this._lineListeners.delete(onLine);
      };

      const onLine = (line, err) => {
        if (finished) return;
        if (err) {
          finished = true;
          cleanup();
          reject(err);
          return;
        }
        if (line.startsWith("info ") && line.includes(" pv ") && line.includes(" score ")) {
          const mpvMatch = /\bmultipv\s+(\d+)/.exec(line);
          const rank = mpvMatch ? Number(mpvMatch[1]) : 1;
          const scoreMatch = /\bscore\s+(cp|mate)\s+(-?\d+)/.exec(line);
          const pvMatch = /\bpv\s+(.+)$/.exec(line);
          if (!scoreMatch || !pvMatch) return;
          const kind = scoreMatch[1];
          const rawVal = Number(scoreMatch[2]);
          let cp = null;
          let mate = null;
          if (kind === "cp") {
            cp = cleanZero(rawVal * sign);
          } else {
            mate = cleanZero(rawVal * sign);
            cp = mate > 0 ? 10000 : mate < 0 ? -10000 : 0;
          }
          const pv = pvMatch[1].trim().split(/\s+/).filter(Boolean);
          if (pv.length) {
            linesByRank.set(rank, { cp, mate, pv });
          }
          return;
        }
        if (line.startsWith("bestmove")) {
          finished = true;
          cleanup();
          const bmMatch = /^bestmove\s+(\S+)/.exec(line);
          const bestMove = bmMatch ? bmMatch[1] : null;
          const ranks = Array.from(linesByRank.keys()).sort((a, b) => a - b);
          const out = ranks.map((r) => linesByRank.get(r));
          if (!out.length && bestMove && bestMove !== "(none)" && bestMove !== "0000") {
            out.push({ cp: 0, mate: null, pv: [bestMove] });
          }
          resolve(out);
        }
      };

      safetyTimer = setTimeout(() => {
        if (!finished && this._worker) {
          try {
            this._worker.postMessage("stop");
          } catch (_) {}
        }
      }, movetimeMs + 2000);

      this._lineListeners.add(onLine);
      this._worker.postMessage(`position fen ${fen}`);
      this._worker.postMessage(`go depth ${depth} movetime ${movetimeMs}`);
    });
  }

  terminate() {
    this._terminated = true;
    if (this._worker) {
      try {
        this._worker.postMessage("quit");
      } catch (_) {}
      try {
        this._worker.terminate();
      } catch (_) {}
      this._worker = null;
    }
    this._readyPromise = null;
  }
}

export class BrowserEnginePool {
  constructor() {
    this._pool = [];
    this._interactiveWorker = null;
    this._interactiveAbort = null;
  }

  static isSupported() {
    return typeof Worker !== "undefined" && typeof WebAssembly !== "undefined";
  }

  getRecommendedWorkers() {
    const hw = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    const plat = typeof navigator !== "undefined" ? navigator.platform || "" : "";
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);
    if (isMobile) {
      return Math.max(1, Math.min(2, hw));
    }
    // Safari/Brave on Apple Silicon Macs often spoof hardwareConcurrency=4
    if (/Mac/i.test(plat || ua) && hw <= 4) {
      return 6;
    }
    return Math.max(4, Math.min(8, hw));
  }

  resolveWorkerCount(pref = "auto") {
    if (pref && pref !== "auto") {
      const n = Number(pref);
      if (Number.isFinite(n) && n >= 1 && n <= 8) return Math.round(n);
    }
    return this.getRecommendedWorkers();
  }

  _ensurePool(count) {
    while (this._pool.length < count) {
      this._pool.push(new UciWorker());
    }
    return this._pool.slice(0, count);
  }

  _getInteractiveWorker() {
    if (!this._interactiveWorker || this._interactiveWorker._terminated) {
      this._interactiveWorker = new UciWorker();
    }
    return this._interactiveWorker;
  }

  async warmup(workerCount = null) {
    if (!BrowserEnginePool.isSupported()) return false;
    const count = workerCount || this.getRecommendedWorkers();
    const workers = this._ensurePool(count);
    await Promise.all(workers.map((w) => w._ensureStarted()));
    return true;
  }

  idleWarmup(workerPref = "auto") {
    if (!BrowserEnginePool.isSupported() || this._idleWarmupDone) return;
    this._idleWarmupDone = true;
    const startWarm = () => {
      const count = this.resolveWorkerCount(workerPref);
      this.warmup(count).catch(() => {});
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(startWarm, { timeout: 1200 });
    } else {
      setTimeout(startWarm, 200);
    }
  }

  async _execTaskOnWorker(worker, task, signal) {
    if (Array.isArray(task.subtasks)) {
      const out = [];
      for (const sub of task.subtasks) {
        out.push(
          await worker.evaluate(sub.fen, {
            depth: sub.depth,
            multipv: sub.multipv ?? 1,
            movetimeMs: sub.movetimeMs ?? 550,
            signal,
          })
        );
      }
      return out;
    }
    return await worker.evaluate(task.fen, {
      depth: task.depth,
      multipv: task.multipv ?? 1,
      movetimeMs: task.movetimeMs ?? 600,
      signal,
    });
  }

  async evaluateBatch(
    tasks,
    { workers = "auto", strategy = "reverse-chunks", onProgress = null, signal = null } = {}
  ) {
    if (!tasks || !tasks.length) return [];
    const count = Math.min(tasks.length, this.resolveWorkerCount(workers));
    const pool = this._ensurePool(count);
    const results = new Array(tasks.length);
    let done = 0;

    if (strategy === "reverse-chunks" && tasks.length > count) {
      // Split into contiguous chunks; each worker pops from the back (reverse ply order)
      // so Stockfish reuses its Hash transposition table across consecutive moves,
      // then steals from the front of the largest remaining chunk to avoid stragglers.
      const deques = Array.from({ length: count }, () => []);
      const chunkSize = Math.ceil(tasks.length / count);
      for (let w = 0; w < count; w++) {
        const start = w * chunkSize;
        const end = Math.min(tasks.length, start + chunkSize);
        for (let i = start; i < end; i++) {
          deques[w].push(i);
        }
      }

      const nextIndexFor = (workerIdx) => {
        if (deques[workerIdx].length > 0) {
          return deques[workerIdx].pop();
        }
        let bestW = -1;
        let bestLen = 0;
        for (let i = 0; i < count; i++) {
          if (deques[i].length > bestLen) {
            bestLen = deques[i].length;
            bestW = i;
          }
        }
        if (bestW >= 0) {
          return deques[bestW].shift();
        }
        return -1;
      };

      const runChunkWorker = async (worker, workerIdx) => {
        while (true) {
          if (signal?.aborted) {
            throw new DOMException("Aborted", "AbortError");
          }
          const idx = nextIndexFor(workerIdx);
          if (idx < 0) break;
          results[idx] = await this._execTaskOnWorker(worker, tasks[idx], signal);
          done += 1;
          if (onProgress) onProgress(done, tasks.length);
        }
      };

      await Promise.all(pool.map((w, wi) => runChunkWorker(w, wi)));
      return results;
    }

    let cursor = 0;
    const runWorker = async (worker) => {
      while (true) {
        if (signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        const idx = cursor++;
        if (idx >= tasks.length) break;
        results[idx] = await this._execTaskOnWorker(worker, tasks[idx], signal);
        done += 1;
        if (onProgress) onProgress(done, tasks.length);
      }
    };

    await Promise.all(pool.map((w) => runWorker(w)));
    return results;
  }

  async evaluateSingle(fen, { depth = 14, multipv = 3, movetimeMs = 550, cancelPrevious = true } = {}) {
    if (cancelPrevious && this._interactiveAbort) {
      this._interactiveAbort.abort();
    }
    const controller = new AbortController();
    this._interactiveAbort = controller;
    const worker = this._getInteractiveWorker();
    return await worker.evaluate(fen, {
      depth,
      multipv,
      movetimeMs,
      signal: controller.signal,
    });
  }

  async pickBotMove(fen, { elo = 1000 } = {}) {
    const worker = this._getInteractiveWorker();
    return await worker.pickBotMove(fen, { elo });
  }
}

export const browserEngine = new BrowserEnginePool();
