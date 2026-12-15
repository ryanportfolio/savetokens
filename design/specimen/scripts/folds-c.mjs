// Reads ../assets/plates/plate-c-tape.webp and plate-c-tape-short.webp (plate C's full and short prints).
// Writes ../assets/plates/plate-c-folds.png, the fold map the guide's plate C lays its pile by. Needs ffmpeg and ffprobe on the PATH.
//
// One 8-bit grey PNG over the zone right of the reader (plate x 664..1535, y 150..779). Every pixel holds the
// step at which the full print's fold at that pixel is laid down, counted from the basket floor up. The page
// shows the full print only where the map says "laid down so far", over the short print (same basket drawing),
// so the pile is built and taken away one drawn fold at a time and every edge on screen is an edge in the print.
//
// How the folds are found (all from the shipped full print, nothing drawn by hand):
//  1. faces: clean tape faces are the light areas (3x3 mean luminance over 205), shrunk by 1 px so the 2 px
//     ink outlines separate them, labelled as 4-connected areas of 30 px or more. The paper around the pile
//     (the area touching the top edge) is not a face.
//  2. the strand from the reader to the pile is one fold: every face that reaches left of x 838.
//  3. order: faces sorted by the y of their centre, lowest in the picture first. A face under 350 px takes the
//     place of the nearest larger face within 14 px, so slivers arrive with the fold they belong to. The reader
//     strand is placed where its far end lands on the pile; the end of the top arc (x 1090..1200 above y 262)
//     is the last step. The order is then cut into N steps that each change about the same number of pixels.
//  4. a face's outline goes with it: the 2 px rim around the shrunk face, then ink (luminance under 140) joined
//     to it within 2 px more. It takes the earliest step among the faces it touches, so a fold always keeps its
//     whole outline, and a second line drawn beside it across a light gap is not picked up. Hatched shade and gaps between folds take the latest step of
//     the folds within 12 px, so a gap closes when the last fold around it is laid.
// Stored value = 255 - 2 * step (steps 1..N); 0 = never. The page thresholds it with one SVG filter.
// Rerun after any change to the full or the short print: node folds-c.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const P = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'plates') + path.sep;
// Decode an image to RGBA with ffmpeg: { w, D } with four bytes per pixel.
function load(file) {
  const quiet = { windowsHide: true, maxBuffer: 1 << 30 };
  const [w] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width', '-of', 'csv=p=0', file], quiet).toString().trim().split(',');
  const tmp = path.join(os.tmpdir(), `folds-c-${process.pid}-${Math.random().toString(36).slice(2)}.rgba`);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', tmp], quiet);
  const D = fs.readFileSync(tmp); fs.rmSync(tmp);
  return { w: +w, D };
}
const X0 = 664, Y0 = 150, W = 872, H = 630, N = 110, EXIT_X = 838, EXIT_KEY = 400;
const F = load(P + 'plate-c-tape.webp'), S = load(P + 'plate-c-tape-short.webp');
const FW = F.w;
const at = (img, x, y) => ((y + Y0 - 60) * FW + x + X0) * 4;
const lumF = new Float32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = at(F, x, y); lumF[y * W + x] = 0.299 * F.D[i] + 0.587 * F.D[i + 1] + 0.114 * F.D[i + 2]; }
// 1. light mask on the 3x3 mean, then shrink by 1
const light = new Uint8Array(W * H);
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += lumF[(y + dy) * W + x + dx];
  light[y * W + x] = s / 9 > 205 ? 1 : 0;
}
const core = new Uint8Array(W * H);
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; core[i] = light[i] && light[i - 1] && light[i + 1] && light[i - W] && light[i + W] ? 1 : 0; }
const lab = new Int32Array(W * H);
const faces = [null];
{
  const st = [];
  for (let i = 0; i < W * H; i++) {
    if (!core[i] || lab[i]) continue;
    const id = faces.length; lab[i] = id; st.push(i);
    const f = { id, area: 0, sx: 0, sy: 0, minX: W, minY: H, maxY: 0, px: [] };
    while (st.length) {
      const p = st.pop(), x = p % W, y = (p / W) | 0;
      f.area++; f.sx += x; f.sy += y; f.px.push(p);
      if (x < f.minX) f.minX = x; if (y < f.minY) f.minY = y; if (y > f.maxY) f.maxY = y;
      if (x > 0 && core[p - 1] && !lab[p - 1]) { lab[p - 1] = id; st.push(p - 1); }
      if (x < W - 1 && core[p + 1] && !lab[p + 1]) { lab[p + 1] = id; st.push(p + 1); }
      if (y > 0 && core[p - W] && !lab[p - W]) { lab[p - W] = id; st.push(p - W); }
      if (y < H - 1 && core[p + W] && !lab[p + W]) { lab[p + W] = id; st.push(p + W); }
    }
    faces.push(f);
  }
}
// paper: the area that touches the top edge, and anything larger than a fold can be; specks are not faces
let kept = [];
for (const f of faces.slice(1)) {
  const paper = f.minY <= 1 || f.area > 60000;
  if (paper || f.area < 30) { for (const p of f.px) lab[p] = 0; continue; }
  f.cy = f.sy / f.area + Y0; f.cx = f.sx / f.area + X0;
  kept.push(f);
}
// 2. the reader strand: one fold
const exit = { id: -1, area: 0, key: EXIT_KEY, px: [] };
kept = kept.filter((f) => {
  if (f.minX + X0 >= EXIT_X) { f.key = f.cy; return true; }
  exit.area += f.area; for (const p of f.px) { exit.px.push(p); } return false;
});
kept.push(exit);
{
  const BIG = 350, REACH = 14;
  const own = new Int32Array(W * H).fill(-1), dist = new Uint8Array(W * H);
  let frontier = [];
  kept.forEach((f, k) => { if (f.area >= BIG) for (const p of f.px) { own[p] = k; frontier.push(p); } });
  for (let d = 1; d <= REACH && frontier.length; d++) {
    const nf = [];
    for (const p of frontier) { const x = p % W, y = (p / W) | 0; for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && own[q] < 0) { own[q] = own[p]; dist[q] = d; nf.push(q); } }
    frontier = nf;
  }
  let moved = 0;
  for (const f of kept) {
    if (f.area >= BIG) continue;
    let best = -1, bd = 99;
    for (const p of f.px) if (own[p] >= 0 && dist[p] < bd) { bd = dist[p]; best = own[p]; }
    if (best >= 0) { f.key = kept[best].key - 0.001; moved++; }
  }
  console.log('small faces that follow a larger one:', moved);
}
// 3. order, lowest first, into N steps of about equal area
kept.sort((a, b) => b.key - a.key);
const total = kept.reduce((a, f) => a + f.area, 0);
const M = new Uint16Array(W * H);            // rank per pixel (1 = first laid), 0 = not set
kept.forEach((f, k) => { f.step = k + 1; for (const p of f.px) M[p] = f.step; });
const RANKS = kept.length + 1;               // the arc end takes the last rank
console.log('faces', kept.length, 'area', total);
const cls = new Uint8Array(W * H);           // 0 face, 1 outline, 2 other
for (let i = 0; i < W * H; i++) cls[i] = M[i] ? 0 : 2;
// 4a. outlines: two passes of a 3x3 minimum into unset pixels, then two more into ink only
for (let pass = 0; pass < 4; pass++) {
  const next = M.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (M[i]) continue;
    if (pass >= 2 && lumF[i] >= 140) continue;
    let m = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = M[i + dy * W + dx]; if (v && (!m || v < m)) m = v; }
    if (m) { next[i] = m; cls[i] = 1; }
  }
  M.set(next);
}
// left of the basket everything belongs to the reader strand (the short print's strand lies lower there)
for (let y = 0; y < H; y++) for (let x = 0; x < EXIT_X - X0; x++) { const i = y * W + x; if (cls[i] === 2 || M[i] === 0) { M[i] = exit.step; cls[i] = 1; } }
// the end of the top arc, where it lands on the pile, is laid last
for (let y = 0; y < 262 - Y0; y++) for (let x = 1090 - X0; x <= 1200 - X0; x++) { const i = y * W + x; M[i] = RANKS; cls[i] = 1; }
// 4b. the rest: nearest set pixel first (breadth first), then twelve passes of a 3x3 maximum among "other" pixels
{
  let frontier = [];
  for (let i = 0; i < W * H; i++) if (M[i]) frontier.push(i);
  while (frontier.length) {
    const nf = [];
    for (const p of frontier) {
      const x = p % W, y = (p / W) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && !M[q]) { M[q] = M[p]; nf.push(q); }
    }
    frontier = nf;
  }
  for (let pass = 0; pass < 12; pass++) {
    const next = M.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (cls[i] !== 2) continue;
      let m = M[i]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * W + dx; if (cls[j] === 2 && M[j] > m) m = M[j]; }
      next[i] = m;
    }
    M.set(next);
  }
}
// PNG, 8-bit grey, no colour chunks
function png(w, h, grey) {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, 'latin1'); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 0;
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(grey.buffer, grey.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// ranks to N steps, each changing about the same number of pixels between the short and the full print
const changed = new Uint8Array(W * H);
{
  const per = new Float64Array(RANKS + 1); let tot = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = at(F, x, y), j = at(S, x, y);
    if (Math.max(Math.abs(F.D[i] - S.D[j]), Math.abs(F.D[i + 1] - S.D[j + 1]), Math.abs(F.D[i + 2] - S.D[j + 2])) > 40) { changed[y * W + x] = 1; per[M[y * W + x]]++; tot++; }
  }
  const stepOf = new Uint8Array(RANKS + 1); let run = 0;
  for (let r = 1; r <= RANKS; r++) { stepOf[r] = 1 + Math.min(N - 1, Math.floor((run / tot) * N)); run += per[r]; }
  stepOf[RANKS] = N;
  for (let i = 0; i < W * H; i++) M[i] = stepOf[M[i]];
  console.log('reader strand at step', stepOf[exit.step], 'of', N);
}
const out = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) out[i] = 255 - 2 * M[i];
fs.writeFileSync(P + 'plate-c-folds.png', png(W, H, out));
console.log('plate-c-folds.png', fs.statSync(P + 'plate-c-folds.png').size, 'bytes', W + 'x' + H, 'at plate', X0, Y0, 'steps', N);
// share of the zone's changed pixels laid per step (for the steadiness check)
{
  const per = new Float64Array(N + 1); let tot = 0;
  for (let i = 0; i < W * H; i++) if (changed[i]) { per[M[i]]++; tot++; }
  let mx = 0, at0 = 0; for (let k = 1; k <= N; k++) if (per[k] > mx) { mx = per[k]; at0 = k; }
  console.log('largest single step changes', (100 * mx / tot).toFixed(2) + '% of the changed pixels (step ' + at0 + ')');
}
