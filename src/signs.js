// ---------------------------------------------------------------------------
// Everything written on the expressway, drawn in code: direction signs, the route
// map, plaques, LED boards and pavement stencils. What hangs on buildings is in adverts.js.
// Layouts follow the real Shuto Expressway; no photo is used.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { finish, canvas, seeded } from './textures.js';
import { MARKS } from './scenery.js';

const JP = '"Yu Gothic UI", "Yu Gothic", "Meiryo", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Noto Sans CJK JP", sans-serif', EN = '"Segoe UI Semibold", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const GREEN = '#0b5a3a', WHITE = '#f3f6f1', S = 4096;
export const DEST = {
  shibuya: { jp: '渋谷', en: 'Shibuya', no: '3', jp2: '銀座', en2: 'Ginza', no2: 'C1', jct: '谷町' },
  shinjuku: { jp: '新宿', en: 'Shinjuku', no: '4', jp2: '池袋', en2: 'Ikebukuro', no2: '5', jct: '西新宿' },
  bayshore: { jp: '湾岸線', en: 'Bayshore', no: 'B', jp2: '羽田空港', en2: 'Haneda Airport', no2: '11', jct: '有明' },
  kasumigaseki: { jp: '霞が関', en: 'Kasumigaseki', no: '1', jp2: '上野', en2: 'Ueno', no2: 'C1', jct: '三宅坂' },
};
const ORDER = Object.keys(DEST), CIRCLE = 'C1';
const NEXT = { shibuya: ['shinjuku', 'bayshore'], shinjuku: ['kasumigaseki', 'bayshore'], bayshore: ['kasumigaseki', 'shibuya'], kasumigaseki: ['shinjuku', 'shibuya'] };

/** Pixel rectangles in the 4096 atlas. */
export const RECT = {};
ORDER.forEach((id, i) => {
  [500, 300, 200].forEach((m, r) => { RECT[`${id}-${m}`] = [i * 1024, r * 512, 1024, 512]; });
  RECT[`${id}-map`] = [i * 1024, 1536, 1024, 1024]; RECT[`${id}-way`] = [i * 1024, 2560, 1024, 512];
  for (let k = 0; k < 4; k++) RECT[`${id}-led${k}`] = [(i * 2 + (k >> 1)) * 512, 3584 + (k & 1) * 128, 512, 128];
});
['bridge', 'haneda', 'narita', '80', 'nose', 'exit', 'nopass', 'tel'].forEach((n, i) => { RECT[n] = [i * 512, 3072, 512, 512]; });
RECT.tel = [3584, 3072, 512, 256]; RECT.hydrant = [3584, 3328, 512, 128]; RECT.escape0 = [3584, 3456, 256, 128]; RECT.escape1 = [3840, 3456, 256, 128];
/** The streets below: how the way down and the way back up are signed. */
const STREETS = { shibuya: { jp: '渋谷', en: 'Shibuya', no: '3', sub: 'スクランブル交差点' }, shinjuku: { jp: '新宿', en: 'Shinjuku', no: '4', sub: '新宿駅前' }, ginza: { jp: '銀座', en: 'Ginza', no: 'C1', sub: '銀座中央通り' } };
Object.keys(STREETS).forEach((n, i) => { RECT[`${n}-down`] = [i * 512, 3840, 512, 256]; RECT[`${n}-up`] = [1536 + i * 512, 3840, 512, 256]; }); RECT.station = [3072, 3840, 512, 128]; RECT.closed = [3072, 3968, 512, 128]; RECT.boards = [3584, 3840, 512, 256];
export const uv = (name) => { const [x, y, w, h] = RECT[name], q = 1.5; return [(x + q) / S, 1 - (y + h - q) / S, (x + w - q) / S, 1 - (y + q) / S]; };

