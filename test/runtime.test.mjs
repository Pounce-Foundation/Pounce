import { test } from 'node:test';
import assert from 'node:assert/strict';
import { B, setup, addScript, runAll, addVariable, addList, createSprite } from './helpers.mjs';
import { toNum, toStr, toBool, compare, wrapDegrees, normalizeKey } from '../src/js/runtime/values.js';

test('value casting follows Scratch rules', () => {
  assert.equal(toNum('12abc'), 0);
  assert.equal(toNum(' 7 '), 7);
  assert.equal(toNum(''), 0);
  assert.equal(toNum(true), 1);
  assert.equal(toStr(true), 'true');
  assert.equal(toBool('0'), false);
  assert.equal(toBool('false'), false);
  assert.equal(toBool(''), false);
  assert.equal(toBool('hello'), true);
  assert.equal(compare('10', '9'), 1, 'numbers compare as numbers');
  assert.equal(compare('apple', 'APPLE'), 0, 'text ignores case');
  assert.equal(compare('b', 'a'), 1);
  assert.equal(wrapDegrees(190), -170);
  assert.equal(wrapDegrees(-180), 180);
  assert.equal(normalizeKey(' '), 'space');
  assert.equal(normalizeKey('ArrowLeft'), 'left arrow');
  assert.equal(normalizeKey('A'), 'a');
});

test('motion: move, turn, go to, point towards', () => {
  const { rt, sprite, clock } = setup();
  addScript(sprite, [B('event_whenflagclicked'), B('motion_movesteps', { STEPS: 10 }), B('motion_turnright', { DEGREES: 90 }), B('motion_movesteps', { STEPS: 5 }), B('motion_gotoxy', { X: 20, Y: 30 })]);
  rt.greenFlag();
  rt.step();
  assert.deepEqual([sprite.x, sprite.y, sprite.direction], [20, 30, 180]);
  const s2 = addScript(sprite, [B('motion_gotoxy', { X: 0, Y: 0 }), B('motion_pointtowards', { TOWARDS: 'mouse-pointer' })]);
  rt.mouseMove(100, 100);
  rt.startScript(sprite, s2);
  rt.step();
  assert.equal(sprite.direction, 45);
  runAll(rt, clock);
});

test('motion: movement works in the direction the sprite faces', () => {
  const { rt, sprite } = setup();
  sprite.direction = 0; // up
  const s = addScript(sprite, [B('motion_movesteps', { STEPS: 10 })]);
  rt.startScript(sprite, s);
  rt.step();
  assert.equal(Math.round(sprite.y), 10);
  assert.equal(Math.round(sprite.x), 0);
});

test('motion: sprites are fenced so they cannot be lost off stage', () => {
  const { rt, sprite } = setup();
  const s = addScript(sprite, [B('motion_gotoxy', { X: 5000, Y: 0 })]);
  rt.startScript(sprite, s);
  rt.step();
  assert.ok(sprite.x < 240 + 48, `x=${sprite.x}`);
  assert.ok(sprite.x > 200);
});

test('motion: if on edge, bounce turns the sprite around', () => {
  const { rt, sprite } = setup();
  sprite.rotationStyle = 'left-right';
  sprite.x = 235; sprite.direction = 90;
  const s = addScript(sprite, [B('motion_ifonedgebounce')]);
  rt.startScript(sprite, s);
  rt.step();
  assert.equal(Math.round(sprite.direction), -90, `direction=${sprite.direction}`);
});

test('repeat with motion animates one iteration per frame', () => {
  const { rt, sprite } = setup();
  const loop = B('control_repeat', { TIMES: 10 });
  loop.stacks[0] = [B('motion_changexby', { DX: 10 })];
  const s = addScript(sprite, [loop]);
  rt.startScript(sprite, s);
  rt.step();
  assert.equal(sprite.x, 10);
  rt.step();
  assert.equal(sprite.x, 20);
  for (let i = 0; i < 8; i++) rt.step();
  assert.equal(sprite.x, 100);
  rt.step();
  assert.equal(rt.threads.length, 0);
});

test('repeat without drawing runs to the end inside one frame', () => {
  const { rt, sprite, project } = setup();
  const v = addVariable(project, sprite, 'n', true);
  const loop = B('control_repeat', { TIMES: 1000 });
  loop.stacks[0] = [B('data_changevariableby', { VARIABLE: v.id, VALUE: 1 })];
  const s = addScript(sprite, [loop]);
  rt.startScript(sprite, s);
  rt.step();
  assert.equal(v.value, 1000);
  assert.equal(rt.threads.length, 0);
});

