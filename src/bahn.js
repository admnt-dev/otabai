// ---------------------------------------------------------------------------
// Drawing the Autobahn: near-black asphalt with a wet sheen, galvanized rails, walls of
// forest, and a slate sky pressing down on all of it. What stands where is in
// autobahn.js, the solid pieces are cut in build-bahn.js, the light is 'storm' in
// day.js. The machinery (chunks, tree cards, pines) is shared with the interstate.
//
// The numbers that set the look are the ones in LOOK.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as R from './road.js';
import * as N from './autobahn.js';
import { canvas, finish, seeded } from './textures.js';
import { HEAD, atlas } from './open.js';
import { DAYLIGHT } from './day.js';
import { CHUNK, frame } from './build-dallas.js';
import { K, COLS, N_ROWS, land, roadChunk, landChunk, steelChunk, signChunk } from './build-bahn.js';

const E = R.BAHN, f = (x) => Number(x).toFixed(4), smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** asphalt: how bright dry stone is. sheen: how much sky lies on the wet road. wood: how dark the trees stand. gap: how bright the breaks in the cloud are. */
export const LOOK = { asphalt: 0.105, sheen: 0.52, wood: 1.08, gap: 1.75, cloud: 0.62 };

// --- the sky: long slate banks, darker overhead, breaks of pale light low down --------------
const CLOUDS = /* glsl */`
  float fbm(vec2 p) { return cnoise(p) * .50 + cnoise(p * 2.13 + 3.1) * .27 + cnoise(p * 4.41 + 7.7) * .14 + cnoise(p * 9.1 + 1.3) * .09; }
  vec3 stormSky(vec3 n) {
    float h = max(n.y, 0.); vec3 c = daySky(n); vec2 p = n.xz / (h + .09) * vec2(.62, .62) + uTime * .003, q = p + .8 * vec2(cnoise(p * .5 + 4.), cnoise(p * .5 + 9.2)); float bank = fbm(q * vec2(.55, 1.05)), fine = fbm(q * vec2(1.6, 3.1) + 5.), low = exp(-h * 5.);
    float body = smoothstep(.34, .66, bank * .72 + fine * .28), gap = smoothstep(.44, .24, bank * .8 + fine * .2); c *= mix(1.22, ${f(LOOK.cloud)}, body); c = mix(c, c * ${f(LOOK.gap)} * vec3(1.03, 1., .95), gap * (.35 + .65 * smoothstep(.02, .2, h)));
    // under the far edge of the deck a line of pale, faintly warm light
    float line = exp(-pow((h - .055) / .035, 2.)) * smoothstep(.38, .62, cnoise(vec2(atan(n.x, -n.z) * 3.1, h * 26. + 2.)) * .6 + fine * .4); return c * mix(vec3(1.), vec3(1.16, 1.06, 1.0), line) + vec3(.020, .013, .010) * line * low;
  }`;