export const text = (x, t, px, py, size, o = {}) => { x.font = `${o.w || 700} ${size}px ${o.en ? EN : JP}`; x.textAlign = o.a || 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = o.c || WHITE; x.fillText(t, px, py, o.max); };
/** Route shield: flat top, sides running down to a rounded foot. C1 is a ring. */
function shield(x, no, cx, cy, r, o = {}) {
  x.save(); x.translate(cx, cy); x.lineWidth = r * 0.13; x.strokeStyle = o.line || WHITE; x.fillStyle = o.fill || GREEN; x.beginPath();
  if (no === CIRCLE && !o.flat) x.arc(0, 0, r, 0, 7);
  else { const w = r * 0.98, h = r * 0.92, c = r * 0.2; x.moveTo(-w + c, -h); x.lineTo(w - c, -h); x.quadraticCurveTo(w, -h, w, -h + c); x.lineTo(w, h * 0.2); x.quadraticCurveTo(w * 0.94, h * 0.82, 0, h * 1.08); x.quadraticCurveTo(-w * 0.94, h * 0.82, -w, h * 0.2); x.lineTo(-w, -h + c); x.quadraticCurveTo(-w, -h, -w + c, -h); }
  x.closePath(); x.fill(); x.stroke(); text(x, no, 0, r * 0.36, r * (no.length > 1 ? 0.98 : 1.18), { a: 'center', en: 1, w: 800, c: o.line || WHITE }); x.restore();
}
function panel(x, X, Y, W, H, col = GREEN) { x.fillStyle = '#e9ece6'; x.fillRect(X, Y, W, H); x.fillStyle = col; x.beginPath(); x.roundRect(X + 7, Y + 7, W - 14, H - 14, 10); x.fill(); }
const arrow = (x, px, py, a, k = 1) => { x.save(); x.translate(px, py); x.rotate(a); x.scale(k, k); x.fillStyle = WHITE; x.beginPath(); x.moveTo(0, -60); x.lineTo(44, 4); x.lineTo(15, -8); x.lineTo(15, 70); x.lineTo(-15, 70); x.lineTo(-15, -8); x.lineTo(-44, 4); x.fill(); x.restore(); };

