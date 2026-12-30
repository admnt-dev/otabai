// ---------------------------------------------------------------------------
// The shapes of the traffic: kei cars, saloons, vans, SUVs and two box trucks.
// No brands, no badges. Each body is lofted through a few cross-sections, so the
// outline is clean and one vehicle costs well under a thousand triangles. Every
// kind is one mesh, drawn for all vehicles of that kind in a single call.
//
// Space: x right, y up, -z ahead, the middle of the vehicle on the road at 0,0,0.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

/** What a surface is, read by the shader. */
export const PAINT = 0, GLASS = 1, BLACK = 2, TAIL = 3, HEAD = 4, BLINK_L = 5, BLINK_R = 6, PLATE = 7, BOX = 8, RIM = 9, STOP = 10, GREY = 11, TEX = 12, TYRE = 13, RED = 14, BLUE = 15;

class Builder {
  constructor() { this.p = []; this.n = []; this.k = []; this.pin = []; }
  tri(a, b, c, k, na, nb, nc, pin) { for (const [v, m] of [[a, na], [b, nb], [c, nc]]) { this.p.push(...v); this.n.push(...m); this.k.push(k); this.pin.push(...(pin || [0, 0, 0, 0])); } }
  quad(a, b, c, d, k, n, pin) { if (!n) { const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]); n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l); } this.tri(a, b, c, k, n, n, n, pin); this.tri(a, c, d, k, n, n, n, pin); }
  box(x, y, z, w, h, l, k, pin) {
    const [a, b] = [x - w / 2, x + w / 2], [c, d] = [y - h / 2, y + h / 2], [e, f] = [z - l / 2, z + l / 2];
    this.quad([a, c, f], [b, c, f], [b, d, f], [a, d, f], k, [0, 0, 1], pin); this.quad([b, c, e], [a, c, e], [a, d, e], [b, d, e], k, [0, 0, -1], pin); this.quad([b, c, f], [b, c, e], [b, d, e], [b, d, f], k, [1, 0, 0], pin);
    this.quad([a, c, e], [a, c, f], [a, d, f], [a, d, e], k, [-1, 0, 0], pin); this.quad([a, d, f], [b, d, f], [b, d, e], [a, d, e], k, [0, 1, 0], pin); this.quad([a, c, e], [b, c, e], [b, c, f], [a, c, f], k, [0, -1, 0], pin);
  }
  /** A lamp: a flat plate that is never drawn thinner than it can be seen. back: 1 faces the rear, -1 the front. */
  lamp(x, y, z, w, h, k, back = 1) { const pin = [x, y, z, 1], a = x - w / 2, b = x + w / 2, c = y - h / 2, d = y + h / 2; if (back > 0) this.quad([a, c, z], [b, c, z], [b, d, z], [a, d, z], k, [0, 0, 1], pin); else this.quad([b, c, z], [a, c, z], [a, d, z], [b, d, z], k, [0, 0, -1], pin); }
  wheel(x, z, r, w) {
    const N = 16, pin = [r, z, r, 2], o = Math.sign(x), a = x + o * w / 2, b = x - o * w / 2, P = (i, q, R) => [q, r + Math.sin(i / N * 6.2832) * R, z + Math.cos(i / N * 6.2832) * R];
    for (let i = 0; i < N; i++) {
      const n = (j) => [0, Math.sin(j / N * 6.2832), Math.cos(j / N * 6.2832)], q = [P(i, a, r), P(i + 1, a, r), P(i + 1, b, r), P(i, b, r)]; this.tri(q[0], q[1], q[2], BLACK, n(i), n(i + 1), n(i + 1), pin); this.tri(q[0], q[2], q[3], BLACK, n(i), n(i + 1), n(i), pin);
      this.quad(P(i, a, r), P(i + 1, a, r), P(i + 1, a, r * 0.66), P(i, a, r * 0.66), BLACK, [o, 0, 0], pin); this.tri(P(i, a - o * 0.015, r * 0.66), P(i + 1, a - o * 0.015, r * 0.66), [a - o * 0.05, r, z], i % 4 < 3 ? RIM : BLACK, [o, 0, 0], [o, 0, 0], [o, 0, 0], pin);
    }
  }
  /** The dark opening a wheel stands in, drawn on the side of the body. */
  arch(x, z, r) { const N = 14, o = Math.sign(x), P = (i) => [x, Math.max(0.17, r + Math.sin(i / N * 6.2832) * r * 1.17), z + Math.cos(i / N * 6.2832) * r * 1.17]; for (let i = 0; i < N; i++) this.tri([x, r, z], P(i), P(i + 1), BLACK, [o, 0, 0], [o, 0, 0], [o, 0, 0]); }
  /**
   * Skin over cross-sections. Each: [metres from the nose, half width, floor, belt height, half width of the top, top edge, crown, side of the next panel, top of the next panel].
   * Side and top: 0 paint, 1 glass, 2 black.
   */
  loft(st, L, kind = [PAINT, GLASS, BLACK]) {
    const ring = st.map(([x, w, y0, yb, wt, yt, yc]) => [[w * 0.93, y0], [w, y0 + (yb - y0) * 0.42], [w * 0.985, yb], [wt, yt], [wt * 0.55, yt + (yc - yt) * 0.75], [0, yc]].map(([a, b]) => [a, b, x - L / 2])), R = ring[0].length;
    const z0 = [0, 0, 0]; for (const o of [1, -1]) for (let j = 0; j < R - 1; j++) for (let i = 0; i < ring.length - 1; i++) { const k = kind[(j < 2 ? 0 : j < 3 ? st[i][7] : st[i][8]) || 0], m = (p) => [p[0] * o, p[1], p[2]], a = m(ring[i][j]), b = m(ring[i][j + 1]), c = m(ring[i + 1][j]), d = m(ring[i + 1][j + 1]); if (o > 0) { this.tri(c, a, b, k, z0, z0, z0); this.tri(c, b, d, k, z0, z0, z0); } else { this.tri(a, c, d, k, z0, z0, z0); this.tri(a, d, b, k, z0, z0, z0); } }
    for (const [i, z] of [[0, -1], [ring.length - 1, 1]]) { const c = [0, (ring[i][0][1] + ring[i][R - 1][1]) / 2, ring[i][0][2]], n = [0, 0, z]; for (const o of [1, -1]) for (let j = 0; j < R; j++) { const a = ring[i][j], b = j < R - 1 ? ring[i][j + 1] : [0, ring[i][0][1], a[2]]; if (j < R - 1) this.tri(c, [a[0] * o, a[1], a[2]], [b[0] * o, b[1], b[2]], PAINT, n, n, n); else this.tri(c, [ring[i][0][0] * o, ring[i][0][1], a[2]], b, PAINT, n, n, n); } }
    // the underside, so nothing shows through from a low camera
    const w = st[2][1] * 0.9; this.quad([-w, st[2][2], -L / 2 + 0.1], [w, st[2][2], -L / 2 + 0.1], [w, st[2][2], L / 2 - 0.1], [-w, st[2][2], L / 2 - 0.1], BLACK, [0, -1, 0]);
  }
  /** Panels that carry no normal of their own get one here: rounded where faces nearly agree, sharp where they do not. */
  smooth() {
    const P = this.p, N = this.n, F = [], at = new Map(), key = (i) => `${Math.round(P[i] * 500)},${Math.round(P[i + 1] * 500)},${Math.round(P[i + 2] * 500)}`;
    for (let i = 0; i < P.length; i += 9) { if (N[i] || N[i + 1] || N[i + 2]) { F.push(null); continue; } const u = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]], v = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1, cx = (P[i] + P[i + 3] + P[i + 6]) / 3, s = n[0] / l * cx * 1.5 + n[1] / l * ((P[i + 1] + P[i + 4] + P[i + 7]) / 3 - 0.7) < 0 ? -1 : 1; n = n.map((x) => x * s); F.push({ n, u: n.map((x) => x / l) }); for (const k of [0, 3, 6]) { const q = key(i + k); if (!at.has(q)) at.set(q, []); at.get(q).push(F[F.length - 1]); } }
    F.forEach((f, t) => { if (f) for (const k of [0, 3, 6]) { const s = [0, 0, 0]; for (const o of at.get(key(t * 9 + k))) if (o.u[0] * f.u[0] + o.u[1] * f.u[1] + o.u[2] * f.u[2] > 0.80) for (let q = 0; q < 3; q++) s[q] += o.n[q]; const l = Math.hypot(...s) || 1; for (let q = 0; q < 3; q++) N[t * 9 + k + q] = s[q] / l; } });
  }
  done() { this.smooth(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.k, 1)); g.setAttribute('aPin', new THREE.Float32BufferAttribute(this.pin, 4)); return g; }
}

