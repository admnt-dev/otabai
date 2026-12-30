// ---------------------------------------------------------------------------
// Drawing the interstate: grooved concrete and prairie, the trees, the cloud deck
// with Dallas far out under it. What stands where is in interstate.js, the solid pieces are cut
// in build-dallas.js, and the light itself (golden hour, overcast, blue hour) is day.js.
//
// It comes in 200 m chunks. Trees near the road are meshes when the pine pack is
// loaded, in three levels of detail; further off, and without the pack, they are
// cards that turn toward the eye.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as R from './road.js';
import * as N from './interstate.js';
import { canvas, finish, seeded } from './textures.js';
import { DAYLIGHT, grove, castMaterial } from './day.js';
import { Pines } from './packs.js';
import { CHUNK, K, N_ROWS, land, frame, roadChunk, landChunk, steelChunk, signChunk } from './build-dallas.js';

const E = R.OPEN, COUNT = E.len / CHUNK, f = (x) => Number(x).toFixed(4);
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// --- pictures of trees -------------------------------------------------------------------
const CELL = 1024, COLS = 4, ROWS = 3;
/** Six pines, a clump of forest, three broad-leaved trees, a tuft of grass. Colour and outline are painted apart, so edges never go dark. */
export function atlas({ hues = [78, 64, 54, 84], sat = 1, light = 1, shade = '#3a4222' } = {}) {
  const W = CELL * COLS, H = CELL * ROWS, C = canvas(W, H), A = canvas(W, H), x = C.getContext('2d', { willReadFrequently: true }), y = A.getContext('2d', { willReadFrequently: true }), r = seeded(9); x.fillStyle = shade; x.fillRect(0, 0, W, H); y.fillStyle = '#000'; y.fillRect(0, 0, W, H); y.fillStyle = '#fff';
  const put = (i, fn) => { const ox = i % COLS * CELL, oy = Math.floor(i / COLS) * CELL; for (const q of [x, y]) { q.save(); q.beginPath(); q.rect(ox, oy, CELL, CELL); q.clip(); q.translate(ox + CELL / 2, oy + CELL - 2); } fn(); x.restore(); y.restore(); };
  const dab = (a, b, u, v, t, col) => { x.fillStyle = col; for (const q of [x, y]) { q.beginPath(); q.ellipse(a, b, u, v, t, 0, 6.3); q.fill(); } }, limb = (a, b, c, d, w, col) => { x.strokeStyle = col; y.strokeStyle = '#fff'; for (const q of [x, y]) { q.lineWidth = w; q.lineCap = 'round'; q.beginPath(); q.moveTo(a, b); q.lineTo(c, d); q.stroke(); } };
  const tint = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  const pine = (cx, h, w, n) => {
    limb(cx, 0, cx, -h * 0.94, h * 0.022, tint(24, 24, 15)); const tiers = 15 + Math.floor(r() * 5);
    for (let i = 0; i < tiers; i++) { const t = i / (tiers - 1), y0 = -h * (0.13 + 0.85 * t), len = w * Math.pow(1 - t, 0.82) * (0.72 + 0.4 * r()) + w * 0.03; for (const g of r() < 0.5 ? [-1, 1] : [1, -1]) { const L = len * (0.75 + 0.45 * r()), dr = L * (0.20 + 0.22 * r()), k = Math.round(n * (0.25 + L / w)); limb(cx, y0, cx + g * L * 0.8, y0 + dr * 0.8, h * 0.004, tint(26, 20, 13)); for (let j = 0; j < k; j++) { const u = Math.pow(r(), 0.75), a = cx + g * L * u, b = y0 + dr * u * u + (r() - 0.35) * h * 0.030 * (1.2 - u * 0.6), top = (b - y0 - dr * u * u) / (h * 0.03); dab(a, b, h * (0.004 + r() * 0.010), h * (0.0016 + r() * 0.0022), g * (0.35 + r() * 0.7), tint(92 + r() * 34, 22 + r() * 16, 10 + 11 * r() + (top < 0.1 ? 8 : 0) + 6 * t)); } } }
  };
  const broad = (cx, h, w, n, hue) => {
    limb(cx, 0, cx + w * 0.04, -h * 0.5, h * 0.030, tint(28, 18, 17)); const puffs = []; for (let i = 0; i < 26; i++) { const a = r() * 6.283, q = Math.sqrt(r()); puffs.push([cx + Math.cos(a) * q * w * 0.72, -h * (0.62 + 0.27 * Math.sin(a) * q), w * (0.22 + 0.20 * r())]); } puffs.sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < 7; i++) { const p = puffs[Math.floor(r() * puffs.length)]; limb(cx + w * 0.02, -h * 0.34, p[0], p[1], h * 0.008, tint(28, 16, 15)); }
    for (const [a, b, q] of puffs) { const hh = hue + r() * 16 - 8, d = r() * 5; for (let j = 0; j < n; j++) { const t = r() * 6.283, m = Math.pow(r(), 0.55) * (0.86 + 0.18 * Math.sin(t * 5 + d)), u = Math.cos(t) * m, v = Math.sin(t) * m; dab(a + u * q, b + v * q * 0.82, h * (0.0035 + r() * 0.0058), h * (0.0026 + r() * 0.0034), r() * 3.1, tint(hh + r() * 18, (28 + r() * 20) * sat, (13 + 13 * (0.5 - v * 0.5) + r() * 9) * light)); } }
  };
  put(0, () => pine(0, CELL * 0.97, CELL * 0.21, 74)); put(1, () => pine(0, CELL * 0.96, CELL * 0.27, 84)); put(2, () => { pine(-CELL * 0.17, CELL * 0.80, CELL * 0.17, 54); pine(CELL * 0.12, CELL * 0.97, CELL * 0.21, 66); });
  put(3, () => pine(0, CELL * 0.98, CELL * 0.16, 70)); put(4, () => pine(0, CELL * 0.94, CELL * 0.24, 70)); put(5, () => pine(0, CELL * 0.92, CELL * 0.30, 80));
  put(8, () => broad(0, CELL * 0.97, CELL * 0.45, 420, hues[0])); put(9, () => broad(0, CELL * 0.95, CELL * 0.36, 420, hues[1])); put(10, () => { broad(CELL * 0.20, CELL * 0.78, CELL * 0.27, 260, hues[2]); broad(-CELL * 0.12, CELL * 0.96, CELL * 0.35, 320, hues[3]); });
  put(11, () => { const grow = (a, b, t, l, w, n) => { const c = a + Math.sin(t) * l, d = b - Math.cos(t) * l; limb(a, b, c, d, w, tint(24 + r() * 14, 9 + r() * 6, 10 + r() * 7)); if (n) for (let i = 0; i < (n > 5 ? 3 : 2 + (r() < 0.5)); i++) grow(a + (c - a) * (0.72 + 0.28 * r()), b + (d - b) * (0.72 + 0.28 * r()), t + (r() - 0.5) * 1.35 + (t > 0 ? 0.05 : -0.05), l * (0.66 + 0.16 * r()), Math.max(2.4, w * 0.62), n - 1); }; grow(0, 0, 0.03, CELL * 0.24, 30, 7); });
  put(6, () => { for (let i = 0; i < 9; i++) { const c = (i / 8 - 0.5) * CELL * 0.80 + (r() - 0.5) * 40, h = CELL * (0.55 + 0.38 * r()); if (r() < 0.5) pine(c, h, CELL * 0.11, 26); else broad(c, h * 0.86, CELL * 0.14, 110, hues[2] + r() * 30); } for (let j = 0; j < 2600; j++) dab((r() - 0.5) * CELL * 0.94, -r() * CELL * 0.24, 4 + r() * 8, 3 + r() * 4, r() * 3, tint(70 + r() * 30, 26, 9 + r() * 12)); });
  put(7, () => { for (let j = 0; j < 420; j++) { const a = (r() - 0.5) * CELL * 0.86, h = CELL * (0.25 + 0.72 * r() * (1 - Math.abs(a) / CELL * 1.4)), l = (r() - 0.5) * 190; limb(a, 4, a + l * 0.35, -h * 0.55, 6 + r() * 5, tint(62 + r() * 28, 30 + r() * 14, 17 + r() * 14)); limb(a + l * 0.35, -h * 0.55, a + l, -h, 3 + r() * 3, tint(48 + r() * 24, 36, 28 + r() * 18)); } });
  const p = x.getImageData(0, 0, W, H), q = y.getImageData(0, 0, W, H).data; for (let i = 0; i < q.length; i += 4) p.data[i + 3] = q[i]; const t = new THREE.DataTexture(new Uint8Array(p.data.buffer), W, H); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.flipY = false; t.needsUpdate = true; return t;
}