const ROAD_FS = /* glsl */`${HEAD} uniform sampler2D uTar, uTarN, uOld, uWear; uniform float uWet, uSharp; ${CLOUDS}
  float stripe(float d, float c, float hw, float px) { float h = max(hw, px * .5); return (1. - smoothstep(h - px * .5, h + px * .5, abs(d - c))) * hw / h; }
  float integral(float x, float p, float r) { return floor(x / p) * r + min(mod(x, p), r); }
  float pulse(float x, float p, float r, float w) { w = max(w, .02); return (integral(x + w*.5, p, r) - integral(x - w*.5, p, r)) / w; }
  void main() {
    float s = vR.x, far = vR.y < ${f(N.MEDIAN)} ? 1. : 0., d = far > .5 ? ${f(2 * N.MEDIAN)} - vR.y : vR.y, px = fwidth(vR.y) * 1.1, ps = fwidth(s) * 1.1; vec3 V = normalize(vV);
    // the lane ahead of the wheel stays sharp; what lies to the side is drawn out by the shutter
    float smear = uSmear * mix(1. - uSharp, 1., smoothstep(3.2, 8., abs(vV.y))), w = ps + smear, nearK = exp(-ps * 4.), fine = exp(-ps * 2.2);
    vec2 P2 = vec2(s, vR.y), gx = dFdx(P2), gy = dFdy(P2), uv = P2 * .36, dx = gx * .36, dy = gy * .36; dx.x += smear * .4; vec3 tar = textureGrad(uTar, uv, dx, dy).rgb, tn = textureGrad(uTarN, uv, dx, dy).rgb;
    vec2 uo = vec2(P2.y * .19 + 3.7, P2.x * .17), ox = vec2(dx.y, dx.x) * .5, oy = vec2(dy.y, dy.x) * .5; vec3 old = textureGrad(uOld, uo, ox, oy).rgb; vec2 wu = vec2(s / 50., vR.y / 20.), wx = dFdx(wu), wy = dFdy(wu); wx.x += smear / 50.; vec3 wear = textureGrad(uWear, wu, wx, wy).rgb;
    float ln = d / 3.75, id = floor(ln) + far * 9., in1 = step(abs(d), 7.5), lane = abs(fract(ln) - .5), wander = (noise(vec2(s * .011, id * 7.)) - .5) * .06, run = noise(vec2(s * .04, d * 2.4)) * .6 + noise(vec2(s * .19, d * 6.)) * .4;
    float rut = exp(-pow((lane - .235 + wander) / .080, 2.)) * in1, rubber = clamp(rut * (.60 + .70 * run) * (.72 + .14 * floor(ln + 2.)), 0., 1.), big = noise(vec2(s * .021, d * .21 + id * 3.)) * .6 + noise(vec2(s * .09, d * .7)) * .4;
    // aggregate: single pale stones in black binder close up, only their average further off
    float stone = tar.r, chip = smoothstep(.50, .85, stone) * nearK, c = ${f(LOOK.asphalt)} * (.30 + 1.25 * stone + .75 * chip) * (.80 + .40 * big) * mix(1., .72 + .56 * old.r, .6);
    // the same stones seen from the saddle: a coarse salt and pepper that holds up some way ahead
    float grit = (noise(P2 * 5.1) * .34 + noise(P2 * 12.7 + 4.) * .36 + noise(P2 * 27. + 9.) * .30 - .5) * exp(-w * 3.); c *= 1. + 1.5 * grit;
    c *= 1. - .46 * rubber; c *= 1. - .22 * smoothstep(.12, .0, lane + wander) * in1 * run; vec3 alb = c * mix(vec3(.96, 1., 1.06), vec3(.94, .99, 1.08), rubber);
    // resurfaced stretches, a lane wide: fresher and blacker, or older and greyer; a sealed seam at each end
    { float pz = 170., k = floor(s / pz + id * .37), r = hash(vec2(k, id + 4.)), in2 = fract(s / pz + id * .37); alb *= mix(1., r > .72 ? .74 : r < .2 ? 1.22 : 1., in1); }
    // long thin cracks that follow the lanes, poured full of bitumen, and the seams between the lanes
    float cr = noise(vec2(s * .055, id * 5. + 2.)) - .5, c1 = abs(d - (floor(ln) + .5) * 3.75 - cr * 1.5 - (noise(vec2(s * .9, id)) - .5) * .10), on = smoothstep(.52, .66, noise(vec2(s * .012, id * 3. + 7.))) * in1, seal = (1. - smoothstep(.010, .022 + px, c1)) * on * min(1., .035 / (px + .012));
    float te = max(fwidth(wear.g), .06); seal = max(seal, smoothstep(.5 - te, .5 + te, wear.g) * smoothstep(.2, .05, px) * .55); seal = max(seal, stripe(abs(fract(ln + .5 + .04) - .5) * 3.75, 0., .011, px) * step(abs(d), 7.9) * .8); alb = mix(alb, vec3(.006, .006, .007), clamp(seal, 0., 1.) * .85);
    // the edges: grit and needles washed up against the grass
    float edge = min(d - ${f(N.GRASS)}, ${f(N.EDGE)} - d), lit1 = smoothstep(.9, .0, edge + (run - .5) * .9); alb = mix(alb, vec3(.050, .040, .026) * (.4 + 1.1 * stone), lit1 * .7); alb *= mix(1., .86 + .1 * run, step(7.7, d));
    float rum = step(abs(abs(d) - 8.02), .17), cutA = pulse(s, .30, .16, w); alb *= 1. - .40 * rum * cutA;
    // paint: broad white lines along both edges, six metres of white and twelve of nothing between the lanes
    float worn = mix(1., .62 + .62 * stone, fine) * (1. - .42 * smoothstep(.55, .85, noise(vec2(s * 1.3, d * 3.3)) * .6 + (.6 - old.r) * .6) * fine), dash = pulse(s, 18., 6., w), L3 = stripe(d, -3.75, .078, px) + stripe(d, 0., .078, px) + stripe(d, 3.75, .078, px), solid = stripe(d, 7.5, .145, px) + stripe(d, -7.5, .145, px), white = clamp(solid + L3 * dash, 0., 1.) * worn;
    // roadworks: yellow over the white, which shows through faintly beside it
    float work = smoothstep(${f(N.WORKS[0])}, ${f(N.WORKS[0] + 2)}, s) * smoothstep(${f(N.WORKS[1])}, ${f(N.WORKS[1] - 2)}, s) * (1. - far), yel = clamp(stripe(d, 7.34, .11, px) + stripe(d, -7.34, .11, px) + (stripe(d, -3.6, .075, px) + stripe(d, .15, .075, px) + stripe(d, 3.9, .075, px)) * pulse(s + 5., 12., 6., w), 0., 1.) * work * mix(1., .8 + .3 * stone, fine);
    alb = mix(alb, vec3(.56, .575, .60), white * mix(1., .35, work)); alb = mix(alb, vec3(.62, .36, .022), yel); float paint = max(white, yel);
    // the wet film: thin and broken up everywhere, a skin of water in the wheel tracks, dull where stones stand out of it
    float pool = noise(vec2(s * .030, d * .36 + 2.)) * .60 + noise(vec2(s * .14, d * 1.3)) * .40, film = mix(.34, 1., uWet) * clamp(.30 + .52 * smoothstep(.34, .72, pool) + .34 * rubber + .25 * seal, 0., 1.) * mix(1., .55 + .9 * (1. - stone), nearK) * (1. - .8 * grit), damp = max(film, uRain); alb *= 1. - .30 * damp;
    vec2 nb = (tn.rg * 2. - 1.) * nearK; vec3 n = normalize(vec3(nb * mix(.62, .22, damp), 1.)), r = reflect(-V, n); r.z = abs(r.z) + .010 + .05 * (1. - damp); r = normalize(r); float nv = max(V.z, .015), fr = .025 + .975 * pow(1. - nv, 5.);
    // what stands in the way of the sky: the woods to either side, the bridge ahead
    float gap = r.y > 0. ? 21. - vR.y : vR.y - ${f(2 * N.MEDIAN - 21)}, up = gap / max(abs(r.y), .004) * r.z, wood = plan(s + gap / max(abs(r.y), .05) * r.x).rg[r.y > 0. ? 1 : 0], tree = smoothstep(22., 7., up + (noise(vec2((s + gap / max(abs(r.y), .05) * r.x) * .22, 3.)) - .5) * 14.) * (.35 + .65 * wood), deck = 0.; for (int i = 0; i < 4; i++) { vec4 k = uDeck[i]; float q = (k.x - s) / max(r.x, .001), z = q * r.z; if (k.y > 0. && q > 0.) deck = max(deck, smoothstep(${f(N.UNDER - .5)}, ${f(N.UNDER)}, z) * smoothstep(${f(N.OVER + 1.8)}, ${f(N.OVER + .8)}, z)); }
    vec3 sky = stormSky(toWorld(r)); sky = mix(sky, uFillA * .22, max(tree * .92, deck)); float roof = 1. - .78 * under(s), lip = 1. - .30 * exp(-edge * 2.2);
    vec3 dir = -normalize(cameraPosition - vW), lit = skyFill(1.) * roof * lip * (1. + n.y * .4) * mix(1., .55 + .45 * tn.b, nearK) + vec3(1., .97, .92) * dayBeam(vW) * .95; vec3 col = alb * lit + sky * fr * damp * ${f(LOOK.sheen)} * roof * (1. - .55 * paint);
    // the beam finds the wet stones too
    float glint = pow(max(tn.b * .5 + stone * .5, 0.), 6.) * nearK; col += vec3(1., .97, .92) * dayBeam(vW) * glint * .06 + vec3(.8, .85, .9) * dayBeam(vW) * paint * .30;
    gl_FragColor = vec4(dayAir(col, length(vV), dir), 1.);
  }`;