/** Lamps, plate, mirrors and wheels every car has. o: { L, w, y: tail lamp height, tw, th: its size, hy: head lamp height, r: wheel radius, f, b: axles from nose and tail, my, mz: mirrors } */
function dressCar(b, o) {
  const z = o.L / 2, W = o.w;
  for (const s of [-1, 1]) {
    const x = s * (W - o.tw / 2 - 0.05); b.lamp(x, o.y, z + 0.012, o.tw, o.th, TAIL); b.lamp(s * (W - 0.10), o.y - o.th / 2 - 0.045, z + 0.014, 0.12, 0.07, s < 0 ? BLINK_L : BLINK_R);
    b.lamp(s * (W - 0.25), o.hy, -z - 0.004 + (o.hz || 0), 0.30, 0.12, HEAD, -1); b.lamp(s * (W - 0.13), o.hy - 0.13, -z - 0.002 + (o.hz || 0), 0.14, 0.06, s < 0 ? BLINK_L : BLINK_R, -1);
    b.box(s * (W + 0.07), o.my, -z + o.mz, 0.15, 0.11, 0.09, BLACK); b.box(s * (W + 0.10), o.my - 0.03, -z + o.mz + 0.005, 0.10, 0.02, 0.10, s < 0 ? BLINK_L : BLINK_R);
    for (const q of [-z + o.f, z - o.b]) { b.arch(s * (W + 0.004), q, o.r); b.wheel(s * (W - 0.095), q, o.r, 0.21); }
    for (const q of o.pillars || []) b.box(s * (W * 0.86), o.belt + 0.2, -z + q, 0.03, 0.44, 0.07, BLACK);
  }
  b.quad([-0.17, o.py - 0.055, z + 0.016], [0.17, o.py - 0.055, z + 0.016], [0.17, o.py + 0.055, z + 0.016], [-0.17, o.py + 0.055, z + 0.016], PLATE, [0, 0, 1]);
  b.box(0, 0.33, z - 0.02, W * 1.6, 0.13, 0.09, BLACK); b.box(0, 0.36, -z + 0.03, W * 1.25, 0.15, 0.09, BLACK); if (o.stop) b.lamp(0, o.stop[0], z - o.stop[1], 0.30, 0.03, STOP);
}
const car = (L, w, st, o) => { const b = new Builder(); b.loft(st, L); dressCar(b, { L, w, ...o }); return b.done(); };

