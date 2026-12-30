// ---------------------------------------------------------------------------
// The plan of the Dallas interstate: what stands where along its 14.4 km. Flat
// North Texas prairie, pale grooved concrete, a few overpasses, two interchanges
// with flyovers sweeping overhead, high-mast lights and overhead signs. Nothing
// is built beside the lanes. Pure numbers: the light, the scenery, the road and
// the phone all read this one list.
//
// Metres along the road (s), metres right of its middle (d). This side runs from
// the concrete median at MEDIAN to the guardrail at RAIL; the other side of the
// highway is its mirror image, turned about the median.
// ---------------------------------------------------------------------------
export const LEN = 14400, LANES = 4, MEDIAN = -9.75, RAIL = 10.75, EDGE = 11.1, FAR = 2 * MEDIAN - EDGE;
export const wrap = (s) => ((s % LEN) + LEN) % LEN;
/** Metres past the edge of the concrete, on either side. */
export const beyond = (d) => (d > MEDIAN ? d - EDGE : FAR - d);

/** The concrete was poured in slabs of SLAB metres. Every JOINTth cut is a wide sealed joint, the one you feel. */
export const SLAB = 4.5, JOINT = 18;
/** Roads crossing overhead: middle and half its width. */
export const DECKS = [[1180, 8], [3620, 7], [5640, 9], [7900, 7], [10120, 8], [12340, 7]].map(([s, half]) => ({ s, half }));
export const UNDER = 5.75, OVER = 7.35;
/** Flyovers: where they cross the median, how far they drift along the road per metre across, how they bend, how high they are there, how far they reach. */
export const FLYS = [[2560, 0.55, 0.0016, 11.5, 300], [2680, -0.8, -0.0022, 17.5, 330], [2795, 0.25, 0.0030, 23, 340], [9060, 0.9, -0.0018, 12, 300], [9190, -0.45, 0.0026, 18.5, 330]].map(([s, lean, bow, h, reach]) => ({ s, lean, bow, h, reach }));
/** Where a flyover is, d metres across: [s, height of its deck]. */
export const fly = (o, d) => { const x = d - MEDIAN, t = Math.min(1, Math.abs(x) / o.reach); return [o.s + o.lean * x + o.bow * x * x, 1.4 + (o.h - 1.4) * (1 - t * t * (3 - 2 * t))]; };
/** High-mast lights stand in the grass, left and right by turns. */
export const MAST = { step: 160, out: 8.5, h: 34 };

/** Signs over the road. Each panel: a shield, its words, arrows, an exit tab. */
export const GANTRIES = [
  { s: 760, exit: '437', name: 'Royal Ln', panels: [{ shield: '35E', top: 'SOUTH', lines: ['Downtown Dallas'], arrows: 3 }, { tab: 'EXIT 437', lines: ['Royal Ln', '1/2 MILE'] }] },
  { s: 1960, exit: '440', name: 'LBJ Fwy', panels: [{ shield: '35E', top: 'SOUTH', lines: ['Dallas'], arrows: 2 }, { tab: 'EXIT 440', lines: ['LBJ Fwy', '1/2 MILE'], badge: '635' }] },
  { s: 2440, exit: '440', name: 'LBJ Fwy', panels: [{ lines: ['Downtown Dallas'], arrows: 3 }, { tab: 'EXIT 440', lines: ['LBJ Fwy'], only: 1, badge: '635' }] },
  { s: 4480, exit: '436', name: 'Walnut Hill Ln', panels: [{ tab: 'EXIT 436', lines: ['Walnut Hill Ln'], arrow: 1 }] },
  { s: 5300, name: 'mileage', panels: [{ lines: ['Downtown      8', 'Waxahachie   36', 'Waco         98'], left: 1 }] },
  { s: 6480, exit: '433', name: 'Mockingbird Ln', panels: [{ shield: '35E', top: 'SOUTH', lines: ['Downtown Dallas'], arrows: 3 }, { tab: 'EXIT 433', lines: ['Mockingbird Ln', '1 MILE'] }] },
  { s: 7540, exit: '432', name: 'Inwood Rd', panels: [{ tab: 'EXIT 432', lines: ['Inwood Rd', '1/4 MILE'] }] },
  { s: 8720, exit: '429', name: 'Central Expwy', panels: [{ shield: '35E', top: 'SOUTH', lines: ['Waco'], arrows: 2 }, { tab: 'EXIT 429', lines: ['Central Expwy'], only: 1, badge: '75' }] },
  { s: 10760, exit: '428', name: 'Commerce St', panels: [{ lines: ['Downtown Dallas', 'NEXT 3 EXITS'] }, { tab: 'EXIT 428', lines: ['Commerce St', '3/4 MILE'] }] },
  { s: 11880, name: 'mileage', panels: [{ lines: ['LBJ Fwy         5', 'Lewisville    14', 'Denton       32'], left: 1 }] },
  { s: 13260, exit: '438', name: 'Forest Ln', panels: [{ shield: '35E', top: 'NORTH', lines: ['Denton'], arrows: 3 }, { tab: 'EXIT 438', lines: ['Forest Ln', '1/2 MILE'] }] },
];
/** What the phone's radar can announce, in order. */
export const MARKS = [...GANTRIES.filter((g) => g.exit).map((g) => ({ s: g.s, kind: 'exit', name: `exit ${g.exit}`, more: g.name })), { s: 2520, kind: 'overpass', name: 'flyovers', more: 'LBJ interchange' }, { s: 9030, kind: 'overpass', name: 'flyovers', more: 'Central interchange' }, ...DECKS.map((k) => ({ s: k.s - k.half, kind: 'overpass', name: 'overpass', more: '' }))].sort((a, b) => a.s - b.s);
/** For the sound of things passing overhead. */
export const OVERHEAD = [...DECKS.map((k) => ({ s: k.s - k.half, len: 2 * k.half, kind: 'bridge' })), ...FLYS.filter((f) => f.h < 13).map((f) => ({ s: f.s - 5, len: 10, kind: 'bridge' })), ...GANTRIES.map((g) => ({ s: g.s, len: 1.6, kind: 'gantry' }))].sort((a, b) => a.s - b.s);
