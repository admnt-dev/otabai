// ---------------------------------------------------------------------------
// The phone on the left clip-on: a model from a .glb, or a plain slab until one
// is there, held by a black anodized mount. Its screen is a live canvas.
//   P       phone focus on and off
//   arrows  move the ring · enter opens · esc or backspace goes home
// While it has focus only the arrow keys belong to it. W A S D keep riding.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TUNING as T } from './tuning.js';
import { MAT } from './materials.js';
import { glbLoader } from './bike-model.js';
import * as R from './road.js';
import * as P from './scenery.js';
import { Live, line } from './screens.js';

const W = 512, H = 1024, TAU = Math.PI * 2, FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif', MONO = '"Cascadia Mono", Consolas, ui-monospace, monospace', CYAN = '#3fd8ff';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), LONG = 0.148;      // metres, top to bottom
const wide = (e) => e.type === 'main' || e.type === 'open';
/** The next bend on the open highway: where it starts, and which way it goes. */
const bend = (e, s) => { let bends = e.bends; if (!bends) { bends = e.bends = []; let was = 0; for (let q = 0; q < e.len; q += 10) { const k = R.curveOn(e, q), now = Math.abs(k) > 0.00022 ? Math.sign(k) : 0; if (now && now !== was) bends.push({ s: q, side: now }); was = now; } } const b = bends.find((o) => o.s > s + 5) || { ...bends[0], s: bends[0].s + e.len }; return { left: b.s - s, side: b.side }; };
const APPS = ['Maps', 'Radar', 'Music', 'Settings'];
/** What a road is called. */
const NAME = { kasumigaseki: 'Kasumigaseki' }, cap = (t) => NAME[t] || t[0].toUpperCase() + t.slice(1);
const called = (e) => (e.id === 'bahn' ? 'German Autobahn' : e.type === 'open' ? 'Dallas Interstate' : e.type === 'street' ? `${cap(e.id.replace('-street', ''))} streets` : e.type === 'main' ? cap(e.id) : e.type === 'down' ? `${cap(e.id.replace('-down', ''))} exit` : `Ramp to ${cap(e.home)}`);

