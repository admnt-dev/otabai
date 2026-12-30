// ---------------------------------------------------------------------------
// An elevated Tokyo expressway at night: four district roads and their forks, and
// three streets below them, joined by ramps.
// Every road is cut into chunks of 200 m. Swept shapes (deck, walls, rails) are
// one mesh per chunk; everything that repeats (lamps, posts, studs, towers) is
// instanced. Light is worked out in road coordinates: a shader knows how far it
// is from each lamp from (s, d, height) alone, so no light objects are needed.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as R from './road.js';
import * as P from './scenery.js';
import * as X from './textures.js';
import * as S from './signs.js';
import { adverts } from './adverts.js';
import { chunkStatic, chunkRoad, bandsFor, MAX_BANDS, MAX_MARKS, MAX_CROSS } from './build.js';
import { buildTowers, buildFronts } from './city.js';
import { CONCRETE, PANEL, METAL, SIGN, REFLECT, LAMP, BEACON, TUBE, TILE, PAINT, LED, STAIN, FLOOD, PAVE, TAR, LEAF, WHITE, BARK, CHUNK, STEEL, DARK, grey } from './kinds.js';
import { dayUniforms, dayStep, siteLight } from './day.js';
import { BAHN_KIT } from './bahn.js';
import { OpenHighway, DALLAS_KIT } from './open.js';
import { TUNING as T, speedSense, smearGate } from './tuning.js';

const SLOTS = 30;
export const FOG = 0.00115;
const f = (x) => Number(x).toFixed(4);

/** Sky colours, linear light. */
export const SKIES = {
  night: { zen: [0.0007, 0.0010, 0.0034], mid: [0.0036, 0.0050, 0.0118], hor: [0.043, 0.0265, 0.031], sun: [0, 0, 0], win: 1 },
  dusk: { zen: [0.010, 0.017, 0.046], mid: [0.062, 0.050, 0.082], hor: [0.34, 0.135, 0.065], sun: [0.62, 0.23, 0.06], win: 0.8 },
};

// --- shared shader code --------------------------------------------------------
export const SKY = /* glsl */`
  uniform vec3 uZen, uMid, uHor, uSun; uniform float uTime;
  vec3 skyCol(vec3 n) {
    float h = max(n.y, 0.); vec2 a = normalize(n.xz + 1e-5);
    float glow = .55 + .45 * (.5 + .5 * a.y * -.8 + .3 * sin(a.x * 3. + 1.)) + .5 * pow(max(0., dot(a, vec2(.6, -.8))), 5.);
    vec3 c = mix(uHor * glow, uMid, smoothstep(0., .22, h)); c = mix(c, uZen, smoothstep(.08, .7, h));
    c += uHor * vec3(.30, .27, .30) * exp(-h * 20.);                                                   // city glow lying on the horizon
    return c + uSun * pow(max(0., dot(n, normalize(vec3(.35, .02, -.93)))), 9.) * exp(-h * 7.);
  }
  // Air between the eye and a thing, in three depths: close by it is left alone, further off it loses contrast and takes on the blue of the night, and far away it melts into the glow.
  vec3 air(vec3 col, float dist, vec3 dir, float fog, float open) {
    float mid = smoothstep(30., 280., dist) * open; col = col * mix(vec3(1.), vec3(.80, .88, .98), mid) + (uMid * vec3(.24, .34, .46) + uZen * .25) * mid;
    return mix(col, skyCol(dir), fog);
  }`;
export const LIGHT = /* glsl */`
  uniform sampler2D uLamps; uniform float uSmear, uShadow, uFog, uWet, uRain, uPud, uHeadPow, uBase; uniform mat4 uHead; uniform vec3 uHeadP; uniform vec4 uBand[${MAX_BANDS}];
  vec4 cell(float k) { return texelFetch(uLamps, ivec2(int(k), 0), 0); }
  vec4 heads(float k) { return texelFetch(uLamps, ivec2(int(k), 1), 0); }                    // where the pair of lamps of a cell hangs, and how bright each is
  vec3 glowAt(float s) { float x = s / ${f(P.CELL)} - .5, k = floor(x); return mix(texelFetch(uLamps, ivec2(int(k), 2), 0).rgb, texelFetch(uLamps, ivec2(int(k) + 1, 2), 0).rgb, x - k); }
  // Beam in the headlight's own space: a flat-topped wide spread with a hard hot spot below the cut-off.
  float beam(vec3 w) {
    vec3 q = (uHead * vec4(w, 1.)).xyz; if (q.z > -.3) return 0.;
    float a = q.x / -q.z, b = q.y / -q.z, r = length(q);
    float cut = smoothstep(.045, -.03, b - abs(a) * .03);
    float wide = exp(-a * a * 3.2) * smoothstep(-.6, -.05, b) * .34, hot = exp(-a * a * 13. - pow((b + .03) * 11., 2.)) * .95;
    return ((wide + hot) * cut + exp(-(a * a + b * b) * 60.) * .07) * uHeadPow * 95. / (r * 5. + 16.) * (.05 + .95 * smoothstep(1., 9., r));   // a wreck lying against a wall must not white out the view
  }
  float band(float s, float d, float w) { float o = 0.; for (int i = 0; i < ${MAX_BANDS}; i++) { vec4 b = uBand[i]; float x = abs(s - b.x), hw = b.y; o = max(o, (1. - smoothstep(hw - 1. - w * .5, hw + 1.5 + w * .5, x)) * b.z); } return o; }
  // Tube rows under a roof, as two endless lines that ripple every 10 m. Under the upper deck (kind 2): separate pools every 20 m.
  // In the tunnel proper (kind 1) every fixture is its own 2.8 m of light, so each throws a pool that has faded before the next one starts.
  float tunnelLight(vec3 r, vec3 N, float w, float kind) {
    if (kind < 1.5) {
      float x = mod(r.x, 10.) - 5., o = 0.; for (int j = 0; j < 2; j++) { vec2 l = vec2(j == 0 ? ${f(P.TUN_D[0])} : ${f(P.TUN_D[1])}, ${f(P.TUN_H + 0.12)}) - r.yz; float q = dot(l, l) + .22, face = max(0., dot(N.yz, l) / sqrt(q)) * .92 + .08; for (int k = -1; k < 2; k++) { float a = max(0., abs(x - float(k) * 10.) - 1.4), t = q + a * a + w * w * .09; o += face * q / (t * t) * sqrt(q); } }
      return o * 2.15 * (1. + (.38 * max(N.z, 0.) + .46 * abs(N.y)) * cos(6.2832 * (r.x - 5.) / 10.) * exp(-w * .3)) + .035;
    } else {
    float e = 0., rip = kind > 1.5 ? 1. + .92 * cos(6.2832 * (r.x - 10.) / 20.) * exp(-w * .16) : 1. + .55 * cos(6.2832 * (r.x - 5.) / 10.) * exp(-w * .3);
    for (int j = 0; j < 2; j++) { vec2 l = vec2(j == 0 ? ${f(P.TUN_D[0])} : ${f(P.TUN_D[1])}, ${f(P.TUN_H)}) - r.yz; float q = length(l) + .25; e += max(0., dot(N.yz, l / q) * .9 + .1) / q; }
    return e * 1.75 * rip; }
  }`;