const saloon = () => car(4.62, 0.89, [
  [0, 0.68, 0.30, 0.54, 0.58, 0.60, 0.63], [0.13, 0.80, 0.22, 0.62, 0.66, 0.70, 0.73], [0.60, 0.87, 0.19, 0.71, 0.72, 0.80, 0.85], [1.38, 0.89, 0.19, 0.85, 0.74, 0.91, 0.96, 1, 1], [2.10, 0.89, 0.19, 0.89, 0.58, 1.36, 1.41, 1, 0], [2.75, 0.89, 0.19, 0.90, 0.58, 1.41, 1.45, 1, 0], [3.40, 0.89, 0.19, 0.91, 0.57, 1.36, 1.40, 0, 1],
  [4.02, 0.88, 0.21, 0.93, 0.66, 1.00, 1.03], [4.46, 0.86, 0.25, 0.93, 0.68, 0.98, 1.00], [4.62, 0.80, 0.31, 0.86, 0.66, 0.90, 0.92]], { y: 0.79, tw: 0.36, th: 0.13, hy: 0.62, hz: 0.03, r: 0.32, f: 0.90, b: 0.98, my: 0.98, mz: 1.62, py: 0.60, belt: 0.9, pillars: [2.78], stop: [1.08, 0.78] });
const kei = () => car(3.40, 0.735, [
  [0, 0.62, 0.28, 0.66, 0.56, 0.72, 0.75], [0.10, 0.70, 0.20, 0.76, 0.62, 0.84, 0.87], [0.52, 0.735, 0.18, 0.90, 0.64, 0.95, 0.99, 1, 1], [0.98, 0.735, 0.18, 0.93, 0.56, 1.60, 1.64, 1, 0], [1.70, 0.735, 0.18, 0.94, 0.57, 1.69, 1.73, 1, 0], [2.95, 0.735, 0.18, 0.95, 0.56, 1.67, 1.71, 1, 0], [3.28, 0.73, 0.20, 0.95, 0.56, 1.60, 1.65, 0, 1], [3.38, 0.72, 0.24, 0.94, 0.62, 1.00, 1.02], [3.40, 0.71, 0.27, 0.90, 0.60, 0.95, 0.97]],
  { y: 0.84, tw: 0.15, th: 0.28, hy: 0.70, hz: 0.03, r: 0.28, f: 0.62, b: 0.55, my: 1.05, mz: 0.92, py: 0.56, belt: 0.95, pillars: [1.72, 2.7], stop: [1.60, 0.10] });
