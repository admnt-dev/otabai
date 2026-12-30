// What the bike's paint, carbon and glass reflect. Every kind of place has its own small surroundings, filtered for shiny and dull surfaces
// alike (PMREM), in four versions with the lamps a quarter of their spacing further along. Each frame two or four of them are blended into the
// one map the materials read: that makes the lamps slide over the tank as you pass under them, and one district fade into the next.
import * as THREE from 'three';
import * as R from './road.js';
import * as P from './scenery.js';
import { DAYLIGHT, NOW } from './day.js';

const PHASES = 4, SIZE = 128, FADE = 1.1;        // seconds from one place to the next
const NEON = [[1, 0.06, 0.30], [0.05, 0.65, 1], [1, 0.74, 0.05], [0.65, 0.10, 1], [0.04, 0.95, 0.45], [1, 0.16, 0.05], [0.95, 0.95, 1]];
const GOLD = [[1, 0.62, 0.22], [1, 0.72, 0.36], [1, 0.52, 0.14], [1, 0.84, 0.60]];
/** Name of the surroundings at metre s of road e. */
function placeOn(e, s) {
  if (e.type === 'open') return e.id;
  const home = e.type === 'main' ? e.id : e.home === 'ginza' ? 'kasumigaseki' : e.home, lamp = P.colorOn(e, s) !== P.COLORS.LED ? 'amber' : 'white';
  return P.roofOn(e, s) > 0 ? `tunnel ${lamp}` : e.type === 'street' ? `street ${e.id.replace('-street', '')} ${lamp}` : `${home} ${lamp}`;
}