// ---- the screen -----------------------------------------------------------------
export class Screen {
  constructor() {
    this.live = new Live(W, H); this.x = this.live.x; this.tex = this.live.tex;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex }); this.app = null; this.pick = 0; this.focus = false; this.glow = 0; this.ring = { x: 0, y: 0 }; this.open = 0; this.toast = 0; this.cracked = 0; this.wide = false; this.zoom = 0; this.news = { t: 0, on: 0, title: '', text: '', hot: false }; this.key = ''; this.wait = 0; this.roads = []; this.ringTo(true);
  }
  tile(i) { return { x: 64 + (i % 2) * 212, y: 452 + (i >> 1) * 250 }; }
  ringTo(now) { const t = this.tile(this.pick); if (now) Object.assign(this.ring, t); this.to = t; }
  /** A banner from the top of the screen, over whatever is open. hot: red and blue edge. */
  notify(title, text, hot = false) { Object.assign(this.news, { title, text, hot, t: 3.6 }); this.wait = 0; this.key = ''; }
  /** One of the phone's own keys. */
  press(c) {
    this.wait = 0; this.key = '';      // answers on the very next frame
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[c];
    if (this.app) { if (c === 'Escape' || c === 'Backspace') this.app = null; else if (c === 'Enter') this.wide = !this.wide; return; }
    if (step) { const a = clamp(this.pick % 2 + step[0], 0, 1), b = clamp((this.pick >> 1) + step[1], 0, 1); this.pick = b * 2 + a; this.ringTo(); }
    else if (c === 'Enter') { if (this.pick < 2) { this.app = this.seen = APPS[this.pick]; this.wide = false; this.toast = 0; } else { this.toast = 1.9; this.said = `${APPS[this.pick]}: Coming soon`; } } else this.focus = false;
  }
  /** st: ride state, S: road distance. Paints only when there is something new to show. */
  draw(st, S, dt) {
    this.wait -= dt; if (this.wait > 0 || this.live.busy) return; const lap = Math.max(1 / 30, dt - this.wait); this.wait = this.moving ? 1 / 60 : this.app ? 1 / 30 : 0.1;
    const ease = 1 - Math.exp(-13 * lap); this.ring.x += (this.to.x - this.ring.x) * ease; this.ring.y += (this.to.y - this.ring.y) * ease; this.glow += ((this.focus ? 1 : 0) - this.glow) * ease; this.open += ((this.app ? 1 : 0) - this.open) * ease; this.toast = Math.max(0, this.toast - lap); const nw = this.news; nw.t = Math.max(0, nw.t - lap); nw.on += ((nw.t > 0 ? 1 : 0) - nw.on) * (1 - Math.exp(-11 * lap)); this.zoom += ((this.wide ? 1 : 0) - this.zoom) * ease;
    this.moving = Math.abs(this.to.x - this.ring.x) + Math.abs(this.to.y - this.ring.y) > 0.5 || Math.abs((this.focus ? 1 : 0) - this.glow) > 0.01 || Math.abs((this.app ? 1 : 0) - this.open) > 0.004 || this.toast > 0 || this.news.t > 0 || this.news.on > 0.004;
    const now = new Date(), clock = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, roof = P.roofAt(S) > 0, key = `${clock}${roof}${this.pick}${this.cracked}${this.app}`; if (!this.app && !this.moving && key === this.key) return; this.key = this.moving ? '' : key;
    const x = this.x; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
    if (this.open < 0.995) this.home(x, now, clock); if (this.open > 0.005) { x.save(); const t = this.tile(APPS.indexOf(this.seen || 'Maps')), k = this.open; x.globalAlpha = Math.min(1, k * 1.6); x.translate((1 - k) * (t.x + 86), (1 - k) * (t.y + 86)); x.scale(0.33 + 0.67 * k, 0.17 + 0.83 * k); x.beginPath(); x.rect(0, 0, W, H); x.clip(); this[this.seen === 'Radar' ? 'radar' : 'maps'](x, st, S); x.restore(); }
    this.status(x, clock, roof); if (this.toast > 0) this.say(x); if (this.news.on > 0.004) this.banner(x); if (this.cracked) { if (this.cracked !== this.broke) { this.broke = this.cracked; x.forget('crack'); } x.layer('crack', (y) => this.crack(y)); } this.live.flush();
  }
  status(x, clock, roof) {
    x.fillStyle = '#fff'; x.font = `600 30px ${FONT}`; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(clock, 40, 42); const bars = roof ? 1 : 4;
    for (let i = 0; i < 4; i++) { x.globalAlpha = i < bars ? 1 : 0.3; x.fillRect(366 + i * 10, 48 - i * 5, 6, 6 + i * 5); } x.globalAlpha = 1; x.lineWidth = 2.5; x.strokeStyle = 'rgba(255,255,255,.75)'; x.beginPath(); x.roundRect(420, 31, 44, 22, 6); x.stroke(); x.fillRect(466, 38, 4, 8); x.beginPath(); x.roundRect(424, 35, 29, 14, 3); x.fill();
  }
  banner(x) {
    const n = this.news, y = 18 - 210 * (1 - n.on), blink = (performance.now() / 300 | 0) % 2; x.fillStyle = 'rgba(14,16,20,.97)'; x.beginPath(); x.roundRect(16, y, 480, 164, 34); x.fill(); x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.22)'; x.stroke();
    if (n.hot) for (const [i, c] of [[0, '#ff3b3b'], [1, '#4a7dff']]) { x.globalAlpha = blink === i ? 1 : 0.25; x.fillStyle = c; x.fillRect(44 + i * 34, y + 62, 28, 40); } else { x.strokeStyle = '#fff'; x.lineWidth = 8; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(48, y + 84); x.lineTo(68, y + 104); x.lineTo(102, y + 62); x.stroke(); }
    x.globalAlpha = 1; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.font = `600 42px ${FONT}`; x.fillText(n.title, 130, y + 60, 340); x.fillStyle = 'rgba(255,255,255,.72)'; x.font = `400 32px ${FONT}`; x.fillText(n.text, 130, y + 110, 340);
  }
  home(x, now, clock) {
    if (clock !== this.clock) { this.clock = clock; x.forget('home'); } x.layer('home', (y) => this.desk(y, now, clock));
    if (this.glow > 0.01) { x.save(); x.globalAlpha = this.glow; x.strokeStyle = '#fff'; x.lineWidth = 6; x.shadowColor = CYAN; x.shadowBlur = 26; x.beginPath(); x.roundRect(this.ring.x - 10, this.ring.y - 10, 192, 192, 48); x.stroke(); x.restore(); }
  }
  desk(x, now, clock) {
    x.fillStyle = '#050608'; x.fillRect(0, 0, W, H); for (const [a, b, r, c] of [[380, 220, 420, '46,74,120'], [90, 760, 380, '70,40,88']]) { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${c},.55)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'; x.font = `300 150px ${FONT}`; x.fillText(clock, 256, 262); x.font = `400 32px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.7)'; x.fillText(now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), 256, 322);
    APPS.forEach((name, i) => { const { x: a, y: b } = this.tile(i); x.fillStyle = i > 1 ? '#15181d' : '#101a22'; x.beginPath(); x.roundRect(a, b, 172, 172, 40); x.fill(); x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 2; x.stroke(); x.save(); x.translate(a + 86, b + 86); this.icon(x, i); x.restore(); x.fillStyle = i > 1 ? 'rgba(255,255,255,.72)' : '#fff'; x.font = `500 28px ${FONT}`; x.fillText(name, a + 86, b + 208); });
  }
  icon(x, i) {
    x.lineWidth = 7; x.lineJoin = x.lineCap = 'round'; x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.beginPath();
    if (i === 0) { x.strokeStyle = CYAN; x.moveTo(0, -44); x.lineTo(34, 40); x.lineTo(0, 22); x.lineTo(-34, 40); x.closePath(); x.stroke(); }
    else if (i === 1) { x.strokeStyle = CYAN; for (const r of [23, 46]) { x.moveTo(r, 0); x.arc(0, 0, r, 0, TAU); } x.moveTo(0, 0); x.lineTo(33, -33); x.stroke(); }
    else if (i === 2) { x.moveTo(-18, 30); x.lineTo(-18, -34); x.lineTo(32, -44); x.lineTo(32, 20); x.stroke(); for (const [a, b] of [[-30, 32], [20, 22]]) { x.beginPath(); x.arc(a, b, 12, 0, TAU); x.fill(); } }
    else { for (const [y, k] of [[-28, 14], [0, -16], [28, 6]]) { x.moveTo(-42, y); x.lineTo(42, y); x.stroke(); x.beginPath(); x.arc(k, y, 10, 0, TAU); x.fill(); x.beginPath(); } }
  }
  say(x) { x.save(); x.globalAlpha = Math.min(1, this.toast * 4, (1.9 - this.toast) * 6 + 0.05); x.font = `500 30px ${FONT}`; const w = x.measureText(this.said).width + 64; x.fillStyle = '#f4f6f7'; x.beginPath(); x.roundRect(256 - w / 2, 366, w, 62, 31); x.fill(); x.fillStyle = '#08090a'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(this.said, 256, 397); x.restore(); }

  // --- radar ---
  /** What comes next on this road: [{ left, kind, name, more }], nearest first. */
  ahead(e, s) {
    if (e.type === 'open') { const out = []; for (const m of e.site.MARKS) { const left = ((m.s - s) % e.len + e.len) % e.len; out.push({ ...m, left }); } return out.sort((a, b) => a.left - b.left).filter((m, i, l) => m.kind !== 'overpass' || i === l.findIndex((o) => o.kind === 'overpass')).slice(0, 3); }
    const out = []; if (e.exit && s < e.exit.s) out.push({ left: e.exit.s - s, kind: 'exit', name: 'Exit', more: called(e.exit.b) }); out.push({ left: e.len - s, kind: 'fork', name: e.next?.length > 1 ? 'Junction' : 'Road', more: e.next?.length > 1 ? e.next.map(called).join(' / ') : called(e.outs.find((l) => !l.exit).b) }); return out.sort((a, b) => a.left - b.left);
  }
  /** Lanes from above with everyone in them, you near the bottom. Enter looks further ahead. traffic is set by the game. */
  radar(x, st, S) {
    const here = R.where(S), e = here.e, s = S - here.S0, far = 130 + 170 * this.zoom, y0 = 742, k = (y0 - 316) / far, v = this.traffic?.v || [], lines = e.type === 'open' ? [-7.5, -3.75, 0, 3.75, 7.5] : e.type === 'main' ? [-5.25, -1.75, 1.75, 5.25] : [-3.5, 0, 3.5], wide1 = e.type === 'open' ? 9.6 : e.type === 'main' ? 6.6 : 5, kx = 200 / wide1, X = (d) => 256 + d * kx;
    x.fillStyle = '#0a0d12'; x.fillRect(0, 0, W, H); x.fillStyle = '#12171e'; x.fillRect(X(-wide1), 300, wide1 * 2 * kx, 556); x.lineWidth = 3; lines.forEach((d, i) => { const edge = i === 0 || i === lines.length - 1; x.strokeStyle = edge ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.24)'; x.setLineDash(edge ? [] : [22, 26]); x.lineDashOffset = -((S * k) % 48); x.beginPath(); x.moveTo(X(d), 300); x.lineTo(X(d), 856); x.stroke(); }); x.setLineDash([]);
    x.textBaseline = 'middle'; x.font = `400 22px ${MONO}`; x.textAlign = 'left'; for (let m = 50; m < far; m += 50) { x.fillStyle = 'rgba(63,216,255,.16)'; x.fillRect(X(-wide1), y0 - m * k, wide1 * 2 * kx, 2); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillText(m, 10, y0 - m * k); }
    const marks = this.ahead(e, s); for (const m of marks) if (m.left < far) { const y = y0 - m.left * k; x.fillStyle = CYAN; x.fillRect(X(-wide1), y - 2, wide1 * 2 * kx, 5); }
    let near = 0, seen = 0; for (const c of v) { if (c.off || c.cop) continue; const g = c.S - S; if (Math.abs(g) < 300) near++; if (g > far || g < -34 || Math.abs(c.X) > wide1 + 2) continue; seen++; const big = c.kind.heavy, w = big ? 32 : 26, h = Math.max(big ? 48 : 26, c.kind.L * k), a = X(c.X), b = y0 - g * k; x.fillStyle = c.brake > 0.2 ? '#ff5148' : big ? '#8d9aaa' : '#f4f6f7'; x.beginPath(); x.roundRect(a - w / 2, b - h / 2, w, h, big ? 7 : 13); x.fill(); if (c.blink && c.blink < 2 && (performance.now() / 345 | 0) % 2) { x.fillStyle = '#ffb02e'; x.beginPath(); x.arc(a + c.blink * (w / 2 + 12), b, 7, 0, TAU); x.fill(); } }
    x.save(); x.translate(X(st.d), y0); x.beginPath(); x.moveTo(0, -30); x.lineTo(20, 24); x.lineTo(0, 13); x.lineTo(-20, 24); x.closePath(); x.fillStyle = CYAN; x.fill(); x.restore(); void seen;
    // cruisers: a quiet outline on patrol, red and blue once they are after you, a line for as long as one can see you, a mark at the edge while out of range
    const hot = this.police, flip = (performance.now() / 260 | 0) % 2; let first = null; for (const c of v) if (c.cop && !c.off) {
      const g = c.S - S; if (Math.abs(c.X) > wide1 + 4) continue; if (g > -60 && (!first || g < first)) first = g; const a = X(clamp(c.X, -wide1, wide1)), b = clamp(y0 - g * k, 330, 826), on = c.cop.on, out = g > far || g < -(826 - y0) / k; if (!on && out) continue;
      if (c.cop.sees) { x.strokeStyle = on ? (flip ? '#ff3b3b' : '#4a7dff') : 'rgba(255,255,255,.6)'; x.lineWidth = 4; x.beginPath(); x.moveTo(a, b); x.lineTo(X(st.d), y0); x.stroke(); }
      if (on) { x.fillStyle = flip ? '#ff3b3b' : '#4a7dff'; if (out) { const d = g > 0 ? -1 : 1; x.beginPath(); x.moveTo(a, b + d * 16); x.lineTo(a + 22, b - d * 14); x.lineTo(a - 22, b - d * 14); x.closePath(); x.fill(); x.fillStyle = '#fff'; x.font = `500 24px ${MONO}`; x.textAlign = a > 380 ? 'right' : 'left'; x.fillText(Math.round(Math.abs(g)), a + (a > 380 ? -30 : 30), b); } else { x.beginPath(); x.roundRect(a - 17, b - 27, 34, 54, 13); x.fill(); x.fillStyle = flip ? '#4a7dff' : '#ff3b3b'; x.fillRect(a - 17, b - 5, 34, 10); } }
      else { x.fillStyle = '#0a0d12'; x.strokeStyle = '#7ea6ff'; x.lineWidth = 5; x.beginPath(); x.roundRect(a - 14, b - 24, 28, 48, 11); x.fill(); x.stroke(); }
    }
    // what comes next, and how thick the traffic is
    x.fillStyle = '#0a0d12'; x.fillRect(0, 0, W, 300); x.fillRect(0, 856, W, 168); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, 300, W, 2); x.fillRect(0, 856, W, 2); const dist = (m) => (m > 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(m / 10) * 10)} m`), [a, b] = marks;
    x.textAlign = 'left'; if (a) { x.fillStyle = '#fff'; x.font = `600 66px ${FONT}`; x.fillText(dist(a.left), 40, 122); x.font = `600 34px ${FONT}`; x.fillText(cap(a.name), 40, 182, 430); x.font = `400 28px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.62)'; x.fillText(a.more || (e.type === 'open' ? 'Overhead' : ''), 40, 222, 430); } if (b) { x.font = `400 26px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.62)'; x.fillText(`then ${b.name}, ${dist(b.left)}`, 40, 268, 430); }
    const word = hot && hot.state !== 'idle' ? hot.state : first !== null ? 'patrol' : ''; if (word) {
      const run = word === 'pursuit', col = run ? (flip ? '#ff3b3b' : '#4a7dff') : '#fff'; x.fillStyle = col; x.fillRect(0, 856, W, 6); x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = `700 46px ${FONT}`; x.fillText(word === 'patrol' ? 'Patrol' : word.toUpperCase(), 40, 912); x.font = `400 28px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.72)';
      x.fillText(word === 'patrol' ? (first > 0 ? `${Math.round(first / 10) * 10} m ahead` : 'Beside you') : run ? (hot.seen ? 'In sight' : 'Out of sight') : word === 'escaping' ? 'Stay out of sight' : `+${hot.bonus.toLocaleString('en-US')} points`, 40, 962); if (word === 'escaping') { x.fillStyle = '#232a33'; x.fillRect(40, 992, 432, 12); x.fillStyle = '#fff'; x.fillRect(40, 992, 432 * hot.left, 12); } x.textAlign = 'left'; return;
    }
    const full = clamp(near / 26, 0, 1); this.full = (this.full ?? full) + (full - (this.full ?? full)) * 0.08; x.font = `400 26px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.62)'; x.fillText('Density', 40, 900); x.textAlign = 'right'; x.fillStyle = '#fff'; x.font = `600 28px ${FONT}`; x.fillText(near === 0 ? 'Clear' : full < 0.35 ? 'Light' : full < 0.7 ? 'Busy' : 'Packed', 472, 900); x.fillStyle = '#232a33'; x.fillRect(40, 930, 432, 14); x.fillStyle = CYAN; x.fillRect(40, 930, 432 * this.full, 14); x.textAlign = 'left';
  }

  // --- maps ---
  /** Every road within reach, laid end to end around the one being ridden. A road never quite meets itself again, so this is the only true map there is. */
  lay() {
    const n = R.ride.now, out = [{ p: n, d: 0 }], seen = new Set([n.e.i + 'f', n.e.i + 'b']), go = (p, d, dir) => { if (d > 4200 || out.length > 26) return; for (const l of dir > 0 ? p.e.outs : p.e.ins) { const q = dir > 0 ? R.onto(p, l) : R.before(p, l), gap = d + (dir > 0 ? l.s : p.e.len - l.at), id = (dir > 0 ? l.b : l.a).i + (dir > 0 ? 'f' : 'b'); if (gap > 5600 || seen.has(id)) continue; seen.add(id); out.push({ p: q, d: gap }); go(q, gap, dir); } };
    go(n, 0, 1); if (R.ride.back) out.push({ p: R.ride.back, d: 0 }); go(n, 1500, -1); this.roads = out;
    if (!this.path) { this.path = new Map(); for (const e of [...R.EDGES, R.OPEN, R.BAHN]) { const a = [], sea = []; for (let i = 0; i <= e.n; i += 6) a.push(e.X[i], e.Z[i]); a.push(e.X[e.n], e.Z[e.n]); if (e.id === 'bayshore') for (let i = 240; i <= 1700; i += 10) sea.push(e.X[i], e.Z[i]); this.path.set(e, { a: line(a), sea: line(sea) }); } }
  }
  maps(x, st, S) {
    if (this.laid !== R.ride.version || this.under !== R.ride.now) { this.laid = R.ride.version; this.under = R.ride.now; this.lay(); }
    const q = R.pose(S, this.q ||= {}), h = q.h + (st.crashed ? 0 : st.psi || 0), bx = q.x + Math.cos(q.h) * st.d, bz = q.z + Math.sin(q.h) * st.d, c = Math.cos(h), n = Math.sin(h), kmh = Math.round(st.v * 3.6), here = R.where(S), e = here.e, s = S - here.S0;
    this.scale = (this.scale || 0.7) + ((0.92 - 0.44 * clamp(kmh / 300, 0, 1)) - (this.scale || 0.7)) * 0.05; const k = this.scale, cx = 256, cy = 690, want = R.ride.next[R.ride.want];
    x.fillStyle = '#0a0d12'; x.fillRect(0, 0, W, H);
    const base = x.getTransform(), put = (p) => { const a = p.h - h, dx = p.x - bx, dz = p.z - bz, C = Math.cos(a) * k, N = Math.sin(a) * k; x.setTransform(base); x.transform(C, N, -N, C, cx + (dx * c + dz * n) * k, cy + (-dx * n + dz * c) * k); }, line = (p, col, w) => { put(p); x.lineWidth = w / k; x.strokeStyle = col; x.stroke(this.path.get(p.e).a); };
    x.lineCap = x.lineJoin = 'round'; for (const { p } of this.roads) if (p.e.id === 'bayshore') { put(p); x.lineCap = 'butt'; x.lineWidth = 1500; x.strokeStyle = '#0c1a2a'; x.stroke(this.path.get(p.e).sea); x.lineCap = 'round'; }
    const order = [...this.roads].sort((a, b) => wide(a.p.e) - wide(b.p.e)); for (const { p } of order) { const m = wide(p.e); line(p, '#05070a', m ? 28 : p.e.type === 'street' ? 20 : 14); line(p, m ? '#5a6779' : p.e.type === 'street' ? '#3a4452' : '#3a4452', m ? 18 : p.e.type === 'street' ? 12 : 8); }
    // the way the bike is headed
    const way = e === R.ride.now.e ? [R.ride.now, want] : [here, R.ride.now, want]; for (const p of way) if (p) line(p, '#0e5f7c', 26); for (const p of way) if (p) line(p, CYAN, 13);
    x.setTransform(base); this.names(x, bx, bz, c, n, k, cx, cy);
    // bike
    x.save(); x.translate(cx, cy); const g = x.createRadialGradient(0, 0, 4, 0, 0, 84); g.addColorStop(0, 'rgba(63,216,255,.55)'); g.addColorStop(1, 'rgba(63,216,255,0)'); x.fillStyle = g; x.fillRect(-84, -84, 168, 168); x.beginPath(); x.moveTo(0, -40); x.lineTo(29, 34); x.lineTo(0, 18); x.lineTo(-29, 34); x.closePath(); x.fillStyle = '#fff'; x.strokeStyle = CYAN; x.lineWidth = 7; x.stroke(); x.fill(); x.restore();
    if (this.zoom < 0.99) { x.save(); x.globalAlpha *= 1 - this.zoom; x.translate(394, 738); x.fillStyle = 'rgba(8,11,15,.86)'; x.beginPath(); x.arc(0, 0, 106, 0, TAU); x.fill(); x.scale(0.4, 0.4); this.ringMap(x, e, s, false); x.restore(); }
    if (this.zoom > 0.01) { x.save(); x.globalAlpha *= this.zoom; x.fillStyle = '#0a0d12'; x.fillRect(0, 300, W, 556); x.translate(256, 572); this.ringMap(x, e, s, true); x.restore(); }
    this.turn(x, e, s); this.foot(x, e, kmh);
  }
  names(x, bx, bz, c, n, k, cx, cy) {
    const p = {}; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `600 28px ${FONT}`; const used = []; for (const { p: r } of this.roads) { if (r.e.type === 'down' || r.e.type === 'up' || r === R.ride.now) continue; for (const at of [520, 1100, 1800]) { R.placed(r, Math.min(at, r.e.len * 0.8), p); const dx = p.x - bx, dz = p.z - bz, X = cx + (dx * c + dz * n) * k, Y = cy + (-dx * n + dz * c) * k, t = called(r.e), w = x.measureText(t).width / 2 + 18; if (X < w || X > W - w || Y < 300 || Y > 800 || Math.hypot(X - cx, Y - cy) < 110 || used.some(([a, b]) => Math.abs(a - X) < 200 && Math.abs(b - Y) < 50)) continue; used.push([X, Y]); x.fillStyle = 'rgba(8,11,15,.86)'; x.beginPath(); x.roundRect(X - w, Y - 22, w * 2, 44, 22); x.fill(); x.fillStyle = '#d5dde6'; x.fillText(t, X, Y + 1); break; } }
  }
  /** Next fork, with the side the bike is lined up for picked out. */
  turn(x, e, s) {
    const g = x.createLinearGradient(0, 0, 0, 330); g.addColorStop(0, 'rgba(8,11,15,1)'); g.addColorStop(0.82, 'rgba(8,11,15,.94)'); g.addColorStop(1, 'rgba(8,11,15,0)'); x.fillStyle = g; x.fillRect(0, 0, W, 330);
    if (e.type === 'open') return this.sweeper(x, bend(e, s));
    const ex = e.exit && s < e.exit.s ? e.exit : null, soon = ex && ex.s - s < 1500 && (e.type === 'street' || e.len - s > 1000 || ex.s - s < 700), left = (soon ? ex.s : e.len) - s, far = left > 950 ? `${(left / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(left / 50) * 50)} m`, two = e.next.length > 1 && !soon;
    x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = `600 74px ${FONT}`; x.fillText(far, 164, 132);
    x.save(); x.translate(88, 134); const side = soon ? 0 : two ? R.ride.want : -1; x.scale(side === 0 ? -1 : 1, 1); x.lineWidth = 13; x.lineCap = x.lineJoin = 'round'; if (side >= 0) { x.strokeStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.moveTo(0, 44); x.lineTo(0, 8); x.quadraticCurveTo(0, -12, -24, -38); x.stroke(); } x.strokeStyle = CYAN; x.beginPath(); x.moveTo(0, 44); if (side >= 0) { x.lineTo(0, 8); x.quadraticCurveTo(0, -12, 24, -36); x.moveTo(0, -38); x.lineTo(26, -38); x.lineTo(26, -12); } else { x.lineTo(0, -40); x.moveTo(-22, -20); x.lineTo(0, -42); x.lineTo(22, -20); } x.stroke(); x.restore();
    const row = (t, y, on, arrow) => { x.font = `${on ? 600 : 400} 38px ${FONT}`; x.fillStyle = on ? '#fff' : 'rgba(255,255,255,.45)'; x.fillText(`${arrow}  ${t}`, 40, y); };
    if (two) { row(called(e.next[0]), 212, R.ride.want === 0, '←'); row(called(e.next[1]), 262, R.ride.want === 1, '→'); } else if (soon) row(called(ex.b), 212, true, '←'); else row(called(e.outs.find((l) => !l.exit).b), 212, true, '↑');
  }
  /** Top of the screen on the open highway, where nothing forks: how far to the next bend. */
  sweeper(x, b) {
    x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = `600 74px ${FONT}`; x.fillText(b.left > 950 ? `${(b.left / 1000).toFixed(1)} km` : `${Math.round(b.left / 50) * 50} m`, 164, 132);
    x.save(); x.translate(88, 134); x.scale(b.side < 0 ? -1 : 1, 1); x.lineWidth = 13; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = CYAN; x.beginPath(); x.moveTo(-10, 44); x.bezierCurveTo(-10, 8, 0, -14, 20, -38); x.moveTo(-6, -34); x.lineTo(22, -40); x.lineTo(28, -12); x.stroke(); x.restore(); x.font = `600 38px ${FONT}`; x.fillText(b.side < 0 ? 'Long left' : 'Long right', 40, 212);
  }
  foot(x, e, kmh) {
    x.fillStyle = 'rgba(8,11,15,.94)'; x.fillRect(0, 856, W, 168); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, 856, W, 2); x.beginPath(); x.roundRect(28, 884, 196, 108, 54); x.fillStyle = '#f4f6f7'; x.fill();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#08090a'; x.font = `700 64px ${MONO}`; x.fillText(kmh, 126, 928); x.font = `500 22px ${FONT}`; x.fillText('km/h', 126, 970);
    x.textAlign = 'left'; const t = called(e), w = t.split(' '), two = w.length > 1; x.fillStyle = '#fff'; x.font = `600 ${t.length > 11 && !two ? 40 : 44}px ${FONT}`; if (two) { x.fillText(w.slice(0, -1).join(' '), 246, 916, 250); x.fillText(w[w.length - 1], 246, 964, 250); } else { x.fillText(t, 246, 920, 250); x.font = `400 28px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.6)'; x.fillText('Shuto Expressway', 246, 964, 250); }
  }
  /** The whole network as a diagram: four expressways in a ring, the two crossings between them, and the three loops down at street level. */
  ringMap(x, e, s, names) {
    if (e.type === 'open') {
      // the whole run from end to end, leaning where it leans
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i <= e.n; i += 20) { x0 = Math.min(x0, e.X[i]); x1 = Math.max(x1, e.X[i]); z0 = Math.min(z0, e.Z[i]); z1 = Math.max(z1, e.Z[i]); } const k = 460 / Math.max(z1 - z0, 1), at = (i) => [(e.X[i] - (x0 + x1) / 2) * k, (e.Z[i] - (z0 + z1) / 2) * k];
      x.lineCap = x.lineJoin = 'round'; const go = (n0, n1, c, w) => { x.beginPath(); for (let i = n0; i <= n1; i += 20) x.lineTo(...at(i)); x.lineWidth = w; x.strokeStyle = c; x.stroke(); }, me = Math.round(clamp(s / e.len, 0, 1) * e.n); go(0, e.n, '#66758a', 18); go(0, me, CYAN, 18); const [X, Y] = at(me); x.shadowColor = CYAN; x.shadowBlur = 24; x.fillStyle = '#fff'; x.beginPath(); x.arc(X, Y, names ? 15 : 24, 0, TAU); x.fill(); x.shadowBlur = 0;
      if (names) { x.font = `600 27px ${FONT}`; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(`${(s / 1000).toFixed(1)} of ${(e.len / 1000).toFixed(1)} km`, X + 40, Y); } return;
    }
    const ids = ['shibuya', 'shinjuku', 'bayshore', 'kasumigaseki'], Q = 158, at = (i, t) => { const u = -Math.PI * 0.75 + (i + t) * Math.PI / 2; return [Math.cos(u) * Q, Math.sin(u) * Q]; }, gap = 0.05;
    x.lineCap = 'round'; x.lineWidth = 9; x.strokeStyle = '#313b48'; for (const i of [0, 1, 2, 3]) { const [a0, b0] = at(i, 1), [a1, b1] = at((i + 2) % 4, 0); x.beginPath(); x.moveTo(a0, b0); x.lineTo(a1, b1); x.stroke(); }
    const street = { 'shibuya-street': 0, 'shinjuku-street': 1, 'ginza-street': 3 }, loopAt = (i) => { const u = -Math.PI * 0.75 + (i + 0.5) * Math.PI / 2; return [Math.cos(u) * (Q + 52), Math.sin(u) * (Q + 52)]; }; for (const [id, i] of Object.entries(street)) { const [X, Y] = loopAt(i); x.beginPath(); x.arc(X, Y, 34, 0, TAU); x.lineWidth = 9; x.strokeStyle = e.id === id ? CYAN : '#4b586a'; x.stroke(); }
    ids.forEach((id, i) => { x.beginPath(); for (let t = gap; t <= 1 - gap + 1e-6; t += 0.05) x.lineTo(...at(i, t)); x.lineWidth = 18; x.strokeStyle = e.id === id ? CYAN : '#66758a'; x.stroke(); });
    x.font = `600 27px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; if (names) [['Shibuya', 0, -98], ['Shinjuku', 78, 0], ['Bayshore', 0, 100], ['Kasumi', -84, 0]].forEach(([t, X, Y], i) => { x.strokeStyle = '#0a0d12'; x.lineWidth = 10; x.strokeText(t, X, Y); x.fillStyle = e.home === ids[i] || e.id === ids[i] ? '#fff' : 'rgba(255,255,255,.62)'; x.fillText(t, X, Y); });
    const i = ids.indexOf(e.id); let X, Y; if (i >= 0) [X, Y] = at(i, gap + (1 - 2 * gap) * clamp(s / e.len, 0, 1)); else { const j = ids.indexOf(e.home), [lx, ly] = loopAt(j), u = e.type === 'street' ? s / e.len * TAU : 0; if (e.type === 'street') { X = lx + Math.cos(u) * 34; Y = ly + Math.sin(u) * 34; } else { const [mx, my] = at(j, 0.5), k = e.type === 'down' ? s / e.len : 1 - s / e.len; X = mx + (lx - mx) * k; Y = my + (ly - my) * k; } }
    x.shadowColor = CYAN; x.shadowBlur = 24; x.fillStyle = '#fff'; x.beginPath(); x.arc(X, Y, names ? 15 : 24, 0, TAU); x.fill(); x.shadowBlur = 0;
  }
  /** Broken glass: a star where it hit, long splits, scuffs. */
  crack(x) {
    let k = this.cracked; const r = () => { k = (k * 16807) % 2147483647; return k / 2147483647; }, X = 120 + r() * 280, Y = 200 + r() * 500; x.save(); x.lineCap = 'round'; for (let i = 0; i < 17; i++) { let a = i / 17 * TAU + r() * 0.3, px = X, py = Y; x.beginPath(); x.moveTo(px, py); const n = 4 + r() * 7 | 0; for (let j = 0; j < n; j++) { const l = 20 + r() * 70; a += (r() - 0.5) * 0.7; px += Math.cos(a) * l; py += Math.sin(a) * l; x.lineTo(px, py); } x.lineWidth = 1.5 + r() * 2.5; x.strokeStyle = `rgba(226,238,248,${0.4 + r() * 0.5})`; x.stroke(); }
    for (const R1 of [28, 62, 118]) { x.beginPath(); for (let i = 0; i <= 17; i++) { const a = i / 17 * TAU, q = R1 * (0.75 + r() * 0.5); x[i ? 'lineTo' : 'moveTo'](X + Math.cos(a) * q, Y + Math.sin(a) * q); } x.lineWidth = 1.6; x.strokeStyle = 'rgba(226,238,248,.45)'; x.stroke(); } x.fillStyle = 'rgba(0,0,0,.75)'; for (let i = 0; i < 3; i++) x.fillRect(0, r() * H, W, 4 + r() * 22); for (let i = 0; i < 60; i++) { const a = r() * W, b = r() * H; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 14 + r() * 60, b + (r() - 0.5) * 24); x.lineWidth = 1 + r() * 2; x.strokeStyle = `rgba(200,205,210,${0.1 + r() * 0.25})`; x.stroke(); } x.restore();
  }
}