// What every solid thing in the world shares: lamps + sky + headlight + haze.
const ENV_VS = /* glsl */`
  attribute vec3 aCol; attribute vec4 aFx;
  #ifdef USE_INSTANCING
    attribute vec4 aAt; attribute vec3 aTint;
  #else
    attribute vec3 aR; attribute vec2 aT;
  #endif
  #ifdef ROAD
    attribute vec4 aE, aP, aX; varying vec4 vE, vP, vX;
  #endif
  uniform float uBase;
  varying vec3 vR, vN, vC, vW, vV; varying vec4 vF; varying float vK, vRnd; varying vec2 vTan;
  void main() {
    #ifdef ROAD
      vE = aE; vP = aP; vX = aX;
    #endif
    vC = aCol; vF = aFx; vRnd = 0.; vK = 0.; vec3 T;
    #ifdef USE_INSTANCING
      vec3 p = position; float dist = length((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz - cameraPosition);
      if (aFx.w > 0. && aFx.x < 15.5) p.xy = aFx.zw + (p.xy - aFx.zw) * clamp(dist / 85., 1., 7.);   // tiny lights never drop below a pixel
      vC *= aTint; vRnd = aAt.w;
      vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); T = normalize((modelMatrix * instanceMatrix * vec4(0., 0., -1., 0.)).xyz);
      float sg = determinant(mat3(instanceMatrix)) < 0. ? -1. : 1.; vR = vec3(aAt.x - p.z, aAt.y + p.x * sg, aAt.z + p.y); vN = vec3(-normal.z, normal.x * sg, normal.y);
    #else
      vec4 w = modelMatrix * vec4(position, 1.); T = normalize((modelMatrix * vec4(sin(aT.x), 0., -cos(aT.x), 0.)).xyz); vR = vec3(aR.x + uBase, aR.yz); vN = normal; vK = aT.y;
    #endif
    vW = w.xyz; vTan = T.xz; vec3 v = cameraPosition - w.xyz; vV = vec3(dot(v.xz, T.xz), dot(v.xz, vec2(-T.z, T.x)), v.y);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const ENV_FS = /* glsl */`
  precision highp float; precision highp int;
  varying vec3 vR, vN, vC, vW, vV; varying vec4 vF; varying float vK, vRnd; varying vec2 vTan;
  uniform sampler2D uWallA, uWallN, uConA, uConN, uSigns; uniform float uSide;
  ${SKY}${LIGHT}
  void main() {
    int kind = int(vF.x + .5); vec3 V = normalize(vV), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
    vec3 alb = vC, emit = vec3(0.); float rough = .7, metal = 0., ao = 1.; float s = vR.x, d = vR.y, h = vR.z;
    if (kind == ${PANEL} || kind == ${CONCRETE}) {
      vec2 sc = kind == ${CONCRETE} ? vec2(.25, .25) : vec2(.125, .25), uv = vF.zw * sc, gx = dFdx(uv) + vec2(uSmear * sc.x * .6, 0.), gy = dFdy(uv);
      vec3 t = kind == ${CONCRETE} ? textureGrad(uConA, uv, gx, gy).rgb : textureGrad(uWallA, uv, gx, gy).rgb;
      vec2 b = (kind == ${CONCRETE} ? textureGrad(uConN, uv, gx, gy).rg : textureGrad(uWallN, uv, gx, gy).rg) * 2. - 1.;
      vec3 al = abs(N.x) > .7 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), up = normalize(cross(al, N)); if (up.z < 0.) up = -up;
      N = normalize(N + al * b.x * .8 + up * b.y * .8);
      alb *= t.r * 2.; rough = t.g; if (abs(N.x) < .8) { float k = smoothstep(.25, 1.6, uSmear) * uSide, v = h + d * .5; alb *= max(.25, 1. + k * ((texture2D(uConA, vec2(s * .003, v * .9)).r - .49) * 3.2 + (texture2D(uConA, vec2(s * .0017 + .3, v * .31)).r - .49) * 2.2)); } metal = kind == ${PANEL} ? .6 : 0.; if (kind == ${PANEL}) rough = clamp(rough - .2, .2, .6);
      float grime = smoothstep(kind == ${CONCRETE} ? .0 : .9, kind == ${CONCRETE} ? .75 : 3.1, h + (t.b - .5) * .6); alb *= mix(vec3(.42, .39, .35), vec3(1.), grime);
      if (h > 5.5 && kind == ${CONCRETE}) { float sk = texture2D(uConA, vec2(s * .019, d * .055 + .4)).r * .6 + texture2D(uConA, vec2(s * .083, d * .21)).r * .4; alb *= mix(vec3(.34, .31, .28), vec3(1.12), smoothstep(.41, .57, sk)); }
    } else if (kind == ${TILE}) {
      // glazed white tiles, 30 by 15 cm, with dirty joints; the lowest courses catch the spray
      // Over that, everything a wall collects in forty years, laid out along the whole road so no stretch comes round twice: panels cast in
      // different batches, single tiles replaced, soot under the roof, road film at the foot, and dark water running from the joints.
      float ws = s + (d > 0. ? 611.3 : 0.), top = cell(floor(s / ${f(P.CELL)})).a > .5 ? 6.1 : 3.3; vec2 sm = vec2(uSmear, 0.), pi1 = floor(vec2(ws / 2.4, h / 1.52)), ti = floor(vec2(ws / .3, h / .15));
      float pr = fract(sin(dot(pi1, vec2(12.99, 78.23))) * 43758.5), pq = fract(pr * 91.7), tr = fract(sin(dot(ti, vec2(39.35, 11.14))) * 24634.6), fine1 = clamp(1.5 - (fwidth(ws) + uSmear) * 2.4, 0., 1.);
      float big = texture2D(uConA, vec2(ws * .0137, h * .046 + .2), 3.5).r * .6 + texture2D(uConA, vec2(ws * .0431 + .5, h * .085), 3.5).r * .4, leak = smoothstep(.45, .56, texture2D(uConA, vec2(ws * .0093 + .13, .37)).r * .65 + texture2D(uConA, vec2(ws * .033, .71)).r * .35);
      vec2 r1 = vec2(ws * .21, h * .011 + .3), r2 = vec2(ws * .67, h * .019); float run = textureGrad(uConA, r1, dFdx(r1) + sm * .21 + vec2(.012, 0.), dFdy(r1) + vec2(0., .02)).r * .6 + textureGrad(uConA, r2, dFdx(r2) + sm * .67 + vec2(.012, 0.), dFdy(r2) + vec2(0., .02)).r * .4;
      float seep = smoothstep(.50, .60, run + (h - top) * .012) * (.25 + .75 * leak), soot = smoothstep(top - 2.6, top - .2, h + (big - .5) * 2.6), film = smoothstep(2.0, .85, h + (big - .5) * 2.2);
      vec2 g = vF.zw / vec2(.3, .15), fw = fwidth(g) + vec2(uSmear / .3, 0.); g.x += .0; vec2 jt = (1. - smoothstep(vec2(.02), vec2(.05) + fw, min(fract(g), 1. - fract(g)))) * clamp(1.4 - fw * 1.6, 0., 1.); float dirt = texture2D(uConA, vF.zw * vec2(.11, .05)).r, bay = smoothstep(.06, .0, abs(fract(vF.z / 12.) - .5) * 12.);
      alb *= (1. - .62 * max(jt.x, jt.y)) * (.62 + .6 * dirt) * mix(.55, 1., smoothstep(.9, 1.7, h)) * (1. - .6 * bay); rough = .2 + .3 * dirt;
      alb *= (.86 + .26 * pr) * mix(vec3(1.), mix(vec3(1.05, 1., .90), vec3(.93, 1., 1.05), pq), .8) * (1. + (tr > .965 ? .24 : tr < .03 ? -.30 : (tr - .5) * .10) * fine1);
      alb *= mix(vec3(.50, .45, .37), vec3(1.06), smoothstep(.40, .56, big)) * mix(vec3(1.), vec3(.24, .22, .20), soot * .9) * mix(vec3(1.), vec3(.42, .37, .30), film * .8) * mix(vec3(1.), vec3(.24, .21, .17), seep * .82);
      rough = clamp(mix(rough + (pr - .5) * .22 + .25 * soot, .09, seep * .8), .08, .8);
    } else if (kind == ${STAIN}) {
      // old concrete under decades of rain and exhaust: dark runs from the top, form lines, a pale band where the tiles begin
      vec2 uv = vF.zw * vec2(.25, .25); vec3 t = texture2D(uConA, uv).rgb; vec2 b = texture2D(uConN, uv).rg * 2. - 1.; float run = texture2D(uConA, vF.zw * vec2(.21, .013) + .3).r * .6 + texture2D(uConA, vF.zw * vec2(.73, .021)).r * .4;
      N = normalize(N + vec3(b.x, 0., b.y) * .8); alb *= t.r * 2. * mix(.22, 1.15, smoothstep(.36, .62, run + (3.3 - h) * .018)); rough = .82;
    } else if (kind == ${PAINT} || kind == ${FLOOD}) {
      // cream enamel on steel, rust-streaked; vF.y > 0 adds rows of rivets
      float t = texture2D(uConA, vF.zw * vec2(.2, .09)).r; alb *= .72 + .52 * t; rough = .42; if (kind == ${PAINT} && vF.y > 0.) { vec2 g = vF.zw / .32, q = fract(g) - .5; float fw = max(fwidth(g.x) + uSmear / .32, fwidth(g.y)), edge = step(.55, fract(vF.w / 1.0)); alb *= 1. - .45 * smoothstep(.24, .16, length(q)) * edge * clamp(1.3 - fw * 2.5, 0., 1.); }
    } else if (kind == ${PAVE}) {
      // paving slabs, 30 cm, laid in half bond
      vec2 g = vF.zw / vec2(.6, .3); g.x += .5 * mod(floor(g.y), 2.); vec2 fw = fwidth(g) + vec2(uSmear / .6, 0.), q = min(fract(g), 1. - fract(g)); float j = max(1. - smoothstep(.012, .03 + fw.x, q.x), 1. - smoothstep(.02, .06 + fw.y, q.y)) * clamp(1.4 - max(fw.x, fw.y) * 1.8, 0., 1.), k = fract(sin(dot(floor(g), vec2(12.99, 78.23))) * 43758.5); vec3 t = texture2D(uConA, vF.zw * .23).rgb;
      float wetp = uRain * smoothstep(.42, .55, texture2D(uConA, vF.zw * vec2(.037, .061) + .2, 2.).r * .7 + texture2D(uConA, vF.zw * .19).r * .3); alb *= (.7 + .5 * t.r) * (.86 + .28 * k * clamp(1.6 - fw.x, 0., 1.)) * (1. - .5 * j) * (1. - .38 * wetp); rough = .72 - .50 * wetp;
    } else if (kind == ${TAR}) { float t = texture2D(uConA, vF.zw * .17).r, n = texture2D(uConA, vF.zw * .031 + .4).r; alb *= (.45 + .8 * t) * (.7 + .6 * n); rough = mix(.75, .3, uRain); }
    else if (kind == ${WHITE}) { float t = texture2D(uConA, vF.zw * .4).r; alb *= .55 + .7 * t; rough = .6; }
    else if (kind == ${LEAF}) {
      // a spray of leaves: cut out of the card, lit from below by small warm bulbs strung through the crown
      vec2 q = vF.zw * 5.; vec2 c = floor(q); float r1 = fract(sin(dot(c + floor(vRnd * 91.), vec2(12.99, 78.23))) * 43758.5), r2 = fract(r1 * 57.31), far = clamp(fwidth(q.x) * 1.2 - .2, 0., 1.); vec2 f = fract(q) - .5 - (vec2(r1, r2) - .5) * .4; float a = r2 * 6.28; f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f; float edge = length(vF.zw - .5) * 2.;
      if (f.x * f.x * 4.6 + f.y * f.y * 17. > .92 * (1.12 - edge * .6) + far * .5 || edge > 1.02) discard; alb *= mix(vec3(.55, .62, .55), vec3(1.35, 1.2, .9), r1); rough = .5; float deep = smoothstep(.15, 1.5, vF.y); vec2 b = floor(vF.zw * 13.), bf = fract(vF.zw * 13.) - .5; float rb = fract(sin(dot(b + vRnd * 17., vec2(41.3, 289.1))) * 43758.5); emit = vec3(1., .60, .24) * (step(.975, rb) * smoothstep(.24, .08, length(bf)) * .9 * (1. - far) + far * .012) + alb * vec3(.80, .72, .34) * (.12 + .55 * smoothstep(5.2, 2.6, h)) * (.35 + .65 * deep); ao = .35 + .65 * deep;
    } else if (kind == ${BARK}) { float b1 = texture2D(uConA, vec2(d * 2.1 + s * 1.7, h * .19)).r, b2 = texture2D(uConA, vec2(d * 6.3 - s * 4.9, h * .8)).r; alb *= mix(.25, 1.7, smoothstep(.36, .62, b1 * .6 + b2 * .4)); rough = .85;
    } else if (kind == ${METAL}) { rough = .38; metal = .8; }
    else if (kind == ${LED}) { vec2 q = vF.zw; q.y -= step(3.2, mod(uTime + floor(s / 40.), 6.4)) * .03125; vec3 t = texture2D(uSigns, q).rgb; alb = vec3(.01); emit = t * vF.y; rough = .5; }
    else if (kind == ${SIGN}) { vec3 t = texture2D(uSigns, vF.zw, -.7).rgb; alb = t * .8; emit = t * (vF.y > 1.5 ? vF.y : vF.y * .3); rough = .5; }

    // lamps
    float w = uSmear, kc = floor(s / ${f(P.CELL)}); vec4 here = cell(kc); vec3 lit = vec3(0.), spec = vec3(0.);
    float pw = mix(26., 5., rough), F0 = mix(.04, .75, metal);
    for (int i = -2; i <= 2; i++) {
      float k = kc + float(i); vec4 L = cell(k); if (L.a > .5) continue; vec4 D = heads(k); float ds = k * ${f(P.CELL)} + ${f(P.CELL / 2)} - s;
      for (int j = 0; j < 2; j++) {
        vec3 l = vec3(ds, (j == 0 ? D.x : D.y) - d + vK * ds * ds * .5, ${f(P.LAMP_H)} - h); float q = dot(l, l) + w * w * .25 + .4, r = sqrt(q); l /= r; q += 14.;
        vec3 e = L.rgb * 62. * pow(max(l.z, 0.), .7) / q; if (h > ${f(P.LAMP_H)}) e *= .1;
        lit += e * max(0., dot(N, l) * .85 + .15); spec += e * pow(max(0., dot(N, normalize(l + V))), pw * 5.) * pw * .3;
      }
    }
    float sh = band(s, d, w) * uShadow; float open = 1. - .8 * here.a;
    if (here.a > .5 && h < ${f(P.TUN_H + 0.6)}) { vec3 r = vec3(s, d, h); lit += here.rgb * tunnelLight(r, N, w, here.a); vec3 l = normalize(vec3(V.x * -.2, (V.y > 0. ? ${f(P.TUN_D[0])} : ${f(P.TUN_D[1])}) - d, ${f(P.TUN_H)} - h)); spec += here.rgb * pow(max(0., dot(N, normalize(l + V))), pw * 3.) * .5; }
    vec3 amb = (uMid * 1.6 + uZen) * (.6 + .4 * N.z) + uHor * (.5 + .5 * abs(N.y)) * .8;
    lit *= 1. - sh * .55; spec *= 1. - sh * .5; vec3 glow = glowAt(s); lit += glow * (.35 + .65 * abs(N.y)) * open * 1.3 + amb * open * (1. - sh) + here.rgb * .085 * (.65 - .35 * N.z) * open;      // last term: light coming back up off the road
    // contact: light cannot get into the corner where a thing stands on the deck, on a kerb or on the pavement, nor under a rail or a roof's edge
    if (h > -.4 && h < 3.) { float g = max(h - (kind == ${PAVE} ? 9. : 0.), 0.), up1 = step(.7, N.z); ao *= 1. - mix(.62, .42, up1) * exp(-g * mix(4.2, 5., up1)); if (kind == ${PANEL} || kind == ${TILE}) ao *= 1. - .45 * exp(-max(h - .92, 0.) * 6.); if (kind == ${PAVE}) ao *= 1. - .66 * exp(-max(vF.y, 0.) * 1.5) - .25 * exp(-max(vF.y, 0.) * .45); }
    if (here.a > .5 && here.a < 1.5 && h > 3.) ao *= 1. - .5 * exp(-max(6.1 - h, 0.) * 2.4) * step(abs(N.z), .5);
    lit *= ao; spec *= ao;
    // headlight
    vec3 hl = uHeadP - vW; float hb = beam(vW); vec3 hr = normalize(vec3(dot(hl.xz, vTan), dot(hl.xz, vec2(-vTan.y, vTan.x)), hl.y));
    vec3 H = vec3(1., .97, .92) * hb; lit += H * (.18 + .82 * max(0., dot(N, hr))) * .55;
    vec3 col = alb * lit * (1. - metal * .6) + mix(vec3(F0), alb * 1.6, metal) * spec;
    vec3 Rw = reflect(-V, N); col += mix(vec3(.02), alb * .9, metal) * mix(uHor, uMid, smoothstep(0., .5, abs(Rw.z))) * (1. - rough) * open;
    if (kind == ${SIGN}) col += alb * min(hb, .5) * (vF.y > 1.5 ? 0. : 1.5);                      // retroreflective, but capped so white letters never flare
    if (kind == ${PAINT}) emit += alb * vec3(.060, .053, .040);                                             // light thrown back up by the deck and the city, so the cream reads as cream
    if (kind == ${FLOOD}) emit = vC * vF.y * (.35 + .65 * exp(-max(h, 0.) * .035) + .5 * smoothstep(38., 60., h));
    if (kind == ${REFLECT}) emit = vC * (vF.y + 5. * min(hb, 2.2) + dot(lit, vec3(.12)));
    if (kind == ${LAMP}) emit = here.rgb * vC * vF.y;
    if (kind == ${TUBE}) emit = here.rgb * vC * vF.y;
    if (kind == ${BEACON}) emit = vec3(1., .05, .02) * vF.y * pow(.5 + .5 * sin(uTime * 2.6 + vRnd * 6.28), 6.) + vec3(.03, .002, .001);
    col += emit;
    float dist = length(vV), fog = 1. - exp(-pow(dist * uFog, 2.)); vec3 dir = -normalize(cameraPosition - vW);
    if (kind == ${LAMP} || kind == ${BEACON}) fog *= .55;
    if (here.a > .5) col += here.rgb * .016 * (1. - exp(-dist * .010));      // dust in the tunnel, lit by its own lamps
    gl_FragColor = vec4(air(col, dist, vec3(dir.x, max(0., dir.y), dir.z), fog, here.a > .5 ? .25 : 1.), kind == ${LAMP} || kind == ${TUBE} || kind == ${BEACON} ? 2. : 1.);      // 2 marks a light source: only those bloom
  }`;

const ROAD_FS = /* glsl */`
  precision highp float; precision highp int;
  varying vec3 vR, vN, vC, vW, vV; varying vec4 vF, vE, vP, vX; varying float vK; varying vec2 vTan;
  uniform sampler2D uTarA, uTarN, uWear, uMarks, uRefl; uniform mat4 uReflM; uniform float uReflOn, uDown; uniform vec4 uMark[${MAX_MARKS}], uCross[${MAX_CROSS}];
  ${SKY}${LIGHT}
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  // Coverage of a painted stripe; thinner than a pixel fades instead of flickering.
  float stripe(float d, float c, float hw, float px) { float h = max(hw, px * .5); return (1. - smoothstep(h - px * .5, h + px * .5, abs(d - c))) * hw / h; }
  // Box-filtered pulse train: on for r of every p metres, averaged over w metres.
  float integral(float x, float p, float r) { return floor(x / p) * r + min(mod(x, p), r); }
  float pulse(float x, float p, float r, float w) { w = max(w, .02); return (integral(x + w*.5, p, r) - integral(x - w*.5, p, r)) / w; }
  void main() {
    float s = vR.x, ls = s - uBase, d = vR.y; float px = fwidth(d) * 1.1, ps = fwidth(ls) * 1.1, w = ps + uSmear;
    vec3 V = normalize(vV);
    vec2 uv = vec2(ls, d) * .4, dx = dFdx(uv), dy = dFdy(uv); dx.x += uSmear * .4;
    vec3 tar = textureGrad(uTarA, uv, dx, dy).rgb; vec2 nb = textureGrad(uTarN, uv, dx, dy).rg * 2. - 1.;
    vec2 wu = vec2(ls / 50., d / 20.), wx = dFdx(wu), wy = dFdy(wu); wx.x += uSmear / 50.; vec3 wear = textureGrad(uWear, wu, wx, wy).rgb;
    float inLane = step(vE.x, d) * step(d, vE.y), beyond = max(vE.x - d, d - vE.y), lane = abs(fract((d + ${f(R.LANE / 2)}) / ${f(R.LANE)}) - .5);
    float rut = smoothstep(.13, .02, abs(lane - .23)) * inLane;
    float streak = (noise(vec2(ls * .22, d * 17.)) - .5) * .8 + (noise(vec2(ls * .06, d * 5.)) - .5) * .7;
    float c = .040 * (tar.r * 1.7 + .22) * (.82 + .36 * wear.b) * (1. - .2 * rut * (.75 + .5 * noise(vec2(ls * .4, d * 9.)))) * (1. + streak * .42 * smoothstep(.05, 1., uSmear) * exp(-px * 8.));
    c *= .93 + .14 * hash(vec2(floor(s / 40.), floor((d + 1.875) / 3.75)));
    // damp only where water would sit: broken patches drawn out along the road, their edges eaten into by the stones
    float fine = exp(-ps * 3.), run = noise(vec2(ls * .03, d * 1.9)) * .65 + noise(vec2(ls * .11, d * 5.5)) * .35;
    float damp = clamp(smoothstep(.42, .80, wear.r * .42 + run * .72 - .1 + (.45 - tar.b) * .4 * fine) + rut * .10 + smoothstep(.3, 2.5, beyond) * .2, 0., 1.) * uWet;
    float te = max(fwidth(wear.g), .06), tarline = smoothstep(.5 - te, .5 + te, wear.g + (tar.b - .4) * .5 * fine) * smoothstep(.2, .05, px); c = mix(c, .011, tarline); damp = mix(damp, .6, tarline);
    // after rain: everything is dark and wet, and in the ruts and dips the water stands
    float street = step(1.5, vP.w), pool = 0., rainy = 0.;
    if (uPud > .01) { float pn = noise(vec2(ls * .052, d * .62)) * .56 + noise(vec2(ls * .19 + 7., d * 1.7)) * .27 + noise(vec2(ls * .8, d * 5.)) * .10 + (.5 - tar.b) * .16 * fine + rut * .10 + smoothstep(.6, 1.9, beyond) * .16; // it dries unevenly: along the wheel tracks first, and in islands with ragged edges, never where the water stands
      float isle = noise(vec2(ls * .017 + 3., d * .21)) * .46 + noise(vec2(ls * .071, d * .74 + 9.)) * .30 + noise(vec2(ls * .37, d * 2.3)) * .14 + (tar.b - .4) * .22 * fine, ew = .012 + w * .030, roofed = cell(floor(s / ${f(P.CELL)})).a > .5 ? .05 : 0., off = mix(.050 + roofed, 0., uRain), dry = smoothstep(.525 - ew, .575 + ew, isle + rut * .10), shore = smoothstep(.505 + off - ew, .548 + off + ew, pn); pool = smoothstep(.560 + off - ew, .560 + off + ew, pn) * (1. - dry * .85) * uPud;
      // an ordinary night: the road has mostly dried to matte, darker where it is still soaking, with water left standing in the dips
      if (uRain < .5) { float seep = smoothstep(.44, .60, noise(vec2(ls * .11, d * .9)) * .6 + noise(vec2(ls * .9 + 3., d * 4.2)) * .22 + (.5 - tar.b) * .30 * fine + (pn - .5) * .9); damp = max(damp * (1. - .8 * dry) * (.30 + .70 * seep), .66 * shore * uWet); damp = mix(damp, 1., pool); rainy = .95 * shore * (1. - .5 * pool); } else {
      damp = max(damp, uRain * (.58 + .34 * smoothstep(.36, .54, pn)) * (1. - .80 * dry)); damp = mix(damp, 1., pool); rainy = uRain * (1. - .85 * dry * (1. - pool)); rainy = min(1.25, rainy + .35 * shore * (1. - pool) * uRain); } }      // soaked black along the water's edge, dusty grey where it has dried
    c *= (1. - .3 * damp) * (1. - .34 * rainy);
    vec3 alb = vec3(c) * vec3(.97, 1., 1.05);
    float red = step(.5, vP.x) * inLane; alb = mix(alb, vec3(.120, .0125, .0085) * (.45 + 1.3 * tar.r) * (.8 + .4 * wear.b), red * .93);      // high-friction coating
    // grooved edge bars where the rumble strips are
    float rum = step(vP.w, .5) * step(.225, beyond) * step(beyond, .825) * (1. - step(.5, d < 0. ? vE.z : vE.w)); alb = mix(alb, vec3(mix(.03, .16, pulse(ls, 1., .5, w))), rum * .7);
    // paint: edge lines, then lane lines as broken white, solid orange, or solid white between thick broken bars
    if (street > .5) { float gut = smoothstep(1.13, 1.16, beyond); alb = mix(alb, vec3(.085, .084, .08) * (.5 + .9 * tar.r) * (1. - .5 * uRain) * (1. - .6 * smoothstep(.02 + ps, .0, abs(mod(ls + .3, .6) - .3)) * exp(-ps * 4.)), gut);      // concrete gutter
      vec2 mh = vec2(mod(ls - 17., 47.) - 23.5, d - 3.75 * (floor(hash(vec2(floor((ls - 17.) / 47.), 3.)) * 3.) - 1.) - .5); float ml = length(mh), disc = smoothstep(.34 + px, .33, ml), rim = disc * smoothstep(.29, .31 , ml), chk = .6 + .4 * step(.0, sin(mh.x * 55.) * sin(mh.y * 55.)); alb = mix(alb, vec3(.07, .072, .075) * mix(chk, .35, rim), disc * exp(-ps * 3.)); }
    float orange = step(.5, vP.y), dbl = step(.5, vP.z), dash = pulse(ls, ${f(R.DASH)}, ${f(R.DASH_ON)}, w), bars = pulse(ls, 4., 2., w), edges = stripe(d, vE.x, .10, px) + stripe(d, vE.y, .10, px), amber = 0.;
    float paint = edges; vec2 ln2 = vec2(-1.875, 1.875);
    for (int i = 0; i < 2; i++) {
      float c0 = i == 0 ? ln2.x : ln2.y; if (c0 < vE.x + .4 || c0 > vE.y - .4) continue; float q = abs(d - c0);
      if (red > .5) { float u = ls + q * 1.15, ch = pulse(u, 2.6, 1.25, w); paint += ch * (1. - smoothstep(.62 - px, .62 + px, q)); }                                           // >>>> along the lane line
      else if (orange > .5) amber += stripe(q, 0., .11, px);
      else paint += stripe(d, c0, .075, px) * mix(dash, 1., dbl) + stripe(q, .36, .15, px) * bars * dbl;
    }
    // the line beside an extra lane: thick and broken, then a painted island that widens toward the nose
    if (vX.z > .4) {
      if (vX.z < 1.4) paint += stripe(d, vX.x, .15, px) * bars;
      else { float lo = min(vX.x, vX.y), hi = max(vX.x, vX.y), inz = smoothstep(lo - px, lo + px, d) * (1. - smoothstep(hi - px, hi + px, d)); paint += stripe(d, vX.x, .10, px) + stripe(d, vX.y, .10, px) + inz * pulse(ls + abs(d - vX.y) * 1.1 * sign(vX.z), 3.2, 1.15, w) * .95; }
    }
    paint += (stripe(d, vE.x + .42, .15, px) + stripe(d, vE.y - .42, .15, px)) * bars * dbl;
    // zebra on the shoulders and the islands: slanted bars between the edge line and the wall
    float zeb = step(.5, d < 0. ? vE.z : vE.w) * smoothstep(.28 - px, .28 + px, beyond); paint += zeb * pulse(ls - beyond * 1.1, 3.2, 1.15, w) * .95;
    amber = clamp(amber, 0., 1.);
    // crossings: bars along the road for people crossing it, and at the scramble two more from corner to corner
    if (street > .5) for (int i = 0; i < ${MAX_CROSS}; i++) {
      vec4 C = uCross[i]; if (C.w < .5) continue; float x = ls - C.x, q = abs(x), wide = C.z > 1.5 && C.z < 2.5 ? 5.5 : 4., a = C.z > 2.5 ? -.1 : C.y + 1., b = C.z > 2.5 ? 2. : a + wide, bw = fwidth(d) + .0, bar = pulse(d + .22, .9, .45, bw), in1 = smoothstep(a - w, a, q) * (1. - smoothstep(b, b + w, q)), all = 1. - smoothstep(b + .4, b + .9, q);
      paint *= 1. - all; amber *= 1. - all; paint = max(paint, in1 * bar * step(abs(d), 7.1));
      if (C.z > 1.5 && C.z < 2.5) for (int j = 0; j < 2; j++) { vec2 D = normalize(vec2(C.y + 1., j == 0 ? 7.6 : -7.6)); float along1 = x * D.x + d * D.y, off = abs(-x * D.y + d * D.x), pw1 = w * D.x + bw * abs(D.y); paint = max(paint, (1. - smoothstep(2.3, 2.3 + px + w * .3, off)) * pulse(along1, .95, .48, pw1) * step(q, C.y + .8)); }
      float st = C.z > 2.5 ? 4.6 : b + 2.; paint = max(paint, (1. - smoothstep(.22, .22 + w, abs(x + st))) * step(abs(d), 5.6) * min(1., .45 / max(w, .2)));
    }
    // stencils
    for (int i = 0; i < ${MAX_MARKS}; i++) {
      vec4 M = uMark[i]; float mv = (ls - M.x) / 12., mu = (d - M.y) / 2.5 + .5; if (M.w < .5 || mv < 0. || mv > 1. || mu < 0. || mu > 1.) continue;
      vec2 mx = vec2(dFdx(d) / 40., dFdx(ls) / 12.), my = vec2(dFdy(d) / 40., dFdy(ls) / 12.); mx.y += uSmear / 12.; paint = max(paint, textureGrad(uMarks, vec2((clamp(mu, .01, .99) + M.z) / 16., mv), mx, my).r * .95);
    }
    float worn = mix(1., .72 + .5 * tar.r, exp(-ps * 1.5)) * (1. - .2 * rut) * (1. - .55 * smoothstep(.5, .82, noise(vec2(ls * 1.1, d * 3.1)) * .55 + noise(vec2(ls * 5., d * 11.)) * .2 + (.6 - tar.b) * .55) * fine);      // worn through to the stones, in patches
    paint = clamp(paint, 0., 1.) * worn; amber *= worn; alb = mix(alb, vec3(.72, .27, .02), amber);
    alb = mix(alb, vec3(.62, .63, .62), paint); damp *= 1. - .35 * paint;
    // steel expansion joints
    float jo = step(vP.w, .5); float jx = mod(ls - ${f(P.JOINT_AT)} + 25., ${f(P.JOINT)}) - 25., jw = max(.17, w * .5), steel = (1. - smoothstep(jw - w * .4 - .01, jw + w * .4 + .01, abs(jx))) * .11 / jw * jo;
    float teeth = step(.5, fract(d * 5. + step(0., jx) * .5)) * exp(-ps * 5. - uSmear * 3.); alb = mix(alb, vec3(.095, .1, .105) * (1. - .75 * teeth * step(abs(jx), .1)), steel); damp = mix(damp, .7, steel);
    float seal = jo * smoothstep(.05, .0, abs(abs(jx) - .215)) * exp(-ps * 7. - uSmear * 4.); alb *= 1. - .8 * seal; damp *= 1. - seal;      // rubber either side, and the steel's rounded shoulders
    float bevel = jo * (smoothstep(.12, .165, abs(jx)) - smoothstep(.165, .185, abs(jx))) * sign(jx) * exp(-ps * 7. - uSmear * 4.);

    // light: the same lamps, plus their long reflections in the damp surface
    float grain = exp(-ps * 2.2); vec3 N = normalize(vec3(nb * (.85 * (1. - damp * .6)) * grain * (1. - .93 * pool) + vec2(bevel * .5, 0.), 1.));
    // roughness: matte 0.55 to 0.80 dry, 0.28 to 0.42 where damp. a2 is the matching spread of slopes.
    float rgh = mix(clamp(tar.g, .55, .8), mix(.28 + .14 * clamp(tar.g * 2. - .8, 0., 1.), .19, pool), damp), a2 = rgh * rgh * rgh * rgh + .002 * (1. - grain);
    float kc = floor(s / ${f(P.CELL)}); vec4 here = cell(kc); vec3 lit = vec3(0.), spec = vec3(0.);
    float nv = max(V.z, .012);
    for (int i = -2; i <= 9; i++) {
      // look ahead from the surface toward the lamps, whichever way the rider faces
      float k = kc + (V.x > 0. ? -float(i) : float(i)); vec4 L = cell(k); if (L.a > .5) continue; vec4 D = heads(k); float ds = k * ${f(P.CELL)} + ${f(P.CELL / 2)} - s;
      for (int j = 0; j < 2; j++) {
        vec3 l = vec3(ds, (j == 0 ? D.x : D.y) - d + vK * ds * ds * .5, ${f(P.LAMP_H)}); float q0 = dot(l, l), q = q0 + w * w * .25, r = sqrt(q); l /= r;
        if (i < 3) lit += L.rgb * 54. * pow(l.z, 1.7) / q;
        vec3 H = normalize(l + V); vec2 sl = H.xy / max(H.z, .05) - N.xy; float G2 = exp(-dot(sl, sl) / a2) / a2;
        spec += L.rgb * G2 * pow(1. - max(dot(H, V), 0.), 3.) / (q0 * .02 + 9.) * exp(-ds * ds * 6e-6);
      }
    }
    spec *= .34 / (nv + .10) * mix(.22, 1., damp);
    if (here.a > .5) {
      lit += here.rgb * tunnelLight(vec3(ls, d, 0.), vec3(0., 0., 1.), w, here.a); bool deck = here.a > 1.5;
      vec3 Rr = reflect(-V, N); float t = ${f(P.TUN_H)} / max(Rr.z, .02); vec2 hit = vec2(ls, d) + Rr.xy * t; float ts = mix(.18, .085, damp), sg = .35 + 7.7 * ts;
      vec2 q = (vec2(hit.y) - vec2(${f(P.TUN_D[0])}, ${f(P.TUN_D[1])})) / sg; float wob = min(t * t * ts * .1, 30.);
      spec += here.rgb * (exp(-q.x * q.x) + exp(-q.y * q.y)) * (.35 + .65 * (deck ? pulse(hit.x - 8.6, 20., 2.8, w + wob) * 2.6 : pulse(hit.x - 3.6, 10., 2.8, w + wob) * 1.8)) * mix(.05, .8, damp) * pow(1. - V.z, 3.) / sg * .7;
    }
    spec /= 1. + max(spec.r, max(spec.g, spec.b)) / mix(.075, .15, pool);                                // a lamp's streak may gleam, never burn out
    float sh = band(s, d, w) * uShadow, open = 1. - .8 * here.a;
    lit *= 1. - sh * .5; spec *= 1. - sh * .35; vec3 glow = glowAt(s); lit += (uMid * 1.5 + uZen * 1.5 + uHor * .5) * open * (1. - sh) + glow * .85;
    float gap = max(d < 0. ? d - vF.z : vF.w - d, 0.), foot = d < 0. ? vF.x : vF.y, ao = 1. - foot * (.58 * exp(-gap * 5.5) + .30 * exp(-gap * 1.15));      // the shade along the foot of the walls, and round the columns of the upper deck
    if (here.a > 1.5) { float x = mod(ls + 10., 20.) - 10.; ao *= 1. - .5 * exp(-x * x * .35 / (1. + w)) * exp(-gap * 1.1); }
    lit *= ao; spec *= ao;
    float hb = beam(vW); lit += vec3(1., .97, .92) * hb * (.35 + .65 * ao) * (.8 + .5 * (tar.r - .4) * grain);
    float glint = pow(tar.b, 5.) * grain * min(hb, 1.) * .35;                                     // stones sparkle in the beam
    vec3 col = alb * lit * 1.55 + spec + glint * .12 + paint * min(hb, 1.) * .07;
    float fr = pow(1. - max(V.z, 0.), 5.); vec3 dir = -normalize(cameraPosition - vW);
    col += skyCol(normalize(vec3(dir.x, .06, dir.z))) * (1. - .72 * uDown) * fr * mix(.12, .62, damp) * open * (1. - sh * .7) * (1. - uReflOn * max(uRain, pool)) + glow * pow(1. - max(V.z, 0.), 4.) * mix(.05, .42, damp) * (1. - .75 * uReflOn * max(uRain, pool));          // shop light lying in the damp patches
    float dist = length(vV);
    if (uReflOn > .5 && uPud > .01) {
      // the scene upside down, seen in the water: sharp where it stands, drawn out into long streaks where the stones break it up
      vec4 q = uReflM * vec4(vW, 1.); vec2 m = q.xy / q.w; float wet = max(damp * max(uRain, .35 * uPud), pool), near1 = exp(-dist * .02), wob = (noise(vec2(ls * 2.3, d * 3.1)) - .5) * .010 + (noise(vec2(ls * .7, d * 1.3)) - .5) * .006; m += vec2(nb.y * .012 * near1 * (1. - pool) + wob * (1. - .7 * pool), 0.);
      float lod = mix(3.4, .3, pool), len = mix(.20, .022, pool); vec3 r = vec3(0.); float sum = 0.; for (int i = -3; i <= 4; i++) { float o = float(i) / 4., k = exp(-o * o * 2.2); r += textureLod(uRefl, m + vec2(0., o * len + nb.x * .02 * near1 * (1. - pool)), lod).rgb * k; sum += k; } r /= sum; r /= 1. + max(r.r, max(r.g, r.b)) / mix(.20, .55, pool);      // bright, never blown
      r = here.a > .5 ? r * mix(vec3(1.), here.rgb / max(here.r, max(here.g, here.b)) * vec3(1.12, .98, .80), .45) : r * vec3(.95, 1., 1.06) + (uMid * vec3(.45, .75, 1.25) + uZen) * (1. - sh);      // warm under a roof, the blue of the sky outside
      float f2 = .035 + .965 * pow(1. - max(V.z, 0.), 4.2); col = mix(col, col * .55 + r * 1.12, clamp(f2 * mix(.52, .95, pool) * wet * (1. - .3 * paint * (1. - pool)), 0., 1.));
    }
    float fog = 1. - exp(-pow(dist * uFog, 2.));
    if (here.a > .5) col += here.rgb * .016 * (1. - exp(-dist * .010));      // dust in the tunnel, lit by its own lamps
    gl_FragColor = vec4(air(col, dist, vec3(dir.x, 0., dir.z), fog, here.a > .5 ? .25 : 1.), 1.);
  }`;

// --- instanced things ------------------------------------------------------------
/** Small geometry kit: boxes with colour and kind, merged. x across, y up, -z ahead. pin = [x, y]: grow around this point when far. */
function kit(list) {
  const pos = [], nor = [], col = [], fx = [], ix = [];
  for (const { at = [0, 0, 0], size, rz = 0, c = [1, 1, 1], kind = 0, em = 0, pin, geo, uv } of list) {
    const g = geo ? geo.clone() : new THREE.BoxGeometry(...size); if (rz) g.rotateZ(rz); g.translate(...at); const base = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) { col.push(...c); fx.push(kind, em, uv ? g.attributes.uv.getX(i) : pin ? pin[0] : 0, uv ? g.attributes.uv.getY(i) : pin ? pin[1] : 0); } for (const i of g.index ? g.index.array : Array(g.attributes.position.count).keys()) ix.push(base + i);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aFx', new THREE.Float32BufferAttribute(fx, 4)); g.setIndex(ix); return g;
}
/** One lamp post, seen from its barrier: foot just outside, head x metres out over the road (s = 1 left post, -1 right post). */
const lampKit = (s, x) => {
  const out = [], H = P.LAMP_H, foot = -s * 0.75, d = s * x;
  out.push({ geo: new THREE.CylinderGeometry(0.075, 0.13, H + 0.2, 8, 1), at: [foot, H / 2 - 0.1, 0], c: STEEL, kind: METAL });
  // two short arcs carry the arm over the road, a stub points back
  const a = [[foot, H], [foot + s * 0.55, H + 0.42], [d, H + 0.3]]; for (let i = 0; i < 2; i++) { const [x0, y0] = a[i], [x1, y1] = a[i + 1]; out.push({ size: [Math.hypot(x1 - x0, y1 - y0) + 0.05, 0.09, 0.09], at: [(x0 + x1) / 2, (y0 + y1) / 2, 0], rz: Math.atan2(y1 - y0, x1 - x0), c: STEEL, kind: METAL }); }
  out.push({ size: [0.9, 0.08, 0.08], at: [foot - s * 0.45, H + 0.12, 0], rz: s * -0.25, c: STEEL, kind: METAL });
  out.push({ size: [1.0, 0.11, 0.34], at: [d, H + 0.27, 0], c: DARK, kind: METAL }, { size: [0.86, 0.05, 0.27], at: [d, H + 0.2, 0], kind: LAMP, em: 26, pin: [d, H + 0.2] });
  out.push({ size: [0.5, 0.09, 0.26], at: [foot - s * 0.95, H + 0.02, 0], c: DARK, kind: METAL }, { size: [0.4, 0.04, 0.2], at: [foot - s * 0.95, H - 0.04, 0], kind: LAMP, em: 12, pin: [foot - s * 0.95, H - 0.04] });
  return kit(out);
};
/** Tunnel light: a dark steel trough against the ceiling, the diffuser set up inside it between two bright reflectors, louvres across. */
const troughKit = () => kit(P.TUN_D.flatMap((d) => { const H = P.TUN_H, S = [0.055, 0.06, 0.064], at = (x, y, z = 0) => [d + x, H + y, z]; return [
  { size: [0.70, 0.05, 3.2], at: at(0, 0.32), c: S, kind: METAL }, ...[-1, 1].flatMap((g) => [{ size: [0.035, 0.30, 3.2], at: at(g * 0.335, 0.17), rz: g * 0.16, c: S, kind: METAL }, { size: [0.05, 0.03, 3.24], at: at(g * 0.36, 0.02), c: [0.16, 0.17, 0.175], kind: METAL }, { size: [0.012, 0.25, 2.96], at: at(g * 0.24, 0.19), rz: g * 0.42, kind: TUBE, em: 1.5 }, { size: [0.74, 0.30, 0.04], at: at(0, 0.16, g * 1.6), c: S, kind: METAL }, { size: [0.9, 0.05, 0.09], at: at(0, 0.33, g * 1.05), c: [0.2, 0.21, 0.21], kind: METAL }]),
  { size: [0.24, 0.03, 2.94], at: at(0, 0.20), kind: TUBE, em: 7 }, { size: [0.09, 0.03, 2.86], at: at(0, 0.17), kind: TUBE, em: 24 }, ...[-0.98, 0, 0.98].map((z) => ({ size: [0.62, 0.11, 0.025], at: at(0, 0.09, z), c: S, kind: METAL })), { size: [0.14, 0.12, 0.3], at: at(d < 0 ? 0.5 : -0.5, 0.1, 0.6), c: [0.17, 0.18, 0.18], kind: METAL }]; }));
/** Two jet fans side by side under the ceiling: silencer drums with flared mouths, a hub and blades inside. */
const fanKit = () => kit([-0.86, 0.86].flatMap((x) => { const y = 5.2, G = [0.26, 0.27, 0.265], ring = (r, l, z, c = G) => { const g = new THREE.CylinderGeometry(r, r, l, 24, 1, false); g.rotateX(Math.PI / 2); return { geo: g, at: [x, y, z], c, kind: METAL }; }, mouth = (z, g) => { const c = new THREE.CylinderGeometry(g > 0 ? 0.47 : 0.60, g > 0 ? 0.60 : 0.47, 0.22, 24, 1, true); c.rotateX(-Math.PI / 2); return { geo: c, at: [x, y, z], c: [0.36, 0.37, 0.36], kind: METAL }; }; return [
  ring(0.47, 2.5, 0), ring(0.50, 0.07, -0.72, [0.16, 0.17, 0.17]), ring(0.50, 0.07, 0.72, [0.16, 0.17, 0.17]), mouth(1.36, -1), mouth(-1.36, 1), ...[1, -1].flatMap((g) => [{ geo: ((c) => (g < 0 ? c.rotateY(Math.PI) : c))(new THREE.CircleGeometry(0.45, 24)), at: [x, y, g * 1.262], c: [0.012, 0.012, 0.013] }, ring(0.15, 0.1, g * 1.3, [0.2, 0.2, 0.2]), ...[0, 1, 2, 3, 4, 5, 6].map((k) => { const b = new THREE.BoxGeometry(0.095, 0.30, 0.012); b.rotateY(0.6); b.translate(0, 0.29, 0); b.rotateZ(k * 0.8976 + 0.3); return { geo: b, at: [x, y, g * 1.29], c: [0.17, 0.175, 0.175], kind: METAL }; })]),
  ...[-0.8, 0.8].flatMap((z) => [-0.36, 0.36].map((q) => ({ size: [0.05, 0.62, 0.07], at: [x + q, y + 0.6, z], c: DARK, kind: METAL }))), { size: [0.2, 0.2, 0.34], at: [x, y + 0.55, 0], c: [0.18, 0.19, 0.19], kind: METAL }]; }));
const tubeKit = () => kit(P.TUN_D.flatMap((d) => [{ size: [0.34, 0.12, 2.9], at: [d, P.TUN_H + 0.07, 0], c: DARK, kind: METAL }, { size: [0.2, 0.05, 2.7], at: [d, P.TUN_H, 0], kind: TUBE, em: 11 }]));
const chevronTex = () => { const o = []; for (const x of [-0.22, 0.2]) for (const k of [-1, 1]) o.push({ size: [0.36, 0.13, 0.03], at: [x + 0.09, k * 0.125, 0.04], rz: k * -0.78, c: [1, 1, 1], kind: REFLECT, em: 0.05 }); return o; };

/** Every step metres of the chunk, on both sides, wherever test(style, side) holds. fn(s, side, barrier d) makes the item. */
const along = (e, s0, step, test, fn, first = 0) => { const o = []; for (let s = s0 + first; s < s0 + CHUNK - 1e-6; s += step) { const b = R.barriersOn(e, s); for (const side of [-1, 1]) { const w = P.wallOn(e, s, side); if (w && test(w, side)) o.push(fn(s, side, b[side < 0 ? 0 : 1])); } } return o; };
const lampAt = (side) => (e, s0) => { const o = []; for (let s = s0 + P.CELL / 2; s < s0 + CHUNK; s += P.CELL) if (!P.roofOn(e, s) && !(e.fork && s < 480 && side === (e.side ? -1 : 1)) && !(e.type !== 'main' && e.type !== 'street' && (side < 0 || s < 100))) o.push({ s, d: R.barriersOn(e, s)[side < 0 ? 0 : 1] }); return o; };
const RISE = { O: 0, B: 0, D: 0, G: 0.55 };
const disc1 = (r) => { const g = new THREE.CircleGeometry(r, 16); return g; };
/** A street tree: trunk, limbs, and a tight bunch of leaves at the end of each. em: how far out in the crown a card sits, 0 to 1.5. */
function treeKit() {
  const B = [0.034, 0.026, 0.020], r = X.seeded(33), o = [{ geo: new THREE.CylinderGeometry(0.075, 0.14, 2.9, 9, 1), at: [0, 1.4, 0], c: B, kind: BARK }, { size: [1.2, 0.08, 1.2], at: [0, 0.02, 0], c: [0.022, 0.018, 0.015] }], v = (x, y, z) => new THREE.Vector3(x, y, z), up = v(0, 1, 0);
  const limb = (a, b, r0, r1) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), 6, 1); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())); o.push({ geo: g, at: a.toArray(), c: B, kind: BARK }); };
  const top = v(0, 2.8, 0), crown = v(0, 4.35, 0), ends = [v(0.1, 6.0, -0.05)];
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + r() * 0.4, k = v(Math.cos(a) * (0.55 + 0.2 * r()), 3.75 + 0.4 * r(), Math.sin(a) * (0.55 + 0.2 * r())); limb(top, k, 0.055, 0.035); for (const [q, h] of [[1.25 + 0.2 * r(), 4.0 + 0.5 * r()], [0.75 + 0.2 * r(), 5.1 + 0.5 * r()]]) { const b = a + (r() - 0.5) * 0.9, e = v(Math.cos(b) * q, h, Math.sin(b) * q); limb(k, e, 0.032, 0.012); ends.push(e); } }
  limb(top, ends[0], 0.05, 0.015);
  for (const e of ends) for (let i = 0; i < 6; i++) { const p = e.clone().add(v(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).multiplyScalar(0.85)), g = new THREE.PlaneGeometry(1.0, 0.86), n = v(r() - 0.5, 0.25 + r() * 0.5, r() - 0.5).normalize(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), n)); g.rotateY(r() * 0.6); o.push({ geo: g, at: p.toArray(), c: [0.050, 0.070, 0.024], kind: LEAF, uv: 1, em: p.distanceTo(crown) }); }
  return kit(o);
}
const TYPES = {
  lampL: { geo: () => lampKit(1, P.LAMP_IN[0]), at: lampAt(-1) }, lampR: { geo: () => lampKit(-1, P.LAMP_IN[1]), at: lampAt(1) },
  tube: { geo: tubeKit, at(e, s0) { const o = []; for (let s = s0 + 5; s < s0 + CHUNK; s += 5) { if (P.roofOn(e, s) === 2 && s % 20 === 10) o.push({ s }); } return o; } },
  trough: { geo: troughKit, at(e, s0) { const o = []; for (let s = s0 + 5; s < s0 + CHUNK; s += 10) if (P.roofOn(e, s) === 1) o.push({ s }); return o; } },
  fan: { geo: fanKit, at: (e, s0) => P.hardware(e).fans.filter((s) => s >= s0 && s < s0 + CHUNK).map((s) => ({ s, d: (P.TUN_D[0] + P.TUN_D[1]) / 2 })) },
  // raised studs in the gaps of the lane dashes (white) and along both edges (amber)
  stud: { near: 460, geo: () => kit([{ size: [0.12, 0.03, 0.12], at: [0, 0.012, 0], c: [0.5, 0.5, 0.5], kind: METAL }, { size: [0.085, 0.022, 0.03], at: [0, 0.018, 0.05], kind: REFLECT, em: 0.34, pin: [0, 0.018] }]),
    at(e, s0) { const o = [], i = e.side ? 0 : 1; if (e.type !== 'main') return o; for (let s = s0; s < s0 + CHUNK; s += R.DASH) { const l = R.linesOn(e, s), x = s < R.NOSE ? R.split(e, s) : 99, add = (at, d, c) => { if ((i ? d : -d) < x - 0.05) o.push({ s: at, d, c }); }; for (const d of [-R.LANE / 2, R.LANE / 2]) if (d > l[0] + 0.4 && d < l[1] - 0.4) add(s + (R.DASH + R.DASH_ON) / 2, d, [1, 1, 1.05]); add(s + 3, l[0] - 0.17, [1.3, 0.55, 0.08]); add(s + 3, l[1] + 0.17, [1.3, 0.55, 0.08]); } return o; } },
  // delineators on top of the barrier every 12.5 m: red on the left, amber on the right, white between them
  post: { geo: () => kit([{ size: [0.05, 0.3, 0.05], at: [0, 0.15, 0], c: [0.5, 0.5, 0.5], kind: METAL }, { size: [0.13, 0.13, 0.03], at: [0, 0.3, 0.02], kind: REFLECT, em: 0.3, pin: [0, 0.3] }]),
    at: (e, s0) => along(e, s0, 12.5, (w) => !'KM'.includes(w), (s, side, D) => ({ s, d: D + side * 0.12, up: 'OBD'.includes(P.wallOn(e, s, side)) ? (e.id === 'bayshore' ? 0.48 : 0.77) : 0.92, c: Math.round(s / 12.5) % 2 ? [1, 1, 1.05] : side < 0 ? [1.5, 0.09, 0.05] : [1.5, 0.62, 0.07] })) },
  // steel posts: behind the W-beam in the open, between the sound-wall panels elsewhere
  rail: { near: 700, geo: () => kit([{ size: [0.1, 1.75, 0.13], at: [0, 0.87, 0], c: STEEL, kind: METAL }]), at: (e, s0) => along(e, s0, 10 / 3, (w) => w in RISE, (s, side, D) => { const w = P.wallOn(e, s, side); return { s, d: D + side * 0.3, up: RISE[w], h: e.id === 'bayshore' ? 0.40 : w === 'O' ? 1 : w === 'G' ? 0.62 : 0.6 }; }) },
  rib: { near: 900, geo: () => kit([{ size: [0.1, 2.5, 0.16], at: [0, 2.1, 0], c: grey(0.2), kind: METAL }, { size: [0.1, 1.35, 0.16], at: [-0.1, 3.9, 0], rz: 0.3, c: grey(0.2), kind: METAL }, { size: [0.1, 0.95, 0.16], at: [-0.63, 4.88, 0], rz: 0.95, c: grey(0.2), kind: METAL }]),
    at: (e, s0) => along(e, s0, 4, (w) => w === 'W', (s, side, D) => ({ s, d: D + side * 0.28, flip: side < 0 })) },
  chevron: { geo: () => kit([{ size: [1.0, 0.68, 0.05], c: [0.55, 0.03, 0.02], kind: REFLECT, em: 0.02 }, ...chevronTex()]),
    at(e, s0) { const o = []; for (let s = s0; s < s0 + CHUNK; s += 12.5) { const k = R.curveOn(e, s); if ((s > 480 || !e.fork) && e.type !== 'street' && Math.abs(k) > 1 / 1000) { const side = -Math.sign(k), b = R.barriersOn(e, s + 4); o.push({ s: s + 4, d: side > 0 ? b[1] + 0.05 : b[0] - 0.05, up: 1.75, flip: k < 0 }); } } return o; } },
  // orange rubber posts: beside every island, and on the zebra outside tight curves
  cone: { near: 700, geo: () => kit([{ geo: new THREE.CylinderGeometry(0.04, 0.045, 0.8, 8, 1), at: [0, 0.4, 0], c: [1.1, 0.13, 0.015], kind: REFLECT, em: 0.035 }, { geo: new THREE.CylinderGeometry(0.11, 0.13, 0.05, 10, 1), at: [0, 0.03, 0], c: [0.8, 0.1, 0.015], kind: REFLECT, em: 0.02 }, ...[0.5, 0.68].map((y) => ({ geo: new THREE.CylinderGeometry(0.047, 0.047, 0.09, 8, 1), at: [0, y, 0], c: [1, 1, 1], kind: REFLECT, em: 0.10 }))]),
    at(e, s0) { return e.cones.filter((p) => p.s >= s0 && p.s < s0 + CHUNK); } },
  // --- on the streets ---
  picket: { near: 420, geo: () => kit([{ geo: new THREE.CylinderGeometry(0.04, 0.04, 0.95, 8, 1), at: [0, 0.46, 0], c: [0.62, 0.63, 0.64], kind: METAL }, { size: [0.09, 0.05, 0.03], at: [0, 0.8, 0.045], c: [1.4, 0.8, 0.1], kind: REFLECT, em: 0.1 }]), at: (e, s0) => along(e, s0, 2.5, (w) => w === 'K', (s, side, D) => ({ s, d: D + side * 0.42 })).filter((o) => 'pipe plate'.includes(P.railOn(e, o.s, o.d < 0 ? -1 : 1))) },
  tree: { geo: treeKit, at: (e, s0) => (e.id === 'ginza-street' || e.id === 'shinjuku-street' ? along(e, s0, 13 + 1 / 3, (w, side) => w === 'K', (s, side, D) => ({ s, d: D + side * 1.35, up: 0.16, yaw: s * 2.4, h: 0.92 + 0.16 * Math.abs(Math.sin(s)), rnd: Math.abs(Math.sin(s * 7.1)) }), 5).filter((o) => !P.crossAt(e, o.s, 4) && Math.abs((o.s % 40) - 20) > 3 && !(e.id === 'shinjuku-street' && o.d > 0 && o.s % 3 > 1.6) && !e.over.some((q) => q.kind !== 'gantry' && Math.abs(q.s - o.s) < q.len / 2 + 5)) : []) },
  // traffic lights on a bracket over each crossing, all green
  signal: { geo: () => kit([{ geo: new THREE.CylinderGeometry(0.09, 0.12, 6.4, 8, 1), at: [0, 3.2, 0], c: STEEL, kind: METAL }, { size: [4.6, 0.1, 0.1], at: [-2.3, 6.1, 0], c: STEEL, kind: METAL }, { size: [1.35, 0.46, 0.2], at: [-4.0, 5.95, 0.1], c: [0.3, 0.31, 0.32], kind: METAL }, ...[[-0.42, [0.05, 1.0, 0.62], 2.6], [0, [0.10, 0.07, 0.01], 0.3], [0.42, [0.12, 0.01, 0.01], 0.3]].map(([x, c, em]) => ({ geo: disc1(0.16), at: [-4.0 + x, 5.95, 0.21], c, kind: REFLECT, em })), { size: [0.34, 0.8, 0.3], at: [-0.32, 2.7, 0], c: DARK, kind: METAL }, { size: [0.24, 0.26, 0.02], at: [-0.32, 2.5, 0.16], c: [0.1, 1, 0.6], kind: REFLECT, em: 1.5 }]),
    at(e, s0) { const o = []; for (const [c, k] of P.crossesOf(e)) if (c >= s0 && c < s0 + CHUNK) for (const side of [-1, 1]) { const s = c + (k === 3 ? 3.4 : P.mouth(k) + 1.0); if (s < s0 + CHUNK) o.push({ s, d: R.barriersOn(e, s)[side < 0 ? 0 : 1] + side * 0.9, up: 0.1, flip: side < 0 }); } return o; } },
};
// --- what the buildings put on their roofs and out on the pavement. Where each one goes is worked out in city.js
const cyl = (r0, r1, l, n = 10) => new THREE.CylinderGeometry(r0, r1, l, n, 1), GAL = [0.27, 0.28, 0.28], ROOF = new Set(['condenser', 'tank', 'parapet', 'aerial']);
const vend = (c, panel, em) => () => kit([{ size: [0.8, 1.85, 1.05], at: [0, 0.95, 0], c, kind: PAINT }, { size: [0.03, 0.92, 0.92], at: [-0.41, 1.36, 0], c: panel, kind: REFLECT, em }, ...[0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4, 5].map((k) => ({ size: [0.04, 0.19, 0.075], at: [-0.42, 1.03 + r * 0.29, -0.37 + k * 0.148], c: [[0.55, 0.10, 0.08], [0.12, 0.24, 0.42], [0.15, 0.34, 0.20], [0.60, 0.42, 0.16], [0.7, 0.7, 0.66]][(k * 2 + r * 3) % 5], kind: REFLECT, em: em * 0.55 }))), { size: [0.05, 0.17, 0.7], at: [-0.41, 0.42, -0.08], c: DARK, kind: METAL }, { size: [0.05, 0.42, 0.14], at: [-0.42, 0.72, 0.40], c: [0.2, 0.21, 0.21], kind: METAL }]);
const LOOSE = {
  condenser: () => kit([0, 1].flatMap((k) => [{ size: [0.42, 0.82, 0.92], at: [0, 0.55, k * 1.05 - 0.52], c: [0.30, 0.30, 0.28], kind: PAINT }, { geo: cyl(0.31, 0.31, 0.03, 18).rotateZ(Math.PI / 2), at: [-0.22, 0.57, k * 1.05 - 0.60], c: [0.035, 0.036, 0.038], kind: METAL }, { size: [0.5, 0.12, 0.1], at: [0, 0.08, k * 1.05 - 0.85], c: DARK, kind: METAL }, { size: [0.5, 0.12, 0.1], at: [0, 0.08, k * 1.05 - 0.2], c: DARK, kind: METAL }]).concat([{ geo: cyl(0.05, 0.05, 2.2, 6).rotateX(Math.PI / 2), at: [0.32, 0.16, 0], c: [0.33, 0.32, 0.29], kind: METAL }])),
  tank: () => kit([{ geo: cyl(0.95, 0.95, 1.5, 18), at: [0, 1.75, 0], c: [0.30, 0.285, 0.25], kind: PAINT }, { geo: cyl(0.25, 0.98, 0.26, 18), at: [0, 2.63, 0], c: [0.32, 0.30, 0.27], kind: PAINT }, ...[1.25, 1.75, 2.25].map((y) => ({ geo: cyl(0.975, 0.975, 0.05, 18), at: [0, y, 0], c: [0.2, 0.19, 0.17], kind: METAL })), ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => ({ size: [0.09, 1.02, 0.09], at: [a * 0.62, 0.5, b * 0.62], c: DARK, kind: METAL })), { size: [1.4, 0.07, 1.4], at: [0, 0.98, 0], c: DARK, kind: METAL }, ...[-0.17, 0.17].map((z) => ({ size: [0.03, 2.5, 0.03], at: [-1.02, 1.3, z], c: GAL, kind: METAL })), ...[0.4, 0.8, 1.2, 1.6, 2.0].map((y) => ({ size: [0.03, 0.03, 0.34], at: [-1.02, y, 0], c: GAL, kind: METAL }))]),
  parapet: () => kit([...[0.42, 0.76, 1.1].map((y) => ({ size: [0.035, 0.035, 2.5], at: [0, y, 0], c: GAL, kind: METAL })), ...[-1.24, -0.4, 0.42].map((z) => ({ size: [0.04, 1.1, 0.04], at: [0, 0.55, z], c: GAL, kind: METAL }))]),
  aerial: () => kit([{ geo: cyl(0.025, 0.04, 5, 6), at: [0, 2.5, 0], c: GAL, kind: METAL }, { size: [0.03, 0.03, 1.7], at: [0, 4.5, 0.1], c: GAL, kind: METAL }, ...[-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8].map((z, i) => ({ size: [0.62 - i * 0.03, 0.018, 0.018], at: [0, 4.52, z], c: GAL, kind: METAL })), { size: [1.0, 0.025, 0.025], at: [0, 3.6, 0], c: GAL, kind: METAL }, ...[-0.4, 0, 0.4].map((x) => ({ size: [0.018, 0.018, 0.8], at: [x, 3.6, 0], c: GAL, kind: METAL })), { geo: cyl(0.02, 0.34, 0.16, 14).rotateX(1.2), at: [0.2, 1.6, 0.16], c: [0.42, 0.42, 0.41], kind: PAINT }]),
  vend0: vend([0.24, 0.028, 0.024], [0.72, 0.80, 0.86], 0.42), vend1: vend([0.42, 0.42, 0.40], [0.78, 0.80, 0.78], 0.36), vend2: vend([0.030, 0.055, 0.12], [0.62, 0.74, 0.86], 0.40),
  // a shop's lit board, standing on the pavement
  stand: () => kit([{ size: [0.52, 0.86, 0.17], at: [0, 0.62, 0], c: [0.07, 0.065, 0.06], kind: METAL }, ...[1, -1].flatMap((g) => [{ size: [0.44, 0.76, 0.01], at: [0, 0.63, g * 0.088], c: [0.62, 0.52, 0.38], kind: REFLECT, em: 0.32 }, { size: [0.30, 0.07, 0.01], at: [-0.03, 0.88, g * 0.095], c: [0.06, 0.04, 0.03] }, ...[0.72, 0.62, 0.52, 0.42].map((y, i) => ({ size: [0.34 - (i % 3) * 0.06, 0.022, 0.01], at: [-0.02, y, g * 0.095], c: [0.10, 0.07, 0.05] }))]), { size: [0.5, 0.12, 0.34], at: [0, 0.12, 0], c: DARK, kind: METAL }]),
  // parked bicycle, wheels toward the kerb
  cycle: () => { const wheel = (x) => ({ geo: new THREE.TorusGeometry(0.31, 0.018, 5, 18), at: [x, 0.32, 0], c: [0.02, 0.02, 0.021] }), bar = (x0, y0, x1, y1, c = [0.16, 0.17, 0.18]) => ({ size: [Math.hypot(x1 - x0, y1 - y0), 0.028, 0.028], at: [(x0 + x1) / 2, (y0 + y1) / 2, 0], rz: Math.atan2(y1 - y0, x1 - x0), c, kind: METAL }); return kit([wheel(-0.52), wheel(0.52), bar(-0.52, 0.32, -0.40, 0.88), bar(-0.42, 0.72, 0.12, 0.36), bar(0.12, 0.34, 0.24, 0.86), bar(0.12, 0.34, 0.52, 0.32), bar(0.22, 0.72, 0.52, 0.32), bar(-0.41, 0.62, 0.2, 0.62), { size: [0.26, 0.06, 0.15], at: [0.24, 0.89, 0], c: [0.02, 0.02, 0.02] }, { size: [0.05, 0.03, 0.52], at: [-0.38, 0.93, 0], c: GAL, kind: METAL }, { size: [0.30, 0.20, 0.32], at: [-0.62, 0.80, 0], c: [0.12, 0.125, 0.13], kind: METAL }, { size: [0.03, 0.05, 0.05], at: [0.86, 0.5, 0], c: [1.4, 0.06, 0.04], kind: REFLECT, em: 0.05 }]); },
  planter: () => kit([{ size: [0.5, 0.46, 0.9], at: [0, 0.23, 0], c: [0.12, 0.115, 0.105], kind: PAINT }, ...[-0.26, 0.02, 0.27].map((z, i) => ({ geo: new THREE.IcosahedronGeometry(0.30 + (i % 2) * 0.07, 1), at: [0, 0.68 + (i % 2) * 0.1, z], c: [0.030, 0.050, 0.018], kind: PAINT }))]),
  cabinet: () => kit([{ size: [0.42, 1.25, 0.85], at: [0, 0.68, 0], c: [0.22, 0.225, 0.20], kind: PAINT }, { size: [0.5, 0.05, 0.93], at: [0, 1.32, 0], c: [0.18, 0.185, 0.17], kind: METAL }, { size: [0.52, 0.1, 0.95], at: [0, 0.05, 0], c: [0.2, 0.195, 0.185], kind: CONCRETE }, { size: [0.01, 1.1, 0.015], at: [-0.215, 0.68, 0], c: DARK }, { size: [0.03, 0.14, 0.03], at: [-0.22, 0.75, 0.08], c: DARK, kind: METAL }]),
  bollard: () => kit([{ geo: cyl(0.055, 0.06, 0.82, 10), at: [0, 0.41, 0], c: [0.085, 0.085, 0.085], kind: METAL }, { geo: cyl(0.03, 0.06, 0.05, 10), at: [0, 0.84, 0], c: [0.1, 0.1, 0.1], kind: METAL }, { geo: cyl(0.062, 0.062, 0.07, 10), at: [0, 0.68, 0], c: [0.9, 0.9, 0.92], kind: REFLECT, em: 0.05 }]),
  // the near side of a crossing: a slim pole with the walkers' light, a push button and a street name
  crosspole: () => kit([{ geo: cyl(0.06, 0.075, 3.6, 8), at: [0, 1.8, 0], c: [0.20, 0.17, 0.14], kind: PAINT }, { size: [0.3, 0.72, 0.26], at: [-0.24, 2.62, 0], c: [0.05, 0.052, 0.055], kind: METAL }, { size: [0.22, 0.24, 0.02], at: [-0.24, 2.78, 0.14], c: [0.95, 0.12, 0.05], kind: REFLECT, em: 1.2 }, { size: [0.13, 0.24, 0.1], at: [0, 1.1, 0.1], c: [0.62, 0.45, 0.06], kind: PAINT }, { size: [0.95, 0.24, 0.03], at: [-0.52, 3.35, 0], c: [0.07, 0.15, 0.30], kind: PAINT }, { size: [0.7, 0.07, 0.035], at: [-0.52, 3.37, 0], c: [0.5, 0.5, 0.5], kind: REFLECT, em: 0.1 }]),
};
for (const e of R.EDGES) e.cones = P.postsOf(e);

const TOWER_VS = /* glsl */`
  attribute vec4 aAt; attribute vec3 aTint; varying vec3 vP, vN, vW; varying float vRnd, vKind, vTop;
  void main() {
    vec3 S = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)), p = position; p.xz *= mix(1., aTint.x, p.y);
    vP = p * S; vP.y += aAt.z; vTop = position.y; vN = normal; vRnd = aAt.w; vKind = aTint.y; vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const TOWER_FS = /* glsl */`
  precision highp float; varying vec3 vP, vN, vW; varying float vRnd, vKind, vTop; uniform float uFog, uWin, uLow; ${SKY}
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21) + vRnd * 7.); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  // How much of a pixel w wide is covered by a pane open from a to b in every unit cell.
  float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
  float pane(float x, float a, float b, float w) { w = max(w, .001); float f = fract(x); return clamp(min(f + w * .5, b) - max(f - w * .5, a), 0., w) / w; }
  void main() {
    float side = step(.5, abs(vN.x)), up = step(.5, abs(vN.y)), dist = length(vW - cameraPosition); vec2 u = vec2(side > .5 ? vP.z : vP.x, vP.y);
    float office = step(.42, fract(vRnd * 13.7)), floorH = mix(3.1, 3.9, office), bay = mix(2.3, 1.5, office); vec2 g = u / vec2(bay, floorH), id = floor(g), fw = fwidth(g) + 1e-4;
    vec3 col = vec3(.0030, .0038, .0062) * (.7 + .6 * abs(vN.x)) + uMid * .07 + uHor * .012;
    if (vKind < .5) {
      // rooms are let in runs: a few bays share a light, most floors are dark, some offices are lit from end to end
      float room = hash(vec2(floor(id.x / mix(2., 5., office)) + side * 31., id.y)), fl = hash(vec2(3., id.y)), late = step(.86, fl) * office, dens = mix(.24, .17, office) + .14 * fract(vRnd * 5.3);
      float on = max(step(1. - dens, room), late * step(.12, room)), px = 1. - smoothstep(.5, 1.6, fw.x), py = 1. - smoothstep(.55, 1.3, fw.y);
      float vx = mix(.72, pane(g.x, .1, mix(.62, .94, office), fw.x), px), vy = mix(mix(.42, .3, office), pane(g.y, .32, mix(.74, .62, office), fw.y), py), a = mix(dens + .1 * office, on * (.35 + .75 * hash(id + 9.)), min(px + .25, 1.) * py);
      vec3 tint = mix(vec3(1., .66, .34), vec3(.74, .88, 1.08), step(.45, fract(vRnd * 3.1 + room * .42))); tint = mix(tint, vec3(1., .82, .6), .25);
      col += tint * a * vx * vy * .85 * uWin * (1. - up); col *= 1. - .25 * step(.94, fract(g.y / 12.)) * (1. - up);
      col += vec3(.05, .026, .010) * exp(-vP.y * .06) * (1. - up);                                  // street light on the lowest floors
    } else if (vKind > 1.5 && vKind < 2.5) {
      vec2 q = vec2(vP.z * .16, vTop); float b = floor(q.x), k = smoothstep(.3, .7, fract(q.x)); vec3 A = .5 + .5 * cos(6.28 * (vec3(0., .33, .62) + hash(vec2(b, 1.)))), B = .5 + .5 * cos(6.28 * (vec3(0., .33, .62) + hash(vec2(b + 1., 1.))));
      col = mix(mix(A, B, k), vec3(.9, .95, 1.), .25) * (.10 + .22 * smoothstep(0., .3, q.y) * smoothstep(1., .7, q.y)) * step(.5, abs(vN.x)) * uWin;
    } else if (vKind > 2.5) col = mix(col * .7, col + vec3(1., .7, .42) * step(.9, hash(id)) * pane(g.x, .2, .8, fw.x) * pane(g.y, .3, .7, fw.y) * .16 * uWin, 1. - up);
    // haze: thicker low down, so the feet of far towers dissolve first
    float low = 1. + .45 * exp(-max(0., vW.y - cameraPosition.y + uLow) * .022), fog = 1. - exp(-pow(dist * uFog * .98 * low, 1.9)); vec3 dir = (vW - cameraPosition) / dist;
    gl_FragColor = vec4(air(col, dist, vec3(dir.x, max(0., dir.y), dir.z), fog, 1.), 1.);
  }`;