const van = () => car(4.84, 0.93, [
  [0, 0.76, 0.32, 0.74, 0.66, 0.80, 0.83], [0.10, 0.86, 0.24, 0.86, 0.74, 0.96, 1.00], [0.42, 0.92, 0.21, 1.02, 0.78, 1.12, 1.16, 1, 1], [1.08, 0.93, 0.21, 1.10, 0.72, 1.90, 1.95, 1, 0], [2.2, 0.93, 0.21, 1.11, 0.73, 1.99, 2.04, 1, 0], [4.3, 0.93, 0.21, 1.11, 0.73, 1.98, 2.03, 1, 0], [4.72, 0.92, 0.23, 1.11, 0.72, 1.92, 1.97, 0, 1], [4.82, 0.90, 0.28, 1.08, 0.78, 1.14, 1.16], [4.84, 0.89, 0.32, 1.02, 0.76, 1.08, 1.10]],
  { y: 0.98, tw: 0.15, th: 0.42, hy: 0.78, hz: 0.03, r: 0.33, f: 0.82, b: 0.95, my: 1.22, mz: 0.95, py: 0.72, belt: 1.12, pillars: [1.65, 2.9, 4.2], stop: [1.93, 0.09] });
const suv = () => car(4.66, 0.92, [
  [0, 0.76, 0.38, 0.74, 0.66, 0.82, 0.85], [0.14, 0.87, 0.30, 0.84, 0.74, 0.94, 0.97], [0.62, 0.92, 0.28, 0.94, 0.78, 1.02, 1.06], [1.30, 0.92, 0.28, 1.00, 0.78, 1.07, 1.12, 1, 1], [1.98, 0.92, 0.28, 1.03, 0.66, 1.60, 1.64, 1, 0], [2.9, 0.92, 0.28, 1.05, 0.66, 1.67, 1.71, 1, 0], [4.05, 0.92, 0.28, 1.06, 0.64, 1.62, 1.66, 1, 1], [4.50, 0.90, 0.31, 1.06, 0.74, 1.12, 1.14], [4.66, 0.87, 0.36, 0.98, 0.72, 1.02, 1.04]],
  { y: 0.94, tw: 0.44, th: 0.11, hy: 0.80, hz: 0.04, r: 0.37, f: 0.90, b: 0.98, my: 1.16, mz: 1.60, py: 0.66, belt: 1.06, pillars: [2.72, 3.62], stop: [1.63, 0.56] });

