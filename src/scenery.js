// ---------------------------------------------------------------------------
// What stands where along each district road, and how it is lit and painted.
// Looks only: the line, grades and barriers come from road.js.
//
// The lighting plan is cut into 40 m cells with one pair of lamps in the middle
// of each, stored as a small texture so every shader reads the same lamps.
// Shaders number the metres of all the roads in one go: see gs().
// ---------------------------------------------------------------------------
import * as R from './road.js';
import { mod, NOSE, EDGES, LANE } from './road.js';

export const CELL = 40, PAD = 800, TAIL = 1200;
let total = 0; for (const e of EDGES) { e.base = total; total += PAD + Math.ceil(e.len / CELL) * CELL + TAIL; }
export const CELLS = total / CELL;
/** One number line for the shaders: every road in turn, with room for 800 m before its start and 1200 m after its end. */
export const gs = (e, s) => e.base + PAD + s;
export const LAMP_H = 9.2, LAMP_IN = [2.0, 2.4], LAMP_D = [-5.3, 7.0];   // lamp heads: height, metres in from the barriers, usual place
export const TUN_H = 5.75, TUN_D = [-4.7, 6.2];         // tube rows under a roof
export const JOINT = 50, JOINT_AT = 10;                 // steel expansion joint every 50 m

const LED = [0.86, 0.96, 1.12], AMBER = [1.22, 0.62, 0.2], CREAM = [1.16, 0.9, 0.58], WARM = [1.10, 0.90, 0.66];
// Wall styles. O open fence, W sound wall, G low wall with rails, B low steel rail over the bay, T tiled trench, U tunnel, D under the upper deck.
// [until, left, right]. roofs: [from, to, 1 tunnel | 2 upper deck]. K guard pipe along a street, M barricades across the mouth of a side street. red: painted curve. orange: no lane changes. dbl: thick broken lines beside the solid ones.
const LOOK = {
  shibuya: { walls: [[400, 'O', 'O'], [1360, 'G', 'G'], [1560, 'W', 'G'], [3420, 'G', 'G'], [9e9, 'O', 'O']], roofs: [], lamps: [[9e9, LED]], red: [[800, 1180], [1230, 1600], [1700, 2060]], orange: [], dbl: [], glow: [440, 3900] },
  shinjuku: { walls: [[400, 'O', 'O'], [1000, 'W', 'O'], [1160, 'O', 'O'], [1880, 'D', 'D'], [2600, 'O', 'O'], [3420, 'G', 'G'], [9e9, 'O', 'O']], roofs: [[1160, 1880, 2]], lamps: [[480, LED], [1160, AMBER], [1880, CREAM], [2720, AMBER], [9e9, LED]], red: [], orange: [[1080, 1960]], dbl: [], glow: [1960, 3900] },
  bayshore: { walls: [[440, 'O', 'O'], [680, 'W', 'W'], [3160, 'B', 'B'], [3480, 'W', 'W'], [9e9, 'O', 'O']], roofs: [], lamps: [[9e9, LED]], red: [], orange: [], dbl: [], glow: null },
  kasumigaseki: { walls: [[400, 'O', 'O'], [480, 'W', 'W'], [1120, 'T', 'T'], [1640, 'U', 'U'], [2080, 'T', 'T'], [2600, 'O', 'O'], [3420, 'G', 'G'], [9e9, 'O', 'O']], roofs: [[1120, 1640, 1]], lamps: [[440, LED], [2160, AMBER], [9e9, LED]], red: [], orange: [[980, 1680]], dbl: [[560, 2040]], glow: null },
};
const plain = (walls, lamps) => ({ walls: [[9e9, walls, walls]], roofs: [], lamps: [[9e9, lamps]], red: [], orange: [], dbl: [], glow: null });
for (const e of EDGES) if (e.type === 'down' || e.type === 'up') LOOK[e.id] = plain('G', LED); else if (e.type === 'street') LOOK[e.id] = plain('K', e.id === 'shibuya-street' ? LED : WARM);