const SOLID_FS = /* glsl */`${HEAD} uniform sampler2D uWallA; uniform float uSide, uSharp; ${CLOUDS}
  void main() {
    vec3 V = normalize(vV), n = normalize(vN), alb = vC; if (dot(n, V) < 0.) n = -n; float s = vR.x, d = vR.y, h = vR.z, pf = fwidth(s) + fwidth(d) + fwidth(h), fine = exp(-pf * 3.), metal = 0., wall = abs(n.x) > .6 ? d : s, src = 0.; vec3 dir = -normalize(cameraPosition - vW);
    if (vKind == ${K.STEEL}) { float t = noise(vec2(s * .6, h * 9. + d)) * .5 + noise(vec2(s * 2.7 + 7., h * 23.)) * .5, spangle = noise(vec2(s * 31., h * 37.)) * fine; alb *= .70 + .42 * t + .22 * spangle; alb = mix(alb, vec3(.080, .050, .030), smoothstep(.70, .90, noise(vec2(s * .8, h * 5.)) * .7 + t * .35) * .45); alb *= 1. - .35 * smoothstep(.55, .85, noise(vec2(s * 1.9, h * 1.2))); metal = 1.; }
    else if (vKind == ${K.CONCRETE} || vKind == ${K.PIER}) { vec2 q = abs(n.z) > .6 ? vec2(s, d) : vec2(wall, h); vec3 t = texture2D(uWallA, q * .24).rgb; float drip = noise(vec2(wall * 1.4, h * .16)) * .6 + noise(vec2(wall * 4.7, h * .4)) * .4; alb *= (.56 + .85 * t.r) * (.80 + .34 * noise(q * .23)); alb *= 1. - .40 * smoothstep(.50, .82, drip) * step(abs(n.z), .6); alb *= 1. - .25 * (1. - smoothstep(.01, .03 + pf, (.5 - abs(fract(wall / 2.5) - .5)) * 2.5)) * min(1., .05 / (pf + .02)); if (vKind == ${K.PIER}) alb *= mix(.60, 1., smoothstep(-.2, 1.4, h + drip)); }
    else if (vKind == ${K.WALL}) { float rib = abs(fract(h / .5) - .5), t = noise(vec2(s * .8, h * 2.)) * .6 + noise(vec2(s * 5., h * .5)) * .4; alb *= (.72 + .5 * t) * (1. - .30 * (1. - smoothstep(.03, .09 + pf, rib)) * exp(-pf * 6.)) * mix(.62, 1., smoothstep(.3, 1.6, h)); alb = mix(alb, vec3(.030, .036, .022), smoothstep(.58, .80, noise(vec2(s * .33, h * .5)) + (1. - h * .22) * .28) * .6); }
    else if (vKind == ${K.POST}) { float z = h + (d - ${f(N.RAIL)}) * .9; alb = mix(alb, vec3(.012), smoothstep(.0, .02 + pf * .5, z - 1.17) * smoothstep(.0, .02 + pf * .5, 1.45 - z)); }
    else if (vKind == ${K.BEACON}) { float z = fract((h * 1. + d * 1.) * 2.6); alb = mix(vec3(.62, .62, .60), vec3(.52, .022, .016), smoothstep(.48, .52, z)); }
    if (vKind == ${K.STEEL} || vKind == ${K.WALL}) { float k = smoothstep(.25, 1.6, uSmear) * uSide; alb *= max(.25, 1. + k * ((noise(vec2(s * .16, h * 34.)) - .5) * .8 + (noise(vec2(s * .07 + 9., h * 13.)) - .5) * .7)); }
    float up = under(s), ao = mix(.36, 1., smoothstep(-.1, .8, h)) * (1. - .70 * up * step(h, ${f(N.OVER)})), fr = pow(1. - max(dot(n, V), 0.), 5.); vec3 beam1 = beamOn(n), lit = skyFill(n.z) * ao + beam1, col = alb * lit * mix(1., .35, metal);
    if (metal > .5) { vec3 r = reflect(-V, n), Rw = toWorld(r); float tree = smoothstep(.55, .12, r.z) * step(.0, r.z); vec3 m = mix(uFillA * .25, mix(stormSky(vec3(Rw.x, max(Rw.y, .02), Rw.z)), uFillA * .3, tree * .6), smoothstep(-.12, .10, r.z)); float rim = pow(max(0., dot(n, normalize(vec3(0., 0., 1.) + V))), 14.); col += (m * alb * 1.5 + skyFill(1.) * rim * .30 * alb) * ao * (1. + fr) + beam1 * alb * .5; }
    if (vKind == ${K.REFLECT}) { col = vC * (.55 * uDay.x + 5. * dayBeam(vW)); src = step(.5, dayBeam(vW)) * .4; } else if (vKind == ${K.BEACON} || vKind == ${K.POST}) col += alb * dayBeam(vW) * 1.4; gl_FragColor = vec4(dayAir(col, length(vV), dir), 1. + src);
  }`;
