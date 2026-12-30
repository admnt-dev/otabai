// Swept and boxed geometry, one chunk at a time, placed in road coordinates.
import * as THREE from 'three';
import * as R from './road.js';
import * as P from './scenery.js';
import { uv } from './signs.js';
import { CONCRETE, PANEL, METAL, SIGN, REFLECT, LAMP, TILE, PAINT, LED, STAIN, FLOOD, PAVE, TAR, WHITE, CHUNK, CON, WALL, STEEL, DARK, CREAM, WHITE_TILE, OLD } from './kinds.js';

export const MAX_BANDS = 5, MAX_MARKS = 6, MAX_CROSS = 2;
const LONG = new Set([CONCRETE, STAIN, PAINT]);      // these measure their texture along the profile, not by height

class Builder {
  constructor(e, s0, road = false) { this.e = e; this.s0 = s0; this.o = R.poseOn(e, s0); this.a = { position: [], normal: [], aR: [], aCol: [], aFx: [], aT: [] }; if (road) { this.a.aE = []; this.a.aP = []; this.a.aX = []; } this.ix = []; this.p = {}; }
  /** (s, d, up) in road space to chunk-local xyz. */
  at(s, d, up) {
    const p = R.poseOn(this.e, s, this.p), o = this.o, x = p.x + Math.cos(p.h) * d - o.x, z = p.z + Math.sin(p.h) * d - o.z, c = Math.cos(o.h), n = Math.sin(o.h);
    return [x * c + z * n, p.y - o.y + up, -x * n + z * c];
  }
  vert(s, d, h, n, col, kind, em, u, v) {
    const a = this.a; a.position.push(...this.at(s, d, h)); a.normal.push(...n); a.aR.push(s - this.s0, d, h); a.aCol.push(...col); a.aFx.push(kind, em, u, v); a.aT.push(this.p.h - this.o.h, R.curveOn(this.e, s));
    return a.position.length / 3 - 1;
  }
  quad(q, n, col, kind = 0, em = 0, uv = null) {
    const i = q.map(([s, d, h], k) => this.vert(s, d, h, n, col, kind, em, ...(uv ? uv[k] : [s - this.s0, Math.abs(n[2]) > 0.7 ? d : h])));
    this.ix.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  /** Box centred at (s, d), base at up: w across, h tall, l along. */
  box(s, d, up, w, h, l, col, kind = 0, em = 0) {
    const a = s - l / 2, b = s + l / 2, x = d - w / 2, y = d + w / 2, t = up + h;
    this.quad([[a, x, up], [a, y, up], [a, y, t], [a, x, t]], [-1, 0, 0], col, kind, em, [[x, up], [y, up], [y, t], [x, t]]); this.quad([[b, x, up], [b, y, up], [b, y, t], [b, x, t]], [1, 0, 0], col, kind, em, [[x, up], [y, up], [y, t], [x, t]]);
    this.quad([[a, x, up], [b, x, up], [b, x, t], [a, x, t]], [0, -1, 0], col, kind, em); this.quad([[a, y, up], [b, y, up], [b, y, t], [a, y, t]], [0, 1, 0], col, kind, em);
    this.quad([[a, x, t], [b, x, t], [b, y, t], [a, y, t]], [0, 0, 1], col, kind, em); this.quad([[a, x, up], [b, x, up], [b, y, up], [a, y, up]], [0, 0, -1], col, kind, em);
  }
  /** Pull a cross-section [[d, h], ...] along the road. shift(s) moves it sideways as it goes, side mirrors it. */
  sweep(prof, a, b, col, kind = 0, step = 10, shift = null, side = 1, em = 0) {
    const n = Math.max(1, Math.ceil((b - a) / step - 1e-6)); let len = 0;
    for (let j = 0; j < prof.length - 1; j++) {
      const [x0, h0] = prof[j], [x1, h1] = prof[j + 1], d0 = x0 * side, d1 = x1 * side, L = Math.hypot(d1 - d0, h1 - h0), nn = [0, -(h1 - h0) / L, (d1 - d0) / L], row = [], along = LONG.has(kind);
      for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n, o = shift ? shift(s) : 0; row.push(this.vert(s, o + d0, h0, nn, col, kind, em, s - this.s0, along ? len : h0), this.vert(s, o + d1, h1, nn, col, kind, em, s - this.s0, along ? len + L : h1)); }
      for (let i = 0; i < n; i++) { const k = i * 2; this.ix.push(row[k], row[k + 2], row[k + 3], row[k], row[k + 3], row[k + 1]); }
      len += L;
    }
  }
  /** A square beam that follows [[d, h], ...] in the plane across the road at s. t: thickness in that plane, l: along the road. */
  arch(s, pts, t, l, col, kind, em = 0) {
    const n = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; }), q = (i, k) => [pts[i][0] + n[i][0] * t / 2 * k, pts[i][1] + n[i][1] * t / 2 * k]; let u = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), A = q(i, -1), B = q(i, 1), C = q(i + 1, 1), D = q(i + 1, -1), a = s - l / 2, b = s + l / 2, m = [(n[i][0] + n[i + 1][0]) / 2, (n[i][1] + n[i + 1][1]) / 2], w = [[u, 0], [u, t], [u + L, t], [u + L, 0]], w2 = [[u, 0], [u, l], [u + L, l], [u + L, 0]];
      this.quad([[a, ...A], [a, ...B], [a, ...C], [a, ...D]], [-1, 0, 0], col, kind, em, w); this.quad([[b, ...A], [b, ...B], [b, ...C], [b, ...D]], [1, 0, 0], col, kind, em, w);
      this.quad([[a, ...B], [b, ...B], [b, ...C], [a, ...C]], [0, ...m], col, kind, em, w2); this.quad([[a, ...A], [b, ...A], [b, ...D], [a, ...D]], [0, -m[0], -m[1]], col, kind, em, w2); u += L;
    }
  }
  /** A sign face toward the rider: name of an atlas picture, middle at d, foot at y. */
  face(s, d, y, w, h, name, em = 1, kind = SIGN, back = true) {
    const [u0, v0, u1, v1] = uv(name); if (back) this.box(s + 0.075, d, y - 0.04, w + 0.08, h + 0.08, 0.1, [0.16, 0.17, 0.175], METAL);
    this.quad([[s, d - w / 2, y], [s, d + w / 2, y], [s, d + w / 2, y + h], [s, d - w / 2, y + h]], [-1, 0, 0], [1, 1, 1], kind, em, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  /** Round sign. */
  disc(s, d, y, r, name, em = 1) {
    const [u0, v0, u1, v1] = uv(name), N = 28, at = (k, q) => { const a = k / N * 6.28318, c = Math.cos(a) * q, n = Math.sin(a) * q; return this.vert(s, d + c * r, y + n * r, [-1, 0, 0], [1, 1, 1], SIGN, em, (u0 + u1) / 2 + c * (u1 - u0) * 0.475, (v0 + v1) / 2 + n * (v1 - v0) * 0.475); }, m = at(0, 0); let p = at(0, 1);
    for (let k = 1; k <= N; k++) { const q = at(k, 1); this.ix.push(m, p, q); p = q; } this.box(s + 0.05, d, y - r * 0.7, r * 1.4, r * 1.4, 0.05, [0.3, 0.3, 0.31], METAL);
  }
  geometry() { const g = new THREE.BufferGeometry(), size = { aFx: 4, aT: 2, aE: 4, aP: 4, aX: 4 }; for (const k in this.a) g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], size[k] || 3)); g.setIndex(this.ix); return g; }
}