// --- the streets ---
// Crossings, [s, kind]: 1 a side street with a zebra on either side of it, 2 the scramble, 3 a zebra on its own. Always half way between two lamp posts.
const CROSS = { 'shibuya-street': [[480, 1], [880, 2], [1280, 1], [1480, 3], [2280, 1]], 'shinjuku-street': [[440, 1], [680, 3], [1120, 1], [1480, 1], [2280, 1]], 'ginza-street': [[480, 1], [880, 1], [1240, 1], [1480, 3], [2280, 1]] };
export const crossesOf = (e) => CROSS[e.id] || [];
/** Half the width of the side street at a crossing. */
export const mouth = (kind) => (kind === 3 ? 0 : kind === 2 ? 13 : 7);
export const crossAt = (e, s, pad = 0) => crossesOf(e).find(([c, k]) => Math.abs(s - c) < mouth(k) + pad);
/** How far the house fronts stand back from the guard rail. The scramble and the station open up into squares. */
export function pavement(e, s, side) {
  const base = e.id === 'shibuya-street' ? 4.6 : e.id === 'shinjuku-street' ? 6.4 : 6.8, bump = (a, b, ease) => smooth(s, a - ease, a) * (1 - smooth(s, b, b + ease));
  if (e.id === 'shibuya-street') return base + (side < 0 ? 15 : 9) * bump(862, 898, 26); if (e.id === 'shinjuku-street' && side < 0) return base + 34 * bump(740, 1000, 8); return base;
}
/** Driveways across the pavement: [from, to] on one side. Uneven gaps, the same ones on every visit. */
const chance = (e, side, k) => { const x = Math.sin((e.i + 1) * 91.7 + side * 37.3 + k * 12.9898) * 43758.5453; return x - Math.floor(x); }, drives = new Map();
export function drivesOf(e, side) {
  const key = e.i * 2 + (side > 0), was = drives.get(key); if (was) return was; const o = []; if (e.type === 'street') for (let s = 46, k = 0; s < e.len - 40; k++) { const w = 4 + Math.round(chance(e, side, k) * 3); if (!crossAt(e, s, 9) && !crossAt(e, s + w, 9) && wallOn(e, s, side) === 'K' && wallOn(e, s + w, side) === 'K') o.push([s, s + w]); s += 58 + Math.round(chance(e, side, k + 0.5) * 105); }
  drives.set(key, o); return o;
}
/** What stands between pavement and road at s: 'pipe' rail, 'plate' guard rail, 'hedge', or 'drive' where cars cross. Changes every 24 to 60 m. */
export function railOn(e, s, side) {
  for (const [a, b] of drivesOf(e, side)) if (s >= a && s < b) return 'drive';
  const x = chance(e, side, Math.floor((s + 14 * Math.sin(Math.floor(s / 100) * 2.3)) / 40) + 0.25); return e.id === 'ginza-street' ? (x < 0.5 ? 'pipe' : x < 0.9 ? 'hedge' : 'plate') : x < 0.45 ? 'pipe' : x < 0.8 ? 'plate' : 'hedge';
}
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const upto = (list, s) => list.find((x) => s < x[0]) || list[list.length - 1];
const span = (list, s, ease = 0) => { let v = 0; for (const [a, b] of list) v = Math.max(v, ease ? smooth(s, a - ease, a) * (1 - smooth(s, b, b + ease)) : +(s >= a && s < b)); return v; };

