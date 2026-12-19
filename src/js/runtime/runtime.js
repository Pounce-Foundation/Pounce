// The runtime: targets (sprites + stage), threads, a cooperative scheduler and the input state.
// Pure JavaScript, no DOM: the stage canvas, the audio engine and the clock are injected, so all
// of this is tested in Node.
//
// Scheduling follows the classic model: one "frame" (about 1/30 s) steps every thread in rounds;
// a thread yields at the end of a loop iteration only when something was drawn (or the frame
// budget is used up), so `repeat 1000 { change score by 1 }` finishes in one frame while
// `repeat 10 { move 10 steps }` animates over ten.

import { runStack, evalReporter } from './interpreter.js';
import { normalizeKey, clamp } from './values.js';
import { isBlock, walkBlocks } from '../blocks/model.js';

import { STAGE_W, STAGE_H, FPS } from './constants.js';
export { STAGE_W, STAGE_H, FPS };

export class Runtime {
  constructor(project, { now, audio = null, random = Math.random, budgetMs = 0.75 * (1000 / FPS), maxIters = 20000, maxRounds = Infinity } = {}) {
    this.project = project;
    this.now = now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.audio = audio;
    this.random = random;
    this.budgetMs = budgetMs;
    this.maxIters = maxIters;
    this.maxRounds = maxRounds;
    this.threads = [];
    this.redrawRequested = false;
    this.frameStart = 0;
    this.iters = 0;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false };
    this.timerStart = this.now();
    this.listeners = { threads: [], redraw: [] };
    this.running = false;
  }

  // ---- targets & variables ------------------------------------------------------------------
  get stage() { return this.project.stage; }
  allTargets() { return [this.project.stage, ...this.project.sprites]; }
  findTarget(name) { return this.project.sprites.find((s) => s.name === name) || null; }
  lookupVariable(target, id) { return target.variables[id] || this.stage.variables[id] || null; }
  lookupList(target, id) { return target.lists[id] || this.stage.lists[id] || null; }
  setMonitor(kind, id, visible) {
    const m = this.project.monitors.find((x) => x.kind === kind && x.id === id);
    if (m) m.visible = visible;
    else this.project.monitors.push({ kind, id, visible });
    this.requestRedraw();
  }
  monitorVisible(kind, id) { return !!this.project.monitors.find((x) => x.kind === kind && x.id === id && x.visible); }

  requestRedraw() { this.redrawRequested = true; }
  on(event, fn) { this.listeners[event].push(fn); }
  emit(event, ...a) { for (const fn of this.listeners[event]) fn(...a); }

  // ---- threads ------------------------------------------------------------------------------
  /** Start (or restart) one script on a target. Returns the thread. */
  startScript(target, script) {
    const old = this.threads.find((t) => t.script === script && t.target === target && !t.stopped);
    if (old) old.stopped = true;
    const thread = { script, target, stopped: false, done: false, gen: null, sleeping: false };
    thread.gen = runStack(script.blocks, { rt: this, target, thread });
    this.threads.push(thread);
    this.emit('threads');
    return thread;
  }

  /** Start every hat of `op` (on all targets) for which match(block, target) holds. */
  startHats(op, match = () => true, only = null) {
    const started = [];
    for (const target of only ? [only] : this.allTargets()) {
      for (const script of target.scripts) {
        const hat = script.blocks[0];
        if (hat && hat.op === op && match(hat, target)) started.push(this.startScript(target, script));
      }
    }
    return started;
  }

  isScriptRunning(script) { return this.threads.some((t) => t.script === script && !t.stopped && !t.done); }
  stopScript(script) {
    for (const t of this.threads) if (t.script === script) t.stopped = true;
    this.threads = this.threads.filter((t) => !t.stopped);
    this.emit('threads');
  }

  /** Click on a stack in the editor: run it, or stop it if it is already running. */
  toggleScript(target, script) {
    if (this.isScriptRunning(script)) this.stopScript(script);
    else this.startScript(target, script);
    this.ensureRunningFlag();
  }
  ensureRunningFlag() { this.running = this.threads.length > 0 || this.running; }

  greenFlag() {
    this.stopAll();
    this.timerStart = this.now();
    this.running = true;
    this.startHats('event_whenflagclicked');
    this.emit('threads');
  }

  stopAll() {
    for (const t of this.threads) t.stopped = true;
    this.threads = [];
    if (this.audio) this.audio.stopAll();
    for (const t of this.allTargets()) t.bubble = null;
    this.running = false;
    this.requestRedraw();
    this.emit('threads');
  }

  broadcast(message) {
    return this.startHats('event_whenbroadcastreceived', (hat) => String(hat.args.BROADCAST) === String(message));
  }

  /** Evaluate one reporter right now (clicking a reporter in the editor). */
  evaluate(target, block) {
    return evalReporter({ rt: this, target, thread: { stopped: false } }, block);
  }

  // ---- input --------------------------------------------------------------------------------
  keyDown(rawKey) {
    const key = normalizeKey(rawKey);
    const fresh = !this.keys.has(key);
    this.keys.add(key);
    if (fresh) {
      this.startHats('event_whenkeypressed', (hat) => hat.args.KEY === key || hat.args.KEY === 'any');
      this.running = this.running || this.threads.length > 0;
    }
  }
  keyUp(rawKey) { this.keys.delete(normalizeKey(rawKey)); }
  isKeyDown(name) {
    if (name === 'any') return this.keys.size > 0;
    return this.keys.has(name);
  }
  mouseMove(x, y) { this.mouse.x = clamp(Math.round(x), -STAGE_W / 2, STAGE_W / 2); this.mouse.y = clamp(Math.round(y), -STAGE_H / 2, STAGE_H / 2); }
  mouseDown() { this.mouse.down = true; }
  mouseUp() { this.mouse.down = false; }
  clickTarget(target) {
    this.startHats('event_whenthisspriteclicked', () => true, target);
    this.running = this.running || this.threads.length > 0;
  }

  // ---- the frame ----------------------------------------------------------------------------
  /** True when a loop should hand control back to the scheduler. */
  yieldPoint() {
    this.iters++;
    return this.redrawRequested || this.iters >= this.maxIters || this.now() - this.frameStart >= this.budgetMs;
  }

  /** Run one frame. Returns true when anything asked to be redrawn. */
  step() {
    this.frameStart = this.now();
    this.redrawRequested = false;
    this.iters = 0;
    for (const t of this.threads) t.sleeping = false;
    let rounds = 0;
    do {
      for (const t of this.threads.slice()) {
        if (t.stopped || t.sleeping) continue;
        const r = t.gen.next();
        if (r.done) t.done = true;
        else if (r.value === 'tick') t.sleeping = true; // waits resume next frame
      }
      const before = this.threads.length;
      this.threads = this.threads.filter((t) => !t.done && !t.stopped);
      if (this.threads.length !== before) this.emit('threads');
      rounds++;
    } while (
      this.threads.length > 0 && !this.redrawRequested && rounds < this.maxRounds &&
      this.threads.some((t) => !t.sleeping) &&
      this.now() - this.frameStart < this.budgetMs
    );
    if (this.threads.length === 0) this.running = false;
    return this.redrawRequested;
  }

  // ---- geometry used by sensing / motion ----------------------------------------------------
  /** Axis-aligned bounds of a sprite on the stage, in stage coordinates (y up). */
  bounds(target) {
    const c = target.costumes[target.costume] || { width: 0, height: 0 };
    const sc = target.size / 100;
    const w = (c.width || 0) * sc, h = (c.height || 0) * sc;
    const rot = target.rotationStyle === 'all around' ? ((target.direction - 90) * Math.PI) / 180 : 0;
    const cos = Math.abs(Math.cos(rot)), sin = Math.abs(Math.sin(rot));
    const bw = w * cos + h * sin, bh = w * sin + h * cos;
    return { l: target.x - bw / 2, r: target.x + bw / 2, b: target.y - bh / 2, t: target.y + bh / 2 };
  }

  touching(target, what) {
    if (!target.visible) return false;
    const b = this.bounds(target);
    if (what === 'mouse-pointer') {
      return this.mouse.x >= b.l && this.mouse.x <= b.r && this.mouse.y >= b.b && this.mouse.y <= b.t;
    }
    if (what === 'edge') return b.l < -STAGE_W / 2 || b.r > STAGE_W / 2 || b.b < -STAGE_H / 2 || b.t > STAGE_H / 2;
    const other = this.findTarget(what);
    if (!other || other === target || !other.visible) return false;
    const o = this.bounds(other);
    return b.l < o.r && b.r > o.l && b.b < o.t && b.t > o.b;
  }

  /** Topmost visible sprite under a stage point (later sprites are in front). */
  spriteAt(x, y) {
    for (let i = this.project.sprites.length - 1; i >= 0; i--) {
      const s = this.project.sprites[i];
      if (!s.visible) continue;
      const b = this.bounds(s);
      if (x >= b.l && x <= b.r && y >= b.b && y <= b.t) return s;
    }
    return null;
  }

  /** Every broadcast name used in the project (for the dropdown). */
  broadcastNames() {
    const names = new Set();
    for (const t of this.allTargets()) {
      for (const s of t.scripts) {
        walkBlocks(s.blocks, (b) => {
          if (b.op.startsWith('event_') && typeof b.args.BROADCAST === 'string' && b.args.BROADCAST) names.add(b.args.BROADCAST);
        });
      }
    }
    return [...names];
  }
}

export { isBlock };
