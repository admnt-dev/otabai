// ---------------------------------------------------------------------------
// The expressway: four district roads joined by forks.
//
//   s = metres along the road being ridden (grows forever)
//   d = metres right of the centre of the middle lane
//   k(s) = curvature, 1/m, positive bends right
//   g(s) = grade, rise/run        kv(s) = dg/ds, negative over a crest
//
// Each district ends in a fork. Both roads out of it start from the very same
// point and heading and part slowly, so the fork zone is simply two roads that
// still overlap. Whichever side of the line between them you are on is the road
// you are riding, and crossing that line moves you to the other one without
// moving you in the world. At the nose the choice is made.
//
// The plan never closes on itself and never has to: each road's end pose is
// chained onto the next. Positions are JS doubles and the renderer subtracts the
// bike's position, so nothing jitters however long you ride.
//
// Below them run three streets, each reached by an exit lane and a ramp and left the
// same way. An exit is decided in one place: whoever is left of the island's nose
// goes down. A ramp ends lying exactly beside the road it joins, so there the rider
// is simply handed over, 11 or 13 m across, without moving in the world.
//
// The physics reads curvature, grade, barriers, rumble strips and overheads from
// here exactly as it did in v1.3. Barriers and strips now follow the road width,
// so follow() refreshes them after every step.
// ---------------------------------------------------------------------------

export const DS = 2;                              // sample spacing, m
export const LANE = 3.75;
export const DASH = 10, DASH_ON = 4;              // lane dashes: 4 m of paint every 10 m
export const EDGE = LANE * 1.5;                   // lane edge lines at +-5.625
export const LOOP = Infinity;                     // the ride no longer repeats every so many metres
export const mod = (a, n) => (n === Infinity ? a : ((a % n) + n) % n);

export const NOSE = 280;                          // where a fork becomes two roads, metres after they start to part
const PART_R = 9000;                              // how gently they part
const HALF = LANE / 2;
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// side: which way out of a fork leads here (0 left, 1 right). next: [left, right] at the far end.
// plan: [length m, radius m] after the nose, + right, - left, 0 straight. grade: [s, grade]. width: [s, left barrier, right barrier].
const J = [-7.3, 9.4];                            // every junction has the same width
const MAP = [
  { id: 'shibuya', side: 1, next: ['shinjuku', 'bayshore'],
    plan: [[300, 900], [240, 0], [300, -380], [120, 0], [320, 340], [160, 0], [280, -420], [200, 0], [260, -640], [1740, 0]],
    grade: [[0, 0], [320, 0], [470, 0.024], [640, 0], [1500, 0], [1640, 0.03], [1790, -0.03], [1950, 0], [2700, 0], [3200, 0]],
    width: [[0, ...J], [480, ...J], [640, -6.9, 7.9], [2440, -6.9, 7.9], [2580, ...J]] },
  { id: 'shinjuku', side: 0, next: ['kasumigaseki', 'bayshore'],
    plan: [[280, -900], [240, 0], [340, 700], [900, 0], [300, -650], [1860, 0]],
    grade: [[0, 0], [320, 0], [470, 0.032], [640, 0], [900, -0.026], [1080, 0], [1960, 0], [2120, 0.032], [2280, -0.03], [2440, 0], [3200, 0]],
    width: [[0, ...J], [3200, ...J]] },
  { id: 'bayshore', side: 1, next: ['kasumigaseki', 'shibuya'],
    plan: [[340, 1000], [2200, 0], [400, -1400], [780, 0]],
    grade: [[0, 0], [320, 0], [620, 0], [900, 0.03], [1160, 0.022], [1380, 0], [1600, -0.022], [1860, -0.03], [2140, 0], [2500, 0.012], [3000, -0.012], [3300, 0], [4000, 0]],
    width: [[0, ...J], [480, ...J], [680, -8.6, 10.4], [3100, -8.6, 10.4], [3300, ...J]] },
  { id: 'kasumigaseki', side: 0, next: ['shinjuku', 'shibuya'],
    plan: [[260, -800], [200, 0], [300, 600], [360, 0], [300, -450], [200, 0], [2300, 0]],
    grade: [[0, 0], [320, 0], [520, -0.038], [760, 0], [1700, 0], [1900, 0.04], [2060, 0.03], [2200, -0.012], [2360, 0], [2800, 0]],
    width: [[0, ...J], [480, ...J], [640, -7.0, 7.7], [2120, -7.0, 7.7], [2300, ...J]] },
];
for (const m of MAP) Object.assign(m, { type: 'main', home: m.id, fork: true });

