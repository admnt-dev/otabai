// ---------------------------------------------------------------------------
// The live screens (dash and phone). Handing a painted canvas to the graphics card stops everything for 5 to 12 ms, thirty times a second: that was
// the stutter up to v3.1. So nothing is painted here any more. `x` looks like a 2D canvas but only writes down what to do. A worker paints it, finds the
// rows that changed, and only those come back, as plain bytes, which cost next to nothing to upload.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const CALLS = ['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'rect', 'roundRect', 'fill', 'stroke', 'clip', 'fillRect', 'clearRect', 'strokeRect', 'fillText', 'strokeText', 'translate', 'rotate', 'scale', 'transform', 'setTransform', 'setLineDash'];
const PROPS = ['fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'lineCap', 'lineJoin', 'globalAlpha', 'shadowColor', 'shadowBlur', 'lineDashOffset', 'globalCompositeOperation'];
const MORE = ['gradient', 'path', 'strokePath', 'keep', 'back', 'open', 'close', 'layer', 'snap'];

/** Runs in the worker, so it may only use what it is given. Returns paint(list) -> { y, n, bytes } or null when nothing changed. */
function engine(W, H, CALLS, PROPS, MORE) {
  const mk = (read) => { const c = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: W, height: H }) : new OffscreenCanvas(W, H); return c.getContext('2d', { willReadFrequently: read }); };
  const main = mk(true), layers = new Map(), paths = new Map(), marks = [], old = new Uint32Array(W * H), nc = CALLS.length, np = PROPS.length; let first = true;
  return (q) => {
    let x = main; for (let i = 0; i < q.length;) {
      const op = q[i++], n = q[i++], a = q.slice(i, i += n);
      if (op < nc) { x[CALLS[op]](...a); continue; }
      if (op < nc + np) { x[PROPS[op - nc]] = a[0]; continue; }
      switch (MORE[op - nc - np]) {
        case 'gradient': { const g = a[1] ? x.createRadialGradient(...a[2]) : x.createLinearGradient(...a[2]); for (const [o, c] of a[3]) g.addColorStop(o, c); x[a[0]] = g; break; }
        case 'path': { const p = new Path2D(), l = a[1]; for (let k = 0; k < l.length; k += 2) p[k ? 'lineTo' : 'moveTo'](l[k], l[k + 1]); paths.set(a[0], p); break; }
        case 'strokePath': x.stroke(paths.get(a[0])); break;
        case 'keep': marks[a[0]] = x.getTransform(); break;
        case 'back': x.setTransform(marks[a[0]]); break;
        case 'open': { let l = layers.get(a[0]); if (!l) layers.set(a[0], l = mk(false)); l.reset ? l.reset() : l.clearRect(0, 0, W, H); x = l; break; }
        case 'close': x = main; break;
        case 'layer': x.drawImage(layers.get(a[0]).canvas, ...a.slice(1)); break;
        case 'snap': { let l = layers.get(a[0]); if (!l) layers.set(a[0], l = mk(false)); l.clearRect(0, 0, W, H); l.drawImage(main.canvas, 0, 0); break; }
      }
    }
    const now = new Uint32Array(main.getImageData(0, 0, W, H).data.buffer); let y0 = 0, y1 = H - 1;
    if (!first) { const same = (y) => { for (let i = y * W, e = i + W; i < e; i++) if (now[i] !== old[i]) return false; return true; }; while (y0 < H && same(y0)) y0++; if (y0 === H) return null; while (same(y1)) y1--; } first = false;
    const n = y1 - y0 + 1, out = new Uint32Array(n * W); for (let y = y0; y <= y1; y++) { const r = now.subarray(y * W, (y + 1) * W); out.set(r, (y1 - y) * W); old.set(r, y * W); }      // upside down: textures start at the bottom
    return { y: H - 1 - y1, n, bytes: out.buffer };
  };
}