const LAND_FS = /* glsl */`${HEAD} uniform sampler2D uGrassC, uGrassN, uLeafy, uFloorC, uWallA;
  vec3 broken(sampler2D t, vec2 g, float k) { vec3 a = texture2D(t, g * k).rgb, b = texture2D(t, vec2(g.y * .83 + g.x * .31, g.x * .79 - g.y * .29) * k * .61 + 3.7).rgb; return pow(mix(a, b, smoothstep(.35, .65, noise(g * .23))), vec3(2.2)); }
  void main() {
    vec3 V = normalize(vV), n = normalize(vN); float s = vR.x, d = vR.y, side = d > ${f(N.MEDIAN)} ? 1. : 0., e = side > .5 ? d - ${f(N.EDGE)} : ${f(N.FAR)} - d, mid = step(e, -.01), px = fwidth(d) + fwidth(s), fine = exp(-px * 2.2); vec2 g = vec2(s, d); float wood = plan(s).rg[int(side)];
    float big = noise(g * .018) * .6 + noise(g * .061 + 5.) * .4, mid1 = noise(g * .19 + 3.), tuft = noise(g * vec2(1.7, 3.1)) * .55 + noise(g * vec2(5.3, 8.9)) * .45; vec3 tex = broken(uGrassC, g, .33), lea = broken(uLeafy, g, .41); float tl = dot(tex, vec3(.33)) / .075, ll = dot(lea, vec3(.33)) / .10, k = mix(mix(tl, ll, smoothstep(.4, .7, mid1)), .55 + .9 * tuft, smoothstep(.15, .9, px) * .7);
    // winter grass: ochre and rust where it is dry, dark moss green where the ditch holds water
    float dry = smoothstep(.34, .62, noise(g * vec2(.021, .11) + 8.) * .55 + noise(g * vec2(.09, .3)) * .45 + .10 * mid - .20 * exp(-pow((e - 2.8) / 1.1, 2.)) * (1. - mid)); vec3 alb = mix(mix(vec3(.030, .040, .015), vec3(.050, .052, .022), big), mix(vec3(.150, .098, .042), vec3(.105, .080, .042), mid1), dry) * k;
    // under the trees: needles, dead leaves, roots, almost no light
    float under1 = smoothstep(5.2, 9.5, e + (mid1 - .5) * 3.) * (1. - mid) * mix(.55, 1., smoothstep(.2, .5, wood)); vec3 floor1 = broken(uFloorC, g, .37) * vec3(.42, .33, .24); alb = mix(alb, mix(floor1, vec3(.052, .030, .013) * (.5 + tuft), .35 * mid1), under1);
    float gravel = smoothstep(.95, .25, (mid > .5 ? 1.95 - abs(abs(d - ${f(N.MEDIAN)}) - 1.95) * 1. - 1.4 : e) + (tuft - .5) * .8) * (1. - mid * .75); alb = mix(alb, vec3(.060, .054, .045) * (.4 + 1.1 * texture2D(uWallA, g * .9).r), gravel);
    vec2 nb = (texture2D(uGrassN, g * .33).rg * 2. - 1.) * fine; n = normalize(n + vec3(nb * .9, 0.)); vec3 dir = -normalize(cameraPosition - vW), lit = skyFill(n.z) * (1. - .68 * under1) * (1. - .7 * under(s) * smoothstep(9., 0., abs(e))) + vec3(1., .97, .92) * dayBeam(vW) * .7;
    gl_FragColor = vec4(dayAir(alb * lit, length(vV), dir), 1.);
  }`;