// --- interchanges ---
// Exit lane on the left, 400 m long, nose at `at`. The road back up joins from the right at `join`.
const DROP = 26, KERB = 7.3, OUT = 11, IN = 13;
/** A ramp: level, down (or up) 26 m at 5.4 percent, level. bend: the gentle S it draws. */
const ramp = (id, home, up, plan) => ({ id, home, type: up ? 'up' : 'down', side: 0, plan, grade: [[0, 0], [80, 0], [240, up ? DROP / 480 : -DROP / 480], [560, up ? DROP / 480 : -DROP / 480], [720, 0], [800, 0]], width: [[0, -3.2, 3.0], [40, -3.2, 3.0], [130, -4.3, 4.3], [670, -4.3, 4.3], [760, -3.2, 3.2], [800, -3.2, 3.2]] });
const DOWN = [[80, 0], [220, -700], [180, 0], [220, 760], [100, 0]], UP = [[80, 0], [220, -700], [180, 0], [220, 820], [100, 0]];
export const STREET = { at: 200, exit: 2000 };
const street = (id, home, plan) => ({ id, home, type: 'street', side: 0, plan, grade: [[0, 0], [9999, 0]], width: [[0, -KERB, KERB], [9999, -KERB, KERB]] });
const LOOPS = [
  ['shibuya', 'shibuya', [[640, 0], [300, 620], [400, 0], [260, -560], [800, 0]]],
  ['shinjuku', 'shinjuku', [[600, 0], [280, -600], [420, 0], [300, 640], [800, 0]]],
  ['ginza', 'kasumigaseki', [[660, 0], [260, 700], [420, 0], [260, 700], [800, 0]]],
];
for (const [n, home, plan] of LOOPS) MAP.push(ramp(`${n}-down`, home, false, DOWN), street(`${n}-street`, home, plan), ramp(`${n}-up`, home, true, UP));

function build(m, id) {
  const head = m.fork ? NOSE : 0, soft = m.soft || (m.fork ? 30 : 15), len = head + m.plan.reduce((a, [l]) => a + l, 0), n = Math.round(len / DS), sg = m.side ? 1 : -1;
  const K = new Float64Array(n + 1), G = new Float64Array(n + 1), KV = new Float64Array(n + 1), X = new Float64Array(n + 1), Y = new Float64Array(n + 1), Z = new Float64Array(n + 1), H = new Float64Array(n + 1);
  let i = head / DS; for (const [l, r] of m.plan) for (let j = 0; j < l / DS; j++) K[i++] = r ? 1 / r : 0;
  // Two box blurs turn hard curvature steps into clothoid-like entries. The parting before the nose stays exact, so both halves of a fork match.
  for (let pass = 0; pass < 2; pass++) { const src = K.slice(), w = soft; for (let j = head / DS; j <= n; j++) { let sum = 0; for (let q = -w; q <= w; q++) sum += src[j + q] || 0; K[j] = sum / (2 * w + 1); } }
  if (m.fork) for (let j = 0; j <= n; j++) { const s = j * DS; if (s < NOSE + 60) K[j] += sg / PART_R * smooth(s, 0, 40) * (1 - smooth(s, NOSE, NOSE + 60)); }
  let p = 0;
  for (let j = 0; j <= n; j++) { const s = j * DS; while (p < m.grade.length - 2 && s >= m.grade[p + 1][0]) p++; G[j] = m.grade[p][1] + (m.grade[p + 1][1] - m.grade[p][1]) * smooth(s, m.grade[p][0], m.grade[p + 1][0]); }
  for (let j = 0; j < n; j++) {
    KV[j] = (G[j + 1] - G[j]) / DS;
    const hm = H[j] + K[j] * DS / 2; X[j + 1] = X[j] + Math.sin(hm) * DS; Z[j + 1] = Z[j] - Math.cos(hm) * DS; Y[j + 1] = Y[j] + (G[j] + G[j + 1]) / 2 * DS; H[j + 1] = H[j] + K[j] * DS;
  }
  return { ...m, i: id, len, n, K, G, KV, X, Y, Z, H, over: [], ins: [], outs: [] };
}
export const EDGES = MAP.map(build);
/** Lines between the lanes. */
const THREE_LANES = [-LANE / 2, LANE / 2], FOUR_LANES = [-LANE, 0, LANE];
export const laneLines = () => (ride.now?.e.type === 'open' ? FOUR_LANES : THREE_LANES);
/** The second map: four lanes of interstate, 14.4 km that end on the heading they began with, so it can follow itself forever. */
import * as DALLAS from './interstate.js'; import * as AUTOBAHN from './autobahn.js';
export const OPEN = build({ id: 'open', home: 'open', type: 'open', side: 0, soft: 45, next: ['open'],
  plan: [[600, 0], [700, 2000], [400, 0], [900, -1800], [500, 0], [800, 1600], [300, 0], [700, -2400], [1200, 0], [900, 2200], [700, -1500], [400, 0], [1000, 2600], [1100, 0], [600, -1300], [300, 0], [800, 1700], [300, 0], [900, -2282], [1300, 0]],
  grade: [[0, 0], [500, 0], [1000, 0.007], [1500, 0.007], [2100, -0.006], [2800, -0.006], [3400, 0.004], [4200, 0.006], [4900, -0.008], [5600, -0.004], [6300, 0.005], [7100, 0.005], [7800, -0.007], [8600, -0.002], [9300, 0.008], [9900, 0.003], [10600, -0.007], [11400, -0.007], [12100, 0.005], [12900, 0.005], [13700, 0], [14400, 0]],
  width: [[0, -9.42, 10.66], [99999, -9.42, 10.66]] }, 0); OPEN.over.push(...DALLAS.OVERHEAD); OPEN.site = DALLAS;