// Cross-sections, x grows away from the road. Safety curb, then a sound wall that leans in over the road at the top.
const CURB = [[0, 0], [0, 0.09], [0.13, 0.32], [0.24, 0.92], [0.5, 0.92]];
const SOUND = [[0.32, 0.92], [0.32, 3.3], [0.24, 3.9], [0.0, 4.5], [-0.38, 4.98], [-0.86, 5.3]];
const WBEAM = [[0.1, 0.47], [0.02, 0.52], [0.02, 0.57], [0.09, 0.62], [0.02, 0.67], [0.02, 0.72], [0.1, 0.77]];
// on the bay the whole rail sits lower, so the water shows over it. Only its looks: the barrier itself is where it was.
const LOW = 0.62, WBEAM_LOW = WBEAM.map(([x, h]) => [x, h * LOW]);
const tube = (x, h, r = 0.03) => [[x, h - r], [x - r, h], [x, h + r], [x + r, h], [x, h - r]];
const runs = (s0, s1, fn, q = 20) => { const out = []; for (let s = s0; s < s1; s += q) { const k = fn(s + Math.min(1, q / 2)), l = out[out.length - 1]; if (l && l.k === k) l.b = s + q; else out.push({ a: s, b: s + q, k }); } return out; };
const TRENCH = 8.2;

function walls(b, e, s0, s1) {
  for (const side of [-1, 1]) {
    const D = (s) => R.barriersOn(e, Math.min(s, s1 - 0.001))[side < 0 ? 0 : 1];        // roads widen at once where two meet, always on a chunk's edge
    for (const { a, b: z, k } of runs(s0, s1, (s) => P.wallOn(e, s, side), e.type === 'street' ? 1 : 20)) {
      if (!k) continue; const step = e.type === 'street' ? 4 : z <= 520 || a < 700 || R.laneOn(e, a + 1) || R.laneOn(e, z - 1) ? 5 : 10, sw = (pr, col, kind = 0, em = 0) => b.sweep(pr, a, z, col, kind, step, D, side, em);
      if (k === 'K' || k === 'M') { footway(b, e, a, z, side, D, k); continue; }
      if (k === 'W') { sw(CURB, CON, CONCRETE); sw(SOUND, WALL, PANEL); sw([[-0.86, 5.3], [-0.8, 5.36], [0.4, 3.3], [0.45, 0]], DARK); }
      else if (k === 'O' || k === 'B' || k === 'D') {
        // galvanised W-beam, low kerb, rails, deck edge
        sw([[0, 0], [0.02, 0.2], [0.5, 0.2], [0.55, -0.9]], CON, CONCRETE); const bay = e.id === 'bayshore'; sw(bay ? WBEAM_LOW : WBEAM, STEEL, METAL); for (const h of bay ? [0.66] : k === 'O' ? [1.0, 1.32, 1.64] : [1.02]) sw(tube(0.36, h), STEEL, METAL);
      } else if (k === 'G') { sw(CURB, CON, CONCRETE); sw([[0.5, 0.92], [0.55, -0.9]], CON, CONCRETE); for (const h of [1.2, 1.52]) sw(tube(0.34, h, 0.035), STEEL, METAL); }
      else {
        // sunken road: white tiles below, streaked old concrete above, pipes and cable trays along it
        const top = k === 'U' ? 6.1 : 3.3; sw(CURB, CON, CONCRETE); let from = a;
        for (const [c] of P.hardware(e).phones.filter(([c, q]) => q === side && c >= a && c < z)) { if (c - 0.8 > from) b.sweep([[0.3, 0.92], [0.3, top]], from, c - 0.8, WHITE_TILE, TILE, step, D, side); b.sweep([[0.3, 2.75], [0.3, top]], c - 0.8, c + 0.8, WHITE_TILE, TILE, step, D, side); phone(b, c, D(c), side); from = c + 0.8; }
        b.sweep([[0.3, 0.92], [0.3, top]], from, z, WHITE_TILE, TILE, step, D, side);
        if (k === 'U') { sw([[0.3, 5.16], [0.02, 5.16], [0.02, 5.27]], DARK, METAL); sw(tube(0.16, 5.24, 0.05), [0.16, 0.17, 0.17], METAL); sw(tube(0.24, 4.86, 0.035), [0.2, 0.21, 0.21], METAL); }
        if (k === 'T') { sw([[0.3, 3.3], [0.16, 3.32], [0.16, 3.5], [0.36, 3.52]], CON, CONCRETE); sw([[0.36, 3.5], [0.40, TRENCH]], OLD, STAIN); sw([[0.40, TRENCH], [0.2, TRENCH], [0.2, TRENCH + 0.24], [0.9, TRENCH + 0.24], [0.9, 0]], CON, CONCRETE); for (const h of [0.5, 0.95, 1.4]) sw(tube(0.55, TRENCH + 0.24 + h), STEEL, METAL); sw(tube(0.24, 4.05, 0.1), [0.22, 0.24, 0.24], METAL); sw(tube(0.3, 5.3, 0.03), DARK); sw(tube(0.3, 5.42, 0.02), DARK); }
      }
      if (k === 'T') for (const s of [a, z]) if (P.wallOn(e, s + (s === a ? -1 : 1), side) !== 'T' && s >= s0 && s <= s1) { const o = D(s) + side * 2.4; if (P.wallOn(e, s + (s === a ? -1 : 1), side) !== 'U') b.box(s, o, 0, 4.2, TRENCH + 0.24, 0.5, OLD, STAIN); }
    }
  }
}

