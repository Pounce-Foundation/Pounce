// Pure block layout: given a block tree, compute the size and position of every part.
// No DOM here (text width comes from `env.measure`), so it runs and is tested in Node.

import { DEFS, isReporterShape, isCap, menuLabel } from './defs.js';
import { isBlock } from './model.js';
import { NOTCH, HAT_H } from './paths.js';

export const M = {
  font: 16, lineH: 20,
  rowH: 48, padY: 8, padX: 16, gap: 8,
  reporterH: 40, reporterPadY: 4, reporterPadX: 12, booleanPadX: 24,
  pillH: 32, pillMinW: 40, inputPadX: 12, arrowW: 22, boolSlotW: 52, iconW: 24,
  arm: 32, bottomH: 32, mouthMinH: 40, cMinW: 100, hatMinW: 130, stackMinW: 64,
};

/**
 * env = {
 *   measure(text) -> width in px at M.font,
 *   label(menuId, value) -> text shown for a dropdown value,
 *   nameOf(kind, id) -> the name of a variable / list,
 * }
 */
function layoutItem(part, block, env) {
  if (typeof part === 'string') return { kind: 'label', text: part, w: env.measure(part), h: M.lineH };
  if (part.icon) return { kind: 'icon', icon: part.icon, w: M.iconW, h: M.lineH + 4 };
  const value = block.args[part.arg];
  if (isBlock(value)) {
    const node = layoutBlock(value, env);
    return { kind: 'arg', part, node, w: node.w, h: node.h, filled: true };
  }
  if (part.type === 'ref') {
    const text = env.nameOf(part.kind, value);
    return { kind: 'label', text, w: env.measure(text), h: M.lineH };
  }
  if (part.type === 'boolean') return { kind: 'arg', part, w: M.boolSlotW, h: M.pillH, filled: false };
  if (part.type === 'menu') {
    const text = env.label(part.menu, value);
    return { kind: 'arg', part, text, w: Math.max(M.pillMinW, env.measure(text) + M.inputPadX + M.arrowW), h: M.pillH, filled: false };
  }
  const text = String(value ?? '');
  return { kind: 'arg', part, text, w: Math.max(M.pillMinW, env.measure(text) + 2 * M.inputPadX), h: M.pillH, filled: false };
}

function layoutRow(row, block, env, reporter, boolean) {
  const items = row.map((p) => layoutItem(p, block, env));
  const padX = boolean ? M.booleanPadX : reporter ? M.reporterPadX : M.padX;
  const padY = reporter ? M.reporterPadY : M.padY;
  const base = reporter ? M.reporterH : M.rowH;
  const tallest = items.reduce((m, i) => Math.max(m, i.h), 0);
  const h = Math.max(base, tallest + 2 * padY);
  let x = padX;
  for (const it of items) {
    it.x = x;
    it.y = (h - it.h) / 2;
    x += it.w + M.gap;
  }
  const w = x - M.gap + padX;
  return { items, w, h };
}

/** Lay out a vertical stack of blocks. Returns { nodes: [{ node, y }], w, h }. */
export function layoutStack(blocks, env) {
  const nodes = [];
  let y = 0;
  let w = 0;
  for (const b of blocks) {
    const node = layoutBlock(b, env);
    nodes.push({ node, y });
    y += node.h;
    w = Math.max(w, node.w);
  }
  return { nodes, w, h: y };
}

export function layoutBlock(block, env) {
  const def = DEFS[block.op];
  const shape = def.shape;
  const reporter = isReporterShape(shape);
  const boolean = shape === 'boolean';
  const node = { block, def, shape, cap: isCap(def), rows: [], mouths: [], headers: [], w: 0, h: 0, hatH: 0 };

  const rows = def.rows.map((r) => layoutRow(r, block, env, reporter, boolean));
  const hat = shape === 'hat';
  node.hatH = hat ? HAT_H : 0;
  let y = node.hatH;
  let w = Math.max(...rows.map((r) => r.w));
  if (shape === 'c') {
    w = Math.max(w, M.cMinW);
    rows.forEach((row, i) => {
      node.rows.push({ ...row, y });
      node.headers.push({ y, h: row.h });
      for (const it of row.items) {
        it.y += y;
      }
      y += row.h;
      const stack = layoutStack(block.stacks[i], env);
      const mh = block.stacks[i].length ? stack.h : M.mouthMinH;
      node.mouths.push({ x: M.arm, y, h: mh, stack });
      y += mh;
    });
    node.h = y + M.bottomH;
  } else {
    const row = rows[0];
    node.rows.push({ ...row, y });
    for (const it of row.items) it.y += y;
    y += row.h;
    node.h = y;
    if (hat) w = Math.max(w, M.hatMinW);
    else if (!reporter) w = Math.max(w, M.stackMinW);
  }
  node.w = w;
  return node;
}