const CITY_FS = /* glsl */`
  precision highp float; varying vec3 vW; uniform vec2 uOff; uniform float uFog, uWin, uWater, uLow; ${SKY}
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float line(float x, float w, float fw) { float k = max(w, fw * .7); return (1. - smoothstep(k * .5, k, abs(x))) * w / k; }
  // Waves tile over 4096 m, the same distance after which the floor's own coordinates start again.
  float wave(vec2 p, float n) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 a = mod(i, n), b = mod(i + 1., n); return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y); }
  float swell(vec2 p, float far) { return wave(p / 16. + uTime * .11, 256.) * 1.4 + wave(p / 8. - uTime * vec2(.21, .13), 512.) * .8 + wave(p / 2. + uTime * vec2(.5, -.4), 2048.) * .24 * far; }
  vec3 bay(vec2 p, vec3 v) {
    float dist = length(v), far = exp(-dist * .006); vec3 dir = v / dist; float h = swell(p, far); vec2 g = vec2(swell(p + vec2(1., 0.), far) - h, swell(p + vec2(0., 1.), far) - h) * mix(.16, .62, far);
    vec3 n = normalize(vec3(-g.x, 1., -g.y)), r = reflect(dir, n); r.y = abs(r.y); float fr = .03 + .97 * pow(1. - max(0., dot(-dir, n)), 5.);
    // the far shore's windows, dock lights and signs, pulled into long broken streaks
    float az = atan(r.x, -r.z) * 57.3 + g.x * 5.; vec3 c = skyCol(r) * 1.25; float low = exp(-r.y * 7.);
    for (int i = 0; i < 2; i++) { float x = az * (i == 0 ? .9 : 2.3), id = floor(x), k = hash(vec2(id, float(i) + 3.)), on = step(.42, k) * exp(-pow((fract(x) - .5) * 3.6, 2.)); vec3 t = k > .93 ? vec3(1., .12, .2) : k > .87 ? vec3(.2, .5, 1.) : mix(vec3(1., .55, .2), vec3(.85, .93, 1.), step(.68, k)); c += t * on * low * (.08 + .5 * fract(k * 17.) * fract(k * 17.)) * (.35 + .65 * smoothstep(-.2, .35, g.y + g.x)) * exp(-dist * .00045); }
    return vec3(.0016, .0036, .0062) + c * fr;
  }
  void main() {
    vec2 p = vW.xz + uOff; vec2 g = p / 64., fw = fwidth(p), b = mod(p + 32., 64.) - 32., id = mod(floor((p + 32.) / 64.), 64.);
    float street = line(b.x, 2.4, fw.x) + line(b.y, 2.4, fw.y); vec2 dq = mod(p, 16.) - 8.;
    float bulbs = line(b.x, 3., fw.x) * line(dq.y, 2., fw.y) * 4. + line(b.y, 3., fw.y) * line(dq.x, 2., fw.x) * 4.;
    vec2 wq = mod(p, 8.) - 4.; float wins = line(wq.x, 1.2, fw.x) * line(wq.y, 1.2, fw.y) * step(.8, hash(mod(floor(p / 8.), 512.)));
    vec3 c = vec3(.004, .005, .008) + vec3(1., .5, .16) * (street * .10 + bulbs * .35) + mix(vec3(1., .7, .4), vec3(.7, .85, 1.), hash(id)) * wins * .55;
    // elevated ribbons snaking through the blocks
    float r1 = p.x * .6 + p.y * .8 + sin(p.y * .0061359 * 2.) * 60.; float rb = mod(r1, 819.2) - 409.6; c += vec3(1., .45, .12) * line(rb - 9., 1.6, fw.x + fw.y) * .8 + vec3(.9, .95, 1.) * line(rb + 9., 1.6, fw.x + fw.y) * .5 + vec3(.02, .013, .01) * line(rb, 18., fw.x + fw.y);
    vec3 v = vW - cameraPosition; float fog = 1. - exp(-pow(length(v) * uFog * mix(1.3, .8, uWater), 2.)); vec3 dir = normalize(v); c *= uWin * mix(.12, 1., smoothstep(3., 16., uLow)); if (uWater > 0.) c = mix(c, bay(p, v), uWater);
    gl_FragColor = vec4(mix(c, skyCol(vec3(dir.x, 0., dir.z)), fog), 1.);
  }`;

