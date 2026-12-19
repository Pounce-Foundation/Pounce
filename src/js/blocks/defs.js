// Block definitions: categories, shapes and the parts (labels + inputs) of every block.
// This file is data only; layout, rendering and execution live elsewhere.

export const CATEGORIES = [
  { id: 'motion',    name: 'Motion',    color: '#4C97FF', dark: '#3373CC' },
  { id: 'looks',     name: 'Looks',     color: '#9966FF', dark: '#774DCB' },
  { id: 'sound',     name: 'Sound',     color: '#CF63CF', dark: '#BD42BD' },
  { id: 'events',    name: 'Events',    color: '#FFBF00', dark: '#CC9900' },
  { id: 'control',   name: 'Control',   color: '#FFAB19', dark: '#CF8B17' },
  { id: 'sensing',   name: 'Sensing',   color: '#5CB1D6', dark: '#2E8EB8' },
  { id: 'operators', name: 'Operators', color: '#59C059', dark: '#389438' },
  { id: 'variables', name: 'Variables', color: '#FF8C1A', dark: '#DB6E00' },
  { id: 'lists',     name: 'Lists',     color: '#FF661A', dark: '#E64D00' },
];
export const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// part helpers
const num = (arg, def = 0) => ({ arg, type: 'number', def });
const txt = (arg, def = '') => ({ arg, type: 'text', def });
const menu = (arg, menuId, def = '') => ({ arg, type: 'menu', menu: menuId, def });
const bool = (arg) => ({ arg, type: 'boolean', def: null });
const ref = (arg, kind) => ({ arg, type: 'ref', kind, def: '' }); // a variable / list name, not editable

// shape: stack | hat | cap | c | reporter | boolean
// rows: header rows (a C block has one per mouth: "if ... / else")
const D = (op, cat, shape, ...rows) => ({ op, cat, shape, rows });
const CAPPED = (def) => ({ ...def, cap: true });

