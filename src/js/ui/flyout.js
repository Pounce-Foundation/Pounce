// The block palette (left of the workspace): every category's blocks in one scrolling column.
// Dragging a block out clones it into the workspace; dropping blocks back on the palette
// deletes them (the workspace asks `deleteZone()`).

import { el, renderScript, browserEnv } from '../blocks/render.js';
import { CATEGORIES, CAT } from '../blocks/defs.js';
import { createBlock, createScript, cloneBlock } from '../blocks/model.js';
import { DEFAULT_SCALE } from './workspace.js';

const SCALE = DEFAULT_SCALE;
const PAD_X = 16;
const GAP = 14;

const SECTIONS = {
  motion: ['motion_movesteps', 'motion_turnright', 'motion_turnleft', 'motion_goto', 'motion_gotoxy', 'motion_glideto', 'motion_glidesecstoxy', 'motion_pointindirection', 'motion_pointtowards', 'motion_changexby', 'motion_setx', 'motion_changeyby', 'motion_sety', 'motion_ifonedgebounce', 'motion_setrotationstyle', 'motion_xposition', 'motion_yposition', 'motion_direction'],
  looks: ['looks_sayforsecs', 'looks_say', 'looks_thinkforsecs', 'looks_think', 'looks_switchcostumeto', 'looks_nextcostume', 'looks_switchbackdropto', 'looks_nextbackdrop', 'looks_changesizeby', 'looks_setsizeto', 'looks_show', 'looks_hide', 'looks_costumenumber', 'looks_size'],
  sound: ['sound_playuntildone', 'sound_play', 'sound_stopallsounds', 'sound_changevolumeby', 'sound_setvolumeto', 'sound_volume'],
  events: ['event_whenflagclicked', 'event_whenkeypressed', 'event_whenthisspriteclicked', 'event_whenbroadcastreceived', 'event_broadcast', 'event_broadcastandwait'],
  control: ['control_wait', 'control_repeat', 'control_forever', 'control_if', 'control_if_else', 'control_wait_until', 'control_repeat_until', 'control_stop'],
  sensing: ['sensing_touchingobject', 'sensing_keypressed', 'sensing_mousedown', 'sensing_mousex', 'sensing_mousey', 'sensing_distanceto', 'sensing_timer', 'sensing_resettimer'],
  operators: ['operator_add', 'operator_subtract', 'operator_multiply', 'operator_divide', 'operator_random', 'operator_gt', 'operator_lt', 'operator_equals', 'operator_and', 'operator_or', 'operator_not', 'operator_join', 'operator_letter_of', 'operator_length', 'operator_mod', 'operator_round', 'operator_mathop'],
  variables: ['data_setvariableto', 'data_changevariableby', 'data_showvariable', 'data_hidevariable'],
  lists: ['data_addtolist', 'data_deleteoflist', 'data_deletealloflist', 'data_insertatlist', 'data_replaceitemoflist', 'data_itemoflist', 'data_lengthoflist', 'data_listcontainsitem', 'data_showlist', 'data_hidelist'],
};

export class Flyout {
  /**
   * hooks: { getCtx(), getVariables(), getLists(), monitorVisible(kind,id), toggleMonitor(kind,id),
   *          makeVariable(), makeList(), beginDrag(blocks, event, grabUnits), onClickBlock(block),
   *          onActiveCategory(id) }
   */
  constructor(host, hooks) {
    this.host = host;
    this.hooks = hooks;
    this.scrollY = 0;
    this.contentH = 0;
    this.sections = {};
    this.svg = el('svg', { class: 'flyout-svg' });
    this.root = el('g', { class: 'flyout-root' }, this.svg);
    host.appendChild(this.svg);
    this.svg.addEventListener('wheel', (e) => { e.preventDefault(); this.scrollTo(this.scrollY + e.deltaY); }, { passive: false });
    this.svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.scripts = new Map();
  }

