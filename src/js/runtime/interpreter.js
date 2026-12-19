// Block execution. A script runs as a generator: it `yield`s to give the scheduler control.
//   yield          -> resume in the next round of this frame
//   yield 'tick'   -> sleep until the next frame (waits, glides, "until" loops)
// Statement handlers are plain functions, or generator functions when they need to yield.

import { isBlock } from '../blocks/model.js';
import { toNum, toStr, toBool, compare, clamp, wrapDegrees, isNumeric } from './values.js';
import { STAGE_W, STAGE_H } from './constants.js';

const ev = (c, b, name) => {
  const v = b.args[name];
  return isBlock(v) ? evalReporter(c, v) : v;
};
const N = (c, b, n) => toNum(ev(c, b, n));
const S = (c, b, n) => toStr(ev(c, b, n));
const B = (c, b, n) => toBool(ev(c, b, n));
const r6 = (v) => Math.round(v * 1e6) / 1e6;

export function evalReporter(c, b) {
  const f = REPORTERS[b.op];
  return f ? f(c, b) : 0;
}

export function* runStack(blocks, c) {
  for (const b of blocks) {
    const h = STATEMENTS[b.op];
    if (!h) continue;
    const r = h(c, b);
    if (r && typeof r.next === 'function') yield* r;
    if (c.thread.stopped) return;
  }
}

function* wait(c, secs) {
  const end = c.rt.now() + secs * 1000;
  do {
    yield 'tick';
  } while (c.rt.now() < end);
}

function* loopBody(c, b, i = 0) {
  yield* runStack(b.stacks[i], c);
}

// ---- motion helpers ---------------------------------------------------------------------------

function fence(rt, t) {
  const bnd = rt.bounds(t);
  const inset = Math.min(15, (bnd.r - bnd.l) / 2, (bnd.t - bnd.b) / 2);
  let dx = 0, dy = 0;
  if (bnd.r < -STAGE_W / 2 + inset) dx = -STAGE_W / 2 + inset - bnd.r;
  else if (bnd.l > STAGE_W / 2 - inset) dx = STAGE_W / 2 - inset - bnd.l;
  if (bnd.t < -STAGE_H / 2 + inset) dy = -STAGE_H / 2 + inset - bnd.t;
  else if (bnd.b > STAGE_H / 2 - inset) dy = STAGE_H / 2 - inset - bnd.b;
  t.x = r6(t.x + dx);
  t.y = r6(t.y + dy);
}

function setXY(c, x, y) {
  const t = c.target;
  if (t.isStage) return;
  t.x = r6(x);
  t.y = r6(y);
  fence(c.rt, t);
  c.rt.requestRedraw();
}

/** Where "go to / glide to / point towards" points: a stage position or null. */
function targetPos(c, what) {
  const rt = c.rt;
  if (what === 'mouse-pointer') return { x: rt.mouse.x, y: rt.mouse.y };
  if (what === 'random position') {
    return { x: Math.round(rt.random() * STAGE_W - STAGE_W / 2), y: Math.round(rt.random() * STAGE_H - STAGE_H / 2) };
  }
  const o = rt.findTarget(what);
  return o ? { x: o.x, y: o.y } : null;
}

function pickIndex(list, v) {
  if (!list.length) return -1;
  const byName = list.findIndex((x) => x.name === String(v));
  if (byName >= 0) return byName;
  if (isNumeric(v) || typeof v === 'number') {
    const n = Math.floor(toNum(v)) - 1;
    return ((n % list.length) + list.length) % list.length;
  }
  return -1;
}

function listIndex(v, len, allowEnd = false) {
  if (v === 'last') return allowEnd ? len + 1 : len;
  const n = Math.floor(toNum(v));
  return n >= 1 && n <= len + (allowEnd ? 1 : 0) ? n : 0;
}

function playSound(c, b) {
  const t = c.target;
  const i = pickIndex(t.sounds, ev(c, b, 'SOUND'));
  if (i < 0 || !c.rt.audio) return { durationMs: 0 };
  return c.rt.audio.play(t, t.sounds[i]) || { durationMs: 0 };
}