export const SOLID_VS = /* glsl */`
  attribute vec3 aR, aCol; attribute vec2 aT; attribute float aKind; varying vec3 vR, vN, vW, vC, vV; varying vec2 vTan; varying float vBase; flat varying int vKind;
  void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vR = aR; vC = aCol; vKind = int(aKind + .5); vBase = aT.y; vTan = normalize((modelMatrix * vec4(sin(aT.x), 0., -cos(aT.x), 0.)).xz); vN = normal; vec3 v = cameraPosition - w.xyz; vV = vec3(dot(v.xz, vTan), dot(v.xz, vec2(-vTan.y, vTan.x)), v.y); gl_Position = projectionMatrix * viewMatrix * w; }`;
export const HEAD = `precision highp float; precision highp int; varying vec3 vR, vN, vW, vC, vV; varying vec2 vTan; varying float vBase; flat varying int vKind; ${DAYLIGHT}
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  vec3 sunHere() { return vec3(dot(uSunD.xz, vTan), dot(uSunD.xz, vec2(-vTan.y, vTan.x)), uSunD.y); }
  vec3 toWorld(vec3 r) { return vec3(r.x * vTan.x - r.y * vTan.y, r.z, r.x * vTan.y + r.y * vTan.x); }
  vec3 beamOn(vec3 n) { vec3 hl = uHeadP - vW; return vec3(1., .97, .92) * dayBeam(vW) * (.12 + .88 * max(0., dot(n, normalize(vec3(dot(hl.xz, vTan), dot(hl.xz, vec2(-vTan.y, vTan.x)), hl.y))))); }`;
const ROAD_FS = /* glsl */`${HEAD} uniform sampler2D uSlabA, uSlabN, uWear; uniform float uWet, uSharp;
  float stripe(float d, float c, float hw, float px) { float h = max(hw, px * .5); return (1. - smoothstep(h - px * .5, h + px * .5, abs(d - c))) * hw / h; }
  float integral(float x, float p, float r) { return floor(x / p) * r + min(mod(x, p), r); }
  float pulse(float x, float p, float r, float w) { w = max(w, .02); return (integral(x + w*.5, p, r) - integral(x - w*.5, p, r)) / w; }
  void main() {
    // the far side is this side turned round the median, so one set of rules paints both
    float s = vR.x, d = vR.y < ${f(N.MEDIAN)} ? ${f(2 * N.MEDIAN)} - vR.y : vR.y, flip = vR.y < ${f(N.MEDIAN)} ? 1. : 0., px = fwidth(vR.y) * 1.1, ps = fwidth(s) * 1.1, w = ps + uSmear; vec3 V = normalize(vV); float fine = exp(-ps * 2.4), nearK = exp(-ps * 5.);
    vec2 uv = vec2(s, vR.y) * .30, dx = dFdx(vec2(s, vR.y)) * .30, dy = dFdy(vec2(s, vR.y)) * .30; float aside = smoothstep(3.2, 8., abs(vV.y)), smear = uSmear * mix(1. - uSharp, 1., aside); w = ps + smear; dx.x += smear * .4; vec3 tar = textureGrad(uSlabA, uv, dx, dy).rgb, tn = textureGrad(uSlabN, uv, dx, dy).rgb;
    // the same picture again, larger and turned, so the tiles never line up
    float macro = textureLod(uSlabA, vec2(vR.y * .061 + s * .013, s * .047), 3.).r * 1.9; vec2 wu = vec2(s / 50., vR.y / 20.), wx = dFdx(wu), wy = dFdy(wu); wx.x += smear / 50.; vec3 wear = textureGrad(uWear, wu, wx, wy).rgb;
    float ln = d / 3.75, id = floor(ln) + flip * 9., in1 = step(abs(d), 7.5), lane = abs(fract(ln) - .5), slabNo = floor(s / ${f(N.SLAB)}), hs = hash(vec2(slabNo, id)), wander = (noise(vec2(s * .013, id * 7.)) - .5) * .05;
    // two dark lanes of polished rubber in every lane, never quite straight, heavier in the slow ones
    float rut = exp(-pow((lane - .235 + wander) / .085, 2.)) * in1, oil = smoothstep(.12, .0, lane + wander) * in1, run = noise(vec2(s * .05, d * 2.6)) * .6 + noise(vec2(s * .21, d * 7.)) * .4, rubber = rut * (.55 + .75 * run) * (.80 + .10 * floor(ln + 2.));
    // tined while it was wet: a groove every 3 cm along the road, some deeper than others. Up close each one is there; further off only the coarser streaks are left.
    float g0 = d / .030, gi = floor(g0), gd = hash(vec2(gi, 3.)), k0 = exp(-px * 62.), wave1 = cos(fract(g0) * 6.2832), slot = smoothstep(.15, .95, wave1) * (.55 + .45 * gd), k1 = exp(-px * 14.), k2 = exp(-px * 4.2);
    float ridge1 = (noise(vec2(d * 13., s * .012)) - .5) * k1 * 1.0 + (noise(vec2(d * 5.1 + 9., s * .009)) - .5) * k2 * .9 + (noise(vec2(d * 29., s * .035 + 4.)) - .5) * exp(-px * 30.) * .8;
    float salt = (noise(vec2(s, vR.y) * 5.3) * .5 + noise(vec2(s, vR.y) * 13. + 4.) * .5 - .5) * exp(-(ps + smear) * 3.);
    float c = (.185 + .032 * (hs - .5) * exp(-ps * .4)) * (1. + .9 * salt) * (.52 + .85 * tar.r + .20 * (macro - .85)) * (.86 + .18 * wear.b) * (1. + .34 * ridge1) * (1. - .34 * slot * k0 * (1. - .55 * rubber));
    c *= (1. - .50 * clamp(rubber, 0., 1.)) * (1. - .16 * oil * (.4 + run)); c *= 1. + (noise(vec2(s * .22, d * 17.)) - .5) * .30 * smoothstep(.05, 1., smear) * exp(-px * 8.);
    vec3 alb = c * mix(vec3(1.01, 1., .975), vec3(.97, 1., 1.02), clamp(rubber, 0., 1.));
    // a slab here and there was cut out and poured again, whiter or greyer
    { float r = hash(vec2(floor(s / ${f(N.SLAB * 2)}), id + 40.)); alb *= 1. + in1 * exp(-ps * .5) * (step(.95, r) * .24 - step(r, .045) * .26); }
    // joints: a saw cut across every slab, a wide tar-sealed one every fourth, a sealed seam between the lanes, and cracks run full of black
    float j1 = (.5 - abs(fract(s / ${f(N.SLAB)}) - .5)) * ${f(N.SLAB)}, j4 = (.5 - abs(fract(s / ${f(N.JOINT)}) - .5)) * ${f(N.JOINT)}, ragged = (noise(vec2(d * 9., slabNo)) - .5) * .02, seal = .75 * (1. - smoothstep(.006, .016 + ps * .7, j1)) * min(1., .022 / (w * .6 + .004));
    seal = max(seal, (1. - smoothstep(.026, .040 + ps * .7, j4 + ragged)) * min(1., .085 / (w * .6 + .01))); float te = max(fwidth(wear.g), .06); seal = max(seal, smoothstep(.5 - te, .5 + te, wear.g) * smoothstep(.2, .05, px) * .8);
    float side1 = abs(fract(ln + .5 + .035) - .5) * 3.75; seal = max(seal, stripe(side1, 0., .014, px) * step(abs(d), 7.9)); alb *= 1. - .30 * exp(-j4 * 7.) * min(1., .5 / (w + .1)); alb = mix(alb, vec3(.018, .018, .019), clamp(seal, 0., 1.) * .88);
    // shoulders: grit against the barrier and the rail, stains, the odd scrap, and drains
    float edge = min(d + 9.45, ${f(N.EDGE)} - d), dust = smoothstep(1.5, .1, edge + (run - .5) * 1.1), grit = step(.80, noise(vec2(s * 5.3, d * 7.1))) * dust * exp(-(px + ps) * 9.); alb = mix(alb, vec3(.20, .17, .12) * (.5 + .8 * tar.r), dust * .55); alb = mix(alb, vec3(.10, .09, .07) * hash(floor(vec2(s * 9., d * 9.))), grit * .7); alb *= 1. - .30 * smoothstep(.55, .8, noise(vec2(s * .13, d * .9 + 4.))) * (1. - in1);
    { float q = mod(s, 48.) - 24., a = abs(q), b = abs(d - 10.15); if (a < .9 && b < .4) { float sl = step(.35, fract(q * 7.)) * step(b, .22) * step(a, .56), frame1 = step(a, .62) * step(b, .28); alb = mix(alb, vec3(.012), max(sl * exp(-ps * 6.), frame1 * .55)); } }
    // milled rumble strips: ground-in scoops, 18 cm long, every 30 cm
    vec2 nb = tn.rg * 2. - 1.; float rum = step(.225, abs(d) - 7.5) * step(abs(d) - 7.5, .825), cutA = pulse(s, .30, .18, w); alb *= 1. - .42 * rum * cutA; nb.x += rum * (fract(s / .3) - .3) * 2.2 * step(fract(s / .3), .6) * nearK;
    // paint: yellow on the left, white dashes edged in black so they show on pale concrete, white on the right. Worn thin where tyres cross it.
    float worn = mix(1., .80 + .40 * tar.r, fine) * (1. - .50 * smoothstep(.52, .85, noise(vec2(s * 1.1, d * 3.1)) * .6 + (.6 - tar.b) * .6) * fine), dash = pulse(s, 12.2, 3.05, w), black = pulse(s + .5, 12.2, 4.05, w), L3 = stripe(d, -3.75, .070, px) + stripe(d, 0., .070, px) + stripe(d, 3.75, .070, px), B3 = stripe(d, -3.75, .165, px) + stripe(d, 0., .165, px) + stripe(d, 3.75, .165, px);
    alb = mix(alb, vec3(.030, .030, .032), clamp(B3 * black, 0., 1.) * .82 * worn); float white = clamp(stripe(d, 7.5, .075, px) + L3 * dash, 0., 1.) * worn, yel = clamp(stripe(d, -7.5, .075, px), 0., 1.) * worn; alb = mix(alb, vec3(.80, .80, .78), white); alb = mix(alb, vec3(.72, .43, .045), yel);
    // water: a sheet after rain, otherwise damp patches that never quite dried, in the tyre lanes first
    float pool = noise(vec2(s * .035, d * .33 + 2.)) * .62 + noise(vec2(s * .16, d * 1.1)) * .38, dampy = smoothstep(.56, .74, pool + rut * .07 + (1. - in1) * .03) * uWet * (.42 + .30 * uDay.y), damp = max(uRain * (.65 + .35 * smoothstep(.4, .6, run)), dampy * (1. - uRain));
    float gr = exp(-ps * 2.); vec3 n = normalize(vec3(nb.x * .7 * gr, nb.y * .7 * gr + sin(fract(g0) * 6.2832) * .30 * k0 * (.6 + .4 * gd) * (1. - .5 * rubber) + ridge1 * .10, 1.) * vec3(1. - .7 * damp, 1. - .7 * damp, 1.)), L = sunHere(), P = vec3(s, vR.y, 0.); float sun = sunlight(s, vR.y, .0, vTan, ps * .5 + px * .5, 0.); alb *= 1. - .46 * damp;
    float rgh = mix(clamp(.72 + .2 * (tar.g - .5) - .26 * clamp(rubber, 0., 1.) - .12 * clamp(seal, 0., 1.), .36, .9), .18, damp), a2 = rgh * rgh * rgh * rgh + .004 * (1. - gr); vec3 H = normalize(L + V); vec2 sl = H.xy / max(H.z, .05) - n.xy; float G2 = exp(-dot(sl, sl) / a2) / a2, nv = max(V.z, .02);
    vec3 spec = uSunC * sun * G2 * pow(1. - max(dot(H, V), 0.), 3.) * .014 / (nv + .12) * (1. - .8 * uDay.y); spec /= 1. + max(spec.r, spec.g) * .8;
    // contact shadow under the lips of the barrier and the rail, and the dim under a bridge
    float lip = .55 * exp(-max(0., d + 9.45) * 5.) + .24 * exp(-max(0., d + 9.45) * 1.1) + .28 * exp(-abs(d - ${f(N.RAIL)}) * 2.4), open1 = (1. - .74 * under(s)) * (1. - lip);
    vec3 dir = -normalize(cameraPosition - vW); float fr = pow(1. - nv, 5.); vec3 lit = uSunC * sun * max(dot(n, L), 0.) * 1.15 + skyFill(1.) * .92 * (1. + n.y * .5 * uDay.y) * open1 * mix(1., .55 + .45 * tn.b, nearK) + lampLight(P, n) * (1. - .8 * under(s)) + vec3(1., .97, .92) * dayBeam(vW) * .85;
    float gloss = max(damp, .30 * clamp(rubber, 0., 1.)); vec3 col = alb * lit + spec + daySky(normalize(vec3(dir.x, .10, dir.z))) * fr * mix(.06, .62, gloss) * (.55 + .45 * sun) * open1; gl_FragColor = vec4(dayAir(col, length(vV), dir), 1.);
  }`;