// --- by road and metre -----------------------------------------------------------
export const roofOn = (e, s) => { for (const [a, b, k] of LOOK[e.id].roofs) if (s >= a && s < b) return k; return 0; };
/** What hangs in the tiled stretch: [metre, side] for emergency phones, hydrants and the escape door; escape plaques; [metre] for pairs of jet fans. Uneven on purpose. */
const NONE = { phones: [], hydrants: [], escape: [], doors: [], fans: [] };
const TUNNEL = { kasumigaseki: { phones: [[706, -1], [1192, -1], [1368, -1], [1556, -1], [1846, -1]], hydrants: [[642, 1], [868, 1], [1148, 1], [1251, 1], [1262, -1], [1343, 1], [1462, 1], [1478, -1], [1583, 1], [1772, 1], [1957, 1]], doors: [[1427, 1]], escape: [[1137, -1], [1171, 1], [1226, -1], [1289, 1], [1322, -1], [1391, 1], [1452, -1], [1511, 1], [1607, -1], [1622, 1]], fans: [1218, 1334, 1444, 1572] } };
export const hardware = (e) => TUNNEL[e.id] || NONE;
export const roofsOf = (e) => LOOK[e.id].roofs;
export const colorOn = (e, s) => (s < 0 || s >= e.len ? LED : upto(LOOK[e.id].lamps, s)[1]);
/** Wall style on one side. The side toward the other road of a fork is a low steel rail until the lanes have opened up. */
export function wallOn(e, s, side) {
  const inner = e.side ? -1 : 1; if (e.fork && side === inner && s < 480) return s < NOSE ? '' : 'B';
  // where a ramp runs beside another road the two share one wall, and that belongs to the other road
  if (e.type === 'down' || e.type === 'up') return (side > 0 ? s < 100 : s > e.len - 100) ? '' : 'G';
  if (e.type === 'street') return (side > 0 ? s > 40 && s < R.STREET.at : s >= R.STREET.exit && s < R.STREET.exit + 160) ? 'G' : crossAt(e, s) ? 'M' : 'K';
  return upto(LOOK[e.id].walls, Math.max(0, s))[side < 0 ? 1 : 2];
}
/** Lamp heads of the cell at s: [left d, right d, left on, right on]. In a fork the far one belongs to the other road. */
export function lampsOn(e, s) {
  // a short road borrows the lamps of its neighbours beyond its ends, moved over by how far the two lie apart
  if (e.type !== 'main') { const l = s < 0 ? e.ins.find((x) => x.at === 0) : s > e.len ? e.outs.find((x) => !x.exit) : null; if (l) { const o = s < 0 ? lampsOn(l.a, l.s + s) : lampsOn(l.b, l.at + s - e.len), k = s < 0 ? l.da : l.db; return [o[0] - k, o[1] - k, o[2], o[3]]; } }
  const b = R.barriersOn(e, s), o = [b[0] + LAMP_IN[0], b[1] - LAMP_IN[1], 1, 1];
  if (e.type === 'up' || e.type === 'down') o[2] = 0;
  if (e.fork && s >= 0 && s < 480) { const i = e.side ? 0 : 1; o[i] = (i ? 1 : -1) * (2 * R.split(e, s) + (i ? LAMP_D[1] : -LAMP_D[0])); }
  return o;
}
/** Light spilling from shop fronts and screens. */
function glowOn(e, s) {
  if (e.type === 'street') { const k = 0.5 + 0.5 * Math.sin(s * 0.031 + 2) * Math.sin(s * 0.0127), c = Math.exp(-(((s - 880) / 90) ** 2)); return e.id === 'shibuya-street' ? [0.140 + 0.06 * k + 0.12 * c, 0.122 + 0.10 * c, 0.150 - 0.02 * k + 0.12 * c] : e.id === 'shinjuku-street' ? [0.25, 0.165, 0.09] : [0.22, 0.175, 0.125]; }
  if (e.type !== 'main') { const f = 1 - smooth(R.above(e, s), 3, 20), g = glowOn(EDGES.find((x) => x.type === 'street' && x.id.split('-')[0] === e.id.split('-')[0]), 500); return g.map((x) => x * f); }
  const g = LOOK[e.id].glow; if (!g || s < g[0] || s > g[1]) return [0, 0, 0];
  const k = 0.5 + 0.5 * Math.sin(s * 0.023 + 1) * Math.sin(s * 0.0091), f = smooth(s, g[0], g[0] + 120) * (1 - smooth(s, g[1] - 120, g[1]));
  return e.id === 'shibuya' ? [(0.075 + 0.075 * k) * f, (0.075 - 0.025 * k) * f, (0.135 - 0.045 * k) * f] : [0.10 * f, 0.062 * f, 0.032 * f];
}
/** Row 0: lamp colour, roof kind. Row 1: lamp places and strengths. Row 2: glow. */
export function lampData() {
  const a = new Float32Array(CELLS * 3 * 4);
  for (const e of EDGES) for (let k = -PAD / CELL; k < Math.ceil(e.len / CELL) + TAIL / CELL; k++) {
    const s = k * CELL + CELL / 2, i = (e.base + PAD) / CELL + k;
    a.set([...colorOn(e, s), roofOn(e, s)], i * 4); a.set(lampsOn(e, s), (CELLS + i) * 4); a.set([...glowOn(e, s), 0], (CELLS * 2 + i) * 4);
  }
  return a;
}