const setSize = (t, v) => { t.size = clamp(v, 5, 1000); };

// ---- statements -------------------------------------------------------------------------------

const STATEMENTS = {
  // motion
  motion_movesteps(c, b) {
    const t = c.target, d = (t.direction * Math.PI) / 180, n = N(c, b, 'STEPS');
    setXY(c, t.x + n * Math.sin(d), t.y + n * Math.cos(d));
  },
  motion_turnright(c, b) { c.target.direction = wrapDegrees(c.target.direction + N(c, b, 'DEGREES')); c.rt.requestRedraw(); },
  motion_turnleft(c, b) { c.target.direction = wrapDegrees(c.target.direction - N(c, b, 'DEGREES')); c.rt.requestRedraw(); },
  motion_goto(c, b) { const p = targetPos(c, S(c, b, 'TO')); if (p) setXY(c, p.x, p.y); },
  motion_gotoxy(c, b) { setXY(c, N(c, b, 'X'), N(c, b, 'Y')); },
  *motion_glideto(c, b) {
    const p = targetPos(c, S(c, b, 'TO'));
    if (p) yield* glide(c, N(c, b, 'SECS'), p.x, p.y);
  },
  *motion_glidesecstoxy(c, b) { yield* glide(c, N(c, b, 'SECS'), N(c, b, 'X'), N(c, b, 'Y')); },
  motion_pointindirection(c, b) { c.target.direction = wrapDegrees(N(c, b, 'DIRECTION')); c.rt.requestRedraw(); },
  motion_pointtowards(c, b) {
    const p = targetPos(c, S(c, b, 'TOWARDS'));
    if (!p || p.x === undefined) return;
    const dx = p.x - c.target.x, dy = p.y - c.target.y;
    if (dx === 0 && dy === 0) return;
    c.target.direction = wrapDegrees(90 - (Math.atan2(dy, dx) * 180) / Math.PI);
    c.rt.requestRedraw();
  },
  motion_changexby(c, b) { setXY(c, c.target.x + N(c, b, 'DX'), c.target.y); },
  motion_setx(c, b) { setXY(c, N(c, b, 'X'), c.target.y); },
  motion_changeyby(c, b) { setXY(c, c.target.x, c.target.y + N(c, b, 'DY')); },
  motion_sety(c, b) { setXY(c, c.target.x, N(c, b, 'Y')); },
  motion_ifonedgebounce(c) {
    const t = c.target;
    if (t.isStage) return;
    const bnd = c.rt.bounds(t);
    const dist = [
      ['left', Math.max(0, STAGE_W / 2 + bnd.l)],
      ['top', Math.max(0, STAGE_H / 2 - bnd.t)],
      ['right', Math.max(0, STAGE_W / 2 - bnd.r)],
      ['bottom', Math.max(0, STAGE_H / 2 + bnd.b)],
    ].reduce((m, x) => (x[1] < m[1] ? x : m));
    if (dist[1] > 0) return;
    const rad = (t.direction * Math.PI) / 180;
    let dx = Math.sin(rad), dy = Math.cos(rad);
    if (dist[0] === 'left') dx = Math.max(0.2, Math.abs(dx));
    else if (dist[0] === 'right') dx = -Math.max(0.2, Math.abs(dx));
    else if (dist[0] === 'top') dy = -Math.max(0.2, Math.abs(dy));
    else dy = Math.max(0.2, Math.abs(dy));
    t.direction = wrapDegrees((Math.atan2(dx, dy) * 180) / Math.PI);
    fence(c.rt, t);
    c.rt.requestRedraw();
  },
  motion_setrotationstyle(c, b) {
    const v = S(c, b, 'STYLE');
    if (['left-right', "don't rotate", 'all around'].includes(v)) c.target.rotationStyle = v;
    c.rt.requestRedraw();
  },

  // looks
  *looks_sayforsecs(c, b) { yield* bubble(c, S(c, b, 'MESSAGE'), false, N(c, b, 'SECS')); },
  looks_say(c, b) { setBubble(c, S(c, b, 'MESSAGE'), false); },
  *looks_thinkforsecs(c, b) { yield* bubble(c, S(c, b, 'MESSAGE'), true, N(c, b, 'SECS')); },
  looks_think(c, b) { setBubble(c, S(c, b, 'MESSAGE'), true); },
  looks_switchcostumeto(c, b) {
    const i = pickIndex(c.target.costumes, ev(c, b, 'COSTUME'));
    if (i >= 0) c.target.costume = i;
    c.rt.requestRedraw();
  },
  looks_nextcostume(c) {
    const t = c.target;
    if (t.costumes.length) t.costume = (t.costume + 1) % t.costumes.length;
    c.rt.requestRedraw();
  },
  looks_switchbackdropto(c, b) {
    const st = c.rt.stage, i = pickIndex(st.costumes, ev(c, b, 'BACKDROP'));
    if (i >= 0) st.costume = i;
    c.rt.requestRedraw();
  },
  looks_nextbackdrop(c) {
    const st = c.rt.stage;
    if (st.costumes.length) st.costume = (st.costume + 1) % st.costumes.length;
    c.rt.requestRedraw();
  },
  looks_changesizeby(c, b) { if (!c.target.isStage) setSize(c.target, c.target.size + N(c, b, 'CHANGE')); c.rt.requestRedraw(); },
  looks_setsizeto(c, b) { if (!c.target.isStage) setSize(c.target, N(c, b, 'SIZE')); c.rt.requestRedraw(); },
  looks_show(c) { c.target.visible = true; c.rt.requestRedraw(); },
  looks_hide(c) { c.target.visible = false; c.rt.requestRedraw(); },

  // sound
  *sound_playuntildone(c, b) {
    const h = playSound(c, b);
    yield* wait(c, (h.durationMs || 0) / 1000);
  },
  sound_play(c, b) { playSound(c, b); },
  sound_stopallsounds(c) { if (c.rt.audio) c.rt.audio.stopAll(); },
  sound_changevolumeby(c, b) { c.target.volume = clamp(c.target.volume + N(c, b, 'VOLUME'), 0, 100); },
  sound_setvolumeto(c, b) { c.target.volume = clamp(N(c, b, 'VOLUME'), 0, 100); },

  // events
  event_broadcast(c, b) { c.rt.broadcast(S(c, b, 'BROADCAST')); },
  *event_broadcastandwait(c, b) {
    const started = c.rt.broadcast(S(c, b, 'BROADCAST'));
    do {
      yield 'tick';
    } while (started.some((t) => !t.done && !t.stopped));
  },

  // control
  *control_wait(c, b) { yield* wait(c, N(c, b, 'DURATION')); },
  *control_repeat(c, b) {
    const n = Math.round(N(c, b, 'TIMES'));
    for (let i = 0; i < n; i++) {
      yield* loopBody(c, b);
      if (c.thread.stopped) return;
      if (c.rt.yieldPoint()) yield;
    }
  },
  *control_forever(c, b) {
    for (;;) {
      yield* loopBody(c, b);
      if (c.thread.stopped) return;
      if (c.rt.yieldPoint()) yield;
    }
  },
  *control_if(c, b) { if (B(c, b, 'CONDITION')) yield* loopBody(c, b); },
  *control_if_else(c, b) { yield* loopBody(c, b, B(c, b, 'CONDITION') ? 0 : 1); },
  *control_wait_until(c, b) { while (!B(c, b, 'CONDITION')) yield 'tick'; },
  *control_repeat_until(c, b) {
    while (!B(c, b, 'CONDITION')) {
      yield* loopBody(c, b);
      if (c.thread.stopped) return;
      if (c.rt.yieldPoint()) yield;
    }
  },
  control_stop(c, b) {
    if (S(c, b, 'STOP') === 'all') c.rt.stopAll();
    c.thread.stopped = true;
  },

  // sensing
  sensing_resettimer(c) { c.rt.timerStart = c.rt.now(); },

  // variables
  data_setvariableto(c, b) { const v = c.rt.lookupVariable(c.target, b.args.VARIABLE); if (v) v.value = ev(c, b, 'VALUE'); },
  data_changevariableby(c, b) { const v = c.rt.lookupVariable(c.target, b.args.VARIABLE); if (v) v.value = toNum(v.value) + N(c, b, 'VALUE'); },
  data_showvariable(c, b) { c.rt.setMonitor('var', b.args.VARIABLE, true); },
  data_hidevariable(c, b) { c.rt.setMonitor('var', b.args.VARIABLE, false); },

  // lists
  data_addtolist(c, b) { const l = c.rt.lookupList(c.target, b.args.LIST); if (l) l.items.push(ev(c, b, 'ITEM')); },
  data_deleteoflist(c, b) {
    const l = c.rt.lookupList(c.target, b.args.LIST);
    if (!l) return;
    const idx = ev(c, b, 'INDEX');
    if (idx === 'all') { l.items.length = 0; return; }
    const i = listIndex(idx, l.items.length);
    if (i) l.items.splice(i - 1, 1);
  },
  data_deletealloflist(c, b) { const l = c.rt.lookupList(c.target, b.args.LIST); if (l) l.items.length = 0; },
  data_insertatlist(c, b) {
    const l = c.rt.lookupList(c.target, b.args.LIST);
    if (!l) return;
    const i = listIndex(ev(c, b, 'INDEX'), l.items.length, true);
    if (i) l.items.splice(i - 1, 0, ev(c, b, 'ITEM'));
  },
  data_replaceitemoflist(c, b) {
    const l = c.rt.lookupList(c.target, b.args.LIST);
    if (!l) return;
    const i = listIndex(ev(c, b, 'INDEX'), l.items.length);
    if (i) l.items[i - 1] = ev(c, b, 'ITEM');
  },
  data_showlist(c, b) { c.rt.setMonitor('list', b.args.LIST, true); },
  data_hidelist(c, b) { c.rt.setMonitor('list', b.args.LIST, false); },
};

