// ---------------------------------------------------------------------------
// Drawing the traffic: one instanced mesh per kind of vehicle, one for all the
// light they throw on the road, one for their shadows. Two sets of shaders, the
// city at night and the highway in the sun, share the same bodies.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as R from './road.js';
import * as P from './scenery.js';
import { SKY, LIGHT } from './world.js';
import { DAYLIGHT, NOW, castMaterial } from './day.js';
import { KINDS, paintFor, PAINT, GLASS, BLACK, TAIL, HEAD, BLINK_L, BLINK_R, PLATE, BOX, RIM, STOP, GREY, TEX, TYRE, RED, BLUE, fleet } from './vehicles.js';
import { MAX, setKinds } from './traffic.js';
import { TUNING as T } from './tuning.js';

const DRAWN = fleet(null); setKinds(DRAWN);
const NEAR = 50;
const f = (x) => Number(x).toFixed(4);
const VS = /* glsl */`
  attribute float aKind; attribute vec4 aPin, aRoad, aLit; attribute vec3 aTint, aUv; varying vec3 vUv;
  varying vec3 vW, vN, vR, vL, vV; varying vec4 vLit; varying vec3 vTint; flat varying int vK; varying vec2 vTan; varying float vGone, vRnd;
  void main() {
    vK = int(aKind + .5); vUv = aUv; vLit = aLit; vTint = aTint; vRnd = aRoad.w; mat4 M = modelMatrix * instanceMatrix; vec3 p = position; float dist = length(M[3].xyz - cameraPosition);
    vec3 nn = normal; if (aPin.w > 1.5) { float a = -mod(aRoad.x, 6.283185 * aPin.z) / aPin.z, c = cos(a), s = sin(a); vec2 o = p.yz - aPin.xy; p.yz = aPin.xy + vec2(o.x * c - o.y * s, o.x * s + o.y * c); nn.yz = vec2(nn.y * c - nn.z * s, nn.y * s + nn.z * c); }      // wheels turn as far as the car has come
    else if (aPin.w > .5) { vec2 o = p.xy - aPin.xy; p.xy += clamp(o * vec2(.25, 1.) * (clamp(dist / 90., 1., 5.) - 1.), -.05, .05); p.z += sign(aPin.z) * min(.25, dist * .0004); }      // lamps never get smaller than a pixel
    vec4 w = M * vec4(p, 1.); vW = w.xyz; vL = p; vec3 T = normalize((M * vec4(0., 0., -1., 0.)).xyz); vTan = normalize(T.xz);
    vN = vec3(-nn.z, nn.x, nn.y); vR = vec3(aRoad.x - p.z, aRoad.y + p.x, p.y); vec3 v = cameraPosition - w.xyz; vV = vec3(dot(v.xz, vTan), dot(v.xz, vec2(-vTan.y, vTan.x)), v.y); vGone = 0.; gl_Position = projectionMatrix * viewMatrix * w;
  }`;