// --- paint -------------------------------------------------------------------------
/** What the road surface needs to know at s: [edge lines, zebra left/right] and [red, orange, broken doubles, kind of road: 0 expressway, 1 ramp, 2 street]. */
export function paintOn(e, s) {
  const k = LOOK[e.id], l = R.linesOn(e, s); if (e.type !== 'main') { const z = e.type === 'street' ? 0 : smooth(s, 40, 90) * (1 - smooth(s, e.len - 90, e.len - 40)) * 0.9999; return [l[0], l[1], 0 * z, 0, 0, 0, 0, e.type === 'street' ? 2 : 1]; }
  const inner = s < 520 ? 1 - smooth(s, 430, 520) : 0, end = smooth(s, e.len - 330, e.len - 300), turn = smooth(Math.abs(R.curveOn(e, s)), 1 / 1100, 1 / 850), z = Math.max(end * 0.9999, turn * (s > NOSE + 40 ? 1 : 0));
  const early = 1 - smooth(s, 0, 40);
  return [l[0], l[1], Math.max(z, early, e.side ? inner : 0), Math.max(z, early, e.side ? 0 : inner), span(k.red, s, 3), span(k.orange, s, 3), Math.max(span(k.dbl, s, 3), smooth(s, e.len - 360, e.len - 356), 1 - smooth(s, 196, 200)), 0];
}
/** The line beside an extra lane: [the lane's inner edge, the road's own edge, 0 none 1 broken 2 a painted island between the two, 0]. */
export function sideOn(e, s) { const w = R.laneOn(e, s), g = e.join && s >= e.join.at - 100 && !(e.exit && s > e.exit.s - 420 && s < e.exit.s) ? 1 : -1; if (!w || w.out - R.EDGE < 1.5) return [g * R.EDGE, g * R.EDGE, 0, 0]; return [w.side * Math.max(w.in, R.EDGE), w.side * R.EDGE, w.in > R.EDGE + 0.3 ? 2 : 1, 0]; }
// Stencils on the lanes, 12 m long. Names of the cells of the marks texture in order.
export const MARKS = ['80', 'up', 'left', 'right', 'exit', 'shibuya', 'shinjuku', 'bayshore', 'kasumigaseki', 'c1', 'haneda', 'slow', 'shuto', '40', 'ginza'];
export function marksOf(e) {
  const o = [], add = (s, lane, m) => o.push({ s, d: lane * LANE, m: MARKS.indexOf(m) }), L = e.len;
  if (e.exit) for (const [t, m] of [[185, 'exit'], [95, 'left']]) { const s = e.exit.s - t, w = R.laneOn(e, s + 6); o.push({ s, d: -(w.in + w.out) / 2, m: MARKS.indexOf(e.type === 'street' && m === 'exit' ? 'shuto' : m) }); }
  if (e.type === 'street') { add(620, 0, '40'); add(1210, 0, 'up'); add(1210, -1, 'up'); add(1210, 1, 'up'); return o; } if (e.type !== 'main') { add(210, 0, e.type === 'down' ? '40' : 'up'); add(420, 0, e.type === 'down' ? 'slow' : 'shuto'); return o; }
  // before the fork: way out, then where each side goes, then arrows
  add(L - 390, -1, 'exit'); add(L - 390, 1, 'exit'); add(L - 270, -1, e.next[0].id); add(L - 270, 1, e.next[1].id); add(L - 160, -1, 'left'); add(L - 160, 1, 'right'); add(L - 60, -1, e.next[0].id); add(L - 60, 1, e.next[1].id);
  add(66, e.side ? 1 : -1, e.side ? 'right' : 'left'); add(150, e.side ? 1 : -1, e.id); add(332, 0, 'up');
  for (const s of { shibuya: [640, 1220, 2110], shinjuku: [560, 980, 2060], bayshore: [610, 2010, 3020], kasumigaseki: [560, 1060, 2160] }[e.id]) add(s, 0, '80');
  if (e.id === 'bayshore') { add(1980, 1, 'haneda'); add(700, -1, 'bayshore'); }
  if (e.id === 'kasumigaseki') add(1010, 1, 'slow'); if (e.id === 'shibuya') { add(740, -1, 'slow'); add(740, 1, 'slow'); }
  return o;
}
/** Orange posts beside the painted island and along the outside of tight zebra curves. */
export function postsOf(e) {
  const o = []; if (e.exit) for (let s = e.exit.s - 60; s < e.exit.s - 2; s += 3) { const w = R.laneOn(e, s); o.push({ s, d: -(w.in - 0.35) }); if (w.in - R.EDGE > 1.4) o.push({ s, d: -R.EDGE - 0.35 }); } if (e.join) for (let s = e.join.at + 2; s < e.join.at + 60; s += 3) { const w = R.laneOn(e, s); o.push({ s, d: w.in - 0.35 }, { s, d: R.EDGE + 0.35 }); } if (!e.fork) return o;
  const sg = e.side ? -1 : 1, i = e.side ? 0 : 1;
  for (let s = 204; s < 372; s += 2.5) { const d = Math.abs(R.linesOn(e, s)[i]) + 0.42; if (d < R.split(e, s) - 0.1 && (s < NOSE || d < Math.abs(R.barriersOn(e, s)[i]) - 0.3)) o.push({ s, d: sg * d }); }
  for (let s = 480; s < e.len - 40; s += 5) { const k = R.curveOn(e, s); if (Math.abs(k) > 1 / 480 && !roofOn(e, s)) { const side = -Math.sign(k), j = side > 0 ? 1 : 0; o.push({ s, d: side * (Math.abs(R.linesOn(e, s)[j]) + (side > 0 ? 1.15 : 0.95)) }); } }
  return o;
}