/** Lettering flat on a wall beside the road, facing the traffic. */
function plate(b, s, D, side, x, y, w, h, name, em = 1) { const [u0, v0, u1, v1] = uv(name), q = side < 0 ? [u0, u1] : [u1, u0], d = D + side * x; b.quad([[s - w / 2, d, y], [s + w / 2, d, y], [s + w / 2, d, y + h], [s - w / 2, d, y + h]], [0, -side, 0], [1, 1, 1], SIGN, em, [[q[0], v0], [q[1], v0], [q[1], v1], [q[0], v1]]); }
/** Emergency phone: a niche cut into the tiled wall, lit from its ceiling, with a sign box standing out over it. */
function phone(b, c, D, side) {
  const X = (x) => D + side * x, a = c - 0.8, z = c + 0.8, lo = 0.92, hi = 2.75, col = [0.5, 0.52, 0.49], wall = (q, n, uvs) => b.quad(q, n, col, TILE, 0, uvs), end = [[0, lo], [1.05, lo], [1.05, hi], [0, hi]];
  wall([[a, X(1.35), lo], [z, X(1.35), lo], [z, X(1.35), hi], [a, X(1.35), hi]], [0, -side, 0]); for (const [s, n] of [[a, 1], [z, -1]]) wall([[s, X(0.3), lo], [s, X(1.35), lo], [s, X(1.35), hi], [s, X(0.3), hi]], [n, 0, 0], end);
  b.quad([[a, X(0.3), hi], [z, X(0.3), hi], [z, X(1.35), hi], [a, X(1.35), hi]], [0, 0, -1], [0.3, 0.3, 0.3], CONCRETE); b.quad([[a, X(0.3), lo], [z, X(0.3), lo], [z, X(1.35), lo], [a, X(1.35), lo]], [0, 0, 1], [0.2, 0.2, 0.2], CONCRETE);
  for (const s of [a - 0.05, z + 0.05]) b.box(s, X(0.27), lo, 0.12, hi - lo + 0.1, 0.1, [0.05, 0.30, 0.17], METAL); b.box(c, X(0.27), hi, 0.12, 0.1, 1.7, [0.05, 0.30, 0.17], METAL);
  b.box(c, X(0.8), hi - 0.07, 0.12, 0.05, 1.1, [0.8, 1, 0.92], REFLECT, 2.6); b.quad([[a + 0.02, X(1.33), 1.0], [z - 0.02, X(1.33), 1.0], [z - 0.02, X(1.33), hi - 0.1], [a + 0.02, X(1.33), hi - 0.1]], [0, -side, 0], [0.42, 0.5, 0.45], REFLECT, 0.30);
  b.box(c, X(1.16), 1.35, 0.3, 0.72, 0.52, [0.02, 0.30, 0.13], REFLECT, 0.28); b.box(c, X(0.99), 1.5, 0.05, 0.42, 0.3, [0.02, 0.02, 0.02], METAL); b.box(c + 0.09, X(0.95), 1.56, 0.07, 0.3, 0.07, [0.5, 0.03, 0.02], REFLECT, 0.5); b.box(c - 0.09, X(0.96), 1.62, 0.03, 0.14, 0.12, [0.8, 0.85, 0.8], REFLECT, 0.5);
  b.box(c - 0.55, X(-0.16), 2.98, 0.98, 0.54, 0.2, [0.12, 0.13, 0.13], METAL); b.face(c - 0.66, X(-0.16), 3.01, 0.92, 0.46, 'tel', 1.7, SIGN, false); b.box(c + 0.1, X(0.2), 3.1, 0.16, 0.14, 0.16, [1.6, 0.06, 0.03], REFLECT, 2.2);
}
/** Hydrants, plaques to the way out, and the door itself. */
function fittings(b, e, s0, s1) {
  const H = P.hardware(e), D = (s, side) => R.barriersOn(e, s)[side < 0 ? 0 : 1], here = ([s]) => s >= s0 && s < s1, RED = [0.34, 0.018, 0.012], EDGE = [0.16, 0.012, 0.01];
  for (const [s, side] of H.hydrants.filter(here)) {
    const B = D(s, side), X = (x) => B + side * x; b.box(s, X(0.21), 0.98, 0.2, 1.12, 1.9, RED, PAINT); b.box(s, X(0.2), 2.1, 0.26, 0.05, 1.98, EDGE, METAL); b.box(s, X(0.2), 0.94, 0.24, 0.05, 1.98, EDGE, METAL); for (const q of [-0.02, 0.92, -0.92]) b.box(s + q, X(0.105), 1.02, 0.012, 1.04, 0.022, EDGE); for (const q of [-0.12, 0.08]) b.box(s + q, X(0.09), 1.36, 0.035, 0.16, 0.045, STEEL, METAL);
    plate(b, s - 0.0, B, side, 0.1, 1.68, 1.5, 0.375, 'hydrant', 1.1); b.box(s + 0.74, X(0.12), 2.2, 0.17, 0.17, 0.17, [1.7, 0.05, 0.03], REFLECT, 2.4); b.box(s + 0.74, X(0.2), 2.15, 0.2, 0.06, 0.22, DARK, METAL);
  }
  H.escape.filter(here).forEach(([s, side], i) => { const B = D(s, side); b.box(s, B + side * 0.26, 1.76, 0.08, 0.46, 0.92, [0.3, 0.31, 0.3], METAL); plate(b, s, B, side, 0.21, 1.78, 0.84, 0.42, `escape${(i + Math.round(s)) % 2}`, 1.6); });
  for (const [s, side] of H.doors.filter(here)) {
    const B = D(s, side), X = (x) => B + side * x; b.box(s, X(0.27), 0.92, 0.12, 2.3, 1.5, [0.10, 0.11, 0.11], METAL); b.box(s, X(0.22), 0.96, 0.08, 2.16, 1.26, [0.02, 0.20, 0.11], PAINT); b.box(s - 0.48, X(0.17), 1.85, 0.05, 0.05, 0.22, STEEL, METAL); b.box(s, X(0.175), 2.3, 0.01, 0.42, 0.5, [0.5, 0.62, 0.52], REFLECT, 0.35);
    b.box(s, X(0.2), 3.3, 0.24, 0.62, 1.24, [0.12, 0.13, 0.13], METAL); plate(b, s, B, side, 0.07, 3.33, 1.12, 0.56, 'escape1', 2.4); b.box(s - 0.8, X(-0.1), 3.3, 0.86, 0.46, 0.16, [0.12, 0.13, 0.13], METAL); b.face(s - 0.89, X(-0.1), 3.32, 0.8, 0.4, 'escape0', 2.2, SIGN, false);
  }
}