  /** Re-create every block (the sprite, its costumes / sounds / variables may have changed). */
  rebuild() {
    const ctx = this.hooks.getCtx();
    const env = browserEnv(ctx);
    const vars = this.hooks.getVariables();
    const lists = this.hooks.getLists();
    this.root.replaceChildren();
    this.scripts.clear();
    this.sections = {};
    this.buttons = [];
    let y = 12;

    const heading = (cat) => {
      this.sections[cat.id] = y;
      const t = el('text', { x: PAD_X, y: y + 10, class: 'flyout-heading', fill: cat.color }, this.root);
      t.textContent = cat.name;
      y += 28;
    };
    const place = (block, x = PAD_X) => {
      const script = createScript([block], x, y);
      const { g, layout } = renderScript(script, env);
      g.classList.add('flyout-script');
      this.root.appendChild(g);
      this.scripts.set(script.id, { script, layout });
      y += layout.h + GAP + (block.op === 'event_whenflagclicked' || DEFS_HAT(block) ? 6 : 0);
      return script;
    };
    const button = (label, action, color) => {
      const g = el('g', { class: 'flyout-button', transform: `translate(${PAD_X},${y})`, 'data-action': action }, this.root);
      const w = Math.min(200, 28 + label.length * 9);
      el('rect', { width: w, height: 34, rx: 6, fill: color || '#3a3a3a', stroke: 'rgba(255,255,255,.25)' }, g);
      const t = el('text', { x: w / 2, y: 18, 'text-anchor': 'middle', class: 'flyout-button-text' }, g);
      t.textContent = label;
      y += 34 + GAP;
    };
    const checkbox = (kind, id) => {
      const on = this.hooks.monitorVisible(kind, id);
      const g = el('g', { class: `flyout-check${on ? ' on' : ''}`, transform: `translate(${PAD_X},${y + 6})`, 'data-monitor': `${kind}:${id}` }, this.root);
      el('rect', { width: 22, height: 22, rx: 5 }, g);
      if (on) el('path', { d: 'M5,11 L10,16 L18,6', class: 'tick' }, g);
    };
    const defaults = {
      looks_switchcostumeto: { COSTUME: ctx.costumes[0] ?? '' },
      looks_switchbackdropto: { BACKDROP: ctx.backdrops[0] ?? '' },
      sound_playuntildone: { SOUND: ctx.sounds[0] ?? '' },
      sound_play: { SOUND: ctx.sounds[0] ?? '' },
    };

    for (const cat of CATEGORIES) {
      if (cat.id === 'motion' && this.hooks.isStage()) continue; // the stage does not move
      heading(cat);
      if (cat.id === 'variables') {
        button('Make a Variable', 'makevar', cat.dark);
        for (const v of vars) {
          checkbox('var', v.id);
          place(createBlock('data_variable', { VARIABLE: v.id }), PAD_X + 30);
        }
      }
      if (cat.id === 'lists') {
        button('Make a List', 'makelist', cat.dark);
        for (const l of lists) {
          checkbox('list', l.id);
          place(createBlock('data_listcontents', { LIST: l.id }), PAD_X + 30);
        }
      }
      for (const op of SECTIONS[cat.id]) {
        const over = { ...(defaults[op] || {}) };
        if (cat.id === 'variables' && vars[0]) over.VARIABLE = vars[0].id;
        if (cat.id === 'lists' && lists[0]) over.LIST = lists[0].id;
        place(createBlock(op, over));
      }
      y += 12;
    }
    this.contentH = y;
    this.applyScroll();
  }

  applyScroll() {
    this.root.setAttribute('transform', `translate(0,${-this.scrollY}) scale(${SCALE})`);
    // the scale applies to the whole column: keep section y-values in unscaled units
  }

  scrollTo(y) {
    const max = Math.max(0, this.contentH * SCALE - this.host.clientHeight + 40);
    this.scrollY = Math.max(0, Math.min(max, y));
    this.applyScroll();
    this.hooks.onActiveCategory(this.activeCategory());
  }

  scrollToCategory(id) {
    if (this.sections[id] !== undefined) this.scrollTo(this.sections[id] * SCALE - 4);
  }

  activeCategory() {
    let active = CATEGORIES[0].id;
    for (const c of CATEGORIES) if (this.sections[c.id] !== undefined && this.sections[c.id] * SCALE - 8 <= this.scrollY + 1) active = c.id;
    return active;
  }

  // ---- pointer -----------------------------------------------------------------------------

  onPointerDown(e) {
    if (e.button !== 0) return;
    const action = e.target.closest('[data-action]');
    const monitor = e.target.closest('[data-monitor]');
    if (action) {
      e.preventDefault();
      if (action.dataset.action === 'makevar') this.hooks.makeVariable();
      else this.hooks.makeList();
      return;
    }
    if (monitor) {
      e.preventDefault();
      const [kind, id] = monitor.dataset.monitor.split(':');
      this.hooks.toggleMonitor(kind, id);
      return;
    }
    const scriptEl = e.target.closest('.flyout-script');
    if (!scriptEl) return;
    e.preventDefault();
    const entry = this.scripts.get(scriptEl.dataset.sid);
    if (!entry) return;
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;
    const move = (ev) => {
      if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) {
        dragging = true;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        const r = this.svg.getBoundingClientRect();
        const grab = {
          x: (start.x - (r.left + entry.script.x * SCALE)) / SCALE,
          y: (start.y - (r.top - this.scrollY + entry.script.y * SCALE)) / SCALE,
        };
        this.hooks.beginDrag([cloneBlock(entry.script.blocks[0])], ev, grab);
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!dragging) this.hooks.onClickBlock(cloneBlock(entry.script.blocks[0]));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  setDeleting(on) { this.host.classList.toggle('deleting', on); }
  rect() { return this.host.getBoundingClientRect(); }
}

import { DEFS } from '../blocks/defs.js';
function DEFS_HAT(block) { return DEFS[block.op].shape === 'hat'; }
export { CAT };
