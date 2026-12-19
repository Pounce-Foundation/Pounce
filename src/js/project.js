// The Pounce project format (JSON) and the in-memory project the editor and runtime share.
//
// File: UTF-8 JSON, extension ".pounce" (or ".json"):
// {
//   "format": "pounce-project", "version": 1,
//   "meta":    { "title", "created", "modified", "editor" },
//   "stage":   Target,                      // backdrops are its costumes
//   "sprites": [ Target + sprite fields ],  // back to front
//   "monitors": [ { "kind": "var"|"list", "id", "visible" } ],
//   "selected": "<sprite id>" | "stage"
// }
// Target = { id, name, costumes: [Costume], costume, sounds: [Sound], volume,
//            variables: [{ id, name, value }], lists: [{ id, name, items }], scripts: [Script] }
// Sprite adds { x, y, direction, size, visible, rotationStyle }
// Costume = { name, data (data: URL), width, height, cx, cy }
// Sound   = { name, kind: "synth", recipe }  or  { name, kind: "audio", data (data: URL), duration }
// Script  = { x, y, blocks: [Block] }
// Block   = { op, args: { NAME: value | Block }, stacks: [[Block]] }
//
// Block ids are not saved (they are regenerated on load); variable, list and sprite ids are, since
// blocks refer to them.

import { DEFS, argParts, mouthCount } from './blocks/defs.js';
import { newId, isBlock, createScript } from './blocks/model.js';
import { KERNEL_COSTUMES, BACKDROPS } from './assets/mascot.js';
import { DEFAULT_SOUNDS, SOUND_RECIPES } from './assets/sounds.js';
import { wrapDegrees, clamp } from './runtime/values.js';

export const FORMAT = 'pounce-project';
export const VERSION = 1;
export const EDITOR = 'Pounce 0.4';

export class ProjectError extends Error {}

const LIMITS = { sprites: 256, scripts: 4000, blocks: 200000, depth: 64, costumes: 512, sounds: 512, vars: 4096, items: 200000, name: 128 };

// ---- creation ---------------------------------------------------------------------------------

const copyCostume = (c) => ({ ...c });

function newTarget(extra) {
  return { id: newId('t'), name: '', costumes: [], costume: 0, sounds: [], volume: 100, variables: {}, lists: {}, scripts: [], bubble: null, ...extra };
}

export function createSprite(name = 'Kernel', { costumes = KERNEL_COSTUMES, sounds = DEFAULT_SOUNDS } = {}) {
  return newTarget({
    name, isStage: false, x: 0, y: 0, direction: 90, size: 100, visible: true, rotationStyle: 'all around',
    costumes: costumes.map(copyCostume),
    sounds: sounds.map((s) => ({ name: s.name, kind: 'synth', recipe: s.recipe })),
  });
}

export function createProject() {
  const now = new Date().toISOString();
  const stage = newTarget({ id: 'stage', name: 'Stage', isStage: true, costumes: BACKDROPS.map(copyCostume) });
  const sprite = createSprite('Kernel');
  const project = {
    format: FORMAT, version: VERSION,
    meta: { title: 'Untitled', created: now, modified: now, editor: EDITOR },
    stage, sprites: [sprite], monitors: [], selected: sprite.id,
  };
  addVariable(project, sprite, 'my variable', true); // so the variable blocks have something to point at
  return project;
}

/** A sprite name that is not used yet: "Kernel", "Kernel2", "Kernel3"... */
export function uniqueName(project, base) {
  const taken = new Set([...project.sprites.map((s) => s.name), 'Stage']);
  if (!taken.has(base)) return base;
  const stem = base.replace(/\d+$/, '');
  for (let i = 2; ; i++) if (!taken.has(stem + i)) return stem + i;
}

export function targetById(project, id) {
  return id === 'stage' ? project.stage : project.sprites.find((s) => s.id === id) || null;
}

/** Add a variable (global = on the stage) and return it. */
export function addVariable(project, target, name, global) {
  const owner = global ? project.stage : target;
  const v = { id: newId('v'), name, value: 0 };
  owner.variables[v.id] = v;
  return v;
}
export function addList(project, target, name, global) {
  const owner = global ? project.stage : target;
  const l = { id: newId('l'), name, items: [] };
  owner.lists[l.id] = l;
  return l;
}

