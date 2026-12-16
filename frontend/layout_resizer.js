const STORAGE_KEY = "cc_studio_layout_v1";

export const LAYOUT_DEFAULTS = {
  leftRailW: 290,
  rightColW: 410,
  boardMaxW: 580,
  chatDockH: 215,
  evalChartH: 86,
  feedCardH: 455,
};

const BOUNDS = {
  leftRailW: [200, 480],
  rightColW: [290, 720],
  boardMaxW: [320, 860],
  chatDockH: [128, 760],
  evalChartH: [52, 240],
  feedCardH: [180, 920],
};

function clamp(val, min, max) {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function loadSavedLayout() {
  const next = { ...LAYOUT_DEFAULTS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return next;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return next;
    for (const key of Object.keys(LAYOUT_DEFAULTS)) {
      if (typeof parsed[key] === "number" && Number.isFinite(parsed[key])) {
        const [min, max] = BOUNDS[key];
        next[key] = Math.round(clamp(parsed[key], min, max));
      }
    }
  } catch (_) {
    // Ignore corrupt localStorage data
  }
  return next;
}

function saveLayout(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {
    // Ignore storage quota / privacy mode errors
  }
}

export function initLayoutResizer({
  studioEl,
  centerStageEl,
  copilotColEl,
  verdictHeaderEl,
  noticeEl,
  evalChartEl,
  topbarResetBtn,
  settingsResetBtn,
  onChartResize,
} = {}) {
  if (!studioEl) {
    return { applyLayout: () => {}, resetLayout: () => {} };
  }

  const state = loadSavedLayout();
  let effective = { ...state };

  const isCustomized = () =>
    Object.keys(LAYOUT_DEFAULTS).some((key) => Math.round(state[key]) !== LAYOUT_DEFAULTS[key]);

  const updateResetButtons = () => {
    const custom = isCustomized();
    if (topbarResetBtn) {
      topbarResetBtn.classList.toggle("hidden", !custom);
    }
    if (settingsResetBtn) {
      settingsResetBtn.disabled = !custom;
    }
  };

  const getStudioInnerWidth = () => {
    if (!studioEl.clientWidth) return 0;
    const cs = getComputedStyle(studioEl);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    return Math.max(0, studioEl.clientWidth - padL - padR);
  };

  const getMaxChatHeight = () => {
    if (!copilotColEl || !copilotColEl.clientHeight) return BOUNDS.chatDockH[1];
    const headerH = verdictHeaderEl ? verdictHeaderEl.offsetHeight : 0;
    const noticeH =
      noticeEl && !noticeEl.classList.contains("hidden") ? noticeEl.offsetHeight : 0;
    const chatResizer = document.getElementById("resizer-chat-dock");
    const chatResizerH = chatResizer ? chatResizer.offsetHeight : 12;
    return Math.max(
      BOUNDS.chatDockH[0],
      Math.floor(copilotColEl.clientHeight - headerH - noticeH - chatResizerH)
    );
  };

  const applyLayout = () => {
    const isDesktop = window.innerWidth > 1180;
    const innerW = getStudioInnerWidth();

    let effLeft = state.leftRailW;
    let effRight = state.rightColW;

    if (isDesktop && innerW > 0) {
      const maxSides = Math.max(BOUNDS.leftRailW[0] + BOUNDS.rightColW[0], innerW - 28 - 320);
      if (effLeft + effRight > maxSides) {
        const minL = BOUNDS.leftRailW[0];
        const minR = BOUNDS.rightColW[0];
        const excess = effLeft + effRight - maxSides;
        const slackL = Math.max(0, effLeft - minL);
        const slackR = Math.max(0, effRight - minR);
        const totalSlack = slackL + slackR;
        if (totalSlack > 0) {
          effLeft = Math.round(clamp(effLeft - excess * (slackL / totalSlack), minL, BOUNDS.leftRailW[1]));
          effRight = Math.round(clamp(effRight - excess * (slackR / totalSlack), minR, BOUNDS.rightColW[1]));
        } else {
          effLeft = minL;
          effRight = minR;
        }
      }
    }

    let effChat = state.chatDockH;
    if (isDesktop && copilotColEl && copilotColEl.clientHeight > 0) {
      const maxChatH = getMaxChatHeight();
      effChat = Math.round(clamp(effChat, BOUNDS.chatDockH[0], maxChatH));
    }

    effective = {
      leftRailW: effLeft,
      rightColW: effRight,
      boardMaxW: state.boardMaxW,
      chatDockH: effChat,
      evalChartH: state.evalChartH,
      feedCardH: state.feedCardH,
    };

    studioEl.style.setProperty("--left-rail-w", `${effective.leftRailW}px`);
    studioEl.style.setProperty("--right-col-w", `${effective.rightColW}px`);
    studioEl.style.setProperty("--board-max-w", `${effective.boardMaxW}px`);
    studioEl.style.setProperty("--chat-dock-h", `${effective.chatDockH}px`);
    studioEl.style.setProperty("--eval-chart-h", `${effective.evalChartH}px`);
    studioEl.style.setProperty("--feed-card-h", `${effective.feedCardH}px`);

    updateResetButtons();
  };

  const persistAndApply = () => {
    saveLayout(state);
    applyLayout();
  };

  const resetKey = (key) => {
    state[key] = LAYOUT_DEFAULTS[key];
    if (isCustomized()) {
      saveLayout(state);
    } else {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch (_) {
        // Ignore
      }
    }
    applyLayout();
    if ((key === "evalChartH" || key === "leftRailW") && typeof onChartResize === "function") {
      onChartResize();
    }
  };

  const resetLayout = () => {
    Object.assign(state, LAYOUT_DEFAULTS);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {
      // Ignore
    }
    applyLayout();
    if (typeof onChartResize === "function") {
      onChartResize();
    }
  };

  const bindHandle = (el, { key, bodyClass, onStart, onDrag, onKeyStep }) => {
    if (!el) return;
    let dragCtx = null;

    const finishDrag = (e) => {
      if (!dragCtx) return;
      if (e && dragCtx.pointerId !== undefined) {
        try {
          if (el.hasPointerCapture(dragCtx.pointerId)) {
            el.releasePointerCapture(dragCtx.pointerId);
          }
        } catch (_) {
          // Ignore
        }
      }
      dragCtx = null;
      el.classList.remove("is-dragging");
      if (bodyClass) document.body.classList.remove(bodyClass);
      persistAndApply();
    };

    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const extra = onStart ? onStart() : {};
      dragCtx = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startVal: effective[key],
        ...extra,
      };

      el.classList.add("is-dragging");
      if (bodyClass) document.body.classList.add(bodyClass);
      try {
        el.setPointerCapture(e.pointerId);
      } catch (_) {
        // Ignore if pointer capture is unsupported
      }
    });

    el.addEventListener("pointermove", (e) => {
      if (!dragCtx) return;
      e.preventDefault();
      const dx = e.clientX - dragCtx.startX;
      const dy = e.clientY - dragCtx.startY;
      onDrag(dx, dy, dragCtx);
      applyLayout();
    });

    el.addEventListener("pointerup", finishDrag);
    el.addEventListener("pointercancel", finishDrag);

    el.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetKey(key);
    });

    el.addEventListener("keydown", (e) => {
      if (e.key === "Home" || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        resetKey(key);
        return;
      }
      const step = e.shiftKey ? 40 : 16;
      const delta = onKeyStep ? onKeyStep(e.key, step) : 0;
      if (!delta) return;
      e.preventDefault();
      e.stopPropagation();
      const [min, max] = BOUNDS[key];
      state[key] = Math.round(clamp(state[key] + delta, min, max));
      persistAndApply();
    });
  };

  bindHandle(document.getElementById("resizer-left-col"), {
    key: "leftRailW",
    bodyClass: "is-resizing-col",
    onStart: () => {
      const innerW = getStudioInnerWidth();
      const maxAllowed =
        window.innerWidth > 1180 && innerW > 0
          ? Math.min(BOUNDS.leftRailW[1], Math.max(BOUNDS.leftRailW[0], innerW - 28 - 320 - effective.rightColW))
          : BOUNDS.leftRailW[1];
      return { maxAllowed };
    },
    onDrag: (dx, _dy, ctx) => {
      state.leftRailW = Math.round(clamp(ctx.startVal + dx, BOUNDS.leftRailW[0], ctx.maxAllowed));
    },
    onKeyStep: (k, step) => (k === "ArrowRight" ? step : k === "ArrowLeft" ? -step : 0),
  });

  bindHandle(document.getElementById("resizer-right-col"), {
    key: "rightColW",
    bodyClass: "is-resizing-col",
    onStart: () => {
      const innerW = getStudioInnerWidth();
      const maxAllowed =
        window.innerWidth > 1180 && innerW > 0
          ? Math.min(BOUNDS.rightColW[1], Math.max(BOUNDS.rightColW[0], innerW - 28 - 320 - effective.leftRailW))
          : BOUNDS.rightColW[1];
      return { maxAllowed };
    },
    onDrag: (dx, _dy, ctx) => {
      state.rightColW = Math.round(clamp(ctx.startVal - dx, BOUNDS.rightColW[0], ctx.maxAllowed));
    },
    onKeyStep: (k, step) => (k === "ArrowLeft" ? step : k === "ArrowRight" ? -step : 0),
  });

  bindHandle(document.getElementById("resizer-chat-dock"), {
    key: "chatDockH",
    bodyClass: "is-resizing-row",
    onStart: () => ({ maxAllowed: getMaxChatHeight() }),
    onDrag: (_dx, dy, ctx) => {
      state.chatDockH = Math.round(clamp(ctx.startVal - dy, BOUNDS.chatDockH[0], ctx.maxAllowed));
    },
    onKeyStep: (k, step) => (k === "ArrowUp" ? step : k === "ArrowDown" ? -step : 0),
  });

  bindHandle(document.getElementById("resizer-eval-chart"), {
    key: "evalChartH",
    bodyClass: "is-resizing-row",
    onDrag: (_dx, dy, ctx) => {
      state.evalChartH = Math.round(clamp(ctx.startVal + dy, BOUNDS.evalChartH[0], BOUNDS.evalChartH[1]));
    },
    onKeyStep: (k, step) => (k === "ArrowDown" ? step : k === "ArrowUp" ? -step : 0),
  });

  bindHandle(document.getElementById("resizer-feed-card"), {
    key: "feedCardH",
    bodyClass: "is-resizing-row",
    onDrag: (_dx, dy, ctx) => {
      state.feedCardH = Math.round(clamp(ctx.startVal + dy, BOUNDS.feedCardH[0], BOUNDS.feedCardH[1]));
    },
    onKeyStep: (k, step) => (k === "ArrowDown" ? step : k === "ArrowUp" ? -step : 0),
  });

  bindHandle(document.getElementById("resizer-board"), {
    key: "boardMaxW",
    bodyClass: "is-resizing-diag",
    onStart: () => {
      const startBoardW = centerStageEl ? centerStageEl.getBoundingClientRect().width : effective.boardMaxW;
      const innerW = getStudioInnerWidth();
      let availableTrackW = BOUNDS.boardMaxW[1];
      if (window.innerWidth > 1180 && innerW > 0) {
        availableTrackW = Math.max(320, innerW - 28 - effective.leftRailW - effective.rightColW);
      } else if (window.innerWidth > 820 && innerW > 0) {
        availableTrackW = Math.min(560, Math.max(320, innerW - 290));
      } else if (innerW > 0) {
        availableTrackW = Math.max(320, innerW);
      }
      return {
        startBoardW,
        availableTrackW,
        xFactor: availableTrackW - startBoardW > 4 ? 1.8 : 1,
      };
    },
    onDrag: (dx, dy, ctx) => {
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      const delta = adx + ady ? (dx * ctx.xFactor * adx + dy * ady) / (adx + ady) : 0;
      const maxBoardW = Math.min(BOUNDS.boardMaxW[1], Math.max(360, Math.floor(ctx.availableTrackW)));
      state.boardMaxW = Math.round(clamp(ctx.startBoardW + delta, BOUNDS.boardMaxW[0], maxBoardW));
    },
    onKeyStep: (k, step) =>
      k === "ArrowRight" || k === "ArrowDown"
        ? step
        : k === "ArrowLeft" || k === "ArrowUp"
          ? -step
          : 0,
  });

  window.addEventListener("resize", () => applyLayout());

  if (typeof ResizeObserver !== "undefined") {
    if (evalChartEl) {
      let chartRaf = 0;
      const chartObserver = new ResizeObserver(() => {
        if (chartRaf) cancelAnimationFrame(chartRaf);
        chartRaf = requestAnimationFrame(() => {
          chartRaf = 0;
          if (typeof onChartResize === "function") {
            onChartResize();
          }
        });
      });
      chartObserver.observe(evalChartEl);
    }

    const colObserver = new ResizeObserver(() => applyLayout());
    if (verdictHeaderEl) colObserver.observe(verdictHeaderEl);
    if (copilotColEl) colObserver.observe(copilotColEl);
  }

  topbarResetBtn?.addEventListener("click", resetLayout);
  settingsResetBtn?.addEventListener("click", resetLayout);

  applyLayout();

  return { applyLayout, resetLayout };
}
