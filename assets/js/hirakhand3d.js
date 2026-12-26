/* Hirakhand City in 3D, and Hira Rush: an arcade street race through it.
 * Original, procedural three.js scene for the Koshal portal. The layout follows the portal's own
 * capital master plan: a civic centre around a public garden, an inner and an outer ring road,
 * twelve radial boulevards, garden neighbourhoods, Central station on the bullet train, the
 * northeast airport, the university and health quarter and the blue-green corridor in the south.
 * Ground: SRTM elevation of the site (21.055 N, 83.459 E) from Terrain Tiles on AWS.
 * Buildings, landmarks, vehicles and the game are interpretive concepts, not approved designs.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from 'three/addons/postfx.js';

/* ================================================================ basics */
const TAU = Math.PI * 2, D2R = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// bearing in degrees from north, clockwise. World: x east, z south, y up, metres.
const polar = (r, th) => [r * Math.sin(th * D2R), -r * Math.cos(th * D2R)];
const bearingOf = (x, z) => ((Math.atan2(x, -z) / D2R) + 360) % 360;
const angDiff = (a, b) => { let d = ((a - b) % 360 + 540) % 360 - 180; return d; };
const PLAN = (X, Y) => [(X - 351) * 5, (Y - 375) * 5]; // portal master-plan units -> metres from the civic centre

const R = { podium: 140, plaza: 385, garden: 525, inner: 580, l1: 715, l2: 895, l3: 1070, outer: 1210 };

/* bezier helpers for the plan's SVG paths */
function qbez(p0, c, p1, n, out) { for (let i = out.length ? 1 : 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); } return out; }
function cbez(p0, c0, c1, p1, n, out) { for (let i = out.length ? 1 : 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * u * p0[0] + 3 * u * u * t * c0[0] + 3 * u * t * t * c1[0] + t * t * t * p1[0], u * u * u * p0[1] + 3 * u * u * t * c0[1] + 3 * u * t * t * c1[1] + t * t * t * p1[1]]); } return out; }

/* polyline utilities: points [[x,z],...] */
function resample(pts, step, closed) {
  const src = closed ? pts.concat([pts[0]]) : pts, out = [];
  let acc = 0; out.push(src[0].slice());
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1], b = src[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
    let d = step - acc;
    while (d <= L) { const t = d / L; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); d += step; }
    acc = L - (d - step);
  }
  if (closed) { const f = out[0], l = out[out.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < step * 0.5) out.pop(); }
  else { const e = src[src.length - 1], l = out[out.length - 1]; if (Math.hypot(e[0] - l[0], e[1] - l[1]) > step * 0.3) out.push(e.slice()); }
  return out;
}
function frames(pts, closed) { // tangents, left normals, cumulative length
  const n = pts.length, T = [], N = [], S = [0];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    T.push([tx, tz]); N.push([tz, -tx]);
    if (i) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const len = S[n - 1] + (closed ? Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) : 0);
  return { T, N, S, len };
}
function ringPts(r, step, a0 = 0, a1 = 360) { const n = Math.max(8, Math.round(Math.abs(a1 - a0) * D2R * r / step)), o = []; for (let i = 0; i <= n; i++) o.push(polar(r, a0 + (a1 - a0) * i / n)); if (a0 === 0 && a1 === 360) o.pop(); return o; }
function distToPolyline(x, z, pts) { let best = 1e9; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; const dx = b[0] - a[0], dz = b[1] - a[1]; const L2 = dx * dx + dz * dz || 1; let t = ((x - a[0]) * dx + (z - a[1]) * dz) / L2; t = clamp(t, 0, 1); const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < best) best = d; } return best; }

/* ================================================================ ground */
function makeGround() {
  const D = window.KoshalHirakhandDEM, n = D.n, step = D.step, half = (n - 1) / 2 * step;
  const bin = atob(D.b64), raw = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v > 32767) v -= 65536; raw[i] = v / 10; }
  const blur = (src, rad) => { // separable box blur, edge clamped
    const tmp = new Float32Array(n * n), out = new Float32Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { let s = 0; for (let k = -rad; k <= rad; k++) s += src[r * n + clamp(c + k, 0, n - 1)]; tmp[r * n + c] = s / (2 * rad + 1); }
    for (let c = 0; c < n; c++) for (let r = 0; r < n; r++) { let s = 0; for (let k = -rad; k <= rad; k++) s += tmp[clamp(r + k, 0, n - 1) * n + c]; out[r * n + c] = s / (2 * rad + 1); }
    return out;
  };
  let sm = raw; for (let k = 0; k < 3; k++) sm = blur(sm, 5);        // ~ 250 m smoothing: a graded city site
  const mid = (n - 1) / 2, base = sm[mid * n + mid];
  const g = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const x = -half + c * step, z = -half + r * step, d = Math.hypot(x, z), w = smooth(2300, 3800, d);
    g[r * n + c] = lerp(sm[r * n + c], raw[r * n + c], w) - base;
  }
  const sample = (arr, x, z) => {
    const fx = clamp((x + half) / step, 0, n - 1.001), fz = clamp((z + half) / step, 0, n - 1.001);
    const c = Math.floor(fx), r = Math.floor(fz), tx = fx - c, tz = fz - r, i = r * n + c;
    return (arr[i] * (1 - tx) + arr[i + 1] * tx) * (1 - tz) + (arr[i + n] * (1 - tx) + arr[i + n + 1] * tx) * tz;
  };
  return { n, step, half, g, base, h: (x, z) => sample(g, x, z), carved: null, size: half * 2 };
}

/* ================================================================ canvas textures */
let MAX_ANISO = 4;
function canvasTex(w, h, draw, opts = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!opts.data) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso || MAX_ANISO; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function speckle(g, w, h, n, cols, size, rnd) { for (let i = 0; i < n; i++) { g.fillStyle = cols[(rnd() * cols.length) | 0]; const s = size * (0.4 + rnd()); g.fillRect(rnd() * w, rnd() * h, s, s); } }

/* facade atlas: 16 bays x 16 floors, 64 px per cell. kind: res | office | civic | brick */
function facadeTextures(kind, seed) {
  const rnd = rng(seed), C = 64, N = 16;
  const lit = []; for (let i = 0; i < N * N; i++) lit.push(rnd());
  const color = canvasTex(1024, 1024, (g) => {
    if (kind === 'office') {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const gr = g.createLinearGradient(0, y * C, 0, y * C + C); const t = 0.35 + rnd() * 0.25;
        gr.addColorStop(0, `rgb(${70 * t + 40},${110 * t + 60},${130 * t + 70})`); gr.addColorStop(1, `rgb(${40 * t + 30},${70 * t + 45},${90 * t + 55})`);
        g.fillStyle = gr; g.fillRect(x * C, y * C, C, C);
      }
      g.fillStyle = '#c9d3d6'; for (let x = 0; x <= N * 2; x++) g.fillRect(x * 32 - 1, 0, 2, 1024);
      g.fillStyle = '#2b3a40'; for (let y = 0; y < N; y++) g.fillRect(0, y * C + C - 11, 1024, 11);
      g.fillStyle = 'rgba(255,255,255,.06)'; for (let y = 0; y < N; y++) g.fillRect(0, y * C + 2, 1024, 8);
      return;
    }
    const wall = kind === 'civic' ? '#efe2c8' : kind === 'brick' ? '#f2ddd0' : '#f4f1ea';
    g.fillStyle = wall; g.fillRect(0, 0, 1024, 1024);
    speckle(g, 1024, 1024, 9000, ['rgba(0,0,0,.035)', 'rgba(255,255,255,.08)', 'rgba(120,90,60,.04)'], 3, rnd);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = x * C, Y = y * C;
      g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(X, Y + C - 5, C, 5);              // floor band
      if (kind === 'brick' && y % 2 === 0) { g.fillStyle = 'rgba(150,70,40,.10)'; g.fillRect(X, Y, C, C); }
      if (kind === 'civic') {
        // arched window with a stone surround
        g.fillStyle = '#c8ad86'; g.beginPath(); g.moveTo(X + 14, Y + C - 8); g.lineTo(X + 14, Y + 24); g.arc(X + 32, Y + 24, 18, Math.PI, 0); g.lineTo(X + 50, Y + C - 8); g.fill();
        g.fillStyle = '#2f3a3f'; g.beginPath(); g.moveTo(X + 19, Y + C - 10); g.lineTo(X + 19, Y + 25); g.arc(X + 32, Y + 25, 13, Math.PI, 0); g.lineTo(X + 45, Y + C - 10); g.fill();
        g.strokeStyle = 'rgba(230,215,190,.55)'; g.lineWidth = 1.2; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(X + 22 + k * 7, Y + 18); g.lineTo(X + 22 + k * 7, Y + C - 10); g.stroke(); } // jali bars
        continue;
      }
      const bal = kind === 'res' && (x + (y % 3)) % 4 === 0;
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(X + 13, Y + 12, 38, 40);
      const gr = g.createLinearGradient(X, Y + 14, X, Y + 50); gr.addColorStop(0, '#5d7684'); gr.addColorStop(1, '#2c3b44');
      g.fillStyle = gr; g.fillRect(X + 15, Y + 14, 34, 36);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(X + 15, Y + 14, 34, 5);
      g.fillStyle = '#e8e2d6'; g.fillRect(X + 31, Y + 14, 2, 36);
      if (bal) { g.fillStyle = '#d9d2c4'; g.fillRect(X + 6, Y + 42, 52, 6); g.fillStyle = 'rgba(70,70,70,.55)'; for (let k = 0; k < 9; k++) g.fillRect(X + 8 + k * 6, Y + 34, 1.4, 9); g.fillRect(X + 6, Y + 33, 52, 1.5); }
      else { g.fillStyle = '#ddd5c6'; g.fillRect(X + 12, Y + 50, 40, 3); }
      if (kind === 'res' && rnd() < 0.15) { g.fillStyle = ['#9cc3a4', '#e3b28a', '#c9a0b8'][(rnd() * 3) | 0]; g.globalAlpha = 0.55; g.fillRect(X + 15, Y + 14, 16, 36); g.globalAlpha = 1; } // curtains
    }
  });
  const emis = canvasTex(1024, 1024, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = lit[y * N + x]; if (v > (kind === 'office' ? 0.5 : 0.58)) continue;
      const warm = v < 0.38; g.fillStyle = warm ? `rgba(255,${190 + (v * 100 | 0)},120,1)` : 'rgba(215,232,255,1)';
      g.globalAlpha = 0.55 + v; const X = x * C, Y = y * C;
      if (kind === 'office') g.fillRect(X, Y + 2, C, C - 13);
      else if (kind === 'civic') { g.beginPath(); g.moveTo(X + 19, Y + C - 10); g.lineTo(X + 19, Y + 25); g.arc(X + 32, Y + 25, 13, Math.PI, 0); g.lineTo(X + 45, Y + C - 10); g.fill(); }
      else g.fillRect(X + 15, Y + 14, 34, 36);
      g.globalAlpha = 1;
    }
  });
  return { color, emis };
}

function groundTextures(ground, seed) {
  const rnd = rng(seed), S = 2048, size = ground.size, px = S / size;
  const toPx = (x, z) => [(x + size / 2) * px, (z + size / 2) * px];
  const land = canvasTex(S, S, (g) => {
    g.fillStyle = '#9a9a62'; g.fillRect(0, 0, S, S);
    // paddy and rabi fields: rotated plots with bunds (December: harvested gold, a few green plots)
    const cols = ['#b9a66a', '#c4ae6e', '#a9a060', '#8fa25a', '#7f9a4f', '#b49d5e', '#c8b47a', '#9caa66', '#a38a58'];
    for (let i = 0; i < 9000; i++) {
      const cx = rnd() * S, cy = rnd() * S, w = 6 + rnd() * 26, hgt = 5 + rnd() * 20, a = (rnd() - 0.5) * 0.5 + (cx > S / 2 ? 0.2 : -0.1);
      g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = cols[(rnd() * cols.length) | 0]; g.fillRect(-w / 2, -hgt / 2, w, hgt);
      g.strokeStyle = 'rgba(95,85,50,.35)'; g.lineWidth = 0.7; g.strokeRect(-w / 2, -hgt / 2, w, hgt); g.restore();
    }
    // tree groves and villages
    for (let i = 0; i < 900; i++) { const cx = rnd() * S, cy = rnd() * S; g.fillStyle = 'rgba(70,95,45,.55)'; g.beginPath(); g.arc(cx, cy, 2 + rnd() * 7, 0, TAU); g.fill(); }
    // the city's graded ground
    const [cx, cy] = toPx(0, 0);
    let gr = g.createRadialGradient(cx, cy, (R.outer + 120) * px, cx, cy, (R.outer + 320) * px);
    gr.addColorStop(0, '#8ea865'); gr.addColorStop(1, 'rgba(142,168,101,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, (R.outer + 320) * px, 0, TAU); g.fill();
    g.fillStyle = '#86a35c'; g.beginPath(); g.arc(cx, cy, (R.outer + 120) * px, 0, TAU); g.fill();
    g.fillStyle = '#7fa257'; g.beginPath(); g.arc(cx, cy, R.garden * px, 0, TAU); g.fill();
    // blue-green corridor: lush band
    g.strokeStyle = '#6e9a4c'; g.lineWidth = 280 * px; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); CORRIDOR().forEach((p, i) => { const q = toPx(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke();
    // airport grass
    g.save(); const [ax, ay] = toPx(AIRPORT.c[0], AIRPORT.c[1]); g.translate(ax, ay); g.rotate(-45 * D2R);
    g.fillStyle = '#93a96b'; g.fillRect(-1900 * px, -1200 * px, 3800 * px, 2000 * px); g.restore();
  });
  const detail = canvasTex(512, 512, (g) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512);
    speckle(g, 512, 512, 22000, ['#6c6c6c', '#949494', '#7a7a7a', '#8c8c8c', '#a0a0a0', '#727272'], 3, rnd);
  }, { data: true });
  return { land, detail };
}

function stdTex() {
  const r = rng(7);
  const T = {};
  T.asphalt = (g, w, h) => { g.fillStyle = '#3d4044'; g.fillRect(0, 0, w, h); speckle(g, w, h, w * h / 18, ['#35383c', '#45484c', '#4a4d50', '#2f3236', '#55575a'], 2.2, r); };
  T.paving = canvasTex(256, 256, (g) => { g.fillStyle = '#cdbfa6'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = ['#d6c8ae', '#c7b89d', '#d1c2a6', '#bfb095'][(r() * 4) | 0]; g.fillRect(x * 32 + (y % 2) * 16 + 1, y * 32 + 1, 30, 30); } speckle(g, 256, 256, 3000, ['rgba(0,0,0,.05)', 'rgba(255,255,255,.07)'], 2, r); });
  T.granite = canvasTex(256, 256, (g) => { g.fillStyle = '#b9b2a8'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { g.fillStyle = ['#c3bcb2', '#aea79d', '#bab3a9'][(r() * 3) | 0]; g.fillRect(x * 128 + 1, y * 64 + 1, 126, 62); } speckle(g, 256, 256, 6000, ['rgba(0,0,0,.08)', 'rgba(255,255,255,.1)'], 1.5, r); });
  T.cycle = canvasTex(64, 64, (g) => { g.fillStyle = '#9b4b3c'; g.fillRect(0, 0, 64, 64); speckle(g, 64, 64, 500, ['#8a4234', '#a7584a'], 2, r); });
  T.roof = canvasTex(256, 256, (g) => { g.fillStyle = '#a9a69e'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 5000, ['rgba(0,0,0,.08)', 'rgba(255,255,255,.08)', 'rgba(90,80,60,.08)'], 3, r); g.strokeStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke(); } });
  T.stone = canvasTex(256, 256, (g) => { g.fillStyle = '#d2b48a'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 8; y++) { const o = (y % 2) * 24; for (let x = -1; x < 6; x++) { g.fillStyle = ['#d8bc93', '#caa97e', '#d4b58b', '#c49f75'][(r() * 4) | 0]; g.fillRect(x * 48 + o + 1, y * 32 + 1, 46, 30); } } speckle(g, 256, 256, 5000, ['rgba(80,50,20,.08)', 'rgba(255,255,255,.08)'], 2, r); });
  T.laterite = canvasTex(256, 256, (g) => { g.fillStyle = '#a5583d'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 8; y++) { const o = (y % 2) * 24; for (let x = -1; x < 6; x++) { g.fillStyle = ['#ad5f43', '#9a4f36', '#b46a4c', '#8f4a33'][(r() * 4) | 0]; g.fillRect(x * 48 + o + 1, y * 32 + 1, 46, 30); } } speckle(g, 256, 256, 6000, ['rgba(40,10,0,.12)', 'rgba(255,200,160,.08)'], 2, r); });
  T.water = canvasTex(256, 256, (g) => { // normal map of soft ripples
    const id = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const a = x / 256 * TAU, b = y / 256 * TAU;
      const nx = 0.35 * Math.cos(a * 3 + b * 2) + 0.25 * Math.cos(a * 7 - b * 5 + 1) + 0.15 * Math.cos(a * 11 + b * 13);
      const ny = 0.35 * Math.sin(b * 3 - a * 2) + 0.25 * Math.sin(b * 6 + a * 4 + 2) + 0.15 * Math.sin(b * 13 - a * 9);
      const i = (y * 256 + x) * 4; id.data[i] = 128 + nx * 90; id.data[i + 1] = 128 + ny * 90; id.data[i + 2] = 255; id.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  }, { data: true });
  T.grassField = canvasTex(256, 512, (g) => { for (let y = 0; y < 16; y++) { g.fillStyle = y % 2 ? '#5f8f3e' : '#6b9c46'; g.fillRect(0, y * 32, 256, 32); } speckle(g, 256, 512, 4000, ['rgba(0,0,0,.06)', 'rgba(255,255,255,.05)'], 2, r); g.fillStyle = '#c9b18a'; g.fillRect(118, 200, 20, 112); g.fillStyle = '#fff'; g.fillRect(118, 214, 20, 1.5); g.fillRect(118, 298, 20, 1.5); });
  // folk-art mural: original figures in white on terracotta, after the region's painted-wall traditions
  T.mural = canvasTex(1024, 256, (g) => {
    g.fillStyle = '#9c4a2c'; g.fillRect(0, 0, 1024, 256); g.strokeStyle = '#f6ead6'; g.fillStyle = '#f6ead6'; g.lineWidth = 3;
    g.strokeRect(10, 10, 1004, 236); g.strokeRect(18, 18, 988, 220);
    for (let i = 0; i < 18; i++) { const x = 50 + i * 54, y = 150; // dancers hand in hand
      g.beginPath(); g.moveTo(x, y - 40); g.lineTo(x - 12, y); g.lineTo(x + 12, y); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x, y - 40); g.lineTo(x + 12, y - 72); g.lineTo(x - 12, y - 72); g.closePath(); g.fill();
      g.beginPath(); g.arc(x, y - 82, 8, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(x - 10, y - 64); g.lineTo(x - 30, y - 52); g.moveTo(x + 10, y - 64); g.lineTo(x + 30, y - 52); g.moveTo(x - 6, y); g.lineTo(x - 10, y + 26); g.moveTo(x + 6, y); g.lineTo(x + 10, y + 26); g.stroke();
    }
    for (let i = 0; i < 6; i++) { const x = 90 + i * 170; g.beginPath(); g.arc(x, 44, 14, 0, TAU); g.stroke(); for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; g.beginPath(); g.moveTo(x + Math.cos(a) * 18, 44 + Math.sin(a) * 18); g.lineTo(x + Math.cos(a) * 26, 44 + Math.sin(a) * 26); g.stroke(); } }
    for (let x = 30; x < 1000; x += 22) { g.beginPath(); g.moveTo(x, 236); g.lineTo(x + 11, 222); g.lineTo(x + 22, 236); g.stroke(); }
  });
  // ikat-style diamond band (bandha), original pattern
  T.ikat = canvasTex(512, 128, (g) => {
    g.fillStyle = '#7d1d2a'; g.fillRect(0, 0, 512, 128);
    const cols = ['#f3e3c4', '#e2a23b', '#1d3557'];
    for (let i = 0; i < 16; i++) { const x = i * 32 + 16; g.fillStyle = cols[i % 3]; g.beginPath(); g.moveTo(x, 34); g.lineTo(x + 14, 64); g.lineTo(x, 94); g.lineTo(x - 14, 64); g.closePath(); g.fill(); g.fillStyle = '#7d1d2a'; g.beginPath(); g.moveTo(x, 50); g.lineTo(x + 6, 64); g.lineTo(x, 78); g.lineTo(x - 6, 64); g.closePath(); g.fill(); }
    g.fillStyle = '#f3e3c4'; for (let x = 0; x < 512; x += 8) { g.fillRect(x, 8 + ((x / 8) % 2) * 3, 5, 6); g.fillRect(x, 114 - ((x / 8) % 2) * 3, 5, 6); }
    g.globalAlpha = 0.12; g.fillStyle = '#000'; for (let x = 0; x < 512; x += 3) g.fillRect(x + r() * 2, 0, 1, 128); g.globalAlpha = 1;
  });
  T.seats = canvasTex(256, 256, (g) => { g.fillStyle = '#5a6470'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) { g.fillStyle = r() < 0.55 ? ['#d94b3b', '#f2c14e', '#3d7dd8', '#f4f4f4', '#2fa36b', '#ff8c42'][(r() * 6) | 0] : '#46505a'; g.fillRect(x * 4, y * 8 + 2, 3, 4); } });
  T.solar = canvasTex(128, 128, (g) => { g.fillStyle = '#1c2c4c'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#7f93b8'; g.lineWidth = 1; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, 128); g.stroke(); g.beginPath(); g.moveTo(0, i * 16); g.lineTo(128, i * 16); g.stroke(); } });
  T.glow = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,240,210,.85)'); gr.addColorStop(0.5, 'rgba(255,200,140,.2)'); gr.addColorStop(1, 'rgba(255,180,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }, { clamp: true });
  T.smoke = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.6, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }, { clamp: true });
  return T;
}

/* road surface: spec is a list of [width, kind] across the road, left to right */
const ROAD_SPECS = {
  inner: [[0.8, 'edge'], [3.4, 'lane'], [3.4, 'lane'], [3.4, 'laneL'], [0.5, 'kerb'], [7, 'tram'], [0.5, 'kerb'], [3.4, 'lane'], [3.4, 'lane'], [3.4, 'laneL'], [0.8, 'edge']],
  outer: [[0.8, 'edge'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'laneL'], [3.2, 'hatch'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'laneL'], [0.8, 'edge']],
  blvd: [[0.6, 'edge'], [3.3, 'lane'], [3.3, 'lane'], [3.3, 'laneL'], [3, 'hatch'], [3.3, 'lane'], [3.3, 'lane'], [3.3, 'laneL'], [0.6, 'edge']],
  local: [[0.5, 'edge'], [3.25, 'lane'], [3.25, 'laneL'], [0.5, 'yellow'], [3.25, 'lane'], [3.25, 'laneL'], [0.5, 'edge']],
  hwy: [[1.6, 'edge'], [3.6, 'lane'], [3.6, 'lane'], [3.6, 'laneL'], [4, 'hatch'], [3.6, 'lane'], [3.6, 'lane'], [3.6, 'laneL'], [1.6, 'edge']],
  race: [[1.2, 'rumble'], [21.6, 'race'], [1.2, 'rumble']]
};
const specWidth = (s) => s.reduce((a, b) => a + b[0], 0);
function roadTexture(spec, seed) {
  const r = rng(seed), W = specWidth(spec), PX = 512 / Math.max(W, 16), H = 1024, LEN = 36; // 36 m per repeat
  const tex = canvasTex(512, H, (g) => {
    const wpx = W * PX;
    g.fillStyle = '#3d4044'; g.fillRect(0, 0, 512, H);
    speckle(g, 512, H, 26000, ['#35383c', '#45484c', '#4c4f52', '#2f3236', '#57595c'], 2, r);
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(20,20,20,.06)'; g.fillRect(r() * 512, r() * H, 20 + r() * 90, 4 + r() * 50); } // patches
    let x = 0; const sx = 512 / wpx; g.save(); g.scale(sx, 1);
    const mpx = H / LEN;
    spec.forEach(([w, k], idx) => {
      const X = x * PX, Wp = w * PX;
      if (k === 'tram') { g.fillStyle = '#8e8a82'; g.fillRect(X, 0, Wp, H); speckle(g, 0, 0, 0, [], 0, r); for (let y = 0; y < H; y += 12) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(X, y, Wp, 1); } g.fillStyle = '#6a6e72'; [1.0, 2.43, 4.57, 6.0].forEach((o) => g.fillRect(X + o * PX - 2, 0, 4, H)); g.fillStyle = '#c9ccce'; [1.0, 2.43, 4.57, 6.0].forEach((o) => g.fillRect(X + o * PX - 0.8, 0, 1.6, H)); }
      if (k === 'kerb') { g.fillStyle = '#b8b2a6'; g.fillRect(X, 0, Wp, H); }
      if (k === 'hatch') { g.fillStyle = '#f2f0e8'; g.fillRect(X, 0, 0.15 * PX, H); g.fillRect(X + Wp - 0.15 * PX, 0, 0.15 * PX, H); g.save(); g.beginPath(); g.rect(X, 0, Wp, H); g.clip(); g.fillStyle = 'rgba(242,240,232,.85)'; for (let y = -Wp; y < H + Wp; y += 3 * mpx) { g.beginPath(); g.moveTo(X, y); g.lineTo(X + Wp, y + Wp * 0.6); g.lineTo(X + Wp, y + Wp * 0.6 + 0.45 * mpx); g.lineTo(X, y + 0.45 * mpx); g.fill(); } g.restore(); }
      if (k === 'yellow') { g.fillStyle = '#e8b931'; g.fillRect(X + Wp * 0.1, 0, Wp * 0.3, H); g.fillRect(X + Wp * 0.6, 0, Wp * 0.3, H); }
      if (k === 'edge') { const right = idx > 0; g.fillStyle = '#f2f0e8'; g.fillRect(right ? X : X + Wp - 0.18 * PX, 0, 0.18 * PX, H); }
      if (k === 'lane') { // dashed line on the right side of the lane: 3 m dash, 6 m gap
        const nxt = spec[idx + 1]; if (nxt && (nxt[1] === 'lane' || nxt[1] === 'laneL')) { g.fillStyle = '#f2f0e8'; for (let y = 0; y < H; y += 9 * mpx) g.fillRect(X + Wp - 0.08 * PX, y, 0.16 * PX, 3 * mpx); }
      }
      if (k === 'rumble') { for (let y = 0; y < H; y += 2 * mpx) { g.fillStyle = ((y / (2 * mpx)) | 0) % 2 ? '#d8282f' : '#f4f4f4'; g.fillRect(X, y, Wp, 2 * mpx); } }
      if (k === 'race') { g.fillStyle = '#f4f4f4'; g.fillRect(X, 0, 0.3 * PX, H); g.fillRect(X + Wp - 0.3 * PX, 0, 0.3 * PX, H); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(X + Wp * 0.3, 0, Wp * 0.12, H); g.fillRect(X + Wp * 0.58, 0, Wp * 0.12, H); }
      x += w;
    });
    g.restore();
    g.globalAlpha = 0.08; g.fillStyle = '#000'; for (let y = 0; y < H; y += 2) g.fillRect(0, y, 512, 1); g.globalAlpha = 1;
  });
  return { tex, W, LEN };
}
function junctionTexture(seed) { // plain asphalt with zebra crossings on all four sides
  const r = rng(seed);
  return canvasTex(512, 512, (g) => {
    g.fillStyle = '#3d4044'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 14000, ['#35383c', '#45484c', '#4c4f52', '#2f3236'], 2, r);
    g.fillStyle = 'rgba(242,240,232,.92)';
    for (let i = 0; i < 16; i++) { const p = 40 + i * 27; g.fillRect(p, 6, 14, 40); g.fillRect(p, 466, 14, 40); g.fillRect(6, p, 40, 14); g.fillRect(466, p, 40, 14); }
  }, { clamp: true });
}

/* ================================================================ geometry accumulator */
class Acc {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  quad(a, b, c, d, uvs, col, nrm) { // a b c d counter-clockwise seen from outside
    const k = this.count;
    let nx, ny, nz;
    if (nrm) [nx, ny, nz] = nrm; else {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    }
    [a, b, c, d].forEach((q, j) => { this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.u.push(uvs[j][0], uvs[j][1]); this.c.push(col[0], col[1], col[2]); });
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  // box: centre x,z, base y, size w (local x), d (local z), h, rotation ry; uv in metres / (sx, sy)
  box(x, y, z, w, d, h, ry, col, o = {}) {
    const c = Math.cos(ry), s = Math.sin(ry), hw = w / 2, hd = d / 2;
    const P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const sx = o.sx || 1, sy = o.sy || 1, u0 = o.u0 || 0, v0 = o.v0 || 0;
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    if (o.walls !== false) for (let k = 0; k < 4; k++) {
      const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4], L = Math.hypot(bx - ax, bz - az);
      const uoff = u0 + (k % 2 ? w : 0) / sx * 0.37;
      // outward wall faces: walk corners clockwise from above so normals point out
      this.quad(P(bx, 0, bz), P(ax, 0, az), P(ax, h, az), P(bx, h, bz), [[uoff, v0], [uoff + L / sx, v0], [uoff + L / sx, v0 + h / sy], [uoff, v0 + h / sy]], col);
    }
    if (o.top !== false) (o.topAcc || this).quad(P(-hw, h, hd), P(hw, h, hd), P(hw, h, -hd), P(-hw, h, -hd), [[0, 0], [w / (o.tx || 8), 0], [w / (o.tx || 8), d / (o.tx || 8)], [0, d / (o.tx || 8)]], o.topCol || col, [0, 1, 0]);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); return g;
  }
}
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