/** Variables / lists visible to a target: its own plus the global ones. */
export const variablesFor = (project, target) => [...Object.values(project.stage.variables), ...(target.isStage ? [] : Object.values(target.variables))];
export const listsFor = (project, target) => [...Object.values(project.stage.lists), ...(target.isStage ? [] : Object.values(target.lists))];

// ---- saving -----------------------------------------------------------------------------------

function plainBlock(b) {
  const args = {};
  for (const [k, v] of Object.entries(b.args)) args[k] = isBlock(v) ? plainBlock(v) : v;
  return { op: b.op, args, stacks: b.stacks.map((s) => s.map(plainBlock)) };
}

function plainTarget(t) {
  const out = {
    id: t.id, name: t.name,
    costumes: t.costumes.map((c) => ({ ...c })), costume: t.costume,
    sounds: t.sounds.map((s) => ({ ...s })), volume: t.volume,
    variables: Object.values(t.variables).map((v) => ({ id: v.id, name: v.name, value: v.value })),
    lists: Object.values(t.lists).map((l) => ({ id: l.id, name: l.name, items: [...l.items] })),
    scripts: t.scripts.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), blocks: s.blocks.map(plainBlock) })),
  };
  if (!t.isStage) Object.assign(out, { x: t.x, y: t.y, direction: t.direction, size: t.size, visible: t.visible, rotationStyle: t.rotationStyle });
  return out;
}

export function serializeProject(project) {
  const doc = {
    format: FORMAT, version: VERSION,
    meta: { ...project.meta, modified: new Date().toISOString(), editor: EDITOR },
    stage: plainTarget(project.stage),
    sprites: project.sprites.map(plainTarget),
    monitors: project.monitors.map((m) => ({ kind: m.kind, id: m.id, visible: !!m.visible })),
    selected: project.selected,
  };
  return JSON.stringify(doc, null, 2);
}

// ---- loading (everything in a file is untrusted) ------------------------------------------------

const DATA_IMAGE = /^data:image\/(svg\+xml|png|jpeg|gif|webp)[;,]/;
const DATA_AUDIO = /^data:audio\/(wav|x-wav|mpeg|mp3|ogg|webm|mp4|aac|flac)[;,]/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ID = { test: (id) => ID_RE.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id) };

const fail = (path, msg) => { throw new ProjectError(`${path}: ${msg}`); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function str(v, path, max = LIMITS.name) {
  if (typeof v !== 'string') fail(path, 'must be text');
  if (v.length > max) fail(path, `is too long (more than ${max} characters)`);
  return v;
}
function numIn(v, path, lo, hi, def) {
  if (v === undefined) return def;
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'must be a number');
  return clamp(v, lo, hi);
}

function parseBlock(raw, path, state, depth) {
  if (!isObj(raw)) fail(path, 'must be a block object');
  if (depth > LIMITS.depth) fail(path, 'blocks are nested too deeply');
  if (++state.blocks > LIMITS.blocks) fail(path, 'too many blocks');
  const def = DEFS[raw.op];
  if (!def) fail(path, `unknown block \u201c${String(raw.op).slice(0, 60)}\u201d`);
  const block = { id: newId(), op: raw.op, args: {}, stacks: [] };
  const given = isObj(raw.args) ? raw.args : {};
  for (const p of argParts(def)) {
    const v = given[p.arg];
    if (v === undefined) block.args[p.arg] = p.def;
    else if (isObj(v)) block.args[p.arg] = parseBlock(v, `${path}.args.${p.arg}`, state, depth + 1);
    else if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) {
      if (typeof v === 'string' && v.length > 100000) fail(`${path}.args.${p.arg}`, 'text is too long');
      block.args[p.arg] = v;
    } else fail(`${path}.args.${p.arg}`, 'must be a value or a block');
  }
  const rawStacks = Array.isArray(raw.stacks) ? raw.stacks : [];
  for (let i = 0; i < mouthCount(def); i++) {
    const s = rawStacks[i];
    if (s !== undefined && !Array.isArray(s)) fail(`${path}.stacks[${i}]`, 'must be a list of blocks');
    block.stacks.push((s || []).map((b, j) => parseBlock(b, `${path}.stacks[${i}][${j}]`, state, depth + 1)));
  }
  return block;
}

