// ---------------------------------------------------------------------------
// The plan of the German Autobahn: what stands where along its 14.6 km. Dark
// asphalt under a heavy sky, forest close on both sides, double guardrails, reflector
// posts, blue signs, a few bridges, noise walls, one stretch of roadworks.
// Pure numbers, read by the light, the scenery, the road and the phone.
//
// Metres along the road (s), metres right of its middle (d). This side runs from
// the guardrail in the grass at LEFT to the one at RAIL; the other side of the road
// is its mirror image, turned about the middle of the grass at MEDIAN.
// ---------------------------------------------------------------------------
export const LEN = 14600, LANES = 4, MEDIAN = -12.3, EDGE = 10.6, RAIL = 11.5, LEFT = -10.7, GRASS = -8.35, FAR = 2 * MEDIAN - EDGE;
export const wrap = (s) => ((s % LEN) + LEN) % LEN;
/** Metres past the edge of the asphalt, on either side. */
export const beyond = (d) => (d > MEDIAN ? d - EDGE : FAR - d);
/** No slabs, no joints to feel: it is one long ribbon of asphalt. */
export const JOINT = 0;
/** The reflector posts stand this far apart, just behind the rail. */
export const POSTS = 25;
/** Roads crossing overhead: middle and half its width. */
export const DECKS = [[1460, 5.5], [3980, 7], [6980, 5], [8640, 7.5], [10880, 5.5], [13120, 6.5]].map(([s, half]) => ({ s, half }));
export const UNDER = 5.5, OVER = 6.9, FLYS = [];
/** Nobody lights an Autobahn. */
export const MAST = { step: 160, out: 8.5, h: 34 };
/** Noise walls: from, to, 1 beside us or -1 across the road, colour, height. */
export const WALLS = [[2280, 2960, -1, 'green', 4.6], [5180, 5640, 1, 'grey', 4.2], [5300, 6060, -1, 'green', 4.6], [9560, 10240, 1, 'grey', 4.8], [9700, 10420, -1, 'green', 4.4], [12180, 12600, -1, 'grey', 4.2]].map(([a, b, side, tone, h]) => ({ a, b, side, tone, h }));
/** Roadworks: yellow lines on top of the white ones, and striped beacons along the rail. */
export const WORKS = [7380, 8300];

const go = (s, no, to, more) => ({ s, name: to[0], panels: [{ a: no, lines: to, arrows: 3 }, ...(more ? [more] : [])] });
/** Signs over the road. a: number of the Autobahn, lines, arrows; out: the one on the right that leaves. */
export const GANTRIES = [
  go(880, 'A3', ['Frankfurt', 'Köln'], { a: 'A5', lines: ['Darmstadt', 'Basel'], out: 1 }),
  go(2140, 'A3', ['München', 'Nürnberg']),
  go(3260, 'A3', ['München', 'Würzburg'], { lines: ['Aschaffenburg', 'Ost'], out: 1, tab: 'Ausfahrt' }),
  go(4720, 'A8', ['München', 'Augsburg'], { a: 'A7', lines: ['Ulm', 'Kempten'], out: 1 }),
  go(6420, 'A8', ['München', 'Salzburg']),
  go(8980, 'A8', ['Stuttgart', 'Karlsruhe'], { lines: ['Günzburg', '1000 m'], out: 1, tab: 'Ausfahrt' }),
  go(10560, 'A8', ['Stuttgart', 'Pforzheim'], { a: 'A81', lines: ['Heilbronn', 'Singen'], out: 1 }),
  go(12020, 'A3', ['Frankfurt', 'Mannheim']),
  go(13620, 'A3', ['Frankfurt', 'Flughafen'], { lines: ['Raunheim', '500 m'], out: 1, tab: 'Ausfahrt' }),
];
/** Boards on legs beside the road: distances, or the round sign that lifts every limit. */
export const BOARDS = [[420, 'free'], [1780, ['Nürnberg 214', 'Würzburg 108', 'Frankfurt 12']], [2620, 'free'], [4260, ['München 187', 'Ulm 62', 'Augsburg 121']], [5880, ['Salzburg 236', 'München 96', 'Augsburg 34']], [7160, 'works'], [8420, 'free'], [9360, ['Karlsruhe 151', 'Stuttgart 88', 'Ulm 9']], [11420, ['Köln 214', 'Frankfurt 71', 'Mannheim 48']], [12860, 'free'], [14180, ['Köln 189', 'Frankfurt 31', 'Flughafen 19']]].map(([s, what]) => ({ s, what }));
/** What the phone's radar can announce, in order. */
export const MARKS = [...GANTRIES.map((g) => ({ s: g.s, kind: 'exit', name: `${g.panels[0].a} ${g.name}`, more: g.panels[1] ? `then ${g.panels[1].a || 'exit'} ${g.panels[1].lines[0]}` : 'straight on' })), { s: WORKS[0], kind: 'overpass', name: 'roadworks', more: 'yellow lines' }, ...BOARDS.filter((b) => b.what === 'free').map((b) => ({ s: b.s, kind: 'overpass', name: 'no limit', more: '' })), ...DECKS.map((k) => ({ s: k.s - k.half, kind: 'overpass', name: 'bridge', more: '' }))].sort((a, b) => a.s - b.s);
/** For the sound of things passing overhead. */
export const OVERHEAD = [...DECKS.map((k) => ({ s: k.s - k.half, len: 2 * k.half, kind: 'bridge' })), ...GANTRIES.map((g) => ({ s: g.s, len: 1.2, kind: 'gantry' }))].sort((a, b) => a.s - b.s);
