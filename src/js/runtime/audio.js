// Web Audio engine. `play(target, sound)` returns { durationMs, stop() }.
// Synth sounds are built from their recipe (assets/sounds.js); imported audio files are decoded
// once and cached. The AudioContext is created on first use (browsers need a user gesture).

import { SOUND_RECIPES, recipeDuration } from '../assets/sounds.js';

export class WebAudioEngine {
  constructor() {
    this.ctx = null;
    this.playing = new Set();
    this.cache = new Map(); // data URL -> AudioBuffer (or a pending promise)
  }

  context() {
    if (!this.ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Call from a click handler so sound is allowed later (autoplay policy). */
  unlock() { this.context(); }

  play(target, sound) {
    const ctx = this.context();
    const gain = Math.max(0, Math.min(1, (target.volume ?? 100) / 100));
    if (!sound) return { durationMs: 0, stop() {} };
    if (sound.kind === 'audio') return this.playBuffer(ctx, sound, gain);
    const recipe = SOUND_RECIPES[sound.recipe];
    const durationMs = recipeDuration(recipe);
    if (!ctx || !recipe) return { durationMs, stop() {} };
    const master = ctx.createGain();
    master.gain.value = gain;
    master.connect(ctx.destination);
    const nodes = [];
    const t0 = ctx.currentTime + 0.01;
    for (const v of recipe.voices) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.f0, t0 + v.at);
      if (v.f1) osc.frequency.exponentialRampToValueAtTime(v.f1, t0 + v.at + v.dur);
      const attack = Math.min(v.attack ?? 0.01, v.dur / 2);
      g.gain.setValueAtTime(0.0001, t0 + v.at);
      g.gain.linearRampToValueAtTime(v.gain, t0 + v.at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + v.at + v.dur);
      osc.connect(g).connect(master);
      osc.start(t0 + v.at);
      osc.stop(t0 + v.at + v.dur + 0.02);
      nodes.push(osc);
    }
    for (const n of recipe.noise) {
      const len = Math.max(1, Math.floor(ctx.sampleRate * n.dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(n.f0, t0 + n.at);
      if (n.f1) bp.frequency.exponentialRampToValueAtTime(n.f1, t0 + n.at + n.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(n.gain, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
      src.connect(bp).connect(g).connect(master);
      src.start(t0 + n.at);
      nodes.push(src);
    }
    const handle = {
      durationMs,
      stop: () => {
        for (const n of nodes) { try { n.stop(); } catch { /* already stopped */ } }
        master.disconnect();
        this.playing.delete(handle);
      },
    };
    this.playing.add(handle);
    setTimeout(() => this.playing.delete(handle), durationMs + 100);
    return handle;
  }

  playBuffer(ctx, sound, gain) {
    const durationMs = sound.duration ? Math.round(sound.duration * 1000) : 0;
    if (!ctx) return { durationMs, stop() {} };
    let stopped = false;
    let src = null;
    const handle = { durationMs, stop: () => { stopped = true; try { src && src.stop(); } catch { /* ok */ } this.playing.delete(handle); } };
    this.decode(ctx, sound.data).then((buf) => {
      if (stopped || !buf) return;
      src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g).connect(ctx.destination);
      src.start();
    });
    this.playing.add(handle);
    return handle;
  }

  decode(ctx, dataUrl) {
    if (!this.cache.has(dataUrl)) {
      this.cache.set(dataUrl, fetch(dataUrl).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null));
    }
    return this.cache.get(dataUrl);
  }

  stopAll() {
    for (const h of [...this.playing]) h.stop();
    this.playing.clear();
  }
}