// What a surface is made of, the same day and night.
const SURFACE = /* glsl */`
  uniform sampler2DArray uSkin;
  float seam(float x, float at, float fw) { return 1. - smoothstep(.004, .010 + fw, abs(x - at)); }
  void surface(out vec3 alb, out float rough, out float metal, out float coat, inout vec3 N) {
    float side = abs(N.y); vec3 tint = vTint; if (vTint.r > 1.5) { bool tokyo = vTint.r > 2.5, bahn = vTint.r > 3.5; if (bahn) { tint = vec3(.36, .37, .385); float up = abs(vL.y - .70); tint = mix(tint, vec3(.012, .050, .30), step(.5, side) * step(up, .13)); tint = mix(tint, vec3(.55, .62, .05), step(.5, side) * step(abs(vL.y - .53), .022)); tint = mix(tint, vec3(.012, .050, .30), step(.8, abs(N.z)) * step(abs(abs(vL.x) - .34), .09) * step(.7, vL.y)); } else { float white = tokyo ? smoothstep(.79, .80, vL.y) : max(step(1.30, vL.y), step(.55, side) * step(-.82, vL.z) * step(vL.z, 1.02) * step(.36, vL.y)); tint = mix(vec3(.012, .013, .015), vec3(.62, .63, .63), white); if (!tokyo) tint = mix(tint, vec3(.02, .07, .26), step(.55, side) * step(abs(vL.y - .74), .035)); } }
    alb = tint; rough = .34; metal = .0; coat = 1.; float fz = fwidth(vL.z) + uSmear;
    if (vK == ${PAINT}) { float k = max(seam(vL.z, .42, fz), seam(vL.z, -.62, fz)) * step(.7, side) * step(.34, vL.y) * exp(-fz * 14.); alb *= 1. - .75 * k; alb = mix(alb, vec3(.05, .046, .04), smoothstep(.62, .22, vL.y) * .45); }
    else if (vK == ${TEX}) { vec4 t = texture(uSkin, vUv); vec3 c = pow(t.rgb, vec3(2.2)); alb = mix(c * .9, tint * pow(t.r / .92, 1.7), t.a); alb = mix(alb, vec3(.05, .046, .04), smoothstep(.55, .22, vL.y) * .35); rough = mix(.55, .32, t.a); coat = mix(.22, 1., t.a); metal = t.a * .34 * step(.4, fract(vRnd * 5.3)) * step(vTint.r, 1.5) + (1. - t.a) * smoothstep(.45, .75, c.g) * .7; }
    else if (vK == ${TYRE}) { vec3 c = vUv.z > .5 ? pow(texture(uSkin, vUv).rgb, vec3(2.2)) : vec3(.02); alb = c * 1.1; metal = smoothstep(.10, .30, c.g) * .8; rough = mix(.8, .32, metal); coat = 0.; }
    else if (vK == ${GLASS}) { alb = vec3(.006, .008, .010); rough = .06; }
    else if (vK == ${BOX}) { alb = mix(vTint, vec3(.40, .41, .405), step(.35, vRnd)); float rib = (1. - smoothstep(.02, .06 + fz, abs(fract(vL.z / .6) - .5) * .6)) * exp(-fz * 5.) * step(.7, side); alb *= (1. - .18 * rib) * mix(.70, 1., smoothstep(.9, 2.3, vL.y)); float band = step(.62, vRnd) * step(.7, side) * step(abs(vL.y - 1.95), .16); alb = mix(alb, vTint * .8 + .02, band); rough = .5; coat = .35; }
    else if (vK == ${RIM}) { alb = vec3(.42, .43, .44); metal = .8; rough = .35; coat = 0.; }
    else if (vK == ${GREY}) { alb = vec3(.20, .205, .21); rough = .5; coat = .3; }
    else if (vK == ${PLATE}) { alb = vec3(.55, .56, .53); float d = step(.30, fract(vL.x * 22. + .2)) * step(abs(vL.x), .13) * step(abs(fract(vL.y * 9.) - .5), .32); alb *= 1. - .7 * d * exp(-fwidth(vL.x) * 60.); rough = .6; coat = 0.; }
    else if (vK == ${BLACK}) { alb = vec3(.012); rough = .75; coat = 0.; }
    else if (vK == ${RED} || vK == ${BLUE}) { alb = vK == ${RED} && vTint.r < 3.5 ? vec3(.16, .006, .008) : vec3(.008, .02, .20); rough = .12; }
    else { alb = vK == ${HEAD} ? vec3(.30, .31, .32) : vK == ${TAIL} || vK == ${STOP} ? vec3(.10, .004, .003) : vec3(.14, .045, .006); rough = .15; }
  }
  // Lamps. vLit: brake, blinker (-1, 0, 1, 2 for both), headlights on, how strong a tail light is at rest.
  vec3 lamps(out float src) {
    vec3 e = vec3(0.); src = 0.; float ribs = vUv.z > .5 ? .25 + 1.3 * dot(texture(uSkin, vUv).rgb, vec3(.45, .35, .2)) : .72 + .28 * cos(vL.x * 95.) * exp(-fwidth(vL.x) * 40.);
    if (vK == ${TAIL}) { e = vec3(1., .030, .012) * (vLit.w + vLit.x * 5.5) * ribs; src = 1.; }
    if (vK == ${STOP}) { e = vec3(1., .035, .015) * vLit.x * 6.5; src = step(.1, vLit.x); }
    if (vK == ${HEAD}) { e = vec3(1., .95, .86) * vLit.z * (vUv.z > .5 ? ribs : 1.); src = step(.1, vLit.z); }
    if ((vK == ${RED} || vK == ${BLUE}) && vLit.y > 2.5) { float x = fract(uTime * 1.6) - (vK == ${RED} ? 0. : .5), a = step(0., x) * step(x, .5) * step(fract(x * 4.), .6); e = (vK == ${RED} && vTint.r < 3.5 ? vec3(1., .035, .03) : vec3(.07, .20, 1.)) * 16. * a; src = step(.5, a); }
    float on = vLit.y > 2.5 ? 0. : vLit.y > 1.5 ? 1. : vK == ${BLINK_L} ? max(0., -vLit.y) : vK == ${BLINK_R} ? max(0., vLit.y) : 0.; if ((vK == ${BLINK_L} || vK == ${BLINK_R}) && on > 0.) { e = vec3(1., .42, .035) * 9. * step(fract(uTime * 1.45), .55); src = step(fract(uTime * 1.45), .55); }
    return e;
  }`;
