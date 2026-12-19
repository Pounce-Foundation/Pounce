// The stage: a 480 x 360 canvas (drawn at 2x for sharpness), speech bubbles, the on-stage
// variable / list monitors, and the mouse (hover, click, and dragging sprites around).

import { STAGE_W, STAGE_H } from '../runtime/constants.js';

const SCALE = 2;

export class StageView {
  /** hooks: { onSelectSprite(sprite), onSpriteMoved(sprite) } */
  constructor(host, rt, hooks) {
    this.host = host;
    this.rt = rt;
    this.hooks = hooks;
    this.dirty = true;
    this.images = new Map();
    this.canvas = document.createElement('canvas');
    this.canvas.width = STAGE_W * SCALE;
    this.canvas.height = STAGE_H * SCALE;
    this.canvas.className = 'stage-canvas';
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('aria-label', 'Stage');
    this.ctx = this.canvas.getContext('2d');
    host.appendChild(this.canvas);
    this.left = document.createElement('div');
    this.left.className = 'monitors monitors-left';
    this.right = document.createElement('div');
    this.right.className = 'monitors monitors-right';
    host.append(this.left, this.right);
    this.monitorEls = new Map();
    this.bindMouse();
  }

  setRuntime(rt) { this.rt = rt; this.monitorEls.forEach((m) => m.root.remove()); this.monitorEls.clear(); this.dirty = true; }
  invalidate() { this.dirty = true; }

  image(costume) {
    if (!costume) return null;
    let e = this.images.get(costume.data);
    if (!e) {
      const img = new Image();
      e = { img, ready: false };
      img.onload = () => { e.ready = true; this.dirty = true; };
      img.onerror = () => { e.failed = true; };
      img.src = costume.data;
      this.images.set(costume.data, e);
    }
    return e.ready ? e.img : null;
  }

  // ---- drawing -------------------------------------------------------------------------------

  draw() {
    const { ctx, rt } = this;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    const stage = rt.stage;
    const bg = this.image(stage.costumes[stage.costume]);
    if (bg) ctx.drawImage(bg, 0, 0, STAGE_W, STAGE_H);

    for (const s of rt.project.sprites) {
      if (!s.visible) continue;
      const c = s.costumes[s.costume];
      const img = this.image(c);
      if (!img) continue;
      ctx.save();
      ctx.translate(STAGE_W / 2 + s.x, STAGE_H / 2 - s.y);
      if (s.rotationStyle === 'all around') ctx.rotate(((s.direction - 90) * Math.PI) / 180);
      else if (s.rotationStyle === 'left-right' && s.direction < 0) ctx.scale(-1, 1);
      ctx.scale(s.size / 100, s.size / 100);
      ctx.drawImage(img, -c.cx, -c.cy, c.width, c.height);
      ctx.restore();
    }
    for (const s of rt.project.sprites) if (s.visible && s.bubble) this.drawBubble(s);
    this.dirty = false;
    this.updateMonitors();
  }

