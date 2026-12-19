import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFS, CATEGORIES, argParts, menuItems, menuLabel } from '../src/js/blocks/defs.js';
import { stackPath, cPath, reporterPath, booleanPath, roundRectPath } from '../src/js/blocks/paths.js';
import { createBlock, createScript, cloneBlock, pickUp, drop, findBlock, walkBlocks, removeSingle } from '../src/js/blocks/model.js';
import { layoutScript, layoutBlock, makeEnv, M } from '../src/js/blocks/layout.js';
import { findTarget } from '../src/js/blocks/snap.js';

const env = makeEnv({ ctx: { variables: [{ id: 'v1', name: 'Cookies' }] } });
const B = (op, args) => createBlock(op, args);

test('every definition is well formed', () => {
  const cats = new Set(CATEGORIES.map((c) => c.id));
  for (const d of Object.values(DEFS)) {
    assert.ok(cats.has(d.cat), d.op);
    assert.ok(['stack', 'hat', 'cap', 'c', 'reporter', 'boolean'].includes(d.shape), d.op);
    assert.ok(d.rows.length >= 1 && (d.shape !== 'c' || d.rows.length <= 2), d.op);
    const names = argParts(d).map((p) => p.arg);
    assert.equal(new Set(names).size, names.length, `${d.op}: duplicate arg name`);
  }
  assert.ok(Object.keys(DEFS).length > 90);
});

test('path generators produce closed, finite paths', () => {
  const paths = [
    stackPath(120, 48), stackPath(150, 84, { hat: true }), stackPath(100, 48, { cap: true }),
    cPath(140, [48], [40], 32, 32), cPath(140, [48, 40], [40, 56], 32, 32, { cap: true }),
    reporterPath(80, 40), booleanPath(90, 40), roundRectPath(50, 32),
  ];
  for (const p of paths) {
    assert.match(p, /^M/);
    assert.match(p, /Z$/);
    assert.ok(!/NaN|undefined|Infinity/.test(p), p);
  }
  // a cap block has no bump below its bottom edge, a stack block does
  assert.ok(stackPath(120, 48).includes(`${48 + 8}`), 'bump below');
  assert.ok(!stackPath(120, 48, { cap: true }).includes(`,${48 + 8}`));
});

test('creating blocks fills defaults and mouths', () => {
  const m = B('motion_movesteps');
  assert.equal(m.args.STEPS, 10);
  const r = B('control_if_else');
  assert.equal(r.stacks.length, 2);
  assert.equal(r.args.CONDITION, null);
  const c = cloneBlock(m);
  assert.notEqual(c.id, m.id);
  assert.deepEqual(c.args, m.args);
});

test('layout: widths grow with content and nested reporters', () => {
  const a = layoutBlock(B('motion_movesteps'), env);
  const b = layoutBlock(B('motion_movesteps', { STEPS: B('operator_add') }), env);
  assert.ok(b.w > a.w);
  assert.equal(a.h, M.rowH);
  const hat = layoutBlock(B('event_whenflagclicked'), env);
  assert.ok(hat.w >= M.hatMinW);
  assert.ok(hat.h > M.rowH, 'a hat is taller than a stack block');
  const rep = layoutBlock(B('operator_add'), env);
  assert.equal(rep.h, M.reporterH);
  assert.equal(layoutBlock(B('data_variable', { VARIABLE: 'v1' }), env).rows[0].items[0].text, 'Cookies');
});

test('layout: C blocks wrap their stacks', () => {
  const inner = [B('motion_movesteps'), B('motion_turnright')];
  const rep = B('control_repeat');
  rep.stacks[0] = inner;
  const empty = layoutBlock(B('control_repeat'), env);
  const full = layoutBlock(rep, env);
  assert.equal(empty.mouths[0].h, M.mouthMinH);
  assert.equal(full.mouths[0].h, M.rowH * 2);
  assert.equal(full.h, M.rowH + M.rowH * 2 + M.bottomH);
  assert.equal(full.mouths[0].x, M.arm);
  const ie = B('control_if_else');
  const l = layoutBlock(ie, env);
  assert.equal(l.mouths.length, 2);
  assert.equal(l.headers.length, 2);
  assert.ok(l.mouths[1].y > l.mouths[0].y);
});

