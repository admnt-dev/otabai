// ---------------------------------------------------------------------------
// Light on the two highways: a storm sky over the Autobahn; over the interstate a dark overcast, a low golden sun ahead and to the
// right, or the blue hour under high masts, and what trees and bridges leave of it. Shared by everything drawn on that map, and by the little lamp that throws the same leaf shadows
// over the bike.
//
// Shadows are worked out, not drawn: from a point on the road a ray runs toward
// the sun and is checked against three rows of trees. Each row is a picture of
// crowns against the sky, blurred by how far away it stands, as real sun does.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as R from './road.js';
import * as N from './interstate.js';
import { canvas, finish, seeded } from './textures.js';

const DEG = Math.PI / 180;
/**
 * The three kinds of light. az: right of the way the road starts out; el: up; fillA, fillB: light from below and from above; k: how bright
 * plain things without a colour of their own are; cloud 0..1; side: how much brighter the sky is toward the sun; lamp: street lamps and headlights.
 */
export const LIGHTS = {
  golden: { az: 47, el: 15, col: [7.4, 4.75, 2.35], zen: [0.050, 0.125, 0.335], mid: [0.30, 0.40, 0.58], hor: [1.02, 0.66, 0.40], fillA: [0.20, 0.17, 0.12], fillB: [0.27, 0.36, 0.55], fog: 0.00098, k: 1, cloud: 0, side: 0.38, lamp: 0, expo: 1.28 },
  overcast: { az: 47, el: 40, col: [0.20, 0.20, 0.195], zen: [0.105, 0.120, 0.145], mid: [0.150, 0.168, 0.192], hor: [0.235, 0.250, 0.268], fillA: [0.070, 0.069, 0.066], fillB: [0.300, 0.315, 0.330], fog: 0.00135, k: 0.29, cloud: 1, side: 0.10, lamp: 0.22, expo: 1.55 },
  storm: { az: 20, el: 24, col: [0.0, 0.0, 0.0], zen: [0.158, 0.176, 0.214], mid: [0.186, 0.202, 0.236], hor: [0.232, 0.236, 0.250], fillA: [0.092, 0.090, 0.090], fillB: [0.445, 0.455, 0.485], fog: 0.00118, k: 0.30, cloud: 1, side: 0.12, lamp: 0.42, expo: 1.30 },
  blue: { az: 47, el: 5, col: [0.0, 0.0, 0.0], zen: [0.010, 0.026, 0.092], mid: [0.036, 0.074, 0.19], hor: [0.34, 0.205, 0.175], fillA: [0.016, 0.018, 0.026], fillB: [0.040, 0.066, 0.140], fog: 0.00105, k: 0.13, cloud: 0.25, side: 0.72, lamp: 1, expo: 3.3 },
};
/** The light right now, somewhere between two of them while it changes. */
export const NOW = JSON.parse(JSON.stringify(LIGHTS.overcast)); NOW.name = 'overcast'; NOW.t = 1; NOW.turn = 0;
export const SUN = NOW, SUN_DIR = new THREE.Vector3();
const aim = () => { const a = NOW.az * DEG, e = NOW.el * DEG; SUN_DIR.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }; aim();
let was = null;
/** Move toward the light called name, over two and a half seconds. NOW.turn counts the times anything reflected needs painting again. */
export function dayStep(name, dt, u, at = false) {
  if (name !== NOW.name) { was = JSON.parse(JSON.stringify(NOW)); NOW.name = name; NOW.t = at ? 1 : 0; if (at) NOW.turn++; } else if (NOW.t >= 1) return; const t0 = NOW.t; NOW.t = Math.min(1, NOW.t + (at ? 1 : dt / 2.5)); for (const x of [0.35, 0.7, 1]) if (t0 < x && NOW.t >= x) NOW.turn++;
  const k = smooth(NOW.t, 0, 1), to = LIGHTS[name], from = was || to, mix = (a, b) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k); for (const q of Object.keys(to)) NOW[q] = mix(from[q], to[q]); aim(); fill(u);
}
function fill(u) { u.uSunC.value.fromArray(NOW.col); u.uZenD.value.fromArray(NOW.zen); u.uMidD.value.fromArray(NOW.mid); u.uHorD.value.fromArray(NOW.hor); u.uFillA.value.fromArray(NOW.fillA); u.uFillB.value.fromArray(NOW.fillB); u.uFogD.value = NOW.fog; u.uDay.value.set(NOW.k, NOW.cloud, NOW.side, NOW.lamp); }
const f = (x) => Number(x).toFixed(5);