const VARY = 'precision highp float; precision highp int; precision highp sampler2DArray; varying vec3 vUv, vW, vN, vR, vL, vV; varying vec4 vLit; varying vec3 vTint; flat varying int vK; varying vec2 vTan; varying float vGone, vRnd;';
const NIGHT_FS = /* glsl */`${VARY} ${SKY} ${LIGHT} ${SURFACE}
  void main() {
    vec3 V = normalize(vV), N = normalize(vN), alb; float rough, metal, coat; if (dot(N, V) < 0.) N = -N; surface(alb, rough, metal, coat, N);
    float s = vR.x, d = vR.y, h = vR.z, kc = floor(s / ${f(P.CELL)}); vec4 here = cell(kc); vec3 lit = vec3(0.), spec = vec3(0.); float pw = mix(150., 12., rough);
    for (int i = -2; i <= 2; i++) { float k = kc + float(i); vec4 L = cell(k); if (L.a > .5) continue; vec4 D = heads(k); float ds = k * ${f(P.CELL)} + ${f(P.CELL / 2)} - s;
      for (int j = 0; j < 2; j++) { vec3 l = vec3(ds, (j == 0 ? D.x : D.y) - d, ${f(P.LAMP_H)} - h); float q = dot(l, l) + uSmear * uSmear * .25 + .4; l /= sqrt(q); q += 14.; vec3 e = L.rgb * 62. * pow(max(l.z, 0.), .7) / q; lit += e * max(0., dot(N, l) * .85 + .15); spec += e * pow(max(0., dot(N, normalize(l + V))), pw) * pw * .10; } }
    if (here.a > .5) { lit += here.rgb * tunnelLight(vec3(s, d, h), N, uSmear, here.a); vec3 l = normalize(vec3(V.x * -.2, (V.y > 0. ? ${f(P.TUN_D[0])} : ${f(P.TUN_D[1])}) - d, ${f(P.TUN_H)} - h)); spec += here.rgb * pow(max(0., dot(N, normalize(l + V))), 40.) * 1.4; }
    float open = 1. - .8 * here.a; vec3 glow = glowAt(s); lit += glow * (.35 + .65 * abs(N.y)) * open * 1.3 + ((uMid * 1.6 + uZen) * (.6 + .4 * N.z) + uHor * .5) * open + here.rgb * .085 * (.65 - .35 * N.z);
    float ao = mix(.28, 1., smoothstep(.05, .75, h)); lit *= ao;
    vec3 hl = uHeadP - vW; float hb = beam(vW); vec3 hr = normalize(vec3(dot(hl.xz, vTan), dot(hl.xz, vec2(-vTan.y, vTan.x)), hl.y)); lit += vec3(1., .97, .92) * hb * (.12 + .88 * max(0., dot(N, hr))) * .55; if (vK == ${TAIL} || vK == ${PLATE}) lit += hb * 1.6;
    vec3 Rw = reflect(-V, N), wr = vec3(Rw.x * vTan.x - Rw.y * vTan.y, Rw.z, Rw.x * vTan.y + Rw.y * vTan.x); float fr = coat * (.04 + .96 * pow(1. - max(dot(N, V), 0.), 5.));
    // the street in the paint: sky above, the lit road and walls below the horizon line
    vec3 mir = here.a > .5 ? here.rgb * (.05 + .10 * smoothstep(.1, .9, Rw.z)) : mix(here.rgb * .05 + glow * .35 + uMid, skyCol(vec3(wr.x, max(wr.y, 0.), wr.z)) + glow * .5 * exp(-max(wr.y, 0.) * 5.), smoothstep(-.04, .05, wr.y));
    float src; vec3 em = lamps(src); vec3 col = alb * lit * 1.15 + spec * mix(.07 * coat + .02 + fr, .6, metal) * (1. - .7 * step(.7, rough)) + mir * mix(vec3(1.), min(vec3(1.), alb * 1.7 + .12), metal * step(.9, coat)) * mix(fr + .03 * coat, .5, metal) + em;
    float dist = length(vV), fog = (1. - exp(-pow(dist * uFog, 2.))) * mix(1., .55, src); vec3 dir = -normalize(cameraPosition - vW); gl_FragColor = vec4(air(col, dist, vec3(dir.x, max(0., dir.y), dir.z), fog, here.a > .5 ? .25 : 1.), 1. + src);
  }`;
