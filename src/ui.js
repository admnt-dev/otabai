// HUD and the live tuning drawer. The drawer is generated from SCHEMA and writes straight into TUNING.
import { TUNING as T, SCHEMA, GROUPS, DEFAULTS, PRESETS, V12_BIKE, VISUAL_PRESETS, VISUAL_TOGGLES, VISUAL_KEYS, MAPS, TIMES, STOPS, applyTuning } from './tuning.js';
import { RIGS } from './camera.js';
import { SETS, slotFor, decodeClip, store } from './engine-clips.js';
import { bikeStore } from './bike-model.js';
import { surfaceOf } from './surface-files.js';

const HANDS = ['armOffsetX', 'armOffsetY', 'armOffsetZ', 'armPitch', 'armSpread'];
const CELL = ['phoneOffsetX', 'phoneOffsetY', 'phoneOffsetZ', 'phonePitch', 'phoneYaw'];
const FIT = ['modelScale', 'modelOffsetX', 'modelOffsetY', 'modelOffsetZ', 'modelYaw'];
/** models/h2.glb next to the page. Opened by double-click, a page may not fetch files, so there it comes in as a script instead. */
async function beside(name, slot) {
  if (location.protocol !== 'file:') { const r = await fetch(`./models/${name}.glb`); if (!r.ok) throw new Error(`server said ${r.status}`); return r.arrayBuffer(); }
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = `./models/${name}.glb.js`; s.onload = ok; s.onerror = () => no(new Error(`no models/${name}.glb.js beside this page`)); document.head.append(s); });
  const t = window[slot]; delete window[slot]; if (!t) throw new Error(`models/${name}.glb.js is empty`); return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer;
}

/** What can be swapped on the road: file, script slot, what the drawer calls it, what stands in without it. */
const PACKS = { cars: ['cars', 'OTABAI_CARS', 'traffic cars', 'drawn cars'], pines: ['pines', 'OTABAI_PINES', 'pine trees', 'drawn pines'], ground: ['interstate', 'OTABAI_GROUND', 'road & grass surfaces', 'drawn surfaces'] };

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
// Earlier versions kept their settings under these names. v1.3 starts fresh and never writes to them, so they can be brought back.
const STORE = 'otabai.tuning.v3', STORE_OLD = ['otabai.tuning.v2', 'otabai.tuning.v1'];
const DEG = 180 / Math.PI;

