// The application: wires the project, the runtime, the workspace, the palette, the stage and
// the panels together.

import { CATEGORIES, DEFS } from '../blocks/defs.js';
import { createScript, walkBlocks, pickUp } from '../blocks/model.js';
import { createProject, createSprite, uniqueName, targetById, addVariable, addList, variablesFor, listsFor, serializeProject, parseProject, ProjectError } from '../project.js';
import { Runtime, FPS } from '../runtime/runtime.js';
import { WebAudioEngine } from '../runtime/audio.js';
import { Workspace } from './workspace.js';
import { Flyout } from './flyout.js';
import { StageView } from './stage.js';
import { AssetsPanel } from './assets-panel.js';

const $ = (id) => document.getElementById(id);
const AUTOSAVE_KEY = 'pounce:autosave';
const MAX_UPLOAD = 8 * 1024 * 1024;

export class App {
  constructor() {
    this.audio = new WebAudioEngine();
    this.history = new Map();
    this.dirty = false;
    this.viewByTarget = new Map();
    this.tab = 'code';

    this.stageWrap = $('stage-wrap');
    const restored = this.loadAutosave();
    this.project = restored || createProject();
    this.makeRuntime();

    this.stage = new StageView(this.stageWrap, this.rt, {
      onSelectSprite: (s) => this.selectTarget(s.id),
      onSpriteMoved: () => this.markDirty(),
    });
    this.buildWorkspace();
    this.buildPanels();
    this.bindChrome();
    this.selectTarget(this.project.selected && targetById(this.project, this.project.selected) ? this.project.selected : this.project.sprites[0]?.id || 'stage');
    if (restored) this.toast('Restored your last session.', true);
    this.last = performance.now();
    this.acc = 0;
    requestAnimationFrame((t) => this.loop(t));
  }

  get target() { return targetById(this.project, this.project.selected) || this.project.stage; }

  // ---- project / runtime ----------------------------------------------------------------------

  makeRuntime() {
    if (this.rt) this.rt.stopAll();
    this.rt = new Runtime(this.project, { audio: this.audio });
    this.rt.on('threads', () => this.onThreads());
  }

  setProject(project) {
    this.project = project;
    this.history.clear();
    this.viewByTarget.clear();
    this.makeRuntime();
    this.stage.setRuntime(this.rt);
    $('project-title').value = project.meta.title;
    this.selectTarget(project.selected && targetById(project, project.selected) ? project.selected : project.sprites[0]?.id || 'stage');
    this.dirty = false;
  }

  onThreads() {
    const ids = new Set(this.rt.threads.filter((t) => !t.stopped).map((t) => t.script.id));
    this.ws.setRunning(ids);
    $('btn-flag').classList.toggle('active', this.rt.running);
  }

  // ---- building the UI --------------------------------------------------------------------------

  menuCtx() {
    const p = this.project, t = this.target;
    return {
      sprites: p.sprites.filter((s) => s !== t).map((s) => s.name),
      costumes: t.costumes.map((c) => c.name),
      backdrops: p.stage.costumes.map((c) => c.name),
      sounds: t.sounds.map((s) => s.name),
      variables: variablesFor(p, t).map((v) => ({ id: v.id, name: v.name })),
      lists: listsFor(p, t).map((l) => ({ id: l.id, name: l.name })),
      broadcasts: this.rt.broadcastNames(),
    };
  }

  buildWorkspace() {
    this.ws = new Workspace($('workspace'), {
      getCtx: () => this.menuCtx(),
      onBeforeChange: () => this.pushUndo(),
      onChange: () => this.markDirty(),
      onRunScript: (script) => { this.audio.unlock(); this.rt.toggleScript(this.target, script); },
      onShowValue: (script, block) => { try { return String(this.rt.evaluate(this.target, block)); } catch { return null; } },
      deleteZone: () => this.paletteRect(),
      setDeleting: (on) => this.flyout.setDeleting(on),
      requestText: (title, def) => this.askText(title, def),
      canUndo: () => this.hist().undo.length > 0,
      canRedo: () => this.hist().redo.length > 0,
      undo: () => this.undo(),
      redo: () => this.redo(),
    });
    this.flyout = new Flyout($('flyout'), {
      getCtx: () => this.menuCtx(),
      getVariables: () => variablesFor(this.project, this.target),
      getLists: () => listsFor(this.project, this.target),
      isStage: () => this.target.isStage,
      monitorVisible: (kind, id) => this.rt.monitorVisible(kind, id),
      toggleMonitor: (kind, id) => { this.rt.setMonitor(kind, id, !this.rt.monitorVisible(kind, id)); this.flyout.rebuild(); this.markDirty(); },
      makeVariable: () => this.makeVariable(),
      makeList: () => this.makeList(),
      beginDrag: (blocks, e, grab) => this.ws.beginExternalDrag(blocks, e, grab),
      onClickBlock: (block) => this.runLoose(block),
      onActiveCategory: (id) => this.highlightCategory(id),
    });
    $('flyout').addEventListener('contextmenu', (e) => this.flyoutContext(e));
  }