/** The third map: a German Autobahn, 14.6 km of long bends through forest, closed on itself in the same way. site: the plan of what stands along it. */
export const BAHN = build({ id: 'bahn', home: 'bahn', type: 'open', side: 0, soft: 60, next: ['bahn'],
  plan: [[900, 0], [900, 3200], [500, 0], [1000, -2800], [700, 0], [900, 2600], [400, 0], [1100, -3000], [900, 0], [800, 2400], [600, -2600], [700, 0], [1000, 3400], [500, 0], [900, -2500], [400, 0], [900, 3600], [800, -4204.6], [700, 0]],
  grade: [[0, 0], [600, 0], [1300, 0.012], [2000, 0.010], [2800, -0.012], [3600, -0.010], [4400, 0.008], [5200, 0.014], [6000, -0.006], [6800, -0.014], [7700, -0.004], [8500, 0.010], [9300, 0.010], [10100, -0.012], [11000, -0.008], [11900, 0.006], [12700, 0.008], [13500, -0.008], [14200, 0], [14600, 0]],
  width: [[0, -10.5, 11.35], [99999, -10.5, 11.35]] }, 0); BAHN.over.push(...AUTOBAHN.OVERHEAD); BAHN.site = AUTOBAHN;
export const edge = (id) => (id === 'open' ? OPEN : id === 'bahn' ? BAHN : EDGES.find((e) => e.id === id));
OPEN.next = [OPEN]; BAHN.next = [BAHN];
for (const e of EDGES) e.next = (e.next || []).map(edge);
/** Every way from one road to another: from metre s of road a, `da` across, to metre `at` of road b, `db` across. */
const link = (a, s, da, b, at, db, exit = false) => { const l = { a, s, da, b, at, db, off: db - da, exit }; a.outs.push(l); b.ins.push(l); if (exit) a.exit = l; else if (at) b.join = l; return l; };
for (const e of EDGES) for (const x of e.next) link(e, e.len, 0, x, 0, 0);
link(OPEN, OPEN.len, 0, OPEN, 0, 0); link(BAHN, BAHN.len, 0, BAHN, 0, 0);
for (const [n, home] of LOOPS) { const m = edge(home), d = edge(`${n}-down`), t = edge(`${n}-street`), u = edge(`${n}-up`); link(m, 3000, -OUT, d, 0, 0, true); link(d, d.len, 0, t, STREET.at, OUT); link(t, t.len, 0, t, 0, 0); link(t, STREET.exit, -OUT, u, 0, 0, true); link(u, u.len, 0, m, 3200, IN); }
/** The fourth lane before an exit (left) or after a ramp joins (right): { side, in, out: its two edges, bar: the barrier, t: metres to the nose }. */
const WIDE = 400;
export function laneOn(e, s) {
  let l = e.exit, side = -1, t = l ? l.s - s : -1; if (!(t > 0 && t < WIDE)) { l = e.join; side = 1; t = l ? s - l.at : -1; if (!(t >= 0 && t < WIDE)) return null; }
  const O = Math.abs(side < 0 ? l.da : l.db), far = 1 - smooth(t, 0, 240), wide = 1 - smooth(t, 260, WIDE - 20), out = EDGE + LANE * wide + (O + HALF - EDGE - LANE) * far;
  return { side, in: out - LANE, out, bar: out + 1.325, t, l };
}