test('layoutScript exposes slots, nexts, mouths and the top connection', () => {
  const s = createScript([B('event_whenflagclicked'), B('control_forever')], 100, 50);
  s.blocks[1].stacks[0] = [B('motion_changexby')];
  const lay = layoutScript(s, env);
  assert.equal(lay.top, null, 'a hat has no previous connection');
  assert.equal(lay.mouths.length, 1);
  assert.equal(lay.nexts.length, 2, 'hat + changex have a next; forever is a cap');
  assert.ok(lay.slots.some((x) => x.argName === 'DX'));
  const s2 = createScript([B('motion_movesteps')], 0, 0);
  assert.deepEqual(layoutScript(s2, env).top, { blockId: s2.blocks[0].id, x: 0, y: 0 });
});

test('pickUp takes a block with everything below it; a reporter alone', () => {
  const a = B('motion_movesteps'), b = B('motion_turnright'), c = B('motion_turnleft');
  const rep = B('operator_add');
  b.args.DEGREES = rep;
  const scripts = [createScript([a, b, c], 10, 20)];
  const taken = pickUp(scripts, b.id);
  assert.deepEqual(taken.blocks.map((x) => x.id), [b.id, c.id]);
  assert.equal(scripts[0].blocks.length, 1);
  assert.equal(taken.x, null, 'the script stays');
  const r = pickUp([createScript([b], 0, 0)], rep.id);
  assert.deepEqual(r.blocks, [rep]);
  assert.equal(b.args.DEGREES, 15, 'the input goes back to its default');
  const whole = pickUp(scripts, a.id);
  assert.equal(scripts.length, 0);
  assert.deepEqual([whole.x, whole.y], [10, 20]);
});

test('drop: after / mouth / before / slot / free', () => {
  const a = B('motion_movesteps'), c = B('motion_turnleft');
  const scripts = [createScript([a, c], 0, 0)];
  const x = B('looks_show');
  drop(scripts, [x], { type: 'after', blockId: a.id });
  assert.deepEqual(scripts[0].blocks.map((b) => b.op), ['motion_movesteps', 'looks_show', 'motion_turnleft']);

  const rep = B('control_repeat');
  rep.stacks[0] = [B('looks_hide')];
  scripts.push(createScript([rep], 300, 0));
  drop(scripts, [B('motion_sety')], { type: 'mouth', blockId: rep.id, index: 0 });
  assert.deepEqual(rep.stacks[0].map((b) => b.op), ['motion_sety', 'looks_hide']);

  const top = scripts[0];
  const hat = B('event_whenflagclicked');
  const r = drop(scripts, [hat], { type: 'before', scriptId: top.id, x: -5, y: -90 });
  assert.equal(r.script, top);
  assert.equal(top.blocks[0], hat);
  assert.deepEqual([top.x, top.y], [-5, -90]);

  const add = B('operator_add');
  const first = B('operator_subtract');
  const host = B('motion_gotoxy');
  scripts.push(createScript([host], 0, 400));
  drop(scripts, [first], { type: 'slot', blockId: host.id, argName: 'X' });
  const res = drop(scripts, [add], { type: 'slot', blockId: host.id, argName: 'X' });
  assert.equal(host.args.X, add);
  assert.equal(res.displaced.blocks[0], first, 'the old reporter is pushed out, not lost');
  assert.ok(scripts.includes(res.displaced));

  drop(scripts, [B('looks_hide')], { type: 'free', x: 7, y: 8 });
  assert.deepEqual([scripts.at(-1).x, scripts.at(-1).y], [7, 8]);
});

test('findBlock locates stack blocks, nested blocks and reporters', () => {
  const rep = B('operator_add'), inner = B('motion_movesteps', { STEPS: rep });
  const c = B('control_forever');
  c.stacks[0] = [inner];
  const scripts = [createScript([B('event_whenflagclicked'), c], 0, 0)];
  assert.equal(findBlock(scripts, inner.id).index, 0);
  assert.equal(findBlock(scripts, rep.id).parent, inner);
  assert.equal(findBlock(scripts, 'nope'), null);
  let n = 0;
  walkBlocks(scripts[0].blocks, () => n++);
  assert.equal(n, 4);
});

test('removeSingle deletes one block and closes the gap', () => {
  const a = B('motion_movesteps'), b = B('motion_turnright'), c = B('motion_turnleft');
  const scripts = [createScript([a, b, c], 0, 0)];
  removeSingle(scripts, b.id);
  assert.deepEqual(scripts[0].blocks.map((x) => x.id), [a.id, c.id]);
});