export class Mirrors {
  constructor(renderer) {
    this.r = renderer; this.maps = new Map(); this.now = null; this.was = null; this.k = 1;
    this.box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), new THREE.ShaderMaterial({ side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false, uniforms: { a: { value: null }, b: { value: null }, c: { value: null }, d: { value: null }, w: { value: new THREE.Vector4() }, lod: { value: 0 } }, vertexShader: 'varying vec3 v; void main(){ v = (modelMatrix * vec4(position, 0.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w; }', fragmentShader: 'varying vec3 v; uniform samplerCube a, b, c, d; uniform vec4 w; uniform float lod; void main(){ vec3 n = normalize(v); vec4 s = textureLod(a, n, lod) * w.x + textureLod(b, n, lod) * w.y; if (w.z + w.w > 0.) s += textureLod(c, n, lod) * w.z + textureLod(d, n, lod) * w.w; gl_FragColor = vec4(s.rgb, 1.); }' }));
    this.cam = new THREE.CubeCamera(1, 10, null); this.wait = 0;
  }
  build(sky) {
    for (const l of this.maps.values()) for (const t of l) t.dispose(); this.maps.clear(); this.sky = sky; this.now = this.was = null; this.gen = new THREE.PMREMGenerator(this.r);
    const names = new Set(); for (const e of R.EDGES) for (let s = 10; s < e.len; s += 40) names.add(placeOn(e, s)); for (const n of names) this.maps.set(n, Array.from({ length: PHASES }, (_, i) => this.make(n, i / PHASES))); this.gen.dispose();
    if (!this.out) { const o = this.out = new THREE.WebGLCubeRenderTarget(SIZE, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false }), t = this.maps.values().next().value[0]; for (const m of t.mipmaps) o.texture.mipmaps.push({ width: m.width, height: m.height }); o.texture.isPMREMTexture = true; o.texture.name = 'mirrors'; }
    this.wait = 0;
  }
  /** Surroundings of one kind, seen from the saddle, -z ahead. shift: how far the lamps have come, 0 to 1 of their spacing. */
  make(name, shift) {
    if (name === 'open' || name === 'bahn') {
      // The highway by day. This one stays put when the road turns, as the sun does.
      const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...this.day, sh: { value: shift } }, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `precision highp float; varying vec3 v; uniform float sh; ${DAYLIGHT}
        void main() { vec3 n = normalize(v), c = deckSky(n, daySky(n)); float t = 14. / max(abs(n.x), .02), y = n.y * t + 1., along = (n.z * t) / 40. + sh; float wood = textureLod(uCanopy, vec2(along, clamp(y / 19., .002, .998)), 2.5).r * step(y, 19.) * step(0., y) * smoothstep(400., 90., t); c = mix(c, vec3(.075, .085, .030) * uDay.x * (.6 + y * .06), wood * .45 * smoothstep(.0, .5, chash(floor(vec2(along * 3., 1.)))));
          float a = max(0., dot(n, uSunD)); c = min(c, vec3(4.)) * (1. + a * .15); vec3 low = abs(n.x / min(n.y, -.01)) < 6. ? vec3(.30, .29, .27) : vec3(.12, .11, .045); { float q = n.z / max(n.y, .02) * 34. / 160. + sh; c += vec3(1., .80, .56) * uDay.w * 26. * smoothstep(.10, .02, abs(fract(q + .5) - .5) * 160. / 34. * .5) * smoothstep(.12, .02, abs(abs(n.x / max(n.y, .02)) - .85)) * step(.15, n.y); } low *= uDay.x; c = mix(c, low, smoothstep(.01, -.05, n.y)); gl_FragColor = vec4(c, 1.); }` })));
      const t = this.gen.fromScene(s, 0.004, 0.1, 120, { size: SIZE }), tex = t.texture, kill = tex.dispose.bind(tex); s.children[0].geometry.dispose(); s.children[0].material.dispose(); tex.dispose = () => { kill(); t.dispose(); }; return tex;
    }
    const S = this.sky, s = new THREE.Scene(), W = name.split(' '), tunnel = W[0] === 'tunnel', street = W[0] === 'street', at = street ? W[1] : W[0], lamp = W[W.length - 1] === 'amber' ? P.COLORS.AMBER : P.COLORS.LED, col = (a, k = 1) => new THREE.Color(a[0] * k, a[1] * k, a[2] * k), bay = at === 'bayshore', shib = at === 'shibuya', shin = at === 'shinjuku';
    const hor = shib ? [0.20, 0.07, 0.10] : shin ? [0.20, 0.12, 0.05] : bay ? [0.07, 0.12, 0.23] : [0.12, 0.09, 0.11], mid = bay ? [S.mid[0] * 1.3 + 0.008, S.mid[1] * 1.6 + 0.016, S.mid[2] * 1.6 + 0.045] : S.mid, ground = shib ? (street ? [0.020, 0.010, 0.016] : [0.034, 0.012, 0.016]) : shin ? [0.026, 0.016, 0.007] : bay ? [0.006, 0.010, 0.018] : [0.010, 0.010, 0.011];
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), H = mix(S.hor, hor, 0.65);
    s.add(new THREE.Mesh(new THREE.SphereGeometry(60, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { z: { value: col(tunnel ? [0, 0, 0] : S.zen, 0.7) }, m: { value: col(tunnel ? [0, 0, 0] : mid, 0.8) }, h: { value: col(tunnel ? [0, 0, 0] : H, 2.4) }, g: { value: col(tunnel ? lamp : ground, tunnel ? 0.012 : 1) } }, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 v; uniform vec3 z, m, h, g; void main(){ float y = normalize(v).y; vec3 c = mix(mix(h, m, smoothstep(0., .13, y)), z, smoothstep(.08, .6, y)); c = mix(c, g, smoothstep(.02, -.10, y)); gl_FragColor = vec4(c, 1.); }' })));
    const glow = (c, k, w, h, l, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshBasicMaterial({ color: col(c, k), side: THREE.DoubleSide })); o.position.set(x, y, z); s.add(o); };
    let seed = 7; for (const ch of at) seed = (seed * 31 + ch.charCodeAt(0)) % 9973; const r = () => { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; };
    if (tunnel) {
      // tiled walls that hold the lamp colour, a dark roof, and two rows of tubes sweeping overhead
      glow(lamp, 0.03, 18, 0.4, 100, 0, 6, 0); for (const x of [-9, 9.5]) glow(lamp, 0.13, 0.3, 3.4, 100, x, 2.2, 0); for (const x of [-4.7, 6.2]) for (let z = -45 + 10 * shift; z <= 50; z += 10) { glow(lamp, 11, 0.5, 0.15, 5.6, x, 4.9, z); glow(lamp, 0.42, 0.2, 1.6, 6.5, x < 0 ? -8.7 : 9.2, 3.5, z); }
    } else {
      for (const x of [-5.3, 7]) for (let z = -60 + 40 * shift; z <= 60; z += 40) glow(lamp, 17, 2.4, 0.3, 0.8, x, street ? 7.5 : 8.4, z);
      for (const x of [-9, 11]) glow(street ? [0.9, 0.85, 0.75] : lamp, street ? 0.10 : 0.028, 0.3, street ? 2.8 : 1.2, 100, x * (street ? 1.25 : 1), street ? 1.2 : -0.1, 0);
      const boards = (list, n, k, near, far, tall) => { for (let i = 0; i < n; i++) for (const g of [-1, 1]) { const w = 2 + r() * 6, h = 1.2 + r() * tall; glow(list[Math.floor(r() * list.length)], k * (0.5 + r()), 0.3, h, w, g * (near + r() * (far - near)), 1.5 + h / 2 + r() * (street ? 8 : 5), -48 + (i + r()) * 96 / n); } };
      if (shib) boards(NEON, street ? 13 : 8, street ? 1.5 : 1.0, street ? 14 : 17, street ? 17 : 26, 6);
      if (shin) { boards(GOLD, street ? 10 : 9, street ? 1.1 : 0.8, street ? 14 : 17, 26, 5); if (street) boards(NEON, 6, 1.0, 14, 16, 8); for (const g of [-1, 1]) glow([1, 0.66, 0.30], 0.16, 0.4, 2.2, 90, g * 24, 1.8, 0); }
      if (at === 'ginza') { boards([[1, 0.90, 0.74], [1, 0.78, 0.50], [0.8, 0.9, 1]], 9, 0.85, 14, 18, 5); }
      if (at === 'kasumigaseki') boards([[0.8, 0.88, 1], [1, 0.8, 0.55]], 4, 0.35, 24, 34, 4);
      if (bay) { for (const g of [-1, 1]) { for (const z of [-34, 38]) glow([0.86, 0.93, 1], 1.5, 1.6, 34, 1.6, g * 11, 15, z); for (let i = 0; i < 12; i++) glow([0.86, 0.93, 1], 2.4, 0.35, 0.35, 0.8, g * 10.5, 5 + 13 * ((i - 5.5) / 5.5) ** 2, -44 + i * 8); glow([0.35, 0.55, 0.9], 0.10, 0.3, 0.5, 100, g * 40, 0.4, 0); } }
    }
    const t = this.gen.fromScene(s, 0.006, 0.1, 120, { size: SIZE }); s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); const tex = t.texture; const kill = tex.dispose.bind(tex); tex.dispose = () => { kill(); t.dispose(); }; return tex;
  }

  /** The map for ride distance s. */
  at(s, dt) {
    const here = R.where(s), name = placeOn(here.e, s - here.S0); if (here.e.type === 'open' && (!this.maps.has(name) || this.turn !== NOW.turn)) { this.turn = NOW.turn; const old = this.maps.get(name); if (old) for (const t of old) t.dispose(); this.now = null; this.gen = new THREE.PMREMGenerator(this.r); this.maps.set(name, Array.from({ length: PHASES }, (_, i) => this.make(name, i / PHASES))); this.gen.dispose(); } const l = this.maps.get(name) || this.maps.values().next().value; if (l !== this.now) { this.was = this.now; this.now = l; this.k = this.was ? 0 : 1; }
    this.k = Math.min(1, this.k + dt / FADE); if ((this.wait -= dt) > 0) return this.out.texture; this.wait = 1 / 75;      // smooth enough for a reflection, and free at 500 frames a second
    const k = this.k * this.k * (3 - 2 * this.k), gap = name.startsWith('tunnel') ? 10 : P.CELL, f = ((((s - gap / 2) / gap) % 1) + 1) % 1 * PHASES, i = Math.floor(f) % PHASES, j = (i + 1) % PHASES, m = f - Math.floor(f), old = this.was || l, u = this.box.material.uniforms;
    u.a.value = l[i]; u.b.value = l[j]; u.c.value = old[i]; u.d.value = old[j]; u.w.value.set(k * (1 - m), k * m, (1 - k) * (1 - m), (1 - k) * m);
    const o = this.out, c = this.cam, auto = this.r.autoClear; c.renderTarget = o; this.r.autoClear = false; for (let n = 0; n < o.texture.mipmaps.length; n++) { u.lod.value = n; c.activeMipmapLevel = n; o.viewport.set(0, 0, SIZE >> n, SIZE >> n); c.update(this.r, this.box); } o.viewport.set(0, 0, SIZE, SIZE); this.r.autoClear = auto; return o.texture;
  }
}