// ---- the thing itself -----------------------------------------------------------
/** Glass over the screen: almost clear, but it takes the lamps going over like any other glass on the bike. */
function glass() {
  const m = new THREE.MeshPhysicalMaterial({ color: '#000000', metalness: 0, roughness: 0.17, clearcoat: 0.6, clearcoatRoughness: 0.10, transparent: true, depthWrite: false, premultipliedAlpha: true, envMapIntensity: 0.55 }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, .05);').replace('#include <premultiplied_alpha_fragment>', ''); }; m.customProgramCacheKey = () => 'phoneglass'; return m;
}
const rounded = (w, h, r) => { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return s; };
/** Flat plate with rounded corners and the screen's own coordinates on it. */
const plate = (w, h, r) => { const g = new THREE.ShapeGeometry(rounded(w, h, r), 10), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5); return g; };

/** Reads a phone .glb. Returns it upright, screen toward +z, LONG metres tall, centred: { group, w, h, d, face: { w, h, z, x, y } }. */
export async function loadPhone(bytes) {
  const d = new DataView(bytes); if (bytes.byteLength < 20 || d.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file'); const g = await glbLoader().parseAsync(bytes.slice(0), ''), src = g.scene; src.updateMatrixWorld(true); const meshes = []; let tris = 0;
  src.traverse((o) => { if (o.isMesh) { const q = o.geometry.clone().applyMatrix4(o.matrixWorld); if (!q.attributes.normal) q.computeVertexNormals(); q.computeBoundingBox(); meshes.push({ q, m: o.material, name: `${[o.material].flat().map((m) => m.name).join(' ')} ${o.name}` }); tris += (q.index ? q.index.count : q.attributes.position.count) / 3; } }); if (!meshes.length) throw new Error('no meshes in this file');
  const all = new THREE.Box3(); for (const m of meshes) all.union(m.q.boundingBox); const e = all.getSize(new THREE.Vector3()).toArray(), mid = all.getCenter(new THREE.Vector3()), ax = [0, 1, 2].sort((a, b) => e[b] - e[a]), [L, A, D] = ax; if (!(e[D] > 0) || e[L] / e[A] > 4 || e[L] / e[D] < 2.5) throw new Error('this does not look like a phone');
  const scr = meshes.filter((m) => /screen|display|lcd|oled/i.test(m.name) && !/protector|glass/i.test(m.name)).sort((a, b) => b.q.boundingBox.getSize(new THREE.Vector3()).length() - a.q.boundingBox.getSize(new THREE.Vector3()).length())[0], unit = (i, s = 1) => new THREE.Vector3().setComponent(i, s);
  // front: the side the screen is on. Top: up if it stands, else away from the viewer, as files that lie flat are drawn.
  const front = scr ? Math.sign(scr.q.boundingBox.getCenter(new THREE.Vector3()).getComponent(D) - mid.getComponent(D)) || 1 : 1, Z = unit(D, front), Y = unit(L, L === 2 ? -1 : 1), X = Y.clone().cross(Z), k = LONG / e[L], M = new THREE.Matrix4().makeBasis(X, Y, Z).transpose().multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z)).premultiply(new THREE.Matrix4().makeScale(k, k, k));
  const out = new THREE.Group(); let face = null; for (const m of meshes) { m.q.applyMatrix4(M); m.q.computeBoundingBox(); if (m === scr) { const b = m.q.boundingBox; face = { w: b.max.x - b.min.x, h: b.max.y - b.min.y, x: (b.max.x + b.min.x) / 2, y: (b.max.y + b.min.y) / 2, z: b.max.z }; } out.add(new THREE.Mesh(m.q, m.m)); }
  const w = e[A] * k, h = LONG, dp = e[D] * k; face ||= { w: w * 0.93, h: h * 0.96, x: 0, y: 0, z: dp / 2 }; const a = g.asset?.extras || {}; return { group: out, w, h, d: dp, face, tris, live: !!scr, author: a.author, license: a.license, title: a.title, source: a.source };
}