  drawBubble(s) {
    const { ctx } = this;
    const b = this.rt.bounds(s);
    ctx.save();
    ctx.font = '600 13px "Helvetica Neue", Helvetica, Arial, sans-serif';
    const maxW = 150;
    const lines = [];
    let line = '';
    for (const word of String(s.bubble.text).split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line);
    const lineH = 17, padX = 12, padY = 9;
    const w = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width))) + padX * 2;
    const h = lines.length * lineH + padY * 2;
    let x = STAGE_W / 2 + b.r - 6;
    const flip = x + w > STAGE_W - 4;
    if (flip) x = STAGE_W / 2 + b.l + 6 - w;
    let y = STAGE_H / 2 - b.t - h - 12;
    y = Math.max(4, y);
    x = Math.max(4, Math.min(STAGE_W - w - 4, x));
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#B9B9C6';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
    if (s.bubble.think) {
      ctx.beginPath(); ctx.arc(flip ? x + w - 14 : x + 14, y + h + 7, 4, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(flip ? x + w - 8 : x + 8, y + h + 14, 2.4, 0, 7); ctx.fill(); ctx.stroke();
    } else {
      const tx = flip ? x + w - 26 : x + 14;
      ctx.beginPath();
      ctx.moveTo(tx, y + h - 1); ctx.lineTo(flip ? tx + 14 : tx - 6, y + h + 12); ctx.lineTo(tx + (flip ? 4 : 20), y + h - 1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx, y + h); ctx.lineTo(flip ? tx + 14 : tx - 6, y + h + 12); ctx.lineTo(tx + (flip ? 4 : 20), y + h); ctx.stroke();
      ctx.fillRect(tx + 1, y + h - 2, flip ? 3 : 18, 3);
    }
    ctx.fillStyle = '#575E75';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, x + padX, y + padY + lineH * i + lineH / 2));
    ctx.restore();
  }

  // ---- monitors -------------------------------------------------------------------------------

  updateMonitors() {
    const rt = this.rt;
    const live = new Set();
    for (const m of rt.project.monitors) {
      if (!m.visible) continue;
      const found = this.findMonitored(m);
      if (!found) continue;
      const key = `${m.kind}:${m.id}`;
      live.add(key);
      let e = this.monitorEls.get(key);
      if (!e) {
        e = this.makeMonitor(m.kind);
        this.monitorEls.set(key, e);
        (m.kind === 'list' ? this.right : this.left).appendChild(e.root);
      }
      const label = found.owner.isStage ? found.item.name : `${found.owner.name}: ${found.item.name}`;
      if (e.label.textContent !== label) e.label.textContent = label;
      if (m.kind === 'var') {
        const text = String(found.item.value);
        if (e.value.textContent !== text) e.value.textContent = text;
      } else {
        this.updateList(e, found.item);
      }
    }
    for (const [key, e] of this.monitorEls) {
      if (!live.has(key)) { e.root.remove(); this.monitorEls.delete(key); }
    }
  }

  findMonitored(m) {
    const field = m.kind === 'var' ? 'variables' : 'lists';
    for (const t of this.rt.allTargets()) if (t[field][m.id]) return { owner: t, item: t[field][m.id] };
    return null;
  }

  makeMonitor(kind) {
    const root = document.createElement('div');
    root.className = `monitor monitor-${kind}`;
    const label = document.createElement('span');
    label.className = 'monitor-label';
    const e = { root, label };
    if (kind === 'var') {
      const value = document.createElement('span');
      value.className = 'monitor-value';
      root.append(label, value);
      e.value = value;
    } else {
      const head = document.createElement('div');
      head.className = 'monitor-head';
      head.appendChild(label);
      e.rows = document.createElement('div');
      e.rows.className = 'monitor-rows';
      e.foot = document.createElement('div');
      e.foot.className = 'monitor-foot';
      root.append(head, e.rows, e.foot);
      e.sig = '';
    }
    return e;
  }

  updateList(e, list) {
    const sig = `${list.items.length}|${list.items.slice(0, 200).join('\u0001')}`;
    if (sig !== e.sig) {
      e.sig = sig;
      e.rows.replaceChildren(...list.items.slice(0, 200).map((v, i) => {
        const row = document.createElement('div');
        row.className = 'monitor-row';
        const n = document.createElement('span');
        n.className = 'monitor-index';
        n.textContent = String(i + 1);
        const t = document.createElement('span');
        t.className = 'monitor-item';
        t.textContent = String(v);
        row.append(n, t);
        return row;
      }));
      e.foot.textContent = `length ${list.items.length}`;
    }
  }

  // ---- mouse ----------------------------------------------------------------------------------

  toStage(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * STAGE_W - STAGE_W / 2, y: STAGE_H / 2 - ((e.clientY - r.top) / r.height) * STAGE_H };
  }

  bindMouse() {
    const c = this.canvas;
    c.addEventListener('pointermove', (e) => {
      const p = this.toStage(e);
      this.rt.mouseMove(p.x, p.y);
      const d = this.dragging;
      if (d) {
        if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) d.moved = true;
        if (d.moved) {
          d.sprite.x = Math.round(p.x - d.dx);
          d.sprite.y = Math.round(p.y - d.dy);
          this.dirty = true;
          this.hooks.onSpriteMoved(d.sprite);
        }
      }
    });
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      c.focus();
      c.setPointerCapture(e.pointerId);
      const p = this.toStage(e);
      this.rt.mouseMove(p.x, p.y);
      this.rt.mouseDown();
      const s = this.rt.spriteAt(p.x, p.y);
      if (s) {
        this.dragging = { sprite: s, dx: p.x - s.x, dy: p.y - s.y, moved: false, sx: e.clientX, sy: e.clientY };
        this.hooks.onSelectSprite(s);
      }
    });
    const up = (e) => {
      this.rt.mouseUp();
      const d = this.dragging;
      this.dragging = null;
      if (d && !d.moved && e.type === 'pointerup') this.rt.clickTarget(d.sprite);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else this.host.requestFullscreen?.()?.catch?.(() => {});
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