function fork(x, id, m) {
  const [X, Y, W, H] = RECT[`${id}-${m}`], [l, r] = NEXT[id].map((n) => DEST[n]), cx = X + 512; panel(x, X, Y, W, H);
  // thick Y with a broken centre line up its foot
  x.strokeStyle = WHITE; x.lineWidth = 40; x.lineJoin = 'round'; x.beginPath(); x.moveTo(cx, Y + 400); x.lineTo(cx, Y + 300); x.stroke();
  for (const g of [-1, 1]) { x.lineWidth = 27; x.beginPath(); x.moveTo(cx + g * 7, Y + 306); x.quadraticCurveTo(cx + g * 9, Y + 258, cx + g * 52, Y + 196); x.stroke(); x.save(); x.translate(cx + g * 72, Y + 166); x.rotate(g * 0.6); x.fillStyle = WHITE; x.beginPath(); x.moveTo(0, -42); x.lineTo(40, 28); x.lineTo(-40, 28); x.fill(); x.restore(); }
  x.fillStyle = GREEN; for (let k = 0; k < 4; k++) x.fillRect(cx - 3, Y + 306 + k * 25, 6, 14);
  shield(x, 'C1', cx, Y + 74, 46);
  for (const [q, a, px, sx] of [[l, 'left', X + 34, X + 374], [r, 'right', X + W - 34, X + 650]]) {
    text(x, q.jp, px, Y + 112, 88, { a, max: 296 }); text(x, q.en, px, Y + 164, 49, { a, en: 1, w: 600, max: 296 }); text(x, q.jp2, px, Y + 282, 80, { a, max: 296 }); text(x, q.en2, px, Y + 332, 45, { a, en: 1, w: 600, max: 296 });
    shield(x, q.no, sx, Y + 158 + 60, 38); shield(x, q.no2, sx, Y + 158 + 156, 38);
  }
  const t = `${DEST[id].jct}JCT`; x.fillStyle = WHITE; x.fillRect(X + 34, Y + 408, W - 68, 4); text(x, t, cx - 16, Y + 479, 62, { a: 'right' }); text(x, `${m}m`, cx + 16, Y + 480, 72, { a: 'left', en: 1, w: 800 });
}
function way(x, id) {
  const [X, Y, W, H] = RECT[`${id}-way`], q = DEST[id]; panel(x, X, Y, W, H); shield(x, q.no, X + 118, Y + 130, 70); shield(x, q.no2, X + 118, Y + 330, 56);
  text(x, q.jp, X + 232, Y + 160, 132, { max: 520 }); text(x, q.en, X + 236, Y + 238, 72, { en: 1, w: 600, max: 520 }); text(x, q.jp2, X + 232, Y + 376, 104, { max: 520 }); text(x, q.en2, X + 236, Y + 444, 58, { en: 1, w: 600, max: 520 }); arrow(x, X + 884, Y + 250, 0, 2.5);
}
/** The C1 map board: routes outlined in white, coloured by how busy they are, the road ahead at the foot. */
function map(x, id) {
  const [X, Y] = RECT[`${id}-map`]; x.save(); x.translate(X, Y); x.fillStyle = '#e4dfcf'; x.fillRect(0, 0, 1024, 1024); x.fillStyle = '#0a6b45'; x.beginPath(); x.roundRect(26, 26, 972, 972, 14); x.fill();
  const seg = (pts, col = '#14181a') => { for (const [w, c] of [[50, WHITE], [36, col]]) { x.strokeStyle = c; x.lineWidth = w; x.lineJoin = 'round'; x.lineCap = 'butt'; x.beginPath(); pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b)); x.stroke(); } };
  const tip = (a, b, r) => { x.save(); x.translate(a, b); x.rotate(r); for (const [k, c] of [[1.24, WHITE], [1, '#14181a']]) { x.fillStyle = c; x.beginPath(); x.moveTo(0, -46 * k); x.lineTo(42 * k, 20 * k); x.lineTo(-42 * k, 20 * k); x.fill(); } x.restore(); };
  const RED = '#c4201c', ORG = '#d9641a', K = '#14181a';
  // spurs, the loop, the bay route
  seg([[330, 330], [130, 330]]); tip(112, 330, -Math.PI / 2); seg([[330, 505], [130, 505]]); tip(112, 505, -Math.PI / 2); seg([[445, 585], [340, 700]]); tip(326, 714, -Math.PI * 0.75); seg([[470, 270], [300, 130]]); tip(286, 118, -0.9);
  seg([[560, 270], [560, 120]]); tip(560, 104, 0); seg([[690, 270], [690, 100]]); tip(690, 84, 0); seg([[800, 270], [800, 215], [885, 130]]); tip(897, 118, Math.PI / 4);
  seg([[800, 950], [800, 270]]); seg([[560, 270], [800, 270]]); seg([[560, 585], [560, 760], [800, 760]]);
  seg([[330, 270], [560, 270], [560, 585], [330, 585], [330, 253]]);
  const heat = (p, c) => { x.strokeStyle = c; x.lineWidth = 34; x.lineCap = 'butt'; x.beginPath(); p.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b)); x.stroke(); };
  heat([[620, 270], [730, 270]], RED); heat([[330, 400], [330, 470]], ORG); heat([[330, 560], [330, 585], [420, 585]], RED); heat([[560, 430], [560, 540]], ORG); heat([[610, 760], [690, 760]], RED); heat([[405, 218], [440, 247]], ORG);
  const lab = (t, a, b, z = 50, al = 'left') => text(x, t, a, b, z, { a: al }), sh = (n, a, b, r = 32) => shield(x, n, a, b, r, { fill: '#0a6b45', flat: 1 });
  sh('5', 72, 80); lab('北池袋', 112, 96, 42); sh('1', 486, 74); lab('上野', 436, 168, 42); sh('6', 626, 76, 28); lab('向島', 750, 90, 42); sh('9', 744, 214, 26);
  sh('4', 72, 246); lab('新宿', 114, 264, 54); sh('3', 72, 602); lab('渋谷', 114, 620, 54); sh('2', 196, 752, 30); lab('目黒', 236, 806, 44); sh('C1', 446, 420, 44); lab('霞が関', 366, 534, 38); lab('浜崎橋', 594, 660, 36); lab('有明', 832, 716, 44); sh('11', 690, 700, 30); sh('B', 880, 560, 42); lab('湾岸線', 838, 652, 44); lab('羽田空港', 612, 890, 40);
  // you are here
  const at = { shibuya: [200, 505], shinjuku: [200, 330], bayshore: [800, 850], kasumigaseki: [395, 585] }[id]; x.fillStyle = '#ffd21c'; x.strokeStyle = '#111'; x.lineWidth = 7; x.beginPath(); x.arc(at[0], at[1], 27, 0, 7); x.fill(); x.stroke();
  text(x, '現在地', 60, 948, 40, { c: '#ffd21c' }); x.fillStyle = '#ffd21c'; x.beginPath(); x.arc(212, 934, 15, 0, 7); x.fill(); arrow(x, 930, 890, 0, 0.9); x.restore();
}
function bits(x) {
  const cell = (n) => { const [X, Y] = RECT[n]; x.save(); x.beginPath(); x.rect(X, Y, 512, 512); x.clip(); x.translate(X, Y); }, done = () => x.restore();
  const plane = (cx, cy, k) => { x.save(); x.translate(cx, cy); x.scale(k, k); x.fillStyle = WHITE; x.beginPath(); x.moveTo(0, -100); x.quadraticCurveTo(14, -88, 14, -56); x.lineTo(14, -26); x.lineTo(104, 34); x.lineTo(104, 56); x.lineTo(14, 28); x.lineTo(11, 74); x.lineTo(38, 94); x.lineTo(38, 110); x.lineTo(0, 98); x.lineTo(-38, 110); x.lineTo(-38, 94); x.lineTo(-11, 74); x.lineTo(-14, 28); x.lineTo(-104, 56); x.lineTo(-104, 34); x.lineTo(-14, -26); x.lineTo(-14, -56); x.quadraticCurveTo(-14, -88, 0, -100); x.fill(); x.restore(); };
  // blue Rainbow Bridge plaque, wide band of colour behind a white suspension bridge
  cell('bridge'); x.fillStyle = '#eef1ec'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#1173b8'; x.fillRect(16, 16, 480, 350); x.save(); x.beginPath(); x.rect(16, 16, 480, 350); x.clip(); ['#d8342c', '#ef8a1f', '#f4d329', '#3aa655'].forEach((c, i) => { x.strokeStyle = c; x.lineWidth = 19; x.beginPath(); x.arc(330, 420, 400 - i * 19, Math.PI, Math.PI * 1.62); x.stroke(); });
  x.strokeStyle = WHITE; x.lineWidth = 15; x.beginPath(); x.moveTo(16, 318); x.lineTo(496, 262); x.stroke(); for (const [a, b, h] of [[190, 298, 210], [388, 274, 160]]) { x.lineWidth = 17; x.beginPath(); x.moveTo(a - 24, b + 60); x.lineTo(a - 14, b - h); x.moveTo(a + 24, b + 54); x.lineTo(a + 14, b - h); x.stroke(); x.lineWidth = 10; for (const q of [0.35, 0.7, 1]) { x.beginPath(); x.moveTo(a - 20, b - h * q); x.lineTo(a + 20, b - h * q); x.stroke(); } }
  x.lineWidth = 7; x.beginPath(); x.moveTo(16, 268); x.quadraticCurveTo(130, 220, 190, 90); x.quadraticCurveTo(280, 330, 388, 116); x.quadraticCurveTo(430, 220, 496, 240); x.stroke(); x.lineWidth = 3; for (let i = 0; i < 9; i++) { const q = i / 8, a = 190 + 198 * q, y = 90 * (1 - q) ** 2 + 2 * 330 * q * (1 - q) + 116 * q * q; x.beginPath(); x.moveTo(a, y); x.lineTo(a, 298 - 24 * q); x.stroke(); } x.restore();
  text(x, 'レインボーブリッジ', 256, 428, 52, { a: 'center', c: '#0d4d86', max: 480 }); text(x, 'Rainbow Bridge', 256, 486, 50, { a: 'center', c: '#0d4d86', en: 1, max: 470 }); done();
  for (const [n, jp, en] of [['haneda', '羽田空港', 'Haneda'], ['narita', '成田空港', 'Narita']]) { cell(n); panel(x, 0, 0, 512, 512); plane(256, 170, 1.32); text(x, jp, 256, 412, 84, { a: 'center', max: 470 }); text(x, en, 256, 482, 62, { a: 'center', en: 1, w: 600 }); done(); }
  cell('80'); x.fillStyle = '#eef1ee'; x.fillRect(0, 0, 512, 512); x.strokeStyle = '#c8161d'; x.lineWidth = 60; x.beginPath(); x.arc(256, 256, 214, 0, 7); x.stroke(); text(x, '80', 256, 344, 256, { a: 'center', en: 1, w: 800, c: '#123a86', max: 330 }); done();
  cell('nose'); x.fillStyle = '#15171a'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#ffc81a'; for (const g of [-1, 1]) for (let i = 0; i < 2; i++) { const o = 256 + g * (60 + i * 112); x.beginPath(); x.moveTo(o, 60); x.lineTo(o + g * 58, 60); x.lineTo(o + g * 140, 256); x.lineTo(o + g * 58, 452); x.lineTo(o, 452); x.lineTo(o + g * 82, 256); x.fill(); } done();
  cell('exit'); panel(x, 0, 0, 512, 512); text(x, '出口', 256, 220, 190, { a: 'center' }); text(x, 'EXIT', 256, 330, 96, { a: 'center', en: 1 }); arrow(x, 256, 416, -Math.PI / 4, 0.8); done();
  cell('nopass'); panel(x, 0, 0, 512, 512, '#e9ece6'); text(x, 'トンネル内', 256, 190, 92, { a: 'center', c: '#0b5a3a', max: 460 }); text(x, '追越し禁止', 256, 310, 92, { a: 'center', c: '#0b5a3a', max: 460 }); text(x, 'NO PASSING', 256, 420, 66, { a: 'center', c: '#0b5a3a', en: 1 }); done();
  cell('tel'); panel(x, 0, 0, 512, 256); text(x, '非常電話', 256, 112, 88, { a: 'center', max: 460 }); text(x, 'SOS', 256, 222, 112, { a: 'center', en: 1, w: 800 }); done();
  { const [X, Y] = RECT.hydrant; x.fillStyle = '#a3130f'; x.fillRect(X, Y, 512, 128); text(x, '消火栓', X + 26, Y + 92, 82, { max: 270 }); text(x, 'HYDRANT', X + 318, Y + 62, 36, { en: 1, max: 176 }); text(x, 'ボタンを強く押す', X + 318, Y + 98, 21, { max: 176 }); }
  // a figure running for the door, and how far it is either way
  ['85 m', '40 m'].forEach((t, i) => { const [X, Y] = RECT[`escape${i}`]; x.fillStyle = '#eef3ee'; x.fillRect(X, Y, 256, 128); x.fillStyle = '#067a46'; x.fillRect(X + 5, Y + 5, 246, 118); x.fillStyle = WHITE; x.fillRect(X + 16, Y + 18, 58, 92); x.strokeStyle = '#067a46'; x.lineCap = 'round'; x.lineWidth = 10; x.fillStyle = '#067a46'; x.beginPath(); x.arc(X + 52, Y + 34, 8, 0, 7); x.fill(); x.beginPath(); x.moveTo(X + 48, Y + 48); x.lineTo(X + 42, Y + 70); x.lineTo(X + 56, Y + 84); x.lineTo(X + 50, Y + 104); x.moveTo(X + 42, Y + 70); x.lineTo(X + 32, Y + 88); x.lineTo(X + 20, Y + 90); x.moveTo(X + 30, Y + 62); x.lineTo(X + 46, Y + 52); x.lineTo(X + 62, Y + 62); x.stroke(); text(x, t, X + 164, Y + 58, 48, { a: 'center', en: 1, max: 160 }); x.save(); x.translate(X + 164, Y + 90); x.scale(i ? -1 : 1, 1); x.fillStyle = WHITE; x.fillRect(-46, -7, 70, 14); x.beginPath(); x.moveTo(20, -24); x.lineTo(60, 0); x.lineTo(20, 24); x.fill(); x.restore(); x.lineCap = 'butt'; });
}
function streets(x) {
  for (const [n, q] of Object.entries(STREETS)) {
    let [X, Y, W, H] = RECT[`${n}-down`]; panel(x, X, Y, W, H); x.fillStyle = '#ffd21c'; x.beginPath(); x.roundRect(X + 20, Y + 20, 206, 62, 6); x.fill(); text(x, '出口', X + 34, Y + 70, 54, { c: '#10130f' }); text(x, 'EXIT', X + 142, Y + 66, 38, { c: '#10130f', en: 1, w: 800, max: 78 });
    text(x, q.jp, X + 24, Y + 172, 92, { max: 250 }); text(x, q.en, X + 26, Y + 226, 46, { en: 1, w: 600, max: 250 }); text(x, q.sub, X + 246, Y + 62, 27, { max: 240 }); arrow(x, X + 396, Y + 160, -Math.PI * 0.75, 1.15);
    [X, Y, W, H] = RECT[`${n}-up`]; panel(x, X, Y, W, H); text(x, '首都高速', X + 24, Y + 92, 72, { max: 300 }); text(x, 'Shuto Expwy', X + 26, Y + 140, 38, { en: 1, w: 600, max: 300 }); x.fillStyle = WHITE; x.fillRect(X + 24, Y + 160, 296, 3); text(x, '入口', X + 24, Y + 228, 58); text(x, 'ENTRANCE', X + 154, Y + 224, 34, { en: 1, w: 600, max: 168 }); shield(x, q.no, X + 412, Y + 70, 42); arrow(x, X + 412, Y + 180, -Math.PI / 4, 0.82);
  }
  let [X, Y] = RECT.station; x.fillStyle = '#10151c'; x.fillRect(X, Y, 512, 128); text(x, '新宿駅', X + 22, Y + 92, 84); text(x, 'Shinjuku Sta.', X + 284, Y + 62, 34, { en: 1, max: 210 }); text(x, '南口  South Exit', X + 284, Y + 100, 25, { en: 1, w: 600, max: 210 });
  [X, Y] = RECT.closed; x.fillStyle = '#f2f3ee'; x.fillRect(X, Y, 512, 128); text(x, '通行止', X + 22, Y + 92, 84, { c: '#c8161d' }); text(x, 'ROAD CLOSED', X + 290, Y + 78, 32, { en: 1, c: '#c8161d', max: 205 });
  [X, Y] = RECT.boards; x.fillStyle = '#0a0b0d'; x.fillRect(X, Y, 512, 256); x.font = `700 23px ${JP}`; [['1  中央線 快速  東京', '23:52'], ['2  山手線 外回り  渋谷', '23:54'], ['3  小田急 急行  新百合ヶ丘', '23:57'], ['4  総武線 各停  千葉', '23:59'], ['5  京王線 特急  高尾山口', '0:04']].forEach(([a, b], i) => { text(x, a, X + 16, Y + 44 + i * 47, 29, { c: i % 2 ? '#ffb24a' : '#7ff0a0', max: 370 }); text(x, b, X + 496, Y + 44 + i * 47, 31, { a: 'right', en: 1, c: '#fff' }); });
}
// LED boards: 128 by 32 dots, two pages each, drawn small and then punched into dots.
const AM = '#ff9a1e', RD = '#ff3018', GN = '#58e04a';
const PAGES = {
  shibuya: [['C1 LOOP CLEAR', AM, 'C1内回り 順調', GN], ['300m 谷町JCT', AM, '左4新宿 右B湾岸', AM], ['急カーブ 注意', RD, 'SLOW DOWN', RD], ['3 渋谷  80km/h', AM, 'KEEP DISTANCE', AM]],
  shinjuku: [['4 SHINJUKU CLEAR', GN, '新宿線 順調', AM], ['300m 西新宿JCT', AM, '左1霞が関 右B湾岸', AM], ['車線変更 禁止', RD, 'NO LANE CHANGE', RD], ['4 新宿  80km/h', AM, 'この先 高架下', AM]],
  bayshore: [['BAYSHORE CLEAR', GN, '湾岸線 順調', AM], ['300m 有明JCT', AM, '左1霞が関 右3渋谷', AM], ['横風 注意', RD, 'CROSSWIND', RD], ['羽田空港 9分', AM, 'HANEDA 9 min', AM]],
  kasumigaseki: [['C1 LOOP CLEAR', GN, '都心環状線 順調', AM], ['300m 三宅坂JCT', AM, '左4新宿 右3渋谷', AM], ['トンネル 点灯', AM, 'LIGHTS ON', AM], ['追越し 禁止', RD, 'NO PASSING', RD]],
};
function led(x, id) {
  PAGES[id].forEach(([a, ca, b, cb], k) => {
    const [X, Y] = RECT[`${id}-led${k}`], s = canvas(128, 32), g = s.getContext('2d', { willReadFrequently: true }); g.textAlign = 'center'; g.font = `700 15px ${JP}`; g.fillStyle = ca; g.fillText(a, 64, 13.5, 124); g.fillStyle = cb; g.fillText(b, 64, 29.5, 124);
    x.fillStyle = '#050506'; x.fillRect(X, Y, 512, 128); const d = g.getImageData(0, 0, 128, 32).data; for (let v = 0; v < 32; v++) for (let u = 0; u < 128; u++) { const q = (v * 128 + u) * 4; if (d[q + 3] > 105) { x.fillStyle = `rgb(${d[q]},${d[q + 1]},${d[q + 2]})`; x.beginPath(); x.arc(X + u * 4 + 2, Y + v * 4 + 2, 1.85, 0, 7); x.fill(); } }
  });
}
export function signAtlas() {
  const c = canvas(S, S), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  for (const id of ORDER) { for (const m of [500, 300, 200]) fork(x, id, m); map(x, id); way(x, id); led(x, id); } bits(x); streets(x);
  const t = finish(c, false); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Pavement stencils, sixteen across, drawn as the rider sees them: 2.5 m wide by 12 m long. */
export function markings() {
  const c = canvas(4096, 1024), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 4096, 1024); x.fillStyle = '#fff';
  const tall = (t, cx, y0, y1, w = 226) => { x.save(); x.beginPath(); x.rect(cx - 127, 0, 254, 1024); x.clip(); x.translate(cx, y1); x.font = `800 200px ${JP}`; const m = x.measureText(t), h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent; x.scale(w / m.width, (y1 - y0) / h); x.textAlign = 'center'; x.fillStyle = '#fff'; x.fillText(t, 0, -m.actualBoundingBoxDescent); x.restore(); };
  const up = (cx, y0, y1) => { x.fillRect(cx - 24, y0 + (y1 - y0) * 0.36, 48, (y1 - y0) * 0.64); x.beginPath(); x.moveTo(cx, y0); x.lineTo(cx + 96, y0 + (y1 - y0) * 0.42); x.lineTo(cx - 96, y0 + (y1 - y0) * 0.42); x.fill(); };
  const bend = (cx, g) => { x.lineWidth = 50; x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(cx - g * 40, 1000); x.lineTo(cx - g * 40, 620); x.quadraticCurveTo(cx - g * 40, 430, cx + g * 34, 330); x.stroke(); x.beginPath(); x.moveTo(cx + g * 104, 60); x.lineTo(cx + g * 112, 400); x.lineTo(cx - g * 56, 300); x.fill(); };
  const stack = (t, cx) => { const n = t.length, h = 1000 / n; [...t].forEach((k, i) => tall(k, cx, 12 + i * h, 12 + (i + 1) * h - 26)); };
  const draw = { 80: (a) => tall('80', a, 250, 1000), up: (a) => up(a, 30, 1000), left: (a) => bend(a, -1), right: (a) => bend(a, 1), exit: (a) => { up(a, 12, 330); tall('出', a, 372, 672); tall('口', a, 706, 1000, 200); }, shibuya: (a) => stack('渋谷', a), shinjuku: (a) => stack('新宿', a), bayshore: (a) => stack('湾岸', a), kasumigaseki: (a) => stack('霞が関', a), c1: (a) => tall('C1', a, 300, 1000), haneda: (a) => stack('羽田', a), slow: (a) => stack('速度落せ', a), shuto: (a) => stack('首都高', a), 40: (a) => tall('40', a, 250, 1000), ginza: (a) => stack('銀座', a) };
  MARKS.forEach((m, i) => { x.fillStyle = '#fff'; draw[m](i * 256 + 128); }); return finish(c, false);
}
