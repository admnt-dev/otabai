// Every surface texture, drawn in code at start-up. Nothing is downloaded.
import * as THREE from 'three';

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Value noise that wraps after px by py cells. */
const noise = (x, y, px, py, s) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), i0 = i % px, i1 = (i + 1) % px, j0 = j % py, j1 = (j + 1) % py;
  const a = hash(i0, j0, s), b = hash(i1, j0, s), c = hash(i0, j1, s), d = hash(i1, j1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
export const seeded = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let ANISO = 16;
/** The most this graphics card can do. Set before any texture is made. */
export const setAnisotropy = (n) => { ANISO = n; };
export const finish = (c, wrap = true) => { const t = new THREE.CanvasTexture(c); if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };

/** fn(x, y) in 0..1 gives [albedo, height, roughness]. For the few small patterns still drawn on the processor. */
function surface(w, h, bump, fn) {
  const H = new Float32Array(w * h), N = canvas(w, h), n = N.getContext('2d'), im = n.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = fn(x / w, y / h)[1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, dx = (H[y * w + (x + 1) % w] - H[y * w + (x + w - 1) % w]) * bump, dy = (H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x]) * bump;
    im.data[i * 4] = 128 - dx * 127; im.data[i * 4 + 1] = 128 - dy * 127; im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255;
  }
  n.putImageData(im, 0, 0); return { normal: finish(N) };
}

// --- big surfaces are painted once by the graphics card, 2048 square, from a pattern plus photographed grain ---
const NOISE = /* glsl */`
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p, vec2 n) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 a = mod(i, n), b = mod(i + 1., n); return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y); }
  float fbm(vec2 u, vec2 n) { return noise(u * n, n) * .5 + noise(u * n * 2. + .5, n * 2.) * .28 + noise(u * n * 4. + .2, n * 4.) * .22; }`;
/** body: GLSL filling vec4 look(vec2 u): albedo, roughness, height, extra. Gives { map: those four, normal: slope }. */
function bake(renderer, size, bump, body, photo, k = 1, grey = false) {
  const rt = new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: ANISO });
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { pA: { value: photo?.map || null }, pN: { value: photo?.normal || null }, has: { value: photo ? k : 0 } }, vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; precision highp int; layout(location = 0) out vec4 A; layout(location = 1) out vec4 N; uniform sampler2D pA, pN; uniform float has; ${NOISE}\n${body}
      void main() { vec2 u = gl_FragCoord.xy / ${size}.; float e = 1. / ${size}.; vec4 c = look(u); vec2 g = vec2(look(u + vec2(e, 0.)).z - look(u - vec2(e, 0.)).z, look(u + vec2(0., e)).z - look(u - vec2(0., e)).z) * ${bump.toFixed(2)}; A = clamp(${grey ? 'vec4(c.xxx, 1.)' : 'c'}, 0., 1.); N = vec4(clamp(.5 - g * .5 + grain(u) * .5, 0., 1.), 1., 1.); }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), s = new THREE.Scene(), was = renderer.getRenderTarget(); mesh.frustumCulled = false; s.add(mesh); renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(was); mesh.geometry.dispose(); m.dispose();
  return { map: rt.textures[0], normal: rt.textures[1], rt };
}
const picture = async (src) => { const im = new Image(); im.src = src; await im.decode(); const t = new THREE.Texture(im); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.needsUpdate = true; return t; };
/** Photographed grain: { concrete: { map, normal }, asphalt: { … } }. map: r albedo around .46, g roughness, b height. A missing one just leaves the drawn pattern. */
export const photos = {};
export async function loadPhotos(list) { for (const [k, v] of Object.entries(list)) try { photos[k] = { map: await picture(v.map), normal: await picture(v.normal) }; } catch (e) { console.warn('surface photo', k, e); } }

/** 2.5 m square of asphalt, 1.2 mm to a pixel: separate stones of about 12 mm set in tar, with real pitting between them. */
export const asphalt = (r) => bake(r, 2048, 1.5, /* glsl */`
  vec2 grain(vec2 u) { return (texture(pN, u * 2.).rg * 2. - 1.) * vec2(.8) * has; }
  vec4 look(vec2 u) {
    const float N = 208.; vec2 q = u * N, i = floor(q); float near = 9., val = 0.;
    for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) { vec2 c = i + vec2(a, b), w = mod(c, N); vec2 d = c + .15 + .7 * vec2(hash(w + 31.), hash(w + 131.7)) - q; float l = dot(d, d); if (l < near) { near = l; val = hash(w + 77.3); } }
    vec3 ph = mix(vec3(.46, .74, .5), texture(pA, u * 2.).rgb, min(has, 1.)); float stone = max(0., 1. - near * (1.7 + val * 2.4)), g = noise(u * 420., vec2(420.)), f = noise(u * 96., vec2(96.)), m = noise(u * 21., vec2(21.)), l = noise(u * 5., vec2(5.)), pale = val > .86 ? .34 : 0.;
    float a = .2 + stone * (.12 + .3 * val + pale) + (g - .5) * .16 + (f - .5) * .12 + (m - .5) * .1 + (l - .5) * .08; a *= .35 + ph.r * 1.42;
    return vec4(a, .6 + (1. - stone) * .16 + (m - .5) * .3 + (ph.g - .74) * .5, .62 * sqrt(stone) * (.6 + .4 * val) + .2 * g + .12 * f + (ph.b - .5) * .5, 1.);
  }`, photos.asphalt);