const SOLID_FS = /* glsl */`${HEAD} uniform sampler2D uWallA; uniform float uSide;
  void main() {
    vec3 V = normalize(vV), n = normalize(vN), alb = vC, L = sunHere(), glow = vec3(0.); if (dot(n, V) < 0.) n = -n; float s = vR.x, d = vR.y, h = vR.z, src = 0., pf = fwidth(s) + fwidth(d) + fwidth(h), fine = exp(-pf * 3.), metal = 0., gloss = 0., wall = abs(n.x) > .6 ? d : s;
    if (vKind == ${K.LENS}) { gl_FragColor = vec4(dayAir(mix(vec3(.55), vC * 26., uDay.w), length(vV) * .7, -normalize(cameraPosition - vW)), 1. + step(.3, uDay.w)); return; }
    if (vKind == ${K.STEEL}) { float t = noise(vec2(s * .7, h * 9. + d)) * .5 + noise(vec2(s * 3.1 + 7., h * 21.)) * .5; alb *= .74 + .5 * t; alb = mix(alb, vec3(.13, .065, .03), smoothstep(.72, .88, noise(vec2(s * .9, h * 5.)) * .7 + t * .35) * .5); metal = 1.; gloss = .2; }
    else if (vKind == ${K.CONCRETE} || vKind == ${K.JERSEY} || vKind == ${K.PIER}) {
      vec2 q = abs(n.z) > .6 ? vec2(s, d) : vec2(wall, h); vec3 t = texture2D(uWallA, q * .24).rgb; float drip = noise(vec2(wall * 1.7, h * .16)) * .6 + noise(vec2(wall * 5.3, h * .4)) * .4, big = noise(q * .21); alb *= (.54 + .95 * t.r) * (.82 + .32 * big); alb *= 1. - .38 * smoothstep(.50, .82, drip) * step(abs(n.z), .6);
      if (vKind == ${K.PIER}) alb *= mix(.62, 1., smoothstep(-.2, 1.4, h + drip)) * (1. - .14 * step(.94, fract(h / 1.2)) * fine);
      if (vKind == ${K.JERSEY}) { float scuff = smoothstep(.60, .80, noise(vec2(s * .16, h * 6.)) * .55 + noise(vec2(s * .7, h * 15.)) * .45) * smoothstep(1., .55, h) * smoothstep(.02, .22, h), run1 = smoothstep(.50, .80, noise(vec2(s * 2.3, h * .5)) * .65 + noise(vec2(s * 7.1, h * .9)) * .35) * smoothstep(.1, 1., h); alb = mix(alb, vec3(.040), scuff * .62); alb = mix(alb, vec3(.13, .105, .075), run1 * .55); float jt = (.5 - abs(fract(s / 6.) - .5)) * 6.; alb *= 1. - .6 * (1. - smoothstep(.012, .03 + pf, jt)) * min(1., .06 / (pf + .02)); alb *= mix(.46, 1., smoothstep(-.02, .35, h)); float slot = step(abs(mod(s, 12.) - 6.), .32) * step(h, .09); alb *= 1. - .85 * slot; }
    }
    // at speed the wall and the rail turn into long lines that run at you
    if (vKind == ${K.JERSEY} || vKind == ${K.STEEL}) { float k = smoothstep(.25, 1.6, uSmear) * uSide; alb *= max(.2, 1. + k * ((noise(vec2(s * .16, h * 34.)) - .5) * .85 + (noise(vec2(s * .07 + 9., h * 13.)) - .5) * .75)); }
    float sun = sunlight(s, d, h, vTan, pf * .4, 0.), up = under(s); vec3 H = normalize(L + V), Rw = toWorld(reflect(-V, n)); float ao = mix(.34, 1., smoothstep(-.1, .8, h)) * (1. - .66 * up * step(h, ${f(N.OVER)})), fr = pow(1. - max(dot(n, V), 0.), 5.);
    vec3 lit = uSunC * sun * max(0., dot(n, L)) + skyFill(n.z) * ao + lampLight(vR, n) * (1. - .8 * up) + beamOn(n), spec = uSunC * sun * pow(max(0., dot(n, H)), mix(28., 60., metal)) * mix(.04 + gloss * .5, 1.5, metal);
    vec3 sky1 = mix(vec3(.10, .095, .075) * uDay.x, mix(daySky(Rw), vec3(.07, .08, .045) * uDay.x, smoothstep(.3, .05, Rw.y) * .6), smoothstep(-.05, .06, Rw.y)); if (metal > .5) { spec += skyFill(1.) * pow(max(0., dot(n, normalize(vec3(0., 0., 1.) + V))), 22.) * 1.1 * ao; vec3 hl = uHeadP - vW; spec += lampLight(vR, n) * .5 + vec3(1., .97, .92) * dayBeam(vW) * .35; }
    vec3 col = alb * lit * mix(1., .55, metal) + spec + sky1 * (metal * alb * 1.15 + gloss * (.05 + .8 * fr)) * ao + glow; if (vKind == ${K.REFLECT}) col = vC * (.9 * uDay.x + 2.2 * sun * uSunC / 5. + 4. * dayBeam(vW));
    vec3 dir = -normalize(cameraPosition - vW); gl_FragColor = vec4(dayAir(col, length(vV), dir), 1. + src);
  }`;
