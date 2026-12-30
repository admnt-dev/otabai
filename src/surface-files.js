// Photographed surfaces from the rider's own files, as ambientCG and Poly Haven name them. Colour, roughness, height and normal are found by
// name, packed the way the road and wall painters want them, and stay on this computer.
import * as THREE from 'three';
import { canvas, finish, photos } from './textures.js';

const WHAT = [['normal', /normal_?gl|nor_?gl|_nor(mal)?[_.]|normal/i], ['rough', /rough/i], ['height', /disp|height|bump/i], ['colour', /col(or|our)?[_.\d]|albedo|diff|basecolor/i]], built = {};
/** Which map a file is, or null. DirectX normals are skipped: theirs point the other way. */
export const mapOf = (name) => (/normal_?dx|nor_?dx|\bao\b|ambientocclusion/i.test(name) ? null : WHAT.find(([, re]) => re.test(name))?.[0] || null);
export const surfaceOf = (names) => (/asphalt|road|tar|bitumen/i.test(names) ? 'asphalt' : /concrete|cement|plaster|wall/i.test(names) ? 'concrete' : null);

/** files: File list, or null for the built-in surface. Returns { size, maps }. */
export async function readSurface(kind, files) {
  built[kind] ||= photos[kind]; if (!files) { photos[kind] = built[kind]; return null; }
  const got = {}; for (const f of files) { const k = mapOf(f.name); if (k && !got[k]) got[k] = await createImageBitmap(f).catch(() => { throw new Error(`${f.name} is not a picture this browser can read`); }); }
  if (!got.colour) throw new Error('no colour map among those files'); const W = Math.min(2048, got.colour.width), H = Math.min(2048, got.colour.height);
  const read = (im) => { if (!im) return null; const c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H); return x.getImageData(0, 0, W, H); }, C = read(got.colour), Q = read(got.rough), D = read(got.height), out = canvas(W, H), x = out.getContext('2d'), im = x.createImageData(W, H), n = W * H, L = new Float32Array(n); let sum = 0, h = 0;
  for (let i = 0; i < n; i++) { const k = i * 4; sum += L[i] = (C.data[k] * 0.3 + C.data[k + 1] * 0.59 + C.data[k + 2] * 0.11) / 255; if (D) h += D.data[k] / 255; } sum /= n; h /= n;
  // the painters expect an average of .46 brightness and .5 height, so any photo sits in the scene like the built-in one
  for (let i = 0; i < n; i++) { const k = i * 4; im.data[k] = 255 * L[i] * 0.46 / Math.max(0.02, sum); im.data[k + 1] = Q ? Q.data[k] : 180; im.data[k + 2] = D ? 255 * (0.5 + (D.data[k] / 255 - h)) : 128; im.data[k + 3] = 255; } x.putImageData(im, 0, 0);
  const flat = canvas(4, 4), y = flat.getContext('2d'); y.fillStyle = 'rgb(128,128,255)'; y.fillRect(0, 0, 4, 4); if (got.normal) { flat.width = W; flat.height = H; y.drawImage(got.normal, 0, 0, W, H); }
  photos[kind] = { map: finish(out), normal: finish(flat) }; return { size: `${got.colour.width} x ${got.colour.height}`, maps: Object.keys(got).length };
}