function parseCostumes(list, path) {
  if (!Array.isArray(list)) fail(path, 'must be a list');
  if (list.length > LIMITS.costumes) fail(path, 'too many costumes');
  return list.map((c, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(c)) fail(p, 'must be an object');
    const data = str(c.data, `${p}.data`, 60 * 1024 * 1024);
    if (!DATA_IMAGE.test(data)) fail(`${p}.data`, 'must be an image data: URL (svg, png, jpeg, gif or webp)');
    const width = numIn(c.width, `${p}.width`, 1, 8192, 64), height = numIn(c.height, `${p}.height`, 1, 8192, 64);
    return { name: str(c.name ?? `costume${i + 1}`, `${p}.name`), data, width, height, cx: numIn(c.cx, `${p}.cx`, -8192, 16384, width / 2), cy: numIn(c.cy, `${p}.cy`, -8192, 16384, height / 2) };
  });
}

function parseSounds(list, path) {
  if (!Array.isArray(list)) fail(path, 'must be a list');
  if (list.length > LIMITS.sounds) fail(path, 'too many sounds');
  return list.map((s, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(s)) fail(p, 'must be an object');
    const name = str(s.name ?? `sound${i + 1}`, `${p}.name`);
    if (s.kind === 'synth') {
      if (!SOUND_RECIPES[s.recipe]) fail(`${p}.recipe`, `unknown synth sound "${String(s.recipe).slice(0, 40)}"`);
      return { name, kind: 'synth', recipe: s.recipe };
    }
    if (s.kind === 'audio') {
      const data = str(s.data, `${p}.data`, 60 * 1024 * 1024);
      if (!DATA_AUDIO.test(data)) fail(`${p}.data`, 'must be an audio data: URL');
      return { name, kind: 'audio', data, duration: numIn(s.duration, `${p}.duration`, 0, 3600, 0) };
    }
    return fail(`${p}.kind`, 'must be "synth" or "audio"');
  });
}

function parseTarget(raw, path, isStage, state, ids) {
  if (!isObj(raw)) fail(path, 'must be an object');
  const id = isStage ? 'stage' : typeof raw.id === 'string' && ID.test(raw.id) && !ids.has(raw.id) ? raw.id : newId('t');
  ids.add(id);
  const t = newTarget({ id, name: str(raw.name ?? (isStage ? 'Stage' : 'Sprite'), `${path}.name`), isStage });
  t.costumes = parseCostumes(raw.costumes ?? [], `${path}.costumes`);
  t.costume = t.costumes.length ? clamp(Math.floor(numIn(raw.costume, `${path}.costume`, 0, 1e6, 0)), 0, t.costumes.length - 1) : 0;
  t.sounds = parseSounds(raw.sounds ?? [], `${path}.sounds`);
  t.volume = numIn(raw.volume, `${path}.volume`, 0, 100, 100);

  for (const [key, make] of [['variables', (v) => ({ id: v.id, name: str(v.name, '', 200), value: v.value ?? 0 })], ['lists', (l) => ({ id: l.id, name: str(l.name, '', 200), items: Array.isArray(l.items) ? l.items : [] })]]) {
    const list = raw[key] ?? [];
    if (!Array.isArray(list) || list.length > LIMITS.vars) fail(`${path}.${key}`, 'must be a list');
    for (const [i, v] of list.entries()) {
      if (!isObj(v) || typeof v.id !== 'string' || !ID.test(v.id)) fail(`${path}.${key}[${i}]`, 'needs an id and a name');
      if (key === 'lists' && Array.isArray(v.items) && v.items.length > LIMITS.items) fail(`${path}.${key}[${i}].items`, 'too many items');
      if (key === 'variables' && !(v.value === undefined || ['string', 'number', 'boolean'].includes(typeof v.value))) fail(`${path}.${key}[${i}].value`, 'must be text or a number');
      if (key === 'lists' && Array.isArray(v.items) && !v.items.every((x) => ['string', 'number', 'boolean'].includes(typeof x))) fail(`${path}.${key}[${i}].items`, 'items must be text or numbers');
      t[key][v.id] = make(v);
    }
  }

  const scripts = raw.scripts ?? [];
  if (!Array.isArray(scripts) || scripts.length > LIMITS.scripts) fail(`${path}.scripts`, 'must be a list (at most ' + LIMITS.scripts + ')');
  scripts.forEach((s, i) => {
    const p = `${path}.scripts[${i}]`;
    if (!isObj(s) || !Array.isArray(s.blocks) || s.blocks.length === 0) fail(p, 'needs a non-empty "blocks" list');
    const blocks = s.blocks.map((b, j) => parseBlock(b, `${p}.blocks[${j}]`, state, 0));
    t.scripts.push(createScript(blocks, numIn(s.x, `${p}.x`, -1e6, 1e6, 0), numIn(s.y, `${p}.y`, -1e6, 1e6, 0)));
  });

  if (!isStage) {
    t.x = numIn(raw.x, `${path}.x`, -1e5, 1e5, 0);
    t.y = numIn(raw.y, `${path}.y`, -1e5, 1e5, 0);
    t.direction = wrapDegrees(numIn(raw.direction, `${path}.direction`, -1e6, 1e6, 90));
    t.size = numIn(raw.size, `${path}.size`, 5, 1000, 100);
    t.visible = raw.visible === undefined ? true : !!raw.visible;
    t.rotationStyle = ['left-right', "don't rotate", 'all around'].includes(raw.rotationStyle) ? raw.rotationStyle : 'all around';
  }
  return t;
}