const SKY_FS = /* glsl */`
  precision highp float; varying vec3 v; uniform float uWin; ${SKY}
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  // One ring of far towers. Returns coverage in a; windows and beacons in rgb.
  vec4 ring(float az, float h, float n, float hi, float sd, float dim) {
    float x = az * n, id = floor(x), fx = fract(x), r = hash(vec2(id, sd)), cl = .35 + .65 * noise(vec2(id * .09, sd * 3.)), top = hi * (.22 + .78 * r * r) * cl, gap = step(.06, fx) * step(fx, .72 + .28 * hash(vec2(id, sd + 4.)));
    float fw = fwidth(h) + 1e-5, crown = top * (1. - .22 * step(.62, hash(vec2(id, sd + 6.))) * step(.22, abs(fx - .42))), in1 = (1. - smoothstep(crown - fw, crown + fw, h)) * gap; vec2 w = vec2(fx * 5., h * 620.), wid = floor(w), wf = fract(w); vec2 fz = fwidth(w); float ok = 1. - smoothstep(.4, 1.1, max(min(fz.x, 9.), fz.y));
    float on = step(.7, hash(wid + id * 7.3)) * step(.2, wf.x) * step(.3, wf.y); vec3 tint = mix(vec3(1., .6, .28), vec3(.75, .88, 1.1), step(.55, hash(vec2(id, sd + 9.))));
    vec3 c = tint * mix(.075, on * .34, ok) * dim; float bx = (fx - .4) * 4. / n * 6.283, by = h - top - .0012, bk = step(.62, r) * pow(.5 + .5 * sin(uTime * 2.2 + r * 40.), 5.);
    float dot1 = exp(-(bx * bx * .06 + by * by) * 7e5) * bk; return vec4(c * in1 + vec3(3., .12, .05) * dot1, max(in1, dot1));
  }
  void main() {
    vec3 n = normalize(v); float h = n.y; vec3 c = skyCol(n); float az = atan(n.x, -n.z) / 6.2831853 + .5;
    // low cloud, lit from underneath
    vec2 cp = n.xz / (h + .16) * 1.3; float cl = smoothstep(.45, .95, noise(cp * 1.1) * .6 + noise(cp * 2.7 + 4.) * .28 + noise(cp * 7.) * .12) * smoothstep(.02, .12, h) * smoothstep(.75, .15, h); c += (uHor * .30 + uMid * .25) * cl;
    vec2 st = vec2(az * 900., h * 280.); float star = hash(floor(st)); c += vec3(.8, .9, 1.) * step(.9975, star) * smoothstep(.45, .0, length(fract(st) - .5)) * .10 * smoothstep(.2, .6, h) * uWin;
    if (h < .2) {
      vec3 sky = c; float sink = smoothstep(.0, .05, h); vec4 a = ring(az, h, 520., .058, 1., .35); c = mix(c, sky * mix(.92, .62, sink) + a.rgb * uWin * sink, a.a);
      vec4 b = ring(az + .013, h, 300., .046, 2., .6); c = mix(c, sky * mix(.8, .36, sink) + b.rgb * uWin * (.35 + .65 * sink), b.a);
      // one lattice broadcast tower, lit orange
      float tx = (az - .565) * 6.2831853, th = h / .165, tw = .017 * pow(max(0., 1. - th), 1.7) + .0011; float body = step(th, 1.) * step(0., h) * smoothstep(tw + fwidth(tx), tw, abs(tx));
      float lat = .55 + .45 * step(.5, fract(th * 26. + abs(tx) / tw)) * step(.25, abs(tx) / tw), deck = step(abs(th - .43), .018) + step(abs(th - .72), .01); c = mix(c, vec3(1.15, .36, .07) * (lat * .42 + deck * .7) * (1.1 - th * .4) * max(.5, uWin) * .8, body * step(h, .165));
      c += vec3(.10, .032, .008) * exp(-(tx * tx * 160. + pow((h - .07) * 11., 2.))) * smoothstep(.2, .11, h);
    }
    gl_FragColor = vec4(c, 1.);
  }`;