const DAY_FS = /* glsl */`${VARY} ${DAYLIGHT} ${SURFACE}
  void main() {
    vec3 V = normalize(vV), N = normalize(vN), alb; float rough, metal, coat; if (dot(N, V) < 0.) N = -N; surface(alb, rough, metal, coat, N);
    vec2 si = vec2(-vTan.y, vTan.x); vec3 L = vec3(dot(uSunD.xz, vTan), dot(uSunD.xz, si), uSunD.y); float sun = sunlight(vR.x, vR.y, vR.z, vTan, fwidth(vR.x) + fwidth(vR.y), 0.), ndl = max(0., dot(N, L)), ao = mix(.30, 1., smoothstep(.0, .7, vR.z)); vec3 H = normalize(L + V); float pw = mix(420., 16., rough);
    vec3 hl = uHeadP - vW; vec3 lit = uSunC * sun * ndl + skyFill(N.z) * ao * (1. - .6 * under(vR.x)) + lampLight(vR, N) + vec3(1., .97, .92) * dayBeam(vW) * (.15 + .85 * max(0., dot(N, normalize(vec3(dot(hl.xz, vTan), dot(hl.xz, si), hl.y))))); float fr = coat * (.04 + .96 * pow(1. - max(dot(N, V), 0.), 5.)); vec3 Rw = reflect(-V, N), wr = vec3(Rw.x * vTan.x + Rw.y * si.x, Rw.z, Rw.x * vTan.y + Rw.y * si.y);
    float tree = smoothstep(.34, .10, wr.y + .10 * sin(vR.x * .35 + wr.x * 9.)) * step(0., wr.y); vec3 mir = mix(vec3(.10, .095, .085) * uDay.x, mix(daySky(vec3(wr.x, max(wr.y, 0.), wr.z)), vec3(.055, .070, .035) * uDay.x, tree * .8), smoothstep(-.03, .04, wr.y));
    float src; vec3 em = lamps(src); vec3 col = alb * lit + uSunC * sun * pow(max(0., dot(N, H)), pw) * pw * .035 * mix(.05 + fr, .7, metal) * step(.001, ndl) * (1. - .8 * step(.7, rough)) + mir * mix(vec3(1.), min(vec3(1.), alb * 1.7 + .12), metal * step(.9, coat)) * mix(fr + .035 * coat, .55, metal) + em;
    float dist = length(vV); vec3 dir = -normalize(cameraPosition - vW); gl_FragColor = vec4(dayAir(col, dist * mix(1., .75, src), dir), 1. + src);
  }`;