const LAND_FS = /* glsl */`${HEAD} uniform sampler2D uGrassC, uGrassN, uLeafy, uFloorC, uWallA;
  // one tile laid twice, the second larger and turned, mixed by slow noise, so no square ever repeats in view
  vec3 broken(sampler2D t, vec2 g, float k) { vec3 a = texture2D(t, g * k).rgb, b = texture2D(t, vec2(g.y * .83 + g.x * .31, g.x * .79 - g.y * .29) * k * .61 + 3.7).rgb; return pow(mix(a, b, smoothstep(.35, .65, noise(g * .23))), vec3(2.2)); }
  void main() {
    vec3 V = normalize(vV), L = sunHere(), n = normalize(vN); float s = vR.x, d = vR.y, side = d > ${f(N.MEDIAN)} ? 1. : 0., e = side > .5 ? d - ${f(N.EDGE)} : ${f(N.FAR)} - d, px = fwidth(d) + fwidth(s), fine = exp(-px * 2.2); vec2 g = vec2(s, d); float wood = smoothstep(.25, .6, plan(s).rg[int(side)]);
    float big = noise(g * .018) * .6 + noise(g * .061 + 5.) * .4, mid1 = noise(g * .19 + 3.), tuft = noise(g * vec2(1.7, 3.1)) * .55 + noise(g * vec2(5.3, 8.9)) * .45;
    vec3 tex = broken(uGrassC, g, .33), lea = broken(uLeafy, g, .41); float tl = dot(tex, vec3(.33)), ll = dot(lea, vec3(.33)); vec3 green = mix(vec3(.034, .062, .018), vec3(.078, .088, .034), smoothstep(.34, .72, big * .7 + mid1 * .3)); vec3 grass = green * mix(tl / .075, ll / .10, smoothstep(.4, .7, mid1)) * mix(vec3(1.), tex / max(tl, .01), .35); grass = mix(grass, green * (.55 + .8 * tuft), smoothstep(.15, .9, px) * .7);
    // dry bunch grass and bare tan earth in long drifts, greener where the ditch holds water
    float dry = smoothstep(.40, .66, noise(g * vec2(.013, .05) + 8.) * .55 + noise(g * vec2(.07, .16)) * .45 - .16 * exp(-pow((e - 4.5) / 2.2, 2.))); vec3 tan1 = mix(vec3(.200, .160, .092), vec3(.135, .118, .062), tuft) * (.55 + .9 * mix(tl / .075, 1., smoothstep(.2, 1., px)) * .5); grass = mix(grass * vec3(1.02, .96, .92), tan1, dry * .82); grass = mix(grass, vec3(.215, .170, .115) * (.6 + .7 * texture2D(uWallA, g * .3).r), smoothstep(.70, .80, noise(g * vec2(.09, .21) + 21.)) * .7 * dry);
    float floor1 = smoothstep(12., 24., e) * wood; grass = mix(grass, broken(uFloorC, g, .37) * vec3(.27, .31, .26), floor1 * .85); grass = mix(grass, vec3(dot(grass, vec3(.3, .6, .1))) * vec3(1.08, 1., .80), .55 * uDay.y); float gravel = smoothstep(1.25, .35, e + (tuft - .5) * 1.1); vec3 alb = mix(grass, vec3(.125, .108, .082) * (.4 + 1.1 * texture2D(uWallA, g * .9).r), gravel);
    vec2 nb = (texture2D(uGrassN, g * .33).rg * 2. - 1.) * fine; n = normalize(n + vec3(nb * .9, 0.)); float ao = 1.;
    vec3 dir = -normalize(cameraPosition - vW);
    float sun = sunlight(s, d, vR.z, vTan, px * .5, 0.) * (1. - .75 * floor1), glow = pow(max(0., dot(-V, L)), 3.) * .30 * (1. - gravel); vec3 lit = uSunC * sun * (max(0., dot(n, L)) * 1.1 + glow + .10 * step(.1, uSunC.r)) + skyFill(1.) * (.72 - .25 * floor1) * (1. - .6 * under(s) * smoothstep(8., 0., e)) + lampLight(vR, n) + vec3(1., .97, .92) * dayBeam(vW) * .6; vec3 col = alb * lit;
    gl_FragColor = vec4(dayAir(col, length(vV), dir), 1.);
  }`;
const SIGN_FS = /* glsl */`${HEAD} uniform sampler2D uSign;
  void main() { vec4 t = texture2D(uSign, vec2(vC.x, 1. - vC.y), -.7); if (t.a < .4) discard; vec3 alb = pow(t.rgb, vec3(2.2)), n = vec3(-1., 0., 0.), dir = -normalize(cameraPosition - vW); float back = step(0., -vV.x); if (back < .5) { alb = vec3(.32, .33, .34); n = -n; } float sun = sunlight(vR.x, vR.y, vR.z, vTan, .05, 0.);
    vec3 col = alb * (uSunC * sun * max(0., dot(n, sunHere())) + skyFill(0.) * 1.1 + lampLight(vR, n)) + alb * back * (dayBeam(vW) * 3.5 + uDay.w * .55 + .04 * uDay.x); gl_FragColor = vec4(dayAir(col, length(vV) * .8, dir), 1. + .5 * uDay.w * back); }`;
