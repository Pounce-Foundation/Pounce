// Snapping: given what is being dragged and where the other scripts are, find the nearest
// place it would connect. Pure geometry; the workspace feeds it numbers and draws the result.

import { markFollowers } from './layout.js';

export const SNAP_RADIUS = 48;

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

/**
 * @param drag  { kind: 'stack'|'reporter', x, y (top-left, workspace units), w, h (first block),
 *                height (whole stack), isBoolean, startsWithHat, endsWithCap }
 * @param placed  [{ script, layout }]  layouts from layoutScript (coordinates relative to script)
 */
export function findTarget(drag, placed, radius = SNAP_RADIUS) {
  let best = null;
  const consider = (cand) => {
    if (cand.d <= radius && (!best || cand.d < best.d)) best = cand;
  };

  if (drag.kind === 'reporter') {
    for (const { script, layout } of placed) {
      for (const s of layout.slots) {
        if (s.type === 'boolean' ? !drag.isBoolean : false) continue;
        const sx = script.x + s.x;
        const sy = script.y + s.y;
        const d = dist(drag.x, drag.y + drag.h / 2, sx, sy + s.h / 2);
        consider({ type: 'slot', blockId: s.blockId, argName: s.argName, x: sx, y: sy, w: s.w, h: s.h, d });
      }
    }
    return best;
  }

  for (const { script, layout } of placed) {
    markFollowers(layout);
    if (!drag.startsWithHat) {
      for (const n of layout.nexts) {
        if (n.hasNext && drag.endsWithCap) continue;
        consider({ type: 'after', blockId: n.blockId, x: script.x + n.x, y: script.y + n.y, d: dist(drag.x, drag.y, script.x + n.x, script.y + n.y) });
      }
      for (const m of layout.mouths) {
        if (!m.empty && drag.endsWithCap) continue;
        consider({ type: 'mouth', blockId: m.blockId, index: m.index, x: script.x + m.x, y: script.y + m.y, d: dist(drag.x, drag.y, script.x + m.x, script.y + m.y) });
      }
    }
    // dragged stack's bottom onto the top of a whole script
    if (!drag.endsWithCap && layout.top) {
      const tx = script.x + layout.top.x;
      const ty = script.y + layout.top.y;
      consider({ type: 'before', scriptId: script.id, x: tx, y: ty - drag.height, d: dist(drag.x, drag.y + drag.height, tx, ty), blockId: layout.top.blockId });
    }
  }
  return best;
}