/** A cab-over lorry with a plain box. L, H: length and height over all, W: half width of the box. */
function lorry(L, H, W, r, axles) {
  const b = new Builder(), z = L / 2, c = L > 9 ? 2.1 : 1.72, cw = Math.min(W, 1.12), ch = L > 9 ? 2.75 : 2.22, y0 = 0.42;
  b.loft([[0, cw * 0.93, y0, 1.02, cw * 0.88, 1.10, 1.12, 1, 1], [0.05, cw * 0.98, y0 - 0.04, 1.14, cw * 0.92, 1.22, 1.24, 1, 1], [0.30, cw, y0 - 0.04, 1.18, cw * 0.88, ch - 0.16, ch - 0.12, 1, 0], [0.75, cw, y0 - 0.04, 1.18, cw * 0.88, ch - 0.02, ch, 1, 0], [c * 0.72, cw, y0 - 0.04, 1.18, cw * 0.88, ch - 0.02, ch, 0, 0], [c, cw * 0.99, y0 - 0.02, 1.18, cw * 0.88, ch - 0.03, ch - 0.01]].map((s) => s), L);
  const l = L - c - 0.12, m = z - l / 2, y1 = r * 2 + 0.16; b.box(0, (y1 + H) / 2, m, W * 2, H - y1, l, BOX);
  // frame of the box: corner posts and roof rail, a little proud, then the doors
  for (const s of [-1, 1]) { b.box(s * (W - 0.03), (y1 + H) / 2, z - 0.03, 0.09, H - y1 + 0.02, 0.09, GREY); b.box(s * W, H - 0.03, m, 0.05, 0.08, l, GREY); b.box(s * W, y1 + 0.03, m, 0.05, 0.10, l, GREY); b.box(s * 0.10, (y1 + H) / 2, z + 0.02, 0.03, H - y1 - 0.25, 0.03, GREY); b.box(s * (W * 0.62), (y1 + H) / 2, z + 0.02, 0.03, H - y1 - 0.25, 0.03, GREY); }
  b.box(0, (y1 + H) / 2, z + 0.004, 0.02, H - y1 - 0.12, 0.012, BLACK); b.box(0, H - 0.02, z, W * 2, 0.07, 0.07, GREY); b.box(0, y1 - 0.16, m - 0.1, 0.8, 0.22, l, BLACK); b.box(0, 0.52, z - 0.10, W * 1.9, 0.12, 0.08, GREY); b.box(0, 0.80, z - 0.06, W * 1.9, 0.18, 0.06, BLACK);
  for (const s of [-1, 1]) {
    b.lamp(s * (W - 0.30), 0.80, z + 0.004, 0.32, 0.14, TAIL); b.lamp(s * (W - 0.09), 0.80, z + 0.005, 0.12, 0.14, s < 0 ? BLINK_L : BLINK_R); b.lamp(s * (W - 0.08), H - 0.12, z + 0.035, 0.07, 0.05, TAIL);
    b.lamp(s * (cw - 0.24), 0.72, -z - 0.012, 0.30, 0.16, HEAD, -1); b.lamp(s * (cw - 0.09), 0.92, -z - 0.010 + 0.01, 0.10, 0.12, s < 0 ? BLINK_L : BLINK_R, -1); b.box(s * (cw + 0.16), 1.72, -z + 0.18, 0.16, 0.42, 0.10, BLACK); b.box(s * (cw + 0.05), 1.9, -z + 0.2, 0.2, 0.03, 0.03, BLACK);
    for (const a of axles) { if (a < c) b.arch(s * (cw + 0.004), -z + a, r); b.wheel(s * ((a < c ? cw : W) - 0.14), -z + a, r, a < c ? 0.24 : 0.42); }
    for (const y of [0.56, 0.78]) b.box(s * (W - 0.05), y, -z + (axles[0] + axles[1]) / 2 + 0.1, 0.03, 0.07, axles[1] - axles[0] - r * 2 - 0.7, GREY);
    for (let q = -z + c + 0.5; q < z; q += 2.4) b.box(s * (W + 0.03), y1 + 0.03, q, 0.02, 0.05, 0.10, s < 0 ? BLINK_L : BLINK_R);
  }
  b.box(0, 0.62, -z + 0.03, cw * 1.8, 0.34, 0.10, GREY); b.quad([-0.20, 0.50, z + 0.03], [0.20, 0.50, z + 0.03], [0.20, 0.61, z + 0.03], [-0.20, 0.61, z + 0.03], PLATE, [0, 0, 1]); return b.done();
}