/** Beside a street: kerb, pavement up to the shop fronts, and a white pipe rail, or barricades across the mouth of a side street. */
const KERB_C = [0.34, 0.335, 0.325], PIPE = [0.62, 0.63, 0.64];
function footway(b, e, a, z, side, D, k) {
  const n = Math.max(1, Math.ceil((z - a) / 4)), at = (i) => a + (z - a) * i / n, sw = (pr, col, kind = 0, em = 0) => b.sweep(pr, a, z, col, kind, 4, D, side, em), up = [0, 0, 1];
  if (k === 'K') {
    // kerb and rail in short lengths: both drop away at driveways, and the kind of rail changes along the street
    for (let s = a, was = P.railOn(e, a + 0.5, side), t = a; t <= z; t++) { const now = t < z ? P.railOn(e, t + 0.5, side) : ''; if (now === was) continue; const part = (pr, col, kind = 0) => b.sweep(pr, s, t, col, kind, 4, D, side), low = was === 'drive';
      part(low ? [[0, -0.1], [0.02, 0.03], [0.55, 0.185]] : [[0, -0.1], [0.02, 0.17], [0.2, 0.18]], KERB_C, CONCRETE); if (low) part([[0.2, 0.186], [0.2, 0.19], [0.9, 0.19]], [0.27, 0.26, 0.24], CONCRETE);
      if (was === 'pipe') for (const h of [0.5, 0.88]) part(tube(0.42, h, 0.03), PIPE, METAL); else if (was === 'plate') part([[0.44, 0.40], [0.38, 0.44], [0.38, 0.50], [0.43, 0.56], [0.38, 0.62], [0.38, 0.68], [0.44, 0.72], [0.5, 0.72], [0.5, 0.40]], [0.52, 0.53, 0.52], PAINT);
      else if (was === 'hedge') { part([[0.32, 0.18], [0.32, 0.42], [0.44, 0.42], [0.44, 0.38], [0.98, 0.38], [0.98, 0.42], [1.1, 0.42], [1.1, 0.18]], [0.22, 0.215, 0.205], CONCRETE); part([[0.42, 0.38], [0.36, 0.62], [0.44, 0.92], [0.72, 1.0], [0.98, 0.92], [1.06, 0.62], [1.0, 0.38]], [0.019, 0.026, 0.011], STAIN); }
      s = t; was = now; }
    for (let i = 0; i < n; i++) { const s = at(i), t = at(i + 1), d0 = D(s) + side * 0.2, d1 = D(t) + side * 0.2, w0 = D(s) + side * (P.pavement(e, s, side) + 9), w1 = D(t) + side * (P.pavement(e, t, side) + 9); b.quad([[s, d0, 0.18], [t, d1, 0.18], [t, w1, 0.18], [s, w0, 0.18]], up, [0.20, 0.195, 0.185], PAVE); const fx = b.a.aFx, m = fx.length - 16; fx[m + 1] = P.pavement(e, s, side) - 0.2; fx[m + 5] = P.pavement(e, t, side) - 0.2; fx[m + 9] = fx[m + 13] = -9; }      // metres left to the shop fronts
    // yellow guide strip for the blind, a metre and a half in
    b.sweep([[1.7, 0.19], [2.0, 0.19]], a, z, [0.62, 0.40, 0.03], PAVE, 4, D, side); return;
  }
  const c = (a + z) / 2, d = D(c), out = (x) => d + side * x, F = 64; b.quad([[a, out(-0.1), -0.01], [z, out(-0.1), -0.01], [z, out(F), -0.01], [a, out(F), -0.01]], up, [0.055, 0.056, 0.058], TAR);
  const w = z - a > 20 ? 5 : 4; for (let s = a + 0.7; s < z - 0.5; s += 0.9) b.quad([[s, out(1.4), 0.012], [s + 0.45, out(1.4), 0.012], [s + 0.45, out(1.4 + w), 0.012], [s, out(1.4 + w), 0.012]], up, [0.6, 0.61, 0.6], WHITE);
  b.quad([[c, out(w + 3), 0.012], [z - 0.5, out(w + 3), 0.012], [z - 0.5, out(w + 3.45), 0.012], [c, out(w + 3.45), 0.012]], up, [0.6, 0.61, 0.6], WHITE); b.quad([[c - 0.07, out(w + 3.4), 0.012], [c + 0.07, out(w + 3.4), 0.012], [c + 0.07, out(F), 0.012], [c - 0.07, out(F), 0.012]], up, [0.6, 0.61, 0.6], WHITE);
  // barricades: striped boards on feet, end to end
  for (let s = a + 0.1, i = 0; s < z - 0.3; s += 0.5, i++) { const l = Math.min(0.5, z - 0.1 - s), col = i % 2 ? [1.0, 1.0, 1.0] : [1.15, 0.24, 0.02]; for (const h of [0.42, 0.78]) b.box(s + l / 2, out(0.12), h, 0.05, 0.2, l, col, REFLECT, 0.05); }
  for (let s = a + 0.4; s < z - 0.2; s += 2.6) { b.box(s, out(0.2), 0, 0.5, 0.06, 0.08, DARK, METAL); b.box(s, out(0.2), 0, 0.06, 1.0, 0.06, STEEL, METAL); b.box(s, out(0.2), 1.0, 0.13, 0.17, 0.13, [1.5, 0.55, 0.05], REFLECT, 1.5); }
  const [u0, v0, u1, v1] = uv('closed'), q = side < 0 ? [u0, u1] : [u1, u0]; b.quad([[c - 1.4, out(0.06), 1.05], [c + 1.4, out(0.06), 1.05], [c + 1.4, out(0.06), 1.75], [c - 1.4, out(0.06), 1.75]], [0, -side, 0], [1, 1, 1], SIGN, 1, [[q[0], v0], [q[1], v0], [q[1], v1], [q[0], v1]]);
}

/** What holds a ramp up, and the underside of an expressway where a street runs below it. */
function under(b, e, s0, s1) {
  if (e.type === 'street') { for (const side of [-1, 1]) b.sweep([[7, -0.06], [34, -0.06], [74, -0.06]], s0, s1, [0.045, 0.046, 0.05], TAR, 20, null, side); return; }
  const ramp = e.type !== 'main', lim = (s) => R.barriersOn(e, Math.min(s, s1 - 0.001)), gap = (s) => R.above(e, s) + 0.1; if (!ramp && (!e.exit || s0 < 2600)) return;
  if (!ramp) { b.sweep([[-7.7, -0.9], [-5.2, -1.4], [-4.6, -2.9], [6.4, -2.9], [7.0, -1.4], [9.8, -0.9]], s0, s1, CON, CONCRETE, 20); for (let s = s0 + 20; s < s1; s += 40) { b.box(s, 1, -26, 3.2, 21.4, 2.6, CON, CONCRETE); b.box(s, 1, -4.7, 12, 1.8, 2.2, CON, CONCRETE); } return; }
  for (let s = s0; s < s1; s += 5) {
    const t = s + 5, g0 = gap(s), g1 = gap(t), L0 = lim(s), L1 = lim(t); if (Math.max(g0, g1) < 0.25) continue;
    if (Math.min(g0, g1) < 6.5) for (const i of [0, 1]) { const x = i ? 0.55 : -0.55; b.quad([[s, L0[i] + x, -g0], [t, L1[i] + x, -g1], [t, L1[i] + x, 0], [s, L0[i] + x, 0]], [0, i ? 1 : -1, 0], CON, CONCRETE); }
    else { b.sweep([[-4.85, -0.9], [-2.4, -1.4], [-2.0, -2.6], [2.0, -2.6], [2.4, -1.4], [4.85, -0.9]], s, t, CON, CONCRETE); if (s % 40 === 20) { b.box(s, 0, -g0, 2.2, g0 - 2.6, 2, CON, CONCRETE); b.box(s, 0, -3.5, 5.4, 0.9, 2.2, CON, CONCRETE); } }
  }
}

