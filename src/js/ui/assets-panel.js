// The Costumes and Sounds tabs: pick, rename, delete, upload.

import { DEFAULT_SOUNDS } from '../assets/sounds.js';

const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined) n.append(kid);
  return n;
};

export class AssetsPanel {
  /**
   * hooks: { getTarget(), onChange(), uploadImage(), uploadAudio(), playSound(sound), stopSounds(), confirm(msg) }
   */
  constructor(costumesHost, soundsHost, hooks) {
    this.costumesHost = costumesHost;
    this.soundsHost = soundsHost;
    this.hooks = hooks;
    this.selectedSound = 0;
  }

  refresh() {
    this.renderCostumes();
    this.renderSounds();
  }

  renderCostumes() {
    const t = this.hooks.getTarget();
    const word = t.isStage ? 'Backdrop' : 'Costume';
    const list = h('div', { class: 'asset-list' });
    t.costumes.forEach((c, i) => {
      list.append(h('div', {
        class: `asset-item${i === t.costume ? ' selected' : ''}`, role: 'option', tabindex: 0, 'aria-selected': i === t.costume ? 'true' : 'false',
        onclick: () => { t.costume = i; this.hooks.onChange(); this.renderCostumes(); },
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.costume = i; this.hooks.onChange(); this.renderCostumes(); } },
      }, h('span', { class: 'num' }, String(i + 1)), h('img', { src: c.data, alt: '' }), h('div', {}, c.name),
      t.costumes.length > 1 ? h('button', { class: 'del', title: `Delete ${word.toLowerCase()}`, 'aria-label': `Delete ${c.name}`, onclick: (e) => { e.stopPropagation(); this.removeCostume(t, i); } }, '\u00d7') : null));
    });
    const cur = t.costumes[t.costume];
    const detail = h('div', { class: 'asset-detail' },
      h('div', { class: 'asset-add' }, h('button', { class: 'btn primary', type: 'button', onclick: () => this.hooks.uploadImage() }, `Upload ${word.toLowerCase()}\u2026`)),
      cur ? h('label', {}, 'Name',
        h('input', { type: 'text', maxlength: 60, value: cur.name, spellcheck: 'false', onchange: (e) => { cur.name = e.target.value.trim() || cur.name; this.hooks.onChange(); this.renderCostumes(); } })) : null,
      cur ? h('img', { class: 'asset-preview', src: cur.data, alt: cur.name }) : h('div', { class: 'empty-note' }, 'No costumes yet.'),
      cur ? h('div', { class: 'empty-note' }, `${Math.round(cur.width)} \u00d7 ${Math.round(cur.height)}`) : null);
    this.costumesHost.replaceChildren(h('div', { class: 'assets' }, list, detail));
  }

  removeCostume(t, i) {
    t.costumes.splice(i, 1);
    t.costume = Math.min(t.costume, t.costumes.length - 1);
    this.hooks.onChange();
    this.renderCostumes();
  }

  renderSounds() {
    const t = this.hooks.getTarget();
    this.selectedSound = Math.max(0, Math.min(this.selectedSound, t.sounds.length - 1));
    const list = h('div', { class: 'asset-list' });
    t.sounds.forEach((s, i) => {
      list.append(h('div', {
        class: `asset-item${i === this.selectedSound ? ' selected' : ''}`, role: 'option', tabindex: 0,
        onclick: () => { this.selectedSound = i; this.renderSounds(); },
      }, h('span', { class: 'num' }, String(i + 1)), h('div', { class: 'sound-icon' }, '\u266a'), h('div', {}, s.name),
      h('button', { class: 'del', title: 'Delete sound', 'aria-label': `Delete ${s.name}`, onclick: (e) => { e.stopPropagation(); t.sounds.splice(i, 1); this.hooks.onChange(); this.renderSounds(); } }, '\u00d7')));
    });
    const cur = t.sounds[this.selectedSound];
    const builtIn = h('select', { 'aria-label': 'Add a built-in sound', onchange: (e) => {
      const d = DEFAULT_SOUNDS.find((x) => x.recipe === e.target.value);
      if (d) {
        let name = d.name, n = 2;
        while (t.sounds.some((s) => s.name === name)) name = `${d.name}${n++}`;
        t.sounds.push({ name, kind: 'synth', recipe: d.recipe });
        this.selectedSound = t.sounds.length - 1;
        this.hooks.onChange();
        this.renderSounds();
      }
    } }, h('option', { value: '' }, 'Add a built-in sound\u2026'), DEFAULT_SOUNDS.map((d) => h('option', { value: d.recipe }, d.name)));
    const detail = h('div', { class: 'asset-detail' },
      h('div', { class: 'asset-add' }, h('button', { class: 'btn primary', type: 'button', onclick: () => this.hooks.uploadAudio() }, 'Upload sound\u2026'), builtIn),
      cur ? h('label', {}, 'Name', h('input', { type: 'text', maxlength: 60, value: cur.name, spellcheck: 'false', onchange: (e) => { cur.name = e.target.value.trim() || cur.name; this.hooks.onChange(); this.renderSounds(); } })) : null,
      cur ? h('div', { class: 'asset-add' },
        h('button', { class: 'btn', type: 'button', onclick: () => this.hooks.playSound(cur) }, '\u25b6 Play'),
        h('button', { class: 'btn', type: 'button', onclick: () => this.hooks.stopSounds() }, '\u25a0 Stop')) : h('div', { class: 'empty-note' }, 'No sounds yet.'),
      cur ? h('div', { class: 'empty-note' }, cur.kind === 'synth' ? 'Built-in synthesized sound' : `Imported audio, ${cur.duration ? `${cur.duration.toFixed(1)} s` : 'length unknown'}`) : null);
    this.soundsHost.replaceChildren(h('div', { class: 'assets' }, list, detail));
  }
}
