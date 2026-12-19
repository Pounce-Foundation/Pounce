// Value casting and comparison with Scratch-compatible rules.

export function isNumeric(v) {
  if (typeof v === 'number') return !Number.isNaN(v);
  if (typeof v === 'boolean') return false;
  if (typeof v !== 'string') return false;
  const s = v.trim();
  return s !== '' && !Number.isNaN(Number(s));
}

export function toNum(v) {
  if (typeof v === 'number') return Number.isNaN(v) ? 0 : v;
  if (v === true) return 1;
  if (v === false || v === null || v === undefined) return 0;
  const s = String(v).trim();
  if (s === '') return 0;
  const n = Number(s);
  return Number.isNaN(n) ? 0 : n;
}

export function toStr(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

export function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return !(s === '' || s === '0' || s === 'false');
  }
  return Boolean(v);
}

/** -1, 0, 1. Numbers compare as numbers; everything else as case-insensitive text. */
export function compare(a, b) {
  if (isNumeric(a) && isNumeric(b)) {
    const x = Number(a), y = Number(b);
    return x === y ? 0 : x < y ? -1 : 1;
  }
  const x = toStr(a).toLowerCase(), y = toStr(b).toLowerCase();
  return x === y ? 0 : x < y ? -1 : 1;
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Keep a direction in (-180, 180]. */
export function wrapDegrees(d) {
  let x = d % 360;
  if (x > 180) x -= 360;
  else if (x <= -180) x += 360;
  return x;
}

const KEY_NAMES = { ' ': 'space', ArrowUp: 'up arrow', ArrowDown: 'down arrow', ArrowLeft: 'left arrow', ArrowRight: 'right arrow' };
/** KeyboardEvent.key -> the key names used by the blocks. */
export function normalizeKey(key) {
  if (key in KEY_NAMES) return KEY_NAMES[key];
  return key.length === 1 ? key.toLowerCase() : key;
}