/* ribbon along a polyline at lateral offsets [a,b] (metres, + = left) */
function ribbon(pts, closed, a, b, hfn, lift, vlen, opts = {}) {
  const F = frames(pts, closed), n = pts.length, pos = [], uv = [], idx = [], nor = [];
  const segs = opts.across || 1;
  for (let i = 0; i <= (closed ? n : n - 1); i++) {
    const k = i % n, p = pts[k], N = F.N[k], s = i === n ? F.len : F.S[k];
    for (let j = 0; j <= segs; j++) {
      const o = lerp(a, b, j / segs), x = p[0] + N[0] * o, z = p[1] + N[1] * o;
      pos.push(x, hfn(x, z) + lift, z); nor.push(0, 1, 0); uv.push(opts.flipU ? 1 - j / segs : j / segs, s / vlen);
    }
  }
  const rows = closed ? n : n - 1, W = segs + 1;
  for (let i = 0; i < rows; i++) for (let j = 0; j < segs; j++) { const q = i * W + j; idx.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}
/* vertical wall strip along a polyline at lateral offset o, from y0 to y1 relative to ground */
function wallStrip(pts, closed, o, y0, y1, hfn, vlen, acc, col, faceLeft) {
  const F = frames(pts, closed), n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const k = i, k2 = (i + 1) % n, p = pts[k], q = pts[k2];
    const ax = p[0] + F.N[k][0] * o, az = p[1] + F.N[k][1] * o, bx = q[0] + F.N[k2][0] * o, bz = q[1] + F.N[k2][1] * o;
    const ha = hfn(ax, az), hb = hfn(bx, bz), s0 = F.S[k] / vlen, s1 = (k2 ? F.S[k2] : F.len) / vlen;
    const A = [ax, ha + y0, az], B = [bx, hb + y0, bz], C = [bx, hb + y1, bz], D = [ax, ha + y1, az];
    if (!faceLeft) acc.quad(A, B, C, D, [[s0, 0], [s1, 0], [s1, 1], [s0, 1]], col); else acc.quad(B, A, D, C, [[s1, 0], [s0, 0], [s0, 1], [s1, 1]], col);
  }
}

/* ================================================================ plan geometry */
const CORRIDOR = (() => { let cache = null; return () => cache || (cache = (() => {
  const p = PLAN, o = [];
  qbez(p(-20, 581), p(68, 635), p(128, 584), 16, o); qbez(p(128, 584), p(188, 533), p(240, 577), 16, o);
  qbez(p(240, 577), p(311, 622), p(376, 590), 16, o); qbez(p(376, 590), p(441, 558), p(518, 574), 16, o);
  qbez(p(518, 574), p(689, 658), p(840, 529), 24, o);
  return resample(o, 10, false);
})()); })();
const LAKE = { c: PLAN(285, 596), rx: 220, ry: 115, rot: 14 * D2R };
const inLake = (x, z, m = 0) => { const dx = x - LAKE.c[0], dz = z - LAKE.c[1], c = Math.cos(LAKE.rot), s = Math.sin(LAKE.rot); const lx = dx * c + dz * s, lz = -dx * s + dz * c; return (lx / (LAKE.rx + m)) ** 2 + (lz / (LAKE.ry + m)) ** 2 < 1; };
const RIVER_HALF = 47.5, WATER_DROP = 1.5;
const AIRPORT = { term: polar(2600, 45), c: polar(3150, 45), rw: [polar(3000, 45), polar(3700, 45)], u: [Math.SQRT1_2, -Math.SQRT1_2], v: [Math.SQRT1_2, Math.SQRT1_2], len: 3000 };
const STATION = PLAN(395, 526);
const BULLET = (() => { let cache = null; return () => cache || (cache = (() => {
  const p = PLAN, o = [];
  cbez(p(320, 780), p(330, 639), p(350, 587), p(395, 526), 24, o);
  cbez(p(395, 526), p(440, 465), p(473, 428), p(509, 318), 24, o);
  cbez(p(509, 318), p(545, 208), p(466, 102), p(476, -15), 30, o);
  const a = o[0], a2 = o[1], b = o[o.length - 1], b2 = o[o.length - 2];
  const da = Math.hypot(a[0] - a2[0], a[1] - a2[1]), db = Math.hypot(b[0] - b2[0], b[1] - b2[1]);
  o.unshift([a[0] + (a[0] - a2[0]) / da * 4300, a[1] + (a[1] - a2[1]) / da * 4300]);
  o.push([b[0] + (b[0] - b2[0]) / db * 4300, b[1] + (b[1] - b2[1]) / db * 4300]);
  return resample(o, 12, false);
})()); })();
const AIRRAIL = (() => { let cache = null; return () => cache || (cache = (() => {
  const p = PLAN, o = []; qbez(p(395, 526), p(645, 528), p(646, 352), 30, o);
  o.push(p(668, 150)); o.push(polar(2380, 40)); o.push(AIRPORT.term);
  return resample(o, 12, false);
})()); })();
const HIGHWAYS = [
  { id: 'n', name: 'To Bargarh', pts: [polar(R.outer, 0), polar(6500, 0)] },
  { id: 's', name: 'To Balangir', pts: [polar(R.outer, 180), polar(6500, 180)] },
  { id: 'e', name: 'East-west expressway to Sonepur and Boudh', pts: [polar(R.outer, 90), PLAN(834, 390), [6500, 420]] },
  { id: 'w', name: 'East-west expressway', pts: [polar(R.outer, 270), PLAN(-6, 374), [-6500, -5]] },
  { id: 'ne', name: 'Airport road', pts: [polar(R.outer, 45), polar(2440, 45)] }
];
const RINGS = [
  { id: 'inner', r: R.inner, spec: 'inner' }, { id: 'l1', r: R.l1, spec: 'local' }, { id: 'l2', r: R.l2, spec: 'local' },
  { id: 'l3', r: R.l3, spec: 'local' }, { id: 'outer', r: R.outer, spec: 'outer' }
];
RINGS.forEach((g) => { g.w = specWidth(ROAD_SPECS[g.spec]); });
const BLVD_W = specWidth(ROAD_SPECS.blvd), HWY_W = specWidth(ROAD_SPECS.hwy);
const HIRA_TOWER = polar(820, 141);
const STADIUM = { c: [-1560, 430], rx: 112, rz: 96 };
const CAMPUS = { a0: 74, a1: 106, r0: 735, r1: 1052 };

function riverDist(x, z) { return distToPolyline(x, z, CORRIDOR()); }
function inWater(x, z, m = 0) {
  if (inLake(x, z, -m)) return true;
  const C = CORRIDOR(); if (x < C[0][0] - 60 || x > C[C.length - 1][0] + 60 || z < 850 || z > 1550) return false;
  return riverDist(x, z) < RIVER_HALF - m;
}
function onRoad(x, z, m = 0) {
  const r = Math.hypot(x, z), th = bearingOf(x, z);
  for (const g of RINGS) if (Math.abs(r - g.r) < g.w / 2 + m) return true;
  if (r > R.inner - 20 && r < R.outer + 20) { const d = Math.abs(angDiff(th, Math.round(th / 30) * 30)) * D2R * r; if (d < BLVD_W / 2 + m) return true; }
  if (r < R.inner) { const d = Math.abs(angDiff(th, Math.round(th / 30) * 30)) * D2R * r; if (r > R.podium && d < 6 + m) return true; }
  if (r > R.outer - 10) for (const hw of HIGHWAYS) if (distToPolyline(x, z, hw.pts) < HWY_W / 2 + m) return true;
  return false;
}

/* ================================================================ temple-form geometry */
function rekhaGeometry(a, H, prof = 2.3, top = 0.42) {
  // pancharatha plan: corner (kanika), intermediate (anuratha) and central (raha) projections
  const side = [[-1, 0], [-0.62, 0], [-0.62, -0.05], [-0.56, -0.05], [-0.56, 0.05], [-0.28, 0.05], [-0.28, 0], [-0.22, 0], [-0.22, 0.13], [0.22, 0.13], [0.22, 0], [0.28, 0], [0.28, 0.05], [0.56, 0.05], [0.56, -0.05], [0.62, -0.05], [0.62, 0]];
  const outline = [];
  for (let k = 0; k < 4; k++) { const ang = -k * Math.PI / 2, c = Math.cos(ang), s = Math.sin(ang); side.forEach(([u, p]) => { const x = u, y = 1 + p; outline.push([x * c - y * s, x * s + y * c]); }); }
  const prof_ = (h) => 1 - (1 - top) * Math.pow(h / H, prof);
  const rings = [], bands = 10;
  for (let b = 0; b < bands; b++) { const h0 = b * H / bands, hb = H / bands; rings.push([h0, prof_(h0) * 0.965], [h0 + hb * 0.12, prof_(h0 + hb * 0.12)], [h0 + hb * 0.88, prof_(h0 + hb * 0.88)], [h0 + hb, prof_(h0 + hb) * 0.965]); }
  const pos = [], uv = [], n = outline.length;
  for (let j = 0; j < rings.length - 1; j++) {
    const [y0, s0] = rings[j], [y1, s1] = rings[j + 1];
    for (let i = 0; i < n; i++) {
      const p = outline[i], q = outline[(i + 1) % n];
      const A = [p[0] * a * s0, y0, p[1] * a * s0], B = [q[0] * a * s0, y0, q[1] * a * s0], C = [q[0] * a * s1, y1, q[1] * a * s1], D = [p[0] * a * s1, y1, p[1] * a * s1];
      // outline runs clockwise seen from above, so A-D-C, A-C-B faces outward
      pos.push(...A, ...D, ...C, ...A, ...C, ...B);
      const u0 = i / n * 8, u1 = (i + 1) / n * 8; uv.push(u0, y0 / 4, u0, y1 / 4, u1, y1 / 4, u0, y0 / 4, u1, y1 / 4, u1, y0 / 4);
    }
  }
  // flat top
  const [yt, st] = rings[rings.length - 1];
  for (let i = 0; i < n; i++) { const p = outline[i], q = outline[(i + 1) % n]; pos.push(0, yt, 0, q[0] * a * st, yt, q[1] * a * st, p[0] * a * st, yt, p[1] * a * st); uv.push(0, 0, 0, 0, 0, 0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return { geo: g, topY: yt, topR: a * st };
}
function amalakaGeometry(r, ribs = 24) {
  const g = new THREE.SphereGeometry(r, ribs * 2, 10); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x); const k = 1 + 0.07 * Math.abs(Math.cos(a * ribs / 2)); p.setXYZ(i, x * k, y * 0.42, z * k); }
  g.computeVertexNormals(); return g;
}
function kalashaGeometry(s) {
  const pts = [[0, 0], [0.55, 0], [0.62, 0.25], [0.9, 0.7], [0.95, 1.1], [0.75, 1.5], [0.35, 1.75], [0.4, 1.95], [0.22, 2.15], [0.28, 2.4], [0.08, 3.2], [0, 3.3]].map(([x, y]) => new THREE.Vector2(x * s, y * s));
  return new THREE.LatheGeometry(pts, 20);
}
/* tiered pidha roof (Odishan jagamohana form): returns a Group */
function pidhaRoof(w, d, tiers, tierH, mats) {
  const grp = new THREE.Group(), A = [], B = []; let y = 0;
  for (let t = 0; t < tiers; t++) {
    const k = 1 - t * (0.62 / tiers); A.push(new THREE.BoxGeometry(w * k, tierH, d * k).translate(0, y + tierH / 2, 0));
    const k2 = k - 0.06; B.push(new THREE.BoxGeometry(w * k2, tierH * 0.45, d * k2).translate(0, y + tierH * 1.2, 0));
    y += tierH * 1.42;
  }
  const kt = 1 - tiers * (0.62 / tiers) + 0.08;
  A.push(new THREE.LatheGeometry([[0, 0], [0.5, 0], [0.48, 0.25], [0.36, 0.6], [0.2, 0.8], [0.22, 0.9], [0, 0.95]].map(([x, yy]) => new THREE.Vector2(x * w * kt, yy * w * kt * 0.8)), 16).translate(0, y, 0)); y += w * kt * 0.75;
  A.push(amalakaGeometry(w * kt * 0.22, 12).translate(0, y, 0));
  const nI = (g) => g.index ? g.toNonIndexed() : g;
  grp.add(new THREE.Mesh(mergeGeometries(A.map(nI)), mats.stone), new THREE.Mesh(mergeGeometries(B.map(nI)), mats.stoneDark));
  const ka = new THREE.Mesh(kalashaGeometry(w * kt * 0.06), mats.gold); ka.position.y = y + w * kt * 0.06; grp.add(ka);
  grp.userData.h = y + w * kt * 0.3; return grp;
}
/* a rekha deula: shikhara + amalaka + kalasha + flag, base at y=0 */
function rekhaTemple(a, H, mats, flag = true) {
  const grp = new THREE.Group(); const { geo, topY, topR } = rekhaGeometry(a, H);
  const sh = new THREE.Mesh(geo, mats.temple); grp.add(sh);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(topR * 0.7, topR * 0.8, topR * 0.25, 24), mats.stoneDark); neck.position.y = topY + topR * 0.12; grp.add(neck);
  const am = new THREE.Mesh(amalakaGeometry(topR * 1.15), mats.temple); am.position.y = topY + topR * 0.55; grp.add(am);
  const ka = new THREE.Mesh(kalashaGeometry(topR * 0.28), mats.gold); ka.position.y = topY + topR * 0.95; grp.add(ka);
  if (flag) {
    const py = topY + topR * 0.95 + topR * 0.28 * 3.2, pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * topR / 6, 0.06 * topR / 6, topR * 1.6, 6), mats.metal); pole.position.y = py + topR * 0.8; grp.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(topR * 0.9, topR * 0.45, 6, 1), mats.flag); fl.position.set(topR * 0.45, py + topR * 1.35, 0); grp.add(fl); grp.userData.flag = fl;
  }
  sh.castShadow = true; sh.receiveShadow = true;
  return grp;
}

