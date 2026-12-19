import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject, serializeProject, parseProject, ProjectError, addVariable, addList, uniqueName, createSprite, variablesFor, listsFor } from '../src/js/project.js';
import { createBlock as B, createScript, walkBlocks } from '../src/js/blocks/model.js';
import { Runtime } from '../src/js/runtime/runtime.js';

function sample() {
  const p = createProject();
  const sp = p.sprites[0];
  const v = addVariable(p, sp, 'Cookies', true);
  const l = addList(p, sp, 'things', false);
  const forever = B('control_forever');
  forever.stacks[0] = [B('data_changevariableby', { VARIABLE: v.id, VALUE: B('operator_add', { A: 1, B: B('operator_random', { FROM: 1, TO: 3 }) }) }), B('data_addtolist', { LIST: l.id, ITEM: 'hi' })];
  sp.scripts.push(createScript([B('event_whenflagclicked'), B('motion_gotoxy', { X: 5, Y: -7 }), forever], 120, 40));
  sp.x = 12; sp.y = -30; sp.direction = 45; sp.size = 80; sp.rotationStyle = 'left-right';
  p.stage.scripts.push(createScript([B('event_whenbroadcastreceived', { BROADCAST: 'go' }), B('looks_nextbackdrop')], 0, 0));
  p.monitors.push({ kind: 'var', id: v.id, visible: true });
  l.items.push('a', 2);
  return { p, v, l };
}

const strip = (text) => { const d = JSON.parse(text); delete d.meta.modified; return d; };

test('a project survives save and load unchanged', () => {
  const { p, v, l } = sample();
  const text = serializeProject(p);
  const q = parseProject(text);
  assert.deepEqual(strip(serializeProject(q)), strip(text));
  assert.equal(q.sprites[0].x, 12);
  assert.equal(q.sprites[0].rotationStyle, 'left-right');
  assert.equal(q.stage.variables[v.id].name, 'Cookies');
  assert.deepEqual(q.sprites[0].lists[l.id].items, ['a', 2]);
  assert.equal(q.monitors[0].visible, true);
  assert.equal(q.selected, p.selected);
  assert.equal(q.sprites[0].scripts[0].blocks[2].stacks[0].length, 2);
});

test('the file is plain JSON with the documented shape and no block ids', () => {
  const doc = JSON.parse(serializeProject(sample().p));
  assert.equal(doc.format, 'pounce-project');
  assert.equal(doc.version, 1);
  assert.ok(Array.isArray(doc.sprites) && doc.stage.costumes.length === 2);
  const block = doc.sprites[0].scripts[0].blocks[1];
  assert.deepEqual(Object.keys(block).sort(), ['args', 'op', 'stacks']);
  assert.equal(doc.sprites[0].sounds[0].kind, 'synth');
  assert.match(doc.sprites[0].costumes[0].data, /^data:image\/svg\+xml/);
});

test('a loaded project actually runs', () => {
  const { p, v } = sample();
  const q = parseProject(serializeProject(p));
  const clock = { t: 0 };
  const rt = new Runtime(q, { now: () => clock.t, random: () => 0, maxRounds: 3 });
  rt.greenFlag();
  rt.step();
  assert.deepEqual([q.sprites[0].x, q.sprites[0].y], [5, -7]);
  assert.ok(q.stage.variables[v.id].value >= 2);
});

test('loading assigns fresh block ids', () => {
  const { p } = sample();
  const ids = new Set();
  walkBlocks(p.sprites[0].scripts[0].blocks, (b) => ids.add(b.id));
  const q = parseProject(serializeProject(p));
  walkBlocks(q.sprites[0].scripts[0].blocks, (b) => assert.ok(!ids.has(b.id)));
});

const reject = (mutate, pattern) => {
  const doc = JSON.parse(serializeProject(sample().p));
  const out = mutate(doc);
  assert.throws(() => parseProject(typeof out === 'string' ? out : JSON.stringify(out ?? doc)), (e) => e instanceof ProjectError && pattern.test(e.message), String(pattern));
};