/** The overhead signs: white on green, as they hang over a Texas interstate. */
function signs() {
  const W = 2048, h = 512, c = canvas(W, h * N_ROWS), x = c.getContext('2d'), F = (z, w = 600) => { x.font = `${w} ${z}px "Highway Gothic", "Roadgeek 2005 Series E", "Arial Narrow", Arial, sans-serif`; }, G = '#0a6b4a', box = (a, b, w, q, r, fill) => { x.fillStyle = '#eef2ee'; x.beginPath(); x.roundRect(a, b, w, q, r); x.fill(); x.fillStyle = fill; x.beginPath(); x.roundRect(a + 9, b + 9, w - 18, q - 18, r - 7); x.fill(); };
  const arrow = (a, b, k, up) => { x.save(); x.translate(a, b); if (up) x.rotate(-2.4); x.scale(k, k); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(-9, -44); x.lineTo(9, -44); x.lineTo(9, 6); x.lineTo(32, -16); x.lineTo(32, 8); x.lineTo(0, 42); x.lineTo(-32, 8); x.lineTo(-32, -16); x.lineTo(-9, 6); x.fill(); x.restore(); };
  const us = (a, b, k, num) => { x.save(); x.translate(a, b); x.scale(k, k); x.fillStyle = '#111'; x.beginPath(); x.roundRect(-64, -64, 128, 128, 10); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -52); x.lineTo(-14, -58); x.quadraticCurveTo(-34, -46, -44, -56); x.quadraticCurveTo(-60, -30, -52, -8); x.quadraticCurveTo(-60, 34, 0, 58); x.quadraticCurveTo(60, 34, 52, -8); x.quadraticCurveTo(60, -30, 44, -56); x.quadraticCurveTo(34, -46, 14, -58); x.fill(); x.fillStyle = '#111'; F(74, 700); x.textAlign = 'center'; x.fillText(num, 0, 6); x.restore(); };
  const shield = (a, b, k, num) => { if (num === '75') return us(a, b, k, num);  x.save(); x.translate(a, b); x.scale(k, k); const p = () => { x.beginPath(); x.moveTo(0, -62); x.quadraticCurveTo(26, -46, 50, -58); x.quadraticCurveTo(74, 10, 0, 66); x.quadraticCurveTo(-74, 10, -50, -58); x.quadraticCurveTo(-26, -46, 0, -62); }; p(); x.fillStyle = '#fff'; x.fill(); x.scale(0.90, 0.90); p(); x.save(); x.clip(); x.fillStyle = '#17448f'; x.fillRect(-80, -80, 160, 160); x.fillStyle = '#b3202a'; x.fillRect(-80, -80, 160, 48); x.restore(); x.fillStyle = '#fff'; F(17, 700); x.textAlign = 'center'; x.fillText('INTERSTATE', 0, -38); F(num.length > 2 ? 50 : 66, 700); x.fillText(num, 0, 24); x.restore(); };
  for (const g of N.GANTRIES) for (const p of g.panels) {
    const X = p.cell % 2 * 1024 + 12, Y = Math.floor(p.cell / 2) * h + 6, w = 1000, top = p.tab ? 84 : 0, H = h - 12 - top; x.textBaseline = 'middle'; if (p.tab) { box(X + w - 330, Y, 322, 100, 16, G); x.fillStyle = '#fff'; F(58); x.textAlign = 'center'; x.fillText(p.tab, X + w - 169, Y + 47); } box(X, Y + top, w, H, 34, G); x.fillStyle = '#fff'; const n = p.lines.length, only = p.only ? 104 : 0, arr = p.arrows ? 92 : 0, y0 = Y + top + (p.shield ? 150 : 0), room = H - only - arr - (p.shield ? 150 : 0);
    if (p.shield) { shield(X + w / 2 - 110, Y + 82, 1.02, p.shield); x.fillStyle = '#fff'; F(66); x.textAlign = 'left'; x.fillText(p.top, X + w / 2 - 20, Y + 86); }
    p.lines.forEach((l, i) => { let z = n > 2 ? 100 : 116; F(z); while (x.measureText(l).width > w - 90 - (p.badge ? 200 : 0)) F(--z); x.textAlign = p.left ? 'left' : 'center'; const y = y0 + room * (i + 0.5) / n + 4; if (p.left) { const [, a, b] = l.match(/^(.*?)\s+(\d+)$/); x.fillText(a, X + 50, y); x.textAlign = 'right'; x.fillText(b, X + w - 50, y); } else x.fillText(l, X + w / 2 - (p.arrow ? 60 : 0) + (p.badge ? 76 : 0), y); });
    if (p.badge) shield(X + 96, Y + top + (H - only) * 0.5, 1.15, p.badge);
    if (p.arrow) arrow(X + w - 110, Y + top + H / 2, 2.1, true); for (let i = 0; i < (p.arrows || 0); i++) arrow(X + w * (i + 0.5) / p.arrows, Y + top + H - 58, 1.0);
    if (p.only) { x.fillStyle = '#f4c20d'; x.beginPath(); x.roundRect(X + 18, Y + top + H - 122, w - 36, 106, 14); x.fill(); x.fillStyle = '#111'; F(76, 700); x.textAlign = 'center'; x.fillText('EXIT          ONLY', X + w / 2, Y + top + H - 66); x.save(); x.translate(X + w / 2 - 4, Y + top + H - 68); x.scale(0.95, 0.95); x.fillStyle = '#111'; x.beginPath(); x.moveTo(-8, -40); x.lineTo(8, -40); x.lineTo(8, 4); x.lineTo(28, -16); x.lineTo(28, 6); x.lineTo(0, 38); x.lineTo(-28, 6); x.lineTo(-28, -16); x.lineTo(-8, 4); x.fill(); x.restore(); }
  }
  const t = finish(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
/** Grass without the pack: a small seamless picture, so the ground is never bare. */
export function turf(a, b) { const c = canvas(256, 256), x = c.getContext('2d'), r = seeded(3); x.fillStyle = a; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 5200; i++) { const p = r() * 256, q = r() * 256, l = 3 + r() * 7, k = r() * 6.3; x.strokeStyle = r() < 0.5 ? b : a; x.globalAlpha = 0.25 + r() * 0.5; for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) if (p + ox > -9 && p + ox < 265 && q + oy > -9 && q + oy < 265) { x.beginPath(); x.moveTo(p + ox, q + oy); x.lineTo(p + ox + Math.cos(k) * l, q + oy + Math.sin(k) * l); x.stroke(); } } return finish(c, false); }
export const plain = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
// Cards that stand upright and turn toward the eye. aSize: picture, width, height, and 1 for grass, which is only there close by.
const LEAF_VS = /* glsl */`
  attribute vec3 aPos; attribute vec4 aAt, aSize; varying vec2 vQ, vUv, vTan; varying vec3 vW, vR; varying float vRnd, vGrass, vKeep; uniform vec2 uFwd;
  void main() {
    vec3 c = (modelMatrix * vec4(aPos, 1.)).xyz, e = cameraPosition - c; float dist = length(e.xz); vGrass = step(.5, aSize.w) * step(aSize.w, 1.5); vRnd = aAt.w; vKeep = mix(1., smoothstep(120., 45., dist), vGrass); if (vKeep < .02 || (aSize.w > 1.5 && dist < uNear) || dot(-e.xz, uFwd) < -60.) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec2 r = normalize(vec2(e.z, -e.x)); float fl = step(.5, fract(vRnd * 7.)) * 2. - 1., sway = sin(uTimeV * 1.3 + vRnd * 40.) * .012 * aSize.z * position.y * position.y; vec3 p = c; p.xz += r * (position.x * aSize.y + sway); p.y += position.y * aSize.z * mix(1., vKeep, vGrass);
    vQ = vec2(position.x * 2., position.y); vUv = (vec2(mod(aSize.x, 4.), floor(aSize.x / 4.)) + vec2(.5 + position.x * fl * .996, 1. - position.y * .996)) / uGrid; vR = vec3(aAt.x, aAt.y, aAt.z + position.y * aSize.z); vTan = normalize((modelMatrix * vec4(sin(aAtH), 0., -cos(aAtH), 0.)).xz); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`.replace('uniform vec2 uFwd;', 'uniform vec2 uFwd; uniform float uTimeV, uNear; uniform vec2 uGrid; attribute float aAtH;');