const list = [
  // ---- Motion
  D('motion_movesteps', 'motion', 'stack', ['move', num('STEPS', 10), 'steps']),
  D('motion_turnright', 'motion', 'stack', ['turn', { icon: 'turnr' }, num('DEGREES', 15), 'degrees']),
  D('motion_turnleft', 'motion', 'stack', ['turn', { icon: 'turnl' }, num('DEGREES', 15), 'degrees']),
  D('motion_goto', 'motion', 'stack', ['go to', menu('TO', 'goTargets', 'random position')]),
  D('motion_gotoxy', 'motion', 'stack', ['go to x:', num('X', 0), 'y:', num('Y', 0)]),
  D('motion_glideto', 'motion', 'stack', ['glide', num('SECS', 1), 'secs to', menu('TO', 'goTargets', 'random position')]),
  D('motion_glidesecstoxy', 'motion', 'stack', ['glide', num('SECS', 1), 'secs to x:', num('X', 0), 'y:', num('Y', 0)]),
  D('motion_pointindirection', 'motion', 'stack', ['point in direction', num('DIRECTION', 90)]),
  D('motion_pointtowards', 'motion', 'stack', ['point towards', menu('TOWARDS', 'pointTargets', 'mouse-pointer')]),
  D('motion_changexby', 'motion', 'stack', ['change x by', num('DX', 10)]),
  D('motion_setx', 'motion', 'stack', ['set x to', num('X', 0)]),
  D('motion_changeyby', 'motion', 'stack', ['change y by', num('DY', 10)]),
  D('motion_sety', 'motion', 'stack', ['set y to', num('Y', 0)]),
  D('motion_ifonedgebounce', 'motion', 'stack', ['if on edge, bounce']),
  D('motion_setrotationstyle', 'motion', 'stack', ['set rotation style', menu('STYLE', 'rotationStyles', 'left-right')]),
  D('motion_xposition', 'motion', 'reporter', ['x position']),
  D('motion_yposition', 'motion', 'reporter', ['y position']),
  D('motion_direction', 'motion', 'reporter', ['direction']),

  // ---- Looks
  D('looks_sayforsecs', 'looks', 'stack', ['say', txt('MESSAGE', 'Hello!'), 'for', num('SECS', 2), 'seconds']),
  D('looks_say', 'looks', 'stack', ['say', txt('MESSAGE', 'Hello!')]),
  D('looks_thinkforsecs', 'looks', 'stack', ['think', txt('MESSAGE', 'Hmm...'), 'for', num('SECS', 2), 'seconds']),
  D('looks_think', 'looks', 'stack', ['think', txt('MESSAGE', 'Hmm...')]),
  D('looks_switchcostumeto', 'looks', 'stack', ['switch costume to', menu('COSTUME', 'costumes', '')]),
  D('looks_nextcostume', 'looks', 'stack', ['next costume']),
  D('looks_switchbackdropto', 'looks', 'stack', ['switch backdrop to', menu('BACKDROP', 'backdrops', '')]),
  D('looks_nextbackdrop', 'looks', 'stack', ['next backdrop']),
  D('looks_changesizeby', 'looks', 'stack', ['change size by', num('CHANGE', 10)]),
  D('looks_setsizeto', 'looks', 'stack', ['set size to', num('SIZE', 100), '%']),
  D('looks_show', 'looks', 'stack', ['show']),
  D('looks_hide', 'looks', 'stack', ['hide']),
  D('looks_costumenumber', 'looks', 'reporter', ['costume number']),
  D('looks_size', 'looks', 'reporter', ['size']),

  // ---- Sound
  D('sound_playuntildone', 'sound', 'stack', ['play sound', menu('SOUND', 'sounds', ''), 'until done']),
  D('sound_play', 'sound', 'stack', ['start sound', menu('SOUND', 'sounds', '')]),
  D('sound_stopallsounds', 'sound', 'stack', ['stop all sounds']),
  D('sound_changevolumeby', 'sound', 'stack', ['change volume by', num('VOLUME', -10)]),
  D('sound_setvolumeto', 'sound', 'stack', ['set volume to', num('VOLUME', 100), '%']),
  D('sound_volume', 'sound', 'reporter', ['volume']),

  // ---- Events
  D('event_whenflagclicked', 'events', 'hat', ['when', { icon: 'flag' }, 'clicked']),
  D('event_whenkeypressed', 'events', 'hat', ['when', menu('KEY', 'keys', 'space'), 'key pressed']),
  D('event_whenthisspriteclicked', 'events', 'hat', ['when this sprite clicked']),
  D('event_whenbroadcastreceived', 'events', 'hat', ['when I receive', menu('BROADCAST', 'broadcasts', 'message1')]),
  D('event_broadcast', 'events', 'stack', ['broadcast', menu('BROADCAST', 'broadcasts', 'message1')]),
  D('event_broadcastandwait', 'events', 'stack', ['broadcast', menu('BROADCAST', 'broadcasts', 'message1'), 'and wait']),

  // ---- Control
  D('control_wait', 'control', 'stack', ['wait', num('DURATION', 1), 'seconds']),
  D('control_repeat', 'control', 'c', ['repeat', num('TIMES', 10)]),
  CAPPED(D('control_forever', 'control', 'c', ['forever'])),
  D('control_if', 'control', 'c', ['if', bool('CONDITION'), 'then']),
  D('control_if_else', 'control', 'c', ['if', bool('CONDITION'), 'then'], ['else']),
  D('control_wait_until', 'control', 'stack', ['wait until', bool('CONDITION')]),
  D('control_repeat_until', 'control', 'c', ['repeat until', bool('CONDITION')]),
  CAPPED(D('control_stop', 'control', 'cap', ['stop', menu('STOP', 'stopOptions', 'all')])),

  // ---- Sensing
  D('sensing_touchingobject', 'sensing', 'boolean', ['touching', menu('OBJECT', 'touchTargets', 'mouse-pointer'), '?']),
  D('sensing_keypressed', 'sensing', 'boolean', ['key', menu('KEY', 'keys', 'space'), 'pressed?']),
  D('sensing_mousedown', 'sensing', 'boolean', ['mouse down?']),
  D('sensing_mousex', 'sensing', 'reporter', ['mouse x']),
  D('sensing_mousey', 'sensing', 'reporter', ['mouse y']),
  D('sensing_distanceto', 'sensing', 'reporter', ['distance to', menu('TARGET', 'distanceTargets', 'mouse-pointer')]),
  D('sensing_timer', 'sensing', 'reporter', ['timer']),
  D('sensing_resettimer', 'sensing', 'stack', ['reset timer']),

  // ---- Operators
  D('operator_add', 'operators', 'reporter', [num('A', ''), '+', num('B', '')]),
  D('operator_subtract', 'operators', 'reporter', [num('A', ''), '-', num('B', '')]),
  D('operator_multiply', 'operators', 'reporter', [num('A', ''), '*', num('B', '')]),
  D('operator_divide', 'operators', 'reporter', [num('A', ''), '/', num('B', '')]),
  D('operator_random', 'operators', 'reporter', ['pick random', num('FROM', 1), 'to', num('TO', 10)]),
  D('operator_gt', 'operators', 'boolean', [txt('A', ''), '>', txt('B', 50)]),
  D('operator_lt', 'operators', 'boolean', [txt('A', ''), '<', txt('B', 50)]),
  D('operator_equals', 'operators', 'boolean', [txt('A', ''), '=', txt('B', 50)]),
  D('operator_and', 'operators', 'boolean', [bool('A'), 'and', bool('B')]),
  D('operator_or', 'operators', 'boolean', [bool('A'), 'or', bool('B')]),
  D('operator_not', 'operators', 'boolean', ['not', bool('A')]),
  D('operator_join', 'operators', 'reporter', ['join', txt('A', 'apple '), txt('B', 'banana')]),
  D('operator_letter_of', 'operators', 'reporter', ['letter', num('LETTER', 1), 'of', txt('STRING', 'apple')]),
  D('operator_length', 'operators', 'reporter', ['length of', txt('STRING', 'apple')]),
  D('operator_mod', 'operators', 'reporter', [num('A', ''), 'mod', num('B', '')]),
  D('operator_round', 'operators', 'reporter', ['round', num('NUM', '')]),
  D('operator_mathop', 'operators', 'reporter', [menu('OP', 'mathOps', 'abs'), 'of', num('NUM', '')]),

  // ---- Variables
  D('data_variable', 'variables', 'reporter', [ref('VARIABLE', 'var')]),
  D('data_setvariableto', 'variables', 'stack', ['set', menu('VARIABLE', 'variables', ''), 'to', txt('VALUE', 0)]),
  D('data_changevariableby', 'variables', 'stack', ['change', menu('VARIABLE', 'variables', ''), 'by', num('VALUE', 1)]),
  D('data_showvariable', 'variables', 'stack', ['show variable', menu('VARIABLE', 'variables', '')]),
  D('data_hidevariable', 'variables', 'stack', ['hide variable', menu('VARIABLE', 'variables', '')]),

  // ---- Lists
  D('data_listcontents', 'lists', 'reporter', [ref('LIST', 'list')]),
  D('data_addtolist', 'lists', 'stack', ['add', txt('ITEM', 'thing'), 'to', menu('LIST', 'lists', '')]),
  D('data_deleteoflist', 'lists', 'stack', ['delete', txt('INDEX', 1), 'of', menu('LIST', 'lists', '')]),
  D('data_deletealloflist', 'lists', 'stack', ['delete all of', menu('LIST', 'lists', '')]),
  D('data_insertatlist', 'lists', 'stack', ['insert', txt('ITEM', 'thing'), 'at', txt('INDEX', 1), 'of', menu('LIST', 'lists', '')]),
  D('data_replaceitemoflist', 'lists', 'stack', ['replace item', txt('INDEX', 1), 'of', menu('LIST', 'lists', ''), 'with', txt('ITEM', 'thing')]),
  D('data_itemoflist', 'lists', 'reporter', ['item', txt('INDEX', 1), 'of', menu('LIST', 'lists', '')]),
  D('data_lengthoflist', 'lists', 'reporter', ['length of', menu('LIST', 'lists', '')]),
  D('data_listcontainsitem', 'lists', 'boolean', [menu('LIST', 'lists', ''), 'contains', txt('ITEM', 'thing'), '?']),
  D('data_showlist', 'lists', 'stack', ['show list', menu('LIST', 'lists', '')]),
  D('data_hidelist', 'lists', 'stack', ['hide list', menu('LIST', 'lists', '')]),
];