export function parseProject(text) {
  if (typeof text !== 'string') throw new ProjectError('Expected the text of a project file');
  if (text.length > 120 * 1024 * 1024) throw new ProjectError('This file is too large to open');
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    throw new ProjectError(`This is not a valid Pounce project (not JSON: ${e.message})`);
  }
  if (!isObj(doc) || doc.format !== FORMAT) throw new ProjectError('This is not a Pounce project file');
  if (typeof doc.version !== 'number' || doc.version < 1) throw new ProjectError('This project has no valid version');
  if (doc.version > VERSION) throw new ProjectError(`This project was made with a newer Pounce (format version ${doc.version}); update Pounce to open it`);

  const state = { blocks: 0 };
  const ids = new Set(['stage']);
  const stage = parseTarget(doc.stage ?? {}, 'stage', true, state, ids);
  if (!Array.isArray(doc.sprites)) fail('sprites', 'must be a list');
  if (doc.sprites.length > LIMITS.sprites) fail('sprites', `at most ${LIMITS.sprites} sprites`);
  const sprites = doc.sprites.map((s, i) => parseTarget(s, `sprites[${i}]`, false, state, ids));
  const seen = new Set();
  for (const s of sprites) {
    if (seen.has(s.name) || s.name === 'Stage') s.name = uniqueName({ sprites: sprites.filter((x) => x !== s && seen.has(x.name)) }, s.name);
    seen.add(s.name);
  }
  const meta = isObj(doc.meta) ? doc.meta : {};
  const monitors = (Array.isArray(doc.monitors) ? doc.monitors : [])
    .filter((m) => isObj(m) && (m.kind === 'var' || m.kind === 'list') && typeof m.id === 'string')
    .map((m) => ({ kind: m.kind, id: m.id, visible: !!m.visible }));
  const selected = doc.selected === 'stage' || sprites.some((s) => s.id === doc.selected) ? doc.selected : sprites[0] ? sprites[0].id : 'stage';
  return {
    format: FORMAT, version: VERSION,
    meta: { title: typeof meta.title === 'string' ? meta.title.slice(0, 200) : 'Untitled', created: typeof meta.created === 'string' ? meta.created : new Date().toISOString(), modified: typeof meta.modified === 'string' ? meta.modified : new Date().toISOString(), editor: EDITOR },
    stage, sprites, monitors, selected,
  };
}