test('forever never freezes the frame', () => {
  const { rt, sprite, project } = setup();
  const v = addVariable(project, sprite, 'n', true);
  const loop = B('control_forever');
  loop.stacks[0] = [B('data_changevariableby', { VARIABLE: v.id, VALUE: 1 })];
  const s = addScript(sprite, [loop]);
  rt.startScript(sprite, s);
  rt.step(); // must return
  assert.ok(v.value > 0);
  assert.equal(rt.threads.length, 1, 'still running');
  rt.stopAll();
  assert.equal(rt.threads.length, 0);
});

test('wait sleeps for the requested time', () => {
  const { rt, sprite, project, clock } = setup();
  const v = addVariable(project, sprite, 'done', true);
  const s = addScript(sprite, [B('control_wait', { DURATION: 1 }), B('data_setvariableto', { VARIABLE: v.id, VALUE: 5 })]);
  rt.startScript(sprite, s);
  rt.step();
  assert.equal(v.value, 0);
  clock.t = 500; rt.step();
  assert.equal(v.value, 0);
  clock.t = 1000; rt.step();
  assert.equal(v.value, 5);
});

test('if / else, repeat until, wait until', () => {
  const { rt, sprite, project, clock } = setup();
  const v = addVariable(project, sprite, 'v', true);
  const w = addVariable(project, sprite, 'w', true);
  const cond = B('operator_gt', { A: B('data_variable', { VARIABLE: v.id }), B: 5 });
  const ie = B('control_if_else', { CONDITION: cond });
  ie.stacks[0] = [B('data_setvariableto', { VARIABLE: w.id, VALUE: 'big' })];
  ie.stacks[1] = [B('data_setvariableto', { VARIABLE: w.id, VALUE: 'small' })];
  const ru = B('control_repeat_until', { CONDITION: B('operator_equals', { A: B('data_variable', { VARIABLE: v.id }), B: 8 }) });
  ru.stacks[0] = [B('data_changevariableby', { VARIABLE: v.id, VALUE: 1 })];
  const s = addScript(sprite, [B('data_setvariableto', { VARIABLE: v.id, VALUE: 3 }), ie, ru, ie === null ? null : B('data_setvariableto', { VARIABLE: w.id, VALUE: 'x' })].filter(Boolean));
  rt.startScript(sprite, s);
  runAll(rt, clock);
  assert.equal(v.value, 8);
  assert.equal(w.value, 'x');
  // the if/else on its own, both branches
  for (const [start, want] of [[3, 'small'], [9, 'big']]) {
    v.value = start;
    const s2 = addScript(sprite, [ie]);
    rt.startScript(sprite, s2);
    rt.step();
    assert.equal(w.value, want);
  }
  // wait until a key is pressed
  const done = addVariable(project, sprite, 'done', true);
  const s3 = addScript(sprite, [B('control_wait_until', { CONDITION: B('sensing_keypressed', { KEY: 'space' }) }), B('data_setvariableto', { VARIABLE: done.id, VALUE: 1 })]);
  rt.startScript(sprite, s3);
  rt.step(); clock.t += 33; rt.step();
  assert.equal(done.value, 0);
  rt.keyDown(' ');
  clock.t += 33; rt.step();
  assert.equal(done.value, 1);
});

