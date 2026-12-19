// Script data model + the pure edit operations the editor needs.
//
//   Script = { id, x, y, blocks: [Block] }          (a stack; or one loose reporter)
//   Block  = { id, op, args: { NAME: literal | Block | null }, stacks: [[Block]] }
//
// A C block keeps one `stacks[i]` array per mouth. A reporter dropped in an input is the Block
// stored in `args`. Everything here is plain data, so it serialises to JSON as it is.

import { DEFS, argParts, isReporterShape, isCap, mouthCount } from './defs.js';

let counter = 0;
export const newId = (prefix = 'b') => `${prefix}${(++counter).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const isBlock = (v) => v !== null && typeof v === 'object' && typeof v.op === 'string';

export function createBlock(op, args = {}) {
  const def = DEFS[op];
  if (!def) throw new Error(`unknown block "${op}"`);
  const block = { id: newId(), op, args: {}, stacks: [] };
  for (const p of argParts(def)) block.args[p.arg] = p.arg in args ? args[p.arg] : p.def;
  for (let i = 0; i < mouthCount(def); i++) block.stacks.push([]);
  return block;
}

export function createScript(blocks, x = 0, y = 0) {
  return { id: newId('s'), x, y, blocks };
}

export function cloneBlock(block) {
  const copy = { id: newId(), op: block.op, args: {}, stacks: [] };
  for (const [k, v] of Object.entries(block.args)) copy.args[k] = isBlock(v) ? cloneBlock(v) : v;
  copy.stacks = block.stacks.map((s) => s.map(cloneBlock));
  return copy;
}
export const cloneStack = (blocks) => blocks.map(cloneBlock);

/** Visit every block (stack blocks, nested stacks and reporters in inputs). */
export function walkBlocks(blocks, fn) {
  for (const b of blocks) {
    fn(b);
    for (const v of Object.values(b.args)) if (isBlock(v)) walkBlocks([v], fn);
    for (const s of b.stacks) walkBlocks(s, fn);
  }
}

const shapeOf = (b) => DEFS[b.op].shape;
export const isReporter = (b) => isReporterShape(shapeOf(b));
export const isBooleanBlock = (b) => shapeOf(b) === 'boolean';
export const isHat = (b) => shapeOf(b) === 'hat';
export const endsStack = (b) => isCap(DEFS[b.op]);

/**
 * Where a block lives. Returns
 *  { script, list, index }                       for a block in a stack (list = the array holding it)
 *  { script, parent, argName }                   for a reporter sitting in an input
 * or null.
 */
export function findBlock(scripts, id) {
  for (const script of scripts) {
    const hit = searchList(script, script.blocks, id);
    if (hit) return hit;
  }
  return null;
}
function searchList(script, list, id) {
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.id === id) return { script, list, index: i };
    for (const [name, v] of Object.entries(b.args)) {
      if (isBlock(v)) {
        if (v.id === id) return { script, parent: b, argName: name };
        const inner = searchList(script, [v], id);
        if (inner) return inner;
      }
    }
    for (const s of b.stacks) {
      const inner = searchList(script, s, id);
      if (inner) return inner;
    }
  }
  return null;
}

/**
 * Take a block out of the scripts, with everything below it in its stack (a reporter is taken
 * alone and its input goes back to the default). Mutates `scripts`; returns
 * { blocks, x, y } where x/y is the old position when the whole script came along (else null).
 */
export function pickUp(scripts, id) {
  const loc = findBlock(scripts, id);
  if (!loc) return null;
  if (loc.parent) {
    const block = loc.parent.args[loc.argName];
    const part = argParts(DEFS[loc.parent.op]).find((p) => p.arg === loc.argName);
    loc.parent.args[loc.argName] = part ? part.def : '';
    return { blocks: [block], x: null, y: null };
  }
  const { script, list, index } = loc;
  const blocks = list.splice(index);
  let pos = { x: null, y: null };
  if (list === script.blocks && index === 0) {
    scripts.splice(scripts.indexOf(script), 1);
    pos = { x: script.x, y: script.y };
  }
  return { blocks, ...pos };
}

/**
 * Put dragged blocks somewhere. `target` is one of
 *  { type: 'free', x, y }
 *  { type: 'after', blockId }            below that block (inserting before whatever followed)
 *  { type: 'mouth', blockId, index }     first thing inside that C-block mouth
 *  { type: 'before', scriptId, x, y }    on top of that whole script
 *  { type: 'slot', blockId, argName }    into an input
 * Returns { script, displaced } (displaced = a reporter that was pushed out of a slot, now a
 * free script).
 */
export function drop(scripts, blocks, target) {
  switch (target.type) {
    case 'after': {
      const loc = findBlock(scripts, target.blockId);
      const tail = loc.list.splice(loc.index + 1);
      loc.list.push(...blocks, ...tail);
      return { script: loc.script };
    }
    case 'mouth': {
      const loc = findBlock(scripts, target.blockId);
      const mouth = loc.list[loc.index].stacks[target.index];
      mouth.unshift(...blocks);
      return { script: loc.script };
    }
    case 'before': {
      const script = scripts.find((s) => s.id === target.scriptId);
      script.blocks.unshift(...blocks);
      script.x = target.x;
      script.y = target.y;
      return { script };
    }
    case 'slot': {
      const loc = findBlock(scripts, target.blockId);
      const parent = loc.list[loc.index];
      const old = parent.args[target.argName];
      parent.args[target.argName] = blocks[0];
      let displaced = null;
      if (isBlock(old)) {
        displaced = createScript([old], loc.script.x + 40, loc.script.y + 60);
        scripts.push(displaced);
      }
      return { script: loc.script, displaced };
    }
    default: {
      const script = createScript(blocks, target.x, target.y);
      scripts.push(script);
      return { script };
    }
  }
}

/** Remove one block but keep what is below it (the right-click "Delete Block"). */
export function removeSingle(scripts, id) {
  const loc = findBlock(scripts, id);
  if (!loc) return false;
  if (loc.parent) {
    pickUp(scripts, id);
    return true;
  }
  const b = loc.list[loc.index];
  // a C block's inner stacks go away with it; its followers close the gap
  loc.list.splice(loc.index, 1);
  if (loc.list === loc.script.blocks && loc.list.length === 0) scripts.splice(scripts.indexOf(loc.script), 1);
  else if (loc.list === loc.script.blocks && loc.index === 0 && isHat(b)) {
    // followers of a deleted hat remain as a plain stack in place
  }
  return true;
}