function dragOf(blocks, x, y) {
  const lay = layoutScript(createScript(blocks, 0, 0), env);
  const first = lay.stack.nodes[0].node;
  const last = lay.stack.nodes.at(-1).node;
  return { kind: blocks[0] && DEFS[blocks[0].op].shape.match(/reporter|boolean/) ? 'reporter' : 'stack', x, y, w: first.w, h: first.h,
    height: lay.h, isBoolean: first.shape === 'boolean', startsWithHat: first.shape === 'hat', endsWithCap: last.cap };
}

test('snapping: bottom of a stack, C mouth, and the top of a script', () => {
  const a = B('motion_movesteps');
  const forever = B('control_forever');
  const s1 = createScript([a], 100, 100);
  const s2 = createScript([forever], 400, 100);
  const placed = [s1, s2].map((script) => ({ script, layout: layoutScript(script, env) }));
  const h = layoutBlock(a, env).h;

  let t = findTarget(dragOf([B('looks_show')], 104, 100 + h + 6), placed);
  assert.equal(t.type, 'after');
  assert.equal(t.blockId, a.id);

  t = findTarget(dragOf([B('looks_show')], 400 + M.arm + 3, 100 + M.rowH + 4), placed);
  assert.equal(t.type, 'mouth');
  assert.equal(t.blockId, forever.id);

  const dragged = dragOf([B('looks_show')], 100, 100 - layoutBlock(B('looks_show'), env).h - 4);
  t = findTarget(dragged, placed);
  assert.equal(t.type, 'before', 'a block dropped just above a script goes on top of it');
  assert.equal(t.scriptId, s1.id);

  assert.equal(findTarget(dragOf([B('looks_show')], 900, 900), placed), null, 'too far: nothing');
});

test('snapping rules: hats never go below, caps never go above something', () => {
  const a = B('motion_movesteps'), b = B('motion_turnright');
  const s = createScript([a, b], 0, 0);
  const placed = [{ script: s, layout: layoutScript(s, env) }];
  const h = layoutBlock(a, env).h;
  // a hat near the join between a and b must not insert there
  const hatDrag = dragOf([B('event_whenflagclicked')], 4, h + 2);
  assert.notEqual(findTarget(hatDrag, placed)?.type, 'after');
  // a cap can not be inserted between a and b (b follows a), but can end the stack after b
  const capDrag = dragOf([B('control_stop')], 4, h + 2);
  const t = findTarget(capDrag, placed);
  assert.ok(!t || t.blockId !== a.id);
  const end = findTarget(dragOf([B('control_stop')], 4, h * 2 + 2), placed);
  assert.equal(end.type, 'after');
  assert.equal(end.blockId, b.id);
});

test('snapping reporters into slots, booleans only into boolean slots', () => {
  const host = B('motion_movesteps');
  const cond = B('control_if');
  const s1 = createScript([host], 0, 0), s2 = createScript([cond], 300, 0);
  const placed = [s1, s2].map((script) => ({ script, layout: layoutScript(script, env) }));
  const slot = placed[0].layout.slots.find((x) => x.argName === 'STEPS');
  const rep = dragOf([B('operator_add')], slot.x + 2, slot.y + 1);
  assert.equal(findTarget(rep, placed).type, 'slot');
  assert.equal(findTarget(rep, placed).argName, 'STEPS');
  const bslot = placed[1].layout.slots.find((x) => x.argName === 'CONDITION');
  const notBool = dragOf([B('operator_add')], 300 + bslot.x, bslot.y);
  const t = findTarget(notBool, placed);
  assert.ok(!t || t.argName !== 'CONDITION', 'a number reporter does not fit a boolean slot');
  const boolDrag = dragOf([B('operator_equals')], 300 + bslot.x, bslot.y);
  assert.equal(findTarget(boolDrag, placed).argName, 'CONDITION');
});

test('menus: dynamic lists and labels', () => {
  const ctx = { sprites: ['Bob'], costumes: ['a', 'b'], variables: [{ id: 'v1', name: 'score' }], broadcasts: [] };
  assert.deepEqual(menuItems('goTargets', ctx).map((i) => i.v), ['random position', 'mouse-pointer', 'Bob']);
  assert.deepEqual(menuItems('broadcasts', ctx).map((i) => i.v), ['message1']);
  assert.equal(menuLabel('variables', 'v1', ctx), 'score');
  assert.equal(menuLabel('variables', 'gone', ctx), 'gone');
  assert.ok(menuItems('keys').some((i) => i.v === 'space'));
});
