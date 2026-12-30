// ---------------------------------------------------------------------------
// What hangs on the buildings, all of it invented: a few quiet posters for the big
// screens, stacks of tenants' name plates, shop fascias and small hanging signs.
// Most are muted and small in their frames, the way a real street reads at night.
// Atlas, 4096 by 2048:
//   0-15   posters 512x256, left half, top two quarters
//   16-31  uprights 128x512, left half, third quarter
//   32-35  square posters 512x512, left half, foot
//   40-71  shop fascias 512x128, right half, top
//   72-103 small hanging signs 256x256, right half, foot
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { finish, canvas, seeded } from './textures.js';
import { text } from './signs.js';

/** Where a picture starts and how large it is, as fractions of the atlas, y from the top. The shader does the same sum. */
export const FASCIA = 40, HANG = 72;

export function adverts() {
  const c = canvas(4096, 2048), x = c.getContext('2d'), r = seeded(2091); x.fillStyle = '#000'; x.fillRect(0, 0, 4096, 2048);
  const cell = (X, Y, W, H, a, b, f, ang = 1.1) => { x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.translate(X, Y); const g = x.createLinearGradient(0, 0, W * Math.cos(ang), H * Math.sin(ang) + 1); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, W, H); f?.(); x.restore(); };
  const T = (t, a, b, z, col = '#fff', al = 'left', en = 0, max, w = 600) => text(x, t, a, b, z, { c: col, a: al, en, w, max });
  const soft = (px, f) => { x.save(); x.filter = `blur(${px}px)`; f(); x.restore(); }, orb = (a, b, q, col) => { const g = x.createRadialGradient(a, b, 0, a, b, q); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(a - q, b - q, q * 2, q * 2); }, poly = (p, col) => { x.fillStyle = col; x.beginPath(); p.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b)); x.fill(); }, disc = (a, b, q, col) => { x.fillStyle = col; x.beginPath(); x.arc(a, b, q, 0, 7); x.fill(); }, ring = (a, b, q, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(a, b, q, 0, 7); x.stroke(); };
  const hills = (n, y, cols) => { for (let k = 0; k < n; k++) { const p = [[0, 256]]; let h = y + k * 26; for (let i = 0; i <= 32; i++) p.push([i * 16, h + Math.sin(i * 0.43 + k * 2.1) * 20 + Math.sin(i * 1.3 + k) * 6]); p.push([512, 256]); poly(p, cols[k]); } };

  // --- posters
  const wide = [
    ['#08080a', '#141418', () => { orb(256, 300, 330, 'rgba(190,60,40,.28)'); T('OTABAI', 256, 134, 54, '#efece6', 'center', 1); x.fillStyle = '#efece6'; x.fillRect(226, 156, 60, 1.5); T('夜を、走れ。', 256, 190, 20, '#b9b4ab', 'center'); }],
    ['#0c0f14', '#1b222c', () => { orb(372, 120, 210, 'rgba(150,170,200,.30)'); ring(372, 128, 88, 12, '#8d959f'); disc(372, 128, 80, '#10151c'); for (let i = 0; i < 12; i++) { const a = i * 0.5236; x.strokeStyle = '#c9ced6'; x.lineWidth = i % 3 ? 1.5 : 4; x.beginPath(); x.moveTo(372 + Math.cos(a) * 66, 128 + Math.sin(a) * 66); x.lineTo(372 + Math.cos(a) * 75, 128 + Math.sin(a) * 75); x.stroke(); } x.strokeStyle = '#e8e4da'; x.lineWidth = 4; x.beginPath(); x.moveTo(340, 96); x.lineTo(372, 128); x.lineTo(420, 108); x.stroke(); T('toki-no-wa', 40, 128, 34, '#dfe3e8', 'left', 1); T('手巻、三日。', 42, 160, 17, '#8f98a4'); }],
    ['#d9cfc2', '#b7a896', () => { soft(5, () => { x.fillStyle = 'rgba(90,70,55,.35)'; x.fillRect(300, 70, 60, 186); x.fillStyle = 'rgba(246,240,230,.85)'; x.fillRect(284, 58, 56, 180); x.fillRect(366, 108, 76, 130); x.fillStyle = '#6b5647'; x.fillRect(296, 34, 32, 28); x.fillRect(386, 88, 36, 22); }); T('shirasuna', 42, 126, 36, '#4a3c32', 'left', 1); T('すっぴんより、すっぴん。', 44, 156, 16, '#6b5a4c'); }],
    ['#e4e2dc', '#c5c3bb', () => { soft(2, () => { x.strokeStyle = '#26282b'; x.lineWidth = 15; x.beginPath(); x.arc(376, 138, 82, Math.PI, 0); x.stroke(); x.fillStyle = '#26282b'; x.beginPath(); x.roundRect(276, 128, 40, 80, 18); x.roundRect(436, 128, 40, 80, 18); x.fill(); }); T('kazene', 42, 132, 40, '#1c1d1f', 'left', 1); T('静けさを、連れていく。', 44, 162, 16, '#55575a'); }],
    ['#2b2f4a', '#c98a63', () => { disc(364, 128, 26, '#f3d9b0'); hills(4, 138, ['#5b4a62', '#413a55', '#2a2a42', '#15182a']); T('tsukimi air', 36, 74, 30, '#f5ead9', 'left', 1); T('朝いちばんの、北へ。', 38, 100, 15, '#e2cbb5'); }, 1.5],
    ['#050608', '#10141a', () => { soft(16, () => { x.fillStyle = 'rgba(180,200,220,.35)'; x.fillRect(120, 176, 300, 12); }); x.strokeStyle = '#9fb0c2'; x.lineWidth = 3; x.beginPath(); x.moveTo(90, 178); x.bezierCurveTo(130, 138, 190, 140, 226, 112); x.bezierCurveTo(280, 84, 350, 100, 384, 134); x.bezierCurveTo(420, 140, 446, 150, 448, 176); x.stroke(); orb(436, 156, 60, 'rgba(255,240,215,.9)'); orb(98, 172, 34, 'rgba(255,40,20,.8)'); T('VESPER', 256, 62, 26, '#d8dee6', 'center', 1); T('音のない夜へ', 256, 228, 14, '#7e8a97', 'center'); }],
    ['#0a1420', '#1e3a4c', () => { soft(6, () => { for (let i = 0; i < 60; i++) disc(r() * 512, 90 + r() * 170, 3 + r() * 13, ['rgba(255,190,110,.35)', 'rgba(130,190,230,.30)', 'rgba(255,120,90,.22)'][i % 3]); }); T('sora/9', 40, 72, 32, '#e6eef4', 'left', 1); T('つぎの街まで、十二分。', 42, 100, 15, '#a9bccb'); }],
    ['#dfe5e8', '#aebcc4', () => { for (let i = 0; i < 5; i++) { const h = 90 + r() * 110, w = 34 + r() * 26, a = 250 + i * 50; x.fillStyle = ['#8497a3', '#9fb0ba', '#73858f', '#b7c4cb', '#8c9da7'][i]; x.fillRect(a, 256 - h, w, h); x.fillStyle = 'rgba(255,240,205,.8)'; for (let k = 0; k < 14; k++) x.fillRect(a + 5 + (k % 3) * (w / 3.4), 266 - h + Math.floor(k / 3) * 20, 6, 9); } T('南青台レジデンス', 34, 96, 25, '#2c3a42'); T('全 48 邸  来春完成', 34, 126, 16, '#4d5e68'); }],
    ['#120608', '#3a0f14', () => { orb(256, 256, 260, 'rgba(200,60,40,.35)'); poly([[236, 256], [250, 150], [262, 150], [276, 256]], '#060304'); disc(256, 138, 13, '#060304'); T('最終コーナー', 256, 82, 34, '#e8d9cf', 'center'); T('THE LAST CORNER   01.09', 256, 108, 13, '#a88', 'center', 1); }],
    ['#2a1a12', '#5a3a26', () => { disc(378, 134, 96, '#e9e1d4'); disc(378, 134, 80, '#d8cdbb'); disc(378, 134, 66, '#3a1f10'); soft(3, () => { ring(370, 126, 34, 9, 'rgba(214,170,120,.8)'); disc(364, 122, 14, 'rgba(230,195,150,.8)'); }); T('coffee tomoru', 34, 128, 30, '#ecdcc6', 'left', 1); T('深夜一時まで、灯ってます。', 36, 156, 15, '#b99c80'); }],
    ['#cfd3d9', '#99a2ae', () => { x.fillStyle = '#15171b'; x.beginPath(); x.roundRect(346, 26, 96, 260, 18); x.fill(); const g = x.createLinearGradient(350, 30, 440, 260); g.addColorStop(0, '#46607c'); g.addColorStop(0.6, '#b98a74'); g.addColorStop(1, '#2a2430'); x.fillStyle = g; x.beginPath(); x.roundRect(351, 31, 86, 250, 14); x.fill(); T('origo 7', 38, 128, 38, '#1b1e23', 'left', 1); T('折れない毎日。', 40, 158, 17, '#454b54'); }],
    ['#6d6a60', '#3b3a36', () => { soft(3, () => { poly([[300, 256], [320, 60], [372, 34], [430, 70], [452, 256]], '#c9bfa9'); poly([[372, 34], [384, 256], [452, 256], [430, 70]], '#a3977f'); poly([[356, 34], [388, 34], [380, 84], [366, 84]], '#24221f'); }); T('AOYA', 40, 130, 38, '#eee8da', 'left', 1); T('冬の、うすい上着。', 42, 158, 16, '#bdb6a5'); }],
    ['#9db4c4', '#dfe3dd', () => { soft(14, () => { for (let i = 0; i < 9; i++) disc(60 + r() * 420, 170 + r() * 60, 26 + r() * 30, 'rgba(255,255,255,.8)'); }); T('ひだまり生命', 42, 104, 32, '#27404f'); T('なにもない日を、守る。', 44, 134, 16, '#44606f'); }],
    ['#0b0d12', '#161a24', () => { for (let i = 0; i < 64; i++) { const h = 20 + 80 * Math.abs(Math.sin(i * 0.31) * Math.sin(i * 0.083 + 1)); x.fillStyle = `hsla(${20 + i * 0.7},38%,${40 + h * 0.2}%,.85)`; x.fillRect(16 + i * 7.6, 170 - h / 2, 3, h); } T('onsoku  音速', 256, 66, 26, '#d9d3cb', 'center'); T('ALBUM  "0:00"', 256, 238, 14, '#8a857e', 'center', 1); }],
    ['#3a2208', '#a8691c', () => { soft(2, () => { const g = x.createLinearGradient(0, 40, 0, 250); g.addColorStop(0, '#f6ecd6'); g.addColorStop(0.24, '#f1dfb8'); g.addColorStop(0.27, '#d99a2e'); g.addColorStop(1, '#9a5a10'); poly([[326, 40], [430, 40], [418, 256], [338, 256]], g); }); T('麦ほまれ', 44, 128, 38, '#f7e8c8'); T('お疲れさまの、いろ。', 46, 158, 16, '#dcbf8a'); }],
    ['#24272a', '#1b1d20', () => { x.strokeStyle = '#4b5054'; x.lineWidth = 2; for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, 256); x.stroke(); } x.beginPath(); x.moveTo(0, 128); x.lineTo(512, 128); x.stroke(); T('広告募集中', 256, 140, 34, '#85898c', 'center'); }],
  ];
  wide.forEach(([a, b, f, g], i) => cell((i % 4) * 512, Math.floor(i / 4) * 256, 512, 256, a, b, f, g));

  // --- uprights: ten stacks of tenants' plates, six plain ones
  const who = ['内科', '会計事務所', '英会話', '美容室', '歯科', '喫茶 灯', '法律事務所', 'ヨガ', '囲碁', '整体', '皮膚科', '設計室', '写真館', 'ギャラリー', '旅行社', '貸会議室', '珠算教室', '仕立屋', '鍼灸', '画材', 'スナック 凪', '酒処 おと', '小料理 蔦', '眼科', '不動産', '古書', '時計修理', '学習塾', '管理室', '茶房 葉'];
  const tone = [['#e6e3da', '#2b2d2f'], ['#d9dcdd', '#1f3346'], ['#2a2c2e', '#d8d2c4'], ['#31443a', '#dfe3d3'], ['#5a2a24', '#eedfd0'], ['#22324a', '#dbe3ec'], ['#cbbf9f', '#3a2c16'], ['#ece9e2', '#7c2a22'], ['#3b3530', '#cbb089'], ['#bfc7c4', '#20403a']];
  for (let i = 0; i < 16; i++) cell(i * 128, 1024, 128, 512, '#1a1b1c', '#232425', () => {
    if (i < 10) {
      let y = 8; const n = 6 + Math.floor(r() * 5), hs = Array.from({ length: n }, () => 0.7 + r() * 0.9), sum = hs.reduce((a, b) => a + b, 0), plain = r() < 0.45 ? tone[i] : null;
      hs.forEach((h, k) => { const H = 496 * h / sum, dead = r() < 0.16, [bg, fg] = plain && r() < 0.8 ? plain : tone[Math.floor(r() * tone.length)]; x.fillStyle = dead ? '#3a3c3d' : bg; x.fillRect(7, y, 114, H - 4); if (!dead) { const t = who[Math.floor(r() * who.length)], z = Math.min(H * 0.42, 27); T(`${n - k}F`, 13, y + 17, 12, fg, 'left', 1); T(t, 64, y + H * 0.5 + z * 0.42, z, fg, 'center', 0, 100); } y += H; });
    } else {
      const [t, bg, fg] = [['第二桜木ビル', '#d7d5ce', '#2f3133'], ['月極駐車場', '#dfe2e2', '#23405e'], ['質・買取', '#34383a', '#d9cfae'], ['ひばり歯科', '#e8ebe8', '#2f6257'], ['蔵書 三日月', '#3a2a1e', '#d8c39c'], ['貸室有', '#c9c6bd', '#5a2f28']][i - 10]; x.fillStyle = bg; x.fillRect(7, 7, 114, 498); const L = [...t], h = Math.min(62, 440 / L.length), y0 = 256 - h * L.length / 2; L.forEach((k, j) => T(k, 64, y0 + h * j + h * 0.8, h * 0.74, fg, 'center'));
    }
  });

  // --- square posters
  [['#c9c4b8', '#a39d90', () => { disc(256, 224, 128, '#b4472e'); x.fillStyle = '#1d1d1c'; x.fillRect(120, 224, 272, 3); T('かたちの、まえ。', 256, 420, 32, '#22211f', 'center'); T('KISARAGI MUSEUM  –3.8', 256, 452, 18, '#4b4943', 'center', 1); }],
    ['#0f1216', '#2a3036', () => { soft(5, () => { poly([[196, 400], [210, 190], [302, 190], [316, 400]], 'rgba(198,176,140,.75)'); x.fillStyle = '#d9d4c8'; x.fillRect(230, 140, 52, 50); }); orb(230, 260, 170, 'rgba(255,235,200,.25)'); T('n° 31', 256, 462, 34, '#cfc8ba', 'center', 1); }],
    ['#20303a', '#56727c', () => { soft(8, () => { for (let i = 0; i < 6; i++) { x.strokeStyle = `rgba(220,235,238,${0.4 - i * 0.05})`; x.lineWidth = 10; x.beginPath(); x.moveTo(-10, 250 + i * 34); x.bezierCurveTo(150, 190 + i * 34, 330, 330 + i * 34, 530, 230 + i * 34); x.stroke(); } }); T('みずの音', 256, 130, 42, '#e4ecee', 'center'); }],
    ['#3a3530', '#171513', () => { orb(256, 230, 230, 'rgba(230,190,140,.4)'); soft(4, () => { disc(256, 250, 92, '#141210'); }); ring(256, 250, 92, 2, '#8d7a62'); ring(256, 250, 60, 1, '#6b5d4b'); disc(256, 250, 26, '#a3482f'); T('yozora records', 256, 440, 28, '#d8cab6', 'center', 1); }]].forEach(([a, b, f], i) => cell(i * 512, 1536, 512, 512, a, b, f));

  // --- fascias: 0-5 convenience and drug stores, then small shops
  const shops = [
    ['#e9ebe6', () => { x.fillStyle = '#2f7f86'; x.fillRect(0, 18, 512, 20); x.fillStyle = '#d9a441'; x.fillRect(0, 92, 512, 12); T('hibari', 256, 82, 38, '#2f7f86', 'center', 1); }], ['#eceae4', () => { x.fillStyle = '#6a3553'; x.fillRect(0, 0, 512, 24); x.fillRect(0, 108, 512, 20); T('tomoli', 40, 82, 44, '#6a3553', 'left', 1); T('24', 470, 80, 34, '#6a3553', 'right', 1); }],
    ['#e4e8ea', () => { x.fillStyle = '#3a5f94'; x.fillRect(0, 96, 512, 32); T('あおば薬局', 256, 76, 44, '#3a5f94', 'center'); }], ['#dfe6dd', () => { x.fillStyle = '#3f7a52'; x.fillRect(24, 34, 60, 60); x.fillStyle = '#e6eee4'; x.fillRect(48, 42, 12, 44); x.fillRect(32, 58, 44, 12); T('くすり  みどり堂', 104, 80, 40, '#2f5b3e'); }],
    ['#f0ede6', () => { x.fillStyle = '#b5543a'; x.fillRect(0, 0, 90, 128); T('sou', 45, 78, 34, '#f0ede6', 'center', 1); T('soumart', 120, 80, 42, '#3a3530', 'left', 1); }], ['#e7e7e2', () => { T('日用品 まるいち', 256, 82, 42, '#6b2f27', 'center'); }],
    ...[['#1b1917', '#d9c7a4', '蕎麦 しのぶ', 0], ['#efeae0', '#2a2724', 'hana+', 1], ['#26302b', '#d6d9cb', 'BLUE DOOR', 1], ['#3b2a1f', '#e2cda8', '喫茶 とまり木', 0], ['#d8d6d0', '#33373a', '三浦眼鏡店', 0], ['#202225', '#bfc4c8', 'nomad supply', 1], ['#5b2723', '#ead9c5', '中華 福来', 0], ['#e6e1d3', '#4a3a2a', 'パンと、', 0], ['#1c2736', '#cfd8e2', 'まるよし書店', 0], ['#2a2a2a', '#e8e4da', 'atelier 06', 1], ['#c9bda5', '#3a2f20', '甘味 こはる', 0], ['#e9e9e6', '#1f1f1f', 'plain', 1],
      ['#33291f', '#d8b98a', '焼鳥 一', 0], ['#dadfe0', '#2a4a5c', 'コインランドリー', 0], ['#17191b', '#8f979c', 'kazari', 1], ['#efe9dd', '#7a3328', '和菓子 千歳屋', 0], ['#2d3a42', '#dfe5e6', 'Bar Lull', 1], ['#e2e0da', '#444', '不動産のタカミ', 0], ['#443026', '#e6d2b4', '定食 ひまわり', 0], ['#edeae3', '#5a6b4a', 'moss', 1], ['#212326', '#cda86a', '鮨 あさぎ', 0], ['#d9d2c2', '#2b2b2b', 'TAILOR IWASE', 1], ['#3a3f42', '#c7ccce', '印刷・コピー', 0], ['#e8e6df', '#8a4a34', 'curry & rice', 1], ['#1f2a26', '#c8d2c4', '花 ののはな', 0], ['#4a4c4e', '#77797b', '', 0]].map(([bg, fg, t, en]) => [bg, () => { const small = r() < 0.5, left = r() < 0.4; T(t, left ? 40 : 256, small ? 78 : 84, small ? 34 : 48, fg, left ? 'left' : 'center', en, 430); if (small && r() < 0.5) { x.fillStyle = fg; x.fillRect(left ? 40 : 226, 94, 60, 2); } }])];
  shops.slice(0, 32).forEach(([bg, f], i) => cell(2048 + (i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, bg, bg, f));

  // --- small hanging signs
  const mark = [() => { x.lineWidth = 12; x.strokeStyle = x.fillStyle; x.fillRect(74, 96, 92, 78); x.beginPath(); x.arc(170, 130, 24, -1.4, 1.4); x.stroke(); }, () => { x.fillRect(110, 58, 36, 140); x.fillRect(58, 110, 140, 36); }, (fg) => T('P', 128, 186, 170, fg, 'center', 1, 200, 800), () => { for (const a of [0.5, -0.5]) { x.save(); x.translate(128, 120); x.rotate(a); x.fillRect(-6, -78, 12, 110); x.beginPath(); x.arc(0, 58, 24, 0, 7); x.lineWidth = 11; x.strokeStyle = x.fillStyle; x.stroke(); x.restore(); } }, (fg) => T('蔦', 128, 176, 130, fg, 'center'), (fg) => T('灯', 128, 176, 130, fg, 'center'), () => { x.beginPath(); x.arc(128, 128, 60, 0, 7); x.fill(); }, (fg) => { ring(128, 128, 66, 9, fg); T('一', 128, 158, 84, fg, 'center'); }, () => { for (let i = 0; i < 3; i++) x.fillRect(66, 80 + i * 38, 124 - i * 28, 14); }, (fg) => T('iro', 128, 150, 76, fg, 'center', 1), () => { x.beginPath(); x.moveTo(128, 58); x.lineTo(196, 186); x.lineTo(60, 186); x.fill(); }, () => { x.fillRect(66, 70, 54, 116); x.fillRect(136, 70, 54, 116); }];
  for (let i = 0; i < 32; i++) { const [bg, fg] = i % 12 === 2 ? ['#2c5fa3', '#eef2f6'] : i % 12 === 1 ? ['#e9efe9', '#3c8a5c'] : tone[(i * 7 + (i >> 3)) % tone.length], round = i % 3 === 1; cell(2048 + (i % 8) * 256, 1024 + Math.floor(i / 8) * 256, 256, 256, round ? bg : '#17181a', round ? bg : '#17181a', () => { x.fillStyle = bg; x.fillRect(8, 8, 240, 240); x.fillStyle = fg; mark[i % 12](fg); }); }
  const t = finish(c, false); t.colorSpace = THREE.SRGBColorSpace; return t;
}