const LEAF_FS = (N) => /* glsl */`precision highp float; varying vec2 vQ, vUv, vTan; varying vec3 vW, vR; varying float vRnd, vGrass, vKeep; uniform sampler2D uTree; uniform vec2 uGrid; ${DAYLIGHT}
  void main() {
    vec4 t = texture2D(uTree, vUv, -.6); vec2 fw = fwidth(vUv) * uGrid * mix(vec2(1024.), vec2(512., 256.), vGrass); float lod = log2(max(1., max(fw.x, fw.y))), a = t.a * (1. + lod * .16), rim = exp2(lod) * 1.5 / mix(1024., 256., vGrass); a *= step(vQ.y, 1. - rim) * step(abs(vQ.x), 1. - rim * 2.); a = (a - .46) / max(fwidth(a), .02) + .5; if (a < .02) discard;
    vec3 alb = pow(t.rgb, vec3(2.2)), e = normalize(vW - cameraPosition); alb = mix(vec3(dot(alb, vec3(.3, .6, .1))) * vec3(1.04, 1., .90), alb, mix(.66, .34, uDay.y * step(.99, uWood)) + .5 * step(uWood, .98)) * .82 * uWood * mix(vec3(.84, 1., .94), vec3(1.14, 1.0, .80), vRnd); vec3 r = normalize(vec3(-e.z, 0., e.x)), n = normalize(r * vQ.x * .95 + vec3(0., (vQ.y - .42) * 1.5, 0.) - e * .55); float toward = max(0., dot(e, uSunD)), side = vR.y > ${f(N.MEDIAN)} ? 1. : 0., out1 = side > .5 ? vR.y : ${f(2 * N.MEDIAN)} - vR.y, wood = plan(vR.x).rg[int(side)];
    // sun on the crowns, less of it the deeper they stand; and against the light the leaves glow
    float deep = smoothstep(15., 36., out1) * wood, up = smoothstep(mix(.0, .55, deep), mix(.55, 1.05, deep), vQ.y), sun = (1. - uRain * .9) * up; if (vGrass > .5) sun = sunlight(vR.x, vR.y, .3, vTan, .2, 0.);
    vec3 lit = uSunC * sun * (max(0., dot(n, uSunD)) * .62 + pow(toward, 4.) * (.50 + .7 * vGrass) * mix(vec3(1.), vec3(1.15, 1.05, .45), .6)) + skyFill(n.y) * mix(.34, .95, vQ.y) * mix(1., .62, deep) + lampLight(vR, n) * .8 + vec3(1., .97, .92) * dayBeam(vW) * .6; float shade1 = mix(.55, 1., smoothstep(.0, .35, vQ.y)); vec3 col = alb * lit * shade1 * 1.5;
    gl_FragColor = vec4(dayAir(col, length(vW - cameraPosition), e), clamp(a, 0., 1.));
  }`;