/* ================================================================ static city */
function buildStatic(city, Q) {
  const { scene, ground, mats, T, rnd } = city;
  const h = ground.h, add = (m, cast = true, recv = true) => { m.castShadow = cast && Q.shadows; m.receiveShadow = recv && Q.shadows; scene.add(m); return m; };
  const labels = city.labels = [];

  /* ---- terrain, carved for the corridor's water */
  {
    const { n, step, half, g } = ground, carved = new Float32Array(g);
    const C = CORRIDOR();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = -half + c * step, z = -half + r * step;
      if (z < 800 || z > 1600 || x < -2100 || x > 2600) continue;
      const d = distToPolyline(x, z, C);
      if (d < 50 || inLake(x, z, 25)) carved[r * n + c] -= 8;
    }
    ground.carved = carved;
    const geo = new THREE.PlaneGeometry(half * 2, half * 2, n - 1, n - 1); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, carved[i] - 0.05);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats.terrain); m.receiveShadow = Q.shadows; scene.add(m); city.terrain = m;
  }

  /* ---- roads */
  const roadMat = {}; const getRoadMat = (key) => {
    if (roadMat[key]) return roadMat[key];
    const { tex, LEN } = roadTexture(ROAD_SPECS[key], key.length * 31 + 7);
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.userData.LEN = LEN; return (roadMat[key] = m);
  };
  const walkMat = new THREE.MeshStandardMaterial({ map: T.paving, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const cycleMat = new THREE.MeshStandardMaterial({ map: T.cycle, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const juncMat = new THREE.MeshStandardMaterial({ map: junctionTexture(5), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const roadGeos = {}, walkGeos = [], cycleGeos = [], bridgeAcc = new Acc();
  const pushRoad = (key, geo) => { (roadGeos[key] = roadGeos[key] || []).push(geo); };
  const roadStrip = (key, pts, closed, W, sidewalks = true) => {
    pushRoad(key, ribbon(pts, closed, -W / 2, W / 2, h, 0.16, getRoadMat(key).userData.LEN, { across: 2 }));
    if (sidewalks) for (const sgn of [1, -1]) {
      cycleGeos.push(ribbon(pts, closed, sgn > 0 ? W / 2 : -W / 2 - 2.4, sgn > 0 ? W / 2 + 2.4 : -W / 2, h, 0.14, 6));
      walkGeos.push(ribbon(pts, closed, sgn > 0 ? W / 2 + 2.4 : -W / 2 - 6, sgn > 0 ? W / 2 + 6 : -W / 2 - 2.4, h, 0.14, 8));
    }
    // bridges where the road crosses the corridor's water
    const F = frames(pts, closed); let run = [];
    const flush = () => {
      if (run.length > 1) for (const sgn of [1, -1]) {
        wallStrip(run, false, sgn * (W / 2 + 6), -2.6, 0.18, h, 4, bridgeAcc, hex('#c9c2b4'), sgn > 0);
        wallStrip(run, false, sgn * (W / 2 + 5.7), 0.15, 1.25, h, 4, bridgeAcc, hex('#d8d2c6'), sgn > 0);
        wallStrip(run, false, sgn * (W / 2 + 5.7), 0.15, 1.25, h, 4, bridgeAcc, hex('#d8d2c6'), sgn < 0);
      }
      run = [];
    };
    pts.forEach((p, i) => { if (inWater(p[0], p[1], -10)) run.push(p); else flush(); }); flush();
    return F;
  };
  city.roads = [];
  RINGS.forEach((g) => { const pts = ringPts(g.r, 4); const W = g.w; roadStrip(g.spec, pts, true, W); city.roads.push({ kind: 'ring', ...g, pts }); });
  // radial boulevards between the rings, with a junction patch at each crossing
  const jAcc = [];
  for (let k = 0; k < 12; k++) {
    const th = k * 30;
    for (let i = 0; i < RINGS.length - 1; i++) {
      const a = RINGS[i], b = RINGS[i + 1];
      const r0 = a.r + a.w / 2 + 3, r1 = b.r - b.w / 2 - 3;
      const pts = resample([polar(r0, th), polar(r1, th)], 6, false);
      roadStrip('blvd', pts, false, BLVD_W);
    }
    RINGS.forEach((g) => jAcc.push({ c: polar(g.r, th), th, along: BLVD_W + 6, across: g.w + 6 }));
  }
  HIGHWAYS.forEach((hw) => {
    const st = hw.pts[0], nx = hw.pts[1], dx = nx[0] - st[0], dz = nx[1] - st[1], L = Math.hypot(dx, dz);
    const start = [st[0] + dx / L * (RINGS[4].w / 2 + 3), st[1] + dz / L * (RINGS[4].w / 2 + 3)];
    const pts = resample([start].concat(hw.pts.slice(1)), 8, false); hw.road = pts;
    roadStrip('hwy', pts, false, HWY_W, hw.id === 'ne');
    jAcc.push({ c: st, th: bearingOf(st[0], st[1]), along: HWY_W + 6, across: RINGS[4].w + 6 });
  });
  {
    const pos = [], uv = [], idx = [];
    jAcc.forEach((j) => {
      const tr = [Math.cos(j.th * D2R), Math.sin(j.th * D2R)], ra = [Math.sin(j.th * D2R), -Math.cos(j.th * D2R)];
      const k = pos.length / 3, A = j.along / 2, B = j.across / 2;
      [[-A, -B, 0, 0], [A, -B, 1, 0], [A, B, 1, 1], [-A, B, 0, 1]].forEach(([u, v, s, t]) => { const x = j.c[0] + tr[0] * u + ra[0] * v, z = j.c[1] + tr[1] * u + ra[1] * v; pos.push(x, h(x, z) + 0.18, z); uv.push(s, t); });
      idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    // keep normals up whatever the winding
    const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0);
    add(new THREE.Mesh(g, juncMat), false, true); juncMat.side = THREE.DoubleSide;
  }
  Object.entries(roadGeos).forEach(([k, list]) => add(new THREE.Mesh(mergeGeometries(list), getRoadMat(k)), false, true));
  add(new THREE.Mesh(mergeGeometries(walkGeos), walkMat), false, true);
  add(new THREE.Mesh(mergeGeometries(cycleGeos), cycleMat), false, true);
  if (bridgeAcc.count) add(new THREE.Mesh(bridgeAcc.geometry(), mats.concreteV));

  /* ---- civic centre: podium, plaza, cross avenues, garden paths */
  {
    const discGeo = (r0, r1, y, seg = 128, uvS = 8) => { const g = new THREE.RingGeometry(r0, r1, seg, 2); g.rotateX(-Math.PI / 2); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, h(x, z) + y); u.setXY(i, x / uvS, z / uvS); } g.computeVertexNormals(); return g; };
    const plaza = new THREE.Mesh(discGeo(R.podium - 2, R.plaza, 0.14, 160, 10), new THREE.MeshStandardMaterial({ map: T.paving, color: 0xf7e9d2, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); add(plaza, false, true);
    const ringPath = new THREE.Mesh(discGeo(450, 460, 0.13, 160, 8), walkMat); add(ringPath, false, true);
    // ceremonial cross avenues and the twelve garden promenades
    const gran = new THREE.MeshStandardMaterial({ map: T.granite, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const av = [];
    for (let k = 0; k < 12; k++) { const th = k * 30, wide = k % 3 === 0; const pts = resample([polar(R.podium + 4, th), polar(R.inner - RINGS[0].w / 2, th)], 6, false); av.push(ribbon(pts, false, wide ? -21 : -5, wide ? 21 : 5, h, 0.17, 10, { across: 2 })); }
    add(new THREE.Mesh(mergeGeometries(av), gran), false, true);
    // water channels down the four ceremonial avenues
    const ch = []; for (let k = 0; k < 4; k++) { const th = k * 90; ch.push(ribbon(resample([polar(R.plaza + 8, th), polar(R.garden - 12, th)], 6, false), false, -3, 3, h, 0.24, 6)); }
    add(new THREE.Mesh(mergeGeometries(ch), mats.waterShallow), false, true);
  }

  /* ---- Assembly: stepped laterite podium, colonnaded hall, drum and a rekha spire */
  {
    const grp = new THREE.Group(); const y0 = h(0, 0);
    [[140, 2.2], [128, 2.2], [117, 2.2]].forEach(([r, hh], i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 1.5, hh, 96), mats.laterite); m.position.y = y0 + i * hh + hh / 2; grp.add(m); });
    const base = y0 + 6.6;
    const hall = new THREE.Mesh(new THREE.CylinderGeometry(70, 70, 24, 96), mats.sandstone); hall.position.y = base + 12; grp.add(hall);
    const colG = new THREE.CylinderGeometry(1.5, 1.8, 22, 10); const cols = new THREE.InstancedMesh(colG, mats.marble, 72); const M = new THREE.Matrix4();
    for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; M.makeTranslation(Math.cos(a) * 81, base + 11, Math.sin(a) * 81); cols.setMatrixAt(i, M); } grp.add(cols);
    const ent = new THREE.Mesh(new THREE.CylinderGeometry(86, 86, 3.2, 96), mats.sandstone); ent.position.y = base + 23.6; grp.add(ent);
    const ikat = new THREE.Mesh(new THREE.CylinderGeometry(86.2, 86.2, 1.6, 96, 1, true), mats.ikatBand); ikat.position.y = base + 23.6; grp.add(ikat);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(46, 50, 12, 64), mats.sandstone); drum.position.y = base + 31; grp.add(drum);
    const t = rekhaTemple(25, 74, mats); t.position.y = base + 37; t.scale.setScalar(1); grp.add(t); city.flags = [t.userData.flag];
    // four entrance porches with pidha roofs
    for (let k = 0; k < 4; k++) {
      const a = k * 90, [px, pz] = polar(112, a), porch = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 26), mats.sandstone); body.position.y = 7; porch.add(body);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mats.doorGlow); door.position.set(0, 5.2, 13.05); porch.add(door);
      const roof = pidhaRoof(36, 28, 5, 2.4, mats); roof.position.y = 14; porch.add(roof);
      porch.position.set(px, base, pz); porch.rotation.y = Math.PI - a * D2R; grp.add(porch);
      // steps down the podium
      const steps = new THREE.Mesh(new THREE.BoxGeometry(30, 6.6, 30), mats.laterite); steps.position.set(...polar(148, a).flatMap((v, i) => i ? [y0 + 3.3, v] : [v])); steps.rotation.y = -a * D2R; grp.add(steps);
    }
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = Q.shadows; o.receiveShadow = Q.shadows; } });
    scene.add(grp); city.assembly = grp;
    labels.push({ id: 'assembly', name: 'Assembly', or: 'ବିଧାନସଭା', p: [0, base + 140, 0], cam: [330, 170, 360], text: 'The Assembly stands at the centre of the civic square, on a stepped laterite podium. Its spire takes the curved rekha form of the region\'s temples, with an amalaka and a gilded kalasha on top.' });
  }

  /* ---- twelve civic pavilions around the plaza (secretariat, library, public counters) */
  {
    const acc = new Acc(), roofAcc = new Acc(), names = ['Secretariat', 'Public library', 'Civic counters', 'Treasury', 'Records office', 'Planning office', 'High court bench', 'Museum of Koshal', 'Secretariat', 'Archives', 'Public service hall', 'Languages institute'];
    const civTint = hex('#f3e3c6');
    for (let k = 0; k < 12; k++) {
      const th = k * 30 + 15, [x, z] = polar(282, th), ry = Math.PI - th * D2R;
      acc.box(x, h(x, z), z, 64, 104, 15.6, ry, civTint, { sx: 4, sy: 3.9, topAcc: roofAcc, tx: 8, topCol: hex('#e4d9c6') });
      const pr = pidhaRoof(18, 18, 4, 2.0, mats); pr.position.set(x, h(x, z) + 15.6, z); pr.rotation.y = ry; scene.add(pr);
      pr.traverse((o) => { if (o.isMesh) o.castShadow = Q.shadows; });
      if (k === 1 || k === 7) labels.push({ id: 'pav' + k, name: names[k], p: [x, h(x, z) + 40, z], cam: [x * 1.6, 90, z * 1.6], text: 'One of twelve civic pavilions around the square, built in sandstone with arched, screened windows and a tiered pidha roof. Public counters face the square; deliveries come from a service street behind.', minor: true });
    }
    add(new THREE.Mesh(acc.geometry(), mats.civic)); add(new THREE.Mesh(roofAcc.geometry(), mats.roof));
  }

  /* ---- garden ring: Yogini gallery, amphitheatre, ponds */
  {
    const [yx, yz] = polar(455, 45); const yg = new THREE.Group(); const y0 = h(yx, yz);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 7, 64, 1, true), mats.sandstone); wall.position.y = 3.5; wall.material = mats.sandstoneDouble; yg.add(wall);
    const wall2 = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 6, 64, 1, true), mats.sandstoneDouble); wall2.position.y = 3; yg.add(wall2);
    const top = new THREE.Mesh(new THREE.RingGeometry(26, 30, 64), mats.sandstone); top.rotation.x = -Math.PI / 2; top.position.y = 6.5; yg.add(top);
    const niches = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 3.2, 1), mats.stoneDark, 64); const M = new THREE.Matrix4(), Qr = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 64; i++) { const a = i / 64 * TAU; Qr.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2); M.compose(new THREE.Vector3(Math.cos(a) * 25.7, 3.2, Math.sin(a) * 25.7), Qr, S); niches.setMatrixAt(i, M); }
    yg.add(niches); const shrine = rekhaTemple(3.2, 7, mats, false); yg.add(shrine);
    yg.position.set(yx, y0, yz); yg.traverse((o) => { if (o.isMesh) { o.castShadow = Q.shadows; o.receiveShadow = Q.shadows; } }); scene.add(yg);
    labels.push({ id: 'yogini', name: 'Yogini gallery', p: [yx, y0 + 20, yz], cam: [yx + 70, 60, yz + 70], text: 'An open-air circular gallery in the public garden, after the roofless circle of the Chausathi Yogini temple at Ranipur-Jharial: sixty-four niches face an open court.', minor: true });
    // amphitheatre
    const [ax, az] = polar(460, 225), amp = new THREE.Group();
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(20 + i * 3, 20 + i * 3, 0.6 * (i + 1), 48, 1, false, Math.PI * 0.15, Math.PI * 1.1), mats.sandstone); m.position.y = 0.3 * (i + 1); amp.add(m); }
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 1, 32), mats.granite); stage.position.y = 0.5; amp.add(stage);
    amp.position.set(ax, h(ax, az), az); amp.rotation.y = -225 * D2R + Math.PI; amp.traverse((o) => { if (o.isMesh) o.receiveShadow = Q.shadows; }); scene.add(amp);
    // ponds
    [[135, 470, 26], [315, 470, 26], [195, 445, 18]].forEach(([th, r, rad]) => { const [x, z] = polar(r, th); const m = new THREE.Mesh(new THREE.CircleGeometry(rad, 48), mats.waterShallow); m.rotation.x = -Math.PI / 2; m.position.set(x, h(x, z) + 0.2, z); scene.add(m); const rim = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.9, 6, 48), mats.sandstone); rim.rotation.x = -Math.PI / 2; rim.position.set(x, h(x, z) + 0.3, z); scene.add(rim); });
  }

  /* ---- the blue-green corridor: channel, ghats, promenade, lake */
  {
    const C = CORRIDOR(), wl = (x, z) => h(x, z) - WATER_DROP;
    const water = []; water.push(ribbon(C, false, -RIVER_HALF - 4, RIVER_HALF + 4, wl, 0, 30, { across: 2 }));
    const lg = new THREE.CircleGeometry(1, 64); lg.rotateX(-Math.PI / 2); { const p = lg.attributes.position, u = lg.attributes.uv, c = Math.cos(LAKE.rot), s = Math.sin(LAKE.rot); for (let i = 0; i < p.count; i++) { const lx = p.getX(i) * (LAKE.rx + 4), lz = p.getZ(i) * (LAKE.ry + 4); const x = LAKE.c[0] + lx * c - lz * s, z = LAKE.c[1] + lx * s + lz * c; p.setXYZ(i, x, wl(x, z), z); u.setXY(i, x / 30, z / 30); } }
    lg.deleteAttribute('normal'); lg.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(lg.attributes.position.count * 3).fill(0).map((v, i) => i % 3 === 1 ? 1 : 0), 3));
    water.push(lg.toNonIndexed ? lg : lg);
    const wgeo = mergeGeometries(water.map((g) => g.index ? g.toNonIndexed() : g)); { const p = wgeo.attributes.position, u = wgeo.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 45, p.getZ(i) / 45); }
    const wm = new THREE.Mesh(wgeo, mats.water); wm.receiveShadow = false; scene.add(wm); city.water = wm;
    // ghats: six steps from the promenade down to the water on both banks
    const ghat = new Acc(), stepGeos = [];
    for (const sgn of [1, -1]) for (let k = 0; k < 6; k++) {
      const o0 = RIVER_HALF + k * 1.4, o1 = o0 + 1.4, y = -WATER_DROP + (k + 1) * WATER_DROP / 6;
      stepGeos.push(ribbon(C, false, sgn > 0 ? o0 : -o1, sgn > 0 ? o1 : -o0, h, y, 6));
      wallStrip(C, false, sgn * o0, -WATER_DROP - 0.4, y, h, 2, ghat, hex('#cbb08c'), sgn < 0);
    }
    const gm = new THREE.Mesh(mergeGeometries(stepGeos), mats.ghatStep); gm.receiveShadow = Q.shadows; scene.add(gm);
    add(new THREE.Mesh(ghat.geometry(), mats.stoneV), false, true);
    const prom = []; for (const sgn of [1, -1]) prom.push(ribbon(C, false, sgn > 0 ? RIVER_HALF + 8.4 : -RIVER_HALF - 44, sgn > 0 ? RIVER_HALF + 44 : -RIVER_HALF - 8.4, h, 0.1, 10, { across: 3 }));
    add(new THREE.Mesh(mergeGeometries(prom), new THREE.MeshStandardMaterial({ map: T.granite, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })), false, true);
    // lake edge
    const rim = new Acc(), rp = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * TAU, c = Math.cos(LAKE.rot), s = Math.sin(LAKE.rot), lx = Math.cos(a) * (LAKE.rx + 3), lz = Math.sin(a) * (LAKE.ry + 3); rp.push([LAKE.c[0] + lx * c - lz * s, LAKE.c[1] + lx * s + lz * c]); }
    { let run = []; const fl = () => { if (run.length > 1) { wallStrip(run, false, 0, -WATER_DROP - 0.6, 0.5, h, 3, rim, hex('#cbb08c'), false); wallStrip(run, false, 0, -WATER_DROP - 0.6, 0.5, h, 3, rim, hex('#cbb08c'), true); } run = []; };
      rp.forEach((p) => { if (riverDist(p[0], p[1]) < RIVER_HALF + 10) fl(); else run.push(p); }); fl(); }
    add(new THREE.Mesh(rim.geometry(), mats.stoneV), false, true);
    // riverfront pavilions (ghat mandapas) on the north bank
    for (let i = 0; i < 7; i++) { const s = 0.08 + i * 0.13, p = C[Math.floor(s * (C.length - 1))], F = frames(C, false), k = Math.floor(s * (C.length - 1)), N = F.N[k];
      const x = p[0] - N[0] * (RIVER_HALF + 18), z = p[1] - N[1] * (RIVER_HALF + 18); if (onRoad(x, z, 10)) continue;
      const pv = new THREE.Group(); for (const [dx, dz] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 5, 8), mats.sandstone); c.position.set(dx, 2.5, dz); pv.add(c); }
      const rf = pidhaRoof(11, 11, 3, 1.1, mats); rf.position.y = 5; pv.add(rf); pv.position.set(x, h(x, z), z); pv.rotation.y = Math.atan2(N[0], N[1]); scene.add(pv);
    }
    const mid = C[Math.floor(C.length * 0.52)];
    labels.push({ id: 'riverfront', name: 'Blue-green corridor', or: 'ନଏଦ୍ କୂଲ୍', p: [mid[0], h(mid[0], mid[1]) + 25, mid[1]], cam: [mid[0] - 260, 70, mid[1] - 240], text: 'Linked ponds, a lake and a planted channel collect monsoon water along the city\'s southern edge, the lowest ground on the site. Stone ghats and a shaded promenade line the banks.' });
  }

  /* ---- bullet train viaduct and the airport rail line */
  {
    const viaduct = (pts, H, deckW, pierEvery, matDeck) => {
      const F = frames(pts, false), acc = new Acc(), col = hex('#d4d0c8'), col2 = hex('#bdb8ae');
      const deckY = (x, z) => h(x, z) + H;
      const top = ribbon(pts, false, -deckW / 2, deckW / 2, deckY, 0, 8, { across: 2 });
      wallStrip(pts, false, deckW / 2, H - 2.4, H + 1.4, h, 6, acc, col, false); wallStrip(pts, false, -deckW / 2, H - 2.4, H + 1.4, h, 6, acc, col, true);
      wallStrip(pts, false, deckW / 2 - 0.3, H, H + 1.4, h, 6, acc, col2, true); wallStrip(pts, false, -deckW / 2 + 0.3, H, H + 1.4, h, 6, acc, col2, false);
      const under = ribbon(pts, false, deckW / 2, -deckW / 2, (x, z) => h(x, z) + H - 2.4, 0, 8); { const nn = under.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setY(i, -1); }
      let next = 0; for (let i = 0; i < pts.length; i++) { if (F.S[i] < next) continue; next = F.S[i] + pierEvery; const [x, z] = pts[i], y = h(x, z); if (inWater(x, z) || onRoad(x, z, 3) || city.nearTrack(x, z) < 15) continue; acc.box(x, y - 1, z, deckW * 0.36, 2.6, H - 1.4, Math.atan2(F.T[i][0], F.T[i][1]), col2, { sx: 3, sy: 3, topCol: col2 }); }
      const gs = new THREE.Group(); const m1 = new THREE.Mesh(mergeGeometries([top, under]), matDeck); m1.receiveShadow = Q.shadows; m1.castShadow = Q.shadows; gs.add(m1); const m2 = new THREE.Mesh(acc.geometry(), mats.concreteV); m2.castShadow = Q.shadows; m2.receiveShadow = Q.shadows; gs.add(m2); scene.add(gs);
      return { pts, F, H };
    };
    city.bulletLine = viaduct(BULLET(), 14, 13, 32, mats.railDeck);
    city.airLine = viaduct(AIRRAIL(), 9, 7.5, 26, mats.railDeck1);
    // overhead line masts along the bullet line
    const F = city.bulletLine.F, P = BULLET(), mastG = mergeGeometries([new THREE.BoxGeometry(0.4, 8, 0.4).translate(0, 4, 0), new THREE.BoxGeometry(0.3, 0.3, 7).translate(0, 7.6, -3.2)]);
    const cnt = Math.floor(F.len / 50), mi = new THREE.InstancedMesh(mastG, mats.metal, cnt); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let j = 0, nx = 0; for (let i = 0; i < P.length && j < cnt; i++) { if (F.S[i] < nx) continue; nx = F.S[i] + 50; const [x, z] = P[i], N = F.N[i]; q.setFromAxisAngle(up, Math.atan2(N[0], N[1])); M.compose(new THREE.Vector3(x + N[0] * 6.2, h(x, z) + 14, z + N[1] * 6.2), q, new THREE.Vector3(1, 1, 1)); mi.setMatrixAt(j++, M); }
    mi.count = j; scene.add(mi);
  }

  /* ---- Central station: a long vaulted roof over the viaduct, concourse below, murals at the ends */
  {
    const P = BULLET(), F = city.bulletLine.F; let best = 0, bd = 1e9; P.forEach((p, i) => { const d = Math.hypot(p[0] - STATION[0], p[1] - STATION[1]); if (d < bd) { bd = d; best = i; } });
    const [sx, sz] = P[best], T0 = F.T[best], ang = Math.atan2(T0[0], T0[1]), y0 = h(sx, sz), grp = new THREE.Group();
    const roofG = new THREE.CylinderGeometry(52, 52, 330, 48, 1, true, -Math.PI / 2, Math.PI); roofG.rotateX(-Math.PI / 2); roofG.scale(1, 0.62, 1);
    const roof = new THREE.Mesh(roofG, mats.stationRoof); roof.position.y = 12; grp.add(roof);
    const ribs = new THREE.InstancedMesh(new THREE.TorusGeometry(52, 0.7, 6, 32, Math.PI), mats.metal, 23); const M = new THREE.Matrix4();
    for (let i = 0; i < 23; i++) { M.makeScale(1, 0.62, 1); M.premultiply(new THREE.Matrix4().makeTranslation(0, 12, -165 + i * 15)); ribs.setMatrixAt(i, M); } grp.add(ribs);
    const conc = new THREE.Mesh(new THREE.BoxGeometry(110, 11, 250), mats.glassHall); conc.position.y = 5.5; grp.add(conc);
    for (const e of [-1, 1]) { const mg = new THREE.CircleGeometry(52, 40, 0, Math.PI); { const p = mg.attributes.position, u = mg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) / 52 + 1) / 2, p.getY(i) / 52); } const mu = new THREE.Mesh(mg, mats.mural); mu.scale.set(1, 0.62, 1); mu.position.set(0, 12, e * 165); if (e < 0) mu.rotation.y = Math.PI; grp.add(mu); }
    const fore = new THREE.Mesh(new THREE.BoxGeometry(160, 0.4, 90), mats.granite); fore.position.set(-115, 0.2, 0); grp.add(fore);
    grp.position.set(sx, y0, sz); grp.rotation.y = ang; grp.traverse((o) => { if (o.isMesh) { o.castShadow = Q.shadows; o.receiveShadow = Q.shadows; } }); scene.add(grp);
    city.stationS = F.S[best];
    labels.push({ id: 'station', name: 'Central station', or: 'କେନ୍ଦ୍ରୀୟ ଷ୍ଟେସନ୍', p: [sx, y0 + 60, sz], cam: [sx - 280, 90, sz + 220], text: 'The bullet train stops south of the civic centre. One concourse joins the high-speed platforms, regional buses, the city tram and the airport train. Murals at both ends draw on the region\'s painted-wall art.' });
  }

  /* ---- Hira Tower: a diamond-plan tower with a glass diamond crown */
  {
    const [x, z] = HIRA_TOWER, y0 = h(x, z), grp = new THREE.Group();
    const shaft = new THREE.CylinderGeometry(19, 26, 210, 4, 12, false, Math.PI / 4); const sp = shaft.attributes.position;
    for (let i = 0; i < sp.count; i++) { const yy = sp.getY(i) + 105, tw = yy / 210 * 0.35; const xx = sp.getX(i), zz = sp.getZ(i); sp.setXYZ(i, xx * Math.cos(tw) - zz * Math.sin(tw), yy, xx * Math.sin(tw) + zz * Math.cos(tw)); }
    const shaftN = shaft.toNonIndexed(); shaftN.computeVertexNormals();
    const sm = new THREE.Mesh(shaftN, mats.towerGlass); grp.add(sm);
    for (let i = 1; i < 7; i++) { const band = new THREE.Mesh(new THREE.CylinderGeometry(26 - i * 1 + 0.4, 26 - i * 1 + 0.6, 1.8, 4, 1, true, Math.PI / 4 - i * 30 / 210 * 0.35), mats.ikatBand); band.position.y = i * 30; band.rotation.y = 0; grp.add(band); }
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), mats.diamond); crown.scale.set(24, 40, 24); crown.position.y = 210 + 30; crown.rotation.y = Math.PI / 4 + 0.35; grp.add(crown); city.diamond = crown;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1, 0)), mats.diamondEdge); edges.scale.copy(crown.scale); edges.position.copy(crown.position); edges.rotation.copy(crown.rotation); grp.add(edges);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(24, 22, 4, 32), mats.marble); deck.position.y = 210; grp.add(deck);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.2, 40, 8), mats.metal); spire.position.y = 290; grp.add(spire);
    const podium = new THREE.Mesh(new THREE.BoxGeometry(70, 12, 70), mats.glassHall); podium.position.y = 6; podium.rotation.y = Math.PI / 4; grp.add(podium);
    grp.position.set(x, y0, z); grp.traverse((o) => { if (o.isMesh) { o.castShadow = Q.shadows; o.receiveShadow = Q.shadows; } }); scene.add(grp); city.tower = grp;
    labels.push({ id: 'tower', name: 'Hira Tower', or: 'ହୀରା ଟାୱାର୍', p: [x, y0 + 300, z], cam: [x - 330, 210, z + 300], text: 'A 300 m landmark beside Central station. The tower has a diamond plan and a glass diamond crown, after Hirakhand, the old name tied to the region\'s diamonds. Bands on the shaft carry an ikat motif.' });
  }

  /* ---- university and health quarter */
  {
    const acc = new Acc(), roofAcc = new Acc(), tint = hex('#ffffff');
    for (let a = CAMPUS.a0 + 4; a < CAMPUS.a1 - 3; a += 9) for (let r = CAMPUS.r0 + 40; r < CAMPUS.r1 - 30; r += 92) {
      if (Math.abs(angDiff(a, 90)) * D2R * r < BLVD_W / 2 + 26) continue; if ([R.l1, R.l2, R.l3].some((rr) => Math.abs(r - rr) < 40)) continue;
      const [x, z] = polar(r, a), ry = Math.PI - a * D2R, y = h(x, z), W = 54, D = 54, Hh = 13 + (rnd() * 3 | 0) * 3.9;
      if (city.blocked(x, z, 40)) continue;
      // courtyard building: four wings around a lawn
      acc.box(x, y, z - (D / 2 - 7) * Math.cos(ry) * 0, W, 12, Hh, ry, tint, { sx: 4, sy: 3.9, topAcc: roofAcc });
      const [ox, oz] = [Math.sin(ry) * (D / 2 - 6), Math.cos(ry) * (D / 2 - 6)];
      acc.box(x + ox, y, z + oz, W, 12, Hh, ry, tint, { sx: 4, sy: 3.9, topAcc: roofAcc }); acc.box(x - ox, y, z - oz, W, 12, Hh, ry, tint, { sx: 4, sy: 3.9, topAcc: roofAcc });
      const [px, pz] = [Math.cos(ry) * (W / 2 - 6), -Math.sin(ry) * (W / 2 - 6)];
      acc.box(x + px, y, z + pz, 12, D - 24, Hh, ry, tint, { sx: 4, sy: 3.9, topAcc: roofAcc }); acc.box(x - px, y, z - pz, 12, D - 24, Hh, ry, tint, { sx: 4, sy: 3.9, topAcc: roofAcc });
    }
    add(new THREE.Mesh(acc.geometry(), mats.brickFacade)); add(new THREE.Mesh(roofAcc.geometry(), mats.roofTerracotta));
    // clock tower and teaching hospital
    const [cx, cz] = polar(800, 84), ct = new THREE.Group(); const sh = new THREE.Mesh(new THREE.BoxGeometry(9, 42, 9), mats.laterite); sh.position.y = 21; ct.add(sh);
    const pr = pidhaRoof(12, 12, 4, 1.4, mats); pr.position.y = 42; ct.add(pr); for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), mats.clockFace); const a = k * Math.PI / 2; f.position.set(Math.sin(a) * 4.6, 36, Math.cos(a) * 4.6); f.rotation.y = a; ct.add(f); }
    ct.position.set(cx, h(cx, cz), cz); ct.traverse((o) => { if (o.isMesh) o.castShadow = Q.shadows; }); scene.add(ct);
    const [hx, hz] = polar(985, 99), hy = h(hx, hz), ha = new Acc(), hr = new Acc(), ry = Math.PI - 99 * D2R;
    ha.box(hx, hy, hz, 100, 22, 30, ry, hex('#ffffff'), { sx: 4, sy: 3.6, topAcc: hr }); ha.box(hx + Math.cos(ry) * 39, hy, hz - Math.sin(ry) * 39, 22, 70, 26, ry, hex('#ffffff'), { sx: 4, sy: 3.6, topAcc: hr }); ha.box(hx - Math.cos(ry) * 39, hy, hz + Math.sin(ry) * 39, 22, 70, 26, ry, hex('#ffffff'), { sx: 4, sy: 3.6, topAcc: hr });
    add(new THREE.Mesh(ha.geometry(), mats.officeFacade)); add(new THREE.Mesh(hr.geometry(), mats.roof));
    const pad = new THREE.Mesh(new THREE.CircleGeometry(7, 24), mats.helipad); pad.rotation.x = -Math.PI / 2; pad.position.set(hx, hy + 30.2, hz); scene.add(pad);
    labels.push({ id: 'campus', name: 'University and health', or: 'ବିଶ୍ୱବିଦ୍ୟାଳୟ', p: [cx, h(cx, cz) + 70, cz], cam: [cx + 300, 160, cz - 160], text: 'A teaching hospital, research institutes and university housing share the eastern sector, built round shaded courtyards in laterite red. Students reach the campus by tram or bicycle; ambulances come in from the outer ring.' });
  }

  /* ---- cricket stadium beside the western expressway */
  {
    const { c, rx, rz } = STADIUM, y0 = h(c[0], c[1]), grp = new THREE.Group();
    const field = new THREE.Mesh(new THREE.CircleGeometry(1, 64), mats.pitch); field.rotation.x = -Math.PI / 2; field.scale.set(rx - 28, rz - 28, 1); field.position.y = 0.25; grp.add(field);
    const prof = [[0, 0], [8, 3], [16, 7], [24, 12], [32, 18], [36, 22], [37, 22]];
    const bowl = new THREE.LatheGeometry(prof.map(([d, hh]) => new THREE.Vector2(rx - 30 + d, hh)), 80); bowl.scale(1, 1, rz / rx);
    const bm = new THREE.Mesh(bowl, mats.seats); bm.material.side = THREE.DoubleSide; grp.add(bm);
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(rx + 8, rx + 8, 22, 80, 1, true), mats.stadiumShell); outer.scale.set(1, 1, rz / rx); outer.position.y = 11; grp.add(outer);
    const canopy = new THREE.Mesh(new THREE.RingGeometry(rx - 4, rx + 12, 80, 1), mats.canopy); canopy.rotation.x = -Math.PI / 2; canopy.scale.set(1, rz / rx, 1); canopy.position.y = 27; grp.add(canopy);
    city.stadiumLights = [];
    for (let k = 0; k < 4; k++) { const a = (45 + k * 90) * D2R, x = Math.cos(a) * (rx + 18), z = Math.sin(a) * (rz + 18); const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.2, 55, 8), mats.metal); mast.position.set(x, 27.5, z); grp.add(mast); const head = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 1), mats.floodlight); head.position.set(x, 56, z); head.lookAt(0, 0, 0); grp.add(head); city.stadiumLights.push(new THREE.Vector3(c[0] + x, y0 + 56, c[1] + z)); }
    grp.position.set(c[0], y0, c[1]); grp.traverse((o) => { if (o.isMesh) { o.castShadow = Q.shadows; o.receiveShadow = Q.shadows; } }); scene.add(grp);
    labels.push({ id: 'stadium', name: 'Cricket stadium', or: 'ଷ୍ଟାଡିଅମ୍', p: [c[0], y0 + 75, c[1]], cam: [c[0] + 260, 170, c[1] + 220], text: 'A stadium for cricket and football just outside the outer ring, next to the east-west expressway so match crowds stay off neighbourhood streets.', minor: true });
  }

  /* ---- gateways where the highways meet the outer ring */
  {
    city.gates = [];
    HIGHWAYS.filter((g) => g.id !== 'ne').forEach((hw) => {
      const p0 = hw.road[0], p1 = hw.road[Math.min(hw.road.length - 1, 10)], dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz);
      const x = p0[0] + dx / L * 60, z = p0[1] + dz / L * 60, y = h(x, z), grp = new THREE.Group(), span = HWY_W + 14;
      for (const s of [-1, 1]) { const py = new THREE.Mesh(new THREE.BoxGeometry(7, 30, 7), mats.laterite); py.position.set(s * span / 2, 15, 0); grp.add(py); const cap = pidhaRoof(9, 9, 4, 1.1, mats); cap.position.set(s * span / 2, 30, 0); grp.add(cap); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 4.5, 3.2), mats.sandstone); beam.position.y = 25; grp.add(beam);
      for (const f of [-1, 1]) { const band = new THREE.Mesh(new THREE.PlaneGeometry(span - 8, 3), mats.ikatPanel); band.position.set(0, 25, f * 1.62); if (f < 0) band.rotation.y = Math.PI; grp.add(band); }
      const arch = new THREE.Mesh(new THREE.TorusGeometry(span / 2 - 3.5, 0.9, 8, 40, Math.PI), mats.gold); arch.position.y = 13; grp.add(arch);
      grp.position.set(x, y, z); grp.rotation.y = Math.atan2(dx, dz) + Math.PI / 2; grp.traverse((o) => { if (o.isMesh) o.castShadow = Q.shadows; }); scene.add(grp); city.gates.push(grp);
      if (hw.id === 's') labels.push({ id: 'gate', name: 'Koshal gateway', p: [x, y + 45, z], cam: [x + 120, 40, z + 140], text: 'Gateways mark where the highways from Bargarh, Balangir, Sonepur and the west meet the outer ring, with laterite pylons, tiered caps and an ikat band.', minor: true });
    });
  }

  /* ---- airport */
  {
    const grp = new THREE.Group(), { u, v, len } = AIRPORT, ang = Math.atan2(v[0], v[1]);
    AIRPORT.rw.forEach(([x, z]) => {
      const rw = new THREE.Mesh(new THREE.PlaneGeometry(60, len), mats.runway); rw.rotation.x = -Math.PI / 2; rw.rotation.z = ang; rw.position.set(x, h(x, z) + 0.25, z); grp.add(rw);
      const tw = new THREE.Mesh(new THREE.PlaneGeometry(26, len - 200), mats.taxiway); tw.rotation.x = -Math.PI / 2; tw.rotation.z = ang; const ox = x - u[0] * 170, oz = z - u[1] * 170; tw.position.set(ox, h(ox, oz) + 0.22, oz); grp.add(tw);
    });
    const [tx, tz] = AIRPORT.term, ty = h(tx, tz);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 900), mats.apron); apron.rotation.x = -Math.PI / 2; apron.rotation.z = ang; apron.position.set(tx + u[0] * 200, ty + 0.2, tz + u[1] * 200); grp.add(apron);
    const termG = new THREE.CylinderGeometry(60, 60, 620, 36, 1, true, -Math.PI / 2, Math.PI); termG.rotateX(-Math.PI / 2); termG.scale(1, 0.38, 1);
    const term = new THREE.Mesh(termG, mats.stationRoof); term.position.set(tx + u[0] * 40, ty + 14, tz + u[1] * 40); term.rotation.y = ang; grp.add(term);
    const tb = new THREE.Mesh(new THREE.BoxGeometry(110, 14, 600), mats.glassHall); tb.position.set(tx + u[0] * 40, ty + 7, tz + u[1] * 40); tb.rotation.y = ang; grp.add(tb);
    const [cx, cz] = [tx + u[0] * 120 + v[0] * 380, tz + u[1] * 120 + v[1] * 380], tower = new THREE.Group();
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 5, 62, 12), mats.marble); sh.position.y = 31; tower.add(sh); const cab = new THREE.Mesh(new THREE.CylinderGeometry(10, 7, 8, 12), mats.towerGlass); cab.position.y = 66; tower.add(cab); const cap = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.5, 12), mats.marble); cap.position.y = 70.5; tower.add(cap);
    tower.position.set(cx, h(cx, cz), cz); grp.add(tower);
    grp.traverse((o) => { if (o.isMesh) { o.receiveShadow = Q.shadows; o.castShadow = Q.shadows && o.geometry.type !== 'PlaneGeometry'; } }); scene.add(grp);
    labels.push({ id: 'airport', name: 'International airport', or: 'ବିମାନବନ୍ଦର୍', p: [tx, ty + 80, tz], cam: [tx - 700, 300, tz + 500], text: 'The northeast is kept for the international airport, reached by its own rail line from Central station and a dedicated road from the outer ring. Here the runways run across the approach so flight paths miss the city.' });
  }

  /* ---- neighbourhood markets and small temples */
  {
    for (let k = 0; k < 12; k++) {
      const th = k * 30 + 7.5, [x, z] = polar(R.l1 + 48, th); if (city.blocked(x, z, 30)) continue;
      const grp = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(34, 7, 34), mats.civic); body.position.y = 3.5; grp.add(body);
      const rf = pidhaRoof(36, 36, 3, 1.3, mats); rf.position.y = 7; grp.add(rf); grp.position.set(x, h(x, z), z); grp.rotation.y = Math.PI - th * D2R; grp.traverse((o) => { if (o.isMesh) o.castShadow = Q.shadows; }); scene.add(grp);
      city.reserve(x, z, 26);
    }
    for (let k = 0; k < 12; k += 2) {
      const th = k * 30 + 15, [x, z] = polar(R.l2 + 70, th); if (city.blocked(x, z, 15)) continue;
      const t = rekhaTemple(3.2, 11, mats); const base = new THREE.Mesh(new THREE.BoxGeometry(11, 1.4, 11), mats.laterite); base.position.y = 0.7; t.position.y = 1.4; const g = new THREE.Group(); g.add(base, t); g.position.set(x, h(x, z), z); g.rotation.y = -th * D2R; g.traverse((o) => { if (o.isMesh) o.castShadow = Q.shadows; }); scene.add(g);
      if (t.userData.flag) city.flags.push(t.userData.flag); city.reserve(x, z, 14);
    }
  }
}

