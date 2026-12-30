// ---------------------------------------------------------------------------
// The action-camera look. World and bike are drawn to two HDR targets; a small
// blur pyramid gathers only what is brighter than white; one final shader does
// lens shape, speed blur, colour, exposure, bloom, grain and the visor.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TUNING as T } from './tuning.js';
import { lensDirt } from './textures.js';

const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const quad = new THREE.PlaneGeometry(2, 2), cam = new THREE.Camera(), LEVELS = 5;
const pass = (uniforms, fragmentShader, extra) => { const scene = new THREE.Scene(), mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: VS, fragmentShader, ...extra })); mesh.frustumCulled = false; scene.add(mesh); return { scene, u: mesh.material.uniforms }; };
const val = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));

export class Post {
  constructor(renderer) {
    this.r = renderer; const o = { samples: 4, type: THREE.HalfFloatType }, b = { type: THREE.HalfFloatType, depthBuffer: false };
    this.world = new THREE.WebGLRenderTarget(4, 4, { ...o, stencilBuffer: true, resolveDepthBuffer: false, resolveStencilBuffer: false }); this.bike = new THREE.WebGLRenderTarget(4, 4, o);
    this.mips = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, b));
    this.bright = pass(val({ a: this.world.texture, b: this.bike.texture, px: new THREE.Vector2(), exposure: 1 }), /* glsl */`varying vec2 u; uniform sampler2D a, b; uniform vec2 px; uniform float exposure;
      // alpha 2 marks a light source: a lamp, a tube, a tail light, a shift light, a spark. Nothing else blooms, however bright it is.
      vec3 g(vec2 q) { vec4 k = texture2D(b, q), m = texture2D(a, q); float ka = min(k.a, 1.), on = max(clamp(k.a - 1., 0., 1.), clamp(m.a - 1., 0., 1.) * (1. - ka)); vec3 c = min((m.rgb * (1. - ka) + k.rgb) * exposure, vec3(60.)); float l = max(c.r, max(c.g, c.b)); return c * on * smoothstep(1.2, 4., l) / (1. + l * .06); }
      void main() { gl_FragColor = vec4((g(u) * 2. + g(u + px * vec2(-1.5, -.5)) + g(u + px * vec2(.5, -1.5)) + g(u + px * vec2(1.5, .5)) + g(u + px * vec2(-.5, 1.5))) / 6., 1.); }`);
    this.down = pass(val({ t: null, px: new THREE.Vector2() }), 'varying vec2 u; uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t,u).rgb*4.; for(int i=0;i<4;i++){ vec2 o = vec2(i<2?-1.:1., (i==0||i==2)?-1.:1.); c += texture2D(t,u+o*px).rgb; } gl_FragColor = vec4(c/8.,1.); }');
    this.up = pass(val({ t: null, px: new THREE.Vector2(), k: 1 }), 'varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c += texture2D(t,u+vec2(x,y)*px).rgb*float((2-abs(x))*(2-abs(y))); gl_FragColor = vec4(c/16.*k,1.); }', { blending: THREE.AdditiveBlending, transparent: true });
    this.final = pass(val({ w: this.world.texture, b: this.bike.texture, g: this.mips[0].texture, dirt: lensDirt(), c: new THREE.Vector2(0.5, 0.5), blur: 0, edge: 0, lane: 0, trauma: 0, red: 0, vig: 0, asp: 1.7, white: 0, dist: 0, ca: 0, exposure: 1, bloom: 0, punch: 1, grain: 0, seed: 0, lens: 0, visor: 0, drops: 0, warm: 0, dusk: 0 }), /* glsl */`
      varying vec2 u; uniform sampler2D w, b, g, dirt; uniform vec2 c; uniform float blur, edge, lane, trauma, red, vig, asp, white, dist, ca, exposure, bloom, punch, grain, seed, lens, visor, drops, warm, dusk;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // Lamps roll off instead of clipping: brightness is squeezed toward a ceiling while the colour is kept, and only the hottest middle goes white.
      vec3 roll(vec3 x) { float m = max(x.r, max(x.g, x.b)); if (m < 1.6) return x; float t = 1.6 + (m - 1.6) / (1. + (m - 1.6) / 4.2); return mix(x * t / m, vec3(t), .42 * smoothstep(5., 40., m)); }
      vec3 film(vec3 x) { x = roll(x) * .72; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      // A few small beads of water out at the edge of the visor. Each one shows the view behind it upside down. xy: how far to look aside, z: cover, w: shine.
      vec4 bead(vec2 p, float n, float few) { vec2 g = p * n, i = floor(g), f = fract(g) - .5; float h = hash(i + n), h2 = hash(i * 1.7 + 3.1); if (h > few) return vec4(0.); vec2 o = f - (vec2(h2, hash(i + 9.3)) - .5) * .5; float R = .07 + .13 * h2; o.y *= .86; o.x += .02 * sin(o.y * 40.); float r = length(o) / R; if (r > 1.) return vec4(0.); return vec4(-o / n * 2.4 * (1. + r), smoothstep(1., .62, r), smoothstep(.34, .0, length(o / R - vec2(-.32, .42)))); }
      void main() {
        // Barrel: the frame was drawn wider by the same factor, so the middle keeps its size and only the edges curve.
        vec2 e = u - .5; float r2 = dot(e * vec2(asp, 1.), e * vec2(asp, 1.)) / (.25 * (asp * asp + 1.)); vec2 q = .5 + e * (1. + dist * r2) / (1. + dist);
        vec4 wet = vec4(0.); if (drops > .01) { float rimw = smoothstep(.50, .80, length(e * vec2(1.25, 1.35))); vec2 p = u * vec2(asp, 1.); vec4 A = bead(p, 15., .30 * rimw), B = bead(p + 3.7, 31., .22 * rimw); wet = (A.z > 0. ? A : B) * drops; }
        vec2 d = q - c; float r = length(d * vec2(asp, 1.)); vec3 col;
        float m = mix(smoothstep(.16, .85, r), 1.75 * smoothstep(.24, .92, r) * smoothstep(.16, .55, r), edge) * blur * (1. + .22 * lane * smoothstep(.62, .95, abs(e.x) * 2.)) * (1. - lane * (1. - smoothstep(.34, .70, abs(d.x) * 2.)) * smoothstep(.10, -.03, d.y)), corner = smoothstep(.55, 1.05, r2) * ca * .0045 * (1. - .85 * step(.001, lane) * smoothstep(0., .03, m));       // nothing inside the focus circle is touched
        if (m > .002) {
          float j = hash(gl_FragCoord.xy + seed); col = vec3(0.);
          for (int i = 0; i < 16; i++) col += min(texture2D(w, q - d * m * .2 * ((float(i) + j) / 16.)).rgb, vec3(14.));
          col /= 16.;
        } else col = texture2D(w, q).rgb;
        vec4 k = texture2D(b, q); k.a = min(k.a, 1.);
        if (corner > 0.) { vec2 o = e * corner; vec3 z = min(texture2D(w, q).rgb, vec3(3.)); col.r += min(texture2D(w, q + o).r, 3.) - z.r; col.b += min(texture2D(w, q - o).b, 3.) - z.b; k.r = texture2D(b, q + o).r; k.b = texture2D(b, q - o).b; col = max(col, 0.); }
        col = col * (1. - k.a) + k.rgb; col *= exposure; if (wet.z > 0.) { vec2 z = q + wet.xy * vec2(1. / asp, 1.); vec3 thru = vec3(0.); for (int i = 0; i < 4; i++) { vec2 j = vec2(i < 2 ? -1. : 1., (i == 0 || i == 2) ? -1. : 1.) * .0022; vec4 k2 = texture2D(b, z + j); thru += min(texture2D(w, z + j).rgb * (1. - min(k2.a, 1.)) + k2.rgb, vec3(6.)) * .25; } col = mix(col, thru * exposure * (.62 + .5 * wet.z) + wet.w * (.05 + .12 * thru * exposure), wet.z * .85); }
        vec3 gl = texture2D(g, q).rgb * bloom; col += gl * .15 + gl * texture2D(dirt, u).r * lens * .4;
        // visor: a soft dark rim, and a touch of amber behind the bubble when tucked
        float rim = smoothstep(.62, 1.12, length(e * vec2(1.55, 2.05) + vec2(0., .06))); col *= 1. - rim * visor * .8; col = mix(col, col * vec3(1.1, 1., .86) + vec3(.004, .002, 0.), warm);
        col *= 1. - vig * smoothstep(.3, 1.15, r) * .8;
        // grade: cool shadows, warm highlights, then a gentle shoulder
        float l = dot(col, vec3(.2126, .7152, .0722)); col = max(vec3(0.), mix(vec3(l), col, 1. + .22 * punch)); float hi = smoothstep(.05, .9, l);
        col *= mix(vec3(1.), mix(vec3(.93, .99, 1.12), vec3(1.05, 1., .93), hi), min(1., punch * .8)); col = pow(col, vec3(1. + .07 * punch));
        // a crash: colour drains away, the edge pulses deep red
        if (trauma > 0.) { float y = dot(col, vec3(.2126, .7152, .0722)); col = mix(col, vec3(y) * vec3(1.02, .99, .97), min(.93, trauma)); col = mix(col, col * col * 1.5 + col * .35, .5 * min(1., trauma)); float ring = smoothstep(.42, 1.05, length(e * vec2(1.35, 1.6))); ring *= ring * ring; col *= 1. - smoothstep(.3, 1., length(e * vec2(1.35, 1.6))) * min(1., trauma) * .8; col += vec3(.26, .001, .012) * ring * red; }
        col = film(col); { float y = dot(col, vec3(.2126, .7152, .0722)); col *= mix(1., mix(.70, 1., smoothstep(.0, .13, y)), min(1., punch)); } col = col * .992 + vec3(.0007, .0010, .0018) * punch;      // a firm toe: shadows go down to black instead of a blue haze
        col = mix(col, vec3(1.), white); col = mix(12.92 * col, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col));
        col += (hash(gl_FragCoord.xy + seed * 1.7) - .5) * (grain * (1. - .75 * min(l, 1.)) + 1. / 255.);
        gl_FragColor = vec4(col, 1.);
      }`);
    this.exposure = 5;
  }
  setSize(w, h) { this.world.setSize(w, h); this.bike.setSize(w, h); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  draw(scene, target) { this.r.setRenderTarget(target); this.r.render(scene, cam); }
  /** Lens correction for the camera: draw this much wider, then the final pass bends it back. */
  get stretch() { return 1 + T.goproDistortion * 0.2; }
  render() {
    const { r, mips } = this, B = this.bright.u; B.px.value.set(1 / this.world.width, 1 / this.world.height); B.exposure.value = this.exposure;
    if (T.bloomStrength > 0) {
      this.draw(this.bright.scene, mips[0]);
      for (let i = 1; i < LEVELS; i++) { this.down.u.t.value = mips[i - 1].texture; this.down.u.px.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height); this.draw(this.down.scene, mips[i]); }
      r.autoClear = false; for (let i = LEVELS - 1; i > 0; i--) { this.up.u.t.value = mips[i].texture; this.up.u.px.value.set(1 / mips[i].width, 1 / mips[i].height); this.up.u.k.value = 0.8; this.draw(this.up.scene, mips[i - 1]); }
    }
    this.final.u.exposure.value = this.exposure; this.draw(this.final.scene, null);
  }
}