export const DEFS = Object.fromEntries(list.map((d) => [d.op, d]));
export const isReporterShape = (shape) => shape === 'reporter' || shape === 'boolean';
export const isCap = (def) => def.shape === 'cap' || def.cap === true;
export const mouthCount = (def) => (def.shape === 'c' ? def.rows.length : 0);

/** Every part that is an input (has `arg`) of a def, in order. */
export function argParts(def) {
  const out = [];
  for (const row of def.rows) for (const p of row) if (typeof p === 'object' && p.arg) out.push(p);
  return out;
}

// ---- menus --------------------------------------------------------------------------------

export const KEYS = ['space', 'up arrow', 'down arrow', 'right arrow', 'left arrow', 'any',
  ...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')];
const STATIC_MENUS = {
  rotationStyles: ['left-right', "don't rotate", 'all around'],
  stopOptions: ['all', 'this script'],
  keys: KEYS,
  mathOps: ['abs', 'floor', 'ceiling', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^'],
};

/**
 * Items of a dropdown: [{ v: value, l: label }]. `ctx` supplies what depends on the project:
 * { sprites: [names other than the current one], costumes: [], backdrops: [], sounds: [],
 *   variables: [{id,name}], lists: [{id,name}], broadcasts: [names] }
 */
export function menuItems(menuId, ctx = {}) {
  const s = (a) => a.map((v) => ({ v, l: v }));
  const named = (a) => (a || []).map((x) => ({ v: x.id, l: x.name }));
  switch (menuId) {
    case 'goTargets': return s(['random position', 'mouse-pointer', ...(ctx.sprites || [])]);
    case 'pointTargets':
    case 'distanceTargets': return s(['mouse-pointer', ...(ctx.sprites || [])]);
    case 'touchTargets': return s(['mouse-pointer', 'edge', ...(ctx.sprites || [])]);
    case 'costumes': return s(ctx.costumes || []);
    case 'backdrops': return s(ctx.backdrops || []);
    case 'sounds': return s(ctx.sounds || []);
    case 'broadcasts': return s(ctx.broadcasts && ctx.broadcasts.length ? ctx.broadcasts : ['message1']);
    case 'variables': return named(ctx.variables);
    case 'lists': return named(ctx.lists);
    default: return s(STATIC_MENUS[menuId] || []);
  }
}

export function menuLabel(menuId, value, ctx = {}) {
  const hit = menuItems(menuId, ctx).find((i) => i.v === value);
  return hit ? hit.l : String(value ?? '');
}