/** 8 m by 8 m of sound-wall: ribbed steel cassettes half a metre tall, seams at the posts, rain streaks and road film. */
export const wallPanel = (r) => bake(r, 2048, 1.7, /* glsl */`
  vec2 grain(vec2 u) { return vec2(0.); }
  vec4 look(vec2 u) {
    float y = u.y * 2., row = fract(y * 8.), col = fract(u.x * 2.), id0 = floor(y * 8.), rib = .5 + .5 * cos(row * 31.416), flat1 = step(2.5, mod(id0, 4.));
    float joint = min(1., min(row, 1. - row) / .05), seam = min(1., min(col, 1. - col) / .006), run = noise(u * vec2(120., 6.), vec2(120., 6.)) * .6 + noise(u * vec2(360., 10.), vec2(360., 10.)) * .4, blot = fbm(u, vec2(12.)), id = hash(vec2(floor(u.x * 2.), id0)), speck = noise(u * 700., vec2(700.));
    float bolt = smoothstep(.030, .022, length((vec2(min(col, 1. - col) * 4., (row - .5) * .5) - vec2(.06, 0.))));
    float a = (.5 + (flat1 > .5 ? .08 : rib * .1) + (run - .5) * .22 + (blot - .5) * .16 + (id - .5) * .08 + (speck - .5) * .06) * (.45 + .55 * joint) * (.4 + .6 * seam) * (1. - .3 * bolt);
    return vec4(a, .5 + (blot - .5) * .3 + (run - .5) * .2, (flat1 > .5 ? .8 : rib * .75) * joint * seam * .8 + bolt * .2 + speck * .015, 1.);
  }`);
/** 4 m square of cast concrete, 2 mm to a pixel: photographed skin, form lines, tie holes, rain runs, hairline cracks. */
export const concrete = (r) => bake(r, 2048, 1.0, /* glsl */`
  vec2 grain(vec2 u) { return (texture(pN, u * vec2(2., 4.)).rg * 2. - 1.) * 1.1 * has; }
  vec4 look(vec2 u) {
    vec3 ph = mix(vec3(.46, .52, .5), texture(pA, u * vec2(2., 4.)).rgb, min(has, 1.)); float f = noise(u * 512., vec2(512.)), m = fbm(u, vec2(14.)), run = noise(u * vec2(46., 2.), vec2(46., 2.)) * .6 + noise(u * vec2(190., 5.), vec2(190., 5.)) * .4, line = min(1., min(min(u.x, 1. - u.x), abs(u.x - .5)) / .0035);
    vec2 h = (fract(u * 4.) - .5); float hole = smoothstep(.018, .032, length(h)), rust = smoothstep(.05, .0, abs(h.x)) * smoothstep(.0, -.45, h.y) * step(h.y, 0.) * step(.6, hash(floor(u * 4.)));
    float w = noise(u * 9., vec2(9.)) * .6 + noise(u * 30., vec2(30.)) * .25 + noise(u * 80., vec2(80.)) * .15, crack = smoothstep(.006, .0, abs(w - .52)) * smoothstep(.5, .62, noise(u * 4. + .3, vec2(4.)));
    float a = (.10 + ph.r * .92 + (f - .5) * .10 + (m - .5) * .22 + (run - .5) * .22) * (.55 + .45 * line) * (.45 + .55 * hole) * (1. - .5 * crack) * (1. - .28 * rust);
    return vec4(a, .62 + ph.g * .3 + (run - .5) * .15, (.25 * f + .3 * m + ph.b * .35) * line * hole - crack * .2, 1.);
  }`, photos.concrete);