/** The forecourt of Shinjuku station: three long glazed canopies, lit from inside, in front of the station hall. */
function station(b, e, s0, s1) {
  const B = (s) => R.barriersOn(e, s)[0], lo = Math.max(s0, 740), hi = Math.min(s1, 990); if (lo >= hi) return; const W = [0.55, 0.57, 0.6], G = [1.0, 0.86, 0.66];
  for (const [x, y, w] of [[5.0, 3.5, 4.2], [14.5, 3.9, 4.6], [24.5, 4.3, 4.6]]) {
    const D = (s) => B(s) - x; b.sweep([[-w / 2, y + 0.05], [-w / 2, y + 0.3], [w / 2, y + 0.55], [w / 2, y + 0.3]], lo, hi, W, METAL, 10, D); b.sweep([[-w / 2, y + 0.05], [w / 2, y + 0.28]], lo, hi, [0.4, 0.41, 0.42], METAL, 10, D); for (const o of [-w / 2 + 0.5, w / 2 - 0.6]) b.sweep([[o, y + 0.03], [o + 0.16, y + 0.03]], lo, hi, G, REFLECT, 10, D, 1, 1.5); b.sweep([[-w / 2 - 0.02, y + 0.1], [-w / 2 - 0.02, y + 0.26]], lo, hi, [0.5, 0.8, 1.1], REFLECT, 10, D, 1, 0.8);
    for (let s = Math.ceil(lo / 10) * 10; s < hi; s += 10) { b.box(s, D(s), 0.15, 0.2, y + 0.1, 0.2, W, METAL); if (s % 30 === 0) { b.box(s + 3, D(s), 0.18, 0.5, 0.45, 2.6, [0.3, 0.22, 0.14], METAL); const [u0, v0, u1, v1] = uv('boards'); b.box(s + 0.08, D(s), 2.3, 1.9, 0.98, 0.1, DARK, METAL); b.quad([[s, D(s) - 0.9, 2.33], [s, D(s) + 0.9, 2.33], [s, D(s) + 0.9, 3.23], [s, D(s) - 0.9, 3.23]], [-1, 0, 0], [1, 1, 1], SIGN, 1.7, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); } }
  }
  if (s0 <= 860 && s1 > 860) { const s = 860, d = B(s) - 38.4, [u0, v0, u1, v1] = uv('station'); b.quad([[s - 16, d, 13.4], [s + 16, d, 13.4], [s + 16, d, 21.4], [s - 16, d, 21.4]], [0, 1, 0], [1, 1, 1], SIGN, 1.9, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); }
}

/** Tunnel under the city, or the upper deck of the road on its riveted cream girders. */
function roofs(b, e, s0, s1) {
  const [l, r] = R.barriersOn(e, (s0 + s1) / 2), L = l - 0.35, Q = r + 0.4, mid = (L + Q) / 2, span = Q - L;
  for (const [a, z, kind] of P.roofsOf(e)) {
    const x = Math.max(a, s0), y = Math.min(z, s1); if (x >= y) continue;
    if (kind === 1) {
      b.sweep([[L, 6.1], [Q, 6.1]], x, y, [0.2, 0.2, 0.19], CONCRETE); for (const d of [P.TUN_D[0] + 0.62, P.TUN_D[1] - 0.62, P.TUN_D[1] - 0.76]) b.sweep(tube(d, 5.8, 0.035), x, y, [0.15, 0.16, 0.16], METAL); b.sweep([[Q + 0.6, 6.0], [Q + 0.6, 7], [L - 0.6, 7]], x, y, DARK);
      for (let s = Math.ceil(x / 10) * 10; s < y; s += 10) b.box(s, mid, 5.86, span, 0.26, 0.3, [0.16, 0.16, 0.16], CONCRETE);
      for (const [p, dir] of [[a, -1], [z, 1]]) if (dir < 0 ? p >= s0 && p < s1 : p > s0 && p <= s1) {
        b.box(p + dir * 0.3, mid, 5.75, span + 3, 3.4, 1.0, CON, CONCRETE); b.box(p + dir * 0.86, mid, 5.86, span, 0.1, 0.06, [1.2, 0.5, 0.08], REFLECT, 1.8); for (const d of [L - 0.3, Q + 0.3]) b.box(p, d, -0.5, 0.8, 9.6, 1, CON, CONCRETE);
        if (dir < 0) { b.face(p - 0.95, -3.6, 6.4, 5.2, 1.3, `${e.id}-led2`, 1.8, LED); b.face(p - 0.95, 2.2, 6.15, 2.0, 2.0, 'nopass'); b.disc(p - 0.95, 5.2, 7.1, 0.85, '80'); }
      }
    } else {
      // slab, three deep long girders with flanges, a cross-frame on columns every 20 m
      const O = 1.9, A = L - O, B = Q + O, w = B - A; b.sweep([[A, 7.5], [B, 7.5]], x, y, [0.42, 0.4, 0.34], PAINT); b.sweep([[A - 0.4, 6.7], [A - 0.4, 8.9], [A, 8.9]], x, y, CREAM, PAINT); b.sweep([[B, 8.9], [B + 0.4, 8.9], [B + 0.4, 6.7]], x, y, CREAM, PAINT);
      for (const d of [A + 0.9, mid, B - 0.9]) { b.sweep([[d - 0.16, 7.5], [d - 0.16, 6.35], [d - 0.42, 6.35], [d - 0.42, 6.22], [d + 0.42, 6.22], [d + 0.42, 6.35], [d + 0.16, 6.35], [d + 0.16, 7.5]], x, y, CREAM, PAINT, 10, null, 1, 1); }
      for (let s = Math.ceil(x / 20) * 20; s < y; s += 20) { b.box(s, mid, 5.95, w + 0.8, 1.55, 0.9, CREAM, PAINT, 1); b.box(s, mid, 5.86, w + 0.8, 0.1, 1.25, CREAM, PAINT); for (const d of [A + 0.1, B - 0.1]) { b.box(s, d, -3, 1.15, 9, 1.1, CREAM, PAINT, 1); b.box(s, d, 5.1, 1.5, 0.85, 1.35, CREAM, PAINT); b.box(s, d + (d < 0 ? 0.6 : -0.6), 0.9, 0.03, 0.5, 0.9, [1.4, 0.9, 0.06], REFLECT, 0.12); } }
      for (let s = Math.ceil((x - 10) / 20) * 20 + 10; s < y; s += 20) b.box(s, mid, 6.6, w, 0.7, 0.18, CREAM, PAINT);
      for (const p of [a, z]) if (p >= s0 && p <= s1 && (p < s1 || p === z)) b.box(p, mid, 6.7, w + 0.8, 2.2, 0.5, CREAM, PAINT, 1);
    }
  }
}