test('operators', () => {
  const { rt, sprite, project } = setup({ random: () => 0.999 });
  const out = addVariable(project, sprite, 'out', true);
  const run = (reporter) => {
    const s = addScript(sprite, [B('data_setvariableto', { VARIABLE: out.id, VALUE: reporter })]);
    rt.startScript(sprite, s);
    rt.step();
    return out.value;
  };
  assert.equal(run(B('operator_add', { A: 2, B: 3 })), 5);
  assert.equal(run(B('operator_subtract', { A: 2, B: 3 })), -1);
  assert.equal(run(B('operator_multiply', { A: 4, B: 3 })), 12);
  assert.equal(run(B('operator_divide', { A: 9, B: 3 })), 3);
  assert.equal(run(B('operator_mod', { A: -1, B: 3 })), 2);
  assert.equal(run(B('operator_round', { NUM: 2.5 })), 3);
  assert.equal(run(B('operator_join', { A: 'foo', B: 'bar' })), 'foobar');
  assert.equal(run(B('operator_letter_of', { LETTER: 2, STRING: 'hello' })), 'e');
  assert.equal(run(B('operator_letter_of', { LETTER: 9, STRING: 'hello' })), '');
  assert.equal(run(B('operator_length', { STRING: 'hello' })), 5);
  assert.equal(run(B('operator_random', { FROM: 1, TO: 10 })), 10);
  assert.equal(run(B('operator_mathop', { OP: 'sqrt', NUM: 81 })), 9);
  assert.equal(run(B('operator_mathop', { OP: 'sin', NUM: 90 })), 1);
  assert.equal(run(B('operator_mathop', { OP: 'abs', NUM: -3 })), 3);
  assert.equal(run(B('operator_and', { A: B('operator_lt', { A: 1, B: 2 }), B: B('operator_equals', { A: 'A', B: 'a' }) })), true);
  assert.equal(run(B('operator_not', { A: B('operator_gt', { A: 3, B: 2 }) })), false);
  assert.equal(run(B('operator_or', { A: null, B: null })), false, 'empty boolean slots are false');
});

test('variables and lists', () => {
  const { rt, sprite, project } = setup();
  const l = addList(project, sprite, 'items', true);
  const out = addVariable(project, sprite, 'out', true);
  const mk = (op, args) => B(op, { LIST: l.id, ...args });
  const s = addScript(sprite, [
    mk('data_addtolist', { ITEM: 'a' }), mk('data_addtolist', { ITEM: 'b' }), mk('data_addtolist', { ITEM: 'c' }),
    mk('data_insertatlist', { ITEM: 'X', INDEX: 2 }),
    mk('data_replaceitemoflist', { INDEX: 4, ITEM: 'Z' }),
    mk('data_deleteoflist', { INDEX: 1 }),
    B('data_setvariableto', { VARIABLE: out.id, VALUE: mk('data_itemoflist', { INDEX: 'last' }) }),
  ]);
  rt.startScript(sprite, s);
  rt.step();
  assert.deepEqual(l.items, ['X', 'b', 'Z']);
  assert.equal(out.value, 'Z');
  const probe = (reporter) => { const sc = addScript(sprite, [B('data_setvariableto', { VARIABLE: out.id, VALUE: reporter })]); rt.startScript(sprite, sc); rt.step(); return out.value; };
  assert.equal(probe(mk('data_lengthoflist')), 3);
  assert.equal(probe(mk('data_listcontainsitem', { ITEM: 'B' })), true, 'contains ignores case');
  assert.equal(probe(mk('data_itemoflist', { INDEX: 99 })), '');
  assert.equal(probe(B('data_listcontents', { LIST: l.id })), 'XbZ', 'single characters join without spaces');
  l.items.push('word');
  assert.equal(probe(B('data_listcontents', { LIST: l.id })), 'X b Z word', 'longer items join with spaces');
  l.items.pop();
  rt.startScript(sprite, addScript(sprite, [mk('data_deletealloflist')]));
  rt.step();
  assert.equal(l.items.length, 0);
});

test('sprite-local variables shadow nothing and global ones are shared', () => {
  const { rt, sprite, project } = setup();
  const other = createSprite('Other');
  project.sprites.push(other);
  const g = addVariable(project, sprite, 'g', true);
  const local = addVariable(project, sprite, 'mine', false);
  const s1 = addScript(sprite, [B('data_setvariableto', { VARIABLE: g.id, VALUE: 1 }), B('data_setvariableto', { VARIABLE: local.id, VALUE: 2 })]);
  const s2 = addScript(other, [B('data_changevariableby', { VARIABLE: g.id, VALUE: 10 }), B('data_changevariableby', { VARIABLE: local.id, VALUE: 10 })]);
  rt.startScript(sprite, s1); rt.step();
  rt.startScript(other, s2); rt.step();
  assert.equal(g.value, 11, 'the other sprite sees the global variable');
  assert.equal(local.value, 2, "the other sprite cannot touch this sprite's variable");
});