/* ================================================================ materials */
function makeMaterials(T, Q) {
  const fac = { res: facadeTextures('res', 11), off: facadeTextures('office', 12), civ: facadeTextures('civic', 13), brick: facadeTextures('brick', 14) };
  Object.values(fac).forEach((f) => { [f.color, f.emis].forEach((t) => t.repeat.set(1 / 16, 1 / 16)); });
  const nightMats = [], M = {};
  const std = (o, nightE) => { const m = new THREE.MeshStandardMaterial(o); if (nightE) { m.userData.nightE = nightE; nightMats.push(m); } return m; };
  const facade = (f, o, k = 1.5) => std(Object.assign({ map: f.color, emissiveMap: f.emis, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.85, metalness: 0 }, o), k);
  M.resFacade = facade(fac.res, {}, 0.8);
  M.officeFacade = facade(fac.off, { roughness: 0.2, metalness: 0.55, envMapIntensity: 1.2 }, 0.95);
  M.civic = facade(fac.civ, { roughness: 0.8 }, 1.2);
  M.brickFacade = facade(fac.brick, { roughness: 0.85 }, 1.2);
  const tg = fac.off.color.clone(), te = fac.off.emis.clone(); tg.repeat.set(2.25, 3.4); te.repeat.set(2.25, 3.4); tg.needsUpdate = te.needsUpdate = true;
  M.towerGlass = std({ map: tg, emissiveMap: te, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.12, metalness: 0.7, envMapIntensity: 1.4 }, 1.0);
  M.roof = std({ map: T.roof, vertexColors: true, roughness: 0.95 });
  M.roofTerracotta = std({ map: T.roof, color: 0xc46a45, roughness: 0.9 });
  M.solar = std({ map: T.solar, roughness: 0.25, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const warm = 0xff9d5c;
  M.temple = std({ map: T.stone, roughness: 0.88, emissive: warm, emissiveIntensity: 0 }, 0.22);
  M.sandstone = std({ map: T.stone, roughness: 0.85, emissive: warm, emissiveIntensity: 0 }, 0.14);
  M.sandstoneDouble = std({ map: T.stone, roughness: 0.85, side: THREE.DoubleSide, emissive: warm, emissiveIntensity: 0 }, 0.12);
  M.stone = std({ map: T.stone, roughness: 0.85, emissive: warm, emissiveIntensity: 0 }, 0.12);
  M.stoneDark = std({ color: 0x8a6a4c, roughness: 0.9 });
  M.laterite = std({ map: T.laterite, roughness: 0.92, emissive: warm, emissiveIntensity: 0 }, 0.08);
  M.marble = std({ color: 0xf1ede4, roughness: 0.35 });
  M.granite = std({ map: T.granite, roughness: 0.75 });
  M.gold = std({ color: 0xe2a83c, metalness: 1, roughness: 0.28, emissive: 0xffb84a, emissiveIntensity: 0 }, 0.7);
  M.metal = std({ color: 0x8d949a, metalness: 0.8, roughness: 0.4 });
  M.flag = std({ color: 0xe9592c, roughness: 0.8, side: THREE.DoubleSide });
  M.doorGlow = std({ color: 0x3a2a1c, emissive: 0xffc27a, emissiveIntensity: 0 }, 1.4);
  M.stoneV = std({ map: T.stone, vertexColors: true, roughness: 0.9 });
  M.concreteV = std({ vertexColors: true, roughness: 0.85 });
  M.ghatStep = std({ map: T.stone, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  M.water = std({ color: 0x2b5a63, roughness: 0.05, metalness: 0.15, normalMap: T.water, normalScale: new THREE.Vector2(0.22, 0.22), envMapIntensity: 1.25 });
  T.water.repeat.set(1, 1);
  M.waterShallow = std({ color: 0x3f8597, roughness: 0.08, metalness: 0.1, normalMap: T.water, normalScale: new THREE.Vector2(0.25, 0.25), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const deckTex = (w, tracks) => canvasTex(256, 512, (g) => {
    g.fillStyle = '#8f8b84'; g.fillRect(0, 0, 256, 512); speckle(g, 256, 512, 9000, ['#7c7871', '#a19d95', '#6d6a64'], 2, rng(3));
    const px = 256 / w; tracks.forEach((c) => { g.fillStyle = '#5b4d40'; for (let y = 0; y < 512; y += 16) g.fillRect((c - 1.3) * px, y, 2.6 * px, 6); g.fillStyle = '#d6d8da'; [-0.72, 0.72].forEach((o) => g.fillRect((c + o) * px - 1.5, 0, 3, 512)); });
    g.fillStyle = '#bdb8ae'; g.fillRect(0, 0, 0.6 * px, 512); g.fillRect(256 - 0.6 * px, 0, 0.6 * px, 512);
  });
  M.railDeck = std({ map: deckTex(13, [3.4, 9.6]), roughness: 0.95 });
  M.railDeck1 = std({ map: deckTex(7.5, [3.75]), roughness: 0.95 });
  M.stationRoof = std({ color: 0xf3f0e8, roughness: 0.45, side: THREE.DoubleSide, emissive: 0xfff0d6, emissiveIntensity: 0 }, 0.16);
  M.mural = std({ map: T.mural, roughness: 0.9, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: T.mural, emissiveIntensity: 0 }, 0.25);
  M.glassHall = std({ color: 0x86aeba, metalness: 0.6, roughness: 0.15, emissive: 0xffdca8, emissiveIntensity: 0 }, 0.55);
  M.diamond = new THREE.MeshPhysicalMaterial({ color: 0xc9eeff, metalness: 0.05, roughness: 0.04, transparent: true, opacity: 0.6, envMapIntensity: 2.2, emissive: 0x6fd3ff, emissiveIntensity: 0, clearcoat: 1 });
  M.diamond.userData.nightE = 1.1; nightMats.push(M.diamond);
  M.diamondEdge = new THREE.LineBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.9 });
  const ib = T.ikat.clone(); ib.repeat.set(24, 1); ib.needsUpdate = true;
  M.ikatBand = std({ map: ib, roughness: 0.7, emissive: 0xffffff, emissiveMap: ib, emissiveIntensity: 0 }, 0.35);
  M.ikatPanel = std({ map: T.ikat, roughness: 0.7, emissive: 0xffffff, emissiveMap: T.ikat, emissiveIntensity: 0, side: THREE.DoubleSide }, 0.5);
  M.clockFace = std({ map: canvasTex(128, 128, (g) => { g.fillStyle = '#f7f1e1'; g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill(); g.strokeStyle = '#2a2a2a'; g.lineWidth = 4; g.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.fillStyle = '#2a2a2a'; g.fillRect(64 + Math.cos(a) * 50 - 3, 64 + Math.sin(a) * 50 - 3, 6, 6); } g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 26); g.moveTo(64, 64); g.lineTo(92, 74); g.stroke(); }, { clamp: true }), emissive: 0xfff0c8, emissiveIntensity: 0 }, 0.8);
  M.helipad = std({ map: canvasTex(128, 128, (g) => { g.fillStyle = '#3f4448'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#f2f2f2'; g.lineWidth = 6; g.beginPath(); g.arc(64, 64, 54, 0, TAU); g.stroke(); g.fillStyle = '#f2f2f2'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 68); }, { clamp: true }), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  M.pitch = std({ map: T.grassField, roughness: 0.9 });
  M.seats = std({ map: T.seats, roughness: 0.8 });
  T.seats.repeat.set(10, 1);
  M.stadiumShell = std({ color: 0xece6db, roughness: 0.6, side: THREE.DoubleSide, emissive: 0xfff2dc, emissiveIntensity: 0 }, 0.2);
  M.canopy = std({ color: 0xf7f7f3, roughness: 0.5, side: THREE.DoubleSide });
  M.floodlight = new THREE.MeshBasicMaterial({ color: 0xfffbea });
  M.runway = std({ map: canvasTex(128, 2048, (g) => {
    g.fillStyle = '#34373b'; g.fillRect(0, 0, 128, 2048); speckle(g, 128, 2048, 20000, ['#2d3034', '#3e4145', '#45484c'], 2, rng(9));
    g.fillStyle = '#eeeeea'; g.fillRect(3, 0, 2, 2048); g.fillRect(123, 0, 2, 2048);
    for (let y = 140; y < 1908; y += 40) g.fillRect(62, y, 4, 22);
    for (const e of [0, 1]) { for (let i = 0; i < 12; i++) { const x = 8 + i * 10 + (i > 5 ? 4 : 0); g.fillRect(x, e ? 2030 - 40 : 18, 5, 40); } for (let k = 0; k < 3; k++) { g.fillRect(24, e ? 1880 - k * 50 : 150 + k * 50, 14, 22); g.fillRect(90, e ? 1880 - k * 50 : 150 + k * 50, 14, 22); } }
    g.save(); g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText('31', 64, 120); g.translate(64, 1928); g.rotate(Math.PI); g.fillText('13', 0, 0); g.restore();
  }), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.taxiway = std({ map: canvasTex(64, 512, (g) => { g.fillStyle = '#3a3d41'; g.fillRect(0, 0, 64, 512); speckle(g, 64, 512, 3000, ['#33363a', '#44474b'], 2, rng(4)); g.fillStyle = '#e2b33c'; g.fillRect(30, 0, 4, 512); }), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  M.apron = std({ map: canvasTex(256, 512, (g) => { g.fillStyle = '#9d9e9c'; g.fillRect(0, 0, 256, 512); speckle(g, 256, 512, 8000, ['#909190', '#a8a9a7'], 2, rng(5)); g.strokeStyle = '#e2b33c'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(40, 40 + i * 80); g.lineTo(220, 40 + i * 80); g.stroke(); } }), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  // terrain: land-cover map times a fine detail texture
  M.terrain = std({ map: null, roughness: 0.96 });
  M.terrain.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: T.groundDetail };
    sh.fragmentShader = 'uniform sampler2D detailMap;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float dtl = texture2D(detailMap, vMapUv * 1500.0).r * 0.7 + texture2D(detailMap, vMapUv * 240.0).r * 0.3; diffuseColor.rgb *= 0.55 + dtl * 0.9;');
  };
  M.tree = std({ vertexColors: false, roughness: 0.9, flatShading: true });
  M.trunk = std({ color: 0x5a4632, roughness: 0.95 });
  M.palm = std({ color: 0x4f7a34, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
  M.lampPole = std({ color: 0x5c6166, metalness: 0.6, roughness: 0.45 });
  M.lampHead = std({ color: 0xdedbd2, emissive: 0xffd9a0, emissiveIntensity: 0.0 }, 2.5);
  M.house = std({ vertexColors: true, roughness: 0.95 });
  M.tile = std({ vertexColors: true, roughness: 0.9 });
  M.vehicle = std({ vertexColors: true, roughness: 0.35, metalness: 0.4, envMapIntensity: 1.0 });
  M.train = std({ vertexColors: true, roughness: 0.3, metalness: 0.3, envMapIntensity: 1.1, emissive: 0xfff0d0, emissiveIntensity: 0 }, 0.08);
  M.plane = std({ vertexColors: true, roughness: 0.35, metalness: 0.3 });
  M.nightMats = nightMats; M.fac = fac;
  return M;
}

/* ================================================================ vehicles geometry */
function colorize(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; }
function profileExtrude(pts, width, bevel) {
  const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -(width - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); // length along +z (front at +z)
  return g;
}
function wheelGeos(len, wid, r, wheelbase, y = r, seg = 6) {
  const out = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = new THREE.CylinderGeometry(r, r, 0.26, seg); w.rotateZ(Math.PI / 2); w.translate(sx * (wid / 2 - 0.12), y, sz * wheelbase / 2); out.push(colorize(w, [0.06, 0.06, 0.07])); } return out;
}
function trafficCarGeometry(kind) {
  const W = [1, 1, 1], DK = [0.07, 0.09, 0.11];
  if (kind === 'bus') {
    const b = new THREE.BoxGeometry(2.5, 2.9, 11.8); b.translate(0, 1.85, 0); colorize(b, W);
    const win = new THREE.BoxGeometry(2.54, 1.0, 10.6); win.translate(0, 2.35, 0.3); colorize(win, DK);
    return mergeGeometries([b, win, ...wheelGeos(11.8, 2.5, 0.5, 7)]);
  }
  const body = profileExtrude([[-2.2, 0.32], [2.25, 0.32], [2.25, 0.62], [2.05, 0.82], [1.0, 0.9], [-1.9, 0.95], [-2.2, 0.8]], 1.78, 0); colorize(body, W);
  const cab = profileExtrude([[-1.35, 0.9], [0.75, 0.9], [0.1, 1.42], [-1.0, 1.44], [-1.45, 1.0]], 1.56, 0); colorize(cab, DK);
  return mergeGeometries([body, cab, ...wheelGeos(4.4, 1.78, 0.33, 2.65)].map((g) => g.index ? g.toNonIndexed() : g));
}
function trainCarGeometry(nose) {
  const W = [0.96, 0.97, 0.98], B = [0.12, 0.3, 0.72], DK = [0.06, 0.08, 0.1];
  const parts = [];
  const body = new THREE.BoxGeometry(3.3, 3.6, nose ? 18 : 24.4, 1, 1, 1); body.translate(0, 2.2, nose ? -3.2 : 0); parts.push(colorize(body, W));
  const stripe = new THREE.BoxGeometry(3.34, 0.35, nose ? 18 : 24.4); stripe.translate(0, 1.2, nose ? -3.2 : 0); parts.push(colorize(stripe, B));
  const win = new THREE.BoxGeometry(3.36, 0.8, nose ? 16 : 23.4); win.translate(0, 2.7, nose ? -3.2 : 0); parts.push(colorize(win, DK));
  if (nose) { const n = new THREE.SphereGeometry(1, 16, 10, 0, TAU, 0, Math.PI / 2); n.rotateX(Math.PI / 2); n.scale(1.65, 1.8, 6.5); n.translate(0, 2.2, 5.8); parts.push(colorize(n, W)); const ws = new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2); ws.rotateX(Math.PI / 2); ws.scale(1.2, 0.7, 2.4); ws.translate(0, 3.2, 6.4); parts.push(colorize(ws, DK)); }
  return mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g));
}
function tramGeometry() {
  const parts = []; for (let i = 0; i < 3; i++) { const b = new THREE.BoxGeometry(2.65, 3.2, 10.2); b.translate(0, 1.9, (i - 1) * 10.6); parts.push(colorize(b, [0.97, 0.97, 0.95])); const w = new THREE.BoxGeometry(2.7, 1.1, 9.6); w.translate(0, 2.35, (i - 1) * 10.6); parts.push(colorize(w, [0.05, 0.25, 0.28])); const s = new THREE.BoxGeometry(2.7, 0.35, 10.2); s.translate(0, 0.9, (i - 1) * 10.6); parts.push(colorize(s, [0.62, 0.12, 0.16])); }
  return mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g));
}
function planeGeometry() {
  const W = [0.96, 0.97, 0.99], A = [0.65, 0.12, 0.17], G = [0.55, 0.58, 0.62], parts = [];
  const f = new THREE.CylinderGeometry(2.2, 2.2, 40, 16, 1); f.rotateX(Math.PI / 2); parts.push(colorize(f, W));
  const nose = new THREE.SphereGeometry(2.2, 16, 8, 0, TAU, 0, Math.PI / 2); nose.rotateX(Math.PI / 2); nose.scale(1, 1, 2.2); nose.translate(0, 0, 20); parts.push(colorize(nose, W));
  const tail = new THREE.ConeGeometry(2.2, 9, 16); tail.rotateX(-Math.PI / 2); tail.translate(0, 0.6, -24.5); parts.push(colorize(tail, W));
  const wing = new THREE.BoxGeometry(40, 0.5, 6); { const p = wing.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, p.getZ(i) - Math.abs(x) * 0.42 + (Math.abs(x) > 2 ? 0 : 0)); if (Math.abs(x) > 18) p.setZ(i, p.getZ(i) * 0.5); } } wing.translate(0, -0.9, 2); parts.push(colorize(wing, G));
  const hs = new THREE.BoxGeometry(14, 0.35, 3.4); { const p = hs.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - Math.abs(p.getX(i)) * 0.4); } hs.translate(0, 0.8, -25); parts.push(colorize(hs, W));
  const fin = new THREE.BoxGeometry(0.4, 7, 5); { const p = fin.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - Math.max(0, p.getY(i)) * 0.55); } fin.translate(0, 4.5, -25); parts.push(colorize(fin, A));
  for (const s of [-1, 1]) { const e = new THREE.CylinderGeometry(1.15, 1.0, 4.4, 12); e.rotateX(Math.PI / 2); e.translate(s * 8, -2.2, 6.5); parts.push(colorize(e, G)); }
  const stripe = new THREE.CylinderGeometry(2.23, 2.23, 34, 16, 1, true, Math.PI * 0.35, Math.PI * 0.3); stripe.rotateX(Math.PI / 2); stripe.translate(0, 0, 0); parts.push(colorize(stripe, A));
  return mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g));
}

/* lane centre offsets from a road spec (+ = left of travel direction) */
function laneOffsets(specKey) { const spec = ROAD_SPECS[specKey], W = specWidth(spec); let x = 0; const out = []; spec.forEach(([w, k]) => { if (k === 'lane' || k === 'laneL') out.push(W / 2 - (x + w / 2)); x += w; }); return out; }

/* ================================================================ neighbourhoods, trees, lamps, villages */
function buildNeighbourhoods(city, Q) {
  const { scene, ground, mats, rnd } = city, h = ground.h;
  const res = new Acc(), off = new Acc(), roof = new Acc(), solar = new Acc();
  const resTints = ['#f6f1e7', '#f1e4cb', '#ead6b8', '#e9c7a8', '#dcb894', '#f3e9d6', '#e6dacb', '#dcc6ab', '#d2dfd6', '#ead2c8', '#f0dcc0'].map(hex);
  const offTints = ['#ffffff', '#e8f3ff', '#ebfff6', '#fff4e4', '#f0f0ff'].map(hex);
  const roofTint = [[0.78, 0.77, 0.74], [0.7, 0.69, 0.66], [0.85, 0.83, 0.8]];
  const bands = [[R.inner + 26, R.l1 - 18], [R.l1 + 18, R.l2 - 18], [R.l2 + 18, R.l3 - 18], [R.l3 + 18, R.outer - 27]];
  const baseFloors = [12, 9, 7, 9];
  city.buildings = [];
  const addBuilding = (x, z, ry, w, d, floors, isOff, yOff = 0) => {
    const y = h(x, z) - 0.2 + yOff, fh = isOff ? 3.9 : 3.2, H = floors * fh + 0.6;
    const acc = isOff ? off : res, tint = isOff ? offTints[(rnd() * offTints.length) | 0] : resTints[(rnd() * resTints.length) | 0];
    acc.box(x, y, z, w, d, H, ry, tint, { sx: 4, sy: fh, u0: Math.floor(rnd() * 16), v0: Math.floor(rnd() * 16), topAcc: roof, topCol: roofTint[(rnd() * 3) | 0], tx: 8 });
    // rooftop: lift room, water tank, sometimes solar panels
    const c = Math.cos(ry), s = Math.sin(ry);
    const lp = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const [ax, az] = lp(w * 0.18, -d * 0.2); roof.box(ax, y + H, az, Math.min(6, w * 0.4), Math.min(7, d * 0.3), 3.2, ry, roofTint[0], { sx: 4, sy: 4 });
    if (rnd() < 0.7) { const [bx, bz] = lp(-w * 0.25, d * 0.28); roof.box(bx, y + H, bz, 2.6, 2.6, 2.2, ry, [0.25, 0.27, 0.3], { sx: 4, sy: 4 }); }
    if (rnd() < 0.45) { const [sx2, sz2] = lp(-w * 0.1, -d * 0.05); solar.box(sx2, y + H + 0.5, sz2, w * 0.5, d * 0.35, 0.15, ry, [1, 1, 1], { walls: false, tx: 3 }); }
    city.buildings.push([x, z, Math.max(w, d) / 2, H + y]);
  };
  for (let k = 0; k < 12; k++) for (const side of [1, -1]) for (let b = 0; b < 4; b++) {
    const [ra, rb] = bands[b], depth = rb - ra, rows = depth > 84 ? 2 : 1, Lrow = (depth - (rows - 1) * 12) / rows;
    for (let row = 0; row < rows; row++) {
      const r0 = ra + row * (Lrow + 12), rm = r0 + Lrow / 2;
      const thA = k * 30 + side * ((BLVD_W / 2 + 14) / rm) / D2R, thB = k * 30 + side * (15 - (22 / rm) / D2R);
      const span = Math.abs(thB - thA) * D2R * rm; let pos = 4 + rnd() * 6;
      while (pos < span - 12) {
        const w = 14 + rnd() * 8, gap = 8 + rnd() * 9, cAng = thA + Math.sign(thB - thA) * ((pos + w / 2) / rm) / D2R;
        pos += w + gap; if (rnd() < 0.07) continue; // pocket park
        const L = Math.min(Lrow, 30 + rnd() * 34), rr = r0 + (Lrow - L) * rnd() + L / 2;
        const [x, z] = polar(rr, cAng), ca = Math.cos(cAng * D2R), sa = Math.sin(cAng * D2R);
        const corners = [[w / 2, L / 2], [-w / 2, L / 2], [w / 2, -L / 2], [-w / 2, -L / 2]].map(([a2, b2]) => [x + ca * a2 + sa * b2, z + sa * a2 - ca * b2]);
        if (city.blocked(x, z, 4, { noRoad: true }) || corners.some(([cx, cz]) => city.blocked(cx, cz, 2, { noRoad: true }))) continue;
        const dStation = Math.hypot(x - STATION[0], z - STATION[1]), nearBlvd = Math.abs(angDiff(cAng, k * 30)) * D2R * rr < 70;
        let floors = baseFloors[b] + ((rnd() * 8) | 0) - 3 + (nearBlvd ? 3 : 0);
        let isOff = (b === 0 && rnd() < 0.3) || (b === 3 && nearBlvd && rnd() < 0.35);
        if (dStation < 620) { floors += Math.round((1 - dStation / 620) * 22 * (0.6 + rnd() * 0.7)); isOff = isOff || rnd() < 0.55; }
        floors = clamp(floors, 4, 46);
        const ry = Math.PI - cAng * D2R;
        if (floors > 16) { addBuilding(x, z, ry, w + 4, L, 3, false); const fl2 = isOff ? Math.round(floors * 3.2 / 3.9) : floors; addBuilding(x, z, ry, Math.min(w, 22), Math.min(L * 0.7, 30), fl2, isOff, 10); }
        else { addBuilding(x, z, ry, w, L, floors, isOff); if (!isOff && floors > 7 && rnd() < 0.3) addBuilding(x, z, ry, w * 0.7, L * 0.6, 2, false, floors * 3.2 + 0.6); }
      }
    }
  }
  const add = (acc, m) => { if (!acc.count) return null; const mesh = new THREE.Mesh(acc.geometry(), m); mesh.castShadow = Q.shadows; mesh.receiveShadow = Q.shadows; scene.add(mesh); return mesh; };
  add(res, mats.resFacade); add(off, mats.officeFacade); add(roof, mats.roof); add(solar, mats.solar);
}

function buildVillages(city, Q) {
  const { scene, ground, rnd } = city, h = ground.h, walls = new Acc(), roofs = new Acc();
  const wallCols = ['#f2ede2', '#efe0c4', '#e8d3a8', '#d9e2e6', '#cfe0e8', '#eadbc8', '#f3e6d0'].map(hex), tileCols = ['#a4533a', '#b2603f', '#9a4a34', '#8f8f8a'].map(hex);
  city.villages = [];
  let tries = 0;
  while (city.villages.length < (Q.low ? 14 : 26) && tries++ < 600) {
    const a = rnd() * 360, r = 1700 + rnd() * 4300, [vx, vz] = polar(r, a);
    if (Math.abs(vx) > 6000 || Math.abs(vz) > 6000 || city.blocked(vx, vz, 160, { country: true })) continue;
    if (city.villages.some((v) => Math.hypot(v[0] - vx, v[1] - vz) < 700)) continue;
    city.villages.push([vx, vz]);
    const n = 14 + (rnd() * 24 | 0), ry0 = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const rr = Math.sqrt(rnd()) * (60 + n * 2.5), aa = rnd() * TAU, x = vx + Math.cos(aa) * rr, z = vz + Math.sin(aa) * rr;
      if (city.blocked(x, z, 10, { country: true })) continue;
      const w = 6 + rnd() * 5, d = 8 + rnd() * 6, fl = rnd() < 0.25 ? 2 : 1, H = fl * 3.1, ry = ry0 + ((rnd() * 4) | 0) * Math.PI / 2 + (rnd() - 0.5) * 0.3, y = h(x, z) - 0.2;
      const flat = rnd() < 0.3;
      walls.box(x, y, z, w, d, H, ry, wallCols[(rnd() * wallCols.length) | 0], { top: flat, topCol: [0.75, 0.74, 0.7] });
      if (!flat) pitched(roofs, x, y + H, z, w + 0.8, d + 0.8, 1.9, ry, tileCols[(rnd() * tileCols.length) | 0]);
    }
  }
  const m1 = new THREE.Mesh(walls.geometry(), city.mats.house), m2 = new THREE.Mesh(roofs.geometry(), city.mats.tile);
  [m1, m2].forEach((m) => { m.castShadow = Q.shadows; m.receiveShadow = Q.shadows; scene.add(m); });
}
function pitched(acc, x, y, z, w, d, hh, ry, col) {
  const c = Math.cos(ry), s = Math.sin(ry), P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c], hw = w / 2, hd = d / 2;
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  acc.quad(P(-hw, 0, hd), P(hw, 0, hd), P(hw, hh, 0), P(-hw, hh, 0), uv, col);
  acc.quad(P(hw, 0, -hd), P(-hw, 0, -hd), P(-hw, hh, 0), P(hw, hh, 0), uv, col);
  acc.quad(P(hw, 0, hd), P(hw, 0, -hd), P(hw, hh, 0), P(hw, hh, 0), uv, col.map((v) => v * 0.85));
  acc.quad(P(-hw, 0, -hd), P(-hw, 0, hd), P(-hw, hh, 0), P(-hw, hh, 0), uv, col.map((v) => v * 0.85));
}

function canopyGeometry(kind) {
  const parts = [];
  if (kind === 'round') { [[0, 0, 0, 1, 1], [0.6, -0.2, 0.25, 0.68, 0], [-0.5, -0.12, -0.32, 0.72, 0]].forEach(([x, y, z, s, d]) => { const g = new THREE.IcosahedronGeometry(s, d); g.translate(x, y, z); parts.push(g); }); }
  else if (kind === 'tall') { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(0.55, 1.35, 0.55); parts.push(g); }
  else { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(1.25, 0.6, 1.25); parts.push(g); }
  const g = mergeGeometries(parts.map((p) => p.index ? p.toNonIndexed() : p)); { const p = g.attributes.position, r = rng(kind.length); for (let i = 0; i < p.count; i++) { const k = 1 + (r() - 0.5) * 0.18; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } } g.computeVertexNormals();
  return g;
}
function palmGeometry() {
  const parts = []; const t = new THREE.CylinderGeometry(0.16, 0.26, 9, 6); t.translate(0, 4.5, 0); parts.push(colorize(t, [0.42, 0.33, 0.24]));
  for (let i = 0; i < 9; i++) { const f = new THREE.ConeGeometry(0.5, 4.2, 3); f.rotateZ(Math.PI / 2 + 0.5); f.translate(2.0, 0, 0); f.rotateY(i / 9 * TAU); f.translate(0, 9, 0); parts.push(colorize(f, [0.36, 0.5, 0.22])); }
  return mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g));
}

function buildTrees(city, Q) {
  const { scene, ground, rnd } = city, h = ground.h, list = { round: [], tall: [], wide: [], palm: [] };
  const free = (x, z, m = 2) => !onRoad(x, z, m) && !inWater(x, z, -6) && !city.blocked(x, z, 1, { trees: true });
  const put = (kind, x, z, s) => list[kind].push([x, z, s]);
  const greens = ['#4d7a35', '#5b8a3a', '#3f6e30', '#6a9440', '#557f2e', '#7a9a45', '#45703a'].map((c) => new THREE.Color(c));
  // avenue trees along boulevards and rings
  for (let k = 0; k < 12; k++) for (const sd of [-1, 1]) for (let r = R.inner + 28; r < R.outer - 26; r += 13) {
    if (RINGS.some((g) => Math.abs(r - g.r) < g.w / 2 + 10)) continue;
    const off = sd * (BLVD_W / 2 + 7.5), [x, z] = polar(r, k * 30), n = [Math.cos(k * 30 * D2R), Math.sin(k * 30 * D2R)];
    const px = x + n[0] * off, pz = z + n[1] * off; if (!inWater(px, pz, -8) && !city.blocked(px, pz, 1, { trees: true })) put(k % 2 ? 'round' : 'tall', px, pz, 4.2 + rnd() * 1.5);
  }
  RINGS.forEach((g) => { const stepA = (g.id === 'outer' || g.id === 'inner' ? 15 : 22); for (const sd of g.id === 'outer' || g.id === 'inner' ? [-1, 1] : [1]) { const rr = g.r + sd * (g.w / 2 + 8.5), n = Math.floor(TAU * rr / stepA); for (let i = 0; i < n; i++) { const a = i / n * 360; if (Math.abs(angDiff(a, Math.round(a / 30) * 30)) * D2R * rr < BLVD_W / 2 + 10) continue; const [x, z] = polar(rr, a); if (free(x, z, 1)) put(g.id === 'inner' ? 'round' : (i % 3 ? 'round' : 'wide'), x, z, 4 + rnd() * 1.6); } } });
  // green strips between sectors
  for (let k = 0; k < 12; k++) for (let r = R.inner + 30; r < R.outer - 20; r += 9) for (const o of [-9, 0, 9]) { const a = k * 30 + 15 + (o / r) / D2R, [x, z] = polar(r + (rnd() - 0.5) * 5, a); if (free(x, z, 3)) put(rnd() < 0.2 ? 'wide' : 'round', x, z, 3.6 + rnd() * 2.6); }
  // public garden
  for (let i = 0; i < (Q.low ? 700 : 1300); i++) { const r = R.plaza + 12 + rnd() * (R.garden - R.plaza + 30), a = rnd() * 360, [x, z] = polar(r, a); if (Math.abs(r - 455) < 9) continue; if (free(x, z, 3)) put(rnd() < 0.15 ? 'tall' : rnd() < 0.3 ? 'wide' : 'round', x, z, 3.8 + rnd() * 2.8); }
  for (let k = 0; k < 4; k++) for (let r = R.plaza + 10; r < R.garden; r += 14) for (const sd of [-1, 1]) { const a = k * 90 + sd * (27 / r) / D2R, [x, z] = polar(r, a); put('tall', x, z, 4.6); }
  // riverfront promenade
  { const C = CORRIDOR(), F = frames(C, false); for (let i = 0; i < C.length; i += 1) for (const sd of [-1, 1]) { const o = sd * (RIVER_HALF + 22 + (i % 2) * 14), x = C[i][0] + F.N[i][0] * o, z = C[i][1] + F.N[i][1] * o; if (free(x, z, 3)) put(i % 5 === 0 ? 'palm' : 'round', x, z, 4 + rnd() * 1.5); } }
  // neighbourhood pocket trees between buildings
  for (let i = 0; i < (Q.low ? 1200 : 2600); i++) { const r = R.inner + 30 + rnd() * (R.outer - R.inner - 50), a = rnd() * 360, [x, z] = polar(r, a); if (!free(x, z, 4)) continue; if (city.buildings.some((b) => Math.abs(b[0] - x) < b[2] + 3 && Math.abs(b[1] - z) < b[2] + 3)) continue; put('round', x, z, 3 + rnd() * 2); }
  // countryside: groves around villages, field trees and palmyra palms along the bunds
  city.villages.forEach(([vx, vz]) => { for (let i = 0; i < (Q.low ? 60 : 130); i++) { const a = rnd() * TAU, rr = 90 + rnd() * 260, x = vx + Math.cos(a) * rr, z = vz + Math.sin(a) * rr; if (free(x, z, 3)) put(rnd() < 0.25 ? 'palm' : rnd() < 0.3 ? 'wide' : 'round', x, z, 4 + rnd() * 3.5); } });
  for (let i = 0; i < (Q.low ? 1800 : 4200); i++) { const x = (rnd() - 0.5) * 12400, z = (rnd() - 0.5) * 12400, r = Math.hypot(x, z); if (r < R.outer + 140) continue; if (!free(x, z, 4)) continue; const k = rnd(); put(k < 0.35 ? 'palm' : k < 0.55 ? 'wide' : 'round', x, z, 3.5 + rnd() * 3.5); }
  // instanced meshes
  const geos = { round: canopyGeometry('round'), tall: canopyGeometry('tall'), wide: canopyGeometry('wide') };
  const trunkG = new THREE.CylinderGeometry(0.16, 0.24, 1, 5); trunkG.translate(0, 0.5, 0);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  let totalTrunks = 0; ['round', 'tall', 'wide'].forEach((k) => totalTrunks += list[k].length);
  const trunks = new THREE.InstancedMesh(trunkG, city.mats.trunk, totalTrunks); let ti = 0;
  ['round', 'tall', 'wide'].forEach((k) => {
    const L0 = list[k]; if (!L0.length) return;
    const near = L0.filter((t) => Math.hypot(t[0], t[1]) < R.outer + 400), far = L0.filter((t) => Math.hypot(t[0], t[1]) >= R.outer + 400);
    [[near, Q.shadows], [far, false]].forEach(([L, cast]) => { if (!L.length) return; const im = new THREE.InstancedMesh(geos[k], city.mats.tree, L.length);
    L.forEach(([x, z, s], i) => {
      const y = h(x, z), th = k === 'tall' ? s * 1.3 : s * 0.75; q.setFromAxisAngle(up, rnd() * TAU);
      M.compose(v.set(x, y + th + s * (k === 'tall' ? 1.1 : 0.55), z), q, sc.set(s, s, s)); im.setMatrixAt(i, M);
      im.setColorAt(i, greens[(rnd() * greens.length) | 0].clone().multiplyScalar(0.85 + rnd() * 0.3));
      M.compose(v.set(x, y - 0.2, z), q, sc.set(s * 0.6, th + s * 0.6, s * 0.6)); trunks.setMatrixAt(ti++, M);
    });
    im.castShadow = cast; im.receiveShadow = false; scene.add(im); });
  });
  trunks.castShadow = false; scene.add(trunks);
  if (list.palm.length) { const pm = new THREE.InstancedMesh(palmGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, flatShading: true }), list.palm.length); list.palm.forEach(([x, z, s], i) => { q.setFromAxisAngle(up, rnd() * TAU); const k = 0.8 + rnd() * 0.5; M.compose(v.set(x, h(x, z) - 0.2, z), q, sc.set(k, k, k)); pm.setMatrixAt(i, M); }); pm.castShadow = Q.shadows; scene.add(pm); }
  city.treeCount = totalTrunks + list.palm.length;
}