/** L, W, H: the solid body in metres, mirrors left out: this is what you can hit. lamp: where its light leaves for the road [x, y]. */
export const KINDS = [
  { id: 'saloon', L: 4.62, W: 1.78, H: 1.45, lamp: [0.66, 0.79], share: 0.34, build: saloon },
  { id: 'kei', L: 3.40, W: 1.47, H: 1.73, lamp: [0.60, 0.84], share: 0.22, build: kei },
  { id: 'van', L: 4.84, W: 1.86, H: 2.04, lamp: [0.80, 0.98], share: 0.20, build: van },
  { id: 'suv', L: 4.66, W: 1.84, H: 1.71, lamp: [0.65, 0.94], share: 0.24, build: suv },
  { id: 'truck', L: 6.90, W: 2.12, H: 3.05, lamp: [0.76, 0.80], heavy: true, build: () => lorry(6.90, 3.05, 1.06, 0.41, [1.02, 5.15]) },
  { id: 'lorry', L: 11.40, W: 2.46, H: 3.72, lamp: [0.93, 0.80], heavy: true, build: () => lorry(11.40, 3.72, 1.23, 0.49, [1.30, 7.9, 9.15]) },
];
const PAINTS = [[0.50, 0.51, 0.51], [0.50, 0.51, 0.51], [0.30, 0.31, 0.32], [0.30, 0.31, 0.32], [0.018, 0.019, 0.021], [0.018, 0.019, 0.021], [0.075, 0.08, 0.088], [0.012, 0.026, 0.075], [0.105, 0.008, 0.010], [0.24, 0.21, 0.165], [0.030, 0.055, 0.060], [0.055, 0.028, 0.018]];
const CABS = [[0.60, 0.61, 0.61], [0.60, 0.61, 0.61], [0.025, 0.06, 0.15], [0.30, 0.31, 0.32], [0.16, 0.014, 0.014], [0.05, 0.16, 0.12]];
/** The drawn cars, or those of a pack, always with the drawn lorries among them. */
export const fleet = (pack) => { const l = pack ? [...pack, ...KINDS.filter((k) => k.heavy)] : KINDS, find = (re, id) => l.find((k) => !k.heavy && re.test(k.id)) || KINDS.find((k) => k.id === id); return [...l, cruiser(find(/^suv/, 'suv'), 'open'), cruiser(find(/^sedan|^saloon/, 'saloon'), 'shuto'), cruiser(find(/^wagon/, 'saloon'), 'bahn')]; };
/** Any car, with a light bar on its roof, flashers front and back, and paint that belongs to nobody. */
function cruiser(k, map) {
  const dress = (g) => {
    const p = g.attributes.position, b = new Builder(); let z = 0, n = 0, back = 0, front = 0; for (let i = 0; i < p.count; i++) { const y = p.getY(i), q = p.getZ(i); if (y > k.H - 0.07) { z += q; n++; } if (y > 0.5 && y < 0.8 && Math.abs(p.getX(i)) < 0.45) { back = Math.max(back, q); front = Math.min(front, q); } } z = z / Math.max(1, n) - 0.12; const y = k.H + 0.035, w = map === 'shuto' ? 0.50 : 0.56;
    b.box(0, y, z, w * 2 + 0.06, 0.035, 0.30, BLACK); b.box(0, y + 0.065, z, 0.16, 0.10, 0.24, BLACK); for (const s of [-1, 1]) { const c = s < 0 ? RED : BLUE; b.box(s * (w / 2 + 0.05), y + 0.07, z, w - 0.12, 0.105, 0.27, c); b.box(s * w * 0.9, k.H, z, 0.04, 0.06, 0.2, BLACK); for (const [q, d] of [[back + 0.012, 1], [front - 0.012, -1]]) b.lamp(s * 0.36, 0.66, q, 0.17, 0.06, c, d); }
    const a = b.done(), N = p.count, M = a.attributes.position.count, out = new THREE.BufferGeometry(); for (const [name, size] of [['position', 3], ['normal', 3], ['aKind', 1], ['aPin', 4], ['aUv', 3]]) { const arr = new Float32Array((N + M) * size); if (g.attributes[name]) arr.set(g.attributes[name].array.subarray(0, N * size)); if (a.attributes[name]) arr.set(a.attributes[name].array, N * size); out.setAttribute(name, new THREE.BufferAttribute(arr, size)); }
    const ix = g.index ? Array.from(g.index.array) : Array.from({ length: N }, (_, i) => i); for (let i = 0; i < M; i++) ix.push(N + i); out.setIndex(ix); return out;
  };
  return { ...k, id: 'cruiser-' + map, cop: map, share: 0, H: k.H, ...(k.pack ? { near: dress(k.near), far: dress(k.far) } : { build: () => dress(k.build()) }) };
}
/** Paint numbers over 1.5 mean a cruiser: the shader works out where the white goes. */
export const COAT = { open: [2, 0, 0], shuto: [3, 0, 0], bahn: [4, 0, 0] };
export const paintFor = (kind, r) => (kind.cop ? COAT[kind.cop] : kind.heavy ? CABS[Math.floor(r * CABS.length)] : PAINTS[Math.floor(r * PAINTS.length)]);