// --- what their lamps do to the road ----------------------------------------------------
// Flat pieces just above the tarmac: 0 the pool ahead, 1 a narrow sheen on wet tarmac right behind each tail light, 3 a headlight's reflection in the damp surface, drawn toward your eye.
const GLOW_VS = /* glsl */`
  attribute vec4 aPart, aRoad, aLit, aLamp; varying vec2 q; varying float vPart, vK, vDist, vS; varying vec3 vC; uniform float uWet, uRain, uPud, uTime, uSheen;
  void main() {
    mat4 M = modelMatrix * instanceMatrix; q = position.xy; vPart = aPart.x; vC = vec3(1.); vK = 1.; vS = aRoad.x; vec3 w; vec3 up = normalize(M[1].xyz), fw = -normalize(M[2].xyz), rt = normalize(M[0].xyz); vec3 o = M[3].xyz; vDist = length(o - cameraPosition);
    if (vPart < .5) { w = o + fw * (aLamp.z * .5 + 6.6 + q.y * 7.6) + rt * q.x * (2.0 + 1.7 * (q.y * .5 + .5)); vC = vec3(1., .93, .80) * aLit.z * .015; vK = smoothstep(420., 160., vDist); }
    else if (vPart > 3.5) { w = o + rt * (q.x * 7. + aPart.y * 1.3) + fw * q.y * 8.; float x = fract(uTime * 1.6) - (aPart.y < 0. ? 0. : .5), a = step(0., x) * step(x, .5) * step(fract(x * 4.), .6); vC = (aPart.y < 0. && aLit.y < 3.5 ? vec3(1., .04, .03) : vec3(.06, .16, 1.)) * a * step(2.5, aLit.y) * .11; vK = smoothstep(420., 160., vDist); }
    else if (vPart < 1.5) { q.y = q.y * .5 + .5; w = o - fw * (aLamp.z * .5 + .05 + q.y * 3.4) + rt * (aPart.y * aLamp.x + q.x * (.20 + .16 * q.y)); float up1 = dot(normalize(cameraPosition - w), up); vC = vec3(1., .030, .012) * (aLit.w * .16 + aLit.x * .50); vK = (.04 + .96 * pow(1. - clamp(up1, 0., 1.), 5.)) * uWet * (.45 + .55 * uRain) * smoothstep(300., 90., vDist); }
    else {
      float tail = vPart < 2.5 ? 1. : -1.; vec3 g = o - fw * tail * aLamp.z * .5 + rt * aPart.y * aLamp.x; vec3 e = cameraPosition - g; float hc = max(.25, dot(e, up)); vec3 flat1 = e - up * dot(e, up); float D = length(flat1); vec3 t = flat1 / max(D, .01), sd = normalize(cross(up, t));
      float at = D * aLamp.y / (aLamp.y + hc), len = min(D * .92, at * 2.6 + .8); q = vec2(position.x, position.y * .5 + .5); w = g + t * (q.y * len) + sd * q.x * (.11 + D * .0022) * (1. + q.y); float face = dot(t, -fw * tail);
      vK = smoothstep(.05, .4, face) * uWet * (.30 + .5 * uPud * .5 + .7 * uRain) * smoothstep(3., 9., D) * smoothstep(520., 200., D) * (tail > 0. ? uSheen : 1. + uSheen * .8); vC = tail > 0. ? vec3(1., .035, .012) * (aLit.w * .42 + aLit.x * 1.9) : vec3(1., .95, .86) * aLit.z * .10; q.y = (q.y * len - at) / max(len - at, at) ; }
    if (vK * (vC.x + vC.y) < .0008) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec4 v = viewMatrix * vec4(w + up * .02, 1.); gl_Position = projectionMatrix * v; gl_Position.z -= .0005 * gl_Position.w + .0004;
  }`;