/** 50 m by 20 m overlay: r damp patches, g tar repairs, b stains. Stops one asphalt tile from reading as a tile. */
export function roadWear() {
  const W = 2048, H = 1024, c = canvas(W, H), x = c.getContext('2d'), im = x.createImageData(W, H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / H, a = noise(u * 9, v * 6, 9, 6, 21) * 0.6 + noise(u * 26, v * 20, 26, 20, 22) * 0.3 + noise(u * 90, v * 60, 90, 60, 23) * 0.1;
    const k = (j * W + i) * 4; im.data[k] = Math.max(0, Math.min(1, (a - 0.4) * 4)) * 255; im.data[k + 2] = noise(u * 5, v * 40, 5, 40, 24) * 255; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round'; x.lineJoin = 'round';
  let seed = 5; const r = () => hash(seed++, 3, 77);
  for (let n = 0; n < 15; n++) {
    let px = r() * W, py = r() * H; const along = r() < 0.6, len = 6 + r() * 12; x.strokeStyle = 'rgb(0,255,0)'; x.lineWidth = 2 + r() * 2.2;
    const P = [[px, py]]; for (let k = 0; k < len; k++) { px += along ? 24 + r() * 26 : (r() - 0.5) * 22; py += along ? (r() - 0.5) * 18 : 18 + r() * 18; P.push([px, py]); }
    for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) { x.beginPath(); P.forEach(([a, b], k) => x[k ? 'lineTo' : 'moveTo'](a + ox, b + oy)); x.stroke(); }
  }
  return finish(c);
}

/** 2x2 twill weave, 2 cm square: colour, plus the slope of every tow so it catches light in alternating bands. */
export function carbonWeave() {
  const S = 256, n = 4, t = S / n, c = canvas(S, S), d = canvas(S, S), x = c.getContext('2d'), y = d.getContext('2d'), im = x.createImageData(S, S), nm = y.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = Math.floor(i / t), v = Math.floor(j / t), over = ((u + v) % 4) < 2, a = over ? (j % t) / t : (i % t) / t, slope = (a - 0.5) * 2, fibre = 0.88 + 0.24 * hash(over ? j : i, over ? v : u, 8);
    const L = (over ? 0.40 : 0.27) * (0.35 + 0.65 * Math.sqrt(1 - slope * slope * 0.92)) * fibre, k = (j * S + i) * 4, f = (fibre - 1) * 0.5;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = L * 255; im.data[k + 3] = 255; nm.data[k] = 128 + (over ? 0 : slope * 0.55 + f) * 127; nm.data[k + 1] = 128 + (over ? slope * 0.55 + f : 0) * 127; nm.data[k + 2] = 225; nm.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); y.putImageData(nm, 0, 0); const map = finish(c); map.colorSpace = THREE.SRGBColorSpace; return { map, normal: finish(d) };
}
/** Diamond knurl for the grips. */
export function knurl() { return surface(64, 64, 3, (x, y) => { const a = Math.abs(((x * 4 + y * 4) % 1) - 0.5), b = Math.abs(((x * 4 - y * 4 + 4) % 1) - 0.5), h = Math.min(1, Math.min(a, b) * 5); return [0.5, h, 0.8]; }).normal; }
/** Black leather, 26 mm square: fine creased grain, with rows of punched holes if asked. And a coarse knit for the finger tops. */
export function leatherSkin(holes) {
  const N = 8; const at = (x, y) => { let near = 9, next = 9; const q = 22, i = Math.floor(x * q), j = Math.floor(y * q); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const m = (i + a + q) % q, n = (j + b + q) % q, d = Math.hypot(i + a + hash(m, n, 5) - x * q, j + b + hash(m, n, 6) - y * q); if (d < near) { next = near; near = d; } else if (d < next) next = d; } const cell = Math.min(1, (next - near) * 2.6), r = Math.floor(y * N), u = (x * N + (r % 2) * 0.5) % 1 - 0.5, v = (y * N) % 1 - 0.5, h = holes ? Math.min(1, Math.max(0, (Math.hypot(u, v) - 0.17) * 9)) : 1; return [h, h * (0.55 + 0.3 * cell + 0.15 * noise(x * 90, y * 90, 90, 90, 7))]; };
  const c = canvas(256, 256), x = c.getContext('2d'), im = x.createImageData(256, 256); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const [h, d] = at(i / 256, j / 256), v = (0.18 + 0.82 * h) * (0.7 + 0.42 * d) * 255, k = (j * 256 + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; } x.putImageData(im, 0, 0); const map = finish(c); map.colorSpace = THREE.SRGBColorSpace; return { map, ...surface(512, 512, 1.6, at) };
}
export const knit = () => surface(128, 128, 2.2, (x, y) => { const a = Math.sin((x * 4 + y * 4) * Math.PI * 2), b = Math.sin((x * 4 - y * 4) * Math.PI * 2); return [0.5, Math.max(a, b) * 0.4 + 0.5, 0.8]; }).normal;
/** One jacket sleeve laid flat: around it left to right, shoulder to wrist bottom to top. Leather panels, a pleated stretch panel over the elbow, punched vents on the forearm, double stitching. */
export const sleeveSkin = (r) => bake(r, 2048, 2.2, /* glsl */`
  vec2 grain(vec2 u) { return vec2(0.); }
  float line(float d, float w) { return smoothstep(w, w * .4, abs(d)); }
  vec4 look(vec2 u) {
    float L = u.y * 2., out1 = abs(u.x - .75), g = noise(u * vec2(130., 230.), vec2(130., 230.)), g2 = noise(u * vec2(330., 560.), vec2(330., 560.)), soft = fbm(u, vec2(7., 12.));
    float a = .62 + (g - .5) * .16 + (soft - .5) * .22, h = .5 + g * .10 + g2 * .07 + soft * .05;
    // pleats over the point of the elbow, in ribbed cloth
    float w = .135 - .05 * pow(abs(L - 1.) / .30, 2.), pan = smoothstep(.004, -.004, max(out1 - w, abs(L - 1.) - .28)), pl = abs(sin(L * 58.)); a = mix(a, .30 + .34 * pl, pan); h = mix(h, .30 + .34 * sqrt(pl), pan);
    // cloth down the inside of the arm
    float inn = abs(u.x - .25), cloth = smoothstep(.004, -.004, inn - .085); vec2 k = u * vec2(150., 260.); float wv = .5 + .25 * (sin(k.x * 6.283) + sin(k.y * 6.283)); a = mix(a, .40 + .12 * wv, cloth); h = mix(h, .40 + .10 * wv, cloth);
    // punched vents on the forearm and the upper arm
    vec2 q = u * vec2(66., 116.); q.x += .5 * mod(floor(q.y), 2.); float vent = smoothstep(.045, .03, out1) * step(1.40, L) * step(L, 1.80) + smoothstep(.09, .07, out1) * step(.18, L) * step(L, .58), hole = smoothstep(.30, .20, length(fract(q) - .5)) * vent; a *= 1. - .8 * hole; h -= .45 * hole;
    // seams: a valley with a row of stitches each side, and grey piping along the outside
    float s1 = min(min(abs(inn - .085), abs(out1 - w) + 10. * step(.30, abs(L - 1.))), min(abs(L - .70) + 10. * step(.5, pan), abs(L - 1.88))) , v = line(s1, .0045), st = line(s1 - .009, .0022) * step(.35, fract((u.x + u.y * 1.7) * 240.)); a *= 1. - .65 * v; h -= .30 * v; a = mix(a, 1.5, st * .7); h += .22 * st;
    float pipe = line(out1 - .155, .0045) * (1. - v); a = mix(a, 1.35, pipe); h += .35 * pipe;
    return vec4(min(a, 2.) * .5, .6, h, 1.);
  }`, null, 1, true);