  paletteRect() {
    const a = $('categories').getBoundingClientRect(), b = $('flyout').getBoundingClientRect();
    return { left: a.left, top: b.top, right: b.right, bottom: b.bottom };
  }

  buildPanels() {
    this.assets = new AssetsPanel($('panel-costumes'), $('panel-sounds'), {
      getTarget: () => this.target,
      onChange: () => { this.markDirty(); this.stage.invalidate(); this.flyout.rebuild(); this.ws.refresh(); this.syncSelectors(); },
      uploadImage: () => $('file-image').click(),
      uploadAudio: () => $('file-audio').click(),
      playSound: (s) => { this.audio.unlock(); this.audio.play(this.target, s); },
      stopSounds: () => this.audio.stopAll(),
    });
  }

  buildCategories() {
    const nav = $('categories');
    nav.replaceChildren();
    for (const c of CATEGORIES) {
      if (c.id === 'motion' && this.target.isStage) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cat-btn';
      b.dataset.cat = c.id;
      b.style.setProperty('--c', c.color);
      const dot = document.createElement('span');
      dot.className = 'cat-dot';
      const label = document.createElement('span');
      label.textContent = c.name;
      b.append(dot, label);
      b.addEventListener('click', () => this.flyout.scrollToCategory(c.id));
      nav.appendChild(b);
    }
  }

  highlightCategory(id) {
    for (const b of $('categories').children) b.classList.toggle('active', b.dataset.cat === id);
  }

  // ---- selecting targets ---------------------------------------------------------------------------

  selectTarget(id) {
    if (this.ws && this.target) this.viewByTarget.set(this.target.id, this.ws.getView());
    this.project.selected = id;
    const t = this.target;
    this.buildCategories();
    this.ws.setView(this.viewByTarget.get(t.id) || { x: 40, y: 40, scale: 0.75 });
    this.ws.setScripts(t.scripts);
    this.flyout.rebuild();
    this.flyout.scrollTo(0);
    this.assets.refresh();
    this.onThreads();
    this.syncSelectors();
    this.renderSpriteList();
    $('tab-costumes-label').textContent = t.isStage ? 'Backdrops' : 'Costumes';
  }

  syncSelectors() {
    const stageSel = this.target.isStage;
    $('stage-selector').classList.toggle('selected', stageSel);
    const bd = this.project.stage.costumes[this.project.stage.costume];
    $('stage-thumb').src = bd ? bd.data : '';
    for (const id of ['sprite-name', 'sprite-x', 'sprite-y', 'sprite-size', 'sprite-dir', 'sprite-show', 'sprite-hide']) $(id).disabled = stageSel;
    this.sig = '';
    this.syncSpritePane(true);
  }

