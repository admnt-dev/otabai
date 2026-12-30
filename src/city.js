// ---------------------------------------------------------------------------
// Buildings. The skyline stands 250 to 900 m out, as before. Two districts also
// have fronts right beside the road: Shibuya's glass and screens, Shinjuku's shops.
// Nothing may stand on any road that could ever be in sight from here.
// ---------------------------------------------------------------------------
import * as R from './road.js';
import * as P from './scenery.js';
import { seeded } from './textures.js';
import { CHUNK } from './kinds.js';
import { FASCIA, HANG } from './adverts.js';

/** Every road that can be in sight from e, as points [x, z, s, kind] in e's own frame, sorted into 100 m squares. kind 0: e itself or its twin at the fork. */
function around(e) {
  const grid = new Map(), seen = new Set(), add = (p, from, to, kind) => { for (let s = Math.max(0, from); s <= Math.min(p.e.len, to); s += 20) { const q = R.placed(p, s, {}), k = `${Math.floor(q.x / 100)},${Math.floor(q.z / 100)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([q.x, q.z, p.S0 + s, kind]); } };
  const visit = (p, deep, kind) => {
    const key = `${p.e.i}:${Math.round(p.x / 4)}:${Math.round(p.z / 4)}`; if (seen.has(key) || p.S0 > e.len + 2000 || p.S0 + p.e.len < -2000) return; seen.add(key);
    if (e.type === 'main' && p.e !== e && p.e.type === 'main' && Math.abs(p.S0) < 1) return add(p, 0, 1900, kind);      // the other road at the fork: only its first stretch is ever in sight together with this one
    add(p, Math.max(-2000 - p.S0, e.type !== 'main' && p.e.type === 'main' ? 2560 : 0), e.len + 2000 - p.S0, kind); if (deep > 2) return;
    const home = (x) => x.type === 'main', skip = (x) => home(e) && home(x) && !home(p.e);      // the way back up leads to this very road again, further on
    for (const l of p.e.outs) if (!skip(l.b)) visit(R.onto(p, l), deep + 1, home(l.b) ? 1 : 2); for (const l of p.e.ins) { if (skip(l.a)) continue; const q = R.before(p, l); visit(q, deep + 1, l.a.type === 'main' ? 1 : 2); if (!deep && !l.at && !l.exit) for (const o of l.a.outs) if (o !== l && !o.exit) visit(R.onto(q, o), 1, 0); }
  };
  visit({ e, S0: 0, x: 0, y: 0, z: 0, h: 0 }, 0, 0); return grid;
}
let near = null;
const roadsNear = () => (near ||= R.EDGES.map(around));
/** From the expressway the streets only come into sight near its ramps: before that (low) they are no obstacle. */
/** Is (x, z), at metre s, at least need metres from every road? own: how far along its own road to start counting. streets: a smaller distance for ramps and streets. */
const clear = (grid, x, z, s, need, own = 0, streets = need, low = false) => { const m = Math.max(need, streets), a = Math.floor((x - m) / 100), b = Math.floor((x + m) / 100), c = Math.floor((z - m) / 100), d = Math.floor((z + m) / 100); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = grid.get(`${i},${j}`); if (l) for (const p of l) { if (Math.abs(p[2] - s) > 2600 || (!p[3] && Math.abs(p[2] - s) < own) || (p[3] === 2 && low && s < 2560)) continue; const n = p[3] === 2 ? streets : need; if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < n * n) return false; } } return true; };
const spot = (e, s, d) => { const p = R.poseOn(e, s); return [p.x + Math.cos(p.h) * d, p.z + Math.sin(p.h) * d]; };

/**
 * Far towers. Each is a small stack of boxes (plinth, setbacks, plant room, mast, sign) that share one window grid. Between them and the
 * viaduct there are only roofs, all well below the deck. c = [width at the top, kind]: kind 0 windows, 1 plant or mast, 2 lit sign, 3 low roof.
 */
export function buildTowers() {
  const r = seeded(4242), roads = roadsNear();
  return R.EDGES.map((e) => Array.from({ length: e.len / CHUNK }, (_, ci) => {
    const list = [], pts = roads[e.i], sea = (s) => e.id === 'bayshore' && s > 520 && s < 3300; list.beacons = [];
    for (let i = 0; i < 34; i++) for (const side of [-1, 1]) {
      // depth is spread evenly over the area, so the back rows are the fullest; whole districts rise and fall along the road
      const s = (ci + (i + r()) / 34) * CHUNK, wet = sea(s), far = Math.sqrt(r()), dist = wet ? 560 + 420 * far : 250 + 650 * far, d = side * dist, low = R.above(e, s), [x, z] = spot(e, s, d);
      const district = 0.5 + 0.5 * Math.sin(s / 410 + side * 1.3 + e.i * 2) * Math.sin(s / 173 + side), tall = r() ** 2.4, h = 46 + 40 * r() + tall * (95 + 190 * far) * (0.35 + 0.65 * district), w = 20 + 22 * r() + h * 0.05, l = 20 + 22 * r() + h * 0.05, rnd = r(), style = r(), lit = r(), mast = r();
      if ((wet && i % 2) || !clear(pts, x, z, s, (e.type === 'main' ? 230 : 150) + Math.max(w, l) * 0.7, 0, 150 + Math.max(w, l) * 0.7, e.type === 'main')) continue;
      const add = (w, h, l, up, taper = 1, kind = 0, dd = 0) => list.push({ s, d: d + dd, w, h, l, up: up - low, z: up, rnd, c: [taper, kind, 0] }); let top = h, tw = w, tl = l;
      if (h < 80) add(w, h, l, 0);
      else if (style < 0.34) { const a = h * (0.45 + 0.2 * r()), b = a + (h - a) * 0.6; add(w, a, l, 0); add(w * 0.78, b - a, l * 0.8, a); tw = w * 0.56; tl = l * 0.6; add(tw, h - b, tl, b); }        // stepped
      else if (style < 0.6) { const a = h * 0.8; add(w, a, l, 0); add(w, h - a, l, a, 0.5); tw *= 0.5; tl *= 0.5; }                                                                                 // tapered crown
      else if (style < 0.78) { tw = w * 0.72; tl = l * 0.72; add(w, h, l, 0, 0.72); }                                                                                                               // tapered all the way
      else { add(w, h * 0.94, l, 0); add(w * 0.5, h, l * 1.04, 0); tw = w * 0.5; }                                                                                                                  // slab with a proud core
      if (r() < 0.75) { const ph = 3 + r() * 5; add(tw * 0.55, ph, tl * 0.6, top, 1, 1); top += ph; }
      if (h > 120 && mast < 0.6) { const m = 18 + r() * 34; add(1.5, m, 1.5, top, 0.3, 1); top += m; }
      if (h > 60 && dist < 620 && lit < 0.16) add(0.8, 5 + r() * 4, l * 0.62, h * (h < 80 || style < 0.34 ? 0.98 : 0.7) - 9, 1, 2, -side * (w * 0.5 + 0.6));
      if (h > 135) list.beacons.push({ s, d, up: top - low + 0.6, rnd });
    }
    for (let i = 0; i < 32; i++) for (const side of [-1, 1]) {
      const s = (ci + (i + r()) / 32) * CHUNK, d = side * (55 + r() * 215), w = 12 + r() * 18, l = 12 + r() * 18, h = 6 + r() * 12, rnd = r(); if (!sea(s) && clear(pts, ...spot(e, s, d), s, 34 + w, 0, 34 + w, e.type === 'main')) list.push({ s, d, w, h, l, up: -R.above(e, s), z: 0, rnd, c: [1, 3, 0] });
    }
    if (e.home === 'shinjuku' && e.type !== 'down' && e.type !== 'up') for (const [s, d] of [e.fork ? [2900, 240] : [1020, 190]]) if (s >= ci * CHUNK && s < (ci + 1) * CHUNK) {
      const low = R.above(e, s), add = (dd, w, h, l, up, taper = 1, kind = 0, c = 0.62) => list.push({ s, d: d + dd, w, h, l, up: up - low, z: up, rnd: c, c: [taper, kind, 0] }); add(0, 104, 118, 40, 0); add(0, 22, 134, 34, 0);
      for (const g of [-1, 1]) { add(g * 34, 34, 178, 34, 0); add(g * 34, 25, 34, 25, 178, 1); add(g * 34 - 9, 7, 12, 25, 212, 1, 1); add(g * 34 + 9, 7, 12, 25, 212, 1, 1); list.beacons.push({ s, d: d + g * 34 - 9, up: 225 - low, rnd: 0.2 }, { s, d: d + g * 34 + 9, up: 225 - low, rnd: 0.2 }); }
    }
    return list;
  }));
}

/**
 * Fronts beside the road, built up from boxes: c = [style, kind, picture or room]. Kinds: 0 upper floors, 2 lit screen, 3 light box, 4 dark steel,
 * 6 one shop at street level, 7 painted cloth, wood or metal. Style: for walls cladding + 8 * windows, for signs how bright they are, for 7 the paint.
 * list.props holds what stands on the roofs and pavements: { type: items }.
 */
const RIBBON = 0, PUNCHED = 1, BALCONY = 2, CURTAIN = 3, BLANK = 4, FINS = 5, WALLS = [0, 0, 1, 2, 3, 4, 5, 5, 6, 7];
const STORE = 0, LOBBY = 1, EATERY = 2, SHUT = 3, CLOTHES = 4, CLINIC = 5, GARAGE = 6, DARKENED = 7;
function kitOf(r) {
  // pictures are dealt like cards, so a sign only comes round again after all the others
  const deal = (from, n) => { let left = []; return () => { if (!left.length) { left = Array.from({ length: n }, (_, i) => from + i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; } } return left.pop(); }; };
  const pick = (...a) => { const sum = a.reduce((q, [w]) => q + w, 0); let x = r() * sum; for (const [w, v] of a) if ((x -= w) <= 0) return v; return a[a.length - 1][1]; };
  return { poster: deal(0, 16), upright: deal(16, 16), square: deal(32, 4), store: deal(FASCIA, 6), fascia: deal(FASCIA + 6, 26), hang: deal(HANG, 32), pick, glow: (lo, hi, off = 0.25) => (r() < off ? 0.04 : 1.35 * (lo + (hi - lo) * r() ** 1.2)) };
}
/**
 * One building on its lot. o: { c middle, l length, w depth, h height, front (d of its face), side, up (street level), zone, shape, floors: true for shops at street level }.
 */
function house(r, K, put, prop, o) {
  const { c, l, w, h, front, side, up, zone, shape } = o, lo = c - l / 2, hi = c + l / 2, ginza = zone === 'ginza', shin = zone === 'shinjuku', wall = WALLS[Math.floor(r() * WALLS.length)], big = shape === 'block' || shape === 'tower';
  const win = shape === 'tower' ? K.pick([3, CURTAIN], [2, RIBBON], [2, FINS]) : shape === 'block' ? K.pick([3, BLANK], [2, CURTAIN], [1, FINS], [1, RIBBON]) : ginza ? K.pick([3, CURTAIN], [2, FINS], [3, PUNCHED], [2, RIBBON]) : shape === 'pencil' ? K.pick([3, BALCONY], [2, RIBBON], [3, PUNCHED], [1, CURTAIN], [1, BLANK]) : K.pick([4, RIBBON], [3, PUNCHED], [1.5, CURTAIN], [1.5, BALCONY], [1, FINS]);
  const lit = Math.min(49, Math.round(r() < 0.2 ? 2 + r() * 5 : 12 + r() * (shape === 'tower' ? 34 : 30))), rnd = r(), gh = o.shops ? (big ? 4.6 : 3.5 + r() * 0.8) : 0;
  /** A mass: from a to b along the road, set back in from the front line, y0 to y1 above the street. */
  const asleep = r() < 0.42 ? 0.45 + r() * 0.4 : 0;                // from this height up most people have gone home
  const mass = (a, b, back, y0, y1, st = wall + 8 * win, depth = w, q = lit, kind = 0, rn = rnd) => {
    const cut = y0 + Math.round((y1 - y0) * asleep / 3.4) * 3.4; if (asleep && q > 11 && y1 - cut > 3.4 && cut - y0 > 3.4) { lump(a, b, back, y0, cut, st, depth, q, kind, rn); lump(a, b, back, cut, y1, st, depth, 2 + Math.round(rn * 4), kind, rn); } else lump(a, b, back, y0, y1, st, depth, q, kind, rn);
  };
  const lump = (a, b, back, y0, y1, st, depth, q, kind, rn) => put({ s: (a + b) / 2, d: front + side * (back + (depth - back) / 2), w: depth - back, h: y1 - y0, l: b - a, up: up + y0, rnd: rn, c: [st, kind, q] });
  const bare = wall + 8 * BLANK, roofs = [];
  if (shape === 'pencil') {
    // one flat to a floor, the stairs or the lift in a tower of their own beside it; often the top floors step back
    const stair = r() < 0.6 ? 1.5 + r() * 0.8 : 0, left = r() < 0.5, a = lo + (stair && left ? stair : 0), b = hi - (stair && !left ? stair : 0), step = h > 19 && r() < 0.42 ? 3 + r() * 5 : 0; mass(a, b, 0, gh, h - step); if (step) { const back = 1.6 + r() * 2.2; mass(a, b, back, h - step, h); roofs.push([a, b, back, h], [a, b, 0, h - step, back]); } else roofs.push([a, b, 0, h]);
    if (stair) mass(left ? lo : b, left ? a : hi, r() < 0.5 ? 0.9 : -0.35, gh, h + 1.4 + r() * 2, bare, w * 0.7, 6, 0, r());
  } else if (shape === 'mid' || shape === 'low') {
    const kind = r(), split = l > 11 && kind < 0.34, step = h > 16 && kind > 0.6;
    if (split) { const m = lo + l * (0.3 + 0.4 * r()), dh = (r() - 0.5) * 6, w2 = WALLS[Math.floor(r() * WALLS.length)] + 8 * K.pick([1, RIBBON], [1, BLANK], [1, BALCONY], [1, FINS]); mass(lo, m, 0, gh, h); mass(m, hi, 0.5 + r() * 1.4, gh, h + dh, w2, w, lit, 0, r()); roofs.push([lo, m, 0, h], [m, hi, 1, h + dh]); }
    else if (step) { const cut = h * (0.55 + 0.25 * r()), back = 2 + r() * 3.5; mass(lo, hi, 0, gh, cut); mass(lo + (r() < 0.5 ? l * 0.2 : 0), hi, back, cut, h); roofs.push([lo, hi, back, h], [lo, hi, 0, cut, back]); }
    else { mass(lo, hi, 0, gh, h); roofs.push([lo, hi, 0, h]); if (r() < 0.35) mass(c - 1.2, c + 1.2, -0.4, gh + 1, h + 2.2, bare, 4, 0, 0, r()); }
  } else if (shape === 'block') {
    // a department store: a heavy mass with one glazed corner and a lower wing
    const g = lo + l * (0.22 + 0.16 * r()), flip = r() < 0.5, dh = 4 + r() * 8, A = flip ? [hi - (g - lo), hi] : [lo, g], B = flip ? [lo, hi - (g - lo)] : [g, hi]; mass(...A, -0.3, gh, h + 1.5, wall + 8 * CURTAIN, w, 34, 0, r()); mass(...B, 0.4, gh, h - dh * (r() < 0.6 ? 1 : 0)); roofs.push([...B, 0.4, h]); mass(B[0] + l * 0.1, B[1] - l * 0.12, 3.5, h - dh, h - 0.5, bare, w, 4, 0, r());
  } else {
    const pod = 9 + r() * 5; mass(lo - 1.5, hi + 1.5, -2.5, gh, pod, wall + 8 * CURTAIN, w, 30, 0, r()); mass(lo + 1, hi - 1, 1.5, pod, h * 0.86); mass(lo + 3, hi - 3, 3.5, h * 0.86, h, wall + 8 * (r() < 0.5 ? FINS : win)); roofs.push([lo + 3, hi - 3, 3.5, h]);
  }
  // --- roofs: plant, tanks, railings, aerials, now and then the back of a hoarding
  for (const [a, b, back, y, deep] of roofs) {
    const L = b - a, at = (x) => a + x * L, D = (x) => front + side * (back + x), Y = up + y, room = deep || w - back; if (y > 58) { mass(at(0.2), at(0.75), back + 4, y, y + 4, bare, Math.min(w, back + 14), 0); if (r() < 0.6) prop('aerial', { s: at(0.5), d: D(7), up: Y + 4, h: 1.6 }); continue; }
    if (!deep && L > 4.2 && r() < 0.7) { const q = 2.2 + r() * 2.4, x = 0.3 + r() * 0.4; mass(at(x) - q / 2, at(x) + q / 2, back + 1.8 + r() * 2, y, y + 2.5 + r() * 1.6, bare, Math.min(w, back + 7), 0, 0, r()); if (r() < 0.4) prop('tank', { s: at(x), d: D(4), up: Y + 2.9, yaw: r() * 6 }); }
    else if (!deep && r() < 0.35) prop('tank', { s: at(0.25 + 0.5 * r()), d: D(2.6), up: Y, yaw: r() * 6 });
    if (room > 1.5) for (let k = 0, n = Math.floor(r() * (deep ? 2 : 3.4)); k < n; k++) prop('condenser', { s: at(0.14 + 0.72 * r()), d: D(Math.min(room - 0.8, 0.8 + r() * 2.2)), up: Y, flip: side < 0, yaw: r() < 0.3 ? 1.571 : 0, w: 1, h: 0.85 + r() * 0.5 });
    if (r() < 0.62) for (let s = a + 1.25, n = 0; s < b - 1 && n < 14; s += 2.5, n++) prop('parapet', { s, d: D(0.25), up: Y, h: r() < 0.03 ? 0.7 : 1 });
    if (!deep && r() < 0.36) prop('aerial', { s: at(0.1 + 0.8 * r()), d: D(1.2 + r() * 2), up: Y, yaw: r() * 6, h: 0.8 + r() * 0.7 });
    if (!deep && !ginza && L > 6 && y < 30 && r() < (o.shops ? 0.10 : 0.18)) { const bw = Math.min(L - 1, 9); put({ s: (a + b) / 2, d: D(2), w: 0.4, h: bw / 2, l: bw, up: Y + 1.6, c: [K.glow(0.12, 0.6, 0.3), 3, K.poster()] }); for (const g of [-0.4, 0, 0.4]) put({ s: (a + b) / 2 + g * bw, d: D(2.7), w: 0.16, h: bw / 2 + 1.5, l: 0.16, up: Y, c: [0, 4, 0] }); }
  }
  // --- street level: each shop its own width, depth, sign and hours
  const sign = (s, y, len, tall, art, glow, off = 0.1, kind = 3) => put({ s, d: front - side * off, w: 0.16, h: tall, l: len, up: up + y, c: [glow, kind, art] });
  if (o.shops) {
    let s = lo; const soffit = []; while (s < hi - 0.4) {
      let q = big ? 6 + r() * 5 : 3 + r() * 3.6; if (hi - s - q < 2.6) q = hi - s; const e = s + q, m = (s + e) / 2, lobby = q < 4 && r() < 0.5 || (shape === 'tower' && r() < 0.6), T = lobby ? LOBBY : K.pick(...(ginza ? [[5, CLOTHES], [1.6, CLINIC], [1.2, EATERY], [1.5, DARKENED], [0.8, SHUT], [0.5, STORE]] : shin ? [[1.4, STORE], [3.6, EATERY], [1.6, CLINIC], [1.8, SHUT], [1, CLOTHES], [0.8, DARKENED], [0.7, GARAGE]] : [[1.2, STORE], [2, EATERY], [1.6, CLINIC], [1.6, SHUT], [2.8, CLOTHES], [1, DARKENED], [0.5, GARAGE]]));
      const deep = T === GARAGE ? 0.5 : T === LOBBY ? 1.0 + r() * 1.2 : r() < 0.4 ? 0.7 + r() * 0.9 : 0.16, off = (x) => front - side * x; put({ s: m, d: front + side * (deep + (w - deep) / 2), w: w - deep, h: gh, l: q, up, rnd: r(), c: [wall, 6, T + ((s === lo && o.open & 1) || (e === hi && o.open & 2) ? 10 : 0)] }); if (deep > 0.4) soffit.push([s, e, deep]);
      const dark = T === SHUT || T === DARKENED;
      if (T === STORE) sign(m, gh - 0.72, q - 0.2, 0.62, K.store(), 0.62 + 0.2 * r(), 0.12);
      else if (T !== GARAGE && T !== LOBBY && r() < 0.8) { const len = Math.min(q - 0.4, 1.6 + r() * (ginza ? 1.4 : 2.8)), tall = Math.min(len / 4, 0.62), x = (q - len - 0.3) * (r() - 0.5); sign(m + x, gh - 0.62 + (0.5 - tall) / 2, len, tall, K.fascia(), dark ? 0.03 : K.glow(0.10, 0.5, ginza ? 0.15 : 0.25)); }
      if (!lobby && T !== GARAGE && r() < 0.34) { const cloth = r() < 0.5, out = 0.7 + r() * 0.7; put({ s: m, d: off(out / 2), w: out, h: cloth ? 0.34 : 0.09, l: q - 0.3 - r() * 0.6, up: up + gh - (cloth ? 1.02 : 0.84), c: [cloth ? 1 + Math.floor(r() * 4) : r() < 0.5 ? 0 : 5, 7, 0] }); }
      if (T !== LOBBY && r() < (ginza ? 0.14 : 0.34)) { const z = 0.5 + r() * 0.35; put({ s: s + 0.4 + r() * (q - 0.8), d: off(0.28 + z / 2), w: z, h: z, l: 0.13, up: up + 2.75 + r() * 0.8, c: [dark ? 0.03 : K.glow(0.14, 0.5, 0.2), 3, K.hang()] }); }
      if (r() < (ginza ? 0.04 : dark ? 0.42 : 0.16) && q > 3) prop(`vend${Math.floor(r() * 3)}`, { s: m + (r() - 0.5) * (q - 1.6), d: off(0.42), up: up + 0.18, flip: side < 0 });
      if (!dark && T !== GARAGE && r() < 0.26) prop('stand', { s: s + 0.5 + r() * (q - 1), d: off(0.7 + r() * 0.7), up: up + 0.18, yaw: (r() - 0.5) * 0.5 });
      if (r() < 0.10) for (let k = 0, n = 2 + Math.floor(r() * 5); k < n; k++) prop('cycle', { s: s + 0.5 + k * 0.52, d: off(1.0), up: up + 0.18, flip: side < 0, yaw: (r() - 0.5) * 0.25 }); else if (r() < (ginza ? 0.2 : 0.08)) prop('planter', { s: e - 0.6, d: off(0.45), up: up + 0.18 });
      s = e;
    }
    if (r() < 0.5) put({ s: c, d: front - side * 0.04, w: 0.3, h: 0.22, l, up: up + gh - 0.06, c: [wall === 4 ? 0 : 6, 7, 0] });
  }
  // --- signs on the wall above: small, few, mostly dim; none at all on many houses
  const top = Math.min(h - 2, 22), busy = ginza ? 0.12 : shin ? 0.46 : 0.38;
  if (!big) for (let y = gh + 0.5; y < Math.min(top, 14); y += 3.4) if (r() < busy) { const len = Math.min(l - 1, 1.6 + r() * 2.2); sign(lo + len / 2 + 0.4 + r() * (l - len - 0.8), up < -1 ? y + 24 : y, len, len / 4, K.fascia(), K.glow(0.08, 0.4, 0.35)); }
  if (r() < (big ? 0.2 : ginza ? 0.16 : shin ? 0.74 : 0.60) && h > 11) { const bh = 3.4 + r() * 2.8, y = (up < -1 ? 27 : gh + 0.8) + r() * Math.max(0, Math.min(up < -1 ? h - 32 : 7, h - gh - bh - 1.5)), s = r() < 0.6 ? lo + 0.35 : hi - 0.35, n = shin && r() < 0.3 && y + bh * 2 < h ? 2 : 1; if (y + bh < h) for (let k = 0; k < n; k++) put({ s, d: front - side * (0.3 + bh / 8), w: bh / 4, h: bh, l: 0.24, up: up + y + k * (bh + 0.25), c: [K.glow(0.14, 0.52, 0.22), 3, K.upright()] }); }
}

export function buildFronts() {
  const r = seeded(777), roads = roadsNear(), K = kitOf(r), props = {}, streets = streetFronts(r, roads, K);
  const lists = R.EDGES.map((e) => {
    const n = e.len / CHUNK, at = (o) => Math.min(n - 1, Math.max(0, Math.floor(o.s / CHUNK))), out = Array.from({ length: n }, () => []), put = (o) => out[at(o)].push({ rnd: r(), ...o }), prop = (type, o) => { ((props[type] ||= R.EDGES.map((q) => Array.from({ length: q.len / CHUNK }, () => [])))[e.i][at(o)]).push(o); };
    if (e.type === 'street') { streets(e, put, prop); return out; } if (e.id !== 'shibuya' && e.id !== 'shinjuku') return out;
    const pts = roads[e.i], shib = e.id === 'shibuya', zones = shib ? [[450, 2760, -1], [450, 2760, 1]] : [[1950, 2860, -1], [2000, 2800, 1], [500, 980, 1]];
    for (const [from, to, side] of zones) {
      let s = from, last = 0;
      while (s < to) {
        const slim = r() < 0.42, l = slim ? 6 + r() * 4 : shib ? 13 + r() * 20 : 11 + r() * 15, gap = r() < 0.07 ? 2 + r() * 3 : 0.15 + r() * 0.8, c = s + l / 2, B = R.barriersOn(e, c)[side < 0 ? 0 : 1], off = shib ? 4.2 + r() * 5.5 : 5 + r() * 8, w = slim ? 11 + r() * 6 : 14 + r() * 13, front = B + side * off, rise = shib ? (r() < 0.38 ? 4 + r() * 10 : 16 + r() * (slim ? 26 : 58)) : 4 + r() * (slim ? 20 : 15), h = 26 + rise;
        s += l + gap; if (Math.abs(R.curveOn(e, c)) > 1e-4 && side === Math.sign(R.curveOn(e, c))) s += l * w * Math.abs(R.curveOn(e, c)) * 0.6;
        if (e.over.some((o) => o.kind === 'bridge' && Math.abs(o.s - c) < l / 2 + 12) || !clear(pts, ...spot(e, c, front + side * w / 2), c, 30 + w / 2, 130, 30 + w / 2, true)) { last = 0; continue; }
        house(r, K, put, prop, { c, l, w, h, front, side, up: -26, zone: shib ? 'shibuya' : 'shinjuku', shape: slim ? 'pencil' : rise > 48 ? 'tower' : 'mid', shops: false });
        // now and then a screen: on the wall that faces the traffic, if it clears the neighbour, or along the road
        const top = rise, room = top - Math.max(1, last), lo = c - l / 2;
        if (shib && !slim && room > 9 && r() < 0.42) { const sq = r() < 0.3, sw = Math.min(w - 2, sq ? 7.5 : 11), sh = sq ? sw : sw / 2; if (room > sh + 1.5) put({ s: lo - 0.3, d: front + side * (sw / 2 + 0.6), w: sw, h: sh, l: 0.4, up: Math.max(1, last) + 1 + r() * Math.min(12, room - sh - 1.5), c: [K.glow(0.3, 0.95, 0.15), 2, sq ? K.square() : K.poster()] }); }
        else if (!slim && r() < (shib ? 0.24 : 0.10) && top > 8) { const sl = Math.min(l - 2, 9), sh = sl / 2; put({ s: c, d: front - side * 0.3, w: 0.4, h: sh, l: sl, up: Math.min(3 + r() * 9, Math.max(2.2, top - sh - 0.8)), c: [K.glow(0.25, 0.8, 0.2), 2, K.poster()] }); }
        last = top;
      }
    }
    return out;
  });
  lists.props = props; return lists;
}

/** The three streets, lot by lot. After the maps: most lots are narrow and deep, a few blocks are huge, and west Shinjuku has towers standing back behind plazas. */
function streetFronts(r, roads, K) {
  return (e, put, prop) => {
    const pts = roads[e.i], zone = e.id.split('-')[0], shib = zone === 'shibuya', shin = zone === 'shinjuku', ginza = zone === 'ginza';
    const blocked = (a, b) => { for (const [c, k] of P.crossesOf(e)) { const m = P.mouth(k); if (m && a < c + m + 1.5 && b > c - m - 1.5) return c + m + 1.5; } for (const o of e.over) if (o.kind === 'rail' && a < o.s + o.len / 2 + 1.5 && b > o.s - o.len / 2 - 1.5) return o.s + o.len / 2 + 1.5; return 0; };
    for (const side of [-1, 1]) {
      let s = 4, since = 0; while (s < e.len - 6) {
        if (shin && side < 0 && s > 720 && s < 1000) { s = 1000; }
        let shape = since > 3 && r() < 0.16 ? (shin && r() < 0.6 ? 'tower' : 'block') : K.pick([ginza ? 3 : 4.6, 'pencil'], [ginza ? 5 : 3.4, 'mid'], [ginza ? 0.3 : 1.5, 'low']), l = shape === 'pencil' ? 5 + r() * 3.6 : shape === 'low' ? 5 + r() * 6 : shape === 'mid' ? 9.5 + r() * 10 : shape === 'block' ? 22 + r() * 12 : 27 + r() * 9;
        if (s + l > e.len - 4) l = e.len - 4 - s; if (l < 4.5) break; const wait = blocked(s, s + l); if (wait) { const [c, k] = P.crossesOf(e).find(([c, k]) => Math.abs(c + P.mouth(k) + 1.5 - wait) < 0.01) || [wait - 6, 0], room = c - P.mouth(k) - 1.5 - s; if (k && room > 5) { l = room; if (l < 10) shape = 'pencil'; else if (l < 20) shape = 'mid'; } else { s = wait; continue; } }
        const c = s + l / 2, corner = P.crossesOf(e).find(([q, k]) => k === 2 && (Math.abs(s - q - P.mouth(k) - 1.5) < 3 || Math.abs(s + l - q + P.mouth(k) + 1.5) < 3)), past = corner && s > corner[0]; if (corner) { shape = 'block'; if (past) l = Math.max(l, 24); }
        const plaza = shape === 'tower' ? 7 : shape === 'mid' && r() < 0.12 ? 1.8 : r() < 0.3 ? 0.3 + r() * 0.5 : 0, off = P.pavement(e, c, side) + plaza, B = R.barriersOn(e, c)[side < 0 ? 0 : 1], w = corner ? 30 : shape === 'tower' ? 26 : shape === 'block' ? 24 : 12 + r() * 9, front = B + side * off, bend = R.curveOn(e, c), lo = s, m = s + l / 2;
        const h = corner ? 38 + r() * 10 : shape === 'tower' ? 62 + r() * 34 : shape === 'block' ? 27 + r() * 13 : shape === 'low' ? 7 + r() * 7 : shape === 'pencil' ? (ginza ? 26 : 18) + r() * 17 : (ginza ? 24 : 15) + r() * 17;
        s += l * (1 + Math.max(0, side * bend * (off + 8))) + (r() < 0.14 ? 1.4 + r() * 1.6 : 0.10); since = shape === 'tower' || shape === 'block' ? 0 : since + 1; if (!clear(pts, ...spot(e, m, front + side * w / 2), m, 26 + w / 2, 130, 7 + w / 2)) continue;
        house(r, K, put, prop, { c: m, l, w, h, front, side, up: 0, zone, shape, shops: true, open: (P.crossAt(e, lo - 2.4, 0.5) ? 1 : 0) + (P.crossAt(e, lo + l + 2.4, 0.5) ? 2 : 0) });
        const wallAd = (sc, y, sl, sh, art, glow) => put({ s: sc, d: front - side * 0.35, w: 0.3, h: sh, l: sl, up: y, c: [glow, 2, art] }), headAd = (y, sw, sh, art, glow) => put({ s: lo - 0.45, d: front + side * (sw / 2 + 0.5), w: sw, h: sh, l: 0.3, up: y, c: [glow, 2, art] });
        // the scramble keeps its screens, of different sizes and not all of them bright
        if (corner) { if (past) { headAd(side < 0 ? 9 : 12, side < 0 ? 18 : 13, side < 0 ? 9 : 6.5, K.poster(), 0.95); if (side < 0) headAd(21, 8, 8, K.square(), 0.5); wallAd(lo + 8, 10, 13, 6.5, K.poster(), 0.75); } else { wallAd(lo + l - 7.5, side < 0 ? 8 : 13, 13, 6.5, K.poster(), 0.8); wallAd(lo + l - 4.5, side < 0 ? 18 : 23, 7, 7, K.square(), 0.35); } continue; }
        if (shape === 'block' && r() < 0.6) wallAd(m, 8 + r() * 8, 8, r() < 0.5 ? 4 : 8, r() < 0.5 ? K.poster() : K.square(), K.glow(0.2, 0.7, 0.2)); else if (shib && h > 14 && l > 9 && r() < 0.2) wallAd(m, 6 + r() * 6, 7, 3.5, K.poster(), K.glow(0.25, 0.8, 0.2));
      }
      // along the kerb: control boxes, posts at driveways
      for (let q = 24 + r() * 40; q < e.len - 20; q += 38 + r() * 90) if (!P.crossAt(e, q, 5) && P.wallOn(e, q, side) === 'K') prop('cabinet', { s: q, d: R.barriersOn(e, q)[side < 0 ? 0 : 1] + side * (0.95 + r() * 0.3), up: 0.18, flip: side < 0, h: 0.85 + r() * 0.4, l: 0.8 + r() * 0.8 });
      for (const [a, b] of P.drivesOf(e, side)) for (let q = a + 0.4; q < b; q += 1.35) prop('bollard', { s: q, d: R.barriersOn(e, q)[side < 0 ? 0 : 1] + side * 0.5, up: 0.05 });
      for (const [c, k] of P.crossesOf(e)) { const m = P.mouth(k) || 3.2; for (const g of [-1, 1]) { const q = c + g * (m + 1.2), D = (x) => R.barriersOn(e, x)[side < 0 ? 0 : 1]; if (g < 0) prop('crosspole', { s: q, d: D(q) + side * 0.8, up: 0.1, flip: side < 0 }); for (let j = 0; j < 3; j++) prop('bollard', { s: q + g * (0.8 + j * 1.3), d: D(q) + side * 1.0, up: 0.17 }); } }
    }
    if (shin) { const c = 860, B = R.barriersOn(e, c)[0], d = B - P.pavement(e, c, -1) - 12; put({ s: c, d, w: 22, h: 24, l: 256, up: 0, rnd: 0.31, c: [1 + 8 * CURTAIN, 0, 40] }); put({ s: c + 20, d: d - 4, w: 14, h: 40, l: 90, up: 24, rnd: 0.8, c: [1 + 8 * RIBBON, 0, 26] }); for (const q of [775, 935]) put({ s: q, d: d + 11.3, w: 0.4, h: 6, l: 12, up: 13, c: [0.7, 2, K.poster()] }); }
  };
}