let ruler = null;      // measures text, never painted on
class Pen {
  constructor() { this.q = []; this.a = 1; this.f = '10px sans-serif'; this.stack = []; this.marks = 0; this.known = new Set(); }
  put(op, args) { this.q.push(op, args.length, ...args); }
  save() { this.stack.push([this.a, this.f]); this.q.push(0, 0); }
  restore() { const s = this.stack.pop(); if (s) [this.a, this.f] = s; this.q.push(1, 0); }
  stroke(p) { if (!p) { this.q.push(12, 0); return; } if (!this.known.has(p.id)) { this.known.add(p.id); this.put(M.path, [p.id, p.l]); } this.put(M.strokePath, [p.id]); }
  getTransform() { const id = this.marks++ % 8; this.put(M.keep, [id]); return { mark: id }; }
  setTransform(a, ...r) { if (typeof a === 'object') this.put(M.back, [a.mark]); else this.put(23, [a, ...r]); }
  createLinearGradient(...at) { return { round: 0, at, stops: [], addColorStop(o, c) { this.stops.push([o, c]); } }; }
  createRadialGradient(...at) { return { round: 1, at, stops: [], addColorStop(o, c) { this.stops.push([o, c]); } }; }
  measureText(t) { ruler ||= document.createElement('canvas').getContext('2d'); if (ruler.font !== this.f) ruler.font = this.f; return ruler.measureText(t); }
  /** Something that never changes is painted once, under a name, and copied after that. */
  layer(name, paint, ...at) { if (paint && !this.known.has(name)) { this.known.add(name); this.put(M.open, [name]); const keep = [this.a, this.f]; paint(this); [this.a, this.f] = keep; this.q.push(M.close, 0); } this.put(M.layer, at.length ? [name, ...at] : [name, 0, 0]); }
  forget(name) { this.known.delete(name); }
  snap(name) { this.put(M.snap, [name]); }
}
CALLS.forEach((c, i) => { if (!Pen.prototype[c]) Pen.prototype[c] = function (...a) { this.q.push(i, a.length, ...a); }; });
const M = Object.fromEntries(MORE.map((m, i) => [m, CALLS.length + PROPS.length + i]));
PROPS.forEach((p, i) => { const op = CALLS.length + i; Object.defineProperty(Pen.prototype, p, { get() { return p === 'globalAlpha' ? this.a : undefined; }, set(v) { if (p === 'globalAlpha') this.a = v; else if (p === 'font') this.f = v; if (typeof v === 'object') this.put(M.gradient, [p, v.round, v.at, v.stops]); else this.q.push(op, 1, v); } }); });

/** Points joined up, for a road on the map. */
let ids = 0; export const line = (l) => ({ id: ++ids, l });

export class Live {
  constructor(W, H) {
    this.W = W; this.x = new Pen(); this.busy = false; this.tex = new THREE.DataTexture(new Uint8Array(W * H * 4), W, H); const t = this.tex; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true;
    const args = `${W},${H},${JSON.stringify(CALLS)},${JSON.stringify(PROPS)},${JSON.stringify(MORE)}`, here = () => { this.worker = null; this.paint = engine(W, H, CALLS, PROPS, MORE); this.busy = false; };
    try {
      const url = URL.createObjectURL(new Blob([`const paint=(${engine})(${args});onmessage=(e)=>{const r=paint(e.data);postMessage(r,r?[r.bytes]:[])}`], { type: 'text/javascript' })), w = this.worker = new Worker(url);
      w.onmessage = (e) => { this.busy = false; this.take(e.data); }; w.onerror = () => { here(); this.lost = true; };
    } catch { here(); }
  }
  /** The rows that changed, straight into the texture. */
  take(r) {
    if (!r) return; const R = Live.renderer, at = R?.properties.get(this.tex).__webglTexture; if (!at) { this.tex.image.data.set(new Uint8Array(r.bytes), r.y * this.W * 4); this.tex.needsUpdate = true; return; }
    const g = R.getContext(), s = R.state; s.activeTexture(g.TEXTURE0); s.bindTexture(g.TEXTURE_2D, at); s.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); s.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); s.pixelStorei(g.UNPACK_ALIGNMENT, 4); g.texSubImage2D(g.TEXTURE_2D, 0, 0, r.y, this.W, r.n, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(r.bytes)); g.generateMipmap(g.TEXTURE_2D); s.unbindTexture();
  }
  /** Send off what was drawn on x. */
  flush() { const q = this.x.q; if (!q.length) return; if (this.worker) { this.busy = true; this.worker.postMessage(q); } else { const r = this.paint(q); this.take(r); } q.length = 0; }
}
