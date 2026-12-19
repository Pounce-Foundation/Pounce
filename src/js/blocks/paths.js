// Dynamic SVG path generators for the six block shapes. Pure functions: numbers in, a path
// string out. Coordinates are in block space: (0,0) is the top-left corner of the block body
// (for a hat that is below the curved cap; see `hatH`).

export const NOTCH = { x: 30, w: 36, d: 8, slope: 6 };
export const CORNER = 6;
export const HAT_H = 36;

const f = (n) => Math.round(n * 100) / 100;
const arc = (r, x, y) => `A${f(r)},${f(r)} 0 0 1 ${f(x)},${f(y)}`;

/** The little tab on a bottom edge or the matching slot in a top edge, as a path fragment. */
function notchRight(x0, y, dir) {
  // dir = +1: dips down (a bump below the edge) ; the points go right-to-left for a bottom edge
  const { x, w, d, slope } = NOTCH;
  return { x0, y, x, w, d: d * dir, slope };
}

function topEdge(w, hat) {
  const r = CORNER;
  const out = [];
  if (hat) {
    // the curved cap: starts at the left edge, below the top, and swings up and over
    out.push(`M0,${HAT_H}`);
    out.push(`C25,${f(HAT_H - 26)} 71,${f(HAT_H - 26)} 100,${HAT_H}`);
    out.push(`H${f(w - r)}`);
    out.push(arc(r, w, HAT_H + r));
    return { d: out.join(' '), top: HAT_H };
  }
  const { x, w: nw, d, slope } = NOTCH;
  out.push(`M0,${r}`, arc(r, r, 0));
  out.push(`H${x}`, `L${x + slope},${d}`, `H${f(x + nw - slope)}`, `L${x + nw},0`);
  out.push(`H${f(w - r)}`, arc(r, w, r));
  return { d: out.join(' '), top: 0 };
}

function bottomEdge(w, h, cap, top) {
  const r = CORNER;
  const { x, w: nw, d, slope } = NOTCH;
  const out = [];
  out.push(`V${f(h - r)}`, arc(r, w - r, h));
  if (cap) out.push(`H${r}`);
  else out.push(`H${x + nw}`, `L${f(x + nw - slope)},${f(h + d)}`, `H${x + slope}`, `L${x},${f(h)}`, `H${r}`);
  out.push(arc(r, 0, h - r));
  out.push(`V${top ? top : r}`);
  out.push('Z');
  return out.join(' ');
}

/** Hat, stack and cap blocks: w x h (h includes the hat cap for a hat). */
export function stackPath(w, h, { hat = false, cap = false } = {}) {
  const top = topEdge(w, hat);
  return `${top.d} ${bottomEdge(w, h, cap, top.top)}`;
}

/**
 * C block (also the C-shaped "if/else"). `headers` = height of each header row, `mouths` = height
 * of each mouth, `bottomH` = the footer arm, `arm` = the width of the left arm.
 */
export function cPath(w, headers, mouths, bottomH, arm, { cap = false } = {}) {
  const r = CORNER;
  const { x, w: nw, d, slope } = NOTCH;
  const top = topEdge(w, false);
  const out = [top.d];
  let y = 0;
  for (let i = 0; i < headers.length; i++) {
    y += headers[i];
    out.push(`V${f(y)}`);
    // inner top edge of the mouth, right to left, with its notch (where a stack snaps in)
    out.push(`H${f(arm + x + nw)}`, `L${f(arm + x + nw - slope)},${f(y + d)}`, `H${f(arm + x + slope)}`, `L${f(arm + x)},${f(y)}`, `H${f(arm)}`);
    y += mouths[i];
    out.push(`V${f(y)}`, `H${f(w)}`);
  }
  y += bottomH;
  out.push(bottomEdge(w, y, cap, 0));
  return out.join(' ');
}

/** Rounded reporter pill. */
export function reporterPath(w, h) {
  const r = h / 2;
  return `M${f(r)},0 H${f(w - r)} ${arc(r, w - r, h)} H${f(r)} ${arc(r, r, 0)} Z`;
}

/** Hexagonal boolean block / slot. */
export function booleanPath(w, h) {
  const r = h / 2;
  return `M${f(r)},0 H${f(w - r)} L${f(w)},${f(r)} L${f(w - r)},${f(h)} H${f(r)} L0,${f(r)} Z`;
}

/** Text input: a rounded rectangle. */
export function roundRectPath(w, h, r = 6) {
  return `M${r},0 H${f(w - r)} ${arc(r, w, r)} V${f(h - r)} ${arc(r, w - r, h)} H${r} ${arc(r, 0, h - r)} V${r} ${arc(r, r, 0)} Z`;
}

/** The small green flag drawn in the "when flag clicked" hat (about 24 x 24). */
export const FLAG_PATH = 'M5,21 V3 M5,4 C9,1 12,7 17,4 V14 C12,17 9,11 5,14';
export const TURN_RIGHT_PATH = 'M19,12 A7,7 0 1 1 12,5 M12,2 L16,5 L12,8';
export const TURN_LEFT_PATH = 'M5,12 A7,7 0 1 0 12,5 M12,2 L8,5 L12,8';
