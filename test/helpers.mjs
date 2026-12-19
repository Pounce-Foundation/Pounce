import { createProject, createSprite, addVariable, addList } from '../src/js/project.js';
import { createBlock, createScript } from '../src/js/blocks/model.js';
import { Runtime } from '../src/js/runtime/runtime.js';

export const B = createBlock;
export const stack = (...blocks) => blocks;

export function setup(opts = {}) {
  const project = createProject();
  const clock = { t: 0 };
  const sounds = [];
  const audio = {
    plays: sounds,
    stopped: 0,
    play(target, sound) { sounds.push({ target: target.name, sound: sound.name }); return { durationMs: opts.soundMs ?? 500, stop() {} }; },
    stopAll() { this.stopped++; },
  };
  const rt = new Runtime(project, { now: () => clock.t, audio, random: opts.random || (() => 0.5), maxRounds: 4 });
  const sprite = project.sprites[0];
  const stage = project.stage;
  return { project, rt, clock, audio, sprite, stage };
}

/** Add a script to a target; returns the script. */
export function addScript(target, blocks, x = 0, y = 0) {
  const s = createScript(blocks, x, y);
  target.scripts.push(s);
  return s;
}

/** Run frames until no thread is left (or 200 frames), advancing the clock 33 ms each. */
export function runAll(rt, clock, frames = 200) {
  let n = 0;
  while (rt.threads.length && n++ < frames) {
    rt.step();
    clock.t += 33;
  }
  return n;
}

export { createProject, createSprite, addVariable, addList, createScript, Runtime };