/** Items (labels, args, icons) of a laid-out block, in absolute block-space. */
export function itemsOf(node) {
  return node.rows.flatMap((r) => r.items);
}

/**
 * Lay out a whole script and flatten it: every block's absolute rectangle (relative to the
 * script origin), every input slot, and the connection points used for snapping.
 */
export function layoutScript(script, env) {
  const stack = layoutStack(script.blocks, env);
  const out = { script, stack, w: stack.w, h: stack.h, placements: [], slots: [], nexts: [], mouths: [], top: null };
  stack.nodes.forEach(({ node, y }, i) => place(node, 0, y, out, i === 0 && !isReporterShape(node.shape) ? true : false));
  return out;
}

function place(node, ox, oy, out, isScriptTop) {
  const reporter = isReporterShape(node.shape);
  out.placements.push({ block: node.block, node, x: ox, y: oy, w: node.w, h: node.h, reporter });
  if (isScriptTop && node.shape !== 'hat') out.top = { blockId: node.block.id, x: ox, y: oy };
  if (!reporter && !node.cap) out.nexts.push({ blockId: node.block.id, x: ox, y: oy + node.h, hasNext: false });
  for (const it of itemsOf(node)) {
    if (it.kind !== 'arg') continue;
    const accepts = it.part.type === 'menu' ? null : it.part.type === 'boolean' ? 'boolean' : 'any';
    if (accepts) {
      out.slots.push({ blockId: node.block.id, argName: it.part.arg, type: it.part.type, x: ox + it.x, y: oy + it.y, w: it.w, h: it.h, occupied: !!it.filled });
    }
    if (it.node) place(it.node, ox + it.x, oy + it.y, out, false);
  }
  node.mouths.forEach((m, index) => {
    out.mouths.push({ blockId: node.block.id, index, x: ox + m.x, y: oy + m.y, empty: m.stack.nodes.length === 0 });
    m.stack.nodes.forEach(({ node: child, y }) => place(child, ox + m.x, oy + m.y + y, out, false));
  });
  // a nested stack block's "next" connection already exists above; mark followers
}

/** Mark which `nexts` already have something below them (needed for insertion rules). */
export function markFollowers(layout) {
  const byId = new Map(layout.nexts.map((n) => [n.blockId, n]));
  const visit = (blocks) => {
    blocks.forEach((b, i) => {
      if (i < blocks.length - 1 && byId.has(b.id)) byId.get(b.id).hasNext = true;
      b.stacks.forEach(visit);
      for (const v of Object.values(b.args)) if (isBlock(v)) visit([v]);
    });
  };
  visit(layout.script.blocks);
  return layout;
}

/** Approximate text width without a canvas (Node, tests): good enough for layout maths. */
export function estimateMeasure(text) {
  let w = 0;
  for (const ch of String(text)) w += /[A-Z]/.test(ch) ? 10.6 : /[ilj.,:;!'|]/.test(ch) ? 4.6 : /[mwMW@]/.test(ch) ? 13 : 8.4;
  return Math.ceil(w);
}

export function makeEnv({ measure = estimateMeasure, ctx = {}, nameOf } = {}) {
  return {
    measure,
    label: (menuId, value) => menuLabel(menuId, value, ctx),
    nameOf: nameOf || ((kind, id) => {
      const list = kind === 'list' ? ctx.lists : ctx.variables;
      const hit = (list || []).find((x) => x.id === id);
      return hit ? hit.name : '?';
    }),
  };
}
