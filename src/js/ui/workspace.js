// The editing workspace: pan / zoom / grid, dragging with magnetic snapping and live previews,
// inline editing of inputs, dropdowns and the right-click menu. It edits `scripts` (the array of
// the selected sprite) in place and tells the app through `hooks` when something changed.

import { el, renderScript, browserEnv, shapePath, measureText } from '../blocks/render.js';
import { layoutScript } from '../blocks/layout.js';
import { findTarget, SNAP_RADIUS } from '../blocks/snap.js';
import { pickUp, drop, findBlock, createScript, cloneBlock, removeSingle, isBlock, isReporter } from '../blocks/model.js';
import { DEFS, argParts, menuItems } from '../blocks/defs.js';
import { booleanPath, roundRectPath, reporterPath } from '../blocks/paths.js';

const GRID = 24;
export const MIN_SCALE = 0.3;
export const MAX_SCALE = 1.8;
export const DEFAULT_SCALE = 0.75;
const DRAG_THRESHOLD = 4;
let uid = 0;

export class Workspace {
  /**
   * hooks: {
   *   getCtx(): menu context for dropdowns,
   *   onBeforeChange(): called before any edit (for undo),
   *   onChange(): called after an edit,
   *   onRunScript(script): a stack was clicked,
   *   onShowValue(script, block): a loose reporter was clicked -> returns text or null,
   *   deleteZone(): DOMRect of the palette (drop there to delete) or null,
   *   setDeleting(bool): palette feedback while hovering the delete zone,
   *   requestText(title, def): Promise<string|null>,
   * }
   */
  constructor(host, hooks) {
    this.host = host;
    this.hooks = hooks;
    this.scripts = [];
    this.view = { x: 40, y: 40, scale: DEFAULT_SCALE };
    this.rendered = new Map();
    this.drag = null;
    this.gesture = null;
    this.id = `ws${++uid}`;
    this.build();
  }

  // ---- DOM ----------------------------------------------------------------------------------

  build() {
    const h = this.host;
    h.classList.add('ws');
    this.svg = el('svg', { class: 'ws-svg', tabindex: -1 });
    const defs = el('defs', {}, this.svg);
    this.pattern = el('pattern', { id: `${this.id}-grid`, width: GRID, height: GRID, patternUnits: 'userSpaceOnUse' }, defs);
    el('circle', { cx: GRID / 2, cy: GRID / 2, r: 1.3, class: 'grid-dot' }, this.pattern);
    const f = el('filter', { id: `${this.id}-shadow`, x: '-20%', y: '-20%', width: '140%', height: '160%' }, defs);
    el('feDropShadow', { dx: 0, dy: 6, stdDeviation: 5, 'flood-color': '#000', 'flood-opacity': 0.45 }, f);
    el('rect', { class: 'ws-bg', width: '100%', height: '100%', fill: `url(#${this.id}-grid)` }, this.svg);
    this.root = el('g', { class: 'ws-root' }, this.svg);
    this.scriptLayer = el('g', { class: 'ws-scripts' }, this.root);
    this.markerLayer = el('g', { class: 'ws-markers' }, this.root);
    this.dragLayer = el('g', { class: 'ws-drag', filter: `url(#${this.id}-shadow)` }, this.root);
    h.appendChild(this.svg);

    this.controls = document.createElement('div');
    this.controls.className = 'ws-controls';
    for (const [label, title, fn] of [['+', 'Zoom in', () => this.zoomBy(1.2)], ['\u2212', 'Zoom out', () => this.zoomBy(1 / 1.2)], ['=', 'Reset zoom', () => this.resetView()]]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', fn);
      this.controls.appendChild(b);
    }
    h.appendChild(this.controls);

    this.editor = document.createElement('input');
    this.editor.className = 'ws-editor';
    this.editor.hidden = true;
    this.editor.spellcheck = false;
    h.appendChild(this.editor);

    this.popup = document.createElement('div');
    this.popup.className = 'popup';
    this.popup.hidden = true;
    h.appendChild(this.popup);

    this.bubble = document.createElement('div');
    this.bubble.className = 'value-bubble';
    this.bubble.hidden = true;
    h.appendChild(this.bubble);

    this.svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.svg.addEventListener('contextmenu', (e) => this.onContextMenu(e));
    document.addEventListener('pointerdown', (e) => {
      if (!this.popup.hidden && !this.popup.contains(e.target)) this.closePopup();
    }, true);
    this.applyView();
  }