/** Hairline scratches and haze for the windscreen (white on black). */
export function scratches() {
  const c = canvas(1024, 512), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 512); let k = 1; const r = () => hash(k++, 7, 31);
  for (let i = 0; i < 260; i++) { const a = r() * 1024, b = r() * 512, l = 10 + r() * 90, t = (r() - 0.5) * 1.2; x.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.35})`; x.lineWidth = 0.5 + r() * 0.7; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l * 0.5, b + t * l * 0.5 + (r() - 0.5) * 8, a + l, b + t * l); x.stroke(); }
  for (let i = 0; i < 140; i++) { x.fillStyle = `rgba(255,255,255,${0.1 + r() * 0.3})`; x.beginPath(); x.arc(r() * 1024, r() * 512, 0.5 + r() * 1.3, 0, 7); x.fill(); }
  return finish(c);
}
/** Smudges and specks on the camera lens. Only visible where bright lights bloom across them. */
export function lensDirt() {
  const c = canvas(512, 288), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 288); let k = 1; const r = () => hash(k++, 5, 91);
  for (let i = 0; i < 70; i++) { const a = r() * 512, b = r() * 288, R = 4 + r() * 26, g = x.createRadialGradient(a, b, 0, a, b, R), o = 0.05 + r() * 0.16; g.addColorStop(0, `rgba(255,255,255,${o})`); g.addColorStop(0.75, `rgba(255,255,255,${o * 0.8})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(a - R, b - R, R * 2, R * 2); }
  for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; x.beginPath(); x.arc(r() * 512, r() * 288, 0.4 + r() * 1.2, 0, 7); x.fill(); }
  return finish(c, false);
}