/** Cream arch gantry: rounded portal of two beams, bolted collars, a catwalk with rails, then whatever hangs on it. */
function gantry(b, e, o) {
  const s = o.s, [l, r] = R.barriersOn(e, s), way = o.sign === 'way', inner = way ? (e.side ? 0 : 1) : -1, gl = l - (inner === 0 ? 0.3 : 1.15), gr = r + (inner === 1 ? 0.3 : 1.15), H = 9.45, c = 1.5, mid = (gl + gr) / 2, w = gr - gl, at = s - 0.42, id = e.id;
  const bow = (x, dir) => [0, 0.25, 0.5, 0.75, 1].map((k) => { const a = k * Math.PI / 2; return [x + dir * c * (1 - Math.cos(a)), H - c + c * Math.sin(a)]; }), path = [[gl, -1.2], ...bow(gl, 1), ...bow(gr, -1).reverse(), [gr, -1.2]];
  b.arch(s, path, 0.55, 0.62, CREAM, PAINT); b.arch(s + 1.0, [[gl, H - 0.1], [gr, H - 0.1]], 0.3, 0.3, CREAM, PAINT); for (const d of [gl, gr]) b.box(s + 1.0, d, -1.2, 0.34, H + 1.1, 0.34, CREAM, PAINT);
  for (let d = gl + 0.4; d < gr; d += (w - 0.8) / 4) b.box(s + 0.5, d, H - 0.16, 0.16, 0.16, 1.1, CREAM, PAINT);
  for (const [d, y] of [[gl, 0.5], [gr, 0.5], [gl, H - c - 0.1], [gr, H - c - 0.1]]) { b.box(s, d, y, 0.78, 0.09, 0.86, CREAM, PAINT); b.box(s, d, y + 0.13, 0.78, 0.09, 0.86, CREAM, PAINT); }
  for (const d of [gl + c + 0.2, gr - c - 0.2]) for (const q of [0, 0.13]) b.box(s, d + q, H - 0.4, 0.08, 0.8, 0.86, CREAM, PAINT);
  // catwalk
  const wl = gl + 0.9, wr = gr - 0.9, ww = wr - wl, wm = (wl + wr) / 2; b.box(s + 0.5, wm, H + 0.3, ww, 0.07, 1.5, CREAM, PAINT); for (const z of [-0.24, 1.24]) { for (const h of [0.55, 1.0]) b.box(s + z, wm, H + 0.37 + h, ww, 0.05, 0.05, CREAM, PAINT); for (let d = wl; d <= wr + 0.01; d += ww / 7) b.box(s + z, d, H + 0.35, 0.05, 1.07, 0.05, CREAM, PAINT); }
  const lamp = (d, y) => { b.box(s - 1.5, d, y, 1.5, 0.07, 0.14, [0.9, 1, 1.1], REFLECT, 1.6); b.box(s - 0.8, d, y - 0.02, 0.06, 0.06, 1.4, STEEL, METAL); };   // downlighters on arms, just above the panels
  const led = (name, d, y, wd, flip) => { b.box(s - 0.18, d, y - 0.12, wd + 0.3, wd / 4 + 0.24, 0.34, [0.03, 0.032, 0.035], METAL); b.face(s - 0.37, d, y, wd, wd / 4, name, 1.8, flip ? LED : SIGN, false); };
  if (o.sign === 'map') { b.box(s - 0.36, mid, 4.92, 6.0, 5.9, 0.3, CREAM, PAINT); b.face(s - 0.53, mid, 5.05, 5.7, 5.64, `${id}-map`, 1, SIGN, false); lamp(mid - 1.6, 11.0); lamp(mid + 1.6, 11.0); }
  else if (o.sign === 'exit' || o.sign === 'up') {
    // one panel over the lane that leaves
    const w4 = R.laneOn(e, s), n = o.sign === 'exit' ? e.exit.b.id.split('-')[0] : e.id.split('-')[0], d = w4 ? -(w4.in + w4.out) / 2 : -3.4; b.face(at, d, 5.6, 6.0, 3.0, `${n}-${o.sign === 'exit' ? 'down' : 'up'}`); lamp(d - 1.4, 8.8); lamp(d + 1.4, 8.8);
    if (e.type === 'main') b.face(at, 2.6, 5.7, 5.6, 2.8, `${id}-way`); else b.face(at, 3.2, 5.9, 2.4, 2.4, 'nose');
  }
  else if (way) { const pw = Math.min(6.6, w - 1.2), ph = pw / 2; b.face(at, mid, 9.0 - ph, pw, ph, `${id}-way`); lamp(mid - 1, 9.15); lamp(mid + 1, 9.15); }
  else if (o.sign === 'info') { led(`${id}-led2`, mid - 1.6, H + 0.55, 7.4, true); b.face(at, mid - 2.2, 6.1, 5.6, 2.8, `${id}-way`); lamp(mid - 3.2, 9.05); lamp(mid - 1.2, 9.05); const p = { bayshore: s < 1500 ? 'bridge' : 'haneda', shibuya: 'exit', shinjuku: 'tel', kasumigaseki: 'tel' }[id]; b.face(at, mid + 2.4, p === 'tel' ? 6.9 : 6.3, 2.8, p === 'tel' ? 1.4 : 2.8, p); }
  else {
    const toBay = e.next.findIndex((n) => n.id === 'bayshore'); b.face(at, mid, 5.1, 7.8, 3.9, `${id}-${o.sign}`); lamp(mid - 2.4, 9.15); lamp(mid, 9.15); lamp(mid + 2.4, 9.15);
    if (o.sign !== 200) led(`${id}-led0`, mid, H + 0.6, 8.2, o.sign === 300);
    // plaques beside the panel on the side they belong to
    if (toBay >= 0) b.face(at, mid + (toBay ? 5.3 : -5.3), 6.45, 2.55, 2.55, o.sign === 300 ? 'haneda' : o.sign === 500 ? 'bridge' : 'haneda'); else b.face(at, mid + 5.3, 6.45, 2.55, 2.55, 'narita');
  }
  if (!way || inner !== 0) b.disc(s - 0.36, gl + 0.1, 4.1, 0.62, '80');
}

/** Poles with plaques between the gantries. */
function plaques(b, e, s0, s1) {
  const put = (s, side, y, w, name) => { if (s < s0 || s >= s1) return; const D = R.barriersOn(e, s)[side < 0 ? 0 : 1] + side * 0.75; b.box(s + 0.12, D, -0.5, 0.13, y + w + 0.7, 0.13, STEEL, METAL); if (name === '80') b.disc(s, D, y + 0.62, 0.62, '80'); else b.face(s, D, y, w, name === 'tel' ? w / 2 : w, name); };
  const L = { shibuya: [[560, 1, 2.2, 0.9, '80'], [1200, -1, 2.2, 0.9, '80'], [2130, 1, 2.2, 0.9, '80'], [2230, -1, 2.0, 1.8, 'tel']], shinjuku: [[540, -1, 5.4, 0.9, '80'], [1040, 1, 2.3, 1.9, 'nopass'], [2060, 1, 2.2, 0.9, '80']],
    bayshore: [[760, -1, 1.9, 2.4, 'bridge'], [2010, 1, 2.2, 0.9, '80'], [2140, -1, 1.9, 2.4, 'haneda'], [2300, -1, 1.9, 2.2, 'narita'], [2700, 1, 2.2, 0.9, '80']], kasumigaseki: [[1010, 1, 5.6, 1.9, 'nopass'], [1010, 1, 4.1, 0.9, '80'], [2140, -1, 2.2, 0.9, '80']] }[e.id] || [];
  for (const a of L) put(...a);
}