function setBubble(c, text, think) {
  c.target.bubble = text === '' ? null : { text, think };
  c.rt.requestRedraw();
}

function* bubble(c, text, think, secs) {
  const t = c.target;
  setBubble(c, text, think);
  const mine = t.bubble;
  yield* wait(c, secs);
  if (t.bubble === mine) { t.bubble = null; c.rt.requestRedraw(); }
}

function* glide(c, secs, x, y) {
  const t = c.target, rt = c.rt;
  const x0 = t.x, y0 = t.y, start = rt.now();
  const dur = secs * 1000;
  if (dur <= 0) { setXY(c, x, y); return; }
  for (;;) {
    const f = (rt.now() - start) / dur;
    if (f >= 1) { setXY(c, x, y); return; }
    setXY(c, x0 + (x - x0) * f, y0 + (y - y0) * f);
    yield 'tick';
  }
}

// ---- reporters --------------------------------------------------------------------------------

const MATH = {
  abs: Math.abs, floor: Math.floor, ceiling: Math.ceil, sqrt: Math.sqrt,
  sin: (x) => Math.round(Math.sin((x * Math.PI) / 180) * 1e10) / 1e10,
  cos: (x) => Math.round(Math.cos((x * Math.PI) / 180) * 1e10) / 1e10,
  tan: (x) => Math.tan((x * Math.PI) / 180),
  asin: (x) => (Math.asin(x) * 180) / Math.PI, acos: (x) => (Math.acos(x) * 180) / Math.PI, atan: (x) => (Math.atan(x) * 180) / Math.PI,
  ln: Math.log, log: Math.log10, 'e ^': Math.exp, '10 ^': (x) => 10 ** x,
};

