const SOUND_KEY = "cc_sound_enabled";

let audioCtx = null;

export function isSoundEnabled() {
  try {
    const val = localStorage.getItem(SOUND_KEY);
    return val === null ? true : val === "true";
  } catch (_) {
    return true;
  }
}

export function setSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_KEY, String(Boolean(enabled)));
  } catch (_) {
    // Ignore storage errors
  }
}

export function toggleSound() {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  return next;
}

function getAudioContext() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch (_) {
    return null;
  }
}

function triggerWoodThock(ctx, when, { freq = 175, gain = 0.24, noiseGain = 0.14, decay = 0.065 } = {}) {
  // Warm damped sine body
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq * 1.35, when);
  osc.frequency.exponentialRampToValueAtTime(Math.max(45, freq * 0.55), when + decay);

  oscGain.gain.setValueAtTime(0.001, when);
  oscGain.gain.linearRampToValueAtTime(gain, when + 0.004);
  oscGain.gain.exponentialRampToValueAtTime(0.001, when + decay);

  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + decay + 0.01);

  // Short bandpass noise burst for wooden tap transient
  const sampleCount = Math.floor(ctx.sampleRate * 0.03);
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(950, when);
  filter.Q.setValueAtTime(1.8, when);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(noiseGain, when);
  nGain.gain.exponentialRampToValueAtTime(0.001, when + 0.028);

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(ctx.destination);
  noise.start(when);
  noise.stop(when + 0.032);
}

function triggerTone(ctx, when, freq, gain, duration, type = "sine") {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  g.gain.setValueAtTime(0.001, when);
  g.gain.linearRampToValueAtTime(gain, when + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, when + duration);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + duration + 0.01);
}

export function playMove() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    triggerWoodThock(ctx, ctx.currentTime, { freq: 185, gain: 0.24, noiseGain: 0.14, decay: 0.065 });
  } catch (_) {}
}

export function playCapture() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    triggerWoodThock(ctx, ctx.currentTime, { freq: 240, gain: 0.34, noiseGain: 0.24, decay: 0.08 });
  } catch (_) {}
}

export function playCastle() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    triggerWoodThock(ctx, t, { freq: 180, gain: 0.22, noiseGain: 0.13, decay: 0.06 });
    triggerWoodThock(ctx, t + 0.09, { freq: 165, gain: 0.24, noiseGain: 0.14, decay: 0.065 });
  } catch (_) {}
}

export function playCheck() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    triggerWoodThock(ctx, t, { freq: 210, gain: 0.26, noiseGain: 0.18, decay: 0.07 });
    triggerTone(ctx, t + 0.015, 880, 0.08, 0.16, "triangle");
    triggerTone(ctx, t + 0.03, 1320, 0.05, 0.14, "sine");
  } catch (_) {}
}

export function playPromote() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    triggerWoodThock(ctx, t, { freq: 205, gain: 0.24, noiseGain: 0.15, decay: 0.065 });
    triggerTone(ctx, t + 0.02, 587.33, 0.08, 0.11, "triangle");
    triggerTone(ctx, t + 0.09, 880, 0.09, 0.18, "triangle");
  } catch (_) {}
}

export function playGameOver() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    triggerWoodThock(ctx, t, { freq: 215, gain: 0.25, noiseGain: 0.16, decay: 0.07 });
    triggerTone(ctx, t + 0.04, 523.25, 0.08, 0.28, "triangle");
    triggerTone(ctx, t + 0.12, 659.25, 0.08, 0.34, "triangle");
  } catch (_) {}
}

export function playIllegal() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    triggerTone(ctx, t, 115, 0.12, 0.11, "sawtooth");
  } catch (_) {}
}

export function playSoundForSan(san, { isGameOver = false } = {}) {
  if (!isSoundEnabled()) return;
  const s = String(san || "");
  if (isGameOver || s.includes("#")) {
    playGameOver();
  } else if (s.includes("+")) {
    playCheck();
  } else if (s.startsWith("O-O")) {
    playCastle();
  } else if (s.includes("=")) {
    playPromote();
  } else if (s.includes("x")) {
    playCapture();
  } else {
    playMove();
  }
}