const GLOW_FS = /* glsl */`precision highp float; varying vec2 q; varying float vPart, vK, vDist, vS; varying vec3 vC; uniform float uFog;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  void main() {
    float a; if (vPart < .5) { float w = abs(q.x), y = q.y * .5 + .5; a = exp(-w * w * 3.4) * smoothstep(1., .72, w) * smoothstep(0., .10, y) * pow(max(0., 1. - y), 1.5) * 1.9; }
    else if (vPart > 3.5) { float r = dot(q, q); a = exp(-r * 3.2) * smoothstep(1., .55, r); }
    else if (vPart < 1.5) { a = exp(-q.x * q.x * 4.) * smoothstep(1., .5, abs(q.x)) * exp(-q.y * 3.) * smoothstep(1., .6, q.y) * smoothstep(0., .04, q.y); a *= .55 + .7 * noise(vec2(q.x * 1.6 + vS, q.y * 9. + vS * 2.)); }
    else { a = exp(-q.x * q.x * 5.) * smoothstep(1., .6, abs(q.x)) * exp(-q.y * q.y * 3.2) * smoothstep(1., .7, abs(q.y)); float n = noise(vec2(q.x * 1.3 + vS, q.y * 5. + vS * 3.)) * .6 + noise(vec2(q.x * 3. - vS, q.y * 17. + vS)) * .4; a *= smoothstep(.12, .78, n) * 1.25; }
    float k = a * vK * exp(-pow(vDist * uFog, 2.)); gl_FragColor = vec4(vC * k, 0.);
  }`;