const SIGN_FS = /* glsl */`${HEAD} uniform sampler2D uSign;
  void main() { vec4 t = texture2D(uSign, vec2(vC.x, 1. - vC.y), -.7); if (t.a < .4) discard; vec3 alb = pow(t.rgb, vec3(2.2)), dir = -normalize(cameraPosition - vW); float back = step(0., -vV.x); if (back < .5) alb = vec3(.16, .165, .17); gl_FragColor = vec4(dayAir(alb * (skyFill(.1) * 1.25 + back * (dayBeam(vW) * 3. + uDay.x * .9)), length(vV) * .8, dir), 1.); }`;
const SKY_FS = /* glsl */`precision highp float; varying vec3 v; ${DAYLIGHT} ${CLOUDS}
  float ridge(vec2 a, float n, float sd) { vec2 p = a * n + sd; return cnoise(p) * .50 + cnoise(p * 2.3 + 3.) * .24 + cnoise(p * 6.1 + 7.) * .14 + cnoise(p * 19. + 1.) * .12; }
  void main() {
    vec3 n = normalize(v); float h = n.y; vec3 c = stormSky(n); c = mix(c, c * vec3(.80, .83, .88) + uHorD * .06, uRain * .6); vec2 az = normalize(n.xz); float fw = fwidth(h) + 1e-5; vec3 hz = daySky(vec3(n.x, .03, n.z));
    ${[[2.3, 11, 0.050, 0.80], [3.7, 23, 0.038, 0.62], [7.1, 37, 0.029, 0.42], [13, 51, 0.021, 0.24]].map(([q, sd, hi, k]) => `{ float top = ${f(hi)} * (.35 + .95 * ridge(az, ${f(q)}, ${f(sd)})), e = 1. - smoothstep(top - fw, top + fw, h); vec3 hill = mix(vec3(.022, .028, .024), vec3(.046, .034, .022), cnoise(az * ${f(q * 9)})) * uDay.x; c = mix(c, mix(hill, hz * vec3(.84, .90, 1.), ${f(k)}), e); }`).join('\n    ')}
    gl_FragColor = vec4(c, 1.);
  }`;