  renderSpriteList() {
    const list = $('sprite-list');
    list.replaceChildren();
    for (const s of this.project.sprites) {
      const item = document.createElement('div');
      item.className = `sprite-item${s.id === this.project.selected ? ' selected' : ''}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', s.id === this.project.selected ? 'true' : 'false');
      item.tabIndex = 0;
      const img = document.createElement('img');
      img.alt = '';
      img.src = s.costumes[s.costume]?.data || '';
      const name = document.createElement('span');
      name.textContent = s.name;
      item.append(img, name);
      item.addEventListener('click', () => this.selectTarget(s.id));
      item.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.selectTarget(s.id); } });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = '\u00d7';
      del.title = `Delete ${s.name}`;
      del.setAttribute('aria-label', `Delete ${s.name}`);
      del.addEventListener('click', (e) => { e.stopPropagation(); this.deleteSprite(s); });
      item.appendChild(del);
      list.appendChild(item);
    }
  }

  addSprite(sprite) {
    sprite.x = Math.round((Math.random() - 0.5) * 200);
    sprite.y = Math.round((Math.random() - 0.5) * 140);
    this.project.sprites.push(sprite);
    this.markDirty();
    this.selectTarget(sprite.id);
    this.stage.invalidate();
  }

  async deleteSprite(s) {
    if (!(await this.confirmDialog(`Delete the sprite \u201c${s.name}\u201d and its scripts?`, 'Delete'))) return;
    this.rt.stopAll();
    this.project.sprites = this.project.sprites.filter((x) => x !== s);
    this.rt.project = this.project;
    this.history.delete(s.id);
    this.markDirty();
    this.selectTarget(this.project.sprites[0]?.id || 'stage');
    this.stage.invalidate();
  }

  // ---- sprite pane ------------------------------------------------------------------------------------

  syncSpritePane(force = false) {
    const t = this.target;
    if (t.isStage) { $('sprite-name').value = 'Stage'; return; }
    const sig = `${t.id}|${t.name}|${t.x}|${t.y}|${t.size}|${Math.round(t.direction)}|${t.visible}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = String(v); };
    set('sprite-name', t.name);
    set('sprite-x', Math.round(t.x));
    set('sprite-y', Math.round(t.y));
    set('sprite-size', Math.round(t.size));
    set('sprite-dir', Math.round(t.direction));
    $('sprite-show').classList.toggle('active', t.visible);
    $('sprite-hide').classList.toggle('active', !t.visible);
    const img = $('sprite-list').querySelector('.selected img');
    if (img && t.costumes[t.costume] && img.getAttribute('src') !== t.costumes[t.costume].data) img.src = t.costumes[t.costume].data;
  }

  bindSpritePane() {
    const num = (id, apply) => $(id).addEventListener('change', (e) => {
      const v = Number(e.target.value);
      if (!Number.isFinite(v) || this.target.isStage) { this.syncSpritePane(true); return; }
      apply(this.target, v);
      this.markDirty();
      this.stage.invalidate();
      this.syncSpritePane(true);
    });
    num('sprite-x', (t, v) => { t.x = Math.max(-1e4, Math.min(1e4, v)); });
    num('sprite-y', (t, v) => { t.y = Math.max(-1e4, Math.min(1e4, v)); });
    num('sprite-size', (t, v) => { t.size = Math.max(5, Math.min(1000, v)); });
    num('sprite-dir', (t, v) => { t.direction = ((((v + 180) % 360) + 360) % 360) - 180 || 180; });
    $('sprite-name').addEventListener('change', (e) => {
      const t = this.target;
      if (t.isStage) return;
      const wanted = e.target.value.trim().slice(0, 40);
      if (wanted && wanted !== t.name) {
        const others = { sprites: this.project.sprites.filter((s) => s !== t) };
        t.name = uniqueName(others, wanted);
        this.markDirty();
        this.renderSpriteList();
        this.flyout.rebuild();
        this.ws.refresh();
      }
      this.syncSpritePane(true);
    });
    $('sprite-show').addEventListener('click', () => { this.target.visible = true; this.markDirty(); this.stage.invalidate(); this.syncSpritePane(true); });
    $('sprite-hide').addEventListener('click', () => { this.target.visible = false; this.markDirty(); this.stage.invalidate(); this.syncSpritePane(true); });
    $('stage-selector').addEventListener('click', () => this.selectTarget('stage'));
    $('btn-add-sprite').addEventListener('click', () => this.popupMenu($('btn-add-sprite'), [
      { label: 'Kernel (the Pounce mascot)', run: () => this.addSprite(createSprite(uniqueName(this.project, 'Kernel'))) },
      { label: 'Upload an image\u2026', run: () => { this.pendingSprite = true; $('file-image').click(); } },
    ]));
  }

  // ---- variables, lists, dialogs -------------------------------------------------------------------------

