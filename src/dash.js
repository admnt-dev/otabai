// The instrument cluster, drawn live: round tachometer on the left, colour screen on the right.
import * as THREE from 'three';
import { Live } from './screens.js';

const W = 1280, H = 512, FONT = '"Bahnschrift", "Eurostile", "Segoe UI Semibold", "Helvetica Neue", Arial, sans-serif', TAU = Math.PI * 2;
// Needle: 0 straight down, 14 at the top right, clockwise like the real one.
const ANG = (k) => Math.PI * (0.5 + k * 0.0775);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Dash {
  constructor() {
    this.live = new Live(W, H); this.x = this.live.x; this.boost = 0; this.tex = this.live.tex;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true });
    this.draw({ v: 0, gear: 1, rpm: 1300, lean: 0, throttle: 0 }, 0, 0);
  }
  /** Plane of the given size showing one half: 'tach' (square) or 'tft' (3:2). */
  plane(which, w, h) {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, [a, b] = which === 'tach' ? [0, 512 / W] : [512 / W, 1];
    for (let i = 0; i < 4; i++) uv.setX(i, a + uv.getX(i) * (b - a)); return new THREE.Mesh(g, this.mat);
  }
  /** A thin glowing bar of twenty lamps that sweeps with the revs. It gives real light, so it blooms and shows in the screen. */
  strip(w) {
    this.bar ||= new THREE.ShaderMaterial({ transparent: true, blending: THREE.NoBlending, side: THREE.DoubleSide, uniforms: { rev: { value: 0 }, flash: { value: 1 }, hot: { value: 0 }, gain: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 u; uniform float rev, flash, hot, gain;
      void main() { float n = 20., i = floor(u.x * n), f = fract(u.x * n), e = fwidth(u.x * n), seg = smoothstep(.10 - e, .10 + e, f) * smoothstep(.90 + e, .90 - e, f), on = clamp(rev * n - i, 0., 1.), x = i / (n - 1.);
        vec3 c = mix(vec3(.75, .90, 1.), vec3(1., .52, .07), smoothstep(.45, .62, x)); c = mix(c, vec3(1., .045, .02), smoothstep(.74, .80, x)); c = mix(c, vec3(1., .03, .015), hot); float y = abs(u.y - .5) * 2.;
        gl_FragColor = vec4(mix(vec3(.010), c * (1.3 + 1.5 * smoothstep(.5, 1., rev)) * flash, on * (1. - .45 * y * y)) * seg * gain, 1. + step(.5, on) * seg); }` });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.0052), this.bar); m.renderOrder = 3; return m;
  }
  revs(rpm, t) { if (!this.bar) return; const u = this.bar.uniforms, f = rpm > 13900; u.rev.value = clamp((rpm - 1200) / 12700, 0, 1); u.hot.value = f ? 1 : 0; u.flash.value = f ? (Math.floor(t * 14) % 2 ? 0.25 : 1.6) : 1; }
  /** Everything on the dial that never moves. */
  face(x) {
    const c = 256; x.fillStyle = '#050607'; x.beginPath(); x.arc(c, c, 255, 0, TAU); x.fill();
    let g = x.createRadialGradient(c, c, 60, c, c, 205); g.addColorStop(0, '#15171a'); g.addColorStop(1, '#0a0b0c'); x.fillStyle = g; x.beginPath(); x.arc(c, c, 200, 0, TAU); x.fill();
    x.strokeStyle = '#2a2d31'; x.lineWidth = 3; x.beginPath(); x.arc(c, c, 201, 0, TAU); x.stroke();
    const at = (k, r) => [c + Math.cos(ANG(k)) * r, c + Math.sin(ANG(k)) * r];
    for (let k = 0; k <= 14.01; k += 0.5) {
      const red = k >= 11.99, whole = Math.abs(k - Math.round(k)) < 0.01; x.strokeStyle = red ? '#ff2b20' : '#f3f5f6'; x.lineWidth = whole ? 7 : 3.5;
      x.beginPath(); x.moveTo(...at(k, 192)); x.lineTo(...at(k, whole ? 168 : 178)); x.stroke();
    }
    x.strokeStyle = '#ff2b20'; x.lineWidth = 9; x.beginPath(); x.arc(c, c, 187, ANG(12), ANG(14)); x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const k of [0, 1, 2, 3, 4, 6, 8, 10, 12, 14]) { x.font = `700 ${k >= 4 ? 46 : 32}px ${FONT}`; x.fillStyle = k >= 12 ? '#ff3a2c' : '#f3f5f6'; x.fillText(k, ...at(k, k >= 10 ? 134 : 142)); }
    x.font = `600 19px ${FONT}`; x.fillStyle = '#c9ced2'; x.fillText('x1000r/min', c + 62, c - 62);
    // warning ring
    const put = (deg, r = 229) => [c + Math.cos(deg * TAU / 360) * r, c + Math.sin(deg * TAU / 360) * r], lamp = (deg, col, t, size = 21) => { const [a, b] = put(deg); x.save(); x.shadowColor = col; x.shadowBlur = 12; x.fillStyle = col; x.font = `700 ${size}px ${FONT}`; x.fillText(t, a, b); x.restore(); };
    lamp(-72, '#35e06a', '◄', 26); lamp(-59, '#35e06a', 'N', 25); lamp(-46, '#35e06a', '►', 26);
    lamp(-141, '#ff9a2e', '⚠', 26); lamp(-157, '#ff9a2e', 'ABS', 19); lamp(-173, '#ff9a2e', 'KTRC', 16); lamp(170, '#4d9bff', '≡D', 22); lamp(155, '#c9ced2', '◔', 24);
    lamp(121, '#ff4a35', '⛽', 20); lamp(107, '#ff4a35', '⚿', 21); lamp(93, '#ff4a35', '▭', 24); lamp(79, '#ff4a35', '♨', 21); lamp(65, '#ff4a35', '◡', 24);
  }
  /** After a crash: the last picture tears and flickers, cracks run across the glass, then it goes dark. t: seconds since, off: when it dies. */
  broken(st, t, off) {
    if (this.live.busy) return;
    const x = this.x; if (t < 0.05 || !this.cracks) this.cracks = Array.from({ length: 13 }, (_, i) => { const a = i / 13 * TAU + Math.random() * 0.4, p = [[0, 0]]; for (let r = 0, b = a; r < 900;) { r += 40 + Math.random() * 90; b += (Math.random() - 0.5) * 0.35; p.push([Math.cos(b) * r, Math.sin(b) * r * 0.8]); } return p; });
    const live = t < off && Math.random() > 0.12 + 0.6 * t / off, ghost = !live && t < off + 0.9 && Math.random() < 0.12;
    if (live || ghost) {
      this.draw({ ...st, rpm: Math.random() < 0.3 ? Math.random() * 14000 : st.rpm, wobble: 0 }, t, 0.03, true); x.snap('was');
      for (let i = 0; i < 9; i++) { const y = Math.random() * H, h = 6 + Math.random() * 60, dx = (Math.random() - 0.5) * 190; x.globalCompositeOperation = 'source-atop'; x.layer('was', null, 0, y, W, h, dx, y, W, h); if (Math.random() < 0.4) { x.fillStyle = ['rgba(255,30,60,.5)', 'rgba(40,220,255,.4)', 'rgba(255,255,255,.35)'][i % 3]; x.fillRect(512 + Math.random() * 400, y, 80 + Math.random() * 420, h * 0.4); } }
      x.globalCompositeOperation = 'source-over'; if (ghost) { x.fillStyle = 'rgba(4,5,6,.8)'; x.fillRect(0, 0, W, H); }
    } else { x.clearRect(0, 0, W, H); x.fillStyle = '#050607'; x.beginPath(); x.arc(256, 256, 255, 0, TAU); x.fill(); x.fillRect(518, 4, 756, 504); }
    x.save(); x.translate(860, 190); x.lineJoin = 'round'; for (const [w, col] of [[5, 'rgba(0,0,0,.8)'], [2, live ? 'rgba(225,238,248,.9)' : 'rgba(150,160,170,.4)']]) { x.lineWidth = w; x.strokeStyle = col; for (const p of this.cracks) { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); } } x.restore();
    if (this.bar) { const u = this.bar.uniforms; u.rev.value = live ? Math.random() : 0; u.hot.value = 1; u.flash.value = live ? 1 : 0; } this.live.flush();
  }
  /** t: seconds, for the flashing. st: ride state. */
  draw(st, t, dt, more) {
    if (this.live.busy) return;
    const x = this.x, c = 256, rpm = st.rpm, flash = rpm > 13900, on = Math.floor(t * 14) % 2 === 0, hot = rpm > 14300; x.clearRect(0, 0, W, H); x.layer('face', (y) => this.face(y));
    x.textBaseline = 'middle'; x.textAlign = 'center';
    // lit warning ring, amber climbing to red with the revs; the shift lamp is the block at the top left
    const k = clamp((rpm - 9000) / 5600, 0, 1), col = flash ? (hot || !on ? '#ff2a14' : '#ffb03a') : '#ff9a2e';
    x.save(); x.shadowColor = col; x.shadowBlur = 26; x.strokeStyle = col; x.lineWidth = 34; x.globalAlpha = flash ? (on ? 1 : 0.35) : 0.2 + 0.5 * k; x.beginPath(); x.arc(c, c, 229, -127 * TAU / 360, -96 * TAU / 360); x.stroke();
    x.globalAlpha = flash ? (on ? 0.95 : 0.2) : 0.16 + 0.3 * k; x.lineWidth = 6; x.beginPath(); x.arc(c, c, 249, 60 * TAU / 360, (60 + 208 * (0.35 + 0.65 * k)) * TAU / 360); x.stroke(); x.restore();
    // needle
    const a = ANG(clamp(rpm / 1000, 0, 14.8)); x.save(); x.translate(c, c); x.rotate(a); x.shadowColor = 'rgba(180,215,255,.9)'; x.shadowBlur = 14; x.fillStyle = '#f7fbff'; x.beginPath(); x.moveTo(-34, -6); x.lineTo(182, -2.2); x.lineTo(182, 2.2); x.lineTo(-34, 6); x.fill(); x.restore();
    x.fillStyle = '#1b1d20'; x.beginPath(); x.arc(c, c, 36, 0, TAU); x.fill(); x.strokeStyle = '#34383c'; x.lineWidth = 3; x.stroke();

    // --- screen, 768 x 512
    const X = 512, cx = X + 400; let g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a0d13'); g.addColorStop(0.5, '#0d1a2c'); g.addColorStop(1, '#0a0c11'); x.fillStyle = '#050607'; x.fillRect(X, 0, 768, H); x.fillStyle = g; x.fillRect(X + 14, 14, 740, 484);
    const kmh = Math.round(st.v * 3.6), deg = st.lean * 360 / TAU;
    // lean: the horizon line tips against the bike
    x.save(); x.beginPath(); x.rect(X + 14, 60, 740, 330); x.clip(); x.translate(cx, 238); x.strokeStyle = '#2b7d86'; x.lineWidth = 3; for (const y of [-120, -84, 84, 120]) for (const s of [-1, 1]) { x.beginPath(); x.moveTo(s * 176, y); x.lineTo(s * 236, y); x.lineTo(s * 246, y + (y < 0 ? 9 : -9)); x.stroke(); }
    x.rotate(-st.lean); g = x.createLinearGradient(-360, 0, 360, 0); g.addColorStop(0, 'rgba(60,150,255,0)'); g.addColorStop(0.5, 'rgba(90,180,255,.95)'); g.addColorStop(1, 'rgba(60,150,255,0)'); x.fillStyle = g; x.fillRect(-360, -2.5, 720, 5); x.fillStyle = '#fff'; x.fillRect(-268, -4, 60, 8); x.fillRect(208, -4, 60, 8); x.restore();
    // boost: an arc round the speed that fills clockwise
    const want = clamp((rpm - 3200) / 8800, 0, 1) ** 0.8 * (st.throttle || 0); this.boost += (want - this.boost) * (1 - Math.exp(-dt * (want > this.boost ? 7 : 12))); const b = this.boost;
    x.lineCap = 'butt'; x.lineWidth = 20; x.strokeStyle = 'rgba(150,190,230,.16)'; x.beginPath(); x.arc(cx, 238, 196, Math.PI * 0.80, Math.PI * 1.47); x.stroke();
    if (b > 0.01) { x.strokeStyle = b > 0.85 ? '#ffb23c' : '#5fc6ff'; x.beginPath(); x.arc(cx, 238, 196, Math.PI * 0.80, Math.PI * (0.80 + 0.67 * b)); x.stroke(); }
    x.save(); x.translate(cx - 158, 72); x.rotate(-0.72); x.font = `600 25px ${FONT}`; x.fillStyle = '#dfe6ec'; x.fillText('BOOST', 0, 0); x.restore(); x.textAlign = 'right'; x.font = `600 27px ${FONT}`; x.fillStyle = '#9fb2c2'; x.fillText((b * 2.4).toFixed(1), cx - 168, 352);
    // speed
    x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = `700 ${kmh > 99 ? 188 : 206}px ${FONT}`; x.strokeStyle = '#08101a'; x.lineWidth = 14; x.strokeText(kmh, cx, 246); x.fillText(kmh, cx, 246); x.font = `600 32px ${FONT}`; x.fillStyle = '#dfe6ec'; x.fillText('km/h', cx, 356);
    // gear
    x.textAlign = 'left'; x.font = `600 26px ${FONT}`; x.fillText('GEAR', X + 34, 46); x.font = `700 178px ${FONT}`; x.fillStyle = flash && on ? '#ff4326' : '#d7e21b'; x.fillText(st.gear, X + 32, 144);
    x.strokeStyle = '#dfe6ec'; x.lineWidth = 2.5; x.strokeRect(X + 36, 232, 74, 36); x.font = `600 25px ${FONT}`; x.fillStyle = '#dfe6ec'; x.fillText('KQS', X + 47, 252);
    // lean figure
    x.textAlign = 'right'; x.font = `600 25px ${FONT}`; x.fillStyle = '#dfe6ec'; x.fillText('LEAN', X + 734, 196); x.font = `700 50px ${FONT}`; x.fillText(`${Math.abs(Math.round(deg))}°`, X + 738, 290); x.font = `600 25px ${FONT}`; x.fillStyle = '#9fb2c2'; x.fillText(deg < -1 ? 'L' : deg > 1 ? 'R' : '', X + 734, 336);
    // footer
    x.fillStyle = '#dfe6ec'; x.textAlign = 'left'; x.font = `700 31px ${FONT}`; x.fillText('RIDER', X + 34, 408); x.fillRect(X + 34, 428, 130, 2.5); x.font = `600 26px ${FONT}`; x.fillText('POWER  F', X + 34, 450); x.fillText('KTRC    1', X + 34, 480);
    const now = new Date(); x.textAlign = 'right'; x.font = `600 36px ${FONT}`; x.fillText(`${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, X + 736, 46); x.font = `600 30px ${FONT}`; x.fillText('92°C', X + 736, 470);
    // shift lights: ten blocks across the top, amber then red, flashing past 13,900
    for (let i = 0; i < 10; i++) { const lit = flash ? on : rpm > 11000 + i * 290; x.fillStyle = lit ? (flash ? (hot || i > 5 ? '#ff2614' : '#ffa21f') : '#ffa21f') : 'rgba(255,255,255,.07)'; x.fillRect(cx - 190 + i * 38, 20, 31, flash ? 24 : 12); }
    if (flash && on) { x.strokeStyle = hot ? '#ff2614' : '#ffa21f'; x.lineWidth = 12; x.strokeRect(X + 14, 14, 740, 484); }
    if (st.wobble > 0.15) { x.fillStyle = '#ff4326'; x.fillRect(cx - 170, 392, 340 * Math.min(1, st.wobble), 10); }
    if (!more) this.live.flush();
  }
}
