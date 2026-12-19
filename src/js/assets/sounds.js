// Pounce's default sounds are recipes, synthesised with the Web Audio API when played, so the
// project ships no audio files and every sound is original.
//
// A recipe is { voices: [...], noise: [...] }. Times are in seconds from the start.
//   voice: { type: 'sine'|'square'|'triangle'|'sawtooth', f0, f1?, at, dur, gain, attack? }
//          the frequency glides from f0 to f1 (when given) over `dur`
//   noise: { at, dur, gain, f0, f1? }   band-passed noise whose centre glides f0 -> f1

const note = (type, f, at, dur, gain = 0.3) => ({ type, f0: f, at, dur, gain });
const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5, G6 = 1568;

export const SOUND_RECIPES = {
  pop: { voices: [{ type: 'sine', f0: 720, f1: 160, at: 0, dur: 0.14, gain: 0.55 }], noise: [] },
  chime: {
    voices: [note('triangle', C6, 0, 0.5, 0.28), note('triangle', E6, 0.12, 0.5, 0.26), note('triangle', G6, 0.24, 0.7, 0.24)],
    noise: [],
  },
  boing: {
    voices: [{ type: 'sine', f0: 180, f1: 620, at: 0, dur: 0.18, gain: 0.5 }, { type: 'sine', f0: 620, f1: 240, at: 0.18, dur: 0.32, gain: 0.45 }],
    noise: [],
  },
  whoosh: { voices: [], noise: [{ at: 0, dur: 0.55, gain: 0.5, f0: 400, f1: 3200 }] },
  fanfare: {
    voices: [note('square', C5, 0, 0.14, 0.18), note('square', E5, 0.15, 0.14, 0.18), note('square', G5, 0.3, 0.14, 0.18), note('square', C6, 0.45, 0.5, 0.2)],
    noise: [],
  },
  // a short looping-style jingle: bass + arpeggio + soft hats, about 4 seconds
  cornjam: (() => {
    const voices = [], noise = [];
    const step = 0.25;
    const arp = [C5, E5, G5, A5, G5, E5, D5, E5];
    for (let bar = 0; bar < 2; bar++) {
      for (let i = 0; i < 8; i++) {
        const at = (bar * 8 + i) * step;
        voices.push(note('triangle', arp[i] * (bar ? 1.25 : 1), at, step * 0.9, 0.22));
        if (i % 2 === 0) voices.push({ type: 'sine', f0: bar ? 110 : 98, f1: bar ? 90 : 80, at, dur: step * 1.6, gain: 0.3 });
        noise.push({ at: at + step / 2, dur: 0.05, gain: 0.12, f0: 7000 });
      }
    }
    return { voices, noise };
  })(),
};

export const DEFAULT_SOUNDS = [
  { name: 'Pop', recipe: 'pop' },
  { name: 'Chime', recipe: 'chime' },
  { name: 'Boing', recipe: 'boing' },
  { name: 'Whoosh', recipe: 'whoosh' },
  { name: 'Fanfare', recipe: 'fanfare' },
  { name: 'Corn Jam', recipe: 'cornjam' },
];

/** Length of a recipe in milliseconds. */
export function recipeDuration(recipe) {
  const r = typeof recipe === 'string' ? SOUND_RECIPES[recipe] : recipe;
  if (!r) return 0;
  let end = 0;
  for (const v of [...r.voices, ...r.noise]) end = Math.max(end, v.at + v.dur);
  return Math.round(end * 1000);
}