// --- the woods -----------------------------------------------------------------------------
const STEP = 10, G = E.len / STEP;
/** How thick the forest stands, left and right: a wall almost everywhere, with a clearing now and then. It joins up at the ends. */
const woods = [0, 1].map((side) => { const r = seeded(side ? 177 : 141), k = Array.from({ length: 12 }, (_, i) => [i + 4, r() * 6.283, 0.35 + 0.65 * r()]); return Float32Array.from({ length: G }, (_, i) => { const a = i / G * 6.28318; let v = 0; for (const [n, p, g] of k) v += Math.sin(a * n * 2 + p) * g; return 0.12 + 0.88 * smooth(v, -2.1, -0.7); }); });
const thick = (s, side) => woods[side][Math.floor(N.wrap(s) / STEP) % G];
/** Everything that grows in one chunk, front to back: hedge on the bank, young trees, the forest itself, and a closed wall of it behind. */
function plant(ci) {
  const at = frame(ci, E), r = seeded(5000 + ci * 23), sets = { wood: { pos: [], A: [], S: [], H: [] }, grass: { pos: [], A: [], S: [], H: [] } }, add = (s, d, cell, w, h, what = 0) => { const t = what === 1 ? sets.grass : sets.wood, y = land(s, d) - (what === 1 ? 0.03 : 0.3), q = at(s, d, y); t.pos.push(q[0], q[1], q[2]); t.A.push(s, d, y, r()); t.S.push(cell, w, h, what); t.H.push(q[3]); };
  const s0 = ci * CHUNK, shut = (s, e, pad) => N.DECKS.some((k) => Math.abs(k.s - s) < k.half + pad && e < 34), wall = (s, side) => N.WALLS.some((w) => (w.side > 0) === !!side && s > w.a - 3 && s < w.b + 3);
  for (const side of [0, 1]) {
    const D = (e) => (side ? N.EDGE + e : N.FAR - e), tree = (s, e, tall, pine) => { const k = Math.floor(r() * 6), big = r(), q = r(); if (q < pine) { const h = (k === 3 ? 19 : k > 3 ? 9 : 15) * tall * (0.8 + 0.45 * big); add(s, D(e), k, h, h, 2); } else if (q < pine + (1 - pine) * 0.58) { const h = (10 + 7 * big) * tall; add(s, D(e), 8 + Math.floor(r() * 3), h * (0.95 + 0.3 * r()), h); } else { const h = (12 + 8 * big) * tall; add(s, D(e), 11, h * (0.9 + 0.3 * r()), h); } };
    for (const [e0, e1, step, tall, pine, gate] of [[7.2, 9.2, 5.2, 0.52, 0.55, 0.45], [9.5, 13, 3.9, 0.86, 0.60, 0.34], [13.5, 18, 4.1, 1.0, 0.64, 0.28], [19, 26, 4.6, 1.08, 0.60, 0.18], [27, 38, 5.2, 1.15, 0.60, 0.10]]) for (let s = s0; s < s0 + CHUNK; s += step) { const t = s + (r() - 0.5) * step, e = e0 + r() * (e1 - e0); if (thick(t, side) < gate + r() * 0.25 || shut(t, e, 13) || (e < 9 && wall(t, side))) continue; tree(t, e, tall, pine); }
    // the closed wall behind, so there is never bare land to look at
    for (const [e0, e1, step, h0] of [[42, 54, 7, 15], [62, 84, 10, 17], [100, 140, 14, 19]]) for (let s = s0; s < s0 + CHUNK; s += step) { const e = e0 + r() * (e1 - e0), h = h0 * (0.8 + 0.4 * r()); add(s + r() * step, D(e), r() < 0.6 ? 6 : 8 + Math.floor(r() * 3), h * 1.5, h); }
    // hedges and brambles on the bank
    for (let s = s0; s < s0 + CHUNK; s += 2.1) { const e = 4.6 + r() * 3.0, h = 1.3 + 1.9 * r() * r() + 0.5; if (shut(s, e, 3) || wall(s, side) || r() < 0.14) continue; add(s + r(), D(e), r() < 0.45 ? 6 : 8 + Math.floor(r() * 3), h * (1.9 + r() * 0.8), h); }
    for (let s = s0; s < s0 + CHUNK; s += side ? 0.5 : 1.4) { const e = 0.35 + Math.pow(r(), 1.3) * 4.6, h = 0.24 + r() * 0.42 + (e > 1.4 ? 0.2 : 0); if (shut(s, e, 1)) continue; add(s + r() * 0.5, D(e), Math.floor(r() * 4) + (r() < 0.4 ? 4 : 0), h * 2.1, h, 1); }
  }
  for (let s = s0; s < s0 + CHUNK; s += 0.62) { const d = r() < 0.72 ? N.GRASS - 0.25 - r() * 2.0 : N.LEFT - 0.3 - r() * 2.6, h = 0.16 + r() * 0.26; add(s + r() * 0.5, d, Math.floor(r() * 4), h * 2.2, h, 1); }
  return Object.fromEntries(Object.entries(sets).map(([k, t]) => [k, { n: t.A.length / 4, pos: Float32Array.from(t.pos), at: Float32Array.from(t.A), size: Float32Array.from(t.S), head: Float32Array.from(t.H) }]));
}