// --- by the ride's own distance ------------------------------------------------------
Object.assign(LOOK, { open: plain('O', LED), bahn: plain('A', LED) }); R.OPEN.base = R.BAHN.base = 0;
const here = (S) => { const p = R.where(S); return [p.e, S - p.S0]; };
export const roofAt = (S) => roofOn(...here(S));
export const inTunnel = (S) => roofAt(S) > 0;
export const isSodium = (S) => colorOn(...here(S)) !== LED;
export const lampColor = (S) => colorOn(...here(S));
export const lampPlace = (S) => lampsOn(...here(S));
export const COLORS = { LED, AMBER };
/** True where nothing tall stands beside the road. */
export const isOpen = (S, side) => { const [e, s] = here(S); return 'OBG'.includes(wallOn(e, s, side) || 'O'); };
/** 0..1: how much of the ground below is Tokyo Bay. It fades in and out behind the sound walls. */
export const water = (S) => { const [e, s] = here(S); return e.id === 'bayshore' ? smooth(s, 500, 660) * (1 - smooth(s, 3260, 3440)) : 0; };
/** Metres from the road at S down to the street. */
export const height = (S) => R.above(...here(S));
/** Rough light level where the rider is looking, about 0.3 to 1. Drives the automatic exposure. */
export function lightLevel(S) {
  const [q, t] = here(S); if (q.type === 'open') return 0.62; if (q.type === 'street') return 0.74 + 0.16 * Math.exp(-(((t - 880) / 90) ** 2)) * (q.id === 'shibuya-street' ? 1 : 0);
  const r = roofAt(S); if (r) return r === 1 ? 0.8 : 0.66;
  const [e, s] = here(S), x = (mod(s, CELL) - CELL / 2) / 12, g = glowOn(e, s);
  return (isSodium(S) ? 0.42 : 0.5) + 0.32 * Math.exp(-x * x) + (isOpen(S, 1) ? -0.08 : 0.04) + 0.25 * g[0];
}
