// What the bike and rider are made of. Shared by the built-in cockpit and a loaded model.
import * as THREE from 'three';
import { carbonWeave, knurl, scratches, leatherSkin, knit, sleeveSkin } from './textures.js';

const std = (color, metalness, roughness, o) => new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide, ...o });
const weave = carbonWeave(), grip = knurl(), punched = leatherSkin(true), hide = leatherSkin(false), net = knit(), n2 = (k) => new THREE.Vector2(k, k); grip.repeat.set(1, 1);
export const MAT = {
  carbon: new THREE.MeshPhysicalMaterial({ map: weave.map, normalMap: weave.normal, normalScale: new THREE.Vector2(0.5, 0.5), color: '#a2a3a4', metalness: 0.7, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.04, side: THREE.DoubleSide }),
  black: std('#0b0c0d', 0.2, 0.55), matte: std('#0c0d0e', 0, 0.85), rubber: std('#08090a', 0, 0.92), satin: std('#16181a', 0.75, 0.42),
  clamp: std('#2b2e32', 0.92, 0.36), alloy: std('#8f9599', 0.95, 0.3), chrome: std('#d9dde0', 1, 0.12), titanium: std('#8a7a62', 0.95, 0.28), steel: std('#77797c', 0.95, 0.34),
  green: std('#0a8a2c', 0.75, 0.3, { envMapIntensity: 1.2 }), frame: std('#0c9a2e', 0.35, 0.3), gold: std('#b98a35', 0.95, 0.28), damper: std('#0d0e10', 0.85, 0.3), fluid: new THREE.MeshPhysicalMaterial({ color: '#3a2508', metalness: 0, roughness: 0.12, clearcoat: 1, side: THREE.DoubleSide }),
  grip: std('#0b0c0d', 0, 0.8, { normalMap: grip, normalScale: new THREE.Vector2(1.6, 1.6) }), red: std('#4a0605', 0.1, 0.3, { emissive: '#ff1206', emissiveIntensity: 0.3 }), amber: std('#8a4206', 0.1, 0.25), lens: std('#a9b4bd', 0.2, 0.08),
  leather: std('#26282b', 0, 0.52, { map: punched.map, normalMap: punched.normal, normalScale: n2(0.9) }), leather2: std('#2c2f32', 0, 0.62, { map: hide.map, normalMap: hide.normal, normalScale: n2(0.7) }), mesh: std('#1b1c1f', 0, 0.86, { normalMap: net, normalScale: n2(1.1) }), stitch: std('#5a5f64', 0, 0.7), suit: std('#3c3f44', 0, 0.52, { normalScale: n2(1.0) }),
};

/** Marks a material as a light source, so it may bloom. See the bright pass in post.js. */
export const source = (m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 2.;'); }; m.customProgramCacheKey = () => 'source'; return m; };
// The tail lens: two blocks of lit bars, one each side, dark between them until the brake fills it in. Object space is bike space here.
MAT.red.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLens = position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens;').replace('#include <emissivemap_fragment>', `float ax = abs(vLens.x), bar = smoothstep(.026, .031, ax) * smoothstep(.086, .079, ax), row = smoothstep(.10, .22, abs(fract((vLens.y - .92) * 62. - ax * 5.) - .5) * 2.), lens = bar * (.30 + .70 * row) + .030 + .10 * smoothstep(.9, 1.8, emissive.r) * (1. - bar); totalEmissiveRadiance *= lens;`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1. + step(.2, lens);');
}; MAT.red.customProgramCacheKey = () => 'tail';
/** Every picture on every material: mipmaps, and as much anisotropic filtering as the card has. */
export function sharpen(renderer, ...things) {
  const max = renderer.capabilities.getMaxAnisotropy(), one = (m) => { for (const t of Object.values(m)) if (t?.isTexture && !t.isRenderTargetTexture && (t.anisotropy !== max || !t.generateMipmaps || t.minFilter !== THREE.LinearMipmapLinearFilter)) { t.anisotropy = max; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; } };
  for (const o of things) o.isObject3D ? o.traverse((c) => { for (const m of [c.material].flat()) if (m) one(m); }) : one(o);
}