// --- the signs: white on blue, as over any Autobahn ---------------------------------------------
function signs() {
  const c = canvas(1024 * COLS, 512 * N_ROWS), x = c.getContext('2d'), F = (z, w = 600) => { x.font = `${w} ${z}px "DIN 1451 Mittelschrift", Bahnschrift, "DIN Alternate", "Arial Narrow", Arial, sans-serif`; }, BLUE = '#123c84', cell = (n) => [n % COLS * 1024, Math.floor(n / COLS) * 512], plate = (a, b, w, h, r, fill = BLUE) => { x.fillStyle = '#eef1f4'; x.beginPath(); x.roundRect(a, b, w, h, r); x.fill(); x.fillStyle = fill; x.beginPath(); x.roundRect(a + 9, b + 9, w - 18, h - 18, r - 7); x.fill(); };
  // the number of an Autobahn: a white-edged blue lozenge
  const road = (a, b, k, no) => { x.save(); x.translate(a, b); x.scale(k, k); const w = no.length > 2 ? 96 : 78, p = (q) => { x.beginPath(); x.moveTo(-w + 22 + q, -46 + q); x.lineTo(w - 22 - q, -46 + q); x.lineTo(w - q, -24); x.lineTo(w - q, 24); x.lineTo(w - 22 - q, 46 - q); x.lineTo(-w + 22 + q, 46 - q); x.lineTo(-w + q, 24); x.lineTo(-w + q, -24); x.closePath(); }; x.fillStyle = '#fff'; p(0); x.fill(); x.fillStyle = BLUE; p(7); x.fill(); x.fillStyle = '#fff'; F(66, 700); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(no.replace(/^A/, 'A '), 0, 4); x.restore(); };
  const arrow = (a, b, k, turn = 0) => { x.save(); x.translate(a, b); x.rotate(turn); x.scale(k, k); x.fillStyle = '#fff'; x.beginPath(); for (const [u, v] of [[-10, 46], [10, 46], [10, -8], [32, 14], [32, -14], [0, -46], [-32, -14], [-32, 14], [-10, -8]]) x.lineTo(u, v); x.fill(); x.restore(); };
  x.textBaseline = 'middle';
  for (const g of N.GANTRIES) for (const p of g.panels) {
    const [ox, oy] = cell(p.cell), X = ox + 12, Y = oy + 8, w = 1000, H = 496; plate(X, Y, w, H, 26); if (p.a) road(X + 128, Y + 92, 1.15, p.a); if (p.tab) { x.fillStyle = '#fff'; F(64); x.textAlign = 'left'; x.fillText(p.tab, X + 48, Y + 84); }
    const right = p.out ? 190 : 0, y0 = p.tab || p.a ? 158 : 40, y1 = H - (p.arrows ? 122 : 40); p.lines.forEach((l, i) => { let z = 122; F(z); while (x.measureText(l).width > w - 100 - right) F(--z); x.fillStyle = '#fff'; x.textAlign = p.arrows ? 'center' : 'left'; x.fillText(l, p.arrows ? X + w / 2 : X + 48, Y + y0 + (y1 - y0) * (i + 0.5) / p.lines.length); });
    if (p.out) arrow(X + w - 118, Y + H * 0.56, 2.5, 0.78); for (let i = 0; i < (p.arrows || 0); i++) arrow(X + w * (i + 0.5) / p.arrows, Y + H - 66, 0.98);
  }
  for (const b of N.BOARDS) { const [ox, oy] = cell(b.cell); if (b.what.length === 3) { plate(ox + 12, oy + 8, 1000, 496, 22); b.what.forEach((l, i) => { const [, a, q] = l.match(/^(.*) (\d+)$/); F(116); x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText(a, ox + 58, oy + 100 + i * 156); x.textAlign = 'right'; x.fillText(`${q} km`, ox + 962, oy + 100 + i * 156); }); continue; }
    if (b.what === 'free') { x.save(); x.beginPath(); x.arc(ox + 256, oy + 256, 244, 0, 6.3); x.fillStyle = '#e9ebea'; x.fill(); x.clip(); x.strokeStyle = '#17181a'; x.lineWidth = 17; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(ox + 256 - 200 + i * 36, oy + 256 + 200 + i * 36); x.lineTo(ox + 256 + 200 + i * 36, oy + 256 - 200 + i * 36); x.stroke(); } x.restore(); x.strokeStyle = '#17181a'; x.lineWidth = 8; x.beginPath(); x.arc(ox + 256, oy + 256, 236, 0, 6.3); x.stroke(); }
    else { const tri = (q, col) => { x.fillStyle = col; x.beginPath(); x.moveTo(ox + 256, oy + 30 + q * 1.6); x.lineTo(ox + 496 - q * 1.5, oy + 460 - q * 0.8); x.lineTo(ox + 16 + q * 1.5, oy + 460 - q * 0.8); x.fill(); }; tri(0, '#b9151b'); tri(40, '#e9ebea'); x.fillStyle = '#17181a'; x.beginPath(); x.arc(ox + 262, oy + 214, 26, 0, 6.3); x.fill(); x.lineWidth = 30; x.lineCap = 'round'; x.strokeStyle = '#17181a'; x.beginPath(); x.moveTo(ox + 250, oy + 260); x.lineTo(ox + 230, oy + 330); x.lineTo(ox + 190, oy + 396); x.moveTo(ox + 230, oy + 330); x.lineTo(ox + 268, oy + 396); x.moveTo(ox + 250, oy + 268); x.lineTo(ox + 306, oy + 316); x.stroke(); x.lineWidth = 12; x.beginPath(); x.moveTo(ox + 288, oy + 262); x.lineTo(ox + 340, oy + 392); x.stroke(); x.beginPath(); x.ellipse(ox + 366, oy + 396, 50, 26, 0, Math.PI, 0); x.fill(); } }
  const t = finish(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
/** Late autumn: rust, amber and a last dull green among the pines, many trees already bare. */
export const BAHN_KIT = { e: E, N, build: [roadChunk, landChunk, steelChunk, signChunk], paint: () => [ROAD_FS, LAND_FS, SOLID_FS, SIGN_FS], sky: () => SKY_FS, signs, atlas: () => atlas(AUTUMN), plant, lamps: false, wood: LOOK.wood, woods };
const AUTUMN = { hues: [24, 32, 18, 52], sat: 1.05, light: 1.30, shade: '#3a2a18' };
