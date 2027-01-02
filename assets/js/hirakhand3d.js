const {aircraftLibrary,fleet:regionalFleet}=await import(window.KoshalAircraftURL||new URL('./aircraft.js?v=7',import.meta.url).href);
const fleet=[...regionalFleet,{...regionalFleet[5],key:'air7',name:'Air 7',color:'#171c25'}];
/* Hirakhand City in 3D, and Hira Rush: an arcade street race through it.
 * Original, procedural three.js scene for the Koshal portal. The layout follows the portal's own
 * capital master plan: a civic centre around a public garden, an inner and an outer ring road,
 * twelve radial boulevards, garden neighbourhoods, Central station on the bullet train, the
 * northeast airport, the university and health quarter and the blue-green corridor in the south.
 * Ground: SRTM elevation of the site (21.055 N, 83.459 E) from Terrain Tiles on AWS.
 * Buildings, landmarks, vehicles and the game are interpretive concepts, not approved designs.
 */
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass, Pass, FullScreenQuad } from 'three/addons/postfx.js';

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
// One alignment for the road mesh, intersections, metro, lanes and race routes.
// The curves flatten at the two shores and at the 210-degree junction.
function lakeRadius(r,a){
  const d=angDiff(a,210);
  if(d<=-18 || d>=27)return r;
  const weight=smooth(0,1,Math.min(d+18,27-d)/18);
  const target=r===R.l1?640:r===R.l2?1090:r===R.l3?1150:r;
  return lerp(r,target,weight);
}
function ringPose(r,a,offset=0){
  const [x,z]=polar(lakeRadius(r,a),a);
  const next=polar(lakeRadius(r,a+.01),a+.01);
  const yaw=Math.atan2(next[0]-x,next[1]-z);
  return [x+offset*Math.cos(yaw),z-offset*Math.sin(yaw),yaw];
}
const canalR=805, canalStart=237, canalEnd=345, canalWidth=24; // the city canal runs on round the west and north-west for the water metro
function westCanal(x,z,m=0){
  if(x>0)return false;
  const a=bearingOf(x,z),pad=m/canalR/D2R;
  return Math.abs(Math.hypot(x,z)-canalR)<=canalWidth+m && a>=canalStart-pad && a<=canalEnd+pad;
}
function ringPts(r, step, a0 = 0, a1 = 360) { const n = Math.max(8, Math.round(Math.abs(a1 - a0) * D2R * r / step)), o = []; for (let i = 0; i <= n; i++) { const a=a0+(a1-a0)*i/n; o.push(polar(lakeRadius(r,a),a)); } if (a0 === 0 && a1 === 360) o.pop(); return o; }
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
  // the airport is graded flat: runways, aprons and terminals need level ground
  { const ci = Math.round((AIRPORT.cta[1] + half) / step) * n + Math.round((AIRPORT.cta[0] + half) / step), lvl = g[ci];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const d = airD(-half + c * step, -half + r * step), w = 1 - smooth(0, 320, d); if (w > 0) g[r * n + c] = lerp(g[r * n + c], lvl, w);
    } }
  const sample = (arr, x, z) => {
    const fx = clamp((x + half) / step, 0, n - 1.001), fz = clamp((z + half) / step, 0, n - 1.001);
    const c = Math.floor(fx), r = Math.floor(fz), tx = fx - c, tz = fz - r, i = r * n + c;
    // the same two triangles per cell as the terrain mesh, so roads and buildings sit exactly on the ground
    const A = arr[i], B = arr[i + n], C = arr[i + n + 1], Dd = arr[i + 1];
    return tx + tz <= 1 ? A + (Dd - A) * tx + (B - A) * tz : C + (B - C) * (1 - tx) + (Dd - C) * (1 - tz);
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
  // Natural ground: one palette of grass, dry grass and soil blended by smooth noise, so no area reads as a
  // pasted-on patch. Farm plots appear only out in the countryside, in muted tones and soft-edged.
  const land = canvasTex(S, S, (g) => {
    const N = 512, img = g.createImageData(N, N), hsh = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      return (hsh(xi, yi) * (1 - u) + hsh(xi + 1, yi) * u) * (1 - v) + (hsh(xi, yi + 1) * (1 - u) + hsh(xi + 1, yi + 1) * u) * v; };
    const fbm = (x, y) => { let a = 0, f = 1, w = 0.5; for (let o = 0; o < 5; o++) { a += w * vn(x * f, y * f); f *= 2.03; w *= 0.5; } return a; };
    const GR = [126, 152, 82], DRY = [160, 160, 100], SOIL = [158, 138, 102], DK = [104, 132, 70];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = fbm(x / 46, y / 46), b = fbm(x / 13 + 40, y / 13 + 9), c = fbm(x / 90 + 7, y / 90 + 3);
      const t1 = Math.min(1, Math.max(0, (a - 0.38) * 2.4)), t2 = Math.min(1, Math.max(0, (c - 0.5) * 3)), t3 = Math.min(1, Math.max(0, (0.42 - b) * 3));
      const k = (y * N + x) * 4; for (let ch = 0; ch < 3; ch++) { let v = GR[ch] + (DRY[ch] - GR[ch]) * t1; v += (SOIL[ch] - v) * t2 * 0.55; v += (DK[ch] - v) * t3 * 0.5; img.data[k + ch] = v + (b - 0.5) * 10; } img.data[k + 3] = 255; }
    const cv = document.createElement('canvas'); cv.width = cv.height = N; cv.getContext('2d').putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true; g.drawImage(cv, 0, 0, S, S);
    // farm plots out in the countryside only, soft and in the same family of colours
    const cols = ['rgba(176,160,104,.32)', 'rgba(150,158,92,.3)', 'rgba(128,150,82,.3)', 'rgba(168,146,104,.28)', 'rgba(140,156,90,.3)'];
    const [ox, oy] = toPx(0, 0);
    for (let i = 0; i < 7000; i++) {
      const cx = rnd() * S, cy = rnd() * S, d = Math.hypot(cx - ox, cy - oy) / px; if (d < R.outer + 1500) continue;
      const w = 8 + rnd() * 22, hgt = 6 + rnd() * 16, a = (rnd() - 0.5) * 0.4 + (cx > S / 2 ? 0.2 : -0.1);
      g.save(); g.translate(cx, cy); g.rotate(a); g.globalAlpha = Math.min(1, (d - R.outer - 1500) / 900); g.fillStyle = cols[(rnd() * cols.length) | 0]; g.fillRect(-w / 2, -hgt / 2, w, hgt); g.restore();
    }
    g.globalAlpha = 1;
    // tree groves and villages
    for (let i = 0; i < 900; i++) { const cx = rnd() * S, cy = rnd() * S; g.fillStyle = 'rgba(70,95,45,.55)'; g.beginPath(); g.arc(cx, cy, 2 + rnd() * 7, 0, TAU); g.fill(); }
    // the city's graded ground
    const [cx, cy] = toPx(0, 0);
    let gr = g.createRadialGradient(cx, cy, 0, cx, cy, (R.outer + 700) * px);
    gr.addColorStop(0, 'rgba(128,160,90,.75)'); gr.addColorStop((R.outer + 100) / (R.outer + 700), 'rgba(132,160,92,.6)'); gr.addColorStop(1, 'rgba(132,160,92,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, (R.outer + 700) * px, 0, TAU); g.fill();
    // blue-green corridor: lush band
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [w, al] of [[420, 0.18], [330, 0.25], [250, 0.4]]) { g.strokeStyle = `rgba(110,150,76,${al})`; g.lineWidth = w * px; g.beginPath(); CORRIDOR().forEach((p, i) => { const q = toPx(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); }
    // airport grass
    for (const [m, al] of [[190, 0.25], [160, 0.45], [120, 1]]) { g.fillStyle = `rgba(142,164,98,${al})`; g.beginPath(); airOutline(m).forEach(([x, z], i) => { const q = toPx(x, z); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.fill(); }
    // the canal to the Mahanadi
    for (const [w, al] of [[200, 0.2], [140, 0.4]]) { g.strokeStyle = `rgba(110,150,76,${al})`; g.lineWidth = w * px; g.beginPath(); CANAL().forEach((p, i) => { const q = toPx(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); }
    for (const C of [BRANCH().main, BRANCH().arm]) for (const [w, al] of [[160, 0.2], [124, 0.45]]) { g.strokeStyle = `rgba(128,156,88,${al})`; g.lineWidth = w * px; g.beginPath(); C.forEach((p, i) => { const q = toPx(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); }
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
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      if (Math.hypot(nx, ny, nz) < 1e-9) { // a quad with a collapsed edge: take the normal from its diagonals instead
        const px = c[0] - a[0], py = c[1] - a[1], pz = c[2] - a[2], qx = d[0] - b[0], qy = d[1] - b[1], qz = d[2] - b[2];
        nx = py * qz - pz * qy; ny = pz * qx - px * qz; nz = px * qy - py * qx;
      }
      const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; // no area at all: draw nothing, a zero normal breaks the lighting
      nx /= l; ny /= l; nz /= l;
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
  qbez([-245, 1100], [-15, 1170], p(376, 590), 24, o); qbez(p(376, 590), p(441, 558), p(518, 574), 16, o);
  qbez(p(518, 574), p(689, 658), p(840, 529), 24, o);
  return resample(o, 10, false);
})()); })();
// The first ring encloses the original civic gardens. Westward cross-sections
// continue the river basin under the outer ring, skirting the botanical garden.
const shore=192, sweep=45, axis=shore+sweep/2;
const eastBank=-polar(R.outer,shore)[0], westBank=-polar(R.outer,shore+sweep)[0];
const bayTip=2970, slices=480, dxBay=(bayTip-eastBank)/slices;
const bay=(()=>{
  const rows=[];
  function ripple(w,phase){
    let v=0;
    for(let i=0;i<6;i++)v+=Math.sin(w*.017*2**i+phase*i+phase)*.49**i;
    return v;
  }
  for(let i=0;i<=slices;i++){
    const w=eastBank+i*dxBay, fade=smooth(eastBank,eastBank+170,w);
    const end=smooth(2370,bayTip,w);
    const north=w<=westBank?Math.sqrt(R.outer**2-w*w):
      lerp(659,855,smooth(westBank,1610,w))+23*ripple(w,1.7)*smooth(westBank,1200,w);
    const low=lerp(north,1160,end);
    const high=lerp(lerp(low,1280+32*ripple(w,3),fade),1160,end);
    rows.push([low,high,smooth(1210,1570,w)*(1-end)*(1+.12*ripple(w,5))]);
  }
  // Broaden the far shore beyond the botanical garden while keeping its
  // access road and the existing beach on the north bank clear.
  return rows.map(([lo,hi,k],i)=>{
    const w=eastBank+i*dxBay;
    return [lo,hi+k*(195+80*Math.sin(w*.012)+55*ripple(w,2))];
  });
})();
function bankAt(w,side){
  const u=clamp((w-eastBank)/dxBay,0,slices),i=Math.min(slices-1,Math.floor(u));
  return lerp(bay[i][side],bay[i+1][side],u-i);
}
const LAKE={c:[-1380,(bankAt(1380,0)+bankAt(1380,1))/2],ry:(bankAt(1380,1)-bankAt(1380,0))/2,rot:0};
function inLake(x,z,m=0){
  if(westCanal(x,z,m))return true;
  const w=-x;
  if(w>=eastBank-m && w<=bayTip+m && z>=bankAt(w,0)-m && z<=bankAt(w,1)+m)return true;
  const r=Math.hypot(x,z);
  if(r<R.inner-m || r>R.outer+m)return false;
  const angle=Math.abs(angDiff(bearingOf(x,z),axis))-sweep/2;
  return angle<90 && r*Math.sin(angle*D2R)<=m;
}
function baySurface(h,side=null){
  const rows=side===null?52:6;
  const g=new THREE.PlaneGeometry(1,1,slices,rows).rotateX(-Math.PI/2);
  const p=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<=slices;i++){
    const w=eastBank+i*dxBay,[lo,hi]=bay[i];
    for(let j=0;j<=rows;j++){
      const t=j/rows,k=j*(slices+1)+slices-i;
      let z=lerp(lo,hi,t),y=-1.5;
      if(side!==null){
        const width=(side?43:68)*smooth(side?eastBank:westBank,side?480:1300,w)*(1-smooth(2400,bayTip,w));
        z=bay[i][side]+(side?1:-1)*(width*t-1);
        y=lerp(-1.54,.44,smooth(0,.33,t));
      }
      p.setXYZ(k,-w,h(-w,z)+y,z);uv.setXY(k,w/12,z/12);
    }
  }
  g.computeVertexNormals();
  return g;
}
// RingGeometry's local angle runs counterclockwise from east after rotation.
function sector(inner,outer,start,span,segments,rows,height) {
  const mesh=new THREE.RingGeometry(inner,outer,segments,rows,(90-start-span)*D2R,span*D2R);
  mesh.rotateX(-Math.PI/2);
  const p=mesh.attributes.position;
  for(let i=0;i<p.count;i++) p.setY(i,height(p.getX(i),p.getZ(i)));
  return mesh;
}
const RIVER_HALF = 47.5, WATER_DROP = 1.5;
// Airport: terminals round a central loop road; plan drawn as the Saptapari motif of the Koshal emblem.
// u points northeast (away from the city), v southeast. cta = centre of the terminal area.
// The airport is laid out in its own frame (a away from the city, b across) and then drawn at AIR_S of that size,
// shrunk towards its edge nearest the city, so it reads as a part of the capital and not a second city. atRaw keeps
// the full-size frame for the paddy fields and their canal behind it, which stay where they were.
const AIR_S = 0.7;
const AIRPORT = (() => { const u = [Math.SQRT1_2, -Math.SQRT1_2], v = [Math.SQRT1_2, Math.SQRT1_2], cta0 = polar(2500, 45), k = 680 * (1 - AIR_S), cta = [cta0[0] - u[0] * k, cta0[1] - u[1] * k];
  const atRaw = (a, b) => [cta0[0] + u[0] * a + v[0] * b, cta0[1] + u[1] * a + v[1] * b], at = (a, b) => [cta[0] + (u[0] * a + v[0] * b) * AIR_S, cta[1] + (u[1] * a + v[1] * b) * AIR_S];
  return { u, v, cta, cta0, at, atRaw, S: AIR_S, term: cta, c: at(300, 0), halfU: 900 * AIR_S, halfV: 1700 * AIR_S, rw: [at(720, 0), at(1100, 0)], len: 3000 * AIR_S }; })();
// The airport grounds are a half-round: straight along the far side of the runways, curved towards the city, so the
// corners nearest the city are free for homes. airD is roughly the distance outside that boundary (negative inside).
const AIR_D = { back: 900 * AIR_S, sb: 1700 * AIR_S, sa: 1880 * AIR_S };
function airD(x, z) { const dx = x - AIRPORT.c[0], dz = z - AIRPORT.c[1], a = dx * AIRPORT.u[0] + dz * AIRPORT.u[1], b = dx * AIRPORT.v[0] + dz * AIRPORT.v[1];
  return Math.max(a - AIR_D.back, (Math.hypot(b / AIR_D.sb, (AIR_D.back - a) / AIR_D.sa) - 1) * 1790 * AIR_S); }
function airOutline(m = 0, n = 90) { const o = [], C = AIRPORT.c, U = AIRPORT.u, V = AIRPORT.v, P = (a, b) => [C[0] + U[0] * a + V[0] * b, C[1] + U[1] * a + V[1] * b];
  for (let i = 0; i <= n; i++) { const t = i / n * Math.PI; o.push(P(AIR_D.back - (AIR_D.sa + m) * Math.sin(t), (AIR_D.sb + m) * Math.cos(t))); }
  o.push(P(AIR_D.back + m, -(AIR_D.sb + m)), P(AIR_D.back + m, AIR_D.sb + m)); return o; }
// canal from the east end of the blue-green corridor towards the Mahanadi, for the ferry to Sambalpur and Sonepur
const CANAL = (() => { let cache = null; return () => cache || (cache = (() => { const o = []; qbez(PLAN(840, 529), [3300, 520], [4300, 560], 20, o); o.push([6300, 600]); return resample(o, 10, false); })()); })();
const canalDist = (x, z) => (x < 2300 || z < 300 || z > 1000) ? 1e9 : distToPolyline(x, z, CANAL());
// The paddy canal: leaves the main canal northwards, passes under the east expressway, runs up the east side of
// the airport and along the back of the paddy fields; a short arm ends at a boat stop by the airport fence.
// Same water level and stone banks as the main canal, so the two read as one network.
const BRANCH = (() => { let cache = null; return () => cache || (cache = (() => { const Cn = CANAL(); let s = Cn[0]; for (const p of Cn) if (Math.abs(p[0] - 3360) < Math.abs(s[0] - 3360)) s = p;
  const L = (x, z) => AIRPORT.atRaw(-z, x), o = [];
  qbez([s[0], s[1]], [3360, s[1] - 400], L(2080, -300), 30, o); o.push(L(2080, -1250)); qbez(L(2080, -1250), L(2080, -1450), L(1880, -1450), 12, o); o.push(L(-1600, -1450));
  return { main: resample(o, 8, false), arm: resample([L(0, -1450), L(0, -1300)], 8, false), start: s }; })()); })();
const branchDist = (x, z) => { if (x < 1100 || x > 4300 || z > 900 || z < -4300) return 1e9; const B = BRANCH(); return Math.min(distToPolyline(x, z, B.main), distToPolyline(x, z, B.arm)); };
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
  qbez(p(646, 352), [1475, -1475], AIRPORT.at(-200, 0), 30, o); o.push(AIRPORT.at(-30, 0));
  return resample(o, 12, false);
})()); })();
const HIGHWAYS = [
  { id: 'n', name: 'To Bargarh', pts: [polar(R.outer, 0), polar(6500, 0)] },
  { id: 's', name: 'To Balangir', pts: [polar(R.outer, 180), polar(6500, 180)] },
  { id: 'e', name: 'East-west expressway to Sonepur and Boudh', pts: [polar(R.outer, 90), PLAN(834, 390), [6500, 420]] },
  { id: 'w', name: 'East-west expressway', pts: [polar(R.outer, 270), PLAN(-6, 374), [-6500, -5]] },
  { id: 'ne', name: 'Airport road', pts: [polar(R.outer, 45), AIRPORT.at(-184, 0)] }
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
  if (canalDist(x, z) < 30 - m) return true;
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
// Four water courts on the Assembly's upper terrace. Local seed keeps the city layout stable.
function assemblyGardens(city, hall, base) {
  const { Q, camera, renderer, scene } = city, random = rng(818);
  const bronze = new THREE.MeshStandardMaterial({ color: 0x966242, metalness: .72, roughness: .38 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffbc53, metalness: .65, roughness: .28 });
  const lamps = new THREE.MeshStandardMaterial({ color: 0xffdc95, emissive: 0xff962f });
  const stone = canvasTex(256, 128, g => {
    g.fillStyle = '#653631'; g.fillRect(0, 0, 256, 128);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) {
      g.fillStyle = 'hsl(18,44%,' + (42 + random()*15) + '%)';
      g.fillRect(i*64 + (j%2)*32, j*16, 63, 15);
    }
    speckle(g, 256, 128, 4800, ['#33190933','#ffebca44'], 1.3, random);
  });
  stone.repeat.set(28, 1);
  const masonry = new THREE.MeshStandardMaterial({map:stone, bumpMap:stone, bumpScale:.08});
  const podium = hall.children.slice(0, 3);
  // Cylinders use separate material groups for the wall and both caps.
  podium.forEach(m => m.material = [masonry, city.mats.laterite, city.mats.laterite]);
  const garden = new THREE.Group();
  garden.position.y = base;
  hall.add(garden);
  function batch(geo, mat, poses) {
    const mesh = new THREE.InstancedMesh(geo, mat, poses.length);
    poses.forEach(([x,y,z,a=0], i) => mesh.setMatrixAt(i,
      new THREE.Matrix4().makeRotationY(a).setPosition(x,y,z)));
    garden.add(mesh);
    return mesh;
  }

  // Model one elephant facing +Z. Merge by metal before instancing pairs.
  const body = [], trim = [];
  function oval(x,y,z,w,h,d,tilt=0,parts=body) {
    parts.push(new THREE.SphereGeometry(1,18,12).scale(w,h,d).rotateX(tilt).translate(x,y,z));
  }
  oval(0,6,0,3,3.4,4.7);
  oval(0,7.3,3.6,2.55,2.7,2.5);
  for (const s of [-1,1]) {
    oval(s*2.25,7,3.3,1.45,2.25,.62,.25);
    oval(s*1.46,7.7,5.53,.22,.22,.18,0,trim);
    for (const z of [-2.55,2.45]) {
      body.push(new THREE.CylinderGeometry(1.22,.95,5,14).translate(s*1.57,2.5,z));
      trim.push(new THREE.CylinderGeometry(1.05,1.05,.38,16).translate(s*1.57,.67,z));
    }
    trim.push(new THREE.ConeGeometry(.36,3.4,16).rotateX(1.37).translate(s*1.18,6,6.9));
  }
  const curve = new THREE.CatmullRomCurve3([[0,7,5],[0,5,6.25],[0,3,7],[0,3,8],[0,4,8.3]].map(p=>new THREE.Vector3(...p)));
  for(let i=0;i<=28;i++){
    const p=curve.getPoint(i/28), r=1.04-.65*i/28;
    oval(p.x,p.y,p.z,r,r,r);
  }
  oval(0,8.9,4.96,.61,.85,.22,.58,trim);
  const guards=[], basins=[], plants=[], trunks=[], lights=[];
  for(let k=0;k<4;k++){
    const a=(45+k*90)*D2R;
    const pose=(r,y,t)=>[r*Math.sin(t),y,r*Math.cos(t),t];
    basins.push(pose(101,0,a));
    for(const side of [-1,1]){
      guards.push(pose(101,2,a+side*.218));
      for(let j=0;j<4;j++){
        const t=a+side*(.33+j*.074);
        trunks.push(pose(108,2.5,t));
        for(let n=0;n<3;n++) plants.push(pose(108,7.4,t).map((v,i)=>i===3?v+n*Math.PI/3:v));
      }
    }
    for(let j=0;j<32;j++){
      const [x,,z]=basins[k], t=j*TAU/32;
      lights.push([x+14.6*Math.sin(t),.76,z+14.6*Math.cos(t)]);
    }
  }
  batch(mergeGeometries(body), bronze, guards);
  batch(mergeGeometries(trim), gold, guards);
  batch(new THREE.CylinderGeometry(6,6.7,2,32).translate(0,-1,0),city.mats.laterite,guards);
  const rims=batch(new THREE.CylinderGeometry(15.2,15.5,.7,80).translate(0,.35,0),city.mats.marble,basins);
  batch(new THREE.SphereGeometry(.31,8,6),lamps,lights);
  batch(new THREE.TorusGeometry(85.9,.24,6,128).rotateX(Math.PI/2),lamps,[[0,25.22,0]]);
  const crown=canvasTex(256,256,g=>{
    for(let i=0;i<1250;i++){
      const a=random()*TAU,r=Math.sqrt(random())*110;
      g.fillStyle=['#194931','#337240','#689642','#a2b650'][i%4];
      g.beginPath(); g.ellipse(128+r*Math.cos(a),128+r*Math.sin(a),11,4,a,0,TAU); g.fill();
    }
  },{clamp:true});
  batch(new THREE.CylinderGeometry(.24,.48,5,8),bronze,trunks);
  batch(new THREE.PlaneGeometry(8,8),new THREE.MeshStandardMaterial({
    map:crown,side:THREE.DoubleSide,alphaTest:.48,roughness:1
  }),plants);
  garden.traverse(m=>{if(m.isMesh) m.castShadow=m.receiveShadow=Q.shadows;});
  const level=base+.73;
  const water=new THREE.MeshStandardMaterial({color:0x167a80,roughness:.18,metalness:.34});
  const surface=batch(new THREE.CircleGeometry(14,80).rotateX(-Math.PI/2).translate(0,.73,0),water,basins);
  (city.nightHooks ||= []).push(n=>lamps.emissiveIntensity=.08+5*n);
  if(Q.low || city.raceTrack) return;

  // Render only the architecture above the waterline from a reflected viewpoint.
  const reflection=new THREE.Scene(), eye=new THREE.PerspectiveCamera();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0,1,0), -level);
  const proxy=hall.clone();
  proxy.children.slice(0,3).forEach(m=>m.visible=false);
  const reflectedGarden=proxy.children.at(-1);
  for (const mesh of [surface,rims]) {
    reflectedGarden.children[garden.children.indexOf(mesh)].visible=false;
  }
  const sun=new THREE.DirectionalLight(), hemi=new THREE.HemisphereLight();
  reflection.add(proxy,sun,hemi);
  const rt=new THREE.WebGLRenderTarget(512,512,{type:THREE.HalfFloatType});
  const clock={value:0}, tint={value:scene.fog.color};
  const mirror=new THREE.ShaderMaterial({
    uniforms:{image:{value:rt.texture},clock},
    vertexShader:`varying vec4 clip; varying vec3 world;
      void main(){
        vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
        world=p.xyz; gl_Position=clip=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`uniform sampler2D image; uniform float clock;
      varying vec4 clip; varying vec3 world;
      void main(){
        vec2 uv=clip.xy/clip.w*vec2(-.5,.5)+.5;
        uv.y+=.002*sin(world.x*3.+clock)*sin(world.z*4.-clock);
        vec3 c=texture2D(image,uv).rgb;
        float f=abs(normalize(cameraPosition-world).y);
        gl_FragColor=vec4(mix(c,vec3(.012,.125,.14),.19+.58*f),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  // Integrate density from each pool up the view ray through a shallow mist volume.
  const mist=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock,tint},
    vertexShader:`varying vec3 world; varying vec3 localPos;
      void main(){
        vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
        world=p.xyz;localPos=position;gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`uniform float clock; uniform vec3 tint; varying vec3 world; varying vec3 localPos;
      void main(){
        vec3 ray=normalize(cameraPosition-world);
        float sum=0.;
        for(int i=0;i<10;i++){
          vec3 d=ray*(float(i)+.5)*.7;
          vec2 p=world.xz+d.xz;
          float noise=.65+.35*sin(p.x*.8+clock)*cos(p.y*.6-clock*.4);
          sum+=noise*exp(-d.y*.95)*(1.-smoothstep(6.,14.,length(localPos.xz+d.xz)));
        }
        gl_FragColor=vec4(tint,1.-exp(-sum*.055));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const veil=batch(surface.geometry,mist,basins);
  veil.position.y=.02;
  const direction=new THREE.Vector3();
  city.reflectCourts=()=>{
    const near=camera.position.length()<560 && camera.position.y>level;
    veil.visible=near;
    surface.material=near?mirror:water;
    if(!near)return;
    clock.value=city.time;
    eye.copy(camera,false);
    eye.position.y=2*level-camera.position.y;
    camera.getWorldDirection(direction);direction.y*=-1;
    eye.up.set(0,1,0).applyQuaternion(camera.quaternion);eye.up.y*=-1;
    eye.lookAt(direction.add(eye.position));
    reflection.environment=scene.environment;
    reflection.background=scene.fog.color;
    sun.position.copy(city.lightDir);sun.color.copy(city.sun.color);sun.intensity=city.sun.intensity;
    hemi.color.copy(city.hemi.color);hemi.groundColor.copy(city.hemi.groundColor);hemi.intensity=city.hemi.intensity;
    const previous=renderer.getRenderTarget();
    const planes=renderer.clippingPlanes;
    renderer.clippingPlanes=[clipPlane];
    renderer.setRenderTarget(rt);
    try { renderer.render(reflection,eye); } finally {
      renderer.clippingPlanes=planes;
      renderer.setRenderTarget(previous);
    }
  };
  city.disposeCourts=()=>{
    rt.dispose();mirror.dispose();mist.dispose();water.dispose();
    proxy.traverse(o=>{if(o.isInstancedMesh)o.dispose();});
  };
}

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
      if (canalDist(x, z) < 40) { carved[r * n + c] -= 6; continue; }
      if (branchDist(x, z) < 26) { carved[r * n + c] -= 4; continue; }
      // Recess the terrain under the sloping sand so coarse DEM triangles
      // cannot break through between the water and the level promenade.
      if(-x>1300 && -x<2400 && z>bankAt(-x,0)-43 && z<=bankAt(-x,0)+8){
        carved[r*n+c]-=3;
        continue;
      }
      if (inLake(x,z,8)) { carved[r*n+c]-=7; continue; }
      if (z < 800 || z > 1600 || x < -2100 || x > 2600) continue;
      const d = distToPolyline(x, z, C);
      if (d < 50) carved[r * n + c] -= 8;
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
      if (run.length > 1) (city.bridgeRuns = city.bridgeRuns || []).push({ key, pts: run.slice(), W });
      if (run.length > 1) for (const sgn of [1, -1]) {
        wallStrip(run, false, sgn * (W / 2 + 6), westCanal(...run[Math.floor(run.length/2)]) ? -.03 : -2.6, 0.18, h, 4, bridgeAcc, hex('#c9c2b4'), sgn > 0);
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
      // Keep the eye open in the city. The race grid still needs its through link.
      if(th===210 && i===1 && !city.raceTrack)continue;
      const r0 = lakeRadius(a.r,th) + a.w / 2 + 3, r1 = lakeRadius(b.r,th) - b.w / 2 - 3;
      const pts = resample([polar(r0, th), polar(r1, th)], 6, false);
      roadStrip('blvd', pts, false, BLVD_W);
    }
    RINGS.forEach((g) => jAcc.push({ c: polar(lakeRadius(g.r,th), th), th, along: BLVD_W + 6, across: g.w + 6 }));
  }
  HIGHWAYS.forEach((hw) => {
    const st = hw.pts[0], nx = hw.pts[1], dx = nx[0] - st[0], dz = nx[1] - st[1], L = Math.hypot(dx, dz);
    const start = [st[0] + dx / L * (RINGS[4].w / 2 + 3), st[1] + dz / L * (RINGS[4].w / 2 + 3)];
    const pts = resample([start].concat(hw.pts.slice(1)), 8, false); hw.road = pts;
    roadStrip('hwy', pts, false, HWY_W, hw.id === 'ne');
    jAcc.push({ c: st, th: bearingOf(st[0], st[1]), along: HWY_W + 6, across: RINGS[4].w + 6 });
  });
  {
    const beachRoad=resample([[-2020,-5],[-2020,616]],6,false);
    roadStrip('hwy',beachRoad,false,HWY_W);
    for(const p of beachRoad) city.reserve(...p,23);
    for(const z of [240,440,616]){
      const link=resample([[-2220,z],[-1780,z]],6,false);
      roadStrip('local',link,false,specWidth(ROAD_SPECS.local));
      for(const p of link)city.reserve(...p,12);
    }
    city.access.forEach(points=>roadStrip('local',points,false,specWidth(ROAD_SPECS.local)));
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
    assemblyGardens(city, grp, base);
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
    water.push(sector(R.inner,R.outer,shore,sweep,96,64,wl));
    water.push(sector(canalR-canalWidth,canalR+canalWidth,canalStart,canalEnd-canalStart,90,6,wl));
    const wgeo = mergeGeometries(water.map((g) => g.index ? g.toNonIndexed() : g)); { const p = wgeo.attributes.position, u = wgeo.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 45, p.getZ(i) / 45); }
    const wm = new THREE.Mesh(wgeo, mats.water); wm.receiveShadow = false; scene.add(wm); city.water = wm;
    const bayMat=mats.water.clone();
    bayMat.normalScale.set(.09,.14);
    bayMat.roughness=.17;
    city.bayWater=new THREE.Mesh(baySurface(h),bayMat);
    scene.add(city.bayWater);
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
    // Paired quay walks. Leave the east bank open at the river mouth.
    const rim=new Acc(), paths=[];
    for(const a of [shore,shore+sweep]){
      const side=a===shore?1:-1;
      const bank=resample([polar(R.inner,a),polar(R.outer,a)],5,false);
      let run=[];
      function flush(){
        if(run.length>1){
          paths.push(ribbon(run,false,Math.min(0,side*10),Math.max(0,side*10),h,.12,7));
          for(const flip of [true,false]) wallStrip(run,false,0,-10,.12,h,3,rim,hex('#d1ba91'),flip);
        }
        run=[];
      }
      for(const point of bank){
        if(westCanal(...point,1)||riverDist(...point)<RIVER_HALF+6) flush(); else run.push(point);
      }
      flush();
    }
    // Quays meet the lake walks and wrap around the canal terminus.
    const quay=(a,b)=> {
      const line=resample([a,b],4,false);
      paths.push(ribbon(line,false,-5,5,h,.12,7));
      for(const flip of [true,false])wallStrip(line,false,0,-9,.12,h,3,rim,hex('#d1ba91'),flip);
    };
    for(const r of [canalR-canalWidth,canalR+canalWidth]){
      const bank=ringPts(r,4,canalStart,canalEnd);
      paths.push(ribbon(bank,false,-5,5,h,.12,7));
      for(const flip of [true,false])wallStrip(bank,false,0,-9,.12,h,3,rim,hex('#d1ba91'),flip);
    }
    quay(polar(canalR-canalWidth,canalEnd),polar(canalR+canalWidth,canalEnd));
    add(new THREE.Mesh(mergeGeometries(paths),walkMat),false,true);
    add(new THREE.Mesh(rim.geometry(),mats.stoneV),false,true);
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
    const viaduct = (pts0, H, deckW, pierEvery, matDeck, skip) => {
      const F0 = frames(pts0, false);
      if (skip) { const pieces = []; let cur = []; pts0.forEach((p, i) => { if (skip(F0.S[i])) { if (cur.length > 1) pieces.push(cur); cur = []; } else cur.push(p); }); if (cur.length > 1) pieces.push(cur); pieces.forEach((pc) => viaduct(pc, H, deckW, pierEvery, matDeck)); return { pts: pts0, F: F0, H }; }
      const pts = pts0, F = F0, acc = new Acc(), col = hex('#d4d0c8'), col2 = hex('#bdb8ae');
      const deckY = (x, z) => h(x, z) + H;
      const top = ribbon(pts, false, -deckW / 2, deckW / 2, deckY, 0, 8, { across: 2 });
      wallStrip(pts, false, deckW / 2, H - 2.4, H + 1.4, h, 6, acc, col, false); wallStrip(pts, false, -deckW / 2, H - 2.4, H + 1.4, h, 6, acc, col, true);
      wallStrip(pts, false, deckW / 2 - 0.3, H, H + 1.4, h, 6, acc, col2, true); wallStrip(pts, false, -deckW / 2 + 0.3, H, H + 1.4, h, 6, acc, col2, false);
      const under = ribbon(pts, false, deckW / 2, -deckW / 2, (x, z) => h(x, z) + H - 2.4, 0, 8); { const nn = under.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setY(i, -1); }
      let next = 0; for (let i = 0; i < pts.length; i++) { if (F.S[i] < next) continue; next = F.S[i] + pierEvery; const [x, z] = pts[i], y = h(x, z); if (inWater(x, z) || onRoad(x, z, 3) || city.onAccess(x,z,14) || city.nearTrack(x, z) < 15) continue; acc.box(x, y - 1, z, deckW * 0.36, 2.6, H - 1.4, Math.atan2(F.T[i][0], F.T[i][1]), col2, { sx: 3, sy: 3, topCol: col2 }); }
      const gs = new THREE.Group(); const m1 = new THREE.Mesh(mergeGeometries([top, under]), matDeck); m1.receiveShadow = Q.shadows; m1.castShadow = Q.shadows; gs.add(m1); const m2 = new THREE.Mesh(acc.geometry(), mats.concreteV); m2.castShadow = Q.shadows; m2.receiveShadow = Q.shadows; gs.add(m2); scene.add(gs);
      return { pts, F, H };
    };
    const SI = stationInfo(); city.stationS = SI.s;
    city.bulletLine = viaduct(BULLET(), 14, 13, 32, mats.railDeck, (s) => Math.abs(s - SI.s) < SI.half);
    city.airLine = viaduct(AIRRAIL(), 9, 7.5, 26, mats.railDeck1);
    // overhead line masts along the bullet line
    const F = city.bulletLine.F, P = BULLET(), mastG = mergeGeometries([new THREE.BoxGeometry(0.4, 8, 0.4).translate(0, 4, 0), new THREE.BoxGeometry(0.3, 0.3, 7).translate(0, 7.6, -3.2)]);
    const cnt = Math.floor(F.len / 50), mi = new THREE.InstancedMesh(mastG, mats.metal, cnt); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let j = 0, nx = 0; for (let i = 0; i < P.length && j < cnt; i++) { if (F.S[i] < nx) continue; nx = F.S[i] + 50; if (Math.abs(F.S[i] - SI.s) < SI.half + 10) continue; const [x, z] = P[i], N = F.N[i]; q.setFromAxisAngle(up, Math.atan2(N[0], N[1])); M.compose(new THREE.Vector3(x + N[0] * 6.2, h(x, z) + 14, z + N[1] * 6.2), q, new THREE.Vector3(1, 1, 1)); mi.setMatrixAt(j++, M); }
    mi.count = j; scene.add(mi);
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
      grp.position.set(x, y, z); grp.rotation.y = Math.atan2(dx, dz); grp.traverse((o) => { if (o.isMesh) o.castShadow = Q.shadows; }); scene.add(grp); city.gates.push(grp);
      if (hw.id === 's') labels.push({ id: 'gate', name: 'Koshal gateway', p: [x, y + 45, z], cam: [x + 120, 40, z + 140], text: 'Gateways mark where the highways from Bargarh, Balangir, Sonepur and the west meet the outer ring, with laterite pylons, tiered caps and an ikat band.', minor: true });
    });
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
function colorize(g, c, keepUV=false) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!keepUV && g.attributes.uv) g.deleteAttribute('uv'); return g; }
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
// Reuse loaded geometry and livery materials for all stands and flight paths.
function cityAircraft(city){
  return city.airLibrary??=aircraftLibrary(()=>{
    city.aircraftVersion=(city.aircraftVersion||0)+1;
    city.redrawAircraft?.();
  },fleet);
}
function parkJets(city,parent,stands,zone){
  const library=cityAircraft(city),lengths=[];
  for(const [i,[x,z,yaw]] of stands.entries()){
    const type=zone==='cargo'?(i%2?3:0):(i*3+(zone==='pier'?1:0))%5;
    const length=Math.min(fleet[type].length,zone==='cargo'?49:zone==='pier'?46:39);
    const plane=new THREE.Group();
    plane.position.set(x,.23,z);plane.rotation.y=yaw;
    plane.userData.stand=zone;parent.add(plane);
    library.mount(plane,type,length);lengths.push(length);
  }
  return lengths;
}

// Six compact executive twins with swept wings, rear nacelles and high tails.
function executiveApron(grp,Q){
  const parts=[],white=[.92,.94,.97],ink=[.022,.045,.089],gold=[.82,.47,.13],metal=[.32,.37,.42];
  function part(g,c,x,y,z){
    g.translate(x,y,z);parts.push(colorize(g.index?g.toNonIndexed():g,c));
  }
  function hull(profile,c,x,y,z){
    const g=new THREE.LatheGeometry(profile.map(([r,p])=>new THREE.Vector2(r,p)),24);
    part(g.rotateX(Math.PI/2),c,x,y,z);
  }
  hull([[0,-10],[.36,-9],[1,-5],[1.08,5],[.94,6.7],[.64,7.9],[.27,8.9],[0,9.1]],white,0,1.95,0);
  for(const s of [-1,1])part(new THREE.BoxGeometry(.055,.096,10),gold,s*1.04,1.81,.3);
  part(new THREE.SphereGeometry(1,20,12).scale(.91,.56,1.13),ink,0,2.22,6.64);
  part(new THREE.BoxGeometry(.18,3.6,2.4).rotateX(-.41),ink,0,3.6,-8.55);
  for(const s of [-1,1]){
    for(let i=0;i<7;i++)part(new THREE.SphereGeometry(1,10,8).scale(.11,.23,.17),ink,s*1.01,2.28,4.75-i*1.25);
    for(const [span,w,y,z,c] of [[9.7,3.5,1.46,.2,white],[3.8,1.7,5.24,-9.2,ink]]){
      const g=new THREE.BoxGeometry(span,.15,w),p=g.attributes.position;
      for(let k=0;k<p.count;k++){
        const f=p.getX(k)/span+.5;
        p.setXYZ(k,s*span*f,p.getY(k)+.46*f,p.getZ(k)*(1-.73*f)-span*.43*f);
      }
      g.computeVertexNormals();part(g,c,0,y,z);
    }
    part(new THREE.BoxGeometry(.11,1.16,.84).rotateX(-.39),ink,s*9.67,2.4,-4.1);
    hull([[.33,-1.66],[.59,-.8],[.61,1.27],[.51,1.42]],ink,s*1.48,2.59,-5.28);
    part(new THREE.CylinderGeometry(.48,.48,.16,16).rotateX(Math.PI/2),metal,s*1.48,2.59,-3.95);
    for(const [x,z] of [[s*1.75,-1],[s*.13,6]]){
      part(new THREE.CylinderGeometry(.07,.07,1.12,8),metal,x,.78,z);
      part(new THREE.CylinderGeometry(.31,.31,.22,12).rotateZ(Math.PI/2),ink,x,.31,z);
    }
  }
  const jets=new THREE.InstancedMesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.39,metalness:.18}),6);
  jets.castShadow=Q.shadows;jets.name='Private jets';
  for(let i=0;i<6;i++)jets.setMatrixAt(i,new THREE.Matrix4().makeRotationY(.32).setPosition((i-2.5)*39,.24,-503));
  grp.add(jets);
}

// Lightweight in-flight placeholder while the supplied models load.
function planeGeometry() {
  const L={body:[.96,.97,.99],stripe:[.08,.16,.28],tail:[.08,.16,.28],eng:[.62,.64,.68]};
  const W = L.body, A = L.stripe, G = [0.55, 0.58, 0.62], parts = [];
  const f = new THREE.CylinderGeometry(2.2, 2.2, 40, 16, 1); f.rotateX(Math.PI / 2); parts.push(colorize(f, W));
  const nose = new THREE.SphereGeometry(2.2, 16, 8, 0, TAU, 0, Math.PI / 2); nose.rotateX(Math.PI / 2); nose.scale(1, 1, 2.2); nose.translate(0, 0, 20); parts.push(colorize(nose, W));
  const tail = new THREE.ConeGeometry(2.2, 9, 16); tail.rotateX(-Math.PI / 2); tail.translate(0, 0.6, -24.5); parts.push(colorize(tail, W));
  const wing = new THREE.BoxGeometry(40, 0.5, 6); { const p = wing.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, p.getZ(i) - Math.abs(x) * 0.42 + (Math.abs(x) > 2 ? 0 : 0)); if (Math.abs(x) > 18) p.setZ(i, p.getZ(i) * 0.5); } } wing.translate(0, -0.9, 2); parts.push(colorize(wing, G));
  const hs = new THREE.BoxGeometry(14, 0.35, 3.4); { const p = hs.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - Math.abs(p.getX(i)) * 0.4); } hs.translate(0, 0.8, -25); parts.push(colorize(hs, W));
  const fin = new THREE.BoxGeometry(0.4, 7, 5); { const p = fin.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - Math.max(0, p.getY(i)) * 0.55); } fin.translate(0, 4.5, -25); parts.push(colorize(fin, L.tail));
  for (const s of [-1, 1]) { const e = new THREE.CylinderGeometry(1.15, 1.0, 4.4, 12); e.rotateX(Math.PI / 2); e.translate(s * 8, -2.2, 6.5); parts.push(colorize(e, L.eng)); }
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
    const green = !isOff && rnd() < 0.2;
    const facadeOptions={ sx: 4, sy: fh, u0: Math.floor(rnd() * 16), v0: Math.floor(rnd() * 16), topAcc: roof, topCol: green ? [0.36, 0.55, 0.26] : roofTint[(rnd() * 3) | 0], tx: 8 };
    const hasTank=rnd()<.7,hasSolar=rnd()<.45;
    // Consume the original draws even when the gallery replaces this lot.
    if(city.inGallery(x,z,Math.hypot(w,d)*.5)||crossCorridor(x,z,Math.hypot(w,d)*.5))return;
    acc.box(x, y, z, w, d, H, ry, tint, facadeOptions);
    // rooftop: lift room, water tank, sometimes solar panels
    const c = Math.cos(ry), s = Math.sin(ry);
    const lp = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const [ax, az] = lp(w * 0.18, -d * 0.2); roof.box(ax, y + H, az, Math.min(6, w * 0.4), Math.min(7, d * 0.3), 3.2, ry, roofTint[0], { sx: 4, sy: 4 });
    if (hasTank) { const [bx, bz] = lp(-w * 0.25, d * 0.28); roof.box(bx, y + H, bz, 2.6, 2.6, 2.2, ry, [0.25, 0.27, 0.3], { sx: 4, sy: 4 }); }
    if (hasSolar) { const [sx2, sz2] = lp(-w * 0.1, -d * 0.05); solar.box(sx2, y + H + 0.5, sz2, w * 0.5, d * 0.35, 0.15, ry, [1, 1, 1], { walls: false, tx: 3 }); }
    // Keep the same footprints and random stream. Apartment blocks alternate
    // between shaded loggias, garden terraces and projecting end bays. The
    // office quarter uses vertical metalwork and stepped parapets.
    if(floors>=4){
      const t=Math.abs(Math.round(x*.7+z*2.3))%3;
      const shade=isOff?[.45,.52,.59]:t===1?[.43,.25,.16]:[.93,.81,.62];
      const detail=(u,v,b,W,D,ht,col=shade)=>{
        const [X,Z]=lp(u,v);roof.box(X,y+b,Z,W,D,ht,ry,col);
      };
      if(isOff){
        for(const side of [-1,1]){
          detail(side*w*.48,0,0,1.1,d+.55,H+1.2+t);
          if(t===0)detail(0,side*d*.5,H*.65,w,1.3,1.2);
        }
        if(t===1)detail(0,0,H,w*.65,d*.62,4.4);
        if(t===2)detail(0,0,H-2,w+1,d+1,2.2);
      }else if(t===0){
        for(let floor=2;floor<=floors;floor+=3)detail(0,0,floor*fh,w+1.5,d+1.8,.67);
      }else if(t===1){
        for(const side of [-1,1]){
          detail(side*w*.5,side*d*.18,.25,1.2,d*.4,H+1.3);
          detail(0,side*d*.47,H,w,.94,1.25,[.25,.44,.16]);
        }
      }else{
        detail(0,0,H-.36,w+1.3,d+1.3,.78);
        for(const side of [-1,1])detail(side*w*.37,side*d*.5,.2,w*.18,1,H+2,[.59,.33,.2]);
      }
    }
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

// Terrain-following fields in the gaps between project sites and transport corridors.
// Curtain wall modules use one shared glass atlas, with separate lit windows.
function glassDistrict(city){
  const group=new THREE.Group();
  city.scene.add(group);
  function facade(lights){
    const r=rng(136);
    return canvasTex(512,512,g=>{
      g.fillStyle=lights?'#000':'#213649';g.fillRect(0,0,512,512);
      for(let j=0;j<16;j++)for(let i=0;i<32;i++){
        const x=i*16,y=j*32,t=r(),blind=r(),lit=r();
        if(lights){
          if(lit>.75){g.fillStyle=lit>.89?'#ffe6b6':'#bddae6';g.fillRect(x+2,y+4,12,18);}
          continue;
        }
        g.fillStyle='hsl(203,15%,'+(47+t*22)+'%)';g.fillRect(x+1,y+2,15,27);
        g.fillStyle='#bed3df66';g.fillRect(x+1,y+2,15,blind>.74?12:2);
        g.fillStyle='#11223070';g.fillRect(x+1,y+24,15,6);
        g.fillStyle='#b7c9cd';g.fillRect(x,y+31,16,1);
      }
    });
  }
  const glass=new THREE.MeshStandardMaterial({map:facade(false),vertexColors:true,
    roughness:.23,metalness:.42,envMapIntensity:1.5,emissive:0xffdfaa,emissiveMap:facade(true)});
  city.nightHooks.push(n=>glass.emissiveIntensity=n*1.55);
  // Each plot has its own section and construction details. Materials and
  // geometry are batched across the entire waterfront, including reflections.
  const designs=[
    ['Mahanadi Wave','Aqua, Chicago','Rippled balconies','ଢେଉ ଲେଖେଁ ବାରଣ୍ଡା','#b3f3ef','#fffae7'],
    ['Bamboo Court','Taipei 101','Flared tiers','ବାଉଁଶ ଗଣ୍ଠି ଲେଖେଁ ମହଲା','#89dfce','#efa65e'],
    ['Dawn Crown','Chrysler Building','Art Deco crown','ଧାପ ଧାପ ମୁକୁଟ୍','#a6cbe2','#ffe2a5'],
    ['Hirakhand Helix','Turning Torso','Rotating floor plates','ଘୁରିଥିବା ମହଲା','#b8ddff','#f6efe2'],
    ['Jali House','Hawa Mahal','Terracotta screens','ମାଟିର୍ ଜାଲି','#ffdbbc','#d67547'],
    ['Sal Seed','30 St Mary Axe','Curved diamond grid','ହୀରା ନକ୍ସାର୍ ଜାଲି','#9bdcea','#e4ffff'],
    ['Terrace Quarter','Habitat 67','Offset homes','ଆଗପଛ ଘର୍','#e2efe4','#f6e4c3'],
    ['Reservoir Sail','Burj Al Arab','Bowed ribs','ପାଲ୍ ଲେଖେଁ ବକ୍ର ଢାଞ୍ଚା','#80ccff','#eef5f8'],
    ['Kusum Grove','Bosco Verticale','Planted decks','ଗଛ୍ ଲାଗିଥିବା ବାରଣ୍ଡା','#b0d4bc','#eee9dc'],
    ['Lattice Exchange','Hearst Tower','Triangular braces','ତିନିକୁଣିଆ ଜାଲି','#d4edf7','#edc381'],
    ['Sonepur Steps','Brihadisvara Temple','Layered eaves','ଧାପ ଧାପ ଛାତ୍','#f7cd92','#d58651'],
    ['Copper House','Seagram Building','Bronze fins','କଂସାର୍ ପଟି','#998977','#da9556'],
    ['Sky Gate','Shanghai World Financial Center','Open crown','ଫାଙ୍କା ମୁକୁଟ୍','#b1f3ff','#f5f2de'],
    ['Diamond Point','Transamerica Pyramid','Tapered frame','ଉପର୍ ଆଡ଼କେ ସରୁ ଢାଞ୍ଚା','#baccef','#f1ebdc'],
    ['Palash Bloom','Lotus Temple','Petal canopy','ଫୁଲ୍ ପାଖୁଡ଼ା ଛାତ୍','#ffcdde','#ffe9dc'],
    ['Crystal Bank','Bank of China Tower','Faceted peak','କଟା ହୀରା ଲେଖେଁ ଚୂଲ୍','#8bbfea','#e4f6ff']
  ];
  const windows=new Acc(),clad=new Acc(),lines=new Acc(),green=new Acc();
  const faceUV=[[0,0],[1,0],[1,1],[0,1]];
  const light=hex('#fff0c5'),leaf=hex('#387442'),dark=hex('#303e4a');
  const tube=(p,q,w,col,acc=clad)=>{
    const A=new THREE.Vector3(...p),D=new THREE.Vector3(...q).sub(A);
    if(D.length()<.01)return;
    const normal=new THREE.Vector3(0,1,0);
    if(Math.abs(D.y)>.93*D.length())normal.set(1,0,0);
    const side=D.clone().cross(normal).normalize().multiplyScalar(w*.5);
    const up=D.clone().cross(side).normalize().multiplyScalar(w*.5);
    const corners=[[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j])=>A.clone().addScaledVector(side,i).addScaledVector(up,j));
    const end=corners.map(p=>p.clone().add(D));
    corners.forEach((p,i)=>{const j=(i+1)%4;acc.quad(p.toArray(),end[i].toArray(),end[j].toArray(),corners[j].toArray(),faceUV,col)});
  };
  city.architecture=[];
  function tower(x,z,y,r,H,id){
    const design=id%designs.length;
    const [name,source,detail,local,color,frame]=designs[design],tint=hex(color),metal=hex(frame);
    const stop={key:'plot'+id,name,source,detail,local,x,z,y,H};
    city.architecture.push(stop);
    id=design;
    const box=(acc,u,b,v,w,d,ht,col)=>acc.box(x+u,y+b,z+v,w,d,ht,0,col,{sx:54,sy:62,topCol:dark});
    const plate=(u,b,v,w,d,ht=1,col=metal)=>box(clad,u,b,v,w,d,ht,col);
    const shaft=(u,b,v,w,d,ht)=>box(windows,u,b,v,w,d,ht,tint);
    const n=[28,8,8,4,10,16,4,20,4,6,8,4,4,4,24,6][id];
    const level=[23,8,14,16,11,18,10,18,13,8,10,1,1,6,12,6][id];
    const baseAngle=id===13?Math.PI/4:Math.PI/n;
    function point(i,t,pad=0){
      const a=baseAngle+i*TAU/n+(id===3?t*1.39:id===5?t*1.05:0);
      const rad=[.89,.87,1-.69*smooth(.68,1,t),1.16,.99,
        .67+.41*Math.sin(t*3.83),1,.62+.41*Math.sin(t*3.6),1,.98,1-.53*t,1,1,1.18-1.11*t,.79-.18*Math.sin(4.4*t),1-.42*t][id];
      const wave=id===0?pad*(1+.72*Math.sin(3*a+t*11)):pad;
      const R=r*rad+wave,dx=id===7?5*Math.sin(t*3.6):0;
      const top=id===15?.19*Math.cos(a+.3):id===7?.074*Math.cos(a):0;
      return [x+dx+R*Math.cos(a),y+t*H*(1+top),z+R*Math.sin(a)*(id===7?.79:1)];
    }
    function belt(t,width,height,col=metal,where=clad){
      for(let i=0;i<n;i++){
        const p=point(i,t,width),q=point(i+1,t,width);
        const lift=(v,d)=>[v[0],v[1]+d,v[2]];
        where.quad(q,p,lift(p,height),lift(q,height),faceUV,col);
        const l=point(i,t,-.1),m=point(i+1,t,-.1);
        where.quad(lift(p,height),lift(l,height),lift(m,height),lift(q,height),faceUV,col);
        where.quad(p,q,m,l,faceUV,col);
      }
    }
    const beams=(f,t,pad,step,w=1)=>{for(let i=0;i<n;i+=step)tube(point(i,f,pad),point(i,t,pad),w,metal)};
    if(id===6||id===8||id===11||id===12){
      if(id===6){
        shaft(0,0,0,19,20,H);
        for(let k=0;k<10;k++){
          const u=Math.sin(2.3*k)*5,v=Math.cos(2.1*k)*4;
          shaft(u,H*k/10,v,26,24,H/10-.7);plate(u,H*(k+1)/10-1,v,29,27,1.3);
          plate(u+13,H*k/10,v,1,25,H/10);
        }
      }else if(id===8){
        shaft(0,0,0,25,26,H);
        for(let k=1;k<=13;k++){
          const side=k%2?-1:1,b=k*H/13;
          plate(2*side,b,0,33,32,1.1);
          for(const j of [-1,1])for(let i=-2;i<=2;i++){
            const ht=2.4+Math.sin(k*12+i*7+j)*1.3;
            box(green,2*side+5.9*i,b+1,j*14,5,3,ht,ht>2.4?leaf:hex('#759d43'));
          }
        }
      }else if(id===11){
        shaft(0,0,0,27,23,H);
        for(const side of [-1,1])for(let k=-6;k<=6;k++){
          plate(k*2.15,0,side*11.9,.65,1,H+2);
          plate(side*13.9,0,k*1.8,1,.65,H+2);
        }
        plate(0,H,0,29,25,3);shaft(0,H+3,0,18,14,5);
      }else{
        shaft(0,0,0,30,26,H*.72);
        for(const side of [-1,1]){
          shaft(12*side,H*.72,0,6,26,H*.25);
          plate(15*side,0,0,1,27,H);
          box(lines,9*side,H*.72,0,.5,26,H*.24,light);
        }
        plate(0,H*.96,0,31,27,H*.04);plate(0,H*.71,0,31,27,2);
      }
    }else{
      for(let k=0;k<level;k++){
        const f=k/level,t=(k+1)/level;
        const foot=id===1?-3:0;
        for(let i=0;i<n;i++){
          const u=i*2/n,v=(i+1)*2/n;
          windows.quad(point(i+1,f,foot),point(i,f,foot),point(i,t),point(i+1,t),
            [[v,H*f/60],[u,H*f/60],[u,H*t/60],[v,H*t/60]],tint);
        }
        if(id===0)belt(t,2.6,1.45);
        if(id===1||id===10)belt(t,2.2,1.86);
        if(id===2&&t>=.68)belt(t,2.4,1.9);
        if(id===3)belt(t,1,1.34);
        if(id===4)belt(t,1.7,2);
        if(id===5||id===9||id===15){
          const stride=id===5?2:1;
          for(let i=0;i<n;i+=stride)for(const d of [-1,1])tube(point(i,f,.6),point(i+d,t,.6),id===5?.68:1.16,metal);
        }
        if(id===3||id===7||id===2||id===13)beams(f,t,.42,id===7?4:1,id===7?1.66:1);
        if(t===1||id===1||id===10||id===3&&k%5===0)belt(t,1.18,.51,light,lines);
      }
      for(let i=0;i<n;i++){
        const mid=[x,y+H,z];
        clad.quad(point(i+1,1),point(i,1),mid,mid,faceUV,dark);
      }
      if(id===4)for(let i=0;i<n;i+=.5)tube(point(i,0,1.1),point(i,1,1.1),1.19,metal);
      if(id===2||id===10||id===13||id===7){
        const mast=id===2?33:18;
        plate(0,H-2,0,2.3,2.3,mast+2);box(lines,0,H+mast-1,0,1.8,1.8,4,light);
        if(id===2)for(let k=0;k<4;k++)plate(0,H+3*k,0,11-2*k,11-2*k,3);
        stop.H+=mast;
      }
      // Fold each petal over a curved ridge. The alternating finish catches
      // the light differently as the camera moves around the canopy.
      if(id===14){
        for(let i=0;i<8;i++){
          let last;
          for(let k=0;k<=9;k++){
            const t=k/9,row=[],f=.715+.405*t,spread=Math.sin(Math.PI*t);
            for(let d=-1;d<=1;d++){
              const u=1.34*spread*d,pad=.8+5*t+5.2*spread+(d===0?2.2*spread:0);
              row.push(point(i*3+1.5+u,f,pad));
            }
            if(last){
              for(let j=0;j<2;j++)clad.quad(last[j],last[j+1],row[j+1],row[j],faceUV,j?metal:hex('#ebbeaa'));
              tube(last[1],row[1],.45,light,lines);
            }
            last=row;
          }
        }
        stop.H=1.12*H;
      }
      if(id===15)stop.H=1.165*H;
    }
    city.buildings.push([x,z,r+2,y+stop.H]);
  }
  function finish(){
    const add=(acc,mat)=>{if(acc.count)group.add(new THREE.Mesh(acc.geometry(),mat))};
    const glow=new THREE.MeshStandardMaterial({vertexColors:true,emissive:0xffcd81,side:THREE.DoubleSide});
    city.nightHooks.push(n=>glow.emissiveIntensity=.1+1.9*n);
    add(windows,glass);
    add(clad,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.32,roughness:.33,side:THREE.DoubleSide}));
    add(green,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9}));
    add(lines,glow);
    group.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=city.Q.shadows;});
  }
  return {group,tower,finish};
}

// A rectangular tower on the outer arc of the lakefront skyline. Everything
// is attached to the reflection group before its mirror scene is prepared.
function buildCuboid(city,district,x,z,ground){
  const y=ground+16.8,H=173,W=43,D=35;
  const frame=new Acc(),bronze=new Acc(),glazing=new Acc(),strips=new Acc();
  const white=hex('#fff3d6'),metal=hex('#d19854'),dark=hex('#425c60');
  const box=(acc,u,b,v,w,d,ht,col)=>acc.box(x+u,y+b,z+v,w,d,ht,0,col);
  const glass=hex('#74bbbb');
  glazing.box(x,y,z,W,D,H,0,glass,{sx:2.85,sy:3.72,topCol:dark});
  for(const side of [-1,1]){
    // Full-height limestone corners, bronze fins and recessed sky lounges.
    for(const end of [-1,1]){
      box(frame,side*21.36,0,end*17.5,1.5,1.6,H+2,white);
    }
    for(let i=-6;i<=6;i++)box(bronze,i*3.05,1,side*17.77,.27,.58,H-.6,metal);
    for(let i=-5;i<=5;i++)box(bronze,side*21.69,1,i*3,.62,.23,H-.6,metal);
    for(const level of [0,8,47,88,129,H]){
      box(frame,0,level,side*17.9,44.3,1.15,1.36,white);
      box(frame,side*21.8,level,0,1.14,35.85,1.36,white);
      box(strips,0,level+.08,side*18.53,43,.12,.32,white);
      box(strips,side*22.44,level+.08,0,.12,36,.32,white);
    }
    // Twin woven diamond screens centred on the north and south facades.
    for(let n=0;n<4;n++)for(const edge of [-1,1])for(const dy of [-1,1]){
      const cy=28+n*40,mid=side*18.6;
      const pts=[[0,cy+dy*17],[edge*9,cy],[edge*7.1,cy],[0,cy+dy*13.6]].map(([a,b])=>[x+a,y+b,z+mid]);
      if(edge*dy*side>0)pts.reverse();
      bronze.quad(...pts,[[0,0],[1,0],[1,1],[0,1]],metal,[0,0,side]);
    }
  }
  box(frame,0,H,0,W+1,D+1,1.8,white);
  box(frame,0,H+1.81,0,W-4,D-4,.5,hex('#456c65'));
  box(frame,0,H+2.31,0,16,12,2.5,dark);
  box(bronze,0,5,-21,26,7,.68,metal);
  for(const offset of [-10,10])box(frame,offset,0,-23,.55,.55,5,white);
  function add(acc,material){
    const mesh=new THREE.Mesh(acc.geometry(),material);
    district.group.add(mesh);
  }
  const trim=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.55,roughness:.27,side:THREE.DoubleSide});
  const edge=new THREE.MeshStandardMaterial({color:0xffecc3,emissive:0xffbe6e});
  city.nightHooks.push(n=>edge.emissiveIntensity=.18+2.5*n);
  add(glazing,city.mats.officeFacade);add(frame,city.mats.stoneV);add(bronze,trim);add(strips,edge);
  city.cuboid={x,z,y,H};
  city.labels.push({id:'cuboid',name:'Lakefront Cuboid',or:'ହ୍ରଦ କୂଲର୍ ଟାୱାର୍',p:[x,y+H+9,z],
    cam:[x+150,y+143,z+267],text:'A rectangular glass tower with limestone corners, bronze screens and a flat roof overlooks the promenade. The diamond pattern draws on local weaving.'});
}

// The Hira Spire: an original centrepiece for the lakefront. Three blades twist
// a quarter turn round a glass core to 400 m, four lit halos ring it, a sky disc
// sits at 330 m and a needle carries a beacon to 470 m.
function hiraSpire(city,district,x,z,y0){
  const blades=[],core=[],halos=[],H=400,N=90;
  const strip=g=>{g=g.index?g.toNonIndexed():g;for(const k of Object.keys(g.attributes))if(k!=='position'&&k!=='normal')g.deleteAttribute(k);return g;};
  const base=y0+2;
  const cg=new THREE.CylinderGeometry(4.5,11,H,24,40,false);cg.translate(x,base+H/2,z);core.push(strip(cg));
  for(let b=0;b<3;b++)for(let i=0;i<N;i++){
    const t=(i+.5)/N,a=b*TAU/3+t*Math.PI/2,rc=11-6.5*t,rb=rc+(30*Math.sin(Math.PI*(.12+.8*t))*(1-.55*t)+3),len=rb-rc;
    const g=new THREE.BoxGeometry(len,H/N+.25,3.2-1.6*t);g.translate(rc+len/2,0,0);g.rotateY(-a);g.translate(x,base+t*H,z);blades.push(strip(g));
  }
  [[70,40],[150,34],[230,28],[300,22]].forEach(([yy,r])=>{const g=new THREE.TorusGeometry(r,.9,8,64);g.rotateX(Math.PI/2);g.translate(x,base+yy,z);halos.push(strip(g));});
  const disc=new THREE.CylinderGeometry(26,20,6,40);disc.translate(x,base+330,z);core.push(strip(disc));
  const rim=new THREE.TorusGeometry(26,.7,8,64);rim.rotateX(Math.PI/2);rim.translate(x,base+333,z);halos.push(strip(rim));
  const needle=new THREE.ConeGeometry(2.2,72,12);needle.translate(x,base+H+36,z);blades.push(strip(needle));
  const beacon=new THREE.SphereGeometry(1.6,12,10);beacon.translate(x,base+H+73,z);halos.push(strip(beacon));
  const plinth=new THREE.CylinderGeometry(44,48,4,48);plinth.translate(x,y0,z);blades.push(strip(plinth));
  const glassM=new THREE.MeshStandardMaterial({color:0x2a3d6a,metalness:.75,roughness:.08,envMapIntensity:1.6,emissive:0x7fb8ff,emissiveIntensity:.03});
  const bladeM=new THREE.MeshStandardMaterial({color:0xeef2f6,metalness:.55,roughness:.25,envMapIntensity:1.4});
  const haloM=new THREE.MeshStandardMaterial({color:0xbff4ff,emissive:0x6fe8ff,emissiveIntensity:.35});
  city.nightHooks.push(n=>{glassM.emissiveIntensity=.03+.5*n;haloM.emissiveIntensity=.35+2.6*n;});
  for(const [arr,m] of [[blades,bladeM],[core,glassM],[halos,haloM]]){const mesh=new THREE.Mesh(mergeGeometries(arr),m);mesh.castShadow=mesh.receiveShadow=!!city.Q.shadows;district.group.add(mesh);}
  city.reserve(x,z,50);city.buildings.push([x,z,44,base+H]);
  city.labels.push({id:'hiraspire',name:'Hira Spire',or:'ହୀରା ସ୍ପାୟାର୍',p:[x,base+H+40,z],cam:[x+420,base+260,z-520],
    text:'The tallest tower in the city, 470 m to the tip of its needle. Three white blades twist a quarter turn round a glass core, four lit halos ring it, and a sky deck sits at 330 m. The lakefront towers fan out behind it in three arcs.'});
}

function waterfront(city,district){
  const {ground:{h},mats:M}=city,r=rng(820),blocks=new Acc(),caps=new Acc(),prom=[];
  const stone=hex('#efe5d7');
  // Three staggered rows follow the far bank, stepping down to the public walk.
  for(let w=1750;w<=2670;w+=10){
    prom.push([-w,bankAt(w,1)+52]);
  }
  function safeBank(w,span){
    let edge=0;
    for(let d=-span;d<=span;d+=4)edge=Math.max(edge,bankAt(w+d,1));
    return edge;
  }
  city.skyline=[];
  const sites=[];
  // Three arcs fan out behind a centre spire, stepping down from the centre
  // and outwards. Each site is assigned one architectural study.
  const W0=2340,XC=-W0,ZC=Math.min(safeBank(W0,70)+125,1560);
  city.spire=[XC,ZC];
  const ARCS=[{r:150,n:5,base:250},{r:235,n:7,base:205},{r:320,n:9,base:165}];
  ARCS.forEach(({r:rr,n,base},j)=>{
    for(let k=0;k<n;k++){
      const f=(k-(n-1)/2)/((n-1)/2),phi=f*70*D2R,X=XC+rr*Math.sin(phi),Z=ZC+rr*Math.cos(phi)-40;
      const w=-X,y=h(X,Z),off=Math.abs(k-(n-1)/2);
      if(Z>1895 || Math.abs(w-1985)<75 || Z<safeBank(w,29)+80)continue;
      if(city.blocked(X,Z,18)||onRoad(X,Z,30))continue;
      city.skyline.push([X,Z]);
      const H=base*(1-.5*Math.pow(Math.abs(f),1.4))+20;
      blocks.box(X,y-3,Z,44,46,20,0,hex(j===0?'#c9b48f':j===1?'#9ec0cb':'#c8a9ae'),{sx:3,sy:3.8,topAcc:caps,topCol:stone,tx:6});
      sites.push({X,Z,y,R:[22,20,18][j],H,j,axis:off===0});
      city.reserve(X,Z,30);
    }
  });
  const pick=sites.find(s=>s.j===2&&s.axis)||sites[0];
  let design=0;
  for(const site of sites){
    const {X,Z,y,R,H}=site;
    if(site===pick)buildCuboid(city,district,X,Z,y);
    else district.tower(X,Z,y+16.8,R,H,design++);
  }
  if(!city.blocked(XC,ZC,20))hiraSpire(city,district,XC,ZC,h(XC,ZC));
  if(blocks.count){
    addMesh(city,blocks.geometry(),M.officeFacade);
    addMesh(city,caps.geometry(),M.roof);
  }
  addMesh(city,ribbon(prom,false,-7,7,h,.55,8),M.granite,false);
  // Follow the shoreline with a paved pedestrian precinct. Keep the buildings
  // on a common plinth and the road clear of stalls and planting.
  const plaza=new THREE.PlaneGeometry(1,1,180,46).rotateX(-Math.PI/2);
  const {position,uv}=plaza.attributes;
  for(let i=0;i<position.count;i++){
    const w=lerp(2710,1725,uv.getX(i));
    const z=lerp(bankAt(w,1)+44,1933,1-uv.getY(i));
    position.setXYZ(i,-w,h(-w,z)+.26,z);
    uv.setXY(i,w/11,z/11);
  }
  plaza.computeVertexNormals();
  addMesh(city,plaza,new THREE.MeshStandardMaterial({map:city.T.granite,color:0xdccfc2,roughness:.9}),false);
  const lawns=[],trunks=[],crowns=[],walks=[];
  for(let i=0;i<=17;i++){
    const w=1740+55*i;
    const start=bankAt(w,1)+53;
    const walk=resample([[-w,start],[-w,1934]],7,false);
    walks.push(ribbon(walk,false,-3,3,h,.51,9));
    for(let z=start+14;z<1920;z+=14){
      if(city.skyline.some(([a,b])=>Math.abs(a+w)<31 && Math.abs(b-z)<35))continue;
      if(Math.abs(w-1985)<84 && z<1500)continue;
      if(z<safeBank(w,6)+50)continue;
      const x=-w+6,y=h(x,z);
      lawns.push(new THREE.BoxGeometry(6,.4,13.8).translate(x,y+.51,z));
      trunks.push(new THREE.CylinderGeometry(.15,.3,4,6).translate(x,y+2,z));
      crowns.push(new THREE.IcosahedronGeometry(1,1).scale(3,3.4+1.6*r(),3).translate(x,y+5.8,z));
    }
  }
  for(const z of [1690,1790,1908]){
    const line=resample([[-2700,z],[-1730,z]],8,false);
    walks.push(ribbon(line,false,-4,4,h,.53,10));
  }
  addMesh(city,mergeGeometries(walks),M.granite,false);
  for(const [parts,color] of [[lawns,0x6b9944],[trunks,0x61422b],[crowns,0x427137]])
    if(parts.length)addMesh(city,mergeGeometries(parts),new THREE.MeshStandardMaterial({color,roughness:.92}));
  const drive=resample([[-1165,1495],[-1260,1580],[-1450,1640],[-1680,1640],[-1710,1660],[-1710,1920],[-1730,1940],[-2710,1940]],8,false);
  const asphalt=roadTexture(ROAD_SPECS.local,91);
  addMesh(city,ribbon(drive,false,-8,8,h,.32,asphalt.LEN),new THREE.MeshStandardMaterial({map:asphalt.tex}),false);
  for(let i=0;i<drive.length;i+=3)city.reserve(...drive[i],16);
  // Connect the beach walk to the new frontage at each end.
  for(const i of [0,prom.length-1]){
    const [x,z]=prom[i],edge=i===0?-1710:-2730;
    const spur=resample(i===0?[[x,z],[edge,z]]:[[x,z],[edge,z+22],[edge,1940],[-2710,1940]],7,false);
    addMesh(city,ribbon(spur,false,-5,5,h,.51,7),M.granite,false);
    for(let k=0;k<spur.length;k+=3)city.reserve(...spur[k],12);
  }
  buildWheel(city,city.Q,[-1985,bankAt(1985,1)+76]);
  city.labels.push({id:'waterfront',name:'Lakefront skyline',p:[-1960,120,1570],cam:[-1930,46,1030],
    text:'Glass towers rise behind the observation wheel and the promenade on the far shore.'});
}


// Draw just the waterfront silhouettes into a reflection texture. Use the
// local water height because the terrain-following bay isn't a flat plane.
function bayReflections(city,group){
  const {camera,renderer,scene,bayWater:water}=city;
  if(city.Q.low || city.raceTrack)return;
  const proxy=new THREE.Scene(),eye=new THREE.PerspectiveCamera();
  const sun=new THREE.DirectionalLight(),hemi=new THREE.HemisphereLight();
  const target=new THREE.WebGLRenderTarget(768,432,{type:THREE.HalfFloatType});
  const direction=new THREE.Vector3(), centre=new THREE.Vector3(-1960,0,1290);
  const wheel=city.bayWheel.clone(),strength={value:0},time={value:0};
  const towers=group.clone();
  proxy.add(towers,wheel,sun,hemi);
  const mat=water.material;
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{bayImage:{value:target.texture},bayFade:strength,bayTime:time});
    shader.vertexShader='varying vec4 bayClip;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n bayClip=gl_Position;');
    shader.fragmentShader='varying vec4 bayClip; uniform sampler2D bayImage; uniform float bayFade; uniform float bayTime;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(bayFade>0.0){
        vec2 coord=bayClip.xy/bayClip.w*vec2(-.5,.5)+.5;
        float wave=sin(coord.y*783.+bayTime*1.8+sin(coord.x*54.))+sin(coord.y*375.+coord.x*16.-bayTime);
        coord+=vec2(.003,.009)*wave;
        vec4 reflected=texture2D(bayImage,coord);
        outgoingLight=mix(outgoingLight,reflected.rgb,bayFade*reflected.a*.68);
      }
      #include <opaque_fragment>`);
  };
  city.reflectBay=()=>{
    const dist=camera.position.distanceTo(centre);
    strength.value=1-smooth(550,1100,dist);
    if(!strength.value)return;
    time.value=city.time;
    const level=city.ground.h(-1960,1290)-WATER_DROP;
    eye.copy(camera,false);eye.position.y=2*level-camera.position.y;
    camera.getWorldDirection(direction);direction.y*=-1;
    eye.up.set(0,1,0).applyQuaternion(camera.quaternion);eye.up.y*=-1;
    eye.lookAt(direction.add(eye.position));
    wheel.children[1].rotation.copy(city.bayWheel.children[1].rotation);
    wheel.children[2].instanceMatrix=city.bayWheel.children[2].instanceMatrix;
    proxy.environment=scene.environment;
    sun.position.copy(city.lightDir);sun.color.copy(city.sun.color);sun.intensity=city.sun.intensity;
    hemi.color.copy(city.hemi.color);hemi.groundColor.copy(city.hemi.groundColor);hemi.intensity=city.hemi.intensity;
    const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    renderer.setClearAlpha(0);renderer.setRenderTarget(target);
    try{renderer.render(proxy,eye);}finally{renderer.setRenderTarget(previous);renderer.setClearAlpha(alpha);}
  };
  city.disposeBay=()=>{target.dispose();mat.dispose();wheel.children[2].dispose();};
}


// Koshal Cinema. Local +Z points to the entrance on the inner side of the site.
// The two round screening rooms form reels. A strip of film descends to the garden.
function buildCinema(city){
  const cx=1160,cz=-800,a=Math.atan2(-cx,-cz),c=Math.cos(a),s=Math.sin(a);
  const h=city.ground.h,rngFilm=rng(2217);
  const at=(u,v)=>[cx+c*u+s*v,cz-s*u+c*v];
  let y=-Infinity;
  for(let u=-112;u<=112;u+=8)for(let v=-112;v<=112;v+=8)y=Math.max(y,h(...at(u,v)));
  y+=.35;
  city.reserve(cx,cz,158);
  const site=new THREE.Group();site.name='Koshal Cinema and Reel Gardens';
  site.position.set(cx,y,cz);site.rotation.y=a;city.scene.add(site);
  const pieces=new Map();
  function material(col,extra={}){
    return new THREE.MeshStandardMaterial({color:col,roughness:.72,...extra});
  }
  const brick=material('#a44e32'),dark=material('#281817'),brass=material('#eda449',{metalness:.47,roughness:.26});
  const copper=material('#b76536',{metalness:.32}),trim=material('#ffdc94',{metalness:.27}),cream=material('#f6d5a1');
  const black=material('#211a1b'),metal=material('#52463f'),lawn=material('#608539'),grass=material('#94ae55');
  const pavement=material('#e4c9a3'),carpet=material('#9e2333'),leaves=material('#215436'),leaf=material('#477c3d');
  const petals=['#ffb831','#ec657c','#d4376c','#fff1c0','#d490d6'].map(x=>material(x));
  const glass=material('#224a54',{roughness:.14,metalness:.68,emissive:0xfba267}),pool=material('#319fa3',{roughness:.2,metalness:.18});
  const bulbs=material('#fff3c8',{emissive:0xffa834}),ice=material('#c6ffff',{emissive:0x4dd6ed});
  function part(g,m,x,Y,z){
    if(g.index)g=g.toNonIndexed();
    g.translate(x,Y,z);
    if(!pieces.has(m))pieces.set(m,[]);
    pieces.get(m).push(g);
  }
  function box(x,b,z,w,H,d,m,yaw=0){part(new THREE.BoxGeometry(w,H,d).rotateY(yaw),m,x,b+H/2,z)}
  function disk(x,b,z,r,H,m,ratio=1,n=56){part(new THREE.CylinderGeometry(r,r,H,n).scale(1,1,ratio),m,x,b+H/2,z)}
  function ring(x,Y,z,r,w,m,ratio=1){part(new THREE.TorusGeometry(r,w,5,64).rotateX(Math.PI/2).scale(1,1,ratio),m,x,Y,z)}
  function bush(x,Y,z,r,H,m){part(new THREE.IcosahedronGeometry(1,0).scale(r,H,r),m,x,Y,z)}
  function board(x,Y,z,w,d,m,wall=false){part(new THREE.PlaneGeometry(w,d).rotateX(wall?0:-Math.PI/2),m,x,Y,z)}
  function rounded(x,b,z,w,H,d,r,m){
    const q=new THREE.Shape(),i=w/2,k=d/2;
    q.moveTo(-i+r,-k);q.lineTo(i-r,-k);q.quadraticCurveTo(i,-k,i,-k+r);
    q.lineTo(i,k-r);q.quadraticCurveTo(i,k,i-r,k);q.lineTo(-i+r,k);q.quadraticCurveTo(-i,k,-i,k-r);
    q.lineTo(-i,-k+r);q.quadraticCurveTo(-i,-k,-i+r,-k);
    part(new THREE.ExtrudeGeometry(q,{depth:H,bevelEnabled:false,curveSegments:6}).rotateX(-Math.PI/2),m,x,b,z);
  }
  // A local timber grain, aged brass edges and enamel nameplates.
  const woodMap=canvasTex(1024,512,g=>{
    g.fillStyle='#864128';g.fillRect(0,0,1024,512);
    for(let i=0;i<3100;i++){
      const X=rngFilm()*1120-100,Y=rngFilm()*512;
      g.strokeStyle=rngFilm()<.55?'#ffb96f2e':'#260d043d';
      g.beginPath();g.moveTo(X,Y);g.quadraticCurveTo(X+90,Y+rngFilm()*12-6,X+40+rngFilm()*320,Y);g.stroke();
    }
    for(let i=0;i<512;i+=51){g.fillStyle='#321b16';g.fillRect(0,i,1024,2)}
  });
  const wood=material('#ffffff',{map:woodMap});
  function sign(text){
    const map=canvasTex(1024,192,g=>{
      g.fillStyle='#241718';g.fillRect(0,0,1024,192);
      g.strokeStyle='#ffc86c';g.lineWidth=5;g.strokeRect(8,8,1008,176);g.lineWidth=2;g.strokeRect(18,18,988,156);
      g.fillStyle='#ffe1a0';g.font='bold 102px Georgia,serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,512,102,930);
      for(const X of [39,985])for(const Y of [38,154]){g.beginPath();g.arc(X,Y,6,0,TAU);g.fill()}
    },{clamp:true});
    return material('#ffffff',{map,emissiveMap:map,emissive:0xffb777});
  }
  const plaque=sign('KOSHAL  CINEMA');
  city.nightHooks.push(n=>{
    bulbs.emissiveIntensity=.42+n*3;ice.emissiveIntensity=.16+n;
    plaque.emissiveIntensity=.24+n*1.8;glass.emissiveIntensity=.05+n*.7;
  });
  // The forecourt meets the outer ring without changing the surrounding ground.
  rounded(0,-5,0,226,5,224,21,lawn);
  rounded(0,.03,0,216,.12,214,18,pavement);
  rounded(0,.16,0,204,.1,202,16,grass);
  rounded(-2,.27,0,166,.12,96,13,pavement);
  box(0,.26,75,32,.22,74,pavement);
  const approach=[];
  for(let i=0;i<=22;i++)approach.push(at(0,108+(Math.hypot(cx,cz)-R.outer-108-RINGS[4].w/2)*i/22));
  const grade=(x,z)=>lerp(y+.39,h(x,z)+.23,smooth(110,Math.hypot(cx,cz)-R.outer-22,Math.hypot(x-cx,z-cz)));
  addMesh(city,ribbon(approach,false,-9,9,grade,0,6),city.mats.granite,false);
  for(let i=1;i<approach.length;i+=3)city.reserve(...approach[i],12);
  rounded(-12,.39,5,100,24,55,6,brick);
  rounded(-12,23.5,5,102,1.9,57,6,dark);
  rounded(-12,25.4,5,100,1.1,55,6,brass);
  rounded(-12,26.5,5,98,.6,53,5,dark);
  board(-12,27.15,5,93,48,wood);
  board(-12,27.23,5,59,11.1,plaque);
  for(const x of [-55,31]){
    for(const v of [-16,26]){disk(x,27.17,v,1.42,.45,trim);box(x,27.63,v,1.65,.08,.32,dark,.6)}
    box(x,27.2,5,1.15,.5,34,brass);
  }
  for(let i=0;i<6;i++)box(-48+i*1.6,27.2,5,.96,.6,12,black);
  // Film magazines double as circular auditoriums.
  for(const X of [-39,11]){
    const Z=-45;
    disk(X,.25,Z,23,21,brick);disk(X,21,Z,24,1.2,trim);disk(X,22,Z,24,4,dark);
    disk(X,26,Z,24,1.4,copper);disk(X,27.4,Z,22.9,.45,brass);
    ring(X,27.95,Z,22.8,.75,trim);ring(X,27.93,Z,20.6,.34,dark);
    for(let k=0;k<6;k++){
      const ang=(k+.5)*TAU/6,u=X+Math.cos(ang)*13.4,v=Z+Math.sin(ang)*13.4;
      disk(u,27.87,v,5.7,.08,black,1,32);ring(u,27.99,v,5.65,.45,copper);
      disk(u,27.98,v,4.95,.08,metal,1,28);ring(u,28.03,v,5.05,.32,dark);
    }
    disk(X,27.9,Z,5.7,.87,copper);disk(X,28.77,Z,4,.65,trim);disk(X,29.42,Z,2,.6,black);
    ring(X,29.9,Z,2.4,.28,brass);
    for(let j=0;j<22;j++)box(X+23*Math.sin(j*TAU/22),.38,Z+23*Math.cos(j*TAU/22),1.3,20.6,.8,cream,j*TAU/22);
  }
  // A bellows-shaped screening wing ends in a glazed lens.
  box(42,.4,5,12,22,24,dark);
  for(let j=0;j<12;j++){
    const w=11+j*1.28;
    box(48+j*2.6,.38,5,2.67,21+j*.33,2*w,j%2?copper:dark);
  }
  box(79,.4,5,3.8,25,53,brass);box(82,.4,5,2.25,24,51,glass);
  for(let i=-4;i<=4;i++)box(83.2,.4,5+i*5,.6,23.8,.66,trim);
  // Curved brass marquee, fluted piers, glowing doors and red carpet.
  for(let i=-12;i<=6;i++){
    const u=4*i;
    box(u,.42,32.64,3.94,17,.44,glass);box(u+2,.4,33,.48,17,.63,brass);
    box(u,7.9,33,4,.36,.44,trim);
  }
  for(const u of [-55,-34,27]){
    box(u,.38,33,5,23,3,copper);
    for(let k=-2;k<=2;k++)box(u+k,.4,34.7,.48,24-Math.abs(k)*1.35,1,trim);
  }
  for(let i=0;i<4;i++)rounded(-3,8+i*.7,37,52-i*1.2,.72,16-i*1.3,5,i%2?brass:bulbs);
  for(let j=-10;j<10;j++)bush(-2+2.05*j,7.92,44,.34,.34,bulbs);
  box(-5,12.5,33.9,53,10,1.7,black);board(-5,17.5,34.8,52,9.7,plaque,true);
  box(0,.51,63,11,.14,60,carpet);
  for(const side of [-1,1]){
    box(side*5.42,.66,63,.23,.06,60,trim);
    for(let k=0;k<7;k++){
      const X=side*7,Z=47+k*7;
      disk(X,.51,Z,.23,2.3,brass,1,8);bush(X,3,Z,.54,.54,bulbs);
    }
    const X=side*49,Z=73;
    disk(X,.29,Z,31,.15,leaves,.72);disk(X,.46,Z,28,.22,cream,.67);
    disk(X,.69,Z,26,.25,pool,.623);ring(X,1,Z,25.8,.55,trim,.62);
    disk(X,.94,Z,4,1.15,cream);disk(X,2,Z,2.5,1.5,brass);
    for(let k=0;k<10;k++){
      const ang=k*TAU/10,pts=[];
      for(let j=0;j<=10;j++){
        const t=j/10;
        pts.push(new THREE.Vector3(X+Math.cos(ang)*t*10,3.6+19*t*(1-t)-t*2.6,Z+Math.sin(ang)*t*7));
      }
      part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),10,.15,4,false),ice,0,0,0);
    }
    for(let k=0;k<104;k++){
      const t=TAU*k/104,xx=X+32*Math.cos(t),zz=Z+22*Math.sin(t);
      bush(xx,.9,zz,1.8,1.25,leaves);
      bush(xx,1.8,zz,1.24,.78,petals[(k>>3)%4]);
    }
  }
  // Miniature landscape frames, brass sprocket holes and a continuous dark strip.
  const film=canvasTex(1024,256,g=>{
    g.fillStyle='#21181a';g.fillRect(0,0,1024,256);
    for(let f=0;f<4;f++){
      g.save();g.translate(256*f,0);g.beginPath();g.rect(8,41,240,174);g.clip();
      g.fillStyle=['#efb461','#be6745','#9fd0b9','#d9b8a3'][f];g.fillRect(0,0,256,256);
      g.fillStyle='#ffeb9f';g.beginPath();g.arc(63+42*f,95,30,0,TAU);g.fill();
      for(let j=0;j<3;j++){
        g.fillStyle=['#8c7567','#5c5647','#233537'][j];g.beginPath();g.moveTo(0,226);
        for(let i=0;i<=256;i+=4)g.lineTo(i,119+j*35+23*Math.sin(i*.027+f+j));
        g.lineTo(256,226);g.fill();
      }
      g.restore();
    }
    g.fillStyle='#fff0c9';for(let j=0;j<32;j++)for(const k of [8,229])g.fillRect(j*32+6,k,19,19);
  });
  const ribbonMat=material('#ffffff',{map:film,emissive:0xffc795,emissiveMap:film,emissiveIntensity:.42,side:THREE.DoubleSide});
  const curve=new THREE.CatmullRomCurve3([[11,25,-68],[48,24,-81],[80,21,-69],[65,19,-48],[88,15,-32],[100,11,2],[87,7,38],[95,4,65],[84,2,93],[61,.69,102]].map(p=>new THREE.Vector3(...p)));
  const pts=curve.getSpacedPoints(144),pg=new THREE.PlaneGeometry(1,1,144,1),p=pg.attributes.position,edges=[[],[]];
  pts.forEach((v,i)=>{
    const t=i/144,d=curve.getTangentAt(t),n=new THREE.Vector3(-d.z,0,d.x).normalize();
    for(let k=0;k<2;k++){
      const point=v.clone().addScaledVector(n,(k-.5)*10);
      point.y+=(k-.5)*Math.sin(t*TAU*3)*3;
      p.setXYZ(i+145*k,...point.toArray());pg.attributes.uv.setXY(i+145*k,6.5*t,1-k);
      edges[k].push(point);
    }
    if(i%12===6)disk(v.x,.32,v.z,.45,v.y-.3,copper,1,8);
  });
  pg.computeVertexNormals();part(pg,ribbonMat,0,0,0);
  for(const edge of edges)part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge),144,.21,4,false),brass,0,0,0);
  for(let k=0;k<29;k++){
    const X=-92+6.3*k;
    bush(X,.4,-92,4,2,leaf);bush(X,2.12,-92,2.7,1.2,petals[(k>>2)%5]);
  }
  for(let i=0;i<17;i++){
    const X=-92,Z=-93+i*11;
    bush(X,.4,Z,6,2,leaves);
    for(let j=0;j<3;j++)bush(X+4,1.8,Z-3+j*3,1.83,1.35,petals[(i>>1)%4]);
  }
  // Scalloped flower beds mirror the two reels. Keep the lens side clear
  // so that the strip of film is legible from directly above.
  for(let i=0;i<3;i++){
    const u=-74,v=-61+i*51;
    disk(u,.31,v,9.3,.44,cream,1.64,32);
    disk(u,.76,v,8.7,.31,leaves,1.64,32);
    for(let k=0;k<24;k++){
      const t=TAU*k/24;
      bush(u+6.1*Math.cos(t),1.02,v+11*Math.sin(t),1.85,1.4,petals[(i+2)%5]);
    }
    for(let k=-2;k<=2;k++)bush(u,1.43,v+3*k,2.3,1.4,petals[0]);
  }
  for(let k=0;k<=48;k++){
    const u=-61+1.86*k,v=-78+3.25*Math.cos(k*.23);
    bush(u,.82,v,2.8,1.18,leaves);bush(u,1.72,v,1.82,1.15,petals[(k>>3)%2?2:3]);
  }
  for(const side of [-1,1])for(let j=0;j<4;j++){
    const u=side*24,v=50+j*16;
    disk(u,.46,v,.18,4.8,brass,1,7);bush(u,5.1,v,.69,.88,bulbs);
  }
  function tree(X,Z,i){
    const H=7+rngFilm()*4;
    disk(X,.33,Z,.53,H,dark,1,7);bush(X,H,Z,5,5.8,i%3?leaf:petals[4]);
    bush(X+2,H+3,Z,3.6,4,i%3?leaves:petals[1]);
  }
  for(let i=0;i<17;i++){
    tree(-96+i*12,-106,i);tree(-108,-93+i*11,i);
    if(i<6||i>10)tree(-96+i*12,108,i);
    if(i%2===0)tree(109,-95+11*i,i);
  }
  for(const [m,geos] of pieces){
    const mesh=new THREE.Mesh(mergeGeometries(geos),m);
    mesh.castShadow=mesh.receiveShadow=city.Q.shadows;
    site.add(mesh);
  }
  const pos=(u,b,v)=>{const [X,Z]=at(u,v);return [X,y+b,Z]};
  city.cinema=pos;
  city.labels.push({id:'cinema',name:'Koshal Cinema',or:'କୋଶଲ୍ ସିନେମା',p:pos(0,33,0),cam:pos(0,268,7),
    text:'Two round theatres form the reels of a vintage camera. Follow the curling filmstrip past the bellows wing to the fountains and the brass marquee.'});
}

function buildSkyline(city){
  const district=glassDistrict(city);
  waterfront(city,district);
  district.finish();
  bayReflections(city,district.group);
}

// Terrain-following fields in the gaps between project sites and transport corridors.
// The bay follows the DEM. Sample each berth separately so it sits on the water.
function buildMarina(city) {
  const h=city.ground.h, water=(x,z)=>h(x,z)-WATER_DROP;
  const models=new Map(), random=rng(416), group=new THREE.Group();
  group.name='Hirakhand marina';
  city.scene.add(group);
  // Placements use the bottom centre of each model and dimensions in metres.
  function place(key,x,y,z,width,height,length,yaw=0){
    if(!models.has(key))models.set(key,[]);
    models.get(key).push({x,y,z,width,height,length,yaw});
  }
  const timber=new THREE.MeshStandardMaterial({color:0xa87852,roughness:.83});
  const decks=[],lines=[];
  function deck(x,z,w,d,y){
    decks.push(new THREE.BoxGeometry(w,.46,d).translate(x,y-.23,z));
  }
  const pier=-2290;
  // Four double-sided fingers branch from the promenade's existing north-south walk.
  for(let z=1380;z<bankAt(-pier,1)+52;z+=4){
    const ramp=smooth(bankAt(-pier,1)-15,bankAt(-pier,1)+15,z);
    deck(pier,z,5,4.06,water(pier,z)+1.1+1.08*ramp);
  }
  for(let i=0;i<4;i++){
    const z=1394+i*25;
    for(const side of [-1,1]){
      for(let j=0;j<5;j++){
        const x=pier+side*(5+5*j);
        deck(x,z,5.04,2.5,water(x,z)+1.09);
      }
      const end=pier+side*30;
      place('wooden',end,water(end,z)-.64,z,6,2.08,6);
      for(const lane of [-1,1]){
        const type=(i+(lane===1?1:0)+(side===1?2:0))%4;
        const [key,w,H,l,draft]=[['blue',5,16,17,1.25],['luxury',5.6,8,22,1.35],
          ['aluminum',3,2.25,7,.52],['blue',4.6,14,15,1.1]][type];
        const x=pier+side*(6+l/2),bz=z+lane*(2.5+w/2);
        place(key,x,water(x,bz)-draft,bz,w,H,l,side*Math.PI/2);
        for(const sign of [-1,1]){
          const post=x+sign*l*.39;
          const top=water(post,z)+1.72;
          decks.push(new THREE.CylinderGeometry(.15,.21,2.2,8).translate(post,top-1.1,z+lane));
          beamGeo([post,top-.13,z+lane],[x+sign*l*.29,water(x,bz)+.61,bz-lane*w*.31],.085,lines);
        }
      }
    }
  }
  for(const [x,z,len,angle] of [[-1790,1210,124,1.37],[-2460,1146,105,-1.42]]){
    place('cruise',x,water(x,z)-4,z,len*.23,len*.31,len,angle);
  }
  for(const w of [1550,1690,2370,2470]){
    const x=-w,edge=bankAt(w,0),z=edge+16;
    place('colorful',x,water(x,z)-1.2,z,19,28,14);
    for(let k=-32;k<=10;k+=3){
      deck(x,edge+k,3,3.07,h(x,edge+k)+.66);
    }
  }
  addMesh(city,mergeGeometries(decks),timber);
  addMesh(city,mergeGeometries(lines),city.mats.metal,false);
  // Tall exposed-root trees frame the houses and the plaza, leaving paths clear.
  for(const side of [0,1]){
    for(let w=side?1760:1380;w<2640;w+=30+random()*18){
      if(side?(Math.abs(w-1985)<78||Math.abs(w+pier)<34):(w>1760&&w<2240))continue;
      const z=bankAt(w,side)+(side?31+random()*5:-49-random()*10);
      const H=15+random()*11;
      place('tall',-w,h(-w,z)-.35,z,H*.5,H,H*.46,random()*TAU);
    }
  }
  let disposed=false;
  const resources=new Set([timber]);
  city.disposeMarina=()=>{
    disposed=true;
    for(const resource of resources)resource.dispose();
    resources.clear();
  };
  // Beyond the bay use a lightweight canopy and trunk for each detailed tree.
  const treeLOD=new THREE.LOD(),nearTrees=new THREE.Group(),farTrees=new THREE.Group();
  treeLOD.position.set(-2050,0,1130);
  for(const g of [nearTrees,farTrees])g.position.copy(treeLOD.position).negate();
  treeLOD.addLevel(nearTrees,0);
  treeLOD.addLevel(farTrees,city.Q.low?1050:1600,.12);
  group.add(treeLOD);
  const trees=models.get('tall');
  for(const crown of [false,true]){
    const geometry=crown?new THREE.IcosahedronGeometry(1,0):new THREE.CylinderGeometry(.2,.42,1,5);
    const material=new THREE.MeshStandardMaterial({color:crown?0x386337:0x745641});
    const mesh=new THREE.InstancedMesh(geometry,material,trees.length);
    trees.forEach(({x,y,z,height:H},i)=>{
      const matrix=crown?new THREE.Matrix4().makeScale(H*.22,H*.14,H*.2):new THREE.Matrix4().makeScale(1,H*.85,1);
      mesh.setMatrixAt(i,matrix.setPosition(x,y+H*(crown?.86:.425),z));
    });
    resources.add(material);resources.add(mesh);
    farTrees.add(mesh);
  }
  async function install(loader,key,spots){
    const src=window.KoshalMarina?.[key]||new URL('../models/marina/'+key+'.glb',import.meta.url).href;
    const {scene}=await loader.loadAsync(src);
    const bounds=new THREE.Box3().setFromObject(scene), size=bounds.getSize(new THREE.Vector3());
    const base=bounds.getCenter(new THREE.Vector3());base.y=bounds.min.y;
    scene.traverse(part=>{
      if(!part.isMesh)return;
      const {material,geometry}=part;
      for(const item of [material,geometry,material.map]){
        if(!item)continue;
        if(disposed)item.dispose();else resources.add(item);
      }
      if(disposed)return;
      const batch=new THREE.InstancedMesh(geometry,material,spots.length);
      batch.name=key;
      spots.forEach(({x,y,z,width,height,length,yaw},i)=>{
        const matrix=new THREE.Matrix4().makeRotationY(yaw).setPosition(x,y,z);
        matrix.scale(new THREE.Vector3(width/size.x,height/size.y,length/size.z));
        matrix.multiply(new THREE.Matrix4().makeTranslation(-base.x,-base.y,-base.z));
        batch.setMatrixAt(i,matrix.multiply(part.matrixWorld));
      });
      batch.castShadow=!!city.Q.shadows;
      batch.receiveShadow=true;
      (key==='tall'?nearTrees:group).add(batch);
      resources.add(batch);
    });
  }
  const loader=new GLTFLoader();
  city.marinaReady=Promise.all([...models].map(([key,spots])=>
    install(loader,key,spots).catch(err=>console.warn('Could not load marina model',key,err))));
}

function buildBeach(city){
  const {ground:{h},mats:M}=city,rand=rng(601);
  const sand=canvasTex(256,256,g=>{
    g.fillStyle='#fff9e8';g.fillRect(0,0,256,256);
    speckle(g,256,256,9500,['#ddbf8c55','#ffffff','#c3af8833'],1.7,rand);
  });
  const beachMat=new THREE.MeshStandardMaterial({map:sand,roughness:1,side:THREE.DoubleSide});
  for(const bank of [0,1])addMesh(city,baySurface(h,bank),beachMat,false);
  const blocks=new Map(), homes=new Acc(), shops=new Acc(), roofs=new Acc();
  const teal=new THREE.MeshStandardMaterial({color:0x087572});
  const orange=new THREE.MeshStandardMaterial({color:0xe57432});
  function box(mat,x,y,z,w,H,d){
    if(!blocks.has(mat))blocks.set(mat,[]);
    blocks.get(mat).push(new THREE.BoxGeometry(w,H,d).translate(x,y,z));
  }
  function building(acc,x,z,w,d,H,tint){
    const y=h(x,z);
    acc.box(x,y-2,z,w,d,H+2,0,hex(tint),{sx:4,sy:3.6,topAcc:roofs,topCol:hex('#eadbc3'),tx:6});
    city.reserve(x,z,Math.hypot(w,d)/2+6);
  }
  for(const side of [-1,1])for(let i=0;i<3;i++){
    const x=-2020+side*(67+65*i);
    for(const z of [108,181,304,380]){
      const H=18+4*((i+z)%6);
      building(homes,x,z,46,34,H,i===1?'#e3b080':'#fff1d7');
      box(teal,x,h(x,z)+H+1,z,21,2,15);
    }
  }
  for(const side of [-1,1])for(let i=0;i<5;i++){
    const x=-2020+side*(48+i*37);
    for(const z of [481,573]){
      building(shops,x,z,33,31,9,'#f4d1ac');
      box(i%2?orange:teal,x,h(x,z)+5,z+(z===481?-17:17),34,.7,6);
    }
  }
  addMesh(city,homes.geometry(),M.resFacade);
  addMesh(city,shops.geometry(),M.officeFacade);
  addMesh(city,roofs.geometry(),M.roof);
  for(const z of [458,596]) for(const sign of [-1,1]){
    const path=resample([[-2020+sign*16,z],[-2020+sign*202,z]],5,false);
    addMesh(city,ribbon(path,false,-3,3,h,.27,7),M.granite,false);
  }
  // Public sports hall with a clerestory, shaded glass frontage and two courts.
  const x=-1918,z=683,y=h(x,z);
  city.reserve(x,z,93);
  box(M.sandstone,x,y+2,z,144,9,82);
  box(M.towerGlass,x,y+12,z,141,12,80);
  box(teal,x,y+19,z,152,3,90);
  box(M.glassHall,x,y+22,z,110,5,47);
  box(M.white,x,y+25,z,115,1,52);
  for(let j=-7;j<=7;j++) box(M.white,x+10*j,y+9,z+41,1.4,19,3);
  box(orange,x,y+6,z+45,74,1,11);
  const sign=canvasTex(1024,128,g=>{
    g.fillStyle='#063c43';g.fillRect(0,0,1024,128);g.fillStyle='#fff';
    g.font='bold 88px sans-serif';g.textAlign='center';g.fillText('PUBLIC GYM',512,96);
  });
  const panel=addMesh(city,new THREE.PlaneGeometry(61,7.6),new THREE.MeshBasicMaterial({map:sign}),false);
  panel.position.set(x,y+13,z+43);
  const court=canvasTex(512,256,g=>{
    g.fillStyle='#158178';g.fillRect(0,0,512,256);
    g.strokeStyle='white';g.lineWidth=3;g.strokeRect(12,12,488,232);
    g.beginPath();g.arc(256,128,37,0,TAU);g.stroke();g.fillStyle='#fff';g.fillRect(255,12,3,232);
    for(const a of [12,410]){g.fillStyle='#de763b';g.fillRect(a,83,90,90);g.strokeRect(a,83,90,90);}
  });
  for(const a of [-2080,-2150]){
    city.reserve(a,688,40);
    const m=addMesh(city,new THREE.PlaneGeometry(60,30).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({map:court}),false);
    m.position.set(a,h(a,688)+1,688);
    for(const d of [-29,29])box(M.white,a+d,h(a,688)+3,688,.45,5,.45);
  }
  for(const [mat,list] of blocks)addMesh(city,mergeGeometries(list),mat);
  const walk=(points,width)=>addMesh(city,ribbon(resample(points,4,false),false,-width,width,h,.59,6),M.granite,false);
  walk([[-2020,616],[-2020,751],[-2020,bankAt(2020,0)-18]],7);
  walk([[-2180,743],[-1918,743],[-1918,730]],5);
  const promenade=[];
  for(let w=1350;w<=2640;w+=8)promenade.push([-w,bankAt(w,0)-33]);
  walk(promenade,3);
  city.labels.push({id:'beach',name:'Beach public gym',p:[x,y+37,z],cam:[-1970,y+85,905],
    text:'The beach highway links the western expressway to apartments, shops and a public sports hall. Walk past the outdoor courts to the white sand.'});
}

function buildFields(city) {
  const h=city.ground.h, random=rng(927), plots=[], houses=[], trees=[];
  const palette=['#98b643','#668b39','#b6bd49','#d2aa4d','#508353'].map(hex);
  const map=canvasTex(256,256,g=>{
    g.fillStyle='#ddd2a4'; g.fillRect(0,0,256,256);
    g.fillStyle='#ffffff'; g.fillRect(5,5,246,239);
    g.fillStyle='#424d29'; for(let i=8;i<248;i+=8) g.fillRect(i,6,2,238);
    speckle(g,256,244,6500,['#ffffff45','#4e541c55'],2,random);
    g.fillStyle='#5090ac'; g.fillRect(0,247,256,7);
  });
  const centres=[], lanes=[], stores=[], roofs=[], doors=[];
  const belts=[
    // the north-east quadrant by the airport is now homes and a school campus, so no fields there
    [2140,255,5,3], [-590,-1850,5,2], [-1580,-900,4,3],
    [-2000,390,3,2], [1490,1660,3,2]
  ];
  for(const [cx,cz,n,m] of belts){
    for(let i=-n;i<=n;i++) for(let j=-m;j<=m;j++){
      const x=cx+i*94,z=cz+j*74;
      if(Math.hypot(x,z)<1300 || city.blocked(x,z,61) || onRoad(x,z,60))continue;
      if(centres.some(([a,b])=>Math.abs(a-x)<94 && Math.abs(b-z)<74))continue;
      centres.push([x,z]);
      const lane=resample([[x-47,z-34],[x+47,z-34]],8,false);
      lanes.push(ribbon(lane,false,-3,3,h,.41,6));
      const plot=new THREE.PlaneGeometry(91,66,10,8).rotateX(-Math.PI/2);
      const p=plot.attributes.position;
      for(let k=0;k<p.count;k++){
        const a=x+p.getX(k), b=z+p.getZ(k);
        p.setXYZ(k,a,h(a,b)+.38,b);
      }
      plot.computeVertexNormals();
      plots.push(colorize(plot,palette[Math.floor(random()*palette.length)],true));
      // Low packing sheds on the landside of the airport, outside the runway reserve.
      if(z<0 && x>0 && (i+2*j)%4===0 && !city.inBlueCorridor(x,z,36)){
        const y=h(x,z);
        stores.push(new THREE.BoxGeometry(58,10,34).translate(x,y+4,z));
        roofs.push(new THREE.BoxGeometry(61,1,37).translate(x,y+9.5,z));
        for(const offset of [-20,-10,0,10,20])
          doors.push(new THREE.BoxGeometry(7,6,.4).translate(x+offset,y+3,z-17));
      }else if((i+3*j)%7===0 && !city.inBlueCorridor(x,z,43)){
        for(let k=-2;k<=2;k++){
          const a=x+k*15;
          const roof=new THREE.CylinderGeometry(5,5,46,10,1,false,-Math.PI/2,Math.PI);
          houses.push(roof.rotateX(Math.PI/2).translate(a,h(a,z)+.25,z));
        }
      }
      for(let k=-3;k<=3;k++){
        const a=x+k*12,b=z+32;
        trees.push([a,h(a,b),b]);
      }

    }
  }
  function layer(parts,material){
    if(!parts.length)return;
    const mesh=new THREE.Mesh(mergeGeometries(parts),material);
    mesh.receiveShadow=city.Q.shadows;
    city.scene.add(mesh);
  }
  for(const [x,z] of centres)city.reserve(x,z,52);
  layer(lanes,new THREE.MeshLambertMaterial({color:0xc2a475}));
  layer(stores,new THREE.MeshStandardMaterial({color:0xeedac0}));
  layer(roofs,new THREE.MeshStandardMaterial({color:0x467483}));
  layer(doors,new THREE.MeshStandardMaterial({color:0x343d42}));
  layer(plots,new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:1}));
  layer(houses,new THREE.MeshStandardMaterial({color:0xc2e1dd,roughness:.32,side:THREE.DoubleSide}));
  const hedge=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),
    new THREE.MeshLambertMaterial({color:0x447131}),trees.length);
  trees.forEach(([x,y,z],i)=>hedge.setMatrixAt(i,new THREE.Matrix4().makeScale(4,3+random()*3,3).setPosition(x,y+2,z)));
  hedge.castShadow=city.Q.shadows;
  city.scene.add(hedge);
  city.labels.push({id:'farms',name:'University farms',p:[2140,h(2140,255)+26,255],
    cam:[2490,280,510],text:'Crop trials, irrigation channels and nursery tunnels on the eastern edge of campus.',minor:true});
}

// CC0 Mint GLBs. Keep the same lots at every distance. Load the detailed
// facades as the camera approaches, once per model rather than once per house.
function neighbourhoodModels(city) {
  const h=city.ground.h, loader=new GLTFLoader(), cache=new Map(), districts=[];
  const bases=new Acc(), resources=new Set();
  let disposed=false;
  function own(item) {
    if(disposed)item.dispose();
    else resources.add(item);
  }
  function load(key,folder='neighbourhoods') {
    if(cache.has(key))return cache.get(key);
    const src=window.KoshalModels?.[key]||new URL('../models/'+folder+'/'+key+'.glb',import.meta.url).href;
    const job=loader.loadAsync(src).then(({scene})=>{
      scene.updateMatrixWorld(true);
      const bounds=new THREE.Box3().setFromObject(scene),size=bounds.getSize(new THREE.Vector3());
      const origin=bounds.getCenter(new THREE.Vector3());origin.y=bounds.min.y;
      const parts=[];
      scene.traverse(part=>{
        if(!part.isMesh)return;
        const {geometry,material}=part;
        own(geometry);own(material);
        if(material.map){own(material.map);material.map.anisotropy=Math.min(4,MAX_ANISO)}
        if(disposed)return;
        material.emissive.setHex(0xffdaa4);material.emissiveMap=material.map;
        const lighting=n=>{material.emissiveIntensity=.04+n*.22};
        lighting(city.night||0);city.nightHooks.push(lighting);
        const matrix=new THREE.Matrix4().makeTranslation(-origin.x,-origin.y,-origin.z).multiply(part.matrixWorld);
        parts.push({geometry,material,matrix,size});
      });
      return parts;
    }).catch(err=>{console.warn('Using local building shapes for '+key,err);return []});
    cache.set(key,job);
    return job;
  }
  function district(x,z,rural=false) {
    const shapes=new Acc(), lots=new Map(),detail=new THREE.Group(),coarse=new THREE.Group();
    const entry={x,z,lots,shapes,detail,coarse,rural,near:false};
    districts.push(entry);
    return (key,x,z,w,d,height,yaw,tint=0xffffff)=>{
      if(city.inBlueCorridor(x,z,Math.hypot(w,d)/2))return;
      const c=Math.cos(yaw),s=Math.sin(yaw),elev=[];
      for(const u of [-w/2,w/2])for(const v of [-d/2,d/2])elev.push(h(x+u*c+v*s,z-u*s+v*c));
      const y=Math.max(h(x,z),...elev)+.22,base=Math.min(...elev)-.45;
      bases.box(x,base,z,w+.42,d+.42,y-base,yaw,hex(rural?'#ad8963':'#c5b9a4'));
      if(!lots.has(key))lots.set(key,[]);
      lots.get(key).push({x,y:y-.08,z,w,d,height,yaw,tint});
      const home=key.endsWith('village-house')||key==='village-school-building';
      const eaves=home?height*.68:height;
      shapes.box(x,y,z,w,d,eaves,yaw,hex('#eee1c6'),{sx:4,sy:3.4,top:!home,topCol:hex('#a2a49b')});
      if(home)pitched(shapes,x,y+eaves,z,w+.4,d+.4,height-eaves,yaw,hex(key==='village-house'?'#76432c':'#c75b32'));
      city.buildings.push([x,z,Math.max(w,d)/2,y+height]);
    };
  }
  async function refine(site) {
    const groups=await Promise.all([...site.lots].map(async([key,spots])=>({key,spots,parts:await load(key)})));
    if(disposed||groups.some(g=>!g.parts.length))return;
    for(const {key,spots,parts} of groups)for(const {geometry,material,matrix,size} of parts){
      const batch=new THREE.InstancedMesh(geometry,material,spots.length);
      batch.name=key;batch.castShadow=!!city.Q.shadows;batch.receiveShadow=true;
      spots.forEach(({x,y,z,w,d,height,yaw,tint},i)=>{
        const transform=new THREE.Matrix4().makeRotationY(yaw).setPosition(x,y,z);
        transform.scale(new THREE.Vector3(w/size.x,height/size.y,d/size.z));
        batch.setMatrixAt(i,transform.multiply(matrix));
        batch.setColorAt(i,new THREE.Color(tint));
      });
      site.detail.add(batch);own(batch);
    }
    site.ready=true;
    city.neighbourhoodVersion++;
  }
  // Spatially limit the high-detail foliage. The original canopy layer stays
  // visible at all distances, even while a GLB is downloading.
  const plantings=new Map(), prng=rng(20271);
  const exclusions=[[135,470,26],[315,470,26],[195,445,18],[45,455,30],[225,460,45]]
    .map(([a,r,rad])=>[...polar(r,a),rad+4]);
  city.plant=(key,x,z,height,base=h(x,z))=>{
    if(city.inPavilion?.(x,z,4))return;
    if(exclusions.some(([cx,cz,r])=>Math.hypot(cx-x,cz-z)<r))return;
    if(!plantings.has(key))plantings.set(key,{key,sites:[],limit:height>4?50:24});
    plantings.get(key).sites.push({x,y:base-.06,z,height,yaw:prng()*TAU});
  };
  function gardens(){
    const palm='coconut-palm-with-coconuts',flower='magnolia-tree-in-bloom';
    for(const site of city.townships){
      for(let i=0;i<36;i++){
        const a=i*TAU/36;
        for(const da of [-.035,.035])
          city.plant(i%2?'pink-azalea-bush':'flowering-rose-bush',site.x+166*Math.cos(a+da),site.z+166*Math.sin(a+da),2.3);
        city.plant(i%3?palm:flower,site.x+165*Math.cos(a),site.z+165*Math.sin(a),8+prng()*4);
      }
    }
    for(const r of [R.plaza+47,R.garden-17,R.inner+38,R.outer+42]){
      for(let i=0;i<180;i++){
        const [x,z]=polar(r,2*i+1);
        if(onRoad(x,z,5)||inWater(x,z,-8)||city.blocked(x,z,4,{trees:true}))continue;
        city.plant(i%3===0?flower:palm,x,z,7+prng()*6);
        for(const side of [-1,1])city.plant(side<0?'pink-azalea-bush':'flowering-rose-bush',...polar(r,2*i+1+side*130/r),1.6);
      }
    }
    for(let w=1170;w<2730;w+=24){
      for(const side of [0,1]){
        const x=-w,z=bankAt(w,side)+(side?21:-28);
        if(!onRoad(x,z,3)&&!inWater(x,z,-3))city.plant(palm,x,z,10+prng()*4);
      }
    }
    for(const label of city.labels.filter(l=>l.project)){
      const [x,,z]=label.p;
      for(let i=0;i<14;i++){
        const [u,v]=polar(132,360*i/14);
        if(!onRoad(x+u,z+v,9)&&!inWater(x+u,z+v,-5)&&!city.blocked(x+u,z+v,3,{trees:true}))
          city.plant(i%3?flower:'green-bamboo-stalks',x+u,z+v,7.5);
      }
    }
    // Keep the 10-metre civic walk open. Alternate beds on both sides.
    for(let section=0;section<12;section++){
      for(let i=0;i<40;i++){
        const a=section*30+6+i*.46;
        for(const r of [448,462]){
          city.plant((i<20)===(r===448)?'pink-azalea-bush':'flowering-rose-bush',...polar(r,a),1.8);
          if(i%6===0)city.plant(i%12?palm:flower,...polar(r===448?444:466,a),10);
        }
      }
    }
    city.plantedCount=[...plantings.values()].reduce((sum,g)=>sum+g.sites.length,0);
  }
  const growth=new THREE.Matrix4(),scale=new THREE.Vector3();
  function closePlants(p){
    for(const g of plantings.values()){
      const moved=!g.last||g.last.distanceToSquared(p)>144;
      if(!moved)continue;
      g.last=p.clone();
      const limit=g.limit===50?520:200;
      const points=[];
      for(const s of g.sites){
        s.range=(s.x-p.x)**2+(s.z-p.z)**2+(s.y-p.y)**2;
        if(s.range<limit*limit)points.push(s);
      }
      if(!points.length){if(g.batch)g.batch.count=0;continue}
      if(!g.job){
        g.job=load(g.key,'plants').then(([part])=>{
          if(!part||disposed)return;
          const batch=new THREE.InstancedMesh(part.geometry,part.material,g.limit);
          batch.name=g.key;batch.count=0;batch.receiveShadow=true;
          batch.castShadow=city.Q.shadows&&g.limit===50;
          g.batch=batch;g.part=part;g.last=null;
          own(batch);city.scene.add(batch);city.neighbourhoodVersion++;
        });
      }
      if(!g.batch)continue;
      points.sort((a,b)=>a.range-b.range);
      g.batch.count=Math.min(points.length,city.Q.low?Math.ceil(g.limit*.55):g.limit);
      for(let i=0;i<g.batch.count;i++){
        const s=points[i];
        growth.makeRotationY(s.yaw).setPosition(s.x,s.y,s.z);
        growth.scale(scale.setScalar(s.height/g.part.size.y));
        g.batch.setMatrixAt(i,growth.multiply(g.part.matrix));
      }
      g.batch.instanceMatrix.needsUpdate=true;g.batch.computeBoundingSphere();
    }
  }
  // The moving herds and the safari cameras share positions. Meshes keep
  // their natural proportions and use the same terrain contact as the herd.
  function wildlife(herds) {
    const types={
      elephant:['asian-elephant','Asian elephant',3.6],tiger:['bengal-tiger','Bengal tiger',1.35],
      lion:['asiatic-lion','Asiatic lion',1.55],leopard:['leopard','Leopard',1.12],
      panther:['black-leopard','Black leopard',1.08],deer:['axis-deer','Axis deer',1.6],
      blackbuck:['blackbuck','Blackbuck',1.3],giraffe:['giraffe','Giraffe',5.5],
      gaur:['gaur','Gaur',2.3],rhino:['rhinoceros','Rhinoceros',2.2],
      croc:['crocodile','Crocodile',1.15],zebra:['plains-zebra','Plains zebra',1.75]
    };
    city.safari=herds.filter(g=>types[g.kind]);
    for(const herd of city.safari){
      [herd.key,herd.title,herd.height]=types[herd.kind];
      herd.avg=herd.list.reduce((v,a)=>v+a.s,0)/herd.list.length;
    }
    const matrix=new THREE.Matrix4();
    const shadow=canvasTex(64,64,g=>{
      const fade=g.createRadialGradient(32,32,2,32,32,32);
      fade.addColorStop(0,'#1d160ebe');fade.addColorStop(1,'#1d160e00');
      g.fillStyle=fade;g.fillRect(0,0,64,64);
    });
    const patch=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
    const shade=new THREE.MeshBasicMaterial({transparent:true,map:shadow,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-2});
    own(shadow);own(shade);own(patch);
    city.closeAnimals=p=>{
      for(const herd of city.safari){
        const {im,zn,list,key}=herd;
        const d=Math.hypot(zn.x-p.x,zn.z-p.z,p.y)-Math.max(zn.rx,zn.rz);
        if(!herd.job&&d<540){
          herd.job=load(key,'wildlife').then(([part])=>{
            if(!part||disposed)return;
            const batch=new THREE.InstancedMesh(part.geometry,part.material,list.length);
            batch.castShadow=city.Q.shadows;batch.receiveShadow=true;batch.name=key;
            batch.frustumCulled=false;batch.visible=false;
            const foot=new THREE.InstancedMesh(patch,shade,list.length);
            foot.frustumCulled=false;foot.visible=false;
            herd.batch=batch;herd.part=part;herd.foot=foot;
            city.scene.add(foot);own(foot);
            city.scene.add(batch);own(batch);city.neighbourhoodVersion++;
          });
        }
        if(!herd.batch)continue;
        const {batch,part}=herd;
        herd.foot.visible=batch.visible=d<340;im.visible=!batch.visible;
        if(!batch.visible)continue;
        for(let i=0;i<list.length;i++){
          const a=list[i];
          const y=herd.kind==='croc'?Math.max(h(a.x,a.z),city.wildlife.lake[1]-.2):h(a.x,a.z);
          const level=y+.245;
          matrix.makeRotationY(a.yaw).setPosition(a.x,level+.045,a.z);
          matrix.scale(scale.set(herd.height*1.35,1,herd.height*2.65));
          herd.foot.setMatrixAt(i,matrix);
          matrix.makeRotationY(a.yaw).setPosition(a.x,level,a.z);
          matrix.scale(scale.setScalar(herd.height*a.s/herd.avg/part.size.y));
          batch.setMatrixAt(i,matrix.multiply(part.matrix));
        }
        batch.instanceMatrix.needsUpdate=herd.foot.instanceMatrix.needsUpdate=true;
      }
    };
  }
  function finishNeighbourhoods(){
    gardens();
    city.neighbourhoodVersion=0;
    if(bases.count)city.scene.add(new THREE.Mesh(bases.geometry(),city.mats.stoneV));
    for(const site of districts){
      const block=new THREE.Mesh(site.shapes.geometry(),site.rural?city.mats.house:city.mats.resFacade);
      site.shapes=null;
      block.receiveShadow=block.castShadow=!!city.Q.shadows;
      site.coarse.add(block);site.detail.visible=false;
      city.scene.add(site.coarse,site.detail);
    }
    city.updateNeighbourhoods=()=>{
      const p=city.camera.position;
      if(!city.raceTrack){closePlants(p);city.closeAnimals?.(p)}
      for(const site of districts){
        const limit=(site.rural?440:720)*(city.Q.low?1:1.2)+(site.near?80:0);
        const distance=Math.hypot(site.x-p.x,p.y,site.z-p.z);
        site.near=distance<limit;
        if(!city.raceTrack&&!site.job&&distance<limit+180)site.job=refine(site);
        site.detail.visible=!!(site.ready&&site.near);
        site.coarse.visible=!site.detail.visible;
      }
    };
    city.disposeNeighbourhoods=()=>{disposed=true;resources.forEach(item=>item.dispose());resources.clear()};
  }
  return {district,finish:finishNeighbourhoods,wildlife};
}

function buildVillages(city, Q) {
  const rnd=rng(8721),h=city.ground.h, runs=[], lanes=new Acc(),fields=new Acc(), yards=new Acc();
  city.villages=[];city.farmTrees=[];
  const palm='coconut-palm-with-coconuts',bamboo='green-bamboo-stalks';
  const palette=['#86ad45','#a9be4b','#dfb94e','#96a73e','#7c9c36','#9bb746','#709338'].map(hex);
  const crop=canvasTex(256,256,g=>{
    g.fillStyle='#cfdcaa';g.fillRect(0,0,256,256);
    for(let row=0;row<256;row+=6){
      g.fillStyle=row%12?'#ecf6d4':'#f8fce3';g.fillRect(0,row,256,4);
      g.fillStyle='#93ad73';g.fillRect(0,row+4,256,1);
    }
    speckle(g,256,256,9500,['#ffffff3a','#4d702833'],2,rnd);
    g.fillStyle='#947335';g.fillRect(0,0,256,4);g.fillRect(0,0,4,256);
    g.fillStyle='#97cbcc';g.fillRect(0,4,256,6);
  });
  // Grow strings of hamlets outwards from the four trunk roads. Keep the
  // farm belt, the access lanes and the existing protected sites separate.
  for(const hw of HIGHWAYS.slice(0,4)){
    const [endX,endZ]=hw.pts.at(-1), [startX,startZ]=hw.pts.at(-2);
    const northSouth=hw.id==='n'||hw.id==='s';
    for(const sign of [-1,1])for(let j=0;j<5;j++){
      const m=3000+j*692+rnd()*145;
      const x=northSouth?0:Math.sign(endX)*m;
      const z=northSouth?Math.sign(endZ)*m:startZ+(endZ-startZ)*(x-startX)/(endX-startX);
      const yaw=northSouth?sign*Math.PI/2:sign>0?0:Math.PI;
      const dx=Math.sin(yaw),dz=Math.cos(yaw);
      runs.push({x,z,yaw,dx,dz,last:HWY_W/2-1,done:false});
    }
  }
  const swatches=['#b28a57','#d5b27c','#bc905d'].map(hex);
  for(let row=0;row<7&&city.villages.length<48;row++)for(const run of runs){
    if(run.done||city.villages.length===48)continue;
    const {x,z,yaw,dx,dz}=run,offset=425+row*722+80*rnd();
    const vx=x+offset*dx,vz=z+offset*dz;
    const at=(u,v)=>[vx+u*dz+v*dx,vz-u*dx+v*dz];
    if(city.ring&&Math.hypot(vx,vz)<city.ring.rAt(bearingOf(vx,vz))+64+260)continue;
    if(city.blocked(vx,vz,252,{country:true})||onRoad(vx,vz,250)||inWater(vx,vz,-250)
       ||city.villages.some(([a,b])=>Math.hypot(vx-a,vz-b)<640))continue;
    let roadOK=true;
    for(let d=Math.max(85,run.last+96);d<offset-180;d+=25){
      const a=x+d*dx,b=z+d*dz;
      if(city.blocked(a,b,9,{country:true})||inWater(a,b,-12)){roadOK=false;break}
    }
    if(!roadOK){run.done=true;continue}
    const heights=[];
    for(let a=-155;a<=155;a+=31)for(let b=-155;b<=155;b+=31)heights.push(h(...at(a,b)));
    if(Math.max(...heights)-Math.min(...heights)>14)continue;
    const vi=city.villages.length,shape=vi%3;
    city.villages.push([vx,vz,yaw,shape]);
    const put=city.neighbourhoods.district(vx,vz,true);
    const area=(acc,u,v,w,d,col,rise,step=18)=>{
      const n=Math.ceil(w/step),m=Math.ceil(d/step);
      function vertex(a,b){
        const [px,pz]=at(u+w*(a/n-.5),v+d*(b/m-.5));
        return [px,h(px,pz)+rise,pz];
      }
      for(let a=0;a<n;a++)for(let b=0;b<m;b++)
        acc.quad(vertex(a,b+1),vertex(a+1,b+1),vertex(a+1,b),vertex(a,b),
          [[a/n,(b+1)/m],[(a+1)/n,(b+1)/m],[(a+1)/n,b/m],[a/n,b/m]],col,[0,1,0]);
    };
    const from=run.last-offset;
    area(lanes,0,(from+164)/2,7.8,164-from,hex('#b5946e'),.34,10);
    for(let v=from+10;v<-168;v+=24){
      const [tx,tz]=at(0,v);city.reserve(tx,tz,14);
      if(rnd()<.65)city.farmTrees.push(['tall',...at(rnd()<.5?-7:7,v),2.5+rnd()*1.8]);
    }
    run.last=offset+163;
    area(lanes,0,0,329,5.4,hex('#d9b884'),.35,10);
    area(yards,0,0,126,117,swatches[shape],.21);
    // Irrigated strips frame the housing cluster. Bunds run along
    // each plot and connect the two village lanes to the water channels.
    for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){
      if(!a||!b||Math.abs(a)===1&&Math.abs(b)===1)continue;
      const u=Math.sign(a)*(Math.abs(a)*54-22),v=Math.sign(b)*(Math.abs(b)*52-20);
      const hue=(rnd()*palette.length)|0;
      if(a===-1&&b===2){
        area(yards,u,v,52,50,hex('#76954b'),.24);
      }else if(shape===1&&Math.abs(a)===3){
        for(const off of [-13,13])area(fields,u+off,v,25,50,palette[(hue+(off>0?2:0))%7],.29);
      }else area(fields,u,v,52,50,palette[shape===2&&rnd()<.44?2:hue],.29);
    }
    for(const side of [-1,1]){
      area(lanes,side*58,0,2.1,310,hex('#598c93'),.36,10);
      for(const k of [-1,1])area(lanes,side*58,k*12,3.2,4,hex('#c9aa87'),.4);
      for(const v of [-34,34]){
        area(lanes,0,v,111,3.6,hex('#e3c799'),.37);
        for(const u of [13,30,47]){
          if(v>0&&u===47||shape===1&&u===30&&v<0)continue;
          const dv=10+rnd()*1.3;
          for(const flank of [-1,1]){
            const key=rnd()<.69?'indian-village-house':'village-house';
            put(key,...at(u*side,v+dv*flank),10+rnd()*2,10+rnd()*3,5.9+rnd()*1.6,yaw+(flank>0?Math.PI:0),
                [0xffffff,0xffecd6,0xe0ecff][Math.floor(rnd()*3)]);
          }
        }
      }
      for(let j=0;j<9;j++)city.farmTrees.push(['round',...at(side*(6+j*6),-54+rnd()*2),1.8+rnd()*2]);
      for(const v of [-14,14,54,106,-121])city.plant(palm,...at(side*55,v),9+rnd()*4);
      city.plant(bamboo,...at(side*43,51),7);
    }
    put('village-school-building',...at(-29,11),26,11,7,yaw+Math.PI);
    put('indian-market-shop-row',...at(18,-10),15,10,8,yaw);
    put('poultry-farm-shed',...at(37,10),24,10,5.8,yaw+Math.PI);
    for(let u=35;u<=46;u+=11)put('grain-silo',...at(u,-10),7,7,11+2*rnd(),yaw);
    // A working edge: planted rows, an orchard and shade at the school.
    for(let i=0;i<5;i++)for(let j=0;j<4;j++)
      city.farmTrees.push(['round',...at(-50+i*9,71+j*10),2.5+rnd()]);
    for(let j=0;j<10;j++){
      city.plant('rice-plant',...at(11+j*1.6,61),1.15);
      city.plant('corn-stalk-plant',...at(35+j*1.6,61),2.2);
    }
    for(const u of [-50,-12,7])city.farmTrees.push(['wide',...at(u,9),3.5]);
    city.reserve(vx,vz,236);
  }
  for(const [layer,map] of [[fields,crop],[lanes,null],[yards,null]]){
    if(!layer.count)continue;
    const mesh=new THREE.Mesh(layer.geometry(),new THREE.MeshLambertMaterial({vertexColors:true,map}));
    mesh.receiveShadow=Q.shadows;city.scene.add(mesh);
  }
  if(!city.villages.length)return;
  const [x,z]=city.villages[0],y=h(x,z);
  city.labels.push({id:'villages',name:'Farming villages',or:'ଚାଷୀ ଗାଁ',p:[x,y+20,z],
    cam:[x+125,y+88,z+116],text:city.villages.length+' proposed villages sit along the four approach roads. Irrigated plots surround tiled houses, a school, a market and grain stores.'});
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

/* ================================================================ vegetation: forests, groves, field rows, shrubs and grass
   Approach after a populate-and-instance workflow (random scatter on a surface with varied scale, rotation and species,
   every copy sharing one geometry) and a painted-foliage approach (density brushes, thousands of instances, culling).
   All geometry here is original and procedural. */
function vegGeometries() {
  const tint = (g, c) => colorize(g.index ? g.toNonIndexed() : g, c);
  const trunk = (hgt, r0 = 0.06, r1 = 0.1) => { const t = new THREE.CylinderGeometry(r0, r1, hgt, 5, 1, true); t.translate(0, hgt / 2, 0); return tint(t, [0.42, 0.3, 0.2]); };
  const blob = (sx, sy, sz, x, y, z, seed, c = [1, 1, 1]) => { const g = new THREE.IcosahedronGeometry(1, 0); g.scale(sx, sy, sz); g.translate(x, y, z); const p = g.attributes.position, r = rng(seed); for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + (r() - 0.5) * 0.16), p.getY(i), p.getZ(i) * (1 + (r() - 0.5) * 0.16)); return tint(g, c); };
  const merge = (list) => { const g = mergeGeometries(list); g.computeVertexNormals(); return g; };
  const G = {};
  // broad dome: mango, neem, banyan, flowering gulmohar and amaltas (colour comes from the instance)
  G.dome = merge([trunk(0.45), blob(0.62, 0.42, 0.62, 0, 0.78, 0, 3), blob(0.4, 0.32, 0.4, 0.28, 0.95, -0.15, 5, [0.9, 0.95, 0.9]), blob(0.38, 0.3, 0.38, -0.3, 0.9, 0.2, 7, [0.92, 0.9, 0.92])]);
  // upright oval: sal, teak, ashoka
  G.oval = merge([trunk(0.4, 0.05, 0.08), blob(0.32, 0.62, 0.32, 0, 0.95, 0, 11), blob(0.22, 0.34, 0.22, 0.12, 1.35, 0.05, 13, [0.92, 0.95, 0.9])]);
  // bamboo clump
  { const parts = []; const r = rng(17); for (let i = 0; i < 9; i++) { const c = new THREE.ConeGeometry(0.07, 1, 4, 1, true); c.translate(0, 0.5, 0); c.rotateZ((r() - 0.5) * 0.7); c.rotateY(r() * TAU); c.translate((r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.2); parts.push(tint(c, [0.75, 0.9, 0.55])); } G.bamboo = merge(parts); }
  // shrub and hedge clumps
  G.shrub = merge([blob(0.55, 0.42, 0.55, 0, 0.32, 0, 19), blob(0.35, 0.3, 0.35, 0.4, 0.22, 0.1, 23, [0.9, 0.92, 0.9])]);
  // grass tuft or flowers: three crossed blades, both sides drawn
  { const parts = []; for (let i = 0; i < 3; i++) { const b = new THREE.PlaneGeometry(0.5, 1, 1, 1); b.translate(0, 0.5, 0); const p = b.attributes.position; p.setX(2, 0); p.setX(3, 0); b.rotateY(i * Math.PI / 3); parts.push(tint(b, [1, 1, 1])); } G.tuft = mergeGeometries(parts); G.tuft.computeVertexNormals(); }
  return G;
}
function vegMaterial(city, sway, side) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true, side: side || THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = city.windU;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 wp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        float sw = sin(uWind * 1.3 + wp.x * 0.031 + wp.y * 0.027) * 0.5 + sin(uWind * 2.7 + wp.x * 0.11) * 0.25;
        transformed.x += sw * ${sway.toFixed(3)} * max(transformed.y - 0.35, 0.0);
        transformed.z += sw * ${(sway * 0.6).toFixed(3)} * max(transformed.y - 0.35, 0.0);
      #endif`);
  };
  m.customProgramCacheKey = () => 'veg' + sway + (side || 0);
  return m;
}
// The grove opposite the skyline sits on the north bank. Behind the towers
// a separate belt of tall broadleaf trees follows the ground south and west.
function buildRainforest(city,free,noise){
  const random=rng(347950),trees=[],under=[],groups=new Map(),h=city.ground.h;
  const low=city.Q.low;
  const cell=low?17:15.5;
  const palette=['#246342','#36773c','#3c7433','#488740','#16573f','#488036','#6f923c','#356330'].map(s=>new THREE.Color(s));
  // Each cluster has its own age, colour and height. Leave the ring of
  // villages, solar array, animal habitats, rail and all link roads clear.
  for(let u=1050;u<4650;u+=cell)for(let v=1500;v<4100;v+=cell){
    const x=-u+cell*(random()-.5),z=v+cell*(random()-.5);
    const left=3320+170*Math.cos(z*.006)+1100*smooth(1650,2310,z);
    const north=1890-305*smooth(2760,3430,u)+noise(x,z,90)*42;
    const rim=Math.min(left-u,u-1185-145*Math.sin(z*.006),z-north,3650+350*Math.sin(u*.007)-z);
    if(rim<0||!free(x,z,14)||!free(x-12,z,5)||!free(x+12,z,5)||!free(x,z+12,5)||!free(x,z-12,5))continue;
    const edge=smooth(0,150,rim),age=noise(x,z,113),swale=noise(x,z,278);
    const emergent=random()<.15;
    const H=(emergent?57+random()*17:27+age*16+random()*15)*(.67+.33*edge);
    const radius=(emergent?14:12)*(1+random()*.52)*(.8+swale*.4);
    const key=Math.floor(u/450)*100+Math.floor(v/450);
    if(!groups.has(key))groups.set(key,[]);
    const tile=groups.get(key);
    const tint=palette[(random()*palette.length)|0].clone().multiplyScalar(.6+age*.42+random()*.35);
    tile.push([x,h(x,z)-.32,z,radius,H,random()*TAU,tint]);
    if(!low||random()<.58)under.push([x+5,z+4,9+random()*13,0]);
    trees.push(H);
  }
  // Broad uneven crowns with a darker understory. Geometry is shared across
  // terrain tiles. Only nearby trunks need branches and secondary crowns.
  function form(near){
    const parts=[];
    function tint(geo,c){parts.push(colorize(geo.index?geo.toNonIndexed():geo,c))}
    const stem=new THREE.CylinderGeometry(.026,.059,.77,near?7:4,1,true);
    stem.translate(0,.385,0);tint(stem,[.59,.26,.17]);
    function crown(x,y,z,r,dy,c){
      const shape=new THREE.IcosahedronGeometry(1,0);
      const p=shape.attributes.position;
      for(let i=0;i<p.count;i++){
        const a=p.getX(i),b=p.getY(i),d=p.getZ(i),k=.99+.12*Math.sin(a*37+b*29+d*19);
        p.setXYZ(i,x+a*r*k,y+b*dy*k,z+d*r*.93*k);
      }
      shape.computeVertexNormals();tint(shape,c);
    }
    crown(0,.83,0,1,.19,[.84,1,.89]);
    if(near){
      for(let i=0;i<4;i++){
        const a=i*2.4,r=.51+i*.046;
        const arm=new THREE.CylinderGeometry(.016,.032,.62,4,1,true).rotateZ(-1.19).translate(.29,.64,0).rotateY(a);
        tint(arm,[.65,.31,.23]);
        crown(r*Math.cos(a),.75+i*.035,-r*Math.sin(a),.56,.132,[.63+.08*i,.73+.08*i,.64+.11*i]);
      }
      crown(.15,.94,-.08,.58,.115,[1.1,1.23,1.07]);
    }
    return mergeGeometries(parts);
  }
  const high=form(true),far=form(false),mat=vegMaterial(city,.025),lods=[];
  for(const tile of groups.values()){
    const mesh=new THREE.InstancedMesh(far,mat,tile.length),matrix=new THREE.Matrix4();
    mesh.name='Lake rainforest';
    tile.forEach(([x,y,z,r,H,a,c],i)=>{
      matrix.makeRotationY(a).scale(new THREE.Vector3(r,H,r*.96)).setPosition(x,y,z);
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,c);
    });
    mesh.computeBoundingSphere();mesh.boundingSphere.radius+=32;
    city.scene.add(mesh);lods.push(mesh);
  }
  const limit=low?565:950;
  city.updateForest=()=>{
    for(const mesh of lods){
      const close=mesh.boundingSphere.center.distanceToSquared(city.camera.position)<limit*limit;
      mesh.geometry=close?high:far;
    }
  };
  city.disposeForest=()=>{for(const mesh of lods)mesh.dispose();mat.dispose();high.dispose();far.dispose()};
  city.forest={count:trees.length,peak:Math.max(...trees)};
  city.treeCount=(city.treeCount||0)+trees.length;
  city.labels.push({id:'rainforest',name:'Lake rainforest',or:'ହ୍ରଦ କୂଲର୍ ଘନା ଜଙ୍ଗଲ୍',
    p:[-2840,h(-2840,2310)+62,2310],cam:[-3300,204,2460],
    text:'Behind the lakefront towers, tall trees rise above a second layer of broadleaf forest. Gaps in the canopy mark the villages and solar farm.'});
  return under;
}

function buildVegetation(city, Q) {
  const { scene, ground } = city, h = ground.h, rnd = rng(9173);
  const race = !!city.raceTrack, k = (Q.veg != null ? Q.veg : Q.low ? 0.25 : 1) * (race ? 0.6 : 1), kg = (Q.grass != null ? Q.grass : Q.low ? 0 : 1) * (race ? 0.5 : 1);
  city.windU = { value: 0 };
  /* --- occupancy mask: 8 m cells over the whole ground */
  const EXT = 6300, CELL = 8, NM = Math.ceil(EXT * 2 / CELL), mask = new Uint8Array(NM * NM);
  const stampDisk = (x, z, r) => { const c0 = Math.floor((x + EXT - r) / CELL), c1 = Math.floor((x + EXT + r) / CELL), r0 = Math.floor((z + EXT - r) / CELL), r1 = Math.floor((z + EXT + r) / CELL);
    for (let rr = Math.max(0, r0); rr <= Math.min(NM - 1, r1); rr++) for (let cc = Math.max(0, c0); cc <= Math.min(NM - 1, c1); cc++) { const cx = cc * CELL - EXT + CELL / 2, cz = rr * CELL - EXT + CELL / 2; if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) mask[rr * NM + cc] = 1; } };
  const stampLine = (pts, r, closed) => { const n = pts.length; for (let i = 0; i < n - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(L / (r * 0.6 + 2))); for (let s = 0; s <= steps; s++) stampDisk(a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps, r); } };
  HIGHWAYS.forEach((hw) => stampLine(hw.pts, HWY_W / 2 + 7));
  city.access.forEach(points=>stampLine(points,17));
  city.courtLinks?.forEach(path=>stampLine(path,8));
  stampLine(BULLET(), 13); stampLine(AIRRAIL(), 9);
  stampLine(CORRIDOR(), RIVER_HALF + 7); stampLine(CANAL(), 36);
  if (city.raceTrack) stampLine(city.raceTrack.pts.filter((p, i) => i % 3 === 0), 17, true);
  (city.buildings || []).forEach(([x, z, r]) => stampDisk(x, z, r * 1.25 + 3));
  (city.villages || []).forEach(([x, z]) => stampDisk(x, z, 95));
  city.reserved.forEach(([x, z, r]) => stampDisk(x, z, r + 4));
  const masked = (x, z) => { const c = Math.floor((x + EXT) / CELL), r = Math.floor((z + EXT) / CELL); return c < 0 || r < 0 || c >= NM || r >= NM || mask[r * NM + c] === 1; };
  const free = (x, z, m = 3) => {
    if (masked(x, z)||crossCorridor(x,z,m)||city.inCircuit?.(x,z,m)) return false;
    const r = Math.hypot(x, z), th = bearingOf(x, z);
    for (const g of RINGS) if (Math.abs(r - g.r) < g.w / 2 + m) return false;
    if (r > R.inner - 20 && r < R.outer + 20 && Math.abs(angDiff(th, Math.round(th / 30) * 30)) * D2R * r < BLVD_W / 2 + m) return false;
    if (r < R.garden + 40) return false; // the civic centre keeps its own planting
    if (Math.abs(r - R.inner) < 45) return false; // keep the tram's view along the inner ring clear
    if (inLake(x, z, 74)) return false;
    if (airD(x, z) < 30) return false;
    if (city.ringBand && city.ringBand(x, z, m)) return false;
    if (city.inInfill && city.inInfill(x, z, m)) return false;
    if (Math.hypot((x - STADIUM.c[0]) / (STADIUM.rx + 30), (z - STADIUM.c[1]) / (STADIUM.rz + 30)) < 1) return false;
    if (stationInfo().inFoot(x, z, 8)) return false;
    if (Math.hypot(x - HIRA_TOWER[0], z - HIRA_TOWER[1]) < 60) return false;
    return true;
  };
  /* --- smooth value noise for forest patches */
  const hash = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) ^ 0x5bd1e995; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const vnoise = (x, z, s) => { const fx = x / s, fz = z / s, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, uu = u * u * (3 - 2 * u), vv = v * v * (3 - 2 * v);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * uu + (c - a) * vv + (a - b - c + d) * uu * vv; };
  const forest = (x, z) => vnoise(x, z, 900) * 0.6 + vnoise(x + 7000, z - 3000, 260) * 0.4;
  /* --- placements: [x, z, scale, colourIndex] per species */
  const P = { dome: [], oval: [], palm: [], bamboo: [], shrub: [], tuft: [], flower: [] };
  const add = (sp, x, z, s, c) => P[sp].push([x, z, s, c]);
  for(let w=1430;w<2350;w+=17)add("palm",-w,bankAt(w,0)-20,1.25,0);
  const tree = (x, z, s) => { const q = rnd(); if (q < 0.42) add('dome', x, z, s * (1 + rnd() * 0.5), 0); else if (q < 0.8) add('oval', x, z, s * (1.05 + rnd() * 0.4), 0); else if (q < 0.94) add('palm', x, z, 0.8 + rnd() * 0.5, 0); else if (q < 0.975) add('dome', x, z, s * 1.2, 0); else add('dome', x, z, s * 1.1, 1 + (rnd() * 3 | 0)); };
  const scatter = (n, gen, test) => { let made = 0; for (let i = 0; i < n * 3 && made < n; i++) { const p = gen(); if (!p || !free(p[0], p[1], p[2] || 3) || (test && !test(p[0], p[1]))) continue; made++; p[3](p[0], p[1]); } return made; };
  const box = () => [(rnd() - 0.5) * 2 * (EXT - 150), (rnd() - 0.5) * 2 * (EXT - 150)];
  // 1. an urban forest belt round the outer ring
  scatter(16000 * k, () => { const a = rnd() * 360, r = R.outer + 70 + Math.pow(rnd(), 1.4) * 760, [x, z] = polar(r, a); return [x, z, 4, (x2, z2) => tree(x2, z2, 9 + rnd() * 6)]; }, (x, z) => forest(x, z) > 0.3 || rnd() < 0.35);
  // 2. forests and groves across the countryside, thicker on the higher ground
  scatter(24000 * k, () => { const [x, z] = box(); if (Math.hypot(x, z) < R.outer + 300) return null; return [x, z, 4, (x2, z2) => tree(x2, z2, 8 + rnd() * 7)]; }, (x, z) => { const f = forest(x, z) + Math.max(0, (h(x, z) - 30) / 160); return f > 0.58 || (f > 0.48 && rnd() < 0.3); });
  // 2b. single trees and small clumps dotted over the farmland
  scatter(16000 * k, () => { const [x, z] = box(); if (Math.hypot(x, z) < R.outer + 300) return null; return [x, z, 4, (x2, z2) => { const n = rnd() < 0.3 ? 2 + (rnd() * 4 | 0) : 1; for (let j = 0; j < n; j++) { const xx = x2 + (j ? (rnd() - 0.5) * 18 : 0), zz = z2 + (j ? (rnd() - 0.5) * 18 : 0); if (j === 0 || free(xx, zz, 3)) tree(xx, zz, 8 + rnd() * 6); } }]; });
  // 3. tree rows on the field bunds, with palmyra palms
  { const ang = 18 * D2R, c = Math.cos(ang), s = Math.sin(ang); let n = 0, lim = 9000 * k;
    for (let line = -34; line <= 34 && n < lim; line++) for (let t = -EXT; t < EXT && n < lim; t += 14) { const off = line * 185 + (hash(line, 3) - 0.5) * 40;
      if (vnoise(line * 50, t, 700) < 0.45) continue; for (const swap of [0, 1]) { const lx = swap ? off : t, lz = swap ? t : off, x = lx * c - lz * s + (rnd() - 0.5) * 3, z = lx * s + lz * c + (rnd() - 0.5) * 3;
        if (Math.hypot(x, z) < R.outer + 500 || !free(x, z, 5)) continue; n++; if (rnd() < 0.3) add('palm', x, z, 0.85 + rnd() * 0.5, 0); else add(rnd() < 0.5 ? 'dome' : 'oval', x, z, 7 + rnd() * 5, 0); } } }
  // 4. mango orchards beside the villages, in rows
  (city.villages || []).forEach(([vx, vz], vi) => { const a0 = rnd() * TAU, dist = 170 + rnd() * 90, ox = vx + Math.cos(a0) * dist, oz = vz + Math.sin(a0) * dist, ry = rnd() * Math.PI, c = Math.cos(ry), s = Math.sin(ry);
    for (let i = -6; i <= 6; i++) for (let j = -5; j <= 5; j++) { if (rnd() > k + 0.2) continue; const x = ox + (i * 11) * c - (j * 11) * s, z = oz + (i * 11) * s + (j * 11) * c; if (free(x, z, 4)) add('dome', x, z, 6 + rnd() * 2, 0); } });
  // 5. bamboo and trees on the river and canal banks
  [[CORRIDOR(), RIVER_HALF + 26, 70], [CANAL(), 44, 55]].forEach(([C, o0, w]) => { const F = frames(C, false); for (let i = 0; i < C.length; i++) for (let m = 0; m < 4 * k + 1; m++) { const sd = rnd() < 0.5 ? -1 : 1, o = sd * (o0 + rnd() * w), x = C[i][0] + F.N[i][0] * o + (rnd() - 0.5) * 8, z = C[i][1] + F.N[i][1] * o + (rnd() - 0.5) * 8; if (!free(x, z, 3)) continue; if (rnd() < 0.35) add('bamboo', x, z, 7 + rnd() * 5, 0); else tree(x, z, 7 + rnd() * 5); } });
  // 6. city planting: flowering trees and shrubs in the green strips between sectors, beds along the boulevards
  for (let s = 0; s < 12; s++) for (let r = R.inner + 34; r < R.outer - 24; r += 7) for (let m = 0; m < 2; m++) { const a = s * 30 + 15 + (rnd() - 0.5) * (22 / r) / D2R * 2, [x, z] = polar(r, a); if (!free(x, z, 3)) continue; if (rnd() < 0.18) add('dome', x, z, 4 + rnd() * 2, 1 + (rnd() * 3 | 0)); else add('shrub', x, z, 1.4 + rnd() * 1.4, rnd() < 0.3 ? 4 : 0); }
  for (let b = 0; b < 12; b++) for (const sd of [-1, 1]) for (let r = R.inner + 30; r < R.outer - 20; r += 4.5) { const off = sd * (BLVD_W / 2 + 3.2), [x, z] = polar(r, b * 30), n = [Math.cos(b * 30 * D2R), Math.sin(b * 30 * D2R)], px = x + n[0] * off, pz = z + n[1] * off; if (masked(px, pz) || inWater(px, pz, -6)) continue; if (rnd() < 0.55 * k + 0.2) add(rnd() < 0.35 ? 'flower' : 'shrub', px, pz, rnd() < 0.35 ? 0.7 + rnd() * 0.4 : 1 + rnd() * 0.5, 5 + (rnd() * 4 | 0)); }
  // 7. shrubs at forest edges and across open ground; grass tufts and wild flowers near the city
  scatter(30000 * k, () => { const a = rnd() * 360, r = R.garden + 60 + Math.pow(rnd(), 0.8) * 4200, [x, z] = polar(r, a); return [x, z, 2, (x2, z2) => add('shrub', x2, z2, 1.2 + rnd() * 2.2, rnd() < 0.15 ? 4 : 0)]; }, (x, z) => forest(x, z) > 0.42 || rnd() < 0.25);
  if (kg > 0) scatter(70000 * kg, () => { const a = rnd() * 360, r = R.garden + 50 + Math.pow(rnd(), 1.3) * 2600, [x, z] = polar(r, a); return [x, z, 2, (x2, z2) => { if (rnd() < 0.12) add('flower', x2, z2, 0.6 + rnd() * 0.5, 5 + (rnd() * 4 | 0)); else add('tuft', x2, z2, 0.7 + rnd() * 0.9, 0); }]; });
  // North shore, opposite the glass towers. Independent random stream and
  // batches preserve the colour and placement of the rest of the city.
  const woods=rng(73246), spacing=Q.low||race?16:12;
  const canopy=[],sal=[],brush=[];
  for(let u=1220;u<bayTip;u+=spacing){
    const depth=260+90*Math.sin(u*.013)+65*Math.cos(u*.023);
    for(let v=0;v<depth;v+=spacing){
      const w=u+spacing*(woods()-.5), setback=79+v+spacing*woods();
      const x=-w,z=bankAt(w,0)-setback;
      // Keep the public gym, courts, streets and beach entrance unobstructed.
      if(w>1760&&w<2240&&z<772)continue;
      if(Math.abs(w-2020)<24||!free(x,z,10)||city.onAccess(x,z,18))continue;
      const edge=smooth(78,127,setback)*(1-smooth(depth+12,depth+78,setback));
      const size=(Q.low?17:14)*(0.85+.48*woods())*(.66+.42*edge);
      (woods()<.7?canopy:sal).push([x,z,size,0]);
      if(!Q.low&&woods()<.65)brush.push([x+3,z+2,2+woods()*3,0]);
    }
  }
  // Keep the view from the wheel and the marina gangway open.
  for(let w=1760;w<2640;w+=11+woods()*7){
    if(Math.abs(w-1985)<78||Math.abs(w-2290)<34)continue;
    canopy.push([-w,bankAt(w,1)+23+woods()*4,6+woods()*4,0]);
  }
  city.shoreTrees=canopy.length+sal.length;
  P.rainUnder=buildRainforest(city,free,vnoise);
  Object.assign(P,{shoreCanopy:canopy,shoreSal:sal,shoreBrush:brush});
  /* --- instancing, in chunks so far chunks are culled */
  const geo = vegGeometries(), palmG = palmGeometry();
  const mats = { tree: vegMaterial(city, 0.05), low: vegMaterial(city, 0.18, THREE.DoubleSide), bamboo: vegMaterial(city, 0.09, THREE.DoubleSide) };
  const leaf = ['#4f7d33', '#5d8c37', '#3f6b2c', '#6b9640', '#4a7a3a', '#7d9c44', '#3a6634', '#587a2e'].map((c) => new THREE.Color(c));
  const bloom = [null, new THREE.Color('#e2502a'), new THREE.Color('#f0c22a'), new THREE.Color('#e48fb4'), new THREE.Color('#c9a03a'), new THREE.Color('#f2a91f'), new THREE.Color('#e8487a'), new THREE.Color('#f7f0e2'), new THREE.Color('#e06a2c')];
  const grassC = ['#7f9a3c', '#8fa548', '#6d8a34', '#a3ab55', '#94a04a'].map((c) => new THREE.Color(c));
  const CH = 900, nearOnly = { shrub: 2600, tuft: 1100, flower: 1100 }, chunks = [];
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const spec = { dome: [geo.dome, mats.tree], oval: [geo.oval, mats.tree], palm: [palmG, mats.bamboo], bamboo: [geo.bamboo, mats.bamboo], shrub: [geo.shrub, mats.low], tuft: [geo.tuft, mats.low], flower: [geo.tuft, mats.low] };
  spec.shoreCanopy=spec.dome;
  spec.rainUnder=spec.dome;nearOnly.rainUnder=Q.low?540:950;
  spec.shoreSal=spec.oval;
  spec.shoreBrush=spec.shrub;
  nearOnly.shoreBrush=nearOnly.shrub;
  let trees = 0, plants = 0;
  Object.entries(P).forEach(([sp, list]) => {
    if (!list.length) return; const groups = new Map();
    list.forEach((p) => { const key = Math.floor((p[0] + EXT) / CH) * 64 + Math.floor((p[1] + EXT) / CH); (groups.get(key) || groups.set(key, []).get(key)).push(p); });
    groups.forEach((L) => {
      const [g, m] = spec[sp], im = new THREE.InstancedMesh(g, m, L.length); let cx = 0, cz = 0;
      L.forEach(([x, z, s, ci], i) => {
        q.setFromAxisAngle(up, rnd() * TAU); const tilt = sp === 'palm' || sp === 'bamboo' ? 1 : 1, y = h(x, z) - 0.15;
        if (sp === 'palm') sc.set(s, s * (0.9 + rnd() * 0.3), s); else if (sp === 'tuft' || sp === 'flower') sc.set(s * 1.2, s, s * 1.2); else sc.set(s * (0.9 + rnd() * 0.2), s * tilt, s * (0.9 + rnd() * 0.2));
        M4.compose(v.set(x, y, z), q, sc); im.setMatrixAt(i, M4);
        if (sp === 'palm') col.setRGB(0.95 + rnd() * 0.1, 0.95 + rnd() * 0.1, 0.95);
        else if (sp === 'tuft') col.copy(grassC[(rnd() * grassC.length) | 0]).multiplyScalar(0.85 + rnd() * 0.3);
        else if (sp === 'flower' || ci >= 5) col.copy(bloom[ci] || bloom[5]);
        else if (ci >= 1 && ci <= 3) col.copy(bloom[ci]).lerp(leaf[0], 0.18 + rnd() * 0.2);
        else if (ci === 4) col.copy(bloom[4]).lerp(leaf[1], 0.5);
        else if (sp === 'bamboo') col.setRGB(0.5 + rnd() * 0.1, 0.68 + rnd() * 0.1, 0.3);
        else col.copy(leaf[(rnd() * leaf.length) | 0]).multiplyScalar(0.82 + rnd() * 0.36);
        im.setColorAt(i, col); cx += x; cz += z;
      });
      im.castShadow = false; im.receiveShadow = false; im.computeBoundingSphere(); scene.add(im);
      if (nearOnly[sp]) chunks.push({ im, x: cx / L.length, z: cz / L.length, d: nearOnly[sp] + CH * 0.7 });
      if (sp === 'shoreBrush' || sp === 'shrub' || sp === 'tuft' || sp === 'flower') plants += L.length; else trees += L.length;
    });
  });
  // wind and distance culling for the small plants
  let acc = 0; const camP = city.camera ? city.camera.position : null;
  city.movers.push(() => { city.windU.value = city.time; if ((acc++ % 20) || !city.camera) return; const c = city.camera.position; for (const ch of chunks) ch.im.visible = Math.hypot(c.x - ch.x, c.z - ch.z) < ch.d && c.y < ch.d * 0.9; });
  city.treeCount = (city.treeCount || 0) + trees; city.plantCount = plants;
}

/* ================================================================ Assembly district: gates, lions, monuments, fountains
   Original procedural designs after the brief: Koshal Lion Gate, Veer Surendra Sai memorial, Koshal Unity Plaza with
   eleven district pillars, a musical fountain with lotus channels, reflection pools and a seven-horse fountain. */
function heightToNormal(hc, strength = 2.2) {
  const w = hc.width, hh = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, hh).data, out = document.createElement('canvas'); out.width = w; out.height = hh;
  const g = out.getContext('2d'), img = g.createImageData(w, hh), H = (x, y) => src[(((y + hh) % hh) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y - 1) - H(x, y + 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    img.data[i] = (dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(out); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function heritageMaterials(city) {
  if (city.heritage) return city.heritage;
  const r = rng(4242), S = 512;
  // sandstone: soft grain with bedding lines
  const hs = document.createElement('canvas'); hs.width = hs.height = S; { const g = hs.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { const v = 100 + r() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v},0.35)`; g.beginPath(); g.arc(r() * S, r() * S, 1 + r() * 7, 0, TAU); g.fill(); }
    for (let y = 0; y < S; y += 20 + (r() * 24 | 0)) { g.fillStyle = 'rgba(40,40,40,0.25)'; g.fillRect(0, y, S, 1 + r() * 2); } }
  const cs = document.createElement('canvas'); cs.width = cs.height = S; { const g = cs.getContext('2d'); g.fillStyle = '#d6b089'; g.fillRect(0, 0, S, S); g.globalAlpha = 0.55; g.drawImage(hs, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#e8c49a'; g.fillRect(0, 0, S, S); }
  const sMap = new THREE.CanvasTexture(cs); sMap.wrapS = sMap.wrapT = THREE.RepeatWrapping; sMap.colorSpace = THREE.SRGBColorSpace; sMap.repeat.set(0.25, 0.25);
  const sNor = heightToNormal(hs, 3); sNor.repeat.set(0.25, 0.25);
  // carved relief: lotus petal bands, a row of niches and an ikat diamond band
  const hc = document.createElement('canvas'); hc.width = hc.height = S; { const g = hc.getContext('2d'); g.fillStyle = '#909090'; g.fillRect(0, 0, S, S);
    const band = (y0, hh) => { g.fillStyle = '#c8c8c8'; g.fillRect(0, y0, S, 6); g.fillStyle = '#5a5a5a'; g.fillRect(0, y0 + 6, S, 3); g.fillStyle = '#c8c8c8'; g.fillRect(0, y0 + hh - 6, S, 6); };
    band(0, 120); for (let x = 0; x < S; x += 32) { const gr = g.createRadialGradient(x + 16, 120, 2, x + 16, 120, 30); gr.addColorStop(0, '#e0e0e0'); gr.addColorStop(1, '#707070'); g.fillStyle = gr; g.beginPath(); g.ellipse(x + 16, 116, 13, 90, 0, Math.PI, TAU); g.fill(); }
    band(130, 170); for (let x = 8; x < S; x += 64) { g.fillStyle = '#404040'; g.beginPath(); g.moveTo(x, 290); g.lineTo(x, 175); g.arc(x + 24, 175, 24, Math.PI, 0); g.lineTo(x + 48, 290); g.fill(); g.fillStyle = '#b0b0b0'; g.beginPath(); g.arc(x + 24, 230, 11, 0, TAU); g.fill(); g.fillRect(x + 16, 238, 16, 40); }
    band(310, 90); for (let x = 0; x < S; x += 40) { g.fillStyle = '#d8d8d8'; g.beginPath(); g.moveTo(x + 20, 322); g.lineTo(x + 38, 355); g.lineTo(x + 20, 388); g.lineTo(x + 2, 355); g.fill(); g.fillStyle = '#606060'; g.beginPath(); g.moveTo(x + 20, 338); g.lineTo(x + 29, 355); g.lineTo(x + 20, 372); g.lineTo(x + 11, 355); g.fill(); }
    band(410, 102); for (let x = 0; x < S; x += 16) { g.fillStyle = x % 32 ? '#bcbcbc' : '#787878'; g.fillRect(x, 425, 12, 72); } }
  const cc = document.createElement('canvas'); cc.width = cc.height = S; { const g = cc.getContext('2d'); g.drawImage(cs, 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.7; g.drawImage(hc, 0, 0); }
  const cMap = new THREE.CanvasTexture(cc); cMap.colorSpace = THREE.SRGBColorSpace; cMap.wrapS = cMap.wrapT = THREE.RepeatWrapping; const cNor = heightToNormal(hc, 5);
  const warm = 0xff9d5c, mats = {
    sandstone: new THREE.MeshStandardMaterial({ map: sMap, normalMap: sNor, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.86, emissive: warm, emissiveIntensity: 0 }),
    carved: new THREE.MeshStandardMaterial({ map: cMap, normalMap: cNor, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.82, emissive: warm, emissiveIntensity: 0 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x8f5d2c, metalness: 0.88, roughness: 0.34, envMapIntensity: 1.3, emissive: 0x6a3a10, emissiveIntensity: 0 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe0aa3e, metalness: 1, roughness: 0.24, envMapIntensity: 1.5, emissive: 0x8a5a10, emissiveIntensity: 0 }),
    granite: new THREE.MeshStandardMaterial({ color: 0x6f6a66, roughness: 0.5, metalness: 0.05 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0x8fb8c8, metalness: 1, roughness: 0.05, envMapIntensity: 1.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    pool: new THREE.MeshStandardMaterial({ color: 0x3f8fa6, metalness: 0.6, roughness: 0.12, envMapIntensity: 1.2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    jet: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    lotusPad: new THREE.MeshStandardMaterial({ color: 0x3f7a35, roughness: 0.7, side: THREE.DoubleSide }),
    lotus: new THREE.MeshStandardMaterial({ color: 0xf2a6c2, roughness: 0.6, emissive: 0xff6aa0, emissiveIntensity: 0 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  };
  (city.nightHooks = city.nightHooks || []).push((night) => { mats.sandstone.emissiveIntensity = mats.carved.emissiveIntensity = 0.12 * night; mats.bronze.emissiveIntensity = 0.5 * night; mats.gold.emissiveIntensity = 0.6 * night; mats.lotus.emissiveIntensity = 0.25 * night; });
  return (city.heritage = mats);
}
const MONG = (list) => { const g = mergeGeometries(list.map((p) => p.index ? p.toNonIndexed() : p)); g.computeVertexNormals(); return g; };
const limb = (a, b, r0, r1 = r0, seg = 7) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, seg); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(A.x, A.y, A.z); return g; };
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, det = 1) => { const g = new THREE.IcosahedronGeometry(r, det); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
const boxg = (w, hh, d, x, y, z, rx = 0) => { const g = new THREE.BoxGeometry(w, hh, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return g; };
// a seated guardian lion in the temple manner: upright chest, curled mane, open jaws (about 2.4 m high at scale 1)
function lionGeometry() {
  const P = [];
  P.push(ball(0.62, 0, 0.55, -0.5, 1, 0.85, 1.15));                       // haunches
  P.push(limb([0, 0.55, -0.4], [0, 1.45, 0.12], 0.46, 0.4, 10));          // body
  P.push(ball(0.66, 0, 1.62, 0.2, 1.08, 1.12, 0.92, 1));                  // mane
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; P.push(ball(0.16, Math.cos(a) * 0.62, 1.68 + Math.sin(a) * 0.62, 0.32, 1, 1, 0.8, 0)); } // curls
  P.push(boxg(0.56, 0.52, 0.56, 0, 1.86, 0.66)); P.push(boxg(0.36, 0.22, 0.32, 0, 1.78, 0.98)); P.push(boxg(0.32, 0.1, 0.28, 0, 1.6, 0.92, 0.25)); // head, snout, jaw
  P.push(ball(0.08, 0.16, 2.0, 0.93, 1, 1, 1, 0), ball(0.08, -0.16, 2.0, 0.93, 1, 1, 1, 0));   // brows
  for (const s of [-1, 1]) { P.push(limb([s * 0.24, 0.05, 0.5], [s * 0.24, 1.25, 0.32], 0.15, 0.17)); P.push(boxg(0.26, 0.16, 0.36, s * 0.24, 0.08, 0.6)); P.push(boxg(0.3, 0.18, 0.5, s * 0.38, 0.09, -0.15)); P.push(ball(0.09, s * 0.22, 2.16, 0.55, 1, 1, 1, 0)); }
  P.push(limb([0, 0.25, -1.05], [0, 0.9, -1.12], 0.06, 0.05), limb([0, 0.9, -1.12], [0, 1.25, -0.9], 0.05, 0.05), ball(0.13, 0, 1.3, -0.86, 1, 1, 1, 0));
  return MONG(P);
}
// a horse, walking or galloping; with a rider who raises a sword when `rider` is set (about 2.6 m to the ears)
function horseGeometry(pose = 'walk', rider = false) {
  const P = [], g = pose === 'gallop';
  P.push(limb([0, 1.55, -0.75], [0, 1.6, 0.7], 0.46, 0.5, 10)); P.push(ball(0.5, 0, 1.55, -0.72, 1, 1, 1)); P.push(ball(0.52, 0, 1.6, 0.66, 1, 1.05, 1));
  P.push(limb([0, 1.75, 0.85], [0, g ? 2.35 : 2.55, g ? 1.35 : 1.2], 0.3, 0.2, 8));
  P.push(limb([0, g ? 2.4 : 2.6, g ? 1.35 : 1.18], [0, g ? 2.05 : 2.2, g ? 1.95 : 1.75], 0.17, 0.12, 6));
  P.push(boxg(0.06, 0.2, 0.08, 0.08, g ? 2.55 : 2.75, g ? 1.35 : 1.2), boxg(0.06, 0.2, 0.08, -0.08, g ? 2.55 : 2.75, g ? 1.35 : 1.2));
  P.push(boxg(0.06, 0.55, 0.3, 0, g ? 2.2 : 2.35, g ? 1.05 : 0.95));     // mane crest
  const legs = g ? [[0.22, 0.85, [0.22, 1.1, 1.55]], [-0.22, 0.85, [-0.22, 1.25, 1.35]], [0.22, -0.8, [0.22, 0.2, -1.45]], [-0.22, -0.8, [-0.22, 0.35, -1.6]]]
    : [[0.22, 0.85, [0.22, 0.0, 0.95]], [-0.22, 0.85, [-0.22, 0.25, 1.25]], [0.22, -0.8, [0.22, 0.0, -0.85]], [-0.22, -0.8, [-0.22, 0.0, -0.95]]];
  legs.forEach(([x, z, foot]) => { const knee = [x, (1.3 + foot[1]) / 2 + 0.1, (z + foot[2]) / 2 + (z > 0 ? 0.08 : -0.08)]; P.push(limb([x, 1.35, z], knee, 0.14, 0.1), limb(knee, foot, 0.09, 0.08), ball(0.1, foot[0], foot[1] + 0.05, foot[2], 1, 0.7, 1.2, 0)); });
  P.push(limb([0, 1.65, -1.15], [0, g ? 1.5 : 0.75, g ? -1.9 : -1.4], 0.12, 0.06));
  if (rider) {
    for (const s of [-1, 1]) P.push(limb([s * 0.3, 2.05, 0.05], [s * 0.5, 1.45, 0.25], 0.12, 0.1), limb([s * 0.5, 1.45, 0.25], [s * 0.45, 1.05, 0.1], 0.09, 0.08));
    P.push(limb([0, 2.05, 0], [0, 2.85, 0.1], 0.27, 0.24, 9), ball(0.18, 0, 3.08, 0.12, 1, 1.1, 1), limb([0, 3.12, 0.1], [0, 3.32, 0.1], 0.2, 0.17, 10), ball(0.08, 0.05, 3.34, -0.02, 1, 1, 1, 0));
    P.push(limb([0.26, 2.75, 0.1], [0.42, 3.25, 0.32], 0.08), limb([0.42, 3.25, 0.32], [0.45, 3.75, 0.5], 0.07), boxg(0.05, 1.2, 0.03, 0.47, 4.35, 0.6));  // raised sword arm
    P.push(limb([-0.26, 2.75, 0.1], [-0.3, 2.3, 0.45], 0.08), limb([-0.3, 2.3, 0.45], [-0.12, 2.15, 0.75], 0.07));                                       // rein hand
    P.push(limb([0, 2.7, -0.08], [0, 1.9, -0.45], 0.24, 0.32, 8));    // cloak
  }
  return MONG(P);
}
function buildCivicMonuments(city, Q) {
  const { scene, ground } = city, h = ground.h, M = heritageMaterials(city), mats = city.mats;
  const AX = (th, r, lat = 0) => { const [x, z] = polar(r, th), n = [Math.cos(th * D2R), Math.sin(th * D2R)]; return [x + n[0] * lat, z + n[1] * lat]; };
  const put = (geo, mat, x, y, z, ry = 0, s = 1, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(s); m.castShadow = shadow && Q.shadows; m.receiveShadow = Q.shadows; scene.add(m); return m; };
  const outward = (th) => Math.PI - th * D2R; // local +z points away from the Assembly along bearing th
  const lionG = lionGeometry(), lions = [];
  const lionOn = (th, r, lat, s = 1.7, faceOut = true) => { const [x, z] = AX(th, r, lat), y = h(x, z);
    lions.push([x, y + 2.6, z, faceOut ? outward(th) : outward(th) + Math.PI, s]);
    put(boxg(2.6, 2.2, 3.8, 0, 1.1, 0), M.carved, x, y, z, outward(th)); put(boxg(3.0, 0.4, 4.2, 0, 2.4, 0), M.sandstone, x, y, z, outward(th)); };
  /* --- Koshal Lion Gate on the north avenue */
  { const th = 0, r = 520, [gx, gz] = AX(th, r), y = h(gx, gz), ry = outward(th), grp = new THREE.Group(); grp.position.set(gx, y, gz); grp.rotation.y = ry; scene.add(grp);
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = Q.shadows; m.receiveShadow = Q.shadows; grp.add(m); return m; };
    for (const s of [-1, 1]) { const x = s * 29;
      add(boxg(12, 4, 12, x, 2, 0), M.sandstone); add(boxg(9, 26, 9, x, 17, 0), M.carved); add(boxg(10.4, 1.4, 10.4, x, 30.7, 0), M.sandstone);
      for (let k = 0; k < 5; k++) add(boxg(9.6 - k * 1.7, 1.3, 9.6 - k * 1.7, x, 32.1 + k * 1.6, 0), M.sandstone);
      add(ball(1.5, x, 41.2, 0, 1, 0.55, 1, 1), M.sandstone); add(limb([x, 41.8, 0], [x, 45.5, 0], 0.9, 0.25, 10), M.gold); add(ball(0.5, x, 45.9, 0, 1, 1, 1, 1), M.gold); }
    add(boxg(68, 6, 7, 0, 29, 0), M.carved); add(boxg(70, 1.2, 8, 0, 32.6, 0), M.sandstone);
    for (let k = -3; k <= 3; k++) add(boxg(2.4, 3, 2.4, k * 7, 34.7, 0), M.sandstone);
    const plaque = canvasTex(1024, 192, (g) => { g.fillStyle = '#5a2a14'; g.fillRect(0, 0, 1024, 192); g.strokeStyle = '#e8c070'; g.lineWidth = 8; g.strokeRect(10, 10, 1004, 172); g.fillStyle = '#f2d38a'; g.font = 'bold 84px serif'; g.textAlign = 'center'; g.fillText('କୋଶଲ  ·  KOSHAL', 512, 125); }, { clamp: true });
    plaque.colorSpace = THREE.SRGBColorSpace;
    for (const f of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(26, 4.9), new THREE.MeshStandardMaterial({ map: plaque, roughness: 0.5, metalness: 0.3, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: 0.15 })); p.position.set(0, 29, f * 3.55); if (f < 0) p.rotation.y = Math.PI; grp.add(p); }
    for (const s of [-1, 1]) for (const d of [13, 29]) { lionOn(th, r + d, s * 24, 1.8); lionOn(th, r - d + 4, s * 24, 1.8, false); }
    city.reserve(gx, gz, 46); [r + 29, r - 25].forEach((rr) => { const [x, z] = AX(th, rr); city.reserve(x, z, 30); });
    city.labels.push({ id: 'liongate', name: 'Koshal Lion Gate', or: 'କୋଶଲ ସିଂହଦ୍ୱାର୍', p: [gx, y + 60, gz], cam: [AX(th, r + 120, 45)[0], y + 38, AX(th, r + 120, 45)[1]], text: 'The ceremonial north entrance to the Assembly district: two carved sandstone towers with stepped tops and gold finials carry a lintel with the name of Koshal, guarded by eight bronze lions on carved plinths.' });
  }
  // lion pairs at the east, west and south gates
  [90, 180, 270].forEach((th) => { for (const s of [-1, 1]) lionOn(th, 548, s * 25, 1.6); const [x, z] = AX(th, 548); city.reserve(x, z, 34); });
  /* --- musical fountain and lotus channels on the north axis */
  { const th = 0, r = 455, [fx, fz] = AX(th, r), y = h(fx, fz) + 0.3;
    put(new THREE.CylinderGeometry(24, 24.6, 1.1, 64, 1, true), M.sandstone, fx, y, fz); put(new THREE.TorusGeometry(24.3, 0.6, 6, 64).rotateX(Math.PI / 2), M.sandstone, fx, y + 0.55, fz);
    const water = put(new THREE.CircleGeometry(24, 64).rotateX(-Math.PI / 2), M.pool, fx, y + 0.25, fz, 0, 1, false); water.receiveShadow = false;
    put(new THREE.CylinderGeometry(4, 5, 1.6, 24), M.carved, fx, y + 0.4, fz); put(ball(1.6, 0, 0, 0, 1, 0.5, 1, 1), M.gold, fx, y + 1.5, fz);
    const nJ = Q.low ? 40 : 76, jets = new THREE.InstancedMesh((() => { const g = new THREE.CylinderGeometry(0.08, 0.32, 1, 6, 1, true); g.translate(0, 0.5, 0); return g; })(), M.jet, nJ); jets.frustumCulled = false; scene.add(jets);
    const spots = []; for (let i = 0; i < nJ; i++) { const ring = i < 8 ? 0 : i < 32 ? 1 : 2, n = ring === 0 ? 8 : ring === 1 ? 24 : nJ - 32, j = ring === 0 ? i : ring === 1 ? i - 8 : i - 32, rr = [2.2, 10, 19][ring], a = j / n * TAU; spots.push([fx + Math.cos(a) * rr, fz + Math.sin(a) * rr, ring, a]); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    city.movers.push(() => { const t = city.time, beat = Math.floor(t / 6) % 4, n = city.night || 0;
      spots.forEach(([x, z, ring, a], i) => { let hgt;
        if (beat === 0) hgt = ring === 0 ? 14 + 4 * Math.sin(t * 2) : 3 + 2.5 * Math.sin(t * 3 - ring);
        else if (beat === 1) hgt = 2 + 7 * Math.max(0, Math.sin(t * 2.2 - a * 3));
        else if (beat === 2) hgt = ring === 2 ? 6 + 3 * Math.sin(t * 4 + a * 6) : ring === 0 ? 4 : 9 + 3 * Math.sin(t * 3);
        else hgt = 1 + 10 * Math.abs(Math.sin(t * 1.6 + ring * 1.1));
        sc.set(1, Math.max(0.3, hgt), 1); m4.compose(v.set(x, y + 0.3, z), q, sc); jets.setMatrixAt(i, m4);
        c.setHSL(((a / TAU) + t * 0.05 + ring * 0.2) % 1, 0.8 * n, 0.65 + 0.25 * (1 - n)); jets.setColorAt(i, c); });
      jets.instanceMatrix.needsUpdate = true; if (jets.instanceColor) jets.instanceColor.needsUpdate = true; M.jet.opacity = 0.45 + 0.35 * n; });
    // lotus pads and flowers in the water channel and the fountain
    const pads = [], flowers = [], rl = rng(77); for (let i = 0; i < (Q.low ? 120 : 320); i++) { let x, z; if (i % 3 === 0) { const a = rl() * TAU, rr = 12 + rl() * 10; x = fx + Math.cos(a) * rr; z = fz + Math.sin(a) * rr; } else { const rr = R.plaza + 10 + rl() * (R.garden - R.plaza - 24); if (Math.abs(rr - r) < 26) continue; [x, z] = AX(th, rr, (rl() - 0.5) * 5); } pads.push([x, z]); if (rl() < 0.35) flowers.push([x, z]); }
    const padG = new THREE.CircleGeometry(0.7, 10, 0.3, TAU - 0.6).rotateX(-Math.PI / 2), flG = (() => { const P = []; for (let k = 0; k < 8; k++) { const p = new THREE.ConeGeometry(0.16, 0.5, 4); p.rotateX(0.6); p.translate(0, 0.25, 0.12); p.rotateY(k / 8 * TAU); P.push(p); } return MONG(P); })();
    const ip = new THREE.InstancedMesh(padG, M.lotusPad, pads.length), iflo = new THREE.InstancedMesh(flG, M.lotus, flowers.length);
    pads.forEach(([x, z], i) => { m4.compose(v.set(x, h(x, z) + 0.36, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rl() * TAU), sc.setScalar(0.7 + rl() * 0.8)); ip.setMatrixAt(i, m4); });
    flowers.forEach(([x, z], i) => { m4.compose(v.set(x + 0.2, h(x, z) + 0.38, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rl() * TAU), sc.setScalar(0.8 + rl() * 0.5)); iflo.setMatrixAt(i, m4); });
    scene.add(ip, iflo); city.reserve(fx, fz, 30);
    city.labels.push({ id: 'fountain', name: 'Musical fountain', or: 'ସଙ୍ଗୀତ ଫୁଆରା', p: [fx, y + 25, fz], cam: [fx + 70, y + 34, fz + 60], text: 'A round fountain where the north avenue meets the garden path. Its jets dance in changing patterns and turn to colour after dark, and lotus flowers float in the water channels on either side.', minor: true });
  }
  /* --- reflection pools on the south avenue */
  { const th = 180; for (const s of [-1, 1]) { const pts = resample([AX(th, R.podium + 30, s * 11), AX(th, R.plaza - 18, s * 11)], 6, false);
      const pool = new THREE.Mesh(ribbon(pts, false, -3.6, 3.6, h, 0.32, 8), M.mirror); pool.receiveShadow = false; scene.add(pool);
      const rimG = []; for (const e of [-1, 1]) rimG.push(ribbon(pts, false, e * 3.6 - 0.5, e * 3.6 + 0.5, h, 0.5, 4)); const rim = new THREE.Mesh(mergeGeometries(rimG), M.granite); rim.receiveShadow = Q.shadows; scene.add(rim); }
    const [px, pz] = AX(th, 270); city.labels.push({ id: 'reflection', name: 'Reflection Court', p: [px, h(px, pz) + 20, pz], cam: [AX(th, R.plaza + 20, 25)[0], h(px, pz) + 16, AX(th, R.plaza + 20, 25)[1]], text: 'Two long, still pools on the south avenue mirror the Assembly and its spire.', minor: true }); }
  /* --- seven horses fountain on the south axis */
  { const th = 180, r = 455, [sx, sz] = AX(th, r), y = h(sx, sz) + 0.3;
    put(new THREE.CylinderGeometry(19, 19.5, 1.1, 56, 1, true), M.sandstone, sx, y, sz); put(new THREE.CircleGeometry(19, 56).rotateX(-Math.PI / 2), M.pool, sx, y + 0.25, sz, 0, 1, false);
    put(ball(5, 0, 0, 0, 1, 0.45, 1, 1), M.sandstone, sx, y + 0.6, sz);
    const hg = horseGeometry('gallop'), base = outward(th);
    for (let i = 0; i < 7; i++) { const a = base + (i - 3) * 0.3, rr = 5 + Math.abs(i - 3) * 1.6, x = sx + Math.sin(a) * rr, z = sz + Math.cos(a) * rr; put(hg, M.bronze, x, y + 0.9 + (3 - Math.abs(i - 3)) * 0.5, z, a, 2.3); }
    const spray = new THREE.InstancedMesh((() => { const g = new THREE.ConeGeometry(0.5, 1, 8, 1, true); g.translate(0, 0.5, 0); return g; })(), M.jet, 14); spray.frustumCulled = false; scene.add(spray);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    city.movers.push(() => { for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, hh = 2.5 + 1.2 * Math.sin(city.time * 2 + i); sc.set(1, hh, 1); m4.compose(v.set(sx + Math.sin(a) * 15, y + 0.3, sz + Math.cos(a) * 15), q, sc); spray.setMatrixAt(i, m4); } spray.instanceMatrix.needsUpdate = true; });
    city.reserve(sx, sz, 26);
    city.labels.push({ id: 'horses', name: 'Seven Horses fountain', p: [sx, y + 18, sz], cam: [sx + 45, y + 18, sz + 40], text: 'Seven galloping bronze horses burst from a rock in a round fountain, after the sun-chariot horses of Odisha\'s temple art.', minor: true });
  }
  /* --- Veer Surendra Sai memorial at the south gate */
  { const th = 180, r = 506, [vx, vz] = AX(th, r), y = h(vx, vz), ry = outward(th);
    put(boxg(22, 1.2, 18, 0, 0.6, 0), M.granite, vx, y, vz, ry); put(boxg(16, 2.4, 12, 0, 2.4, 0), M.sandstone, vx, y, vz, ry); put(boxg(12, 5, 8, 0, 6.1, 0), M.carved, vx, y, vz, ry); put(boxg(13, 0.8, 9, 0, 9, 0), M.sandstone, vx, y, vz, ry);
    const pl = canvasTex(1024, 256, (g) => { g.fillStyle = '#3a2412'; g.fillRect(0, 0, 1024, 256); g.strokeStyle = '#d8b060'; g.lineWidth = 6; g.strokeRect(8, 8, 1008, 240); g.fillStyle = '#f0d590'; g.textAlign = 'center'; g.font = 'bold 76px serif'; g.fillText('VEER SURENDRA SAI', 512, 120); g.font = '48px serif'; g.fillText('1809 – 1884', 512, 196); }, { clamp: true });
    pl.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshStandardMaterial({ map: pl, metalness: 0.4, roughness: 0.4, emissive: 0xffffff, emissiveMap: pl, emissiveIntensity: 0.12 })); pm.rotation.y = ry; const f = [Math.sin(ry), Math.cos(ry)]; pm.position.set(vx + f[0] * 4.06, y + 6.2, vz + f[1] * 4.06); scene.add(pm);
    put(horseGeometry('walk', true), M.bronze, vx, y + 9.4, vz, ry, 2.3);
    // an eternal flame in front
    const [ex, ez] = AX(th, r + 16), ey = h(ex, ez); put(new THREE.CylinderGeometry(1.6, 2, 1.2, 16), M.carved, ex, ey + 0.6, ez); const fl = put(new THREE.ConeGeometry(0.6, 2.2, 10, 1, true), M.flame, ex, ey + 2.2, ez, 0, 1, false);
    city.movers.push(() => { const t = city.time; fl.scale.set(1 + 0.15 * Math.sin(t * 13), 1 + 0.25 * Math.sin(t * 9.3) + 0.1 * Math.sin(t * 21), 1 + 0.15 * Math.cos(t * 11)); });
    city.reserve(vx, vz, 24); city.reserve(ex, ez, 6);
    city.labels.push({ id: 'surendrasai', name: 'Veer Surendra Sai memorial', or: 'ବୀର ସୁରେନ୍ଦ୍ର ସାଏ', p: [vx, y + 32, vz], cam: [AX(th, r + 70, 30)[0], y + 20, AX(th, r + 70, 30)[1]], text: 'An equestrian statue of Veer Surendra Sai (1809–1884), who led the long struggle against British rule from Sambalpur, on a carved sandstone pedestal at the south gate, with an eternal flame before it.' });
  }
  /* --- Koshal Unity Plaza: eleven district pillars on the east axis */
  { const th = 90, r = 455, [ux, uz] = AX(th, r), y = h(ux, uz), names = ['Athmallik', 'Balangir', 'Bargarh', 'Boudh', 'Deogarh', 'Jharsuguda', 'Kalahandi', 'Nuapada', 'Sambalpur', 'Subarnapur', 'Sundargarh'];
    const disc = put(new THREE.CircleGeometry(36, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: city.mats.granite ? city.mats.granite.map : null, color: 0xd9cbb4, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), ux, y + 0.2, uz, 0, 1, false); disc.receiveShadow = Q.shadows;
    if (typeof saptaTexture === 'function') { const st = saptaTexture(); const e = put(new THREE.CircleGeometry(9, 4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: st, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), ux, y + 0.25, uz, Math.PI / 4, 1, false); }
    const shaft = new THREE.CylinderGeometry(0.95, 1.1, 13, 16); shaft.translate(0, 6.5, 0); { const u = shaft.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2, u.getY(i) * 2.5); }
    const capital = MONG([limb([0, 13, 0], [0, 14.4, 0], 1.0, 1.8, 16), ball(1.9, 0, 14.6, 0, 1, 0.3, 1, 1), boxg(3.2, 0.6, 3.2, 0, 15.1, 0)]);
    const finial = MONG([ball(1.0, 0, 16.1, 0, 1, 0.5, 1, 1), limb([0, 16.4, 0], [0, 18.6, 0], 0.62, 0.12, 10), ball(0.32, 0, 18.8, 0, 1, 1, 1, 1)]);
    names.forEach((nm, i) => { const a = i / 11 * TAU, x = ux + Math.sin(a) * 27, z = uz + Math.cos(a) * 27, gy = h(x, z), face = a;
      put(boxg(3.4, 2.2, 3.4, 0, 1.1, 0), M.sandstone, x, gy, z, face); put(shaft, M.carved, x, gy + 2.2, z, face); put(capital, M.sandstone, x, gy + 2.2, z, face); put(finial, M.gold, x, gy + 2.2, z, face);
      const tx = canvasTex(512, 128, (g) => { g.fillStyle = '#4a2c16'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#d8b060'; g.lineWidth = 5; g.strokeRect(6, 6, 500, 116); g.fillStyle = '#f2d48c'; g.font = 'bold 54px serif'; g.textAlign = 'center'; g.fillText(nm, 256, 84); }, { clamp: true }); tx.colorSpace = THREE.SRGBColorSpace;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.5, metalness: 0.3 })); const fx2 = Math.sin(face), fz2 = Math.cos(face); p.position.set(x - fx2 * 1.72, gy + 1.3, z - fz2 * 1.72); p.rotation.y = face + Math.PI; scene.add(p); });
    city.reserve(ux, uz, 42);
    city.labels.push({ id: 'unity', name: 'Koshal Unity Plaza', or: 'କୋଶଲ ଏକତା ଚଉକ୍', p: [ux, y + 30, uz], cam: [ux + 70, y + 40, uz + 60], text: 'Eleven carved sandstone pillars with lotus capitals and gold finials stand in a ring, one for each district of the proposed state, around the Saptapari motif of the Koshal emblem.' });
  }
  /* --- all the lions as one instanced bronze mesh */
  const li = new THREE.InstancedMesh(lionG, M.bronze, lions.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  lions.forEach(([x, y, z, ry, s], i) => { m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, ry), sc.setScalar(s)); li.setMatrixAt(i, m4); }); li.castShadow = Q.shadows; li.receiveShadow = Q.shadows; scene.add(li);
  city.lionCount = lions.length;
}

/* ================================================================ apartment townships outside the outer ring
   Each township is a loop road round a central park, with apartment towers in courtyard rows, a school with a
   playing field, a shopping arcade and a link road to the outer ring. Sites are chosen clear of the projects,
   the lake, the airport, highways and rail lines. */
function buildTownships(city, Q) {
  const { scene, ground, mats } = city, h = ground.h, rnd = rng(5150);
  const NAMES = [['Sal Vihar', 'ଶାଳ ବିହାର୍'], ['Ikat Nagar', 'ଇକତ୍ ନଗର୍'], ['Tel Gardens', 'ତେଲ୍ ବଗିଚା'], ['Hirakud Heights', 'ହୀରାକୁଦ୍ ହାଇଟ୍ସ'], ['Mahanadi Residency', 'ମହାନଦୀ ରେସିଡେନ୍ସି'], ['Kosala Park', 'କୋଶଲ ପାର୍କ']];
  const PAL = [['#f1e4cb', '#e9c7a8', '#d9b58e'], ['#e7eef2', '#d2dfe6', '#c3d3dc'], ['#efe2d2', '#e4cfb9', '#f4ebdf'], ['#f2efe6', '#e5ddd0', '#d8cdbd'], ['#efdcd2', '#e7cabc', '#f3e6dc'], ['#e6efe3', '#d6e4d2', '#eef3ea']].map((p) => p.map(hex));
  const FLOORS = [[9, 14], [12, 20], [8, 12], [16, 26], [10, 16], [7, 11]];
  const R0 = 175, RAD = 245, sites = [];
  const hwyClear = (x, z) => HIGHWAYS.every((hw) => distToPolyline(x, z, hw.pts) > RAD + HWY_W / 2 + 25);
  for (const r of [R.outer + 330, R.outer + 480, R.outer + 640, R.outer + 820]) for (let a = 0; a < 360; a += 5) {
    if (sites.length >= 6) break;
    const [x, z] = polar(r, a + (r % 7));
    if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < 2 * RAD + 160)) continue;
    if (city.blocked(x, z, RAD, { country: true }) || !hwyClear(x, z) || inLake(x, z, RAD + 40)) continue;
    sites.push({ x, z, a: bearingOf(x, z), r });
  }
  const res = new Acc(), roof = new Acc(), parks = [], roads = [], links = [], trees = [], paved = [];
  const { tex: rTex, LEN } = roadTexture(ROAD_SPECS.local, 77);
  sites.forEach((s, ti) => {
    const pal = PAL[ti % PAL.length], c = [s.x, s.z]; let [f0, f1] = FLOORS[ti % FLOORS.length];
    // loop road and link to the outer ring
    const loop = []; for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; loop.push([c[0] + Math.cos(a) * R0, c[1] + Math.sin(a) * R0]); }
    roads.push(ribbon(loop, true, -5.5, 5.5, h, 0.16, LEN, { across: 2 }));
    const inward = polar(1, s.a).map((v) => -v), start = [c[0] + inward[0] * (R0 + 4), c[1] + inward[1] * (R0 + 4)], end = polar(R.outer + RINGS[RINGS.length - 1].w / 2 + 2, s.a);
    links.push(ribbon(resample([start, end], 6, false), false, -5.5, 5.5, h, 0.17, LEN, { across: 2 }));
    // each township has its own plan: a plus, a ring, an H, three rows, a spiral and chevron terraces
    const nrm = [-inward[1], inward[0]], P2 = (lu, lv) => [c[0] + nrm[0] * lu + inward[0] * lv, c[1] + nrm[1] * lu + inward[1] * lv], ry0 = Math.atan2(-nrm[1], nrm[0]);
    let nT = 0; const fl = (t) => Math.round(f0 + (f1 - f0) * clamp(t, 0, 1) + (rnd() - 0.5) * 2);
    const put=city.neighbourhoods.district(...c);
    s.names=NAMES[ti];
    const flats=(lu,lv,w,d,floors,rot=0)=>{
      const [x,z]=P2(lu,lv),yaw=ry0+rot;
      const tall=floors>=13;
      const style=tall?'apartment-tower-block':((nT+ti)%3===0?'indian-apartment-building':'modern-apartment-building');
      const tint=[0xffffff,0xfff6e5,0xe4f1ff,0xffead9][(nT+ti)%4];
      put(style,x,z,w,d,Math.min(floors*3.05,w*(tall?2.75:1.84)),yaw,tint);
      nT++;
    };
    const slab=(lu,lv,w,d,floors,rot=0)=>{
      // Leave light wells between the buildings and face homes towards their lane.
      const facing=(rot===0?lv<0:lu>0)?Math.PI:0;
      flats(lu,lv,Math.min(w*.86,21),d*.92,floors,rot+facing);
    };
    const stepped=(lu,lv,w,d,floors,rot)=>{
      if(nT%3!==2){slab(lu,lv,w,d,floors,rot);return}
      const [x,z]=P2(lu,lv),y=h(x,z)-.2,a=Math.round(floors*.6),height=a*3.2;
      res.box(x,y,z,w*.82,d,height,ry0+rot,pal[0],{sx:4,sy:3.2,topAcc:roof,topCol:hex('#93a66a')});
      res.box(x,y+height,z,w*.55,d*.7,(floors-a)*3.2,ry0+rot,pal[1],{sx:4,sy:3.2,topAcc:roof,topCol:hex('#a8b985')});
      city.buildings.push([x,z,w/2,y+floors*3.2]);nT++;
    };
    const round = (lu, lv, r, floors, sides = 14) => { const [x, z] = P2(lu, lv), H = floors * 3.2 + 0.6, y = h(x, z) - 0.2, col = pal[(rnd() * pal.length) | 0], u0 = (rnd() * 16) | 0, seg = TAU * r / sides;
      for (let i = 0; i < sides; i++) { const a0 = i / sides * TAU, a1 = (i + 1) / sides * TAU, p0 = [x + Math.cos(a0) * r, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, z + Math.sin(a1) * r];
        res.quad([p1[0], y, p1[1]], [p0[0], y, p0[1]], [p0[0], y + H, p0[1]], [p1[0], y + H, p1[1]], [[u0 + i * seg / 4, 0], [u0 + (i + 1) * seg / 4, 0], [u0 + (i + 1) * seg / 4, H / 3.2], [u0 + i * seg / 4, H / 3.2]], col);
        roof.quad([x, y + H, z], [x, y + H, z], [p0[0], y + H, p0[1]], [p1[0], y + H, p1[1]], [[0, 0], [0, 0], [1, 0], [1, 1]], [0.78, 0.77, 0.74], [0, 1, 0]); }
      roof.box(x, y + H, z, r * 0.7, r * 0.7, 3.5, 0, [0.72, 0.71, 0.68], { sx: 4, sy: 4 }); city.buildings.push([x, z, r, H + y]); nT++; };
    const park = (lu, lv, r, nt) => { const [px, pz] = P2(lu, lv), g = new THREE.CircleGeometry(r, 32); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(px + p.getX(i), pz + p.getZ(i)) + 0.14); g.translate(px, 0, pz); parks.push(g.toNonIndexed());
      for (let i = 0; i < nt; i++) { const a = rnd() * TAU, rr = r * (0.2 + rnd() * 0.75); trees.push([px + Math.cos(a) * rr, pz + Math.sin(a) * rr, 3.4 + rnd() * 2.4]); } };
    const PLAN = ['plus', 'ring', 'H', 'rows', 'spiral', 'chevron'][ti % 6];
    if (PLAN === 'plus') { // two crossing arms of paired slabs, a cluster of round towers at the crossing, parks in the four corners
      for (const rot of [0, Math.PI / 2]) for (let t = 44; t <= 150; t += 26) for (const sgn of [-1, 1]) for (const off of [-14, 14]) { const lu = rot ? off : sgn * t, lv = rot ? sgn * t : off; slab(lu, lv, 22, 16, fl(1 - (t - 44) / 106), rot); }
      for (const [a, b] of [[-17, -17], [17, -17], [-17, 17], [17, 17]]) round(a, b, 9, f1 + 8);
      for (const [a, b] of [[-88, -88], [88, -88], [-88, 88], [88, 88]]) park(a, b, 46, 22); }
    else if (PLAN === 'ring') { // one continuous circular block with a wave in its roofline, point towers outside it, the park in the middle
      const n = 40, rr = 104; for (let i = 0; i < n; i++) { const a = i / n * TAU, lu = Math.cos(a) * rr, lv = Math.sin(a) * rr; slab(lu, lv, TAU * rr / n + 0.8, 16, Math.round(f0 + (f1 - f0) * (0.5 + 0.5 * Math.sin(a * 3))), -a + Math.PI / 2, pal[0]); }
      for (let i = 0; i < 14; i++) { const a = (i + 0.5) / 14 * TAU; if (Math.abs(angDiff(a / D2R, 90)) < 14) continue; round(Math.cos(a) * 150, Math.sin(a) * 150, 8, f1 + 4); }
      park(0, 0, 72, 40); }
    else if (PLAN === 'H') { // two long bars joined by a taller bridge block, courtyards above and below the bridge
      for (const lu of [-82, 82]) for (let lv = -140; lv <= 140; lv += 23) slab(lu, lv, 23.5, 20, fl(0.4 + 0.6 * (1 - Math.abs(lv) / 140)), Math.PI / 2);
      for (let lu = -58; lu <= 58; lu += 23.2) slab(lu, 0, 23.6, 20, f1 + 6);
      park(0, -78, 44, 20); park(0, 78, 44, 20); }
    else if (PLAN === 'rows') { // three long parallel rows of slabs with point towers at their ends, green strips between
      for (const lu of [-96, 0, 96]) { const L = Math.sqrt(160 * 160 - lu * lu) - 16; for (let lv = -L + 12; lv <= L - 12; lv += 27) slab(lu, lv, 24, 18, fl(lu === 0 ? 1 : 0.55), Math.PI / 2); round(lu, -L - 2, 8, f1 + 5); round(lu, L + 2, 8, f1 + 5); }
      for (const lu of [-48, 48]) for (const lv of [-70, 0, 70]) park(lu, lv, 24, 7); }
    else if (PLAN === 'spiral') { // slender round towers set out like the seeds of a sunflower, tallest at the centre
      const N = 64; for (let i = 5; i < N; i++) { const rr = Math.sqrt(i / N) * 152, a = i * 2.39996; const H=Math.round(f1+10-(f1+10-f0)*rr/152);
        if(i%3===0)round(Math.cos(a)*rr,Math.sin(a)*rr,6.5,H);
        else flats(Math.cos(a)*rr,Math.sin(a)*rr,16,14,H,Math.PI/2-a); }
      park(0, 0, 28, 10); }
    else { // chevron terraces: V-shaped rows that open towards the city and step up towards the back
      for (let k = 0; k < 4; k++) { const base = -110 + k * 62; for (let lu = -150; lu <= 150; lu += 25) { const lv = base + Math.abs(lu) * 0.55; if (Math.hypot(lu, lv) > 156) continue; stepped(lu, lv, 24, 16, fl(0.25 + k * 0.25), -Math.sign(lu || 1) * Math.atan(0.55)); } }
      park(0, -140, 22, 8); park(-110, -40, 26, 8); park(110, -40, 26, 8); }
    // Access paths, shade trees and pocket gardens between apartment rows.
    const avenue=(u,v,a,b)=>{
      const pts=resample([P2(u,v),P2(a,b)],5,false);
      roads.push(ribbon(pts,false,-3.6,3.6,h,.32,LEN,{across:2}));
      for(let i=2;i<pts.length-2;i+=3){
        const [x,z]=pts[i],len=Math.hypot(a-u,b-v);
        const [tx,tz]=P2((b-v)*5/len,(u-a)*5/len);
        for(const sign of [-1,1])trees.push([x+(tx-c[0])*sign,z+(tz-c[1])*sign,1.8+rnd()*1.1]);
      }
    };
    if(PLAN==='plus'){
      avenue(0,-171,0,-30);avenue(0,30,0,171);avenue(-171,0,-30,0);avenue(30,0,171,0);
    }else if(PLAN==='rows'){
      for(const u of [-76,76])avenue(u,-151,u,151);
    }else if(PLAN==='H'){
      for(const v of [-26,26])avenue(-62,v,62,v);
    }else if(PLAN==='ring'){
      const arc=Array.from({length:72},(_,i)=>P2(128*Math.cos(i*TAU/72),128*Math.sin(i*TAU/72)));
      roads.push(ribbon(arc,true,-3.6,3.6,h,.3,LEN,{across:2}));
      for(let i=0;i<54;i++)trees.push([...P2(120*Math.cos(i*TAU/54),120*Math.sin(i*TAU/54)),2.5]);
    }
    // paving under the blocks, inside the loop road
    { const g = new THREE.CircleGeometry(R0 - 6, 64); g.rotateX(-Math.PI / 2); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + c[0], z = p.getZ(i) + c[1]; p.setXYZ(i, x, h(x, z) + 0.1, z); u.setXY(i, x / 10, z / 10); } paved.push(g.toNonIndexed()); }
    s.plan = PLAN; s.towers = nT;
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, rr = R0 + 14; trees.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr, 3.4 + rnd() * 1.6]); }
    // outside the loop: school with a playing field, and a shopping arcade, both towards the city
    const side = (lat, along) => { const n = [-inward[1], inward[0]]; return [c[0] + inward[0] * along + n[0] * lat, c[1] + inward[1] * along + n[1] * lat]; };
    const ryIn = Math.atan2(inward[0], inward[1]);
    put('modern-school-building',...side(-70,R0+39),37,30,14,ryIn);
    const [fx,fz]=side(-70,R0+78);
    const fg=new THREE.PlaneGeometry(52,34).rotateX(-Math.PI/2).rotateY(ryIn);
    fg.translate(fx,h(fx,fz)+.2,fz);parks.push(fg.toNonIndexed());
    for(const dx of [50,72,94])put('indian-market-shop-row',...side(dx,R0+40),20,16,10,ryIn+Math.PI);
    city.reserve(c[0], c[1], RAD + 10);
    city.labels.push({ id: 'township' + ti, name: NAMES[ti % NAMES.length][0] + ' township', or: NAMES[ti % NAMES.length][1], p: [c[0], h(...c) + 90, c[1]], cam: [c[0] + inward[0] * 420 + inward[1] * 160, h(...c) + 190, c[1] + inward[1] * 420 - inward[0] * 160], minor: ti > 0,
      text: `A residential township just outside the outer ring, laid out ${({ plus: 'as a plus, two crossing arms of apartment blocks with round towers at the crossing and parks in the corners', ring: 'as a ring of apartment buildings around a central park, with a circular avenue and outer towers', H: 'as an H, two long bars joined by a taller bridge block, with a courtyard park on each side', rows: 'as three long parallel rows with point towers at their ends and green strips between', spiral: 'as a spiral of balcony blocks and round towers arranged like sunflower seeds, tallest at the centre', chevron: 'as chevron terraces, V-shaped rows that open towards the city and step up towards the back' })[s.plan]}: about ${s.towers} buildings, with a school and playing field, a shopping arcade and a link road to the ring.` });
  });
  const add = (geo, m, shadow = true) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = shadow && Q.shadows; mesh.receiveShadow = Q.shadows; scene.add(mesh); return mesh; };
  if (res.count) add(res.geometry(), mats.resFacade); if (roof.count) add(roof.geometry(), mats.roof);
  const roadMat = new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  if (roads.length) add(mergeGeometries(roads.concat(links).map((g) => g.index ? g.toNonIndexed() : g)), roadMat, false);
  if (paved.length) add(mergeGeometries(paved), new THREE.MeshStandardMaterial({ map: city.T.paving, color: 0xeee4d2, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), false);
  if (parks.length) add(mergeGeometries(parks), new THREE.MeshStandardMaterial({ color: 0x6f9a4a, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), false);
  if (trees.length) { const g = canopyGeometry('round'), im = new THREE.InstancedMesh(g, mats.tree, trees.length), tg = new THREE.CylinderGeometry(0.16, 0.24, 1, 5); tg.translate(0, 0.5, 0); const tr = new THREE.InstancedMesh(tg, mats.trunk, trees.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    trees.forEach(([x, z, s], i) => { const y = h(x, z); m4.compose(v.set(x, y + s * 1.3, z), q, sc.setScalar(s)); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHSL(0.27 + rnd() * 0.06, 0.45, 0.3 + rnd() * 0.1)); m4.compose(v.set(x, y - 0.2, z), q, sc.set(s * 0.6, s * 1.2, s * 0.6)); tr.setMatrixAt(i, m4); });
    scene.add(im, tr); city.treeCount = (city.treeCount || 0) + trees.length; }
  city.townships = sites;
}

/* ================================================================ Koshal Wildlife Haven
   The botanical garden and zoo opens south onto a rescue and conservation park about ten times its size: big
   natural enclosures, a wildlife hospital, an elephant care centre, a wetland with islands, aviaries, a safari loop
   and forest belts. Original design and name. Effects: procedural ground textures, alpha-cut foliage cards with
   soft shadows, a planar-reflecting lake (High and Ultra), drifting ground mist (Medium and up) and lanterns and
   fireflies that glow at night. */
function leafCardTexture() {
  return canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256); const r = rng(808);
    for (const [cx, cy, rr] of [[128, 122, 92], [92, 110, 52], [164, 112, 54], [128, 80, 56], [110, 150, 50], [150, 150, 50]]) { const gr = g.createRadialGradient(cx, cy, rr * 0.3, cx, cy, rr); gr.addColorStop(0, 'rgba(58,96,40,1)'); gr.addColorStop(0.8, 'rgba(58,96,40,0.95)'); gr.addColorStop(1, 'rgba(58,96,40,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.fill(); }
    for (let i = 0; i < 900; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 112, x = 128 + Math.cos(a) * d, y = 122 + Math.sin(a) * d * 0.9;
      const l = 30 + r() * 30 | 0; g.fillStyle = `hsl(${95 + r() * 30},${45 + r() * 20}%,${l}%)`; g.save(); g.translate(x, y); g.rotate(r() * TAU); g.beginPath(); g.ellipse(0, 0, 4 + r() * 5, 2 + r() * 2.4, 0, 0, TAU); g.fill(); g.restore(); }
    g.fillStyle = '#5b4632'; g.fillRect(240, 240, 16, 16);   // solid bark texel for trunks
  }, { clamp: true });
}
function cardTreeGeometry(kind) {
  const P = [], uvBark = (geo) => { const u = geo.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0.97, 0.03); return geo; };
  const tint = (g, c) => colorize(g.index ? g.toNonIndexed() : g, c, true);
  const trunk = new THREE.CylinderGeometry(0.035, 0.07, kind === 'umbrella' ? 0.75 : 0.55, 5, 1, true); trunk.translate(0, kind === 'umbrella' ? 0.37 : 0.27, 0); P.push(tint(uvBark(trunk), [1, 1, 1]));
  const cards = kind === 'umbrella' ? [[0.85, 0.32, 0.78, 3]] : kind === 'tall' ? [[0.42, 1.1, 0.95, 3], [0.32, 0.6, 1.35, 2]] : [[0.7, 0.7, 0.78, 3], [0.46, 0.46, 1.12, 2]];
  cards.forEach(([w, hh, y, n], ci) => { for (let k = 0; k < n; k++) { const p = new THREE.PlaneGeometry(w * 2, hh * 2); p.rotateY(k / n * Math.PI + ci * 0.4); p.translate(0, y, 0); P.push(tint(p, [1, 1, 1])); }
    if (kind === 'umbrella' || ci === 0) { const top = new THREE.PlaneGeometry(w * 1.9, w * 1.9); top.rotateX(-Math.PI / 2); top.translate(0, y + hh * 0.35, 0); P.push(tint(top, [1, 1, 1])); } });
  return mergeGeometries(P);
}
function swayStandard(city, o, sway) {
  const m = new THREE.MeshStandardMaterial(o);
  m.onBeforeCompile = (sh) => { sh.uniforms.uWind = city.windU || { value: 0 };
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 wp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        float sw = sin(uWind * 1.2 + wp.x * 0.03 + wp.y * 0.024) * 0.6 + sin(uWind * 2.9 + wp.y * 0.1) * 0.2;
        transformed.x += sw * ${sway.toFixed(3)} * max(transformed.y - 0.4, 0.0);
      #endif`); };
  m.customProgramCacheKey = () => 'sway' + sway; return m;
}
/* animals: procedural low-poly shapes in vertex colour, about life size at scale 1 */
function animalGeometry(kind) {
  const P = [], col = (g, c) => colorize(g.index ? g.toNonIndexed() : g, c);
  const L = (a, b, r0, r1, c, seg = 6) => P.push(col(limb(a, b, r0, r1, seg), c)), B = (r, x, y, z, sx, sy, sz, c, det = 1) => P.push(col(ball(r, x, y, z, sx, sy, sz, det), c));
  const legs = (xs, zs, top, r, c) => { for (const x of xs) for (const z of zs) L([x, top, z], [x, 0, z], r, r * 0.8, c); };
  if (kind === 'elephant') { const c = [0.27, 0.26, 0.26]; B(1, 0, 1.9, 0, 0.95, 0.85, 1.45, c); B(0.62, 0, 2.15, 1.45, 1, 1, 1, c); L([0, 2.0, 1.95], [0, 0.6, 2.25], 0.2, 0.09, c); L([0, 0.6, 2.25], [0, 0.25, 2.05], 0.09, 0.07, c);
    for (const s of [-1, 1]) { const e = new THREE.CircleGeometry(0.55, 8); e.rotateY(s * 1.2); e.translate(s * 0.55, 2.25, 1.25); P.push(col(e, [0.48, 0.42, 0.42])); P.push(col(limb([s * 0.22, 1.8, 1.7], [s * 0.3, 1.5, 2.15], 0.05, 0.02), [0.95, 0.92, 0.85])); }
    legs([-0.48, 0.48], [-0.75, 0.8], 1.4, 0.26, c); L([0, 2.1, -1.4], [0, 1.2, -1.6], 0.05, 0.03, c); }
  else if (kind === 'tiger' || kind === 'lion' || kind === 'leopard') { const c = kind === 'tiger' ? [0.85, 0.45, 0.12] : kind === 'lion' ? [0.78, 0.6, 0.33] : [0.82, 0.66, 0.34];
    L([0, 0.75, -0.7], [0, 0.78, 0.65], 0.27, 0.3, c, 8); B(0.27, 0, 0.98, 0.95, 1, 0.95, 1.1, c); B(0.13, 0, 0.9, 1.22, 1, 0.8, 1, c);
    if (kind === 'lion') B(0.4, 0, 0.98, 0.82, 1, 1.05, 0.8, [0.5, 0.33, 0.15]);
    if (kind === 'tiger') for (let i = 0; i < 6; i++) { const z = -0.55 + i * 0.22, s = new THREE.TorusGeometry(0.29, 0.035, 4, 10, Math.PI); s.rotateY(Math.PI / 2); s.rotateZ(0); s.translate(0, 0.78, z); P.push(col(s, [0.08, 0.06, 0.05])); }
    legs([-0.16, 0.16], [-0.55, 0.5], 0.7, 0.08, c); L([0, 0.8, -0.75], [0, 0.55, -1.5], 0.05, 0.035, c); }
  else if (kind === 'deer' || kind === 'blackbuck') { const c = kind === 'deer' ? [0.62, 0.42, 0.24] : [0.22, 0.17, 0.14], belly = [0.92, 0.88, 0.8];
    L([0, 0.95, -0.45], [0, 1.0, 0.45], 0.2, 0.22, c, 7); B(0.17, 0, 1.0, 0.1, 1.1, 0.7, 2.2, belly, 0); L([0, 1.05, 0.5], [0, 1.45, 0.75], 0.09, 0.07, c); B(0.11, 0, 1.5, 0.86, 1, 0.9, 1.5, c);
    for (const s of [-1, 1]) { if (kind === 'deer') { L([s * 0.05, 1.6, 0.8], [s * 0.18, 2.0, 0.7], 0.02, 0.015, [0.75, 0.68, 0.55]); L([s * 0.14, 1.85, 0.72], [s * 0.26, 1.98, 0.88], 0.015, 0.01, [0.75, 0.68, 0.55]); } else for (let k = 0; k < 4; k++) L([s * (0.04 + k * 0.01), 1.6 + k * 0.1, 0.82 - k * 0.04], [s * (0.06 + k * 0.012), 1.7 + k * 0.1, 0.8 - k * 0.04], 0.02, 0.02, [0.1, 0.1, 0.1]); }
    legs([-0.11, 0.11], [-0.4, 0.38], 0.9, 0.04, c); }
  else if (kind === 'rhino' || kind === 'gaur') { const c = kind === 'rhino' ? [0.5, 0.48, 0.47] : [0.2, 0.14, 0.11];
    B(0.75, 0, 1.15, 0, 0.85, 0.75, 1.45, c); B(0.38, 0, 1.05, 1.15, 0.9, 0.85, 1.25, c);
    if (kind === 'rhino') { L([0, 1.05, 1.55], [0, 1.45, 1.68], 0.08, 0.01, [0.75, 0.72, 0.68]); for (const s of [-1, 1]) B(0.18, s * 0.5, 1.2, 0.2, 0.3, 1, 1.4, c, 0); }
    else for (const s of [-1, 1]) L([s * 0.2, 1.3, 1.2], [s * 0.42, 1.55, 1.15], 0.05, 0.02, [0.85, 0.8, 0.7]);
    legs([-0.33, 0.33], [-0.6, 0.6], 0.8, 0.13, kind === 'gaur' ? [0.85, 0.82, 0.75] : c); }
  else if (kind === 'giraffe') { const c = [0.86, 0.66, 0.36];
    L([0, 2.0, -0.55], [0, 2.1, 0.55], 0.38, 0.42, c, 8); L([0, 2.25, 0.55], [0, 4.4, 1.05], 0.14, 0.09, c); B(0.18, 0, 4.5, 1.2, 1, 0.8, 1.6, c); L([0, 4.6, 1.05], [0, 4.85, 1.0], 0.03, 0.03, [0.4, 0.3, 0.2]);
    legs([-0.2, 0.2], [-0.45, 0.45], 2.0, 0.07, c);
    for (let i = 0; i < 16; i++) { const a = i * 2.4, s = new THREE.CircleGeometry(0.11, 5); s.rotateY(i % 2 ? Math.PI / 2 : -Math.PI / 2); s.translate(i % 2 ? 0.41 : -0.41, 1.9 + (i % 4) * 0.08, -0.5 + (i >> 1) * 0.13); P.push(col(s, [0.45, 0.27, 0.12])); } }
  else if (kind === 'flamingo') { const c = [0.98, 0.58, 0.62]; B(0.2, 0, 1.0, 0, 1, 0.8, 1.5, c); L([0, 1.05, 0.25], [0, 1.6, 0.35], 0.04, 0.03, c); B(0.07, 0, 1.63, 0.43, 1, 1, 1.4, c); L([0, 1.6, 0.48], [0, 1.52, 0.56], 0.025, 0.015, [0.1, 0.1, 0.1]); L([0.04, 0.9, 0], [0.04, 0, 0], 0.015, 0.012, [0.9, 0.4, 0.45]); }
  else if (kind === 'croc') { const c = [0.27, 0.32, 0.18]; L([0, 0.18, -1.6], [0, 0.22, 1.3], 0.12, 0.3, c, 6); L([0, 0.2, 1.3], [0, 0.15, 2.1], 0.22, 0.07, c, 6); B(0.3, 0, 0.25, -0.2, 1.2, 0.5, 2.6, c, 0); legs([-0.35, 0.35], [-0.6, 0.6], 0.2, 0.05, c); }
  else if (kind === 'bird') { const b = new THREE.ConeGeometry(0.4, 1.2, 4); b.rotateX(Math.PI / 2); P.push(col(b, [1, 1, 1])); const w = new THREE.PlaneGeometry(2.2, 0.5); w.rotateX(-Math.PI / 2); P.push(col(w, [1, 1, 1])); }
  return MONG(P);
}
function mirrorMesh(renderer, geo, color, size = 512) {
  // A planar reflector (after the three.js Reflector example, MIT licence): renders the scene from a camera mirrored in the water plane.
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType });
  const tm = new THREE.Matrix4(), mat = new THREE.ShaderMaterial({ transparent: false, fog: false,
    uniforms: { tMirror: { value: rt.texture }, tm: { value: tm }, uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: 'uniform mat4 tm; varying vec4 vUv; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vUv = tm * w; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform sampler2D tMirror; uniform vec3 uColor; uniform float uTime, uNight; varying vec4 vUv; varying vec3 vW; void main(){ vec2 d = vec2(sin(vW.x*0.09+uTime*0.9)+sin(vW.z*0.13-uTime*1.1), cos(vW.z*0.08+uTime*0.7)) * 0.0035; vec4 r = texture2DProj(tMirror, vec4(vUv.xy + d*vUv.w, vUv.zw)); vec3 c = mix(uColor, r.rgb, 0.62); gl_FragColor = vec4(c * (1.0 - 0.6*uNight) + r.rgb*0.25*uNight, 1.0);\n#include <colorspace_fragment>\n}' });
  const mesh = new THREE.Mesh(geo, mat), vc = new THREE.PerspectiveCamera(), plane = new THREE.Plane(), n = new THREE.Vector3(), wp = new THREE.Vector3(), cp = new THREE.Vector3(), rot = new THREE.Matrix4(), look = new THREE.Vector3(0, 0, -1), tgt = new THREE.Vector3(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  let busy = false; mesh.userData.rt = rt;
  mesh.onBeforeRender = (r, scene, camera) => {
    if (busy || !mesh.userData.active) return;
    wp.setFromMatrixPosition(mesh.matrixWorld); cp.setFromMatrixPosition(camera.matrixWorld); rot.extractRotation(mesh.matrixWorld); n.set(0, 1, 0).applyMatrix4(rot);
    const view = wp.clone().sub(cp); if (view.dot(n) > 0) return; view.reflect(n).negate().add(wp);
    rot.extractRotation(camera.matrixWorld); look.set(0, 0, -1).applyMatrix4(rot).add(cp); tgt.subVectors(wp, look).reflect(n).negate().add(wp);
    vc.position.copy(view); vc.up.set(0, 1, 0).applyMatrix4(rot).reflect(n); vc.lookAt(tgt); vc.far = camera.far; vc.updateMatrixWorld(); vc.projectionMatrix.copy(camera.projectionMatrix);
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); tm.multiply(vc.projectionMatrix); tm.multiply(vc.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(n, wp); plane.applyMatrix4(vc.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = vc.projectionMatrix; q.x = (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0]; q.y = (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5]; q.z = -1; q.w = (1 + pm.elements[10]) / pm.elements[14];
    clip.multiplyScalar(2 / clip.dot(q)); pm.elements[2] = clip.x; pm.elements[6] = clip.y; pm.elements[10] = clip.z + 1; pm.elements[14] = clip.w;
    mesh.visible = false; busy = true; const prev = r.getRenderTarget(), xr = r.xr.enabled, sh = r.shadowMap.autoUpdate; r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); if (r.autoClear === false) r.clear(); r.render(scene, vc);
    r.xr.enabled = xr; r.shadowMap.autoUpdate = sh; r.setRenderTarget(prev); busy = false; mesh.visible = true;
  };
  return mesh;
}
function buildWildlifeHaven(city, Q) {
  const { scene, ground, mats, renderer } = city, h = ground.h, rnd = rng(3141), lvl = Q.level || (Q.low ? 'low' : 'high');
  const k = { low: 0.3, medium: 0.6, high: 1, ultra: 1.5 }[lvl] || 1;
  /* --- site: south of the botanical garden and zoo, clear of the bullet line, highways, lake and solar farm */
  const ZOO = [-933, 1495], W = 1300, D = 950; let C = null;
  const ok = (cx, cz) => { for (let i = 0; i <= 12; i++) for (let j = 0; j <= 9; j++) { const x = cx - W / 2 + W * i / 12, z = cz - D / 2 + D * j / 9;
      if (distToPolyline(x, z, BULLET()) < 30 || distToPolyline(x, z, AIRRAIL()) < 30 || inLake(x, z, 20) || HIGHWAYS.some((hw) => distToPolyline(x, z, hw.pts) < HWY_W / 2 + 25)) return false;
      if (Math.hypot(x, z) < R.outer + 120) return false;
      for (const [rx, rz, rr] of city.reserved) { if (Math.hypot(rx - ZOO[0], rz - ZOO[1]) < 60) continue; if (Math.hypot(x - rx, z - rz) < rr + 10) return false; } }
    return true; };
  for (const [dx, dz] of [[-100, 650], [-50, 700], [-200, 680], [0, 760], [-300, 720], [100, 760], [-150, 820], [-400, 760], [150, 860], [-250, 900]]) { if (ok(ZOO[0] + dx, ZOO[1] + dz)) { C = [ZOO[0] + dx, ZOO[1] + dz]; break; } }
  if (!C) return;
  const X0 = C[0] - W / 2, Z0 = C[1] - D / 2, at = (u, v) => [X0 + u, Z0 + v]; // u east 0..W, v south 0..D
  for (let u = 80; u < W; u += 160) for (let v = 80; v < D; v += 160) { const [x, z] = at(u, v); city.reserve(x, z, 125); }
  const L = { // zones in local metres
    entry: [650, 40], hospital: [200, 190], elephants: [1080, 200], cats: [[330, 470], [470, 520], [330, 640], [180, 560]], lake: [690, 500, 190, 120], savanna: [1060, 650, 220, 260], aviaries: [[560, 160], [700, 200], [840, 170]], towers: [[560, 360], [880, 560], [520, 760]]
  };
  /* --- painted ground: grass, dry savanna, forest floor, mud, gravel safari road and paths */
  const TW = 2048, TH = Math.round(TW * D / W), S = TW / W, safari = [];
  for (let i = 0; i <= 90; i++) { const a = i / 90 * TAU; safari.push([650 + Math.cos(a) * 520 + 40 * Math.sin(3 * a), 470 + Math.sin(a) * 380 + 25 * Math.cos(2 * a)]); }
  const groundTex = canvasTex(TW, TH, (g) => { const r = rng(77);
    g.fillStyle = '#7d9a4a'; g.fillRect(0, 0, TW, TH);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `hsla(${80 + r() * 25},${30 + r() * 20}%,${30 + r() * 18}%,0.35)`; g.beginPath(); g.arc(r() * TW, r() * TH, 2 + r() * 9, 0, TAU); g.fill(); }
    const blob = (u, v, rx, ry, c, a = 1) => { g.globalAlpha = a; g.fillStyle = c; g.beginPath(); g.ellipse(u * S, v * S, rx * S, ry * S, 0, 0, TAU); g.fill(); g.globalAlpha = 1; };
    blob(...L.savanna.slice(0, 2), L.savanna[2] + 30, L.savanna[3] + 30, '#c2a66a', 0.9); for (let i = 0; i < 3000; i++) { const a = r() * TAU, d = Math.sqrt(r()); blob(L.savanna[0] + Math.cos(a) * d * 240, L.savanna[1] + Math.sin(a) * d * 280, 3 + r() * 6, 2 + r() * 4, r() < 0.5 ? '#b0955a' : '#d3bb84', 0.5); }
    L.cats.forEach(([u, v]) => { blob(u, v, 78, 78, '#5d7a38'); blob(u, v, 66, 66, '#4c6a30'); });
    blob(L.lake[0], L.lake[1], L.lake[2] * 1.06, L.lake[3] * 1.06, '#7a6c48', 0.4);
    blob(L.elephants[0], L.elephants[1], 170, 120, '#a08660', 0.85); blob(L.hospital[0], L.hospital[1], 150, 110, '#8fae5f', 0.9);
    g.strokeStyle = '#c9b48a'; g.lineWidth = 9 * S; g.lineJoin = 'round'; g.beginPath(); safari.forEach(([u, v], i) => i ? g.lineTo(u * S, v * S) : g.moveTo(u * S, v * S)); g.closePath(); g.stroke();
    g.strokeStyle = '#ddd0b4'; g.lineWidth = 4 * S; [[[650, 40], [650, 330]], [[650, 40], [200, 190]], [[650, 40], [1080, 200]], [[520, 760], [690, 620]]].forEach(([a, b]) => { g.beginPath(); g.moveTo(a[0] * S, a[1] * S); g.lineTo(b[0] * S, b[1] * S); g.stroke(); });
    g.fillStyle = '#e8dcc2'; g.fillRect((650 - 90) * S, 0, 180 * S, 75 * S);
  });
  { const gg = new THREE.PlaneGeometry(W, D, 96, 72); gg.rotateX(-Math.PI / 2); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + C[0], z = p.getZ(i) + C[1]; p.setXYZ(i, x, h(x, z) + 0.25, z); } gg.computeVertexNormals();
    const gm = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); gm.receiveShadow = Q.shadows; scene.add(gm); }
  /* --- perimeter: a planted ha-ha moat with a low fence */
  { const edge = [at(0, 0), at(W, 0), at(W, D), at(0, D)], fg = []; for (let e = 0; e < 4; e++) { const a = edge[e], b = edge[(e + 1) % 4], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6);
      for (let i = 0; i < n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n, y = h(x, z); fg.push(boxg(0.2, 2.2, 0.2, x, y + 1.1, z)); } }
    const fence = new THREE.Mesh(mergeGeometries(fg), mats.metal || mats.trunk); scene.add(fence); }
  /* --- the lake: a reflecting pool on High and Ultra, a glossy surface below that */
  const [lu, lv, lrx, lrz] = L.lake, [lx, lz] = at(lu, lv); let wl = -1e9; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; for (const f of [0.3, 0.65, 1]) wl = Math.max(wl, h(lx + Math.cos(a) * lrx * f, lz + Math.sin(a) * lrz * f)); } wl = Math.max(wl, h(lx, lz)) + 0.45;
  const lakeShape = (s = 1) => { const g = new THREE.CircleGeometry(1, 72); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), w = 1 + 0.12 * Math.sin(3 * a) + 0.06 * Math.sin(7 * a); p.setXYZ(i, lx + x * lrx * w * s, 0, lz + z * lrz * w * s); } return g; };
  const inPond = (x, z, m = 0) => { const dx = (x - lx) / (lrx + m), dz = (z - lz) / (lrz + m), a = Math.atan2(z - lz, x - lx); return dx * dx + dz * dz < Math.pow(1 + 0.12 * Math.sin(3 * a) + 0.06 * Math.sin(7 * a), 2); };
  const reflect = (lvl === 'high' || lvl === 'ultra') && Q.bloom !== false;
  let water;
  if (reflect) { water = mirrorMesh(renderer, lakeShape(), 0x2c6a72, lvl === 'ultra' ? 1024 : 512); water.position.y = wl; scene.add(water); city.movers.push(() => { const c = city.camera.position; water.userData.active = Math.hypot(c.x - lx, c.z - lz) < 2600; water.material.uniforms.uTime.value = city.time; water.material.uniforms.uNight.value = city.night || 0; }); }
  else { water = new THREE.Mesh(lakeShape(), new THREE.MeshStandardMaterial({ color: 0x2f6f78, metalness: 0.7, roughness: 0.08, envMapIntensity: 1.3 })); water.position.y = wl; scene.add(water); }
  { const sk = []; const n = 96; for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, w0 = 1 + 0.12 * Math.sin(3 * a0) + 0.06 * Math.sin(7 * a0), w1 = 1 + 0.12 * Math.sin(3 * a1) + 0.06 * Math.sin(7 * a1);
      const p0 = [lx + Math.cos(a0) * lrx * w0, lz + Math.sin(a0) * lrz * w0], p1 = [lx + Math.cos(a1) * lrx * w1, lz + Math.sin(a1) * lrz * w1];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([p0[0], wl, p0[1], p1[0], wl, p1[1], p1[0], h(...p1) - 0.5, p1[1], p0[0], wl, p0[1], p1[0], h(...p1) - 0.5, p1[1], p0[0], h(...p0) - 0.5, p0[1]], 3)); sk.push(g); }
    const bank = new THREE.Mesh(mergeGeometries(sk), new THREE.MeshStandardMaterial({ color: 0x7a6a4a, roughness: 1, side: THREE.DoubleSide })); bank.geometry.computeVertexNormals(); scene.add(bank); }
  // islands, boardwalk
  const islands = [[-60, -20, 34], [70, 30, 26], [10, 60, 18]].map(([du, dv, r]) => [lx + du, lz + dv, r]);
  islands.forEach(([x, z, r]) => { const g = new THREE.CylinderGeometry(r, r + 4, 2, 20); g.translate(x, wl - 0.6, z); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x6f8a45, roughness: 1 })); m.receiveShadow = Q.shadows; scene.add(m); });
  { const bw = [], pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push([lx - lrx * 1.05 + t * lrx * 2.1, lz + 18 * Math.sin(t * Math.PI * 2) + 40]); }
    for (let i = 0; i < 40; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = Math.hypot(dx, dz), g = new THREE.BoxGeometry(4, 0.3, L2 + 0.2); g.rotateY(Math.atan2(dx, dz)); g.translate((a[0] + b[0]) / 2, wl + 1.2, (a[1] + b[1]) / 2); bw.push(g.toNonIndexed());
      if (i % 3 === 0) bw.push(boxg(0.3, 2.4, 0.3, a[0], wl, a[1]).toNonIndexed()); }
    const m = new THREE.Mesh(mergeGeometries(bw), new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.85 })); m.castShadow = Q.shadows; scene.add(m); }
  /* --- buildings: visitor centre, wildlife hospital, elephant care sheds, big-cat viewing pavilions */
  const bAcc = new Acc(), rAcc = new Acc(), box = (u, v, w, d, hh, ry, colr, roofCol) => { const [x, z] = at(u, v); bAcc.box(x, h(x, z) - 0.2, z, w, d, hh, ry, hex(colr), { sx: 4, sy: 3.4, topAcc: rAcc, topCol: roofCol || [0.36, 0.55, 0.26], tx: 8 }); };
  box(650, 40, 120, 34, 9, 0, '#efe6d4'); box(650, 40, 60, 40, 13, 0, '#e2d2b4', [0.85, 0.55, 0.25]);
  [[150, 150, 70, 28], [250, 150, 50, 26], [160, 230, 48, 24], [260, 235, 56, 30]].forEach(([u, v, w, d], i) => box(u, v, w, d, i ? 7 : 10, 0.1, '#f4f2ec'));
  const shedRoofs = []; [[1000, 120], [1120, 120], [1000, 280], [1160, 260]].forEach(([u, v]) => { const [x, z] = at(u, v), y = h(x, z); for (const [a, b] of [[-14, -9], [14, -9], [-14, 9], [14, 9]]) shedRoofs.push(boxg(0.8, 9, 0.8, x + a, y + 4.5, z + b).toNonIndexed()); pitched(rAcc, x, y + 9, z, 34, 24, 4.5, 0, [0.55, 0.35, 0.22]); });
  L.cats.forEach(([u, v]) => { const [x, z] = at(u, v); const [px, pz] = [x + 52, z - 52]; bAcc.box(px, h(px, pz) - 0.2, pz, 16, 10, 5, Math.PI / 4, hex('#d8e6ea'), { sx: 4, sy: 3, topAcc: rAcc, topCol: [0.36, 0.55, 0.26], tx: 8 }); });
  const add = (geo, m, sh = true) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = sh && Q.shadows; mesh.receiveShadow = Q.shadows; scene.add(mesh); return mesh; };
  if (bAcc.count) add(bAcc.geometry(), mats.civic || mats.resFacade); if (rAcc.count) add(rAcc.geometry(), mats.roof); add(mergeGeometries(shedRoofs), mats.trunk);
  // elephant pools and moats round the big-cat habitats
  const pools = []; [[1040, 190, 30], [1150, 230, 22]].forEach(([u, v, r]) => { const [x, z] = at(u, v), g = new THREE.CircleGeometry(r, 28); g.rotateX(-Math.PI / 2); g.translate(x, h(x, z) + 0.4, z); pools.push(g.toNonIndexed()); });
  L.cats.forEach(([u, v]) => { const [x, z] = at(u, v), g = new THREE.RingGeometry(66, 74, 48); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const xx = p.getX(i) + x, zz = p.getZ(i) + z; p.setXYZ(i, xx, h(xx, zz) + 0.35, zz); } pools.push(g.toNonIndexed()); });
  add(mergeGeometries(pools), new THREE.MeshStandardMaterial({ color: 0x3a7c84, metalness: 0.5, roughness: 0.15, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), false);
  // rock outcrops in the cat habitats
  { const rocks = []; L.cats.forEach(([u, v]) => { for (let i = 0; i < 7; i++) { const a = rnd() * TAU, d = rnd() * 40, [x, z] = at(u + Math.cos(a) * d, v + Math.sin(a) * d), r = 3 + rnd() * 6; rocks.push(ball(r, x, h(x, z) + r * 0.25, z, 1.2, 0.7, 1, 0).toNonIndexed()); } });
    add(mergeGeometries(rocks), new THREE.MeshStandardMaterial({ color: 0x8d8476, roughness: 0.9, flatShading: true })); }
  // aviaries: geodesic net domes
  L.aviaries.forEach(([u, v], i) => { const [x, z] = at(u, v), r = 34 - i * 4, y = h(x, z), g = new THREE.IcosahedronGeometry(r, 2);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0xdde4e6, transparent: true, opacity: 0.75 })); e.position.set(x, y, z); e.scale.y = 0.75; scene.add(e);
    const net = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcfd8da, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide })); net.position.copy(e.position); net.scale.y = 0.75; scene.add(net); });
  // viewing towers
  { const tw = []; L.towers.forEach(([u, v]) => { const [x, z] = at(u, v), y = h(x, z); for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) tw.push(limb([x + a, y, z + b], [x + a * 0.6, y + 18, z + b * 0.6], 0.25, 0.2).toNonIndexed()); for (let l = 1; l <= 3; l++) tw.push(boxg(7 - l * 0.6, 0.4, 7 - l * 0.6, x, y + l * 6, z).toNonIndexed()); pitched(rAcc, x, y + 18, z, 6, 6, 2.4, 0, [0.4, 0.3, 0.2]); });
    add(mergeGeometries(tw), new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.85 })); }
  /* --- alpha-cut foliage: forest belts, habitat thickets, umbrella trees on the savanna */
  const leafTex = leafCardTexture(); leafTex.colorSpace = THREE.SRGBColorSpace;
  const foliage = swayStandard(city, { map: leafTex, alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85 }, 0.06);
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.35 });
  const free = (x, z) => { const u = x - X0, v = z - Z0; if (u < 6 || v < 6 || u > W - 6 || v > D - 6) return false; if (inPond(x, z, 10)) return false;
    for (const [sx, sz] of safari.map(([a, b]) => at(a, b))) if (Math.abs(sx - x) < 8 && Math.abs(sz - z) < 8) return false;
    if (Math.abs(u - 650) < 100 && v < 90) return false; if (Math.hypot(u - L.hospital[0], v - L.hospital[1]) < 110) return false; return true; };
  const T = { round: [], tall: [], umbrella: [] }, place = (sp, n, gen) => { let m = 0; for (let i = 0; i < n * 3 && m < n; i++) { const [u, v, s] = gen(); const [x, z] = at(u, v); if (!free(x, z)) continue; T[sp].push([x, z, s]); m++; } };
  place('round', 1300 * k, () => { const e = rnd() * 4 | 0, t = rnd(); return [[t * W, 10 + rnd() * 60], [t * W, D - 10 - rnd() * 60], [10 + rnd() * 60, t * D], [W - 10 - rnd() * 60, t * D]][e].concat(9 + rnd() * 7); });
  place('tall', 240 * k, () => { const [u, v] = L.cats[rnd() * 4 | 0], a = rnd() * TAU, d = 44 + rnd() * 22; return [u + Math.cos(a) * d, v + Math.sin(a) * d, 10 + rnd() * 8]; });
  place('round', 380 * k, () => [60 + rnd() * 200, 700 + rnd() * 230, 8 + rnd() * 7]);
  place('umbrella', 140 * k, () => { const a = rnd() * TAU, d = Math.sqrt(rnd()); return [L.savanna[0] + Math.cos(a) * d * L.savanna[2], L.savanna[1] + Math.sin(a) * d * L.savanna[3], 8 + rnd() * 5]; });
  islands.forEach(([x, z, r]) => { for (let i = 0; i < 14; i++) { const a = rnd() * TAU, d = rnd() * r * 0.8; T.round.push([x + Math.cos(a) * d, z + Math.sin(a) * d, 7 + rnd() * 5]); } });
  const tints = ['#4f7d33', '#5d8c37', '#3f6b2c', '#6b9640', '#7d9c44', '#587a2e'].map((c) => new THREE.Color(c)); let nTrees = 0;
  Object.entries(T).forEach(([sp, list]) => { if (!list.length) return; const im = new THREE.InstancedMesh(cardTreeGeometry(sp), foliage, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    list.forEach(([x, z, s], i) => { m4.compose(v.set(x, (islands.some(([ix, iz, r]) => Math.hypot(x - ix, z - iz) < r) ? wl + 0.4 : h(x, z) - 0.1), z), q.setFromAxisAngle(up, rnd() * TAU), sc.set(s, s * (0.9 + rnd() * 0.25), s)); im.setMatrixAt(i, m4); im.setColorAt(i, c.copy(tints[(rnd() * tints.length) | 0]).lerp(sp === 'umbrella' ? new THREE.Color('#b5a34e') : c, sp === 'umbrella' ? 0.35 : 0).multiplyScalar(1.05 + rnd() * 0.35)); });
    im.castShadow = Q.shadows && lvl !== 'medium'; im.receiveShadow = Q.shadows; im.customDepthMaterial = depthMat; im.computeBoundingSphere(); scene.add(im); nTrees += list.length; });
  city.treeCount = (city.treeCount || 0) + nTrees; 
  /* --- animals that roam their habitats */
  const herds = [], zones = [];
  const zone = (u, v, rx, rz, test) => { const [x, z] = at(u, v); return { x, z, rx, rz, test }; };
  const addHerd = (kind, n, zn, scale, speed) => { n = Math.max(2, Math.round(n * (lvl === 'low' ? 0.5 : 1))); const g = animalGeometry(kind==='panther'?'leopard':kind==='zebra'?'deer':kind), im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true }), n); im.castShadow = Q.shadows; im.frustumCulled = false; scene.add(im);
    const list = []; for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * 0.8; list.push({ x: zn.x + Math.cos(a) * zn.rx * d, z: zn.z + Math.sin(a) * zn.rz * d, tx: 0, tz: 0, yaw: rnd() * TAU, wait: rnd() * 6, s: scale * (0.85 + rnd() * 0.3), v: speed * (0.7 + rnd() * 0.6) }); }
    herds.push({ im, list, zn, kind }); };
  const pick = (zn) => { for (let t = 0; t < 12; t++) { const a = rnd() * TAU, d = zn.test ? .78+rnd()*.44 : Math.sqrt(rnd())*.9, x = zn.x + Math.cos(a) * zn.rx * d, z = zn.z + Math.sin(a) * zn.rz * d; if (!zn.test || zn.test(x, z)) return [x, z]; } return zn.test ? null : [zn.x, zn.z]; };
  addHerd('elephant', 10, zone(1080, 200, 150, 100), 2.2, 1.2);
  addHerd('tiger', 3, zone(L.cats[0][0], L.cats[0][1], 55, 55), 1.7, 1.8); addHerd('lion', 4, zone(L.cats[1][0], L.cats[1][1], 55, 55), 1.7, 1.6);
  addHerd('leopard', 3, zone(L.cats[2][0], L.cats[2][1], 55, 55), 1.5, 2); addHerd('panther', 2, zone(L.cats[3][0], L.cats[3][1], 55, 55), 1.7, 1.8);
  const sav = zone(L.savanna[0], L.savanna[1], L.savanna[2], L.savanna[3]);
  addHerd('deer', 34, sav, 1.6, 1.5); addHerd('blackbuck', 26, sav, 1.5, 2.2); addHerd('giraffe', 8, sav, 1.5, 1); addHerd('gaur', 10, sav, 1.8, 1); addHerd('rhino', 6, zone(1000, 760, 110, 70), 1.8, 0.8);
  addHerd('zebra', 8, zone(1100,648,105,135),1.6,1);
  addHerd('flamingo', 60, { x: lx, z: lz, rx: lrx * 1.02, rz: lrz * 1.02, test: (x, z) => inPond(x, z, 0) && !inPond(x, z, -22) }, 1, 0.4);
  addHerd('croc', 8, { x: lx, z: lz, rx: lrx * 1.12, rz: lrz * 1.12, test: (x, z) => !inPond(x, z, 2) && inPond(x, z, 16) }, 1.3, 0.2);
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), ss = new THREE.Vector3(), upv = new THREE.Vector3(0, 1, 0); let lastT = 0;
  city.movers.push(() => { const dt = Math.min(0.2, Math.max(0, city.time - lastT)); lastT = city.time; const cam = city.camera.position; if (Math.hypot(cam.x - C[0], cam.z - C[1]) > 4200) return;
    herds.forEach(({ im, list, zn, kind }) => { list.forEach((a, i) => {
      if (a.wait > 0) a.wait -= dt; else { if (!a.tx) [a.tx, a.tz] = pick(zn)||[a.x,a.z]; const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz); if (d < 1.5) { a.tx = 0; a.wait = 2 + rnd() * 9; } else { const ty = Math.atan2(dx, dz); let dy = ty - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.yaw += dy * Math.min(1, dt * 2.5); const nx=a.x+Math.sin(a.yaw)*a.v*dt,nz=a.z+Math.cos(a.yaw)*a.v*dt;
        if(!zn.test||zn.test(nx,nz)){a.x=nx;a.z=nz}else{a.tx=0;a.wait=1} } }
      const y = kind === 'flamingo' ? wl - 0.4 : kind === 'croc' ? Math.max(h(a.x, a.z), wl - 0.2) : h(a.x, a.z), bob = a.wait > 0 ? 0 : Math.abs(Math.sin(city.time * a.v * 3 + i)) * 0.05 * a.s;
      m4.compose(vv.set(a.x, y + bob, a.z), qq.setFromAxisAngle(upv, a.yaw), ss.setScalar(a.s)); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; }); });
  // Keep the close-up animal in a clear patch of its enclosure.
  for(const herd of herds){
    const {zn,list,kind}=herd;
    if(zn.test){
      for(const a of list)for(let j=0;j<96;j++){
        const t=rnd()*TAU,r=1+(rnd()-.5)*.4;
        const x=lx+Math.sin(t)*lrx*r,z=lz+Math.cos(t)*lrz*r;
        if(zn.test(x,z)){a.x=x;a.z=z;break}
      }
    }else{
      const a=list[0],i=herds.indexOf(herd);
      a.x=zn.x+Math.cos(i*2.4)*zn.rx*.31;a.z=zn.z+Math.sin(i*2.4)*zn.rz*.27;
      a.yaw=.4;
    }
  }
  city.neighbourhoods.wildlife(herds);
  // Native grass tufts break up the bare ground between the safari hides.
  const stems=new Acc(),leaves=rng(2281);
  for(const herd of city.safari){
    const a=herd.list[0];
    for(let j=0;j<190;j++){
      const angle=TAU*leaves(),r=3+leaves()*30,x=a.x+r*Math.cos(angle),z=a.z+r*Math.sin(angle);
      if(inPond(x,z,1))continue;
      const y=h(x,z)+.21,col=hex(leaves()<.5?'#849645':'#a7ab57');
      for(let i=0;i<6;i++){
        const t=i*2.4,dx=Math.cos(t),dz=Math.sin(t),k=.13+leaves()*.52;
        const tip=[x+dx*.48,y+k,z+dz*.48];
        stems.quad([x+dx*.17-dz*.065,y,z+dz*.17+dx*.065],[x+dx*.17+dz*.065,y,z+dz*.17-dx*.065],tip,tip,
          [[0,0],[1,0],[1,1],[0,1]],col,[0,1,0]);
      }
    }
  }
  if(stems.count)scene.add(new THREE.Mesh(stems.geometry(),new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})));
  for(let i=0;i<72;i++){
    const a=TAU*i/72,r=1+.12*Math.sin(3*a)+.06*Math.sin(7*a);
    city.plant('cattail-reeds-clump',lx+lrx*r*.98*Math.cos(a),lz+lrz*r*.98*Math.sin(a),2.4,wl-.12);
  }
  for(const [u,v] of L.cats)for(let j=0;j<14;j++){
    const a=TAU*j/14;
    city.plant('green-bamboo-stalks',...at(u+56*Math.cos(a),v+56*Math.sin(a)),10);
  }
  for(let i=0;i<48;i++){
    const [x,z]=at(610+(i%2)*80,8+3.6*(i>>1));
    city.plant(i%3?'flowering-rose-bush':'pink-azalea-bush',x,z,1.8);
  }
  // birds circling over the wetland and inside the aviaries
  { const nb = lvl === 'low' ? 30 : 90, im = new THREE.InstancedMesh(animalGeometry('bird'), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), nb), c = new THREE.Color(); im.frustumCulled = false; scene.add(im);
    const B = []; for (let i = 0; i < nb; i++) { const av = i < nb * 0.4 ? L.aviaries[i % 3] : null; const [cx, cz] = av ? at(...av) : [lx, lz]; B.push({ cx, cz, r: av ? 8 + rnd() * 16 : 60 + rnd() * 140, y: av ? 6 + rnd() * 14 : 25 + rnd() * 45, w: (rnd() < 0.5 ? -1 : 1) * (0.25 + rnd() * 0.3), p: rnd() * TAU }); im.setColorAt(i, c.setHSL(av ? rnd() : 0.08, av ? 0.8 : 0.1, av ? 0.55 : 0.92)); }
    city.movers.push(() => { const t = city.time; B.forEach((b, i) => { const a = b.p + t * b.w, x = b.cx + Math.cos(a) * b.r, z = b.cz + Math.sin(a) * b.r; m4.compose(vv.set(x, h(b.cx, b.cz) + b.y + Math.sin(t * 2 + i) * 1.5, z), qq.setFromAxisAngle(upv, -a + (b.w > 0 ? 0 : Math.PI)), ss.set(1 + 0.3 * Math.sin(t * 9 + i), 1, 1)); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; }); }
  // electric safari buses on the loop road
  { const loop = safari.map(([u, v]) => at(u, v)), F = frames(loop.concat([loop[0]]), false), nb = 3, im = new THREE.InstancedMesh(MONG([boxg(2.6, 2.4, 8, 0, 1.6, 0), boxg(2.7, 0.9, 8.1, 0, 2.3, 0)]), new THREE.MeshStandardMaterial({ color: 0x2f7d4a, roughness: 0.5 }), nb); im.frustumCulled = false; scene.add(im);
    const tmp = [0, 0, 0, 0], path = pathLookup(resample(loop.concat([loop[0]]), 4, false));
    city.movers.push(() => { for (let i = 0; i < nb; i++) { const s = ((city.time * 5 + i * path.len / nb) % path.len); path.at(s, tmp); m4.compose(vv.set(tmp[0], h(tmp[0], tmp[1]) + 0.1, tmp[1]), qq.setFromAxisAngle(upv, Math.atan2(tmp[2], tmp[3])), ss.setScalar(1)); im.setMatrixAt(i, m4); } im.instanceMatrix.needsUpdate = true; }); }
  /* --- atmosphere: drifting ground mist, lanterns and fireflies */
  if (lvl !== 'low') { const mistMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0.4 }, uCol: { value: new THREE.Color(0xdfe6e8) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'uniform float uTime,uAmt; uniform vec3 uCol; varying vec2 vUv; varying vec3 vW; float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y);} float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<4;i++){v+=a*n2(p);p*=2.03;a*=0.5;}return v;} void main(){ vec2 p = vW.xz*0.012 + vec2(uTime*0.02, uTime*0.013); float m = smoothstep(0.42,0.85,fbm(p)); vec2 e = min(vUv,1.0-vUv); float edge = smoothstep(0.0,0.18,min(e.x,e.y)); gl_FragColor = vec4(uCol, m*edge*uAmt); }' });
    [[1.5, 1], [4, 0.75], [8, 0.5]].forEach(([y, a]) => { const g = new THREE.PlaneGeometry(W * 0.95, D * 0.95); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mistMat.clone()); m.material.uniforms.uAmt.value = 0.35 * a; m.position.set(C[0], h(...C) + y, C[1]); m.renderOrder = 2; m.userData.base = 0.35 * a; scene.add(m);
      city.movers.push(() => { const hr = city.hour || 12, dawn = Math.exp(-Math.pow((hr - 6.5) / 1.6, 2)), dusk = Math.exp(-Math.pow((hr - 19) / 2, 2)); m.material.uniforms.uTime.value = city.time; m.material.uniforms.uAmt.value = m.userData.base * (0.45 + 1.6 * dawn + 0.8 * dusk + 0.4 * (city.night || 0)); m.material.uniforms.uCol.value.setScalar(0.88 - 0.6 * (city.night || 0)); }); }); }
  { const lp = [], path = pathLookup(resample(safari.map(([u, v]) => at(u, v)).concat([at(...safari[0])]), 4, false)), tmp = [0, 0, 0, 0]; for (let s = 0; s < path.len; s += 40) { path.at(s, tmp); lp.push(ball(0.45, tmp[0] + tmp[3] * 6, h(tmp[0], tmp[1]) + 3.2, tmp[1] - tmp[2] * 6, 1, 1, 1, 0).toNonIndexed(), limb([tmp[0] + tmp[3] * 6, h(tmp[0], tmp[1]), tmp[1] - tmp[2] * 6], [tmp[0] + tmp[3] * 6, h(tmp[0], tmp[1]) + 2.9, tmp[1] - tmp[2] * 6], 0.08, 0.06, 4).toNonIndexed()); }
    const lm = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb44a, emissiveIntensity: 0, roughness: 0.4 }); add(mergeGeometries(lp), lm, false); city.nightHooks.push((n) => { lm.emissiveIntensity = 2.2 * n; }); }
  { const nf = lvl === 'low' ? 120 : 420, pos = new Float32Array(nf * 3), seed = []; for (let i = 0; i < nf; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()); seed.push([lx + Math.cos(a) * lrx * 1.5 * d, lz + Math.sin(a) * lrz * 1.5 * d, rnd() * TAU, 1 + rnd() * 5]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const fm = new THREE.PointsMaterial({ map: city.T.glow, color: 0xd8ff7a, size: 2.4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const pts = new THREE.Points(g, fm); pts.frustumCulled = false; scene.add(pts); city.nightHooks.push((n) => { fm.opacity = n; });
    city.movers.push(() => { if (fm.opacity < 0.02) return; const t = city.time; seed.forEach(([x, z, p, y], i) => { pos[i * 3] = x + Math.sin(t * 0.3 + p) * 6; pos[i * 3 + 1] = wl + y + Math.sin(t * 0.7 + p * 2) * 1.2; pos[i * 3 + 2] = z + Math.cos(t * 0.25 + p) * 6; }); g.attributes.position.needsUpdate = true; fm.size = 2.4 * (0.6 + 0.4 * Math.sin(t * 3)); }); }
  // name sign at the entrance
  { const tx = canvasTex(1024, 220, (g) => { g.fillStyle = '#123a2e'; g.fillRect(0, 0, 1024, 220); g.strokeStyle = '#d7c27a'; g.lineWidth = 8; g.strokeRect(10, 10, 1004, 200); g.fillStyle = '#f3e6b8'; g.textAlign = 'center'; g.font = 'bold 72px serif'; g.fillText('KOSHAL WILDLIFE HAVEN', 512, 105); g.font = '50px serif'; g.fillText('କୋଶଲ ବନ୍ୟପ୍ରାଣୀ ଆଶ୍ରୟ', 512, 178); }, { clamp: true }); tx.colorSpace = THREE.SRGBColorSpace;
    const [sx, sz] = at(650, 82), sy = h(sx, sz); const sm = new THREE.Mesh(new THREE.PlaneGeometry(22, 4.7), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.6, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.1 })); sm.position.set(sx, sy + 7, sz); sm.rotation.y = Math.PI; scene.add(sm);
    add(MONG([boxg(1, 9.5, 1, sx - 11.5, sy + 4.75, sz), boxg(1, 9.5, 1, sx + 11.5, sy + 4.75, sz)]), mats.trunk); }
  city.wildlife = { c: C, lake: [lx, wl, lz], W, D };
  const [ex, ez] = at(650, 40), [hx, hz] = at(...L.hospital), [elx, elz] = at(...L.elephants), [cx2, cz2] = at(...L.cats[0]);
  city.labels.push({ id: 'wildlife', name: 'Koshal Wildlife Haven', or: 'କୋଶଲ ବନ୍ୟପ୍ରାଣୀ ଆଶ୍ରୟ', p: [C[0], h(...C) + 80, C[1]], cam: [C[0] + 700, h(...C) + 420, C[1] + 650], text: 'South of the botanical garden and zoo, a rescue and conservation park about ten times its size: big natural habitats for elephants, tigers, lions and leopards, a savanna with deer, blackbuck, gaur, giraffes and rhinos, a wetland lake with islands, flamingos and crocodiles, a wildlife hospital, three aviaries, viewing towers and an electric safari loop.' });
  city.labels.push({ id: 'wildhospital', name: 'Wildlife hospital', p: [hx, h(hx, hz) + 30, hz], cam: [hx + 160, h(hx, hz) + 90, hz - 120], text: 'Rescue and care buildings with treatment rooms, recovery paddocks and quiet enclosures, where injured and rescued animals are looked after before they move to the habitats.', minor: true });
  city.labels.push({ id: 'elephantcare', name: 'Elephant care centre', p: [elx, h(elx, elz) + 25, elz], cam: [elx - 170, h(elx, elz) + 70, elz + 130], text: 'Open shelters, bathing pools and a wide mud paddock for a herd of rescued elephants.', minor: true });
  city.labels.push({ id: 'bigcats', name: 'Big cat habitats', p: [cx2, h(cx2, cz2) + 25, cz2], cam: [cx2 + 150, h(cx2, cz2) + 80, cz2 + 120], text: 'Four forest habitats with rock outcrops and water moats for tigers, lions and leopards, each with a glass viewing pavilion.', minor: true });
}

/* ================================================================ Hirakhand water metro
   Three lines of electric water buses over the lake, the river and the city canal (now running on round the west
   and north-west of the city between the first and second ring roads): floating stations with glass shelters,
   the Assembly Pier, timber jetties along every shore with boats tied up, and boats out on the water. Routes are
   found on a grid of open water so boats keep off the banks. */
function waterMetroBoatGeometry(band) {
  // an electric catamaran water bus: twin lofted hulls, a wide deck, a glazed saloon with a coloured line band, open
  // bow and stern decks with rails, and a roof of solar panels
  const P = [], c = (g, col) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); return colorize(g, col); };
  const strip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
  for (const sd of [-1, 1]) { const hl = loftHull(22, 1.9, 1.4, '#f4f4f2', { bottom: '#263846', deck: '#f4f4f2', wl: 0.3 }); hl.translate(sd * 2.1, -0.55, 0); P.push(strip(hl)); }
  const deck = new THREE.BoxGeometry(6.2, 0.35, 20); deck.translate(0, 0.95, -0.4); P.push(c(deck, [0.93, 0.93, 0.92]));
  const sal = new THREE.BoxGeometry(5.4, 2.2, 12.5); sal.translate(0, 2.2, -1.6); P.push(c(sal, [0.97, 0.97, 0.96]));
  const win = new THREE.BoxGeometry(5.46, 1.1, 12.2); win.translate(0, 2.45, -1.6); P.push(c(win, [0.12, 0.18, 0.24]));
  const bandG = new THREE.BoxGeometry(5.5, 0.3, 12.6); bandG.translate(0, 1.55, -1.6); P.push(c(bandG, band));
  const wheel = new THREE.BoxGeometry(2.6, 1.2, 2.4); wheel.translate(0, 3.9, 3.2); P.push(c(wheel, [0.97, 0.97, 0.96])); const ww = new THREE.BoxGeometry(2.66, 0.6, 2.0); ww.translate(0, 4.05, 3.3); P.push(c(ww, [0.12, 0.18, 0.24]));
  const roof = new THREE.BoxGeometry(5.8, 0.25, 13.4); roof.translate(0, 3.4, -1.6); P.push(c(roof, [0.97, 0.97, 0.96]));
  const sol = new THREE.BoxGeometry(5.2, 0.08, 11.6); sol.translate(0, 3.56, -2.2); P.push(c(sol, [0.12, 0.2, 0.42]));
  const rails = []; for (const z of [5.2, 6.8, 8.2, -9.2, -10.2]) for (const x of [-2.9, 2.9]) rails.push(boxg(0.08, 1.0, 0.08, x, 1.6, z)); rails.push(boxg(0.08, 0.08, 4, -2.9, 2.1, 6.7), boxg(0.08, 0.08, 4, 2.9, 2.1, 6.7), boxg(5.8, 0.08, 0.08, 0, 2.1, 8.4)); P.push(c(MONG(rails), [0.85, 0.87, 0.9]));
  const fender = new THREE.BoxGeometry(6.4, 0.3, 20.4); fender.translate(0, 0.72, -0.4); P.push(c(fender, [0.15, 0.15, 0.16]));
  return mergeGeometries(P);
}
function buildWaterMetro(city, Q) {
  if (city.raceTrack) return;
  const { scene, ground, mats } = city, h = ground.h, rnd = rng(6061), lvl = Q.level || (Q.low ? 'low' : 'high'), WL = (x, z) => h(x, z) - WATER_DROP;
  /* --- a grid of open water */
  const X0 = -3150, X1 = 4500, Z0 = -950, Z1 = 2250, CS = 14, NX = Math.ceil((X1 - X0) / CS), NZ = Math.ceil((Z1 - Z0) / CS), Cor = CORRIDOR();
  const isWater = (x, z, m) => inLake(x, z, -m) || (x > -400 && x < 4500 && z > 200 && z < 1400 && distToPolyline(x, z, Cor) < RIVER_HALF - m) || canalDist(x, z) < 27 - m;
  const bentRoad = (x, z, m) => { const r = Math.hypot(x, z), th = bearingOf(x, z); return RINGS.some((g) => Math.abs(r - lakeRadius(g.r, th)) < g.w / 2 + m); };
  const nav = new Uint8Array(NX * NZ); // 0 land, 1 water near a bank, 2 open water
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = X0 + (i + 0.5) * CS, z = Z0 + (j + 0.5) * CS; if (isWater(x, z, 7)) nav[j * NX + i] = isWater(x, z, 18) ? 2 : 1; }
  const cellOf = (x, z) => [clamp(Math.floor((x - X0) / CS), 0, NX - 1), clamp(Math.floor((z - Z0) / CS), 0, NZ - 1)];
  const snap = (x, z) => { let [ci, cj] = cellOf(x, z), best = null, bd = 1e9; for (let r = 0; r < 40 && !best; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NX || j >= NZ || nav[j * NX + i] < 1) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = [i, j]; } } return best; };
  const dist = new Float32Array(NX * NZ), prev = new Int32Array(NX * NZ), seen = new Int32Array(NX * NZ), done = new Int32Array(NX * NZ); let gen = 0;
  const route = (a, b) => { // A* on the grid, then pull the string tight and round the corners
    const s = snap(...a), t = snap(...b); if (!s || !t) return null; const S = s[1] * NX + s[0], T = t[1] * NX + t[0], ti = t[0], tj = t[1];
    gen++; const hk = new Int32Array(64), hf = new Float32Array(64); let HK = hk, HF = hf, hn = 0;
    const push = (k, f) => { if (hn >= HK.length) { const k2 = new Int32Array(HK.length * 2), f2 = new Float32Array(HK.length * 2); k2.set(HK); f2.set(HF); HK = k2; HF = f2; } let n = hn++; while (n > 0) { const p = (n - 1) >> 1; if (HF[p] <= f) break; HK[n] = HK[p]; HF[n] = HF[p]; n = p; } HK[n] = k; HF[n] = f; };
    const pop = () => { const top = HK[0], lk = HK[--hn], lf = HF[hn]; let n = 0; for (;;) { const l = 2 * n + 1; if (l >= hn) break; const m = l + 1 < hn && HF[l + 1] < HF[l] ? l + 1 : l; if (HF[m] >= lf) break; HK[n] = HK[m]; HF[n] = HF[m]; n = m; } HK[n] = lk; HF[n] = lf; return top; };
    const hu = (k) => Math.hypot(k % NX - ti, ((k / NX) | 0) - tj);
    seen[S] = gen; dist[S] = 0; prev[S] = -1; push(S, hu(S)); const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]; let found = S === T;
    while (hn && !found) { const k = pop(); if (k === T) { found = true; break; } if (done[k] === gen) continue; done[k] = gen; const d = dist[k], i = k % NX, j = (k / NX) | 0; for (const [di, dj, w] of NB) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue; const kk = jj * NX + ii, v = nav[kk]; if (!v || done[kk] === gen) continue; const nd = d + w * (v === 2 ? 1 : 3.5); if (seen[kk] !== gen || nd < dist[kk]) { seen[kk] = gen; dist[kk] = nd; prev[kk] = k; push(kk, nd + hu(kk)); } } }
    if (!found) return null; const cells = []; for (let k = T; ; k = prev[k]) { cells.push([X0 + (k % NX + 0.5) * CS, Z0 + (((k / NX) | 0) + 0.5) * CS]); if (k === S || prev[k] < 0) break; } cells.reverse();
    const clear = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(L / 6); for (let i = 1; i < n; i++) { const [ci, cj] = cellOf(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n); if (nav[cj * NX + ci] < 1) return false; } return true; };
    const out = [a.slice()]; let k = 0; while (k < cells.length - 1) { let m = cells.length - 1; while (m > k + 1 && !clear(cells[k], cells[m])) m--; out.push(cells[m]); k = m; } out.push(b.slice());
    let pts = resample(out, 8, false); for (let it = 0; it < 2; it++) { const o = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1]; o.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]); } o.push(pts[pts.length - 1]); pts = o; }
    return resample(pts, 6, false); };
  /* --- stations: floating pontoons with a glass shelter and a gangway to the bank */
  const Lc = { canal: [[0.13, 0.42, 0.85], '#2169d9'], lake: [[0.1, 0.62, 0.42], '#18a06b'], river: [[0.93, 0.5, 0.12], '#ee8020'] };
  const stations = [], st = (name, x, z, lines) => { const c = snap(x, z); if (!c) return null; const p = [X0 + (c[0] + 0.5) * CS, Z0 + (c[1] + 0.5) * CS], s = { name, p, lines }; stations.push(s); return s; };
  const pier = polar(R.inner + 128, 214), A = st('Assembly Pier', pier[0], pier[1], ['canal', 'lake', 'river']);
  const canalSt = [250, 272, 296, 320, 342].map((b, i) => { const p = polar(canalR, b); return st(['Telkoi Ghat', 'Ring West', 'Bargarh Road', 'Ikat Bazaar', 'North Canal'][i], p[0], p[1], ['canal']); });
  const bayN = (w) => [-w, bankAt(w, 0) + 55], bayS = (w) => [-w, bankAt(w, 1) - 55];
  const lakeSt = [st('Lake Gardens', ...polar(1000, 197), ['lake']), st('Beach Steps', ...bayN(1500), ['lake']), st('Skyline Quay', ...bayN(2050), ['lake']), st('Bay Head', ...[-2650, (bankAt(2650, 0) + bankAt(2650, 1)) / 2 - 60], ['lake']), st('Haven Shore', ...bayS(2150), ['lake']), st('Garden Landing', ...bayS(1450), ['lake'])];
  const C = Cor, fg = city.ferryGhat, riverSt = [st('Corridor West', ...C[Math.floor(C.length * 0.18)], ['river']), st('Station Ghat', ...C[Math.floor(C.length * 0.42)], ['river']), st('Corridor East', ...C[Math.floor(C.length * 0.68)], ['river']), fg ? st('Ferry Ghat', fg[0] - 30, fg[2] - 30, ['river']) : null, st('Canal Junction', ...CANAL()[Math.min(CANAL().length - 1, 60)], ['river'])];
  const lineDefs = [{ id: 'canal', stops: [A, ...canalSt].filter(Boolean), loop: false }, { id: 'lake', stops: [A, ...lakeSt].filter(Boolean), loop: true }, { id: 'river', stops: [A, ...riverSt].filter(Boolean), loop: false }];
  const lines = []; lineDefs.forEach((L) => { const seq = L.loop ? L.stops.concat([L.stops[0]]) : L.stops; let pts = [], marks = []; for (let i = 0; i < seq.length - 1; i++) { const r = route(seq[i].p, seq[i + 1].p); if (!r) continue; if (pts.length) r.shift(); pts = pts.concat(r); }
    if (pts.length < 4) return; const P = pathLookup(resample(pts, 6, false)), tmp = [0, 0, 0, 0];
    seq.forEach((s) => { let best = 0, bd = 1e9; for (let d = 0; d <= P.len; d += 6) { P.at(d, tmp); const e = Math.hypot(tmp[0] - s.p[0], tmp[1] - s.p[1]); if (e < bd) { bd = e; best = d; } } marks.push(best); });
    if (!L.loop) marks.sort((a, b) => a - b); lines.push({ ...L, P, marks, col: Lc[L.id][0] }); });
  city.waterMetro = { stations, lines };
  const solid = [], timber = [], glass = [], roofs = [], glow = [], posts = [];
  stations.forEach((s) => { let [x, z] = s.p; const y = WL(x, z);
    // find the nearest bank to aim the gangway at, and lay the pontoon along it
    let land = null; for (let r = 10; r < 260 && !land; r += 6) for (let a = 0; a < 32; a++) { const px = x + Math.cos(a / 32 * TAU) * r, pz = z + Math.sin(a / 32 * TAU) * r; if (!isWater(px, pz, -2)) { land = [px, pz]; break; } }
    const dir = land ? Math.atan2(land[0] - x, land[1] - z) : 0, along = dir + Math.PI / 2; s.dir = dir;
    const big = s === A, Lp = big ? 46 : 34, Wp = big ? 12 : 9; if (land) { const sh = Wp / 2 + 5; x += Math.sin(dir) * sh; z += Math.cos(dir) * sh; } s.q = [x, z]; const cs = Math.cos(along), sn = Math.sin(along), box = (lx, ly, lz, w, hh, d, arr) => { const g = new THREE.BoxGeometry(w, hh, d); g.rotateY(along); g.translate(x + sn * lz + cs * lx, y + ly, z + cs * lz - sn * lx); arr.push(g.index ? g.toNonIndexed() : g); };
    box(0, 0.4, 0, Wp, 0.8, Lp, solid);
    for (const sx of [-1, 1]) box(sx * (Wp / 2 - 0.1), 1.35, 0, 0.12, 1.1, Lp, posts);
    box(Wp * 0.1, 2.5, 0, Wp * 0.55, 3.2, Lp * 0.55, glass); box(Wp * 0.1, 4.25, 0, Wp * 0.8, 0.35, Lp * 0.7, roofs);
    for (const lz of [-Lp * 0.3, 0, Lp * 0.3]) box(Wp * 0.1, 4.6, lz, Wp * 0.84, 0.18, 1.2, glow);
    if (land) { const L2 = Math.hypot(land[0] - x, land[1] - z) - Wp / 2 + 4, g = new THREE.BoxGeometry(3.2, 0.4, L2); const hl = h(...land); g.rotateY(dir); const mx = x + Math.sin(dir) * (Wp / 2 + L2 / 2 - 2), mz = z + Math.cos(dir) * (Wp / 2 + L2 / 2 - 2); g.translate(mx, (y + 1 + hl + 0.2) / 2, mz); timber.push(g.toNonIndexed()); }
    // line roundels on a mast
    const mx = x + sn * (Lp / 2 - 2), mz = z + cs * (Lp / 2 - 2); posts.push(limb([mx, y + 0.8, mz], [mx, y + 8, mz], 0.15, 0.12, 6).toNonIndexed());
    s.lines.forEach((ln, k) => { const d = new THREE.CylinderGeometry(0.9, 0.9, 0.2, 18); d.rotateX(Math.PI / 2); d.rotateY(along); d.translate(mx, y + 7.2 - k * 2, mz); glow.push(colorize(d.toNonIndexed(), Lc[ln][0])); });
  });
  /* --- the Assembly Pier: a broad promenade from the civic garden into the lake, with a pavilion at its head */
  if (A) { let a0 = polar(R.inner + 16, 214); const AQ = A.q || A.p; { const d = [a0[0] - AQ[0], a0[1] - AQ[1]], L0 = Math.hypot(...d); for (let t = 20; t < L0; t += 2) { const px = AQ[0] + d[0] / L0 * t, pz = AQ[1] + d[1] / L0 * t; if (!isWater(px, pz, 1) || onRoad(px, pz, 9) || bentRoad(px, pz, 9)) { a0 = [px, pz]; break; } } } const dir = Math.atan2(AQ[0] - a0[0], AQ[1] - a0[1]), Lp = Math.hypot(AQ[0] - a0[0], AQ[1] - a0[1]) - 8, cx = (a0[0] + AQ[0]) / 2 - Math.sin(dir) * 4, cz = (a0[1] + AQ[1]) / 2 - Math.cos(dir) * 4, y0 = h(...a0) + 0.35;
    const g = new THREE.BoxGeometry(12, 0.7, Lp); g.rotateY(dir); g.translate(cx, y0, cz); timber.push(g.toNonIndexed());
    for (let t = 0; t <= Lp; t += 9) for (const sd of [-1, 1]) { const px = a0[0] + Math.sin(dir) * t + Math.cos(dir) * sd * 6, pz = a0[1] + Math.cos(dir) * t - Math.sin(dir) * sd * 6; posts.push(limb([px, y0, pz], [px, y0 + 4.2, pz], 0.1, 0.08, 5).toNonIndexed()); const b = new THREE.SphereGeometry(0.4, 10, 8); b.translate(px, y0 + 4.4, pz); glow.push(colorize(b.toNonIndexed(), [1, 0.85, 0.6])); const pl = WL(px, pz); posts.push(boxg(0.5, y0 - pl + 1, 0.5, px, (y0 + pl) / 2 - 1, pz).toNonIndexed()); }
    const [ex, ez] = A.q || A.p, ey = WL(ex, ez); const pav = new THREE.CylinderGeometry(13, 13, 0.6, 7); pav.translate(ex, ey + 6.4, ez); roofs.push(pav.toNonIndexed()); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; posts.push(limb([ex + Math.cos(a) * 11, ey + 0.8, ez + Math.sin(a) * 11], [ex + Math.cos(a) * 11, ey + 6.2, ez + Math.sin(a) * 11], 0.35, 0.3, 6).toNonIndexed()); }
    const fin = new THREE.ConeGeometry(4, 5, 7); fin.translate(ex, ey + 9.2, ez); roofs.push(fin.toNonIndexed()); }
  /* --- timber jetties along the shores, each with a boat or two tied up */
  const jetty = [], moor = []; { const shore = []; for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; if (!nav[k]) continue; let lx = 0, lz = 0, n = 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!nav[k + dj * NX + di]) { lx += di; lz += dj; n++; } if (n) shore.push([X0 + (i + 0.5) * CS, Z0 + (j + 0.5) * CS, -lx, -lz]); }
    for (let t = shore.length - 1; t > 0; t--) { const u = (rnd() * (t + 1)) | 0; [shore[t], shore[u]] = [shore[u], shore[t]]; }
    const taken = stations.map((s) => s.p), want = lvl === 'low' ? 40 : 90;
    for (const [x0, z0, dx, dz] of shore) { let x = x0, z = z0; if (jetty.length >= want) break; if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 160)) continue; if (Math.hypot(x + 2290, z - 1420) < 220) continue;
      if ((city.buildings || []).some(([bx, bz, br]) => Math.abs(bx - x) < br + 25 && Math.abs(bz - z) < br + 25)) continue; if (onRoad(x, z, 22) || bentRoad(x, z, 22)) continue;
      let L = 22 + rnd() * 24; const dir = Math.atan2(dx, dz); let back = 0; while (back < 30 && isWater(x - Math.sin(dir) * back, z - Math.cos(dir) * back, -1)) back += 2; x -= Math.sin(dir) * back; z -= Math.cos(dir) * back; L += back; const ex = x + Math.sin(dir) * L, ez = z + Math.cos(dir) * L; if (!isWater(ex, ez, 6)) continue;
      taken.push([x, z]); jetty.push({ x, z, dir, L });
      const y = Math.max(h(x, z) - 0.6, WL(x, z) + 0.9), g = new THREE.BoxGeometry(3.4, 0.4, L + 6); g.rotateY(dir); g.translate(x + Math.sin(dir) * (L / 2 - 3), y, z + Math.cos(dir) * (L / 2 - 3)); timber.push(g.toNonIndexed());
      for (let t = 0; t <= L; t += 5) for (const sd of [-1.3, 1.3]) { const px = x + Math.sin(dir) * t + Math.cos(dir) * sd, pz = z + Math.cos(dir) * t - Math.sin(dir) * sd; posts.push(boxg(0.25, 3, 0.25, px, y - 1, pz).toNonIndexed()); }
      if (rnd() < 0.35) { const hx = ex, hz = ez, g2 = new THREE.BoxGeometry(4, 2.6, 4); g2.rotateY(dir); g2.translate(hx, y + 1.5, hz); solid.push(g2.toNonIndexed()); }
      for (let b = 0; b < 1 + (rnd() < 0.5 ? 1 : 0); b++) { const sd = b ? -1 : 1, t = L * (0.45 + 0.35 * rnd()), px = x + Math.sin(dir) * t + Math.cos(dir) * sd * 4.5, pz = z + Math.cos(dir) * t - Math.sin(dir) * sd * 4.5; moor.push({ x: px, z: pz, yaw: dir + (rnd() < 0.5 ? 0 : Math.PI) }); } } }
  const strip = (g, keep) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); return g; };
  const add = (arr, m, sh = true) => { if (!arr.length) return null; const mesh = new THREE.Mesh(mergeGeometries(arr.map((g) => strip(g, m.vertexColors ? ['position', 'normal', 'color'] : ['position', 'normal']))), m); mesh.castShadow = sh && Q.shadows; mesh.receiveShadow = Q.shadows; scene.add(mesh); return mesh; };
  add(solid, new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.6 })); add(timber, new THREE.MeshStandardMaterial({ color: 0x9a6a45, roughness: 0.85 })); add(posts, new THREE.MeshStandardMaterial({ color: 0x5b4a3c, roughness: 0.8 }), false);
  add(glass, new THREE.MeshStandardMaterial({ color: 0x9fc7d6, metalness: 0.4, roughness: 0.08, transparent: true, opacity: 0.55 }), false); add(roofs, new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.4 }));
  const gm = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xffe0a8, emissiveIntensity: 0.1, roughness: 0.4 }); add(glow.map((g) => g.attributes.color ? g : colorize(g, [1, 0.92, 0.75], true)), gm, false); city.nightHooks.push((n) => { gm.emissiveIntensity = 0.1 + 1.8 * n; });
  /* --- water buses: three or so a line, pausing at each station */
  const tmp = [0, 0, 0, 0], perLine = lvl === 'low' ? 2 : 3, mm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 });
  lines.forEach((L) => { const im = new THREE.InstancedMesh(waterMetroBoatGeometry(L.col), mm, perLine); im.frustumCulled = false; im.castShadow = Q.shadows; scene.add(im); const wk = wakeSource(city, perLine);
    const boats = []; for (let k = 0; k < perLine; k++) boats.push({ s: L.loop ? k * L.P.len / perLine : L.P.len * k / perLine, dir: k % 2 ? -1 : 1, v: 0, wait: k * 4 });
    city.movers.push((dt) => { boats.forEach((b, k) => { if (b.wait > 0) b.wait -= dt; else {
        let next = null; for (const m of L.marks) { const d = (m - b.s) * b.dir; if (d > 1 && (next === null || d < next)) next = d; } if (L.loop && next === null) next = (L.marks[0] + L.P.len - b.s);
        const target = next === null ? 8 : Math.min(8, Math.sqrt(2 * 0.35 * next) + 0.4); b.v += clamp(target - b.v, -0.8 * dt, 0.5 * dt); b.s += b.v * dt * b.dir;
        if (next !== null && next < 1.2 && b.v < 1) { b.wait = 14; b.v = 0; b.s += 2 * b.dir; }
        if (L.loop) b.s = (b.s + L.P.len) % L.P.len; else if (b.s > L.P.len - 3) { b.dir = -1; b.wait = 10; } else if (b.s < 3) { b.dir = 1; b.wait = 10; } }
      L.P.at(b.s, tmp); const yaw = Math.atan2(tmp[2], tmp[3]) + (b.dir < 0 ? Math.PI : 0), lane = L.loop ? 0 : b.dir * 5, x = tmp[0] + tmp[3] * lane, z = tmp[1] - tmp[2] * lane; setYaw(im.instanceMatrix.array, k, x, WL(x, z) + 0.05 + Math.sin(city.time * 1.3 + k) * 0.06, z, yaw); wk.put(k, x, z, Math.sin(yaw), Math.cos(yaw), Math.min(1, b.v / 8)); }); im.instanceMatrix.needsUpdate = true; });
    city.trackers['wm_' + L.id] = () => { const b = boats[0]; L.P.at(b.s, tmp); const v = new THREE.Vector3(tmp[0], WL(tmp[0], tmp[1]), tmp[1]); v.userData = { yaw: Math.atan2(tmp[2], tmp[3]) + (b.dir < 0 ? Math.PI : 0) }; return v; }; });
  /* --- boats from the site's own model set: tied up at the jetties, and some out cruising */
  const keys = ['wooden', 'colorful', 'blue', 'aluminum', 'luxury'], LEN = { wooden: 9, colorful: 11, blue: 12, aluminum: 8, luxury: 22 };
  const cruisers = []; { const n = lvl === 'low' ? 6 : lvl === 'medium' ? 12 : 20, open = []; for (let k = 0; k < nav.length; k += 7) if (nav[k] === 2) open.push(k);
    for (let c = 0; c < n && open.length; c++) { const way = []; const k0 = open[(rnd() * open.length) | 0], c0 = [X0 + (k0 % NX + 0.5) * CS, Z0 + (((k0 / NX) | 0) + 0.5) * CS]; way.push(c0); for (let w = 1, tries = 0; w < 4 && tries < 200; tries++) { const k = open[(rnd() * open.length) | 0], p = [X0 + (k % NX + 0.5) * CS, Z0 + (((k / NX) | 0) + 0.5) * CS]; if (Math.hypot(p[0] - c0[0], p[1] - c0[1]) < 700) { way.push(p); w++; } } if (way.length < 4) continue; let pts = []; for (let w = 0; w < 4; w++) { const r = route(way[w], way[(w + 1) % 4]); if (r) { if (pts.length) r.shift(); pts = pts.concat(r); } } if (pts.length > 10) cruisers.push({ P: pathLookup(resample(pts, 6, false)), s: 0, v: 2.5 + rnd() * 3.5, key: keys[(rnd() * 4) | 0] }); } }
  if (lvl === 'low') moor.length = Math.min(moor.length, 40);
  const loader = new GLTFLoader(), byKey = new Map(); keys.forEach((k) => byKey.set(k, { moor: [], cruise: [] })); moor.forEach((m) => byKey.get(keys[(rnd() * 4) | 0]).moor.push(m)); cruisers.forEach((c) => byKey.get(c.key).cruise.push(c));
  byKey.forEach(async (use, key) => { if (!use.moor.length && !use.cruise.length) return; try {
    const src = window.KoshalMarina?.[key] || new URL('../models/marina/' + key + '.glb', import.meta.url).href, { scene: mdl } = await loader.loadAsync(src);
    mdl.updateMatrixWorld(true); const bounds = new THREE.Box3().setFromObject(mdl), size = bounds.getSize(new THREE.Vector3()), base = bounds.getCenter(new THREE.Vector3()); base.y = bounds.min.y;
    const sc = LEN[key] / Math.max(size.x, size.z), turn = size.x > size.z ? Math.PI / 2 : 0, all = use.moor.concat(use.cruise), parts = [];
    mdl.traverse((part) => { if (!part.isMesh) return; const im = new THREE.InstancedMesh(part.geometry, part.material, all.length); im.castShadow = Q.shadows; im.frustumCulled = false; scene.add(im); parts.push({ im, mw: part.matrixWorld.clone() }); });
    const M = new THREE.Matrix4(), R0 = new THREE.Matrix4(), S0 = new THREE.Matrix4().makeScale(sc, sc, sc), B0 = new THREE.Matrix4().makeTranslation(-base.x, -base.y, -base.z), K = new THREE.Matrix4();
    const put = (i, x, z, yaw, bob) => { M.makeRotationY(yaw + turn).setPosition(x, WL(x, z) - 0.35 + bob, z); K.copy(M).multiply(S0).multiply(B0); parts.forEach(({ im, mw }) => { R0.copy(K).multiply(mw); im.setMatrixAt(i, R0); }); };
    use.moor.forEach((m, i) => put(i, m.x, m.z, m.yaw, 0)); parts.forEach(({ im }) => { im.instanceMatrix.needsUpdate = true; });
    if (use.cruise.length) { const o = use.moor.length, wk = wakeSource(city, use.cruise.length); city.movers.push((dt) => { use.cruise.forEach((c, i) => { c.s = (c.s + c.v * dt) % c.P.len; c.P.at(c.s, tmp); put(o + i, tmp[0], tmp[1], Math.atan2(tmp[2], tmp[3]), Math.sin(city.time + i) * 0.08); wk.put(i, tmp[0], tmp[1], tmp[2], tmp[3], Math.min(1, c.v / 7)); }); parts.forEach(({ im }) => { im.instanceMatrix.needsUpdate = true; }); }); }
  } catch (err) { console.warn('Could not load boat model', key, err); } });
  /* --- labels and a station list */
  if (A) city.labels.push({ id: 'assemblypier', name: 'Assembly Pier', or: 'ବିଧାନସଭା ଘାଟ୍', p: [A.p[0], WL(...A.p) + 26, A.p[1]], cam: [A.p[0] + 140, WL(...A.p) + 70, A.p[1] + 150], text: 'A broad lamp-lit pier runs from the civic gardens into the lake, to a seven-sided pavilion where all three water metro lines meet.' });
  const total = stations.length; city.labels.push({ id: 'watermetro', name: 'Hirakhand water metro', or: 'ହୀରାଖଣ୍ଡ ଜଳ ମେଟ୍ରୋ', p: [-900, 60, 700], cam: [-300, 420, 1500], text: `Three lines of electric water buses with ${total} floating stations: the blue Canal line round the west and north-west of the city on the extended city canal, the green Lake line round the lake and the bay, and the orange River line down the blue-green corridor to the ferry ghat and the Mahanadi canal. ${jetty.length} timber jetties line the shores.` });
}

/* ================================================================ colonies round the city
   New residential colonies laid out like the petals of an opening flower in two quadrants (north-west and south-east),
   two staggered rows of six petals in each, joined by a ring road at their base, a spine road up every petal and
   roads between the rows, with trees round every petal and along the roads. About twice as many buildings again
   as the city had. Each colony
   uses one building design throughout and its own street pattern (grid, diagonal, radial, rings, fishbone, wavy
   lanes, crescents or superblocks), with proper roofs, a recreation core and street trees. Two leisure parks add
   an amusement park, a water park, an arena, a multiplex and sports halls. Nothing is placed on roads, rail,
   water or other reserved sites; the forest and fields simply grow round the colonies afterwards. */
function hipped(acc, x, y, z, w, d, hh, ry, col) {
  const c = Math.cos(ry), s = Math.sin(ry), P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c], hw = w / 2, hd = d / 2, r = Math.max(0, hw - hd), uv = [[0, 0], [1, 0], [1, 1], [0, 1]], dk = col.map((v) => v * 0.85);
  acc.quad(P(-hw, 0, hd), P(hw, 0, hd), P(r, hh, 0), P(-r, hh, 0), uv, col);
  acc.quad(P(hw, 0, -hd), P(-hw, 0, -hd), P(-r, hh, 0), P(r, hh, 0), uv, col);
  acc.quad(P(hw, 0, hd), P(hw, 0, -hd), P(r, hh, 0), P(r, hh, 0), uv, dk);
  acc.quad(P(-hw, 0, -hd), P(-hw, 0, hd), P(-r, hh, 0), P(-r, hh, 0), uv, dk);
}
/* ================================================================ Saptapari Outer Ring: a 14-lane urban expressway round
   the whole capital. Cross-section from the centre out, the same on both sides: a paved median with a concrete crash
   barrier and the lamp posts, seven 3.5 m lanes and a hard shoulder, a planted separator with one row of trees, a
   two-lane service road that serves the frontage, then a footpath, a cycle track and a grass buffer with a second row
   of trees. Through traffic rises on flyovers over the expressways, railways and canals; at each expressway, slip
   roads drop from the flyover to the service road, which meets the expressway at a signalled junction. */
function buildOuterRing(city, Q) {
  if (city.raceTrack) return;
  const { scene, ground, mats: M } = city, h = ground.h, rnd = rng(1414), lowQ = Q.level === 'low' || Q.low;
  const BASE = 3480, MED = 4, CW = [MED, 30.5], SEP = [30.5, 37], SVC = [37, 44.4], VER = [44.4, 60], HALF = 64, N = 1440;
  // 1. the line: push outward wherever a large site, the airport or the lake sits on the band
  const big = city.reserved.filter(([, , r]) => r >= 100);
  const clearAt = (th, r) => { for (let o = -HALF; o <= HALF; o += 16) { const [x, z] = polar(r + o, th); if (airD(x, z) < 25 || inLake(x, z, 20)) return false; for (const [cx, cz, cr] of big) if (Math.hypot(x - cx, z - cz) < cr + 10) return false; } return true; };
  let rr = []; for (let i = 0; i < N; i++) { const th = i * 360 / N; let r = BASE; while (r < 4300 && !clearAt(th, r)) r += 20; rr.push(r); }
  const circ = (arr, w, f) => arr.map((_, i) => { const o = []; for (let k = -w; k <= w; k++) o.push(arr[(i + k + N) % N]); return f(o); });
  rr = circ(rr, 28, (o) => Math.max(...o)); for (let k = 0; k < 3; k++) rr = circ(rr, 24, (o) => o.reduce((a, b) => a + b, 0) / o.length);
  const rAt = (th) => { const f = ((th % 360) + 360) % 360 * N / 360, i = Math.floor(f) % N, t = f - Math.floor(f); return rr[i] + (rr[(i + 1) % N] - rr[i]) * t; };
  const pts = rr.map((r, i) => polar(r, i * 360 / N)), F = frames(pts, true);
  city.ringBand = (x, z, rad) => { const r = Math.hypot(x, z); if (r < 3300 || r > 4500) return false; return Math.abs(r - rAt(bearingOf(x, z))) < HALF + rad; };
  city.ring = { rAt, pts, inner: (th) => rAt(th) - HALF };
  // 2. the deck: level with the ground, rising nine metres over every crossing
  const cross = (x, z) => HIGHWAYS.some((hw) => distToPolyline(x, z, hw.pts) < HWY_W / 2 + 46) || distToPolyline(x, z, BULLET()) < 46 || distToPolyline(x, z, AIRRAIL()) < 40 || canalDist(x, z) < 60 || branchDist(x, z) < 50 || inWater(x, z, 30);
  const g0 = pts.map(([x, z]) => h(x, z)), need = pts.map(([x, z], i) => cross(x, z) ? g0[i] + 9 : g0[i]);
  let deck = circ(need, 14, (o) => Math.max(...o)); for (let k = 0; k < 3; k++) deck = circ(deck, 10, (o) => o.reduce((a, b) => a + b, 0) / o.length);
  deck = deck.map((d, i) => Math.max(d, g0[i], need[i]));
  const deckAt = (x, z) => { const f = bearingOf(x, z) * N / 360, i = Math.floor(f) % N, t = f - Math.floor(f); return deck[i] + (deck[(i + 1) % N] - deck[i]) * t; };
  const hd = (x, z) => Math.max(deckAt(x, z), h(x, z)) + 0.35, hg = (x, z) => h(x, z) + 0.2, lift = (i) => deck[i] - g0[i];
  // crossings of the expressways, for the slip roads
  const crossings = []; HIGHWAYS.forEach((hw) => { let best = -1, bd = 40; for (let i = 0; i < N; i++) { const d = distToPolyline(pts[i][0], pts[i][1], hw.pts); if (d < bd) { bd = d; best = i; } } if (best >= 0) crossings.push(best); });
  const nearCross = (i, m) => crossings.some((c) => { const d = Math.abs(F.S[i] - F.S[c]); return Math.min(d, F.len - d) < m; });
  // 3. carriageways, median and barriers
  const lanes7 = [[2.2, 'edge'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'lane'], [3.5, 'laneL'], [0.6, 'edge']];
  const { tex: rt, LEN } = roadTexture(lanes7, 1414);
  const roadM = new THREE.MeshStandardMaterial({ map: rt, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  for (const sd of [-1, 1]) addMesh(city, ribbon(pts, true, sd > 0 ? CW[0] : -CW[1], sd > 0 ? CW[1] : -CW[0], hd, 0, LEN, { across: 3 }), roadM, false, true);
  const medTex = canvasTex(64, 256, (g) => { g.fillStyle = '#8d8a84'; g.fillRect(0, 0, 64, 256); speckle(g, 64, 256, 1600, ['#85827c', '#96938c', '#7d7a74'], 2, rnd); g.fillStyle = '#f2f0e8'; g.fillRect(2, 0, 3, 256); g.fillRect(59, 0, 3, 256); g.strokeStyle = 'rgba(242,240,232,.9)'; g.lineWidth = 3; for (let y = -64; y < 256; y += 32) { g.beginPath(); g.moveTo(6, y); g.lineTo(26, y + 20); g.moveTo(58, y); g.lineTo(38, y + 20); g.stroke(); } });
  addMesh(city, ribbon(pts, true, -CW[0], CW[0], hd, 0.02, 24, { across: 1 }), new THREE.MeshStandardMaterial({ map: medTex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), false, true);
  const side = new Acc();
  for (const o of [-0.35, 0.35]) wallStrip(pts, true, o, 0, 1.1, hd, 4, side, hex('#cfcbc2'), o > 0);
  { const top = []; for (const o of [-0.35, 0.35]) top.push(o); }
  for (const o of [-CW[1], CW[1]]) { wallStrip(pts, true, o, -2.2, 0, hd, 4, side, hex('#a9a49a'), o < 0); wallStrip(pts, true, o, 0, 1.0, hd, 4, side, hex('#d8d3c6'), o < 0); }
  // piers under the raised stretches
  { const pier = []; let lastS = -1e9;
    for (let i = 0; i < N; i++) { if (lift(i) < 3 || F.S[i] - lastS < 34) continue; lastS = F.S[i]; const [x, z] = pts[i], nrm = F.N[i], top = deck[i];
      for (const o of [-17, 0, 17]) { const px = x + nrm[0] * o, pz = z + nrm[1] * o, gy = h(px, pz); if (inWater(px, pz, 0) && o !== 0) continue; const b = new THREE.BoxGeometry(o ? 2.4 : 3.2, top - gy + 0.2, o ? 2.4 : 3.2); b.translate(px, (top + gy) / 2 - 0.2, pz); pier.push(colorize(b.toNonIndexed(), [0.78, 0.76, 0.72])); }
      const cap = new THREE.BoxGeometry(3.6, 1.4, 60); cap.rotateY(Math.atan2(nrm[0], nrm[1])); cap.translate(x, top - 1.2, z); pier.push(colorize(cap.toNonIndexed(), [0.74, 0.72, 0.68])); }
    if (pier.length) addMesh(city, mergeGeometries(pier), M.vehicle, !lowQ, true); }
  // 4. service roads, separators and verges, broken where an expressway, railway or canal crosses at grade
  const blockedG = (x, z) => HIGHWAYS.some((hw) => distToPolyline(x, z, hw.pts) < HWY_W / 2 + 3) || distToPolyline(x, z, BULLET()) < 14 || distToPolyline(x, z, AIRRAIL()) < 10 || canalDist(x, z) < 26 || branchDist(x, z) < 20 || inWater(x, z, 2) || airD(x, z) < 5;
  const runs = (ok) => { const out = []; let cur = []; for (let i = 0; i <= N; i++) { const k = i % N; if (i < N && ok(k)) cur.push(pts[k]); else { if (cur.length > 2) out.push(cur); cur = []; } } return out; };
  const okBand = (a, b) => (sd) => (i) => { const p = pts[i], n = F.N[i]; for (const o of [a, (a + b) / 2, b]) { const q = o * sd; if (blockedG(p[0] + n[0] * q, p[1] + n[1] * q)) return false; } return true; };
  const svcSpec = [[0.5, 'edge'], [3.2, 'lane'], [3.2, 'laneL'], [0.5, 'edge']], { tex: st, LEN: SL } = roadTexture(svcSpec, 1415);
  const svcM = new THREE.MeshStandardMaterial({ map: st, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const sepTex = canvasTex(128, 256, (g) => { g.fillStyle = '#6b9446'; g.fillRect(0, 0, 128, 256); speckle(g, 128, 256, 5000, ['#76a050', '#5f883d', '#81aa58'], 2, rnd); g.fillStyle = '#c9c3b5'; g.fillRect(0, 0, 6, 256); g.fillRect(122, 0, 6, 256); });
  const sepM = new THREE.MeshStandardMaterial({ map: sepTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // verge: kerb, paved footpath, a red cycle track with its white edge lines, then grass
  const verTex = canvasTex(512, 256, (g) => { const px = 512 / (VER[1] - VER[0]); g.fillStyle = '#6f9a45'; g.fillRect(0, 0, 512, 256); speckle(g, 512, 256, 6000, ['#7ca851', '#64903e', '#86b05a'], 2, rnd);
    g.fillStyle = '#c9c3b5'; g.fillRect(0, 0, 0.4 * px, 256); g.fillStyle = '#d8cdb8'; g.fillRect(0.4 * px, 0, 3 * px, 256); g.fillStyle = 'rgba(0,0,0,.14)'; for (let y = 0; y < 256; y += 16) g.fillRect(0.4 * px, y, 3 * px, 1); for (let x = 0.4 * px; x < 3.4 * px; x += 16) g.fillRect(x, 0, 1, 256);
    g.fillStyle = '#a3473a'; g.fillRect(3.6 * px, 0, 2.6 * px, 256); g.fillStyle = '#f2f0e8'; g.fillRect(3.6 * px, 0, 3, 256); g.fillRect(6.2 * px - 3, 0, 3, 256); for (let y = 0; y < 256; y += 48) g.fillRect(4.9 * px - 1, y, 2, 24); });
  const verA = new THREE.MeshStandardMaterial({ map: verTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), verB = verA.clone(); verB.map = verTex.clone(); verB.map.wrapS = THREE.RepeatWrapping; verB.map.repeat.set(-1, 1); verB.map.needsUpdate = true;
  for (const sd of [-1, 1]) {
    const band = (ab, mat, vl, okFn) => runs(okFn(sd)).forEach((r) => addMesh(city, ribbon(r, false, sd > 0 ? ab[0] : -ab[1], sd > 0 ? ab[1] : -ab[0], hg, 0, vl, { across: 2 }), mat, false, true));
    band(SEP, sepM, 20, okBand(SEP[0], SEP[1])); band(SVC, svcM, SL, okBand(SVC[0], SVC[1])); band(VER, sd > 0 ? verA : verB, 16, okBand(VER[0], VER[1])); }
  // 5. slip roads: at each expressway, two down and two up on each side of the ring, between the flyover and the
  // service road, with their own barriers
  { const rampSpec = [[0.6, 'edge'], [3.5, 'lane'], [3.5, 'laneL'], [0.6, 'edge']], { tex: rp, LEN: RL } = roadTexture(rampSpec, 1416), rampM = new THREE.MeshStandardMaterial({ map: rp, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), rb = new Acc();
    const idxAt = (c, ds) => { let i = c, s = 0; const dir = Math.sign(ds); while (s < Math.abs(ds)) { const j = (i + dir + N) % N; s += Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]); i = j; } return i; };
    crossings.forEach((c) => { for (const sd of [-1, 1]) for (const dir of [-1, 1]) {
      const i0 = idxAt(c, dir * 470), i1 = idxAt(c, dir * 150), path = [], H = []; let i = i0; const steps = []; while (i !== i1) { steps.push(i); i = (i - dir + N) % N; } steps.push(i1);
      steps.forEach((k, m) => { const t = m / (steps.length - 1), e = t * t * (3 - 2 * t), o = sd * lerp(CW[1] - 3.8, (SVC[0] + SVC[1]) / 2, e), p = pts[k], n = F.N[k], x = p[0] + n[0] * o, z = p[1] + n[1] * o; path.push([x, z]); H.push(lerp(hd(x, z), hg(x, z) + 0.05, smooth(0.15, 0.95, t))); });
      if (path.length < 3) continue; const pl = resample(path, 4, false), hAt = (x, z) => { let b = 0, bd = 1e9; for (let q = 0; q < path.length; q++) { const d = (path[q][0] - x) ** 2 + (path[q][1] - z) ** 2; if (d < bd) { bd = d; b = q; } } return H[b]; };
      addMesh(city, ribbon(pl, false, -4.1, 4.1, hAt, 0.03, RL, { across: 1 }), rampM, false, true);
      for (const o of [-4.1, 4.1]) { wallStrip(pl, false, o, 0, 0.9, hAt, 4, rb, hex('#d8d3c6'), o < 0); wallStrip(pl, false, o, -3, 0, hAt, 4, rb, hex('#a9a49a'), o < 0); } } });
    if (rb.count) addMesh(city, rb.geometry(), M.house, false, true); city.ringRamps = crossings.length * 4; }
  addMesh(city, side.geometry(), M.house, false, true);
  // 6. trees: one row in each separator (flame of the forest and gulmohar) and one along each verge (sal and neem),
  // none on any paved surface, none beside the slip roads
  { const T = []; const ok = (x, z) => !blockedG(x, z) && !onRoad(x, z, 3) && !city.blocked(x, z, 2, { trees: true, noRoad: true, skipRing: true });
    for (let i = 0; i < N; i++) { const p = pts[i], nrm = F.N[i], s = F.S[i], s1 = F.S[i + 1] || F.len;
      for (const sd of [-1, 1]) {
        if (Math.floor(s / 16) !== Math.floor(s1 / 16) && !nearCross(i, 520) && lift(i) < 2) { const o = sd * (SEP[0] + SEP[1]) / 2, x = p[0] + nrm[0] * o, z = p[1] + nrm[1] * o; if (ok(x, z)) T.push([x, z, (Math.floor(s / 16) % 2) ? 0 : 3]); }
        if (Math.floor(s / 12) !== Math.floor(s1 / 12)) { const o = sd * 55, x = p[0] + nrm[0] * o, z = p[1] + nrm[1] * o; if (ok(x, z)) T.push([x, z, (Math.floor(s / 12) % 3) ? 1 : 4]); } } }
    const SH = [[4.2, 3.4, 4.2, 2.6], [2.8, 6.4, 2.8, 5.4], [5.2, 4.4, 5.2, 2.6], [5.6, 3.0, 5.6, 3.0], [5.2, 4.6, 5.2, 2.8]];
    const COL = [[0.95, 0.42, 0.08], [0.17, 0.37, 0.16], [0.27, 0.46, 0.2], [0.86, 0.16, 0.1], [0.3, 0.5, 0.22]];
    const cg = canopyGeometry('round'), im = new THREE.InstancedMesh(cg, M.tree, T.length), tg = new THREE.CylinderGeometry(0.22, 0.34, 1, 6); tg.translate(0, 0.5, 0); const tr = new THREE.InstancedMesh(tg, M.trunk, T.length);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    T.forEach(([x, z, k], i) => { const [a, b, c, t] = SH[k], j = 0.9 + rnd() * 0.2, y = h(x, z); qq.setFromAxisAngle(_up, rnd() * TAU);
      m4.compose(v.set(x, y + t * j + b * j * 0.9, z), qq, sc.set(a * j, b * j, c * j)); im.setMatrixAt(i, m4); const C = COL[k], f = 0.88 + rnd() * 0.24; im.setColorAt(i, col.setRGB(C[0] * f, C[1] * f, C[2] * f));
      m4.compose(v.set(x, y, z), qq, sc.set(j, t * j + b * 0.4, j)); tr.setMatrixAt(i, m4); });
    im.castShadow = Q.shadows; tr.castShadow = Q.shadows && !lowQ; scene.add(im, tr); city.ringTrees = T.length; city.treeCount = (city.treeCount || 0) + T.length; }
  // 7. lamps on the median barrier: tall twin-arm poles
  { const L = []; for (let i = 0; i < N; i++) { if (Math.floor(F.S[i] / 45) === Math.floor((F.S[i + 1] || F.len) / 45)) continue; const [x, z] = pts[i]; L.push([x, hd(x, z) + 1.1, z, Math.atan2(F.N[i][0], F.N[i][1])]); }
    const pole = new THREE.CylinderGeometry(0.16, 0.24, 13, 6); pole.translate(0, 6.5, 0); const arm = new THREE.BoxGeometry(0.18, 0.18, 10); arm.translate(0, 12.6, 0);
    const pm = new THREE.InstancedMesh(mergeGeometries([pole.toNonIndexed(), arm.toNonIndexed()]), M.metal || M.concrete, L.length);
    const headM = new THREE.MeshStandardMaterial({ color: 0xfff3d2, emissive: 0xffc46a, emissiveIntensity: 0.2 }); const hm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.3, 1.4), headM, L.length * 2);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    L.forEach(([x, y, z, yaw], i) => { qq.setFromAxisAngle(_up, yaw); pm.setMatrixAt(i, m4.compose(v.set(x, y, z), qq, one)); for (const s of [-1, 1]) hm.setMatrixAt(i * 2 + (s > 0), m4.compose(v.set(x + Math.sin(yaw) * 5 * s, y + 12.4, z + Math.cos(yaw) * 5 * s), qq, one)); });
    scene.add(pm, hm); city.nightHooks.push((n) => { headM.emissiveIntensity = 0.2 + n * 2.6; }); }
  // 8. traffic: all fourteen lanes of the ring and both lanes of each service road
  { const gap = lowQ ? 300 : Q.level === 'ultra' ? 110 : 170, lanes = [];
    for (const sd of [-1, 1]) { for (let k = 0; k < 7; k++) lanes.push({ o: sd * (CW[0] + 2.2 + 3.5 * k + 1.75), dir: sd, v: 19 + k * 2.2 + rnd() * 2, hf: hd }); for (let k = 0; k < 2; k++) lanes.push({ o: sd * (SVC[0] + 0.5 + 3.2 * k + 1.6), dir: sd, v: 9 + k * 2, hf: hg, svc: true }); }
    const tmp = [0, 0, 0, 0], path = pathLookup(resample(pts.concat([pts[0]]), 10, false));
    const cars = []; lanes.forEach((ln) => { const gg = ln.svc ? gap * 2.5 : gap; for (let s = rnd() * gg; s < path.len; s += gg * (0.7 + rnd() * 0.6)) { path.at(s, tmp); const x = tmp[0] + tmp[3] * ln.o, z = tmp[1] - tmp[2] * ln.o; if (ln.svc && blockedG(x, z)) continue; cars.push({ ln, s }); } });
    const body = colorize(new THREE.BoxGeometry(1.8, 1.0, 4.4).translate(0, 0.85, 0).toNonIndexed(), [1, 1, 1]), cab = colorize(new THREE.BoxGeometry(1.6, 0.6, 2.2).translate(0, 1.65, -0.2).toNonIndexed(), [0.35, 0.4, 0.46]);
    const cm = new THREE.InstancedMesh(mergeGeometries([body, cab]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), cars.length); cm.frustumCulled = false;
    const pal = [[0.9, 0.9, 0.92], [0.12, 0.13, 0.15], [0.66, 0.1, 0.1], [0.22, 0.34, 0.6], [0.6, 0.62, 0.64], [0.95, 0.75, 0.15], [0.86, 0.86, 0.8]], col = new THREE.Color();
    cars.forEach((c, i) => { const P = pal[(rnd() * pal.length) | 0]; cm.setColorAt(i, col.setRGB(P[0], P[1], P[2])); });
    scene.add(cm); city.ringCars = cars.length;
    city.movers.push((dt) => { const a = cm.instanceMatrix.array; cars.forEach((c, i) => { const ln = c.ln; let s = (c.s + ln.v * dt * ln.dir + path.len) % path.len; if (ln.svc) { path.at(s, tmp); if (blockedG(tmp[0] + tmp[3] * ln.o, tmp[1] - tmp[2] * ln.o)) s = (s + ln.dir * 60 + path.len) % path.len; } c.s = s; path.at(c.s, tmp); const x = tmp[0] + tmp[3] * ln.o, z = tmp[1] - tmp[2] * ln.o; setYaw(a, i, x, ln.hf(x, z), z, Math.atan2(tmp[2], tmp[3]) + (ln.dir < 0 ? Math.PI : 0)); }); cm.instanceMatrix.needsUpdate = true; }); }
  const lp = polar(rAt(135), 135);
  city.labels.push({ id: 'ringroad', name: 'Saptapari Outer Ring', p: [lp[0], h(lp[0], lp[1]) + 60, lp[1]], cam: [polar(rAt(135) - 600, 128)[0], h(lp[0], lp[1]) + 420, polar(rAt(135) - 600, 128)[1]], text: 'A 14-lane urban expressway round the whole capital: seven lanes each way either side of a concrete median, on flyovers over the expressways, railways and canals, with slip roads down to a two-lane service road on each side. Footpaths and cycle tracks run along both edges, with a row of trees in each planted strip.' });
}

/* ================================================================ the planned city inside the Saptapari Outer Ring.
   Every patch of open ground between the existing districts and the ring road is laid out as working city: radial
   arterials every 7.5 degrees joined to the ring road's service road, ring collectors every 400 m, a local street
   through the middle of each superblock, footpaths on every road. Each superblock keeps a park and some everyday
   service (school, market, clinic, hospital or sports ground); blocks near the ring road are offices and shops, the
   rest homes in courtyard apartments, point towers or terraced houses; a water treatment plant and an electricity
   substation sit in each quarter and a logistics park by the airport. Built from a map of what is already there, so
   it never sits on an existing building, road, canal or garden. */
function buildInfill(city, Q) {
  if (city.raceTrack || !city.ring) return;
  const { scene, ground, mats: M } = city, h = ground.h, rnd = rng(2027), lowQ = Q.level === 'low' || Q.low;
  const CELL = 20, EXT = 4300, NC = Math.ceil(EXT * 2 / CELL), occ = new Uint8Array(NC * NC), used = new Uint8Array(NC * NC);
  const cid = (x, z) => { const c = Math.floor((x + EXT) / CELL), r = Math.floor((z + EXT) / CELL); return (c < 0 || r < 0 || c >= NC || r >= NC) ? -1 : r * NC + c; };
  // 1. what is already there: every vertex of every built mesh (not the terrain, trees or sky), every instance, big flat faces
  scene.updateMatrixWorld(true);
  const skip = new Set([M.terrain, M.tree, M.trunk]); const v = new THREE.Vector3(), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), c3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4();
  const markP = (x, z) => { const i = cid(x, z); if (i >= 0) occ[i] = 1; };
  const markDisc = (x, z, r) => { if (r < CELL * 0.7) { markP(x, z); return; } for (let dx = -r; dx <= r; dx += CELL * 0.7) for (let dz = -r; dz <= r; dz += CELL * 0.7) if (dx * dx + dz * dz <= r * r) markP(x + dx, z + dz); };
  const procOcc = (o) => {
    if (!(o.isMesh || o.isLine) || o.isPoints || !o.visible) return; const mat = Array.isArray(o.material) ? o.material[0] : o.material; if (skip.has(mat) || o.frustumCulled === false && o.isInstancedMesh && o.count > 20000) return;
    const g = o.geometry, pos = g && g.attributes.position; if (!pos) return;
    if (o.isInstancedMesh) { if (!g.boundingSphere) g.computeBoundingSphere(); const r0 = g.boundingSphere.radius; if (r0 > 400) return;
      for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); m5.multiplyMatrices(o.matrixWorld, m4); v.setFromMatrixPosition(m5); const sc = new THREE.Vector3().setFromMatrixScale(m5); if (Math.abs(v.x) < EXT && Math.abs(v.z) < EXT) markDisc(v.x, v.z, Math.min(60, r0 * Math.max(sc.x, sc.z) * 0.8)); } return; }
    if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius > 20000 || (g.boundingSphere.radius > 6000 && pos.count < 20000) || mat.isShaderMaterial) return;
    const mw = o.matrixWorld, n = pos.count;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mw); if (Math.abs(v.x) < EXT && Math.abs(v.z) < EXT) markP(v.x, v.z); }
    const idx = g.index, tri = idx ? idx.count / 3 : n / 3; if (tri > 400000) return;
    for (let t = 0; t < tri; t++) { const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a3.fromBufferAttribute(pos, ia); b3.fromBufferAttribute(pos, ib); c3.fromBufferAttribute(pos, ic);
      const span = Math.max(Math.abs(a3.x - b3.x), Math.abs(a3.z - b3.z), Math.abs(a3.x - c3.x), Math.abs(a3.z - c3.z)) * Math.max(1, o.scale.x); if (span < CELL * 2) continue;
      a3.applyMatrix4(mw); b3.applyMatrix4(mw); c3.applyMatrix4(mw); if (Math.max(a3.y, b3.y, c3.y) > 300) continue;
      const S = Math.max(Math.hypot(a3.x - b3.x, a3.z - b3.z), Math.hypot(a3.x - c3.x, a3.z - c3.z)); if (S > 4000) continue; const st = Math.max(2, Math.ceil(S / (CELL * 0.6)));
      for (let p = 0; p <= st; p++) for (let q = 0; q <= st - p; q++) { const u = p / st, w = q / st; markP(a3.x + (b3.x - a3.x) * u + (c3.x - a3.x) * w, a3.z + (b3.z - a3.z) * u + (c3.z - a3.z) * w); } } };
  scene.traverse(procOcc);
  const cheapBlocked = (x, z) => airD(x, z) < 20 || inLake(x, z, 25) || inWater(x, z, 10) || city.ringBand(x, z, 6) || (city.inCircuit && city.inCircuit(x, z, 30)) || (city.inPavilion && city.inPavilion(x, z, 30)) || city.reserved.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr + 8);
  const R0 = R.outer + 250, innerEdge = (th) => city.ring.rAt(th) - 64 - 10;
  const inAnnulus = (x, z) => { const r = Math.hypot(x, z); return r > R0 && r < innerEdge(bearingOf(x, z)); };
  const free0 = new Uint8Array(NC * NC);
  for (let r = 0; r < NC; r++) for (let c = 0; c < NC; c++) { const x = -EXT + (c + 0.5) * CELL, z = -EXT + (r + 0.5) * CELL, i = r * NC + c; if (occ[i] || !inAnnulus(x, z)) continue; if (!cheapBlocked(x, z)) free0[i] = 1; }
  // land for buildings keeps a 40 m berth from anything existing; roads may come closer
  const freeB = new Uint8Array(NC * NC); for (let r = 2; r < NC - 2; r++) for (let c = 2; c < NC - 2; c++) { const i0 = r * NC + c; if (!free0[i0]) continue; let ok = 1; for (let dr = -2; dr <= 2 && ok; dr++) for (let dc = -2; dc <= 2; dc++) if (occ[(r + dr) * NC + c + dc]) { ok = 0; break; } freeB[i0] = ok; }
  if (window.__occDbg) { const cv = document.createElement('canvas'); cv.width = cv.height = NC; const g = cv.getContext('2d'), im = g.createImageData(NC, NC); for (let i = 0; i < NC * NC; i++) { im.data[i * 4] = occ[i] * 255; im.data[i * 4 + 1] = free0[i] * 255; im.data[i * 4 + 2] = freeB[i] * 255; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); console.log('OCCPNG ' + cv.toDataURL()); }
  const usedB = new Uint8Array(NC * NC);
  const isFree = (x, z, grid = freeB) => { const i = cid(x, z); return i >= 0 && grid[i] === 1; };
  const use = (x, z) => { const i = cid(x, z); if (i >= 0) used[i] = 1; }, useB = (x, z) => { const i = cid(x, z); if (i >= 0) { used[i] = 1; usedB[i] = 1; } };
  // 2. the street network
  const tan = (t) => [Math.cos(t * D2R), Math.sin(t * D2R)], rad = (t) => [Math.sin(t * D2R), -Math.cos(t * D2R)];
  const DTH = 7.5, TH0 = 3.75, RINGS = [1700, 2100, 2500, 2900, 3250];
  const walkTex = canvasTex(64, 64, (g) => { g.fillStyle = '#cfc6b3'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 64; i += 16) { g.fillRect(i, 0, 1, 64); g.fillRect(0, i, 64, 1); } g.fillStyle = '#b9b2a4'; g.fillRect(0, 0, 4, 64); });
  const walkM = new THREE.MeshStandardMaterial({ map: walkTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mkRoad = (spec, seed, f) => { const { tex, LEN } = roadTexture(spec, seed); return { W: specWidth(spec), LEN, m: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f }) }; };
  const ART = mkRoad(ROAD_SPECS.blvd, 2101, -6), COL = mkRoad(ROAD_SPECS.local, 2102, -5), LOC = mkRoad([[0.4, 'edge'], [3.2, 'lane'], [3.2, 'laneL'], [0.4, 'edge']], 2103, -4);
  const hr = (x, z) => h(x, z) + 0.25, roadRuns = { art: [], col: [], loc: [] };
  const lay = (line, kind, ext) => { const RD = kind === 'art' ? ART : kind === 'col' ? COL : LOC, hw = RD.W / 2 + 2.5, pts = resample(line, 6, false), F2 = frames(pts, false), out = []; let cur = [];
    pts.forEach((p, i) => { const n = F2.N[i], ok = [0, hw, -hw].every((o) => isFree(p[0] + n[0] * o, p[1] + n[1] * o, free0)); if (ok) cur.push(p); else { if (cur.length) out.push(cur); cur = []; } }); if (cur.length) out.push(cur);
    out.forEach((r) => { if (ext && r.length) { const last = r[r.length - 1], th = bearingOf(last[0], last[1]); if (Math.hypot(last[0], last[1]) > innerEdge(th) - 140) { const e = polar(city.ring.rAt(th) - 40.7, th); r.push(e); } }
      if (r.length < 2 || frames(r, false).len < 50) return; const rr = resample(r, 6, false); roadRuns[kind].push(rr);
      addMesh(city, ribbon(rr, false, -RD.W / 2, RD.W / 2, hr, 0, RD.LEN, { across: 2 }), RD.m, false, true);
      for (const sd of [-1, 1]) addMesh(city, ribbon(rr, false, sd > 0 ? RD.W / 2 : -RD.W / 2 - 2.5, sd > 0 ? RD.W / 2 + 2.5 : -RD.W / 2, (x, z) => h(x, z) + 0.32, 0, 8, { across: 1 }), walkM, false, true);
      const F3 = frames(rr, false); rr.forEach((p, i) => { const n = F3.N[i]; for (let o = -hw; o <= hw; o += CELL * 0.6) use(p[0] + n[0] * o, p[1] + n[1] * o); }); }); };
  // radial arterials, reaching the ring road
  for (let th = TH0; th < 360; th += DTH) { const line = []; for (let r = R0; r <= 3500; r += 6) line.push(polar(Math.min(r, innerEdge(th) + 10), th)); lay(line, 'art', true); }
  // ring collectors
  RINGS.forEach((rc) => { const line = []; for (let th = 0; th <= 360; th += 6 / rc / D2R) line.push(polar(Math.min(rc, innerEdge(th) - 30), th)); lay(line, 'col', false); });
  // local streets: one radial through the middle of each superblock and one ring street half-way between collectors
  for (let th = TH0 + DTH / 2; th < 360; th += DTH) { const line = []; for (let r = R0; r <= 3500; r += 6) line.push(polar(Math.min(r, innerEdge(th) - 4), th)); lay(line, 'loc', true); }
  [1900, 2300, 2700, 3075].forEach((rc) => { const line = []; for (let th = 0; th <= 360; th += 6 / rc / D2R) line.push(polar(Math.min(rc, innerEdge(th) - 30), th)); lay(line, 'loc', false); });
  // 3. blocks and what goes on them
  const res = new Acc(), off = new Acc(), civ = new Acc(), roof = new Acc(), plain = new Acc(), pads = new Acc(), glass = new Acc(), water = [], trees = [], cars = [];
  const resT = ['#f6f1e7', '#f1e4cb', '#ead6b8', '#e9c7a8', '#dcb894', '#f3e9d6', '#e6dacb', '#d2dfd6', '#ead2c8', '#f0dcc0'].map(hex), offT = ['#ffffff', '#e8f3ff', '#ebfff6', '#fff4e4', '#f0f0ff'].map(hex);
  const roofT = [[0.78, 0.77, 0.74], [0.7, 0.69, 0.66], [0.85, 0.83, 0.8]], GRASS = hex('#6f9a45'), PAVE = hex('#bdb6a8'), ASPH = hex('#4a4c50'), GRAV = hex('#9a958c');
  const counts = { res: 0, off: 0, shop: 0, school: 0, hospital: 0, clinic: 0, market: 0, park: 0, sports: 0, water: 0, power: 0, logistics: 0 }; const labelsAt = {};
  const blocks = [];
  for (let j = 0; j < RINGS.length; j++) for (let th = TH0; th < 360 - 1e-6; th += DTH) for (const half of [0, 1]) for (const ring2 of [0, 1]) {
    const t0 = th + half * DTH / 2, t1 = t0 + DTH / 2, ra0 = j === 0 ? R0 : RINGS[j - 1], rb0 = RINGS[j], rm0 = (ra0 + rb0) / 2; const ra = ring2 ? rm0 : ra0, rb = ring2 ? (j === RINGS.length - 1 ? innerEdge((t0 + t1) / 2) : rb0) : rm0;
    if (rb - ra < 60) continue; blocks.push({ j, k: Math.round((th - TH0) / DTH), half, ring2, t0, t1, ra, rb }); }
  // the outer band beyond the last collector, up to the ring road
  for (let th = TH0; th < 360 - 1e-6; th += DTH) for (const half of [0, 1]) { const t0 = th + half * DTH / 2, t1 = t0 + DTH / 2, ra = RINGS[RINGS.length - 1], rb = innerEdge((t0 + t1) / 2); if (rb - ra > 70) blocks.push({ j: RINGS.length, k: Math.round((th - TH0) / DTH), half, ring2: 0, t0, t1, ra, rb }); }
  const BL = (b) => { const tm = (b.t0 + b.t1) / 2, rm = (b.ra + b.rb) / 2, c = polar(rm, tm), T2 = tan(tm), R2 = rad(tm), Wt = (b.t1 - b.t0) * D2R * rm - 56, Dr = b.rb - b.ra - 56;
    return { tm, rm, c, Wt, Dr, ry: -tm * D2R, L: (u, w) => [c[0] + u * T2[0] + w * R2[0], c[1] + u * T2[1] + w * R2[1]] }; };
  const rectFree = (B, u, w, uw, wd) => { for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const p = B.L(u - uw / 2 + uw * (0.06 + 0.22 * a), w - wd / 2 + wd * (0.06 + 0.22 * b)); if (!isFree(p[0], p[1])) return false; } return true; };
  const rectUse = (B, u, w, uw, wd) => { for (let a = -uw / 2; a <= uw / 2; a += CELL * 0.6) for (let b = -wd / 2; b <= wd / 2; b += CELL * 0.6) { const p = B.L(u + a, w + b); useB(p[0], p[1]); } };
  const baseY = (B, u, w, uw, wd) => { let m = 1e9; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const p = B.L(u + a * uw / 2, w + b * wd / 2); m = Math.min(m, h(p[0], p[1])); } return m - 0.3; };
  const UV4 = [[0, 0], [1, 0], [1, 1], [0, 1]], upQuad = (acc, a, b, c, d, col) => { const ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]); if (ny >= 0) acc.quad(a, b, c, d, UV4, col, [0, 1, 0]); else acc.quad(d, c, b, a, UV4, col, [0, 1, 0]); };
  const pad = (B, u, w, uw, wd, col, lift = 0.18) => { const nu = Math.max(1, Math.ceil(uw / 12)), nw = Math.max(1, Math.ceil(wd / 12)); for (let a = 0; a < nu; a++) for (let b = 0; b < nw; b++) { const P = (i, k) => { const p = B.L(u - uw / 2 + uw * i / nu, w - wd / 2 + wd * k / nw); return [p[0], h(p[0], p[1]) + lift, p[1]]; }; upQuad(pads, P(a, b + 1), P(a + 1, b + 1), P(a + 1, b), P(a, b), col); } };
  const bld = (acc, B, u, w, uw, wd, floors, fh, tint, opt = {}) => { const p = B.L(u, w), y = baseY(B, u, w, uw, wd), H = floors * fh + 0.6;
    acc.box(p[0], y, p[1], uw, wd, H, B.ry, tint, Object.assign({ sx: 4, sy: fh, u0: Math.floor(rnd() * 16), v0: Math.floor(rnd() * 16), topAcc: roof, topCol: roofT[(rnd() * 3) | 0], tx: 8 }, opt));
    if (floors > 2 && !opt.noTop) { const q = B.L(u + uw * 0.2, w - wd * 0.2); roof.box(q[0], y + H, q[1], Math.min(6, uw * 0.35), Math.min(6, wd * 0.3), 3, B.ry, roofT[0], { sx: 4, sy: 4 }); }
    city.buildings.push([p[0], p[1], Math.max(uw, wd) / 2, y + H]); return y + H; };
  const tree = (B, u, w, k) => { const p = B.L(u, w); if (!inWater(p[0], p[1], 2)) trees.push([p[0], p[1], k]); };
  const parking = (B, u, w, uw, wd) => { pad(B, u, w, uw, wd, ASPH, 0.2); for (let a = -uw / 2 + 4; a < uw / 2 - 3; a += 3.2) for (const b of [-wd / 4, wd / 4]) if (rnd() < 0.6) { const p = B.L(u + a, w + b), y = h(p[0], p[1]); cars.push([p[0], y + 0.2, p[1], B.ry + Math.PI / 2]); } };
  const USES = {
    park(B) { pad(B, 0, 0, B.Wt, B.Dr, GRASS, 0.16); const R3 = Math.min(B.Wt, B.Dr) / 2 - 8; for (let k = 0; k < 64; k++) { const a = k / 64 * TAU, b = (k + 1) / 64 * TAU; pad(B, Math.cos(a) * R3, Math.sin(a) * R3 * (B.Dr / B.Wt), 5, 5, PAVE, 0.22); }
      if (B.Wt > 90 && B.Dr > 90) { const p = B.L(0, 0); water.push([p[0], p[1], Math.min(B.Wt, B.Dr) * 0.16]); }
      for (let k = 0; k < (lowQ ? 14 : 30); k++) { const u = (rnd() - 0.5) * B.Wt * 0.9, w = (rnd() - 0.5) * B.Dr * 0.9; if (Math.hypot(u, w) > Math.min(B.Wt, B.Dr) * 0.22) tree(B, u, w, (rnd() * 4) | 0); }
      const q = B.L(B.Wt * 0.3, -B.Dr * 0.3); civ.box(q[0], h(q[0], q[1]), q[1], 10, 10, 4, B.ry, hex('#e8dcc4'), { sx: 4, sy: 4, topAcc: roof, topCol: hex('#b8593a') }); counts.park++; return true; },
    sports(B) { pad(B, 0, 0, B.Wt, B.Dr, GRASS, 0.16); const R3 = Math.min(B.Wt, B.Dr) * 0.42; pad(B, 0, 0, R3 * 1.6, R3 * 1.2, hex('#7fb04f'), 0.2); pad(B, 0, 0, 3, 20, hex('#d9c7a0'), 0.24);
      bld(civ, B, 0, -B.Dr / 2 + 9, 30, 10, 2, 3.6, hex('#efe6d2')); for (let k = 0; k < 16; k++) tree(B, (k / 15 - 0.5) * B.Wt * 0.95, B.Dr / 2 - 4, 1); counts.sports++; return true; },
    school(B) { const uw = Math.min(B.Wt, 110), wd = Math.min(B.Dr, 110); pad(B, 0, 0, B.Wt, B.Dr, PAVE, 0.16);
      bld(civ, B, 0, -wd / 2 + 8, uw - 10, 14, 3, 3.6, hex('#f2e3c2')); for (const s of [-1, 1]) bld(civ, B, s * (uw / 2 - 12), -wd / 2 + 30, 14, 30, 3, 3.6, hex('#e9b77e'));
      pad(B, 0, wd / 2 - 30, uw - 16, 50, hex('#7fae4e'), 0.2); pad(B, 0, wd / 2 - 30, uw - 24, 3, hex('#b0563a'), 0.24); pad(B, -uw / 2 + 14, 6, 18, 28, hex('#5b7fa3'), 0.22);
      for (let k = 0; k < 10; k++) tree(B, (k / 9 - 0.5) * (B.Wt - 8), B.Dr / 2 - 3, 0); counts.school++; return true; },
    hospital(B) { pad(B, 0, 0, B.Wt, B.Dr, PAVE, 0.16); const top = bld(civ, B, 0, 0, 30, 60, 8, 3.8, hex('#f5f5f2')); for (const s of [-1, 1]) bld(civ, B, s * 30, 0, 30, 18, 4, 3.8, hex('#e6eef2'));
      const p = B.L(0, 0); upQuad(pads, [p[0] - 7, top + 0.15, p[1] + 7], [p[0] + 7, top + 0.15, p[1] + 7], [p[0] + 7, top + 0.15, p[1] - 7], [p[0] - 7, top + 0.15, p[1] - 7], hex('#3c7d5a'));
      bld(plain, B, 0, -40, 24, 8, 1, 4.5, hex('#c8272d'), { noTop: true }); parking(B, 0, B.Dr / 2 - 20, Math.min(B.Wt - 20, 90), 26); counts.hospital++; return true; },
    clinic(B) { pad(B, 0, 0, B.Wt, B.Dr, GRASS, 0.16); bld(civ, B, 0, -10, 36, 20, 3, 3.6, hex('#eef4f1')); bld(plain, B, 0, -21, 10, 3, 1, 3, hex('#2f8a5f'), { noTop: true }); parking(B, 0, 25, 40, 18); counts.clinic++; return true; },
    market(B) { pad(B, 0, 0, B.Wt, B.Dr, PAVE, 0.16); const cols = [hex('#c0502f'), hex('#2f6ea3'), hex('#d1a128'), hex('#4f8a3c')];
      for (let r2 = 0; r2 < 4; r2++) { const w = -B.Dr / 2 + 22 + r2 * Math.min(26, (B.Dr - 40) / 3); if (w > B.Dr / 2 - 12) break; const p = B.L(0, w), y = baseY(B, 0, w, B.Wt - 30, 10); plain.box(p[0], y, p[1], B.Wt - 30, 12, 4.2, B.ry, hex('#d8d2c6'), { topCol: cols[r2 % 4] }); }
      for (let k = 0; k < 6; k++) { const p = B.L((rnd() - 0.5) * (B.Wt - 30), B.Dr / 2 - 9); cars.push([p[0], h(p[0], p[1]) + 0.2, p[1], B.ry, 1]); } counts.market++; return true; },
    office(B) { pad(B, 0, 0, B.Wt, B.Dr, PAVE, 0.16); const n = B.Wt > 150 ? 2 : 1; bld(off, B, 0, -B.Dr / 2 + 16, B.Wt - 20, 24, 3, 4.2, offT[(rnd() * 5) | 0]);
      for (let k = 0; k < n; k++) { const u = n === 1 ? 0 : (k - 0.5) * B.Wt * 0.45, fl = 12 + ((rnd() * 18) | 0); const p = B.L(u, 4), y = baseY(B, u, 4, 28, 28), H = fl * 4.2; glass.box(p[0], y, p[1], 28, 28, H, B.ry + (k ? 0.2 : 0), [1, 1, 1], { sx: 3, sy: 4.2, topAcc: roof, topCol: roofT[1] }); roof.box(p[0], y + H, p[1], 12, 12, 4, B.ry, roofT[0]); city.buildings.push([p[0], p[1], 20, y + H]); }
      if (B.Dr > 90) parking(B, 0, B.Dr / 2 - 16, B.Wt - 24, 24); counts.off++; return true; },
    shop(B) { pad(B, 0, 0, B.Wt, B.Dr, PAVE, 0.16); bld(civ, B, 0, -B.Dr / 2 + 24, B.Wt - 24, Math.min(44, B.Dr * 0.45), 3, 5, hex('#efe2cf')); bld(plain, B, 0, -B.Dr / 2 + 2, B.Wt - 40, 3, 1, 4, hex('#a33b2c'), { noTop: true });
      parking(B, 0, B.Dr / 2 - 22, B.Wt - 24, Math.min(36, B.Dr * 0.35)); for (let k = 0; k < 8; k++) tree(B, (k / 7 - 0.5) * (B.Wt - 24), B.Dr / 2 - 2, 3); counts.shop++; return true; },
    water(B) { pad(B, 0, 0, B.Wt, B.Dr, GRAV, 0.16); const tanks = [[-0.25, -0.2], [0.25, -0.2], [-0.25, 0.2], [0.25, 0.2]];
      tanks.forEach(([a, b]) => { const p = B.L(a * B.Wt, b * B.Dr), y = h(p[0], p[1]), R4 = Math.min(B.Wt, B.Dr) * 0.13; const g = new THREE.CylinderGeometry(R4, R4, 3.2, 28); g.translate(p[0], y + 1.6, p[1]); xtra.push(colorize(g.toNonIndexed(), [0.78, 0.77, 0.74])); water.push([p[0], p[1], R4 - 1, y + 3.0]); });
      bld(civ, B, 0, 0, 26, 14, 2, 4, hex('#d9d3c4')); { const p = B.L(B.Wt * 0.38, 0), y = h(p[0], p[1]); const t = new THREE.CylinderGeometry(7, 7, 8, 20); t.translate(p[0], y + 24, p[1]); xtra.push(colorize(t.toNonIndexed(), [0.86, 0.85, 0.8])); for (const [dx, dz] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) { const l = new THREE.BoxGeometry(0.8, 20, 0.8); l.translate(p[0] + dx, y + 10, p[1] + dz); xtra.push(colorize(l.toNonIndexed(), [0.6, 0.6, 0.58])); } }
      counts.water++; labelsAt.water = labelsAt.water || B.L(0, 0); return true; },
    power(B) { pad(B, 0, 0, B.Wt, B.Dr, GRAV, 0.16); for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) { const p = B.L(a * B.Wt * 0.17, b * B.Dr * 0.25), y = h(p[0], p[1]); plain.box(p[0], y, p[1], 6, 4, 4.5, B.ry, [0.42, 0.45, 0.42]);
        for (const s of [-1, 1]) { const q = B.L(a * B.Wt * 0.17 + s * 5, b * B.Dr * 0.25), g = new THREE.BoxGeometry(0.5, 14, 0.5); g.translate(q[0], y + 7, q[1]); xtra.push(colorize(g.toNonIndexed(), [0.7, 0.72, 0.74])); } }
      bld(civ, B, 0, -B.Dr / 2 + 10, 24, 10, 1, 4.5, hex('#d2cbbb')); counts.power++; labelsAt.power = labelsAt.power || B.L(0, 0); return true; },
    logistics(B) { pad(B, 0, 0, B.Wt, B.Dr, ASPH, 0.16); const n = Math.max(1, Math.floor((B.Dr - 40) / 60)); for (let k = 0; k < n; k++) { const w = -B.Dr / 2 + 40 + k * 60; bld(plain, B, 0, w, B.Wt - 30, 34, 1, 11, hex('#dfe2e4'), { topCol: hex('#3f6fa0'), noTop: true });
        for (let a = -B.Wt / 2 + 22; a < B.Wt / 2 - 20; a += 9) { const p = B.L(a, w + 24); cars.push([p[0], h(p[0], p[1]) + 0.2, p[1], B.ry + Math.PI / 2, 1]); } }
      counts.logistics++; labelsAt.logistics = labelsAt.logistics || B.L(0, 0); return true; },
    home(B) { const style = (Math.abs(Math.round(B.c[0] * 0.013 + B.c[1] * 0.007)) % 7), y0 = 0;
      pad(B, 0, 0, B.Wt, B.Dr, GRASS, 0.16);
      if (style < 4) { // courtyard apartments: bars on all four sides round a green
        const fl = 6 + ((rnd() * 7) | 0), D = 15;
        if (B.Dr > 105) for (let u = -B.Wt / 2 + 30; u < B.Wt / 2 - 40; u += 46) bld(res, B, u + 18, 0, Math.min(36, B.Wt / 2 - 30 - u), 14, fl + 2, 3.2, resT[(rnd() * resT.length) | 0]);
        for (let u = -B.Wt / 2 + 6; u < B.Wt / 2 - 20; u += 42) { const L2 = Math.min(34, B.Wt / 2 - 6 - u); for (const s of [-1, 1]) bld(res, B, u + L2 / 2, s * (B.Dr / 2 - D / 2 - 2), L2, D, fl, 3.2, resT[(rnd() * resT.length) | 0]); }
        for (let w = -B.Dr / 2 + D + 10; w < B.Dr / 2 - D - 22; w += 40) { const L2 = Math.min(30, B.Dr / 2 - D - 10 - w); for (const s of [-1, 1]) bld(res, B, s * (B.Wt / 2 - D / 2 - 2), w + L2 / 2, D, L2, fl - 1, 3.2, resT[(rnd() * resT.length) | 0]); }
        pad(B, 0, 0, Math.max(10, B.Wt - 50), Math.max(10, B.Dr - 50), hex('#7aa84c'), 0.2); pad(B, 0, 0, 14, 10, hex('#d9b27a'), 0.24); for (let k = 0; k < 8; k++) tree(B, (rnd() - 0.5) * (B.Wt - 60), (rnd() - 0.5) * (B.Dr - 60), (rnd() * 3) | 0);
      } else if (style < 6) { // point towers in a garden with a car park
        const nx = Math.max(1, Math.floor(B.Wt / 42)), nz = Math.max(1, Math.floor(B.Dr / 46)); for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { const u = (a + 0.5) / nx * B.Wt - B.Wt / 2, w = (b + 0.5) / nz * B.Dr - B.Dr / 2; bld(res, B, u, w, 22, 22, 12 + ((rnd() * 13) | 0), 3.2, resT[(rnd() * resT.length) | 0]); tree(B, u + 18, w + 16, 2); tree(B, u - 18, w - 16, 0); }
      } else { // terraced houses along the ring streets with back gardens
        for (let w0 = -B.Dr / 2 + 8; w0 < B.Dr / 2 - 8; w0 += 30) for (const s of [0, 1]) for (let u = -B.Wt / 2 + 6; u < B.Wt / 2 - 8; u += 8.5) { const ww = w0 + s * 12.5; if (ww > B.Dr / 2 - 6) continue; const p = B.L(u + 4, ww), y = baseY(B, u + 4, ww, 8, 12); res.box(p[0], y, p[1], 8, 12, 6.8, B.ry, resT[(rnd() * resT.length) | 0], { sx: 4, sy: 3.2, u0: Math.floor(rnd() * 16), v0: Math.floor(rnd() * 16), top: false });
          const r2 = new THREE.CylinderGeometry(0.01, 6.2, 3, 4, 1); r2.rotateY(Math.PI / 4); r2.scale(8 / 8.77, 1, 12 / 8.77); r2.rotateY(B.ry); r2.translate(p[0], y + 6.8 + 1.5, p[1]); xtra.push(colorize(r2.toNonIndexed(), [0.75, 0.38, 0.26])); }
        for (let k = 0; k < 10; k++) tree(B, (rnd() - 0.5) * (B.Wt - 10), (rnd() - 0.5) * (B.Dr - 50), (rnd() * 4) | 0); }
      counts.res++; return true; } };
  const xtra = [];
  // zoning: what each block is for
  const planFor = (b, i) => {
    const th = (b.t0 + b.t1) / 2, outer = b.j >= RINGS.length - 1 && (b.ring2 || b.j === RINGS.length), nearAirport = th > 62 && th < 112;
    const key = b.k * 7 + b.j * 3 + b.half * 2 + b.ring2;
    if (b.j === RINGS.length && (b.k % 12 === 2 || b.k % 12 === 3) && !b.half) return 'water';
    if (b.j === RINGS.length && (b.k % 12 === 8 || b.k % 12 === 9) && b.half) return 'power';
    if (outer && nearAirport && b.j === RINGS.length) return 'logistics';
    if (b.half === 1 && b.ring2 === 0 && b.j < RINGS.length) return ['park', 'school', 'park', 'market', 'park', 'clinic', 'sports', 'school'][key % 8];
    if (b.half === 0 && b.ring2 === 1 && b.j < RINGS.length && key % 5 === 0) return b.j % 2 ? 'hospital' : 'school';
    if (outer) return key % 3 ? 'office' : 'shop';
    return 'home'; };
  // odd-shaped leftovers: small lots with walk-up apartments or houses wherever a lot is clear, trees on the scraps
  const freeS = new Uint8Array(NC * NC); for (let r = 1; r < NC - 1; r++) for (let c = 1; c < NC - 1; c++) { const i0 = r * NC + c; if (!free0[i0]) continue; let ok = 1; for (let dr = -1; dr <= 1 && ok; dr++) for (let dc = -1; dc <= 1; dc++) if (occ[(r + dr) * NC + c + dc]) { ok = 0; break; } freeS[i0] = ok; }
  const lotFree = (B, u, w, s2) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const p = B.L(u + a * s2 / 2, w + b * s2 / 2); if (!isFree(p[0], p[1], freeS)) return false; } return true; };
  const fillLots = (B, ex) => { for (let u = -B.Wt / 2 + 14; u < B.Wt / 2 - 12; u += 32) for (let w = -B.Dr / 2 + 14; w < B.Dr / 2 - 12; w += 32) { if (ex && Math.abs(u - ex[0]) < ex[2] / 2 + 16 && Math.abs(w - ex[1]) < ex[3] / 2 + 16) continue;
      if (lotFree(B, u, w, 28)) { pad(B, u, w, 30, 30, GRASS, 0.16); if (rnd() < 0.7) bld(res, B, u, w, 20, 16, 4 + ((rnd() * 4) | 0), 3.2, resT[(rnd() * resT.length) | 0]); else { bld(civ, B, u, w, 18, 14, 2, 3.6, resT[(rnd() * resT.length) | 0]); tree(B, u + 11, w + 10, (rnd() * 4) | 0); } rectUse(B, u, w, 30, 30); counts.res++; }
      else { const p = B.L(u, w); if (isFree(p[0], p[1], free0)) { for (let k = 0; k < 3; k++) tree(B, u + (rnd() - 0.5) * 20, w + (rnd() - 0.5) * 20, (rnd() * 4) | 0); use(p[0], p[1]); } } } };
  // a block too cut up by what is already there gets a pocket park in whatever part is free
  blocks.forEach((b, i) => { const B = BL(b); if (B.Wt < 40 || B.Dr < 40) return; let kind = planFor(b, i);
    if (!rectFree(B, 0, 0, B.Wt, B.Dr)) { // try the largest free half, else plant the free parts
      const cand = [[-B.Wt / 4, 0, B.Wt / 2 - 4, B.Dr], [B.Wt / 4, 0, B.Wt / 2 - 4, B.Dr], [0, -B.Dr / 4, B.Wt, B.Dr / 2 - 4], [0, B.Dr / 4, B.Wt, B.Dr / 2 - 4]].find(([u, w, uw, wd]) => uw > 45 && wd > 45 && rectFree(B, u, w, uw, wd));
      if (cand) { const [u, w, uw, wd] = cand, c2 = B.L(u, w); const B2 = Object.assign({}, B, { c: c2, Wt: uw, Dr: wd, L: (uu, ww) => B.L(u + uu, w + ww) }); if (kind === 'hospital') kind = 'home'; USES[kind](B2); rectUse(B2, 0, 0, uw, wd); fillLots(B, cand); return; }
      fillLots(B); return; }
    USES[kind](B); rectUse(B, 0, 0, B.Wt, B.Dr); });
  // 4. meshes
  const add = (acc, m, cast = true) => { if (!acc.count) return; const mesh = new THREE.Mesh(acc.geometry(), m); mesh.castShadow = cast && Q.shadows; mesh.receiveShadow = Q.shadows; scene.add(mesh); };
  add(pads, M.house, false); add(res, M.resFacade); add(off, M.officeFacade); add(civ, M.civic); add(roof, M.roof); add(plain, M.house); add(glass, M.towerGlass);
  if (xtra.length) addMesh(city, mergeGeometries(xtra), M.house, !lowQ, true);
  if (water.length) { const wg = water.map(([x, z, r, y]) => { const g = new THREE.CircleGeometry(r, 28); g.rotateX(-Math.PI / 2); g.translate(x, (y == null ? h(x, z) + 0.3 : y), z); return g; }); addMesh(city, mergeGeometries(wg), M.water, false, true); }
  if (trees.length) { const SH = [[4.4, 3.6, 4.4, 2.4], [2.8, 6.2, 2.8, 5.2], [5.2, 4.2, 5.2, 2.6], [5.6, 3.0, 5.6, 3.0]], CO = [[0.27, 0.46, 0.2], [0.17, 0.37, 0.16], [0.36, 0.52, 0.22], [0.86, 0.2, 0.1]];
    const im = new THREE.InstancedMesh(canopyGeometry('round'), M.tree, trees.length), tg = new THREE.CylinderGeometry(0.22, 0.32, 1, 6); tg.translate(0, 0.5, 0); const tr = new THREE.InstancedMesh(tg, M.trunk, trees.length); const q4 = new THREE.Quaternion(), vv = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    trees.forEach(([x, z, k], i) => { const [a, b, c, t] = SH[k], j = 0.85 + rnd() * 0.3, y = h(x, z); q4.setFromAxisAngle(_up, rnd() * TAU); m4.compose(vv.set(x, y + t * j + b * j * 0.9, z), q4, sc.set(a * j, b * j, c * j)); im.setMatrixAt(i, m4); const C = CO[k], f = 0.85 + rnd() * 0.3; im.setColorAt(i, col.setRGB(C[0] * f, C[1] * f, C[2] * f)); m4.compose(vv.set(x, y, z), q4, sc.set(j, t * j + b * 0.4, j)); tr.setMatrixAt(i, m4); });
    im.castShadow = Q.shadows; scene.add(im, tr); city.treeCount = (city.treeCount || 0) + trees.length; }
  if (cars.length) { const car = mergeGeometries([colorize(new THREE.BoxGeometry(1.8, 1.0, 4.4).translate(0, 0.7, 0).toNonIndexed(), [1, 1, 1]), colorize(new THREE.BoxGeometry(1.6, 0.6, 2.2).translate(0, 1.5, -0.2).toNonIndexed(), [0.35, 0.4, 0.46])]);
    const truck = mergeGeometries([colorize(new THREE.BoxGeometry(2.4, 3.2, 9).translate(0, 2.0, -1).toNonIndexed(), [0.92, 0.92, 0.9]), colorize(new THREE.BoxGeometry(2.3, 2.2, 2.4).translate(0, 1.5, 4.4).toNonIndexed(), [0.2, 0.36, 0.62])]);
    const pal = [[0.9, 0.9, 0.92], [0.12, 0.13, 0.15], [0.66, 0.1, 0.1], [0.22, 0.34, 0.6], [0.6, 0.62, 0.64]], cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 }), c2 = new THREE.Color();
    for (const isT of [0, 1]) { const L = cars.filter((c) => !!c[4] === !!isT); if (!L.length) continue; const im = new THREE.InstancedMesh(isT ? truck : car, cm, L.length); L.forEach(([x, y, z, yaw], i) => { setYaw(im.instanceMatrix.array, i, x, y, z, yaw); const P = pal[(rnd() * pal.length) | 0]; im.setColorAt(i, c2.setRGB(isT ? 1 : P[0], isT ? 1 : P[1], isT ? 1 : P[2])); }); im.castShadow = Q.shadows && !lowQ; scene.add(im); } }
  // traffic on the arterials
  { const tmp = [0, 0, 0, 0], flows = []; roadRuns.art.concat(roadRuns.col).forEach((r) => { const P = pathLookup(r); if (P.len < 120) return; for (const sd of [-1, 1]) for (let s = rnd() * 90; s < P.len; s += 70 + rnd() * 90) flows.push({ P, s, dir: sd, o: sd * (roadRuns.col.includes(r) ? 3.6 : 5.2), v: 11 + rnd() * 5 }); });
    if (flows.length) { const car = mergeGeometries([colorize(new THREE.BoxGeometry(1.8, 1.0, 4.4).translate(0, 0.7, 0).toNonIndexed(), [1, 1, 1]), colorize(new THREE.BoxGeometry(1.6, 0.6, 2.2).translate(0, 1.5, -0.2).toNonIndexed(), [0.35, 0.4, 0.46])]);
      const im = new THREE.InstancedMesh(car, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 }), flows.length), c2 = new THREE.Color(), pal = [[0.9, 0.9, 0.92], [0.12, 0.13, 0.15], [0.66, 0.1, 0.1], [0.22, 0.34, 0.6], [0.6, 0.62, 0.64], [0.95, 0.75, 0.15]]; im.frustumCulled = false;
      flows.forEach((f, i) => { const P = pal[(rnd() * pal.length) | 0]; im.setColorAt(i, c2.setRGB(P[0], P[1], P[2])); }); scene.add(im); city.infillCars = flows.length;
      city.movers.push((dt) => { const a = im.instanceMatrix.array; flows.forEach((f, i) => { f.s += f.v * dt * f.dir; if (f.s > f.P.len - 2) f.s = 2; if (f.s < 2) f.s = f.P.len - 2; f.P.at(f.s, tmp); const x = tmp[0] + tmp[3] * f.o, z = tmp[1] - tmp[2] * f.o; setYaw(a, i, x, h(x, z) + 0.25, z, Math.atan2(tmp[2], tmp[3]) + (f.dir < 0 ? Math.PI : 0)); }); im.instanceMatrix.needsUpdate = true; }); } }
  // keep later planting and scatter off everything laid here
  city.inInfill = (x, z, m = 0) => { const i = cid(x, z); if (i >= 0 && used[i]) return true; if (m > CELL / 2) { for (const [dx, dz] of [[m, 0], [-m, 0], [0, m], [0, -m]]) { const k = cid(x + dx, z + dz); if (k >= 0 && used[k]) return true; } } return false; };
  city.infill = counts;
  const lab = (id, name, p, text) => { if (!p) return; city.labels.push({ id, name, p: [p[0], h(p[0], p[1]) + 50, p[1]], cam: [p[0] * 0.86, h(p[0], p[1]) + 300, p[1] * 0.86], text }); };
  lab('watertreatment', 'Water treatment plant', labelsAt.water, 'One of four water treatment plants just inside the ring road: settling tanks, a filter house and an elevated service reservoir for the districts around it.');
  lab('substation', 'Electricity substation', labelsAt.power, 'One of the substations that step power down from the grid for the new districts, in a fenced yard of transformers and gantries.');
  lab('logistics', 'Airport logistics park', labelsAt.logistics, 'Warehouses and truck docks between the airport and the ring road, for air freight and the city\'s deliveries.');
}

function buildColonies(city, Q) {
  if (city.raceTrack) return;
  const { scene, ground, mats } = city, h = ground.h, rnd = rng(9090), lvl = Q.level || (Q.low ? 'low' : 'high');
  const NAMES = ['Kusum', 'Palash', 'Champa', 'Bakul', 'Kadamba', 'Ashoka', 'Mahua', 'Kendu', 'Asana', 'Arjuna', 'Jamun', 'Karanja', 'Simili', 'Tentuli', 'Amba', 'Panasa', 'Gambhari', 'Dhaura', 'Haldu', 'Bel', 'Neem', 'Sisu', 'Kaju', 'Saal', 'Khaira', 'Mandar', 'Parijata', 'Shefali', 'Gulmohar', 'Jarul', 'Kanchan', 'Sunari', 'Bandhan', 'Kurum', 'Tilak', 'Dhatki'];
  const SUFFIX = ['Vihar', 'Nagar', 'Enclave', 'Colony', 'Pada', 'Kunj'];
  // one building design per colony: five model designs from the site's CC0 set, three built here with tiled roofs
  const DESIGNS = [
    { id: 'bungalow', key: 'indian-village-house', w: 11, d: 12, ht: 7.5, gap: 17, depth: 13, note: 'single-storey bungalows with pitched roofs' },
    { id: 'terrace', code: 'terrace', w: 7, d: 12, ht: 7, gap: 7.4, depth: 13, wall: '#efe3cf', roof: [0.72, 0.32, 0.2], note: 'terraced houses under red tiled roofs' },
    { id: 'midrise', key: 'modern-apartment-building', w: 20, d: 15, ht: 21, gap: 30, depth: 17, note: 'six-storey apartment blocks' },
    { id: 'villa', code: 'villa', w: 13, d: 12, ht: 7.5, gap: 21, depth: 14, wall: '#f6f3ec', roof: [0.32, 0.35, 0.4], note: 'two-storey villas under grey hipped roofs' },
    { id: 'cottage', key: 'village-house', w: 10, d: 11, ht: 7, gap: 16, depth: 12, note: 'cottages with pitched roofs' },
    { id: 'flats', key: 'indian-apartment-building', w: 18, d: 15, ht: 18, gap: 28, depth: 17, note: 'five-storey flats with balconies' },
    { id: 'duplex', code: 'duplex', w: 9, d: 13, ht: 8, gap: 10.5, depth: 14, wall: '#e8eef0', roof: [0.2, 0.38, 0.33], note: 'paired duplexes under green-glazed roofs' },
    { id: 'towers', key: 'apartment-tower-block', w: 20, d: 20, ht: 44, gap: 44, depth: 22, note: 'fourteen-storey tower blocks' }
  ];
  const LAYOUTS = ['grid', 'diagonal', 'radial', 'rings', 'fishbone', 'wavy', 'crescent', 'superblock'];
  const LNOTE = { grid: 'a square street grid', diagonal: 'a grid set at forty-five degrees', radial: 'streets radiating from a central green', rings: 'concentric ring lanes', fishbone: 'a spine road with cul-de-sacs off it', wavy: 'gently curving parallel lanes', crescent: 'crescent lanes facing a central park', superblock: 'four superblocks with inner courtyards' };
  /* --- sites: petals in two quadrants, two staggered rows of six, evenly spaced */
  const hwyClear = (x, z, r) => HIGHWAYS.every((hw) => distToPolyline(x, z, hw.pts) > r + HWY_W / 2 + 20);
  // ring segments, dartboard fashion: two rings of colonies in each quadrant, cut by straight radial avenues
  const QUADS = [{ id: 'north-west', a0: 274, a1: 356, rb: 1930 }, { id: 'south-east', a0: 112, a1: 174, rb: 2620 }, { id: 'north-east', a0: 3, a1: 87, rb: 1480, nr: 3, air: true, school: true }], RW = 320, RGAP = 44, AGAP = 26, PL = RW;
  // the north-east quadrant, once fields, stops short of the airport's grass
  const nearAir = (x, z, m = 0) => airD(x, z) < 45 + m;
  const sites = [], inSeg = (s, x, z, m = 0) => { const r = Math.hypot(x, z); if (r < s.r0 + m || r > s.r1 - m) return false; if (s.air && nearAir(x, z, m)) return false; const b = bearingOf(x, z); return angDiff(b, s.b0) * D2R * r >= m && angDiff(s.b1, b) * D2R * r >= m; };
  const inPetal = inSeg, shapeIn = inSeg, RCIRC = RW / 2;
  QUADS.forEach((q) => { const n = lvl === 'low' ? 4 : 6, step = (q.a1 - q.a0) / n; q.rows = [];
    for (let row = 0; row < (q.nr || 2); row++) { const r0 = q.rb + row * (RW + RGAP), r1 = r0 + RW, list = []; for (let k = 0; k < n; k++) { const rm = (r0 + r1) / 2, half = AGAP / 2 / rm / D2R, b0 = q.a0 + step * k + half, b1 = q.a0 + step * (k + 1) - half, b = (b0 + b1) / 2, c = polar(rm, b); list.push({ b, b0, b1, r0, r1, rb: r0, x: c[0], z: c[1], q: q.id, row, air: !!q.air }); } q.rows.push(list); }
    q.rows.flat().forEach((s) => { let bad = 0, n2 = 0; for (let t = 0.1; t < 1; t += 0.2) for (let f = 0.1; f < 1; f += 0.2) { const [x, z] = polar(s.r0 + t * RW, s.b0 + f * (s.b1 - s.b0)); n2++; if (city.blocked(x, z, 12, { country: true }) || inWater(x, z, -20) || !inSeg(s, x, z, 0)) bad++; } s.ok = bad / n2 < (q.air ? 0.6 : 0.3); }); });
  // one segment in the middle of each quadrant's outer ring becomes a leisure park
  const leisureSites = []; let schoolSite = null; QUADS.forEach((q) => { if (q.school) { const r0 = q.rows[0]; for (const k of [5, 4, 3, 2, 1, 0]) if (r0[k] && r0[k].ok) { r0[k].school = true; schoolSite = r0[k]; break; } return; } const r2 = q.rows[1].filter((s) => s.ok); if (r2.length) { const m = r2[Math.floor(r2.length / 2)]; m.leisure = true; leisureSites.push(m); } });
  QUADS.forEach((q) => q.rows.flat().forEach((s) => { if (s.ok && !s.leisure && !s.school) sites.push(s); }));
  const { tex: rTex, LEN } = roadTexture(ROAD_SPECS.local, 91);
  const roads = [], walls = new Acc(), roofs = new Acc(), rec = new Acc(), recRoof = new Acc(), pools = [], courts = [], greens = [], trees = [], glow = [];
  let total = 0;
  const local = (c, rot) => { const cs = Math.cos(rot), sn = Math.sin(rot); return (u, v) => [c[0] + u * cs - v * sn, c[1] + u * sn + v * cs]; };
  const dense = new Acc(), denseTop = new Acc();
  // the row of petals nearest the city: dense low houses packed into blocks between lanes that fan out and curve,
  // with trees inside the blocks, after the look of an older town
  const organic = (s, ci) => { // inner ring: dense terraced rows on curved lanes, cut by straight radial lanes, red tiled roofs
    const lanes = [], RAD = (s.b1 - s.b0) / Math.max(2, Math.round((s.b1 - s.b0) * D2R * (s.r0 + RW / 2) / 70));
    for (let r = s.r0 + 4; r <= s.r1 - 4 + 0.1; r += 34) { const p = []; for (let b = s.b0; b <= s.b1 + 1e-6; b += 0.4) p.push(polar(r, Math.min(b, s.b1))); lanes.push([p, r === s.r0 + 4 ? 3.4 : 2.6]); }
    for (let b = s.b0 + RAD; b < s.b1 - RAD * 0.4; b += RAD) { const p = []; for (let r = s.r0 + 2; r <= s.r1 - 2; r += 6) p.push(polar(r, b)); lanes.push([p, 3]); }
    lanes.forEach(([p, w]) => { let run = []; const flush = () => { if (run.length > 2) roads.push(ribbon(resample(run, 5, false), false, -w, w, h, 0.15, LEN, { across: 1 })); run = []; };
      p.forEach(([x, z]) => { if (!city.blocked(x, z, 4, { country: true }) && !inWater(x, z, -4) && inSeg(s, x, z, 0)) run.push([x, z]); else flush(); }); flush(); });
    const TINT = ['#efe6d4', '#e7dcc6', '#f3ecdf', '#e0d3bb', '#ede2cd'].map(hex), ROOF = [[0.72, 0.32, 0.2], [0.66, 0.28, 0.18], [0.78, 0.38, 0.24], [0.6, 0.27, 0.2]];
    const pk = polar((s.r0 + s.r1) / 2, (s.b0 + s.b1) / 2); let n = 0;
    { const g = new THREE.CircleGeometry(22, 20); g.rotateX(-Math.PI / 2); const pp = g.attributes.position; for (let i = 0; i < pp.count; i++) pp.setY(i, h(pk[0] + pp.getX(i), pk[1] + pp.getZ(i)) + 0.12); g.translate(pk[0], 0, pk[1]); greens.push(g.toNonIndexed()); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; trees.push([pk[0] + Math.cos(a) * 17, pk[1] + Math.sin(a) * 17, 3.4 + rnd() * 1.4]); } }
    const sp = lvl === 'low' ? 10 : 7.6;
    for (let r0 = s.r0 + 4; r0 < s.r1 - 30; r0 += 34) for (const rr of [r0 + 10, r0 + 24]) { // two rows of houses back to back between each pair of curved lanes
      for (let b = s.b0; b <= s.b1; b += sp / rr / D2R) { const [x, z] = polar(rr, b); let lane = false; for (let bb = s.b0 + RAD; bb < s.b1 - RAD * 0.4; bb += RAD) if (Math.abs(angDiff(b, bb)) * D2R * rr < 7.5) lane = true; if (lane) continue;
        if (!inSeg(s, x, z, 5) || Math.hypot(x - pk[0], z - pk[1]) < 26 || city.blocked(x, z, 5, { country: true }) || inWater(x, z, -5)) continue;
        if (rnd() < 0.05) { trees.push([x, z, 3 + rnd() * 1.6]); continue; }
        const yaw = b * D2R + Math.PI / 2, y = h(x, z) - 0.2, H = rnd() < 0.6 ? 6.2 : 9.4, col = TINT[(rnd() * TINT.length) | 0];
        dense.box(x, y, z, sp - 0.6, 11, H * 0.72, yaw, col, { top: false }); pitched(denseTop, x, y + H * 0.72, z, sp - 0.3, 11.6, H * 0.28 + 1.2, yaw, ROOF[(rnd() * ROOF.length) | 0]); n++; } }
    for (const r of [s.r0 + 1, s.r1 - 1]) for (let b = s.b0; b <= s.b1; b += 14 / r / D2R) { const [x, z] = polar(r, b); if (!city.blocked(x, z, 3, { country: true }) && inSeg(s, x, z, 0)) trees.push([x, z, 3.4 + rnd() * 1.4]); }
    for (let t = 0.15; t < 1; t += 0.3) for (let f = 0.1; f < 1; f += 0.2) { const [x, z] = polar(s.r0 + t * RW, s.b0 + f * (s.b1 - s.b0)); if (inSeg(s, x, z, 0)) city.reserve(x, z, 58); }
    total += n; s.count = n; s.design = { id: 'terraces', note: 'terraced houses with red tiled roofs' }; s.layout = 'rings';
    city.labels.push({ id: 'colony' + ci, name: NAMES[ci % NAMES.length] + ' ' + SUFFIX[ci % SUFFIX.length], p: [s.x, h(s.x, s.z) + 60, s.z], cam: [s.x + 260, h(s.x, s.z) + 180, s.z + 260], minor: true, text: `A colony of about ${n} terraced houses under red tiled roofs, in curved rows along lanes that follow the ring round the city, cut by straight radial lanes, with a small green at its heart.` }); };
  sites.forEach((s, ci) => {
    if (!s.row) { organic(s, ci); return; }
    const D = DESIGNS[ci % DESIGNS.length], LY = LAYOUTS[(ci * 3 + (ci >> 3)) % LAYOUTS.length], c = [s.x, s.z], rot = s.b * D2R, W = local(c, rot), RC = PL / 2;
    // streets in local metres; centre kept for the recreation core
    const st = [], line = (pts) => st.push(pts), N = (a, b, n = 24) => { const o = []; for (let i = 0; i <= n; i++) o.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); return o; };
    const span = RC - 10, step = Math.max(42, D.depth * 2 + 18), core = 46;
    { const inv = (x, z) => { const dx = x - c[0], dz = z - c[1], cs = Math.cos(rot), sn = Math.sin(rot); return [dx * cs + dz * sn, -dx * sn + dz * cs]; };
      const v = ci % 4, gapR = [40, 48, 36, 56][v], nRad = [3, 2, 4, 1][v], rr = [];
      for (let r = s.r0 + 6; r <= s.r1 - 6; r += gapR) rr.push(r);
      rr.forEach((r, k) => { const p = []; for (let b = s.b0; b <= s.b1 + 1e-6; b += 0.5) p.push(inv(...polar(r + (v === 3 ? 6 * Math.sin((b - s.b0) * 0.6) : 0), Math.min(b, s.b1)))); line(p); });
      for (let k = 1; k <= nRad; k++) { const b = s.b0 + (s.b1 - s.b0) * k / (nRad + 1), p = []; for (let r = s.r0; r <= s.r1; r += 8) p.push(inv(...polar(r, b + (v === 2 ? (r - s.r0) / RW * 1.2 : 0)))); line(p); } }
    // keep streets inside the colony and off any road or water
    const streets = []; st.forEach((p) => { let run = []; const flush = () => { if (run.length > 2) streets.push(run); run = []; }; resample(p, 8, false).forEach(([u, v]) => { const [x, z] = W(u, v); if (shapeIn(s, x, z, 6) && !city.blocked(x, z, 4, { country: true }) && !inWater(x, z, -6)) run.push([u, v]); else flush(); }); flush(); });
    streets.forEach((p) => { const wp = resample(p.map(([u, v]) => W(u, v)), 6, false); if (wp.length > 1) roads.push(ribbon(wp, false, -3.6, 3.6, h, 0.15, LEN, { across: 1 })); });
    const segs = []; streets.forEach((p) => { for (let i = 1; i < p.length; i++) segs.push([p[i - 1], p[i]]); });
    const dStreet = (u, v) => { let b = 1e9; for (const [a, q] of segs) { const dx = q[0] - a[0], dz = q[1] - a[1], L2 = dx * dx + dz * dz || 1, t = clamp(((u - a[0]) * dx + (v - a[1]) * dz) / L2, 0, 1); b = Math.min(b, Math.hypot(u - a[0] - t * dx, v - a[1] - t * dz)); } return b; };
    // lots: along each street on both sides, facing it
    const put = D.key ? city.neighbourhoods.district(c[0], c[1], false) : null, lots = [], cell = new Map(), key2 = (u, v) => ((u / 20) | 0) + ',' + ((v / 20) | 0);
    const clash = (u, v, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cell.get((((u / 20) | 0) + i) + ',' + (((v / 20) | 0) + j)) || []) if (Math.hypot(q[0] - u, q[1] - v) < r + q[2]) return true; return false; };
    const coreC = [0, 0], coreRad = core + 6;
    for (const p of streets) { const F = frames(p, false); for (let s0 = D.gap / 2; s0 < F.len; s0 += D.gap) { let k = 0; while (k < p.length - 2 && F.S[k + 1] < s0) k++; const t = (s0 - F.S[k]) / Math.max(1e-3, F.S[k + 1] - F.S[k]), u0 = p[k][0] + (p[k + 1][0] - p[k][0]) * t, v0 = p[k][1] + (p[k + 1][1] - p[k][1]) * t, n = F.N[k];
      for (const sg of [-1, 1]) { const off = 3.6 + 3 + D.depth / 2, u = u0 + n[0] * off * sg, v = v0 + n[1] * off * sg, rr = Math.max(D.w, D.d) / 2;
        if (Math.hypot(u - coreC[0], v - coreC[1]) < coreRad + rr) continue; if (dStreet(u, v) < 3.6 + D.depth / 2 - 0.5) continue; if (clash(u, v, rr * 0.8)) continue;
        const [x, z] = W(u, v); if (!shapeIn(s, x, z, rr + 4) || onRoad(x, z, rr + 2) || inWater(x, z, -rr - 4) || city.blocked(x, z, rr, { country: true })) continue;
        if(city.inBlueCorridor(x,z,Math.hypot(D.w,D.d)/2))continue;
        lots.push([x, z, Math.atan2(n[0] * sg, n[1] * sg)]); const kk = key2(u, v); if (!cell.has(kk)) cell.set(kk, []); cell.get(kk).push([u, v, rr * 0.8]); } } }
    lots.forEach(([x, z, a]) => { // a: direction from street to lot in local frame; face the street
      const lx = -Math.sin(a), lz = -Math.cos(a), fx = lx * Math.cos(rot) - lz * Math.sin(rot), fz = lx * Math.sin(rot) + lz * Math.cos(rot), yaw = Math.atan2(fx, fz);
      if (put) put(D.key, x, z, D.w, D.d, D.ht * (0.92 + rnd() * 0.16), yaw);
      else { const y = h(x, z) - 0.2, eaves = D.ht * 0.66; walls.box(x, y, z, D.w, D.d, eaves, yaw, hex(D.wall), { sx: 4, sy: 3.4, top: false });
        if (D.code === 'villa') hipped(roofs, x, y + eaves, z, D.w + 1.4, D.d + 1.4, D.ht - eaves, yaw, D.roof); else pitched(roofs, x, y + eaves, z, D.w + 0.8, D.d + 1, D.ht - eaves, yaw, D.roof);
        city.buildings.push([x, z, Math.max(D.w, D.d) / 2, y + D.ht]); }
      if (rnd() < 0.5) trees.push([x + Math.sin(yaw) * (D.depth * 0.5 + 2.5), z + Math.cos(yaw) * (D.depth * 0.5 + 2.5), 3 + rnd() * 1.5]); });
    total += lots.length; s.count = lots.length; s.design = D; s.layout = LY;
    // recreation core: green, clubhouse, pool, courts; every third colony adds a sports hall or a cinema
    if (inSeg(s, ...W(...coreC), 62)) { const [gx, gz] = W(...coreC), gy = h(gx, gz), R0 = Math.min(coreRad - 8, 60), g = new THREE.CircleGeometry(R0, 36); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(gx + p.getX(i), gz + p.getZ(i)) + 0.12); g.translate(gx, 0, gz); greens.push(g.toNonIndexed());
      const [cx, cz] = W(coreC[0] - 18, coreC[1] - 6); rec.box(cx, h(cx, cz) - 0.2, cz, 22, 12, 5, rot, hex('#f3ece0'), { sx: 4, sy: 3.4, top: false }); pitched(recRoof, cx, h(cx, cz) + 4.8, cz, 23, 13, 3.2, rot, [0.7, 0.3, 0.18]);
      const [px, pz] = W(coreC[0] + 14, coreC[1] - 8), pg = new THREE.PlaneGeometry(18, 9); pg.rotateX(-Math.PI / 2); pg.rotateY(-rot); pg.translate(px, h(px, pz) + 0.3, pz); pools.push(pg.toNonIndexed());
      const [kx, kz] = W(coreC[0] + 4, coreC[1] + 22), kg = new THREE.PlaneGeometry(24, 11); kg.rotateX(-Math.PI / 2); kg.rotateY(-rot); kg.translate(kx, h(kx, kz) + 0.25, kz); courts.push(kg.toNonIndexed());
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; trees.push([gx + Math.cos(a) * (R0 - 5), gz + Math.sin(a) * (R0 - 5), 3.6 + rnd() * 1.6]); }
      if (ci % 3 === 1) { const [hx, hz] = W(coreC[0] - 16, coreC[1] + 26), hy = h(hx, hz); rec.box(hx, hy - 0.2, hz, 34, 22, 8, rot, hex('#e9eef0'), { sx: 4, sy: 3.4, top: false }); const bar = new THREE.CylinderGeometry(11, 11, 34, 18, 1, false, 0, Math.PI); bar.rotateZ(Math.PI / 2); bar.scale(1, 0.55, 1); bar.rotateY(-rot); bar.translate(hx, hy + 7.8, hz); courts.push(colorize(bar.toNonIndexed(), [0.2, 0.45, 0.62])); }
      if (ci % 3 === 2) { const [mx, mz] = W(coreC[0] - 20, coreC[1] + 28), my = h(mx, mz); rec.box(mx, my - 0.2, mz, 30, 24, 14, rot, hex('#2c2f3a'), { sx: 4, sy: 3.4, topCol: [0.25, 0.26, 0.3] }); const sg = new THREE.BoxGeometry(26, 2.4, 0.4); sg.rotateY(-rot); sg.translate(mx - Math.sin(rot) * 12.3, my + 11, mz + Math.cos(rot) * 12.3); glow.push(colorize(sg.toNonIndexed(), [1, 0.55, 0.3])); } }
    // trees along the segment's curved edges, and the segment kept free of fields and forest
    for (const r of [s.r0 + 2, s.r1 - 2]) for (let b = s.b0; b <= s.b1; b += 14 / r / D2R) { const [x, z] = polar(r, b); if (!city.blocked(x, z, 3, { country: true }) && inSeg(s, x, z, 0)) trees.push([x, z, 3.4 + rnd() * 1.4]); }
    for (let t = 0.15; t < 1; t += 0.3) for (let f = 0.1; f < 1; f += 0.2) { const [x, z] = polar(s.r0 + t * RW, s.b0 + f * (s.b1 - s.b0)); if (inSeg(s, x, z, 0)) city.reserve(x, z, 58); }
    const nm = NAMES[ci % NAMES.length] + ' ' + SUFFIX[ci % SUFFIX.length];
    city.labels.push({ id: 'colony' + ci, name: nm, p: [c[0], h(...c) + 70, c[1]], cam: [c[0] + 300, h(...c) + 230, c[1] + 300], minor: true, text: `A colony of ${lots.length} homes in the outer ring of the ${s.q} quadrant, all ${D.note}, on curved lanes that follow the ring round the city, cut by ${[3, 2, 4, 1][ci % 4]} straight radial lane${ci % 4 === 3 ? '' : 's'}. A green at its heart holds a clubhouse, a pool and sports courts${ci % 3 === 1 ? ', with an indoor sports hall' : ci % 3 === 2 ? ', with a cinema' : ''}.` });
  });
  /* --- two leisure parks: an amusement park and a water park, each with an arena or multiplex */
  const leisure = leisureSites.map((s) => [s.x, s.z]);
  /* --- roads between the petals: a ring road at their base, a spine up each petal, links between the rows and to the outer ring */
  const bigRoad = (pts, w = 4.6, clip = null) => { let run = []; const flush = () => { if (run.length > 2) { const rp = resample(run, 6, false); roads.push(ribbon(rp, false, -w, w, h, 0.17, LEN, { across: 1 })); for (let k = 0; k < rp.length; k += 5) { city.reserve(rp[k][0], rp[k][1], 10); if (k % 3 === 0) for (const sg of [-1, 1]) { const a = rp[Math.min(rp.length - 1, k + 1)], dx = a[0] - rp[k][0], dz = a[1] - rp[k][1], L = Math.hypot(dx, dz) || 1; trees.push([rp[k][0] - dz / L * (w + 4) * sg, rp[k][1] + dx / L * (w + 4) * sg, 3.6 + rnd() * 1.6]); } } } run = []; };
    pts.forEach(([x, z]) => { if (!city.blocked(x, z, 6, { country: true }) && !inWater(x, z, -6) && !(clip && clip(x, z))) run.push([x, z]); else flush(); }); flush(); };
  const arc = (r, a0, a1) => { const o = [], n = Math.ceil(Math.abs(a1 - a0) * D2R * r / 10); for (let i = 0; i <= n; i++) o.push(polar(r, a0 + (a1 - a0) * i / n)); return o; }, rad = (b, r0, r1) => { const o = []; for (let r = r0; r <= r1; r += 10) o.push(polar(r, b)); return o; };
  QUADS.forEach((q) => { const all = q.rows.flat().filter((s) => s.ok); if (!all.length) return; const nr = q.nr || 2, R0 = q.rb, R1 = q.rb + nr * RW + (nr - 1) * RGAP, clip = q.air ? (x, z) => nearAir(x, z, 4) : null;
    bigRoad(arc(R0 - 14, q.a0, q.a1), 5, clip); for (let k = 1; k < nr; k++) bigRoad(arc(R0 + k * (RW + RGAP) - RGAP / 2, q.a0, q.a1), 4.6, clip); bigRoad(arc(R1 + 14, q.a0, q.a1), 4.6, clip);
    const n = q.rows[0].length, step = (q.a1 - q.a0) / n; for (let k = 0; k <= n; k++) bigRoad(rad(q.a0 + step * k, R0 - 14, R1 + 14), 4.2, clip);
    // two links in to the outer ring where the ground is clear
    let made = 0; for (let b = q.a0 + 3; b <= q.a1 - 3 && made < 2; b += 1) { const line = rad(b, R.outer + 30, q.rb - 30); if (line.every(([x, z]) => !city.blocked(x, z, 8, { country: true }) && !inWater(x, z, -8))) { bigRoad(line, 5); made++; b += (q.a1 - q.a0) / 2; } } });
  leisure.forEach(([x, z], li) => { city.reserve(x, z, 175); const y = h(x, z), g = new THREE.CircleGeometry(165, 48); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(x + p.getX(i), z + p.getZ(i)) + 0.12); g.translate(x, 0, z); greens.push(g.toNonIndexed());
    if (li === 0) { // amusement park: coaster loop on trestles, small wheel, carousel, food court
      const loop = []; for (let i = 0; i <= 160; i++) { const a = i / 160 * TAU; loop.push([x + Math.cos(a) * (95 + 25 * Math.sin(3 * a)), y + 8 + 14 * (0.5 + 0.5 * Math.sin(2 * a)) + 10 * Math.max(0, Math.sin(a * 5)), z + Math.sin(a) * (70 + 20 * Math.cos(2 * a))]); }
      for (let i = 0; i < 160; i++) { const a = loop[i], b = loop[i + 1]; courts.push(colorize(limb(a, b, 0.7, 0.7, 6).toNonIndexed(), [0.85, 0.2, 0.2])); if (i % 4 === 0) courts.push(colorize(limb([a[0], h(a[0], a[2]), a[2]], a, 0.35, 0.3, 4).toNonIndexed(), [0.9, 0.9, 0.92])); }
      const wx = x - 40, wz = z + 10, wy = h(wx, wz); for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; courts.push(colorize(limb([wx, wy + 24, wz], [wx + Math.cos(a) * 20, wy + 24 + Math.sin(a) * 20, wz], 0.25, 0.25, 4).toNonIndexed(), [0.95, 0.95, 0.95])); const b = new THREE.SphereGeometry(1.3, 8, 6); b.translate(wx + Math.cos(a) * 20, wy + 24 + Math.sin(a) * 20, wz); glow.push(colorize(b.toNonIndexed(), [0.3 + 0.7 * (k % 3 === 0), 0.5 + 0.5 * (k % 3 === 1), 0.4 + 0.6 * (k % 3 === 2)])); }
      for (const sg of [-1, 1]) courts.push(colorize(limb([wx - 10, wy, wz + sg * 3], [wx, wy + 24, wz], 0.5, 0.4, 6).toNonIndexed(), [0.95, 0.95, 0.95]), colorize(limb([wx + 10, wy, wz + sg * 3], [wx, wy + 24, wz], 0.5, 0.4, 6).toNonIndexed(), [0.95, 0.95, 0.95]));
      const cx = x + 45, cz = z - 30, cy = h(cx, cz), car = new THREE.CylinderGeometry(12, 12, 6, 16); car.translate(cx, cy + 3, cz); courts.push(colorize(car.toNonIndexed(), [0.98, 0.85, 0.4])); const top = new THREE.ConeGeometry(14, 6, 16); top.translate(cx, cy + 9, cz); courts.push(colorize(top.toNonIndexed(), [0.85, 0.25, 0.3]));
      rec.box(x + 10, h(x + 10, z + 80) - 0.2, z + 80, 60, 20, 7, 0, hex('#f6e7c8'), { sx: 4, sy: 3.4, top: false }); pitched(recRoof, x + 10, h(x + 10, z + 80) + 6.8, z + 80, 62, 22, 4, 0, [0.85, 0.45, 0.2]);
      const ax = x - 10, az = z - 105, ay = h(ax, az), dome = new THREE.SphereGeometry(34, 24, 12, 0, TAU, 0, Math.PI / 2); dome.scale(1, 0.45, 1); dome.translate(ax, ay + 6, az); courts.push(colorize(dome.toNonIndexed(), [0.88, 0.9, 0.93])); rec.box(ax, ay - 0.2, az, 70, 70, 6, 0, hex('#d9dde2'), { sx: 4, sy: 3.4, top: false });
      city.labels.push({ id: 'funpark', name: 'Hirakhand Fun Park', p: [x, y + 60, z], cam: [x + 240, y + 150, z + 220], text: 'A roller coaster on white trestles, a small observation wheel, a carousel, a food hall and a domed indoor arena.' }); }
    else { // water park: pools, a lazy river and slides; multiplex and sports halls on its edge
      for (const [dx, dz, w, d] of [[-50, -30, 60, 36], [40, -40, 44, 30], [0, 40, 80, 30]]) { const pg = new THREE.PlaneGeometry(w, d); pg.rotateX(-Math.PI / 2); pg.translate(x + dx, h(x + dx, z + dz) + 0.3, z + dz); pools.push(pg.toNonIndexed()); }
      const lr = new THREE.RingGeometry(110, 118, 64); lr.rotateX(-Math.PI / 2); { const p2 = lr.attributes.position; for (let i = 0; i < p2.count; i++) p2.setY(i, h(x + p2.getX(i), z + p2.getZ(i)) + 0.3); } lr.translate(x, 0, z); pools.push(lr.toNonIndexed());
      const tx = x - 90, tz = z - 70, ty = h(tx, tz); rec.box(tx, ty - 0.2, tz, 10, 10, 22, 0, hex('#f2f2f2'), { sx: 4, sy: 3.4 });
      [[0.9, 0.3, 0.2], [0.2, 0.5, 0.9], [0.98, 0.8, 0.2]].forEach((col, k) => { const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * (4 + k) + k; pts.push([tx + Math.cos(a) * (8 + t * 30) + t * 30 * (k - 1), ty + 22 * (1 - t) + 0.5, tz + Math.sin(a) * (8 + t * 30) + t * 40]); } for (let i = 0; i < 40; i++) courts.push(colorize(limb(pts[i], pts[i + 1], 1.1, 1.1, 6).toNonIndexed(), col)); });
      const mx = x + 90, mz = z + 95, my = h(mx, mz); rec.box(mx, my - 0.2, mz, 54, 36, 16, 0, hex('#30333d'), { sx: 4, sy: 3.4, topCol: [0.25, 0.26, 0.3] }); const sg = new THREE.BoxGeometry(46, 3, 0.5); sg.translate(mx, my + 13, mz + 18.3); glow.push(colorize(sg.toNonIndexed(), [1, 0.6, 0.25]));
      const hx = x - 80, hz = z + 100, hy = h(hx, hz); rec.box(hx, hy - 0.2, hz, 48, 30, 9, 0, hex('#e9eef0'), { sx: 4, sy: 3.4, top: false }); const bar = new THREE.CylinderGeometry(15, 15, 48, 18, 1, false, 0, Math.PI); bar.rotateZ(Math.PI / 2); bar.scale(1, 0.6, 1); bar.translate(hx, hy + 8.8, hz); courts.push(colorize(bar.toNonIndexed(), [0.2, 0.45, 0.62]));
      city.labels.push({ id: 'waterpark', name: 'Hirakhand Water Park', p: [x, y + 60, z], cam: [x + 240, y + 150, z + 220], text: 'Wave and family pools, a lazy river, three coloured slides from a tower, a multiplex cinema and an indoor sports hall.' }); }
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; trees.push([x + Math.cos(a) * 158, z + Math.sin(a) * 158, 3.6 + rnd() * 2]); } });
  /* --- the school campus: one whole segment of the north-east ring, about the size of the university quarter */
  const schoolAcc = new Acc();
  if (schoolSite) { const sS = schoolSite, rot = sS.b * D2R, W = local([sS.x, sS.z], rot), ry = -rot;
    const B = (acc, u, v, w, d, H, col, o = {}) => { const [x, z] = W(u, v); acc.box(x, h(x, z) - 0.2, z, w, d, H, ry, hex(col), Object.assign({ sx: 4, sy: 3.6 }, o)); return [x, z]; };
    const flat = (u, v, w, d, lift, col, list = courts) => { const g = new THREE.PlaneGeometry(w, d, Math.ceil(w / 16), Math.ceil(d / 16)); g.rotateX(-Math.PI / 2); g.rotateY(ry); const [x, z] = W(u, v); g.translate(x, 0, z); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)) + lift); g.computeVertexNormals(); list.push(list === courts ? colorize(g.toNonIndexed(), col) : g.toNonIndexed()); };
    const solid = (geo, u, v, y, col) => { geo.rotateY(ry); const [x, z] = W(u, v); geo.translate(x, h(x, z) + y, z); courts.push(colorize(geo.toNonIndexed(), col)); };
    // front: paved forecourt, gate and two bays of yellow school buses along the ring road
    flat(0, 136, 150, 26, 0.22, [0.8, 0.77, 0.7]);
    for (const sg of [-1, 1]) { B(rec, sg * 14, 150, 3, 3, 7.5, '#efe8dc'); flat(sg * 112, 130, 84, 34, 0.2, [0.27, 0.28, 0.3]);
      for (let k = 0; k < 7; k++) { const u = sg * (80 + k * 10.5); solid(new THREE.BoxGeometry(2.7, 3, 11.5), u, 130, 0.6, [0.96, 0.72, 0.08]); solid(new THREE.BoxGeometry(2.8, 0.25, 11.6), u, 130, 3.6, [0.95, 0.95, 0.93]); } }
    solid(new THREE.BoxGeometry(32, 2.2, 3.4), 0, 150, 7.5, [0.72, 0.34, 0.2]);
    // three schools round courtyards: primary, middle and senior, rising a storey each
    [[-110, '#f4dd96', 2, [0.86, 0.48, 0.22]], [0, '#f2e9d8', 3, [0.72, 0.32, 0.2]], [110, '#e8d3c2', 4, [0.42, 0.6, 0.5]]].forEach(([u, col, fl, roof]) => { const S = 74, t = 13, H = fl * 3.9 + 0.8, o = { topAcc: recRoof, topCol: roof };
      B(schoolAcc, u, 65 + (S - t) / 2, S, t, H, col, o); B(schoolAcc, u, 65 - (S - t) / 2, S, t, H, col, o); B(schoolAcc, u - (S - t) / 2, 65, t, S - 2 * t, H, col, o); B(schoolAcc, u + (S - t) / 2, 65, t, S - 2 * t, H, col, o);
      flat(u, 65, S - 2 * t - 2, S - 2 * t - 2, 0.18, null, greens); const [cx, cz] = W(u, 65); trees.push([cx, cz, 4.2]); for (const [a, b] of [[-14, -14], [14, 14], [-14, 14], [14, -14]]) { const [x, z] = W(u + a, 65 + b); trees.push([x, z, 2.6]); } });
    // a covered walkway in front of the schools
    solid(new THREE.BoxGeometry(300, 0.5, 5.5), 0, 108, 3.6, [0.86, 0.86, 0.84]); for (let u = -148; u <= 148; u += 12) for (const dv of [-2.4, 2.4]) solid(new THREE.BoxGeometry(0.35, 3.6, 0.35), u, 108 + dv, 1.8, [0.6, 0.6, 0.62]);
    // behind them: an auditorium under a barrel roof, a round library and a science block with solar panels
    B(schoolAcc, -110, 2, 50, 34, 10, '#ecdcc8', { top: false }); { const g = new THREE.CylinderGeometry(17, 17, 50, 20, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.scale(1, 0.5, 1); solid(g, -110, 2, 9.8, [0.55, 0.62, 0.68]); }
    { const g = new THREE.CylinderGeometry(17, 17, 11, 28); solid(g, 0, 2, 5.3, [0.93, 0.9, 0.84]); const d = new THREE.SphereGeometry(17.5, 28, 10, 0, TAU, 0, Math.PI / 2); d.scale(1, 0.42, 1); solid(d, 0, 2, 10.8, [0.4, 0.56, 0.62]); }
    B(schoolAcc, 110, 2, 74, 20, 12.5, '#eef0ee', { topAcc: recRoof, topCol: [0.78, 0.78, 0.76] }); for (let k = -3; k <= 3; k++) solid(new THREE.BoxGeometry(8, 0.3, 14), 110 + k * 10, 2, 13, [0.16, 0.22, 0.4]);
    // sports: a 400 m track round a football pitch, a covered stand, four courts, a pool and boarding houses on both flanks
    { const L = 84.4, R1 = 36.5, R2 = 36.5 + 9.8, oval = (Rr) => { const sh = new THREE.Path(); sh.absarc(L / 2, 0, Rr, -Math.PI / 2, Math.PI / 2, false); sh.absarc(-L / 2, 0, Rr, Math.PI / 2, Math.PI * 1.5, false); return sh; };
      const outer = new THREE.Shape(oval(R2).getPoints(40)), inner = new THREE.Path(oval(R1).getPoints(40)); outer.holes.push(inner);
      const g = new THREE.ShapeGeometry(outer, 6); g.rotateX(-Math.PI / 2); g.rotateY(ry); const [x, z] = W(-55, -95); g.translate(x, 0, z); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)) + 0.24); g.computeVertexNormals(); courts.push(colorize(g.toNonIndexed(), [0.68, 0.3, 0.22]));
      flat(-55, -95, 104, 68, 0.2, null, greens); flat(-55, -95, 0.6, 66, 0.26, [0.95, 0.95, 0.95]);
      B(schoolAcc, -55, -36, 64, 8, 5.5, '#dfe2e4', { topAcc: recRoof, topCol: [0.3, 0.45, 0.6] }); }
    for (let i = 0; i < 4; i++) { const u = 78 + (i % 2) * 34, v = -62 - (i >> 1) * 22; flat(u, v, 32, 19, 0.2, [0.3, 0.5, 0.58]); flat(u, v, 28, 15, 0.24, [0.22, 0.42, 0.7]); }
    flat(95, -125, 34, 20, 0.2, [0.86, 0.85, 0.8]); flat(95, -125, 25, 12.5, 0.3, null, pools);
    for (const sg of [-1, 1]) { B(schoolAcc, sg * 168, -28, 18, 74, 12.5, '#f1e6d4', { top: false }); const [x, z] = W(sg * 168, -28); pitched(recRoof, x, h(x, z) + 12.3, z, 75, 19, 4, ry + Math.PI / 2, [0.7, 0.3, 0.18]); }
    // trees round the edge and along the walks; the whole segment kept clear
    for (const r of [sS.r0 + 4, sS.r1 - 4]) for (let b = sS.b0; b <= sS.b1; b += 11 / r / D2R) { const [x, z] = polar(r, b); if (!city.blocked(x, z, 3, { country: true }) && inSeg(sS, x, z, 0)) trees.push([x, z, 3.4 + rnd() * 1.4]); }
    for (const b of [sS.b0, sS.b1]) for (let r = sS.r0 + 10; r <= sS.r1 - 10; r += 11) { const [x, z] = polar(r, b + (b === sS.b0 ? 0.3 : -0.3)); if (!city.blocked(x, z, 3, { country: true })) trees.push([x, z, 3.4 + rnd() * 1.4]); }
    for (let u = -150; u <= 150; u += 14) { const [x, z] = W(u, 116); trees.push([x, z, 3 + rnd()]); }
    for (let t = 0.1; t < 1; t += 0.2) for (let f = 0.1; f < 1; f += 0.2) { const [x, z] = polar(sS.r0 + t * RW, sS.b0 + f * (sS.b1 - sS.b0)); city.reserve(x, z, 42); }
    city.school = { x: sS.x, z: sS.z, area: Math.round(0.5 * (sS.b1 - sS.b0) * D2R * (sS.r1 ** 2 - sS.r0 ** 2)) };
    city.labels.push({ id: 'school', name: 'Hirakhand School Campus', or: 'ବିଦ୍ୟାଳୟ', p: [sS.x, h(sS.x, sS.z) + 70, sS.z], cam: [sS.x + 260, h(sS.x, sS.z) + 220, sS.z + 300], text: 'A school campus about the size of the university quarter, on ground that was farmland by the airport: primary, middle and senior schools round shaded courtyards, an auditorium, a round library, a science block with solar panels, boarding houses, a 400 m track round a football pitch, four courts, a pool and two bays of yellow school buses.' }); }
  /* --- meshes */
  const add = (geo, m, sh = true) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = sh && Q.shadows; mesh.receiveShadow = Q.shadows; scene.add(mesh); return mesh; };
  const strip = (g, keep) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); return g; };
  if (roads.length) add(mergeGeometries(roads.map((g) => g.index ? g.toNonIndexed() : g)), new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false);
  if (dense.count) add(dense.geometry(), mats.house || mats.resFacade); if (denseTop.count) add(denseTop.geometry(), mats.house || mats.roof);
  if (walls.count) add(walls.geometry(), mats.house || mats.resFacade); if (roofs.count) add(roofs.geometry(), mats.house || mats.roof); if (rec.count) add(rec.geometry(), mats.civic || mats.resFacade); if (schoolAcc.count) add(schoolAcc.geometry(), mats.civic || mats.resFacade); if (recRoof.count) add(recRoof.geometry(), mats.house || mats.roof);
  if (greens.length) add(mergeGeometries(greens.map((g) => strip(g, ['position', 'normal']))), new THREE.MeshStandardMaterial({ color: 0x6f9a4a, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), false);
  if (pools.length) add(mergeGeometries(pools.map((g) => strip(g, ['position', 'normal']))), new THREE.MeshStandardMaterial({ color: 0x36a7c9, metalness: 0.3, roughness: 0.1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), false);
  if (courts.length) add(mergeGeometries(courts.map((g) => strip(g.attributes.color ? g : colorize(g, [0.36, 0.6, 0.42], true), ['position', 'normal', 'color']))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  if (glow.length) { const gm = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.4 }); add(mergeGeometries(glow.map((g) => strip(g, ['position', 'normal', 'color']))), gm, false); city.nightHooks.push((n) => { gm.emissiveIntensity = 0.15 + 1.4 * n; }); }
  if (trees.length) { const g = canopyGeometry('round'), im = new THREE.InstancedMesh(g, mats.tree, trees.length), tg = new THREE.CylinderGeometry(0.16, 0.24, 1, 5); tg.translate(0, 0.5, 0); const tr = new THREE.InstancedMesh(tg, mats.trunk, trees.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    trees.forEach(([x, z, s], i) => { const y = h(x, z); m4.compose(v.set(x, y + s * 1.3, z), q, sc.setScalar(s)); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHSL(0.25 + rnd() * 0.08, 0.45, 0.28 + rnd() * 0.1)); m4.compose(v.set(x, y - 0.2, z), q, sc.set(s * 0.6, s * 1.2, s * 0.6)); tr.setMatrixAt(i, m4); });
    im.castShadow = Q.shadows && lvl !== 'low'; scene.add(im, tr); city.treeCount = (city.treeCount || 0) + trees.length; }
  city.colonies = { sites, total, leisure };
  if (sites.length) city.labels.push({ id: 'colonies', name: 'Colonies round the city', p: [sites[0].x, h(sites[0].x, sites[0].z) + 90, sites[0].z], cam: [sites[0].x + 500, 420, sites[0].z + 500], text: `${sites.length} colonies with about ${total} homes sit in rings of segments in the north-west, south-east and north-east, beyond the townships, joined by ring roads and radial avenues and lined with trees. The inner ring holds terraced houses under red tiled roofs; each outer colony uses one building design. Two leisure parks hold an amusement park and a water park, and the north-east ring by the airport holds the school campus.` });
}

/* ================================================================ university and health quarter, filled in
   The eastern sector between the first and third ring roads: the university to the north of the east boulevard
   (courtyard faculties, hostels, labs, a library drum, a playing field) and health to the south (a medical college,
   nursing hostels, a specialty hospital, clinics, a diagnostics centre), with surface car parks full of cars and a
   multi-storey car park. */
function buildCampusFill(city, Q) {
  const { scene, ground, mats } = city, h = ground.h, rnd = rng(4417);
  const brick = new Acc(), office = new Acc(), white = new Acc(), roofT = new Acc(), roofG = new Acc(), slabs = new Acc(), asphalt = [], stripes = [], greens = [], drums = [], cars = [], pads = [];
  const ROWS = [768, 845, 945, 1012], placed = [];
  const SEQ = { uni: [['court', 'hostel', 'lot', 'court', 'hostel'], ['lot', 'court', 'lab', 'lot', 'court'], ['library', 'lot', 'lab', 'field', 'lab'], ['hostel', 'lot', 'hostel', 'lab', 'lot'], ['lab', 'hostel', 'lot', 'court', 'hostel']],
    med: [['medcol', 'lot', 'hostelM', 'medcol', 'mlcp'], ['hostelM', 'medcol', 'lot', 'clinic', 'lot'], ['clinic', 'lot', 'tower', 'drum', 'lot'], ['lot', 'clinic', 'lot', 'clinic', 'tower'], ['clinic', 'hostelM', 'lot', 'clinic', 'lot']] };
  const LIM = { uni: [CAMPUS.a0 + 1.5, 90], med: [90, CAMPUS.a1 - 1.5] };
  const free = (x, z, r) => !onRoad(x, z, r + 2) && !city.blocked(x, z, r, { campus: true }) && !placed.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r + 1) && !(city.buildings || []).some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r + 4);
  const lot = (x, z, ry, W = 54, D = 30) => { const y = h(x, z) + 0.12, g = new THREE.PlaneGeometry(W, D); g.rotateX(-Math.PI / 2); g.rotateY(ry); g.translate(x, y, z); asphalt.push(g);
    const c = Math.cos(ry), s = Math.sin(ry), P = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    for (const side of [-1, 1]) for (let u = -W / 2 + 2; u <= W / 2 - 2; u += 2.6) { const [sx, sz] = P(u, side * D / 4), b = new THREE.BoxGeometry(0.15, 0.05, 5.2); b.rotateY(ry); b.translate(sx, y + 0.06, sz); stripes.push(b.toNonIndexed());
      if (u < W / 2 - 3 && rnd() < 0.78) { const [cx, cz] = P(u + 1.3, side * D / 4 + side * 0.3); cars.push([cx, y + 0.05, cz, ry + (side > 0 ? 0 : Math.PI)]); } } };
  const court = (acc, roof, x, z, ry, S = 50, Hh = 14) => { const y = h(x, z) - 0.2, c = Math.cos(ry), s = Math.sin(ry), o = { sx: 4, sy: 3.9, topAcc: roof, topCol: [0.75, 0.42, 0.3] };
    acc.box(x + s * (S / 2 - 6), y, z + c * (S / 2 - 6), S, 12, Hh, ry, hex('#ffffff'), o); acc.box(x - s * (S / 2 - 6), y, z - c * (S / 2 - 6), S, 12, Hh, ry, hex('#ffffff'), o);
    acc.box(x + c * (S / 2 - 6), y, z - s * (S / 2 - 6), 12, S - 24, Hh, ry, hex('#ffffff'), o); acc.box(x - c * (S / 2 - 6), y, z + s * (S / 2 - 6), 12, S - 24, Hh, ry, hex('#ffffff'), o);
    const g = new THREE.PlaneGeometry(S - 26, S - 26); g.rotateX(-Math.PI / 2); g.rotateY(ry); g.translate(x, h(x, z) + 0.15, z); greens.push(g); };
  let nB = 0, nLots = 0;
  for (const side of ['uni', 'med']) ROWS.forEach((r, ri) => { const seq = SEQ[side][ri], [a0, a1] = LIM[side], step = 60 / r / D2R; let k = 0;
    for (let a = a0 + step / 2; a < a1 - step / 2 + 0.01; a += step) { if (Math.abs(angDiff(a, 90)) * D2R * r < BLVD_W / 2 + 30) continue; if (side === 'med' && r > 900 && Math.abs(angDiff(a, 99)) * D2R * r < 85) continue;
      const kind = seq[k++ % seq.length], [x, z] = polar(r, a), ry = Math.PI - a * D2R, y = h(x, z) - 0.2, rad = kind === 'lot' ? 27 : kind === 'field' ? 30 : 26;
      if (!free(x, z, rad)) continue; placed.push([x, z, rad]); city.reserve(x, z, rad); nB++;
      if (kind === 'court') court(brick, roofT, x, z, ry, 52, 13 + (rnd() * 3 | 0) * 3.9);
      else if (kind === 'medcol') court(white, roofG, x, z, ry, 52, 17);
      else if (kind === 'hostel' || kind === 'hostelM') { for (const d of [-11, 11]) { const c = Math.cos(ry), s = Math.sin(ry); (kind === 'hostel' ? brick : white).box(x + s * d, y, z + c * d, 50, 12, 19.6, ry, hex('#ffffff'), { sx: 4, sy: 3.3, topAcc: kind === 'hostel' ? roofT : roofG, topCol: kind === 'hostel' ? [0.74, 0.4, 0.28] : [0.42, 0.62, 0.48] }); } }
      else if (kind === 'lab') { office.box(x, y, z, 50, 28, 15, ry, hex('#ffffff'), { sx: 4, sy: 3.8, topAcc: roofG, topCol: [0.8, 0.8, 0.78] }); for (let i = -2; i <= 2; i++) { const c = Math.cos(ry), s = Math.sin(ry); roofG.box(x + c * i * 9, y + 15, z - s * i * 9, 3, 18, 2.4, ry, [0.55, 0.58, 0.6]); } }
      else if (kind === 'library') { const d = new THREE.CylinderGeometry(21, 22, 16, 32); d.translate(x, y + 8, z); drums.push(d.toNonIndexed()); const dm = new THREE.SphereGeometry(15, 24, 10, 0, TAU, 0, Math.PI / 2); dm.scale(1, 0.55, 1); dm.translate(x, y + 16, z); drums.push(dm.toNonIndexed()); for (let i = 0; i < 12; i++) { const t = i / 12 * TAU; brick.box(x + Math.cos(t) * 23, y, z + Math.sin(t) * 23, 1.4, 1.4, 14, 0, hex('#ffffff'), { sx: 4, sy: 4, top: false }); } }
      else if (kind === 'field') { const g = new THREE.PlaneGeometry(64, 44); g.rotateX(-Math.PI / 2); g.rotateY(ry); g.translate(x, h(x, z) + 0.15, z); greens.push(g); const t = new THREE.RingGeometry(24, 28, 40); t.rotateX(-Math.PI / 2); t.scale(1.25, 1, 0.85); t.rotateY(ry); t.translate(x, h(x, z) + 0.2, z); asphalt.push(colorize(t.toNonIndexed(), [0.7, 0.33, 0.25], true)); }
      else if (kind === 'clinic') { white.box(x, y, z, 44, 24, 11, ry, hex('#ffffff'), { sx: 4, sy: 3.6, topAcc: roofG, topCol: [0.42, 0.62, 0.48] }); const c = Math.cos(ry), s = Math.sin(ry); white.box(x - s * 16, y, z - c * 16, 14, 6, 4.5, ry, hex('#ffffff'), { sx: 4, sy: 3.6, topAcc: roofG, topCol: [0.9, 0.9, 0.9] }); }
      else if (kind === 'tower') { office.box(x, y, z, 34, 26, 44, ry, hex('#ffffff'), { sx: 4, sy: 3.6, topAcc: roofG, topCol: [0.8, 0.8, 0.8] }); white.box(x, y, z, 50, 40, 9, ry, hex('#ffffff'), { sx: 4, sy: 3.6, topAcc: roofG, topCol: [0.42, 0.62, 0.48] }); const p = new THREE.CircleGeometry(7, 24); p.rotateX(-Math.PI / 2); p.translate(x, y + 44.3, z); pads.push(p); }
      else if (kind === 'drum') { const d = new THREE.CylinderGeometry(17, 17, 12, 32); d.translate(x, y + 6, z); drums.push(colorize(d.toNonIndexed(), [0.92, 0.95, 0.96], true)); }
      else if (kind === 'mlcp') { const c = Math.cos(ry), s = Math.sin(ry); for (let l = 0; l < 5; l++) { slabs.box(x, y + l * 3.2, z, 52, 34, 0.5, ry, [0.74, 0.74, 0.72]); if (l) for (let i = 0; i < 14; i++) { const u = -24 + i * 3.6, v = (i % 2 ? 9 : -9); if (rnd() < 0.7) cars.push([x + u * c + v * s, y + l * 3.2 + 0.5, z - u * s + v * c, ry + Math.PI / 2]); } }
        for (const u of [-25, -8, 8, 25]) for (const v of [-16, 0, 16]) slabs.box(x + u * c + v * s, y, z - u * s + v * c, 0.8, 0.8, 16, ry, [0.7, 0.7, 0.68]); slabs.box(x, y + 15.6, z, 52, 34, 0.4, ry, [0.6, 0.62, 0.6]); }
      if (kind === 'lot') { lot(x, z, ry); nLots++; }
      else if (kind !== 'field' && kind !== 'mlcp') { // a small car park beside each building, on the side away from the ring road
        const off = 40, [px, pz] = [x + Math.sin(a * D2R) * 0 + Math.cos(ry) * 0, z]; void px; void pz; void off; } } });
  // a car park in front of the existing teaching hospital and an ambulance bay
  { const [hx, hz] = polar(985, 99), ry = Math.PI - 99 * D2R; for (const da of [-6.2, 6.2]) { const [x, z] = polar(985, 99 + da); if (free(x, z, 26)) { lot(x, z, ry, 46, 30); placed.push([x, z, 26]); city.reserve(x, z, 26); nLots++; } } void hx; void hz; }
  /* --- meshes */
  const add = (geo, m, sh = true) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = sh && Q.shadows; mesh.receiveShadow = Q.shadows; scene.add(mesh); return mesh; };
  const strip = (g, keep) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); return g; };
  if (brick.count) add(brick.geometry(), mats.brickFacade || mats.resFacade); if (white.count) add(white.geometry(), mats.civic || mats.resFacade); if (office.count) add(office.geometry(), mats.officeFacade || mats.resFacade);
  if (roofT.count) add(roofT.geometry(), mats.roofTerracotta || mats.roof); if (roofG.count) add(roofG.geometry(), mats.house || mats.roof); if (slabs.count) add(slabs.geometry(), mats.house || mats.concrete);
  if (asphalt.length) add(mergeGeometries(asphalt.map((g) => strip(g.attributes.color ? g : colorize(strip(g, ['position', 'normal']), [0.22, 0.23, 0.25], true), ['position', 'normal', 'color']))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false);
  if (stripes.length) add(mergeGeometries(stripes.map((g) => strip(g, ['position', 'normal']))), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }), false);
  if (greens.length) add(mergeGeometries(greens.map((g) => strip(g, ['position', 'normal']))), new THREE.MeshStandardMaterial({ color: 0x6f9a4a, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), false);
  if (drums.length) add(mergeGeometries(drums.map((g) => strip(g.attributes.color ? g : colorize(strip(g, ['position', 'normal']), [0.78, 0.45, 0.32], true), ['position', 'normal', 'color']))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  if (pads.length) { const m = add(mergeGeometries(pads.map((g) => strip(g, ['position', 'normal']))), mats.helipad || new THREE.MeshStandardMaterial({ color: 0x3a3f44 }), false); m.material.side = THREE.DoubleSide; }
  if (cars.length) { const P = [], c = (g, col) => colorize(g.index ? g.toNonIndexed() : g, col); const b = new THREE.BoxGeometry(1.8, 0.8, 4.3); b.translate(0, 0.65, 0); P.push(c(b, [1, 1, 1])); const t = new THREE.BoxGeometry(1.6, 0.6, 2.2); t.translate(0, 1.35, -0.2); P.push(c(t, [0.6, 0.65, 0.7]));
    const im = new THREE.InstancedMesh(mergeGeometries(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }), cars.length), CL = ['#f4f4f4', '#c9ccd0', '#2b2f36', '#a3242a', '#2a4f8f', '#8a8d91', '#e8e1d0', '#3c6b4d'].map((x) => new THREE.Color(x));
    cars.forEach(([x, y, z, yaw], i) => { setYaw(im.instanceMatrix.array, i, x, y, z, yaw); im.setColorAt(i, CL[(rnd() * CL.length) | 0]); }); im.castShadow = Q.shadows; scene.add(im); }
  city.campusFill = { buildings: nB - nLots, lots: nLots, cars: cars.length };
}

function buildTrees(city, Q) {
  const { scene, ground, rnd } = city, h = ground.h, list = { round: [], tall: [], wide: [], palm: [] };
  const free = (x, z, m = 2) => !onRoad(x, z, m) && !inWater(x, z, -6) && !city.blocked(x, z, 1, { trees: true });
  const put = (kind, x, z, s) => !crossCorridor(x,z,4)&&!city.inPavilion?.(x,z,5)&&!inLake(x,z,4) && list[kind].push([x, z, s]);
  const greens = ['#4d7a35', '#5b8a3a', '#3f6e30', '#6a9440', '#557f2e', '#7a9a45', '#45703a'].map((c) => new THREE.Color(c));
  for(const pts of city.access){
    const F=frames(pts,false);
    for(let i=4;i<pts.length-4;i+=3){
      for(const side of [-1,1]){
        const x=pts[i][0]+side*F.N[i][0]*17,z=pts[i][1]+side*F.N[i][1]*17;
        if(!onRoad(x,z,4)&&distToPolyline(x,z,AIRRAIL())>10&&distToPolyline(x,z,BULLET())>10)put('round',x,z,4.4);
      }
    }
  }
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
  for (let k = 0; k < 4; k++) for (let r = R.plaza + 10; r < R.garden; r += 14) for (const sd of [-1, 1]) { const a = k * 90 + sd * (27 / r) / D2R, [x, z] = polar(r, a); if (!city.blocked(x, z, 2, { trees: true })) put('tall', x, z, 4.6); }
  // riverfront promenade
  { const C = CORRIDOR(), F = frames(C, false); for (let i = 0; i < C.length; i += 1) for (const sd of [-1, 1]) { const o = sd * (RIVER_HALF + 22 + (i % 2) * 14), x = C[i][0] + F.N[i][0] * o, z = C[i][1] + F.N[i][1] * o; if (free(x, z, 3)) put(i % 5 === 0 ? 'palm' : 'round', x, z, 4 + rnd() * 1.5); } }
  // neighbourhood pocket trees between buildings
  for (let i = 0; i < (Q.low ? 1200 : 2600); i++) { const r = R.inner + 30 + rnd() * (R.outer - R.inner - 50), a = rnd() * 360, [x, z] = polar(r, a); if (!free(x, z, 4)) continue; if (city.buildings.some((b) => Math.abs(b[0] - x) < b[2] + 3 && Math.abs(b[1] - z) < b[2] + 3)) continue; put('round', x, z, 3 + rnd() * 2); }
  // countryside: groves around villages, field trees and palmyra palms along the bunds
  for(const [type,x,z,size] of city.farmTrees)put(type,x,z,size);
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
  city.treeCount = totalTrunks + list.palm.length + (city.courtPalms || 0);
}

function buildLamps(city, Q) {
  const { scene, ground } = city, h = ground.h, pts = [];
  const along = (pts2, closed, off, every) => { const F = frames(pts2, closed); let nx = 0; for (let i = 0; i < pts2.length; i++) { if (F.S[i] < nx) continue; nx = F.S[i] + every; for (const sd of [-1, 1]) { const x = pts2[i][0] + F.N[i][0] * sd * off, z = pts2[i][1] + F.N[i][1] * sd * off; if (!inWater(x, z, -12) && city.nearTrack(x, z) > 14.5) pts.push([x, z, Math.atan2(-F.N[i][0] * sd, -F.N[i][1] * sd)]); } } };
  RINGS.forEach((g) => along(ringPts(g.r, 6), true, g.w / 2 + 1.2, g.id === 'outer' || g.id === 'inner' ? 34 : 46));
  for (let k = 0; k < 12; k++) for (let i = 0; i < 4; i++) { const a = RINGS[i], b = RINGS[i + 1]; along(resample([polar(a.r + a.w / 2 + 8, k * 30), polar(b.r - b.w / 2 - 8, k * 30)], 6, false), false, BLVD_W / 2 + 1.2, 34); }
  HIGHWAYS.forEach((hw) => along(hw.road, false, HWY_W / 2 + 1.2, 52));
  city.access.forEach(pts=>along(pts.slice(2,-2),false,8.5,34));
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
/* ================================================================ rendering upgrades
   Normal maps made from the existing stone, laterite, paving and roof textures; a leaf texture for tree canopies;
   water with waves, depth colour from the real lake bed and a planar mirror; screen-space ambient occlusion and
   sun shafts; a film-style grade; spray and a stepped waterfall. Heavier effects follow the graphics level:
   fx 0 = Low/Medium, 1 = High, 2 = Ultra. */
function fxLevel(Q) { return Q.level === 'ultra' ? 2 : Q.level === 'high' ? 1 : 0; }
function normalFromTex(tex, strength = 2.2) {
  const src = tex.image, w = src.width, hh = src.height, d = src.getContext('2d').getImageData(0, 0, w, hh).data, L = new Float32Array(w * hh);
  for (let i = 0; i < w * hh; i++) L[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; const g = cv.getContext('2d'), img = g.createImageData(w, hh), at = (x, y) => L[((y + hh) % hh) * w + ((x + w) % w)];
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), k = (y * w + x) * 4;
    img.data[k] = 128 - dx / l * 127; img.data[k + 1] = 128 + dy / l * 127; img.data[k + 2] = 128 + 127 / l; img.data[k + 3] = 255; }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.copy(tex.repeat); t.offset.copy(tex.offset); t.anisotropy = tex.anisotropy; return t;
}
function leafTexture() { const r = rng(4242);
  return canvasTex(256, 256, (g) => { g.fillStyle = '#c8cfc2'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { const x = r() * 256, y = r() * 256, a = r() * TAU, s = 4 + r() * 7, v = 120 + r() * 120 | 0; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${v},${v + 12},${v - 8})`; g.beginPath(); g.ellipse(0, 0, s, s * 0.42, 0, 0, TAU); g.fill(); g.restore(); }
    for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(255,255,240,.35)'; g.fillRect(r() * 256, r() * 256, 2, 2); } }); }
function upgradeSurfaces(city) {
  const { scene, T, mats: M } = city, maps = new Map();
  for (const k of ['stone', 'laterite', 'paving', 'granite', 'roof', 'cycle']) if (T[k] && T[k].image) maps.set(T[k], normalFromTex(T[k], k === 'roof' ? 1.4 : 2.4));
  const leaf = leafTexture(); leaf.repeat.set(2, 2); const leafN = normalFromTex(leaf, 3);
  M.tree.map = leaf; M.tree.normalMap = leafN; M.tree.normalScale = new THREE.Vector2(0.9, 0.9); M.tree.needsUpdate = true;
  if (T.groundDetail && M.terrain && !M.terrain.normalMap) { M.terrain.normalMap = normalFromTex(T.groundDetail, 1.6); M.terrain.normalMap.repeat.set(220, 220); M.terrain.normalScale = new THREE.Vector2(0.45, 0.45); M.terrain.needsUpdate = true; }
  const seen = new Set();
  scene.traverse((o) => { const list = Array.isArray(o.material) ? o.material : [o.material]; for (const m of list) { if (!m || seen.has(m) || !m.isMeshStandardMaterial) continue; seen.add(m);
    if (m.map && maps.has(m.map) && !m.normalMap) { m.normalMap = maps.get(m.map); m.normalScale = new THREE.Vector2(0.8, 0.8); m.needsUpdate = true; }
    if (m.metalness >= 0.45 && m.roughness <= 0.35) m.envMapIntensity = Math.max(m.envMapIntensity || 1, 1.5); } });
}
/* Water: gentle waves on the surface, two ripple layers drifting against each other, colour from the depth of the
   real lake bed (light over the shallows with a little foam at the edge, dark over deep water), and, on High and
   Ultra, a mirror image of the city about the lake's level. */
// Wakes and ripples on the water: each moving boat leaves a Kelvin wake (two foam arms at about 19 degrees, a
// churned trail behind the stern, transverse waves between the arms and a bow wave), and scattered rings spread and
// fade across open water.
const WAKE_GLSL = `
uniform vec4 wBoats[24]; uniform float wBoatN;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wakeField(vec2 p, out vec2 wn) { float f = 0.0; wn = vec2(0.0);
  for (int i = 0; i < 24; i++) { if (float(i) >= wBoatN) break; vec4 b = wBoats[i]; float sp = length(b.zw); if (sp < 0.05) continue; vec2 dir = b.zw / sp, d = p - b.xy; float along = -dot(d, dir); if (along < -14.0 || along > 190.0) continue;
    vec2 side = vec2(-dir.y, dir.x); float lat = dot(d, side), al = max(along, 0.0), edge = abs(lat) - (al * 0.36 + 2.6), fade = exp(-al / (55.0 * sp + 12.0)) * sp;
    float arms = exp(-edge * edge / (1.2 + al * 0.05)) * step(-2.0, along), inside = smoothstep(1.0, -3.0, edge) * step(0.0, along);
    float trail = exp(-lat * lat / (2.4 + al * 0.05)) * exp(-al / 34.0) * step(-3.0, along), bow = exp(-(along + 7.0) * (along + 7.0) / 9.0) * exp(-lat * lat / 7.0);
    f += (arms * (0.8 + 0.2 * sin(al * 0.45 - wTime * 3.0)) * 0.75 + trail * (0.7 + 0.3 * sin(al * 1.7 - wTime * 7.0)) + bow * 0.5) * fade;
    wn += (side * sign(lat) * arms * sin(edge * 2.0 - wTime * 6.0) * 0.9 + dir * inside * sin(al * 0.62 - wTime * 4.0) * 0.45) * fade; }
  return f; }
void rippleRings(vec2 p, out vec2 rn) { rn = vec2(0.0);
  for (int j = 0; j < 2; j++) { float S = j == 0 ? 26.0 : 41.0, off = float(j) * 7.3; vec2 q = p / S + off, cell = floor(q); float hs = wHash(cell); if (hs < 0.5) continue;
    vec2 c = (cell + 0.25 + 0.5 * vec2(wHash(cell + 3.1), wHash(cell + 7.7)) - off) * S; float t = fract(wTime * (0.16 + 0.1 * hs) + hs * 9.0); vec2 d = p - c; float r = length(d) + 0.001, R = t * S * 0.45;
    rn += d / r * sin((r - R) * 2.6) * exp(-abs(r - R) * 0.8) * (1.0 - t) * 0.5; } }
`;
function upgradeWater(city, fx) {
  const { scene, ground, T } = city, n = ground.n, half = ground.half, src = ground.carved || ground.g, data = new Uint16Array(n * n);
  for (let i = 0; i < n * n; i++) data[i] = THREE.DataUtils.toHalfFloat(src[i]);
  const hm = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType); hm.magFilter = hm.minFilter = THREE.LinearFilter; hm.needsUpdate = true;
  const NB = 24, boatsU = []; for (let i = 0; i < NB; i++) boatsU.push(new THREE.Vector4());
  const U = { wTime: { value: 0 }, wHeight: { value: hm }, wN: { value: n }, wHalf: { value: half }, wRefl: { value: null }, wReflMat: { value: new THREE.Matrix4() }, wReflAmt: { value: 0 }, wPlaneY: { value: 0 }, wBoats: { value: boatsU }, wBoatN: { value: 0 } };
  // each frame the water gets the moving boats nearest the camera, for their wakes
  const pool = []; city.waterU = U; city.movers.push(() => { U.wTime.value = city.time; pool.length = 0; const cx = city.camera.position.x, cz = city.camera.position.z;
    for (const src of city.wakeSrc) for (let k = 0; k < src.n; k++) { const o = k * 4, sp = Math.hypot(src.a[o + 2], src.a[o + 3]); if (sp < 0.08) continue; pool.push([(src.a[o] - cx) ** 2 + (src.a[o + 1] - cz) ** 2, src, o]); }
    pool.sort((p, q) => p[0] - q[0]); const m = Math.min(NB, pool.length); for (let i = 0; i < m; i++) { const [, src, o] = pool[i]; boatsU[i].set(src.a[o], src.a[o + 1], src.a[o + 2], src.a[o + 3]); } U.wBoatN.value = m; });
  const mats = new Set(); scene.traverse((o) => { const m = o.material; if (m && !Array.isArray(m) && m.isMeshStandardMaterial && m.normalMap === T.water) mats.add(m); });
  mats.forEach((m) => { const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
    m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform float wTime; uniform mat4 wReflMat; varying vec3 vWPos; varying vec4 vRefl;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec4 wq = modelMatrix * vec4(position, 1.0); transformed.y += 0.06 * (sin(wq.x * 0.09 + wTime * 1.3) + sin(wq.z * 0.13 - wTime * 1.05) + 0.6 * sin((wq.x + wq.z) * 0.27 + wTime * 2.1)); }`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vRefl = wReflMat * vec4(vWPos, 1.0);`);
      sh.fragmentShader = 'uniform float wTime; uniform sampler2D wHeight; uniform float wN; uniform float wHalf; uniform sampler2D wRefl; uniform float wReflAmt; uniform float wPlaneY; varying vec3 vWPos; varying vec4 vRefl;\n' + WAKE_GLSL + sh.fragmentShader
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec2 wn2, rn2; wakeField(vWPos.xz, wn2); rippleRings(vWPos.xz, rn2); vec3 wv = vec3(wn2.x + rn2.x, 0.0, wn2.y + rn2.y) * 0.5; normal = normalize(normal + (viewMatrix * vec4(wv, 0.0)).xyz); }
          { vec2 rq = mat2(0.799, -0.602, 0.602, 0.799) * vWPos.xz; vec3 n2 = texture2D(normalMap, rq / 83.0 + vec2(-wTime * 0.011, wTime * 0.008)).xyz * 2.0 - 1.0; vec3 n3 = texture2D(normalMap, vWPos.zx / 23.0 + vec2(wTime * 0.02, wTime * 0.013)).xyz * 2.0 - 1.0; normal = normalize(normal + vec3(n2.x + 0.5 * n3.x, 0.0, n2.y + 0.5 * n3.y) * 0.18); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          { vec2 huv = ((vWPos.xz + wHalf) / (2.0 * wHalf) * (wN - 1.0) + 0.5) / wN; float bed = texture2D(wHeight, huv).r, depth = max(0.0, vWPos.y - bed);
            vec3 shallow = vec3(0.24, 0.5, 0.46), deep = vec3(0.04, 0.17, 0.22); diffuseColor.rgb = mix(shallow, deep, smoothstep(0.4, 5.5, depth));
            float foam = (1.0 - smoothstep(0.0, 0.55, depth)) * (0.55 + 0.45 * sin(vWPos.x * 1.7 + vWPos.z * 1.3 + wTime * 2.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.95), foam * 0.55);
            vec2 wn1; float wf = wakeField(vWPos.xz, wn1); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 0.97), clamp(wf, 0.0, 1.0) * 0.75); }`)
        .replace('#include <opaque_fragment>', `if (wReflAmt > 0.0) { float lvl = 1.0 - smoothstep(1.5, 4.0, abs(vWPos.y - wPlaneY)); vec4 rc = texture2DProj(wRefl, vRefl + vec4(normal.x * 9.0, normal.y * 4.0, 0.0, 0.0));
            float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0); outgoingLight = mix(outgoingLight, rc.rgb, wReflAmt * lvl * (0.32 + 0.55 * fr)); }
          #include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'koshalWater3' + prevKey(); m.needsUpdate = true; });
  return { mats, U };
}
/* the planar mirror for the lake (Reflector-style oblique clipping, no shader variants) */
function lakeMirror(city, fx, U) {
  const { renderer, scene, camera } = city; if (!city.water || fx < 1) return null;
  // the mirror plane is the level of the main lake (the bay west of the city); other water keeps its sky reflection
  const bayC = [-1960, 1290], planeY = city.ground.h(bayC[0], bayC[1]) - WATER_DROP + 0.05, W = fx >= 2 ? 1024 : 560;
  const rt = new THREE.WebGLRenderTarget(W, Math.round(W * 0.5625), { type: THREE.HalfFloatType }), eye = new THREE.PerspectiveCamera(), N = new THREE.Vector3(0, 1, 0);
  const rot = new THREE.Matrix4(), look = new THREE.Vector3(), view = new THREE.Vector3(), tgt = new THREE.Vector3(), P0 = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const centre = new THREE.Vector3(bayC[0], planeY, bayC[1]), reach = 4200;
  U.wRefl.value = rt.texture; U.wPlaneY.value = planeY; let frame = 0; const hide = [];
  scene.traverse((o) => { if ((o.isMesh && o.material && o.material.normalMap === city.T.water) || (o.isInstancedMesh && o.count > 2500) || o.isPoints) hide.push(o); });
  return () => { frame++; const near = camera.position.distanceTo(centre) < reach && camera.position.y > planeY + 2; U.wReflAmt.value = near ? 1 : 0; if (!near || (fx < 2 && frame % 2)) return;
    P0.set(camera.position.x, planeY, camera.position.z); view.subVectors(P0, camera.position); view.reflect(N).negate().add(P0);
    rot.extractRotation(camera.matrixWorld); look.set(0, 0, -1).applyMatrix4(rot).add(camera.position); tgt.subVectors(P0, look).reflect(N).negate().add(P0);
    eye.position.copy(view); eye.up.set(0, 1, 0).applyMatrix4(rot).reflect(N); eye.lookAt(tgt); eye.far = camera.far; eye.near = camera.near; eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
    U.wReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(N, P0).applyMatrix4(eye.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const pe = eye.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + pe[8]) / pe[0]; q.y = (Math.sign(clip.y) + pe[9]) / pe[5]; q.z = -1; q.w = (1 + pe[10]) / pe[14]; clip.multiplyScalar(2 / clip.dot(q)); pe[2] = clip.x; pe[6] = clip.y; pe[10] = clip.z + 1 - 0.003; pe[14] = clip.w;
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; }); const sh = renderer.shadowMap.autoUpdate, prev = renderer.getRenderTarget(); renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt); renderer.clear(); try { renderer.render(scene, eye); } finally { renderer.setRenderTarget(prev); renderer.shadowMap.autoUpdate = sh; hide.forEach((o, i) => { o.visible = vis[i]; }); } };
}
/* screen-space ambient occlusion and sun shafts, read from the scene's depth in one pass */
const FX_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FX_LIGHT_FS = `#include <packing>
uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform vec2 res; uniform float cNear; uniform float cFar; uniform int aoN; uniform float aoR; uniform float aoAmt; uniform vec2 sunUv; uniform float rayAmt; uniform vec3 rayCol; varying vec2 vUv;
float vz(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cNear, cFar); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 c = texture2D(tDiffuse, vUv); float d0 = texture2D(tDepth, vUv).x;
  if (aoAmt > 0.0 && d0 < 0.99999) {
    float z0 = vz(vUv), zx = vz(vUv + vec2(1.0, 0.0) / res) - z0, zy = vz(vUv + vec2(0.0, 1.0) / res) - z0;
    float rad = clamp(aoR * res.y * 0.9 / z0, 2.5, 46.0), occ = 0.0, j = hash(gl_FragCoord.xy) * 6.283, bias = 0.08 + z0 * 0.0012;
    for (int i = 0; i < 16; i++) { if (i >= aoN) break; float fi = float(i) + 0.5, a = fi * 2.39996 + j, r = rad * sqrt(fi / float(aoN)); vec2 o = vec2(cos(a), sin(a)) * r;
      float z = vz(vUv + o / res), dz = (z0 + zx * o.x + zy * o.y) - z; occ += smoothstep(bias, bias + aoR * 0.25, dz) * (1.0 - smoothstep(aoR * 1.5, aoR * 4.0, dz)); }
    float ao = 1.0 - occ / float(aoN); c.rgb *= mix(1.0, ao * ao, aoAmt * (1.0 - smoothstep(1200.0, 3200.0, z0)));
  }
  if (rayAmt > 0.0) { vec2 st = (sunUv - vUv) / 40.0, uv = vUv + st * hash(gl_FragCoord.yx); float il = 0.0, dec = 1.0;
    for (int i = 0; i < 40; i++) { uv += st; vec2 cu = clamp(uv, 0.0, 1.0); float sky = step(0.99999, texture2D(tDepth, cu).x); il += sky * clamp(dot(texture2D(tDiffuse, cu).rgb, vec3(0.33)) - 0.85, 0.0, 2.0) * dec; dec *= 0.955; }
    c.rgb += rayCol * il / 40.0 * rayAmt; }
  gl_FragColor = c;
}`;
const FX_GRADE_FS = `uniform sampler2D tDiffuse; uniform vec2 res; uniform float time; uniform float amt; varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() { vec3 c = texture2D(tDiffuse, vUv).rgb, g = c; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  g = mix(g, g * g * (3.0 - 2.0 * g), 0.2); g = mix(vec3(l), g, 1.07);
  g += vec3(0.03, 0.018, -0.012) * smoothstep(0.45, 1.0, l) + vec3(-0.01, 0.006, 0.028) * (1.0 - smoothstep(0.0, 0.4, l));
  float v = length((vUv - 0.5) * vec2(res.x / res.y, 1.0)); g *= 1.0 - 0.2 * smoothstep(0.4, 1.1, v); g += (hash(vUv * res + fract(time) * 37.0) - 0.5) * 0.01;
  gl_FragColor = vec4(mix(c, g, amt), 1.0); }`;
class FxPass extends Pass {
  constructor(frag, uniforms, camera) { super(); this.camera = camera; this.mat = new THREE.ShaderMaterial({ uniforms: Object.assign({ tDiffuse: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2() }, cNear: { value: 1 }, cFar: { value: 1 } }, uniforms), vertexShader: FX_VS, fragmentShader: frag, depthTest: false, depthWrite: false }); this.quad = new FullScreenQuad(this.mat); }
  render(renderer, writeBuffer, readBuffer) { const u = this.mat.uniforms; u.tDiffuse.value = readBuffer.texture; u.tDepth.value = readBuffer.depthTexture; u.res.value.set(readBuffer.width, readBuffer.height); u.cNear.value = this.camera.near; u.cFar.value = this.camera.far; if (this.onUpdate) this.onUpdate(u); renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); if (this.clear) renderer.clear(); this.quad.render(renderer); }
  dispose() { this.mat.dispose(); this.quad.dispose(); }
}
/* falling drops: each point follows its own arc from an emitter, so the spray needs no work on the CPU */
function sprayPoints(emitters, opts = {}) {
  const pos = [], seed = [], prm = [];
  emitters.forEach((e) => { for (let i = 0; i < e.n; i++) { pos.push(e.p[0], e.p[1], e.p[2]); seed.push(Math.random(), Math.random()); prm.push(e.h, e.s || 1.2, e.dir ? e.dir[0] : 0, e.dir ? e.dir[1] : 0); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 2)); g.setAttribute('aPrm', new THREE.Float32BufferAttribute(prm, 4));
  const U = { uTime: { value: 0 }, uSize: { value: opts.size || 1.4 }, uScale: { value: 600 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime; uniform float uSize; uniform float uScale; attribute vec2 aSeed; attribute vec4 aPrm; varying float vA;
      void main() { float H = aPrm.x, sp = aPrm.y; vec2 dir = aPrm.zw; float v0 = sqrt(19.6 * max(H, 0.01)), T = (H > 0.0 ? 2.0 * v0 / 9.8 : 2.2), t = fract(uTime / T + aSeed.x) * T;
        float a = aSeed.y * 6.2832, rr = sp * (0.35 + aSeed.x * 0.65); vec3 p = position;
        if (H > 0.0) { p.y += v0 * t - 4.9 * t * t; p.xz += vec2(cos(a), sin(a)) * rr * t / T; }
        else { p.y -= 4.9 * t * t; p.xz += dir * (2.2 * t) + vec2(cos(a), sin(a)) * rr * 0.25 * t; }
        vA = 1.0 - smoothstep(0.75, 1.0, t / T); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * uScale / max(1.0, -mv.z); }`,
    fragmentShader: `varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; gl_FragColor = vec4(0.92, 0.97, 1.0, vA * (0.75 - r * 2.6)); }` });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.userData.U = U; return pts;
}
/* Saptapari Falls: seven stone steps at the western tip of the lake, water sheeting over each lip into the lake */
function buildCascade(city, Q) {
  if (city.raceTrack) return; const { scene, ground, mats: M } = city, h = ground.h, rnd = rng(717);
  const w = bayTip - 70, x0 = -w, z0 = (bankAt(w, 0) + bankAt(w, 1)) / 2, wl = h(x0, z0) - WATER_DROP, STEP = 2.6, RUN = 7, WID = 46, N = 7;
  const grp = new THREE.Group(); grp.position.set(x0, wl, z0); scene.add(grp); // local +x points east, into the lake
  const stone = new Acc(), rock = [], sheets = [], tops = [], em = [];
  for (let k = 0; k < N; k++) { const top = (k + 1) * STEP, xs = -k * RUN - RUN / 2, wd = WID - k * 3;
    stone.box(xs - (N - k) * 0, -2, 0, RUN, wd + 8, top + 2, 0, hex('#c9a27a'), { sx: 3, sy: 2, topCol: [0.62, 0.52, 0.42] });
    const sh = new THREE.PlaneGeometry(wd, STEP + 0.2); sh.rotateY(Math.PI / 2); sh.translate(xs + RUN / 2 + 0.25, top - STEP / 2, 0); sheets.push(sh.toNonIndexed());
    const tp = new THREE.PlaneGeometry(RUN, wd); tp.rotateX(-Math.PI / 2); tp.translate(xs, top + 0.12, 0); tops.push(tp.toNonIndexed());
    for (let j = 0; j < 14; j++) em.push({ p: [xs + RUN / 2 + 0.4, top, -wd / 2 + (j + 0.5) * wd / 14], h: 0, s: 1.2, dir: [1, 0], n: Q.low ? 6 : 22 }); }
  const backX = -N * RUN, topY = N * STEP; stone.box(backX - 15, -2, 0, 30, WID + 20, topY + 2, 0, hex('#bf9a74'), { sx: 3, sy: 2, topCol: [0.5, 0.55, 0.38] });
  const pool = new THREE.PlaneGeometry(26, WID - N * 3 + 4); pool.rotateX(-Math.PI / 2); pool.translate(backX - 13, topY + 0.15, 0); tops.push(pool.toNonIndexed());
  for (let i = 0; i < 46; i++) { const side = i % 2 ? 1 : -1, xx = -rnd() * (N * RUN + 26), s = 2 + rnd() * 3.5, g = new THREE.IcosahedronGeometry(s, 0); g.translate(xx, Math.max(0, (-xx / RUN) * STEP) - s * 0.3 + rnd() * 2, side * (WID / 2 + 3 + rnd() * 7)); rock.push(colorize(g.toNonIndexed(), [0.55 + rnd() * 0.1, 0.48, 0.4])); }
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = Q.shadows; m.receiveShadow = Q.shadows; grp.add(m); return m; };
  add(stone.geometry(), M.stoneV || M.house); add(mergeGeometries(rock), M.house);
  const streak = canvasTex(64, 256, (g) => { g.fillStyle = '#e9f6f8'; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${150 + rnd() * 60},${190 + rnd() * 40},${200 + rnd() * 40},.55)`; g.fillRect(rnd() * 64, rnd() * 256, 1 + rnd() * 2, 20 + rnd() * 60); } }); streak.repeat.set(6, 1);
  const sheetM = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide, map: streak });
  const sm = add(mergeGeometries(sheets), sheetM); sm.castShadow = false; city.movers.push(() => { streak.offset.y = city.time * 0.9; });
  const tm = add(mergeGeometries(tops), M.water); tm.castShadow = false;
  const mist = []; for (let j = 0; j < 20; j++) mist.push({ p: [1.5, 0.3, -WID / 2 + (j + 0.5) * WID / 20], h: 3.5, s: 4, n: Q.low ? 6 : 18 });
  if (!Q.low) { const sp = sprayPoints(em.concat(mist), { size: 1.6 }); grp.add(sp); city.movers.push(() => { sp.userData.U.uTime.value = city.time; }); }
  city.reserve(x0 - N * RUN / 2 - 10, z0, 70);
  city.labels.push({ id: 'falls', name: 'Saptapari Falls', p: [x0 - 20, wl + topY + 20, z0], cam: [x0 + 130, wl + 45, z0 + 70], text: 'Water spills over seven stone steps into the western tip of the lake, one step for each part of the Saptapari motif, with spray rising where it lands.' });
}

function createCity(canvas, opts = {}) {
  const Q = Object.assign({ shadows: true, bloom: true, low: false, traffic: true, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) }, opts.quality || {});
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !Q.low, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(Q.pixelRatio); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = Q.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 2.2, 16000);
  const ground = makeGround(), rnd = rng(opts.seed || 2027);
  opts.projects?.grade(ground);
  const T = stdTex(), gt = groundTextures(ground, 5); T.groundDetail = gt.detail;
  const mats = makeMaterials(T, Q); mats.terrain.map = gt.land; mats.terrain.needsUpdate = true;
  const city = { renderer, scene, camera, ground, T, mats, rnd, Q, reserved: [], hour: opts.hour == null ? 16.5 : opts.hour, time: 0, movers: [], labels: [], raceTrack: opts.raceTrack || null, wakeSrc: [] };
  const RT = city.raceTrack ? city.raceTrack.pts.filter((p, i) => i % 3 === 0).concat([city.raceTrack.pts[0]]) : null;
  city.nearTrack = (x, z) => RT ? distToPolyline(x, z, RT) : 1e9;
  city.reserve = (x, z, r) => city.reserved.push([x, z, r]);
  city.blocked = (x, z, rad, o = {}) => {
    const r = Math.hypot(x, z);
    if (o.campus&&crossCorridor(x,z,rad))return true;
    if (city.inPavilion?.(x,z,rad)||city.onAccess(x,z,14+rad)||city.inCircuit?.(x,z,rad)) return true;
    if (RT && distToPolyline(x, z, RT) < 15 + rad) return true;
    if (!o.trees && !o.noRoad && onRoad(x, z, Math.max(3, rad * 0.75))) return true;
    if (o.trees && onRoad(x, z, 1.5)) return true;
    if (distToPolyline(x, z, BULLET()) < 12 + rad) return true;
    if (distToPolyline(x, z, AIRRAIL()) < 8 + rad) return true;
    if (z > 700 && z < 1700 && x > -2100 && x < 2700 && riverDist(x, z) < (o.trees ? RIVER_HALF + 8 : 145) + (o.trees ? 0 : rad)) return true;
    if (canalDist(x, z) < (o.trees ? 34 : 60) + rad) return true;
    if (inLake(x, z, o.trees ? 6 : 45 + rad)) return true;
    if (stationInfo().inFoot(x, z, (o.trees ? 2 : 14) + rad)) return true;
    if (Math.hypot(x - HIRA_TOWER[0], z - HIRA_TOWER[1]) < 52 + rad) return true;
    if (!o.campus && !o.trees && r > CAMPUS.r0 - 12 && r < CAMPUS.r1 + 12) { const a = bearingOf(x, z); if (a > CAMPUS.a0 && a < CAMPUS.a1) return true; }
    if (Math.hypot((x - STADIUM.c[0]) / (STADIUM.rx + 25 + rad), (z - STADIUM.c[1]) / (STADIUM.rz + 25 + rad)) < 1) return true;
    if (airD(x, z) < rad) return true;
    if (o.country && r < R.outer + 260) return true;
    if (o.trees && r < R.podium + 4) return true;
    if (o.trees && r < R.plaza && r > R.podium) { const a = bearingOf(x, z) - 15; if (Math.abs(angDiff(a, Math.round(a / 30) * 30)) * D2R * r < 62) return true; }
    if (!o.skipRing && city.ringBand && city.ringBand(x, z, rad)) return true;
    if (city.inInfill && city.inInfill(x, z, rad)) return true;
    for (const [cx, cz, cr] of city.reserved) if (Math.hypot(x - cx, z - cz) < cr + rad) return true;
    return false;
  };

  // lights and sky
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1), sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = Q.shadows; { const ms = Q.shadowMap || (Q.low ? 1024 : 4096); sun.shadow.mapSize.set(ms, ms); } sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  const S = sun.shadow.camera; S.left = -650; S.right = 650; S.top = 650; S.bottom = -650; S.near = 10; S.far = 6000;
  scene.add(hemi, sun, sun.target);
  const skyU = { sunDir: { value: new THREE.Vector3() }, moonDir: { value: new THREE.Vector3() }, topC: { value: new THREE.Color() }, horC: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, night: { value: 0 }, time: { value: 0 }, cloudAmt: { value: 0.45 } };
  const skyMat = new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), skyMat); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
  const envScene = new THREE.Scene(); const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat); envScene.add(envSky);
  // the light the environment gives: the sky, a bright sun disc (HDR), the city's silhouette on the horizon and the
  // ground below, whose colour comes back up as bounced light
  const envGround = new THREE.Mesh(new THREE.SphereGeometry(95, 32, 12, 0, TAU, Math.PI / 2 + 0.03, Math.PI / 2 - 0.03), new THREE.MeshBasicMaterial({ color: 0x6f7f4f, side: THREE.BackSide }));
  const envSun = new THREE.Mesh(new THREE.SphereGeometry(4.2, 16, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const envCity = new THREE.Mesh(new THREE.CylinderGeometry(92, 92, 3.2, 96, 1, true).translate(0, 1.4, 0), new THREE.MeshBasicMaterial({ color: 0x5d6670, side: THREE.BackSide })); envScene.add(envGround, envSun, envCity);
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, envHour = -99;
  scene.fog = new THREE.Fog(0x9ab, 2500, 12500);
  city.sun = sun; city.hemi = hemi; city.sky = sky; city.skyU = skyU;

  city.trackers = {};
  const entries=opts.projects?.links(R.outer+RINGS[4].w/2-1,HWY_W/2) || [];
  city.access=entries.map(points=>resample(points,5,false));
  city.onAccess=(x,z,extra)=>entries.some(([[a,b],[c,d]])=>
    x>=Math.min(a,c)-extra && x<=Math.max(a,c)+extra && z>=Math.min(b,d)-extra && z<=Math.max(b,d)+extra);
  buildStatic(city, Q);
  buildInfra(city, Q);
  buildCivicMonuments(city, Q);
  buildCampusFill(city, Q);
  opts.projects?.place(city);
  city.neighbourhoods=neighbourhoodModels(city);
  buildWildlifeHaven(city, Q);
  buildNeighbourhoods(city, Q);
  buildTownships(city, Q);
  buildColonies(city, Q);
  buildOuterRing(city, Q);
  buildBeach(city);
  if(!city.raceTrack)buildMarina(city);
  buildSkyline(city);
  buildFields(city);
  buildVillages(city, Q);
  buildAirportFarms(city, Q);
  buildCascade(city, Q);
  buildCinema(city);
  gardenCourts(city,Q);
  buildInfill(city, Q);
  city.neighbourhoods.finish();
  buildTrees(city, Q);
  buildVegetation(city, Q);
  avenuePlanting(city,Q);
  buildLamps(city, Q);
  buildMovers(city, Q, opts);
  buildWaterMetro(city, Q);
  // A zero-length normal turns into NaN in the lighting and can black out large parts of the view on some GPUs.
  // Give any left in finished geometry an upward normal; it only affects faces with no area.
  scene.traverse((o) => { const nm = o.geometry && o.geometry.attributes && o.geometry.attributes.normal; if (!nm || o.isLine || o.isPoints) return; const a = nm.array; let fixed = false;
    for (let i = 0; i < a.length; i += 3) if (a[i] * a[i] + a[i + 1] * a[i + 1] + a[i + 2] * a[i + 2] < 1e-12) { a[i] = 0; a[i + 1] = 1; a[i + 2] = 0; fixed = true; } if (fixed) nm.needsUpdate = true; });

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
    (city.nightHooks || []).forEach((f) => f(night, s.e));
    if (force || Math.abs(city.hour - envHour) > 0.35) {
      envHour = city.hour; skyU.cloudAmt.value = 0.45;
      envSun.position.copy(s.dir).multiplyScalar(80); envSun.visible = s.e > -2; envSun.material.color.setRGB(...L.sun).multiplyScalar(26 * smooth(-2, 6, s.e));
      envGround.material.color.setRGB(...L.hemiG).multiplyScalar(0.85); envCity.material.color.setRGB(...L.hor).multiplyScalar(0.42 + 0.3 * night);
      const rt = pmrem.fromScene(envScene, 0, 1, 200); if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture;
    }
  }
  const tmpV = new THREE.Vector3();
  city.focus = new THREE.Vector3();
  let perfT = 0, perfN = 0, lastSize = [800, 450];
  city.update = (dt) => {
    city.time += dt;
    // keep the frame rate up on slower graphics: lower the resolution step by step
    perfT += dt; perfN++; if (perfT > 4) { const avg = perfT / perfN; perfT = 0; perfN = 0; const pr = renderer.getPixelRatio(); if (avg > 1 / 24 && pr > 0.76) { renderer.setPixelRatio(Math.max(0.75, pr - 0.25)); city.resize(...lastSize); } } skyU.time.value = city.time;
    if (opts.cycle && opts.cycle()) city.setHourSoft(city.hour + dt * opts.cycle());
    applyLight(false);
    sky.position.copy(camera.position); scene.fog.near = 2600 + Math.max(0, camera.position.y) * 2.2; scene.fog.far = 12500 + Math.max(0, camera.position.y) * 4;
    // shadow box follows what the camera looks at, snapped to texels to avoid shimmer
    const f = city.focus, span = clamp(camera.position.distanceTo(f) * 0.9, 220, 1300);
    S.left = -span; S.right = span; S.top = span; S.bottom = -span; S.updateProjectionMatrix();
    const step = span * 2 / sun.shadow.mapSize.x; sun.shadow.normalBias = Math.max(0.6, step * 1.6); tmpV.set(Math.round(f.x / step) * step, f.y, Math.round(f.z / step) * step);
    sun.target.position.copy(tmpV); sun.position.copy(tmpV).addScaledVector(city.lightDir, 3000);
    T.water.offset.set(city.time * 0.004, city.time * 0.0025);
    city.movers.forEach((m) => m(dt));
    (city.flags || []).forEach((fl, i) => { const p = fl.geometry.attributes.position; if (!fl.userData.base) fl.userData.base = p.array.slice(); const b = fl.userData.base; for (let k = 0; k < p.count; k++) { const x = b[k * 3]; p.setZ(k, Math.sin(x * 0.9 - city.time * 5 + i) * 0.12 * (x - b[0]) ); } p.needsUpdate = true; });
  };
  city.setHourSoft = (hr) => { city.hour = ((hr % 24) + 24) % 24; };
  // optional bloom
  let composer = null, bloom = null; const fx = fxLevel(Q);
  upgradeSurfaces(city); const waterFx = upgradeWater(city, fx), mirror = lakeMirror(city, fx, waterFx.U);
  if (fx >= 1 && Q.shadows) { renderer.shadowMap.type = THREE.PCFShadowMap; sun.shadow.radius = fx >= 2 ? 3.5 : 2.5; }
  if (Q.bloom) { const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: fx >= 1 ? 4 : 0 }); rt.depthTexture = new THREE.DepthTexture(16, 16);
    composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, camera));
    if (fx >= 1) { const lightPass = new FxPass(FX_LIGHT_FS, { aoN: { value: fx >= 2 ? 16 : 8 }, aoR: { value: 2.6 }, aoAmt: { value: 0.85 }, sunUv: { value: new THREE.Vector2() }, rayAmt: { value: 0 }, rayCol: { value: new THREE.Color(1, 0.85, 0.6) } }, camera);
      const sp = new THREE.Vector3(), cd = new THREE.Vector3();
      lightPass.onUpdate = (u) => { const s = city.sunInfo; u.rayAmt.value = 0; if (!s || s.e < 1) return; sp.copy(camera.position).addScaledVector(s.dir, 5000).project(camera); camera.getWorldDirection(cd); const facing = cd.dot(s.dir);
        if (sp.z > 1 || facing < 0.1) return; u.sunUv.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); u.rayAmt.value = 0.42 * smooth(0.1, 0.75, facing) * (1 - (city.night || 0)) * smooth(1, 8, s.e); };
      composer.addPass(lightPass); }
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.88); composer.addPass(bloom); composer.addPass(new OutputPass());
    if (fx >= 1) { const grade = new FxPass(FX_GRADE_FS, { time: { value: 0 }, amt: { value: 1 } }, camera); grade.onUpdate = (u) => { u.time.value = city.time; }; composer.addPass(grade); } }
  city.render = () => {
    // Preserve ground-level visibility while increasing depth precision aloft.
    const near=clamp((camera.position.y-320)*.06,2.2,180);
    if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix();}
    city.updateForest?.();
    city.updateNeighbourhoods();
    city.reflectBay?.(); city.reflectCourts?.(); if (mirror) mirror(); if (composer) { bloom.strength = 0.14 + 0.5 * (city.night || 0); composer.render(); } else renderer.render(scene, camera); };
  city.resize = (w, hh) => { lastSize = [w, hh]; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); if (composer) composer.setSize(w, hh); };
  city.destroy = () => { city.disposeAircraft?.(); city.disposePavilion?.(); city.disposeForest?.(); city.disposeNeighbourhoods?.(); city.disposeMarina?.(); city.disposeBay?.(); city.disposeCourts?.(); renderer.dispose(); pmrem.dispose(); if (envRT) envRT.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); renderer.forceContextLoss && renderer.forceContextLoss(); };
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
// Moving boats report where they are and which way they head, so the water can draw their wakes.
function wakeSource(city, max) { const src = { n: 0, a: new Float32Array(max * 4), put(k, x, z, dx, dz, sp) { const l = Math.hypot(dx, dz) || 1, o = k * 4; this.a[o] = x; this.a[o + 1] = z; this.a[o + 2] = dx / l * sp; this.a[o + 3] = dz / l * sp; this.n = Math.max(this.n, k + 1); } }; city.wakeSrc.push(src); return src; }
// Boat hulls lofted from cross-sections: a fine bow, a flat run aft, a V bottom and a sheer that rises to the bow.
function loftHull(L, B, D, col, opt = {}) { const NZ = 18, NS = 6, pos = [], cols = [], C = hex(col), Cb = hex(opt.bottom || '#8a2f22'), WLh = opt.wl == null ? D * 0.35 : opt.wl;
  const sec = (t) => { const z = (t - 0.5) * L, bowT = Math.max(0, (t - 0.62) / 0.38), sternT = Math.max(0, (0.06 - t) / 0.06), hb = B / 2 * Math.sqrt(Math.max(0.0001, 1 - bowT * bowT)) * (1 - 0.18 * sternT), sheer = D + 0.35 * D * bowT * bowT, keel = -0.15 * D * (1 - bowT) + 0.55 * D * bowT * bowT; const o = [];
    for (let j = 0; j <= NS; j++) { const a = j / NS, y = keel + (sheer - keel) * a, w = hb * (a < 0.35 ? 0.55 + (a / 0.35) * 0.4 : 0.95 + 0.05 * (a - 0.35) / 0.65) * (j === 0 ? 0.08 : 1); o.push([w, y, z]); } return o; };
  const S = []; for (let i = 0; i <= NZ; i++) S.push(sec(i / NZ));
  const tri = (a, b, c) => { [a, b, c].forEach((p) => { pos.push(...p); const cc = p[1] < WLh ? Cb : C; cols.push(...cc); }); };
  for (const sd of [1, -1]) for (let i = 0; i < NZ; i++) for (let j = 0; j < NS; j++) { const P = (ii, jj) => { const q = S[ii][jj]; return [q[0] * sd, q[1], q[2]]; }; const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); if (sd > 0) { tri(a, b, c); tri(a, c, d); } else { tri(a, c, b); tri(a, d, c); } }
  // transom
  { const t = S[0]; for (let j = 0; j < NS; j++) { const a = [t[j][0], t[j][1], t[j][2]], b = [-t[j][0], t[j][1], t[j][2]], c = [-t[j + 1][0], t[j + 1][1], t[j + 1][2]], d = [t[j + 1][0], t[j + 1][1], t[j + 1][2]]; tri(a, c, b); tri(a, d, c); } }
  // deck
  for (let i = 0; i < NZ; i++) { const a = S[i][NS], b = S[i + 1][NS]; const D1 = hex(opt.deck || '#d9c7a4'); [[[a[0], a[1], a[2]], [-a[0], a[1], a[2]], [-b[0], b[1], b[2]]], [[a[0], a[1], a[2]], [-b[0], b[1], b[2]], [b[0], b[1], b[2]]]].forEach((tr) => { const [p, q, r] = tr; pos.push(...p, ...r, ...q); cols.push(...D1, ...D1, ...D1); }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals(); return g; }
// Original low-draft electric launches and lateen sailboats. One draw per fleet.
function lakeFleet(city){
  const {mats,scene,ground:{h}}=city;
  function fleet(sail,count,route){
    const parts=[];
    function piece(g,color){parts.push(colorize(g.index?g.toNonIndexed():g,hex(color)));}
    function box(w,H,d,x,y,z,c){piece(new THREE.BoxGeometry(w,H,d).translate(x,y,z),c);}
    const hull=loftHull(sail?11:13,sail?3.6:4.2,1.5,sail?'#f4f1ea':'#125b76',{bottom:sail?'#1e3d5c':'#8a2f22',deck:'#d8c39c',wl:.35});hull.translate(0,-.45,0);parts.push(hull);
    const sheer=(t)=>1.05;
    // gunwale rub rail and a stripe
    for(const sg of [-1,1])box(.12,.18,sail?9.4:11,sg*(sail?1.78:2.08),.95,-.3,sail?'#c8272d':'#f2c230');
    if(sail){
      box(2.2,.5,2.8,0,1.3,-2.4,'#ece6da');box(1.9,.08,2.5,0,1.56,-2.4,'#3a4a5a'); // cockpit coaming and cabin top
      box(1.8,.45,2.6,0,1.25,.4,'#ffffff');for(const sg of [-1,1])box(.05,.22,1.8,sg*.92,1.32,.4,'#2a3844'); // cabin with port lights
      box(.2,15,.2,0,8.6,1.2,'#d8dde2'); // mast
      box(.14,.14,5.6,0,2.2,-1.6,'#c0c6cc'); // boom
      const sailG=(pts,c)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.computeVertexNormals();piece(g,c);const b=new THREE.BufferGeometry();const q=[];for(let i=0;i<pts.length;i+=9)q.push(pts[i],pts[i+1],pts[i+2],pts[i+6],pts[i+7],pts[i+8],pts[i+3],pts[i+4],pts[i+5]);b.setAttribute('position',new THREE.Float32BufferAttribute(q,3));b.computeVertexNormals();piece(b,c);};
      // mainsail with camber: strips from the mast to the leech, bellied out to one side
      const main=[];const NS2=8;for(let k=0;k<NS2;k++){const y0=2.4+k/NS2*13.5,y1=2.4+(k+1)/NS2*13.5,w0=5.4*(1-k/NS2),w1=5.4*(1-(k+1)/NS2),b0=.55*(1-k/NS2),b1=.55*(1-(k+1)/NS2);
        const P=(y,w,b,f)=>[Math.sin(f*Math.PI)*b,y,1.2-w*f];for(let f=0;f<1;f+=.25){const a=P(y0,w0,b0,f),bq=P(y0,w0,b0,f+.25),c=P(y1,w1,b1,f+.25),d=P(y1,w1,b1,f);main.push(...a,...bq,...c,...a,...c,...d);}}
      sailG(main,'#fbf8f0');
      const jib=[];for(let k=0;k<6;k++){const y0=1.5+k/6*11.5,y1=1.5+(k+1)/6*11.5,f0=1-k/6,f1=1-(k+1)/6;const A=[0,y0,1.3],Bp=[.35*f0,y0,1.3+4.2*f0],Cp=[.35*f1,y1,1.3+4.2*f1],Dp=[0,y1,1.3];jib.push(...A,...Bp,...Cp,...A,...Cp,...Dp);}
      sailG(jib,'#ff6729');
    }else{
      box(3.2,1.6,5.2,0,1.8,-1.2,'#f4f1ea');box(3.24,.55,5.0,0,2.05,-1.2,'#263846'); // cabin with a window band
      box(3.6,.18,6.4,0,2.7,-1.4,'#ffffff');for(let z=-3.4;z<=1.6;z+=1.25)for(const sg of [-1,1])box(.08,.9,.08,sg*1.9,1.5,z,'#d8dde2'); // canopy and rail posts
      box(2.6,.1,4.6,0,2.82,-1.4,'#1e2c52'); // solar panel on the canopy
      box(.08,1.4,.08,0,3.5,-4.4,'#d8dde2');box(.02,.5,.8,0,4,-4.0,'#c8272d'); // flag staff
    }
    const mesh=new THREE.InstancedMesh(mergeGeometries(parts.map((g)=>{g=g.index?g.toNonIndexed():g;for(const k of Object.keys(g.attributes))if(!['position','normal','color'].includes(k))g.deleteAttribute(k);if(!g.attributes.normal)g.computeVertexNormals();return g;})),mats.vehicle,count);
    mesh.frustumCulled=false;mesh.castShadow=true;scene.add(mesh);const wk=wakeSource(city,count);
    city.movers.push(()=>{
      for(let i=0;i<count;i++){
        const a=(city.time/(sail?235:295)+i/count)*TAU;
        const [x,z]=route(a),[u,v]=route(a+.001);
        setYaw(mesh.instanceMatrix.array,i,x,h(x,z)-WATER_DROP+.22+Math.sin(city.time*1.6+i)*.05,z,Math.atan2(u-x,v-z));wk.put(i,x,z,u-x,v-z,sail?.55:.75);
      }
      mesh.instanceMatrix.needsUpdate=true;
    });
  }
  // Paired landing stages on the outer quay, clear of the launch lanes.
  for(const a of [248,259]){
    const [x,z]=polar(canalR+20,a),y=h(x,z);
    const pier=new THREE.BoxGeometry(38,.6,8).rotateY(-a*D2R).translate(x,y-.7,z);
    addMesh(city,pier,mats.sandstone);
    const shelter=new THREE.BoxGeometry(26,.5,6).rotateY(-a*D2R).translate(x,y+3,z);
    addMesh(city,shelter,mats.roofTerracotta);
    for(const offset of [-11,11]){
      const [u,v]=polar(canalR+20,a+offset/(canalR+20)/D2R);
      addMesh(city,new THREE.CylinderGeometry(.29,.29,4,6).translate(u,y+1,v),mats.metal);
    }
  }
  // The race-only radial link divides the sailing area during Hira Rush.
  if(!city.raceTrack){
    fleet(true,9,a=>polar(855+104*Math.sin(a),211+12*Math.cos(a)));
    fleet(false,11,a=>polar(canalR+10*Math.sin(a),244+18*Math.cos(a)));
  }
  fleet(true,6,a=>[-1880+285*Math.cos(a),994+43*Math.sin(a)]);
}
function buildMovers(city, Q, opts) {
  const { scene, ground, mats, rnd } = city, h = ground.h, tmp = [0, 0, 0, 0];
  city.trackers = city.trackers || {};
  /* ---- road traffic */
  if (opts.traffic !== false) {
    const lanes = [];
    RINGS.forEach((g) => laneOffsets(g.spec).forEach((o) => lanes.push({ ring: true, base:g.r, r: g.r + o, dir: o > 0 ? 1 : -1, v: g.id === 'outer' ? 19 : g.id === 'inner' ? 15 : 11, gap: g.id === 'outer' ? 70 : g.id === 'inner' ? 56 : 105, bus: g.id !== 'inner' })));
    for (let k = 0; k < 12; k++) { if(k===7&&!city.raceTrack)continue; const pts = resample([polar(R.inner + 16, k * 30), polar(R.outer - 17, k * 30)], 6, false), F = frames(pts, false); laneOffsets('blvd').forEach((o) => { const sh = pts.map((p, i) => [p[0] + F.N[i][0] * o, p[1] + F.N[i][1] * o]); lanes.push({ path: pathLookup(o > 0 ? sh : sh.slice().reverse()), v: 13, gap: 78 }); }); }
    HIGHWAYS.forEach((hw) => { const F = frames(hw.road, false); laneOffsets('hwy').forEach((o) => { const sh = hw.road.map((p, i) => [p[0] + F.N[i][0] * o, p[1] + F.N[i][1] * o]); lanes.push({ path: pathLookup(o > 0 ? sh : sh.slice().reverse()), v: 24, gap: hw.id === 'ne' ? 140 : 170, bus: true }); }); });
    for(const pts of city.access){
      const F=frames(pts,false);
      for(const off of [-3,3]){
        const path=pts.map(([x,z],i)=>[x+off*F.N[i][0],z+off*F.N[i][1]]);
        lanes.push({path:pathLookup(off>0?path:path.reverse()),v:9,gap:80,bus:false});
      }
    }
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
      if (L.ring) { const th = c.s / L.r * L.dir; [x,z,yaw]=ringPose(L.base,th/D2R,L.r-L.base); if(L.dir<0)yaw+=Math.PI; }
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
    city.trackers.car = () => { const c = cars[0], v = new THREE.Vector3(); if (c.L.ring) { const th = c.s / c.L.r * c.L.dir; const [x,z]=ringPose(c.L.base,th/D2R,c.L.r-c.L.base);v.set(x,0,z); } else { c.L.path.at(c.s, tmp); v.set(tmp[0], 0, tmp[1]); } v.y = h(v.x, v.z); return v; };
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
  buildAircraft(city, Q);
  lakeFleet(city);
  const quay=polar(canalR,254);
  city.labels.push({id:'boats',name:'West Canal',p:[quay[0],h(...quay)+24,quay[1]],
    cam:[quay[0]+165,148,quay[1]+150],text:'Electric launches follow the western quays into the sailing basin between the five ring roads.'});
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

/* ================================================================ world-class infrastructure
 * Airport in the Saptapari motif of the Koshal emblem, Central station with a folded diamond roof,
 * elevated metro, cable-stayed bridges, a lake footbridge, an observation wheel, a cable car,
 * a ferry ghat and canal for boats to the Mahanadi, a smart expressway, wind and solar farms.
 * All original, procedural designs.
 */
const stationInfo = (() => { let c = null; return () => c || (c = (() => {
  const P = BULLET(), F = frames(P, false); let best = 0, bd = 1e9;
  P.forEach((p, i) => { const d = Math.hypot(p[0] - STATION[0], p[1] - STATION[1]); if (d < bd) { bd = d; best = i; } });
  const half = 160, s = F.S[best];
  const at = (ss) => { let k = 0; while (k < P.length - 1 && F.S[k] < ss) k++; return P[k]; };
  const a = at(s - half), b = at(s + half), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const T = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = [T[1], -T[0]];
  let dev = 0; for (let k = 0; k < P.length; k++) if (Math.abs(F.S[k] - s) < half) dev = Math.max(dev, Math.abs((P[k][0] - cx) * N[0] + (P[k][1] - cz) * N[1]));
  const local = (x, z) => { const dx = x - cx, dz = z - cz; return [dx * N[0] + dz * N[1], dx * T[0] + dz * T[1]]; };
  const world = (lx, lz) => [cx + N[0] * lx + T[0] * lz, cz + N[1] * lx + T[1] * lz];
  const inFoot = (x, z, m = 0) => { const [lx, lz] = local(x, z); return Math.abs(lz) < half + 40 + m && Math.abs(lx) < 58 + m; };
  return { i: best, s, half, x: cx, z: cz, T, N, ang: Math.atan2(T[0], T[1]), dev, local, world, inFoot };
})()); })();

/* the Saptapari motif as drawn in the portal's emblem: a diamond in four red and green quarters, a stepped cross in each */
const SAPTA_CROSS = [[-2, -6], [2, -6], [2, -3], [5, -3], [5, -1], [6, -1], [6, 2], [3, 2], [3, 5], [1, 5], [1, 6], [-2, 6], [-2, 3], [-5, 3], [-5, 1], [-6, 1], [-6, -2], [-3, -2], [-3, -5], [-2, -5]];
function saptaTexture(size = 512, opts = {}) {
  return canvasTex(size, size, (g) => {
    const s = size / 2; g.clearRect(0, 0, size, size);
    if (opts.bg) { g.fillStyle = opts.bg; g.fillRect(0, 0, size, size); }
    g.save(); g.translate(s, s); g.rotate(Math.PI / 4); const k = s / Math.SQRT2 / 21.5; g.scale(k, k);
    g.fillStyle = '#b58027'; g.fillRect(-21.5, -21.5, 43, 43); g.fillStyle = '#fff3d6'; g.fillRect(-19.5, -19.5, 39, 39);
    g.fillStyle = '#a52c2a'; g.fillRect(-17, -17, 17, 17); g.fillRect(0, 0, 17, 17);
    g.fillStyle = '#1a3a36'; g.fillRect(0, -17, 17, 17); g.fillRect(-17, 0, 17, 17);
    g.fillStyle = '#ffedc3'; [[-8.5, -8.5], [-8.5, 8.5], [8.5, -8.5], [8.5, 8.5]].forEach(([cx, cy]) => { g.beginPath(); SAPTA_CROSS.forEach(([x, y], i) => i ? g.lineTo(cx + x, cy + y) : g.moveTo(cx + x, cy + y)); g.closePath(); g.fill(); });
    g.fillStyle = '#b17a2b'; g.beginPath(); g.moveTo(-4, 0); g.lineTo(0, -4); g.lineTo(4, 0); g.lineTo(0, 4); g.closePath(); g.fill();
    g.restore();
  }, { clamp: true });
}
function crossShape(scale) { const sh = new THREE.Shape(); SAPTA_CROSS.forEach(([x, y], i) => i ? sh.lineTo(x * scale, y * scale) : sh.moveTo(x * scale, y * scale)); sh.closePath(); return sh; }
/* a box beam between two points, baked into a geometry list */
const _up = new THREE.Vector3(0, 1, 0);
function beamGeo(a, b, t, out, t2) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); if (L < 1e-3) return;
  const g = new THREE.BoxGeometry(t, L, t2 || t); const q = new THREE.Quaternion().setFromUnitVectors(_up, d.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); out.push(g.index ? g.toNonIndexed() : g);
}
function flatStrip(w, l, uvL) { const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); if (uvL) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, u.getY(i) * uvL); } return g; }
function addMesh(city, geo, mat, cast = true, recv = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast && city.Q.shadows; m.receiveShadow = recv && city.Q.shadows; city.scene.add(m); return m; }
const freeSpot = (city, x, z, r) => !onRoad(x, z, r) && city.nearTrack(x, z) > r + 15 && !inWater(x, z, -r * 0.3) && !stationInfo().inFoot(x, z, 10);

function prepareInfraMaterials(city) {
  city.nightHooks = city.nightHooks || [];
  const T = city.T;
  T.sapta = saptaTexture(512); T.saptaPave = saptaTexture(512, { bg: '#cdbfa6' });
  const M = city.mats;
  M.sapta = new THREE.MeshStandardMaterial({ map: T.sapta, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  M.saptaGlass = new THREE.MeshStandardMaterial({ map: T.sapta, emissiveMap: T.sapta, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2, metalness: 0.2, transparent: true, side: THREE.DoubleSide });
  M.saptaGlass.userData.nightE = 1.6; M.nightMats.push(M.saptaGlass);
  M.white = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.4, side: THREE.DoubleSide, emissive: 0xfff4e0, emissiveIntensity: 0 }); M.white.userData.nightE = 0.05; M.nightMats.push(M.white);
  M.concrete = new THREE.MeshStandardMaterial({ color: 0xd6d2c9, roughness: 0.8 });
  M.cable = new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.3, metalness: 0.7 });
  M.redRoof = new THREE.MeshStandardMaterial({ color: 0xa52c2a, roughness: 0.55 }); M.greenRoof = new THREE.MeshStandardMaterial({ color: 0x1a3a36, roughness: 0.55 });
  M.cream = new THREE.MeshStandardMaterial({ color: 0xfff1d0, roughness: 0.4, emissive: 0xffe0a0, emissiveIntensity: 0 }); M.cream.userData.nightE = 0.8; M.nightMats.push(M.cream);
  M.goldMatte = new THREE.MeshStandardMaterial({ color: 0xb58027, roughness: 0.45, metalness: 0.6 });
}
function buildInfra(city, Q) {
  prepareInfraMaterials(city);
  buildAirport(city, Q); buildAirportPlus(city, Q); buildStation(city, Q); buildMetro(city, Q); buildCableStays(city, Q); buildLakeBridgeAndCableCar(city, Q);
  buildWheel(city, Q); buildFerry(city, Q); buildSmartHighway(city, Q); buildRenewables(city, Q);
}

/* ================================================================ the airport, grown: a wire fence round its edge, a second passenger
   terminal with a pier, a cargo terminal with freighters and a container yard, solar arrays on the empty ground,
   and buses between the terminals and the city. Local frame as in buildAirport: x along v, z towards the city. */
function buildAirportPlus(city, Q) {
  const { scene, ground, mats: M } = city, A = AIRPORT, h = ground.h, lvl = h(A.cta[0], A.cta[1]), rnd = rng(5150), lowQ = Q.level === 'low' || Q.low;
  const W = (x, z) => A.at(-z, x);
  const grp = new THREE.Group(); grp.position.set(A.cta[0], lvl, A.cta[1]); grp.rotation.y = -Math.PI / 4; grp.scale.setScalar(A.S); scene.add(grp);
  const put = (geo, mat, x = 0, y = 0, z = 0, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast && Q.shadows; m.receiveShadow = Q.shadows; grp.add(m); return m; };
  const off = (c, f) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
  const apronM = off(0x80868b, -2), asphalt = off(0x3b3e43, -3), lineM = off(0xf3efe2, -5), yellowM = off(0xe7b43a, -5);
  const vc = [], acc = new Acc(), roofAcc = new Acc();
  const box = (w, hh, d, x, y, z, col) => { const g = new THREE.BoxGeometry(w, hh, d); g.translate(x, y + hh / 2, z); vc.push(colorize(g.toNonIndexed(), col)); };
  /* --- Terminal 2: a long hall under six shallow vaults and a glazed pier with gates on both sides */
  put(flatStrip(480, 800), apronM, 860, 0.2, -200);
  for (let z = -560; z <= 180; z += 50) for (const s of [-1, 1]) put(flatStrip(0.6, 30), yellowM, 860 + s * 58, 0.24, z + 25);
  put(new THREE.BoxGeometry(320, 20, 70), M.glassHall, 860, 10, 235, true);
  for (let i = 0; i < 6; i++) { const g = new THREE.CylinderGeometry(27, 27, 74, 24, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.scale(1, 0.3, 1); g.rotateY(Math.PI / 2); put(g, M.cream, 860 + (i - 2.5) * 53.3, 20, 235, true); }
  put(new THREE.BoxGeometry(324, 1.6, 74), M.goldMatte, 860, 20.3, 235);
  put(new THREE.BoxGeometry(40, 12, 580), M.glassHall, 860, 6, -90, true); put(new THREE.BoxGeometry(44, 1.2, 584), M.greenRoof, 860, 12.6, -90);
  { const gates = [], jb = []; for (let z = -355; z <= 170; z += 52.5) for (const s of [-1, 1]) gates.push([860 + s * 60, z, s > 0 ? -Math.PI / 2 : Math.PI / 2]);
    const spans=parkJets(city,grp,gates,'pier'); gates.forEach(([x, z, yaw], i) => { const fx = Math.sin(yaw); beamGeo([x + fx * spans[i]*.32, spans[i]*.123, z + 3], [x + fx * 40, 4.6, z + 3], 3.2, jb); });
    put(mergeGeometries(jb), M.concrete); city.t2Gates = gates.length; }
  // landside: kerb road and a multi-storey car park, inside the curve of the fence
  const zmax = (x) => 1900 * Math.sqrt(Math.max(0, 1 - (x / 1720) ** 2)) - 1220; // the fence line on the city side
  put(flatStrip(370, 16), asphalt, 825, 0.26, 290);
  { const garTex = canvasTex(128, 128, (g) => { g.fillStyle = '#cfcac0'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#3c4248'; for (let y = 0; y < 4; y++) g.fillRect(0, y * 32 + 12, 128, 14); }); garTex.wrapS = garTex.wrapT = THREE.RepeatWrapping; garTex.repeat.set(5, 1);
    put(new THREE.BoxGeometry(120, 14, 100), new THREE.MeshStandardMaterial({ map: garTex, roughness: 0.8 }), 760, 7, 362, true);
    for (let z = 320; z <= 404; z += 6) for (let x = 706; x <= 814; x += 3.4) if (rnd() < 0.55) box(1.8, 1.45, 4.3, x, 14, z, [[0.85, 0.86, 0.88], [0.15, 0.16, 0.18], [0.7, 0.15, 0.12], [0.3, 0.42, 0.62]][(rnd() * 4) | 0]); }
  // service roads from the first terminal round the apron to Terminal 2 and to the cargo terminal
  const roadPts = (sg) => [[18 * sg, 190], [18 * sg, 612], [420 * sg, 612], [600 * sg, 470], [640 * sg, 300], [(sg > 0 ? 1010 : 1010) * sg, 300]].map(([x, z]) => W(x, z));
  for (const sg of [-1, 1]) { const rp = resample(roadPts(sg), 5, false); scene.add(new THREE.Mesh(ribbon(rp, false, -7, 7, (x, z) => h(x, z), 0.3, 20, { across: 1 }), asphalt)); }
  /* --- cargo terminal: two sheds, truck docks, a container yard and freighters on their own apron */
  put(flatStrip(480, 680), apronM, -860, 0.2, -260);
  [[120, '#c7d0d6'], [222, '#d5d9dc']].forEach(([z, col]) => { acc.box(-860, 0, z, 300, 78, 20, 0, hex(col), { sx: 6, sy: 5, topAcc: roofAcc, topCol: [0.92, 0.93, 0.94] }); box(300, 2.2, 0.4, -860, 15, z - 39.3, [0.16, 0.32, 0.6]); });
  for (let x = -1000; x <= -720; x += 13) { box(2.6, 3.4, 3, x, 0, 272, [0.85, 0.85, 0.86]); box(2.6, 3.8, 12, x, 0.6, 280, [0.92, 0.92, 0.9]); box(3.6, 0.2, 4, x, 0, 266, [0.2, 0.2, 0.22]); }
  for (let x = -1000; x <= -720; x += 26) box(8, 4.2, 0.4, x, 0, 262.6, [0.35, 0.37, 0.4]);
  const CONT = [[0.7, 0.18, 0.14], [0.15, 0.32, 0.62], [0.2, 0.5, 0.3], [0.88, 0.5, 0.12], [0.55, 0.56, 0.58], [0.82, 0.78, 0.7]];
  for (let bx = 0; bx < 4; bx++) for (let bz = 0; bz < 3; bz++) for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) { const x = -1050 + bx * 100 + i * 13.2, z = -565 + bz * 72 + j * 6.4, n = 1 + ((rnd() * 4) | 0); for (let k = 0; k < n; k++) box(12.2, 2.6, 2.45, x, 0.25 + k * 2.62, z, CONT[(rnd() * CONT.length) | 0]); }
  { const fr = []; for (let i = 0; i < 8; i++) fr.push([-1055 + i * 54, -110, 0]); for (let i = 0; i < 4; i++) fr.push([-1028 + i * 108, -270, 0]);
    parkJets(city,grp,fr,'cargo');
    fr.forEach(([x, z]) => { for (let k = 0; k < 4; k++) box(2.2, 1.6, 3, x + 8, 0.25, z + 30 + k * 4, [0.75, 0.76, 0.78]); box(2.2, 2, 4, x + 8, 0.25, z + 47, [0.95, 0.75, 0.15]); }); }
  /* --- solar arrays on the empty ground either side, panels tilted south */
  const pan = [];
  /* --- 24 solar shades: steel canopies with panels on their roofs over a staff car park and bus bays, 12 each side */
  const shadeCols = [], shadeEdge = [], shadeRoofs = [];
  for (const sg of [-1, 1]) { put(flatStrip(262, 196), asphalt, sg * 1265, 0.24, -468);
    for (const xc of [1185, 1265, 1345]) for (const zc of [-540, -492, -444, -396]) { const x = sg * xc, H = 5.6;
      for (const dx of [-27, -9, 9, 27]) for (const dz of [-11, 11]) box(0.45, H, 0.45, x + dx, 0, zc + dz, [0.82, 0.83, 0.85]);
      for (const dz of [-11, 11]) box(72, 0.6, 0.6, x, H - 0.6, zc + dz, [0.86, 0.87, 0.88]);
      const g = new THREE.BoxGeometry(74, 0.25, 34); g.rotateX(-0.12); g.translate(x, H + 0.9, zc); shadeRoofs.push(g.toNonIndexed());
      box(74.4, 0.5, 0.5, x, H + 2.6, zc - 17.1, [0.95, 0.95, 0.94]); box(74.4, 0.5, 0.5, x, H - 0.9, zc + 17.1, [0.95, 0.95, 0.94]);
      for (let u = -33; u <= 33; u += 3.2) for (const dz of [-8, 8]) if (rnd() < 0.8) box(1.8, 1.45, 4.3, x + u, 0.25, zc + dz, [[0.85, 0.86, 0.88], [0.15, 0.16, 0.18], [0.7, 0.15, 0.12], [0.3, 0.42, 0.62], [0.62, 0.64, 0.66]][(rnd() * 5) | 0]); } }
  { const t = canvasTex(64, 64, (g) => { g.fillStyle = '#1d2c52'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#8ea0c4'; g.lineWidth = 1; for (let i = 0; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1);
    const rg = mergeGeometries(shadeRoofs); { const p = rg.attributes.position, u = rg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 2, p.getZ(i) / 3.4); }
    put(rg, new THREE.MeshStandardMaterial({ map: t, roughness: 0.25, metalness: 0.55 }), 0, 0, 0, true); }
  for (const sg of [-1, 1]) for (let z = -585; z <= 560; z += 8.5) { const x0 = z < -365 ? 1410 : 1135, x1 = Math.min(1690, 1720 * Math.sqrt(Math.max(0, 1 - ((z + 1250) / 1900) ** 2))); if (x1 - x0 < 30) continue;
    const L = x1 - x0, xc = sg * (x0 + x1) / 2, g = new THREE.BoxGeometry(L, 0.12, 4.4); g.rotateX(0.33); g.translate(xc, 1.9, z); pan.push(g.toNonIndexed()); if (!lowQ) for (let k = x0 + 10; k < x1; k += 40) box(0.25, 1.6, 0.25, sg * k, 0, z, [0.55, 0.56, 0.58]); }
  for (const s of [-1, 1]) for (const z of [-420, -120]) box(8, 3, 5, s * 1400, 0, z, [0.85, 0.86, 0.84]);
  { const t = canvasTex(64, 64, (g) => { g.fillStyle = '#1d2c52'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#7d8fb3'; g.lineWidth = 1; for (let i = 0; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(50, 1);
    put(mergeGeometries(pan), new THREE.MeshStandardMaterial({ map: t, roughness: 0.28, metalness: 0.5 }), 0, 0, 0, false); }
  if (acc.count) put(acc.geometry(), M.house, 0, 0, 0, true); if (roofAcc.count) put(roofAcc.geometry(), M.house);
  if (vc.length) put(mergeGeometries(vc), M.vehicle, 0, 0, 0, !lowQ);
  /* --- the fence: chain-link on steel posts with three strands of barbed wire, gaps for the road and the rail */
  { const tex = canvasTex(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = '#d7dbe0'; g.lineWidth = 3; for (let i = -64; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    let carry = null; const corners = [[-1720, -1220]], pos = [], uv = [], wire = [], posts = []; for (let i = 0; i <= 140; i++) { const t = i / 140 * Math.PI; corners.push([1720 * Math.cos(t), 1900 * Math.sin(t) - 1220]); }
    const gap = (x, z) => distToPolyline(x, z, AIRRAIL()) < 22 || distToPolyline(x, z, BULLET()) < 22 || HIGHWAYS.some((hw) => distToPolyline(x, z, hw.pts) < HWY_W / 2 + 8) || inWater(x, z, 2);
    for (let c = 0; c < corners.length - 1; c++) { const [ax, az] = corners[c], [bx, bz] = corners[c + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 3.5); let prev = c > 0 ? carry : null;
      const ox = (bz - az) / L, oz = -(bx - ax) / L, HW = [2.62, 2.78, 2.94]; // outward in the local frame
      for (let i = c > 0 ? 1 : 0; i <= n; i++) { const lx = ax + (bx - ax) * i / n, lz = az + (bz - az) * i / n, [x, z] = W(lx, lz), y = h(x, z), s = i * L / n;
        if (gap(x, z)) { prev = null; continue; } posts.push([x, y, z]);
        const ks = [0.12, 0.24, 0.36].map((k) => W(lx + ox * k, lz + oz * k));
        if (prev) { const { x: px, y: py, z: pz, s: ps } = prev; pos.push(px, py, pz, x, y, z, x, y + 2.5, z, px, py, pz, x, y + 2.5, z, px, py + 2.5, pz); uv.push(ps / 1.6, 0, s / 1.6, 0, s / 1.6, 1.56, ps / 1.6, 0, s / 1.6, 1.56, ps / 1.6, 1.56);
          ks.forEach((q, k) => wire.push(prev.ks[k][0], py + HW[k], prev.ks[k][1], q[0], y + HW[k], q[1])); }
        prev = { x, y, z, s, ks }; } carry = prev ? Object.assign({}, prev, { s: 0 }) : null; }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.computeVertexNormals();
    const fm = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: tex, color: 0xaab2b9, metalness: 0.55, roughness: 0.45, alphaTest: 0.35, side: THREE.DoubleSide })); scene.add(fm);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x4c5056 })));
    const pg = new THREE.CylinderGeometry(0.06, 0.06, 3.1, 5); pg.translate(0, 1.55, 0); const pim = new THREE.InstancedMesh(pg, M.metal || M.concrete, posts.length); posts.forEach(([x, y, z], i) => setYaw(pim.instanceMatrix.array, i, x, y, z, 0)); scene.add(pim);
    // Reflective post caps follow the airfield perimeter, including the curved apron.
    const markers=posts.filter((_,i)=>i%12===0);
    const amber=new THREE.MeshStandardMaterial({color:0xffcb72,emissive:0xff9b34});
    const caps=new THREE.InstancedMesh(new THREE.BoxGeometry(.74,.48,.74),amber,markers.length);
    markers.forEach(([x,y,z],i)=>caps.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,y+3.24,z)));
    city.scene.add(caps);city.nightHooks.push(n=>amber.emissiveIntensity=.15+n*1.8);
    city.airportFence = { posts: posts.length }; }
  /* --- the terminal gardens in 3D: flame-of-the-forest (palash) along the entrance parterres, sal round the side
     parterres, mahua at the corners, and fountain jets in the reflecting pools */
  { const T = []; // [x, z, kind]
    for (const sg of [-1, 1]) { for (let z = 200; z <= 420; z += 20) T.push([sg * 110, z, 0], [sg * 16, z + 10, 0]);
      for (let x = 205; x <= 355; x += 15) for (const d of [-1, 1]) T.push([sg * x, d * 98, 1]);
      for (const [x, z] of [[130, 470], [175, 505], [215, 470], [60, 470]]) T.push([sg * x, z, 2]); }
    const SH = [[4.4, 3.8, 4.4, 2.2], [2.6, 6.5, 2.6, 5.5], [6.2, 4.2, 6.2, 2.4]], COL = [[0.93, 0.4, 0.08], [0.16, 0.36, 0.16], [0.36, 0.45, 0.2]];
    const cg = canopyGeometry('round'), im = new THREE.InstancedMesh(cg, M.tree, T.length), tg = new THREE.CylinderGeometry(0.22, 0.32, 1, 6); tg.translate(0, 0.5, 0); const tr = new THREE.InstancedMesh(tg, M.trunk, T.length);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    T.forEach(([x, z, k], i) => { const [a, b, c, t] = SH[k], j = 0.85 + rnd() * 0.3; m4.compose(v.set(x, 0.2 + t * j + b * j * 0.9, z), qq, sc.set(a * j, b * j, c * j)); im.setMatrixAt(i, m4); const C = COL[k]; im.setColorAt(i, col.setRGB(C[0] * (0.85 + rnd() * 0.3), C[1] * (0.85 + rnd() * 0.3), C[2])); m4.compose(v.set(x, 0.1, z), qq, sc.set(1, t * j + 1, 1)); tr.setMatrixAt(i, m4); });
    im.castShadow = Q.shadows; grp.add(im, tr);
    const jets = [], jm = new THREE.MeshStandardMaterial({ color: 0xeaf6fb, transparent: true, opacity: 0.55, roughness: 0.2, depthWrite: false });
    for (const sg of [-1, 1]) for (const d of [-1, 1]) for (let k = 0; k < 7; k++) { const x = sg * (236 + k * 14.3), H = k === 3 ? 12 : 4 + (k % 2) * 3; const c = new THREE.CylinderGeometry(0.25, 0.5, H, 8); c.translate(x, 0.3 + H / 2, d * 43); jets.push(c.toNonIndexed()); const sp = new THREE.SphereGeometry(1.4 + H * 0.12, 10, 6); sp.scale(1, 0.6, 1); sp.translate(x, 0.3 + H, d * 43); jets.push(sp.toNonIndexed()); }
    put(mergeGeometries(jets), jm);
    if (!lowQ) { const em = []; for (const sg of [-1, 1]) for (const d of [-1, 1]) for (let k = 0; k < 7; k++) em.push({ p: [sg * (236 + k * 14.3), 0.4, d * 43], h: k === 3 ? 12 : 4 + (k % 2) * 3, s: 1.6, n: 34 }); const spr = sprayPoints(em, { size: 0.9 }); grp.add(spr); city.movers.push(() => { spr.userData.U.uTime.value = city.time; }); } }
  /* --- buses: the city route from Terminal 1 to the civic centre, and a shuttle between the two terminals */
  { const busParts = [colorize(new THREE.BoxGeometry(2.55, 2.3, 12).translate(0, 1.75, 0).toNonIndexed(), [0.1, 0.52, 0.44]), colorize(new THREE.BoxGeometry(2.62, 0.9, 10.6).translate(0, 2.3, 0.2).toNonIndexed(), [0.1, 0.12, 0.16]), colorize(new THREE.BoxGeometry(2.5, 0.35, 11.4).translate(0, 3.05, 0).toNonIndexed(), [0.95, 0.95, 0.93]), colorize(new THREE.BoxGeometry(2.6, 0.5, 12.05).translate(0, 0.85, 0).toNonIndexed(), [0.93, 0.68, 0.12])];
    const bus = mergeGeometries(busParts), arc = (r, a0, a1) => { const o = [], n = Math.ceil(Math.abs(a1 - a0) * D2R * r / 8); for (let i = 0; i <= n; i++) o.push(polar(r, a0 + (a1 - a0) * i / n)); return o; };
    const cityRoute = [A.at(-200, 0), polar(R.outer + 4, 45), ...arc(R.outer + 4, 45, 30).slice(1), ...[R.outer - 40, R.l3, R.l2, R.l1, R.inner + 18].map((r) => polar(r, 30))];
    const shuttle = roadPts(1).slice(0, 5).concat([W(860, 300)]);
    const routes = [{ P: pathLookup(resample(cityRoute, 6, false)), n: 10, v: 13 }, { P: pathLookup(resample(shuttle, 6, false)), n: 4, v: 9 }], all = [];
    routes.forEach((rt) => { for (let i = 0; i < rt.n; i++) all.push({ P: rt.P, s: rt.P.len * (i + 0.5) / rt.n, dir: i % 2 ? -1 : 1, v: rt.v, wait: 0 }); });
    const im = new THREE.InstancedMesh(bus, M.vehicle, all.length); im.frustumCulled = false; im.castShadow = Q.shadows && !lowQ; scene.add(im); const t = [0, 0, 0, 0];
    city.movers.push((dt) => { const a = im.instanceMatrix.array; all.forEach((b, i) => { if (b.wait > 0) b.wait -= dt; else { b.s += b.v * dt * b.dir; if (b.s > b.P.len - 4) { b.s = b.P.len - 4; b.dir = -1; b.wait = 8; } if (b.s < 4) { b.s = 4; b.dir = 1; b.wait = 8; } }
      b.P.at(b.s, t); const o = 3.3 * b.dir, x = t[0] + t[3] * o, z = t[1] - t[2] * o; setYaw(a, i, x, h(x, z) + 0.45, z, Math.atan2(t[2], t[3]) + (b.dir < 0 ? Math.PI : 0)); }); im.instanceMatrix.needsUpdate = true; });
    // shelters at both ends of the city route and at Terminal 2
    const sh = []; for (const [x, z] of [polar(R.inner + 30, 32), A.at(-215, 22), W(860, 306)]) { const y = h(x, z); const r = new THREE.BoxGeometry(14, 0.4, 4); r.translate(x, y + 3, z); sh.push(colorize(r.toNonIndexed(), [0.1, 0.52, 0.44])); for (const d of [-6, 6]) { const p = new THREE.BoxGeometry(0.3, 3, 0.3); p.translate(x + d, y + 1.5, z); sh.push(colorize(p.toNonIndexed(), [0.7, 0.7, 0.72])); } }
    scene.add(new THREE.Mesh(mergeGeometries(sh), M.vehicle)); city.airportBuses = all.length; }
  const lp = W(860, 120), cp = W(-860, 180), [cx, cz] = A.cta;
  city.labels.push({ id: 'terminal2', name: 'Airport Terminal 2', p: [lp[0], lvl + 70, lp[1]], cam: [W(1300, 700)[0], lvl + 380, W(1300, 700)[1]], text: 'A long hall under six shallow cream vaults, with a glazed pier and 22 gates on its two sides, a kerbside road and a multi-storey car park. A shuttle bus links it with the first terminal.', minor: true });
  city.labels.push({ id: 'cargo', name: 'Air cargo terminal', p: [cp[0], lvl + 60, cp[1]], cam: [W(-1300, 700)[0], lvl + 380, W(-1300, 700)[1]], text: 'Two cargo sheds with truck docks, a yard of shipping containers and freighters on their own apron. Solar arrays fill the empty ground at both ends of the terminals, and a wire fence runs round the whole airport.', minor: true });
  city.labels.push({ id: 'airportbus', name: 'Airport buses', p: [A.at(-260, 0)[0], h(...A.at(-260, 0)) + 40, A.at(-260, 0)[1]], cam: [A.at(-520, 160)[0], lvl + 160, A.at(-520, 160)[1]], text: 'Ten buses run between the first terminal and the civic centre along the airport road, the outer ring and the 30-degree boulevard; four more shuttle between the two terminals.', minor: true });
  void cx; void cz;
}

/* ================================================================ paddy behind the airport
   Behind the runways: paddy fields in small bunded plots, three ponds ringed with trees, and a canal from the main
   canal that runs up the east side of the airport and along the back of the fields, with feeder channels and a boat
   stop by the fence. Built after the villages so it never displaces one. */
function buildAirportFarms(city, Q) {
  if (city.raceTrack) return;
  const { scene, ground, mats: M } = city, A = AIRPORT, h = ground.h, rnd = rng(7311), lowQ = Q.level === 'low' || Q.low;
  const W = (x, z) => A.atRaw(-z, x), YAW = -Math.PI / 4, vill = city.villages || [];
  const nearVillage = (x, z, m) => vill.some(([vx, vz]) => Math.hypot(x - vx, z - vz) < 100 + m);
  const trees = [], plots = [], bunds = [], water = [];
  // the canal, dug in like the main canal: water 1.5 m down between stone banks, a grassed towpath each side
  const B = BRANCH(), main = B.main, spur = B.arm, wl = (x, z) => h(x, z) - WATER_DROP;
  const runs = (pts, test) => { const out = []; let run = []; pts.forEach((p) => { if (test(p[0], p[1])) run.push(p); else { if (run.length > 1) out.push(run); run = []; } }); if (run.length > 1) out.push(run); return out; };
  const underRoad = (x, z) => HIGHWAYS.some((hw) => distToPolyline(x, z, hw.pts) < HWY_W / 2 + 3);
  const clear = (x, z) => !HIGHWAYS.some((hw) => distToPolyline(x, z, hw.pts) < HWY_W / 2 + 6) && canalDist(x, z) > 24 && distToPolyline(x, z, BULLET()) > 14 && !nearVillage(x, z, 0);
  const fromMain = (p) => Math.hypot(p[0] - B.start[0], p[1] - B.start[1]) > 27, verge = [], bank = new Acc();
  for (const C of [main, spur]) { const wpts = C.filter((p) => C !== main || fromMain(p)), wm = new THREE.Mesh(ribbon(wpts, false, -10, 10, wl, 0, 30, { across: 2 }), M.water); { const p = wm.geometry.attributes.position, u = wm.geometry.attributes.uv; for (let k = 0; k < p.count; k++) u.setXY(k, p.getX(k) / 45, p.getZ(k) / 45); } wm.receiveShadow = false; scene.add(wm);
    runs(wpts, (x, z) => !underRoad(x, z)).forEach((r) => { for (const sd of [1, -1]) { wallStrip(r, false, sd * 10, -WATER_DROP - 0.6, 0.35, h, 3, bank, hex('#cbb08c'), sd < 0); wallStrip(r, false, sd * 10, -WATER_DROP - 0.6, 0.35, h, 3, bank, hex('#cbb08c'), sd > 0); verge.push(ribbon(r, false, sd > 0 ? 10.4 : -62, sd > 0 ? 62 : -10.4, h, 0.09, 20, { across: 1 })); } });
    for (let i = 0; i < C.length; i += 3) for (const sd of [-1, 1]) { const a = C[Math.max(0, i - 1)], b = C[Math.min(C.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, x = C[i][0] - dz / L * 18 * sd, z = C[i][1] + dx / L * 18 * sd; if (rnd() < 0.75 && clear(x, z) && fromMain(C[i])) trees.push([x, z, 3.2 + rnd() * 1.6]); }
    for (let i = 0; i < C.length; i += 3) city.reserve(C[i][0], C[i][1], 30); }
  addMesh(city, bank.geometry(), M.stoneV, false, true);
  if (verge.length) { const vm = new THREE.Mesh(mergeGeometries(verge.map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; })), new THREE.MeshStandardMaterial({ color: 0x84995a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); vm.receiveShadow = Q.shadows; scene.add(vm); }
  // where the canal passes under the east expressway: parapets along both edges of the road
  { const hw = HIGHWAYS.find((q) => q.id === 'e'); let best = null; for (const p of main) { const d = distToPolyline(p[0], p[1], hw.pts); if (!best || d < best.d) best = { d, p }; }
    if (best && best.d < 10) { const H = hw.pts, P = best.p; let k = 1, bd = 1e9; for (let i = 1; i < H.length; i++) { const d = distToPolyline(P[0], P[1], [H[i - 1], H[i]]); if (d < bd) { bd = d; k = i; } }
      const dx = H[k][0] - H[k - 1][0], dz = H[k][1] - H[k - 1][1], L = Math.hypot(dx, dz), tx = dx / L, tz = dz / L, parts = [];
      for (const sd of [-1, 1]) { const ox = -tz * (HWY_W / 2 + 0.4) * sd, oz = tx * (HWY_W / 2 + 0.4) * sd, g = new THREE.BoxGeometry(0.5, 1.1, 34); g.rotateY(Math.atan2(tx, tz)); const y = h(P[0], P[1]); g.translate(P[0] + ox, y + 0.85, P[1] + oz); parts.push(g.toNonIndexed()); }
      scene.add(new THREE.Mesh(mergeGeometries(parts), M.concrete || M.stoneV)); } }
  // the boat stop by the fence: a basin, a jetty with a shelter and a launch tied up
  { const [sx, sz] = W(0, -1300), y = wl(sx, sz) + 1.2, parts = [], g = new THREE.PlaneGeometry(46, 30); g.rotateX(-Math.PI / 2); g.rotateY(YAW); g.translate(sx, y - 1.18, sz); const bm = new THREE.Mesh(g, M.water); scene.add(bm);
    const add = (geo, x, yy, z, col) => { geo.rotateY(YAW); const [wx, wz] = W(x, z); geo.translate(wx, y + yy, wz); parts.push(colorize(geo.toNonIndexed(), col)); };
    add(new THREE.BoxGeometry(30, 0.6, 5), 0, 0.5, -1285, [0.72, 0.66, 0.56]); add(new THREE.BoxGeometry(14, 0.35, 5), 0, 3.6, -1283, [0.1, 0.52, 0.44]); for (const d of [-6, 6]) add(new THREE.BoxGeometry(0.3, 3.2, 0.3), d, 0.6, -1283, [0.6, 0.6, 0.62]);
    add(new THREE.BoxGeometry(11, 1, 3.2), 4, 0.1, -1292, [0.92, 0.9, 0.86]); add(new THREE.BoxGeometry(5, 1.4, 2.6), 3, 1.1, -1292, [0.12, 0.5, 0.62]);
    scene.add(new THREE.Mesh(mergeGeometries(parts), M.vehicle)); city.reserve(sx, sz, 30);
    city.labels.push({ id: 'paddystop', name: 'Paddy canal stop', p: [sx, y + 30, sz], cam: [W(160, -1520)[0], y + 140, W(160, -1520)[1]], minor: true, text: 'A canal from the main canal runs up the east side of the airport and along the back of the paddy fields, with feeder channels between the plots. The boat stop sits just outside the airport fence.' }); }
  // three ponds ringed with trees
  const ponds = [[-1100, -1800, 46], [320, -1960, 60], [1250, -1760, 40]].map(([lx, lz, r]) => { const [x, z] = W(lx, lz); return [x, z, r]; }).filter(([x, z, r]) => clear(x, z) && !nearVillage(x, z, r));
  ponds.forEach(([x, z, r]) => { let top = -1e9; for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; top = Math.max(top, h(x + Math.cos(a) * r, z + Math.sin(a) * r)); } top = Math.max(top, h(x, z)) + 0.15;
    const sh = new THREE.Shape(); for (let k = 0; k <= 32; k++) { const a = k / 32 * TAU, rr = r * (0.86 + 0.14 * Math.sin(3 * a + x)); k ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const g = new THREE.ShapeGeometry(sh, 4); g.rotateX(-Math.PI / 2); g.translate(x, top, z); const wm = new THREE.Mesh(g, M.water); wm.receiveShadow = false; scene.add(wm);
    const rg = new THREE.RingGeometry(r * 0.84, r + 9, 40, 1); rg.rotateX(-Math.PI / 2); { const p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const px = p.getX(i) + x, pz = p.getZ(i) + z, d = Math.hypot(p.getX(i), p.getZ(i)); p.setXYZ(i, px, d < r ? top - 0.05 : h(px, pz) + 0.15, pz); } } rg.computeVertexNormals(); bunds.push(colorize(rg.toNonIndexed(), [0.42, 0.52, 0.3]));
    for (let k = 0; k < 22; k++) { const a = k / 22 * TAU + rnd() * 0.1, d = r + 14 + rnd() * 10; trees.push([x + Math.cos(a) * d, z + Math.sin(a) * d, 3.6 + rnd() * 2]); }
    city.reserve(x, z, r + 26); });
  // plots: 40 m by 30 m behind low earth bunds, in the greens of growing rice, a few freshly flooded or ripening
  const GREENS = [[0.27, 0.5, 0.1], [0.33, 0.56, 0.12], [0.23, 0.44, 0.1], [0.38, 0.58, 0.15]], WET = [0.22, 0.34, 0.3], GOLD = [0.62, 0.56, 0.2];
  const inPond = (x, z, m) => ponds.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r + 22 + m);
  const nearCanal = (x, z) => distToPolyline(x, z, main) < 66 || distToPolyline(x, z, spur) < 64;
  let nPlots = 0; const later = [];
  for (let lx = -1700; lx <= 1700; lx += 42) for (let lz = -1305; lz >= -2180; lz -= 32) { const [x, z] = W(lx, lz);
    if (lz > -1460 && Math.abs(lx) < 30) continue; if (nearCanal(x, z) || inPond(x, z, 0) || !clear(x, z) || nearVillage(x, z, 30) || airD(x, z) < 40 || city.blocked(x, z, 20)) continue;
    const g = new THREE.PlaneGeometry(40, 30, 2, 2); g.rotateX(-Math.PI / 2); g.rotateY(YAW); g.translate(x, 0, z); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)) + 0.34); g.computeVertexNormals();
    const k = rnd(), col = k < 0.1 ? WET : k < 0.18 ? GOLD : GREENS[(rnd() * GREENS.length) | 0]; plots.push(colorize(g.toNonIndexed(), col, true));
    const b = new THREE.PlaneGeometry(42, 32, 2, 2); b.rotateX(-Math.PI / 2); b.rotateY(YAW); b.translate(x, 0, z); const q = b.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, h(q.getX(i), q.getZ(i)) + 0.24); b.computeVertexNormals(); bunds.push(colorize(b.toNonIndexed(), [0.55, 0.47, 0.33]));
    if (rnd() < 0.025) trees.push([x + 19, z + 14, 3.4 + rnd() * 1.6]); nPlots++;
    if (((lx + 1700) / 42 | 0) % 4 === 0 && (((-1305 - lz) / 32) | 0) % 4 === 0) later.push([x, z]); }
  later.forEach(([x, z]) => city.reserve(x, z, 95));
  // feeder channels across the fields every five plots
  for (let lx = -1658; lx <= 1700; lx += 210) { const pts = resample([W(lx - 21, -1461), W(lx - 21, -2170)], 8, false); runs(pts, (x, z) => clear(x, z) && !inPond(x, z, 4) && airD(x, z) > 40).forEach((r) => water.push(ribbon(r, false, -1.6, 1.6, (x, z) => h(x, z) + 0.16, 0, 20, { across: 1 }))); }
  const tex = canvasTex(64, 64, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#8fa47a'; for (let i = 0; i < 64; i += 4) g.fillRect(i, 0, 2, 64); }); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (plots.length) { const m = new THREE.Mesh(mergeGeometries(plots), new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = Q.shadows; scene.add(m); }
  if (bunds.length) { const m = new THREE.Mesh(mergeGeometries(bunds.map((g) => { g.deleteAttribute('uv'); return g; })), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); m.receiveShadow = Q.shadows; scene.add(m); }
  if (water.length) { const m = new THREE.Mesh(mergeGeometries(water.map((g) => g.index ? g.toNonIndexed() : g)), M.water); scene.add(m); }
  // scattered shade trees in clumps between the plots
  for (let i = 0; i < 40; i++) { const [cx, cz] = W(-1650 + rnd() * 3300, -1320 - rnd() * 860); if (!clear(cx, cz) || inPond(cx, cz, 0) || airD(cx, cz) < 30) continue; for (let k = 0; k < 5; k++) trees.push([cx + (rnd() - 0.5) * 30, cz + (rnd() - 0.5) * 30, 3.4 + rnd() * 2]); }
  if (trees.length) { const g = canopyGeometry('round'), im = new THREE.InstancedMesh(g, M.tree, trees.length), tg = new THREE.CylinderGeometry(0.16, 0.24, 1, 5); tg.translate(0, 0.5, 0); const tr = new THREE.InstancedMesh(tg, M.trunk, trees.length), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    trees.forEach(([x, z, s], i) => { const y = h(x, z); m4.compose(v.set(x, y + s * 1.3, z), qq, sc.setScalar(s)); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHSL(0.24 + rnd() * 0.08, 0.45, 0.27 + rnd() * 0.1)); m4.compose(v.set(x, y - 0.2, z), qq, sc.set(s * 0.6, s * 1.2, s * 0.6)); tr.setMatrixAt(i, m4); });
    im.castShadow = Q.shadows && !lowQ; scene.add(im, tr); city.treeCount = (city.treeCount || 0) + trees.length; }
  city.paddy = { plots: nPlots, ponds: ponds.length, trees: trees.length };
  const [lx, lz] = W(0, -1800);
  city.labels.push({ id: 'paddy', name: 'Paddy fields behind the airport', p: [lx, h(lx, lz) + 40, lz], cam: [W(600, -2500)[0], h(lx, lz) + 320, W(600, -2500)[1]], text: `About ${nPlots} paddy plots behind low earth bunds, three ponds ringed with trees and feeder channels from a new canal that runs from the main canal to a boat stop by the airport fence.` });
}

/* ---------------------------------------------------------------- airport */
// Compact garden courts along the water and in the gaps around the ring.
// Use both actual train paths (including turnbacks) when testing a parcel.
function gardenCourts(city,Q){
  if(city.raceTrack)return;
  const {ground:{h},mats,scene}=city,rnd=rng(8841),sites=city.courts=[],tracks=[];
  for(const l of city.crossLines)for(let d=l.stops[0]-52;d<=l.stops.at(-1)+52;d+=12)tracks.push(l.world(d));
  const banks=[...CORRIDOR(),...CANAL()],F=frames(banks,false);
  function trySite(x,z,r,bank,face){
    const d=Math.hypot(x,z);
    if(d<1245+r||sites.some(c=>Math.hypot(x-c.x,z-c.z)<c.r+r+14))return;
    if(tracks.some(([u,v])=>Math.abs(x-u)<r+26&&Math.hypot(x-u,z-v)<r+26))return;
    if(city.blocked(x,z,r)||onRoad(x,z,r+4)||inLake(x,z,r+25)||distToPolyline(x,z,banks)<r+108)return;
    if(city.buildings.some(([u,v,b])=>Math.abs(u-x)<r+b&&Math.hypot(x-u,z-v)<r+b+4))return;
    if(city.colonies?.sites.some(s=>d>=s.r0-r&&d<=s.r1+r&&Math.abs(angDiff(bearingOf(x,z),s.b))*D2R*d<(s.b1-s.b0)*D2R*d/2+r))return;
    for(let i=0;i<12;i++){
      const u=x+r*Math.cos(i*TAU/12),v=z+r*Math.sin(i*TAU/12);
      if(Math.abs(h(u,v)-h(x,z))>6||inWater(u,v,-35))return;
    }
    sites.push({x,z,r,bank,face,key:'court'+sites.length});
  }
  for(const r of [118,86])for(let i=80;i<banks.length-16;i+=4){
    const [u,v]=banks[i],[a,b]=F.N[i];
    for(const side of [1,-1]){
      const offset=(r+151)*side;
      trySite(u+a*offset,v+b*offset,r,true,Math.atan2(-a*side,-b*side));
    }
  }
  for(const r of [116,82,61])for(let D=1260+r;D<=2750&&sites.length<68;D+=86)
    for(let j=0;j<TAU*D&&sites.length<68;j+=92){
      const t=j/D;
      trySite(Math.sin(t)*D,Math.cos(t)*D,r,false,t+Math.PI);
    }
  const walls=new Acc(),trim=new Acc(),roads=[],walks=[],greens=[],ponds=[],trees=[];
  const cream=hex('#fff2db'),glass=hex('#54757a'),clay=hex('#b76641'),solar=hex('#304c65');
  const ring=(x,z,r)=>Array.from({length:64},(_,i)=>[x+r*Math.sin(i*TAU/64),z+r*Math.cos(i*TAU/64)]);
  const bands=(list,pts,half,y,closed=true)=>list.push(ribbon(pts,closed,-half,half,h,y,8));
  const lawn=(list,x,z,r,y)=>{
    const g=new THREE.CircleGeometry(r,48).rotateX(-Math.PI/2).translate(x,0,z),p=g.attributes.position;
    for(let i=0;i<p.count;i++)p.setY(i,h(p.getX(i),p.getZ(i))+y);
    list.push(g);
  };
  // Join neighbouring courts and the nearest public road where there is
  // a clear route. Stop at the edge of the carriageway.
  const destinations=[];
  for(const hw of HIGHWAYS)destinations.push(...resample(hw.pts,34,false));
  for(let a=0;a<360;a+=1.5)destinations.push(polar(R.outer,a));
  const links=[];
  for(const s of sites){
    const choices=[...sites.filter(t=>t!==s),...destinations.map(([x,z])=>({x,z,r:0}))]
      .map(t=>({t,d:Math.hypot(t.x-s.x,t.z-s.z)-s.r-t.r}))
      .filter(c=>c.d>0&&c.d<465).sort((a,b)=>a.d-b.d);
    let count=0,connected=false;
    for(const {t,d} of choices){
      if(count===3||(!t.r&&connected))continue;
      const L=d+s.r+t.r,u=(t.x-s.x)/L,v=(t.z-s.z)/L;
      const end=t.r?L-t.r+9:L-5;
      const pts=resample([[s.x+u*(s.r-9),s.z+v*(s.r-9)],[s.x+u*end,s.z+v*end]],7,false);
      if(pts.some(([x,z])=>inWater(x,z,-10)||city.inCircuit?.(x,z,8)||
          sites.some(o=>o!==s&&o!==t&&Math.hypot(x-o.x,z-o.z)<o.r+3)||
          city.reserved.some(([a,b,r])=>Math.abs(a-x)<r+3&&Math.hypot(a-x,b-z)<r+3)))continue;
      count++;if(!t.r)connected=true;
      if(t.r&&s.key>t.key)continue;
      bands(roads,pts,3.4,.32,false);links.push(pts);
      for(let i=3;i<pts.length-3;i+=2){
        const [x,z]=pts[i];
        if(!onRoad(x,z,12))trees.push([x+v*6,z-u*6,5+rnd()*2],[x-v*6,z+u*6,5+rnd()*2]);
      }
    }
  }
  city.courtLinks=links;
  let blocks=0;
  sites.forEach(({x,z,r,face,bank},idx)=>{
    const at=(a,t)=>[x+t*Math.sin(a),z+t*Math.cos(a)];
    const park=r*.34,colour=hex(['#f7e6c7','#f6f2e8','#e6c5a6','#efe3cd'][idx%4]);
    lawn(greens,x,z,r,.19);
    bands(walks,ring(x,z,park),1.7,.37);
    bands(roads,ring(x,z,r-9),4,.36);
    if(idx%3!==1)lawn(ponds,x,z,park*.38,.41);
    for(let j=0;j<4;j++){
      const a=face+j*Math.PI/2;
      bands(walks,resample([at(a,park*.41),at(a,r-13)],5,false),1.8,.39,false);
      bands(roads,[at(a,r-9),at(a,r+1)],3.6,.37,false);
    }
    for(let j=0;j<48;j++){
      const a=face+(j+.5)*TAU/48;
      trees.push([...at(a,r-2),4+rnd()*3]);
      if(j%2===0)trees.push([...at(a,park-5),5+rnd()*3]);
    }
    const rows=r>100?[r*.49,r*.76]:[r*.60];
    rows.forEach((R,k)=>{
      const n=Math.max(1,Math.floor((Math.PI*.5*R-8)/25)),w=Math.min(29,(R-8)*Math.PI*.5/n-6);
      for(let j=0;j<4;j++)for(let m=0;m<n;m++){
        const a=face+(j+(m+.5)/n)*Math.PI/2,[u,v]=at(a,R),y=h(u,v),D=r<72?12:15;
        const floors=(bank?4:3)+(idx+j+k)%3,top=y+floors*3.22;
        const box=(offset,b,W,H,depth,c)=>trim.box(u+offset*Math.sin(a),b,v+offset*Math.cos(a),W,depth,H,a,c);
        walls.box(u,y-1.4,v,w,D,top-y+1.4,a,colour,{sx:3.2,sy:3.22,top:false});
        box(0,top,w+1.5,.65,D+1.3,cream);
        box(0,top+.62,w-1,.18,D-1,idx%3?clay:glass);
        box(0,top+.77,w*.42,1.6,5,cream);box(0,top+2.4,w*.44,.25,5.3,solar);
        for(let f=1;f<floors;f++){
          box(D/2+.6,y+f*3.22,w*.76,.36,1.8,cream);
          box(D/2+1.4,y+f*3.22+.36,w*.76,.75,.22,glass);
        }
        city.buildings.push([u,v,Math.hypot(w,D)/2,top+2.7]);blocks++;
        if(m>0)trees.push([...at(a-Math.PI/4/n,R),5+rnd()*3]);
      }
    });
    city.reserve(x,z,r+2);
  });
  if(!blocks)return;
  addMesh(city,walls.geometry(),mats.resFacade);
  addMesh(city,trim.geometry(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78}));
  for(const [arr,color] of [[roads,0x67706e],[walks,0xe6c59b],[greens,0x84ad5b],[ponds,0x279793]])
    if(arr.length)addMesh(city,mergeGeometries(arr),new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide}),false);
  city.courtBlocks=blocks;
  city.avenueTrees=trees;
}

// Fine leaf clusters along streets, beside the water and in the gardens.
function avenuePlanting(city,Q){
  if(!city.avenueTrees)return;
  const h=city.ground.h,rng2=rng(3544),T={umbrella:[],round:[],tall:[]};
  const leaf=leafCardTexture(),mat=swayStandard(city,{map:leaf,alphaTest:.37,side:THREE.DoubleSide,roughness:.94,vertexColors:true},.055);
  const add=(x,z,s,i)=>T[i%7===0?'tall':i%3?'round':'umbrella'].push([x,z,s]);
  city.avenueTrees.forEach(([x,z,s],i)=>add(x,z,s,i));
  for(const g of RINGS)for(let i=0;i<TAU*g.r;i+=10)for(const side of [-1,1]){
    const [x,z]=polar(g.r+side*(g.w/2+6),i/g.r/D2R);
    if(!inWater(x,z,-6)&&!city.blocked(x,z,3,{trees:true})&&!city.inGallery(x,z,4)&&!crossCorridor(x,z,4))add(x,z,4.4+rng2()*3,i);
  }
  for(const path of [CANAL(),CORRIDOR()]){
    const F=frames(path,false);
    path.forEach(([u,v],i)=>{
      for(const sign of [-1,1])for(const r of [96,111,126]){
        const d=sign*(r+rng2()*8),x=u+F.N[i][0]*d,z=v+F.N[i][1]*d;
        if(!city.blocked(x,z,5,{trees:true})&&!inWater(x,z,-12)&&!city.inBlueCorridor(x,z,6))add(x,z,5+rng2()*5,i+r);
      }
    });
  }
  const m=new THREE.Object3D(),c=new THREE.Color();
  for(const [kind,group] of Object.entries(T)){
    const mesh=new THREE.InstancedMesh(cardTreeGeometry(kind),mat,group.length);
    group.forEach(([x,z,s],i)=>{
      m.position.set(x,h(x,z)-.12,z);m.rotation.y=rng2()*TAU;m.scale.set(s,s*(1+rng2()*.28),s);m.updateMatrix();
      mesh.setMatrixAt(i,m.matrix);
      mesh.setColorAt(i,c.setHex(i%29===0?0xffbf84:[0xe2efaf,0xb4d59e,0xf9ef9e,0x9bccac,0xdbe7c2][i%5]).multiplyScalar(1.24));
    });
    mesh.receiveShadow=Q.shadows;city.scene.add(mesh);city.treeCount+=group.length;
  }
}

function buildAirport(city, Q) {
  const { scene, ground, mats: M } = city, A = AIRPORT, lvl = ground.h(A.cta[0], A.cta[1]);
  // local frame: x = along v (southeast), z = -u (towards the city); helper from (p along v, q along u)
  const grp = new THREE.Group(); grp.position.set(A.cta[0], lvl, A.cta[1]); grp.rotation.y = -Math.PI / 4; grp.scale.setScalar(A.S); scene.add(grp);
  const P = (p, q) => [p, -q];
  const put = (geo, mat, x, y, z, ry = 0, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = cast && Q.shadows; m.receiveShadow = Q.shadows; grp.add(m); return m; };
  // apron with the emblem's gold and cream frame
  const apronMat = M.apron.clone(); apronMat.polygonOffset = true; apronMat.polygonOffsetFactor = -1; apronMat.polygonOffsetUnits = -1; put(flatStrip(1080, 1080), apronMat, 0, 0.2, 0);
  const frameMat = (c, f) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
  const gold = frameMat(0xb58027, -3), creamF = frameMat(0xfff3d6, -4);
  [[545, 12, gold], [530, 8, creamF]].forEach(([r, w, m]) => { put(flatStrip(2 * r + w, w), m, 0, 0.21, -r); const half2 = (2 * r + w) / 2 - 30; put(flatStrip(half2, w), m, -30 - half2 / 2, 0.21, r); put(flatStrip(half2, w), m, 30 + half2 / 2, 0.21, r); put(flatStrip(w, 2 * r - w), m, -r, 0.21, 0); put(flatStrip(w, 2 * r - w), m, r, 0.21, 0); });
  // runways and taxiways along v, on the far side from the city
  A.rw.forEach((c, i) => { const q = i ? 1100 : 720; put(flatStrip(60, A.len/A.S).rotateY(Math.PI / 2), M.runway, ...[0, 0.24, -q]); });
  [620, 910].forEach((q) => put(flatStrip(26, A.len/A.S - 160, (A.len/A.S - 160) / 50).rotateY(Math.PI / 2), M.taxiway, 0, 0.22, -q));
  [-1300, -650, 0, 650, 1300].forEach((p) => put(flatStrip(24, 560, 560 / 50), M.taxiway, p, 0.23, -(540 + 280)));
  // landside loop road round the hub
  const loopPts = []; { const hs = 170, rc = 40; for (let k = 0; k < 4; k++) { const cx = (k === 0 || k === 3 ? 1 : -1) * (hs - rc), cz = (k < 2 ? 1 : -1) * (hs - rc), a0 = [0, 90, 180, 270][k]; for (let j = 0; j <= 8; j++) { const a = (a0 + j * 90 / 8) * D2R; loopPts.push([cx + Math.cos(a) * rc, cz + Math.sin(a) * rc]); } } }
  const loopW = specWidth(ROAD_SPECS.blvd), { tex: lt, LEN } = roadTexture(ROAD_SPECS.blvd, 41);
  const loopWorld = resample(loopPts.map(([x, z]) => { const v = new THREE.Vector3(x, 0, z).applyAxisAngle(_up, -Math.PI / 4); return [A.cta[0] + v.x * A.S, A.cta[1] + v.z * A.S]; }), 4, true);
  addMesh(city, ribbon(loopWorld, true, -loopW / 2, loopW / 2, (x, z) => ground.h(x, z), 0.3, LEN, { across: 2 }), new THREE.MeshStandardMaterial({ map: lt, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), false, true);
  // hub: transit hall and the airport train station, with a gold roof (the emblem's centre)
  put(new THREE.BoxGeometry(124, 17, 124), M.glassHall, 0, 8.5, 0, 0, true);
  put(new THREE.BoxGeometry(128, 1.6, 128), M.goldMatte, 0, 17.8, 0, 0, true);
  put(flatStrip(60, 60).rotateY(Math.PI / 4), M.sapta, 0, 18.7, 0);
  // garages either side, the rail plaza towards the city and the control tower beyond the hub
  const garTex = canvasTex(128, 128, (g) => { g.fillStyle = '#cfcac0'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#3c4248'; for (let y = 0; y < 4; y++) g.fillRect(0, y * 32 + 12, 128, 14); g.fillStyle = '#e8b931'; for (let y = 0; y < 4; y++) g.fillRect(0, y * 32 + 10, 128, 2); });
  const garMat = new THREE.MeshStandardMaterial({ map: garTex, roughness: 0.8 }); garTex.repeat.set(4, 1);
  [-1, 1].forEach((s) => put(new THREE.BoxGeometry(64, 14, 150), garMat, s * 112, 7, 0, 0, true));
  put(flatStrip(86, 86).rotateY(Math.PI / 4), new THREE.MeshStandardMaterial({ map: T_sapPave(city), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), ...[0, 0.32, 112]);
  { const tw = new THREE.Group(); const sh = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 6.5, 86, 16), M.marble); sh.position.y = 43; tw.add(sh);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(13, 9, 10, 8), M.towerGlass); cab.position.y = 91; tw.add(cab); const cap = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 2, 8), M.goldMatte); cap.position.y = 97; tw.add(cap);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.6, 18, 6), M.metal); ant.position.y = 107; tw.add(ant); tw.position.set(0, 0, -118); tw.traverse((o) => { if (o.isMesh) o.castShadow = Q.shadows; }); grp.add(tw); }
  // four terminals, each a stepped cross of the emblem: red and green roofs with a cream skylight cross
  const S = 22, gates = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sp, sq]) => {
    const [cx, cz] = P(sp * 250, sq * 250), red = sp * sq > 0;
    const body = new THREE.ExtrudeGeometry(crossShape(S), { depth: 15, bevelEnabled: false }); body.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(body, [red ? M.redRoof : M.greenRoof, M.glassHall]); m.position.set(cx, 0, cz); m.castShadow = Q.shadows; m.receiveShadow = Q.shadows; grp.add(m);
    const sky = new THREE.ExtrudeGeometry(crossShape(S * 0.55), { depth: 0.8, bevelEnabled: false }); sky.rotateX(-Math.PI / 2);
    const sm = new THREE.Mesh(sky, M.cream); sm.position.set(cx, 15, cz); grp.add(sm);
    // gates on the two outer arms: arm direction, its lateral centre (cross units), along range
    const arms = [{ d: [sp, 0], c: sp > 0 ? -0.5 : 0.5 }, { d: [0, sq], c: sq > 0 ? 0.5 : -0.5 }];
    arms.forEach(({ d, c }) => {
      const ax = d[0], ay = d[1], lat = [ay !== 0 ? 1 : 0, ax !== 0 ? 1 : 0];
      const base = (al, lo) => [cx + (ax * al + lat[0] * (c * S + lo)), cz - (ay * al + lat[1] * (c * S + lo))];
      [78, 122].forEach((al) => [-1, 1].forEach((sd) => { const [x, z] = base(al, sd * (2.5 * S + 28)); gates.push([x, z, Math.atan2(-lat[0] * sd, lat[1] * sd)]); }));
      const [tx, tz] = base(6 * S + 30, 0); gates.push([tx, tz, Math.atan2(-ax, ay)]);
    });
  });
  // Perpendicular gates at each inner elbow share apron space. Keep one
  // stand there, with room for the entire wingspan and its bridge.
  for(let i=gates.length-1;i>0;i--){
    const [x,z]=gates[i];
    if(gates.slice(0,i).some(([u,v])=>Math.hypot(u-x,v-z)<43))gates.splice(i,1);
  }
  // parked aircraft at the gates (nose towards the terminal) and short jet bridges
  const jb = [],spans=parkJets(city,grp,gates,'main');
  gates.forEach(([x, z, yaw], i) => { const fx = Math.sin(yaw), fz = Math.cos(yaw); beamGeo([x + fx * spans[i]*.32 + fz * 3, spans[i]*.123, z + fz * spans[i]*.32 - fx * 3], [x + fx * 28 + fz * 3, 4.6, z + fz * 28 - fx * 3], 3.2, jb); });
  if (jb.length) { const j = new THREE.Mesh(mergeGeometries(jb), M.concrete); grp.add(j); }
  // Painted stand boundaries follow the gate locations and aircraft headings.
  apronMat.map=canvasTex(2048,2048,g=>{
    g.scale(2048/1080,2048/1080);
    g.fillStyle='#797f85';g.fillRect(0,0,1080,1080);
    g.strokeStyle='#666b72';g.lineWidth=.36;
    for(let i=0;i<1080;i+=18){g.beginPath();g.moveTo(i,0);g.lineTo(i,1080);g.moveTo(0,i);g.lineTo(1080,i);g.stroke()}
    g.translate(540,540);
    g.strokeStyle='#f6c257';g.lineWidth=1.55;
    for(const r of [452,460]){
      g.beginPath();g.roundRect(-r,-r,2*r,2*r,61);g.stroke();
    }
    g.fillStyle='#d2c7af';g.beginPath();g.roundRect(-181,-181,362,362,50);g.fill();
    for(const [x,z,yaw] of gates){
      g.save();g.translate(x,z);g.rotate(-yaw);g.lineWidth=1.15;
      g.fillStyle='#878b8e';g.fillRect(-21,-28,42,54);
      g.strokeStyle='#f7f1dc';g.beginPath();g.moveTo(-21,-28);g.lineTo(-21,26);g.lineTo(21,26);g.lineTo(21,-28);g.stroke();
      g.strokeStyle='#ffc043';g.beginPath();g.moveTo(0,-38);g.lineTo(0,18);g.stroke();
      g.restore();
    }
    for(let i=0;i<6;i++){
      g.save();g.translate((i-2.5)*39,-503);g.rotate(-.32);
      g.strokeStyle='#f4f2df';g.lineWidth=.63;
      g.beginPath();g.moveTo(-13,12);g.lineTo(-13,-13);g.lineTo(13,-13);g.lineTo(13,12);g.stroke();
      g.strokeStyle='#ffd464';g.beginPath();g.moveTo(0,-8);g.lineTo(0,24);
      g.moveTo(-3,6);g.lineTo(3,6);g.stroke();g.restore();
    }
    // Ikat-pattern paving on the central plaza: a lattice of thin mustard diamonds, as in Sambalpuri weaving.
    g.save();g.beginPath();g.roundRect(-181,-181,362,362,50);g.clip();g.strokeStyle='rgba(176,122,38,.55)';g.lineWidth=1.1;
    for(let k=-400;k<=400;k+=24){g.beginPath();g.moveTo(k-200,-200);g.lineTo(k+200,200);g.moveTo(k+200,-200);g.lineTo(k-200,200);g.stroke();}
    g.restore();
    // Gardens between the public access road and the terminal halls, laid out as ikat parterres: stepped
    // diamonds in maroon, mustard, white, black and marigold, framed by laterite paths.
    const IK=['#8b1e2d','#e0a82e','#f4efe4','#262321','#f08a24','#7a2340'];
    const parterre=(x,z,w,h,cell)=>{
      g.fillStyle='#4f7d3a';g.strokeStyle='#b5643c';g.lineWidth=4;g.beginPath();g.roundRect(x,z,w,h,18);g.fill();g.stroke();
      g.save();g.beginPath();g.roundRect(x+5,z+5,w-10,h-10,14);g.clip();
      let n=0;for(let cz=z+cell/2;cz<z+h;cz+=cell)for(let cx=x+cell/2;cx<x+w;cx+=cell){
        n++;for(let k=4;k>=1;k--){const r=cell*.48*k/4;g.fillStyle=IK[(k+n)%IK.length];g.beginPath();
          // a stepped diamond: the outline walks in small steps like a woven motif
          const st=Math.max(1,r/4);
          g.moveTo(cx,cz-r);for(let q=0;q<4;q++){g.lineTo(cx+st*(q+1),cz-r+st*q);g.lineTo(cx+st*(q+1),cz-r+st*(q+1));}
          for(let q=0;q<4;q++){g.lineTo(cx+r-st*q,cz+st*(q+1));g.lineTo(cx+r-st*(q+1),cz+st*(q+1));}
          for(let q=0;q<4;q++){g.lineTo(cx-st*(q+1),cz+r-st*q);g.lineTo(cx-st*(q+1),cz+r-st*(q+1));}
          for(let q=0;q<4;q++){g.lineTo(cx-r+st*q,cz-st*(q+1));g.lineTo(cx-r+st*(q+1),cz-st*(q+1));}
          g.closePath();g.fill();}
      }
      g.strokeStyle='#d9b48a';g.lineWidth=2.2;for(let cz=z;cz<=z+h;cz+=cell){g.beginPath();g.moveTo(x,cz);g.lineTo(x+w,cz);g.stroke();}
      g.restore();
    };
    for(const s of [-1,1]){
      g.save();g.scale(s,1);
      parterre(26,193,74,235,18.5);parterre(199,-88,161,176,22);
      for(const d of [-1,1]){
        // reflecting pools with stepped ends and a mosaic rim
        g.fillStyle='#b5643c';g.beginPath();g.roundRect(220,d*43-25,117,50,22);g.fill();
        g.fillStyle='#2f8f9c';g.beginPath();g.roundRect(224,d*43-21,109,42,20);g.fill();
        g.strokeStyle='#e0a82e';g.lineWidth=1.4;g.beginPath();g.roundRect(228,d*43-17,101,34,16);g.stroke();
      }
      g.fillStyle='#fce5bd';g.beginPath();g.roundRect(65,219,10,190,5);g.fill();
      g.restore();
    }
  });
  executiveApron(grp,Q);
  const pad=put(new THREE.CircleGeometry(17,48),M.helipad,-502,.32,280);
  pad.rotation.x=-Math.PI/2;
  finishAirport(city,grp,put);
  city.airportLvl = lvl;
  const lp = A.at(0, 0);
  city.labels.push({ id: 'airport', name: 'International airport', or: 'ବିମାନବନ୍ଦର୍', p: [lp[0], lvl + 120, lp[1]], cam: [A.at(-950, -350)[0], lvl + 620, A.at(-950, -350)[1]], text: 'Four stepped terminals trace a Saptapari pattern around the airport train station. Bronze ribs frame the glazed roof lanterns. At dusk, warm lighting outlines the terminal roofs and cool lights mark the taxiways.' });
}
// The same terminal detailing appears in the terrain tour and the airport viewer.
function finishAirport(city,grp,put){
  const M=city.mats, gold=[], mullions=[], foliage=[], lights=[], strips=[], windowPanels=[];
  const bronze=new THREE.MeshStandardMaterial({color:0xf7bb63,roughness:.36,metalness:.34,emissive:0xffa839});
  const glass=new THREE.MeshStandardMaterial({color:0x458e9f,roughness:.22,metalness:.28,side:THREE.DoubleSide,emissive:0x54b9ba});
  const ivory=new THREE.MeshStandardMaterial({color:0xfff2db,roughness:.49,side:THREE.DoubleSide,emissive:0xffd99b});
  const lamp=new THREE.MeshBasicMaterial({color:0xffde94});
  const taxi=new THREE.MeshBasicMaterial({color:0x82ddff});
  function merged(geos,mat){
    if(!geos.length)return;
    const geo=mergeGeometries(geos.map(g=>g.index?g.toNonIndexed():g));
    put(geo,mat,0,0,0,0,mat!==lamp&&mat!==taxi);
  }
  function windowFace(a,b,c,d){
    windowPanels.push(...a,...b,...c,...a,...c,...d);
  }
  // Folded diamond lanterns with a woven bronze structural grid.
  function lantern(x,z,r,y,h,n,tiers){
    const ring=(i,k)=>{
      const t=k/tiers, a=(i+.5*(k%2))*TAU/n;
      const radius=r*(1-.78*t);
      return [x+radius*Math.sin(a),y+h*(1-(1-t)**1.65),z+radius*Math.cos(a)];
    };
    for(let k=0;k<tiers;k++)for(let i=0;i<n;i++){
      const a=ring(i,k),b=ring(i+1,k),c=ring(i+1,k+1),d=ring(i,k+1);
      windowFace(a,b,c,d);
      beamGeo(a,b,k?1.05:2.6,gold);beamGeo(a,d,1.05,mullions);
      beamGeo(k%2?a:b,k%2?c:d,.86,gold);
    }
    for(let i=0;i<n;i++)beamGeo(ring(i,tiers),ring(i+1,tiers),1.8,gold);
    put(new THREE.CylinderGeometry(r*.205,r*.235,2,n),M.goldMatte,x,y+h,z);
    put(flatStrip(r*.28,r*.28),M.saptaGlass,x,y+h+1.1,z);
  }
  lantern(0,0,61,18.8,36,16,5);
  for(const s of [-1,1]){
    // Shaded rail entrance, terraced gardens on the garages and a reflecting pool.
    for(let i=0;i<5;i++){
      const p=s*(7+10*i);
      beamGeo([p,20,60],[p,12,92],3.4,mullions);
      beamGeo([p,12,92],[p,1,87],1.8,gold);
      if(i<4)windowFace([p,20,60],[p+s*10,20,60],[p+s*10,12,92],[p,12,92]);
    }
    put(new THREE.BoxGeometry(58,1,144),new THREE.MeshLambertMaterial({color:0x658c50}),s*112,14.6,0);
    for(const j of [-1,1])for(let i=-5;i<=5;i++){
      const x=112*s+15*j,z=i*12;
      foliage.push(new THREE.IcosahedronGeometry(5+(i%2),0).translate(x,18,z));
    }
    put(flatStrip(32,41),glass,92*s,.63,110);
    for(const j of [-1,1])beamGeo([92*s+j*14,1,92],[92*s+j*14,1,128],1.6,gold);
    for(let i=0;i<18;i++){
      const z=218+i*17;
      foliage.push(new THREE.IcosahedronGeometry(7.1,0).translate(36*s,6,z));
      beamGeo([s*24,1,z],[s*24,5,z],1.6,lights);
    }
    put(flatStrip(24,222),new THREE.MeshLambertMaterial({color:0x88a264}),s*37,.52,314);
  }
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=sx*250,z=sz*250;
    // A glazed walkway rises above the traffic loop to each terminal.
    const deck=(t,u,h)=>[sx*(t+u),h,sz*(t-u)];
    for(let i=0;i<16;i++){
      const t=57+8*i,b=t+8;
      const arch=v=>17.6+8.1*Math.sin((v-57)/128*Math.PI);
      for(const d of [-1,1]){
        const a=deck(t,7*d,arch(t)),c=deck(b,7*d,arch(b));
        windowFace(a,c,deck(b,0,arch(b)+4),deck(t,0,arch(t)+4));
        windowFace(a,c,deck(b,7*d,11),deck(t,7*d,11));
        beamGeo(a,deck(t,0,arch(t)+4),1.55,mullions);
        beamGeo(deck(t,7*d,11),a,1.4,gold);beamGeo(a,c,1.7,gold);
        beamGeo(deck(t,7*d,11),deck(b,7*d,11),2.4,mullions);
      }
      if(i%4===1)beamGeo(deck(t,0,0),deck(t,0,11),4,gold);
    }
    for(let j=0;j<7;j++){
      foliage.push(new THREE.IcosahedronGeometry(8+(j%2),1).translate(sx*(221+j*20),7,sz*77));
      foliage.push(new THREE.IcosahedronGeometry(6,0).translate(sx*(221+j*20),5,sz*12));
    }
    if(sz>0)for(let j=0;j<13;j++)foliage.push(new THREE.IcosahedronGeometry(8,1).translate(sx*87,6,212+j*16));
    lantern(x,z,49,16,31,12,4);
    SAPTA_CROSS.forEach(([a,b],i)=>{
      const [c,d]=SAPTA_CROSS[(i+1)%SAPTA_CROSS.length];
      const edge=(t,y,k=22)=>[x+(a+(c-a)*t)*k,y,z-(b+(d-b)*t)*k];
      beamGeo(edge(0,15),edge(1,15),2.5,mullions);
      beamGeo(edge(0,16.35),edge(1,16.35),1.26,gold);
      beamGeo(edge(0,6),edge(1,6),1.12,mullions);
      const n=Math.ceil(Math.hypot(a-c,b-d)*2.35);
      for(let j=0;j<n;j++)beamGeo(edge(j/n,.5),edge(j/n,15),.95,gold);
    });
    // Vaults fan out from each terminal's central lantern along the four piers.
    for(let j=0;j<4;j++){
      const point=(t,s,y)=>[x+t*Math.cos(j*Math.PI/2)-s*Math.sin(j*Math.PI/2),y,z+t*Math.sin(j*Math.PI/2)+s*Math.cos(j*Math.PI/2)];
      for(let k=0;k<7;k++){
        const u=46+10*k, v=u+10;
        for(const d of [-1,1]){
          const a=point(u,16*d,16.2),b=point(v,16*d,16.2),c=point(v,0,22.8),e=point(u,0,22.8);
          windowFace(a,b,c,e);beamGeo(a,e,1.5,mullions);beamGeo(a,b,1.7,gold);
        }
        beamGeo(point(u,0,23),point(v,0,23),1.4,mullions);
      }
    }
    for(let i=0;i<25;i++){
      const p=8+i*20;
      beamGeo([p*sx,.6,522*sz],[p*sx,1.9,522*sz],2.3,lights);
      beamGeo([522*sx,.6,p*sz],[522*sx,1.9,p*sz],2.3,lights);
    }
  }
  for(let x=-1495;x<1500;x+=28)for(const z of [-720,-1100]){
    for(const side of [-1,1])beamGeo([x,.4,z+side*31],[x,1.35,z+side*31],2.1,lights);
    beamGeo([x,.4,z+80],[x,1.35,z+80],1.95,strips);
  }
  const panels=new THREE.BufferGeometry();
  panels.setAttribute('position',new THREE.Float32BufferAttribute(windowPanels,3));panels.computeVertexNormals();
  put(panels,glass,0,0,0,0,true);
  merged(gold,bronze);merged(mullions,ivory);merged(foliage,new THREE.MeshLambertMaterial({color:0x508645}));
  merged(lights,lamp);merged(strips,taxi);
  const hour=n=>{
    bronze.emissiveIntensity=.06+1.32*n;glass.emissiveIntensity=.045+.36*n;
    ivory.emissiveIntensity=.02+.74*n;
    lamp.color.setHex(0xffcd72).multiplyScalar(.55+3*n);taxi.color.setHex(0x80dfff).multiplyScalar(.5+3.4*n);
  };
  hour(0);city.nightHooks.push(hour);
}

// A level local frame for the stand-alone airport view, in the same units
// as the other five scale models. Reuse all four terminals and both runways.
export function airportStudy(redrawAircraft){
  const Q={shadows:true}, T=stdTex(), mats=makeMaterials(T,Q), scene=new THREE.Group();
  const city={scene,redrawAircraft,ground:{h:()=>0},T,mats,Q,labels:[],nightHooks:[]};
  prepareInfraMaterials(city);buildAirport(city,Q);
  const pivot=new THREE.Group(), group=new THREE.Group();
  scene.position.set(-AIRPORT.cta[0],0,-AIRPORT.cta[1]);
  pivot.add(scene);pivot.rotation.y=Math.PI/4;pivot.position.z=22;pivot.scale.setScalar(.098);group.add(pivot);
  const base=new THREE.Mesh(new THREE.BoxGeometry(308,4,200),new THREE.MeshLambertMaterial({color:0x88a361}));
  base.position.y=-2.05;base.receiveShadow=true;group.add(base);
  const road=new THREE.Mesh(new THREE.BoxGeometry(4.6,.08,61.8),new THREE.MeshLambertMaterial({color:0x777c77}));
  road.position.set(0,.002,69);group.add(road);
  group.userData.disposeAircraft=city.airLibrary.dispose;
  group.userData.night=n=>{
    mats.nightMats.forEach(m=>m.emissiveIntensity=m.userData.nightE*n);
    city.nightHooks.forEach(f=>f(n));
  };
  return group;
}


function T_sapPave(city) { return city.T.saptaPave; }

function buildAircraft(city,Q){
  const A=AIRPORT,library=cityAircraft(city),level=city.ground.h(...A.cta)+.26*A.S;
  const point=(q,p,y)=>{const [x,z]=A.at(q,p);return new THREE.Vector3(x,level+y,z)};
  // Two disjoint circuits. Both runway rolls run southeast; the turns
  // curve away from one another, with the city-side return above the skyline.
  function circuit(q,width,alt){
    const pts=[],half=3010,rad=width/2;
    for(let p=-half;p<half;p+=70){
      const y=alt*smooth(280,half,Math.abs(p));
      pts.push(point(q,p,y));
    }
    for(let i=0;i<48;i++){
      const a=i*Math.PI/48;
      pts.push(point(q+rad*(1-Math.cos(a)),half+Math.abs(rad)*Math.sin(a),alt));
    }
    for(let p=half;p>-half;p-=70)pts.push(point(q+width,p,alt));
    for(let i=0;i<48;i++){
      const a=i*Math.PI/48;
      pts.push(point(q+rad*(1+Math.cos(a)),-half-Math.abs(rad)*Math.sin(a),alt));
    }
    return new THREE.CatmullRomCurve3(pts,true);
  }
  const paths=[circuit(720,-3850,535),circuit(1100,2470,400),
    new THREE.CatmullRomCurve3(Array.from({length:72},(_,i)=>{
      const a=i*TAU/72;return point(-3200+1580*Math.sin(a),460+1980*Math.cos(a),204+31*Math.sin(2*a));
    }),true)];
  paths.forEach(path=>{path.arcLengthDivisions=1800;path.updateArcLengths()});
  const schedule=[[0,0],[1,.09],[0,1/3],[1,.59],[0,2/3],[2,.18]];
  const geo=planeGeometry(),forward=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  const flying=city.flying=fleet.map((spec,i)=>{
    const plane=new THREE.Group(),fallback=new THREE.Mesh(geo,city.mats.plane);
    const length=spec.length*A.S;
    fallback.scale.setScalar(length/54);fallback.position.y=length*.066;
    plane.add(fallback);city.scene.add(plane);
    library.mount(plane,i,length,fallback);
    return {...spec,plane,length};
  });
  // Shuttle follows the lake approach above the ambulance circuit. Decelerate
  // into a hover, turn on the spot and retrace the route to the waterfront.
  const lake=point(-6750,-1400,330),pad=point(-280,-502,0);
  const bearing=Math.atan2(pad.x-lake.x,pad.z-lake.z);
  function advance(){
    flying.forEach(({plane},i)=>{
      if(i===6){
        const t=city.time%192,back=t>=96,phase=t%96;
        const f=smooth(0,84,phase),u=back?1-f:f;
        plane.position.lerpVectors(lake,pad,u);
        plane.position.y=level+6+324*(1-smooth(.78,1,u));
        const yaw=bearing+Math.PI*((back?1:0)+smooth(84,96,phase));
        plane.rotation.set(.075*Math.sin(Math.PI*f),yaw,0,'YXZ');
        if(plane.userData.rotor)plane.userData.rotor.rotation.y=city.time*25;
        return;
      }
      const [lane,slot]=schedule[i],route=paths[lane];
      const u=(slot+city.time/[224,204,152][lane])%1;
      route.getPointAt(u,plane.position);
      route.getTangentAt(u,forward);
      const turn=right.crossVectors(forward,route.getTangentAt((u+.007)%1)).dot(up);
      plane.lookAt(plane.position.clone().add(forward));
      plane.rotateZ(clamp(-turn*3,-.37,.37));
      if(plane.userData.rotor)plane.userData.rotor.rotation.y=city.time*25;
    });
  }
  advance();city.movers.push(advance);
  city.disposeAircraft=library.dispose;
  city.trackers.plane=()=>flying[0].plane.position.clone();
}


/* ---------------------------------------------------------------- Central station */
function buildStation(city, Q) {
  const { scene, ground, mats: M, T } = city, SI = stationInfo(), y0 = ground.h(SI.x, SI.z), half = SI.half;
  const grp = new THREE.Group(); grp.position.set(SI.x, y0, SI.z); grp.rotation.y = SI.ang; scene.add(grp);
  const DY = 14, RY = 23.5;
  // deck with six tracks and four island platforms
  const deckTex = canvasTex(512, 512, (g) => { g.fillStyle = '#8f8b84'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 12000, ['#7c7871', '#a19d95', '#6d6a64'], 2, rng(8)); const px = 512 / 70; [-21, -3.1, 3.1, 21].forEach((c) => { const X = (c + 35) * px; g.fillStyle = '#5b4d40'; for (let y = 0; y < 512; y += 12) g.fillRect(X - 1.3 * px, y, 2.6 * px, 5); g.fillStyle = '#d6d8da'; [-0.72, 0.72].forEach((o) => g.fillRect(X + o * px - 1, 0, 2, 512)); }); });
  deckTex.repeat.set(1, 10);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(70, 2.4, 2 * half), new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.9 })); deck.position.y = DY - 1.2; deck.receiveShadow = Q.shadows; deck.castShadow = Q.shadows; grp.add(deck);
  const platG = []; [-29, -13, 13, 29].forEach((x) => { const b = new THREE.BoxGeometry(8, 1.1, 2 * half - 30); b.translate(x, DY + 0.55, -10); platG.push(b); });
  const pm = new THREE.Mesh(mergeGeometries(platG), M.granite); pm.receiveShadow = Q.shadows; grp.add(pm);
  // long folded roofs over the platforms, then a field of folded diamonds with Saptapari skylights over the concourse
  const zA = half - 140, roof = new Acc(), sky = new Acc(), W1 = [1, 1, 1];
  [-29, -13, 0, 13, 29].forEach((x) => { const w = x === 0 ? 13 : 11.5, a = [x - w / 2, RY, -half], b = [x, RY - 0.9, -half], c = [x + w / 2, RY, -half]; const e = (p) => [p[0], p[1], zA + 6];
    roof.quad(a, b, e(b), e(a), [[0, 0], [1, 0], [1, 1], [0, 1]], W1); roof.quad(b, c, e(c), e(b), [[0, 0], [1, 0], [1, 1], [0, 1]], W1); });
  const ra = 14.5, rb = 21, kin = 0.56, zMin = zA - 8, zMax = half + 34, xMax = 58;
  for (let i = -6; i <= 6; i++) for (let j = -4; j <= 14; j++) for (const off of [0, 1]) {
    const mx = i * 2 * ra + off * ra, mz = zMin + j * 2 * rb + off * rb; if (Math.abs(mx) > xMax - ra * 0.2 || mz < zMin || mz > zMax) continue;
    const pk = 8 + 2.8 * Math.sin(i * 0.9 + j * 0.65) + (mz - zMin) / (zMax - zMin) * 4, yb = RY;
    const N = [mx, yb, mz + rb], E = [mx + ra, yb, mz], S2 = [mx, yb, mz - rb], Wv = [mx - ra, yb, mz];
    const n = [mx, yb + pk, mz + rb * kin], e = [mx + ra * kin, yb + pk, mz], s = [mx, yb + pk, mz - rb * kin], w = [mx - ra * kin, yb + pk, mz];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    roof.quad(N, E, e, n, uv, W1); roof.quad(E, S2, s, e, uv, W1); roof.quad(S2, Wv, w, s, uv, W1); roof.quad(Wv, N, n, w, uv, W1);
    const d = -0.5, n2 = [n[0], n[1] + d, n[2]], e2 = [e[0], e[1] + d, e[2]], s2 = [s[0], s[1] + d, s[2]], w2 = [w[0], w[1] + d, w[2]];
    sky.quad(w2, n2, e2, s2, [[0, 0.5], [0.5, 1], [1, 0.5], [0.5, 0]], W1, [0, 1, 0]);
  }
  const rm = new THREE.Mesh(roof.geometry(), M.white); rm.castShadow = Q.shadows; rm.receiveShadow = Q.shadows; grp.add(rm);
  const skm = new THREE.Mesh(sky.geometry(), M.saptaGlass); grp.add(skm);
  // columns on the platforms
  const colG = new THREE.CylinderGeometry(0.5, 0.6, RY - DY - 1.1, 8); colG.translate(0, (RY - DY - 1.1) / 2 + DY + 1.1, 0);
  const cols = []; [-29, -13, 13, 29].forEach((x) => { for (let z = -half + 12; z < zA + 30; z += 24) cols.push([x, z]); });
  const ci = new THREE.InstancedMesh(colG, M.white, cols.length); cols.forEach(([x, z], i) => setYaw(ci.instanceMatrix.array, i, x, 0, z, 0)); grp.add(ci);
  // concourse floor and glass walls under the diamond field, wider than the tracks
  const mezz = []; [[-1], [1]].forEach(([s]) => { const b = new THREE.BoxGeometry(xMax - 35, 2.4, zMax - zMin); b.translate(s * (35 + (xMax - 35) / 2), DY - 1.2, (zMin + zMax) / 2); mezz.push(b); });
  { const b = new THREE.BoxGeometry(2 * xMax, 2.4, zMax - half); b.translate(0, DY - 1.2, (half + zMax) / 2); mezz.push(b); }
  const mm = new THREE.Mesh(mergeGeometries(mezz), M.granite); mm.receiveShadow = Q.shadows; mm.castShadow = Q.shadows; grp.add(mm);
  const glassG = []; [-1, 1].forEach((s) => { const b = new THREE.BoxGeometry(0.4, RY - DY, zMax - zMin); b.translate(s * xMax, (DY + RY) / 2, (zMin + zMax) / 2); glassG.push(b); });
  { const b = new THREE.BoxGeometry(2 * xMax, RY - DY, 0.4); b.translate(0, (DY + RY) / 2, zMax); glassG.push(b); }
  grp.add(new THREE.Mesh(mergeGeometries(glassG), M.glassHall));
  const muT = T.mural.clone(); muT.repeat.set(4.6, 1); muT.needsUpdate = true;
  const mural = new THREE.Mesh(new THREE.PlaneGeometry(2 * xMax - 8, 6), new THREE.MeshStandardMaterial({ map: muT, emissiveMap: muT, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 })); mural.material.userData.nightE = 0.3; M.nightMats.push(mural.material);
  mural.position.set(0, DY + 4.5, zMax + 0.3); grp.add(mural);
  // ground: columns where they don't stand on a road, two entrance towers, a Saptapari forecourt
  const gcol = []; for (let x = -xMax + 6; x <= xMax - 6; x += 18) for (let z = zMin + 8; z <= zMax - 4; z += 20) { if (Math.abs(x) < 36 && z < half) continue; const [wx, wz] = SI.world(x, z); if (onRoad(wx, wz, 2) || city.nearTrack(wx, wz) < 15) continue; gcol.push([x, z]); }
  for (let z = -half + 16; z < half; z += 32) for (const x of [-30, 30]) { const [wx, wz] = SI.world(x, z); if (onRoad(wx, wz, 2) || city.nearTrack(wx, wz) < 15) continue; gcol.push([x, z]); }
  const gcG = new THREE.CylinderGeometry(1.1, 1.4, DY - 2.4, 10); gcG.translate(0, (DY - 2.4) / 2, 0);
  const gci = new THREE.InstancedMesh(gcG, M.white, Math.max(1, gcol.length)); gcol.forEach(([x, z], i) => setYaw(gci.instanceMatrix.array, i, x, 0, z, 0)); gci.count = gcol.length; gci.castShadow = Q.shadows; grp.add(gci);
  let towers = 0; for (const [x, z] of [[-48, zMax - 30], [48, zMax - 30], [-48, zMin + 30], [48, zMin + 30], [0, zMax + 12]]) { if (towers >= 2) break; const [wx, wz] = SI.world(x, z); if (onRoad(wx, wz, 10) || city.nearTrack(wx, wz) < 22) continue; const t = new THREE.Mesh(new THREE.BoxGeometry(12, DY, 16), M.glassHall); t.position.set(x, DY / 2, z); grp.add(t); towers++; }
  for (const [lx, lz] of [[0, zMax + 70], [-120, half - 40], [120, half - 40], [-120, -half + 60], [120, -half + 60], [0, -half - 80]]) {
    const [wx, wz] = SI.world(lx, lz); if (!freeSpot(city, wx, wz, 50) || city.blocked(wx, wz, 45, { noRoad: true })) continue;
    const pv = new THREE.Mesh(flatStrip(84, 84).rotateY(Math.PI / 4), new THREE.MeshStandardMaterial({ map: T.saptaPave, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    pv.position.set(wx, ground.h(wx, wz) + 0.3, wz); pv.rotation.y = SI.ang; pv.receiveShadow = Q.shadows; scene.add(pv); city.reserve(wx, wz, 62); break;
  }
  const [lx, lz] = SI.world(0, half * 0.6);
  city.labels.push({ id: 'station', name: 'Central station', or: 'କେନ୍ଦ୍ରୀୟ ଷ୍ଟେସନ୍', p: [lx, y0 + 60, lz], cam: [...(() => { const c = SI.world(-260, half + 180); return [c[0], y0 + 140, c[1]]; })()], text: 'The bullet train stops south of the civic centre. Long folded roofs cover the platforms and gather into a field of white diamonds over the concourse; every diamond carries a skylight in the Saptapari motif of the Koshal emblem, lit from inside at night. One concourse joins the trains, buses, the tram and the metro.' });
}

/* ---------------------------------------------------------------- elevated metro on the third ring */
function metroGeometry() {
  const parts = []; for (let i = 0; i < 4; i++) { const b = new THREE.BoxGeometry(2.9, 3.4, 15); b.translate(0, 2.0, (i - 1.5) * 15.6); parts.push(colorize(b, [0.95, 0.96, 0.96])); const w = new THREE.BoxGeometry(2.95, 1.0, 14.2); w.translate(0, 2.5, (i - 1.5) * 15.6); parts.push(colorize(w, [0.06, 0.1, 0.12])); const s = new THREE.BoxGeometry(2.96, 0.5, 15); s.translate(0, 1.2, (i - 1.5) * 15.6); parts.push(colorize(s, [0.1, 0.35, 0.3])); const g2 = new THREE.BoxGeometry(2.97, 0.18, 15); g2.translate(0, 1.55, (i - 1.5) * 15.6); parts.push(colorize(g2, [0.71, 0.5, 0.15])); }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}
// Two independent through lines beside the cardinal boulevards. The offset
// leaves the traffic lanes and ceremonial axis open. The bores cross at
// different depths beneath the Assembly grounds.
function crossCorridor(x,z,pad=0){
  return (Math.abs(x+32)<13+pad&&Math.abs(z)>720-pad&&Math.abs(z)<1195+pad)||
    (Math.abs(z+32)<13+pad&&Math.abs(x)>720-pad&&Math.abs(x)<1195+pad);
}
function crossMetro(city){
  const h=city.ground.h,lines=city.crossLines=[];
  for(const east of [true,false]){
    const colour=hex(east?'#057bff':'#e71932'),navy=hex('#102a41'),pearl=hex('#fffaed'),steel=hex('#839bac');
    const straight=(d,u=0)=>east?[d,-32-u]:[-32+u,d];
    // Keep the straight tunnel and portal alignments. Beyond the ring each
    // branch follows a spline sampled by distance, shared by track and vehicles.
    // Follow the highway past the full sports and university parcels before
    // turning. The western bend also stays south of the circuit perimeter.
    const plans=east?[
      [[-1600,-32],[-1810,-32],[-1990,-128],[-2240,-342,1],[-2520,-305],[-2860,185],[-3060,342,1],[-3440,423],[-3830,332,1],[-3990,288]],
      [[1700,-32],[1930,-32],[2090,155],[2140,795],[2270,1220],[2550,1410,1],[2950,1450],[3340,1110],[3580,530],[3900,114],[4380,-131,1],[4530,-207]]
    ]:[
      [[-32,-1390],[-360,-1600],[-995,-1650],[-1270,-1880,1],[-1180,-2110],[-650,-2230,1],[-396,-2500],[-366,-3020],[-570,-3490],[-535,-3810,1],[-510,-3980]],
      [[-32,1460],[212,1900],[318,2520],[690,2840,1],[1100,2750],[1460,2640,1],[1770,2880],[1760,3450],[1340,3960],[1060,4410,1],[970,4560]]
    ];
    const routes=plans.map((nodes,i)=>{
      const side=i?1:-1,pts=[straight(1200*side),...nodes],stops=[1140];
      const curve=new THREE.CatmullRomCurve3(pts.map(([x,z])=>new THREE.Vector3(x,0,z)));
      curve.arcLengthDivisions=nodes.length*100;
      const lengths=curve.getLengths(),end=1200+curve.getLength();
      nodes.forEach((n,j)=>{if(n[2])stops.push(1200+lengths[100*(j+1)])});
      const samples=[];
      for(let s=1200;s<=end;s+=4){
        const t=(s-1200)/(end-1200),p=curve.getPointAt(t),v=curve.getTangentAt(t);
        samples.push([p.x,p.z,v.z*side,-v.x*side,h(p.x,p.z)]);
      }
      // Smooth the viaduct over terrain changes, including river banks.
      samples.forEach((p,j)=>{
        let sum=0;for(let k=-17;k<=17;k++)sum+=samples[Math.max(0,Math.min(samples.length-1,j+k))][4];
        p.push(lerp(p[4],sum/35,smooth(0,24,j))+25+8*smooth(0,80,j));
      });
      return {samples,stops,end:stops[stops.length-1]};
    });
    if(east){
      // Index the actual curve so piers and platform stairs have a clear
      // strip through the procedurally generated housing on every detail level.
      const cells=new Map(),key=(i,j)=>i*1024+j;
      for(const {samples,stops,end} of routes){
        for(let i=0;i<samples.length && 1200+4*i<=end+56;i++){
          const [x,z]=samples[i],width=stops.some(s=>Math.abs(s-1200-4*i)<55)?17:9;
          const k=key(Math.floor(x/64),Math.floor(z/64));
          if(!cells.has(k))cells.set(k,[]);
          cells.get(k).push([x,z,width]);
        }
      }
      city.inBlueCorridor=(x,z,r)=>{
        const i=Math.floor(x/64),j=Math.floor(z/64),n=Math.ceil((r+17)/64);
        for(let a=i-n;a<=i+n;a++)for(let b=j-n;b<=j+n;b++){
          const cell=cells.get(key(a,b));
          if(cell?.some(([u,v,w])=>(x-u)**2+(z-v)**2<(w+r)**2))return true;
        }
        return false;
      };
    }
    function sample(d,u,yOnly){
      const a=routes[+(d>0)].samples,t=(Math.abs(d)-1200)/4,i=Math.min(a.length-2,Math.floor(t)),p=a[i],q=a[i+1],f=t-i;
      if(yOnly)return lerp(p[5],q[5],f);
      return [lerp(p[0],q[0],f)+u*lerp(p[2],q[2],f),lerp(p[1],q[1],f)+u*lerp(p[3],q[3],f)];
    }
    const world=(d,u=0)=>Math.abs(d)<=1200?straight(d,u):sample(d,u,false);
    const ground=d=>h(...world(d));
    // Smooth vertical curves join the stations, ramps and underground runs.
    const profile=[[0,east?-18:-30],[545,east?-17:-24],[715,-6.8],[765,2],[810,9],[895,16],[1030,25],[1190,25]];
    const levels=profile.map(([r,y],i)=>[r,y,i===0||i>=6?0:(profile[i+1][1]-profile[i-1][1])/(profile[i+1][0]-profile[i-1][0])]);
    function height(d){
      if(Math.abs(d)>1200)return sample(d,0,true);
      const r=Math.min(1190,Math.abs(d));
      let i=1;while(levels[i][0]<r)i++;
      const [a,b,m]=levels[i-1],[x,y,n]=levels[i],L=x-a,t=(r-a)/L;
      return ground(d)+lerp(b,y,t*t*(3-2*t))+L*t*(1-t)*((1-t)*m-t*n);
    }
    const returnLane=d=>-2.35+4.7*smooth(58,182,routes[+(d>0)].end-Math.abs(d));
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,side:THREE.DoubleSide});
    const glow=new THREE.MeshStandardMaterial({vertexColors:true,emissive:east?0x006dff:0xff0822,side:THREE.DoubleSide});
    city.nightHooks.push(n=>glow.emissiveIntensity=.29+1.2*n);
    const stone=new Acc(),lit=new Acc(),glass=new Acc(),xy=[[0,0],[1,0],[1,1],[0,1]];
    function box(acc,d,u,b,w,H,length,col){
      const [x,z]=world(d,u);
      const [a,c]=world(d+1,u);
      acc.box(x,b,z,w,length,H,Math.atan2(a-x,c-z),col,{sx:3,sy:4});
    }
    for(const side of [-1,1]){
      const start=side*765,deck=height(start),g=ground(start);
      const route=routes[+(side>0)];
      for(let s=721;s<route.end+50;){
        const step=s<1201?4:8;
        const a=s*side,b=(s+step)*side,A=height(a),B=height(b);
        function band(acc,u0,v0,u1,v1,col){
          const P=(d,u,y)=>{const [x,z]=world(d,u);return [x,(d===a?A:B)+y,z]};
          acc.quad(P(a,u0,v0),P(b,u0,v0),P(b,u1,v1),P(a,u1,v1),xy,col);
        }
        band(stone,5,0,-5,0,steel);band(stone,-5,-1.65,5,-1.65,steel);
        for(const sign of [-1,1]){
          band(stone,sign*5,-1.65,sign*5,.56,pearl);
          band(lit,sign*5.03,-.75,sign*5.03,.28,colour);
          band(lit,sign*5,.56,sign*4.38,.56,colour);
          for(const rail of [1.65,3.05])band(stone,sign*rail+.12,.09,sign*rail-.12,.09,navy);
        }
        if(route.end-s>=54&&route.end-s<=190){
          const rail=(d,u,y)=>{const [x,z]=world(d,returnLane(d)+u);return [x,y+.11,z]};
          for(const r of [-.7,.7])stone.quad(rail(a,r-.12,A),rail(b,r-.12,B),rail(b,r+.12,B),rail(a,r+.12,A),xy,navy);
        }
        if(s>=809&&(s-809)%32===0){
          const [x,z]=world(a);
          if(!onRoad(x,z,6)&&!inWater(x,z,-6)&&distToPolyline(x,z,BULLET())>13&&distToPolyline(x,z,AIRRAIL())>10){
            box(stone,a,0,ground(a)-1,2.85,A-ground(a),3.3,steel);
            box(stone,a,0,A-3,9,1.4,3,pearl);
          }
        }
        s+=step;
      }
      // A turf-covered cut-and-cover entrance, with a coloured lip on the
      // departing and arriving track. Cars roll below grade within the hood.
      const P=(d,u,v)=>{const [x,z]=world(side*d,u);return [x,ground(side*d)+v,z]};
      for(let s=729;s<765;s+=3){
        const profileAt=d=>.55+8.4*(d-729)/36;
        const a=profileAt(s),b=profileAt(s+3);
        const quad=(l,r,p,q,m,n,c)=>stone.quad(P(s,l,p),P(s+3,l,q),P(s+3,r,n),P(s,r,m),xy,c);
        quad(-9,9,a,b,a,b,hex('#578549'));
        for(const t of [-1,1]){
          quad(9*t,9*t,-1,-1,a,b,steel);
          quad(9*t,7*t,a+.22,b+.22,a+.22,b+.22,pearl);
        }
      }
      box(stone,side*756,0,g-3,15,10,1,navy);
      for(const t of [-1,1]){
        box(stone,start,t*7.4,g-.6,3.2,9.2,4,pearl);
        box(lit,start+side*2.2,t*6.45,g+.1,1,8.4,.45,colour);
      }
      box(stone,start,0,deck+5.5,19,1.92,5,pearl);
      box(lit,start+side*2.65,0,deck+5.55,19,1.4,.42,colour);
      // Short modules let platforms and shelter roofs follow the bends.
      for(const station of route.stops){
        const end=side*station,Y=height(end);
        for(const t of [-1,1]){
          for(let j=-40;j<=40;j+=8){
            const d=end+j,y=height(d);
            box(stone,d,t*6.95,y-.64,4.5,1.04,8.5,pearl);
            box(lit,d,t*6.95,y+5.7,5.9,.48,8.6,colour);
            box(stone,d,t*8,y,.34,5.8,.35,steel);
            box(stone,d,t*9,y+.31,.23,1.25,8.6,navy);
          }
          const base=h(...world(end,t*11));
          box(glass,end,t*11,base-1,4,Y-base+7,12,pearl);
          box(lit,end,t*11,Y+6,5,.48,13,colour);
        }
      }
      const buffer=side*(route.end+48);
      box(stone,buffer,0,height(buffer),10,1,.8,navy);
    }
    for(const [acc,m] of [[stone,mat],[lit,glow],[glass,city.mats.officeFacade]])addMesh(city,acc.geometry(),m);
    const car=new Acc();
    const part=(u,b,d,w,H,L,col)=>car.box(u,b,d,w,L,H,0,col);
    part(0,.29,0,3.38,3.67,16.4,colour);part(0,.13,0,2.91,.44,16,navy);
    part(0,3.96,0,2.38,.16,11,colour);
    for(const t of [-1,1]){
      part(0,1.76,8.22*t,3.14,1.72,.12,navy);
      part(0,.97,8.26*t,2.9,.29,.16,pearl);
      part(t*1.7,1.32,0,.07,.29,16.35,pearl);
      for(let j=-4;j<=4;j++){
        const door=Math.abs(j)===3;
        part(t*1.72,door?.62:1.85,j*1.76,.07,door?2.85:1.42,1.54,door?pearl:navy);
        if(door)part(t*1.78,1.88,j*1.76,.06,1.32,1.2,navy);
      }
    }
    // Stagger services in both directions. A trapezoidal speed profile gives
    // each train a short dwell and matching acceleration and braking distances.
    const stops=[...routes[0].stops.map(s=>-s).reverse(),...routes[1].stops];
    let duration=0;
    const legs=stops.slice(1).map((b,i)=>{
      const a=stops[i],start=duration,travel=(b-a)/24+7;
      duration+=travel+6;
      return {a,b,start,travel};
    });
    function distance(time){
      const {a,b,start,travel}=legs.find(l=>time<=l.start+l.travel+6)||legs.at(-1);
      const t=time-start;
      if(t>=travel)return b;
      return t<7?a+12*t*t/7:t>travel-7?b-12*(travel-t)**2/7:a+24*(t-3.5);
    }
    const fleet=12,cars=new THREE.InstancedMesh(car.geometry(),city.mats.train,4*fleet);
    cars.frustumCulled=false;cars.castShadow=city.Q.shadows;city.scene.add(cars);
    const obj=new THREE.Object3D(),v=new THREE.Vector3();
    const line={east,world,height,stops,phase:duration*(east?.28:.42)};
    function run(){
      for(let j=0;j<fleet;j++){
        const clock=(line.phase+j*2*duration/fleet)%(2*duration),reverse=clock>=duration;
        const center=distance(reverse?2*duration-clock:clock);
        const track=d=>world(d,reverse?returnLane(d):-2.35);
        for(let i=0;i<4;i++){
          const d=center+(i-1.5)*17.2;
          const [x,z]=track(d),[a,b]=track(d+4),[c,e]=track(d-4);
          obj.position.set(x,height(d)+.13,z);
          obj.lookAt(v.set(x+a-c,obj.position.y+height(d+4)-height(d-4),z+b-e));obj.updateMatrix();
          cars.setMatrixAt(4*j+i,obj.matrix);
        }
      }
      cars.instanceMatrix.needsUpdate=true;
    }
    line.follow=t=>{line.phase=duration*t;run();return distance(line.phase)};
    city.movers.push(dt=>{line.phase=(line.phase+dt)%(2*duration);run()});
    lines.push(line);run();
  }
}

// Raised garden inside the interchange. All coordinates are local to the
// inner edge of the mall. The rail deck and street remain open below it.
function palmCourt(city,group,inner,base){
  const deck=new THREE.Group(),rnd=rng(7945),V=(...a)=>new THREE.Vector3(...a);
  deck.position.y=base+2;group.add(deck);
  const batches=new Map(),mat=(color,opts={})=>new THREE.MeshStandardMaterial({color,...opts});
  const ivory=mat('#fff3d8'),gold=mat('#d69943',{metalness:.39,roughness:.32,emissive:0xffa539});
  const bark=mat('#92714b'),grass=mat('#476e30'),tiles=mat('#efd5a6'),bed=mat('#214e35');
  const branches=mat('#edf4ea',{emissive:0xb4ffeb}),pool=mat('#129caa',{metalness:.31,roughness:.12,emissive:0x08dcec});
  const glass=mat('#84d4cb',{side:THREE.DoubleSide,transparent:true,opacity:.32,depthWrite:false,roughness:.14});
  const foliage=mat('#ffffff',{vertexColors:true,side:THREE.DoubleSide,roughness:.85});
  function place(g,m,x=0,y=0,z=0){
    if(g.index)g=g.toNonIndexed();g.translate(x,y,z);
    if(!batches.has(m))batches.set(m,[]);batches.get(m).push(g);
  }
  function disk(x,z,b,r,H,m,n=60){
    place(new THREE.CylinderGeometry(r,r,H,n),m,x,b+H/2,z);
  }
  function rim(x,z,b,r,w,m){
    place(new THREE.TorusGeometry(r,w,6,56).rotateX(-Math.PI/2),m,x,b,z);
  }
  function pipe(points,w,m,n=10){
    place(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),n,w,6,false),m);
  }
  const shape=new THREE.Shape(),outline=inner.concat([inner[0]]);
  inner.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  place(new THREE.ExtrudeGeometry(shape,{depth:1.9,bevelEnabled:false}).rotateX(-Math.PI/2),grass,0,-1.9,0);
  const walk=[];
  function path(points){
    const p=new THREE.CatmullRomCurve3(points.map(([x,z])=>V(x,0,z))).getSpacedPoints(100).map(v=>[v.x,v.z]);
    walk.push(p);
    place(ribbon(p,false,-2.2,2.2,()=>0,.11,5),tiles);
    for(const side of [-1,1])place(ribbon(p,false,side*2.23,side*2.52,()=>0,.14,5),gold);
  }
  path([[-11,13],[16,18],[34,27],[48,44],[64,50],[82,60],[99,85],[110,111],[116,132]]);
  path([[34,27],[52,22],[70,22],[87,29],[99,26],[123,24],[152,23],[189,28]]);
  path([[82,60],[79,47],[80,35],[87,29]]);
  disk(64,36,.15,15.6,.22,tiles);disk(64,36,.37,11,.53,bed);
  disk(64,36,.91,10.7,.18,pool);rim(64,36,1,10.9,.33,ivory);
  rim(64,36,1.11,7.4,.07,branches);rim(64,36,1.14,5.8,.12,branches);
  // Flared columns divide into individual boughs below a scalloped glass lattice.
  const trunks=[];
  function canopy(x,z,H,R,central){
    const q=central?4.8:1.8,blades=central?18:12;
    function pt(i,t){
      const a=i*TAU/blades,r=q+(R-q)*t;
      return V(x+r*Math.cos(a),H+4.6*t-3.8*t*t+.82*Math.cos(a*6)*t*t,z+r*Math.sin(a));
    }
    const facets=[];
    for(let i=0;i<blades;i++){
      const spine=[];
      for(let j=0;j<=6;j++){
        const t=j/6,A=pt(i,t),B=pt(i+1,t);
        spine.push(A);
        if(j){
          const C=pt(i,t-1/6),D=pt(i+1,t-1/6);
          facets.push(...C.toArray(),...A.toArray(),...B.toArray(),...C.toArray(),...B.toArray(),...D.toArray());
          pipe([C,B],.064,ivory,1);
        }
        pipe([A,B],j===0||j===6?.25:.11,j===0||j===6?gold:ivory,1);
      }
      pipe(spine,.21,branches,8);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(facets,3));g.computeVertexNormals();place(g,glass);
    const anchors=central?[[46,29],[75,17],[85,45]]:[[x,z]];
    anchors.forEach(([u,v])=>{
      trunks.push([u,v]);
      disk(u,v,.12,2.6,.75,ivory);disk(u,v,.9,2.2,.18,gold);
      const shaft=H*.56;
      place(new THREE.CylinderGeometry(.69,1.34,shaft,12),ivory,u,shaft/2,v);
      const theta=Math.atan2(v-z,u-x)*blades/TAU;
      for(let j=0;j<6;j++){
        const a=central?Math.round(theta)+j-2:j*2;
        const elbow=pt(a,.47);elbow.y=H-6;
        const joint=V(u,shaft-3,v).lerp(elbow,.46);
        pipe([V(u,shaft-3,v),joint,elbow,pt(a,.84)],.46,branches);
        pipe([joint,elbow.clone().lerp(pt(a,.13),.58),pt(a,.13)],.27,ivory);
      }
      rim(u,v,shaft-3,.85,.18,gold);
    });
  }
  canopy(64,36,36,23,true);canopy(129,18,30,12,false);canopy(91,89,32,10,false);
  // Animated rain curtain with an open core and individual streams.
  const rainMap=canvasTex(256,512,g=>{
    g.fillStyle='#65cdd5';g.fillRect(0,0,256,512);
    for(let i=0;i<550;i++){
      const x=rnd()*256,y=rnd()*512,len=6+120*rnd();
      g.fillStyle=rnd()<.5?'#ffffff63':'#16718849';
      g.fillRect(x,y,2,len);g.fillRect(x,y-512,2,len);
    }
  });
  rainMap.repeat.set(3,1.5);
  const water=mat('#ddffff',{map:rainMap,transparent:true,opacity:.74,side:THREE.DoubleSide,emissive:0x2c9da0});
  place(new THREE.CylinderGeometry(4.65,3.4,35,48,1,true),water,64,18.5,36);
  for(let i=0;i<32;i++){
    const a=TAU*i/32;
    pipe([V(64+4.65*Math.cos(a),36,36+4.65*Math.sin(a)),V(64+3.54*Math.cos(a),1,36+3.54*Math.sin(a))],.045,branches,1);
    place(new THREE.IcosahedronGeometry(.48+rnd()*.65,0),branches,64+3.8*Math.cos(a),1.25,36+3.8*Math.sin(a));
  }
  city.movers.push(()=>{rainMap.offset.y=(city.time*.54)%1});
  city.nightHooks.push(n=>{branches.emissiveIntensity=.06+.83*n;gold.emissiveIntensity=.07+n;water.emissiveIntensity=.48+n;pool.emissiveIntensity=.16+.52*n});
  // Arching palm fronds, with a folded midrib and individually cut leaflets.
  const greens=['#155531','#277d39','#589d34','#428344','#86af32','#127552'].map(hex);
  const palms=[],leaves=new Acc(),uv=[[0,0],[1,0],[1,1],[0,1]];
  function valid(x,z,w){
    let ok=false;
    for(let i=1;i<outline.length;i++){
      const [a,b]=outline[i-1],[c,d]=outline[i];
      if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)ok=!ok;
    }
    return ok&&distToPolyline(x,z,outline)>w&&Math.hypot(x-64,z-36)>15.6+w&&
      trunks.every(([a,b])=>Math.hypot(a-x,b-z)>w+2.7)&&walk.every(p=>distToPolyline(x,z,p)>w+2.45);
  }
  for(let i=0;i<1800;i++){
    const x=rnd()*212-18,z=rnd()*136;
    if(!valid(x,z,2.6)||palms.some(([a,b])=>Math.hypot(a-x,b-z)<8.3))continue;
    palms.push([x,z]);
    const H=16+rnd()*13,u=x+rnd()*2-1,v=z+rnd()*2-1;
    const trunk=new THREE.CylinderGeometry(.3,.64,H,8,5),p=trunk.attributes.position;
    for(let j=0;j<p.count;j++){
      const t=(p.getY(j)/H+.5)**2;p.setX(j,p.getX(j)+t*(u-x));p.setZ(j,p.getZ(j)+t*(v-z));
    }
    place(trunk,bark,x,H/2,z);disk(x,z,.03,2.5,.46,bed,14);
    for(let j=0;j<14;j++){
      const a=j*2.4+i,C=Math.cos(a),S=Math.sin(a),R=5+rnd()*2.6,drop=5-j*.48;
      const point=(t,side)=>[u+R*C*t-side*S,H+10*t*(1-t)-drop*t*t-Math.abs(side)*.58,v+R*S*t+side*C];
      const col=greens[(j+palms.length)%greens.length];
      for(let m=0;m<9;m++){
        const t=m/9,span=1.17*Math.sin((t+.08)*Math.PI);
        for(const side of [-1,1])leaves.quad(point(t,0),point(t+.118,0),point(t+.184,side*span*.85),point(t+.087,side*span),uv,col);
      }
    }
  }
  place(leaves.geometry().deleteAttribute('uv'),foliage);
  const flowers=['#ed5475','#ffb336','#f2b3e3'].map(c=>new THREE.Color(c).toArray());
  for(let i=0;i<2600;i++){
    const x=rnd()*216-21,z=rnd()*140;
    if(!valid(x,z,1.35))continue;
    const scale=.96+rnd()*1.57;
    place(colorize(new THREE.IcosahedronGeometry(scale,0),greens[i%6]),foliage,x,.47,z);
    if(i%3===0)place(colorize(new THREE.IcosahedronGeometry(.75,0),flowers[Math.floor(x/12+10)%3]),foliage,x,scale+.24,z);
  }
  for(const [m,geos] of batches){
    const mesh=new THREE.Mesh(mergeGeometries(geos),m);
    mesh.receiveShadow=mesh.castShadow=city.Q.shadows&&!m.transparent;
    deck.add(mesh);
  }
  city.courtPalms=palms.length;
}

// Local +u follows increasing bearing, +v points inward from the southeast
// metro station. The long edge bows over the track towards the 150° junction.
function metroGallery(city){
  const h=city.ground.h,k=Math.SQRT1_2;
  const at=(u,v)=>[k*(1070-v-u),k*(1070-v+u)];
  const outline=[],court=[];
  function point(x,z,a,b){outline.push([x,z]);court.push([a,b])}
  for(let i=0;i<=28;i++){
    const t=i/28;
    point(-108+424*t,2+32*t-52*Math.sin(t*Math.PI),-26+230*t,12+15*t-18*Math.sin(t*Math.PI));
  }
  point(293,52,187,31);point(232,65,148,36);point(156,72,107,41);
  point(148,75,96,45);point(148,81,99,54);
  point(164,138,117,93);point(166,168,121,120);
  point(157,204,118,140);point(139,210,115,142);
  for(let i=1;i<15;i++){
    const t=i/15;
    point(139-247*t,210-208*t-39*Math.sin(t*Math.PI),115-141*t,142-130*t-18*Math.sin(t*Math.PI));
  }
  const loop=f=>outline.map(([x,z],i)=>[lerp(x,court[i][0],f),lerp(z,court[i][1],f)]);
  const outer=loop(0),inner=loop(1);
  const inside=(u,v)=>{
    let hit=false;
    for(let i=0,j=outer.length-1;i<outer.length;j=i++){
      const [a,b]=outer[i],[c,d]=outer[j];
      if((b>v)!==(d>v)&&u<(c-a)*(v-b)/(d-b)+a)hit=!hit;
    }
    return hit;
  };
  city.inGallery=(x,z,r)=>{
    const u=(z-x)*k,v=1070-(x+z)*k;
    if(v< -70-r||v>232+r||Math.abs(u)>415+r)return false;
    return inside(u,v)||distToPolyline(u,v,outer.concat([outer[0]]))<r+13;
  };
  let top=-Infinity;
  for(let u=-405;u<=405;u+=15)for(let v=-60;v<=220;v+=15)
    if(inside(u,v))top=Math.max(top,h(...at(u,v)));
  const base=top+24,roof=base+27,group=new THREE.Group();
  group.position.set(1070*k,0,1070*k);group.rotation.y=-3*Math.PI/4;city.scene.add(group);
  const ivory=new THREE.MeshStandardMaterial({color:0xfff6d7,emissive:0xffdd9e,roughness:.45});
  const glass=new THREE.MeshStandardMaterial({color:0x136481,metalness:.58,roughness:.18,emissive:0x3d99bb});
  const dark=new THREE.MeshStandardMaterial({color:0x163340,roughness:.31,metalness:.4});
  const gold=new THREE.MeshStandardMaterial({color:0xd99b52,metalness:.52,roughness:.35,emissive:0xffae51});
  city.nightHooks.push(n=>{ivory.emissiveIntensity=.13+n*.88;glass.emissiveIntensity=.06+n*.45;gold.emissiveIntensity=.12+n*1.6});
  function path(points){
    const p=new THREE.Shape();points.forEach(([u,v],i)=>i?p.lineTo(u,-v):p.moveTo(u,-v));p.closePath();return p;
  }
  function band(f,g,b,H,mat){
    const p=path(loop(f));p.holes.push(path(loop(g).reverse()));
    const geom=new THREE.ExtrudeGeometry(p,{depth:H,bevelEnabled:false}).rotateX(-Math.PI/2);
    const mesh=new THREE.Mesh(geom,mat);mesh.position.y=b;
    mesh.castShadow=mesh.receiveShadow=city.Q.shadows;group.add(mesh);
  }
  band(0,1,base,1.9,dark);band(.04,.96,base+1.9,25,glass);
  for(let i=1;i<=4;i++)band(.005,.995,base+i*6.4,1.05,ivory);
  band(0,1,roof,1.4,ivory);
  band(.41,.59,roof+1.4,.62,glass);
  for(const f of [.05,.39,.6,.93])band(f,f+.016,roof+1.42,.34,gold);
  const trim=new Acc(),cores=new Acc(),lit=new Acc();
  const white=hex('#fff4db'),bronze=hex('#c98944'),blue=hex('#90cfe0');
  for(const f of [.035,.965,.5]){
    const pts=loop(f);
    pts.forEach(([x,z],i)=>{
      const [X,Z]=pts[(i+1)%pts.length],length=Math.hypot(X-x,Z-z);
      const n=Math.ceil(length/7),angle=-Math.atan2(Z-z,X-x);
      for(let j=0;j<n;j++){
        const u=lerp(x,X,j/n),v=lerp(z,Z,j/n);
        if(f!==.5){
          trim.box(u,base+1.8,v,.54,1.08,25,angle,j%4?bronze:white);
          continue;
        }
        trim.box(u,roof+2.04,v,.32,7.6,.15,angle,white);
        if(j%6||length<7)continue;
        const [a,b]=at(u,v),y=h(a,b)-.8;
        if(inWater(a,b,-6)||onRoad(a,b,12)||distToPolyline(a,b,BULLET())<19||distToPolyline(a,b,AIRRAIL())<15||Math.abs(Math.hypot(a,b)-R.l3)<23)continue;
        const w=i%4?5:12;
        cores.box(u,y,v,w,w,base-y+.25,angle,blue,{sx:3.8,sy:4.3});
        trim.box(u,base-2,v,w+4,w+4,2,angle,white);
        if(w>10)lit.box(u,y+5,v,w+5,w+5,1,angle,white);
      }
    });
  }
  // Station lifts flank the existing platform without touching the rails.
  for(const u of [-26,26])cores.box(u,h(...at(u,-14)),-14,8,9,base+2-h(...at(u,-14)),0,blue,{sx:4,sy:4});
  for(const [acc,m] of [[trim,city.mats.stoneV],[cores,city.mats.officeFacade],[lit,gold]]){
    if(!acc.count)continue;
    const mesh=new THREE.Mesh(acc.geometry(),m);mesh.castShadow=mesh.receiveShadow=city.Q.shadows;group.add(mesh);
  }
  palmCourt(city,group,inner,base);
  city.galleryView=(u,b,v)=>{const [x,z]=at(u,v);return new THREE.Vector3(x,roof+b,z)};
}

function buildMetro(city, Q) {
  metroGallery(city);crossMetro(city);
  const { scene, ground, mats: M } = city, h = ground.h, r = R.l3, H = 11, W = 9.6, pts = ringPts(r, 6);
  const deckTex = canvasTex(128, 256, (g) => { g.fillStyle = '#8f8b84'; g.fillRect(0, 0, 128, 256); speckle(g, 128, 256, 2500, ['#7c7871', '#a19d95'], 2, rng(4)); const px = 128 / W; [2.4, 7.2].forEach((c) => { g.fillStyle = '#5b4d40'; for (let y = 0; y < 256; y += 10) g.fillRect((c - 1.2) * px, y, 2.4 * px, 4); g.fillStyle = '#d6d8da'; [-0.72, 0.72].forEach((o) => g.fillRect((c + o) * px - 1, 0, 2, 256)); }); });
  const top = ribbon(pts, true, -W / 2, W / 2, (x, z) => h(x, z) + H, 0, 8, { across: 2 });
  const under = ribbon(pts, true, W / 2, -W / 2, (x, z) => h(x, z) + H - 1.6, 0, 8); { const nn = under.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setY(i, -1); }
  addMesh(city, top, new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.9 })); addMesh(city, under, M.concrete);
  const acc = new Acc(), col = hex('#d8d4cb'); wallStrip(pts, true, W / 2, H - 1.6, H + 1.1, h, 6, acc, col, false); wallStrip(pts, true, -W / 2, H - 1.6, H + 1.1, h, 6, acc, col, true);
  for (let i = 0; i < pts.length; i += 5) { const [x, z] = pts[i], th = bearingOf(x, z); if (Math.abs(angDiff(th, Math.round(th / 30) * 30)) * D2R * r < BLVD_W / 2 + 5 || inWater(x, z, -6) || city.nearTrack(x, z) < 16) continue; acc.box(x, h(x, z) - 0.5, z, 2.2, 3.2, H - 1.1, -th * D2R, hex('#cfcac0'), { sx: 3, sy: 3 }); }
  addMesh(city, acc.geometry(), M.concreteV);
  // stations between the boulevards
  const stG = [], stRoof = [];
  [45, 135, 225, 315].forEach((th) => { const [x,z,ry]=ringPose(r,th), y=h(x,z)+H;
    const b = new THREE.BoxGeometry(16, 0.6, 96); b.rotateY(ry); b.translate(x, y + 0.3, z); stG.push(b);
    const rf = new THREE.CylinderGeometry(9, 9, 96, 20, 1, true, -Math.PI / 2, Math.PI); rf.rotateX(-Math.PI / 2); rf.scale(1, 0.55, 1); rf.rotateY(ry); rf.translate(x, y + 1.2, z); stRoof.push(rf);
    city.reserve(x, z, 30); });
  addMesh(city, mergeGeometries(stG), M.granite); const srm = addMesh(city, mergeGeometries(stRoof), M.glassHall); srm.material = M.glassHall.clone(); srm.material.side = THREE.DoubleSide; srm.material.transparent = true; srm.material.opacity = 0.75;
  // trains
  const im = new THREE.InstancedMesh(metroGeometry(), M.train, 6); im.frustumCulled = false; im.castShadow = Q.shadows; scene.add(im);
  const trains = []; for (let i = 0; i < 6; i++) trains.push({ dir: i % 2 ? -1 : 1, s: (i >> 1) / 3 * TAU * r + (i % 2) * 500, rr: r + (i % 2 ? -2.4 : 2.4), v: 0 });
  city.movers.push((dt) => { const a = im.instanceMatrix.array; trains.forEach((t, i) => { const th = t.s / t.rr * t.dir, bd = ((th / D2R) % 360 + 360) % 360, near = Math.min(...[45, 135, 225, 315].map((b) => Math.abs(angDiff(bd, b)))) * D2R * t.rr; const target = near < 60 ? Math.max(3, near * 0.3) : 19; t.v += clamp(target - t.v, -2 * dt, 1.2 * dt); t.s += t.v * dt; const [x,z,yaw]=ringPose(r,bd,t.rr-r); setYaw(a, i, x, h(x, z) + H + 0.2, z, yaw + (t.dir < 0 ? Math.PI : 0)); }); im.instanceMatrix.needsUpdate = true; });
  city.trackers.metro = () => { const t = trains[0], th = t.s / t.rr * t.dir, [x,z,yaw]=ringPose(r,th/D2R,t.rr-r),v=new THREE.Vector3(x,h(x,z)+H,z);v.userData={yaw}; return v; };
  const [lx, lz] = polar(r, 135);
  city.labels.push({ id: 'metro', name: 'City metro', or: 'ମେଟ୍ରୋ', p: [lx, h(lx, lz) + 40, lz], cam: [lx + 140, 60, lz - 120], text: 'A driverless elevated metro circles the city on the third ring road, with four glass stations between the boulevards. The blue line runs east to west and the red line runs north to south. Both pass under the Assembly and wind through the colonies to the farming villages.' });
}

/* ---------------------------------------------------------------- cable-stayed bridges where roads cross the corridor */
function buildCableStays(city, Q) {
  const { ground, mats: M } = city, h = ground.h, solid = [], cables = []; city.pylons = [];
  (city.bridgeRuns || []).forEach((br) => {
    const F = frames(br.pts, false); if (F.len < 40 || br.key === 'local') return;
    const W = br.W, nP = Math.max(1, Math.round(F.len / 240)), seg = F.len / nP;
    const atS = (sq) => { let i = 0; while (i < F.S.length - 2 && F.S[i + 1] < sq) i++; const t = Math.max(0, Math.min(1, (sq - F.S[i]) / ((F.S[i + 1] - F.S[i]) || 1))), a = br.pts[i], b = br.pts[i + 1], n0 = F.N[i], n1 = F.N[i + 1], t0 = F.T[i], t1 = F.T[i + 1];
      const nx = n0[0] + (n1[0] - n0[0]) * t, nz = n0[1] + (n1[1] - n0[1]) * t, nl = Math.hypot(nx, nz) || 1, tx = t0[0] + (t1[0] - t0[0]) * t, tz = t0[1] + (t1[1] - t0[1]) * t, tl = Math.hypot(tx, tz) || 1;
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, nx: nx / nl, nz: nz / nl, tx: tx / tl, tz: tz / tl }; };
    for (let pi = 0; pi < nP; pi++) {
      const sMid = seg * (pi + 0.5), c0 = atS(sMid), x = c0.x, z = c0.z, N = [c0.nx, c0.nz], Tg = [c0.tx, c0.tz], y = h(x, z);
      // stays reach only along this pylon's own stretch of deck, never past the bridge ends
      const reach = Math.min(seg / 2, 115) - 4; if (reach < 14) continue;
      const legOff = W / 2 + 4.5, top = y + Math.min(78, 30 + reach * 0.38), mast = top + 20;
      const P3 = (al, lat, yy) => [x + Tg[0] * al + N[0] * lat, yy, z + Tg[1] * al + N[1] * lat];
      beamGeo(P3(0, legOff, y - 1.5), P3(0, 0, top), 2.6, solid); beamGeo(P3(0, -legOff, y - 1.5), P3(0, 0, top), 2.6, solid);
      beamGeo(P3(0, 0, top - 1), P3(0, 0, mast), 3.0, solid, 4.5);
      const nC = Math.max(3, Math.min(8, Math.floor((reach - 10) / 9)));
      for (let k = 0; k < nC; k++) { const al = 10 + (reach - 10) * k / (nC - 1), yy = top + 2 + (mast - top - 4) * k / (nC - 1);
        for (const dir of [-1, 1]) { const q = atS(sMid + dir * al); for (const sd of [-1, 1]) beamGeo(P3(0, 0, yy), [q.x + q.nx * sd * (W / 2 + 0.6), h(q.x, q.z) + 1.1, q.z + q.nz * sd * (W / 2 + 0.6)], 0.22, cables); } }
      city.pylons.push([x, top, z]);
    }
  });
  if (solid.length) addMesh(city, mergeGeometries(solid), M.white);
  if (cables.length) addMesh(city, mergeGeometries(cables), M.cable, false, false);
  if (city.pylons.length) { const p = city.pylons[0]; city.labels.push({ id: 'bridges', name: 'Cable-stayed bridges', p: [p[0], p[1] + 20, p[2]], cam: [p[0] - 160, h(p[0], p[2]) + 40, p[2] + 120], text: 'Where boulevards and ring roads cross the blue-green corridor they ride on cable-stayed bridges, each hung from a single white pylon with fans of steel stays.', minor: true }); }
}

/* ---------------------------------------------------------------- lake footbridge and cable car */
function deckAlong(points, w, mat, railMat, city) {
  const pos = [], uv = [], idx = [], n = points.length;
  for (let i = 0; i < n; i++) { const p = points[i], q = points[Math.min(n - 1, i + 1)], o = points[Math.max(0, i - 1)]; let tx = q.x - o.x, tz = q.z - o.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const nx = tz, nz = -tx;
    pos.push(p.x + nx * w / 2, p.y, p.z + nz * w / 2, p.x - nx * w / 2, p.y, p.z - nz * w / 2); uv.push(0, i / 4, 1, i / 4); }
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.material.side = THREE.DoubleSide; m.castShadow = city.Q.shadows; m.receiveShadow = city.Q.shadows; city.scene.add(m);
  const rails = []; for (let i = 0; i < n - 1; i += 1) for (const sd of [-1, 1]) { const a = new THREE.Vector3(pos[i * 6 + (sd > 0 ? 0 : 3)], pos[i * 6 + (sd > 0 ? 1 : 4)], pos[i * 6 + (sd > 0 ? 2 : 5)]), b = new THREE.Vector3(pos[(i + 1) * 6 + (sd > 0 ? 0 : 3)], pos[(i + 1) * 6 + (sd > 0 ? 1 : 4)], pos[(i + 1) * 6 + (sd > 0 ? 2 : 5)]); beamGeo([a.x, a.y + 1.1, a.z], [b.x, b.y + 1.1, b.z], 0.12, rails); }
  if (rails.length) { const r = new THREE.Mesh(mergeGeometries(rails), railMat); city.scene.add(r); }
  return pos;
}
function buildLakeBridgeAndCableCar(city, Q) {
  const { ground, mats: M, scene } = city, h = ground.h, c = Math.cos(LAKE.rot), s = Math.sin(LAKE.rot);
  const L2W = (lx, lz) => [LAKE.c[0] + lx * c - lz * s, LAKE.c[1] + lx * s + lz * c];
  // a curved footbridge across the lake's narrow width
  const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, lz = lerp(-(LAKE.ry + 12), LAKE.ry + 12, t), lx = 28 * Math.sin(Math.PI * t); const [x, z] = L2W(lx, lz); pts.push(new THREE.Vector3(x, h(x, z) + 0.6 + 5 * Math.sin(Math.PI * t), z)); }
  deckAlong(pts, 6, new THREE.MeshStandardMaterial({ map: city.T.granite, roughness: 0.7 }), M.cable, city);
  const solid = [], cables = [], [px, pz] = L2W(-30, -(LAKE.ry + 22)), py = h(px, pz);
  beamGeo([px, py, pz], [px + (LAKE.c[0] - px) * 0.18, py + 62, pz + (LAKE.c[1] - pz) * 0.18], 2.2, solid);
  const tip = new THREE.Vector3(px + (LAKE.c[0] - px) * 0.18, py + 62, pz + (LAKE.c[1] - pz) * 0.18);
  for (let i = 4; i <= 34; i += 3) { const p = pts[i], k = (i - 4) / 30; beamGeo([px + (tip.x - px) * (0.45 + 0.5 * k), py + 62 * (0.45 + 0.5 * k), pz + (tip.z - pz) * (0.45 + 0.5 * k)], [p.x, p.y, p.z], 0.16, cables); }
  addMesh(city, mergeGeometries(solid), M.white); addMesh(city, mergeGeometries(cables), M.cable, false, false);
  city.reserve(px, pz, 12);
  // cable car along the lake's long axis, with a tower on an island in the middle
  const ends=[[-1870,bankAt(1870,0)-35],[-1030,bankAt(1030,1)+26]];
  if (ends) {
    const sts = [], twr = []; const yTop = 34;
    // control-tower style pylons: a fluted shaft, a balcony ring, a flared glass cab where the cable arrives, a roof disc and a lit mast
    const cabG = [], glowG = [], atc = (x, y, z, H, r = 1) => { const n = (g) => g.index ? g.toNonIndexed() : g, at = (g, yy) => { g.translate(x, y + yy, z); return n(g); };
      twr.push(at(new THREE.CylinderGeometry(2.4 * r, 3.8 * r, H, 8), H / 2)); for (let k = 0; k < 4; k++) { const f = new THREE.BoxGeometry(0.7, H * 0.92, 2.2 * r); f.translate(Math.cos(k * Math.PI / 2) * 3 * r, 0, Math.sin(k * Math.PI / 2) * 3 * r); f.rotateY(0); twr.push(at(f, H * 0.46)); }
      twr.push(at(new THREE.CylinderGeometry(4.2 * r, 2.6 * r, 3, 16), H - 3)); twr.push(at(new THREE.CylinderGeometry(9 * r, 9 * r, 0.6, 24), H - 1.2));
      cabG.push(at(new THREE.CylinderGeometry(10 * r, 7.2 * r, 5.4, 8, 1, true), H + 1.7)); for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU, m = new THREE.BoxGeometry(0.35, 5.6, 0.35); m.rotateZ(0.48 * 0); const g = n(m); g.translate(Math.cos(a) * 8.6 * r, 0, Math.sin(a) * 8.6 * r); twr.push(at(g, H + 1.7)); }
      twr.push(at(new THREE.CylinderGeometry(10.8 * r, 10.4 * r, 0.9, 24), H + 4.8)); twr.push(at(new THREE.CylinderGeometry(5 * r, 6.5 * r, 2.2, 16), H + 6.3)); twr.push(at(new THREE.CylinderGeometry(0.25, 0.35, 10, 6), H + 12.4));
      glowG.push(at(new THREE.SphereGeometry(0.7, 10, 8), H + 17.6)); glowG.push(at(new THREE.TorusGeometry(10.6 * r, 0.22, 6, 40).rotateX(Math.PI / 2), H + 4.3)); };
    ends.forEach(([x, z], k) => { const y = h(x, z); atc(x, y, z, yTop - 3); const b = new THREE.BoxGeometry(26, 6, 18); b.rotateY(-LAKE.rot); b.translate(x, y + 3, z); sts.push(b); city.reserve(x, z, 18); });
    const [mx, mz] = L2W(0, 0), my = h(mx, mz) - WATER_DROP; atc(mx, my, mz, yTop + 3, 1.1); const isl = new THREE.CylinderGeometry(12, 14, 2.4, 16); isl.translate(mx, my + 0.4, mz); twr.push(isl.toNonIndexed());
    addMesh(city, mergeGeometries(sts.map((g) => g.index ? g.toNonIndexed() : g)), M.white); addMesh(city, mergeGeometries(twr.map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; })), M.white);
    { const cm = new THREE.MeshStandardMaterial({ color: 0x1d3c4a, metalness: 0.6, roughness: 0.08, emissive: 0x9fe8ff, emissiveIntensity: 0.05, side: THREE.DoubleSide }); addMesh(city, mergeGeometries(cabG.map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; })), cm, false); city.nightHooks.push((nn) => { cm.emissiveIntensity = 0.05 + 0.9 * nn; });
      const gm = new THREE.MeshStandardMaterial({ color: 0xff5544, emissive: 0xff3322, emissiveIntensity: 0.6 }); addMesh(city, mergeGeometries(glowG.map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; })), gm, false); city.nightHooks.push((nn) => { gm.emissiveIntensity = 0.6 + 2.4 * nn; }); }
    const A = new THREE.Vector3(ends[0][0], h(...ends[0]) + yTop, ends[0][1]), B = new THREE.Vector3(ends[1][0], h(...ends[1]) + yTop, ends[1][1]), Mi = new THREE.Vector3(mx, my + yTop + 4.5, mz);
    const lane = (sd) => { const dir = B.clone().sub(A).normalize(), nrm = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(3 * sd); return new THREE.CatmullRomCurve3([A.clone().add(nrm), Mi.clone().add(nrm), B.clone().add(nrm)], false, 'catmullrom', 0.1); };
    const curves = [lane(1), lane(-1)], cab = []; const lines = []; curves.forEach((cv) => { const ps = cv.getSpacedPoints(40); for (let i = 0; i < 40; i++) beamGeo([ps[i].x, ps[i].y, ps[i].z], [ps[i + 1].x, ps[i + 1].y, ps[i + 1].z], 0.12, lines); });
    addMesh(city, mergeGeometries(lines), M.metal, false, false);
    const cg = []; { const b = new THREE.BoxGeometry(2.6, 2.6, 3); b.translate(0, -3.6, 0); cg.push(colorize(b.toNonIndexed(), [0.82, 0.18, 0.16])); const w = new THREE.BoxGeometry(2.7, 1.1, 3.1); w.translate(0, -3.2, 0); cg.push(colorize(w.toNonIndexed(), [0.08, 0.12, 0.15])); const hang = new THREE.BoxGeometry(0.15, 2.4, 0.15); hang.translate(0, -1.2, 0); cg.push(colorize(hang.toNonIndexed(), [0.4, 0.42, 0.45])); }
    const n = 18, im = new THREE.InstancedMesh(mergeGeometries(cg), M.vehicle, n); im.frustumCulled = false; scene.add(im);
    const tmpP = new THREE.Vector3();
    city.movers.push(() => { for (let i = 0; i < n; i++) { const sd = i % 2, u0 = ((city.time * 0.012 + i / n) % 1), u = sd ? 1 - u0 : u0; curves[sd].getPointAt(u, tmpP); setYaw(im.instanceMatrix.array, i, tmpP.x, tmpP.y, tmpP.z, -LAKE.rot + Math.PI / 2); } im.instanceMatrix.needsUpdate = true; });
    city.cableCar = Mi;
  }
  city.labels.push({ id: 'lake', name: 'Hirakhand Lake', p: [LAKE.c[0], h(...LAKE.c) + 50, LAKE.c[1]], cam: [LAKE.c[0] - 300, 80, LAKE.c[1] - 200], text: 'From the garden ring the lake reaches past the outer bridges to a white-sand beach. A footbridge and cable car connect the two banks.', minor: true });
}

/* ---------------------------------------------------------------- observation wheel on the riverfront */
function buildWheel(city, Q, baySite=null) {
  const { ground, mats: M, scene } = city, h = ground.h, C = CORRIDOR(), F = frames(C, false);
  let best = null; for (let i = 8; i < C.length - 8; i += 2) { const x = C[i][0] + F.N[i][0] * (RIVER_HALF + 62), z = C[i][1] + F.N[i][1] * (RIVER_HALF + 62); if (onRoad(x, z, 70) || city.nearTrack(x, z) < 90 || inLake(x, z, 80) || stationInfo().inFoot(x, z, 60)) continue; const sc = Math.abs(x - 700); if (!best || sc < best.sc) best = { x, z, i, sc }; }
  if(baySite)best={x:baySite[0],z:baySite[1],i:0};
  if (!best) return;
  const { x, z, i } = best, y = h(x, z), Rw = baySite?68:56, hub = Rw + 10, N = baySite?[0,1]:F.N[i], grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = Math.atan2(-N[1], N[0]); scene.add(grp);
  const legs = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) beamGeo([sx * 10, 0, sz * 30], [sx * 4, hub, 0], 1.8, legs); beamGeo([-6, hub, 0], [6, hub, 0], 2.6, legs);
  grp.add(new THREE.Mesh(mergeGeometries(legs), M.white));
  const rim = new THREE.Group(); rim.position.y = hub; grp.add(rim);
  const led = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.3, metalness: 0.4, emissive: 0x7ff3ff, emissiveIntensity: 0 });
  for (const sx of [-2.5, 2.5]) { const t = new THREE.Mesh(new THREE.TorusGeometry(Rw, 0.7, 8, 96), led); t.rotation.y = Math.PI / 2; t.position.x = sx; rim.add(t); }
  const sp = []; for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; for (const sx of [-2.5, 2.5]) beamGeo([0, 0, 0], [sx, Math.sin(a) * Rw, Math.cos(a) * Rw], 0.25, sp); } rim.add(new THREE.Mesh(mergeGeometries(sp), M.cable));
  const podG = new THREE.SphereGeometry(2.4, 16, 10); podG.scale(1.4, 1, 1);
  const pods = new THREE.InstancedMesh(podG, new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.8, emissive: 0xffd7a0, emissiveIntensity: 0 }), 28); grp.add(pods);
  city.nightHooks.push((night) => { led.emissiveIntensity = 1.6 * night; led.emissive.setHSL((city.time * 0.03) % 1, 0.8, 0.55); pods.material.emissiveIntensity = 0.5 * night; });
  city.movers.push(() => { const a0 = city.time * 0.035; rim.rotation.x = a0; for (let k = 0; k < 28; k++) { const a = a0 + k / 28 * TAU; setYaw(pods.instanceMatrix.array, k, 0, hub + Math.sin(a) * (Rw + 3) - 3, Math.cos(a) * (Rw + 3), Math.PI / 2); } pods.instanceMatrix.needsUpdate = true; });
  city.reserve(x, z, baySite?78:45); if(baySite){city.bayWheel=grp;return;} city.wheelPos = [x, y + hub, z];
  city.labels.push({ id: 'wheel', name: 'Hirakhand Eye', or: 'ହୀରାଖଣ୍ଡ ଚକ୍', p: [x, y + 2 * Rw + 20, z], cam: [x - N[0] * 220 + F.T[i][0] * 120, y + 70, z - N[1] * 220 + F.T[i][1] * 120], text: 'A 120 m observation wheel on the riverfront promenade, with 28 glass pods. Its rim lights change colour at night over the ghats.' });
}

/* ---------------------------------------------------------------- ferry ghat, canal and boats to Sambalpur and Sonepur */
function catamaranGeometry() {
  const parts = [], WH = [0.96, 0.97, 0.98], BL = [0.08, 0.28, 0.55], RD = [0.66, 0.17, 0.16], DK = [0.07, 0.1, 0.13];
  for (const s of [-3.4, 3.4]) { const hl = new THREE.BoxGeometry(2.4, 2.2, 30); { const p = hl.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setX(i, s + (p.getX(i) - s) * (1 - p.getZ(i) / 22)); } hl.translate(0, 0.4, 0); parts.push(colorize(hl.toNonIndexed(), WH)); const st = new THREE.BoxGeometry(2.45, 0.35, 30); st.translate(s, 1.0, 0); parts.push(colorize(st.toNonIndexed(), RD)); }
  const dk = new THREE.BoxGeometry(9.6, 0.6, 26); dk.translate(0, 1.7, -1); parts.push(colorize(dk.toNonIndexed(), WH));
  const cab = new THREE.BoxGeometry(8.4, 2.8, 18); cab.translate(0, 3.4, -2); parts.push(colorize(cab.toNonIndexed(), WH));
  const win = new THREE.BoxGeometry(8.5, 1.1, 17); win.translate(0, 3.6, -2); parts.push(colorize(win.toNonIndexed(), DK));
  const up = new THREE.BoxGeometry(6, 2.2, 9); up.translate(0, 5.9, 1); parts.push(colorize(up.toNonIndexed(), WH));
  const bw = new THREE.BoxGeometry(6.1, 0.9, 8.6); bw.translate(0, 6.1, 1); parts.push(colorize(bw.toNonIndexed(), BL));
  return mergeGeometries(parts);
}
function buildFerry(city, Q) {
  const { ground, mats: M, scene, T } = city, h = ground.h, wl = (x, z) => h(x, z) - WATER_DROP, Cn = CANAL();
  // canal water and stone banks
  const wm = new THREE.Mesh(ribbon(Cn, false, -27, 27, wl, 0, 30, { across: 2 }), M.water); { const p = wm.geometry.attributes.position, u = wm.geometry.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 45, p.getZ(i) / 45); } scene.add(wm);
  // the paddy canal leaves the north bank: leave a gap in that wall where the two meet
  const bj = (() => { const st = BRANCH().start; let j = 0; Cn.forEach((p, i) => { if (Math.hypot(p[0] - st[0], p[1] - st[1]) < Math.hypot(Cn[j][0] - st[0], Cn[j][1] - st[1])) j = i; }); return j; })(), FN = frames(Cn, false).N[bj], northSd = FN[1] < 0 ? 1 : -1;
  const bank = new Acc(); for (const sd of [1, -1]) { const parts = sd === northSd ? [Cn.slice(0, Math.max(2, bj - 2)), Cn.slice(bj + 3)] : [Cn]; parts.forEach((P) => { if (P.length < 2) return; wallStrip(P, false, sd * 26, -WATER_DROP - 0.6, 0.35, h, 3, bank, hex('#cbb08c'), sd < 0); wallStrip(P, false, sd * 26, -WATER_DROP - 0.6, 0.35, h, 3, bank, hex('#cbb08c'), sd > 0); }); }
  addMesh(city, bank.geometry(), M.stoneV, false, true);
  // the ghat: terminal hall with a wave roof, sign and three floating jetties
  const C = CORRIDOR(), F = frames(C, false); let best = null;
  for (let i = Math.floor(C.length * 0.55); i < C.length - 6; i += 2) { const x = C[i][0] + F.N[i][0] * (RIVER_HALF + 48), z = C[i][1] + F.N[i][1] * (RIVER_HALF + 48); if (onRoad(x, z, 50) || city.nearTrack(x, z) < 60 || stationInfo().inFoot(x, z, 30) || (city.wheelPos && Math.hypot(x - city.wheelPos[0], z - city.wheelPos[2]) < 180)) continue; best = { x, z, i }; break; }
  if (!best) return;
  const { x, z, i } = best, N = F.N[i], Tg = F.T[i], y = h(x, z), grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = Math.atan2(Tg[0], Tg[1]); scene.add(grp);
  // local frame: z along the river, x = -N (towards the water)
  // the terminal hall sits under one sweeping canopy: low at the upstream end, lifting off over open columns at the
  // other, with a panel grid in which seven stepped diamonds (the Saptapari) ring an Ikat diamond at the centre
  const hall = new THREE.Mesh(new THREE.BoxGeometry(24, 7, 70), M.glassHall); hall.position.set(2, 3.5, 4); grp.add(hall);
  { const CX = 2, HW = 33, HL = 70, NR = 22, NT = 112, pos = [], uv = [], idx = [];
    const out = (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.sqrt(Math.abs(c)), Math.sign(s) * Math.sqrt(Math.abs(s))]; };
    const Y = (u, v, rho) => 2 + 25 * Math.pow((v + 1) / 2, 1.4) + 7 * (1 - rho * rho);
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NT; j++) { const rho = i / NR, [a, b] = out(j / NT * TAU), u = a * rho, v = b * rho; pos.push(CX + u * HW, Y(u, v, rho), v * HL); uv.push((u + 1) / 2, (v + 1) / 2); }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NT; j++) { const A = i * (NT + 1) + j, B = A + NT + 1; idx.push(A, B, A + 1, A + 1, B, B + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const tex = canvasTex(2048, 2048, (c) => { const n = 32, s = 2048 / n; c.fillStyle = '#f3f3f0'; c.fillRect(0, 0, 2048, 2048);
      const cell = (i, j, col) => { c.fillStyle = col; c.fillRect(i * s + 3, j * s + 3, s - 6, s - 6); };
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (((i * 7 + j * 13) % 9) === 0) cell(i, j, '#e3eaed');
      const m = n / 2; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const d = Math.abs(i - m + 0.5) + Math.abs(j - m + 0.5); if (d < 4 || (d > 5 && d < 6.2)) cell(i, j, d < 2 ? '#a8bcc5' : '#c4d2d8'); }
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU - Math.PI / 2, ci = m + Math.cos(a) * 9.5, cj = m + Math.sin(a) * 9.5; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const d = Math.abs(i + 0.5 - ci) + Math.abs(j + 0.5 - cj); if (d < 2.6) cell(i, j, d < 1.2 ? '#93a9b4' : '#c3d2d9'); } }
      c.strokeStyle = '#b9bec1'; c.lineWidth = 4; for (let k = 0; k <= n; k++) { c.beginPath(); c.moveTo(k * s, 0); c.lineTo(k * s, 2048); c.stroke(); c.beginPath(); c.moveTo(0, k * s); c.lineTo(2048, k * s); c.stroke(); }
      c.strokeStyle = '#e9e9e4'; c.lineWidth = 26; c.beginPath(); c.ellipse(1024, 1024, 980, 980, 0, 0, TAU); c.stroke(); }, { clamp: true });
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const cm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide, emissive: 0xfff2dc, emissiveMap: tex, emissiveIntensity: 0 });
    const roof = new THREE.Mesh(g, cm); grp.add(roof); city.nightHooks.push((nn) => { cm.emissiveIntensity = 0.35 * nn; });
    // a curved white fascia that folds down along the rim, deepest where the roof lifts
    const fp = [], fi = []; for (let j = 0; j <= NT; j++) { const [a, b] = out(j / NT * TAU), y = Y(a, b, 1), d = 1.2 + 5.5 * Math.pow((b + 1) / 2, 2); fp.push(CX + a * HW * 1.005, y + 0.3, b * HL * 1.005, CX + a * HW * 0.985, y - d, b * HL * 0.985); }
    for (let j = 0; j < NT; j++) { const A = j * 2; fi.push(A, A + 1, A + 2, A + 2, A + 1, A + 3); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setIndex(fi); fg.computeVertexNormals(); grp.add(new THREE.Mesh(fg, M.white));
    // open columns where the canopy lifts, and a middle row under the ridge
    const cols = []; for (let j = 0; j < NT; j += 3) { const [a, b] = out(j / NT * TAU), rho = 0.95, u = a * rho, v = b * rho, y = Y(u, v, rho) - 1.2 - 5.5 * Math.pow((v + 1) / 2, 2) * 0.9; if (y < 6) continue; cols.push(limb([CX + u * HW, 0, v * HL], [CX + u * HW * 0.98, y, v * HL], 0.75, 0.55, 8).toNonIndexed()); }
    for (let v = -0.45; v <= 0.9; v += 0.27) for (const u of [-0.55, 0.62]) { const rho = Math.hypot(u, v) > 1 ? 1 : Math.max(Math.abs(u), Math.abs(v)), y = Y(u, v, Math.min(1, Math.hypot(u, v))); cols.push(limb([CX + u * HW, 0, v * HL], [CX + u * HW, y - 0.3, v * HL], 0.6, 0.45, 8).toNonIndexed()); }
    if (cols.length) grp.add(new THREE.Mesh(mergeGeometries(cols), M.white));
    // a palm-lined approach and plaza on the landward side
    const pv = new THREE.PlaneGeometry(90, 26); pv.rotateX(-Math.PI / 2); pv.translate(CX + HW + 40, 0.15, 0); grp.add(new THREE.Mesh(pv, new THREE.MeshStandardMaterial({ map: T.paving, color: 0xf0e6d4, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    const palms = []; for (let px = CX + HW + 4; px <= CX + HW + 82; px += 11) for (const pz of [-15, 15]) { const tl = 9 + ((px * 7) % 3); palms.push(colorize(limb([px, 0, pz], [px + 0.6, tl, pz + 0.4], 0.32, 0.22, 6).toNonIndexed(), [0.48, 0.38, 0.28]));
      for (let f = 0; f < 7; f++) { const a = f / 7 * TAU, fr = new THREE.ConeGeometry(0.55, 5, 4); fr.translate(0, 2.5, 0); fr.rotateZ(1.75); fr.rotateY(a); fr.translate(px + 0.6, tl, pz + 0.4); palms.push(colorize(fr.toNonIndexed(), [0.2, 0.42, 0.18])); } }
    grp.add(new THREE.Mesh(mergeGeometries(palms), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))); }
  const signT = canvasTex(1024, 128, (g) => { g.fillStyle = '#0c3b36'; g.fillRect(0, 0, 1024, 128); g.drawImage(T.ikat.image, 0, 0, 1024, 16); g.fillStyle = '#ffd27a'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FERRY GHAT  ·  SAMBALPUR  ·  SONEPUR', 512, 74); });
  for (const sd of [-1, 1]) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(60, 7.5), new THREE.MeshBasicMaterial({ map: signT })); sg.position.set(2 + sd * 12.1, 4.6, 4); sg.scale.setScalar(0.8); sg.rotation.y = sd * Math.PI / 2; grp.add(sg); }
  const jet = []; [-30, 0, 30].forEach((zz) => { const b = new THREE.BoxGeometry(48, 1.2, 7); b.translate(-36, -WATER_DROP + 0.5, zz); jet.push(b.toNonIndexed()); const r = new THREE.BoxGeometry(48, 2.6, 0.3); r.translate(-36, -WATER_DROP + 1.6, zz + 3.4); jet.push(r.toNonIndexed()); });
  const jm = new THREE.Mesh(mergeGeometries(jet), M.concrete); grp.add(jm);
  grp.traverse((o) => { if (o.isMesh) { o.castShadow = Q.shadows; o.receiveShadow = Q.shadows; } }); city.reserve(x, z, 85); city.reserve(x + N[0] * 70, z + N[1] * 70, 50);
  // ferry route: from the jetties into mid-channel, down the corridor and out along the canal
  const route = [[x - N[0] * (RIVER_HALF + 2), z - N[1] * (RIVER_HALF + 2)]];
  for (let k = i; k < C.length; k++) route.push(C[k]); for (let k = 1; k < Cn.length; k++) route.push(Cn[k]);
  const path = pathLookup(resample(route, 8, false)), im = new THREE.InstancedMesh(catamaranGeometry(), M.vehicle, 4); im.frustumCulled = false; im.castShadow = Q.shadows; scene.add(im);
  const boats = []; for (let k = 0; k < 4; k++) boats.push({ s: k * path.len / 4, dir: k % 2 ? -1 : 1, wait: 0, lane: k % 2 ? -9 : 9 });
  const tmp = [0, 0, 0, 0];
  city.movers.push((dt) => { boats.forEach((b, k) => { if (b.wait > 0) b.wait -= dt; else { const v = b.s < 120 || b.s > path.len - 120 ? 4 : 9; b.s += v * dt * b.dir; if (b.s >= path.len - 2) { b.dir = -1; b.wait = 6; } if (b.s <= 2) { b.dir = 1; b.wait = 22; } }
    b.lane += ((b.dir > 0 ? 9 : -9) - b.lane) * Math.min(1, dt * 0.4); path.at(b.s, tmp); const px = tmp[0] + tmp[3] * b.lane * clamp(b.s / 60, 0, 1), pz = tmp[1] - tmp[2] * b.lane * clamp(b.s / 60, 0, 1);
    setYaw(im.instanceMatrix.array, k, px, wl(px, pz) + 0.2, pz, Math.atan2(tmp[2], tmp[3]) + (b.dir < 0 ? Math.PI : 0)); }); im.instanceMatrix.needsUpdate = true; });
  city.trackers.ferry = () => { const b = boats[1]; path.at(b.s, tmp); const v = new THREE.Vector3(tmp[0], h(tmp[0], tmp[1]), tmp[1]); v.userData = { yaw: Math.atan2(tmp[2], tmp[3]) }; return v; };
  city.ferryGhat = [x, y, z];
  city.labels.push({ id: 'ferry', name: 'Ferry ghat', or: 'ଡଙ୍ଗା ଘାଟ୍', p: [x, y + 30, z], cam: [x - N[0] * 220 + Tg[0] * 160, y + 60, z - N[1] * 220 + Tg[1] * 160], text: 'Catamaran ferries leave the riverfront for Sambalpur and Sonepur. They run east down the blue-green corridor and along a proposed canal to the Mahanadi, then upstream to Sambalpur or downstream to Sonepur. The city is not on the Mahanadi itself, so the canal is part of the proposal.' });
}

/* ---------------------------------------------------------------- smart expressway, EV plaza */
function buildSmartHighway(city, Q) {
  const { ground, mats: M, scene } = city, h = ground.h, solid = [], signs = [], studs = [];
  const mkSign = (lines) => canvasTex(512, 128, (g) => { g.fillStyle = '#0f4a2f'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#f4f4f4'; g.lineWidth = 4; g.strokeRect(6, 6, 500, 116); g.fillStyle = '#ffffff'; g.font = 'bold 36px sans-serif'; g.textAlign = 'center'; lines.forEach((l, i) => g.fillText(l, 256, 52 + i * 44)); });
  const led = canvasTex(256, 128, (g) => { g.fillStyle = '#05070a'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#ffb020'; g.font = 'bold 40px monospace'; g.textAlign = 'center'; g.fillText('100', 70, 80); g.fillStyle = '#5dff7a'; g.fillText('↓ ↓', 180, 80); });
  const signMats = { e: new THREE.MeshBasicMaterial({ map: mkSign(['Sonepur  ·  Boudh  →', 'Smart expressway']) }), w: new THREE.MeshBasicMaterial({ map: mkSign(['Bargarh  ·  Padampur  →', 'Smart expressway']) }), led: new THREE.MeshBasicMaterial({ map: led, toneMapped: false }) };
  const signGeo = { e: [], w: [], led: [] }, solar = new Acc();
  HIGHWAYS.filter((hw) => hw.id === 'e' || hw.id === 'w').forEach((hw) => {
    const P = hw.road, F = frames(P, false), offs = laneOffsets('hwy');
    let next = 380; for (let i = 0; i < P.length; i++) { if (F.S[i] < next) continue; next += 700; const [x, z] = P[i], N = F.N[i], y = h(x, z), Wd = HWY_W / 2 + 2.2;
      const at = (lat, yy) => [x + N[0] * lat, y + yy, z + N[1] * lat];
      beamGeo(at(Wd, 0), at(Wd, 8.5), 0.6, solid); beamGeo(at(-Wd, 0), at(-Wd, 8.5), 0.6, solid); beamGeo(at(-Wd, 8.2), at(Wd, 8.2), 0.8, solid, 1.6);
      const yaw = Math.atan2(F.T[i][0], F.T[i][1]); (city.gantries = city.gantries || []).push({ hw: hw.id, x, z, y, T: F.T[i], N, s: F.S[i] });
      [[-9, hw.id], [3, 'led'], [9, 'led']].forEach(([lat, k], j) => { const g = new THREE.PlaneGeometry(k === 'led' ? 4.5 : 9, k === 'led' ? 2.4 : 3.6); g.rotateY(yaw + Math.PI); const [sx, sy, sz] = at(lat, 7.2); g.translate(sx - F.T[i][0] * 0.9, sy, sz - F.T[i][1] * 0.9); signGeo[k].push(g); });
    }
    for (let i = 0; i < P.length; i += 2) { if (F.S[i] < 60) continue; const [x, z] = P[i], N = F.N[i]; offs.forEach((o, j) => { if (j === offs.length - 1) return; const oo = (o + offs[j + 1]) / 2; if (Math.abs(offs[j + 1] - o) > 5) return; studs.push(x + N[0] * oo, h(x, z) + 0.35, z + N[1] * oo); }); }
    // solar noise barriers on the first stretch outside the ring
    const stretch = P.filter((p, i) => F.S[i] > 120 && F.S[i] < 1500);
    if (stretch.length > 2) for (const sd of [1, -1]) wallStrip(stretch, false, sd * (HWY_W / 2 + 3.4), 0.6, 4.4, h, 6, solar, [1, 1, 1], sd < 0);
  });
  if (solid.length) addMesh(city, mergeGeometries(solid), M.metal);
  Object.entries(signGeo).forEach(([k, list]) => { if (!list.length) return; const m = new THREE.Mesh(mergeGeometries(list), signMats[k]); scene.add(m); });
  if (solar.count) { const sm = addMesh(city, solar.geometry(), M.solar.clone()); sm.material.side = THREE.DoubleSide; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(studs, 3));
  const smat = new THREE.PointsMaterial({ map: city.T.glow, color: 0x6ff7ff, size: 2.2, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); const sp = new THREE.Points(sg, smat); sp.frustumCulled = false; scene.add(sp);
  city.nightHooks.push((night) => { smat.opacity = 0.9 * night; });
  // EV charging plaza with solar canopies beside the eastern expressway
  const hw = HIGHWAYS.find((x) => x.id === 'e'), P = hw.road, F = frames(P, false); let k = 0; while (k < P.length - 1 && F.S[k] < 1500) k++;
  const N = F.N[k], [ex, ez] = [P[k][0] + N[0] * (HWY_W / 2 + 48), P[k][1] + N[1] * (HWY_W / 2 + 48)];
  if (!onRoad(ex, ez, 30)) { const ey = h(ex, ez), grp = new THREE.Group(); grp.position.set(ex, ey, ez); grp.rotation.y = Math.atan2(F.T[k][0], F.T[k][1]); scene.add(grp);
    { const ap = new THREE.Mesh(flatStrip(70, 130), M.apron); ap.position.y = 0.25; grp.add(ap); }
    const canG = [], posts = []; for (let r2 = 0; r2 < 3; r2++) { const g = new THREE.BoxGeometry(14, 0.3, 110); g.rotateZ(0.12); g.translate(-22 + r2 * 22, 5.2, 0); canG.push(g.toNonIndexed()); for (let zz = -48; zz <= 48; zz += 24) beamGeo([-22 + r2 * 22, 0, zz], [-22 + r2 * 22, 5, zz], 0.4, posts); }
    const cm = new THREE.Mesh(mergeGeometries(canG), M.solar); cm.castShadow = Q.shadows; grp.add(cm); grp.add(new THREE.Mesh(mergeGeometries(posts), M.metal));
    const shop = new THREE.Mesh(new THREE.BoxGeometry(22, 6, 30), M.glassHall); shop.position.set(26, 3, 40); grp.add(shop);
    const cars = new THREE.InstancedMesh(trafficCarGeometry('car'), M.vehicle, 18); const pal = ['#f4f4f2', '#1d1f22', '#c7ccd1', '#8a1f24', '#1f3f7a'].map((c) => new THREE.Color(c));
    for (let n = 0; n < 18; n++) { const r2 = n % 3, zz = -45 + Math.floor(n / 3) * 18; setYaw(cars.instanceMatrix.array, n, -22 + r2 * 22 + 3, 0.25, zz, Math.PI / 2); cars.setColorAt(n, pal[n % 5]); } grp.add(cars);
    city.reserve(ex, ez, 80); city.evPlaza = [ex, ey, ez]; }
  const G0 = (city.gantries || []).filter((g) => g.hw === 'e' && g.s > 900)[0], gx = G0 ? G0.x : -1800, gz = G0 ? G0.z : 0;
  city.labels.push({ id: 'smart', name: 'Smart expressway', p: [gx, h(gx, gz) + 30, gz], cam: G0 ? [gx - G0.T[0] * 140 + G0.N[0] * 40, h(gx, gz) + 30, gz - G0.T[1] * 140 + G0.N[1] * 40] : [gx + 160, 40, gz - 90], text: 'The east-west expressway has overhead gantries with variable speed signs, glowing lane studs for night driving, solar panels along the noise barriers and an EV charging plaza under solar canopies.', minor: true });
}

/* ---------------------------------------------------------------- wind and solar */
function buildRenewables(city, Q) {
  const { ground, mats: M, scene } = city, h = ground.h;
  // solar farm south-west of the city, panels tilted south at the site's latitude
  const sc = polar(3400, 222), rows = [], ang = 0; city.reserve(sc[0], sc[1], 430);
  for (let r = -30; r <= 30; r++) for (let c = -26; c <= 26; c++) { const x = sc[0] + c * 13.5, z = sc[1] + r * 7.5; if (Math.hypot(x - sc[0], (z - sc[1]) * 1.4) > 360 || onRoad(x, z, 10) || inWater(x, z)) continue; rows.push([x, z]); }
  const pg = new THREE.BoxGeometry(12, 0.15, 4); pg.rotateX(21 * D2R); pg.translate(0, 1.6, 0);
  const pim = new THREE.InstancedMesh(pg, M.solar, rows.length); rows.forEach(([x, z], i) => setYaw(pim.instanceMatrix.array, i, x, h(x, z), z, ang)); pim.receiveShadow = Q.shadows; scene.add(pim);
  // wind turbines on the higher ground to the west
  const sites = []; for (let k = 0; k < 14; k++) { const [x, z] = polar(4700 + (k % 3) * 650, 245 + k * 5.2); if (city.blocked(x, z, 60, { country: true }) || onRoad(x, z, 40)) continue; sites.push([x, z]); city.reserve(x, z, 70); }
  const towerG = new THREE.CylinderGeometry(1.4, 2.4, 92, 12); towerG.translate(0, 46, 0); const nacG = new THREE.BoxGeometry(3.4, 3.6, 10); nacG.translate(0, 93.5, -1.5);
  const tw = new THREE.InstancedMesh(mergeGeometries([towerG.toNonIndexed(), nacG.toNonIndexed()]), M.marble, sites.length); const face = 230 * D2R; sites.forEach(([x, z], i) => setYaw(tw.instanceMatrix.array, i, x, h(x, z), z, face)); tw.castShadow = Q.shadows; scene.add(tw);
  const bladeG = new THREE.BoxGeometry(2.2, 46, 0.5); { const p = bladeG.attributes.position; for (let i = 0; i < p.count; i++) { const yy = p.getY(i); p.setX(i, p.getX(i) * (1 - (yy + 23) / 46 * 0.75)); } } bladeG.translate(0, 23, 0);
  const bl = new THREE.InstancedMesh(bladeG, M.marble, sites.length * 3); bl.frustumCulled = false; scene.add(bl);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  city.movers.push(() => { sites.forEach(([x, z], i) => { const fx = Math.sin(face), fz = Math.cos(face); for (let b = 0; b < 3; b++) { const a = city.time * 1.1 + i * 0.7 + b * TAU / 3; e.set(0, face, 0); q.setFromEuler(e); qa.setFromAxisAngle(v.set(0, 0, 1), a); q.multiply(qa); m4.compose(v.set(x + fx * 4, h(x, z) + 93.5, z + fz * 4), q, one); bl.setMatrixAt(i * 3 + b, m4); } }); bl.instanceMatrix.needsUpdate = true; });
  city.energy = { solar: sc, wind: sites[Math.floor(sites.length / 2)] || sc };
  city.labels.push({ id: 'energy', name: 'Solar and wind farms', p: [sc[0], h(...sc) + 40, sc[1]], cam: [sc[0] + 420, 160, sc[1] - 380], text: 'A solar farm on the plain south-west of the city and a line of wind turbines on the higher ground to the west supply clean power to the metro, the trams and the street lights.', minor: true });
}

/* ================================================================ city view page */
const HK_T = {
  tour: ['Cinematic tour', 'ସିନେମା ଭଳି ବୁଲା'], explore: ['Explore freely', 'ନିଜେ ବୁଲୁନ୍'], time: ['Time of day', 'ସମିଆ'], cycle: ['Day and night cycle', 'ଦିନ୍-ରାତି'],
  labels: ['Labels', 'ନାଁ'], full: ['Full screen', 'ପୂରା ପରଦା'], race: ['Race through the city', 'ସହର୍‌ନେ ଦଉଡ଼ ଖେଲୁନ୍'], loading: ['Building Hirakhand City…', 'ହୀରାଖଣ୍ଡ ସହର୍ ଗଢ଼ା ହେଉଛେ…'],
  fly: ['Fly there', 'ସେଠି ଉଡ଼ୁନ୍'], drag: ['Drag to turn, right-drag or two fingers to move, scroll or pinch to zoom', 'ଘୁରାଉନ୍, ସରାଉନ୍, ବଡ଼ କରୁନ୍'],
  quality: ['Graphics', 'ଗ୍ରାଫିକ୍ସ'], hi: ['High', 'ଭଲ୍'], lo: ['Fast', 'ଜଲ୍‌ଦି'], low: ['Low', 'କମ୍'], medium: ['Medium', 'ମଝି'], high: ['High', 'ଭଲ୍'], ultra: ['Ultra', 'ସବୁଠୁ ଭଲ୍'], places: ['Places in the city', 'ସହରର୍ ଜାଗା'],
  day: ['Day', 'ଦିନ୍'], dusk: ['Dusk', 'ସଞ୍ଜ୍'], night: ['Night', 'ରାତି'], noGL: ['Your browser could not start 3D graphics.', '3D ଚାଲୁ ହେଲା ନାଇଁ।']
};
const tr = (k, L) => (HK_T[k] || [k])[L] || HK_T[k][0];
function el(tag, attrs, ...kids) { const e = document.createElement(tag); for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } kids.flat().forEach((c) => { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
const fmtHour = (h) => { const H = Math.floor(h), M = Math.floor((h - H) * 60); return String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0'); };
const QUALITY_LEVELS = ['low', 'medium', 'high', 'ultra'];
function qualityPreset(level) {
  const dpr = window.devicePixelRatio || 1;
  const P = {
    low: { low: true, shadows: false, bloom: false, pixelRatio: Math.min(dpr, 1), veg: 0.25, grass: 0 },
    medium: { low: false, shadows: true, bloom: false, pixelRatio: Math.min(dpr, 1.25), veg: 0.55, grass: 0.4, shadowMap: 2048 },
    high: { low: false, shadows: true, bloom: true, pixelRatio: Math.min(dpr, 1.75), veg: 1, grass: 1 },
    ultra: { low: false, shadows: true, bloom: true, pixelRatio: Math.min(dpr, 2), veg: 1.6, grass: 1.8, shadowMap: 8192 }
  };
  return Object.assign({ level }, P[level] || P.high);
}
function defaultQuality() {
  let saved = null; try { saved = localStorage.getItem('koshal-hk-quality'); } catch (e) {}
  if (saved === 'hi') saved = 'high'; if (saved === 'lo') saved = 'low';
  if (QUALITY_LEVELS.includes(saved)) return qualityPreset(saved);
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 820;
  return qualityPreset(coarse || small ? 'low' : 'high');
}

function tourShots(city,L) {
  const h = city.ground.h, V = (x, y, z) => new THREE.Vector3(x, y, z), ease = (t) => t * t * (3 - 2 * t);
  const orbit = (c, r0, r1, y0, y1, a0, a1, ly = 0) => (t) => { const a = lerp(a0, a1, t) * D2R, r = lerp(r0, r1, t), gy = h(c[0], c[1]); return { p: V(c[0] + Math.sin(a) * r, gy + lerp(y0, y1, t), c[1] - Math.cos(a) * r), l: V(c[0], gy + ly, c[1]) }; };
  const C = CORRIDOR(), CP = pathLookup(C), tmp = [0, 0, 0, 0], lab = (id) => city.labels.find((l) => l.id === id) || { p: [0, 0, 0] };
  const shots = [
    { name: 'Hirakhand City', sub: 'The proposed capital of Koshal, where Bargarh, Balangir and Subarnapur meet', dur: 13, fn: orbit([0, 0], 2500, 2300, 950, 820, 200, 236, 0) },
    { name: 'The Assembly', sub: 'A rekha spire over a colonnaded hall, on a stepped laterite podium', dur: 12, fn: orbit([0, 0], 360, 290, 130, 70, 25, 85, 55) },
    { name: 'Elephant Court', sub: 'Bronze guardians flank a reflecting pool on the Assembly terrace', dur: 9, fn: orbit([0,0], 155, 132, 21, 13, 130, 140, 15) },
    { name: 'The civic square', sub: 'Civic pavilions with pidha roofs and a shaded ceremonial axis', dur: 11, fn: (t) => { const r = lerp(560, 230, ease(t)); return { p: V(0, h(0, r) + lerp(22, 30, t), r), l: V(0, h(0, 0) + 50, 0) }; } },
    { id: 'liongate', name: 'Koshal Lion Gate', sub: 'Carved sandstone towers and eight bronze lions at the north entrance', dur: 11, fn: (t) => { const r = lerp(640, 556, ease(t)), [x, z] = polar(r, 0), [gx, gz] = polar(500, 0); return { p: V(x + lerp(30, 8, t), h(x, z) + lerp(26, 9, ease(t)), z), l: V(gx, h(gx, gz) + lerp(22, 18, t), gz) }; } },
    { id: 'fountain', name: 'The musical fountain', sub: 'Dancing jets and lotus channels on the north avenue', dur: 11, night: true, fn: orbit(polar(455, 0), 72, 54, 26, 16, 150, 220, 5) },
    { id: 'unity', name: 'Koshal Unity Plaza', sub: 'Eleven pillars, one for each district, round the Saptapari emblem', dur: 11, fn: orbit(polar(455, 90), 86, 58, 42, 20, 20, 110, 9) },
    { id: 'surendrasai', name: 'Veer Surendra Sai memorial', sub: 'An equestrian statue and eternal flame at the south gate', dur: 11, fn: orbit(polar(506, 180), 62, 40, 22, 12, 120, 230, 16) },
    { id: 'horses', name: 'Seven Horses and the Reflection Court', sub: 'Bronze horses in a fountain, and still pools that mirror the Assembly', dur: 11, fn: (t) => { const r = lerp(520, 300, ease(t)), [x, z] = polar(r, 180); return { p: V(x + 18, h(x, z) + lerp(20, 14, t), z), l: V(0, h(0, 0) + 45, 0) }; } },
    { name: 'The city tram', sub: 'Trams run on the inner ring, with stops at every boulevard', dur: 11, fn: (t) => { const p = city.trackers.tram ? city.trackers.tram() : V(0, 0, -R.inner), yaw = p.userData ? p.userData.yaw : 0, fx = Math.sin(yaw), fz = Math.cos(yaw); return { p: V(p.x - fx * 34 + fz * 22, p.y + 13, p.z - fz * 34 - fx * 22), l: V(p.x + fx * 30, p.y + 2, p.z + fz * 30) }; } },
    { name: 'Hira Tower', sub: 'A diamond crown beside Central station', dur: 12, fn: (t) => { const c = HIRA_TOWER, a = lerp(120, 200, t) * D2R, gy = h(c[0], c[1]); return { p: V(c[0] + Math.sin(a) * 210, gy + lerp(40, 330, ease(t)), c[1] - Math.cos(a) * 210), l: V(c[0], gy + lerp(120, 250, t), c[1]) }; } },
    { name: 'Central station', sub: 'A field of folded white diamonds over the concourse, each with a Saptapari skylight', dur: 13, fn: (t) => { const SI = stationInfo(), c = SI.world(0, 0), a = lerp(200, 290, t) * D2R, gy = h(c[0], c[1]), r = lerp(420, 300, t); return { p: V(c[0] + Math.sin(a) * r, gy + lerp(150, 95, ease(t)), c[1] - Math.cos(a) * r), l: V(c[0], gy + 18, c[1]) }; } },
    { name: 'The bullet train', sub: 'From Bhawanipatna to Sundargarh, stopping at Central station', dur: 10, fn: (t) => { const p = city.trackers.bullet(), yaw = p.userData.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw); return { p: V(p.x - fx * 90 + fz * 60, p.y + 28, p.z - fz * 90 - fx * 60), l: V(p.x + fx * 40, p.y, p.z + fz * 40) }; } },
    { id:'metro', name:L?'ସହର୍ ମେଟ୍ରୋ':'City metro', sub:'', dur:16, fn:t=>{
      const q=ease(smooth(.28,1,t)),pos=city.galleryView;
      const k=clamp(1.28/city.camera.aspect,1,2.65);
      return {p:pos(99-320*q,lerp(450,167,q)*k,65+lerp(8,277,q)*k),l:pos(99,0,lerp(65,25,q))};
    }},
    {id:'atrium',name:L?'ତାଲ୍ ବଗିଚା':'Palm garden',sub:'',dur:19,fn:t=>{
      const q=ease(t),pos=city.galleryView;
      return {p:pos(lerp(102,77,q),lerp(47,-18,q),lerp(94,56,q)),l:pos(64,lerp(-15,-8,q),36)};
    }},
    { name: 'City metro', sub: 'A driverless elevated loop on the third ring road', dur: 11, fn: (t) => { const p = city.trackers.metro(), yaw = p.userData.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw); return { p: V(p.x - fx * 70 - fz * 40, p.y + 22, p.z - fz * 70 + fx * 40), l: V(p.x + fx * 30, p.y, p.z + fz * 30) }; } },
    { name: 'The blue-green corridor', sub: 'Ponds, a lake and a planted channel hold monsoon water on the lowest ground', dur: 13, fn: (t) => { const s = lerp(0.22, 0.6, t) * CP.len; CP.at(s, tmp); const x = tmp[0], z = tmp[1], fx = tmp[2], fz = tmp[3]; CP.at(s + 160, tmp); return { p: V(x - fz * 30, h(x, z) + 26, z + fx * 30), l: V(tmp[0], h(tmp[0], tmp[1]) + 4, tmp[1]) }; } },
    { name: 'Hirakhand Eye and the ferry ghat', sub: 'An observation wheel on the riverfront, and catamarans for Sambalpur and Sonepur', dur: 13, fn: (t) => { const w = city.wheelPos || [0, 0, 0], F = city.labels.find((q) => q.id === 'ferry'), g = F ? F.p : w, c = [(w[0] + g[0]) / 2, (w[2] + g[2]) / 2], gy = h(c[0], c[1]), a = lerp(140, 200, t) * D2R, r = lerp(470, 400, t); return { p: V(c[0] + Math.sin(a) * r, gy + lerp(95, 120, t), c[1] - Math.cos(a) * r), l: V(c[0], gy + 35, c[1]) }; } },
    { name: 'Cable-stayed bridges', sub: 'White pylons carry the boulevards over the corridor', dur: 10, fn: (t) => { const p = city.pylons && city.pylons[0] || [0, 0, 0], a = lerp(200, 260, t) * D2R; return { p: V(p[0] + Math.sin(a) * 280, h(p[0], p[2]) + 75, p[2] - Math.cos(a) * 280), l: V(p[0], h(p[0], p[2]) + 30, p[2]) }; } },
    { name: 'University and health quarter', sub: 'Courtyards in laterite red, a clock tower and a teaching hospital', dur: 10, fn: orbit(polar(880, 90), 380, 330, 170, 120, 30, 75, 20) },
    { id: 'airport', dur: 14 },
    { name: 'Departures', sub: 'Two parallel runways beyond the terminals, away from the city', dur: 10, fn: (t) => { const p = city.trackers.plane(); const c = AIRPORT.rw[0]; return { p: V(c[0] - AIRPORT.u[0] * 760 + AIRPORT.v[0] * 150, h(c[0], c[1]) + 150, c[1] - AIRPORT.u[1] * 760 + AIRPORT.v[1] * 150), l: p }; } },
    { name: 'Garden neighbourhoods', sub: 'Homes, schools and markets within a short walk of the tram', dur: 11, fn: (t) => { const r = lerp(640, 1150, t), a = 240 * D2R + 0.02; return { p: V(Math.sin(a) * r, h(0, -r) + 11, -Math.cos(a) * r), l: V(Math.sin(a) * (r + 120), h(0, -r) + 8, -Math.cos(a) * (r + 120)) }; } },
    { name: 'Cricket stadium', sub: 'Beside the east-west expressway, outside the outer ring', dur: 10, fn: orbit(STADIUM.c, 330, 280, 160, 110, 300, 350, 10) },
    { id: 'colonies', name: 'Colonies round the city', sub: 'Each with one building design and its own street pattern', dur: 13, fn: (t) => { const [cx, cz] = polar(2400, 315), gy = h(cx, cz), a = lerp(300, 330, t); const [px, pz] = polar(lerp(900, 1300, t), a); return { p: V(px, gy + lerp(1500, 1000, t), pz), l: V(cx, gy, cz) }; } },
    { id: 'watermetro', name: 'Hirakhand water metro', sub: 'Three lines of electric water buses on the lake, the river and the city canal', dur: 14, fn: (t) => { const W = city.waterMetro, tr = city.trackers.wm_lake; if (!W || !tr) return { p: V(-600, 380, 1500), l: V(-1000, 0, 800) }; const b = tr(), y = b.userData.yaw, a = y + lerp(2.4, 1.6, t); return { p: V(b.x + Math.sin(a) * 60, b.y + lerp(26, 16, t), b.z + Math.cos(a) * 60), l: V(b.x, b.y + 2, b.z) }; } },
    { id: 'assemblypier', name: 'Assembly Pier', sub: 'Where the three water metro lines meet below the Assembly', dur: 11, fn: (t) => { const A = city.waterMetro?.stations?.[0]; if (!A) return { p: V(-400, 120, 800), l: V(-330, 0, 520) }; const [x, z] = A.p, gy = h(x, z), a = (214 + lerp(-50, 10, t)) * D2R; return { p: V(x + Math.sin(a) * 150, gy + lerp(55, 30, t), z - Math.cos(a) * 150), l: V(x - Math.sin(214 * D2R) * 60, gy + 6, z + Math.cos(214 * D2R) * 60) }; } },
    { id: 'wildlife', name: 'Koshal Wildlife Haven', sub: 'A rescue and conservation park ten times the size of the zoo', dur: 14, fn: (t) => { const Wl = city.wildlife; if (!Wl) return { p: V(-900, 700, 2600), l: V(-900, 0, 1500) }; const [cx, cz] = Wl.c, gy = h(cx, cz), a = lerp(120, 200, t) * D2R, r = lerp(900, 560, ease(t)); return { p: V(cx + Math.sin(a) * r, gy + lerp(420, 170, ease(t)), cz - Math.cos(a) * r), l: V(cx + 40, gy + 10, cz) }; } },
    { id: 'wetland', name: 'The wetland', sub: 'Flamingos, crocodiles and islands, with mist over the water', dur: 11, fn: (t) => { const Wl = city.wildlife; if (!Wl) return { p: V(-900, 300, 2000), l: V(-900, 0, 1800) }; const [lx, wl, lz] = Wl.lake, a = lerp(200, 250, t) * D2R; return { p: V(lx + Math.sin(a) * 230, wl + lerp(40, 22, t), lz - Math.cos(a) * 230), l: V(lx, wl + 4, lz) }; } },
    { id: 'townships', name: 'Apartment townships', sub: 'Towers round a park, a school and shops, just outside the outer ring', dur: 12, fn: (t) => { const T0 = (city.townships || [])[0]; if (!T0) return { p: V(0, 900, 2000), l: V(0, 0, 0) }; const a = (T0.a + lerp(-70, 10, t)) * D2R, gy = h(T0.x, T0.z), r = lerp(520, 360, ease(t)); return { p: V(T0.x + Math.sin(a) * r, gy + lerp(260, 150, t), T0.z - Math.cos(a) * r), l: V(T0.x, gy + 25, T0.z) }; } },
    { name: 'Smart expressway', sub: 'Gantries, glowing lane studs, solar noise barriers and EV charging', dur: 10, fn: (t) => { const g = (city.gantries || []).filter((q) => q.hw === 'e' && q.s > 900)[0]; if (!g) return { p: V(2400, 80, 300), l: V(2800, 10, 0) }; const d = lerp(170, 40, ease(t)); return { p: V(g.x - g.T[0] * d + g.N[0] * 9, g.y + lerp(22, 12, t), g.z - g.T[1] * d + g.N[1] * 9), l: V(g.x + g.T[0] * 160, g.y + 6, g.z + g.T[1] * 160) }; } },
    { name: 'Solar and wind', sub: 'Clean power for the metro, the trams and the street lights', dur: 11, fn: (t) => { const L = city.labels.find((q) => q.id === 'energy'); const p = L ? L.p : [-2275, 0, 2527], gy = h(p[0], p[2]), a = lerp(185, 235, t) * D2R, r = lerp(430, 330, t); return { p: V(p[0] + Math.sin(a) * r, gy + lerp(110, 70, t), p[2] - Math.cos(a) * r), l: V(p[0], gy + 4, p[2]) }; } },
    { name: 'Hirakhand by night', sub: 'Lit windows, street lights and the Assembly\'s floodlit spire', dur: 13, fn: orbit([0, 0], 1500, 1200, 520, 380, 120, 160, 40), night: true }
  ];
  // Keep old numbered shot links working when the order of the tour changes.
  shots.forEach((shot,index)=>{shot.legacy=index});
  const overview=shots[0],terminal=shots.find(s=>s.id==='airport');
  overview.id='city';
  overview.dur=9;
  if(L){
    overview.name='ହୀରାଖଣ୍ଡ ସହର୍';
    overview.sub='ବରଗଡ଼, ବଲାଙ୍ଗିର୍ ଆର୍ ସୁବର୍ଣ୍ଣପୁର୍ ଯେନ୍‌ଠାନେ ମିଶୁଛେ, ସେଠାନେ କୋଶଲର୍ ପ୍ରସ୍ତାବିତ ରାଜଧାନୀ।';
  }
  // Shoot each site in city coordinates. Widen the establishing shot on portrait
  // screens, then move towards the main building without passing through it.
  const framing=()=>clamp(1.12/city.camera.aspect,1,2.2);
  terminal.name=L?'ହୀରାଖଣ୍ଡ ଆନ୍ତର୍ଜାତୀୟ ବିମାନବନ୍ଦର୍':'Hirakhand International Airport';
  terminal.sub=L?'ଚାର୍‌ଟା ଟର୍ମିନାଲ୍ ମଝିନେ ରେଲ୍ ଷ୍ଟେସନ୍।':'Four Saptapari terminals meet at a glass-roofed rail station.';
  terminal.fn=t=>{
    const a=lerp(31,-23,t)*D2R, k=lerp(framing(),Math.sqrt(framing()),t);
    const d=lerp(1120,476,ease(t))*k;
    const [x,z]=AIRPORT.at(-Math.cos(a)*d,Math.sin(a)*d);
    const [cx,cz]=AIRPORT.cta, y=h(cx,cz);
    return {p:V(x,y+lerp(975,263,ease(t))*k,z),l:V(cx,y+15,cz)};
  };
  const executive={id:'privatejets',name:L?'ପ୍ରାଇଭେଟ୍ ଜେଟ୍':'Private jets',
    sub:L?'ହୀରାଖଣ୍ଡ ବିମାନବନ୍ଦର୍':'Hirakhand International Airport',dur:14,fn:t=>{
      const x=lerp(-97,97,ease(t)),k=Math.sqrt(framing());
      const [a,b]=AIRPORT.at(503,x),[c,d]=AIRPORT.at(503-33*k,x-42*k);
      return {p:V(c,city.airportLvl+14*k,d),l:V(a,city.airportLvl+1.8,b)};
    }};
  const visits=city.labels.filter(l=>l.project).map((label,index)=>{
    const {id,k,project}=label, [x,,z]=label.p, y=h(x,z);
    const [,,tx,tz,ty]=project.stops[0];
    return {id,legacy:shots.length+index,name:project.name[L],sub:project.text[L],dur:13,fn:t=>{
      const f=ease(t),a=(project.angle+lerp(19,-23,t))*D2R;
      const scale=k*lerp(framing(),Math.sqrt(framing()),f);
      const d=lerp(288,132,f)*scale;
      const cx=x+tx*k*f,cz=z+tz*k*f;
      return {p:V(cx+Math.sin(a)*d,y+lerp(300,92,f)*scale,cz+Math.cos(a)*d),
        l:V(cx,y+lerp(3,ty,f)*k,cz)};
    }};
  });
  const lake={key:'lake',name:'Hirakhand Lake',sub:'Beyond the garden ring, the river opens into a white-sand bay',dur:12,
    fn:orbit([-1130,980],950,850,2350,1500,205,240,0)};
  const fields={key:'farms',name:'University farms',sub:'Irrigated fields and nursery houses east of campus',dur:10,
    fn:orbit([2140,220],500,350,410,230,115,152,5)};
  const eye={key:'boats',name:'Lake sailing and West Canal',sub:'Five ring roads curve around the sailing basin. Water taxis serve the western quays.',dur:15,
    fn:orbit(polar(855,214),510,215,745,120,202,237,3)};
  const beach={key:'beach',name:'Beachfront district',sub:'Public gym, market and homes linked by the beach highway',dur:12,fn:orbit([-1980,680],540,235,365,106,168,134,7)};
  if(city.circuitShot)visits.unshift(city.circuitShot(L));
  const landmarks=[];
  if(city.cuboid){
    const {x,z,y}=city.cuboid;
    landmarks.push({id:'cuboid',name:L?'ହ୍ରଦ କୂଲର୍ ଟାୱାର୍':'Lakefront Cuboid',sub:L?'କାଚ ଆର୍ କଂସାର୍ ହୀରା ନକ୍ସା':'Bronze diamonds frame a glass tower on the promenade.',dur:13,
      fn:t=>{
        const a=lerp(.59,-.41,t),r=lerp(254,199,t)*Math.sqrt(framing());
        return {p:V(x+Math.sin(a)*r,y+lerp(183,58,ease(t)),z+Math.cos(a)*r),l:V(x,y+88,z)};
      }});
  }
  landmarks.push({id:'rainforest',name:L?'ହ୍ରଦ କୂଲର୍ ଘନା ଜଙ୍ଗଲ୍':'Lake rainforest',
    sub:L?'ଉଁଚା କୋଠା ପଛେ ଘନା ଜଙ୍ଗଲ୍':'Beyond the towers, the forest rises in layers from the lakeside to the hills.',dur:16,
    fn:t=>{const a=ease(t),x=lerp(-4020,-3120,a),z=lerp(2960,2280,a);
      return {p:V(x,h(x,z)+lerp(233,81,a),z),l:V(x+395,lerp(40,50,a),z-312)};
    }});
  const front={key:'waterfront',name:'Lakefront skyline',sub:'The observation wheel and glass towers on the far shore',dur:14,
    fn:t=>({p:V(lerp(-1690,-2150,t),lerp(407,26,ease(t)),lerp(765,1010,t)),l:V(-2250,lerp(65,92,t),1660)})};
  const woods={key:'woodland',name:L?'ହ୍ରଦ କୂଲ୍ ଜଙ୍ଗଲ୍':'Lakeside woodland',
    sub:L?'ବାଲି କୂଲ୍ ପଛେ ଶାଲ୍ ଆର୍ ଘନା ଗଛ':'Sal and broadleaf groves behind the white-sand shore',dur:12,
    fn:t=>({p:V(lerp(-2620,-2170,t),lerp(165,35,t),1270),l:V(-2350,18,800)})};
  const marina={key:'marina',name:'Skyline marina',sub:'Sixteen berths on the promenade opposite the stilt houses',dur:14,
    fn:orbit([-2290,1430],180,94,105,32,-36,29,5)};
  // A repeatable stop keeps the main tour short while allowing a direct link
  // to each layout, village and animal encounter.
  function series(id,name,next,sites,describe,shoot,dur=16){
    const params=new URLSearchParams(location.hash.split('?')[1]);
    const initial=params.get('stop')===id?Number(params.get('site'))-1:0;
    const shot={id,name,next,dur,keys:sites.map(s=>s.key),count:sites.length,
      setSite(i){
        this.site=Number.isInteger(i)&&i>=0&&i<sites.length?i:0;
        const no=this.site+1;
        if(id==='flights'){this.heading=sites[this.site].name;this.dur=this.site===6?96:dur;}
        if(id==='architecture')this.heading=sites[this.site].name;
        this.sub=no+' / '+this.count+'  ·  '+describe(sites[this.site],this.site);
      },
      fn(t){return shoot(sites[this.site],t)}
    };
    shot.setSite(initial);
    return shot;
  }
  const neighbours=[];
  if(city.flying)neighbours.push(series('flights',L?'ଉଡ଼ାଜାହାଜ୍':'Aircraft',L?'ଆଗର୍ ଉଡ଼ାଜାହାଜ୍':'Next aircraft',city.flying,
    s=>s.name,(s,t)=>{
      const {plane,length}=s,dir=plane.getWorldDirection(V(0,0,0));dir.y=0;dir.normalize();
      const side=V(dir.z,0,-dir.x),k=length*framing(),a=s.key==="air7"?lerp(2.57,.77,smooth(0,.56,t)):lerp(.55,1.38,ease(t));
      const l=plane.position.clone();l.y+=length*.125;
      const p=l.clone().addScaledVector(dir,-2.15*k*Math.cos(a)).addScaledVector(side,2.15*k*Math.sin(a));
      p.y+=k*.74;
      return {p,l};
    },18));

  if(city.courts?.length)neighbours.push(series('riverside',L?'ବଗିଚା ପଡ଼ା':'Garden societies',L?'ଆଗର୍ ପଡ଼ା':'Next society',city.courts,
    s=>L?(s.bank?'ନଏଦ୍ କୂଲର୍ ପଡ଼ା':'ବଗିଚା ଚାରିକୁତି ଘର୍'):(s.bank?'Waterfront gardens':'Ring road gardens'),
    ({x,z,r,face},t)=>{
      const k=Math.sqrt(framing()),a=face+lerp(-.56,.7,t),d=lerp(2.45,1.12,ease(t))*r*k;
      return {p:V(x+Math.sin(a)*d,h(x,z)+lerp(2.8,.74,ease(t))*r*k,z+Math.cos(a)*d),l:V(x,h(x,z)+6,z)};
    },15));
  if(city.cinema){
    const pos=(...a)=>V(...city.cinema(...a));
    const cinemas=[
      [L?'ଉପରୁ କ୍ୟାମେରା ଆର୍ ଦୁଇଟା ରିଲ୍':'Two theatres form the reels of a vintage camera.',t=>{
        const k=framing(),f=ease(smooth(.24,1,t));
        return {p:pos(-55*f,lerp(256,150,f)*k,lerp(6,185,f)*k),l:pos(0,11,-1)};
      }],
      [L?'ବଗିଚା ଦେଇ ଫିଲ୍ମ ପଟି':'The filmstrip curls from the brass reel into the gardens.',t=>{
        const f=ease(t),k=Math.sqrt(framing());
        return {p:pos(lerp(167,111,f)*k,lerp(122,57,f)*k,lerp(-80,152,f)*k),l:pos(36,15,lerp(-45,28,f))};
      }],
      [L?'ବଗିଚା ଆର୍ ମୁଖ୍ୟ ଦୁଆର୍':'Twin fountains and a red carpet lead to the Art Deco entrance.',t=>{
        const f=ease(t),k=Math.sqrt(framing());
        return {p:pos(lerp(-55,0,f),lerp(51,12,f)*k,lerp(146,87,f)*k),l:pos(-6,12,33)};
      }]
    ];
    landmarks.push(series('cinema',L?'କୋଶଲ୍ ସିନେମା':'Koshal Cinema',L?'ଆଗର୍ ଦୃଶ୍ୟ':'Next view',cinemas,q=>q[0],(q,t)=>q[1](t),18));
  }
  if(city.architecture?.length){
    const views=city.architecture.slice();
    const spire=city.labels.find(l=>l.id==='hiraspire');
    if(spire)views.push({key:'spire',name:'Hira Spire',source:'Koshal',detail:'Three blades and four halos',local:'ତିନ୍‌ଟା ପାଖୁଡ଼ା ଆର୍ ଚାଏର୍‌ଟା ଘେର୍',x:spire.p[0],z:spire.p[2],y:h(...city.spire),H:470});
    if(city.cuboid)views.push({...city.cuboid,key:'cuboid',name:'Lakefront Cuboid',source:'Sambalpuri ikat',detail:'Woven bronze diamonds',local:'ବାନ୍ଧ କଲାର୍ ହୀରା ନକ୍ସା'});
    // Find the clearest radial line to each tower, accounting for the other
    // two arcs and the taller spire. Inner plots are viewed from above.
    for(const m of views){
      let best=-Infinity;
      for(let j=0;j<60;j++){
        const a=TAU*j/60,dx=Math.sin(a),dz=Math.cos(a);
        let space=150;
        for(const q of views){
          if(q===m)continue;
          const u=q.x-m.x,v=q.z-m.z,along=dx*u+dz*v;
          if(along<0||along>m.H*1.6+90||q.y+q.H<m.y+m.H*.38)continue;
          space=Math.min(space,Math.abs(dx*v-dz*u)-(q.key==='spire'?36:23)-along*.075);
        }
        const score=space-12*Math.cos(a);
        if(score>best){best=score;m.a=a}
      }
    }
    landmarks.push(series('architecture',L?'କୋଠାର୍ ନକ୍ସା':'Lakefront architecture',L?'ଆଗର୍ କୋଠା':'Next building',views,
      m=>L?m.local+' · '+m.source:m.detail+(m.key==='spire'?' on a twisting spire.':' inspired by '+m.source+'.'),
      (m,t)=>{
        const a=m.a+lerp(-.075,.075,t),k=Math.sqrt(framing()),r=(m.H*.98+30)*k;
        return {p:V(m.x+Math.sin(a)*r,m.y+m.H*lerp(1.26,.74,ease(t))*k,m.z+Math.cos(a)*r),l:V(m.x,m.y+m.H*.59,m.z)};
      },13));
  }
  if(city.townships.length)neighbours.push(series('townships',L?'ଆପାର୍ଟମେଣ୍ଟ୍ ପଡ଼ା':'Apartment townships',L?'ଆଗର୍ ପଡ଼ା':'Next township',city.townships,
    (s,i)=>s.names[L]+'  ·  '+(L?'ଘର୍, ଇସ୍କୁଲ୍ ଆର୍ ବଗିଚା':[
      'Four leafy courtyards meet at the central towers.','A circular avenue wraps around a shared park.',
      'Two rows of homes frame a pair of gardens.','Three parallel streets lead to the school.',
      'Towers spiral out from the central green.','The terraces step down towards the city.'
    ][i]),
    (s,t)=>{
      const k=Math.sqrt(framing()),a=(s.a+157+61*t)*D2R,f=ease(t),r=lerp(335,201,f)*k;
      const y=h(s.x,s.z);
      return {p:V(s.x+Math.sin(a)*r,y+lerp(222,75,f)*k,s.z-Math.cos(a)*r),l:V(s.x,y+24,s.z)};
    }));
  if(city.villages.length)neighbours.push(series('villages',L?'ଚାଷୀ ଗାଁ':'Farming villages',L?'ଆଗର୍ ଗାଁ':'Next village',city.villages,
    ([x,z,angle,shape])=>L?'ଧାନ୍ ଖେତ୍, ବଗିଚା ଆର୍ ଗାଁ ହାଟ୍':[
      'Irrigation channels run between rice fields and the village school.',
      'Orchards shade the lane from the market to the farm sheds.',
      'Grain silos overlook the harvest fields.'
    ][shape],
    ([x,z,a],t)=>{
      const f=ease(t),k=Math.sqrt(framing()),yaw=a+lerp(.6,-.38,t),r=lerp(187,78,f)*k;
      const px=x+Math.sin(yaw)*r,pz=z+Math.cos(yaw)*r;
      return {p:V(px,h(px,pz)+lerp(136,25,f)*k,pz),l:V(x,h(x,z)+2,z)};
    }));
  if(city.safari?.length)neighbours.push(series('safari',L?'ବନ୍ୟପ୍ରାଣୀ ସଫାରି':'Wildlife safari',L?'ଆଗର୍ ଜୀବ':'Next animal',city.safari,
    s=>s.title+'  ·  '+(L?'କୋଶଲ ବନ୍ୟପ୍ରାଣୀ ଆଶ୍ରୟ':'Koshal Wildlife Haven'),
    (s,t)=>{
      const a=s.list[0],v=Math.max(s.height,1.65),y=s.kind==='croc'?Math.max(h(a.x,a.z),city.wildlife.lake[1]-.2):h(a.x,a.z);
      const angle=lerp(1.82,.96,t),r=Math.max(5.1,v*lerp(3.6,2.4,ease(t)))*Math.sqrt(framing());
      const x=a.x+Math.sin(angle)*r,z=a.z+Math.cos(angle)*r;
      return {p:V(x,Math.max(y+v*lerp(1.65,.94,t),h(x,z)+1.4),z),l:V(a.x,y+s.height*.51,a.z)};
    },18));
  const gardens={id:'gardens',name:L?'ସହରର୍ ବଗିଚା':'City gardens',
    sub:L?'ବିଧାନସଭା ପାଖର୍ ଫୁଲ ବଗିଚା':'Magnolias and palms frame the rose and azalea beds along the Assembly garden walk.',dur:15,
    fn:t=>{
      const a=69+10*t,[x,z]=polar(455,a),[tx,tz]=polar(453,a+2.45);
      return {p:V(x,h(x,z)+lerp(8,2.9,ease(t)),z),l:V(tx,h(tx,tz)+1.65,tz)};
    }};
  const metroIndex=shots.findIndex(s=>s.id==='metro');
  shots.splice(metroIndex+1,0,...city.crossLines.map(line=>({
    id:line.east?'eastwest':'northsouth',
    name:line.east?(L?'ପୂର୍ବ ପଶ୍ଚିମ ମେଟ୍ରୋ':'East–west metro'):(L?'ଉତ୍ତର ଦକ୍ଷିଣ ମେଟ୍ରୋ':'North–south metro'),
    sub:L?'ବିଧାନସଭା ତଲେ ସୁଡ଼ଙ୍ଗ୍':(line.east?'Blue line':'Red line')+' · Farms, residential colonies and the Assembly tunnel',
    dur:55,fn:t=>{
      const d=line.follow(t),f=1-smooth(480,820,Math.abs(d)),k=Math.sqrt(framing());
      const [x,z]=line.world(d),[u,v]=line.world(d-8),[m,n]=line.world(d+8);
      const dx=(m-u)/16,dz=(n-v)/16,back=lerp(155,190,f)*k,offset=lerp(66,258,f)*k;
      const a=x-back*dx+offset*dz,b=z-back*dz-offset*dx;
      return {p:V(a,h(x,z)+lerp(126,430,f)*k,b),l:V(x,h(x,z)+lerp(14,42,f),z)};
    }
  })));
  const pavilion=city.pavilionShot?[city.pavilionShot(L)]:[];
  return [overview,front,...landmarks,marina,woods,lake,eye,beach,terminal,executive,...visits,fields,...neighbours,gardens,...pavilion,...shots.filter(s=>s!==overview&&s!==terminal&&s.id!=='townships')];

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
  const qBtn = el('button', { type: 'button', class: 'hkBtn' }, tr('quality', L) + ': ' + tr(Q.level || (Q.low ? 'low' : 'high'), L));
  const fullBtn = el('button', { type: 'button', class: 'hkBtn' }, tr('full', L));
  const looks = el('div', { class: 'hkLooks' }, ...[['day', 12.5], ['dusk', 17.25], ['night', 21.5]].map(([k, hr]) => el('button', { type: 'button', class: 'hkChip', onclick: () => { cycling = false; cycleBtn.setAttribute('aria-pressed', 'false'); city && city.setHour(hr); } }, tr(k, L))));
  const stage = el('div', { class: 'hkStage' }, canvas, labelsBox, caption, fade, boot,
    el('div', { class: 'hkTop' }, el('div', { class: 'hkTitle' }, el('small', null, L ? 'ପ୍ରସ୍ତାବିତ ରାଜଧାନୀ' : 'Proposed capital · concept in 3D'), el('strong', null, L ? 'ହୀରାଖଣ୍ଡ ସହର୍' : 'Hirakhand City')), el('a', { class: 'hkRace', href: '#/race' }, '🏁 ', tr('race', L))),
    el('div', { class: 'hkBar' }, modeBtn, el('label', { class: 'hkTime' }, el('span', null, '☀'), slider, hourOut), looks, cycleBtn, labelBtn, qBtn, fullBtn),
    el('p', { class: 'hkHint' }, tr('drag', L)));
  const info = el('div', { class: 'hkInfo' });
  root.append(stage, info);

  let city = null, controls = null, raf = 0, alive = true, mode = 'tour', cycling = true, showLabels = true, shots = null, shotI = 0, shotT = 0, fly = null, visible = true, last = performance.now();
  let dock=null,paused=false,cutIn=false,still='';
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((e) => { visible = e[0].isIntersecting; }) : null; io && io.observe(stage);
  function setMode(m){
    mode=m;
    const touring=mode==='tour';
    modeBtn.textContent=touring?tr('tour',L):tr('explore',L);
    modeBtn.setAttribute('aria-pressed',String(touring));
    stage.classList.toggle('hkExploring',!touring);
    if(controls)controls.enabled=!touring;
    if(touring)fly=null;
    else caption.classList.remove('hkShow');
    paused=false;
    dock?.mode(touring,paused);
  }
  function showShot(){
    const shot=shots[shotI];
    still="";
    caption.replaceChildren(el('strong',null,shot.heading||shot.name),el('span',null,shot.sub));
    if(shot.id==='flights'){
      const dot=el('i',null);
      dot.style.cssText='display:inline-block;width:.53em;height:.53em;border:2px solid white;border-radius:50%;margin-right:.35em;background:'+fleet[shot.site].color;
      caption.firstChild.prepend(dot);caption.lastChild.textContent=(shot.site+1)+' / '+shot.count+(shot.site===6?(L?' · ସ୍କାଇଲାଇନ୍ ↔ ବିମାନବନ୍ଦର୍':' · Lakefront skyline ↔ Airport'):'');
    }
    caption.classList.add('hkShow');
    if(cycling){
      if(shot.night)city.setHour(20.6);
      else if(shot.id==='city'||(shot.id&&city.night>.1))city.setHour(15.5);
    }
    showInfo({id:shot.id||shot.key||''});
    dock?.shot(shotI);
  }
  function jump(index,manual=true){
    const hold=paused;
    setMode('tour');
    paused=hold;
    shotI=(index+shots.length)%shots.length;
    shotT=0;
    cutIn=!manual;
    showShot();
    dock?.mode(true,paused);
  }
  function playback(){
    if(mode==='explore'){
      setMode('tour');cutIn=false;showShot();
    }else{
      paused=!paused;
      dock?.mode(true,paused);
    }
  }
  modeBtn.onclick=()=>{
    if(!city)return;
    if(mode==='tour'){setMode('explore');controls.target.copy(city.focus)}
    else playback();
  };
  cycleBtn.onclick = () => { cycling = !cycling; cycleBtn.setAttribute('aria-pressed', String(cycling)); };
  labelBtn.onclick = () => { showLabels = !showLabels; labelBtn.setAttribute('aria-pressed', String(showLabels)); labelsBox.hidden = !showLabels; };
  slider.oninput = () => { cycling = false; cycleBtn.setAttribute('aria-pressed', 'false'); city && city.setHour(+slider.value); };
  fullBtn.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (stage.requestFullscreen) stage.requestFullscreen(); else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen(); };
  qBtn.title = L ? 'ଗ୍ରାଫିକ୍ସ ବଦଲାଉନ୍' : 'Low, Medium, High or Ultra: lower levels run better on phones';
  qBtn.onclick = () => { const i = QUALITY_LEVELS.indexOf(Q.level || 'high'); try { localStorage.setItem('koshal-hk-quality', QUALITY_LEVELS[(i + 1) % QUALITY_LEVELS.length]); } catch (e) {} rebuild(); };
  function rebuild() {
    const saved={shotI,shotT,site:shots[shotI].site,cycling,paused,showLabels,hour:city?.hour};
    api.destroy();
    const n=mountCity(root,{...opts,saved});
    Object.assign(api,n);
  }

  const flyTo = (lab, instant = false) => {
    const idx=shots.findIndex(s=>(s.id||s.key)===lab.id);
    if(idx>=0){shotI=idx;shotT=0;dock?.shot(idx)}
    setMode('explore'); const p = new THREE.Vector3(...lab.p), c = new THREE.Vector3(...(lab.cam || [lab.p[0] + 200, lab.p[1] + 100, lab.p[2] + 200]));
    c.y = Math.max(c.y, city.ground.h(c.x, c.z) + 20);
    const look = p.clone(); look.y = Math.max(city.ground.h(p.x, p.z) + 10, p.y - 60);
    fly = { t: instant ? 2.6 : 0, dur: 2.6, p0: city.camera.position.clone(), p1: c, l0: controls.target.clone(), l1: look };
    showInfo(lab); stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  function showInfo(lab) { info.querySelectorAll('.hkCard').forEach((c) => c.classList.toggle('hkSel', c.dataset.id === lab.id)); }

  function start() {
    try { city = createCity(canvas, { hour: 16.5, quality: Q, projects: opts.projects, cycle: () => cycling ? (city ? cycleRate(city) : 0) : 0 }); }
    catch (e) { console.error(e); boot.textContent = tr('noGL', L); opts.projects?.fallback(); return; }
    shots=tourShots(city,L);
    const params=new URLSearchParams(location.hash.split('?')[1]);
    const startIndex=params.has('stop')
      ? shots.findIndex(s=>(s.id||s.key)===params.get('stop'))
      : shots.findIndex(s=>s.legacy===Number(params.get('shot')));
    shotI=opts.saved?.shotI??Math.max(0,startIndex);
    if(opts.saved){
      shots[shotI].setSite?.(opts.saved.site);
      ({shotT,cycling,showLabels,paused}=opts.saved);
      cycleBtn.setAttribute('aria-pressed',String(cycling));
      labelBtn.setAttribute('aria-pressed',String(showLabels));labelsBox.hidden=!showLabels;
      if(opts.saved.hour!=null)city.setHour(opts.saved.hour);
    }
    controls = new OrbitControls(city.camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = 1.48; controls.minDistance = 20; controls.maxDistance = 7500; controls.screenSpacePanning = false; controls.enabled = false;
    controls.addEventListener('start', () => { if (mode === 'tour') { setMode('explore'); } fly = null; });
    canvas.addEventListener('pointerdown', () => { if (mode === 'tour') { setMode('explore'); controls.target.copy(city.focus); } });
    city.marinaReady?.then(()=>{still='';});
    const ro = new ResizeObserver(() => { const w = stage.clientWidth, hh = stage.clientHeight; if (w && hh) { still=''; city.resize(w, hh); } }); ro.observe(stage); city.resize(stage.clientWidth || 800, stage.clientHeight || 450);
    city._ro = ro;
    // labels
    city.labels.forEach((lab) => { const d = el('button', { type: 'button', class: 'hkLabel' + (lab.minor ? ' hkMinor' : ''), onclick: () => flyTo(lab) }, lab.name); lab.el = d; labelsBox.appendChild(d); });
    // info cards
    info.innerHTML = '';
    info.appendChild(el('div', { class: 'hkInfoHead' }, el('h2', null, tr('places', L)), el('p', { class: 'hkStats' }, `${city.buildings.length.toLocaleString()} buildings · ${city.treeCount.toLocaleString()} trees · ${city.lampCount.toLocaleString()} street lights · ${(city.trafficCount || 0).toLocaleString()} vehicles`)));
    const grid = el('div', { class: 'hkCards' });
    city.labels.filter((l) => !/^pav\d+$/.test(l.id) || l.id === 'pav1').forEach((lab) => grid.appendChild(el('article', { class: 'hkCard', 'data-id': lab.id }, el('h3', null, lab.name, lab.or ? el('small', { lang: 'spv' }, lab.or) : null), el('p', null, lab.text), el('button', { type: 'button', class: 'hkBtn hkSmall', onclick: () => flyTo(lab) }, tr('fly', L)))));
    info.appendChild(grid);
    info.appendChild(el('p', { class: 'hkNote' }, 'An interpretive 3D concept built from the master plan on the ', el('a', { href: '#/capital' }, 'Capital page'), ': a civic centre around a public garden, an inner and an outer ring road, twelve boulevards, Central station, the northeast airport, the university and health quarter and the blue-green corridor. Added to it, borrowing the best of cities around the world: a Saptapari-shaped airport with terminals around a loop road, a station with a folded diamond roof, a driverless metro, cable-stayed bridges, a lake cable car, an observation wheel, a ferry ghat for Sambalpur and Sonepur by a proposed canal to the Mahanadi, a smart expressway and solar and wind farms. The ground is the real terrain of the site at 21.055° N, 83.459° E (SRTM elevation from Terrain Tiles on AWS, about 160 m above sea level). Buildings, landmarks and traffic are illustrations, not designs.'));
    for (const id of [...city.labels.filter(l=>l.project).map(l=>l.id),'airport','circuit','pavilion']){
      const tile=grid.querySelector('[data-id="'+id+'"]');
      if(tile&&opts.projects)tile.append(el('button',{type:'button',class:'hkBtn hkSmall hpInspect',onclick:()=>opts.projects.open(id)},L?'୩ଡି ମଡେଲ୍':'View 3D model'));
    }
    boot.remove(); stage.classList.add('hkReady');
    dock=opts.projects?.tourDock({stage,shots,L,jump,playback,open:opts.projects.open});
    showShot();dock?.mode(true,paused);
    opts.projects?.ready(flyTo,city,id=>{
      const idx=shots.findIndex(s=>s.id===id);
      if(idx<0)return;
      paused=false;jump(idx);
      stage.scrollIntoView({block:'center',behavior:'instant'});
    });
    if(!opts.saved&&params.has('stop')&&startIndex>=0&&!root.hidden){
      stage.scrollIntoView({behavior:'instant',block:'center'});
    }
    last = performance.now(); raf=requestAnimationFrame(loop);
  }
  function cycleRate(c) { const e = c.sunInfo ? c.sunInfo.e : 30; return e < -6 ? 0.3 : e < 14 ? 0.055 : 0.1; }
  const tmpV = new THREE.Vector3();
  function loop() {
    if (!alive) return; raf = requestAnimationFrame(loop);
    const now=performance.now(), elapsed=Math.min(.75,(now-last)/1000);last=now;
    if(!visible||document.hidden||root.hidden||dock?.covered)return;
    // Hold a paused frame until the time, size or stop changes.
    const key=paused?[shotI,shotT,city.hour,city.neighbourhoodVersion,city.aircraftVersion,canvas.width,canvas.height].join('/'):'';
    if(paused&&key===still)return;
    still=key;
    const dt=paused?0:Math.min(.05,elapsed);
    city.update(dt);
    const cam=city.camera;
    if(mode==='tour'){
      if(!paused)shotT+=shots[shotI].id==='flights'&&shots[shotI].site===6?dt:elapsed;
      if(shotT>=shots[shotI].dur)jump(shotI+1,false);
      const s=shots[shotI], t=clamp(shotT/s.dur,0,1), r=s.fn(t);
      cam.position.copy(r.p);cam.lookAt(r.l);city.focus.copy(r.l);
      const fo=.48;
      fade.style.opacity=String(paused?0:Math.max(0,cutIn?1-shotT/fo:0,1-(s.dur-shotT)/fo));
      caption.classList.toggle('hkShow',paused||shotT<s.dur-.35);
      dock?.frame(t,city.night>.35);
    } else {
      fade.style.opacity = '0';
      if (fly) { fly.t += dt; const k = clamp(fly.t / fly.dur, 0, 1), e = k * k * (3 - 2 * k); cam.position.lerpVectors(fly.p0, fly.p1, e); cam.position.y += Math.sin(Math.PI * e) * fly.p0.distanceTo(fly.p1) * 0.18; controls.target.lerpVectors(fly.l0, fly.l1, e); if (k >= 1) fly = null; }
      controls.update(); const gy = city.ground.h(cam.position.x, cam.position.z) + 6; if (cam.position.y < gy) cam.position.y = gy;
      city.focus.copy(controls.target);dock?.frame(0,city.night>.35);
    }
    if (!slider.matches(':active')) slider.value = String(city.hour.toFixed(2)); hourOut.textContent = fmtHour(city.hour);
    city.approach?.forEach(update=>update());
    city.render();
    if (showLabels) { const w = stage.clientWidth, hh = stage.clientHeight, far = cam.position.length() > 1600 || cam.position.y > 600; city.labels.forEach((lab) => { tmpV.set(...lab.p); const d = tmpV.distanceTo(cam.position); tmpV.project(cam); const vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.05 && Math.abs(tmpV.y) < 1.05 && d < (lab.minor ? 1400 : 6000) && !(lab.minor && far) && mode !== 'tour'; lab.el.style.display = vis ? '' : 'none'; if (vis) lab.el.style.transform = `translate(${((tmpV.x + 1) / 2 * w).toFixed(0)}px, ${((1 - tmpV.y) / 2 * hh).toFixed(0)}px) translate(-50%, -100%)`; }); }
  }
  setTimeout(() => { if (!alive) return; if (!window.KoshalHirakhandDEM) { boot.textContent = tr('noGL', L); return; } start(); }, 60);
  const api = {
    destroy() { dock?.dispose(); alive = false; cancelAnimationFrame(raf); io && io.disconnect(); if (city) { city._ro && city._ro.disconnect(); controls && controls.dispose(); city.destroy(); } root.innerHTML = ''; },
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
// a circuit is a walk on the city's own road grid: [ring radius, bearing] nodes joined by ring arcs or radial boulevards
function gridWalk(nodes) {
  const o = [];
  for (let i = 0; i < nodes.length - 1; i++) { const [ra, da] = nodes[i], [rb, db] = nodes[i + 1];
    const seg = ra === rb ? ringPts(ra, 3, da, db) : resample([polar(lakeRadius(ra,da), da), polar(lakeRadius(rb,db), db)], 3, false);
    seg.forEach((p, j) => { if (i && !j) return; o.push(p); }); }
  return o;
}
const TRACKS = [
  { id: 'twister', name: 'Assembly Twister', sub: 'The inner ring with three square detours out to the first local ring: twelve right-angle corners, in sandstone and gold in the morning sun.', hour: 10.5,
    nodes: [[R.inner, 0], [R.inner, 30], [R.l1, 30], [R.l1, 60], [R.inner, 60], [R.inner, 150], [R.l1, 150], [R.l1, 180], [R.inner, 180], [R.inner, 270], [R.l1, 270], [R.l1, 300], [R.inner, 300], [R.inner, 360]] },
  { id: 'zigzag', name: 'Ikat Zigzag', sub: 'Eight switchbacks between the inner ring and the second ring, like the steps of an ikat border, dressed in ikat colours at sunset. Made for drifting.', hour: 18.0,
    nodes: [[R.l2, 30], [R.l2, 60], [R.inner, 60], [R.inner, 90], [R.l2, 90], [R.l2, 120], [R.inner, 120], [R.inner, 150], [R.l2, 150], [R.l2, 180], [R.inner, 180], [R.inner, 210], [R.l2, 210], [R.l2, 240], [R.inner, 240], [R.inner, 270], [R.l2, 270], [R.l2, 390]] },
  { id: 'corridor', name: 'Corridor Chicanes', sub: 'Over the corridor bridges at night, with a quick in-and-out on the outer ring and a long run home on the inner ring, lit in neon.', hour: 21.0,
    nodes: [[R.inner, 195], [R.inner, 150], [R.outer, 150], [R.outer, 180], [R.l2, 180], [R.l2, 210], [R.outer, 210], [R.outer, 240], [R.inner, 240], [R.inner, 195]] },
  { id: 'grandprix', name: 'Saptapari Grand Prix', sub: 'The long one: in and out across all the rings, eight boulevards, fast sweepers and tight corners, with tyre walls and packed grandstands.', hour: 15.2,
    nodes: [[R.inner, 345], [R.inner, 360], [R.l2, 360], [R.l2, 420], [R.inner, 420], [R.inner, 450], [R.outer, 450], [R.outer, 510], [R.l2, 510], [R.l2, 570], [R.outer, 570], [R.outer, 630], [R.inner, 630], [R.inner, 660], [R.l2, 660], [R.l2, 690], [R.inner, 690], [R.inner, 705]] }
];
TRACKS.forEach((t) => { t.raw = () => gridWalk(t.nodes); });
// each circuit has its own dress, so they never look alike: surface, kerbs, barriers, arches and trackside dressing
const TRACK_THEMES = {
  twister: { asphalt: '#6f6c66', speck: ['#7a7770', '#66635d', '#85817a'], kerb: ['#b8872a', '#7a1f24'], line: '#f6efe0', barrier: ['#e9dcc0', '#b8872a'], arch: 'gate', archCol: 0xd9b98a, trim: 0xb58027, props: 'pillars', rough: 0.9 },
  zigzag: { asphalt: '#2f3035', speck: ['#37383d', '#28292d', '#3e3f44'], kerb: ['#c2185b', '#f4c430', '#00897b', '#f4efe2'], line: '#f4c430', barrier: ['#7b1f4d', '#f4c430', '#00897b', '#f4efe2'], arch: 'diamond', archCol: 0x00897b, trim: 0xf4c430, props: 'bunting', rough: 0.8 },
  corridor: { asphalt: '#1d2026', speck: ['#23262d', '#191b20', '#2b2f37'], kerb: ['#22d3ee', '#e8f9ff'], line: '#22d3ee', barrier: ['#0d1b2a', '#22d3ee', '#ff3ea5'], arch: 'neon', archCol: 0x22d3ee, trim: 0xff3ea5, props: 'neon', rough: 0.35, glow: true },
  grandprix: { asphalt: '#3d4044', speck: ['#35383c', '#45484c', '#2f3236'], kerb: ['#d52b2b', '#f4f4f4'], line: '#f4f4f4', barrier: ['#f4f4f4', '#d52b2b'], arch: 'chequer', archCol: 0xffffff, trim: 0x111111, props: 'tyres', rough: 0.85 }
};
function raceSurface(th) {
  const W = 24, PX = 512 / W, H = 1024, LEN = 36, mpx = H / LEN, r = rng(77);
  const tex = canvasTex(512, H, (g) => { g.fillStyle = th.asphalt; g.fillRect(0, 0, 512, H); speckle(g, 512, H, 24000, th.speck, 2, r);
    const kw = 1.2 * PX, n = th.kerb.length; for (let y = 0, k = 0; y < H; y += 2 * mpx, k++) for (const x0 of [0, 512 - kw]) { g.fillStyle = th.kerb[k % n]; g.fillRect(x0, y, kw, 2 * mpx); }
    if (th.kerb.length > 2) { g.fillStyle = th.kerb[0]; for (let y = 0; y < H; y += 4 * mpx) for (const x0 of [kw, 512 - kw - 10]) { g.beginPath(); g.moveTo(x0 + 5, y); g.lineTo(x0 + 10, y + 2 * mpx); g.lineTo(x0 + 5, y + 4 * mpx); g.lineTo(x0, y + 2 * mpx); g.fill(); } }
    g.fillStyle = th.line; g.fillRect(kw + 0.3 * PX, 0, 0.3 * PX, H); g.fillRect(512 - kw - 0.6 * PX, 0, 0.3 * PX, H);
    if (th.glow) for (let y = 0; y < H; y += 6 * mpx) g.fillRect(256 - 0.1 * PX, y, 0.2 * PX, 3 * mpx);
    g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(PX * 7, 0, PX * 2.6, H); g.fillRect(PX * 14.4, 0, PX * 2.6, H); });
  return { tex, LEN };
}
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
  { const mt = /[?&]track=(\d)/.exec(location.hash); if (mt) sel.track = +mt[1]; if (!(sel.track >= 0 && sel.track < TRACKS.length)) sel.track = 0; }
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
    const TH = TRACK_THEMES[tk.def.id] || TRACK_THEMES.grandprix, { tex, LEN } = raceSurface(TH);
    const asphalt = new THREE.MeshStandardMaterial({ map: tex, roughness: TH.rough, metalness: TH.glow ? 0.25 : 0, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    const road = new THREE.Mesh(ribbon(tk.pts, true, -TRACK_HALF, TRACK_HALF, h, 0.24, LEN, { across: 4 }), asphalt); road.receiveShadow = Q.shadows; scene.add(road);
    // barriers: concrete with red and white panels and ikat banners
    const btex = canvasTex(512, 64, (g) => { const C = TH.barrier;
      if (TH.props === 'pillars') { g.fillStyle = C[0]; g.fillRect(0, 0, 512, 64); g.fillStyle = C[1]; g.fillRect(0, 0, 512, 7); g.fillRect(0, 50, 512, 6); for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(i * 64 + 32, 14); g.lineTo(i * 64 + 48, 29); g.lineTo(i * 64 + 32, 44); g.lineTo(i * 64 + 16, 29); g.fill(); } }
      else if (TH.props === 'bunting') { for (let i = 0; i < 16; i++) { g.fillStyle = C[i % C.length]; g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 32, 0); g.lineTo(i * 32 + 16, 32); g.fill(); g.fillStyle = C[(i + 2) % C.length]; g.beginPath(); g.moveTo(i * 32, 64); g.lineTo(i * 32 + 32, 64); g.lineTo(i * 32 + 16, 32); g.fill(); } }
      else if (TH.props === 'neon') { g.fillStyle = C[0]; g.fillRect(0, 0, 512, 64); g.fillStyle = C[1]; g.fillRect(0, 10, 512, 5); g.fillStyle = C[2]; g.fillRect(0, 46, 512, 5); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? C[1] : C[2]; g.fillRect(i * 32 + 12, 22, 8, 18); } }
      else { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? C[0] : C[1]; g.fillRect(i * 64, 0, 64, 64); } g.drawImage(T.ikat.image, 128, 6, 256, 52); }
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 56, 512, 8); });
    const bm = new THREE.MeshStandardMaterial({ map: btex, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: btex, emissiveIntensity: TH.glow ? 0.6 : 0 }); bm.userData.nightE = TH.glow ? 1.4 : 0.25; city.mats.nightMats.push(bm);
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
    { const am = new THREE.MeshStandardMaterial({ color: TH.archCol, roughness: 0.5, metalness: TH.arch === 'gate' ? 0.1 : 0.4, emissive: TH.glow ? TH.archCol : 0x000000, emissiveIntensity: TH.glow ? 1.6 : 0 }), tm = new THREE.MeshStandardMaterial({ color: TH.trim, roughness: 0.4, metalness: 0.6, emissive: TH.glow ? TH.trim : 0x000000, emissiveIntensity: TH.glow ? 1.4 : 0 });
      if (TH.arch === 'chequer') { am.map = canvasTex(256, 32, (g) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; g.fillRect(i * 8, j * 8, 8, 8); } }); am.needsUpdate = true; }
      const Hh = TRACK_HALF + 1.2, makeArch = () => { const gr = new THREE.Group(), add = (geo, m, x, y, z, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.z = rz; o.castShadow = Q.shadows; gr.add(o); };
        if (TH.arch === 'gate') { for (const s of [-1, 1]) { add(new THREE.BoxGeometry(2.6, 11, 2.6), am, s * Hh, 5.5, 0); add(new THREE.BoxGeometry(3.4, 1.2, 3.4), tm, s * Hh, 11.6, 0); add(new THREE.ConeGeometry(1.6, 3.2, 4), tm, s * Hh, 13.8, 0); } add(new THREE.BoxGeometry(Hh * 2 + 2.6, 2.2, 2.2), am, 0, 10, 0); add(new THREE.BoxGeometry(Hh * 2 + 3.4, 0.6, 2.6), tm, 0, 11.3, 0); }
        else if (TH.arch === 'diamond') { for (let k = 0; k < 3; k++) { const R2 = Hh + 1 - k * 2.2, d = new THREE.TorusGeometry(R2, 0.45, 4, 4, Math.PI * 2); add(d, k % 2 ? tm : am, 0, R2 * 0.7, 0, Math.PI / 4); } }
        else { add(new THREE.TorusGeometry(Hh, TH.arch === 'neon' ? 0.45 : 0.75, 8, 40, Math.PI), am, 0, 0, 0); if (TH.arch === 'neon') add(new THREE.TorusGeometry(Hh - 1.4, 0.25, 6, 40, Math.PI), tm, 0, 0, 0); }
        return gr; };
      const nA = TH.arch === 'chequer' ? 3 : 6;
      for (let q = 1; q <= nA; q++) { const a = trackAt(tk, tk.len * q / (nA + 1), {}), ar = makeArch(); if (TH.arch === 'diamond') ar.scale.set(1, 0.95, 1); ar.position.set(a.x, h(a.x, a.z), a.z); ar.rotation.y = Math.atan2(a.tx, a.tz); scene.add(ar); } }
    // trackside dressing in the circuit's own style
    { const dress = [], D = (geo, col, x, y, z, ry = 0) => { geo.rotateY(ry); geo.translate(x, y, z); dress.push(colorize(geo.toNonIndexed(), col)); }, hx = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; }, C = TH.barrier.map(hx);
      if (TH.props === 'pillars') { for (let s0 = 20; s0 < tk.len; s0 += 64) for (const sd of [1, -1]) { const a = trackAt(tk, s0, {}), x = a.x + a.nx * sd * (TRACK_HALF + 5), z = a.z + a.nz * sd * (TRACK_HALF + 5), y = h(x, z); D(new THREE.CylinderGeometry(0.7, 0.9, 6, 8), C[0], x, y + 3, z); D(new THREE.BoxGeometry(2, 0.5, 2), C[1], x, y + 6.2, z); D(new THREE.SphereGeometry(0.75, 8, 6), C[1], x, y + 7.1, z); D(new THREE.CylinderGeometry(1.5, 1.5, 0.4, 10), [0.95, 0.55, 0.1], x, y + 0.2, z); } }
      else if (TH.props === 'bunting') { for (let s0 = 0; s0 < tk.len; s0 += 30) { const a = trackAt(tk, s0, {}), yaw = Math.atan2(a.nx, a.nz); const ps = [1, -1].map((sd) => { const x = a.x + a.nx * sd * (TRACK_HALF + 3), z = a.z + a.nz * sd * (TRACK_HALF + 3); return [x, h(x, z), z]; }); ps.forEach(([x, y, z]) => D(new THREE.CylinderGeometry(0.12, 0.14, 8, 5), [0.3, 0.3, 0.32], x, y + 4, z));
          for (let k = 0; k < 12; k++) { const t = (k + 0.5) / 12, x = lerp(ps[0][0], ps[1][0], t), z = lerp(ps[0][2], ps[1][2], t), y = lerp(ps[0][1], ps[1][1], t) + 7.6 - Math.sin(t * Math.PI) * 1.4, f = new THREE.ConeGeometry(0.55, 1.1, 3); f.rotateX(Math.PI); D(f, C[(k + Math.floor(s0 / 30)) % C.length], x, y - 0.5, z, yaw); } } }
      else if (TH.props === 'neon') { for (let s0 = 10; s0 < tk.len; s0 += 24) for (const sd of [1, -1]) { const a = trackAt(tk, s0 + (sd > 0 ? 0 : 12), {}), x = a.x + a.nx * sd * (TRACK_HALF + 1.3), z = a.z + a.nz * sd * (TRACK_HALF + 1.3); D(new THREE.BoxGeometry(0.4, 3.2, 0.4), sd > 0 ? [0.13, 0.83, 0.93] : [1, 0.24, 0.65], x, h(x, z) + 1.6, z); } }
      else { for (let i = 0; i < tk.n; i += 6) { if (Math.abs(tk.K[i]) < 1 / 70) continue; const sd = tk.K[i] > 0 ? -1 : 1, p = tk.pts[i], N2 = tk.N[i]; for (let k = 0; k < 2; k++) { const x = p[0] + N2[0] * sd * (TRACK_HALF + 2 + k * 1.3), z = p[1] + N2[1] * sd * (TRACK_HALF + 2 + k * 1.3), y = h(x, z); for (let l = 0; l < 3; l++) D(new THREE.TorusGeometry(0.45, 0.22, 6, 10).rotateX(Math.PI / 2), l % 2 ? [0.85, 0.15, 0.15] : [0.08, 0.08, 0.09], x, y + 0.22 + l * 0.44, z); } }
        for (const sd of [1, -1]) for (let k = 0; k < 4; k++) { const s0 = 110 + k * 75, a = trackAt(tk, s0, {}), x = a.x + a.nx * sd * (TRACK_HALF + 8), z = a.z + a.nz * sd * (TRACK_HALF + 8), y = h(x, z), yaw = Math.atan2(-a.nx * sd, -a.nz * sd); for (let r = 0; r < 7; r++) D(new THREE.BoxGeometry(60, 0.8, 1.6), r % 2 ? [0.85, 0.15, 0.15] : [0.92, 0.92, 0.9], x + Math.sin(yaw) * -r * 1.6, y + 0.6 + r * 0.8, z + Math.cos(yaw) * -r * 1.6, yaw + Math.PI / 2); } }
      if (dress.length) { const dm = TH.glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }); const mesh = new THREE.Mesh(mergeGeometries(dress), dm); mesh.castShadow = Q.shadows; scene.add(mesh); } }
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
  function menuCam() { if (!alive) return; if (state === 'menu' && city && !cars.length) { const t = performance.now() / 1000, mc = /menucp=(\d)/.exec(location.hash), a = trackAt(track, mc ? track.len * (+mc[1]) / 4 : 0, {}), r = 60; city.camera.position.set(a.x + Math.sin(t * 0.12) * r, city.ground.h(a.x, a.z) + 22, a.z + Math.cos(t * 0.12) * r); city.camera.lookAt(a.x, city.ground.h(a.x, a.z) + 4, a.z); city.focus.set(a.x, 0, a.z); } setTimeout(menuCam, 30); }
  lastFrame = performance.now(); frame();
  return {
    destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); if (audio) audio.close(); if (city) city.destroy(); root.innerHTML = ''; },
    _debug: () => ({ state, player, cars, track, city })
  };
}

export { mountCity, mountRace, createCity };

export function __test(canvas, o = {}) {
  const t0 = performance.now();
  const city = createCity(canvas, { hour: o.hour == null ? 16.5 : o.hour, preserve: true, quality: Object.assign({ shadows: o.shadows !== false, bloom: o.bloom !== false }, o.level ? qualityPreset(o.level) : {}) });
  const t1 = performance.now();
  city.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  const c = o.cam || [900, 520, 1300], l = o.look || [0, 40, 0];
  city.camera.position.set(...c); city.camera.lookAt(...l); city.focus.set(l[0], 0, l[2]);
  for (let i = 0; i < (o.steps || 3); i++) city.update(0.5);
  city.render();
  return { build: Math.round(t1 - t0), render: Math.round(performance.now() - t1), trees: city.treeCount, lamps: city.lampCount, traffic: city.trafficCount, buildings: city.buildings.length, tris: city.renderer.info.render.triangles, calls: city.renderer.info.render.calls, infill: city.infill, ramps: city.ringRamps, villages: (city.villages || []).length, wakes: city.wakeSrc.map((w) => Array.from(w.a.slice(0, 4)).map(Math.round)) };
}
export function __info(canvas) {
  const city = createCity(canvas, { hour: 15, quality: { shadows: false, bloom: false } });
  const SI = stationInfo();
  return { townships: (city.townships || []).map((t) => [Math.round(t.x), Math.round(t.z), Math.round(t.a)]), station: [Math.round(SI.x), Math.round(SI.z), +SI.dev.toFixed(2), +(SI.ang / D2R).toFixed(1)], wheel: city.wheelPos && city.wheelPos.map(Math.round), ferry: city.ferryGhat && city.ferryGhat.map(Math.round), pylons: (city.pylons || []).map((p) => p.map(Math.round)), runs: (city.bridgeRuns || []).map((b) => b.key + ':' + Math.round(frames(b.pts, false).len)), ev: city.evPlaza && city.evPlaza.map(Math.round), energy: city.energy, cable: !!city.cableCar, labels: city.labels.map((l) => l.id + '@' + l.cam.map(Math.round).join(',') + '>' + l.p.map(Math.round).join(',')) };
}
export function __tracks() { return TRACKS.map((t) => { const tk = buildTrack(t); let kmax = 0, slow = 0; for (let i = 0; i < tk.n; i++) { kmax = Math.max(kmax, Math.abs(tk.K[i])); if (tk.vp[i] < 30) slow++; } return { id: t.id, len: Math.round(tk.len), minR: Math.round(1 / kmax), slowPct: Math.round(slow / tk.n * 100), minV: Math.round(Math.min(...tk.vp) * 3.6) }; }); }