// --- where the woods are ------------------------------------------------------------
export const GROVE_STEP = 10, GROVES = R.OPEN.len / GROVE_STEP;
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How thick the woods stand beside the road, 0 meadow to 1 forest, for the left and the right. It joins up at the ends. */
const woods = [0, 1].map((side) => { const r = seeded(side ? 77 : 41), k = Array.from({ length: 14 }, (_, i) => [i + 3, r() * 6.283, 0.35 + 0.65 * r()]); return Float32Array.from({ length: GROVES }, (_, i) => { const a = i / GROVES * 6.28318; let v = 0; for (const [n, p, g] of k) v += Math.sin(a * n * 2 + p) * g; return smooth(v, -1.0, 2.4) * 0.8; }); });
export const grove = (s, side) => { const x = ((s % R.OPEN.len) + R.OPEN.len) % R.OPEN.len / GROVE_STEP, i = Math.floor(x), t = x - i, w = woods[side > 0 ? 1 : 0]; return w[i] + (w[(i + 1) % GROVES] - w[i]) * t; };
/** The plan of the road as a picture, 10 m to a pixel: trees on the left, trees on the right. */
export function groveMap(woods1 = woods) {
  const woods = woods1, GROVES = woods[0].length, d = new Uint8Array(GROVES * 4); for (let i = 0; i < GROVES; i++) { d[i * 4] = woods[0][i] * 255; d[i * 4 + 1] = woods[1][i] * 255; }
  const t = new THREE.DataTexture(d, GROVES, 1); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }

/** Crowns against the sky, 96 m by 24 m, seamless. White is leaf. Holes in the crowns are what becomes the dapple. */
export function canopyMap() {
  const W = 2048, H = 512, c = canvas(W, H), x = c.getContext('2d'), r = seeded(5), M = W / 96; x.fillStyle = '#000'; x.fillRect(0, 0, W, H); const at = (px, fn) => { for (const o of [-W, 0, W]) { x.save(); x.translate(px + o, H); fn(); x.restore(); } };
  for (let i = 0; i < 15; i++) {
    const px = (i + 0.1 + r() * 0.8) / 15 * W, pine = r() < 0.55, h = (pine ? 11 + r() * 9 : 9 + r() * 7) * M, w = (pine ? 2.0 + r() * 1.1 : 3 + r() * 1.8) * M, dots = []; for (let k = 0; k < (pine ? 300 : 420); k++) { if (pine) { const t = Math.pow(r(), 0.7), y = h * (0.10 + 0.90 * (1 - t)), ww = w * t * (0.55 + 0.45 * Math.abs(Math.sin(t * 34))); dots.push([(r() * 2 - 1) * ww, -y, 3 + r() * 11, 2 + r() * 4, (r() - 0.5) * 0.9]); } else { const a = r() * 6.283, q = Math.sqrt(r()), y = h * (0.64 + 0.36 * Math.sin(a) * q); dots.push([Math.cos(a) * q * w * (0.8 + 0.2 * Math.sin(a * 5)), -y, 5 + r() * 12, 4 + r() * 8, r() * 3]); } }
    at(px, () => { x.fillStyle = '#fff'; x.fillRect(-M * 0.13, -h * 0.8, M * 0.26, h * 0.8); for (const [a, b, u, v, t] of dots) { x.beginPath(); x.ellipse(a, b, u, v, t, 0, 6.3); x.fill(); } });
  }
  // undergrowth
  for (let k = 0; k < 900; k++) { const px = r() * W, y = -r() * r() * 2.6 * M, u = 4 + r() * 14; at(px, () => { x.beginPath(); x.ellipse(0, y, u, u * 0.6, 0, 0, 6.3); x.fill(); }); }
  const t = finish(c); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** The rows the shader looks through: metres from the middle of the road, how tall against the picture, where along it they start. */
const ROWS = [[27, 0.86, 0], [38, 1.13, 0.37]];
export const DAYLIGHT = /* glsl */`
  uniform vec3 uSunD, uSunC, uZenD, uMidD, uHorD, uFillA, uFillB, uHeadP; uniform vec4 uDay, uDeck[4]; uniform mat4 uHead; uniform sampler2D uCanopy, uGrove; uniform float uTime, uSmear, uShadow, uRain, uFogD, uHeadPow, uLen, uMast, uWood;      // uDay: plain brightness, cloud, brighter toward the sun, lamps
  vec4 plan(float s) { return texture2D(uGrove, vec2(s / uLen, .5)); }
  vec3 daySky(vec3 n) {
    float h = max(n.y, 0.), a = max(0., dot(n, uSunD)), az = max(0., dot(normalize(n.xz + 1e-5), normalize(uSunD.xz)));
    vec3 c = mix(uHorD * (1. - uDay.z * (1. - az)), uMidD, smoothstep(-.02, .20, h)); c = mix(c, uZenD, smoothstep(.10, .66, h));
    c += uSunC * (.055 * pow(az, 5.) * exp(-h * 6.) + .075 * pow(a, 14.) + .28 * pow(a, 130.)); return mix(c, vec3(.42, .43, .45) * (.8 + .5 * az) * uDay.x, uRain * .75);
  }
  // haze: thin close by, golden toward the sun, bluer away from it
  vec3 dayAir(vec3 col, float dist, vec3 dir) { float g = 1. - exp(-pow(dist * uFogD * (1. + .6 * uRain), 2.)), m = 1. - exp(-dist * .00055); vec3 far = daySky(vec3(dir.x, max(0., dir.y) * .6 + .015, dir.z)); return mix(mix(col, far * .92, m * .55), far * .95, g); }
  // What reaches (s, d, y) of the sun, 0 to 1. t: the way the road runs there. px: metres of road one pixel covers. bend: curvature of the road.
  float sunlight(float s, float d, float y, vec2 t, float px, float bend) {
    if (uSunC.r < .02) return 1.; vec2 sun = normalize(uSunD.xz); float along = dot(t, sun), out1 = dot(vec2(-t.y, t.x), sun), sg = out1 < 0. ? -1. : 1., up = uSunD.y / length(uSunD.xz); out1 = max(abs(out1), .10); float o = 1.;
    ${ROWS.map(([D, k, at], i) => `{ float q = ((sg > 0. ? ${f(D)} : ${f(D + 19.5)}) - d * sg) / out1; if (q > 0.) { float S = s + q * along, Y = (y + q * up + .3) / ${f(24 * k)}, soft = q * .0125 + px, g = plan(S).rg[sg > 0. ? 1 : 0]; vec2 uv = vec2(S / ${f(96 * k)} + ${f(at)}, clamp(Y, .002, .998));
      float c = textureGrad(uCanopy, uv, vec2((soft + uSmear * .3) / ${f(96 * k)}, 0.), vec2(0., soft / 24.)).r, patchy = texture2D(uCanopy, vec2(S / 731. + ${f(at)}, .34), 3.).r; o *= 1. - smoothstep(.12, .75, c) * ${i > 1 ? '.6' : '1.'} * smoothstep(.28, .62, g * .74 + (patchy - .5) * .8) * step(Y, 1.); } }`).join('\n    ')}
    // bridges overhead
    for (int i = 0; i < 4; i++) { vec4 k = uDeck[i]; if (k.y <= 0. || y > k.w) continue; float q0 = max(k.z - y, 0.) / up, q1 = (k.w - y) / up, S0 = s + q0 * along, S1 = s + q1 * along, soft = q0 * .012 + px + uSmear * .5 + .1; o *= 1. - smoothstep(-soft, soft, k.y - abs(clamp(k.x, min(S0, S1), max(S0, S1)) - k.x)); }
    return mix(1., o, uShadow * (1. - uRain * .9)) * (1. - .85 * uRain);
  }
  // The cloud deck: long banks of grey with lit gaps between them, thicker and darker overhead, smooth toward the horizon.
  float chash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float cnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(chash(i), chash(i+vec2(1,0)), f.x), mix(chash(i+vec2(0,1)), chash(i+vec2(1,1)), f.x), f.y); }
  vec3 deckSky(vec3 n, vec3 c) {
    if (uDay.y < .01) return c; float h = max(n.y, 0.); vec2 p = n.xz / (h + .11) * 1.15 + vec2(3.1, 7.7) + uTime * .004; vec2 q = p + .55 * vec2(cnoise(p * .7), cnoise(p * .7 + 5.2));
    float a = cnoise(q * .8) * .50 + cnoise(q * 1.9 + 3.) * .26 + cnoise(q * 4.3 + 1.) * .14 + cnoise(q * 9.7) * .07 + cnoise(q * 21.) * .03, b = cnoise(q * .8 + vec2(.10, .16)) * .50 + cnoise(q * 1.9 + 3. + vec2(.14, .2)) * .26 + cnoise(q * 4.3 + 1. + vec2(.16, .2)) * .14;
    float body = smoothstep(.30, .70, a), edge1 = clamp((a - b - .05) * 3.2 + .5, 0., 1.); return mix(c, c * mix(1.34, .56, body) * mix(.84, 1.16, edge1), uDay.y * smoothstep(.0, .16, h));
  }
  vec3 skyFill(float up) { return mix(uFillA, uFillB, up * .5 + .5) * mix(1., .8, uRain); }
  /** How much roof there is over s, 0 to 1. */
  float under(float s) { float o = 0.; for (int i = 0; i < 4; i++) o = max(o, step(.1, uDeck[i].y) * (1. - smoothstep(uDeck[i].y - 2., uDeck[i].y + 4.5 + uSmear * .5, abs(s - uDeck[i].x)))); return o; }
  // High masts in the grass, left and right by turns, each a wide soft pool. n in road space.
  vec3 lampLight(vec3 r, vec3 n) {
    if (uDay.w * uMast < .02) return vec3(0.); float k0 = floor(r.x / ${f(N.MAST.step)}), e = 0.;
    for (int i = -1; i <= 1; i++) for (int j = 0; j < 2; j++) { vec3 l = vec3((k0 + float(i) + (j == 0 ? .5 : (fract(r.x / ${f(N.MAST.step)}) > .5 ? 1. : 0.))) * ${f(N.MAST.step)} - r.x, (j == 0 ? ${f(N.EDGE + N.MAST.out)} : ${f(N.FAR - N.MAST.out)}) - r.y, ${f(N.MAST.h)} - r.z); float q = dot(l, l); l /= sqrt(q); e += max(0., dot(n, l) * .85 + .15) * pow(max(l.z, 0.), .4) / (q + 420.); }
    return vec3(1., .80, .56) * e * 560. * uDay.w;
  }
  float dayBeam(vec3 w) {
    vec3 q = (uHead * vec4(w, 1.)).xyz; if (q.z > -.3) return 0.; float a = q.x / -q.z, b = q.y / -q.z, r = length(q), cut = smoothstep(.045, -.03, b - abs(a) * .03), wide = exp(-a * a * 3.2) * smoothstep(-.6, -.05, b) * .34, hot = exp(-a * a * 13. - pow((b + .03) * 11., 2.)) * .95;
    return ((wide + hot) * cut + exp(-(a * a + b * b) * 60.) * .07) * uHeadPow * (uDay.w + .12) * 110. / (r * 5. + 16.) * (.05 + .95 * smoothstep(1., 9., r));
  }`;
/** The uniforms DAYLIGHT needs. The clock, smear and rain are shared with the city, so one switch moves both. */
export function dayUniforms(shared) { const v = () => ({ value: new THREE.Vector3() }), u = { uSunD: { value: SUN_DIR }, uSunC: v(), uZenD: v(), uMidD: v(), uHorD: v(), uFillA: v(), uFillB: v(), uDay: { value: new THREE.Vector4() }, uDeck: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uHead: shared.uHead, uHeadP: shared.uHeadP, uHeadPow: shared.uHeadPow, uCanopy: { value: canopyMap() }, uGrove: { value: null }, uLen: { value: R.OPEN.len }, uMast: { value: 1 }, uWood: { value: 1 }, uFogD: { value: 0 }, uTime: shared.uTime, uSmear: shared.uSmear, uShadow: shared.uShadow, uRain: shared.uRain }; fill(u); return u; }

/** What the light has to know about the map: where its woods are, how long it is, whether it has lamps, how dark its trees stand. */
export function siteLight(u, kit) { u.uGrove.value = kit.grove ||= groveMap(kit.woods); u.uLen.value = kit.e.len; u.uMast.value = kit.lamps ? 1 : 0; u.uWood.value = kit.wood ?? 1; }

// --- bodies laid flat on the road, away from the sun ---
// It takes away the sun and leaves the sky, once per pixel (the stencil sees to that), and only where the sun was getting through in the first place.
const CAST_VS = (one) => /* glsl */`uniform vec3 uSunD; varying vec3 vW, vR; varying vec2 vTan; ${one ? 'uniform vec3 uUpV, uFoot; uniform vec4 uAt;' : 'attribute vec4 aRoad;'}
  void main() { ${one ? 'mat4 M = modelMatrix; vec3 up = uUpV, o = uFoot; vec2 at = uAt.xy; vTan = uAt.zw;' : 'mat4 M = modelMatrix * instanceMatrix; vec3 up = normalize(M[1].xyz), o = M[3].xyz; vec2 at = aRoad.xy; vTan = -normalize(M[2].xz);'}
    vec3 w = (M * vec4(position, 1.)).xyz; float h = max(0., dot(w - o, up)), k = dot(uSunD, up); w -= uSunD * (h / max(k, .06)); w += up * .015; vec3 e = w - o; vR = vec3(at + vec2(dot(e.xz, vTan), dot(e.xz, vec2(-vTan.y, vTan.x))), h); vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); gl_Position.z -= .0005 * gl_Position.w + .0002; }`;
/** one: a single body with its frame in uniforms (uUpV, uFoot, uAt) instead of instances. */
export const castMaterial = (u, one = false) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: CAST_VS(one), fragmentShader: `precision highp float; varying vec3 vW, vR; varying vec2 vTan; ${DAYLIGHT}
  void main() { float dist = length(cameraPosition - vW), sun = sunlight(vR.x, vR.y, 0., vTan, fwidth(vR.x) + fwidth(vR.y), 0.) * (1. - uRain) * smoothstep(6., 3.2, vR.z * .8), g = exp(-pow(dist * uFogD, 2.)) * exp(-dist * .0009); vec3 sky = skyFill(1.), k = sky / (sky + uSunC * sun * uSunD.y * 1.15); gl_FragColor = vec4(mix(vec3(1.), k, g), 1.); }`, side: THREE.DoubleSide, depthWrite: false, transparent: true, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.IncrementStencilOp, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });

// --- leaf shadows for the bike -------------------------------------------------------
/** A small picture, drawn every frame, of the sunlight passing the bike. The bike's lamp throws it like a slide. */
export class LeafShade {
  constructor(renderer, day) {
    this.r = renderer; this.rt = new THREE.WebGLRenderTarget(96, 96, { depthBuffer: false, generateMipmaps: false }); const f3 = () => ({ value: new THREE.Vector3() });
    this.u = { ...day, at: { value: new THREE.Vector2() }, rt: f3(), up: f3(), tan: { value: new THREE.Vector2(1, 0) } }; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; varying vec2 q; uniform vec2 at, tan; uniform vec3 rt, up; ${DAYLIGHT}
      void main() { vec3 p = (rt * q.x + up * q.y) * 1.9 + vec3(0., .75, 0.); gl_FragColor = vec4(vec3(sunlight(at.x + dot(p.xz, tan), at.y + dot(p.xz, vec2(-tan.y, tan.x)), p.y, tan, .04, 0.)), 1.); }` }))); this.scene.children[0].frustumCulled = false;
  }
  draw(s, d, h) { const f = SUN_DIR.clone().negate(); this.u.rt.value.crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(); this.u.up.value.crossVectors(this.u.rt.value, f); this.u.at.value.set(s, d); this.u.tan.value.set(Math.sin(h), -Math.cos(h)); const was = this.r.getRenderTarget(); this.r.setRenderTarget(this.rt); this.r.render(this.scene, this.cam); this.r.setRenderTarget(was); }
}