export class Phone {
  /** bars: the group that turns with the handlebar; inv: takes bike space into it. */
  constructor(bars, inv) {
    this.screen = new Screen(); this.glass = glass(); this.root = new THREE.Group(); this.root.matrixAutoUpdate = true; bars.add(this.root); this.inv = inv; this.cradle = new THREE.Group(); this.root.add(this.cradle);
    this.arm = new THREE.Group(); this.root.add(this.arm); this.set(null);
  }
  static slab() { const w = 0.0715, h = LONG, d = 0.0082, g = new THREE.ExtrudeGeometry(rounded(w - 0.002, h - 0.002, 0.010), { depth: d - 0.002, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 3, curveSegments: 12 }); g.translate(0, 0, -d / 2 + 0.001); const o = new THREE.Group(); o.add(new THREE.Mesh(g, MAT.satin)); return { group: o, w, h, d, face: { w: w - 0.004, h: h - 0.004, x: 0, y: 0, z: d / 2 }, slab: true }; }
  /** A phone from loadPhone, or null for the plain slab. */
  set(m) {
    this.cradle.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); this.cradle.clear(); const p = this.model = m || Phone.slab(), f = p.face; this.cradle.add(p.group);
    const lit = new THREE.Mesh(plate(f.w, f.h, Math.min(f.w, f.h) * 0.11), this.screen.mat), over = new THREE.Mesh(plate(p.w * 0.985, p.h * 0.99, p.w * 0.12), this.glass); lit.position.set(f.x, f.y, f.z + 0.00035); over.position.set(0, 0, Math.max(f.z, p.d / 2) + 0.0009); lit.renderOrder = 1; over.renderOrder = 6; this.cradle.add(lit, over); this.build(p);
    this.place();
  }
  /** The mount: a ring clamped round the fork tube, a short arm between two ball joints, a damped head, and four claws that hold the phone by its edges. */
  build(p) {
    const { clamp: metal, matte, black, rubber, alloy } = MAT, B = this.black ||= new THREE.MeshStandardMaterial({ color: '#0e0f11', metalness: 0.75, roughness: 0.46 }), add = (g, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; }, c = this.cradle, back = -p.d / 2;
    const bar = (w, h, d, r = 0.002) => { const g = new THREE.ExtrudeGeometry(rounded(w, h, Math.min(r, w / 2.01, h / 2.01)), { depth: d - 0.001, bevelSize: 0.0005, bevelThickness: 0.0005, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -d / 2 + 0.0005); return g; };
    add(c, bar(0.050, 0.060, 0.007, 0.012), B, 0, -0.004, back - 0.0050); add(c, bar(0.040, 0.046, 0.0016, 0.010), rubber, 0, -0.004, back - 0.0008);
    for (const s of [-1, 1]) for (const y of [0.018, -0.030]) { const reach = p.w / 2 - 0.018; add(c, bar(reach, 0.0085, 0.0045), B, s * (0.018 + reach / 2), y, back - 0.0052); add(c, bar(0.0036, 0.011, p.d + 0.0092, 0.0016), B, s * (p.w / 2 + 0.0020), y, -0.0022); add(c, bar(0.0044, 0.011, 0.0022, 0.001), B, s * (p.w / 2 - 0.0006), y, p.d / 2 + 0.0014); add(c, bar(0.0012, 0.009, p.d, 0.0005), rubber, s * (p.w / 2 + 0.0002), y, 0); }
    // vibration damper: two plates with rubber between, four small bolts
    const cyl = (r, h, n = 28) => { const g = new THREE.CylinderGeometry(r, r, h, n); g.rotateX(Math.PI / 2); return g; }; add(c, cyl(0.0165, 0.004), B, 0, -0.004, back - 0.0105); add(c, cyl(0.0145, 0.005), rubber, 0, -0.004, back - 0.0150); add(c, cyl(0.0165, 0.004), B, 0, -0.004, back - 0.0195); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.785; add(c, cyl(0.0019, 0.016, 10), alloy, Math.cos(a) * 0.0125, -0.004 + Math.sin(a) * 0.0125, back - 0.0145); }
    add(c, new THREE.SphereGeometry(0.0085, 20, 14), B, 0, -0.004, back - 0.0270); this.ball = new THREE.Vector3(0, -0.004, back - 0.0270);
  }
  /** Put it where the sliders say, and stretch the arm to meet it, so nothing ever floats. */
  place() {
    const o = [T.phoneOffsetX, T.phoneOffsetY, T.phoneOffsetZ], D = Math.PI / 180, at = new THREE.Matrix4().compose(new THREE.Vector3(-0.166 + o[0], 1.015 + o[1], -0.386 + o[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler((-44 + T.phonePitch) * D, (15 + T.phoneYaw) * D, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)).premultiply(this.inv); at.decompose(this.cradle.position, this.cradle.quaternion, this.cradle.scale); this.cradle.updateMatrix();
    const key = [...o, T.phonePitch, T.phoneYaw, this.model.d].join(); if (key === this.was) return; this.was = key; const g = this.arm; g.traverse((x) => x.geometry?.dispose()); g.clear(); const B = this.black, add = (geo, m) => { const x = new THREE.Mesh(geo, m); g.add(x); return x; }, UP = new THREE.Vector3(0, 1, 0);
    const rod = (a, b, r, m, r2 = r, n = 20) => { const d = b.clone().sub(a), x = add(new THREE.CylinderGeometry(r2, r, d.length(), n), m); x.position.copy(a).addScaledVector(d, 0.5); x.quaternion.setFromUnitVectors(UP, d.normalize()); return x; };
    // round the left fork tube, just under the top clamp. The tube runs along y here.
    const F = new THREE.Vector3(-0.108, -0.052, -0.026), foot = F.clone().add(new THREE.Vector3(-0.042, 0.004, -0.006)), top = this.ball.clone().applyMatrix4(this.cradle.matrix), ring = add(new THREE.CylinderGeometry(0.0335, 0.0335, 0.018, 40), B); ring.position.copy(F); const ear = add(new THREE.BoxGeometry(0.020, 0.016, 0.018), B); ear.position.copy(F).add(new THREE.Vector3(-0.036, 0, -0.004)); for (const z of [-0.006, 0.006]) rod(F.clone().add(new THREE.Vector3(-0.036, -0.0095, z - 0.004)), F.clone().add(new THREE.Vector3(-0.036, 0.0095, z - 0.004)), 0.0026, MAT.alloy, 0.0026, 6);
    const b0 = add(new THREE.SphereGeometry(0.0095, 20, 14), B); b0.position.copy(foot).add(new THREE.Vector3(0, 0.012, 0)); rod(foot, b0.position, 0.006, B); const d = top.clone().sub(b0.position), L = d.length(); rod(b0.position, top, 0.0072, B); const mid = b0.position.clone().addScaledVector(d, 0.5); d.normalize(); rod(b0.position.clone().addScaledVector(d, -0.004), b0.position.clone().addScaledVector(d, Math.min(0.012, L * 0.3)), 0.0118, B, 0.0100); rod(top.clone().addScaledVector(d, 0.004), top.clone().addScaledVector(d, -Math.min(0.012, L * 0.3)), 0.0112, B, 0.0095);
    const knob = new THREE.Vector3().crossVectors(d, new THREE.Vector3(1, 0, 0)).normalize(); if (knob.z < 0) knob.negate(); rod(mid.clone().addScaledVector(knob, 0.004), mid.clone().addScaledVector(knob, 0.0165), 0.0062, B, 0.0072, 12); rod(mid.clone().addScaledVector(knob, 0.0165), mid.clone().addScaledVector(knob, 0.018), 0.0040, MAT.alloy, 0.0036, 6);
  }
  /** The same thing once more for the wreck, sharing every shape and the live screen. */
  twin() { const g = this.root.clone(); g.visible = true; return g; }
  get focus() { return this.screen.focus; }
  toggle() { const s = this.screen; s.focus = !s.focus; return s.focus; }
  smash(k) { this.screen.cracked = k ? 1 + (Math.random() * 1e6 | 0) : 0; this.screen.key = ''; this.screen.wait = 0; }
  update(st, S, dt, exposure) { this.root.visible = T.phone; if (!T.phone) return; this.screen.draw(st, S, dt); this.screen.mat.color.setScalar((1.35 + 0.35 * this.screen.glow) / exposure); }
}