// --- the city on the horizon -------------------------------------------------------------
const CITY_AZ = 0.21, CITY_W = 0.62, CITY_H = 0.088;
/** Downtown Dallas from the prairie: a small clump of towers and a ball on a stalk beside them. Red how pale the stone is, green lit windows, blue what is there at all. */
function skyline() {
  const W = 4096, H = 580, c = canvas(W, H), x = c.getContext('2d'), r = seeded(31), win = (a, b, w, h, k) => { for (let j = b + 6; j < b + h - 4; j += 8) for (let i = a + 4; i < a + w - 4; i += 8) if (r() < k) { x.fillStyle = `rgba(${90 + r() * 50 | 0},${90 + r() * 110 | 0},255,1)`; x.fillRect(i, j, 4, 3.4); } };
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H); const block = (u, w, h, t, k = 0.22) => { const a = u * W - w / 2; x.fillStyle = `rgb(${t},0,255)`; x.fillRect(a, H - h, w, h); x.fillStyle = `rgba(${t + 30},0,255,.8)`; x.fillRect(a, H - h, w * 0.3, h); win(a, H - h, w, h, k); }, shape = (t, pts) => { x.fillStyle = `rgb(${t},0,255)`; x.beginPath(); pts.forEach(([u, h]) => x.lineTo(u, H - h)); x.fill(); };
  // low town and trees to either side, thinning out
  for (let i = 0; i < 70; i++) { const u = 0.5 + (r() + r() + r() - 1.5) * 0.62, k = Math.exp(-(((u - 0.5) / 0.20) ** 2)); block(u, 34 + r() * 60, 26 + 90 * k * r() + r() * 16, 70 + r() * 40 | 0, 0.12); }
  for (const [u, w, h, t] of [[0.395, 74, 190, 84], [0.418, 62, 236, 62], [0.452, 80, 300, 90], [0.468, 58, 262, 58], [0.500, 72, 352, 76], [0.548, 84, 316, 66], [0.572, 70, 270, 94], [0.598, 88, 214, 72], [0.622, 60, 176, 88]]) block(u, w, h, t);
  // a few that stand out: the tallest slab with a stepped head, a glass prism cut to a point, a round-topped one, a pair of masts
  block(0.524, 66, 470, 58, 0.26); block(0.524, 46, 492, 58, 0.1); const p = 0.482 * W; shape(98, [[p - 40, 0], [p - 40, 300], [p - 6, 418], [p + 40, 330], [p + 40, 0]]); x.fillStyle = 'rgba(140,0,255,.8)'; x.beginPath(); x.moveTo(p - 40, H); x.lineTo(p - 40, H - 300); x.lineTo(p - 6, H - 418); x.lineTo(p - 6, H); x.fill();
  const q = 0.437 * W; block(0.437, 78, 330, 82); x.fillStyle = 'rgb(82,0,255)'; x.beginPath(); x.arc(q, H - 330, 39, Math.PI, 0); x.fill(); x.fillStyle = 'rgb(60,0,255)'; for (const g of [-14, 14]) x.fillRect(0.562 * W + g, H - 372, 4, 60); block(0.562, 60, 318, 74);
  // the ball: three thin shafts and a globe of lights
  const b = 0.352 * W, y = H - 298; x.fillStyle = 'rgb(66,0,255)'; for (const g of [-13, -3, 8]) x.fillRect(b + g, y, 6, 298); x.beginPath(); x.arc(b, y - 8, 41, 0, 6.3); x.fill(); x.fillStyle = 'rgb(48,0,255)'; x.fillRect(b - 34, y - 2, 68, 10); for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { const u = (i - 4) / 4.4, v = (j - 4) / 4.4; if (u * u + v * v < 1) { x.fillStyle = 'rgb(150,255,255)'; x.beginPath(); x.arc(b + u * 39, y - 8 + v * 39, 2.6, 0, 6.3); x.fill(); } }
  const t = finish(c, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
/** Where the ball stands in the picture, for the beacon on it. */
const BALL = [0.352, (298 + 8) / 580];
const SKYLINE = `{ float cv = (h + .003) / ${f(CITY_H)}; vec4 k = texture2D(uCity, vec2(cu, clamp(cv, .001, .999))); float e = k.b * cw * step(h, ${f(CITY_H)}) * smoothstep(-.02, .0, h); vec3 stone = mix(uFillA, uFillB, .5) * (.12 + .40 * k.r) + uSunC * .020 * k.r, wn = vec3(1., .80, .52) * k.g * (uDay.w * .60 + .05 * uDay.y); c = mix(c, mix(stone, hz * vec3(.93, .96, 1.), mix(.30, .60, uDay.y)) + wn, e); src *= 1. - e;
      vec2 bp = vec2((cu - ${f(BALL[0])}) * ${f(CITY_W)}, (cv - ${f(BALL[1])}) * ${f(CITY_H)}); c += vec3(.75, .90, 1.) * exp(-dot(bp, bp) * 26000.) * (.10 + .55 * uDay.w) * (.62 + .38 * sin(uTime * 1.7)); }\n    `;
const SKY_FS = /* glsl */`precision highp float; varying vec3 v; uniform sampler2D uCity; ${DAYLIGHT}
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float ridge(vec2 a, float n, float sd) { vec2 p = a * n + sd; return noise(p) * .52 + noise(p * 2.3 + 3.) * .26 + noise(p * 5.1 + 7.) * .14 + noise(p * 12. + 1.) * .08; }
  void main() {
    vec3 n = normalize(v); float h = n.y; vec3 c = daySky(n); float src = 0.;
    // thin high cloud, combed out by the wind and lit from the side
    vec2 cp = n.xz / (max(h, 0.) + .14); float m = noise(cp * vec2(.55, 1.5) + 2.) * .5 + noise(cp * vec2(1.6, 4.6)) * .27 + noise(cp * vec2(4.1, 13.)) * .15 + noise(cp * vec2(9., 31.)) * .08, cl = smoothstep(.50, .82, m) * smoothstep(.03, .16, h) * (.55 + .45 * smoothstep(.9, .3, h)), near1 = pow(max(0., dot(n, uSunD)), 4.); c = mix(c, mix(uHorD * 1.05 + .02 * uDay.x, uMidD, .25) * (.72 + 1.1 * near1), cl * .55 * (1. - uRain) * (1. - uDay.y));
    c = deckSky(n, c);
    if (uDay.w > .5) { vec2 q = n.xz / (h + .35) * 90., i = floor(q); float r = hash(i); c += vec3(.7, .8, 1.) * step(.985, r) * smoothstep(.16, .0, length(fract(q) - .5)) * smoothstep(.12, .5, h) * .10 * (uDay.w - .5); }
    float az1 = atan(n.x, -n.z), cu = (az1 - ${f(CITY_AZ)}) / ${f(CITY_W)} + .5, cw = smoothstep(0., .08, cu) * smoothstep(1., .92, cu), a = max(0., dot(n, uSunD)), disc = smoothstep(.99985, .99993, a) * (1. - uRain) * (1. - uDay.y); c += uSunC * (disc * 7. + .55 * pow(a, 900.) * (1. - uRain) * (1. - uDay.y)); src = disc;
    // lines of far trees, one behind the other, each a little further into the haze
    vec2 az = normalize(n.xz); float fw = fwidth(h) + 1e-5, sg = .5 + .5 * dot(az, normalize(uSunD.xz)); vec3 hz = daySky(vec3(n.x, .03, n.z));
    ${[[2.1, 11, 0.026, 0.88], [2.9, 23, 0.020, 0.76], [6.3, 37, 0.0145, 0.58], [11, 51, 0.0105, 0.40]].map(([q, sd, hi, k], i) => `${i === 2 ? SKYLINE : ''}{ float top = ${f(hi)} * (1. - ${i > 1 ? '.72' : '.45'} * cw) * (.28 + 1.05 * ridge(az, ${f(q)}, ${f(sd)})), e = 1. - smoothstep(top - fw, top + fw, h); vec3 hill = mix(vec3(.046, .052, .044), vec3(.090, .082, .058), noise(az * ${f(q * 9)} + h * 30.)) * (.8 + 1.2 * sg) * uDay.x * (.75 + .5 * smoothstep(.0, ${f(hi)}, h)); c = mix(c, mix(hill, hz * vec3(.80, .86, .98), ${f(k)}), e); src *= 1. - e; }`).join('\n    ')}
    gl_FragColor = vec4(c, 1. + src);
  }`;

// ---------------------------------------------------------------------------
export const CELLS = { size: CELL, cols: COLS, rows: ROWS, pines: 6, clump: 6 }, LOD = [16, 42, 115];
/** A map is a kit: its road, its plan, how its pieces are cut and what they are painted with. This one is the interstate, the Autobahn's is in bahn.js. */
export const DALLAS_KIT = { e: E, N, build: [roadChunk, landChunk, steelChunk, signChunk], paint: () => [ROAD_FS, LAND_FS, SOLID_FS, SIGN_FS], sky: () => SKY_FS, signs, city: skyline, atlas, plant, lamps: true };
export class OpenHighway {
  constructor(shared, day, kit) {
    const N = kit.N, COUNT = kit.e.len / CHUNK; this.kit = kit;
    const V = (x) => ({ value: x }), flat = plain(128, 128, 255); this.group = new THREE.Group(); this.day = day; this.u = { ...day, uWear: shared.uWear, uSide: shared.uSide, uConA: shared.uConA, uWet: shared.uWet, uSharp: shared.uSharp, uTimeV: shared.uTime, uSlabA: V(shared.uConA.value), uSlabN: V(shared.uConN.value), uWallA: V(shared.uConA.value), uGrassC: V(turf('#3a3d1c', '#6d6a35')), uGrassN: V(flat), uLeafy: V(turf('#41431f', '#7b7440')), uFloorC: V(turf('#4a3c28', '#251c12')), uTar: V(shared.uTarA.value), uTarN: V(shared.uTarN.value), uOld: V(shared.uTarA.value), uSign: V(kit.signs()), uCity: V(kit.city?.() || null), uTree: V(kit.atlas()), uFwd: V(new THREE.Vector2(0, -1)), uNear: V(0), uGrid: V(new THREE.Vector2(COLS, ROWS)) };
    this.plainSet = Object.fromEntries(Object.entries(this.u).map(([k, v]) => [k, v.value])); this.treeSheet = this.u.uTree.value;
    const mat = (fs, extra) => new THREE.ShaderMaterial({ vertexShader: SOLID_VS, fragmentShader: fs, uniforms: this.u, side: THREE.DoubleSide, ...extra }); this.mats = kit.paint().map((fs) => mat(fs));
    this.chunks = Array.from({ length: COUNT }, (_, i) => { const g = new THREE.Group(); kit.build.forEach((fn, k) => { const m = fn(i); if (m) g.add(new THREE.Mesh(m, this.mats[k])); }); g.visible = false; this.group.add(g); return g; });
    this.leaves = Array.from({ length: COUNT }, (_, i) => kit.plant(i)); const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    // two sets of cards: the trees, and the grass on the verge with its own sheet
    this.cards = ['wood', 'grass'].map((kind) => { const n = this.leaves.map((l) => l[kind].n).sort((a, b) => b - a).slice(0, 12).reduce((a, b) => a + b, 0) || 1, g = quad(), at = [['aPos', 3], ['aAt', 4], ['aSize', 4], ['aAtH', 1]].map(([k, w]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * w), w); g.setAttribute(k, a); return a; }), u = kind === 'wood' ? this.u : { ...this.u, uTree: V(this.u.uTree.value), uGrid: V(new THREE.Vector2(COLS, ROWS)) }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: LEAF_VS, fragmentShader: LEAF_FS(N), uniforms: u, side: THREE.DoubleSide, alphaToCoverage: true })); m.frustumCulled = false; m.name = kind; this.group.add(m); return { kind, g, at, m, u, room: n }; });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 64, 48), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .999999; }', fragmentShader: kit.sky() })); this.sky.renderOrder = 1;      // last of the solid things, so only the sky that shows is worked out
     this.sky.frustumCulled = false; this.group.add(this.sky);
    this.rider = new THREE.Mesh(silhouette(), castMaterial(this.u, true)); this.rider.material.uniforms = { ...this.u, uUpV: V(new THREE.Vector3(0, 1, 0)), uFoot: V(new THREE.Vector3()), uAt: V(new THREE.Vector4()) }; this.rider.frustumCulled = false; this.rider.renderOrder = 2; this.rider.matrixAutoUpdate = false; this.group.add(this.rider);
    this.key = ''; this.shown = []; this.tmp = {}; this.pines = null; this.stand = [];
  }
  /** Poly Haven surfaces from the pack, or null for the built-in ones. pack: name to texture. */
  setSurfaces(pack) {
    const M = { asphalt: 'uTar', asphalt_n: 'uTarN', old: 'uOld', concrete: 'uSlabA', concrete_n: 'uSlabN', wall: 'uWallA', grass: 'uGrassC', grass_n: 'uGrassN', leafy: 'uLeafy', floor: 'uFloorC' }, u = this.u;
    for (const [k, n] of Object.entries(M)) u[n].value = pack?.[k] || this.plainSet[n]; for (const m of this.mats) m.uniforms = u, m.uniformsNeedUpdate = true;
    const g = this.cards[1]; g.u.uTree.value = pack?.tufts || this.treeSheet; g.u.uGrid.value.set(4, pack?.tufts ? 2 : ROWS); this.tufts = !!pack?.tufts; this.key = '';
  }
  /** Pine meshes from the pack, or null for painted cards alone. */
  setPines(set) { if (this.pines) { this.group.remove(this.pines.group); this.pines.dispose(); if (!set) Pines.unpaint(this.treeSheet); } this.pines = set; this.u.uNear.value = set ? LOD[2] : 0; if (set) { this.group.add(set.group); set.paint(this.treeSheet, CELLS); } this.key = ''; }
  /** Ridden onto again: the pines are one set for both highways, so they come along. */
  arrive() { this.key = ''; if (this.pines) this.group.add(this.pines.group); }
  /** Place what is in sight round ride distance s. */
  update(s, origin, camPos, look) {
    const { N } = this.kit, COUNT = this.chunks.length, list = [], used = new Set(); for (const { p, lo, hi } of R.sights(Math.floor(s / CHUNK) * CHUNK, 200, 1800)) for (let i = Math.floor(lo / CHUNK); i < COUNT && i * CHUNK < hi; i++) if (!used.has(i)) { used.add(i); list.push({ p, i, g: this.chunks[i] }); }
    const key = list.map((o) => o.i + ':' + o.p.S0.toFixed(1)).join(); if (key !== this.key) { for (const o of this.shown) o.g.visible = false; for (const o of list) o.g.visible = true; this.shown = list; this.key = key; this.fill(s); }
    for (const o of list) { const p = R.placed(o.p, o.i * CHUNK, this.tmp); o.g.position.set(p.x - origin.x, p.y - origin.y, p.z - origin.z); o.g.rotation.y = -p.h; }
    for (const c of this.cards) c.m.position.set(this.base.x - origin.x, this.base.y - origin.y, this.base.z - origin.z); this.sky.position.copy(camPos); this.u.uFwd.value.set(look.x, look.z).normalize();
    // the four bridges that can shade what is in view
    const at = N.wrap(s), D = this.day.uDeck.value; let n = 0; for (const k of this.sorted ||= N.DECKS.map((q) => ({ ...q }))) k.x = N.wrap(k.s - at + 70); this.sorted.sort((a, b) => a.x - b.x); for (const k of this.sorted.slice(0, 4)) D[n++].set(k.s, k.half, N.UNDER + 0.4, N.OVER + 0.5);
    if (this.pines) { this.pines.group.position.copy(this.cards[0].m.position); this.pines.update(this.stand, camPos.x - this.pines.group.position.x, camPos.z - this.pines.group.position.z, look, LOD); }
  }
  fill(s) {
    const B = this.base = R.pose(s), P = {}; this.stand.length = 0;
    for (const c of this.cards) {
      const [pos, at, size, head] = c.at; let n = 0;
      for (const { p, i } of this.shown) { const l = this.leaves[i][c.kind], q = R.placed(p, i * CHUNK, P), co = Math.cos(q.h), z = Math.sin(q.h), k = Math.min(l.n, c.room - n); for (let j = 0; j < k; j++) { const x = l.pos[j * 3], w = l.pos[j * 3 + 2], o = (n + j) * 3; pos.array[o] = q.x - B.x + x * co - w * z; pos.array[o + 1] = q.y - B.y + l.pos[j * 3 + 1]; pos.array[o + 2] = q.z - B.z + x * z + w * co; head.array[n + j] = q.h + l.head[j]; if (l.size[j * 4 + 3] > 1.5) this.stand.push([pos.array[o], pos.array[o + 1], pos.array[o + 2], l.size[j * 4 + 2], l.size[j * 4], l.at[j * 4], l.at[j * 4 + 1], l.at[j * 4 + 2], l.at[j * 4 + 3], head.array[n + j]]); } at.array.set(l.at.subarray(0, k * 4), n * 4); size.array.set(l.size.subarray(0, k * 4), n * 4); n += k; }
      if (c.kind === 'grass' && !this.tufts) for (let j = 0; j < n; j++) size.array[j * 4] = 7; c.g.instanceCount = n; for (const a of c.at) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
  }
  /** The bike's own shadow. m: the bike's frame in the world, up: the road's upward direction there, foot: a point on it. */
  shadow(m, up, foot, on, s, d, h) { this.rider.visible = on; if (!on) return; this.rider.matrix.copy(m); this.rider.matrixWorldNeedsUpdate = true; this.rider.material.uniforms.uUpV.value.copy(up); this.rider.material.uniforms.uFoot.value.copy(foot); this.rider.material.uniforms.uAt.value.set(s, d, Math.sin(h), -Math.cos(h)); }
}