  askText(title, def = '', { scope = false } = {}) {
    return new Promise((resolve) => {
      const dlg = $('modal'), input = $('modal-input'), form = $('modal-form');
      $('modal-title').textContent = title;
      input.value = def;
      $('modal-scope').hidden = !scope;
      let result = null;
      const done = () => { dlg.close(); cleanup(); resolve(result); };
      const onSubmit = (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) return; result = scope ? { name: v, global: form.elements.scope.value === 'all' } : v; done(); };
      const onCancel = () => { result = null; done(); };
      const cleanup = () => { form.removeEventListener('submit', onSubmit); $('modal-cancel').removeEventListener('click', onCancel); dlg.removeEventListener('cancel', onCancel); };
      form.addEventListener('submit', onSubmit);
      $('modal-cancel').addEventListener('click', onCancel);
      dlg.addEventListener('cancel', onCancel);
      dlg.showModal();
      input.focus();
      input.select();
    });
  }

  /** window.confirm() does not exist in hosted pages, so ask with the page's own dialog. */
  confirmDialog(message, okLabel = 'OK') {
    return new Promise((resolve) => {
      const dlg = $('confirm');
      $('confirm-text').textContent = message;
      $('confirm-ok').textContent = okLabel;
      let result = false;
      const finish = (v) => { result = v; dlg.close(); cleanup(); resolve(result); };
      const ok = () => finish(true);
      const no = () => finish(false);
      const cleanup = () => { $('confirm-ok').removeEventListener('click', ok); $('confirm-cancel').removeEventListener('click', no); dlg.removeEventListener('cancel', no); };
      $('confirm-ok').addEventListener('click', ok);
      $('confirm-cancel').addEventListener('click', no);
      dlg.addEventListener('cancel', no);
      dlg.showModal();
      $('confirm-cancel').focus();
    });
  }

  /** Last resort when a file cannot be saved: show the project text to copy. */
  showProjectText(text) {
    const dlg = $('copy-dialog'), box = $('copy-text');
    box.value = text;
    $('copy-ok').onclick = async () => {
      box.select();
      try { await navigator.clipboard.writeText(text); this.toast('Copied. Paste it into a text file and save it as .json.', true); } catch { document.execCommand('copy'); }
    };
    $('copy-close').onclick = () => dlg.close();
    dlg.showModal();
    box.focus();
    box.select();
  }

  async makeVariable() {
    const r = await this.askText('New variable', '', { scope: true });
    if (!r) return;
    if (variablesFor(this.project, this.target).some((v) => v.name === r.name)) { this.toast(`A variable named \u201c${r.name}\u201d already exists.`); return; }
    const v = addVariable(this.project, this.target, r.name, r.global || this.target.isStage);
    this.rt.setMonitor('var', v.id, true);
    this.markDirty();
    this.flyout.rebuild();
    this.ws.refresh();
  }

  async makeList() {
    const r = await this.askText('New list', '', { scope: true });
    if (!r) return;
    if (listsFor(this.project, this.target).some((l) => l.name === r.name)) { this.toast(`A list named \u201c${r.name}\u201d already exists.`); return; }
    const l = addList(this.project, this.target, r.name, r.global || this.target.isStage);
    this.rt.setMonitor('list', l.id, true);
    this.markDirty();
    this.flyout.rebuild();
    this.ws.refresh();
  }

  flyoutContext(e) {
    e.preventDefault();
    const sc = e.target.closest('.flyout-script');
    if (!sc) return;
    const entry = this.flyout.scripts.get(sc.dataset.sid);
    const b = entry && entry.script.blocks[0];
    if (!b || (b.op !== 'data_variable' && b.op !== 'data_listcontents')) return;
    const isVar = b.op === 'data_variable';
    const id = isVar ? b.args.VARIABLE : b.args.LIST;
    const owner = this.rt.allTargets().find((t) => (isVar ? t.variables : t.lists)[id]);
    if (!owner) return;
    const item = (isVar ? owner.variables : owner.lists)[id];
    this.contextMenu(e.clientX, e.clientY, [
      { label: `Rename ${isVar ? 'variable' : 'list'}\u2026`, run: async () => {
        const name = await this.askText(`Rename \u201c${item.name}\u201d`, item.name);
        if (name) { item.name = name; this.markDirty(); this.flyout.rebuild(); this.ws.refresh(); }
      } },
      { label: `Delete the \u201c${item.name}\u201d ${isVar ? 'variable' : 'list'}`, run: () => this.deleteVariable(isVar ? 'var' : 'list', id, owner) },
    ]);
  }

  deleteVariable(kind, id, owner) {
    this.pushUndo();
    const refKey = kind === 'var' ? 'VARIABLE' : 'LIST';
    for (const t of this.rt.allTargets()) {
      const loose = [];
      walkBlocks(t.scripts.flatMap((s) => s.blocks), (blk) => {
        if (blk.args[refKey] === id) {
          if (blk.op === 'data_variable' || blk.op === 'data_listcontents') loose.push(blk.id);
          else blk.args[refKey] = '';
        }
      });
      for (const bid of loose) pickUp(t.scripts, bid);
    }
    delete (kind === 'var' ? owner.variables : owner.lists)[id];
    this.project.monitors = this.project.monitors.filter((m) => !(m.kind === kind && m.id === id));
    this.markDirty();
    this.flyout.rebuild();
    this.ws.refresh();
  }

  runLoose(block) {
    this.audio.unlock();
    const shape = DEFS[block.op].shape;
    if (shape === 'reporter' || shape === 'boolean') {
      try { this.toast(String(this.rt.evaluate(this.target, block)), true); } catch { /* ignore */ }
      return;
    }
    this.rt.startScript(this.target, createScript([block], 0, 0));
  }

  // ---- undo --------------------------------------------------------------------------------------------------

  hist() {
    const id = this.target.id;
    if (!this.history.has(id)) this.history.set(id, { undo: [], redo: [] });
    return this.history.get(id);
  }
  pushUndo() {
    const h = this.hist();
    h.undo.push(structuredClone(this.target.scripts));
    if (h.undo.length > 80) h.undo.shift();
    h.redo.length = 0;
  }
  restore(snap) {
    const s = this.target.scripts;
    s.splice(0, s.length, ...snap);
    this.ws.refresh();
    this.markDirty();
  }
  undo() {
    const h = this.hist();
    if (!h.undo.length) return;
    h.redo.push(structuredClone(this.target.scripts));
    this.restore(h.undo.pop());
  }
  redo() {
    const h = this.hist();
    if (!h.redo.length) return;
    h.undo.push(structuredClone(this.target.scripts));
    this.restore(h.redo.pop());
  }

  // ---- file menu / persistence -----------------------------------------------------------------------------------

  markDirty() {
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.autosave(), 800);
  }

  autosave() {
    try {
      this.project.meta.title = $('project-title').value.trim() || 'Untitled';
      localStorage.setItem(AUTOSAVE_KEY, serializeProject(this.project));
    } catch { /* storage full or disabled: the file menu still works */ }
  }

  loadAutosave() {
    try {
      const text = localStorage.getItem(AUTOSAVE_KEY);
      if (!text) return null;
      return parseProject(text);
    } catch {
      try { localStorage.removeItem(AUTOSAVE_KEY); } catch { /* ignore */ }
      return null;
    }
  }

  async newProject() {
    if (this.dirty && !(await this.confirmDialog('Start a new project? Unsaved changes will be lost.', 'Start new'))) return;
    this.setProject(createProject());
    try { localStorage.removeItem(AUTOSAVE_KEY); } catch { /* ignore */ }
  }

  async saveFile() {
    this.project.meta.title = $('project-title').value.trim() || 'Untitled';
    const text = serializeProject(this.project);
    const safe = this.project.meta.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'project';
    if (window.claude && typeof window.claude.use === 'function') {
      // hosted inside a page that does not allow direct downloads
      const dl = await window.claude.use('downloads').catch(() => null);
      if (!dl) { this.showProjectText(text); return; }
      try {
        await dl.save({ filename: `${safe}.json`, data: text });
        this.dirty = false;
        this.toast('Saved. Pounce opens this .json file like any .pounce file.', true);
      } catch (e) {
        if (e && e.code === 'declined') return;
        this.toast(`Could not save the file: ${(e && e.message) || 'unknown error'}`);
      }
      return;
    }
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${safe}.pounce`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.dirty = false;
    this.toast('Project saved to your computer.', true);
  }

  async openFile(file) {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) { this.toast('That file is too large to open.'); return; }
    try {
      const project = parseProject(await file.text());
      if (!project.meta.title || project.meta.title === 'Untitled') project.meta.title = file.name.replace(/\.[^.]+$/, '');
      this.setProject(project);
      this.markDirty();
      this.toast(`Opened \u201c${project.meta.title}\u201d.`, true);
    } catch (e) {
      this.toast(e instanceof ProjectError ? e.message : `Could not open that file: ${e.message}`);
    }
  }

  // ---- uploads --------------------------------------------------------------------------------------------------------

  readDataUrl(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('could not read the file'));
      r.readAsDataURL(file);
    });
  }

  async importImage(file) {
    if (!file) return;
    if (file.size > MAX_UPLOAD) { this.toast('That image is larger than 8 MB.'); return; }
    try {
      let data = await this.readDataUrl(file);
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('that is not a picture the browser can read')); i.src = data; });
      let w = img.naturalWidth || 96, h = img.naturalHeight || 96;
      const type = file.type;
      if (type !== 'image/svg+xml' && (w > 1024 || h > 1024)) {
        const k = 1024 / Math.max(w, h);
        const c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        data = c.toDataURL(type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9);
        w = c.width; h = c.height;
      }
      const base = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'costume';
      const costume = { name: base, data, width: w, height: h, cx: w / 2, cy: h / 2 };
      if (this.pendingSprite) {
        this.pendingSprite = false;
        const s = createSprite(uniqueName(this.project, base), { costumes: [costume], sounds: [] });
        this.addSprite(s);
      } else {
        const t = this.target;
        let name = costume.name, n = 2;
        while (t.costumes.some((c) => c.name === name)) name = `${costume.name}${n++}`;
        costume.name = name;
        t.costumes.push(costume);
        t.costume = t.costumes.length - 1;
        this.markDirty();
        this.assets.refresh();
        this.flyout.rebuild();
        this.stage.invalidate();
        this.renderSpriteList();
      }
    } catch (e) {
      this.pendingSprite = false;
      this.toast(`Could not add that image: ${e.message}`);
    }
  }

  async importAudio(file) {
    if (!file) return;
    if (file.size > MAX_UPLOAD) { this.toast('That sound is larger than 8 MB.'); return; }
    try {
      const data = await this.readDataUrl(file);
      if (!/^data:audio\/(wav|x-wav|mpeg|mp3|ogg|webm|mp4|aac|flac)[;,]/.test(data)) throw new Error('that does not look like an audio file');
      const ctx = this.audio.context();
      let duration = 0;
      if (ctx) {
        const buf = await ctx.decodeAudioData(await file.arrayBuffer());
        duration = buf.duration;
      }
      const t = this.target;
      let name = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'sound', n = 2;
      const base = name;
      while (t.sounds.some((s) => s.name === name)) name = `${base}${n++}`;
      t.sounds.push({ name, kind: 'audio', data, duration });
      this.assets.selectedSound = t.sounds.length - 1;
      this.markDirty();
      this.assets.refresh();
      this.flyout.rebuild();
    } catch (e) {
      this.toast(`Could not add that sound: ${e.message}`);
    }
  }

  // ---- popups, toasts ---------------------------------------------------------------------------------------------------------

  contextMenu(x, y, items) {
    this.closeMenus();
    const pop = document.createElement('div');
    pop.className = 'menu-popup';
    for (const it of items) {
      if (it.sep) { pop.appendChild(document.createElement('hr')); continue; }
      const b = document.createElement('button');
      b.type = 'button';
      b.disabled = !!it.disabled;
      const l = document.createElement('span');
      l.textContent = it.label;
      b.appendChild(l);
      if (it.key) { const k = document.createElement('kbd'); k.textContent = it.key; b.appendChild(k); }
      b.addEventListener('click', () => { this.closeMenus(); it.run(); });
      pop.appendChild(b);
    }
    document.body.appendChild(pop);
    pop.style.left = `${Math.min(x, window.innerWidth - pop.offsetWidth - 6)}px`;
    pop.style.top = `${Math.min(y, window.innerHeight - pop.offsetHeight - 6)}px`;
    this.openMenuEl = pop;
  }
  popupMenu(anchor, items) {
    const r = anchor.getBoundingClientRect();
    this.contextMenu(r.left, r.bottom + 4, items);
    anchor.setAttribute('aria-expanded', 'true');
    this.menuAnchor = anchor;
  }
  closeMenus() {
    if (this.openMenuEl) { this.openMenuEl.remove(); this.openMenuEl = null; }
    if (this.menuAnchor) { this.menuAnchor.removeAttribute('aria-expanded'); this.menuAnchor = null; }
  }

  toast(msg, ok = false) {
    const t = $('toast');
    t.textContent = msg;
    t.className = `toast${ok ? ' ok' : ''}`;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.hidden = true; }, ok ? 2200 : 6000);
  }

  // ---- events --------------------------------------------------------------------------------------------------------------------

  setTab(name) {
    this.tab = name;
    for (const [id, tab] of [['code', 'tab-code'], ['costumes', 'tab-costumes'], ['sounds', 'tab-sounds']]) {
      $(tab).classList.toggle('active', id === name);
      $(tab).setAttribute('aria-selected', id === name ? 'true' : 'false');
      $(`panel-${id}`).hidden = id !== name;
    }
    if (name !== 'code') this.assets.refresh();
  }

  bindChrome() {
    this.bindSpritePane();
    $('tab-code').addEventListener('click', () => this.setTab('code'));
    $('tab-costumes').addEventListener('click', () => this.setTab('costumes'));
    $('tab-sounds').addEventListener('click', () => this.setTab('sounds'));
    $('btn-flag').addEventListener('click', () => { this.audio.unlock(); this.rt.greenFlag(); });
    $('btn-stop').addEventListener('click', () => { this.rt.stopAll(); this.stage.invalidate(); });
    const setSize = (small) => {
      this.stageWrap.classList.toggle('small', small);
      $('btn-small-stage').classList.toggle('active', small);
      $('btn-normal-stage').classList.toggle('active', !small);
    };
    $('btn-small-stage').addEventListener('click', () => setSize(true));
    $('btn-normal-stage').addEventListener('click', () => setSize(false));
    $('btn-fullscreen').addEventListener('click', () => this.stage.fullscreen());
    $('project-title').addEventListener('change', () => { this.project.meta.title = $('project-title').value.trim() || 'Untitled'; this.markDirty(); });
    $('project-title').value = this.project.meta.title;

    $('btn-file').addEventListener('click', () => this.popupMenu($('btn-file'), [
      { label: 'New project', run: () => this.newProject() },
      { label: 'Open from your computer\u2026', key: 'Ctrl+O', run: () => $('file-open').click() },
      { label: 'Save to your computer', key: 'Ctrl+S', run: () => this.saveFile() },
    ]));
    $('btn-edit').addEventListener('click', () => this.popupMenu($('btn-edit'), [
      { label: 'Undo', key: 'Ctrl+Z', disabled: !this.hist().undo.length, run: () => this.undo() },
      { label: 'Redo', key: 'Ctrl+Shift+Z', disabled: !this.hist().redo.length, run: () => this.redo() },
      { sep: true },
      { label: 'Clean up blocks', run: () => { this.pushUndo(); this.ws.cleanUp(); this.ws.refresh(); this.markDirty(); } },
    ]));
    $('file-open').addEventListener('change', (e) => { this.openFile(e.target.files[0]); e.target.value = ''; });
    $('file-image').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) this.importImage(f); else this.pendingSprite = false; });
    $('file-audio').addEventListener('change', (e) => { this.importAudio(e.target.files[0]); e.target.value = ''; });

    document.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.openMenuEl && !this.openMenuEl.contains(e.target) && !e.target.closest('.menu-btn, .add-sprite')) this.closeMenus();
    }, true);
    document.addEventListener('keydown', (e) => this.onKey(e, true));
    document.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.rt.keys.clear());
    window.addEventListener('beforeunload', () => { if (this.dirty) this.autosave(); });
  }

  onKey(e, down) {
    const tag = e.target.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
    if (down && (e.ctrlKey || e.metaKey)) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); this.saveFile(); return; }
      if (k === 'o') { e.preventDefault(); $('file-open').click(); return; }
      if (k === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return; }
      if (k === 'y' && !typing) { e.preventDefault(); this.redo(); return; }
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key) && (e.target === document.body || e.target === this.stage.canvas)) e.preventDefault();
    if (down) { if (!e.repeat) this.rt.keyDown(e.key); } else this.rt.keyUp(e.key);
  }

  // ---- the frame loop ---------------------------------------------------------------------------------------------------------------

  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    this.acc += now - this.last;
    this.last = now;
    const frame = 1000 / FPS;
    if (this.acc >= frame) {
      this.acc = Math.min(this.acc - frame, frame);
      if (this.rt.threads.length) {
        if (this.rt.step()) this.stage.invalidate();
        this.stage.invalidate();
      }
    }
    if (this.stage.dirty) this.stage.draw();
    else this.stage.updateMonitors();
    this.syncSpritePane();
  }
}