/** Cloth in the wind: how hard it flaps right now (0 to about 1.6) and where the ripples are. */
export const WIND = { uFlap: { value: 0 }, uFlapT: { value: 0 } };
/**
 * Ripples that run down a sleeve and shake its cuff, in the vertex shader. metre: how long one unit of the mesh is. glove: GLSL for how much a point
 * belongs to the hand; the glove itself keeps still, its edge does not.
 */
export function flutter(s, metre, glove, along) {
  Object.assign(s.uniforms, WIND); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
    uniform float uFlap, uFlapT; float flapAt(vec3 p) { float a = dot(p, vec3(71., 43., 58.)), b = dot(p, vec3(-37., 88., 101.)), c = dot(p, vec3(24., -19., 31.)); float w = .5 + .5 * sin(c - uFlapT * .31); return (sin(a - uFlapT) * .50 + sin(b * 1.35 - uFlapT * 1.62 + 1.3) * .36 + sin(dot(p, vec3(150., -96., 118.)) - uFlapT * 2.3) * .20 * w + sin(c * .8 - uFlapT * .53) * .26) * (.45 + .60 * w); }`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
    float fw = ${glove}, fk = uFlap * (1. - smoothstep(.55, .95, fw)) * (.0037 + .0034 * smoothstep(.02, .3, fw)) ${along}; vec3 fp = position * ${metre.toFixed(6)}; float f0 = flapAt(fp); if (fk > 0.) { vec3 g = vec3(flapAt(fp + vec3(.004, 0., 0.)), flapAt(fp + vec3(0., .004, 0.)), flapAt(fp + vec3(0., 0., .004))) - f0; g /= .004; objectNormal = normalize(objectNormal - fk * .72 * (g - objectNormal * dot(g, objectNormal))); }`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n    transformed += normal * f0 * fk / ${metre.toFixed(6)};`);
}
MAT.suit.onBeforeCompile = (s) => flutter(s, 1, '0.', '* smoothstep(0., .25, uv.y) * smoothstep(1., .97, uv.y)');
/** The sleeves are painted by the graphics card, so they wait for one. */
export function dress(renderer) { const s = sleeveSkin(renderer); MAT.suit.map = s.map; MAT.suit.normalMap = s.normal; MAT.suit.needsUpdate = true; }

/** Smoked screen: physically lit, but its highlights and the shift-light glow stay bright however clear the glass is. */
export function glassMaterial() {
  const u = { uScr: { value: scratches() }, uShift: { value: 0 }, uShiftCol: { value: new THREE.Color(1, 0.45, 0.08) }, uDash: { value: 0 }, uRev: { value: 0 }, uDrops: { value: 0 } };
  const m = new THREE.MeshPhysicalMaterial({ color: '#0a0d10', metalness: 0, roughness: 0.1, ior: 1.49, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.13, envMapIntensity: 0.32, side: THREE.DoubleSide, depthWrite: false, premultipliedAlpha: true });
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPane; varying vec2 vPane;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = aPane;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPane; uniform sampler2D uScr; uniform float uShift, uDash, uRev, uDrops; uniform vec3 uShiftCol; float dh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }')
      .replace('#include <opaque_fragment>', /* glsl */`
        float scr = texture2D(uScr, vPane * vec2(1.6, 1.4)).r, facing = abs(dot(normalize(normal), normalize(vViewPosition)));
        vec3 shine = outgoingLight * (1. + scr * 2.5) + scr * (totalEmissiveRadiance + reflectedLight.directSpecular * 3. + .0035);
        float low = exp(-vPane.y * 4.2) * exp(-pow((vPane.x - .5) * 3.4, 2.)), pips = .72 + .28 * cos((vPane.x - .5) * 110.);
        shine += uShiftCol * uShift * low * pips * .16 + vec3(.30, .55, .9) * uDash * exp(-vPane.y * 9.) * exp(-pow((vPane.x - .57) * 9., 2.)) * .02;
        // the rev strip itself, mirrored low in the screen once the engine is past 12,000
        float along = (vPane.x - .22) / .56, seg = smoothstep(.0, .16, fract(along * 20.)) * smoothstep(1., .84, fract(along * 20.)), inBar = step(0., along) * step(along, 1.) * smoothstep(uRev + .01, uRev - .02, along), ghost = exp(-pow((vPane.y - .15 + .10 * pow(along - .5, 2.)) / .030, 2.)) + .35 * exp(-pow((vPane.y - .15) / .085, 2.));
        shine += mix(vec3(1., .62, .12), vec3(1., .07, .03), smoothstep(.62, .84, along)) * inBar * (.45 + .55 * seg) * ghost * uShift * .22;
        float edge = smoothstep(.965, .99, vPane.y); float tint = clamp(opacity + (1. - facing) * .16 + scr * .05 + edge * .35, 0., .9);
        // after rain, if wanted: a few beads left along the top and sides of the screen
        if (uDrops > .5) { float rimw = max(smoothstep(.55, .95, vPane.y), smoothstep(.30, .47, abs(vPane.x - .5))); for (int k = 0; k < 2; k++) { vec2 g = vPane * vec2(1.15, 1.) * (k == 0 ? 26. : 47.), i = floor(g), f = fract(g) - .5; float h = dh(i + float(k) * 7.); if (h > .26 * rimw) continue; float R = .10 + .16 * dh(i + 3.); vec2 o = (f - (vec2(dh(i + 5.), dh(i + 8.)) - .5) * .4) / R; float r = length(o); if (r > 1.) continue; float rim = smoothstep(.55, 1., r) * smoothstep(1., .9, r); shine = shine * (1. - .3 * rim) + (smoothstep(.36, .0, length(o - vec2(-.3, .4))) * .055 + smoothstep(.7, .2, length(o - vec2(.2, -.45))) * .010) * (vec3(.9, .95, 1.) + reflectedLight.indirectSpecular * 4.); tint = clamp(tint + rim * .30, 0., .9); } }
        gl_FragColor = vec4(shine + vec3(.10, .12, .14) * edge * .12, tint);`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  return m;
}
/** Give a screen its own flat coordinates: x across, y from the bottom edge (0) to the top (1). */
export function paneCoords(geo) {
  const p = geo.attributes.position, a = new Float32Array(p.count * 2); geo.computeBoundingBox(); const b = geo.boundingBox;
  for (let i = 0; i < p.count; i++) { a[i * 2] = (p.getX(i) - b.min.x) / (b.max.x - b.min.x); a[i * 2 + 1] = (p.getY(i) - b.min.y) / (b.max.y - b.min.y); }
  geo.setAttribute('aPane', new THREE.BufferAttribute(a, 2)); return geo;
}

/** Lay a 2 cm weave over any shape by projecting from whichever side each triangle faces. geo must be non-indexed. */
export function boxUV(geo, size = 0.0095) {
  const p = geo.attributes.position.array, uv = new Float32Array(p.length / 3 * 2);
  for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx), [a, b] = nx > ny && nx > nz ? [2, 1] : ny > nz ? [0, 2] : [0, 1];
    for (let k = 0; k < 3; k++) { uv[(i / 3 + k) * 2] = p[i + k * 3 + a] / size; uv[(i / 3 + k) * 2 + 1] = p[i + k * 3 + b] / size; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}

/** Light for the bike: night sky reflections, plus the four nearest highway lamps as they sweep past. Two of these exist (cockpit, crash). */
export const SUN_R = 1.9, SUN_FAR = 60;
export class LampRig {
  constructor(scene) {
    this.scene = scene; this.hemi = new THREE.HemisphereLight(0x8fa3d8, 0x3a2a24, 0.1); scene.add(this.hemi);
    // the sun, on the open highway only: it carries a small picture of the leaf shadows with it
    const sun = this.sun = new THREE.SpotLight(0xffffff, 0, 0, Math.atan(SUN_R / SUN_FAR), 0, 0); sun.visible = false; sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.near = SUN_FAR - 4; sun.shadow.camera.far = SUN_FAR + 4; sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.012; sun.shadow.radius = 2; scene.add(sun, sun.target);
    this.l = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 46, 1.6); scene.add(l); return l; });
    // whoever is near: 0 red and blue of a cruiser, 1 the tail lamps ahead
    this.near = [0, 1].map(() => { const l = new THREE.PointLight(0xff2a18, 0, 26, 1.8); scene.add(l); return l; });
  }
}