// --- buildings right beside the road, seen from a few metres ------------------------
const FRONT_VS = /* glsl */`
  attribute vec4 aAt; attribute vec3 aTint; varying vec3 vP, vN, vW, vS, vL; flat varying float vRnd, vKind, vArt, vSty, vUp; varying vec2 vU;
  void main() {
    vSty = aTint.x; vUp = aAt.z; vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vP = position * vS; vN = normal; vRnd = aAt.w; vKind = aTint.y; vArt = aTint.z;
    vU = abs(normal.x) > .5 ? vec2(.5 - position.z * sign(normal.x) , position.y) : vec2(.5 + position.x * sign(normal.z), position.y);
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; mat3 m3 = mat3(modelMatrix * instanceMatrix); vec3 see = w.xyz - cameraPosition; vL = vec3(dot(normalize(m3[0]), see), dot(normalize(m3[1]), see), dot(normalize(m3[2]), see)); gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRONT_FS = /* glsl */`
  precision highp float; varying vec3 vP, vN, vW, vS, vL; flat varying float vRnd, vKind, vArt, vSty, vUp; varying vec2 vU; uniform float uFog, uWin, uSmear, uLow; uniform sampler2D uAds, uConA; ${SKY}
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21) + vRnd * 7.); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
  float pane(float x, float a, float b, float w) { w = max(w, .001); float f = fract(x); return clamp(min(f + w * .5, b) - max(f - w * .5, a), 0., w) / w; }
  // A room behind a pane, worked out per pixel: p where the eye meets the glass, v the way it looks (along, up, in), R the room's width, height, depth.
  vec3 inside(vec2 p, vec3 v, vec3 R, float id, vec3 warm, float full) {
    v.z = max(v.z, .02); vec3 t3 = vec3((v.x > 0. ? R.x - p.x : p.x) / max(abs(v.x), 1e-3), (v.y > 0. ? R.y - p.y : p.y) / max(abs(v.y), 1e-3), R.z / v.z); float t = min(t3.x, min(t3.y, t3.z)); vec3 h = vec3(p, 0.) + v * t, c;
    vec2 e = fwidth(p) * 2. + .02; float dark = exp(-h.z * .10);
    if (t == t3.y) { if (v.y > 0.) { float row = abs(fract(h.x / 1.5) - .5) * 1.5, l = 1. - smoothstep(.10, .10 + e.x * 2., row); l *= step(.22, fract(h.z / 1.6)); c = warm * (.42 + 2.1 * l); } else c = warm * vec3(.20, .17, .15) * (.8 + .4 * step(.5, fract(h.x * .8 + step(.5, fract(h.z * .4)) * .5))); }
    else {
      vec2 q = t == t3.z ? h.xy : h.zy; float sh = q.y / .46, cell = q.x / .28; vec2 id2 = vec2(floor(cell), floor(sh)); float k = hash(id2 + id * 13.), k2 = hash(id2 * 1.7 + id * 29.), board = smoothstep(.10, .05, fract(sh)); vec3 g = .5 + .5 * cos(6.2832 * (fract(id * .737) + (k - .5) * .34 + vec3(0., .33, .62))); float tallness = step(fract(sh), .35 + .55 * k2) * step(.1, fract(cell)) * step(q.y, 2.3);
      float wq = t == t3.z ? R.x : R.z, cone = (fract(q.x / 1.5) - .5) * 1.5, down = R.y - q.y, ao = smoothstep(-.1, .7, min(q.x, wq - q.x)) * smoothstep(-.3, .5, q.y); vec3 wall = warm * (.20 + .62 * exp(-pow(cone / (.16 + .30 * down), 2.)) * exp(-down * .55) + .10 * step(2.5, q.y)) * (.45 + .55 * ao) * mix(vec3(1.), .55 + .5 * vec3(hash(vec2(id, 31.)), hash(vec2(id, 32.)), hash(vec2(id, 33.))), .35); c = mix(wall, mix(g, vec3(dot(g, vec3(.33))), .58 + .34 * k2) * warm * (.18 + .55 * k2), tallness * full); c = mix(c, warm * .8, board * step(q.y, 2.4) * full);
      float poster = step(.55, hash(vec2(id, 7.))) * step(abs(q.x - R.x * .5), .9) * step(abs(q.y - 1.6), .65) * step(t3.z, t); vec3 pc = mix(vec3(.62, .56, .46), vec3(.20, .24, .30), hash(vec2(id, 41.))); pc = mix(pc, mix(vec3(.42, .14, .10), vec3(.80, .77, .70), hash(vec2(id, 43.))), step(length((q - vec2(R.x * .5, 1.7)) * vec2(1., 1.2)), .34)); c = mix(c, warm * pc * .8, poster * .9);
    }
    // someone's counter in the middle of the shop
    float tc = (R.z * .45) / v.z; vec2 qc = p + v.xy * tc; if (tc < t && qc.y < .98 && abs(qc.x - R.x * .42) < R.x * .24) c = warm * (qc.y > .92 ? .9 : .26 + .1 * hash(vec2(floor(qc.x * 3.), id)));
    // two people looking around, one nearer the window than the other
    for (int n = 0; n < 2; n++) { float tn = (R.z * (n == 0 ? .24 : .68)) / v.z; vec2 b = p + v.xy * tn - vec2(R.x * (.14 + .72 * hash(vec2(id, 3. + float(n)))), 0.); if (tn > t || hash(vec2(id, 9. + float(n))) < .45) continue; float tallp = 1.60 + .2 * hash(vec2(id, 5.)), body = step(abs(b.x), .20 - .07 * smoothstep(1.0, .2, b.y) - .10 * smoothstep(tallp - .34, tallp - .24, b.y)) * step(b.y, tallp - .22), head = step(length((b - vec2(0., tallp - .12)) * vec2(1.25, 1.)), .125); vec3 cl = .06 + .16 * vec3(hash(vec2(id, 21.)), hash(vec2(id, 22.)), hash(vec2(id, 23.))); if (body + head > 0.) c = warm * mix(cl * (.7 + .6 * smoothstep(.2, 1.5, b.y)), vec3(.10, .075, .06), head); }
    return c * dark;
  }
  // Outer walls: grey tile, white panel, brown brick, bare concrete, black metal, beige tile, blue-grey tile, white tile.
  vec3 cladding(float k) { return k < .5 ? vec3(.078, .077, .074) : k < 1.5 ? vec3(.130, .128, .120) : k < 2.5 ? vec3(.078, .050, .036) : k < 3.5 ? vec3(.090, .089, .084) : k < 4.5 ? vec3(.022, .023, .026) : k < 5.5 ? vec3(.118, .103, .080) : k < 6.5 ? vec3(.050, .058, .068) : vec3(.158, .158, .152); }
  // Cloth, wood and painted steel for awnings, canopies and frames.
  vec3 paintOf(float k) { return k < .5 ? vec3(.030, .027, .024) : k < 1.5 ? vec3(.022, .050, .036) : k < 2.5 ? vec3(.085, .022, .018) : k < 3.5 ? vec3(.020, .030, .058) : k < 4.5 ? vec3(.150, .130, .095) : k < 5.5 ? vec3(.070, .073, .076) : k < 6.5 ? vec3(.105, .102, .096) : vec3(.072, .044, .024); }
  void main() {
    float side = step(.5, abs(vN.x)), up = step(.5, abs(vN.y)), dist = length(vW - cameraPosition); vec3 see = normalize(side > .5 ? vec3(vL.z, vL.y, -vL.x * sign(vN.x)) : vec3(vL.x, vL.y, -vL.z * sign(vN.z))); vec3 dir = (vW - cameraPosition) / dist; vec2 u = vec2(side > .5 ? vP.z + vS.z * .5 : vP.x + vS.x * .5, vP.y), wide = vec2(side > .5 ? vS.z : vS.x, vS.y);
    // light from the lamps and shop windows below, thinning out up the wall; yr is height over the road
    float yr = vP.y + vUp; vec3 street = mix(vec3(.215, .215, .245), vec3(.26, .215, .165), step(.45, fract(vRnd * 3.3))) * (.16 + .84 * exp(-max(0., yr - 3.) * .075)); vec3 col;
    if (vKind > 1.5 && vKind < 3.5) {
      // lit screens (2) and light boxes (3), each as bright as it was built to be. For the pictures see adverts.js
      vec2 q = clamp(vU, .006, .994), g; float pw = .125; if (vArt < 15.5) { float r = floor(vArt / 4.); g = vec2((mod(vArt, 4.) + q.x) * .125, 1. - (r + 1. - q.y) * .125); } else if (vArt < 31.5) { g = vec2((vArt - 16. + q.x) * .03125, .5 - (1. - q.y) * .25); pw = .031; } else if (vArt < 35.5) g = vec2((vArt - 32. + q.x) * .125, q.y * .25); else if (vArt < 71.5) { float a = vArt - 40.; g = vec2(.5 + (mod(a, 4.) + q.x) * .125, 1. - (floor(a / 4.) + 1. - q.y) * .0625); } else { float a = vArt - 72.; g = vec2(.5 + (mod(a, 8.) + q.x) * .0625, .5 - (floor(a / 8.) + 1. - q.y) * .125); pw = .0625; }
      vec2 gx = dFdx(g), gy = dFdy(g); if (side > .5) gx.x += uSmear * .35 / wide.x * pw; vec3 t = textureGrad(uAds, g, gx * .7, gy * .7).rgb; vec2 fr = min(u, wide - u);
      if (vKind < 2.5) { vec2 lp = fract(u * 14.) - .5, lf = fwidth(u * 14.); t *= mix(1., 1.35 * smoothstep(.55, .25, length(lp)), clamp(1.4 - max(lf.x, lf.y) * 3.6, 0., 1.)) * (.92 + .08 * sin(uTime * 1.7 + vRnd * 40.)) * step(.12, min(fr.x, fr.y)); }
      else { float rim = smoothstep(.02, .05, min(fr.x, fr.y)); t *= mix(.25, 1., rim) * (.78 + .30 * smoothstep(.0, .5, fr.x / wide.x) * smoothstep(.0, .5, fr.y / wide.y)); }      // tubes inside a box light its middle best
      float thin = step(min(wide.x, wide.y), .6) * step(side, .5) * step(1.2, wide.y); col = t * (vSty * .46 * uWin + street * .30) * (1. - up) + vec3(.004) * street; if (up > .5) col = vec3(.02) * street;
    } else if (vKind > 3.5 && vKind < 4.5) col = vec3(.020, .021, .023) * street + uMid * .05;
    else if (vKind > 6.5) { vec3 p = paintOf(vSty); float wv = texture2D(uConA, u * .5 + vRnd).r; col = p * (street * (1.4 + .5 * step(.5, vN.y)) + uMid) * (.6 + .8 * wv); if (vN.y < -.5) col += p * vec3(1., .82, .58) * .9 * exp(-max(0., yr - 3.) * .4); }
    else if (vKind > 5.5) {
      // --- one shop, lobby or shutter at street level. vArt: 0 convenience store, 1 lobby, 2 eatery, 3 shut, 4 clothes, 5 office or clinic, 6 garage, 7 dark for the night
      float art = mod(vArt, 10.), x = u.x, y = vP.y, H = vS.y, W = wide.x, id = floor(vRnd * 97.), wx = fwidth(x) + uSmear * .5 * side, wy = fwidth(y), n1 = clamp(1.5 - max(wx, wy) * 2.2, 0., 1.), k = fract(vRnd * 41.3), k2 = fract(vRnd * 17.9); vec3 wall = cladding(vSty) * (.55 + .9 * texture2D(uConA, u * .21 + vRnd).r);
      vec3 cool = vec3(.84, .95, 1.04), warm = vec3(1.08, .78, .46), white = vec3(1.04, .94, .80), tone = art < .5 ? cool : art < 2.5 ? warm : art < 4.5 ? white : mix(cool, white, k);
      if (up > .5 || (side < .5 && vArt < 9.5)) col = wall * street * (1. + .8 * up);
      else {
        float head = H - .62, foot = .10, full = art < .5 ? 1. : art > 3.5 && art < 4.5 ? step(.55, k) * .9 : step(.4, k), lux = art < .5 ? .62 : art < 1.5 ? .20 : art < 2.5 ? .34 : art < 4.5 ? .50 : .26; lux *= 1.05 + .6 * k2; if (side < .5) { id += 3.; }
        vec3 rm = tone * mix(vec3(.5), inside(vec2(x, y), see, vec3(W, head + .3, 4. + 3. * k), id, vec3(1.), full), n1) * lux, shine = (street * .10 + vec3(.012)) * pow(1. - max(see.z, 0.), 3.); vec3 dull = wall * street * 1.25;
        float bay = W / max(1., floor(W / (art < .5 ? 1.6 : 1.15 + k))), mull = 1. - smoothstep(.028, .028 + wx, bay * .5 - abs(fract(x / bay) - .5) * bay), pane1 = smoothstep(foot - wy, foot + wy, y) * (1. - smoothstep(head - wy, head + wy, y)) * smoothstep(.10, .10 + wx, min(x, W - x)); vec3 frame = vec3(.022, .021, .020) * street * 2.;
        if (art < .5) { col = mix(dull, mix(rm + shine, frame, mull), pane1); float low = step(y, 1.05) * step(.22, y); col = mix(col, col * .45 + .10 * tone * hash(vec2(floor(x / .55), id)), low * pane1 * .8 * n1); }
        else if (art < 1.5) { float c = W * (.3 + .4 * k), dw = min(.95, W * .32), door = smoothstep(dw + wx, dw - wx, abs(x - c)) * (1. - smoothstep(2.35 - wy, 2.35 + wy, y)); vec3 stone = dull * (.8 + .25 * step(.5, fract(floor(y / .6) * .5 + floor(x / .9) * .5))); for (int j = -1; j < 2; j += 2) { vec2 l = vec2(x - c - float(j) * (dw + .45), y - 1.95); stone += wall * warm * 1.9 * exp(-abs(l.x) * 5. - abs(l.y) * 1.3) + warm * .9 * step(abs(l.x), .05) * step(abs(l.y), .16); } col = mix(stone, rm * 1.7 + shine, door); }
        else if (art < 2.5) { float lat = pane(x * 7., .0, .42, wx * 7.), c = W * (.35 + .3 * k), dw = min(1., W * .3), door = smoothstep(dw + wx, dw - wx, abs(x - c)); vec3 wood = vec3(.075, .044, .024) * street * 1.6; col = mix(dull * .6, mix(rm * .9, wood, lat * (1. - door)), pane1 * smoothstep(.65, .7, y + door)); if (y < .68 && door < .5) col = wood * .8;
          float cloth = door * smoothstep(1.45, 1.5, y) * (1. - smoothstep(2.05, 2.1, y)) * (1. - .8 * smoothstep(.03 + wx, .01, abs(fract((x - c) / dw * 1.5) - .5) * dw / 1.5 * 0. + abs(fract((x - c + dw) / (dw * .5)) - .5) * dw * .5 - dw * .25 + .015)); vec3 dye = k2 < .4 ? vec3(.030, .045, .100) : k2 < .7 ? vec3(.12, .025, .018) : vec3(.15, .135, .10); col = mix(col, dye * (street + warm * .8), cloth); }
        else if (art < 3.5) { float s1 = .5 + .5 * sin(y * 52.); col = mix(dull, vec3(.085, .087, .088) * street * mix(1., .55 + .8 * s1, n1) * (.7 + .5 * k), pane1); }
        else if (art < 4.5) { float mu = mull * step(.35, k); col = mix(vec3(.030, .029, .028) * street, mix(rm + shine, frame, mu), pane1); }
        else if (art < 5.5) { float fz = smoothstep(1.5, 1.35, y), poster = step(.62, hash(vec2(floor(x / .7), id))) * step(abs(fract(x / .7) - .5), .36) * step(abs(y - 1.75), .30); vec3 gl = mix(rm + shine, tone * .10, fz * .8); gl = mix(gl, mix(vec3(.5, .47, .42), vec3(.25, .32, .36), hash(vec2(floor(x / .7), 5.))) * .34, poster * n1); col = mix(dull, mix(gl, frame, mull), pane1); }
        else if (art < 6.5) { vec3 v = vec3(.05, .049, .046) * (.25 + street) * exp(-max(0., 2.8 - y) * .3), l = vec3(.9, .95, 1.) * smoothstep(.05, .02, abs(y - head + .35)) * step(.25, abs(fract(x / 2.4) - .5)) * .5; float stripe1 = step(.5, fract((x + y) * 3.)), bar = step(min(x, W - x), .22) * step(y, 1.2); col = mix(dull, v + l, pane1); col = mix(col, mix(vec3(.30, .20, .02), vec3(.02), stripe1) * street * 2.4, bar); }
        else col = mix(dull, mix(rm * .05 + shine * 2. + street * .012, frame, mull), pane1);
      }
    } else {
      // --- upper floors. vSty = wall + 8 * windows (0 ribbon, 1 punched, 2 balconies, 3 curtain wall, 4 blank with one column, 5 fins), vArt: how many rooms in a hundred are lit
      float wk = mod(vSty, 8.), win = floor(vSty / 8. + .01), lit = vArt * .01, gable = 1. - side; if (gable > .5 && win != 3.) win = 4.;
      float floorH = 3.05 + .75 * fract(vRnd * 23.1), bay = win < .5 ? 1.8 : win < 1.5 ? 2.1 + fract(vRnd * 7.7) : win < 2.5 ? 2.9 : win < 3.5 ? 1.35 + .5 * fract(vRnd * 5.9) : win < 4.5 ? 2.2 : .85; bay = wide.x / max(1., floor(wide.x / bay + .3));
      vec2 g = vec2(u.x / bay, (u.y + .15) / floorH), id = floor(g), fw = fwidth(g) + 1e-4; if (side > .5) fw.x += uSmear * .5 / bay; float fy = fract(g.y), fx = fract(g.x);
      vec2 lo = win < .5 ? vec2(.015, .36) : win < 1.5 ? vec2(.20, .32) : win < 2.5 ? vec2(.05, .34) : win < 3.5 ? vec2(.03, .05) : win < 4.5 ? vec2(.30, .42) : vec2(.24, .06), hi = win < .5 ? vec2(.985, .80) : win < 1.5 ? vec2(.80, .78) : win < 2.5 ? vec2(.95, .86) : win < 3.5 ? vec2(.97, .97) : win < 4.5 ? vec2(.66, .70) : vec2(.78, .95);
      float px = clamp(1.7 - fw.x * 1.1, 0., 1.), py = clamp(1.7 - fw.y * 1.1, 0., 1.), n1 = min(px, py), mask = mix(hi.x - lo.x, pane(g.x, lo.x, hi.x, fw.x), px) * mix(hi.y - lo.y, pane(g.y, lo.y, hi.y, fw.y), py);
      if (win > 3.5 && win < 4.5) mask *= step(abs(id.x - floor(hash(vec2(7., vRnd)) * wide.x / bay)), .5) * step(.25, hash(vec2(id.y, 2.)));
      float run1 = win < .5 || win > 2.5 ? 3. : 1., room = hash(vec2(floor(id.x / run1) + side * 31. + step(0., vN.z) * 11., id.y)), late = step(1. - lit * .55, hash(vec2(3., id.y))), on = max(step(1. - lit * .75, room), late * step(.25, room)) * (.30 + .70 * hash(id + 9.)); on = mix(lit * .62, on, n1 * .85 + .15);
      // homes are lit warm, offices cool, and every tenant a little differently
      float home = step(1.5, win) * step(win, 2.5), hue = fract(vRnd * 5.1 + room * .37); vec3 tint = mix(vec3(.82, .95, 1.06), vec3(1.05, .93, .76), smoothstep(.35, .65, hue)); tint = mix(tint, vec3(1.08, .76, .44), home * step(.25, hue));
      float ww = bay * run1, blind = hash(id * 1.7 + 3.); vec3 rm = inside(vec2(mod(u.x, ww), fy * floorH), see, vec3(ww, floorH - .3, 4.5), hash(vec2(floor(u.x / ww), id.y)), vec3(1.), .45) * 1.25; float lum = mix(.42, dot(rm, vec3(.333)), clamp(1.5 - max(fw.x, fw.y) * 2.2, 0., 1.)), curtain = home > .5 ? step(.35, blind) : step(.70, blind) * step(.30 + .5 * fract(blind * 9.), fy); lum = mix(lum, .34, curtain);
      float dirt = texture2D(uConA, vec2(u.x * .19 + vRnd, u.y * .017)).r * .55 + texture2D(uConA, u * .09 + vRnd).r * .45; vec3 wall = cladding(wk) * mix(.45, 1.15, smoothstep(.36, .58, dirt)) * (.75 + .5 * texture2D(uConA, u * .33 + vRnd).r);
      float seam = max(smoothstep(.022 + fw.y, .008, fy) * py, smoothstep(.018 + fw.x, .006, min(fx, 1. - fx)) * px * step(.5, mod(wk, 2.))); wall *= 1. - .5 * seam;
      // darker walls that fall into shade between the lamps, with a shadow under every floor
      vec3 face = wall * (street + uMid * 1.4 + uHor * .2) * mix(.66, .40, smoothstep(5., 26., yr)) * (1. - .42 * smoothstep(.74, .99, fy) * py) * (.72 + .28 * soft(u * .11));
      // glass set 25 cm back: from an angle you see the side of the opening first
      vec2 back1 = clamp(see.xy / max(see.z, .12), -3., 3.) * (win > 2.5 && win < 3.5 ? .07 : .25) / vec2(bay, floorH), at1 = vec2(fx, fy) + back1; float glassIn = smoothstep(lo.x - fw.x, lo.x + fw.x, at1.x) * smoothstep(hi.x + fw.x, hi.x - fw.x, at1.x) * smoothstep(lo.y - fw.y, lo.y + fw.y, at1.y) * smoothstep(hi.y + fw.y, hi.y - fw.y, at1.y), reveal = mask * (1. - glassIn) * n1;
      // the slab over a balcony throws the back wall into shade; its rail is frosted glass or bars
      if (win > 1.5 && win < 2.5) { float back = smoothstep(.34, .40, fy); face *= mix(1., .38, back); float rail1 = step(fy, .33) * step(.05, fy), bars = fract(vRnd * 31.) > .5 ? .55 + .45 * pane(u.x * 8., .0, .3, fwidth(u.x) * 8. + uSmear * 4. * side) : 1.15; face = mix(face, face * bars, rail1); float unit = step(abs(fx - .82), .12) * step(fy, .55) * step(.33, fy) * step(.4, hash(id + 5.)); face = mix(face, vec3(.13) * street * .6, unit * n1); }
      if (win > 4.5) face *= .55 + .9 * smoothstep(.2, .05, min(fx, 1. - fx));
      // windows with nobody in are not black: they hold a little of the sky and the street
      float fr1 = .06 + .94 * pow(1. - abs(dot(dir, normalize(vec3(side * dir.x, 0., (1. - side) * dir.z) + 1e-5))), 4.); vec3 dark1 = vec3(.0035, .0042, .0056) + street * .010 + (uHor * .55 + uMid) * fr1; float drawn = step(.55, blind) * step(fy, 1.) * .012; dark1 += drawn * (street + .02);
      float mullion = (win < .5 || win > 2.5) && win < 3.5 ? 0. : smoothstep(.025 + fw.x, .012, abs(fx - (lo.x + hi.x) * .5)) * px; vec3 lamp = tint * lum * on * mix(.34, .28, step(2.5, win)) * uWin;
      col = mix(face, (dark1 + lamp) * (1. - .8 * mullion), mask); col = mix(col, wall * (street * .22 + uMid * .5) + lamp * .10, reveal); col += wall * tint * on * smoothstep(.36, .10, fy) * step(win, 1.5) * .35 * uWin * py;
      float cap = smoothstep(.55, .50, wide.y - u.y); col = mix(col, cladding(wk) * .8 * (street + uMid * 1.8 + uHor * .3), cap); if (up > .5) col = vec3(.030) * (uMid * 3. + uHor * .4) + vec3(.004); if (vN.y < -.5) col = cladding(wk) * (street * .8 + vec3(.10, .085, .06));
    }
    if (vUp < 1.) col *= mix(1., mix(.34, 1., smoothstep(-.1, 1.1, yr - .18)), vKind > 1.5 && vKind < 3.5 ? 0. : .85);      // dark where the wall meets the ground
    float fog = 1. - exp(-pow(dist * uFog * (vKind > .5 ? 1.05 : 1.45), 1.75)); gl_FragColor = vec4(air(col, dist, vec3(dir.x, max(0., dir.y), dir.z), fog, 1.), 1.);
  }`;

// --- lit air under the lamps, and the dark under what stands on the pavement -------
/** One soft shaft and one halo for each lamp: [across, height, half width at the lamp, half width at the end, length, halo, strength]. Quads that turn toward the eye. */
function shaftKit(list) {
  const pos = [], at = [], fx = [], ix = []; for (const [x, y, w0, w1, len, halo, k] of list) for (const h of [0, 1]) { const b = pos.length / 3; for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(u, v, h); at.push(x, y, w0, w1); fx.push(len, halo, k); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aLamp', new THREE.Float32BufferAttribute(at, 4)); g.setAttribute('aCone', new THREE.Float32BufferAttribute(fx, 3)); g.setIndex(ix); return g;
}
const SHAFT_VS = /* glsl */`
  attribute vec4 aAt, aLamp; attribute vec3 aCone; uniform sampler2D uLamps; uniform float uFog, uRain; varying vec2 vQ; varying vec3 vL; flat varying vec4 vS; varying vec3 vP;
  void main() {
    mat4 M = modelMatrix * instanceMatrix; vec3 c = (M * vec4(aLamp.xy, 0., 1.)).xyz, e = c - cameraPosition; float dist = length(e), halo = position.z; vec4 L = texelFetch(uLamps, ivec2(int(aAt.x / ${f(P.CELL)}), 0), 0); vec3 p;
    vS = vec4(aLamp.z, aLamp.w, aCone.x, halo); float k = aCone.z * (1. + .5 * uRain);
    if (halo > .5) { vec3 f = e / dist, r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f); float R = aCone.y * (1. + dist * .004); vQ = vec2(position.x, position.y * 2. - 1.); p = c + (r * vQ.x + u * vQ.y) * R - f * .5; k *= smoothstep(2., 9., dist) * exp(-dist * .0035); }
    else { vec2 r = normalize(vec2(-e.z, e.x)); float w = mix(aLamp.z, aLamp.w, 1.) * 1.5; p = c; p.xz += r * position.x * w; p.y -= position.y * aCone.x; vQ = vec2(position.x * w, position.y); k *= smoothstep(3., 13., length(e.xz)) * exp(-dist * .0042); }      // fades as you ride through it, and into the distance
    vP = p; vL = L.rgb * k; gl_Position = k * max(L.r, L.g) < 1e-4 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;