// --- one road, in its own coordinates ----------------------------------------
/** Pose at s on road e, which starts at the origin heading north. Runs straight on beyond either end. */
export function poseOn(e, s, out = {}) {
  if (s < 0) { out.x = 0; out.y = 0; out.z = -s; out.h = 0; out.g = 0; return out; }
  const i = Math.min(e.n - 1, Math.floor(s / DS)), u = s - i * DS;
  if (s > e.len) { const o = s - e.len, h = e.H[e.n]; out.x = e.X[e.n] + Math.sin(h) * o; out.z = e.Z[e.n] - Math.cos(h) * o; out.y = e.Y[e.n]; out.h = h; out.g = 0; return out; }
  const hm = e.H[i] + e.K[i] * u / 2;
  out.x = e.X[i] + Math.sin(hm) * u; out.z = e.Z[i] - Math.cos(hm) * u; out.y = e.Y[i] + (e.G[i] + e.KV[i] * u / 2) * u; out.h = e.H[i] + e.K[i] * u; out.g = e.G[i] + e.KV[i] * u;
  return out;
}
const lerpAt = (a, e, s) => { if (s <= 0) return a[0]; if (s >= e.len) return a[e.n]; const f = s / DS, i = Math.floor(f); return a[i] + (a[i + 1] - a[i]) * (f - i); };
export const curveOn = (e, s) => lerpAt(e.K, e, s);
const tp = {};
/** Distance from the centreline to the line half way between the two roads of a fork. */
export function split(e, s) { if (!e.fork) return 1e9; const p = poseOn(e, Math.max(0, s), tp); return Math.abs(p.x) / Math.max(0.2, Math.cos(p.h)); }
/** Painted edge lines [left, right]. Two lanes leave the nose, the third opens up soon after. */
export function linesOn(e, s) {
  if (e.type === 'down' || e.type === 'up') { const x = HALF + 0.9 * smooth(s, 40, 130) * (1 - smooth(s, e.len - 130, e.len - 40)); return [-x, x]; }
  const w = laneOn(e, s); if (w) return w.side < 0 ? [-w.out, EDGE] : [-EDGE, w.out]; if (e.type === 'open') return [-LANE * 2, LANE * 2]; if (e.type === 'street') return [-EDGE, EDGE];
  const inner = HALF + LANE * smooth(s, 330, 480); return e.side ? [-inner, EDGE] : [-EDGE, inner];
}
/** Barriers [left, right]. Before the nose the inner one does not exist yet: open is what to use in its place. */
export function barriersOn(e, s, open = 99) {
  const w = e.width; let p = 0; while (p < w.length - 2 && s >= w[p + 1][0]) p++;
  const t = smooth(s, w[p][0], w[p + 1][0]), b = [w[p][1] + (w[p + 1][1] - w[p][1]) * t, w[p][2] + (w[p + 1][2] - w[p][2]) * t];
  const wide = laneOn(e, s); if (wide) { const i = wide.side < 0 ? 0 : 1; b[i] = wide.side * Math.max(Math.abs(b[i]), wide.bar); }
  if (e.fork && s < 520) {
    const o = e.side ? 0 : 1, sg = o ? 1 : -1;
    if (s < NOSE) b[o] = sg * open;
    else b[o] = sg * Math.min(HALF + 1.72 + (Math.abs(b[o]) - HALF - 1.72) * smooth(s, 330, 480), split(e, s) - 0.14 - Math.min(0.5, (s - NOSE) * 0.012));
  }
  return b;
}