test('events: green flag, keys, sprite click, broadcast and wait', () => {
  const { rt, sprite, project, clock } = setup();
  const other = createSprite('Other');
  project.sprites.push(other);
  const log = addList(project, sprite, 'log', true);
  const say = (text) => B('data_addtolist', { LIST: log.id, ITEM: text });
  addScript(sprite, [B('event_whenflagclicked'), say('flag'), B('event_broadcastandwait', { BROADCAST: 'go' }), say('after')]);
  addScript(other, [B('event_whenbroadcastreceived', { BROADCAST: 'go' }), B('control_wait', { DURATION: 0.1 }), say('received')]);
  addScript(sprite, [B('event_whenkeypressed', { KEY: 'a' }), say('key-a')]);
  addScript(other, [B('event_whenthisspriteclicked'), say('clicked')]);
  rt.greenFlag();
  runAll(rt, clock);
  assert.deepEqual(log.items, ['flag', 'received', 'after'], 'broadcast and wait waits for the receivers');
  rt.keyDown('a'); rt.keyUp('a'); rt.keyDown('b');
  runAll(rt, clock);
  assert.equal(log.items.at(-1), 'key-a');
  rt.clickTarget(other);
  runAll(rt, clock);
  assert.equal(log.items.at(-1), 'clicked');
});

test('green flag restarts everything; stop halts all threads, sounds and bubbles', () => {
  const { rt, sprite, audio, clock } = setup();
  const loop = B('control_forever');
  loop.stacks[0] = [B('motion_changexby', { DX: 1 })];
  addScript(sprite, [B('event_whenflagclicked'), B('looks_say', { MESSAGE: 'hi' }), loop]);
  rt.greenFlag();
  rt.step();
  assert.equal(sprite.bubble.text, 'hi');
  assert.equal(rt.threads.length, 1);
  rt.greenFlag(); // restart, not a second copy
  assert.equal(rt.threads.length, 1);
  rt.stopAll();
  assert.equal(rt.threads.length, 0);
  assert.equal(sprite.bubble, null);
  assert.ok(audio.stopped >= 1);
  rt.step();
  assert.equal(rt.threads.length, 0);
  void clock;
});

test('clicking a script runs it and clicking again stops it', () => {
  const { rt, sprite } = setup();
  const loop = B('control_forever');
  loop.stacks[0] = [B('motion_changexby', { DX: 1 })];
  const s = addScript(sprite, [loop]);
  rt.toggleScript(sprite, s);
  rt.step();
  assert.ok(rt.isScriptRunning(s));
  rt.toggleScript(sprite, s);
  assert.ok(!rt.isScriptRunning(s));
});

test('stop block: this script and all', () => {
  const { rt, sprite, project, clock } = setup();
  const v = addVariable(project, sprite, 'v', true);
  addScript(sprite, [B('event_whenflagclicked'), B('control_stop', { STOP: 'this script' }), B('data_setvariableto', { VARIABLE: v.id, VALUE: 1 })]);
  addScript(sprite, [B('event_whenflagclicked'), B('control_wait', { DURATION: 5 }), B('data_setvariableto', { VARIABLE: v.id, VALUE: 2 })]);
  rt.greenFlag();
  runAll(rt, clock);
  assert.equal(v.value, 2, 'stopping one script leaves the others');
  addScript(sprite, [B('event_whenkeypressed', { KEY: 'q' }), B('control_stop', { STOP: 'all' })]);
  const loop = B('control_forever');
  loop.stacks[0] = [B('motion_changexby', { DX: 1 })];
  const s = addScript(sprite, [loop]);
  rt.startScript(sprite, s);
  rt.step();
  rt.keyDown('q');
  rt.step();
  assert.equal(rt.threads.length, 0);
});

test('looks: say for secs, costumes, size, show/hide, backdrops', () => {
  const { rt, sprite, stage, clock } = setup();
  const s = addScript(sprite, [
    B('looks_sayforsecs', { MESSAGE: 'Hello', SECS: 1 }),
    B('looks_switchcostumeto', { COSTUME: 'kernel-b' }),
    B('looks_nextcostume'),
    B('looks_changesizeby', { CHANGE: 50 }),
    B('looks_setsizeto', { SIZE: 99999 }),
    B('looks_hide'),
    B('looks_switchbackdropto', { BACKDROP: 'Night' }),
  ]);
  rt.startScript(sprite, s);
  rt.step();
  assert.equal(sprite.bubble.text, 'Hello');
  clock.t = 1000; rt.step();
  assert.equal(sprite.bubble, null);
  assert.equal(sprite.costume, 0, 'switch to costume-b then next wraps to the first');
  assert.equal(sprite.size, 1000, 'size is clamped');
  assert.equal(sprite.visible, false);
  assert.equal(stage.costume, 1);
});