const SHAFT_FS = /* glsl */`
  precision highp float; varying vec2 vQ; varying vec3 vL, vP; flat varying vec4 vS; uniform float uTime; uniform vec2 uOff;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  void main() {
    float a; if (vS.w > .5) { float r = length(vQ); a = r > 1. ? 0. : (exp(-r * 5.) + .25 * exp(-r * r * 9.)) * (1. - r) * (1. - r); }
    else { float y = vQ.y, w = mix(vS.x, vS.y, y), x = vQ.x / w; a = exp(-x * x * 2.6) * smoothstep(0., .03, y) * pow(max(1. - y, 0.), 1.6) * vS.x * 2.2 / (vS.x + w * .9); float n = noise(vec2(vQ.x * .9 + vP.y * .3, vP.y * .8 + uTime * .16)) * .6 + noise(vec2(vQ.x * 2.3 - uTime * .2, vP.y * 2.1)) * .4; a *= .62 + .76 * n; }
    gl_FragColor = vec4(vL * a, 0.);
  }`;
/** The dark under a thing on the pavement: [half width, half length] in metres. */
const FEET = { vend0: [0.62, 0.78], vend1: [0.62, 0.78], vend2: [0.62, 0.78], stand: [0.42, 0.34], cycle: [0.95, 0.30], planter: [0.42, 0.68], cabinet: [0.42, 0.68], bollard: [0.20, 0.20], crosspole: [0.26, 0.26], tree: [0.62, 0.62] };
const FOOT_VS = 'attribute vec4 aAt; varying vec2 q; varying float far; void main() { q = position.xz / vec2(length(position.x) > 0. ? abs(position.x) : 1., length(position.z) > 0. ? abs(position.z) : 1.); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); far = smoothstep(150., 60., length(w.xyz - cameraPosition)); gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z -= .0004 * gl_Position.w; }';
const FOOT_FS = 'precision highp float; varying vec2 q; varying float far; void main() { vec2 a = 1. - smoothstep(.45, 1., abs(q)); float k = a.x * a.y; if (far < .01) discard; gl_FragColor = vec4(0., 0., 0., k * .72 * far); }';
const footKit = ([x, z]) => { const g = new THREE.PlaneGeometry(x * 2.5, z * 2.5); g.rotateX(-Math.PI / 2); g.translate(0, 0.014, 0); return g; };