// --- the ride: the road behind, the one under you, the other way out of the last fork, and what comes next ---
const at0 = { x: 0, y: 0, z: 0, h: 0 };
/** Road e placed so that its metre s, d across, lies on pose q at `side` across. */
function fix(e, s, d, q, side, S0) {
  const p = poseOn(e, s, {}), h = q.h - p.h, c = Math.cos(h), n = Math.sin(h), x = p.x + Math.cos(p.h) * d, z = p.z + Math.sin(p.h) * d;
  return { e, S0, h, x: q.x + Math.cos(q.h) * side - (x * c - z * n), y: q.y - p.y, z: q.z + Math.sin(q.h) * side - (x * n + z * c), off: 0 };
}
/** The road at the far end of link l, given placed road p at its near end; and the other way round. off: how far its middle lies from p's. */
export const onto = (p, l) => ({ ...fix(l.b, l.at, l.db, placed(p, l.s, {}), l.da, p.S0 + l.s - l.at), off: l.off, l });
export const before = (p, l) => ({ ...fix(l.a, l.s, l.da, placed(p, l.at, {}), l.db, p.S0 + l.at - l.s), off: -l.off, l });
export const ride = { back: null, now: null, other: null, next: [null, null], exit: null, want: 1, out: false, version: 0 };
export let OVERHEAD = [];
export let BARRIER_L = J[0], BARRIER_R = J[1], RUMBLE_L = [-6.45, -5.85], RUMBLE_R = [5.85, 6.45];

function look() {
  const n = ride.now, ends = n.e.outs.filter((l) => !l.exit).map((l) => onto(n, l)); ride.next = ends.length > 1 ? ends : [ends[0], ends[0]]; ride.exit = n.e.exit ? onto(n, n.e.exit) : null; ride.version++;
  OVERHEAD = []; for (const p of [n, ride.next[ride.want]]) for (const o of p.e.over) if (p === n || o.s >= p.l.at) OVERHEAD.push({ ...o, s: o.s + p.S0 });
}
/** Put the rider's road at id, entered from road from. Its first metre becomes s = 0. */
export function begin(id, from) {
  const e = edge(id), f = from ? edge(from) : null, l = e.ins.find((x) => (f ? x.a === f : x.at === 0 || e.type === 'street')); ride.now = { e, S0: 0, ...at0, off: 0, in: l.at }; ride.want = 1; ride.out = false; behind(l); look(); widths(600);
}
/** What lies behind the road ridden now, having come in through l. */
function behind(l) { ride.back = before(ride.now, l); const o = l.at === 0 && !l.exit && l.a.outs.find((x) => x !== l && !x.exit); ride.other = o ? onto({ ...ride.back, off: 0 }, o) : null; }
function widths(S) {
  const p = ride.now, s = S - p.S0, b = barriersOn(p.e, s), l = linesOn(p.e, s); BARRIER_L = b[0]; BARRIER_R = b[1];
  if (p.e.type === 'main' || p.e.type === 'open') { RUMBLE_L = [l[0] - 0.825, l[0] - 0.225]; RUMBLE_R = [l[1] + 0.225, l[1] + 0.825]; } else RUMBLE_L = RUMBLE_R = [99, 99];
}
/** World position of (s, d) with heading psi on placed road p, seen from placed road q: [s, d, psi]. */
function carry(p, q, s, d, psi) {
  const a = placed(p, s - p.S0, {}), x = a.x + Math.cos(a.h) * d, z = a.z + Math.sin(a.h) * d, b = {}; let t = s - q.S0, side = 0;
  for (let i = 0; i < 5; i++) { placed(q, t, b); const dx = x - b.x, dz = z - b.z; side = dx * Math.cos(b.h) + dz * Math.sin(b.h); t += (dx * Math.sin(b.h) - dz * Math.cos(b.h)) / Math.max(0.3, 1 - curveOn(q.e, t) * side); }
  return [t + q.S0, side, psi + a.h - b.h];
}
/** Where the nose of an exit stands, metres right of the middle. */
export const noseAt = (l) => l.da + 3.35;
const hop = (list, p, back) => { for (const o of list) o.d += p.off; ride.back = back; ride.now = { ...p, off: 0, in: p.l.at }; };
/**
 * Call after every physics step (and after moving the bike by hand). m: anything with s, d, psi. was: the previous
 * state, carried along too so the picture can be interpolated. Returns the gap in metres to the nose of a fork or an
 * exit in the step that passes it, else null.
 */
