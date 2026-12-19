// Turns laid-out blocks into SVG. Everything the user can type ends up in text nodes or
// attributes set through the DOM API (never innerHTML), so project data cannot inject markup.

import { CAT } from './defs.js';
import { M, layoutScript, makeEnv } from './layout.js';
import { stackPath, cPath, reporterPath, booleanPath, roundRectPath, FLAG_PATH, TURN_RIGHT_PATH, TURN_LEFT_PATH } from './paths.js';
import { HAT_H } from './paths.js';

const NS = 'http://www.w3.org/2000/svg';
export const FONT = '600 16px "Helvetica Neue", Helvetica, Arial, sans-serif';

export function el(name, attrs = {}, parent = null) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

let measureCtx = null;
/** Text width in layout px, measured with a canvas (and cached). */
export function measureText(text) {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = FONT;
    measureText.cache = new Map();
  }
  let w = measureText.cache.get(text);
  if (w === undefined) {
    w = Math.ceil(measureCtx.measureText(text).width);
    measureText.cache.set(text, w);
  }
  return w;
}

export const browserEnv = (ctx) => makeEnv({ measure: measureText, ctx });

export function shapePath(node) {
  const { shape, w, h } = node;
  switch (shape) {
    case 'hat': return stackPath(w, h, { hat: true });
    case 'cap': return stackPath(w, h, { cap: true });
    case 'stack': return stackPath(w, h);
    case 'c': return cPath(w, node.headers.map((x) => x.h), node.mouths.map((m) => m.h), M.bottomH, M.arm, { cap: node.cap });
    case 'boolean': return booleanPath(w, h);
    default: return reporterPath(w, h);
  }
}

function drawIcon(item, cat, parent) {
  const g = el('g', { transform: `translate(${item.x},${item.y + (item.h - 24) / 2})`, class: 'icon' }, parent);
  if (item.icon === 'flag') {
    el('path', { d: FLAG_PATH, fill: '#4CBF56', stroke: '#2E8F38', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
  } else {
    el('path', { d: item.icon === 'turnr' ? TURN_RIGHT_PATH : TURN_LEFT_PATH, fill: 'none', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  }
}

function drawField(item, node, cat, parent) {
  const part = item.part;
  const g = el('g', { class: `field field-${part.type}`, transform: `translate(${item.x},${item.y})`, 'data-bid': node.block.id, 'data-arg': part.arg, 'data-type': part.type }, parent);
  if (part.type === 'boolean') {
    el('path', { d: booleanPath(item.w, item.h), class: 'slot-bool', fill: cat.dark, stroke: cat.dark, 'stroke-width': 1 }, g);
    return;
  }
  if (part.type === 'menu') {
    el('path', { d: roundRectPath(item.w, item.h, 8), class: 'slot-menu', fill: cat.dark, stroke: cat.dark, 'stroke-width': 1 }, g);
    const t = el('text', { x: 12, y: item.h / 2, class: 'field-text menu-text' }, g);
    t.textContent = item.text;
    el('path', { d: `M${item.w - 18},${item.h / 2 - 2} h9 l-4.5,6 z`, fill: '#fff', opacity: 0.85 }, g);
    return;
  }
  const number = part.type === 'number';
  el('path', { d: number ? reporterPath(item.w, item.h) : roundRectPath(item.w, item.h, 8), class: 'slot-input', fill: '#fff', stroke: cat.dark, 'stroke-width': 1 }, g);
  const t = el('text', { x: item.w / 2, y: item.h / 2, class: 'field-text input-text', 'text-anchor': 'middle' }, g);
  t.textContent = item.text;
}

/** Render one laid-out block (and everything nested in it) into a <g>. */
export function renderNode(node, opts = {}) {
  const cat = CAT[node.def.cat];
  const g = el('g', { class: `block shape-${node.shape}`, 'data-bid': node.block.id });
  el('path', { d: shapePath(node), class: 'shape', fill: cat.color, stroke: cat.dark, 'stroke-width': 1 }, g);
  for (const row of node.rows) {
    for (const item of row.items) {
      if (item.kind === 'label') {
        const t = el('text', { x: item.x, y: item.y + item.h / 2, class: 'label' }, g);
        t.textContent = item.text;
      } else if (item.kind === 'icon') drawIcon(item, cat, g);
      else if (item.kind === 'arg') {
        if (item.node) {
          // keep the slot's own shape visible behind a reporter so a dragged-out block leaves a hole
          const child = renderNode(item.node, opts);
          child.setAttribute('transform', `translate(${item.x},${item.y})`);
          g.appendChild(child);
        } else drawField(item, node, cat, g);
      }
    }
  }
  for (const m of node.mouths) {
    for (const { node: child, y } of m.stack.nodes) {
      const c = renderNode(child, opts);
      c.setAttribute('transform', `translate(${m.x},${m.y + y})`);
      g.appendChild(c);
    }
  }
  return g;
}

/** Render a whole script into a <g class="script"> positioned at script.x/y. */
export function renderScript(script, env) {
  const layout = layoutScript(script, env);
  const g = el('g', { class: 'script', 'data-sid': script.id, transform: `translate(${script.x},${script.y})` });
  for (const { node, y } of layout.stack.nodes) {
    const b = renderNode(node);
    b.setAttribute('transform', `translate(0,${y})`);
    g.appendChild(b);
  }
  return { g, layout };
}

export { HAT_H };