// --- shadows ------------------------------------------------------------------------------
// A dark patch underneath, deepest between the wheels and soft at its edge. In the sun the body itself is laid flat on the road away from the light, and the darker of the two wins, so crossing panels never add up.
const UNDER_VS = 'attribute vec4 aLamp; varying vec2 q, b; varying float far; void main() { b = aLamp.wz * .5; q = position.xy * (b + .75); mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(q.x, .012, q.y, 1.); far = smoothstep(420., 200., length(M[3].xyz - cameraPosition)); gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z -= .0004 * gl_Position.w + .0002; }';
const UNDER_FS = 'precision highp float; varying vec2 q, b; varying float far; uniform float k; void main() { vec2 o = abs(q) - b + .22; float d = length(max(o, 0.)) + min(max(o.x, o.y), 0.); float a = smoothstep(.95, -.05, d); a *= a; a = max(a * .8, smoothstep(.30, -.12, d)); gl_FragColor = vec4(0., 0., 0., a * k * far); }';
export class TrafficView {
  constructor(world, day) {
    const blank = new THREE.DataArrayTexture(new Uint8Array(4).fill(255), 1, 1, 1); blank.needsUpdate = true; this.skin = { value: blank }; this.blank = blank; day = { ...day, uSkin: this.skin };
    this.group = new THREE.Group(); world.scene.add(this.group); const u = world.shared, S = world.shared, none = { value: Array.from({ length: 5 }, () => new THREE.Vector4(-999, 0, 0, 0)) };
    this.night = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: NIGHT_FS, uniforms: { ...u, uSkin: this.skin, uBase: { value: 0 }, uBand: none }, side: THREE.DoubleSide }); this.day = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: DAY_FS, uniforms: day, side: THREE.DoubleSide }); this.cast = castMaterial(day);
    const inst = this.inst = (n, size) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
    this.make(DRAWN);
    // the light on the road
    const p = [], part = [], ix = []; for (const [id, side, rows] of [[0, 0, 1], [1, -1, 3], [1, 1, 3], [2, -1, 6], [2, 1, 6], [3, -1, 6], [3, 1, 6], [4, -1, 1], [4, 1, 1]]) for (let r = 0; r < rows; r++) { const b = p.length / 3, y0 = r / rows * 2 - 1, y1 = (r + 1) / rows * 2 - 1; for (const [x, y] of [[-1, y0], [1, y0], [1, y1], [-1, y1]]) { p.push(x, y, 0); part.push(id, side, 0, 0); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 4)); g.setIndex(ix); this.ga = { road: inst(MAX, 4), lit: inst(MAX, 4), lamp: inst(MAX, 4) }; g.setAttribute('aRoad', this.ga.road); g.setAttribute('aLit', this.ga.lit); g.setAttribute('aLamp', this.ga.lamp);
    this.glow = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, uniforms: S, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }), MAX); this.glow.frustumCulled = false; this.glow.renderOrder = 4; this.glow.name = 'car-glow';
    const pl = new THREE.PlaneGeometry(2, 2); pl.setAttribute('aLamp', this.ga.lamp); this.under = new THREE.InstancedMesh(pl, new THREE.ShaderMaterial({ vertexShader: UNDER_VS, fragmentShader: UNDER_FS, uniforms: { k: { value: 0.8 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide }), MAX); this.under.instanceMatrix = this.glow.instanceMatrix; this.under.frustumCulled = false; this.under.renderOrder = 1; this.under.name = 'car-under'; this.group.add(this.glow, this.under); this.q = {}; this.lastSun = null;
  }
  /** One set per kind of vehicle. A pack's cars have a second, simpler shape for the distance, and lay that one down as their shadow. */
  make(kinds) {
    for (const s of this.sets || []) { for (const o of [s.m, s.c]) this.group.remove(o); s.m.dispose(); if (!s.k.pack) s.g.dispose(); }
    const inst = this.inst, one = (k, src, n, cast) => { const g = new THREE.BufferGeometry(); g.setIndex(src.index); for (const [q, v] of Object.entries(src.attributes)) g.setAttribute(q, v); if (!g.attributes.aUv) g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)); const a = { road: inst(n, 4), lit: inst(n, 4), tint: inst(n, 3) }; g.setAttribute('aRoad', a.road); g.setAttribute('aLit', a.lit); g.setAttribute('aTint', a.tint); const m = new THREE.InstancedMesh(g, this.lastSun ? this.day : this.night, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.name = 'car-' + k.id; const c = new THREE.InstancedMesh(cast || g, this.cast, n); c.instanceMatrix = m.instanceMatrix; c.frustumCulled = false; c.renderOrder = 2; c.name = 'cast-' + k.id; this.group.add(m, c); return { m, c, a, g, n: 0, k }; };
    this.sets = []; this.pair = new Map(); for (const k of kinds) { if (k.pack) { const lean = new THREE.BufferGeometry(); lean.setIndex(k.far.index); lean.setAttribute('position', k.far.attributes.position); const near = one(k, k.near, MAX, lean), far = one(k, k.far, MAX); lean.setAttribute('aRoad', near.a.road); this.sets.push(near, far); this.pair.set(k, [near, far]); } else { const s = one(k, k.build(), MAX); this.sets.push(s); this.pair.set(k, [s, s]); } }
  }
  /** pack: what readCars returned, or null for the drawn cars. */
  setPack(pack) { const l = fleet(pack?.kinds); setKinds(l); this.make(l); if (this.skin.value !== this.blank) this.skin.value.dispose(); this.skin.value = pack?.skin || this.blank; }
  /** Mirror passes leave out what lies on the road itself. */
  flat(on) { this.under.visible = on && this.n > 0; this.glow.visible = this.under.visible && !this.dry; for (const s of this.sets) s.c.visible = on && this.sunny && NOW.col[0] > 0.02 && s.n > 0; }
  /** back: seconds between the last physics step and this frame. */
  update(traffic, origin, back, sunny, rain, dusk = 0, me = 0) {
    if (sunny !== this.lastSun) { this.lastSun = sunny; for (const s of this.sets) s.m.material = sunny ? this.day : this.night; this.under.material.uniforms.k.value = sunny ? 0.86 : 0.93; } this.sunny = sunny; for (const s of this.sets) s.n = 0; let g = 0, cops = 0; const put4 = (A, i, a, b, c, d) => { i *= 4; A[i] = a; A[i + 1] = b; A[i + 2] = c; A[i + 3] = d; }; const q = this.q, E = this.glow.instanceMatrix.array, A = this.ga;
    const idle = sunny ? 0.35 + 0.5 * dusk : 0.85, head = sunny ? 1.6 + 3.4 * dusk : 5;
    for (const c of traffic.v) {
      if (c.off) continue; const two = this.pair.get(c.kind); if (!two) continue; const set = two[Math.abs(c.S - me) > NEAR ? 1 : 0], i = set.n++; traffic.pose(c, q, back); const co = Math.cos(q.h), si = Math.sin(q.h), sl = Math.atan(q.g), cg = Math.cos(sl), sg = Math.sin(sl), M = set.m.instanceMatrix.array, o = i * 16, nod = c.a < 0 ? Math.max(-0.02, c.a * 0.0022) : 0;
      // columns: right, up, back
      const cn = Math.cos(sl + nod), sn = Math.sin(sl + nod); void cg; void sg; M[o] = co; M[o + 1] = 0; M[o + 2] = si; M[o + 3] = 0; M[o + 4] = -si * sn; M[o + 5] = cn; M[o + 6] = co * sn; M[o + 7] = 0; M[o + 8] = -si * cn; M[o + 9] = -sn; M[o + 10] = co * cn; M[o + 11] = 0; M[o + 12] = q.x - origin.x; M[o + 13] = q.y - origin.y; M[o + 14] = q.z - origin.z; M[o + 15] = 1;
      const s = c.s - c.v * back, S = sunny ? s : P.gs(c.e, s), blink = c.cop?.on && !c.hurt ? (c.kind.cop === 'bahn' ? 4 : 3) : c.blink, h = head * (0.8 + 0.4 * c.rnd), t = idle * (0.8 + 0.5 * ((c.rnd * 7) % 1)), tint = paintFor(c.kind, (c.rnd * 13.7) % 1), Q = set.a.tint.array; if (blink > 2) cops++; put4(set.a.road.array, i, S, c.d, 0, c.rnd); put4(set.a.lit.array, i, c.brake, blink, h, t); Q[i * 3] = tint[0]; Q[i * 3 + 1] = tint[1]; Q[i * 3 + 2] = tint[2];
      for (let k = 0; k < 16; k++) E[g * 16 + k] = M[o + k]; put4(A.road.array, g, S, c.d, 0, c.rnd); put4(A.lit.array, g, c.brake, blink, h, t); put4(A.lamp.array, g, c.kind.lamp[0], c.kind.lamp[1], c.kind.L, c.kind.W); g++;
    }
    const up = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };
    for (const s of this.sets) { s.m.count = s.c.count = s.n; s.m.visible = s.n > 0; s.c.visible = sunny && dusk < 0.9 && NOW.col[0] > 0.02 && s.n > 0; if (s.n) for (const a of [s.m.instanceMatrix, s.a.road, s.a.lit, s.a.tint]) up(a, s.n); }
    this.n = g; this.glow.count = this.under.count = g; this.dry = sunny && !rain && dusk < 0.05 && !cops; this.glow.visible = g > 0 && !this.dry; this.under.visible = g > 0; if (g) for (const a of [this.glow.instanceMatrix, A.road, A.lit, A.lamp]) up(a, g);
  }
}