export function follow(m, was = null) {
  let n = ride.now, s = m.s - n.S0, gap = null; const s0 = was ? was.s - n.S0 : s, all = was ? [m, was] : [m], x = n.e.exit;
  if (x) {
    const left = m.d < noseAt(x), near = s > x.s - WIDE && s < x.s && left; if (near !== ride.out) { ride.out = near; ride.version++; }
    if (was && s0 < x.s && s >= x.s && s - s0 < 40) { gap = Math.abs(m.d - noseAt(x)); if (left) { hop(all, ride.exit, { ...n, off: -x.off, l: x }); ride.other = null; ride.out = false; look(); widths(m.s); return gap; } }
  }
  if (s >= n.e.len) {
    const two = n.e.next.length > 1, i = two ? (m.d < 0 ? 0 : 1) : ride.want, p = ride.next[i]; hop(all, p, { ...n, off: -p.off, l: p.l }); ride.other = two ? { ...ride.next[1 - i] } : null; ride.want = i; look();
  } else if (n.e.fork && s > n.e.len - 400) { const w = m.d < -0.25 ? 0 : m.d > 0.25 ? 1 : ride.want; if (w !== ride.want) { ride.want = w; look(); } }
  else if (s < n.in && s0 >= n.in && was) {
    // rolling backwards over the start of a road
    const l = ride.back.l, q = ride.back, first = n.e.ins.find((k) => k.at === 0), room = barriersOn(q.e, l.s - 0.01);
    if (l.at && (m.d - l.off < room[0] || m.d - l.off > room[1])) { n.in = 0; behind(first); look(); }        // beside the ramp's end, not on it: the road itself goes on back
    else { for (const o of all) o.d -= l.off; ride.now = { ...q, off: 0, in: 0 }; const f = q.e.ins.find((k) => k.at === 0) || q.e.ins[0]; ride.now.in = f.at; ride.out = false; behind(f); if (n.e.fork) ride.want = l.b.side; look(); }
  }
  s = m.s - ride.now.S0;
  if (s >= 0 && s < NOSE && ride.other && ride.now.e.fork) {
    const right = ride.now.e.side, over = right ? -m.d : m.d;
    if (over > split(ride.now.e, s) + 1e-6) {
      const a = ride.now, b = ride.other; for (const o of all) [o.s, o.d, o.psi] = carry(a, b, o.s, o.d, o.psi);
      ride.now = { ...b, in: 0 }; ride.other = a; ride.back = { ...ride.back, l: ride.now.l || ride.back.e.outs.find((k) => k.b === b.e && !k.exit) }; look();
    }
  }
  s = m.s - ride.now.S0;
  if (was && ride.now.e.fork && s >= NOSE && s0 < NOSE && s0 > 0) gap = split(ride.now.e, s) - (ride.now.e.side ? -m.d : m.d);
  widths(m.s); return gap;
}

/** Placed road and metres along it, for any s near the rider. */
export function where(S) { const n = ride.now; return S < n.S0 + n.in && ride.back ? ride.back : ride.out && S >= n.S0 + n.e.exit.s ? ride.exit : S >= n.S0 + n.e.len ? ride.next[ride.want] : n; }
/** Pose of placed road p at its own s. */
export function placed(p, s, out = {}) {
  poseOn(p.e, s, out); const c = Math.cos(p.h), n = Math.sin(p.h), x = out.x, z = out.z;
  out.x = p.x + x * c - z * n; out.z = p.z + x * n + z * c; out.y += p.y; out.h += p.h; return out;
}
/** The line d = 0 at S, as seen from the road ridden now: on a road that starts or ends beside this one it runs on straight. */
export function pose(S, out = {}) { const p = where(S); placed(p, S - p.S0, out); if (p.off) { out.x += Math.cos(out.h) * p.off; out.z += Math.sin(out.h) * p.off; } return out; }
export function curvature(S) { const p = where(S); return curveOn(p.e, S - p.S0); }
export function grade(S) { const p = where(S); return lerpAt(p.e.G, p.e, S - p.S0); }
export function vertCurvature(S) { const p = where(S), s = S - p.S0; return s < 0 || s >= p.e.len ? 0 : p.e.KV[Math.floor(s / DS)]; }
/** Barriers for loose parts of a crash. Ahead of a nose the missing inner one closes in like a funnel, so nothing meets the island sideways. */
export function limits(S) { const p = where(S), s = S - p.S0, x = split(p.e, Math.min(s, NOSE)), f = smooth(s, 40, NOSE), b = barriersOn(p.e, s, (2 * x + 8) * (1 - f) + (x - 0.14) * f); return p.off ? [b[0] - p.off, b[1] - p.off] : b; }