export class Hud {
  constructor() {
    this.e = Object.fromEntries(['speed', 'gear', 'mode', 'rpm', 'strip', 'needle', 'lean', 'wob', 'wobbar', 'woblabel', 'whl', 'whlbar', 'whlmark', 'whldeg', 'legend', 'crash', 'crashkind', 'crashspeed', 'note', 'dash', 'score', 'pb', 'best', 'factors', 'fprox', 'ffast', 'fcombo', 'mult', 'points', 'tag', 'left', 'crashrun', 'hunt', 'huntword', 'huntx', 'huntleft'].map((k) => [k, $('#' + k)]));
    this.last = {}; this.legendTimer = setTimeout(() => this.legend(false), 5000);
  }
  /** The run in the corner. Points roll up to their new value; the factors stay readable while they fade. */
  combo(c) {
    const e = this.e, n = (v) => v.toLocaleString('en-US'); this.put('score', T.trafficDensity > 0, (v) => e.score.classList.toggle('on', v)); this.put('factors', c.combo > 0, (v) => e.factors.classList.toggle('on', v));
    if (c.combo) { this.put('fprox', c.prox.toFixed(1), (v) => { e.fprox.textContent = v; }); this.put('ffast', c.fast.toFixed(1), (v) => { e.ffast.textContent = v; }); this.put('fcombo', c.combo, (v) => { e.fcombo.textContent = v; }); this.put('mult', Math.max(1, Math.round(c.total)), (v) => { e.mult.textContent = v + 'X'; }); }
    this.roll = c.score < (this.roll || 0) ? c.score : c.score - (this.roll || 0) < 3 ? c.score : this.roll + (c.score - this.roll) * 0.16; this.put('points', Math.round(this.roll), (v) => { e.points.textContent = n(v); }); this.put('left', Math.round((c.combo ? c.left : 0) * 200), (v) => { e.left.style.transform = `scaleX(${v / 200})`; });
    this.put('best', Math.max(c.best, Math.round(this.roll)), (v) => { e.best.textContent = n(v); }); this.put('pb', c.best > 0 && c.score > c.best, (v) => e.pb.classList.toggle('new', v));
  }
  /** The police, on a line of their own under the points. */
  police(p) {
    const e = this.e, s = p.state === 'idle' ? '' : p.state; this.put('hunt', s, (v) => { e.hunt.className = 'p ' + (v ? 'on ' + v : e.hunt.className.replace(/p|on/g, '').trim()); if (v) e.huntword.textContent = v.toUpperCase(); }); if (!s) return;
    this.put('huntx', s === 'escaped' ? `+${p.bonus.toLocaleString('en-US')}` : `${T.copBonus}X`, (v) => { e.huntx.textContent = v; }); this.put('huntleft', s === 'escaping' ? Math.round(p.left * 100) : s === 'pursuit' ? 100 : 0, (v) => { e.huntleft.style.transform = `scaleX(${v / 100})`; });
  }
  close(e) { const t = this.e.tag, p = this.e.score; t.textContent = [e.split && 'split', e.wheelie && 'wheelie', e.tuck && 'tucked'].filter(Boolean).join(' ') || 'close'; p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit'); }
  /** How a run went, for the crash panel. */
  run(r) { const n = (v) => v.toLocaleString('en-US'); this.e.crashrun.textContent = ''; for (const [k, v] of [['score', n(r.score)], ['best', n(r.best) + (r.record ? ' new' : '')], ['combo', '×' + r.longest], ['top', r.top + ' km/h']]) { const s = el('span'); s.append(el('small', '', k), el('b', '', v)); this.e.crashrun.append(s); } }
  put(k, v, fn) { if (this.last[k] !== v) { this.last[k] = v; fn(v); } }
  legend(show = !this.e.legend.classList.contains('on')) { clearTimeout(this.legendTimer); this.e.legend.classList.toggle('on', show); }
  note(t) { this.e.note.textContent = t; this.e.note.classList.add('on'); clearTimeout(this.noteT); this.noteT = setTimeout(() => this.e.note.classList.remove('on'), 1100); }
  /** onDash: the bike's own instruments are in view, so the flat readout steps aside. */
  update(st, flash, onDash) {
    const e = this.e; this.put('hide', !!onDash, (v) => { e.dash.hidden = v; });
    this.put('speed', Math.round(st.v * 3.6), (v) => { e.speed.textContent = v; });
    this.put('gear', st.gear, (v) => { e.gear.textContent = v; });
    this.put('mode', T.autoShift, (v) => { e.mode.textContent = v ? 'auto' : 'manual'; });
    this.put('rpm', Math.round(Math.min(1, st.rpm / T.redline) * 200) / 200, (v) => { e.rpm.style.transform = `scaleX(${v})`; });
    this.put('flash', flash, (v) => { e.dash.classList.toggle('flash', v); });
    const l = Math.round(st.lean * DEG);
    this.put('lean', l, (v) => { e.lean.textContent = Math.abs(v) + '°'; e.needle.setAttribute('transform', `rotate(${v} 30 30)`); });
    const w = st.crashed ? 0 : Math.round(Math.min(1, st.wobble / T.wobbleCrash) * 50) / 50;
    // Before it breaks loose the same bar shows strain building toward the trigger, dimmer.
    const pre = !st.wobbling && !st.crashed ? Math.round(Math.min(1, st.strain / T.wobbleTriggerThreshold) * 50) / 50 : 0;
    this.put('wob', st.wobbling ? w : -pre, (v) => {
      const a = Math.abs(v), live = v > 0;
      e.wob.classList.toggle('on', a > 0.15); e.wob.classList.toggle('hot', live && v > 0.65); e.wob.classList.toggle('pre', !live);
      e.wobbar.style.transform = `scaleX(${a})`;
    });
    this.put('woblabel', st.wobbling, (v) => { e.woblabel.textContent = v ? 'wobble' : 'unsettled'; });
    // Wheelie: angle against the balance mark.
    const p = st.crashed ? 0 : Math.round(st.pitch * DEG);
    this.put('whl', p > 4 ? p : 0, (v) => { e.whl.classList.toggle('on', v > 0); if (v) { e.whldeg.textContent = v + '°'; e.whlbar.style.transform = `scaleX(${Math.min(1, v / T.wheelieLoopAngle)})`; } });
    this.put('whlmark', `${T.wheelieBalanceAngle}/${T.wheelieZone}/${T.wheelieLoopAngle}`, () => { const m = e.whlmark.style, k = 100 / T.wheelieLoopAngle; m.left = Math.min(98, (T.wheelieBalanceAngle - 2) * k) + '%'; m.width = Math.max(1, T.wheelieZone * k * 0.6) + 'px'; });
    this.put('down', !!st.crashed, (v) => { document.body.classList.toggle('down', v); });
    this.put('crash', (st.told && st.crashed) || '', (v) => { e.crash.classList.toggle('on', !!v); if (v) { e.crashkind.textContent = { loopout: 'LOOP OUT', lowside: 'LOWSIDE', highside: 'HIGHSIDE', barrier: 'BARRIER', endo: 'OVER THE BARS', traffic: 'TRAFFIC', boxed: 'BOXED IN' }[v]; e.crashspeed.textContent = Math.round(st.hitAt * 3.6) + ' km/h'; } });
  }
}

export class Drawer {
  constructor({ onChange, note, setClips, clearClips, setBike, setArms, setPhone, armsSettled, setSurface, setPack }) {
    this.setPack = setPack;
    this.setPhone = setPhone;
    this.setArms = setArms; this.armsSettled = armsSettled; this.setSurface = setSurface;
    this.setBike = setBike;
    this.setClips = setClips; this.clearClips = clearClips; this.clipNames = {}; this.clipSet = 'h2r';
    this.root = $('#drawer'); this.rows = new Map(); this.onChange = onChange; this.note = note;
    addEventListener('pagehide', () => { if (this.dirty) this.store(); });
    this.restore(); this.build(); this.sync(); this.recall(); this.recallBike(); this.recallArms().finally(() => this.armsSettled?.()); this.recallPhone(); for (const k of Object.keys(PACKS)) this.recallPack(k);
  }
  get open() { return this.root.classList.contains('open'); }
  toggle(on = !this.open) { this.root.classList.toggle('open', on); this.root.inert = !on; if (!on) document.activeElement?.blur(); }