test('bad files are refused with a readable message', () => {
  reject(() => '{not json', /not a valid Pounce project/);
  reject(() => '[]', /not a Pounce project/);
  reject((d) => { d.format = 'scratch'; }, /not a Pounce project/);
  reject((d) => { d.version = 99; }, /newer Pounce/);
  reject((d) => { d.version = 'x'; }, /no valid version/);
  reject((d) => { d.sprites = {}; }, /sprites: must be a list/);
  reject((d) => { d.sprites[0].scripts[0].blocks[1].op = 'evil_block'; }, /unknown block \u201cevil_block\u201d/);
  reject((d) => { d.sprites[0].costumes[0].data = 'javascript:alert(1)'; }, /image data: URL/);
  reject((d) => { d.sprites[0].costumes[0].data = 'data:text/html;base64,PHNjcmlwdD4='; }, /image data: URL/);
  reject((d) => { d.sprites[0].sounds[0] = { name: 'x', kind: 'audio', data: 'http://evil/x.mp3' }; }, /audio data: URL/);
  reject((d) => { d.sprites[0].sounds[0].recipe = 'nope'; }, /unknown synth sound/);
  reject((d) => { d.sprites[0].scripts[0].blocks = []; }, /non-empty "blocks"/);
  reject((d) => { d.sprites[0].x = 'far'; }, /sprites\[0\]\.x: must be a number/);
  reject((d) => { d.sprites[0].scripts[0].blocks[1].args.X = { nope: 1 }; }, /must be a block object|unknown block/);
  reject((d) => { d.sprites[0].variables = [{ name: 'x' }]; }, /needs an id/);
  reject((d) => { d.sprites[0].variables = [{ id: '__proto__', name: 'x' }]; }, /needs an id/);
});

test('numbers are clamped, not trusted', () => {
  const doc = JSON.parse(serializeProject(sample().p));
  Object.assign(doc.sprites[0], { size: 1e9, x: 1e12, direction: 725, volume: 500 });
  const q = parseProject(JSON.stringify(doc));
  assert.equal(q.sprites[0].size, 1000);
  assert.equal(q.sprites[0].x, 1e5);
  assert.equal(q.sprites[0].direction, 5);
});

test('blocks nested absurdly deep are refused instead of overflowing the stack', () => {
  const doc = JSON.parse(serializeProject(sample().p));
  let inner = { op: 'operator_add', args: { A: 1, B: 2 }, stacks: [] };
  for (let i = 0; i < 500; i++) inner = { op: 'operator_add', args: { A: inner, B: 1 }, stacks: [] };
  doc.sprites[0].scripts[0].blocks[1] = { op: 'motion_setx', args: { X: inner }, stacks: [] };
  assert.throws(() => parseProject(JSON.stringify(doc)), /nested too deeply/);
});

test('unknown extra fields are ignored; missing ones get defaults', () => {
  const doc = {
    format: 'pounce-project', version: 1, surprise: true,
    stage: {}, sprites: [{ name: 'S', scripts: [{ blocks: [{ op: 'motion_movesteps' }] }], extra: 1 }],
  };
  const q = parseProject(JSON.stringify(doc));
  assert.equal(q.sprites[0].scripts[0].blocks[0].args.STEPS, 10);
  assert.equal(q.sprites[0].direction, 90);
  assert.equal(q.selected, q.sprites[0].id);
  assert.equal(q.stage.id, 'stage');
});

test('duplicate sprite names and ids are repaired', () => {
  const doc = JSON.parse(serializeProject(sample().p));
  const second = JSON.parse(JSON.stringify(doc.sprites[0]));
  doc.sprites.push(second);
  const q = parseProject(JSON.stringify(doc));
  assert.notEqual(q.sprites[0].name, q.sprites[1].name);
  assert.notEqual(q.sprites[0].id, q.sprites[1].id);
});

test('uniqueName and per-target variable scopes', () => {
  const p = createProject();
  assert.equal(uniqueName(p, 'Kernel'), 'Kernel2');
  assert.equal(uniqueName(p, 'Stage'), 'Stage2');
  assert.equal(uniqueName(p, 'Fresh'), 'Fresh');
  const other = createSprite('Other');
  p.sprites.push(other);
  addVariable(p, p.sprites[0], 'g', true);
  addVariable(p, p.sprites[0], 'mine', false);
  addList(p, p.sprites[0], 'l', false);
  assert.deepEqual(variablesFor(p, p.sprites[0]).map((v) => v.name).sort(), ['g', 'mine', 'my variable']);
  assert.deepEqual(variablesFor(p, other).map((v) => v.name).sort(), ['g', 'my variable']);
  assert.equal(listsFor(p, p.sprites[0]).length, 1);
  assert.equal(listsFor(p, other).length, 0);
  assert.deepEqual(variablesFor(p, p.stage).map((v) => v.name).sort(), ['g', 'my variable']);
});