/** Everything that grows in one chunk. aSize: picture, width, height, and what it is: 0 a tree, 1 grass, 2 a pine that turns into a mesh up close. */
function plant(ci) {
  const at = frame(ci), r = seeded(1000 + ci * 17), sets = { wood: { pos: [], A: [], S: [], H: [] }, grass: { pos: [], A: [], S: [], H: [] } }, add = (s, d, cell, w, h, what = 0) => { const t = what === 1 ? sets.grass : sets.wood, y = land(s, d) - (what === 1 ? 0.03 : 0.25), q = at(s, d, y); t.pos.push(q[0], q[1], q[2]); t.A.push(s, d, y, r()); t.S.push(cell, w, h, what); t.H.push(q[3]); };
  const under1 = (s, d) => N.DECKS.some((k) => Math.abs(k.s - s) < k.half + 30 && d < 40) || N.FLYS.some((o) => Math.abs(N.fly(o, side1 ? N.EDGE + d : N.FAR - d)[0] - s) < 13); let side1 = 0; const s0 = ci * CHUNK; for (const side of [0, 1]) { side1 = side;
    const D = (e) => (side ? N.EDGE + e : N.FAR - e);
    // open prairie, with trees in loose lines and clumps along the fence, most of them bare
    for (const [e0, e1, step, gate] of [[14, 21, 6.2, 0.42], [24, 38, 6.0, 0.30], [42, 64, 6.5, 0.22]]) for (let s = s0; s < s0 + CHUNK; s += step) { const t = s + (r() - 0.5) * step * 1.3, w = grove(t, side ? 1 : -1), keep = r(), e = e0 + r() * (e1 - e0), what = r(), k = Math.floor(r() * 6), big = r(); if (under1(t, e) || (w < gate ? keep > 0.015 : keep > 0.10 + w * 0.75)) continue; if (what < 0.16) { const h = (k === 3 ? 15 + big * 5 : 9 + big * 6); add(t, D(e), k, h, h, 2); } else if (what < 0.62) { const h = 8 + big * 6; add(t, D(e), 11, h * (0.95 + 0.3 * r()), h); } else { const h = 7 + big * 5.5; add(t, D(e), 8 + k % 3, h * 1.12, h); } }
    for (let i = 0; i < 46; i++) { const e = 70 + Math.pow(r(), 0.9) * 240, t = s0 + r() * CHUNK, w = grove(t + 90, side ? 1 : -1), h = 8 + r() * 6; if (under1(t, e) || r() > 0.05 + w * 0.6 + smooth(e, 150, 290) * 0.75) continue; add(t, D(e), r() < 0.35 ? 7 : 6, h * 1.7, h); }
    for (let s = s0; s < s0 + CHUNK; s += side ? 0.55 : 1.5) { const e = 0.45 + Math.pow(r(), 1.5) * 4.2, h = 0.26 + r() * 0.40 + (e > 1.6 ? 0.18 : 0), q = r(); if (N.DECKS.some((k) => Math.abs(k.s - s) < k.half + 4)) continue; add(s + r() * 0.6, D(e), Math.floor(r() * 4) + (q < 0.42 ? 4 : 0), h * 2.1, h, 1); }
  }
  return Object.fromEntries(Object.entries(sets).map(([k, t]) => [k, { n: t.A.length / 4, pos: Float32Array.from(t.pos), at: Float32Array.from(t.A), size: Float32Array.from(t.S), head: Float32Array.from(t.H) }]));
}
/** Bike and rider as a handful of simple solids, only ever seen as a shadow. */
function silhouette() {
  const parts = [], put = (g, x, y, z, rx = 0) => { g.rotateX(rx); g.translate(x, y, z); parts.push(g.toNonIndexed()); }, wheel = () => { const g = new THREE.TorusGeometry(0.27, 0.06, 8, 24); g.rotateY(Math.PI / 2); return g; };
  put(wheel(), 0, 0.33, -0.72); put(wheel(), 0, 0.33, 0.72); put(new THREE.BoxGeometry(0.34, 0.42, 0.9), 0, 0.62, -0.05); put(new THREE.BoxGeometry(0.36, 0.42, 0.5), 0, 0.82, -0.52, -0.3); put(new THREE.BoxGeometry(0.30, 0.18, 0.72), 0, 0.96, 0.05); put(new THREE.BoxGeometry(0.2, 0.14, 0.5), 0, 0.98, 0.62, 0.3); put(new THREE.BoxGeometry(0.66, 0.05, 0.05), 0, 0.95, -0.42);
  put(new THREE.CapsuleGeometry(0.17, 0.42, 4, 10), 0, 1.16, 0.12, -0.75); put(new THREE.SphereGeometry(0.145, 14, 10), 0, 1.38, -0.17); for (const s of [-1, 1]) { put(new THREE.BoxGeometry(0.1, 0.1, 0.48), s * 0.27, 1.08, -0.2, -0.45); put(new THREE.BoxGeometry(0.14, 0.42, 0.16), s * 0.2, 0.72, 0.2, 0.5); }
  const n = parts.reduce((a, g) => a + g.attributes.position.count, 0), p = new Float32Array(n * 3); let o = 0; for (const g of parts) { p.set(g.attributes.position.array, o); o += g.attributes.position.array.length; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return g;
}