const UP = new THREE.Matrix4();
export class World {
  /** What a pack brings to the interstate. Kept until that map is first ridden. */
  pack(kind, v) { this.packs[kind] = v; for (const h of Object.values(this.highways)) h[kind](v); }
  highways = {};
  packs = {};
  setMap(map) { this.map = map; const open = map !== 'shuto', kit = map === 'bahn' ? BAHN_KIT : DALLAS_KIT; this.open = open ? this.highways[map] : null; if (open && !this.open) { this.open = this.highways[map] = new OpenHighway(this.shared, this.day, kit); this.scene.add(this.open.group); for (const [k, v] of Object.entries(this.packs)) this.open[k](v); } for (const [k, h] of Object.entries(this.highways)) h.group.visible = k === map; this.shared.uSheen.value = map === 'bahn' ? 1 : 0; if (open) { siteLight(this.day, kit); this.open.arrive(); dayStep(this.light, 0, this.day, true); } this.cityGroup.visible = !open; this.setSky(this.skyName); this.key = ''; if (this.open) this.open.key = ''; }
  constructor(renderer) {
    this.renderer = renderer; this.scene = new THREE.Scene(); this.flash = 0;
    const lamps = new THREE.DataTexture(P.lampData(), P.CELLS, 3, THREE.RGBAFormat, THREE.FloatType); lamps.needsUpdate = true;
    const tar = X.asphalt(renderer), wall = X.wallPanel(renderer), con = X.concrete(renderer), v3 = () => ({ value: new THREE.Vector3() });
    const u = this.shared = {
      uZen: v3(), uMid: v3(), uHor: v3(), uSun: v3(), uTime: { value: 0 }, uWin: { value: 1 }, uLamps: { value: lamps }, uSmear: { value: 0 }, uSide: { value: 1 }, uSharp: { value: 0 }, uSheen: { value: 0 }, uShadow: { value: 0.7 }, uFog: { value: FOG }, uWet: { value: 1 }, uRain: { value: 0 }, uPud: { value: 0 }, uLow: { value: 26 }, uDown: { value: 0 }, uWater: { value: 0 }, uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
      uHeadPow: { value: 1 }, uHead: { value: new THREE.Matrix4() }, uHeadP: v3(), uOff: { value: new THREE.Vector2() },
      uWallA: { value: wall.map }, uWallN: { value: wall.normal }, uConA: { value: con.map }, uConN: { value: con.normal }, uSigns: { value: S.signAtlas() }, uAds: { value: adverts() },
      uTarA: { value: tar.map }, uTarN: { value: tar.normal }, uWear: { value: X.roadWear() }, uMarks: { value: S.markings() },
    };
    const none = Array.from({ length: MAX_BANDS }, () => new THREE.Vector4(-999, 0, 0, 0));
    const env = (e, i) => new THREE.ShaderMaterial({ vertexShader: ENV_VS, fragmentShader: ENV_FS, side: THREE.DoubleSide, uniforms: { ...u, uBase: { value: e ? P.gs(e, i * CHUNK) : 0 }, uBand: { value: e ? bandsFor(e, i) : none } } });
    /** chunks[road][n]: the group for metres n*200 to n*200+200 of that road. */
    this.chunks = R.EDGES.map((e) => Array.from({ length: e.len / CHUNK }, (_, i) => {
      const g = new THREE.Group(), { geometry, marks, cross } = chunkRoad(e, i), road = new THREE.ShaderMaterial({ vertexShader: ENV_VS, fragmentShader: ROAD_FS, defines: { ROAD: 1 }, side: THREE.DoubleSide, uniforms: { ...u, uBase: { value: P.gs(e, i * CHUNK) }, uBand: { value: bandsFor(e, i) }, uMark: { value: marks }, uCross: { value: cross } } });
      g.add(new THREE.Mesh(chunkStatic(e, i), env(e, i)), new THREE.Mesh(geometry, road)); g.visible = false; this.scene.add(g); return g;
    }));
    // Instances, worked out once per chunk and copied into place as chunks come and go.
    this.inst = []; const mat = env(null, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    const each = (fn) => R.EDGES.map((e) => Array.from({ length: e.len / CHUNK }, (_, i) => fn(e, i)));
    const add = (geo, lists, material, near = 1e9) => {
      const sizes = lists.flat().map((l) => l.length).sort((a, b) => b - a), n = Math.max(1, sizes.slice(0, SLOTS).reduce((a, b) => a + b, 0)), mesh = new THREE.InstancedMesh(geo, material, n); mesh.frustumCulled = false; const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); geo.setAttribute('aAt', at); geo.setAttribute('aTint', tint);
      const cache = lists.map((road, ri) => road.map((list, ci) => {
        const e = R.EDGES[ri], o = R.poseOn(e, ci * CHUNK), M = new Float32Array(list.length * 16), A = new Float32Array(list.length * 4), C = new Float32Array(list.length * 3), p = {}, c = Math.cos(o.h), sn = Math.sin(o.h);
        list.forEach((k, i) => { const d = k.d || 0; R.poseOn(e, k.s, p); const x = p.x + Math.cos(p.h) * d - o.x, z = p.z + Math.sin(p.h) * d - o.z; pos.set(x * c + z * sn, p.y - o.y + (k.up || 0), -x * sn + z * c); q.setFromAxisAngle(up, -(p.h - o.h) + (k.yaw || 0)); sc.set(k.flip ? -1 : k.w || 1, k.h || 1, k.l || 1); m.compose(pos, q, sc).toArray(M, i * 16); A.set([P.gs(e, k.s), d, k.z ?? (k.up || 0), k.rnd ?? (i * 0.381966) % 1], i * 4); C.set(k.c || [1, 1, 1], i * 3); });
        return { n: list.length, M, A, C };
      }));
      this.scene.add(mesh); const it = { mesh, cache, at, tint, near }; this.inst.push(it); return it;
    };
    for (const [name, t] of Object.entries(TYPES)) add(t.geo(), each((e, i) => t.at(e, i * CHUNK)), mat, t.near).mesh.name = name;
    const lit = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide }), dark = new THREE.ShaderMaterial({ vertexShader: FOOT_VS, fragmentShader: FOOT_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const post = (s, x) => shaftKit([[s * x, P.LAMP_H + 0.17, 0.44, 3.1, 7.6, 2.3, 0.085]]), row = (w0, w1, y, k) => shaftKit(P.TUN_D.map((d) => [d, y, w0, w1, 4.1, 1.1, k]));
    for (const [from, geo] of [['lampL', post(1, P.LAMP_IN[0])], ['lampR', post(-1, P.LAMP_IN[1])], ['trough', row(0.26, 1.15, P.TUN_H + 0.12, 0.085)], ['tube', row(0.2, 1.3, P.TUN_H - 0.03, 0.07)]]) { const it = add(geo, each((e, i) => TYPES[from].at(e, i * CHUNK)), lit, 620); it.mesh.name = 'shaft-' + from; it.mesh.renderOrder = 5; }
    const cube = () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; }, towers = buildTowers(), fronts = buildFronts();
    for (const [name, lists] of Object.entries(fronts.props)) add(LOOSE[name](), lists, mat, ROOF.has(name) ? 520 : 330).mesh.name = name;
    for (const [name, size] of Object.entries(FEET)) { const lists = name === 'tree' ? each((e, i) => TYPES.tree.at(e, i * CHUNK)) : fronts.props[name]; if (!lists) continue; const it = add(footKit(size), lists.map((e) => e.map((l) => l.map((o) => ({ ...o, up: 0.182, h: 1 })))), dark, 150); it.mesh.name = 'foot-' + name; it.mesh.renderOrder = 3; }
    add(cube(), towers, new THREE.ShaderMaterial({ vertexShader: TOWER_VS, fragmentShader: TOWER_FS, uniforms: u })).mesh.name = 'towers';
    add(cube(), fronts, new THREE.ShaderMaterial({ vertexShader: FRONT_VS, fragmentShader: FRONT_FS, uniforms: u })).mesh.name = 'fronts';
    add(kit([{ size: [0.45, 0.45, 0.45], kind: BEACON, em: 7, pin: [0, 0.01] }]), towers.map((r) => r.map((l) => l.beacons)), mat).mesh.name = 'beacons';
    // City floor far below, or the bay, and the sky
    const VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
    const floor = new THREE.PlaneGeometry(6000, 6000, 8, 8); floor.rotateX(-Math.PI / 2); this.city = new THREE.Mesh(floor, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: CITY_FS, uniforms: u })); this.city.frustumCulled = false; this.scene.add(this.city);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .999999; }', fragmentShader: SKY_FS }));
    this.sky.renderOrder = 1; this.sky.frustumCulled = false; this.scene.add(this.sky);
    this.cityGroup = new THREE.Group(); for (const o of [...this.scene.children]) this.cityGroup.add(o); this.scene.add(this.cityGroup); this.day = dayUniforms(u); this.look = new THREE.Vector3(0, 0, -1); this.tmp = {}; this.key = ''; this.shown = []; this.setSky('night');
  }
  setSky(name) { const s = SKIES[name] || SKIES.night, u = this.shared; u.uZen.value.set(...s.zen); u.uMid.value.set(...s.mid); u.uHor.value.set(...s.hor); u.uSun.value.set(...s.sun); u.uWin.value = s.win; this.skyName = name; if (u.uRain.value) { u.uHor.value.lerp(new THREE.Vector3(s.hor[1] * 1.05, s.hor[1] * 1.3, s.hor[1] * 1.75), 0.72); u.uMid.value.multiplyScalar(1.15); } }

  /** Which chunks are in sight from s. A chunk can only stand in one place, so the nearest use of it wins. */
  sight(s) {
    const c0 = Math.floor(s / CHUNK) * CHUNK, out = [], used = new Set();
    for (const { p, lo, hi } of R.sights(c0)) for (let i = Math.floor(lo / CHUNK); i < p.e.len / CHUNK && i * CHUNK <= hi; i++) { const g = this.chunks[p.e.i][i]; if (!used.has(g)) { used.add(g); out.push({ p, i, g }); } }
    return out;
  }
  /** Refill the instance buffers. Runs about once every 200 m. */
  fill(s) {
    const P0 = {}, M = new THREE.Matrix4(), L = new THREE.Matrix4(), B = this.base = R.pose(s);
    for (const v of this.shown) { R.placed(v.p, v.i * CHUNK, P0); v.M = M.makeRotationY(-P0.h).setPosition(P0.x - B.x, P0.y - B.y, P0.z - B.z).clone(); }
    for (const it of this.inst) {
      const im = it.mesh.instanceMatrix, max = im.count; let n = 0;
      for (const v of this.shown) {
        if (it.near < 1e8 && Math.hypot(v.M.elements[12], v.M.elements[14]) > it.near + CHUNK) continue; const c = it.cache[v.p.e.i][v.i], k = Math.min(c.n, max - n); if (!k) continue;
        for (let j = 0; j < k; j++) L.fromArray(c.M, j * 16).premultiply(v.M).toArray(im.array, (n + j) * 16);
        it.at.array.set(c.A.subarray(0, k * 4), n * 4); it.tint.array.set(c.C.subarray(0, k * 3), n * 3); n += k;
      }
      it.mesh.count = n; it.mesh.visible = n > 0; for (const a of [im, it.at, it.tint]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
  }

  /** Place the visible chunks around s, relative to origin {x,y,z}. */
  update(s, origin, camPos, v, dt) {
    const u = this.shared; this.clock(v, dt); if (this.open) { dayStep(this.light, dt, this.day); return this.open.update(s, origin, camPos, this.look); }
    const list = this.sight(s), key = list.map((o) => o.p.e.i * 100 + o.i + ':' + o.p.S0.toFixed(1)).sort().join();
    if (key !== this.key) { for (const o of this.shown) o.g.visible = false; for (const o of list) o.g.visible = true; this.shown = list; this.key = key; this.fill(s); }
    for (const o of this.shown) { const p = R.placed(o.p, o.i * CHUNK, this.tmp); o.g.position.set(p.x - origin.x, p.y - origin.y, p.z - origin.z); o.g.rotation.y = -p.h; }
    for (const it of this.inst) it.mesh.position.set(this.base.x - origin.x, this.base.y - origin.y, this.base.z - origin.z);
    this.sky.position.copy(camPos); this.low = P.height(s); u.uLow.value = this.low; u.uDown.value = Math.max(0, 1 - this.low / 8); this.city.position.set(camPos.x, -this.low - 0.35, camPos.z); u.uOff.value.set(R.mod(origin.x, 4096), R.mod(origin.z, 4096)); u.uWater.value = P.water(s);
  }
  /** The Autobahn has one sky, the interstate three. */
  get light() { return this.map === 'bahn' ? 'storm' : T.timeOfDay; }
  /** What moves whichever map it is. */
  clock(v, dt) {
    const u = this.shared; u.uTime.value = (u.uTime.value + dt) % 1000; u.uWet.value = T.wetSheen ? 1 : 0.12; u.uPud.value = T.afterRain ? 1 : T.wetSheen ? 0.85 : 0; u.uHeadPow.value = T.headlightPower * (1 + (T.map === 'shuto' ? 2.4 : 7) * this.flash);
    u.uSide.value = T.sideStreak; u.uSharp.value = T.centreSharp; u.uSmear.value = 0.81 * speedSense(v * 3.6) * T.roadSmear * smearGate(v * 3.6);       // metres: a 1/110 s shutter at 320 km/h, longer below
    u.uShadow.value = T.shadowStrength;
  }
  /** After Rain: 0 dry, 1 wet. Called when the switch changes. */
  setRain(on) { this.shared.uRain.value = on ? 1 : 0; this.setSky(this.skyName); this.shared.uFog.value = FOG * (on ? 1.28 : 1); }
  /** Swap the photographed grain and paint the big surfaces again. */
  resurface() { const u = this.shared; for (const [n, a, b] of [['asphalt', 'uTarA', 'uTarN'], ['concrete', 'uConA', 'uConN']]) { const t = X[n](this.renderer), old = this.baked?.[n]; u[a].value = t.map; u[b].value = t.normal; old?.rt.dispose(); (this.baked ||= {})[n] = t; } }
  /** The world mirrored in the road under the bike, for standing water. n: the road's upward normal there. */
  mirror(cam, n) {
    const u = this.shared; if (u.uPud.value < 0.01 || this.open) { u.uReflOn.value = 0; return; }
    const r = this.renderer, b = r.getDrawingBufferSize(this.v2 ||= new THREE.Vector2()), W = Math.max(64, b.x >> 1), H = Math.max(64, b.y >> 1), rt = this.rt ||= new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
    const q = this.mirrorCam ||= new THREE.PerspectiveCamera(), p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), rot = new THREE.Matrix4().extractRotation(cam.matrixWorld), look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(p), flip = (v) => v.addScaledVector(n, -2 * v.dot(n)); if (p.dot(n) < 0.05) { u.uReflOn.value = 0; return; }
    q.position.copy(flip(p.clone())); q.up.copy(flip(new THREE.Vector3(0, 1, 0).applyMatrix4(rot))); q.lookAt(flip(look)); q.near = cam.near; q.far = cam.far; q.updateMatrixWorld(); q.projectionMatrix.copy(cam.projectionMatrix);
    u.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(q.projectionMatrix).multiply(q.matrixWorldInverse);
    // cut everything below the water off with a slanted near plane
    const pl = new THREE.Plane(n.clone(), -0.02).applyMatrix4(q.matrixWorldInverse), c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = q.projectionMatrix.elements, k = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); c.multiplyScalar(2 / c.dot(k)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; q.projectionMatrixInverse.copy(q.projectionMatrix).invert();
    for (const o of this.shown) o.g.children[1].visible = false; this.city.visible = false; this.cars?.flat(false); u.uReflOn.value = 0; u.uRefl.value = null; r.setRenderTarget(rt); r.setClearColor(0x000000, 1); r.clear(); r.render(this.scene, q); for (const o of this.shown) o.g.children[1].visible = true; this.city.visible = true; this.cars?.flat(true); u.uRefl.value = rt.texture; u.uReflOn.value = 1;
  }
  /** m: world matrix of the headlight, looking down its own -z. */
  setHead(m) { this.shared.uHeadP.value.setFromMatrixPosition(m); const h = this.shared.uHead.value.copy(m); if (this.flash > 0.01) h.multiply(UP.makeRotationX(0.05 * this.flash)); h.invert(); }      // the high beam also points higher
}