/** Crash cushion, hazard board and amber lamps on the end of the island. Built once, by the left-hand road. */
function nose(b, e) {
  if (e.side) return; const N = R.NOSE, X = (s) => R.split(e, s);
  for (let i = 0; i < 7; i++) { const s = N + 0.45 + i * 0.72, w = 0.3 + i * 0.075; b.box(s, X(s), 0, w, 0.95, 0.66, i % 2 ? [0.02, 0.02, 0.022] : [1.1, 0.62, 0.03], REFLECT, i % 2 ? 0 : 0.03); }
  const s = N + 6; b.box(s, X(s), 0, 0.7, 1.0, 1.2, CON, CONCRETE); b.box(s, X(s), 1, 0.12, 2.5, 0.12, STEEL, METAL); b.face(s - 0.12, X(s), 1.35, 1.5, 1.5, 'nose', 1.0);
  for (const g of [-0.45, 0.45]) b.box(s - 0.1, X(s) + g, 3.0, 0.26, 0.26, 0.14, [1.6, 0.7, 0.06], REFLECT, 2.6);
}

/** The same on the end of the wall between an exit and the road it leaves. */
function gore(b, e) {
  const N = e.exit.s, d = R.noseAt(e.exit); for (let i = 0; i < 6; i++) b.box(N - 4.0 + i * 0.68, d, 0, 0.42 + i * 0.05, 0.95, 0.62, i % 2 ? [0.02, 0.02, 0.022] : [1.1, 0.62, 0.03], REFLECT, i % 2 ? 0 : 0.03);
  b.box(N + 0.5, d, 0, 0.7, 1.0, 1.2, CON, CONCRETE); b.box(N + 0.5, d, 1, 0.12, 2.6, 0.12, STEEL, METAL); b.face(N + 0.36, d, 1.35, 1.5, 1.5, 'nose', 1.0); for (const g of [-0.45, 0.45]) b.box(N + 0.4, d + g, 3.0, 0.26, 0.26, 0.14, [1.6, 0.7, 0.06], REFLECT, 2.6);
}

/** The bridge over the bay: two white portal towers, main cables, hangers, all floodlit. */
export const BRIDGE = { a: 900, t1: 1100, t2: 1660, z: 1860, d: [-12.6, 14.4], top: 62 };
export function cableAt(s) { const B = BRIDGE; if (s <= B.t1) { const t = (s - B.a) / (B.t1 - B.a); return 1.5 + (B.top - 1.5) * t * (0.72 + 0.28 * t); } if (s >= B.t2) { const t = (B.z - s) / (B.z - B.t2); return 1.5 + (B.top - 1.5) * t * (0.72 + 0.28 * t); } const u = (s - B.t1) / (B.t2 - B.t1) * 2 - 1; return 7 + (B.top - 7) * u * u; }
function bridge(b, s0, s1) {
  const B = BRIDGE, [x0, x1] = B.d, W = [0.78, 0.80, 0.82], mid = (x0 + x1) / 2, wd = x1 - x0; if (s1 <= B.a || s0 >= B.z) return;
  for (const t of [B.t1, B.t2]) if (t >= s0 && t < s1) {
    for (const [d, g] of [[x0, 1], [x1, -1]]) { let y = -30; for (const [h, w, l] of [[30, 3.6, 5.2], [22, 3.0, 4.6], [22, 2.7, 4.1], [20, 2.4, 3.7]]) { b.box(t, d - g * 0.3, y, w, h, l, W, FLOOD, 0.13); y += h; } b.box(t, d, B.top, 1.2, 2.2, 2.4, W, FLOOD, 0.13); }
    for (const [y, h] of [[-3.4, 2.4], [15, 2.6], [37, 2.2], [57.5, 3.2]]) { b.box(t, mid, y, wd, h, 2.6, W, FLOOD, 0.13); b.box(t - 1.33, mid, y + 0.1, wd - 3, 0.1, 0.05, [1, 0.95, 0.85], REFLECT, y > 0 ? 1.1 : 0); }
  }
  const lo = Math.max(s0, B.a), hi = Math.min(s1, B.z);
  for (const d of B.d) {
    for (let s = lo; s < hi; s += 5) { const h0 = cableAt(s), h1 = cableAt(s + 5), r = 0.34; for (const [a, z] of [[-r, r], [r, -r]]) b.quad([[s, d + a, h0 - r], [s, d + z, h0 + r], [s + 5, d + z, h1 + r], [s + 5, d + a, h1 - r]], [0, -Math.sign(d) * 0.7, 0.7], W, FLOOD, 0.22); }
    for (let s = Math.ceil(lo / 10) * 10; s < hi; s += 10) { const h = cableAt(s); if (Math.abs(s - B.t1) > 4 && Math.abs(s - B.t2) > 4 && h > 2) for (const [q, w] of [[0.07, 0], [0, 0.07]]) b.quad([[s - w, d - q, -0.6], [s + w, d + q, -0.6], [s + w, d + q, h], [s - w, d - q, h]], [-0.7, -0.7, 0], W, FLOOD, 0.12); }
    b.sweep([[d - 0.5, -0.6], [d - 0.5, -2.4], [d + 0.5, -2.4], [d + 0.5, -0.6]], lo, hi, W, FLOOD, 10, null, 1, 0.05);
  }
  for (let s = Math.ceil(lo / 10) * 10; s < hi; s += 10) b.box(s, mid, -1.6, wd, 0.6, 0.5, [0.4, 0.41, 0.42], METAL);
  if (lo < hi) for (let s = Math.ceil((lo - 10) / 20) * 20 + 10; s < hi; s += 20) for (const d of B.d) b.box(s, d, cableAt(s) + 0.42, 0.34, 0.34, 0.34, [0.95, 1, 1.1], REFLECT, 5);
}