  // Slider positions survive a page refresh; "reset defaults" wipes them.
  restore() {
    try {
      const was = JSON.parse(localStorage.getItem(STORE) || '{}'); if (!('modelScale' in was)) delete was.riderHands;      // saved before v2.1, when gloves were on by default
      applyTuning(was);
      for (const k of STORE_OLD) if (!this.older) this.older = JSON.parse(localStorage.getItem(k) || 'null');
    } catch { /* storage blocked or junk: defaults */ }
  }
  save() { this.dirty = true; clearTimeout(this.saveT); this.saveT = setTimeout(() => this.store(), 200); }
  store() { this.dirty = false; try { localStorage.setItem(STORE, JSON.stringify(T)); } catch { /* fine */ } }
  changed(key) { this.save(); this.onChange?.(key); this.markPreset(); }

  build() {
    const body = $('#groups');
    // feels
    const pre = $('#presets'); this.pre = {};
    for (const name of Object.keys(PRESETS)) { const b = el('button', '', name); b.onclick = () => { applyTuning({ ...DEFAULTS, ...PRESETS[name], autoShift: T.autoShift, engineFallback: T.engineFallback, map: T.map, cops: T.cops, timeOfDay: T.timeOfDay, ...Object.fromEntries(SCHEMA.filter((s) => s[1] === 'traffic & close calls').map(([k]) => [k, T[k]])), ...Object.fromEntries(VISUAL_KEYS.map((k) => [k, T[k]])) }); this.sync(); this.changed(); this.note(name); }; pre.append(b); this.pre[name] = b; }
    this.buildClips();
    for (const g of GROUPS) {
      const d = el('details'); d.open = true; d.append(el('summary', '', g)); $('#credit').before(d);
      const main = el('div'), more = el('details', 'more'); more.append(el('summary', '', 'more')); let extra = 0;
      if (g === 'visuals') this.buildVisuals(main);
      if (g === 'traffic & close calls') { d.id = 'traffic'; $('#clips').before(d); const r = el('div', 'row seg'); r.append(el('span', '', 'map')); const w = el('div', 'pair'); this.maps = Object.entries(MAPS).map(([k, m]) => { const b = el('button', '', m.name.split(' ').find((w) => /tokyo|dallas|autobahn/.test(w))); b.dataset.map = k; b.onclick = () => { T.map = k; this.sync(); this.changed('map'); }; w.append(b); return [k, b]; }); r.append(w); main.append(r); const q = el('div', 'row seg'); q.id = 'timeofday'; q.append(el('span', '', 'interstate light')); const x = el('div', 'pair'); this.times = Object.entries(TIMES).map(([k, name]) => { const b = el('button', '', name); b.dataset.time = k; b.onclick = () => { T.timeOfDay = k; this.sync(); this.changed('timeOfDay'); }; x.append(b); return [k, b]; }); q.append(x); main.append(q); this.timeRow = q; const p = el('div', 'row seg'); p.append(el('span', '', 'cops')); const y = el('div', 'pair'); this.copRow = [['on', true], ['off', false]].map(([n, v]) => { const b = el('button', '', n); b.onclick = () => { T.cops = v; this.sync(); this.changed('cops'); }; y.append(b); return [v, b]; }); p.append(y); main.append(p); }
      if (g === 'engine & aero') { const r = el('div', 'row seg'); r.append(el('span', '', 'shift mode')); const w = el('div', 'pair'); this.auto = ['auto', 'manual'].map((t, i) => { const b = el('button', '', t); b.onclick = () => { T.autoShift = i === 0; this.sync(); this.changed('autoShift'); }; w.append(b); return b; }); r.append(w); main.append(r); }
      for (const s of SCHEMA) if (s[1] === g) {
        const [key, , label, , min, max, step, x] = s;
        if (key === 'defaultRig') { const r = el('div', 'row seg'); r.append(el('span', '', label)); const w = el('div', 'pair'); this.rig = RIGS.map((c, i) => { const b = el('button', '', c.name); b.onclick = () => { T.defaultRig = i; this.sync(); this.changed(key); }; w.append(b); return b; }); r.append(w); main.append(r); continue; }
        const r = el('label', 'row'), n = el('output'), i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.dataset.key = key; i.setAttribute('aria-label', label);
        i.oninput = () => { T[key] = +i.value; this.show(key); this.changed(key); };
        i.onpointerup = i.onchange = () => i.blur();                       // hand the arrow keys back to the bike
        r.ondblclick = (e) => { e.preventDefault(); T[key] = DEFAULTS[key]; this.show(key); this.changed(key); };
        r.append(el('span', '', label), n, i); (FIT.includes(key) ? this.fitBox : HANDS.includes(key) ? this.handBox : CELL.includes(key) ? this.cellBox : x ? more : main).append(r); if (x) extra++;
        this.rows.set(key, { i, n, r, step });
      }
      d.append(main); if (extra) d.append(more); if (g === 'visuals') { d.id = 'visuals'; $('#clips').after(d); } if (g === 'traffic & close calls') $('#clips').before(d);
    }
    const box = $('#json'), area = $('#area');
    $('#copy').onclick = async () => {
      const text = JSON.stringify(T, null, 2); let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch { /* fall through */ }
      if (!ok) { const live = document.activeElement; box.hidden = false; area.value = text; area.select(); ok = document.execCommand('copy'); if (ok) { box.hidden = true; live?.blur(); } }
      this.note(ok ? 'json copied' : 'select and copy the text');
    };
    // Downloads are blocked when the page is embedded, so the button only shows where it works.
    const save = $('#save'); save.hidden = window.self !== window.top;
    save.onclick = () => {
      const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(T, null, 2)], { type: 'application/json' })); a.download = 'tuning_preset.json';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); this.note('tuning_preset.json saved');
    };
    $('#paste').onclick = async () => {
      box.hidden = !box.hidden; if (box.hidden) return; area.value = ''; area.focus();
      try { const t = await navigator.clipboard.readText(); if (t.trim().startsWith('{') && !area.value) area.value = t; } catch { /* paste by hand */ }
    };
    $('#apply').onclick = () => {
      let n = -1; try { n = applyTuning(JSON.parse(area.value)); } catch { /* reported below */ }
      if (n < 0) return this.note('that is not valid json'); if (!n) return this.note('no known settings in that json');
      box.hidden = true; document.activeElement?.blur(); this.sync(); this.changed(); this.note(`${n} settings applied`);
    };
    const old = $('#older'); old.hidden = !this.older;
    old.onclick = () => { applyTuning({ ...DEFAULTS, ...V12_BIKE }); applyTuning(this.older); this.sync(); this.changed(); this.note('settings from before v1.3'); };
    $('#reset').onclick = () => { applyTuning({ ...DEFAULTS, map: T.map, timeOfDay: T.timeOfDay }); this.sync(); this.changed(); this.note('defaults'); };
    this.root.addEventListener('click', (e) => { if (e.target.closest('button,summary')) e.target.closest('button,summary').blur(); });
  }
  // --- visuals: the look, the bike model, and what is switched on
  buildVisuals(main) {
    const r = el('div', 'looks'); this.looks = Object.keys(VISUAL_PRESETS).map((name) => { const b = el('button', '', name.toLowerCase()); b.onclick = () => { applyTuning({ ...VISUAL_PRESETS[name], visualPreset: name }); this.sync(); this.changed('visualPreset'); }; b.dataset.look = name; r.append(b); return b; });
    const pick = $('#bikefile'), load = el('button', 'wide', 'load bike model (.glb)'), drop = el('button', '', 'remove'), box = el('div'); this.bikeRow = { box, n: el('span', 'name'), info: el('small'), err: el('small', 'err'), drop }; box.id = 'bikestate'; box.setAttribute('role', 'status'); box.append(this.bikeRow.n, this.bikeRow.info, this.bikeRow.err); load.id = 'bikeload'; drop.id = 'bikeclear';
    load.onclick = () => pick.click(); pick.onchange = async () => { const f = pick.files[0]; pick.value = ''; if (f) await this.loadBike(f, 'picked'); };
    drop.onclick = async () => { this.bikeId = (this.bikeId || 0) + 1; await this.setBike(null); let kept = ''; try { await bikeStore.put({ none: true }); } catch (e) { kept = `could not remember that: ${e.message}`; } this.showBike(null, 'built-in cockpit. you removed the model', kept); this.note('built-in cockpit'); };
    const bar = el('div', 'bikebar'); bar.append(load, drop); const t = el('div', 'toggles'); this.toggles = Object.entries(VISUAL_TOGGLES).map(([k, label]) => { const b = el('button', '', label); b.dataset.toggle = k; b.onclick = () => { T[k] = !T[k]; this.sync(); this.changed(k); }; t.append(b); return [k, b]; });
    this.fitBox = el('details'); this.fitBox.id = 'bikefit'; const zero = el('button', '', 'reset fit'); zero.onclick = () => { for (const k of FIT) T[k] = DEFAULTS[k]; this.sync(); this.changed(FIT[0]); }; this.fitBox.append(el('summary', '', 'fit model to rider'), zero);
    // arms: built in, or a rigged file; and photographed surfaces
    const file = (accept, multiple, take) => { const i = el('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.hidden = true; i.onchange = async () => { const f = [...i.files]; i.value = ''; if (f.length) await take(f); }; return i; }, line = (id) => { const b = el('div', 'state'); b.id = id; b.setAttribute('role', 'status'); return b; };
    this.armState = line('armstate'); const armPick = file('.glb,model/gltf-binary', false, ([f]) => this.loadArms(f, true)), armLoad = el('button', 'wide', 'load rider arms (.glb)'); armLoad.id = 'armload'; armLoad.onclick = () => armPick.click(); this.armDrop = el('button', '', 'remove'); this.armDrop.id = 'armclear';
    this.armDrop.onclick = async () => { this.armId = (this.armId || 0) + 1; await this.setArms(null); this.showArms(); try { await bikeStore.put({ none: true }, 'arms'); } catch { /* not kept */ } this.note('built-in arms'); };
    const armBar = el('div', 'bikebar'); armBar.append(armLoad, this.armDrop, armPick); this.handBox = el('details'); this.handBox.id = 'handfit'; const flush = el('button', '', 'reset arms'); flush.onclick = () => { for (const k of HANDS) T[k] = DEFAULTS[k]; this.sync(); this.changed(HANDS[0]); }; this.handBox.append(el('summary', '', 'fit arms to grips'), flush);
    // phone: a model, or the plain slab
    this.cellState = line('phonestate'); const cellPick = file('.glb,model/gltf-binary', false, ([f]) => this.loadPhone(f, true)), cellLoad = el('button', 'wide', 'load phone model (.glb)'); cellLoad.id = 'phoneload'; cellPick.id = 'phonefile'; cellLoad.onclick = () => cellPick.click(); this.cellDrop = el('button', '', 'remove'); this.cellDrop.id = 'phoneclear';
    this.cellDrop.onclick = async () => { this.cellId = (this.cellId || 0) + 1; await this.setPhone(null); this.showPhone(); try { await bikeStore.put({ none: true }, 'phone'); } catch { /* not kept */ } this.note('plain phone'); };
    const cellBar = el('div', 'bikebar'); cellBar.append(cellLoad, this.cellDrop, cellPick); this.cellBox = el('details'); this.cellBox.id = 'phonefit'; const level = el('button', '', 'reset phone'); level.onclick = () => { for (const k of CELL) T[k] = DEFAULTS[k]; this.sync(); this.changed(CELL[0]); }; this.cellBox.append(el('summary', '', 'line up the phone'), level);
    this.surfState = line('surfstate'); const surfPick = file('image/png,image/jpeg,image/webp', true, (f) => this.loadSurface(f)), surfLoad = el('button', 'wide', 'load surface maps (.jpg .png)'); surfLoad.id = 'surfload'; surfLoad.onclick = () => surfPick.click(); this.surfDrop = el('button', '', 'remove'); this.surfDrop.hidden = true; this.surfDrop.onclick = async () => { await this.setSurface('asphalt', null); await this.setSurface('concrete', null); this.surfDrop.hidden = true; this.surfState.textContent = 'built-in surfaces'; }; const surfBar = el('div', 'bikebar'); surfBar.append(surfLoad, this.surfDrop, surfPick); this.surfState.textContent = 'built-in surfaces';
    main.append(r, box, bar, this.fitBox, this.armState, armBar, this.handBox, this.cellState, cellBar, this.cellBox, this.surfState, surfBar); this.buildPacks(main); main.append(t); this.showArms(); this.showPhone(); this.showBike(null, 'built-in cockpit. looking for a model');
  }
  /** Always says what is loaded, where it came from, and the last thing that went wrong. */
  showBike(name, info, err = '') { const b = this.bikeRow; if (name) this.bikeNow = [name, info]; else this.bikeNow = null; b.n.textContent = name || 'no model loaded'; b.info.textContent = info || ''; b.err.textContent = err; b.err.hidden = !err; b.drop.hidden = !name; }
  /** f: a File, or { name, bytes }. from: 'picked', 'remembered' or 'found'. Returns true when the bike is on screen. */
  async loadBike(f, from) {
    const id = this.bikeId = (this.bikeId || 0) + 1, was = this.bikeNow, b = this.bikeRow; b.n.textContent = f.name; b.info.textContent = 'loading'; b.err.hidden = true;
    try {
      const bytes = f.bytes instanceof ArrayBuffer ? f.bytes : await f.arrayBuffer(), m = await this.setBike(bytes); if (id !== this.bikeId) return false;
      const how = m.known ? 'ninja h2 recognised, fitted by its wheels' : m.wheels ? 'unknown bike, fitted by its wheels' : 'unknown bike, no wheels found, fitted by its length', info = `${m.count} meshes, ${(m.tris / 1000).toFixed(0)}k triangles\n${m.size.map((v) => v.toFixed(2)).join(' x ')} m (width, height, length)\n${how}\n`;
      if (from !== 'picked') { this.showBike(f.name, info + (from === 'remembered' ? 'remembered from last time' : 'loaded from the models folder')); return true; }
      let err = ''; try { await bikeStore.put({ name: f.name, bytes }); } catch (e) { err = `not remembered: ${e.message || e.name}. it will be gone after a refresh`; }
      if (id === this.bikeId) { this.showBike(f.name, info + (err ? '' : 'saved, comes back after a refresh'), err); this.note(`${f.name} loaded`); } return true;
    } catch (e) {
      if (id !== this.bikeId) return false; console.warn('bike model:', e); const text = `${f.name} failed: ${e.message || e}`; if (was && !e.dropped) this.showBike(...was, text); else this.showBike(null, 'built-in cockpit', text); this.note('bike model failed, see visuals'); return false;
    }
  }
  /** i: what the file says about itself. Its maker and licence stay on show for as long as it is in use. */
  showArms(name, i, err = '') { this.armNow = name; const b = this.armState; b.textContent = ''; b.append(el('span', '', name || 'built-in arms and gloves')); if (i) b.append(el('small', '', `${i.bones} bones, ${(i.tris / 1000).toFixed(1)}k triangles` + (i.author || i.license ? `\n${i.title ? `"${i.title}" ` : ''}by ${i.author || 'unknown'}\n${i.license || 'no licence given'}${i.source ? `\n${i.source}` : ''}` : '\nthe file names no author or licence'))); if (err) b.append(el('small', 'err', err)); this.armDrop.hidden = !name; }
  async loadArms(f, picked) {
    const id = this.armId = (this.armId || 0) + 1; try { const bytes = f.bytes instanceof ArrayBuffer ? f.bytes : await f.arrayBuffer(), i = await this.setArms(bytes); if (id !== this.armId) return; let err = ''; if (picked) { try { await bikeStore.put({ name: f.name, bytes }, 'arms'); } catch (e) { err = `not remembered: ${e.message || e.name}`; } this.note(`${f.name} loaded`); } this.showArms(f.name, i, err); }
    catch (e) { if (id !== this.armId) return; console.warn('rider arms:', e); await this.setArms(null); this.showArms(null, null, `${f.name} failed: ${e.message || e}`); this.note('rider arms failed, see visuals'); }
  }
  /** At start: the remembered arms, else models/arms.glb beside the page, else the built-in ones. */
  async recallArms() {
    let a = null; try { a = await bikeStore.get('arms'); } catch { /* no storage here */ }
    if (this.armId || a?.none) return; if (a?.bytes) { await this.loadArms(a, false); if (this.armNow || this.armId > 1) return; }
    const id = this.armId; try { const bytes = await beside('arms', 'OTABAI_ARMS'); if (this.armId === id) await this.loadArms({ name: 'models/arms.glb', bytes }, false); } catch (e) { console.info('arms:', e.message); }
  }
  showPhone(name, i, err = '') { this.cellNow = name; const b = this.cellState; b.textContent = ''; b.append(el('span', '', name || 'plain phone')); if (i) b.append(el('small', '', `${(i.tris / 1000).toFixed(1)}k triangles${i.live ? '' : ', no screen found in the file, one was laid over it'}` + (i.author || i.license ? `\nby ${i.author || 'unknown'}\n${i.license || 'no licence given'}` : ''))); if (err) b.append(el('small', 'err', err)); this.cellDrop.hidden = !name; }
  async loadPhone(f, picked) {
    const id = this.cellId = (this.cellId || 0) + 1, was = this.cellNow; try { const bytes = f.bytes instanceof ArrayBuffer ? f.bytes : await f.arrayBuffer(), i = await this.setPhone(bytes); if (id !== this.cellId) return; let err = ''; if (picked) { try { await bikeStore.put({ name: f.name, bytes }, 'phone'); } catch (e) { err = `not remembered: ${e.message || e.name}`; } this.note(`${f.name} loaded`); } this.showPhone(f.name, i, err); }
    catch (e) { if (id !== this.cellId) return; console.warn('phone:', e); this.showPhone(was, null, `${f.name} failed: ${e.message || e}`); this.note('phone model failed, see visuals'); }
  }
  /** At start: the remembered phone, else models/mobile_phone.glb beside the page, else the plain slab. */
  async recallPhone() {
    let a = null; try { a = await bikeStore.get('phone'); } catch { /* no storage here */ } if (this.cellId || a?.none) return; if (a?.bytes) { await this.loadPhone(a, false); if (this.cellNow || this.cellId > 1) return; }
    const id = this.cellId; try { const bytes = await beside('mobile_phone', 'OTABAI_PHONE'); if (this.cellId === id) await this.loadPhone({ name: 'models/mobile_phone.glb', bytes }, false); } catch (e) { console.info('phone:', e.message); }
  }
  /** The three slots for the road: cars, pines, surfaces. */
  buildPacks(main) {
    this.packs = {}; for (const [k, [, , label]] of Object.entries(PACKS)) { const state = el('div', 'state'), bar = el('div', 'bikebar'), load = el('button', 'wide', `load ${label} (.glb)`), drop = el('button', '', 'remove'), pick = el('input'); state.id = `${k}state`; state.setAttribute('role', 'status'); pick.type = 'file'; pick.accept = '.glb,model/gltf-binary'; pick.hidden = true; pick.id = `${k}file`; load.onclick = () => pick.click(); pick.onchange = async () => { const f = pick.files[0]; pick.value = ''; if (f) await this.loadPack(k, f, true); };
      drop.onclick = async () => { this.packs[k].id++; await this.setPack(k, null); this.showPack(k); try { await bikeStore.put({ none: true }, k); } catch { /* not kept */ } this.note(PACKS[k][3]); }; bar.append(load, drop, pick); this.packs[k] = { id: 0, state, drop, now: null }; main.append(state, bar); this.showPack(k); }
  }
  showPack(k, name, i, err = '') { const p = this.packs[k], b = p.state; p.now = name || null; b.textContent = ''; b.append(el('span', '', name || PACKS[k][3])); if (i) b.append(el('small', '', (k === 'cars' ? `${i.count} cars, ${(i.tris / 1000).toFixed(0)}k triangles: ${i.names.join(', ')}` : k === 'pines' ? `${i.count} trees, 3 levels of detail each` : `${i.count} maps, up to ${i.size} px`) + (i.author ? `\nby ${i.author}\n${i.license}` : ''))); if (err) b.append(el('small', 'err', err)); p.drop.hidden = !name; }
  async loadPack(k, f, picked) {
    const p = this.packs[k], id = ++p.id, was = p.now; try { const bytes = f.bytes instanceof ArrayBuffer ? f.bytes : await f.arrayBuffer(), i = await this.setPack(k, bytes); if (id !== p.id) return; let err = ''; if (picked) { try { await bikeStore.put({ name: f.name, bytes }, k); } catch (e) { err = `not remembered: ${e.message || e.name}`; } this.note(`${f.name} loaded`); } this.showPack(k, f.name, i, err); }
    catch (e) { if (id !== p.id) return; console.warn(`${k}:`, e); this.showPack(k, was, null, `${f.name} failed: ${e.message || e}`); this.note(`${PACKS[k][2]} failed, see visuals`); }
  }
  /** At start: the remembered file, else the one in models/, else what is drawn. */
  async recallPack(k) {
    const p = this.packs[k]; let a = null; try { a = await bikeStore.get(k); } catch { /* no storage here */ } if (p.id || a?.none) return; if (a?.bytes) { await this.loadPack(k, a, false); if (p.now || p.id > 1) return; }
    const id = p.id; try { const bytes = await beside(PACKS[k][0], PACKS[k][1]); if (p.id === id) await this.loadPack(k, { name: `models/${PACKS[k][0]}.glb`, bytes }, false); } catch (e) { console.info(`${k}:`, e.message); }
  }
  async loadSurface(files) {
    const kind = surfaceOf(files.map((f) => f.name).join(' ')); if (!kind) { this.surfState.textContent = 'could not tell from the names: use files called asphalt or concrete'; return; }
    try { const r = await this.setSurface(kind, files); this.surfState.textContent = `${kind}: ${r.size}, ${r.maps} maps, for this visit`; this.surfDrop.hidden = false; this.note(`${kind} loaded`); } catch (e) { this.surfState.textContent = `${kind} failed: ${e.message || e}`; }
  }
  /** At start: the remembered bike, else models/h2.glb beside the page. */
  async recallBike() {
    let b = null, why = ''; try { b = await bikeStore.get(); } catch (e) { why = `this browser will not store files here: ${e.message || e.name}`; }
    if (this.bikeId) return; if (b?.none) return this.showBike(null, 'built-in cockpit. you removed the model'); if (b?.bytes && await this.loadBike(b, 'remembered')) return;
    if (this.bikeNow || (this.bikeId || 0) > 1) return; const bad = this.bikeRow.err.hidden ? why : this.bikeRow.err.textContent, id = this.bikeId;
    try { const bytes = await beside('h2', 'OTABAI_GLB'); if (this.bikeId === id) await this.loadBike({ name: 'models/h2.glb', bytes }, 'found'); }
    catch (e) { if (this.bikeId !== id) return; this.showBike(null, `built-in cockpit. models/h2.glb not loaded: ${e.message}`, bad); this.note('no bike model yet: tab, visuals, load bike model'); }
  }

  // --- engine clips: pick files, see which are in, keep them for next time. One set at a time.
  buildClips() {
    const input = $('#clipfiles');
    $('#clipload').onclick = () => input.click();
    input.onchange = async () => { const files = [...input.files]; input.value = ''; await this.loadClips(files); };
    $('#clipclear').onclick = async () => { this.loadId = (this.loadId || 0) + 1; this.clearClips(); this.clipNames = {}; this.showClips(); try { await store.clear(); } catch { /* nothing stored */ } this.note('clips removed'); };
    $('#fallback').onclick = () => { T.engineFallback = !T.engineFallback; this.sync(); this.changed('engineFallback'); };
    this.showClips();
  }
  /** Decode everything first, then swap in one go. Files of the other set replace the current one. */
  async takeClips(files) {
    const id = this.loadId = (this.loadId || 0) + 1, bad = [], got = files.map((f) => ({ f, ...slotFor(f.name) }));
    const count = (s) => got.filter((g) => g.set === s).length, set = count('h2r') >= count('s1k') ? 'h2r' : 's1k', bufs = {}, clips = [];
    for (const { f, set: s, slot } of got) {
      if (s !== set) { bad.push(f.name); continue; }
      try { const bytes = f.bytes instanceof ArrayBuffer ? f.bytes : await f.arrayBuffer(); bufs[slot] = await decodeClip(bytes, set, slot); clips.push({ slot, name: f.name, bytes }); } catch { bad.push(f.name); }
    }
    if (id !== this.loadId) return { bad, clips: [], stale: true };
    const fresh = clips.length > 0 && set !== this.clipSet;
    if (clips.length) { this.setClips(set, bufs); if (fresh) this.clipNames = {}; this.clipSet = set; for (const c of clips) this.clipNames[c.slot] = c.name; this.showClips(); }
    return { bad, clips, set, fresh };
  }
  async loadClips(files) {
    const { bad, clips, set, fresh, stale } = await this.takeClips(files); if (stale) return;
    let kept = true; if (clips.length) try { await store.put(clips, fresh); } catch { kept = false; }
    const n = clips.length;
    this.note(bad.length ? `${n} loaded, could not use ${bad.join(', ')}` : n ? `${n} ${set} clip${n > 1 ? 's' : ''} loaded${kept ? '' : ', for this visit only'}` : 'no clips picked');
  }
  /** Bring back the clips from last time. */
  async recall() { try { const c = await store.all(); if (c?.length && !this.loadId) await this.takeClips(c); } catch { /* no storage here: load by hand */ } }
  showClips() {
    const slots = SETS[this.clipSet].slots, on = Object.keys(this.clipNames), looping = on.some((k) => slots[k].loop), list = $('#cliplist');
    if (this.rowsFor !== this.clipSet) {
      this.rowsFor = this.clipSet; this.clipRows = {}; list.textContent = '';
      for (const [slot, d] of Object.entries(slots)) { const r = el('div', 'clip'), n = el('span', 'name'); r.append(el('b', '', slot), el('small', '', d.loop ? `${d.rpm} rpm` : 'one-shot'), n); list.append(r); this.clipRows[slot] = { r, n }; }
    }
    for (const k in slots) { const f = this.clipNames[k]; this.clipRows[k].r.classList.toggle('on', !!f); this.clipRows[k].n.textContent = f || 'not loaded'; this.clipRows[k].n.title = f || ''; }
    $('#clipstate').textContent = looping ? `${this.clipSet} ${on.length} of ${Object.keys(slots).length} active` : T.engineFallback ? 'synth fallback' : 'silent'; $('#clipclear').hidden = !on.length;
    const b = $('#fallback'); b.textContent = T.engineFallback ? 'synth fallback on' : 'synth fallback muted'; b.setAttribute('aria-pressed', T.engineFallback); b.classList.toggle('on', T.engineFallback);
  }
  show(key) {
    const { i, n, r, step } = this.rows.get(key), v = T[key];
    if (+i.value !== v) i.value = v;
    n.textContent = STOPS[key] ? STOPS[key][v] : Number(v.toFixed(3)).toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3);
    i.style.setProperty('--f', ((v - i.min) / (i.max - i.min) * 100) + '%'); r.classList.toggle('dirty', Math.abs(v - DEFAULTS[key]) > 1e-9);
  }
  sync() { this.maps.forEach(([k, b]) => { b.classList.toggle('on', T.map === k); b.setAttribute('aria-pressed', T.map === k); }); this.timeRow.hidden = T.map !== 'open'; this.times.forEach(([k, b]) => { b.classList.toggle('on', T.timeOfDay === k); b.setAttribute('aria-pressed', T.timeOfDay === k); }); this.copRow.forEach(([v, b]) => { b.classList.toggle('on', T.cops === v); b.setAttribute('aria-pressed', T.cops === v); }); for (const k of this.rows.keys()) this.show(k); this.auto.forEach((b, i) => b.classList.toggle('on', T.autoShift === (i === 0))); this.rig.forEach((b, i) => b.classList.toggle('on', T.defaultRig === i)); this.looks.forEach((b) => b.classList.toggle('on', T.visualPreset === b.dataset.look)); this.toggles.forEach(([k, b]) => { b.classList.toggle('on', T[k]); b.setAttribute('aria-pressed', T[k]); }); this.showClips(); this.markPreset(); }
  markPreset() { for (const [name, b] of Object.entries(this.pre)) { const want = { ...DEFAULTS, ...PRESETS[name] }; b.classList.toggle('on', SCHEMA.every(([k, g]) => k === 'defaultRig' || g === 'visuals' || g === 'traffic & close calls' || Math.abs(T[k] - want[k]) < 1e-9)); } }
}