  // ---- view (pan / zoom) ---------------------------------------------------------------------

  applyView() {
    const { x, y, scale } = this.view;
    this.root.setAttribute('transform', `translate(${x},${y}) scale(${scale})`);
    this.pattern.setAttribute('patternTransform', `translate(${x},${y}) scale(${scale})`);
  }
  getView() { return { ...this.view }; }
  setView(v) { this.view = { ...v }; this.applyView(); }
  resetView() { this.view = { x: 40, y: 40, scale: DEFAULT_SCALE }; this.applyView(); }

  zoomBy(factor, cx, cy) {
    const r = this.svg.getBoundingClientRect();
    const px = cx === undefined ? r.width / 2 : cx - r.left;
    const py = cy === undefined ? r.height / 2 : cy - r.top;
    const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.view.scale * factor));
    const k = s / this.view.scale;
    this.view.x = px - (px - this.view.x) * k;
    this.view.y = py - (py - this.view.y) * k;
    this.view.scale = s;
    this.applyView();
  }

  onWheel(e) {
    e.preventDefault();
    this.closePopup();
    if (e.ctrlKey || e.metaKey) this.zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    else {
      this.view.x -= e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      this.view.y -= e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      this.applyView();
    }
  }

  /** client pixels -> workspace units */
  toWS(clientX, clientY) {
    const r = this.svg.getBoundingClientRect();
    return { x: (clientX - r.left - this.view.x) / this.view.scale, y: (clientY - r.top - this.view.y) / this.view.scale };
  }

  // ---- scripts & rendering ---------------------------------------------------------------------

  setScripts(scripts) {
    this.scripts = scripts;
    this.closePopup();
    this.cancelEditor();
    this.refresh();
  }

  env() { return browserEnv(this.hooks.getCtx()); }

  refresh() {
    this.scriptLayer.replaceChildren();
    this.rendered.clear();
    const env = this.env();
    for (const s of this.scripts) {
      const r = renderScript(s, env);
      this.scriptLayer.appendChild(r.g);
      this.rendered.set(s.id, r);
    }
    if (this.running) this.setRunning(this.running);
  }

  setRunning(ids) {
    this.running = ids;
    for (const [id, r] of this.rendered) r.g.classList.toggle('running', ids.has(id));
  }

  placed() { return this.scripts.map((script) => ({ script, layout: this.rendered.get(script.id).layout })); }

  blockById(id) {
    const loc = findBlock(this.scripts, id);
    if (!loc) return null;
    return loc.parent ? loc.parent.args[loc.argName] : loc.list[loc.index];
  }

  // ---- pointer gestures ------------------------------------------------------------------------

  onPointerDown(e) {
    if (e.button !== 0) return;
    this.closePopup();
    this.commitEditor();
    const blockEl = e.target.closest('[data-bid]');
    const fieldEl = e.target.closest('.field');
    const g = { startX: e.clientX, startY: e.clientY, moved: false, pointerId: e.pointerId };
    if (blockEl) {
      g.type = 'block';
      g.bid = blockEl.dataset.bid;
      g.field = fieldEl && fieldEl.dataset.arg && fieldEl.dataset.type !== 'boolean' ? { el: fieldEl, arg: fieldEl.dataset.arg, type: fieldEl.dataset.type } : null;
    } else {
      g.type = 'pan';
      g.vx = this.view.x;
      g.vy = this.view.y;
      this.svg.classList.add('panning');
    }
    this.gesture = g;
    e.preventDefault();
    this.attach();
  }

  attach() {
    this._move = (e) => this.onPointerMove(e);
    this._up = (e) => this.onPointerUp(e);
    window.addEventListener('pointermove', this._move);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
  }
  detach() {
    window.removeEventListener('pointermove', this._move);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
  }

  onPointerMove(e) {
    const g = this.gesture;
    if (this.drag) { this.updateDrag(e); return; }
    if (!g) return;
    const dx = e.clientX - g.startX, dy = e.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) g.moved = true;
    if (!g.moved) return;
    if (g.type === 'pan') {
      this.view.x = g.vx + dx;
      this.view.y = g.vy + dy;
      this.applyView();
    } else if (g.type === 'block') {
      this.startDragFromWorkspace(g, e);
    }
  }

  onPointerUp(e) {
    const g = this.gesture;
    this.gesture = null;
    this.svg.classList.remove('panning');
    if (this.drag) { this.finishDrag(e); this.detach(); return; }
    this.detach();
    if (!g || g.moved) return;
    if (g.type === 'block') this.onClickBlock(g);
  }

  onClickBlock(g) {
    if (g.field) {
      const block = this.blockById(g.bid);
      if (!block) return;
      if (g.field.type === 'menu') this.openMenu(g.field.el, block, g.field.arg);
      else this.openEditor(g.field.el, block, g.field.arg, g.field.type);
      return;
    }
    const loc = findBlock(this.scripts, g.bid);
    if (!loc) return;
    const script = loc.script;
    const block = this.blockById(g.bid);
    if (script.blocks.length === 1 && isReporter(script.blocks[0])) {
      const text = this.hooks.onShowValue(script, script.blocks[0]);
      if (text !== null) this.showBubble(this.rendered.get(script.id).g, text);
    } else {
      this.hooks.onRunScript(script, block);
    }
  }

  // ---- dragging ----------------------------------------------------------------------------------

  startDragFromWorkspace(g, e) {
    const loc = findBlock(this.scripts, g.bid);
    if (!loc) { this.gesture = null; return; }
    const layout = this.rendered.get(loc.script.id).layout;
    const pl = layout.placements.find((p) => p.block.id === g.bid);
    const absX = loc.script.x + pl.x, absY = loc.script.y + pl.y;
    this.hooks.onBeforeChange();
    const taken = pickUp(this.scripts, g.bid);
    const p = this.toWS(g.startX, g.startY);
    this.refresh();
    this.beginDrag(taken.blocks, absX, absY, { x: p.x - absX, y: p.y - absY }, false);
    this.updateDrag(e);
  }

  /** Called by the palette: blocks cloned from the flyout follow the pointer. */
  beginExternalDrag(blocks, e, grabUnits) {
    this.closePopup();
    const p = this.toWS(e.clientX, e.clientY);
    this.beginDrag(blocks, p.x - grabUnits.x, p.y - grabUnits.y, grabUnits, true);
    this.gesture = null;
    this.attach();
    this.updateDrag(e);
  }

  beginDrag(blocks, x, y, offset, fromFlyout) {
    const script = createScript(blocks, x, y);
    const { g, layout } = renderScript(script, this.env());
    g.classList.add('dragging');
    this.dragLayer.replaceChildren(g);
    this.drag = { script, g, layout, offset, fromFlyout, target: null, deleting: false };
  }

  dragInfo() {
    const d = this.drag;
    const nodes = d.layout.stack.nodes;
    const first = nodes[0].node, last = nodes[nodes.length - 1].node;
    return {
      kind: first.shape === 'reporter' || first.shape === 'boolean' ? 'reporter' : 'stack',
      x: d.script.x, y: d.script.y, w: first.w, h: first.h, height: d.layout.h,
      isBoolean: first.shape === 'boolean', startsWithHat: first.shape === 'hat', endsWithCap: !!last.cap,
    };
  }

  overRect(rect, e) { return !!rect && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom; }

  updateDrag(e) {
    const d = this.drag;
    const p = this.toWS(e.clientX, e.clientY);
    d.script.x = p.x - d.offset.x;
    d.script.y = p.y - d.offset.y;
    d.g.setAttribute('transform', `translate(${d.script.x},${d.script.y})`);
    const deleting = this.overRect(this.hooks.deleteZone(), e);
    if (deleting !== d.deleting) { d.deleting = deleting; this.hooks.setDeleting(deleting); }
    const inside = this.overRect(this.svg.getBoundingClientRect(), e);
    d.target = !deleting && inside ? findTarget(this.dragInfo(), this.placed(), SNAP_RADIUS) : null;
    d.inside = inside;
    this.drawMarker(d.target);
    d.g.classList.toggle('will-delete', deleting);
  }

  drawMarker(t) {
    this.markerLayer.replaceChildren();
    if (!t) return;
    if (t.type === 'slot') {
      const block = this.blockById(t.blockId);
      const part = argParts(DEFS[block.op]).find((p) => p.arg === t.argName);
      const d = part.type === 'boolean' ? booleanPath(t.w, t.h) : part.type === 'number' ? reporterPath(t.w, t.h) : roundRectPath(t.w, t.h, 8);
      el('path', { d, class: 'marker-slot', transform: `translate(${t.x},${t.y})` }, this.markerLayer);
      return;
    }
    const info = this.dragInfo();
    const first = this.drag.layout.stack.nodes[0].node;
    const g = el('g', { class: 'marker', transform: `translate(${t.x},${t.y})` }, this.markerLayer);
    el('path', { d: shapePath(first), class: 'marker-shape' }, g);
    // the insertion bar: a bright line where the new block will click in
    const w = Math.max(40, info.w);
    el('rect', { x: 0, y: t.type === 'before' ? first.h - 2 : -2, width: w, height: 4, rx: 2, class: 'insert-bar' }, g);
  }

  finishDrag(e) {
    const d = this.drag;
    this.drag = null;
    this.dragLayer.replaceChildren();
    this.markerLayer.replaceChildren();
    this.hooks.setDeleting(false);
    const blocks = d.script.blocks;
    if (d.deleting) {
      this.hooks.onChange(); // the blocks are simply gone (undo can bring them back)
      this.refresh();
      return;
    }
    const t = d.target;
    if (!t && d.fromFlyout && !d.inside) { this.refresh(); return; } // dropped on the stage etc.: nothing was added
    if (d.fromFlyout) this.hooks.onBeforeChange();
    if (t) drop(this.scripts, blocks, t.type === 'before' ? { type: 'before', scriptId: t.scriptId, x: t.x, y: t.y } : t);
    else {
      const r = this.svg.getBoundingClientRect();
      const x = Math.max(-this.view.x / this.view.scale, d.script.x);
      const y = Math.max(-this.view.y / this.view.scale, d.script.y);
      drop(this.scripts, blocks, { type: 'free', x: Math.min(x, (r.width - this.view.x) / this.view.scale - 40), y: Math.min(y, (r.height - this.view.y) / this.view.scale - 20) });
    }
    this.refresh();
    this.hooks.onChange();
  }

  // ---- inline editing -----------------------------------------------------------------------------

  openEditor(fieldEl, block, argName, type) {
    this.cancelEditor();
    const hostRect = this.host.getBoundingClientRect();
    const r = fieldEl.getBoundingClientRect();
    const ed = this.editor;
    const value = block.args[argName];
    ed.value = isBlock(value) ? '' : String(value ?? '');
    ed.className = `ws-editor ${type}`;
    Object.assign(ed.style, {
      left: `${r.left - hostRect.left}px`, top: `${r.top - hostRect.top}px`,
      width: `${Math.max(r.width, 48)}px`, height: `${r.height}px`,
      fontSize: `${16 * this.view.scale}px`, borderRadius: type === 'number' ? `${r.height / 2}px` : '8px',
    });
    ed.hidden = false;
    this.editing = { block, argName, type };
    ed.focus();
    ed.select();
    ed.onkeydown = (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); this.commitEditor(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); this.cancelEditor(); }
      ev.stopPropagation();
    };
    ed.onblur = () => this.commitEditor();
  }

  commitEditor() {
    const cur = this.editing;
    if (!cur) return;
    this.editing = null;
    const ed = this.editor;
    ed.hidden = true;
    ed.onblur = null;
    let v = ed.value;
    if (cur.type === 'number') {
      const t = v.trim();
      if (t === '') v = '';
      else if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) v = Number(t);
      else return; // not a number: keep the old value
    }
    if (v === cur.block.args[cur.argName]) return;
    this.hooks.onBeforeChange();
    cur.block.args[cur.argName] = v;
    this.refresh();
    this.hooks.onChange();
  }

  cancelEditor() {
    this.editing = null;
    this.editor.onblur = null;
    this.editor.hidden = true;
  }

  async openMenu(fieldEl, block, argName) {
    const part = argParts(DEFS[block.op]).find((p) => p.arg === argName);
    const items = menuItems(part.menu, this.hooks.getCtx()).map((i) => ({ label: i.l, value: i.v, checked: i.v === block.args[argName] }));
    if (part.menu === 'broadcasts') items.push({ label: 'New message', value: '__new__' });
    if (!items.length) items.push({ label: part.menu === 'variables' ? 'Make a variable first' : part.menu === 'lists' ? 'Make a list first' : '(nothing here yet)', disabled: true });
    const r = fieldEl.getBoundingClientRect();
    this.showPopup(r.left, r.bottom + 2, items, async (it) => {
      let value = it.value;
      if (value === '__new__') {
        value = await this.hooks.requestText('New message', 'message1');
        if (!value) return;
      }
      this.hooks.onBeforeChange();
      block.args[argName] = value;
      this.refresh();
      this.hooks.onChange();
    });
  }

  showPopup(clientX, clientY, items, onPick) {
    const hr = this.host.getBoundingClientRect();
    const pop = this.popup;
    pop.replaceChildren();
    for (const it of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `popup-item${it.checked ? ' checked' : ''}`;
      b.textContent = it.label;
      b.disabled = !!it.disabled;
      b.addEventListener('click', () => { this.closePopup(); onPick(it); });
      pop.appendChild(b);
    }
    pop.hidden = false;
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    pop.style.left = `${Math.max(4, Math.min(clientX - hr.left, hr.width - pw - 4))}px`;
    pop.style.top = `${Math.max(4, Math.min(clientY - hr.top, hr.height - ph - 4))}px`;
    const sel = pop.querySelector('.checked');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }
  closePopup() { this.popup.hidden = true; }

  showBubble(scriptG, text) {
    const hr = this.host.getBoundingClientRect(), r = scriptG.getBoundingClientRect();
    const b = this.bubble;
    b.textContent = text;
    b.hidden = false;
    b.style.left = `${r.left - hr.left + r.width / 2}px`;
    b.style.top = `${r.top - hr.top - 8}px`;
    clearTimeout(this._bubbleTimer);
    this._bubbleTimer = setTimeout(() => { b.hidden = true; }, 2500);
  }

  // ---- context menu -------------------------------------------------------------------------------------

  onContextMenu(e) {
    e.preventDefault();
    if (this.drag) return;
    const bid = e.target.closest('[data-bid]')?.dataset.bid;
    const items = [];
    if (bid) {
      items.push({ label: 'Duplicate', value: 'dup', bid }, { label: 'Delete Block', value: 'del', bid });
    } else {
      items.push({ label: 'Clean up Blocks', value: 'clean' });
      if (this.hooks.canUndo?.()) items.push({ label: 'Undo', value: 'undo' });
      if (this.hooks.canRedo?.()) items.push({ label: 'Redo', value: 'redo' });
    }
    this.showPopup(e.clientX, e.clientY, items, (it) => this.menuAction(it));
  }

  menuAction(it) {
    if (it.value === 'undo') return this.hooks.undo();
    if (it.value === 'redo') return this.hooks.redo();
    this.hooks.onBeforeChange();
    if (it.value === 'dup') {
      const loc = findBlock(this.scripts, it.bid);
      if (!loc) return;
      const origin = loc.script;
      const layout = this.rendered.get(origin.id).layout;
      const pl = layout.placements.find((p) => p.block.id === it.bid);
      const src = loc.parent ? [loc.parent.args[loc.argName]] : loc.list.slice(loc.index);
      this.scripts.push(createScript(src.map(cloneBlock), origin.x + pl.x + 30, origin.y + pl.y + 30));
    } else if (it.value === 'del') {
      removeSingle(this.scripts, it.bid);
    } else if (it.value === 'clean') {
      this.cleanUp();
    }
    this.refresh();
    this.hooks.onChange();
  }

  cleanUp() {
    const sorted = [...this.scripts].sort((a, b) => a.y - b.y || a.x - b.x);
    let y = 24;
    for (const s of sorted) {
      s.x = 24;
      s.y = y;
      y += layoutScript(s, this.env()).h + 28;
    }
  }
}

export { measureText };