test('glide moves over time and ends exactly at the target', () => {
  const { rt, sprite, clock } = setup();
  const s = addScript(sprite, [B('motion_glidesecstoxy', { SECS: 1, X: 100, Y: 0 })]);
  rt.startScript(sprite, s);
  rt.step();
  clock.t = 500; rt.step();
  assert.ok(sprite.x > 40 && sprite.x < 60, `x=${sprite.x}`);
  clock.t = 1100; rt.step();
  assert.equal(sprite.x, 100);
  assert.equal(rt.threads.length, 0);
});

test('sound: start / play until done / volume / stop all', () => {
  const { rt, sprite, project, audio, clock } = setup({ soundMs: 400 });
  const v = addVariable(project, sprite, 'v', true);
  const s = addScript(sprite, [
    B('sound_setvolumeto', { VOLUME: 150 }),
    B('sound_play', { SOUND: 'Pop' }),
    B('sound_playuntildone', { SOUND: 'Chime' }),
    B('data_setvariableto', { VARIABLE: v.id, VALUE: 1 }),
    B('sound_stopallsounds'),
  ]);
  rt.startScript(sprite, s);
  rt.step();
  assert.deepEqual(audio.plays.map((p) => p.sound), ['Pop', 'Chime']);
  assert.equal(sprite.volume, 100, 'volume is clamped to 0..100');
  assert.equal(v.value, 0, 'still playing');
  clock.t = 200; rt.step();
  assert.equal(v.value, 0);
  clock.t = 450; rt.step();
  assert.equal(v.value, 1);
  assert.equal(audio.stopped, 1);
});

test('sensing: touching, distance, mouse, timer', () => {
  const { rt, sprite, project, clock } = setup();
  const other = createSprite('Other');
  project.sprites.push(other);
  other.x = 40;
  const out = addVariable(project, sprite, 'out', true);
  const probe = (reporter) => { const s = addScript(sprite, [B('data_setvariableto', { VARIABLE: out.id, VALUE: reporter })]); rt.startScript(sprite, s); rt.step(); return out.value; };
  assert.equal(probe(B('sensing_touchingobject', { OBJECT: 'Other' })), true, 'bounding boxes overlap');
  other.x = 300;
  assert.equal(probe(B('sensing_touchingobject', { OBJECT: 'Other' })), false);
  assert.equal(probe(B('sensing_distanceto', { TARGET: 'Other' })), 300);
  sprite.x = 235;
  assert.equal(probe(B('sensing_touchingobject', { OBJECT: 'edge' })), true);
  sprite.x = 0;
  rt.mouseMove(10, 10);
  assert.equal(probe(B('sensing_touchingobject', { OBJECT: 'mouse-pointer' })), true);
  assert.equal(probe(B('sensing_mousex')), 10);
  rt.mouseDown();
  assert.equal(probe(B('sensing_mousedown')), true);
  clock.t = 2500;
  assert.equal(probe(B('sensing_timer')), 2.5);
  rt.spriteAt(0, 0);
  assert.equal(rt.spriteAt(0, 0), sprite);
  assert.equal(rt.spriteAt(-230, -170), null);
});

test('variable monitors can be toggled from blocks', () => {
  const { rt, sprite, project } = setup();
  const v = addVariable(project, sprite, 'score', true);
  assert.equal(rt.monitorVisible('var', v.id), false);
  const s = addScript(sprite, [B('data_showvariable', { VARIABLE: v.id })]);
  rt.startScript(sprite, s);
  rt.step();
  assert.equal(rt.monitorVisible('var', v.id), true);
  rt.startScript(sprite, addScript(sprite, [B('data_hidevariable', { VARIABLE: v.id })]));
  rt.step();
  assert.equal(rt.monitorVisible('var', v.id), false);
});

test('restarting a running script does not leave a duplicate thread', () => {
  const { rt, sprite } = setup();
  const loop = B('control_forever');
  loop.stacks[0] = [B('motion_changexby', { DX: 1 })];
  const s = addScript(sprite, [B('event_whenflagclicked'), loop]);
  rt.greenFlag(); rt.step();
  rt.startHats('event_whenflagclicked');
  rt.step();
  assert.equal(rt.threads.filter((t) => t.script === s).length, 1);
});