export function chunkStatic(e, ci) {
  const s0 = ci * CHUNK, s1 = s0 + CHUNK, b = new Builder(e, s0); walls(b, e, s0, s1); roofs(b, e, s0, s1); fittings(b, e, s0, s1); plaques(b, e, s0, s1); under(b, e, s0, s1); if (e.id === 'shinjuku-street') station(b, e, s0, s1); if (e.fork && s0 <= R.NOSE && s1 > R.NOSE) nose(b, e); if (e.exit && e.exit.s === s0) gore(b, e); if (e.id === 'bayshore') bridge(b, s0, s1);
  for (const o of e.over) {
    if (o.s < s0 || o.s >= s1) continue; if (o.kind === 'gantry') gantry(b, e, o);
    else if (o.kind === 'rail') {
      // railway over the street: riveted girders on steel legs, a lit soffit
      const G = [0.10, 0.17, 0.15], w = R.barriersOn(e, o.s), y = 5.5; for (const z of [-1, 1]) b.box(o.s + z * o.len / 2, 0, y, 150, 2.1, 0.35, G, PAINT, 1); b.box(o.s, 0, y + 0.5, 150, 0.4, o.len, DARK, METAL); for (let d = -72; d <= 72; d += 6) for (const z of [-1, 1]) b.box(o.s + z * (o.len / 2 + 0.2), d, y, 0.25, 2.1, 0.2, G, PAINT);
      for (const d of [w[0] - 1.6, w[1] + 1.6]) for (const z of [-0.35, 0.35]) b.box(o.s + z * o.len, d, 0, 0.7, y, 0.7, G, PAINT, 1); for (const d of [-4, 0, 4]) b.box(o.s, d, y + 0.42, 0.16, 0.06, o.len - 2, [1, 0.92, 0.78], REFLECT, 1.5); b.box(o.s - o.len / 2 - 0.2, 0, y + 0.25, 13, 0.35, 0.05, [1.1, 0.8, 0.03], REFLECT, 0.25);
      for (const z of [-1, 1]) { b.box(o.s + z * o.len / 2, 0, y + 2.1, 150, 0.9, 0.12, [0.3, 0.32, 0.33], PANEL); }
    } else if (o.kind === 'walk') {
      const w = R.barriersOn(e, o.s), a = w[0] - 3.4, z = w[1] + 3.4, m = (a + z) / 2, y = 5.3, C = [0.5, 0.51, 0.52]; b.box(o.s, m, y, z - a, 0.55, 3.6, C, PAINT); b.box(o.s - 1.82, m, y + 0.1, z - a, 0.05, 0.04, [1, 0.9, 0.74], REFLECT, 1.6);
      for (const q of [-1.7, 1.7]) { for (const h of [0.6, 1.1]) b.box(o.s + q, m, y + 0.55 + h, z - a, 0.06, 0.06, STEEL, METAL); for (let d = a; d <= z + 0.01; d += (z - a) / 14) b.box(o.s + q, d, y + 0.55, 0.05, 1.15, 0.05, STEEL, METAL); }
      for (const [d, g] of [[a, -1], [z, 1]]) { b.box(o.s, d - g * 0.8, 0.1, 0.8, y, 0.8, C, PAINT); for (let i = 0; i < 16; i++) b.box(o.s + 1.9 + i * 0.62, d, y + 0.2 - i * 0.34, 2.0, 0.34, 0.62, C, PAINT); }
    } else if (o.kind === 'bridge') {
      // another expressway crossing above, cream girders with an amber line
      const y = P.wallOn(e, o.s, 1) === 'T' ? 8.6 : 6.6; b.box(o.s, 0, y, 130, 1.7, o.len, CREAM, PAINT, 1); for (const z of [-1, 1]) { b.box(o.s + z * (o.len / 2 - 0.2), 0, y + 1.7, 130, 1.1, 0.25, CON, CONCRETE); b.box(o.s + z * (o.len / 2 + 0.02), 0, y + 0.3, 130, 0.06, 0.05, [1.2, 0.55, 0.12], REFLECT, 0.5); }
      const w = R.barriersOn(e, o.s); for (const d of [w[0] - 2.4, w[1] + 2.4]) b.box(o.s, d, -24, 2, 24 + y, 3, CREAM, PAINT);
    }
  }
  return b.geometry();
}

/** The deck. In a fork zone it stops at the line half way to the other road, whose own deck starts there. */
const FOOT = { W: 1, T: 1, U: 1, G: 0.9, O: 0.75, B: 0.75, D: 0.75, K: 0.5 };
export function chunkRoad(e, ci) {
  const s0 = ci * CHUNK, b = new Builder(e, s0, true), STEP = 4, w = 7, rows = CHUNK / STEP, i = e.side ? 0 : 1, g = e.side ? -1 : 1;
  for (let r = 0; r <= rows; r++) {
    const s = s0 + r * STEP, q = r === rows ? s - 0.001 : s, lim = R.barriersOn(e, q), pa = P.paintOn(e, q), sd = P.sideOn(e, q), x = s < 700 ? R.split(e, s) : 1e9, end = [lim[0] - 0.55, lim[1] + 0.55]; if (!P.wallOn(e, q, -1) && !e.fork) end[0] = lim[0] + 0.1; if (!P.wallOn(e, q, 1) && !e.fork) end[1] = lim[1] + 0.2; if (e.fork) end[i] = g * (s < R.NOSE ? x + 0.01 : Math.min(Math.abs(end[i]), x + 0.01));
    const foot = [-1, 1].map((k) => FOOT[P.wallOn(e, q, k)] ?? 0);      // how dark it is along the foot of what stands on either side
    for (let c = 0; c < w; c++) { b.vert(s, end[0] + (end[1] - end[0]) * c / (w - 1), 0, [0, 0, 1], [1, 1, 1], 0, 0, 0, 0); b.a.aFx.splice(-4, 4, ...foot, lim[0], lim[1]); b.a.aE.push(pa[0], pa[1], pa[2], pa[3]); b.a.aP.push(pa[4], pa[5], pa[6], pa[7]); b.a.aX.push(...sd); }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < w - 1; c++) { const k = r * w + c; b.ix.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); }
  const marks = P.marksOf(e).filter((m) => m.s >= s0 && m.s < s0 + CHUNK).slice(0, MAX_MARKS).map((m) => { if (m.s > s0 + CHUNK - 12) throw new Error(`stencil crosses a chunk: ${e.id} ${m.s}`); return new THREE.Vector4(m.s - s0, m.d, m.m, 1); });
  while (marks.length < MAX_MARKS) marks.push(new THREE.Vector4(0, 0, 0, 0)); 
  const cross = P.crossesOf(e).filter(([c]) => c >= s0 && c < s0 + CHUNK).slice(0, MAX_CROSS).map(([c, k]) => new THREE.Vector4(c - s0, P.mouth(k), k, 1)); while (cross.length < MAX_CROSS) cross.push(new THREE.Vector4(0, 0, 0, 0)); return { geometry: b.geometry(), marks, cross };
}

// Shadows under whatever crosses overhead: vec4(centre s, half length, strength)
export function bandsFor(e, ci) {
  const out = []; for (const o of e.over) if (o.kind !== 'frame' && o.s > ci * CHUNK - 30 && o.s < (ci + 1) * CHUNK + 30 && out.length < MAX_BANDS) out.push(new THREE.Vector4(P.gs(e, o.s), o.len / 2, o.kind === 'gantry' ? 0.3 : 1, 0));
  while (out.length < MAX_BANDS) out.push(new THREE.Vector4(-999, 0, 0, 0)); return out;
}