// ---------------------------------------------------------------------------
// Overhead landmarks. Each darkens the road a little and gives the audio a whoosh.
//   { s, len, kind: 'gantry' | 'bridge' | 'frame', sign }
// JCT distances are measured to where the fork's painted island begins.
// ---------------------------------------------------------------------------
export const ISLAND = 200;
for (const e of EDGES) if (e.fork) {
  const o = e.over, gantry = (s, sign) => o.push({ s, len: 1.6, kind: 'gantry', sign }), end = e.len + ISLAND;
  gantry(end - 700, 'map'); gantry(end - 500, 500); gantry(end - 300, 300); gantry(end - 200, 200);
  gantry(NOSE + 30, 'way');
}
const row = (id, a, b, step) => { for (let s = a; s <= b; s += step) edge(id).over.push({ s, len: 2.6, kind: 'frame' }); };
const extra = (id, list, kind, len, sign) => { for (const s of list) edge(id).over.push({ s, len, kind, sign }); };
extra('shibuya', [980, 1740], 'gantry', 1.6, 'info'); extra('shinjuku', [860], 'gantry', 1.6, 'info'); extra('bayshore', [820, 2420], 'gantry', 1.6, 'info'); extra('kasumigaseki', [900], 'gantry', 1.6, 'info');
extra('shinjuku', [700], 'bridge', 11); extra('kasumigaseki', [760, 1880], 'bridge', 11);
row('shinjuku', 1190, 1890, 50); row('kasumigaseki', 1130, 1640, 51); extra('bayshore', [1100, 1660], 'frame', 5);
// the way down, the way back up, and what crosses above the streets
for (const [n, home] of LOOPS) { extra(home, [2590, 2860], 'gantry', 1.6, 'exit'); extra(`${n}-street`, [1560, 1860], 'gantry', 1.6, 'up'); }
extra('shibuya-street', [1330], 'rail', 9); extra('shinjuku-street', [1010], 'rail', 12); extra('shinjuku-street', [1420], 'walk', 5); extra('ginza-street', [1300], 'walk', 5);
for (const e of EDGES) e.over.sort((a, b) => a.s - b.s);

/** Metres from the road down to the street below. */
export function above(e, s) { if (e.type === 'street' || e.type === 'open') return 0; if (e.type === 'main') return DROP; const y = poseOn(e, Math.min(e.len, Math.max(0, s)), tp).y; return e.type === 'down' ? DROP + y : y; }
/** Everything that may be in sight from S, nearest first: [{ p: placed road, lo, hi: metres along it }]. */
export function sights(S, back = 400, ahead = 1800) {
  const out = [], n = ride.now, s = S - n.S0, add = (p, lo, hi) => { lo = Math.max(0, lo); hi = Math.min(p.e.len, hi); if (hi > lo) out.push({ p, lo, hi }); };
  add(n, s - back, s + ahead); const q = ride.back;
  if (q) { const m = S - q.S0; if (q.l.exit) { if (m < q.l.s + 900) add(q, m - back, q.l.s + 1200); } else add(q, m - back, q.l.s); }
  if (ride.other && s < 900) add(ride.other, s - back, Math.min(s + ahead, 1200));
  const walk = (p, s, left, deep) => {
    for (const l of p.e.outs) { const gap = l.s - s; if (gap > left || gap < -900) continue; const t = onto(p, l), room = left - Math.max(0, gap); if (l.exit) { add(t, 0, room); if (gap < 500 && deep < 2) walk(t, 0, room, deep + 1); } else { add(t, l.at - 500, l.at + room); if (deep < 1 || p.e.type !== 'main') { if (deep < 2) walk(t, l.at, room, deep + 1); } } }
    for (const l of p.e.ins) { const gap = l.at - s; if (l.at && gap < left - 300 && gap > -400 && l.a !== q?.e) add(before(p, l), l.s - 600, l.s); }
  };
  walk(n, s, ahead, 0); return out;
}
begin('shibuya', 'kasumigaseki');