const REPORTERS = {
  motion_xposition: (c) => Math.round(c.target.x * 100) / 100,
  motion_yposition: (c) => Math.round(c.target.y * 100) / 100,
  motion_direction: (c) => c.target.direction,
  looks_costumenumber: (c) => c.target.costume + 1,
  looks_size: (c) => Math.round(c.target.size),
  sound_volume: (c) => c.target.volume,

  sensing_touchingobject: (c, b) => c.rt.touching(c.target, S(c, b, 'OBJECT')),
  sensing_keypressed: (c, b) => c.rt.isKeyDown(S(c, b, 'KEY')),
  sensing_mousedown: (c) => c.rt.mouse.down,
  sensing_mousex: (c) => c.rt.mouse.x,
  sensing_mousey: (c) => c.rt.mouse.y,
  sensing_timer: (c) => (c.rt.now() - c.rt.timerStart) / 1000,
  sensing_distanceto: (c, b) => {
    const p = targetPos(c, S(c, b, 'TARGET'));
    return p ? Math.hypot(p.x - c.target.x, p.y - c.target.y) : 10000;
  },

  operator_add: (c, b) => N(c, b, 'A') + N(c, b, 'B'),
  operator_subtract: (c, b) => N(c, b, 'A') - N(c, b, 'B'),
  operator_multiply: (c, b) => N(c, b, 'A') * N(c, b, 'B'),
  operator_divide: (c, b) => N(c, b, 'A') / N(c, b, 'B'),
  operator_mod: (c, b) => {
    const a = N(c, b, 'A'), d = N(c, b, 'B');
    if (d === 0) return NaN;
    const r = a % d;
    return r !== 0 && (r < 0) !== (d < 0) ? r + d : r; // result takes the sign of the divisor
  },
  operator_random: (c, b) => {
    let lo = N(c, b, 'FROM'), hi = N(c, b, 'TO');
    if (lo > hi) [lo, hi] = [hi, lo];
    const whole = Number.isInteger(lo) && Number.isInteger(hi) && !String(ev(c, b, 'FROM')).includes('.') && !String(ev(c, b, 'TO')).includes('.');
    return whole ? Math.floor(c.rt.random() * (hi - lo + 1)) + lo : c.rt.random() * (hi - lo) + lo;
  },
  operator_gt: (c, b) => compare(ev(c, b, 'A'), ev(c, b, 'B')) > 0,
  operator_lt: (c, b) => compare(ev(c, b, 'A'), ev(c, b, 'B')) < 0,
  operator_equals: (c, b) => compare(ev(c, b, 'A'), ev(c, b, 'B')) === 0,
  operator_and: (c, b) => B(c, b, 'A') && B(c, b, 'B'),
  operator_or: (c, b) => B(c, b, 'A') || B(c, b, 'B'),
  operator_not: (c, b) => !B(c, b, 'A'),
  operator_join: (c, b) => S(c, b, 'A') + S(c, b, 'B'),
  operator_letter_of: (c, b) => { const i = Math.floor(N(c, b, 'LETTER')); return i >= 1 ? [...S(c, b, 'STRING')][i - 1] ?? '' : ''; },
  operator_length: (c, b) => [...S(c, b, 'STRING')].length,
  operator_round: (c, b) => Math.round(N(c, b, 'NUM')),
  operator_mathop: (c, b) => { const f = MATH[S(c, b, 'OP')]; const r = f ? f(N(c, b, 'NUM')) : 0; return Number.isNaN(r) ? 0 : r; },

  data_variable: (c, b) => { const v = c.rt.lookupVariable(c.target, b.args.VARIABLE); return v ? v.value : 0; },
  data_listcontents: (c, b) => {
    const l = c.rt.lookupList(c.target, b.args.LIST);
    if (!l) return '';
    const parts = l.items.map(toStr);
    return parts.every((p) => [...p].length === 1) ? parts.join('') : parts.join(' ');
  },
  data_itemoflist: (c, b) => {
    const l = c.rt.lookupList(c.target, b.args.LIST);
    if (!l) return '';
    const i = listIndex(ev(c, b, 'INDEX'), l.items.length);
    return i ? l.items[i - 1] : '';
  },
  data_lengthoflist: (c, b) => { const l = c.rt.lookupList(c.target, b.args.LIST); return l ? l.items.length : 0; },
  data_listcontainsitem: (c, b) => {
    const l = c.rt.lookupList(c.target, b.args.LIST);
    const item = ev(c, b, 'ITEM');
    return !!l && l.items.some((x) => compare(x, item) === 0);
  },
};