function buildLamps(city, Q) {
  const { scene, ground } = city, h = ground.h, pts = [];
  const along = (pts2, closed, off, every) => { const F = frames(pts2, closed); let nx = 0; for (let i = 0; i < pts2.length; i++) { if (F.S[i] < nx) continue; nx = F.S[i] + every; for (const sd of [-1, 1]) { const x = pts2[i][0] + F.N[i][0] * sd * off, z = pts2[i][1] + F.N[i][1] * sd * off; if (!inWater(x, z, -12) && city.nearTrack(x, z) > 14.5) pts.push([x, z, Math.atan2(-F.N[i][0] * sd, -F.N[i][1] * sd)]); } } };
  RINGS.forEach((g) => along(ringPts(g.r, 6), true, g.w / 2 + 1.2, g.id === 'outer' || g.id === 'inner' ? 34 : 46));
  for (let k = 0; k < 12; k++) for (let i = 0; i < 4; i++) { const a = RINGS[i], b = RINGS[i + 1]; along(resample([polar(a.r + a.w / 2 + 8, k * 30), polar(b.r - b.w / 2 - 8, k * 30)], 6, false), false, BLVD_W / 2 + 1.2, 34); }
  HIGHWAYS.forEach((hw) => along(hw.road, false, HWY_W / 2 + 1.2, 52));
  const poleG = mergeGeometries([new THREE.CylinderGeometry(0.11, 0.16, 10, 6).translate(0, 5, 0), new THREE.BoxGeometry(0.12, 0.12, 2.2).translate(0, 9.9, 1.0)]);
  const headG = new THREE.BoxGeometry(0.45, 0.18, 0.9); headG.translate(0, 9.8, 2.0);
  const poles = new THREE.InstancedMesh(poleG, city.mats.lampPole, pts.length), heads = new THREE.InstancedMesh(headG, city.mats.lampHead, pts.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  const glow = new Float32Array(pts.length * 3);
  pts.forEach(([x, z, a], i) => { const y = h(x, z); q.setFromAxisAngle(up, a); M.compose(v.set(x, y, z), q, one); poles.setMatrixAt(i, M); heads.setMatrixAt(i, M); glow[i * 3] = x + Math.sin(a) * 2; glow[i * 3 + 1] = y + 9.6; glow[i * 3 + 2] = z + Math.cos(a) * 2; });
  scene.add(poles, heads);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(glow, 3));
  const gm = new THREE.PointsMaterial({ map: city.T.glow, color: 0xffcf8a, size: 9, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const glowPts = new THREE.Points(gg, gm); glowPts.frustumCulled = false; scene.add(glowPts); city.lampGlow = gm;
  city.lampCount = pts.length;
  // stadium floodlights and the Hira crown share the glow sprites
  const extra = new Float32Array((city.stadiumLights || []).length * 3); (city.stadiumLights || []).forEach((p, i) => { extra[i * 3] = p.x; extra[i * 3 + 1] = p.y; extra[i * 3 + 2] = p.z; });
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(extra, 3));
  const em = gm.clone(); em.size = 60; em.color = new THREE.Color(0xf4f8ff); const ep = new THREE.Points(eg, em); ep.frustumCulled = false; scene.add(ep); city.floodGlow = em;
}

/* ================================================================ sky and light */
const SKY_VS = 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }';
const SKY_FS = `uniform vec3 sunDir; uniform vec3 moonDir; uniform vec3 topC; uniform vec3 horC; uniform vec3 sunC; uniform float night; uniform float time; uniform float cloudAmt;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*noise(p); p *= 2.03; a *= 0.5; } return v; }
void main(){
  vec3 d = normalize(vDir); float y = d.y;
  vec3 col = mix(horC, topC, pow(clamp(y,0.0,1.0), 0.5));
  col = mix(col, horC*0.55, smoothstep(0.0,-0.25,y));
  float sd = max(dot(d, sunDir), 0.0);
  col += sunC * (pow(sd, 1200.0) * 30.0 + pow(sd, 18.0) * 0.45 + pow(sd, 4.0) * 0.12);
  float md = max(dot(d, moonDir), 0.0); col += vec3(0.75,0.8,0.95) * (smoothstep(0.99965,0.9998,md) * 1.6 + pow(md, 60.0) * 0.08) * night;
  if (y > 0.0) {
    vec3 sp = floor(d * 380.0); float st = fract(sin(dot(sp, vec3(12.9898,78.233,37.719))) * 43758.5453);
    col += vec3(0.9,0.95,1.0) * step(0.9972, st) * night * smoothstep(0.02,0.35,y) * (0.55 + 0.45*sin(time*2.0 + st*60.0));
    vec2 uv = d.xz / (y + 0.16) * 1.15 + vec2(time * 0.006, time * 0.002);
    float c = fbm(uv * 1.6); c = smoothstep(0.62 - cloudAmt*0.2, 0.92, c) * smoothstep(0.0, 0.2, y);
    vec3 lit = mix(vec3(1.0), sunC * 1.2 + horC * 0.3, 0.35) * (1.0 - night * 0.85) + vec3(0.05,0.06,0.09) * night;
    col = mix(col, lit, c * 0.75);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// light keyframes by sun elevation (degrees)
const LIGHT_KEYS = [
  { e: -30, top: [0.004, 0.008, 0.022], hor: [0.025, 0.04, 0.08], sun: [0.3, 0.4, 0.7], si: 0.0, hemiS: [0.12, 0.16, 0.28], hemiG: [0.03, 0.03, 0.04], hi: 0.35, exp: 1.0 },
  { e: -10, top: [0.02, 0.035, 0.1], hor: [0.14, 0.16, 0.28], sun: [0.45, 0.4, 0.6], si: 0.0, hemiS: [0.22, 0.26, 0.42], hemiG: [0.05, 0.05, 0.06], hi: 0.45, exp: 1.0 },
  { e: -3, top: [0.08, 0.12, 0.3], hor: [0.85, 0.45, 0.32], sun: [1.0, 0.42, 0.22], si: 0.25, hemiS: [0.45, 0.4, 0.55], hemiG: [0.2, 0.14, 0.1], hi: 0.6, exp: 0.95 },
  { e: 4, top: [0.15, 0.27, 0.58], hor: [1.0, 0.66, 0.42], sun: [1.0, 0.62, 0.34], si: 1.8, hemiS: [0.6, 0.62, 0.78], hemiG: [0.35, 0.28, 0.2], hi: 0.8, exp: 0.9 },
  { e: 15, top: [0.16, 0.36, 0.76], hor: [0.75, 0.8, 0.88], sun: [1.0, 0.86, 0.7], si: 2.8, hemiS: [0.62, 0.72, 0.92], hemiG: [0.42, 0.38, 0.3], hi: 0.95, exp: 0.85 },
  { e: 60, top: [0.12, 0.34, 0.78], hor: [0.64, 0.77, 0.93], sun: [1.0, 0.96, 0.9], si: 3.3, hemiS: [0.62, 0.74, 0.96], hemiG: [0.45, 0.42, 0.33], hi: 1.0, exp: 0.82 }
];
function lightAt(e) {
  const K = LIGHT_KEYS; let i = 0; while (i < K.length - 2 && e > K[i + 1].e) i++;
  const a = K[i], b = K[i + 1], t = clamp((e - a.e) / (b.e - a.e), 0, 1), L = (x, y) => x.map((v, j) => lerp(v, y[j], t));
  return { top: L(a.top, b.top), hor: L(a.hor, b.hor), sun: L(a.sun, b.sun), si: lerp(a.si, b.si, t), hemiS: L(a.hemiS, b.hemiS), hemiG: L(a.hemiG, b.hemiG), hi: lerp(a.hi, b.hi, t), exp: lerp(a.exp, b.exp, t) };
}
function sunAt(hour) {
  const rise = 6.3, set = 17.4, day = set - rise;
  let e, az;
  if (hour >= rise && hour <= set) { const f = (hour - rise) / day; e = 52 * Math.sin(Math.PI * f); az = 115 + 130 * f; }
  else { const f = ((hour - set + 24) % 24) / (24 - day); e = -42 * Math.sin(Math.PI * f); az = 245 + 230 * f; }
  const ce = Math.cos(e * D2R); return { e, az, dir: new THREE.Vector3(ce * Math.sin(az * D2R), Math.sin(e * D2R), -ce * Math.cos(az * D2R)).normalize() };
}

/* ================================================================ create the city */
function createCity(canvas, opts = {}) {
  const Q = Object.assign({ shadows: true, bloom: true, low: false, traffic: true, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) }, opts.quality || {});
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !Q.low, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(Q.pixelRatio); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = Q.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 1.5, 16000);
  const ground = makeGround(), rnd = rng(opts.seed || 2027);
  const T = stdTex(), gt = groundTextures(ground, 5); T.groundDetail = gt.detail;
  const mats = makeMaterials(T, Q); mats.terrain.map = gt.land; mats.terrain.needsUpdate = true;
  const city = { renderer, scene, camera, ground, T, mats, rnd, Q, reserved: [], hour: opts.hour == null ? 16.5 : opts.hour, time: 0, movers: [], labels: [], raceTrack: opts.raceTrack || null };
  const RT = city.raceTrack ? city.raceTrack.pts.filter((p, i) => i % 3 === 0).concat([city.raceTrack.pts[0]]) : null;
  city.nearTrack = (x, z) => RT ? distToPolyline(x, z, RT) : 1e9;
  city.reserve = (x, z, r) => city.reserved.push([x, z, r]);
  city.blocked = (x, z, rad, o = {}) => {
    const r = Math.hypot(x, z);
    if (RT && distToPolyline(x, z, RT) < 15 + rad) return true;
    if (!o.trees && !o.noRoad && onRoad(x, z, Math.max(3, rad * 0.75))) return true;
    if (o.trees && onRoad(x, z, 1.5)) return true;
    if (distToPolyline(x, z, BULLET()) < 12 + rad) return true;
    if (distToPolyline(x, z, AIRRAIL()) < 8 + rad) return true;
    if (z > 700 && z < 1700 && x > -2100 && x < 2700 && riverDist(x, z) < (o.trees ? RIVER_HALF + 8 : 145) + (o.trees ? 0 : rad)) return true;
    if (inLake(x, z, o.trees ? 6 : 45 + rad)) return true;
    if (!o.trees && Math.hypot(x - STATION[0], z - STATION[1]) < 185 + rad) return true;
    if (Math.hypot(x - HIRA_TOWER[0], z - HIRA_TOWER[1]) < 52 + rad) return true;
    if (!o.campus && !o.trees && r > CAMPUS.r0 - 12 && r < CAMPUS.r1 + 12) { const a = bearingOf(x, z); if (a > CAMPUS.a0 && a < CAMPUS.a1) return true; }
    if (Math.hypot((x - STADIUM.c[0]) / (STADIUM.rx + 25 + rad), (z - STADIUM.c[1]) / (STADIUM.rz + 25 + rad)) < 1) return true;
    { const dx = x - AIRPORT.c[0], dz = z - AIRPORT.c[1], a = dx * AIRPORT.u[0] + dz * AIRPORT.u[1], b = dx * AIRPORT.v[0] + dz * AIRPORT.v[1]; if (Math.abs(a) < 900 + rad && Math.abs(b) < 1700 + rad) return true; }
    if (o.country && r < R.outer + 260) return true;
    if (o.trees && r < R.podium + 4) return true;
    if (o.trees && r < R.plaza && r > R.podium) { const a = bearingOf(x, z) - 15; if (Math.abs(angDiff(a, Math.round(a / 30) * 30)) * D2R * r < 62) return true; }
    for (const [cx, cz, cr] of city.reserved) if (Math.hypot(x - cx, z - cz) < cr + rad) return true;
    return false;
  };

  // lights and sky
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1), sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = Q.shadows; sun.shadow.mapSize.set(Q.low ? 1024 : 4096, Q.low ? 1024 : 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  const S = sun.shadow.camera; S.left = -650; S.right = 650; S.top = 650; S.bottom = -650; S.near = 10; S.far = 6000;
  scene.add(hemi, sun, sun.target);
  const skyU = { sunDir: { value: new THREE.Vector3() }, moonDir: { value: new THREE.Vector3() }, topC: { value: new THREE.Color() }, horC: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, night: { value: 0 }, time: { value: 0 }, cloudAmt: { value: 0.45 } };
  const skyMat = new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), skyMat); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
  const envScene = new THREE.Scene(); const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat); envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, envHour = -99;
  scene.fog = new THREE.Fog(0x9ab, 2500, 12500);
  city.sun = sun; city.hemi = hemi; city.sky = sky; city.skyU = skyU;

  buildStatic(city, Q);
  buildNeighbourhoods(city, Q);
  buildVillages(city, Q);
  buildTrees(city, Q);
  buildLamps(city, Q);
  buildMovers(city, Q, opts);

  city.setHour = (hr) => { city.hour = ((hr % 24) + 24) % 24; applyLight(true); };
  function applyLight(force) {
    const s = sunAt(city.hour), L = lightAt(s.e), night = smooth(2, -9, s.e);
    city.night = night; city.sunInfo = s;
    const moon = sunAt((city.hour + 12.4) % 24).dir; moon.y = Math.max(moon.y, 0.25); moon.normalize();
    skyU.sunDir.value.copy(s.dir); skyU.moonDir.value.copy(moon);
    skyU.topC.value.setRGB(...L.top); skyU.horC.value.setRGB(...L.hor); skyU.sunC.value.setRGB(...L.sun); skyU.night.value = night;
    const lightDir = s.e > -4 ? s.dir : moon;
    sun.color.setRGB(...(s.e > -4 ? L.sun : [0.55, 0.65, 0.95])); sun.intensity = s.e > -4 ? L.si : 0.35 * night;
    hemi.color.setRGB(...L.hemiS); hemi.groundColor.setRGB(...L.hemiG); hemi.intensity = Math.max(L.hi, city.minHemi || 0);
    city.lightDir = lightDir.clone();
    renderer.toneMappingExposure = L.exp;
    scene.fog.color.setRGB(...L.hor).multiplyScalar(0.92);
    mats.nightMats.forEach((m) => { m.emissiveIntensity = (m.userData.nightE || 0) * night; });
    mats.lampHead.emissiveIntensity = 2.5 * smooth(5, -3, s.e);
    if (city.lampGlow) city.lampGlow.opacity = 0.9 * smooth(4, -4, s.e);
    if (city.floodGlow) city.floodGlow.opacity = 0.9 * night;
    if (city.carGlow) city.carGlow.opacity = smooth(5, -4, s.e);
    if (force || Math.abs(city.hour - envHour) > 0.35) {
      envHour = city.hour; skyU.cloudAmt.value = 0.45;
      const rt = pmrem.fromScene(envScene, 0, 1, 200); if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture;
    }
  }
  const tmpV = new THREE.Vector3();
  city.focus = new THREE.Vector3();
  city.update = (dt) => {
    city.time += dt; skyU.time.value = city.time;
    if (opts.cycle && opts.cycle()) city.setHourSoft(city.hour + dt * opts.cycle());
    applyLight(false);
    sky.position.copy(camera.position); scene.fog.near = 2600 + Math.max(0, camera.position.y) * 2.2; scene.fog.far = 12500 + Math.max(0, camera.position.y) * 4;
    // shadow box follows what the camera looks at, snapped to texels to avoid shimmer
    const f = city.focus, span = clamp(camera.position.distanceTo(f) * 0.9, 220, 1300);
    S.left = -span; S.right = span; S.top = span; S.bottom = -span; S.updateProjectionMatrix();
    const step = span * 2 / sun.shadow.mapSize.x; tmpV.set(Math.round(f.x / step) * step, f.y, Math.round(f.z / step) * step);
    sun.target.position.copy(tmpV); sun.position.copy(tmpV).addScaledVector(city.lightDir, 3000);
    T.water.offset.set(city.time * 0.004, city.time * 0.0025);
    city.movers.forEach((m) => m(dt));
    (city.flags || []).forEach((fl, i) => { const p = fl.geometry.attributes.position; if (!fl.userData.base) fl.userData.base = p.array.slice(); const b = fl.userData.base; for (let k = 0; k < p.count; k++) { const x = b[k * 3]; p.setZ(k, Math.sin(x * 0.9 - city.time * 5 + i) * 0.12 * (x - b[0]) ); } p.needsUpdate = true; });
  };
  city.setHourSoft = (hr) => { city.hour = ((hr % 24) + 24) % 24; };
  // optional bloom
  let composer = null, bloom = null;
  if (Q.bloom) { composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.88); composer.addPass(bloom); composer.addPass(new OutputPass()); }
  city.render = () => { if (composer) { bloom.strength = 0.14 + 0.5 * (city.night || 0); composer.render(); } else renderer.render(scene, camera); };
  city.resize = (w, hh) => { renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); if (composer) composer.setSize(w, hh); };
  city.destroy = () => { renderer.dispose(); pmrem.dispose(); if (envRT) envRT.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); renderer.forceContextLoss && renderer.forceContextLoss(); };
  applyLight(true);
  return city;
}

/* ================================================================ moving things */
function pathLookup(pts) { // pts resampled at a fixed step
  const F = frames(pts, false), n = pts.length;
  const at = (s, out) => { const L = F.len; s = clamp(s, 0, L - 0.001); let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (F.S[m] <= s) lo = m; else hi = m; } const seg = F.S[hi] - F.S[lo] || 1, t = (s - F.S[lo]) / seg, a = pts[lo], b = pts[hi]; out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = b[0] - a[0]; out[3] = b[1] - a[1]; const l = Math.hypot(out[2], out[3]) || 1; out[2] /= l; out[3] /= l; return out; };
  return { at, len: F.len };
}
function setYaw(arr, i, x, y, z, yaw, s = 1) { // column-major matrix: rotation about y, uniform scale
  const c = Math.cos(yaw) * s, n = Math.sin(yaw) * s, o = i * 16;
  arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -n; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = s; arr[o + 6] = 0; arr[o + 7] = 0;
  arr[o + 8] = n; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0; arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
}
function buildMovers(city, Q, opts) {
  const { scene, ground, mats, rnd } = city, h = ground.h, tmp = [0, 0, 0, 0];
  city.trackers = {};
  /* ---- road traffic */
  if (opts.traffic !== false) {
    const lanes = [];
    RINGS.forEach((g) => laneOffsets(g.spec).forEach((o) => lanes.push({ ring: true, r: g.r + o, dir: o > 0 ? 1 : -1, v: g.id === 'outer' ? 19 : g.id === 'inner' ? 15 : 11, gap: g.id === 'outer' ? 70 : g.id === 'inner' ? 56 : 105, bus: g.id !== 'inner' })));
    for (let k = 0; k < 12; k++) { const pts = resample([polar(R.inner + 16, k * 30), polar(R.outer - 17, k * 30)], 6, false), F = frames(pts, false); laneOffsets('blvd').forEach((o) => { const sh = pts.map((p, i) => [p[0] + F.N[i][0] * o, p[1] + F.N[i][1] * o]); lanes.push({ path: pathLookup(o > 0 ? sh : sh.slice().reverse()), v: 13, gap: 78 }); }); }
    HIGHWAYS.forEach((hw) => { const F = frames(hw.road, false); laneOffsets('hwy').forEach((o) => { const sh = hw.road.map((p, i) => [p[0] + F.N[i][0] * o, p[1] + F.N[i][1] * o]); lanes.push({ path: pathLookup(o > 0 ? sh : sh.slice().reverse()), v: 24, gap: hw.id === 'ne' ? 140 : 170, bus: true }); }); });
    const dens = Q.low ? 0.45 : 1, cars = [], buses = [];
    lanes.forEach((L) => { const len = L.ring ? TAU * L.r : L.path.len; let s = rnd() * L.gap; while (s < len) { const isBus = L.bus && rnd() < 0.06; (isBus ? buses : cars).push({ L, s, v: L.v * (0.85 + rnd() * 0.3), len }); s += L.gap * (0.6 + rnd() * 0.9) / dens; } });
    const palette = ['#f4f4f2', '#f4f4f2', '#1d1f22', '#c7ccd1', '#a7adb3', '#8a1f24', '#1f3f7a', '#d9b44a', '#3d5f45', '#f4f4f2', '#2b2f36', '#b5462f', '#6b7c8d'].map((c) => new THREE.Color(c));
    const carIM = new THREE.InstancedMesh(trafficCarGeometry('car'), mats.vehicle, cars.length), busIM = new THREE.InstancedMesh(trafficCarGeometry('bus'), mats.vehicle, Math.max(1, buses.length));
    cars.forEach((c, i) => carIM.setColorAt(i, palette[(rnd() * palette.length) | 0])); buses.forEach((c, i) => busIM.setColorAt(i, new THREE.Color(rnd() < 0.5 ? '#e07a2a' : '#2a8f7e')));
    carIM.frustumCulled = busIM.frustumCulled = false; scene.add(carIM, busIM); carIM.castShadow = busIM.castShadow = false;
    const all = cars.concat(buses), glowPos = new Float32Array(all.length * 2 * 3), glowCol = new Float32Array(all.length * 2 * 3);
    all.forEach((c, i) => { glowCol.set([1, 0.95, 0.85], i * 6); glowCol.set([1, 0.12, 0.08], i * 6 + 3); });
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(glowPos, 3)); gg.setAttribute('color', new THREE.BufferAttribute(glowCol, 3));
    const gm = new THREE.PointsMaterial({ map: city.T.glow, size: 3.2, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const gp = new THREE.Points(gg, gm); gp.frustumCulled = false; scene.add(gp); city.carGlow = gm;
    const place = (c, arr, i, gi) => {
      const L = c.L; let x, z, yaw;
      if (L.ring) { const th = c.s / L.r * L.dir; x = L.r * Math.sin(th); z = -L.r * Math.cos(th); yaw = Math.atan2(Math.cos(th), Math.sin(th)) + (L.dir < 0 ? Math.PI : 0); }
      else { L.path.at(c.s, tmp); x = tmp[0]; z = tmp[1]; yaw = Math.atan2(tmp[2], tmp[3]); }
      const y = h(x, z) + 0.17; setYaw(arr, i, x, y, z, yaw);
      const fx = Math.sin(yaw), fz = Math.cos(yaw), o = gi * 6, half = c.big ? 6 : 2.25;
      glowPos[o] = x + fx * half; glowPos[o + 1] = y + 0.7; glowPos[o + 2] = z + fz * half; glowPos[o + 3] = x - fx * half; glowPos[o + 4] = y + 0.8; glowPos[o + 5] = z - fz * half;
    };
    buses.forEach((b) => b.big = true);
    city.movers.push((dt) => {
      const ca = carIM.instanceMatrix.array, ba = busIM.instanceMatrix.array; let gi = 0;
      for (let i = 0; i < cars.length; i++) { const c = cars[i]; c.s += c.v * dt; if (c.s > c.len) c.s -= c.len; place(c, ca, i, gi++); }
      for (let i = 0; i < buses.length; i++) { const c = buses[i]; c.s += c.v * dt; if (c.s > c.len) c.s -= c.len; place(c, ba, i, gi++); }
      carIM.instanceMatrix.needsUpdate = true; busIM.instanceMatrix.needsUpdate = true; gg.attributes.position.needsUpdate = true;
    });
    city.trackers.car = () => { const c = cars[0], v = new THREE.Vector3(); if (c.L.ring) { const th = c.s / c.L.r * c.L.dir; v.set(c.L.r * Math.sin(th), 0, -c.L.r * Math.cos(th)); } else { c.L.path.at(c.s, tmp); v.set(tmp[0], 0, tmp[1]); } v.y = h(v.x, v.z); return v; };
    city.trafficCount = all.length;
    /* trams on the inner ring */
    const tramIM = new THREE.InstancedMesh(tramGeometry(), mats.train, 6); tramIM.frustumCulled = false; scene.add(tramIM); tramIM.castShadow = Q.shadows;
    const trams = []; for (let i = 0; i < 6; i++) trams.push({ dir: i % 2 ? -1 : 1, s: (i >> 1) / 3 * TAU * R.inner + (i % 2) * 400, r: R.inner + (i % 2 ? -1.78 : 1.78) });
    city.movers.push((dt) => { const a = tramIM.instanceMatrix.array; trams.forEach((t, i) => { t.s += 11 * dt; const th = t.s / t.r * t.dir, x = t.r * Math.sin(th), z = -t.r * Math.cos(th); setYaw(a, i, x, h(x, z) + 0.2, z, Math.atan2(Math.cos(th), Math.sin(th)) + (t.dir < 0 ? Math.PI : 0)); }); tramIM.instanceMatrix.needsUpdate = true; });
    city.trackers.tram = () => { const t = trams[0], th = t.s / t.r * t.dir; const v = new THREE.Vector3(t.r * Math.sin(th), 0, -t.r * Math.cos(th)); v.y = h(v.x, v.z); v.userData = { yaw: Math.atan2(Math.cos(th), Math.sin(th)) }; return v; };
  }

  /* ---- bullet trains */
  {
    const P = pathLookup(BULLET()), nose = new THREE.InstancedMesh(trainCarGeometry(true), mats.train, 4), mid = new THREE.InstancedMesh(trainCarGeometry(false), mats.train, 16);
    nose.frustumCulled = mid.frustumCulled = false; nose.castShadow = mid.castShadow = Q.shadows; scene.add(nose, mid);
    const stop = city.stationS || P.len / 2, trains = [{ s: stop - 2600, dir: 1, v: 70, wait: 0 }, { s: stop + 3900, dir: -1, v: 70, wait: 0 }];
    city.movers.push((dt) => {
      const na = nose.instanceMatrix.array, ma = mid.instanceMatrix.array;
      trains.forEach((t, ti) => {
        if (t.wait > 0) { t.wait -= dt; if (t.wait <= 0) t.departed = true; }
        else {
          const toStop = (stop - t.s) * t.dir, vmax = 78;
          let target = vmax; if (toStop > 0 && !t.departed) target = Math.min(vmax, Math.sqrt(2 * 0.9 * Math.max(0, toStop)) + 0.5);
          t.v += clamp(target - t.v, -2.2 * dt, 1.2 * dt); t.s += t.v * dt * t.dir;
          if (!t.departed && toStop <= 0.5) { t.wait = 22; t.v = 0; }
          if (t.dir > 0 && t.s > P.len - 10) { t.s = 300; t.departed = false; } if (t.dir < 0 && t.s < 10) { t.s = P.len - 300; t.departed = false; }
          if (t.departed && Math.abs(t.s - stop) > 3000) t.departed = false;
        }
        for (let j = 0; j < 10; j++) {
          const s = t.s - j * 25 * t.dir; P.at(s, tmp); const x = tmp[0], z = tmp[1], yaw = Math.atan2(tmp[2], tmp[3]) + (t.dir < 0 ? Math.PI : 0), y = h(x, z) + 14.25;
          if (j === 0) setYaw(na, ti * 2, x, y, z, yaw); else if (j === 9) setYaw(na, ti * 2 + 1, x, y, z, yaw + Math.PI); else setYaw(ma, ti * 8 + j - 1, x, y, z, yaw);
        }
      });
      nose.instanceMatrix.needsUpdate = mid.instanceMatrix.needsUpdate = true;
    });
    city.trackers.bullet = () => { const t = trains[0]; P.at(t.s, tmp); const v = new THREE.Vector3(tmp[0], 0, tmp[1]); v.y = h(v.x, v.z) + 14; v.userData = { yaw: Math.atan2(tmp[2], tmp[3]), v: t.v }; return v; };
  }
  /* ---- airport shuttle */
  {
    const P = pathLookup(AIRRAIL()), g = tramGeometry(), im = new THREE.InstancedMesh(g, mats.train, 1); im.frustumCulled = false; scene.add(im);
    const st = { s: 30, dir: 1, v: 0, wait: 6 };
    city.movers.push((dt) => {
      if (st.wait > 0) { st.wait -= dt; } else { const end = st.dir > 0 ? P.len - 30 : 30, d = (end - st.s) * st.dir; const target = Math.min(24, Math.sqrt(2 * 1.0 * Math.max(0, d))); st.v += clamp(target - st.v, -1.5 * dt, 1.0 * dt); st.s += st.v * dt * st.dir; if (d < 0.4) { st.wait = 16; st.dir *= -1; st.v = 0; } }
      P.at(st.s, tmp); setYaw(im.instanceMatrix.array, 0, tmp[0], h(tmp[0], tmp[1]) + 9.25, tmp[1], Math.atan2(tmp[2], tmp[3])); im.instanceMatrix.needsUpdate = true;
    });
  }
  /* ---- aircraft */
  {
    const geo = planeGeometry(), parked = new THREE.InstancedMesh(geo, mats.plane, 6), flying = [new THREE.Mesh(geo, mats.plane), new THREE.Mesh(geo, mats.plane)];
    const { u, v, term, rw, len } = AIRPORT, M = new THREE.Matrix4();
    for (let k = 0; k < 6; k++) { const x = term[0] + u[0] * 190 + v[0] * (k * 130 - 330), z = term[1] + u[1] * 190 + v[1] * (k * 130 - 330); setYaw(parked.instanceMatrix.array, k, x, h(x, z) + 3.4, z, Math.atan2(-u[0], -u[1])); }
    parked.castShadow = Q.shadows; scene.add(parked); flying.forEach((f) => { f.castShadow = Q.shadows; scene.add(f); });
    const yawV = Math.atan2(v[0], v[1]);
    city.movers.push(() => {
      const t = city.time;
      { // departure on the near runway, toward the southeast end
        const c = (t + 5) % 95, f = flying[0], [cx, cz] = rw[0], sx = cx - v[0] * len / 2 + v[0] * 80, sz = cz - v[1] * len / 2 + v[1] * 80;
        let s = 0, y = 0, pitch = 0;
        if (c < 10) s = 0; else { const tt = c - 10, tlo = 34; if (tt < tlo) s = 0.5 * 2.2 * tt * tt; else { const slo = 0.5 * 2.2 * tlo * tlo, vlo = 2.2 * tlo, dt2 = tt - tlo; s = slo + vlo * dt2 + 0.5 * 0.8 * dt2 * dt2; y = Math.min(900, (s - slo) * Math.tan(8 * D2R)); pitch = Math.min(9, dt2 * 3) * D2R; } }
        const x = sx + v[0] * s, z = sz + v[1] * s; f.position.set(x, h(x, z) + 3.4 + y, z); f.rotation.set(0, 0, 0); f.rotation.y = yawV; f.rotateX(-pitch);
        city.planePos = f.position;
      }
      { // arrival on the far runway from the southeast
        const c = (t + 52) % 95, f = flying[1], [cx, cz] = rw[1], ex = cx + v[0] * len / 2, ez = cz + v[1] * len / 2;
        const touch = 400, sTd = 60; let s, y = 0, pitch = 0; // s measured from the southeast threshold going northwest
        if (c < sTd) { const dist = (sTd - c) * 72; s = -dist; y = dist * Math.tan(3 * D2R); pitch = -2 * D2R; } else { const tt = c - sTd; s = 72 * tt - 0.5 * 2.6 * tt * tt; if (tt > 25) s = 72 * 25 - 0.5 * 2.6 * 625 + (tt - 25) * 7; }
        const x = ex - v[0] * (s + touch), z = ez - v[1] * (s + touch); f.position.set(x, h(x, z) + 3.4 + y, z); f.rotation.set(0, 0, 0); f.rotation.y = yawV + Math.PI; f.rotateX(pitch);
        f.visible = c < sTd + 40;
      }
    });
    city.trackers.plane = () => city.planePos ? city.planePos.clone() : new THREE.Vector3(...term);
  }
  /* ---- boats on the corridor */
  {
    const C = CORRIDOR(), P = pathLookup(C), parts = [];
    const hull = new THREE.BoxGeometry(2.4, 0.9, 8); { const p = hull.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setX(i, p.getX(i) * (1 - p.getZ(i) / 5)); } parts.push(colorize(hull, [0.72, 0.28, 0.16]));
    const top = new THREE.BoxGeometry(2.0, 1.2, 3.2); top.translate(0, 1.0, -1.2); parts.push(colorize(top, [0.95, 0.92, 0.85]));
    const g = mergeGeometries(parts.map((x) => x.index ? x.toNonIndexed() : x)), n = 6, im = new THREE.InstancedMesh(g, mats.vehicle, n); scene.add(im);
    const boats = []; for (let i = 0; i < n; i++) boats.push({ s: P.len * (0.08 + i * 0.14), dir: i % 2 ? -1 : 1, o: (i % 2 ? -1 : 1) * 18 });
    city.movers.push((dt) => { boats.forEach((b, i) => { b.s += 3.5 * dt * b.dir; if (b.s > P.len * 0.95) b.dir = -1; if (b.s < P.len * 0.05) b.dir = 1; b.o = (b.dir > 0 ? 1 : -1) * 18; P.at(b.s, tmp); const x = tmp[0] + tmp[3] * b.o, z = tmp[1] - tmp[2] * b.o; setYaw(im.instanceMatrix.array, i, x, h(x, z) - WATER_DROP + 0.35, z, Math.atan2(tmp[2], tmp[3]) + (b.dir < 0 ? Math.PI : 0)); }); im.instanceMatrix.needsUpdate = true; });
  }
}

/* ================================================================ city view page */
const HK_T = {
  tour: ['Cinematic tour', 'ସିନେମା ଭଳି ବୁଲା'], explore: ['Explore freely', 'ନିଜେ ବୁଲୁନ୍'], time: ['Time of day', 'ସମିଆ'], cycle: ['Day and night cycle', 'ଦିନ୍-ରାତି'],
  labels: ['Labels', 'ନାଁ'], full: ['Full screen', 'ପୂରା ପରଦା'], race: ['Race through the city', 'ସହର୍‌ନେ ଦଉଡ଼ ଖେଲୁନ୍'], loading: ['Building Hirakhand City…', 'ହୀରାଖଣ୍ଡ ସହର୍ ଗଢ଼ା ହେଉଛେ…'],
  fly: ['Fly there', 'ସେଠି ଉଡ଼ୁନ୍'], drag: ['Drag to turn, right-drag or two fingers to move, scroll or pinch to zoom', 'ଘୁରାଉନ୍, ସରାଉନ୍, ବଡ଼ କରୁନ୍'],
  quality: ['Graphics', 'ଗ୍ରାଫିକ୍ସ'], hi: ['High', 'ଭଲ୍'], lo: ['Fast', 'ଜଲ୍‌ଦି'], places: ['Places in the city', 'ସହରର୍ ଜାଗା'],
  day: ['Day', 'ଦିନ୍'], dusk: ['Dusk', 'ସଞ୍ଜ୍'], night: ['Night', 'ରାତି'], noGL: ['Your browser could not start 3D graphics.', '3D ଚାଲୁ ହେଲା ନାଇଁ।']
};
const tr = (k, L) => (HK_T[k] || [k])[L] || HK_T[k][0];
function el(tag, attrs, ...kids) { const e = document.createElement(tag); for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } kids.flat().forEach((c) => { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
const fmtHour = (h) => { const H = Math.floor(h), M = Math.floor((h - H) * 60); return String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0'); };
function defaultQuality() {
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 820;
  const low = coarse || small;
  return { low, shadows: !low, bloom: !low, pixelRatio: Math.min(window.devicePixelRatio || 1, low ? 1.25 : 1.75) };
}

function tourShots(city) {
  const h = city.ground.h, V = (x, y, z) => new THREE.Vector3(x, y, z), ease = (t) => t * t * (3 - 2 * t);
  const orbit = (c, r0, r1, y0, y1, a0, a1, ly = 0) => (t) => { const a = lerp(a0, a1, t) * D2R, r = lerp(r0, r1, t), gy = h(c[0], c[1]); return { p: V(c[0] + Math.sin(a) * r, gy + lerp(y0, y1, t), c[1] - Math.cos(a) * r), l: V(c[0], gy + ly, c[1]) }; };
  const C = CORRIDOR(), CP = pathLookup(C), tmp = [0, 0, 0, 0], lab = (id) => city.labels.find((l) => l.id === id) || { p: [0, 0, 0] };
  const shots = [
    { name: 'Hirakhand City', sub: 'The proposed capital of Koshal, where Bargarh, Balangir and Subarnapur meet', dur: 13, fn: orbit([0, 0], 2500, 2300, 950, 820, 200, 236, 0) },
    { name: 'The Assembly', sub: 'A rekha spire over a colonnaded hall, on a stepped laterite podium', dur: 12, fn: orbit([0, 0], 360, 290, 130, 70, 25, 85, 55) },
    { name: 'The civic square', sub: 'Twelve pavilions with pidha roofs and a shaded ceremonial axis', dur: 11, fn: (t) => { const r = lerp(560, 230, ease(t)); return { p: V(0, h(0, r) + lerp(22, 30, t), r), l: V(0, h(0, 0) + 50, 0) }; } },
    { name: 'The city tram', sub: 'Trams run on the inner ring, with stops at every boulevard', dur: 11, fn: (t) => { const p = city.trackers.tram ? city.trackers.tram() : V(0, 0, -R.inner), yaw = p.userData ? p.userData.yaw : 0, fx = Math.sin(yaw), fz = Math.cos(yaw); return { p: V(p.x - fx * 34 + fz * 22, p.y + 13, p.z - fz * 34 - fx * 22), l: V(p.x + fx * 30, p.y + 2, p.z + fz * 30) }; } },
    { name: 'Hira Tower', sub: 'A diamond crown beside Central station', dur: 12, fn: (t) => { const c = HIRA_TOWER, a = lerp(120, 200, t) * D2R, gy = h(c[0], c[1]); return { p: V(c[0] + Math.sin(a) * 210, gy + lerp(40, 330, ease(t)), c[1] - Math.cos(a) * 210), l: V(c[0], gy + lerp(120, 250, t), c[1]) }; } },
    { name: 'Central station', sub: 'The bullet train from Bhawanipatna to Sundargarh stops here', dur: 12, fn: (t) => { const p = city.trackers.bullet(), yaw = p.userData.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw); return { p: V(p.x - fx * 90 + fz * 60, p.y + 28, p.z - fz * 90 - fx * 60), l: V(p.x + fx * 40, p.y, p.z + fz * 40) }; } },
    { name: 'The blue-green corridor', sub: 'Ponds, a lake and a planted channel hold monsoon water on the lowest ground', dur: 13, fn: (t) => { const s = lerp(0.22, 0.6, t) * CP.len; CP.at(s, tmp); const x = tmp[0], z = tmp[1], fx = tmp[2], fz = tmp[3]; CP.at(s + 160, tmp); return { p: V(x - fz * 30, h(x, z) + 26, z + fx * 30), l: V(tmp[0], h(tmp[0], tmp[1]) + 4, tmp[1]) }; } },
    { name: 'University and health quarter', sub: 'Courtyards in laterite red, a clock tower and a teaching hospital', dur: 10, fn: orbit(polar(880, 90), 380, 330, 170, 120, 30, 75, 20) },
    { name: 'The airport', sub: 'Runways set across the approach so flights miss the city', dur: 12, fn: (t) => { const p = city.trackers.plane(); const c = AIRPORT.rw[0]; return { p: V(c[0] - AIRPORT.u[0] * 760 + AIRPORT.v[0] * 150, h(c[0], c[1]) + 150, c[1] - AIRPORT.u[1] * 760 + AIRPORT.v[1] * 150), l: p }; } },
    { name: 'Garden neighbourhoods', sub: 'Homes, schools and markets within a short walk of the tram', dur: 11, fn: (t) => { const r = lerp(640, 1150, t), a = 240 * D2R + 0.02; return { p: V(Math.sin(a) * r, h(0, -r) + 11, -Math.cos(a) * r), l: V(Math.sin(a) * (r + 120), h(0, -r) + 8, -Math.cos(a) * (r + 120)) }; } },
    { name: 'Cricket stadium', sub: 'Beside the east-west expressway, outside the outer ring', dur: 10, fn: orbit(STADIUM.c, 330, 280, 160, 110, 300, 350, 10) },
    { name: 'Hirakhand by night', sub: 'Lit windows, street lights and the Assembly\'s floodlit spire', dur: 13, fn: orbit([0, 0], 1500, 1200, 520, 380, 120, 160, 40), night: true }
  ];
  return shots;
}

function mountCity(root, opts = {}) {
  const L = opts.lang || 0, Q = defaultQuality();
  root.innerHTML = ''; root.classList.add('hkRoot');
  const canvas = el('canvas', { class: 'hkCanvas', 'aria-label': 'Hirakhand City in 3D' });
  const labelsBox = el('div', { class: 'hkLabels', 'aria-hidden': 'true' });
  const caption = el('div', { class: 'hkCaption' }), fade = el('div', { class: 'hkFade' }), boot = el('div', { class: 'hkBoot' }, el('span', { class: 'hkSpinner' }), tr('loading', L));
  const hourOut = el('output', { class: 'hkHour' }, '16:30');
  const slider = el('input', { type: 'range', min: '0', max: '24', step: '0.05', value: '16.5', 'aria-label': tr('time', L) });
  const modeBtn = el('button', { type: 'button', class: 'hkBtn hkPrimary', 'aria-pressed': 'true' }, tr('tour', L));
  const cycleBtn = el('button', { type: 'button', class: 'hkBtn', 'aria-pressed': 'true' }, tr('cycle', L));
  const labelBtn = el('button', { type: 'button', class: 'hkBtn', 'aria-pressed': 'true' }, tr('labels', L));
  const qBtn = el('button', { type: 'button', class: 'hkBtn' }, tr('quality', L) + ': ' + (Q.low ? tr('lo', L) : tr('hi', L)));
  const fullBtn = el('button', { type: 'button', class: 'hkBtn' }, tr('full', L));
  const looks = el('div', { class: 'hkLooks' }, ...[['day', 12.5], ['dusk', 17.25], ['night', 21.5]].map(([k, hr]) => el('button', { type: 'button', class: 'hkChip', onclick: () => { cycling = false; cycleBtn.setAttribute('aria-pressed', 'false'); city && city.setHour(hr); } }, tr(k, L))));
  const stage = el('div', { class: 'hkStage' }, canvas, labelsBox, caption, fade, boot,
    el('div', { class: 'hkTop' }, el('div', { class: 'hkTitle' }, el('small', null, L ? 'ପ୍ରସ୍ତାବିତ ରାଜଧାନୀ' : 'Proposed capital · concept in 3D'), el('strong', null, L ? 'ହୀରାଖଣ୍ଡ ସହର୍' : 'Hirakhand City')), el('a', { class: 'hkRace', href: '#/race' }, '🏁 ', tr('race', L))),
    el('div', { class: 'hkBar' }, modeBtn, el('label', { class: 'hkTime' }, el('span', null, '☀'), slider, hourOut), looks, cycleBtn, labelBtn, qBtn, fullBtn),
    el('p', { class: 'hkHint' }, tr('drag', L)));
  const info = el('div', { class: 'hkInfo' });
  root.append(stage, info);

  let city = null, controls = null, raf = 0, alive = true, mode = 'tour', cycling = true, showLabels = true, shots = null, shotI = 0, shotT = 0, fly = null, visible = true, last = performance.now();
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((e) => { visible = e[0].isIntersecting; }) : null; io && io.observe(stage);
  const setMode = (m) => { mode = m; modeBtn.textContent = m === 'tour' ? tr('tour', L) : tr('explore', L); modeBtn.setAttribute('aria-pressed', String(m === 'tour')); stage.classList.toggle('hkExploring', m !== 'tour'); if (controls) controls.enabled = m !== 'tour'; if (m === 'tour') { shotT = 0; } else caption.classList.remove('hkShow'); };
  modeBtn.onclick = () => { if (mode === 'tour') { setMode('explore'); controls.target.copy(city.focus).setY(city.ground.h(city.focus.x, city.focus.z) + 20); } else setMode('tour'); };
  cycleBtn.onclick = () => { cycling = !cycling; cycleBtn.setAttribute('aria-pressed', String(cycling)); };
  labelBtn.onclick = () => { showLabels = !showLabels; labelBtn.setAttribute('aria-pressed', String(showLabels)); labelsBox.hidden = !showLabels; };
  slider.oninput = () => { cycling = false; cycleBtn.setAttribute('aria-pressed', 'false'); city && city.setHour(+slider.value); };
  fullBtn.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (stage.requestFullscreen) stage.requestFullscreen(); else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen(); };
  qBtn.onclick = () => { try { localStorage.setItem('koshal-hk-quality', Q.low ? 'hi' : 'lo'); } catch (e) {} rebuild(); };
  try { const s = localStorage.getItem('koshal-hk-quality'); if (s === 'hi') Object.assign(Q, { low: false, shadows: true, bloom: true, pixelRatio: Math.min(window.devicePixelRatio || 1, 1.75) }); if (s === 'lo') Object.assign(Q, { low: true, shadows: false, bloom: false, pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25) }); } catch (e) {}
  function rebuild() { const keep = { root, opts }; api.destroy(); const n = mountCity(keep.root, keep.opts); Object.assign(api, n); }

  const flyTo = (lab) => {
    setMode('explore'); const p = new THREE.Vector3(...lab.p), c = new THREE.Vector3(...(lab.cam || [lab.p[0] + 200, lab.p[1] + 100, lab.p[2] + 200]));
    c.y = Math.max(c.y, city.ground.h(c.x, c.z) + 20);
    const look = p.clone(); look.y = Math.max(city.ground.h(p.x, p.z) + 10, p.y - 60);
    fly = { t: 0, dur: 2.6, p0: city.camera.position.clone(), p1: c, l0: controls.target.clone(), l1: look };
    showInfo(lab); stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  function showInfo(lab) { info.querySelectorAll('.hkCard').forEach((c) => c.classList.toggle('hkSel', c.dataset.id === lab.id)); }

  function start() {
    try { city = createCity(canvas, { hour: 16.5, quality: Q, cycle: () => cycling ? (city ? cycleRate(city) : 0) : 0 }); }
    catch (e) { console.error(e); boot.textContent = tr('noGL', L); return; }
    shots = tourShots(city); { const m = /shot=(\d+)/.exec(location.hash); if (m) shotI = (+m[1]) % shots.length; }
    controls = new OrbitControls(city.camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = 1.48; controls.minDistance = 20; controls.maxDistance = 7500; controls.screenSpacePanning = false; controls.enabled = false;
    controls.addEventListener('start', () => { if (mode === 'tour') { setMode('explore'); } fly = null; });
    canvas.addEventListener('pointerdown', () => { if (mode === 'tour') { setMode('explore'); controls.target.copy(city.focus); } });
    const ro = new ResizeObserver(() => { const w = stage.clientWidth, hh = stage.clientHeight; if (w && hh) city.resize(w, hh); }); ro.observe(stage); city.resize(stage.clientWidth || 800, stage.clientHeight || 450);
    city._ro = ro;
    // labels
    city.labels.forEach((lab) => { const d = el('button', { type: 'button', class: 'hkLabel' + (lab.minor ? ' hkMinor' : ''), onclick: () => flyTo(lab) }, lab.name); lab.el = d; labelsBox.appendChild(d); });
    // info cards
    info.innerHTML = '';
    info.appendChild(el('div', { class: 'hkInfoHead' }, el('h2', null, tr('places', L)), el('p', { class: 'hkStats' }, `${city.buildings.length.toLocaleString()} buildings · ${city.treeCount.toLocaleString()} trees · ${city.lampCount.toLocaleString()} street lights · ${(city.trafficCount || 0).toLocaleString()} vehicles`)));
    const grid = el('div', { class: 'hkCards' });
    city.labels.filter((l) => !l.id.startsWith('pav') || l.id === 'pav1').forEach((lab) => grid.appendChild(el('article', { class: 'hkCard', 'data-id': lab.id }, el('h3', null, lab.name, lab.or ? el('small', { lang: 'spv' }, lab.or) : null), el('p', null, lab.text), el('button', { type: 'button', class: 'hkBtn hkSmall', onclick: () => flyTo(lab) }, tr('fly', L)))));
    info.appendChild(grid);
    info.appendChild(el('p', { class: 'hkNote' }, 'An interpretive 3D concept built from the master plan on the ', el('a', { href: '#/capital' }, 'Capital page'), ': a civic centre around a public garden, an inner and an outer ring road, twelve boulevards, Central station, the northeast airport, the university and health quarter and the blue-green corridor. The ground is the real terrain of the site at 21.055° N, 83.459° E (SRTM elevation from Terrain Tiles on AWS, about 160 m above sea level). Buildings, landmarks and traffic are illustrations, not designs.'));
    boot.remove(); stage.classList.add('hkReady');
    last = performance.now(); loop();
  }
  function cycleRate(c) { const e = c.sunInfo ? c.sunInfo.e : 30; return e < -6 ? 0.3 : e < 14 ? 0.055 : 0.1; }
  const tmpV = new THREE.Vector3();
  function loop() {
    if (!alive) return; raf = requestAnimationFrame(loop);
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!visible || document.hidden) return;
    city.update(dt);
    const cam = city.camera;
    if (mode === 'tour') {
      const s = shots[shotI]; shotT += dt; const t = clamp(shotT / s.dur, 0, 1); const r = s.fn(t);
      cam.position.copy(r.p); cam.lookAt(r.l); city.focus.copy(r.l);
      const fo = 0.7; fade.style.opacity = String(Math.max(0, 1 - shotT / fo, 1 - (s.dur - shotT) / fo));
      if (shotT < 0.05) { caption.innerHTML = ''; caption.append(el('strong', null, s.name), el('span', null, s.sub)); caption.classList.add('hkShow'); if (s.night && city.night < 0.5 && cycling) city.setHour(20.6); }
      if (shotT > s.dur - 1.6) caption.classList.remove('hkShow');
      if (shotT >= s.dur) { shotI = (shotI + 1) % shots.length; shotT = 0; }
    } else {
      fade.style.opacity = '0';
      if (fly) { fly.t += dt; const k = clamp(fly.t / fly.dur, 0, 1), e = k * k * (3 - 2 * k); cam.position.lerpVectors(fly.p0, fly.p1, e); cam.position.y += Math.sin(Math.PI * e) * fly.p0.distanceTo(fly.p1) * 0.18; controls.target.lerpVectors(fly.l0, fly.l1, e); if (k >= 1) fly = null; }
      controls.update(); const gy = city.ground.h(cam.position.x, cam.position.z) + 6; if (cam.position.y < gy) cam.position.y = gy;
      city.focus.copy(controls.target);
    }
    if (!slider.matches(':active')) slider.value = String(city.hour.toFixed(2)); hourOut.textContent = fmtHour(city.hour);
    city.render();
    if (showLabels) { const w = stage.clientWidth, hh = stage.clientHeight, far = cam.position.length() > 1600 || cam.position.y > 600; city.labels.forEach((lab) => { tmpV.set(...lab.p); const d = tmpV.distanceTo(cam.position); tmpV.project(cam); const vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.05 && Math.abs(tmpV.y) < 1.05 && d < (lab.minor ? 1400 : 6000) && !(lab.minor && far) && mode !== 'tour'; lab.el.style.display = vis ? '' : 'none'; if (vis) lab.el.style.transform = `translate(${((tmpV.x + 1) / 2 * w).toFixed(0)}px, ${((1 - tmpV.y) / 2 * hh).toFixed(0)}px) translate(-50%, -100%)`; }); }
  }
  setTimeout(() => { if (!alive) return; if (!window.KoshalHirakhandDEM) { boot.textContent = tr('noGL', L); return; } start(); }, 60);
  const api = {
    destroy() { alive = false; cancelAnimationFrame(raf); io && io.disconnect(); if (city) { city._ro && city._ro.disconnect(); controls && controls.dispose(); city.destroy(); } root.innerHTML = ''; },
    get city() { return city; }, setMode, flyTo: (id) => { const l = city && city.labels.find((x) => x.id === id); if (l) flyTo(l); }
  };
  return api;
}

/* ================================================================ Hira Rush: the race */
const TEAMS = [
  { id: 'ikat', name: 'Ikat Racing', car: 'Bandha GT', color: '#c8102e', accent: '#f3e3c4', top: 1.0, acc: 1.0, grip: 1.0 },
  { id: 'hirakud', name: 'Hirakud Blue', car: 'Reservoir R', color: '#1f5fbf', accent: '#e8f1ff', top: 1.03, acc: 0.97, grip: 0.99 },
  { id: 'sal', name: 'Sal Forest', car: 'Canopy S', color: '#178a48', accent: '#f2d16b', top: 0.98, acc: 1.02, grip: 1.03 },
  { id: 'paddy', name: 'Paddy Gold', car: 'Harvest X', color: '#e3a21a', accent: '#232323', top: 1.01, acc: 1.01, grip: 0.98 },
  { id: 'tel', name: 'Tel Valley', car: 'Confluence', color: '#ef6a1f', accent: '#1b2a41', top: 0.99, acc: 1.04, grip: 0.99 },
  { id: 'silk', name: 'Sonepur Silk', car: 'Loom V', color: '#7a3ec8', accent: '#ffd8f0', top: 1.0, acc: 0.99, grip: 1.02 }
];
const TRACKS = [
  { id: 'assembly', name: 'Assembly Ring', sub: 'Flat-out laps of the inner ring road around the civic centre and its garden.', hour: 16.8,
    raw: () => ringPts(R.inner, 3) },
  { id: 'ikat', name: 'Ikat Boulevards', sub: 'Two boulevards and two ring roads: four tight corners made for drifting.', hour: 18.0,
    raw: () => { const o = []; ringPts(R.inner, 3, 10, 90).forEach((p) => o.push(p)); resample([polar(R.inner, 90), polar(R.l2, 90)], 3, false).forEach((p) => o.push(p)); ringPts(R.l2, 3, 90, 0).forEach((p) => o.push(p)); resample([polar(R.l2, 0), polar(R.inner, 0)], 3, false).forEach((p) => o.push(p)); ringPts(R.inner, 3, 0, 10).forEach((p) => o.push(p)); return o; } },
  { id: 'river', name: 'Riverfront Sprint', sub: 'Past Central station, round the outer ring and over the corridor bridges.', hour: 21.0,
    raw: () => { const o = []; resample([polar(R.inner, 150), polar(R.outer, 150)], 3, false).forEach((p) => o.push(p)); ringPts(R.outer, 3, 150, 210).forEach((p) => o.push(p)); resample([polar(R.outer, 210), polar(R.inner, 210)], 3, false).forEach((p) => o.push(p)); ringPts(R.inner, 3, 210, 150).forEach((p) => o.push(p)); return o; } }
];
const TRACK_HALF = 12, CAR_HALF_W = 1.05;
function buildTrack(def) {
  let pts = def.raw(); const dedup = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = dedup[dedup.length - 1]; if (Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]) > 0.5) dedup.push(pts[i]); }
  if (Math.hypot(dedup[0][0] - dedup[dedup.length - 1][0], dedup[0][1] - dedup[dedup.length - 1][1]) < 1) dedup.pop();
  pts = resample(dedup, 2, true);
  for (let pass = 0; pass < 4; pass++) { const n = pts.length, k = 9, out = []; for (let i = 0; i < n; i++) { let sx = 0, sz = 0; for (let j = -k; j <= k; j++) { const p = pts[(i + j + n) % n]; sx += p[0]; sz += p[1]; } out.push([sx / (2 * k + 1), sz / (2 * k + 1)]); } pts = out; }
  pts = resample(pts, 2, true);
  const F = frames(pts, true), n = pts.length, K = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = F.T[(i - 3 + n) % n], b = F.T[(i + 3) % n]; const cross = a[0] * b[1] - a[1] * b[0], dot = a[0] * b[0] + a[1] * b[1]; K[i] = -Math.atan2(cross, dot) / 12; } // + = turning left
  const vp = new Float32Array(n); for (let i = 0; i < n; i++) vp[i] = Math.min(68, Math.sqrt(26 / Math.max(1e-4, Math.abs(K[i]))));
  for (let pass = 0; pass < 3; pass++) for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n; vp[i] = Math.min(vp[i], Math.sqrt(vp[j] * vp[j] + 2 * 20 * 2)); }
  return { def, pts, T: F.T, N: F.N, S: F.S, len: F.len, K, vp, n };
}
function trackNearest(tk, x, z, hint) {
  let best = hint, bd = 1e18; const n = tk.n, R0 = hint < 0 ? n : 60;
  for (let j = -R0; j <= R0; j++) { const i = hint < 0 ? (j + n) % n : (hint + j + n) % n, p = tk.pts[i], d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = i; } if (hint < 0 && j >= n - R0 - 1) break; }
  return best;
}
function trackAt(tk, s, out) { const L = tk.len; s = ((s % L) + L) % L; const f = s / 2, i = Math.floor(f) % tk.n, j = (i + 1) % tk.n, t = f - Math.floor(f); const a = tk.pts[i], b = tk.pts[j]; out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; out.tx = tk.T[i][0]; out.tz = tk.T[i][1]; out.nx = tk.N[i][0]; out.nz = tk.N[i][1]; out.k = tk.K[i]; out.vp = tk.vp[i] + (tk.vp[j] - tk.vp[i]) * t; out.i = i; return out; }

/* race car model */
function raceCarModel(team, number) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: team.color, metalness: 0.45, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 });
  const accent = new THREE.MeshPhysicalMaterial({ color: team.accent, metalness: 0.3, roughness: 0.35, clearcoat: 0.8 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0f1a22, metalness: 0.9, roughness: 0.06, clearcoat: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.3 });
  const shell = profileExtrude([[-2.3, 0.28], [2.2, 0.28], [2.38, 0.42], [2.3, 0.6], [1.6, 0.74], [0.75, 0.82], [-1.25, 0.9], [-2.15, 0.92], [-2.36, 0.62]], 1.96, 0.12);
  const m1 = new THREE.Mesh(shell, paint); body.add(m1);
  const cab = profileExtrude([[-1.4, 0.86], [0.7, 0.82], [0.0, 1.3], [-0.95, 1.33], [-1.55, 0.96]], 1.6, 0.08); body.add(new THREE.Mesh(cab, glass));
  const stripe = profileExtrude([[-2.36, 0.5], [2.35, 0.5], [2.33, 0.58], [-2.34, 0.58]], 2.0, 0.0); body.add(new THREE.Mesh(stripe, accent));
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 2.6), accent); hood.position.set(0, 0.86, 0.9); hood.rotation.x = -0.09; body.add(hood);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.42), accent); wing.position.set(0, 1.25, -2.05); body.add(wing);
  for (const s of [-0.6, 0.6]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.2), dark); st.position.set(s, 1.06, -2.0); body.add(st); }
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 3.8), dark); skirt.position.set(0, 0.28, 0); body.add(skirt);
  const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 2.2 }), tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 1.2 });
  for (const s of [-0.68, 0.68]) { const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.06), head); hl.position.set(s, 0.58, 2.36); body.add(hl); }
  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.13, 0.06), tail); tl.position.set(0, 0.7, -2.37); body.add(tl);
  const diff = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 0.3), dark); diff.position.set(0, 0.32, -2.28); body.add(diff);
  // number roundels
  const tex = canvasTex(128, 128, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(64, 64, 60, 0, TAU); c.fill(); c.fillStyle = '#111'; c.font = 'bold 74px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(number), 64, 70); }, { clamp: true });
  const numM = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), numM); p.position.set(s * 1.005, 0.62, -0.25); p.rotation.y = s * Math.PI / 2; body.add(p); }
  const roofN = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), numM); roofN.rotation.x = -Math.PI / 2; roofN.position.set(0, 1.335, -0.45); body.add(roofN);
  // underglow
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.2), new THREE.MeshBasicMaterial({ color: team.color, map: canvasTex(64, 128, (c) => { const gr = c.createRadialGradient(32, 64, 4, 32, 64, 60); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 128); }, { clamp: true }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; g.add(glow);
  // wheels
  const tyre = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 18); tyre.rotateZ(Math.PI / 2); const rimG = new THREE.CylinderGeometry(0.24, 0.24, 0.32, 10); rimG.rotateZ(Math.PI / 2);
  const rimM = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.9, roughness: 0.25 }), wheels = [];
  [[-0.92, 1.42], [0.92, 1.42], [-0.92, -1.42], [0.92, -1.42]].forEach(([x, z], i) => { const w = new THREE.Group(), spin = new THREE.Group(); spin.add(new THREE.Mesh(tyre, dark), new THREE.Mesh(rimG, rimM)); w.add(spin); w.position.set(x, 0.36, z); g.add(w); wheels.push({ w, spin, front: i < 2 }); });
  // boost flames
  const flameM = new THREE.MeshBasicMaterial({ color: 0x66d9ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = []; for (const s of [-0.45, 0.45]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.4, 10), flameM); f.rotation.x = -Math.PI / 2; f.position.set(s, 0.42, -2.9); f.visible = false; body.add(f); flames.push(f); }
  body.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = { body, wheels, flames, tail, glow };
  return g;
}

/* sound: engine, tyres, hits, boost, beeps and a short original loop */
function raceAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ac = new AC(), master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
  const noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const o1 = ac.createOscillator(), o2 = ac.createOscillator(), lp = ac.createBiquadFilter(), eg = ac.createGain();
  o1.type = 'sawtooth'; o2.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 900; eg.gain.value = 0; o1.connect(lp); o2.connect(lp); lp.connect(eg); eg.connect(master); o1.start(); o2.start();
  const ns = ac.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 5; const sq = ac.createGain(); sq.gain.value = 0; ns.connect(bp); bp.connect(sq); sq.connect(master); ns.start();
  const burst = (f0, f1, dur, vol, type = 'lowpass') => { const s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, ac.currentTime); f.frequency.exponentialRampToValueAtTime(f1, ac.currentTime + dur); const g = ac.createGain(); g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur); s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(ac.currentTime + dur); };
  const beep = (fr, dur, vol = 0.2) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = fr; g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur); o.connect(g); g.connect(master); o.start(); o.stop(ac.currentTime + dur); };
  // music: 128 bpm, pentatonic arpeggio over a four-chord bass line (written for this game)
  const mus = ac.createGain(); mus.gain.value = 0; mus.connect(master); let step = 0, nextT = 0, musicOn = false;
  const scale = [0, 3, 5, 7, 10], roots = [45, 41, 43, 40], mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const tick = () => {
    if (!musicOn) return; const sp = 60 / 128 / 4;
    while (nextT < ac.currentTime + 0.15) {
      const bar = Math.floor(step / 16) % 4, s16 = step % 16, root = roots[bar];
      if (s16 % 4 === 0 || s16 === 6 || s16 === 14) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(root - 12); g.gain.setValueAtTime(0.18, nextT); g.gain.exponentialRampToValueAtTime(0.001, nextT + sp * 1.8); const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; o.connect(f); f.connect(g); g.connect(mus); o.start(nextT); o.stop(nextT + sp * 2); }
      if (s16 % 2 === 0) { const n = root + 24 + scale[(s16 / 2 + bar * 2) % 5] + (s16 > 8 ? 12 : 0), o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = mtof(n); g.gain.setValueAtTime(0.07, nextT); g.gain.exponentialRampToValueAtTime(0.001, nextT + sp * 1.5); o.connect(g); g.connect(mus); o.start(nextT); o.stop(nextT + sp * 1.6); }
      if (s16 % 4 === 0) { const s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; const g = ac.createGain(); g.gain.setValueAtTime(0.5, nextT); g.gain.exponentialRampToValueAtTime(0.001, nextT + 0.12); s.connect(f); f.connect(g); g.connect(mus); s.start(nextT); s.stop(nextT + 0.13); }
      if (s16 % 4 === 2) { const s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = ac.createGain(); g.gain.setValueAtTime(0.06, nextT); g.gain.exponentialRampToValueAtTime(0.001, nextT + 0.05); s.connect(f); f.connect(g); g.connect(mus); s.start(nextT); s.stop(nextT + 0.06); }
      nextT += sp; step++;
    }
  };
  const iv = setInterval(tick, 50);
  return {
    ac, resume() { if (ac.state !== 'running') ac.resume(); },
    engine(rpm, thr, boost) { const f = 48 + rpm * 120 + boost * 18; o1.frequency.setTargetAtTime(f, ac.currentTime, 0.03); o2.frequency.setTargetAtTime(f * 0.5, ac.currentTime, 0.03); lp.frequency.setTargetAtTime(500 + rpm * 1800 + thr * 600, ac.currentTime, 0.05); eg.gain.setTargetAtTime(0.05 + thr * 0.07 + rpm * 0.03, ac.currentTime, 0.05); },
    squeal(v) { sq.gain.setTargetAtTime(v * 0.13, ac.currentTime, 0.05); },
    hit(v) { burst(900, 80, 0.25, Math.min(0.5, v)); }, boost() { burst(400, 4000, 0.6, 0.25, 'bandpass'); }, beep,
    music(on) { musicOn = on; mus.gain.setTargetAtTime(on ? 0.5 : 0, ac.currentTime, 0.3); if (on) nextT = ac.currentTime + 0.05; },
    mute(m) { master.gain.setTargetAtTime(m ? 0 : 0.55, ac.currentTime, 0.05); },
    silence() { eg.gain.setTargetAtTime(0, ac.currentTime, 0.05); sq.gain.setTargetAtTime(0, ac.currentTime, 0.05); },
    close() { clearInterval(iv); ac.close(); }
  };
}

function mountRace(root, opts = {}) {
  const Q = defaultQuality(), touch = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer: coarse)').matches) || /touch=1/.test(location.hash);
  root.innerHTML = ''; root.classList.add('hrRoot');
  let canvas = el('canvas', { class: 'hrCanvas', 'aria-label': 'Hira Rush race' });
  const hud = el('div', { class: 'hrHud', hidden: true });
  const posEl = el('div', { class: 'hrPos' }), lapEl = el('div', { class: 'hrLap' }), timeEl = el('div', { class: 'hrTime' }), bestEl = el('div', { class: 'hrBest' });
  const spdEl = el('div', { class: 'hrSpeed' }), boostBar = el('div', { class: 'hrBoost' }, el('i')), msg = el('div', { class: 'hrMsg' }), count = el('div', { class: 'hrCount' });
  const mini = el('canvas', { class: 'hrMini', width: 180, height: 180 }), lines = el('div', { class: 'hrLines' });
  const pauseBtn = el('button', { type: 'button', class: 'hrPauseBtn', 'aria-label': 'Pause' }, 'II');
  hud.append(el('div', { class: 'hrTL' }, posEl, lapEl, timeEl, bestEl), mini, el('div', { class: 'hrBR' }, spdEl, el('small', null, 'KM/H'), boostBar), msg, count, pauseBtn, lines);
  const pad = el('div', { class: 'hrPad', hidden: true });
  const mk = (cls, label) => el('button', { type: 'button', class: 'hrKey ' + cls, 'aria-label': label }, label);
  const kL = mk('hrL', '◀'), kR = mk('hrR', '▶'), kB = mk('hrBr', 'BRAKE'), kD = mk('hrDr', 'DRIFT'), kN = mk('hrNi', 'BOOST');
  pad.append(el('div', { class: 'hrPadL' }, kL, kR), el('div', { class: 'hrPadR' }, kN, kD, kB));
  const menu = el('div', { class: 'hrMenu' }), boot = el('div', { class: 'hrBoot', hidden: true }, el('span', { class: 'hkSpinner' }), 'Building the street circuit…');
  const stage = el('div', { class: 'hrStage' }, canvas, hud, pad, menu, boot);
  root.append(stage, el('div', { class: 'hrAbout' },
    el('h2', null, 'About Hira Rush'),
    el('p', null, 'Hira Rush is an original arcade racer set on the streets of the proposed capital, built for this portal. Race five rivals over three street circuits laid on the city\'s real ring roads and boulevards, drift through the corners to fill the boost meter, and hit the glowing pads for extra speed. The cars, teams, tracks, music and sounds were all made for this game.'),
    el('p', null, el('strong', null, 'Keyboard: '), 'arrows or W A S D to drive, Space to drift, Shift or N to boost, C to change camera, P or Esc to pause, R to put the car back on the road. ', el('strong', null, 'Touch: '), 'the car accelerates by itself; steer with the arrows and use Drift, Boost and Brake. A game controller works too.'),
    el('p', null, el('a', { href: '#/hirakhand' }, 'Back to Hirakhand City in 3D'))));

  const sel = { track: 0, team: 0, laps: 3, diff: 1, hour: 'track', music: true, sound: true };
  try { Object.assign(sel, JSON.parse(localStorage.getItem('koshal-hirarush') || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem('koshal-hirarush', JSON.stringify(sel)); } catch (e) {} };
  const bestKey = () => 'koshal-hirarush-best-' + TRACKS[sel.track].id;
  let city = null, cityTrack = -1, track = null, raf = 0, alive = true, audio = null, state = 'menu', paused = false;
  let cars = [], player = null, raceT = 0, countT = 0, camMode = 0, shake = 0, lastFrame = performance.now(), acc = 0;
  const keys = {}, touchKeys = {};
  const trackSvg = (def) => { const p = def.raw(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; p.forEach(([x, z]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }); const s = 84 / Math.max(x1 - x0, z1 - z0); const d = p.map(([x, z], i) => (i ? 'L' : 'M') + ((x - x0) * s + 8 + (84 - (x1 - x0) * s) / 2).toFixed(1) + ' ' + ((z - z0) * s + 8 + (84 - (z1 - z0) * s) / 2).toFixed(1)).join('') + 'Z'; const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sv.setAttribute('viewBox', '0 0 100 100'); sv.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>`; return sv; };

  function renderMenu() {
    menu.innerHTML = ''; menu.hidden = false; hud.hidden = true; pad.hidden = true; state = 'menu';
    const tracks = el('div', { class: 'hrTracks' }, ...TRACKS.map((t, i) => { const tk = buildTrackCached(i); const best = localStorage.getItem('koshal-hirarush-best-' + t.id); return el('button', { type: 'button', class: 'hrTrack', 'aria-pressed': String(sel.track === i), onclick: () => { sel.track = i; save(); renderMenu(); } }, trackSvg(t), el('strong', null, t.name), el('span', null, t.sub), el('small', null, (tk.len / 1000).toFixed(2) + ' km' + (best ? ' · best lap ' + fmtT(+best) : ''))); }));
    const teams = el('div', { class: 'hrTeams' }, ...TEAMS.map((t, i) => el('button', { type: 'button', class: 'hrTeam', 'aria-pressed': String(sel.team === i), style: `--c:${t.color};--a:${t.accent}`, onclick: () => { sel.team = i; save(); renderMenu(); } }, el('i'), el('strong', null, t.car), el('span', null, t.name))));
    const opt = (label, key, vals) => el('div', { class: 'hrOpt' }, el('span', null, label), ...vals.map(([v, l]) => el('button', { type: 'button', 'aria-pressed': String(sel[key] === v), onclick: () => { sel[key] = v; save(); renderMenu(); } }, l)));
    const T0 = TEAMS[sel.team];
    menu.append(el('div', { class: 'hrMenuIn' },
      el('div', { class: 'hrLogo' }, el('small', null, 'Street racing in Hirakhand City'), el('h1', null, 'HIRA ', el('em', null, 'RUSH'))),
      el('h3', null, 'Circuit'), tracks,
      el('h3', null, 'Car · ', el('span', null, T0.car + ' of ' + T0.name)), teams,
      el('div', { class: 'hrOpts' }, opt('Laps', 'laps', [[1, '1'], [3, '3'], [5, '5']]), opt('Rivals', 'diff', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']]), opt('Time', 'hour', [['track', 'Circuit'], [13, 'Day'], [17.6, 'Sunset'], [21, 'Night']]), opt('Music', 'music', [[true, 'On'], [false, 'Off']]), opt('Sound', 'sound', [[true, 'On'], [false, 'Off']])),
      el('div', { class: 'hrGo' }, el('button', { type: 'button', class: 'hrStart', onclick: startRace }, 'Start race'), el('a', { class: 'hrBack', href: '#/hirakhand' }, 'City view')),
      el('p', { class: 'hrKeysHelp' }, touch ? 'Touch: steer with ◀ ▶ · Drift · Boost · Brake. The car accelerates by itself.' : 'Arrows or WASD drive · Space drift · Shift boost · C camera · P pause')));
  }
  const trackCache = {}; function buildTrackCached(i) { return trackCache[i] || (trackCache[i] = buildTrack(TRACKS[i])); }
  const fmtT = (t) => { if (!isFinite(t)) return '--:--.---'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3); };

  /* ---------- world for a track */
  function ensureWorld() {
    if (city && cityTrack === sel.track) return;
    if (city) { city.destroy(); city = null; const nc = el('canvas', { class: 'hrCanvas', 'aria-label': 'Hira Rush race' }); canvas.replaceWith(nc); canvas = nc; }
    track = buildTrackCached(sel.track);
    city = createCity(canvas, { hour: 15, traffic: false, quality: Object.assign({}, Q, { bloom: Q.bloom }), raceTrack: track });
    cityTrack = sel.track; addTrackFurniture(); city.resize(stage.clientWidth, stage.clientHeight);
  }
  let pads = [], lights = [], skid = null, smoke = null, sparks = null;
  function addTrackFurniture() {
    const { scene, ground, T } = city, h = ground.h, tk = track;
    const { tex, LEN } = roadTexture(ROAD_SPECS.race, 99);
    const asphalt = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    const road = new THREE.Mesh(ribbon(tk.pts, true, -TRACK_HALF, TRACK_HALF, h, 0.24, LEN, { across: 4 }), asphalt); road.receiveShadow = Q.shadows; scene.add(road);
    // barriers: concrete with red and white panels and ikat banners
    const btex = canvasTex(512, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f4f4f4' : '#d52b2b'; g.fillRect(i * 64, 0, 64, 64); } g.drawImage(T.ikat.image, 128, 6, 256, 52); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 56, 512, 8); });
    const bm = new THREE.MeshStandardMaterial({ map: btex, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: btex, emissiveIntensity: 0 }); bm.userData.nightE = 0.25; city.mats.nightMats.push(bm);
    const acc2 = new Acc(); for (const sd of [1, -1]) wallStrip(tk.pts.concat([tk.pts[0]]), false, sd * (TRACK_HALF + 0.4), 0, 1.15, h, 16, acc2, [1, 1, 1], sd < 0);
    const bar = new THREE.Mesh(acc2.geometry(), bm); bar.receiveShadow = Q.shadows; scene.add(bar);
    // start line, gantry and lights
    const at = trackAt(tk, 0, {}), yaw = Math.atan2(at.tx, at.tz), y0 = h(at.x, at.z);
    const chk = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_HALF * 2, 3), new THREE.MeshStandardMaterial({ map: canvasTex(256, 32, (g) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; g.fillRect(i * 8, j * 8, 8, 8); } }), polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    chk.rotation.x = -Math.PI / 2; chk.rotation.z = yaw; chk.position.set(at.x, y0 + 0.26, at.z); scene.add(chk);
    const gan = new THREE.Group(); const pyl = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.6, roughness: 0.4 });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9, 1.2), pyl); p.position.set(s * (TRACK_HALF + 1.6), 4.5, 0); gan.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF * 2 + 4.4, 2.4, 1), pyl); beam.position.y = 8.2; gan.add(beam);
    const sign = canvasTex(1024, 96, (g) => { g.fillStyle = '#111418'; g.fillRect(0, 0, 1024, 96); g.drawImage(T.ikat.image, 0, 0, 1024, 14); g.drawImage(T.ikat.image, 0, 82, 1024, 14); g.fillStyle = '#ffd34d'; g.font = 'italic bold 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HIRA RUSH · HIRAKHAND CITY', 512, 50); });
    for (const f of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_HALF * 2 + 4, 2.2), new THREE.MeshBasicMaterial({ map: sign })); pl.position.set(0, 8.2, f * 0.52); if (f < 0) pl.rotation.y = Math.PI; gan.add(pl); }
    lights = []; for (let i = 0; i < 5; i++) { const m = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2020, emissiveIntensity: 0 }); const l = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), m); l.position.set((i - 2) * 1.3, 6.4, -0.6); gan.add(l); lights.push(m); }
    gan.position.set(at.x, y0, at.z); gan.rotation.y = yaw; scene.add(gan);
    // grandstands beside the start
    for (const sd of [1, -1]) { const st = new THREE.Group(); for (let r = 0; r < 6; r++) { const s = new THREE.Mesh(new THREE.BoxGeometry(60, 0.8, 1.6), city.mats.seats); s.position.set(0, 0.6 + r * 0.8, r * 1.6); st.add(s); } const rf = new THREE.Mesh(new THREE.BoxGeometry(62, 0.3, 11), city.mats.canopy); rf.position.set(0, 8, 4); st.add(rf);
      const s0 = trackAt(tk, sd > 0 ? 40 : -45, {}), px = s0.x + s0.nx * sd * (TRACK_HALF + 6), pz = s0.z + s0.nz * sd * (TRACK_HALF + 6); st.position.set(px, h(px, pz), pz); st.rotation.y = Math.atan2(s0.tx, s0.tz) + Math.PI / 2 * sd; st.rotation.y = Math.atan2(-s0.nx * sd, -s0.nz * sd); scene.add(st); }
    // checkpoint arches
    const archM = city.mats.ikatPanel;
    for (let q = 1; q < 4; q++) { const a = trackAt(tk, tk.len * q / 4, {}), ar = new THREE.Mesh(new THREE.TorusGeometry(TRACK_HALF + 1.2, 0.7, 8, 32, Math.PI), archM); ar.position.set(a.x, h(a.x, a.z), a.z); ar.rotation.y = Math.atan2(a.tx, a.tz) + Math.PI / 2; ar.castShadow = Q.shadows; scene.add(ar); }
    // boost pads on the straights
    const padTex = canvasTex(64, 128, (g) => { g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, 64, 128); g.strokeStyle = '#7ff3ff'; g.lineWidth = 10; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(6, 40 + i * 34); g.lineTo(32, 14 + i * 34); g.lineTo(58, 40 + i * 34); g.stroke(); } }, { clamp: true });
    const padM = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0x9ff8ff, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
    pads = []; const straight = []; for (let i = 0; i < tk.n; i += 25) if (Math.abs(tk.K[i]) < 1 / 400) straight.push(i);
    const want = Math.max(3, Math.round(tk.len / 900)); for (let k = 0; k < want && straight.length; k++) { const i = straight[Math.floor((k + 0.5) / want * straight.length)], s = tk.S[i]; if (s < 120) continue; const a = trackAt(tk, s, {}), off = (k % 3 - 1) * 6; const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 9), padM); m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(a.tx, a.tz) + Math.PI; const px = a.x + a.nx * off, pz = a.z + a.nz * off; m.position.set(px, h(px, pz) + 0.3, pz); scene.add(m); pads.push({ s, off, m }); }
    city.padTex = padTex;
    // street lights just outside the barriers, and the player's headlights
    { const lp = []; for (let s0 = 10; s0 < tk.len; s0 += 42) for (const sd of [1, -1]) { const a = trackAt(tk, s0 + (sd > 0 ? 0 : 21), {}); const x = a.x + a.nx * sd * (TRACK_HALF + 2.4), z = a.z + a.nz * sd * (TRACK_HALF + 2.4); lp.push([x, z, Math.atan2(-a.nx * sd, -a.nz * sd)]); }
      const poleG = mergeGeometries([new THREE.CylinderGeometry(0.12, 0.17, 10, 6).translate(0, 5, 0), new THREE.BoxGeometry(0.12, 0.12, 3.2).translate(0, 9.9, 1.5)]), headG = new THREE.BoxGeometry(0.5, 0.2, 1.0).translate(0, 9.8, 3.0);
      const poles = new THREE.InstancedMesh(poleG, city.mats.lampPole, lp.length), heads = new THREE.InstancedMesh(headG, city.mats.lampHead, lp.length), gpos = new Float32Array(lp.length * 3);
      lp.forEach(([x, z, a], i) => { const y = h(x, z); setYaw(poles.instanceMatrix.array, i, x, y, z, a); setYaw(heads.instanceMatrix.array, i, x, y, z, a); gpos[i * 3] = x + Math.sin(a) * 3; gpos[i * 3 + 1] = y + 9.6; gpos[i * 3 + 2] = z + Math.cos(a) * 3; });
      scene.add(poles, heads); const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gpos, 3)); const gp = new THREE.Points(gg, city.lampGlow); gp.frustumCulled = false; scene.add(gp); }
    city.minHemi = 1.0;
    const spot = new THREE.SpotLight(0xfff1d6, 0, 110, 0.55, 0.6, 1.2); spot.position.set(0, 1.0, 2.2); spot.target.position.set(0, 0, 30); city.headlight = spot;
    // particles: tyre smoke, sparks; skid marks
    const mkPts = (n, color, size, tex2, blend) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(n), 1)); const m = new THREE.ShaderMaterial({ uniforms: { map: { value: tex2 }, color: { value: new THREE.Color(color) }, size: { value: size } }, vertexShader: 'attribute float alpha; varying float vA; uniform float size; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * (300.0 / -mv.z) * (0.6 + (1.0 - alpha)); gl_Position = projectionMatrix * mv; }', fragmentShader: 'uniform sampler2D map; uniform vec3 color; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color, t.a * vA); }', transparent: true, depthWrite: false, blending: blend }); const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return { g, n, i: 0, life: new Float32Array(n), vel: new Float32Array(n * 3) }; };
    smoke = mkPts(260, 0xe8e8e8, 2.6, T.smoke, THREE.NormalBlending); sparks = mkPts(160, 0xffb347, 0.5, T.glow, THREE.AdditiveBlending);
    const sk = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.32, 0.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }), 900); sk.count = 900; for (let i = 0; i < 900; i++) setYaw(sk.instanceMatrix.array, i, 0, -999, 0, 0); scene.add(sk); skid = { m: sk, i: 0 };
    // cars
    cars.forEach((c) => scene.remove(c.model)); cars = [];
  }
  const emit = (P, x, y, z, vx, vy, vz, life) => { const i = P.i; P.i = (P.i + 1) % P.n; const pa = P.g.attributes.position.array; pa[i * 3] = x; pa[i * 3 + 1] = y; pa[i * 3 + 2] = z; P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz; P.life[i] = life; P.g.attributes.alpha.array[i] = 1; };
  const stepParticles = (P, dt, drag, rise) => { const pa = P.g.attributes.position.array, al = P.g.attributes.alpha.array; for (let i = 0; i < P.n; i++) { if (P.life[i] <= 0) { al[i] = 0; continue; } P.life[i] -= dt; pa[i * 3] += P.vel[i * 3] * dt; pa[i * 3 + 1] += P.vel[i * 3 + 1] * dt + rise * dt; pa[i * 3 + 2] += P.vel[i * 3 + 2] * dt; P.vel[i * 3] *= 1 - drag * dt; P.vel[i * 3 + 2] *= 1 - drag * dt; P.vel[i * 3 + 1] -= (rise < 0 ? 9.8 : 0) * dt; al[i] = Math.max(0, Math.min(1, P.life[i])) * (rise > 0 ? 0.55 : 1); } P.g.attributes.position.needsUpdate = true; P.g.attributes.alpha.needsUpdate = true; };
  const addSkid = (x, z, yaw) => { const i = skid.i; skid.i = (skid.i + 1) % 900; setYaw(skid.m.instanceMatrix.array, i, x, city.ground.h(x, z) + 0.27, z, yaw); skid.m.instanceMatrix.needsUpdate = true; };

  /* ---------- race setup */
  function startRace() {
    if (!audio && sel.sound) { audio = raceAudio(); } if (audio) { audio.resume(); audio.mute(!sel.sound); }
    menu.hidden = true; boot.hidden = false;
    setTimeout(() => {
      try { ensureWorld(); } catch (e) { console.error(e); boot.textContent = 'Your browser could not start 3D graphics.'; return; }
      boot.hidden = true;
      const hour = sel.hour === 'track' ? TRACKS[sel.track].hour : sel.hour; city.setHour(hour);
      cars.forEach((c) => city.scene.remove(c.model));
      const order = [sel.team].concat(TEAMS.map((t, i) => i).filter((i) => i !== sel.team));
      const tk = track, diffK = [0.9, 0.98, 1.05][sel.diff];
      cars = order.map((ti, k) => {
        const team = TEAMS[ti], model = raceCarModel(team, [7, 3, 11, 22, 5, 9][ti]); city.scene.add(model);
        if (k === 0 && city.headlight) { model.add(city.headlight, city.headlight.target); }
        const slot = k === 0 ? 3 : (k <= 3 ? k - 1 : k), row = Math.floor(slot / 2), lane = slot % 2 ? -4.2 : 4.2, s = -14 - row * 11 - (slot % 2) * 4;
        const a = trackAt(tk, s, {});
        return { team, model, ai: k > 0, x: a.x + a.nx * lane, z: a.z + a.nz * lane, yaw: Math.atan2(a.tx, a.tz), vx: 0, vz: 0, yawRate: 0, v: 0, prog: s, lastS: ((s % tk.len) + tk.len) % tk.len, idx: a.i, lane, laneCur: lane, laneT: lane,
          skill: k === 0 ? 1 : diffK * (0.95 + (k * 0.017) + Math.random() * 0.02) * team.top, drift: false, driftDir: 0, driftT: 0, boost: 0.25, boostT: 0, finished: false, finishT: 0, lapT: 0, lapStart: 0, bestLap: Infinity, wrong: 0, steerVis: 0, wheelSpin: 0, slip: 0 };
      });
      player = cars[0]; raceT = 0; countT = 3.6; state = 'count'; paused = false; camMode = camMode || 0;
      hud.hidden = false; pad.hidden = !touch; msg.textContent = ''; drawMiniBase();
      if (audio) audio.music(!!sel.music);
      placeCamera(true);
    }, 40);
  }

  /* ---------- input */
  const kd = (e) => { if (state === 'menu' || state === 'results') return; const k = e.key.toLowerCase(); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault(); keys[k] = true; if (k === 'c') camMode = (camMode + 1) % 3; if (k === 'p' || k === 'escape') togglePause(); if (k === 'r' && player && state === 'race') resetCar(player); if (k === 'm' && audio) { sel.sound = !sel.sound; audio.mute(!sel.sound); save(); } };
  const ku = (e) => { keys[e.key.toLowerCase()] = false; };
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
  [[kL, 'l'], [kR, 'r'], [kB, 'b'], [kD, 'd'], [kN, 'n']].forEach(([b, k]) => { const on = (e) => { e.preventDefault(); touchKeys[k] = true; b.classList.add('hrOn'); }, off = (e) => { e.preventDefault(); touchKeys[k] = false; b.classList.remove('hrOn'); }; b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off); });
  pauseBtn.onclick = () => togglePause();
  const blur = () => { if (state === 'race' || state === 'count') { paused = true; showPause(); } };
  window.addEventListener('blur', blur); document.addEventListener('visibilitychange', () => { if (document.hidden) blur(); });
  function readInput() {
    let thr = 0, brk = 0, st = 0, dr = false, bo = false;
    if (keys['arrowup'] || keys['w']) thr = 1; if (keys['arrowdown'] || keys['s']) brk = 1;
    if (keys['arrowleft'] || keys['a']) st += 1; if (keys['arrowright'] || keys['d']) st -= 1;
    if (keys[' ']) dr = true; if (keys['shift'] || keys['n']) bo = true;
    if (touch) { if (!touchKeys.b) thr = Math.max(thr, 1); if (touchKeys.b) brk = 1; if (touchKeys.l) st += 1; if (touchKeys.r) st -= 1; if (touchKeys.d) dr = true; if (touchKeys.n) bo = true; }
    const gps = navigator.getGamepads ? navigator.getGamepads() : []; for (const gp of gps) { if (!gp) continue; const ax = gp.axes[0] || 0; if (Math.abs(ax) > 0.15) st -= ax; if (gp.buttons[7] && gp.buttons[7].value > 0.1) thr = Math.max(thr, gp.buttons[7].value); if (gp.buttons[6] && gp.buttons[6].value > 0.1) brk = Math.max(brk, gp.buttons[6].value); if (gp.buttons[0] && gp.buttons[0].pressed) dr = true; if ((gp.buttons[1] && gp.buttons[1].pressed) || (gp.buttons[2] && gp.buttons[2].pressed)) bo = true; if (gp.buttons[9] && gp.buttons[9].pressed && !readInput.pp) togglePause(); readInput.pp = gp.buttons[9] && gp.buttons[9].pressed; }
    if (/demo=1/.test(location.hash) && player) { const a = trackAt(track, player.prog + 30, tmpA); thr = 1; st = autoSteer(player); dr = Math.abs(a.k) > 1 / 70 && player.v > 25; bo = player.boost > 0.6; }
    return { thr, brk, st: clamp(st, -1, 1), dr, bo };
  }
  function togglePause() { if (state !== 'race' && state !== 'count') return; paused = !paused; if (paused) showPause(); else { menu.hidden = true; lastFrame = performance.now(); } }
  function showPause() { if (audio) audio.silence(); menu.innerHTML = ''; menu.hidden = false; menu.append(el('div', { class: 'hrMenuIn hrSmallMenu' }, el('h2', null, 'Paused'), el('div', { class: 'hrGo' }, el('button', { type: 'button', class: 'hrStart', onclick: () => { paused = false; menu.hidden = true; lastFrame = performance.now(); } }, 'Resume'), el('button', { type: 'button', class: 'hrBack', onclick: () => { startRace(); } }, 'Restart'), el('button', { type: 'button', class: 'hrBack', onclick: () => { if (audio) audio.music(false); renderMenu(); } }, 'Quit to menu')))); }
  function resetCar(c) { const a = trackAt(track, c.lastS, {}); c.x = a.x; c.z = a.z; c.yaw = Math.atan2(a.tx, a.tz); c.vx = c.vz = 0; c.yawRate = 0; c.drift = false; flash('Back on the road'); }
  let msgT = 0; const flash = (t, cls = '') => { msg.textContent = t; msg.className = 'hrMsg hrShow ' + cls; msgT = 1.4; };

  /* ---------- physics */
  const tmpA = {}, tmpB = {};
  function stepPlayer(c, inp, dt) {
    const tk = track, T0 = c.team, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -Math.cos(c.yaw), rz = Math.sin(c.yaw);
    let vL = c.vx * fx + c.vz * fz, vT = c.vx * rx + c.vz * rz;
    const boosting = (c.boostT > 0) || (inp.bo && c.boost > 0.02);
    if (inp.bo && c.boostT <= 0 && c.boost > 0.02) { c.boost = Math.max(0, c.boost - 0.38 * dt); if (!c.wasBoost && audio) audio.boost(); }
    c.wasBoost = boosting; c.boostT = Math.max(0, c.boostT - dt);
    const vmax = (62 + (boosting ? 22 : 0)) * T0.top, A = (31 + (boosting ? 24 : 0)) * T0.acc;
    if (inp.thr > 0 && vL >= -0.5) vL += inp.thr * A * Math.max(0, 1 - vL / vmax) ** 0.8 * dt;
    if (inp.brk > 0) { if (vL > 0.5) vL -= 36 * inp.brk * dt; else vL -= 10 * inp.brk * dt; }
    if (!inp.thr && !inp.brk) vL -= Math.sign(vL) * Math.min(Math.abs(vL), 3.5 * dt);
    if (vL > vmax) vL -= (vL - vmax) * 1.6 * dt; vL = Math.max(vL, -14);
    // drifting
    if (inp.dr && !c.drift && Math.abs(inp.st) > 0.25 && vL > 17) { c.drift = true; c.driftDir = Math.sign(inp.st); c.driftT = 0; c.hop = 0.18; }
    if (c.drift && (!inp.dr || vL < 11)) { c.drift = false; if (c.driftT > 0.7) { c.boostT = Math.min(1.6, 0.35 + c.driftT * 0.35); flash(c.driftT > 2 ? 'Super drift boost!' : 'Drift boost!', 'hrGood'); if (audio) audio.boost(); } }
    const kv = clamp(Math.abs(vL) / 12, 0, 1) * (1 - 0.42 * clamp(Math.abs(vL) / 75, 0, 1));
    let target = inp.st * 2.05 * kv * Math.sign(vL || 1) * T0.grip;
    if (c.drift) { c.driftT += dt; target = c.driftDir * (0.75 + 0.85 * (inp.st * c.driftDir + 1) / 2) * 1.55 * kv; c.boost = Math.min(1, c.boost + dt * 0.2 * clamp(Math.abs(vT) / 7, 0.4, 1.3)); }
    c.yawRate += (target - c.yawRate) * Math.min(1, (c.drift ? 6 : 9) * dt); c.yaw += c.yawRate * dt;
    const grip = c.drift ? 1.5 : 8.5 * T0.grip; vT *= Math.exp(-grip * dt); if (c.drift) vL *= 1 - 0.05 * dt;
    const nfx = Math.sin(c.yaw), nfz = Math.cos(c.yaw), nrx = -Math.cos(c.yaw), nrz = Math.sin(c.yaw);
    c.vx = nfx * vL + nrx * vT; c.vz = nfz * vL + nrz * vT; c.x += c.vx * dt; c.z += c.vz * dt;
    c.slip = Math.abs(vT); c.v = vL; c.steerVis = inp.st; c.boosting = boosting;
    // boost pads
    pads.forEach((p) => { const ds = ((c.lastS - p.s) % tk.len + tk.len) % tk.len; if (ds < 5) { const a = trackAt(tk, p.s, tmpA), lat = (c.x - a.x) * a.nx + (c.z - a.z) * a.nz; if (Math.abs(lat - p.off) < 3 && !(c.padHit === p)) { c.padHit = p; c.boostT = Math.max(c.boostT, 1.3); if (!c.ai) { flash('Boost pad!', 'hrGood'); if (audio) audio.boost(); } } } else if (c.padHit === p && ds > 20) c.padHit = null; });
    constrain(c, dt);
  }
  function constrain(c, dt) {
    const tk = track; c.idx = trackNearest(tk, c.x, c.z, c.idx); const a = trackAt(tk, tk.S[c.idx], tmpA);
    const proj = (c.x - a.x) * a.tx + (c.z - a.z) * a.tz, s = ((tk.S[c.idx] + proj) % tk.len + tk.len) % tk.len;
    let d = (c.x - a.x) * a.nx + (c.z - a.z) * a.nz; const lim = TRACK_HALF - CAR_HALF_W;
    if (Math.abs(d) > lim) {
      const sg = Math.sign(d), pen = Math.abs(d) - lim; c.x -= a.nx * sg * pen; c.z -= a.nz * sg * pen;
      const vn = c.vx * a.nx + c.vz * a.nz; if (vn * sg > 0) { c.vx -= a.nx * vn * 1.25; c.vz -= a.nz * vn * 1.25; const hit = Math.abs(vn); c.vx *= 0.985; c.vz *= 0.985; if (!c.ai) { shake = Math.min(1, shake + hit * 0.05); if (hit > 3 && audio) audio.hit(hit * 0.05); } for (let k = 0; k < Math.min(6, hit); k++) emit(sparks, c.x + a.nx * sg * 1, city.ground.h(c.x, c.z) + 0.6, c.z + a.nz * sg * 1, c.vx * 0.3 + (Math.random() - 0.5) * 6, 2 + Math.random() * 3, c.vz * 0.3 + (Math.random() - 0.5) * 6, 0.5); }
      // steer the nose back along the wall
      const along = Math.atan2(a.tx, a.tz) + ((c.vx * a.tx + c.vz * a.tz) < 0 ? Math.PI : 0); c.yaw += angDiff(along / D2R, c.yaw / D2R) * D2R * Math.min(1, 2.5 * dt); d = sg * lim;
    }
    let ds = s - c.lastS; if (ds > tk.len / 2) ds -= tk.len; if (ds < -tk.len / 2) ds += tk.len; c.prog += ds; c.lastS = s; c.lat = d;
    const fwd = c.vx * a.tx + c.vz * a.tz; if (!c.ai) { c.wrong = fwd < -4 ? c.wrong + dt : 0; }
  }
  function stepAI(c, dt, all) {
    const tk = track, a = trackAt(tk, c.prog + 4, tmpB);
    let target = a.vp * c.skill; const dp = c.prog - player.prog;
    if (dp > 120) target *= 0.93; else if (dp < -160) target *= 1.07;
    if (c.boostT > 0) target += 14;
    c.v += clamp(target - c.v, -26 * dt, 17 * dt * Math.max(0.15, 1 - c.v / 85)); c.boostT = Math.max(0, c.boostT - dt);
    // lane choice: take the inside of corners, move round slower cars
    const ahead = trackAt(tk, c.prog + 45, tmpA); let want = clamp(Math.sign(ahead.k) * clamp(Math.abs(ahead.k) * 300, 0, 1) * 7.5 + c.lane * 0.35, -9, 9);
    for (const o of all) { if (o === c) continue; const gap = o.prog - c.prog; if (gap > 0 && gap < 22 && Math.abs((o.lat || 0) - c.laneCur) < 3.6) want = (o.lat || 0) > 0 ? (o.lat || 0) - 5.5 : (o.lat || 0) + 5.5; if (gap > 0 && gap < 7 && Math.abs((o.lat || 0) - c.laneCur) < 2.4) c.v = Math.min(c.v, (o.ai ? o.v : Math.max(0, player.v)) - 0.5); }
    c.laneT = clamp(want, -9.5, 9.5); c.laneCur += clamp(c.laneT - c.laneCur, -5 * dt, 5 * dt);
    c.prog += c.v * dt; const b = trackAt(tk, c.prog, tmpB);
    const px = b.x + b.nx * c.laneCur, pz = b.z + b.nz * c.laneCur; c.vx = (px - c.x) / Math.max(dt, 1e-4); c.vz = (pz - c.z) / Math.max(dt, 1e-4); c.x = px; c.z = pz;
    const slide = clamp(b.k * c.v * c.v * 0.0016, -0.42, 0.42); c.drift = Math.abs(slide) > 0.22; c.slip = Math.abs(slide) * 20;
    c.yaw = Math.atan2(b.tx, b.tz) + slide; c.lat = c.laneCur; c.idx = b.i; c.lastS = ((c.prog % tk.len) + tk.len) % tk.len;
    if (c.drift && Math.random() < dt * 0.6 && c.boostT <= 0) c.boostT = 0.8;
  }
  function collide(all) {
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const A = all[i], B = all[j], dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz); if (d > 4.4 || d < 1e-3) continue;
      const nx = dx / d, nz = dz / d, pen = 4.4 - d;
      if (!A.ai && B.ai) { A.x -= nx * pen; A.z -= nz * pen; const rv = (A.vx - B.vx) * nx + (A.vz - B.vz) * nz; if (rv > 0) { A.vx -= nx * rv * 0.9; A.vz -= nz * rv * 0.9; B.v = Math.max(0, B.v - rv * 0.25); B.laneCur += Math.sign((B.lat || 0) - (A.lat || 0) || 1) * 0.6; shake = Math.min(1, shake + rv * 0.04); if (audio && rv > 2) audio.hit(rv * 0.04); } }
      else if (A.ai && B.ai) { const back = A.prog < B.prog ? A : B; back.v *= 0.98; back.laneCur += (back === A ? -1 : 1) * Math.sign(nx * (back.lat || 1)) * 0.1; }
    }
  }

  /* ---------- camera, HUD, minimap */
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camYaw = 0, camUp = 3;
  function placeCamera(snap) {
    const c = player, cam = city.camera, y = city.ground.h(c.x, c.z), spd = Math.abs(c.v), dt = placeCamera.dt || 0.016;
    const vdir = Math.hypot(c.vx, c.vz) > 4 ? Math.atan2(c.vx, c.vz) : c.yaw, want = c.yaw + angDiff(vdir / D2R, c.yaw / D2R) * D2R * 0.5;
    if (snap) camYaw = want; else camYaw += angDiff(want / D2R, camYaw / D2R) * D2R * (1 - Math.exp(-dt * 7));
    const cx = Math.sin(camYaw), cz = Math.cos(camYaw);
    let back = 7.4 + spd * 0.018 + (c.boosting ? 0.8 : 0), up = 2.7, ahead = 9;
    if (camMode === 1) { back = 13; up = 5.2; ahead = 12; } if (camMode === 2) { back = -1.2; up = 1.15; ahead = 30; }
    camUp += (up - camUp) * (snap ? 1 : 1 - Math.exp(-dt * 5));
    camPos.set(c.x - cx * back, y + camUp + (c.hop || 0) * 0.5, c.z - cz * back); camLook.set(c.x + cx * ahead, y + (camMode === 2 ? 1.0 : 1.25), c.z + cz * ahead);
    const gy = city.ground.h(camPos.x, camPos.z) + 0.8; if (camPos.y < gy) camPos.y = gy;
    cam.position.copy(camPos); if (shake > 0.01) { cam.position.x += (Math.random() - 0.5) * shake * 0.6; cam.position.y += (Math.random() - 0.5) * shake * 0.4; }
    cam.lookAt(camLook);
    const fov = 64 + clamp(spd, 0, 90) * 0.17 + (c.boosting ? 9 : 0); cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix();
    city.focus.set(c.x, y, c.z);
  }
  let miniBase = null, miniTf = null;
  function drawMiniBase() {
    const tk = track; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; tk.pts.forEach(([x, z]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); });
    const s = 150 / Math.max(x1 - x0, z1 - z0), ox = 90 - (x0 + x1) / 2 * s, oz = 90 - (z0 + z1) / 2 * s; miniTf = (x, z) => [x * s + ox, z * s + oz];
    const cv = document.createElement('canvas'); cv.width = cv.height = 180; const g = cv.getContext('2d');
    g.fillStyle = 'rgba(8,18,24,.55)'; g.beginPath(); g.arc(90, 90, 88, 0, TAU); g.fill();
    g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 7; g.beginPath(); tk.pts.forEach(([x, z], i) => { const [a, b] = miniTf(x, z); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.stroke();
    g.strokeStyle = '#2b3038'; g.lineWidth = 4; g.stroke();
    const [sx, sz] = miniTf(tk.pts[0][0], tk.pts[0][1]); g.fillStyle = '#ffd34d'; g.fillRect(sx - 4, sz - 4, 8, 8);
    // the Assembly as a landmark
    const [ax, az] = miniTf(0, 0); if (ax > 0 && ax < 180) { g.fillStyle = '#e2a83c'; g.beginPath(); g.arc(ax, az, 4, 0, TAU); g.fill(); }
    miniBase = cv;
  }
  function drawMini() { const g = mini.getContext('2d'); g.clearRect(0, 0, 180, 180); g.drawImage(miniBase, 0, 0); cars.slice().reverse().forEach((c) => { const [a, b] = miniTf(c.x, c.z); g.fillStyle = c.team.color; g.strokeStyle = '#fff'; g.lineWidth = c.ai ? 1.5 : 3; g.beginPath(); g.arc(a, b, c.ai ? 4.2 : 6, 0, TAU); g.fill(); g.stroke(); }); }
  const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : (n % 10 < 4 ? n % 10 : 0)] || 'th');
  function hudUpdate() {
    const L = track.len, sorted = cars.slice().sort((a, b) => (b.finished - a.finished) || (a.finished && b.finished ? a.finishT - b.finishT : b.prog - a.prog)); const pos = sorted.indexOf(player) + 1;
    posEl.innerHTML = `<b>${pos}</b><span>${ord(pos).replace(/\d+/, '').toUpperCase()}</span><small>/${cars.length}</small>`;
    const lap = clamp(Math.floor(Math.max(0, player.prog) / L) + 1, 1, sel.laps); lapEl.textContent = 'LAP ' + lap + '/' + sel.laps;
    timeEl.textContent = fmtT(raceT); bestEl.textContent = 'BEST ' + fmtT(player.bestLap);
    spdEl.textContent = String(Math.round(Math.abs(player.v) * 3.6)); boostBar.firstChild.style.width = (player.boost * 100).toFixed(0) + '%'; boostBar.classList.toggle('hrBoostOn', !!player.boosting);
    lines.style.opacity = player.boosting ? String(clamp((player.v - 40) / 30, 0, 1)) : '0';
    drawMini();
  }

  /* ---------- per-frame */
  function frame() {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const now = performance.now(), dtR = Math.min(0.06, (now - lastFrame) / 1000); lastFrame = now;
    if (!city || state === 'menu' && !cars.length) { if (city && state === 'menu') { city.update(dtR); city.render(); } return; }
    if (paused || document.hidden) return;
    if (state === 'count') {
      countT -= dtR; const n = Math.ceil(countT - 0.6);
      lights.forEach((m, i) => { m.emissiveIntensity = countT < 0.6 ? 0 : (3.6 - countT) > i * 0.6 ? 3 : 0; m.emissive.set(countT < 0.6 ? 0x22ff44 : 0xff2020); });
      if (n !== frame.lastN) { frame.lastN = n; if (n > 0 && n <= 3) { count.textContent = String(n); count.className = 'hrCount hrShow'; audio && audio.beep(440, 0.25); } }
      if (countT <= 0.6) { count.textContent = 'GO!'; count.className = 'hrCount hrShow hrGoTxt'; audio && audio.beep(880, 0.5); state = 'race'; lights.forEach((m) => { m.emissive.set(0x22ff44); m.emissiveIntensity = 3; }); setTimeout(() => { count.className = 'hrCount'; lights.forEach((m) => m.emissiveIntensity = 0); }, 900); }
    }
    acc += dtR; const h1 = 1 / 120; let steps = 0;
    const inp = state === 'race' ? readInput() : { thr: 0, brk: 1, st: 0, dr: false, bo: false };
    while (acc >= h1 && steps < 10) { acc -= h1; steps++;
      if (state === 'race' || state === 'done') {
        raceT += state === 'race' ? h1 : 0;
        cars.forEach((c) => { if (c.ai) { if (c.finished) { c.v = Math.max(18, c.v - 6 * h1); } stepAI(c, h1, cars); } else stepPlayer(c, c.finished ? { thr: 0.3, brk: 0, st: autoSteer(c), dr: false, bo: false } : inp, h1); });
        collide(cars);
        cars.forEach((c) => { const L = track.len, lapsDone = Math.floor(c.prog / L); if (!c.lapsSeen) c.lapsSeen = 0; if (lapsDone > c.lapsSeen && c.prog > 0) { c.lapsSeen = lapsDone; const lt = raceT - c.lapStart; c.lapStart = raceT; if (lt < c.bestLap) c.bestLap = lt; if (!c.ai) { if (lapsDone === sel.laps - 1 && sel.laps > 1) flash('Final lap!', 'hrGood'); else if (lapsDone < sel.laps) flash('Lap ' + fmtT(lt)); } if (lapsDone >= sel.laps && !c.finished) { c.finished = true; c.finishT = raceT; if (!c.ai) finish(); } } });
      }
    }
    // visuals
    cars.forEach((c) => {
      const y = city.ground.h(c.x, c.z), m = c.model, u = m.userData; m.position.set(c.x, y + 0.02 + (c.hop || 0), c.z); m.rotation.y = c.yaw; if (c.hop) c.hop = Math.max(0, c.hop - dtR * 0.9);
      const lat = c.ai ? (c.drift ? Math.sign(c.yaw) * 0.04 : 0) : clamp(c.yawRate * c.v * 0.0035, -0.09, 0.09); u.body.rotation.z += (-lat - u.body.rotation.z) * 0.2;
      u.wheels.forEach((w) => { c.wheelSpin = (c.wheelSpin || 0) + c.v * dtR / 0.36 / 4; w.spin.rotation.x = c.wheelSpin; if (w.front) w.w.rotation.y = (c.ai ? clamp(track.K[c.idx] * 40, -0.4, 0.4) : c.steerVis * 0.45); });
      u.flames.forEach((f) => { f.visible = !!(c.boosting || c.boostT > 0); f.scale.set(1, 0.7 + Math.random() * 0.6, 1); });
      u.tail.emissiveIntensity = (!c.ai && inp.brk > 0) ? 3.5 : 1.2 + city.night * 1.5;
      if ((c.drift && Math.abs(c.v) > 12) || c.slip > 6) { const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -Math.cos(c.yaw), rz = Math.sin(c.yaw); for (const sd of [-1, 1]) { const wx = c.x - fx * 1.4 + rx * sd * 0.92, wz = c.z - fz * 1.4 + rz * sd * 0.92; if (Math.random() < 0.7) emit(smoke, wx, y + 0.3, wz, (Math.random() - 0.5) * 2 - c.vx * 0.1, 0.5, (Math.random() - 0.5) * 2 - c.vz * 0.1, 1.2); if (!c.lastSkid || Math.hypot(wx - c.lastSkid[sd + 1], wz - c.lastSkid[sd + 2]) > 0.8) { addSkid(wx, wz, c.yaw); } } c.lastSkid = [c.x - fx * 1.4 - rx * 0.92, c.z - fz * 1.4 - rz * 0.92, c.x - fx * 1.4 + rx * 0.92, c.z - fz * 1.4 + rz * 0.92]; }
    });
    stepParticles(smoke, dtR, 1.2, 1.2); stepParticles(sparks, dtR, 0.5, -1); shake *= Math.exp(-6 * dtR);
    if (city.padTex) city.padTex.offset.y = (city.padTex.offset.y - dtR * 1.5) % 1;
    if (player.wrong > 1.2 && state === 'race') { msg.textContent = 'WRONG WAY'; msg.className = 'hrMsg hrShow hrBad'; msgT = 0.3; }
    msgT -= dtR; if (msgT <= 0) msg.classList.remove('hrShow');
    if (audio) { const g = [0, 15, 26, 37, 49, 62, 100]; let gi = 1; while (gi < 6 && Math.abs(player.v) > g[gi]) gi++; const rpm = clamp((Math.abs(player.v) - g[gi - 1]) / (g[gi] - g[gi - 1]), 0, 1); audio.engine(0.2 + rpm * 0.8, state === 'race' ? inp.thr : 0.2, player.boosting ? 1 : 0); audio.squeal(player.drift ? 1 : clamp((player.slip - 4) / 8, 0, 0.7)); }
    if (city.headlight) city.headlight.intensity = 260 * smooth(0.15, 0.6, city.night || 0);
    city.update(dtR); placeCamera.dt = dtR; placeCamera(false); city.render(); hudUpdate();
  }
  function autoSteer(c) { const a = trackAt(track, c.prog + 14, tmpA); const want = Math.atan2(a.x - c.x, a.z - c.z); return clamp(angDiff(want / D2R, c.yaw / D2R) / 25, -1, 1); }
  function finish() {
    state = 'done'; const best = +localStorage.getItem(bestKey()) || Infinity; if (player.bestLap < best) try { localStorage.setItem(bestKey(), String(player.bestLap)); } catch (e) {}
    setTimeout(() => {
      if (!alive) return; if (audio) audio.music(false);
      const L = track.len, sorted = cars.slice().sort((a, b) => (b.finished - a.finished) || (a.finished && b.finished ? a.finishT - b.finishT : b.prog - a.prog));
      const pos = sorted.indexOf(player) + 1; state = 'results';
      menu.innerHTML = ''; menu.hidden = false; pad.hidden = true;
      const rows = sorted.map((c, i) => el('tr', { class: c === player ? 'hrMe' : '' }, el('td', null, String(i + 1)), el('td', null, el('i', { style: `background:${c.team.color}` }), c.team.car), el('td', null, c.team.name), el('td', null, c.finished ? fmtT(c.finishT) : '+' + Math.max(0, Math.ceil((sel.laps * L - c.prog) / L)) + ' lap'), el('td', null, isFinite(c.bestLap) ? fmtT(c.bestLap) : '')));
      menu.append(el('div', { class: 'hrMenuIn' }, el('div', { class: 'hrLogo' }, el('small', null, TRACKS[sel.track].name), el('h1', null, pos === 1 ? 'You win!' : ord(pos) + ' place')),
        el('table', { class: 'hrResults' }, el('thead', null, el('tr', null, ...['Pos', 'Car', 'Team', 'Time', 'Best lap'].map((t) => el('th', null, t)))), el('tbody', null, ...rows)),
        el('p', { class: 'hrKeysHelp' }, 'Your best lap on this circuit: ' + fmtT(Math.min(best, player.bestLap))),
        el('div', { class: 'hrGo' }, el('button', { type: 'button', class: 'hrStart', onclick: startRace }, 'Race again'), el('button', { type: 'button', class: 'hrBack', onclick: renderMenu }, 'Change circuit'), el('a', { class: 'hrBack', href: '#/hirakhand' }, 'City view'))));
    }, 2600);
  }

  // menu backdrop: the city behind the menu, slowly orbiting the start
  const ro = new ResizeObserver(() => { if (city) city.resize(stage.clientWidth, stage.clientHeight); }); ro.observe(stage);
  renderMenu();
  setTimeout(() => { if (!alive) return; try { ensureWorld(); city.setHour(TRACKS[sel.track].hour); } catch (e) { console.error(e); menu.prepend(el('p', { class: 'hrKeysHelp' }, 'Your browser could not start 3D graphics.')); return; } menuCam(); }, 80);
  function menuCam() { if (!alive) return; if (state === 'menu' && city && !cars.length) { const t = performance.now() / 1000, a = trackAt(track, 0, {}), r = 60; city.camera.position.set(a.x + Math.sin(t * 0.12) * r, city.ground.h(a.x, a.z) + 22, a.z + Math.cos(t * 0.12) * r); city.camera.lookAt(a.x, city.ground.h(a.x, a.z) + 4, a.z); city.focus.set(a.x, 0, a.z); } setTimeout(menuCam, 30); }
  lastFrame = performance.now(); frame();
  return {
    destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); if (audio) audio.close(); if (city) city.destroy(); root.innerHTML = ''; },
    _debug: () => ({ state, player, cars, track, city })
  };
}

export { mountCity, mountRace, createCity };

export function __test(canvas, o = {}) {
  const t0 = performance.now();
  const city = createCity(canvas, { hour: o.hour == null ? 16.5 : o.hour, preserve: true, quality: { shadows: o.shadows !== false, bloom: o.bloom !== false } });
  const t1 = performance.now();
  city.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  const c = o.cam || [900, 520, 1300], l = o.look || [0, 40, 0];
  city.camera.position.set(...c); city.camera.lookAt(...l); city.focus.set(l[0], 0, l[2]);
  for (let i = 0; i < (o.steps || 3); i++) city.update(0.5);
  city.render();
  return { build: Math.round(t1 - t0), render: Math.round(performance.now() - t1), trees: city.treeCount, lamps: city.lampCount, traffic: city.trafficCount, buildings: city.buildings.length, tris: city.renderer.info.render.triangles, calls: city.renderer.info.render.calls };
}
