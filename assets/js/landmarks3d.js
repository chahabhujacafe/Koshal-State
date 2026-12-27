/* Koshal 3D landmarks, realistic edition (December 2026)
 * Original procedural models of six western Odisha landmarks, built with three.js.
 * Shapes, colours and surroundings were matched by eye against public photos and map views of
 * each place. No photo, map image or 3D tile is copied into the site: every texture below is
 * generated in code, and the models are interpretive, not surveyed replicas.
 * Units are metres. Graphics levels (Low to Ultra) trade detail for speed on phones.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from 'three/addons/postfx.js';

/* =================================================================== quality */
export const QUALITY_LEVELS = ['low', 'medium', 'high', 'ultra'];
const Q_KEY = 'koshal-lm-quality';
export function qualityPreset(level) {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const P = {
    low: { shadows: false, shadowMap: 1024, tex: 256, bevel: false, grass: 0, trees: 0.45, forest: 0, ground: 150, pixelRatio: Math.min(dpr, 1), bloom: false, aniso: 2, spray: 0.35, spires: 2 },
    medium: { shadows: true, shadowMap: 1024, tex: 512, bevel: false, grass: 0.35, trees: 0.75, forest: 0.45, ground: 210, pixelRatio: Math.min(dpr, 1.25), bloom: false, aniso: 4, spray: 0.6, spires: 3 },
    high: { shadows: true, shadowMap: 2048, tex: 1024, bevel: true, grass: 1, trees: 1, forest: 1, ground: 290, pixelRatio: Math.min(dpr, 1.75), bloom: true, aniso: 8, spray: 1, spires: 4 },
    ultra: { shadows: true, shadowMap: 4096, tex: 1024, bevel: true, grass: 2.2, trees: 1.4, forest: 1.8, ground: 370, pixelRatio: Math.min(dpr, 2), bloom: true, aniso: 16, spray: 1.6, spires: 4 }
  };
  return Object.assign({ level }, P[level] || P.high);
}
export function defaultQuality() {
  let s = null; try { s = localStorage.getItem(Q_KEY); } catch (e) {}
  if (QUALITY_LEVELS.includes(s)) return s;
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  return coarse || small ? 'medium' : 'high';
}

/* ===================================================================== noise */
const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}
function fbm(x, y, s, o = 4) { let t = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { t += a * vnoise(x, y, s + i * 31); n += a; x *= 2.03; y *= 2.03; a *= 0.5; } return t / n; }
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

// tileable value-noise fBm field; cx and cy lattice cells across the tile (anisotropic when they differ)
function field(S, cx, cy, seed, oct = 4, gain = 0.5) {
  const out = new Float32Array(S * S); let amp = 1, tot = 0;
  const xi0 = new Int32Array(S), xi1 = new Int32Array(S), xt = new Float32Array(S);
  for (let o = 0; o < oct; o++) {
    const nx = cx << o, ny = cy << o, lat = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) lat[j * nx + i] = hash2(i, j, seed + o * 7919);
    for (let x = 0; x < S; x++) { const f = x / S * nx, i = Math.floor(f); xi0[x] = i % nx; xi1[x] = (i + 1) % nx; xt[x] = smooth(f - i); }
    for (let y = 0; y < S; y++) {
      const f = y / S * ny, j = Math.floor(f), ty = smooth(f - j), r0 = (j % ny) * nx, r1 = ((j + 1) % ny) * nx, row = y * S;
      for (let x = 0; x < S; x++) {
        const t = xt[x], a = lat[r0 + xi0[x]], b = lat[r0 + xi1[x]], c = lat[r1 + xi0[x]], d = lat[r1 + xi1[x]];
        const top = a + (b - a) * t, bot = c + (d - c) * t;
        out[row + x] += (top + (bot - top) * ty) * amp;
      }
    }
    tot += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

/* ================================================================== textures */
function dtex(data, S, srgb, aniso) {
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
const c255 = (v) => v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0;
function wr(A, i, r, g, b) { const k = i * 4; A[k] = c255(r); A[k + 1] = c255(g); A[k + 2] = c255(b); A[k + 3] = 255; }

const TEX = new Map();
function texSet(key, S, aniso, recipe, o) {
  const k = key + '@' + S; if (TEX.has(k)) return TEX.get(k);
  const N = S * S, A = new Uint8Array(N * 4), H = new Float32Array(N), R = new Float32Array(N).fill(0.85);
  recipe(S, A, H, R, o);
  const nm = new Uint8Array(N * 4), rm = new Uint8Array(N * 4), ks = (o.normal || 2.5) * S / 256;
  for (let y = 0; y < S; y++) {
    const yu = ((y - 1 + S) % S) * S, yd = ((y + 1) % S) * S, row = y * S;
    for (let x = 0; x < S; x++) {
      const xl = (x - 1 + S) % S, xr = (x + 1) % S;
      const dx = (H[row + xr] - H[row + xl]) * ks, dy = (H[yd + x] - H[yu + x]) * ks;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
      nm[i] = c255((-dx * l) * 0.5 + 0.5); nm[i + 1] = c255((-dy * l) * 0.5 + 0.5); nm[i + 2] = c255(l * 0.5 + 0.5); nm[i + 3] = 255;
      const rv = c255(R[row + x]); rm[i] = rm[i + 1] = rm[i + 2] = rv; rm[i + 3] = 255;
    }
  }
  const set = { map: dtex(A, S, true, aniso), normalMap: dtex(nm, S, false, aniso), roughnessMap: dtex(rm, S, false, aniso) };
  TEX.set(k, set); return set;
}
function disposeTextures() { TEX.forEach((s) => Object.values(s).forEach((t) => t.dispose && t.dispose())); TEX.clear(); }

/* ---- recipes: each writes sRGB albedo, height and roughness for every pixel ---- */
function rPlaster(S, A, H, R, o) {
  const s = o.seed, base = field(S, 4, 4, s, 5), fine = field(S, 64, 64, s + 1, 2), st = field(S, 48, 3, s + 2, 3), cr = field(S, 5, 5, s + 3, 4), blot = field(S, 3, 3, s + 4, 3);
  const [tr, tg, tb] = o.tint, dirt = o.dirt ?? 0.5;
  for (let i = 0; i < S * S; i++) {
    const line = sstep(0.014, 0, Math.abs(cr[i] - 0.5)) * sstep(0.48, 0.62, blot[i]);
    const streak = Math.pow(sstep(0.5, 0.92, st[i]), 1.4) * dirt;
    const patch = sstep(0.58, 0.8, blot[i]) * 0.07 * dirt;
    const k = 0.95 + (base[i] - 0.5) * 0.12 + (fine[i] - 0.5) * 0.06 - line * 0.3 - patch, d = streak * 0.55;
    wr(A, i, lerp(tr, 0.42, d) * k, lerp(tg, 0.40, d) * k, lerp(tb, 0.36, d) * k);
    H[i] = base[i] * 0.3 + fine[i] * 0.35 - line * 0.5;
    R[i] = 0.86 + (fine[i] - 0.5) * 0.1 - streak * 0.08;
  }
}
function rAshlar(S, A, H, R, o) {
  const s = o.seed, cols = o.cols, rows = o.rows;
  const n1 = field(S, 6, 6, s, 5), n2 = field(S, 64, 64, s + 1, 2), li = field(S, 8, 8, s + 2, 4), st = field(S, 40, 3, s + 3, 3);
  const bw = S / cols, bh = S / rows, jw = (o.joint || 0.012) * S;
  const [ar, ag, ab] = o.tint, [br, bg, bb] = o.tint2 || o.tint, mo = o.mortar || [o.tint[0] * 0.5, o.tint[1] * 0.5, o.tint[2] * 0.5];
  const lich = o.lichen || 0, dark = o.dark || 0, vary = o.vary ?? 0.25, lc = o.lichenColor || [0.3, 0.31, 0.26], chip = o.chip ?? 1.6;
  for (let y = 0; y < S; y++) {
    const rf = y / S * rows, row = Math.floor(rf), ly = rf - row, rr = row % rows;
    const off = (o.stagger === false ? 0 : (rr % 2) * 0.5) + (hash2(rr, 7, s) - 0.5) * (o.jitter ?? 0.3);
    for (let x = 0; x < S; x++) {
      const i = y * S + x, cf = x / S * cols + off + 8 * cols, col = Math.floor(cf), lx = cf - col, cc = col % cols;
      const d = Math.min(Math.min(lx, 1 - lx) * bw, Math.min(ly, 1 - ly) * bh) + (n2[i] - 0.5) * jw * chip + (n1[i] - 0.5) * jw;
      const e = sstep(jw * 0.45, jw * 1.8, d), bt = hash2(cc, rr, s + 9), bt2 = hash2(cc, rr, s + 19);
      const l = sstep(0.6, 0.82, li[i]) * lich, stn = sstep(0.45, 0.92, st[i]) * dark;
      const k = (1 - vary / 2 + vary * bt) * (0.84 + 0.3 * n1[i]) * (0.9 + 0.2 * n2[i]) * (1 - stn * 0.4);
      let r = lerp(ar, br, bt2) * k, g = lerp(ag, bg, bt2) * k, b = lerp(ab, bb, bt2) * k;
      r = lerp(r, lc[0], l * 0.65); g = lerp(g, lc[1], l * 0.65); b = lerp(b, lc[2], l * 0.65);
      wr(A, i, lerp(mo[0], r, e), lerp(mo[1], g, e), lerp(mo[2], b, e));
      H[i] = e * (0.55 + 0.25 * n1[i] + 0.2 * n2[i]);
      R[i] = lerp(0.96, 0.8 + 0.14 * n2[i], e);
    }
  }
}
function carveH(u, v, cols) {
  if (v < 0.012) return 0.12;
  if (v < 0.10) return 0.55;
  if (v < 0.17) return 0.42 + 0.45 * Math.sin((v - 0.10) / 0.07 * Math.PI);
  if (v < 0.20) return 0.2;
  if (v < 0.78) {
    const cu = u * cols, lx = cu - Math.floor(cu), ly = (v - 0.20) / 0.58;
    if (lx < 0.12 || lx > 0.88) return 0.62 - 0.08 * Math.abs(Math.sin(ly * 40));
    const ax = (lx - 0.5) / 0.38, ay = (ly - 0.72) / 0.22;
    if (!(ly < 0.72 || ax * ax + ay * ay < 1)) return 0.55 + 0.05 * Math.sin(lx * 30);
    const bx = (lx - 0.5) / 0.13, by = (ly - 0.36) / 0.28, hx = (lx - 0.5) / 0.075, hy = (ly - 0.72) / 0.075;
    const f = Math.max(1 - (bx * bx + by * by), 1 - (hx * hx + hy * hy));
    return f > 0 ? 0.18 + 0.4 * Math.sqrt(f) : 0.14;
  }
  if (v < 0.83) return 0.25;
  if (v < 0.91) { const t = u * cols * 5; return (t - Math.floor(t)) < 0.6 ? 0.62 : 0.3; }
  if (v < 0.988) return 0.55;
  return 0.12;
}
function rCarved(S, A, H, R, o) {
  const s = o.seed, n1 = field(S, 6, 6, s, 5), n2 = field(S, 64, 64, s + 1, 2), st = field(S, 40, 3, s + 3, 3), li = field(S, 8, 8, s + 2, 4);
  const cols = o.cols || 6, [tr, tg, tb] = o.tint, dark = o.dark ?? 0.4, lich = o.lichen || 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, c = carveH(x / S, y / S, cols), stn = sstep(0.45, 0.92, st[i]) * dark, l = sstep(0.62, 0.82, li[i]) * lich;
    const k = (0.5 + 0.62 * c) * (0.84 + 0.3 * n1[i]) * (0.92 + 0.16 * n2[i]) * (1 - stn * 0.45);
    wr(A, i, lerp(tr * k, 0.28, l * 0.5), lerp(tg * k, 0.29, l * 0.5), lerp(tb * k, 0.25, l * 0.5));
    H[i] = c * 0.85 + n1[i] * 0.1 + n2[i] * 0.08;
    R[i] = 0.84 + n2[i] * 0.12 - stn * 0.05;
  }
}
function rConcrete(S, A, H, R, o) {
  const s = o.seed, base = field(S, 5, 5, s, 5), fine = field(S, 96, 96, s + 1, 2), st = field(S, 36, 2, s + 2, 4), mold = field(S, 4, 4, s + 3, 3);
  const [tr, tg, tb] = o.tint, lifts = o.lifts || 4, dark = o.dark ?? 0.7;
  for (let y = 0; y < S; y++) {
    const fv = (y / S * lifts) % 1, fl = sstep(0.012, 0.0, Math.min(fv, 1 - fv));
    for (let x = 0; x < S; x++) {
      const i = y * S + x, streak = Math.pow(sstep(0.42, 0.95, st[i]), 1.3) * dark, mg = sstep(0.62, 0.82, mold[i]) * 0.3;
      const k = 0.86 + (base[i] - 0.5) * 0.22 + (fine[i] - 0.5) * 0.08 - streak * 0.42 - fl * 0.1;
      let r = lerp(tr, 0.3, streak * 0.5), g = lerp(tg, 0.29, streak * 0.5), b = lerp(tb, 0.26, streak * 0.5);
      r = lerp(r, 0.33, mg); g = lerp(g, 0.37, mg); b = lerp(b, 0.29, mg);
      wr(A, i, r * k, g * k, b * k);
      H[i] = base[i] * 0.3 + fine[i] * 0.4 - fl * 0.4;
      R[i] = 0.9 - streak * 0.15;
    }
  }
}
function rRock(S, A, H, R, o) {
  const s = o.seed, base = field(S, 4, 4, s, 6, 0.55), sp = field(S, 128, 128, s + 1, 1), cr = field(S, 6, 6, s + 2, 4), cr2 = field(S, 3, 3, s + 3, 3), li = field(S, 16, 16, s + 4, 3), tone = field(S, 2, 2, s + 5, 3);
  const [ar, ag, ab] = o.tint, [br, bg, bb] = o.tint2 || o.tint, lich = o.lichen ?? 0.5;
  for (let i = 0; i < S * S; i++) {
    const crack = Math.max(sstep(0.01, 0, Math.abs(cr[i] - 0.5)) * sstep(0.45, 0.65, tone[i]), sstep(0.005, 0, Math.abs(cr2[i] - 0.5)) * 0.6);
    const k = (0.72 + base[i] * 0.48) * (0.86 + sp[i] * 0.28) * (1 - crack * 0.28), t = tone[i], l = sstep(0.72, 0.78, li[i]) * lich;
    wr(A, i, lerp(lerp(ar, br, t) * k, 0.74, l * 0.6), lerp(lerp(ag, bg, t) * k, 0.71, l * 0.6), lerp(lerp(ab, bb, t) * k, 0.6, l * 0.6));
    H[i] = base[i] * 0.55 + sp[i] * 0.15 - crack * 0.6;
    R[i] = 0.78 + sp[i] * 0.16;
  }
}
function rGround(S, A, H, R, o) {
  const s = o.seed, m = field(S, 3, 3, s, 5), m2 = field(S, 6, 6, s + 1, 4), bl = field(S, 160, 40, s + 2, 2), pb = field(S, 96, 96, s + 3, 1);
  const g1 = o.g1, g2 = o.g2, s1 = o.s1, s2 = o.s2, lo = o.lo ?? 0.35, hi = o.hi ?? 0.62;
  for (let i = 0; i < S * S; i++) {
    const g = sstep(lo, hi, m[i]), kb = 0.7 + 0.5 * bl[i], kp = 0.8 + 0.3 * pb[i], t = m2[i];
    wr(A, i, lerp(lerp(s1[0], s2[0], t) * kp, lerp(g1[0], g2[0], t) * kb, g), lerp(lerp(s1[1], s2[1], t) * kp, lerp(g1[1], g2[1], t) * kb, g), lerp(lerp(s1[2], s2[2], t) * kp, lerp(g1[2], g2[2], t) * kb, g));
    H[i] = g * bl[i] * 0.6 + (1 - g) * pb[i] * 0.45;
    R[i] = 0.95;
  }
}
function rFacade(S, A, H, R, o) {
  rPlaster(S, A, H, R, o);
  const f = field(S, 32, 32, o.seed + 9, 2);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const win = u > 0.28 && u < 0.72 && v > 0.34 && v < 0.76, frame = !win && u > 0.25 && u < 0.75 && v > 0.31 && v < 0.79;
    const sill = u > 0.22 && u < 0.78 && v > 0.29 && v < 0.33, band = v < 0.045;
    if (win) { const bar = (Math.abs(u - 0.5) < 0.012) || ((v - 0.34) % 0.07 < 0.008); const k = bar ? 0.18 : 0.08 + f[i] * 0.06; wr(A, i, k, k * 1.05, k * 1.12); H[i] = bar ? 0.2 : 0; R[i] = bar ? 0.5 : 0.2; }
    else if (frame || sill) { const k = A[i * 4] / 255 * 0.92; wr(A, i, k, A[i * 4 + 1] / 255 * 0.92, A[i * 4 + 2] / 255 * 0.92); H[i] = 0.7; }
    else if (band) { wr(A, i, A[i * 4] / 255 * 0.8, A[i * 4 + 1] / 255 * 0.8, A[i * 4 + 2] / 255 * 0.8); H[i] = 0.6; }
  }
}
function rLeaves(S, A, H, R, o) {
  const s = o.seed, c = field(S, 20, 20, s, 3), hi = field(S, 80, 80, s + 1, 2), v = field(S, 4, 4, s + 2, 3), d = o.dark, l = o.light;
  for (let i = 0; i < S * S; i++) {
    const leaf = sstep(0.32, 0.62, c[i] * 0.7 + hi[i] * 0.5), t = clamp01(hi[i] * leaf * (0.6 + 0.7 * v[i])), k = 0.35 + 0.65 * leaf;
    wr(A, i, lerp(d[0], l[0], t) * k, lerp(d[1], l[1], t) * k, lerp(d[2], l[2], t) * k);
    H[i] = leaf * (0.4 + 0.6 * hi[i]); R[i] = 0.72;
  }
}
function rBark(S, A, H, R, o) {
  const s = o.seed, st = field(S, 24, 3, s, 4), n = field(S, 64, 64, s + 1, 2);
  for (let i = 0; i < S * S; i++) { const k = 0.55 + 0.5 * st[i] * (0.8 + 0.4 * n[i]); wr(A, i, 0.36 * k, 0.29 * k, 0.22 * k); H[i] = st[i] * 0.8 + n[i] * 0.2; R[i] = 0.92; }
}
function rWater(S, A, H, R, o) {
  const f = field(S, 6, 6, o.seed, 5, 0.55), g = field(S, 16, 16, o.seed + 3, 3);
  for (let i = 0; i < S * S; i++) { wr(A, i, 0.5, 0.5, 0.5); H[i] = f[i] * 0.8 + g[i] * 0.2; R[i] = 0.1; }
}

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let GRASS_TEX = null, SOFT_TEX = null, FOAM_TEX = null, BLOB_TEX = null;
function grassTex() {
  return GRASS_TEX || (GRASS_TEX = canvasTex(128, 128, (g, w, h) => {
    const r = rng(5);
    for (let i = 0; i < 46; i++) {
      const x = 10 + r() * 108, lean = (r() - 0.5) * 34, top = 6 + r() * 60, k = r();
      g.strokeStyle = `rgb(${110 + k * 70 | 0},${118 + k * 60 | 0},${52 + k * 30 | 0})`; g.lineWidth = 1.5 + r() * 2;
      g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + lean * 0.3, h * 0.55, x + lean, top); g.stroke();
    }
  }));
}
function softTex() {
  return SOFT_TEX || (SOFT_TEX = canvasTex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }));
}
function blobTex() {
  return BLOB_TEX || (BLOB_TEX = canvasTex(64, 64, (g, s) => { const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }, false));
}
function foamTex() {
  if (FOAM_TEX) return FOAM_TEX;
  const S = 256, f = field(S, 28, 3, 77, 4), g = field(S, 64, 16, 78, 2), A = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { const a = clamp01(sstep(0.3, 0.72, f[i]) * 0.85 + g[i] * 0.3); const k = 0.86 + g[i] * 0.14; A[i * 4] = c255(k); A[i * 4 + 1] = c255(k * 0.99); A[i * 4 + 2] = c255(k * 0.97); A[i * 4 + 3] = c255(a); }
  FOAM_TEX = dtex(A, S, true, 4); return FOAM_TEX;
}

/* ================================================================= materials */
const TILE = { whitewash: 3, pink: 2, red: 2, whiteCarved: 1.5, sandstone: 2.4, greyStone: 2.2, darkStone: 1.5, redCarved: 1.4, redAshlar: 2, brick: 1.1, concrete: 7, rock: 5, basalt: 3, ground: 7, lawn: 6, sand: 4, paving: 2.6, facade: 3.2, pavingCream: 2.4, bark: 1.5, cream: 3 };
const MAT_DEFS = {
  whitewash: () => [rPlaster, { seed: 11, tint: [0.93, 0.92, 0.88], dirt: 0.55, normal: 1.6 }],
  pink: () => [rPlaster, { seed: 12, tint: [0.86, 0.6, 0.74], dirt: 0.35, normal: 1.4 }],
  red: () => [rPlaster, { seed: 13, tint: [0.66, 0.1, 0.08], dirt: 0.3, normal: 1.4 }],
  cream: () => [rPlaster, { seed: 14, tint: [0.86, 0.79, 0.62], dirt: 0.6, normal: 1.4 }],
  whiteCarved: () => [rCarved, { seed: 21, tint: [0.95, 0.94, 0.91], dark: 0.3, cols: 6, normal: 3.2 }],
  redCarved: () => [rCarved, { seed: 22, tint: [0.6, 0.37, 0.29], dark: 0.55, cols: 5, lichen: 0.35, normal: 3.6 }],
  sandstone: () => [rAshlar, { seed: 31, tint: [0.72, 0.6, 0.45], tint2: [0.58, 0.5, 0.4], cols: 4, rows: 6, joint: 0.01, lichen: 0.55, dark: 0.45, normal: 3 }],
  greyStone: () => [rAshlar, { seed: 32, tint: [0.6, 0.58, 0.53], tint2: [0.48, 0.46, 0.42], cols: 3, rows: 5, joint: 0.012, lichen: 0.45, dark: 0.4, normal: 3 }],
  darkStone: () => [rRock, { seed: 33, tint: [0.25, 0.24, 0.23], tint2: [0.32, 0.3, 0.28], lichen: 0.1, normal: 2 }, 1],
  redAshlar: () => [rAshlar, { seed: 34, tint: [0.6, 0.41, 0.33], tint2: [0.5, 0.35, 0.29], cols: 3, rows: 5, joint: 0.012, lichen: 0.4, dark: 0.45, normal: 3 }],
  brick: () => [rAshlar, { seed: 35, tint: [0.66, 0.33, 0.22], tint2: [0.5, 0.24, 0.17], mortar: [0.55, 0.45, 0.38], cols: 4, rows: 16, joint: 0.008, vary: 0.45, lichen: 0.35, lichenColor: [0.3, 0.33, 0.2], dark: 0.5, chip: 2.6, normal: 3.4 }],
  paving: () => [rAshlar, { seed: 36, tint: [0.56, 0.55, 0.52], tint2: [0.44, 0.43, 0.41], cols: 3, rows: 4, joint: 0.006, jitter: 0.8, vary: 0.35, dark: 0.15, normal: 2 }, 1],
  pavingCream: () => [rAshlar, { seed: 37, tint: [0.72, 0.66, 0.55], tint2: [0.6, 0.55, 0.46], cols: 2, rows: 3, joint: 0.008, jitter: 0.8, vary: 0.3, lichen: 0.25, dark: 0.1, normal: 2 }, 1],
  facade: () => [rFacade, { seed: 15, tint: [0.92, 0.9, 0.86], dirt: 0.7, normal: 1.6 }, 1],
  concrete: () => [rConcrete, { seed: 41, tint: [0.7, 0.69, 0.65], lifts: 5, normal: 1.6 }],
  rock: () => [rRock, { seed: 51, tint: [0.46, 0.43, 0.39], tint2: [0.56, 0.49, 0.41], lichen: 0.35, normal: 2.6 }, 1],
  basalt: () => [rRock, { seed: 52, tint: [0.21, 0.2, 0.19], tint2: [0.27, 0.25, 0.23], lichen: 0.15, normal: 3 }, 1],
  ground: () => [rGround, { seed: 61, g1: [0.42, 0.44, 0.24], g2: [0.6, 0.56, 0.34], s1: [0.52, 0.43, 0.31], s2: [0.6, 0.5, 0.37], lo: 0.28, hi: 0.5, normal: 2 }, 1],
  lawn: () => [rGround, { seed: 62, g1: [0.33, 0.4, 0.19], g2: [0.5, 0.52, 0.27], s1: [0.5, 0.44, 0.3], s2: [0.56, 0.5, 0.35], lo: 0.2, hi: 0.42, normal: 2 }, 1],
  sand: () => [rGround, { seed: 63, g1: [0.66, 0.6, 0.47], g2: [0.74, 0.68, 0.55], s1: [0.7, 0.64, 0.52], s2: [0.78, 0.72, 0.6], lo: 0.6, hi: 0.9, normal: 1.2 }, 1],
  leavesA: () => [rLeaves, { seed: 71, dark: [0.08, 0.16, 0.06], light: [0.3, 0.45, 0.16], normal: 3 }, 1],
  leavesB: () => [rLeaves, { seed: 72, dark: [0.12, 0.2, 0.07], light: [0.45, 0.52, 0.2], normal: 3 }, 1],
  bark: () => [rBark, { seed: 81, normal: 3 }, 1]
};
const SIMPLE = {
  dark: () => new THREE.MeshStandardMaterial({ color: 0x0f0b09, roughness: 1 }),
  gold: () => new THREE.MeshStandardMaterial({ color: 0xc9952f, metalness: 0.85, roughness: 0.32 }),
  iron: () => new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.6, roughness: 0.5 }),
  steel: () => new THREE.MeshStandardMaterial({ color: 0x5f666b, metalness: 0.7, roughness: 0.45, side: THREE.DoubleSide }),
  teal: () => new THREE.MeshStandardMaterial({ color: 0x5c9ea6, metalness: 0.35, roughness: 0.5 }),
  blue: () => new THREE.MeshStandardMaterial({ color: 0x2f6db4, metalness: 0.3, roughness: 0.45 }),
  asphalt: () => new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.92 }),
  roofDark: () => new THREE.MeshStandardMaterial({ color: 0x3c4248, metalness: 0.4, roughness: 0.6 }),
  glass: () => new THREE.MeshStandardMaterial({ color: 0x24343c, metalness: 0.5, roughness: 0.15 }),
  painted: () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  saffron: () => new THREE.MeshStandardMaterial({ color: 0xe8731c, roughness: 0.8, side: THREE.DoubleSide }),
  flagRed: () => new THREE.MeshStandardMaterial({ color: 0xc4231b, roughness: 0.8, side: THREE.DoubleSide })
};
function makeMatCache(Q) {
  const cache = new Map();
  function get(name) {
    if (cache.has(name)) return cache.get(name);
    let m;
    if (MAT_DEFS[name]) {
      const [recipe, o, small] = MAT_DEFS[name]();
      const S = small ? Math.max(256, Q.tex >> 1) : Q.tex, set = texSet(name, S, Q.aniso, recipe, o);
      m = new THREE.MeshStandardMaterial({ map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap, roughness: 1, metalness: 0, vertexColors: true });
      if (name.startsWith('leaves')) m.side = THREE.DoubleSide;
    } else if (SIMPLE[name]) m = SIMPLE[name]();
    else if (name === 'water' || name === 'waterRes' || name === 'puddle') {
      const set = texSet('water', Math.max(256, Q.tex >> 1), Q.aniso, rWater, { seed: 91, normal: 1.4 });
      const nm = set.normalMap.clone(); nm.needsUpdate = true;
      m = new THREE.MeshStandardMaterial({ color: name === 'waterRes' ? 0x3e5a66 : name === 'puddle' ? 0x4a4f52 : 0x2f4236, roughness: name === 'puddle' ? 0.12 : 0.06, metalness: 0, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.25 });
      if (name === 'puddle') { m.transparent = true; m.opacity = 0.72; m.depthWrite = false; }
      m.userData.water = true;
    } else if (name === 'grass') {
      m = new THREE.MeshStandardMaterial({ map: grassTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: 0xd8dcc0 });
    } else if (name === 'foam') {
      const t = foamTex().clone(); t.needsUpdate = true;
      m = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.55, color: 0xf4f7f8, vertexColors: true, side: THREE.DoubleSide });
      m.userData.flow = true;
    } else if (name === 'bulb') {
      m = new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xffc476, emissiveIntensity: 0, roughness: 0.4 });
      m.userData.bulb = true;
    } else m = new THREE.MeshStandardMaterial({ color: 0xff00ff });
    cache.set(name, m); return m;
  }
  get.dispose = () => { cache.forEach((m) => m.dispose()); cache.clear(); };
  get.all = () => [...cache.values()];
  return get;
}

/* ============================================================ geometry kit */
const V2 = (x, y) => new THREE.Vector2(x, y);
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
function nonIdx(g) { return g.index ? g.toNonIndexed() : g; }
function boxUV(g, s) {
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    nn.subVectors(b, a).cross(c.sub(a));
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      let u, v;
      if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = nn.x > 0 ? -z : z; v = y; } else { u = nn.z > 0 ? x : -x; v = y; }
      uv[(i + k) * 2] = u * s; uv[(i + k) * 2 + 1] = v * s;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function setColor(g, c) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3), r = typeof c === 'number' ? [c, c, c] : c;
  for (let i = 0; i < n; i++) { a[i * 3] = r[0]; a[i * 3 + 1] = r[1]; a[i * 3 + 2] = r[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function prep(g, tile, tone = 1) {
  g = nonIdx(g); if (!g.attributes.normal) g.computeVertexNormals();
  boxUV(g, 1 / tile); setColor(g, tone);
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  g.clearGroups(); return g;
}
function merge(list) { const l = list.filter(Boolean); const g = mergeGeometries(l, false); l.forEach((x) => x.dispose()); return g; }
function mesh(g, m, cast = true, recv = true) { const x = new THREE.Mesh(g, m); x.castShadow = cast; x.receiveShadow = recv; return x; }
// multiply vertex colours: fn(x,y,z,nx,ny,nz) returns a factor or [r,g,b]
function shade(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const f = fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    if (typeof f === 'number') c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f);
    else c.setXYZ(i, c.getX(i) * f[0], c.getY(i) * f[1], c.getZ(i) * f[2]);
  }
  c.needsUpdate = true; return g;
}
// darker at the foot (splash and rising damp) and on ledges where dust settles
function weather(g, y0 = 0, damp = 0.7, ledge = 0.84) {
  return shade(g, (x, y, z, nx, ny) => { let k = lerp(damp, 1, sstep(0, 1.3, y - y0)); if (ny > 0.7) k *= ledge; return k; });
}
function box(w, h, d, x, y, z, tile, tone = 1) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return prep(g, tile, tone); }
function cyl(rt, rb, h, seg, x, y, z, tile, tone = 1, open = false) { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); g.translate(x, y + h / 2, z); return prep(g, tile, tone); }
function lathe(pts, segs, tile, tone = 1, y = 0, phiStart = 0, phiLength = Math.PI * 2) { const g = new THREE.LatheGeometry(pts.map((p) => V2(p[0], p[1])), segs, phiStart, phiLength); g.translate(0, y, 0); return prep(g, tile, tone); }
function slab(shape, y, h, bevel = 0) {
  const b = Math.min(bevel, h * 0.35);
  const g = new THREE.ExtrudeGeometry(shape, b > 0.001 ? { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 4 } : { depth: h, bevelEnabled: false, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); g.translate(0, y + (b > 0.001 ? b : 0), 0); return g;
}
function rectShape(x0, z0, x1, z1) { const s = new THREE.Shape(); s.moveTo(x0, -z0); s.lineTo(x1, -z0); s.lineTo(x1, -z1); s.lineTo(x0, -z1); s.closePath(); return s; }
function rectPath(x0, z0, x1, z1) { const s = new THREE.Path(); s.moveTo(x0, -z0); s.lineTo(x0, -z1); s.lineTo(x1, -z1); s.lineTo(x1, -z0); s.closePath(); return s; }
// pancharatha plan: a square whose sides step outwards towards the centre
function rathaPlan(w, depth, steps = [[0.72, 0.5], [0.36, 1]]) {
  const pts = [[w, -w]]; let prev = 0;
  for (const [f, d] of steps) { pts.push([w + depth * prev, -f * w]); pts.push([w + depth * d, -f * w]); prev = d; }
  const rev = steps.slice().reverse();
  for (let i = 0; i < rev.length; i++) { const [f, d] = rev[i], next = rev[i + 1] ? rev[i + 1][1] : 0; pts.push([w + depth * d, f * w]); pts.push([w + depth * next, f * w]); }
  const out = [];
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); for (const [x, y] of pts) out.push(V2(x * c - y * s, x * s + y * c)); }
  return new THREE.Shape(out);
}
function polarOf(shape) {
  const P = shape.getPoints();
  return (t) => {
    const dx = Math.cos(t), dy = Math.sin(t); let best = 1e9;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], ex = b.x - a.x, ey = b.y - a.y, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const tt = (a.x * ey - a.y * ex) / den, u = (a.x * dy - a.y * dx) / den;
      if (tt > 0 && u >= -1e-6 && u <= 1 + 1e-6 && tt < best) best = tt;
    }
    return best;
  };
}
// stellate plan: a stepped square overlaid by the same square turned 45 degrees
function starPlanFn(R) {
  const sq = polarOf(rathaPlan(1, 0.09, [[0.6, 0.5], [0.3, 1]])), unit = [];
  for (let i = 0; i < 128; i++) { const t = i / 128 * Math.PI * 2; unit.push([t, Math.max(sq(t), sq(t - Math.PI / 4))]); }
  return (k) => new THREE.Shape(unit.map(([t, r]) => V2(Math.cos(t) * r * R * k, Math.sin(t) * r * R * k)));
}
function amalakaGeo(r, h, ribs, tile, tone = 1) {
  const pts = []; for (let i = 0; i <= 14; i++) { const a = -Math.PI / 2 + Math.PI * i / 14; pts.push(V2(r * (0.32 + 0.68 * Math.cos(a)), h * 0.5 + h * 0.5 * Math.sin(a))); }
  const g = new THREE.LatheGeometry(pts, ribs * 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 - 0.085 * Math.pow(0.5 + 0.5 * Math.cos(a * ribs), 0.7); p.setX(i, x * k); p.setZ(i, z * k); }
  g.computeVertexNormals(); return prep(g, tile, tone);
}
function kalashaPts(r) { return [[0, 0], [r * 0.55, 0], [r * 0.7, r * 0.25], [r * 0.95, r * 0.75], [r * 0.7, r * 1.25], [r * 0.32, r * 1.45], [r * 0.45, r * 1.6], [r * 0.12, r * 1.75], [r * 0.1, r * 2.4], [0, r * 2.5]]; }
function bellPts(r) { return [[0, 0], [r, 0], [r * 0.97, r * 0.2], [r * 0.75, r * 0.7], [r * 0.48, r * 1.0], [r * 0.25, r * 1.18], [0, r * 1.24]]; }

/* Odisha rekha tower built from courses: pabhaga mouldings, a two-storey jangha, the baranda,
 * then a curving gandi of bhumis. plan(k) returns the plan at scale k (k = 1 for the walls). */
function stoneTower(o) {
  const P = [], bev = o.bevel || 0, bh = o.bada; let y = o.y0 || 0;
  const add = (k, h, t = 1, b = bev) => { P.push(prep(slab(o.plan(k), y, h, b), o.tile, t)); y += h; };
  if (o.simple) { add(1.06, bh * 0.15); add(1.0, bh * 0.7); add(1.06, bh * 0.15); }
  else {
    add(1.12, bh * 0.06, 0.9); add(1.08, bh * 0.07); add(1.02, bh * 0.035, 0.6, 0); add(1.07, bh * 0.08); add(1.03, bh * 0.035, 0.6, 0); add(1.06, bh * 0.07);
    add(1.0, bh * 0.27); add(1.04, bh * 0.035); add(0.98, bh * 0.02, 0.6, 0); add(1.04, bh * 0.035); add(1.0, bh * 0.21);
    add(1.03, bh * 0.03); add(0.99, bh * 0.02, 0.6, 0); add(1.05, bh * 0.035); add(1.0, bh * 0.02, 0.6, 0); add(1.08, bh * 0.045);
  }
  const y0 = y, n = o.bhumis * o.per, ch = (o.H - y0) / n, amlas = [];
  const kAt = (t) => 1 - (1 - o.top) * Math.pow(t, o.curve) - (o.shoulder || 0) * Math.pow(t, 8);
  for (let i = 0; i < n; i++) {
    const k = kAt(i / n), end = (i + 1) % o.per === 0 && i < n - 1;
    if (o.simple) add(k, ch);
    else if (end) { add(k * 1.03, ch * 0.6); add(k * 0.97, ch * 0.08, 0.6, 0); amlas.push([y + ch * 0.16, k]); add(k * 1.06, ch * 0.32, 1.04); }
    else { add(k, ch * 0.8); add(k * 0.965, ch * 0.2, 0.6, 0); }
  }
  return { geo: merge(P), top: y, k: kAt(1), y0, amlas, kAt };
}
/* Pidha deula (porch hall): walls, then a pyramid of tiers made of stepped slabs. */
function pidhaHall(o) {
  const P = [], bh = o.bada, bev = o.bevel || 0; let y = o.y0 || 0;
  const add = (k, h, t = 1, b = bev) => { P.push(prep(slab(o.plan(k), y, h, b), o.tile, t)); y += h; };
  add(1.1, bh * 0.08, 0.9); add(1.05, bh * 0.08); add(1.0, bh * 0.04, 0.6, 0); add(1.04, bh * 0.08);
  add(1.0, bh * 0.56); add(1.04, bh * 0.05); add(1.0, bh * 0.03, 0.6, 0); add(1.08, bh * 0.08);
  let k = 1.16; const ph = o.ph, bands = [];
  for (let t = 0; t < o.tiers.length; t++) {
    for (let p = 0; p < o.tiers[t]; p++) { bands.push([y, k]); add(k, ph, 1, Math.max(bev, ph * 0.4)); add(k * 0.84, ph * 0.3, 0.55, 0); k -= 0.12; }
    add(k * 0.8, ph * 0.7, 0.6, 0); k *= 0.92;
  }
  return { geo: merge(P), top: y, k, bands };
}
/* Smooth plastered tower (Huma): rings lofted around a fluted plan; crease rings start a new strip. */
function loftTower(o) {
  const N = o.N || 160, pos = [], uv = [], col = [], idx = [], starts = [];
  let vi = 0, prev = -1;
  o.rings.forEach((rg, ri) => {
    const passes = rg.crease && ri > 0 ? 2 : 1;
    for (let pass = 0; pass < passes; pass++) {
      const start = vi, ring = []; let perim = 0, px = 0, pz = 0;
      for (let i = 0; i <= N; i++) {
        const t = i / N * Math.PI * 2 + Math.PI * 0.25, r = o.plan(t) * rg.s, x = Math.cos(t) * r, z = Math.sin(t) * r;
        if (i > 0) perim += Math.hypot(x - px, z - pz); px = x; pz = z; ring.push([x, z, perim]);
      }
      const tiles = Math.max(1, Math.round(perim / o.tile)), tone = rg.tone ?? 1;
      ring.forEach(([x, z, d]) => { pos.push(x, rg.y, z); uv.push(d / perim * tiles, rg.y / o.tile); col.push(tone, tone, tone); vi++; });
      if (prev >= 0 && pass === 0) for (let i = 0; i < N; i++) idx.push(prev + i, start + i, prev + i + 1, prev + i + 1, start + i, start + i + 1);
      prev = start; starts.push(start);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;
  starts.forEach((s) => { const e = s + N, x = n.getX(s) + n.getX(e), y = n.getY(s) + n.getY(e), z = n.getZ(s) + n.getZ(e), l = Math.hypot(x, y, z) || 1; n.setXYZ(s, x / l, y / l, z / l); n.setXYZ(e, x / l, y / l, z / l); });
  return g;
}

/* ========================================================== vegetation etc. */
const GEO = new Map();
function cachedGeo(key, make) { if (!GEO.has(key)) GEO.set(key, make()); return GEO.get(key); }
function isCached(g) { for (const v of GEO.values()) if (v === g || v.trunk === g || v.crown === g) return true; return false; }
function treeGeos(v) {
  return cachedGeo('tree' + v, () => {
    const r = rng(100 + v * 17), parts = [];
    const trunk = new THREE.CylinderGeometry(0.17, 0.34, 4.4, 8, 5); trunk.translate(0, 2.2, 0);
    const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 0.7 + v) * 0.18); }
    parts.push(prep(trunk, TILE.bark));
    for (let b = 0; b < 4; b++) { const br = new THREE.CylinderGeometry(0.05, 0.13, 2.4, 6); br.translate(0, 1.2, 0); br.rotateZ(0.7 + r() * 0.4); br.rotateY(b * 1.6 + r()); br.translate(0, 3.2 + r() * 0.6, 0); parts.push(prep(br, TILE.bark)); }
    const blobs = [], n = 8 + v * 3;
    for (let b = 0; b < n; b++) {
      const a = b * 2.4 + r(), rr = 2.1 * Math.sqrt((b + 0.5) / n), rad = 1.25 + r() * 0.75;
      const s = new THREE.SphereGeometry(rad, 8, 6), sp = s.attributes.position;
      for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = 1 + (vnoise(x * 1.6 + b * 3, y * 1.6 + z * 1.1, 7 + v) - 0.5) * 0.55; sp.setXYZ(i, x * k, y * k * 0.85, z * k); }
      s.translate(Math.cos(a) * rr, 4.7 + (1 - rr / 2.2) * 1.4 + r() * 0.5, Math.sin(a) * rr); blobs.push(s);
    }
    const crown = mergeGeometries(blobs, false); blobs.forEach((x) => x.dispose()); crown.computeVertexNormals();
    const uv = crown.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 2);
    setColor(crown, 1); shade(crown, (x, y, z, nx, ny) => 0.42 + 0.58 * sstep(-0.7, 0.8, ny) * sstep(3.4, 6.2, y));
    return { trunk: merge(parts), crown };
  });
}
function clearOfView(c, x, z) {
  if (!c.cam) return true;
  const l = Math.hypot(c.cam[0], c.cam[2]) || 1, dx = c.cam[0] / l, dz = c.cam[2] / l, along = x * dx + z * dz, lat = Math.abs(x * dz - z * dx);
  return !(along > 3 && along < 80 && lat < along * 0.6 + 4);
}
function forest(root, c, list, opts = {}) {
  if (!opts.keepView) list = list.filter(([x, z]) => clearOfView(c, x, z));
  if (!list.length) return;
  const H = root.userData.ground || (() => 0), e = new THREE.Euler(), col = new THREE.Color();
  [0, 1].forEach((v) => {
    const mine = list.filter((t, i) => (i + v) % 2 === 0); if (!mine.length) return;
    const g = treeGeos(v), tr = new THREE.InstancedMesh(g.trunk, c.mat('bark'), mine.length), cr = new THREE.InstancedMesh(g.crown, c.mat(v ? 'leavesB' : 'leavesA'), mine.length);
    const r = rng(9 + v);
    mine.forEach(([x, z, s = 1], i) => {
      e.set(0, r() * 6.3, 0); q.setFromEuler(e); const k = s * (0.85 + r() * 0.3);
      m4.compose(new THREE.Vector3(x, H(x, z) - 0.15, z), q, new THREE.Vector3(k, k * (0.9 + r() * 0.25), k));
      tr.setMatrixAt(i, m4); cr.setMatrixAt(i, m4);
      col.setRGB(0.82 + r() * 0.3, 0.86 + r() * 0.26, 0.78 + r() * 0.2); cr.setColorAt(i, col);
    });
    tr.castShadow = cr.castShadow = opts.shadow !== false; tr.receiveShadow = cr.receiveShadow = true;
    tr.userData.noFrame = cr.userData.noFrame = true;
    root.add(tr, cr);
  });
}
function farTrees(root, c, list) {
  if (!list.length) return;
  const H = root.userData.ground, sg = cachedGeo('farCrown', () => { const s = new THREE.IcosahedronGeometry(1, 1); s.scale(3.2, 2.6, 3.2); s.translate(0, 3.4, 0); return prep(s, 3, 1); });
  const im = new THREE.InstancedMesh(sg, c.mat('leavesA'), list.length), cc = new THREE.Color(), r = rng(list.length + 7);
  const MG = root.userData.meshGround || H; list.forEach(([x, z, s], i) => { q.setFromAxisAngle(UP, r() * 6.3); m4.compose(new THREE.Vector3(x, Math.min(H(x, z), MG(x, z)) - 0.6, z), q, new THREE.Vector3(s, s * (0.8 + r() * 0.4), s)); im.setMatrixAt(i, m4); cc.setRGB(0.75 + r() * 0.3, 0.8 + r() * 0.25, 0.65 + r() * 0.2); im.setColorAt(i, cc); });
  im.castShadow = true; im.receiveShadow = true; im.userData.noFrame = true; root.add(im);
}
function scatter(n, seed, r0, r1, ok, cx = 0, cz = 0) {
  const r = rng(seed), out = []; let tries = 0;
  while (out.length < n && tries++ < n * 30) {
    const a = r() * Math.PI * 2, d = Math.sqrt(lerp(r0 * r0, r1 * r1, r())), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (!ok || ok(x, z)) out.push([x, z, 0.75 + r() * 0.6]);
  }
  return out;
}
function grassTufts(root, c, n, seed, r0, r1, ok) {
  n = Math.round(n * c.Q.grass); if (n < 1) return;
  const pts = scatter(n, seed, r0, r1, ok); if (!pts.length) return;
  const g = cachedGeo('tuft', () => { const ps = []; for (let k = 0; k < 3; k++) { const p = new THREE.PlaneGeometry(1, 1); p.translate(0, 0.5, 0); p.rotateY(k * Math.PI / 3); ps.push(p); } const m = mergeGeometries(ps); ps.forEach((x) => x.dispose()); return m; });
  const im = new THREE.InstancedMesh(g, c.mat('grass'), pts.length), H = root.userData.ground, col = new THREE.Color(), r = rng(seed + 1);
  pts.forEach(([x, z], i) => { const s = 0.22 + r() * 0.34; q.setFromAxisAngle(UP, r() * 6.3); m4.compose(new THREE.Vector3(x, H(x, z) - 0.03, z), q, new THREE.Vector3(s * 1.3, s, s * 1.3)); im.setMatrixAt(i, m4); const gk = 0.55 + r() * 0.25; col.setRGB(gk, gk * 1.02, gk * 0.8); im.setColorAt(i, col); });
  im.receiveShadow = true; im.userData.noFrame = true; root.add(im);
}
function boulders(root, c, list, matName = 'basalt') {
  const g = cachedGeo('boulder', () => { const s = new THREE.SphereGeometry(1, 14, 10), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.7 + fbm(x * 1.3 + 4, y * 1.3 + z, 3, 3) * 0.7; p.setXYZ(i, x * k, y * k * 0.62, z * k); } s.computeVertexNormals(); const u = s.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2, u.getY(i)); setColor(s, 1); return s; });
  const im = new THREE.InstancedMesh(g, c.mat(matName), list.length), r = rng(list.length);
  list.forEach(([x, y, z, s], i) => { q.setFromEuler(new THREE.Euler(r() * 0.3, r() * 6.3, r() * 0.3)); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s * (0.8 + r() * 0.6), s, s * (0.8 + r() * 0.5))); im.setMatrixAt(i, m4); });
  im.castShadow = im.receiveShadow = true; im.userData.noFrame = true; root.add(im);
}
function blob(root, x, y, z, w, d, o = 0.42) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.02, z); m.renderOrder = 1; m.userData.noFrame = true; root.add(m);
}
function flag(root, x, y, z, h, matName = 'saffron', w = 1.1) {
  root.add(mesh(cyl(0.03, 0.035, h, 6, x, y, z, 1, 0.3), root.userData.mat('iron')));
  const g = new THREE.PlaneGeometry(w, w * 0.6, 10, 2); g.translate(w / 2, 0, 0);
  const cl = new THREE.Mesh(g, root.userData.mat(matName)); cl.position.set(x, y + h - w * 0.34, z); cl.castShadow = true; root.add(cl);
  (root.userData.flags = root.userData.flags || []).push(cl);
}
function lampPost(root, c, x, z, h = 6, arms = 1, y, dir = 0) {
  const H = root.userData.ground, b = y ?? H(x, z), P = [cyl(0.07, 0.11, h, 8, x, b, z, 1, 0.5)];
  for (let i = 0; i < arms; i++) { const a = dir + i * Math.PI * 2 / arms; const arm = new THREE.BoxGeometry(0.06, 0.06, 0.9); arm.translate(0, 0, 0.45); arm.rotateY(a); arm.translate(x, b + h - 0.12, z); P.push(prep(arm, 1, 0.5)); }
  root.add(mesh(merge(P), c.mat('iron')));
  for (let i = 0; i < arms; i++) { const a = dir + i * Math.PI * 2 / arms; (root.userData.lamps = root.userData.lamps || []).push([x + Math.sin(a) * 0.9, b + h - 0.28, z + Math.cos(a) * 0.9]); }
}

/* ================================================================== terrain */
function world(root, c, P) {
  const Q = c.Q, H = P.H; root.userData.ground = H;
  const seg = Q.ground, size = P.size || 1500, g = new THREE.PlaneGeometry(2, 2, seg, seg); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3), tile = TILE.ground;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getZ(i), x = Math.sign(u) * u * u * size, z = Math.sign(v) * v * v * size, h = H(x, z);
    p.setXYZ(i, x, h, z); uv.setXY(i, x / tile, -z / tile);
    const n = fbm(x * 0.013, z * 0.013, 5, 3), far = sstep(60, 260, Math.hypot(x, z)), hill = sstep(4, 30, h);
    let r = 0.82 + n * 0.36, gg = 0.84 + n * 0.32, b = 0.8 + n * 0.3;
    r = lerp(r, 0.62, far * 0.4); gg = lerp(gg, 0.76, far * 0.4); b = lerp(b, 0.55, far * 0.4); r = lerp(r, 0.4, hill * 0.8); gg = lerp(gg, 0.52, hill * 0.8); b = lerp(b, 0.33, hill * 0.8);
    col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b;
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // height of the drawn (coarser) ground mesh, so far objects sit on it rather than float
  const pa = p.array, row = seg + 1, inv = (x) => Math.sign(x) * Math.sqrt(Math.min(1, Math.abs(x) / size));
  root.userData.meshGround = (x, z) => {
    const fu = (inv(x) + 1) / 2 * seg, fv = (inv(z) + 1) / 2 * seg, i = Math.min(seg - 1, Math.floor(fu)), j = Math.min(seg - 1, Math.floor(fv)), tu = fu - i, tv = fv - j;
    const hy = (a, b) => pa[((b) * row + (a)) * 3 + 1];
    return lerp(lerp(hy(i, j), hy(i + 1, j), tu), lerp(hy(i, j + 1), hy(i + 1, j + 1), tu), tv);
  };
  const ground = mesh(g, c.mat(P.groundMat || 'ground'), false, true); ground.userData.noFrame = true; root.add(ground);
  (P.waters || (P.water ? [P.water] : [])).forEach((w) => {
    const W = w.w || 4000, D = w.d || 4000, wg = new THREE.PlaneGeometry(W, D, 1, 1); wg.rotateX(-Math.PI / 2);
    const u2 = wg.attributes.uv; for (let i = 0; i < u2.count; i++) u2.setXY(i, u2.getX(i) * W / 14, u2.getY(i) * D / 14);
    const wm = mesh(wg, c.mat(w.mat || 'water'), false, true); wm.position.set(w.x || 0, w.level, w.z || 0); wm.userData.noFrame = true; root.add(wm);
  });
  if (P.forest && Q.forest > 0) {
    const fz = P.forest, n = Math.round(fz.n * Q.forest), r = rng(fz.seed || 3), pts = [];
    let tries = 0;
    while (pts.length < n && tries++ < n * 20) { const a = r() * 6.283, d = lerp(fz.r0, fz.r1, Math.sqrt(r())), x = Math.cos(a) * d, z = Math.sin(a) * d, h = H(x, z); if (h > (fz.min ?? 0.5) && (!fz.ok || fz.ok(x, z, h))) pts.push([x, z, 1.4 + r() * 1.6]); }
    if (pts.length) {
      const sg = cachedGeo('farCrown', () => { const s = new THREE.IcosahedronGeometry(1, 1); s.scale(3.2, 2.6, 3.2); s.translate(0, 3.4, 0); return prep(s, 3, 1); });
      const im = new THREE.InstancedMesh(sg, c.mat('leavesA'), pts.length), cc = new THREE.Color();
      const MG = root.userData.meshGround; pts.forEach(([x, z, s], i) => { m4.compose(new THREE.Vector3(x, Math.min(H(x, z), MG(x, z)) - 0.8, z), q.identity(), new THREE.Vector3(s, s * (0.8 + (i % 5) * 0.08), s)); im.setMatrixAt(i, m4); cc.setRGB(0.7 + (i % 7) * 0.05, 0.75 + (i % 3) * 0.06, 0.6); im.setColorAt(i, cc); });
      im.userData.noFrame = true; root.add(im);
    }
  }
}
// gentle land close in, then hills beyond hillR0
function baseLand(x, z, seed, flat = 20, hillR0 = 150, hillR1 = 600, amp = 45) {
  const r = Math.hypot(x, z);
  let h = (fbm(x * 0.02, z * 0.02, seed, 4) - 0.5) * 0.9 * sstep(flat, flat + 30, r);
  h += sstep(hillR0, hillR1, r) * Math.pow(fbm(x * 0.0045, z * 0.0045, seed + 9, 5), 1.6) * amp * 2.2;
  return h;
}
function patch(root, c, matName, cx, cz, rad, lift, seed, segR = 18, segA = 72, jag = 0.25) {
  const H = root.userData.ground, pos = [], uv = [], col = [], idx = [], tile = TILE[matName] || 4;
  for (let j = 0; j <= segR; j++) for (let i = 0; i <= segA; i++) {
    const t = i / segA * Math.PI * 2, rr = rad * (1 + (fbm(Math.cos(t) * 1.7 + 3, Math.sin(t) * 1.7, seed, 3) - 0.5) * jag * 2) * (j / segR);
    const x = cx + Math.cos(t) * rr, z = cz + Math.sin(t) * rr, edge = j / segR;
    pos.push(x, H(x, z) + lift * (1 - Math.pow(edge, 6)) + (edge > 0.97 ? -0.04 : 0.01), z); uv.push(x / tile, -z / tile);
    const k = 0.85 + fbm(x * 0.2, z * 0.2, seed + 1, 2) * 0.3; col.push(k, k, k);
  }
  for (let j = 0; j < segR; j++) for (let i = 0; i < segA; i++) { const a = j * (segA + 1) + i, b = a + segA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = mesh(g, c.mat(matName), false, true); m.userData.noFrame = true; root.add(m); return m;
}

/* =========================================================== crown pieces */
function crown(root, x, y, z, R, c, o = {}) {
  const st = o.stone || 'whitewash', tile = TILE[st] || 2;
  root.add(mesh(cyl(R * 0.6, R * 0.64, R * 0.32, 32, x, y, z, tile, 0.85), c.mat(o.bekiMat || st)));
  const am = amalakaGeo(R * 1.02, R * 0.46, o.ribs || 32, tile); am.translate(x, y + R * 0.32, z); root.add(mesh(am, c.mat(o.amalakaMat || st)));
  const kh = lathe([[0, 0], [R * 0.5, 0], [R * 0.52, R * 0.08], [R * 0.36, R * 0.22], [0, R * 0.26]], 24, tile, 1, y + R * 0.78); kh.translate(x, 0, z); root.add(mesh(kh, c.mat(o.khapuriMat || st)));
  let top = y + R * 1.02;
  if (o.kalasha !== false) { const k = lathe(kalashaPts(R * 0.26), 24, tile, 1, top); k.translate(x, 0, z); root.add(mesh(k, c.mat(o.kalashaMat || 'gold'))); top += R * 0.26 * 2.5; }
  return top;
}
function trishula(root, c, x, y, z, h) {
  const P = [cyl(0.025, 0.03, h, 6, x, y, z, 1), box(0.5, 0.04, 0.04, x, y + h - 0.32, z, 1)];
  [-0.23, 0, 0.23].forEach((dx) => P.push(box(0.035, dx === 0 ? 0.42 : 0.3, 0.035, x + dx, y + h - 0.32, z, 1)));
  root.add(mesh(merge(P), c.mat('iron')));
}

/* ==================================================================== models */
const M = {};

M.huma = {
  title: 'Huma Leaning Temple', district: 'Sambalpur', cam: [0.42, 0.4, 1.0], fog: 0.0022,
  build(c) {
    const root = new THREE.Group(); root.userData.mat = c.mat; const Q = c.Q;
    const H = (x, z) => {
      let h = baseLand(x, z, 11, 18, 160, 620, 38);
      const d = -x + Math.sin(z * 0.045) * 3;
      h -= 3.4 * sstep(13, 25, d); h += 3.2 * sstep(330, 360, d);
      return h;
    };
    world(root, c, { H, size: 1500, water: { level: -1.35 }, forest: { n: 650, r0: 120, r1: 900, seed: 4, ok: (x) => x > -40 || x < -370 } });
    [-30, -12, 6, 24].forEach((z, i) => patch(root, c, 'sand', -19.5, z, 11, 0.04, 4 + i, 12, 48, 0.3));
    patch(root, c, 'rock', -17.5, -9, 7, 0.25, 16); patch(root, c, 'rock', -18.5, 12, 6, 0.2, 17);
    const br = rng(21), bl = [];
    for (let i = 0; i < 46; i++) { const z = (br() - 0.5) * 80, x = -16 - br() * 22; bl.push([x, H(x, z) + br() * 0.3, z, 0.5 + br() * 1.9]); }
    boulders(root, c, bl);
    // stone platform and paved compound
    const PY = 0.4, pf = box(25.4, PY + 0.1, 21.4, 0, -0.1, 0, TILE.greyStone); weather(pf, -0.1, 0.6);
    root.add(mesh(pf, c.mat('greyStone')));
    root.add(mesh(box(24.4, 0.04, 20.4, 0, PY - 0.03, 0, TILE.paving), c.mat('paving'), false, true));
    // compound wall with pink rounded merlons, gate to the east
    const WH = 1.85, WT = 0.45, segs = [[-12, -10, 12, -10], [-12, 10, 12, 10], [-12, -10, -12, 10], [12, -10, 12, -1.6], [12, 1.6, 12, 10]];
    const wall = segs.map(([x0, z0, x1, z1]) => box((Math.abs(x1 - x0) || 0) + WT, WH, (Math.abs(z1 - z0) || 0) + WT, (x0 + x1) / 2, PY - 0.04, (z0 + z1) / 2, TILE.whitewash));
    const wg = merge(wall); weather(wg, PY, 0.62); root.add(mesh(wg, c.mat('whitewash')));
    root.add(mesh(merge(segs.map(([x0, z0, x1, z1]) => box((Math.abs(x1 - x0) || 0) + WT + 0.12, 0.1, (Math.abs(z1 - z0) || 0) + WT + 0.12, (x0 + x1) / 2, PY + WH - 0.04, (z0 + z1) / 2, TILE.pink))), c.mat('pink')));
    const ms = new THREE.Shape(); ms.moveTo(-0.22, 0); ms.lineTo(0.22, 0); ms.lineTo(0.22, 0.2); ms.absarc(0, 0.2, 0.22, 0, Math.PI, false); ms.lineTo(-0.22, 0);
    const mg = new THREE.ExtrudeGeometry(ms, { depth: 0.24, bevelEnabled: false, curveSegments: 8 }); mg.translate(0, 0, -0.12);
    const merl = prep(mg, TILE.pink), mpos = [];
    segs.forEach(([x0, z0, x1, z1]) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(L / 0.62); for (let i = 0; i <= n; i++) { const t = n ? i / n : 0.5; mpos.push([lerp(x0, x1, t), lerp(z0, z1, t), x0 === x1 ? Math.PI / 2 : 0]); } });
    [-2.1, -1.05, 0, 1.05, 2.1].forEach((zz) => mpos.push([12, zz, Math.PI / 2, PY + 4.12]));
    const mi = new THREE.InstancedMesh(merl, c.mat('pink'), mpos.length);
    mpos.forEach(([x, z, a, y], i) => { q.setFromAxisAngle(UP, a); m4.compose(new THREE.Vector3(x, y ?? PY + WH + 0.06, z), q, new THREE.Vector3(1, 1, 1)); mi.setMatrixAt(i, m4); });
    mi.castShadow = true; root.add(mi);
    // arched gate
    const gs = new THREE.Shape(); gs.moveTo(-2.9, 0); gs.lineTo(2.9, 0); gs.lineTo(2.9, 4.0); gs.lineTo(-2.9, 4.0); gs.closePath();
    const hole = new THREE.Path(); hole.moveTo(-1.35, 0); hole.lineTo(-1.35, 2.3); hole.absarc(0, 2.3, 1.35, Math.PI, 0, true); hole.lineTo(1.35, 0); hole.lineTo(-1.35, 0); gs.holes.push(hole);
    const gg = new THREE.ExtrudeGeometry(gs, { depth: 1.0, bevelEnabled: false, curveSegments: 16 }); gg.translate(0, 0, -0.5); gg.rotateY(Math.PI / 2); gg.translate(12, PY - 0.04, 0);
    const gate = prep(gg, TILE.whitewash); weather(gate, PY, 0.62); root.add(mesh(gate, c.mat('whitewash')));
    root.add(mesh(merge([box(1.1, 0.14, 6.0, 12, PY + 3.96, 0, TILE.pink), box(1.12, 0.12, 6.04, 12, PY + 2.9, 0, TILE.pink), box(1.06, 0.3, 6.0, 12, PY - 0.04, 0, TILE.pink)]), c.mat('pink')));
    // the leaning tower: smooth whitewashed rekha deula with deep flutes, leaning as one block
    const T = new THREE.Group(); T.position.set(-2.4, PY - 0.06, 0); T.rotation.z = THREE.MathUtils.degToRad(13.8); T.userData.mat = c.mat; root.add(T);
    const W = 2.1, plan = (t) => {
      const a = ((t + Math.PI / 4) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2) - Math.PI / 4, as = Math.abs(Math.tan(a));
      const dep = 0.1 * sstep(0.32, 0.27, as) + 0.055 * sstep(0.66, 0.6, as) * sstep(0.27, 0.32, as);
      const sq = 1 / Math.pow(Math.pow(Math.abs(Math.cos(t)), 10) + Math.pow(Math.abs(Math.sin(t)), 10), 0.1);
      return W * (1 + dep) * sq;
    };
    const rings = [], prof = [[-0.9, 1.1, 1], [0.22, 1.1], [0.22, 1.05, 1], [0.42, 1.05], [0.42, 1.0, 1], [0.5, 1.0], [0.5, 1.04, 1], [0.66, 1.04], [0.66, 1.0, 1], [2.55, 1.0], [2.55, 1.05, 1], [2.75, 1.05], [2.75, 1.08, 1], [2.9, 1.08], [2.9, 1.0, 1]];
    prof.forEach(([y, s, cr]) => rings.push({ y, s, crease: !!cr, tone: y < 0.5 ? 0.78 : 1 }));
    const GH = 11.4, y0 = 2.9;
    for (let i = 1; i <= 40; i++) { const t = i / 40; rings.push({ y: lerp(y0, GH, t), s: 1 - 0.27 * Math.pow(t, 1.7) - 0.11 * Math.pow(t, 7) }); }
    const sTop = rings[rings.length - 1].s;
    rings.push({ y: GH, s: sTop * 0.94, crease: true }, { y: GH + 0.12, s: sTop * 0.94 }, { y: GH + 0.12, s: sTop * 0.7, crease: true }, { y: GH + 0.5, s: sTop * 0.7 });
    const tg = loftTower({ rings, plan, tile: TILE.whitewash, N: Q.level === 'low' ? 96 : 176 });
    weather(tg, 0, 0.7, 0.9); T.add(mesh(tg, c.mat('whitewash')));
    // pink crown: amalaka with a skirt of petals, khapuri, kalasha, red tip and trident
    const R = W * sTop * 0.98, cy = GH + 0.5;
    const am = amalakaGeo(R * 1.05, R * 0.5, 30, TILE.pink); am.translate(0, cy, 0); T.add(mesh(am, c.mat('pink')));
    const ps = new THREE.Shape(); ps.moveTo(-0.16, 0); ps.lineTo(0.16, 0); ps.absarc(0, 0, 0.16, 0, Math.PI, true);
    const pg = prep(new THREE.ExtrudeGeometry(ps, { depth: 0.04, bevelEnabled: false, curveSegments: 6 }), TILE.pink), np = 28;
    const pi = new THREE.InstancedMesh(pg, c.mat('pink'), np);
    for (let i = 0; i < np; i++) { const a = i / np * Math.PI * 2; q.setFromEuler(new THREE.Euler(0.6, -a + Math.PI / 2, 0, 'YXZ')); m4.compose(new THREE.Vector3(Math.cos(a) * R, cy + R * 0.06, Math.sin(a) * R), q, new THREE.Vector3(1, 1, 1)); pi.setMatrixAt(i, m4); }
    T.add(pi);
    T.add(mesh(lathe([[0, 0], [R * 0.55, 0], [R * 0.58, R * 0.1], [R * 0.36, R * 0.3], [0, R * 0.34]], 28, TILE.pink, 1, cy + R * 0.48), c.mat('pink')));
    T.add(mesh(lathe(kalashaPts(R * 0.22), 24, TILE.pink, 1, cy + R * 0.8), c.mat('pink')));
    const tipY = cy + R * 0.8 + R * 0.55;
    T.add(mesh(cyl(0.0, 0.07, 0.35, 10, 0, tipY, 0, 1), c.mat('flagRed')));
    trishula(T, c, 0, tipY + 0.2, 0, 1.6);
    flag(T, 0.12, tipY + 0.25, 0.05, 2.4, 'flagRed', 1.0); root.userData.flags = T.userData.flags;
    // jagamohana (porch) of stepped pidhas, standing upright east of the tower
    const Pg = new THREE.Group(); Pg.position.set(-2.4, PY - 0.06, 0); Pg.userData.mat = c.mat; root.add(Pg);
    const hp = (k) => rathaPlan(1.85 * k, 0.12 * k, [[0.5, 1]]), HX = 4.25;
    const hall = pidhaHall({ plan: hp, bada: 2.5, tiers: [3, 2], ph: 0.34, tile: TILE.whitewash, bevel: Q.bevel ? 0.02 : 0 });
    hall.geo.translate(HX, 0, 0); weather(hall.geo, 0, 0.7); Pg.add(mesh(hall.geo, c.mat('whitewash')));
    const pk = [prep(slab(hp(1.075), 0.28, 0.14), TILE.pink), prep(slab(hp(1.1), 2.02, 0.1), TILE.pink)]; pk.forEach((g) => g.translate(HX, 0, 0));
    Pg.add(mesh(merge(pk), c.mat('pink')));
    const bell = lathe(bellPts(hall.k * 1.85 * 0.62), 28, TILE.whitewash, 1, hall.top); bell.translate(HX, 0, 0); Pg.add(mesh(bell, c.mat('whitewash')));
    const hk = lathe(kalashaPts(0.2), 20, TILE.pink, 1, hall.top + hall.k * 1.85 * 0.62 * 1.2); hk.translate(HX, 0, 0); Pg.add(mesh(hk, c.mat('pink')));
    const fx = HX + 1.85 * 1.04 + 0.12;
    Pg.add(mesh(box(0.25, 1.75, 1.05, fx - 0.1, 0.3, 0, 1), c.mat('dark'), false));
    Pg.add(mesh(merge([box(0.3, 1.95, 0.16, fx, 0.3, 0.62, TILE.pink), box(0.3, 1.95, 0.16, fx, 0.3, -0.62, TILE.pink), box(0.3, 0.18, 1.4, fx, 2.25, 0, TILE.pink)]), c.mat('pink')));
    blob(root, -0.5, PY - 0.06, 0, 13, 8, 0.38);
    // smaller shrines leaning their own ways
    [[-8.6, -6.6, -6, 0.8, 4.4], [8.3, 6.8, 7, 0.7, 3.8], [-8.8, 6.9, 4, 0.62, 3.4]].forEach(([x, z, tilt, w, h], si) => {
      const S = new THREE.Group(); S.position.set(x, PY - 0.06, z); S.rotation.z = THREE.MathUtils.degToRad(tilt); S.rotation.x = THREE.MathUtils.degToRad(tilt * 0.5); root.add(S);
      const pl = (t) => plan(t) / W * w, rr = [{ y: -0.35, s: 1.12, tone: 0.75 }, { y: 0.2, s: 1.12 }, { y: 0.2, s: 1.0, crease: true }, { y: h * 0.32, s: 1.0 }];
      for (let i = 1; i <= 16; i++) { const t = i / 16; rr.push({ y: lerp(h * 0.32, h, t), s: 1 - 0.3 * Math.pow(t, 1.6) - 0.08 * Math.pow(t, 6) }); }
      const sg = loftTower({ rings: rr, plan: pl, tile: TILE.whitewash, N: 72 }); weather(sg, 0, 0.7); S.add(mesh(sg, c.mat('whitewash')));
      const r2 = w * 0.64, a2 = amalakaGeo(r2, r2 * 0.5, 20, TILE.pink); a2.translate(0, h, 0); S.add(mesh(a2, c.mat(si === 1 ? 'pink' : 'whitewash')));
      S.add(mesh(lathe(kalashaPts(r2 * 0.25), 16, TILE.pink, 1, h + r2 * 0.5), c.mat('pink')));
    });
    // trees: big mango and banyan crowns around the compound and the village
    const tl = [[-5, 16, 1.5], [6, 17.5, 1.3], [17, 9, 1.4], [18, -7, 1.2], [3, -16.5, 1.6], [-8, -17, 1.25], [24, 15, 1.1], [27, -1, 1.3], [-11, 21, 1.2], [14, -19, 1.35], [31, 9, 1.0]];
    forest(root, c, tl.concat(scatter(Math.round(90 * Q.trees), 31, 24, 140, (x, z) => x > -12 && H(x, z) > -0.2 && !(Math.abs(x) < 15 && Math.abs(z) < 13))));
    grassTufts(root, c, 2600, 41, 12, 70, (x, z) => x > -13 && !(Math.abs(x) < 13.2 && Math.abs(z) < 11.2) && H(x, z) > -0.3);
    root.userData.lamps = [[12.7, PY + 3.4, 2.3], [12.7, PY + 3.4, -2.3], [-2.4 + fx + 0.3, PY + 2.4, 1.0]];
    root.userData.focus = { c: [0, 6.2, 0], r: 17 }; root.userData.shadow = { c: [0, 4, 0], r: 30 };
    return root;
  }
};

M.samaleswari = {
  title: 'Samaleswari Temple', district: 'Sambalpur', cam: [1.0, 0.48, 0.78], fog: 0.0024,
  build(c) {
    const root = new THREE.Group(); root.userData.mat = c.mat; const Q = c.Q;
    const river = (x, z) => z * 0.75 - x * 0.66;
    const H = (x, z) => { let h = baseLand(x, z, 21, 30, 200, 700, 30); const d = river(x, z); h -= 3.6 * sstep(80, 96, d); h += 3.4 * sstep(560, 600, d); return h; };
    world(root, c, { H, size: 1500, water: { level: -1.9 }, forest: { n: 500, r0: 160, r1: 900, seed: 5, ok: (x, z) => river(x, z) < 70 || river(x, z) > 600 } });
    const base = 0.12, PL = 0.6;
    root.add(mesh(box(46, base, 38, 2, -0.02, 0, TILE.paving), c.mat('paving'), false, true));
    const pl = box(25, PL, 19, 0, base - 0.02, 0, TILE.greyStone); weather(pl, base, 0.65); root.add(mesh(pl, c.mat('greyStone')));
    root.add(mesh(box(24.6, 0.04, 18.6, 0, base + PL - 0.03, 0, TILE.paving), c.mat('paving'), false, true));
    const steps = []; for (let i = 0; i < 4; i++) steps.push(box(0.4, PL * (4 - i) / 4 + 0.02, 5, 12.7 + i * 0.4, base - 0.02, 0, TILE.greyStone));
    root.add(mesh(merge(steps), c.mat('greyStone')));
    const Y = base + PL, SX = -2.6, reds = [];
    // main sanctum tower, white, with red bands and tiers of miniature spires
    const W = 2.8, tp = (k) => rathaPlan(W * k, 0.5 * k, [[0.72, 0.5], [0.36, 1]]), TH = 16.4;
    const tw = stoneTower({ plan: tp, bada: 4.6, H: TH, bhumis: 6, per: 3, curve: 1.8, top: 0.56, shoulder: 0.06, tile: TILE.whiteCarved, bevel: Q.bevel ? 0.03 : 0 });
    tw.geo.translate(SX, Y, 0); weather(tw.geo, Y, 0.72, 0.9); root.add(mesh(tw.geo, c.mat('whiteCarved')));
    tw.amlas.forEach(([y, k]) => { const g = prep(slab(tp(k * 1.075), y - 0.06, 0.14), TILE.red); g.translate(SX, Y, 0); reds.push(g); });
    const sp = cachedGeo('spire', () => {
      const s = stoneTower({ plan: (k) => rathaPlan(0.62 * k, 0.16 * k, [[0.5, 1]]), bada: 0.9, H: 3.0, bhumis: 3, per: 2, curve: 1.6, top: 0.5, tile: TILE.whiteCarved, simple: true });
      const r = 0.62 * s.k, a = amalakaGeo(r * 1.05, r * 0.5, 16, TILE.whiteCarved); a.translate(0, s.top, 0);
      const kk = new THREE.LatheGeometry(kalashaPts(r * 0.3).map((p) => V2(p[0], p[1])), 10); kk.translate(0, s.top + r * 0.5, 0);
      const g = merge([s.geo, a, prep(kk, TILE.whiteCarved)]); weather(g, 0, 0.8, 0.95); return g;
    });
    const tiers = [0.0, 0.2, 0.4, 0.6].slice(0, Q.spires), spm = [];
    tiers.forEach((tt, j) => {
      const y = tw.y0 + (TH - tw.y0) * tt, k = tw.kAt(tt), hw = W * k, sc = [1.0, 0.86, 0.72, 0.6][j];
      for (let f = 0; f < 4; f++) {
        const a = f * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
        q.setFromAxisAngle(UP, -a);
        [[-0.62, 0.92], [0, 1.18], [0.62, 0.92]].forEach(([u, s0]) => {
          const d = hw * (u === 0 ? 1.12 : 1.0) - 0.25, lz = u * hw, x = d * ca - lz * sa, z = d * sa + lz * ca, s = sc * s0;
          m4.compose(new THREE.Vector3(SX + x, Y + y, z), q, new THREE.Vector3(s, s, s)); spm.push(m4.clone());
        });
        const cx = hw * 0.96 * (ca - sa), cz = hw * 0.96 * (sa + ca);
        m4.compose(new THREE.Vector3(SX + cx, Y + y, cz), q, new THREE.Vector3(sc * 0.8, sc * 0.8, sc * 0.8)); spm.push(m4.clone());
      }
      const rg = prep(slab(tp(k * 1.09), y - 0.12, 0.16), TILE.red); rg.translate(SX, Y, 0); reds.push(rg);
    });
    const spi = new THREE.InstancedMesh(sp, c.mat('whiteCarved'), spm.length); spm.forEach((m, i) => spi.setMatrixAt(i, m)); spi.castShadow = spi.receiveShadow = true; root.add(spi);
    // crown: red beki, white amalaka, red khapuri, kalasha and a red sunburst chakra
    const R = W * tw.k * 0.98, top = crown(root, SX, Y + tw.top, 0, R, c, { stone: 'whiteCarved', bekiMat: 'red', khapuriMat: 'red', kalashaMat: 'whiteCarved' });
    const ch = new THREE.Group(); ch.position.set(SX, top + 0.75, 0); root.add(ch);
    const ring = new THREE.TorusGeometry(0.42, 0.05, 8, 32); setColor(ring, 1); ch.add(mesh(ring, c.mat('flagRed')));
    const rays = []; for (let i = 0; i < 24; i++) { const g = new THREE.BoxGeometry(0.035, 0.62, 0.035); g.translate(0, 0.72, 0); g.rotateZ(i / 24 * Math.PI * 2); rays.push(prep(g, 1)); }
    ch.add(mesh(merge(rays), c.mat('flagRed'))); ch.add(mesh(cyl(0.035, 0.035, 0.9, 6, 0, -0.95, 0, 1), c.mat('iron')));
    flag(root, SX + 0.15, top, 0.1, 3.2, 'flagRed', 1.2);
    // porch with a pidha roof
    const hp = (k) => rathaPlan(2.4 * k, 0.16 * k, [[0.5, 1]]), PX = 3.1;
    const hall = pidhaHall({ plan: hp, bada: 3.3, tiers: [3, 2], ph: 0.42, tile: TILE.whitewash, bevel: Q.bevel ? 0.02 : 0 });
    hall.geo.translate(PX, Y, 0); weather(hall.geo, Y, 0.72); root.add(mesh(hall.geo, c.mat('whitewash')));
    hall.bands.forEach(([y, k]) => { const g = prep(slab(hp(k * 1.02), y - 0.04, 0.08), TILE.red); g.translate(PX, Y, 0); reds.push(g); });
    const bell = lathe(bellPts(2.4 * hall.k * 0.62), 28, TILE.whitewash, 1, Y + hall.top); bell.translate(PX, 0, 0); root.add(mesh(bell, c.mat('whitewash')));
    const hk = lathe(kalashaPts(0.24), 20, TILE.red, 1, Y + hall.top + 2.4 * hall.k * 0.62 * 1.2); hk.translate(PX, 0, 0); root.add(mesh(hk, c.mat('gold')));
    // covered walkway: flat roof ring on 12 inner pillars and an outer colonnade
    const RY = Y + 3.9, O = [-11, -8.5, 11, 8.5], I = [-7.2, -4.6, 7.4, 4.6];
    const rs = rectShape(O[0], O[1], O[2], O[3]); rs.holes.push(rectPath(I[0], I[1], I[2], I[3]));
    root.add(mesh(prep(slab(rs, RY, 0.42), TILE.whitewash), c.mat('whitewash')));
    const rs2 = rectShape(O[0] - 0.08, O[1] - 0.08, O[2] + 0.08, O[3] + 0.08); rs2.holes.push(rectPath(I[0] + 0.08, I[1] + 0.08, I[2] - 0.08, I[3] - 0.08));
    reds.push(prep(slab(rs2, RY - 0.06, 0.2), TILE.red));
    const pw = 0.24, phh = 0.75, edges = [[O[0], O[1], O[2], O[1]], [O[0], O[3], O[2], O[3]], [O[0], O[1], O[0], O[3]], [O[2], O[1], O[2], -1.8], [O[2], 1.8, O[2], O[3]]];
    root.add(mesh(merge(edges.map(([x0, z0, x1, z1]) => box(Math.abs(x1 - x0) + pw, phh, Math.abs(z1 - z0) + pw, (x0 + x1) / 2, RY + 0.42, (z0 + z1) / 2, TILE.whitewash))), c.mat('whitewash')));
    const pil = [], J = [I[0] - 0.4, I[1] - 0.4, I[2] + 0.4, I[3] + 0.4], corners = [[J[0], J[1]], [J[2], J[1]], [J[2], J[3]], [J[0], J[3]]], Lp = 2 * ((J[2] - J[0]) + (J[3] - J[1]));
    for (let i = 0; i < 12; i++) {
      let s = (i + 0.5) / 12 * Lp, px = 0, pz = 0;
      for (let e = 0; e < 4; e++) { const a = corners[e], b = corners[(e + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (s <= l) { px = lerp(a[0], b[0], s / l); pz = lerp(a[1], b[1], s / l); break; } s -= l; }
      pil.push(box(0.6, 0.3, 0.6, px, Y, pz, TILE.whitewash), box(0.42, 3.3, 0.42, px, Y + 0.3, pz, TILE.whitewash), box(0.62, 0.3, 0.62, px, RY - 0.3, pz, TILE.whitewash));
      reds.push(box(0.46, 0.18, 0.46, px, Y + 0.9, pz, TILE.red));
    }
    for (let x = O[0] + 0.4; x <= O[2] - 0.3; x += 2.2) [O[1] + 0.4, O[3] - 0.4].forEach((z) => { pil.push(box(0.55, RY - Y, 0.55, x, Y, z, TILE.whitewash)); reds.push(box(0.6, 0.16, 0.6, x, Y + 0.5, z, TILE.red)); });
    for (let z = O[1] + 2.6; z <= O[3] - 2.4; z += 2.2) [O[0] + 0.4, O[2] - 0.4].forEach((x) => { if (x > 0 && Math.abs(z) < 2) return; pil.push(box(0.55, RY - Y, 0.55, x, Y, z, TILE.whitewash)); reds.push(box(0.6, 0.16, 0.6, x, Y + 0.5, z, TILE.red)); });
    const pg = merge(pil); weather(pg, Y, 0.7); root.add(mesh(pg, c.mat('whitewash')));
    // corner turrets and red-striped domes
    const tur = [];
    [[O[0], O[1]], [O[2], O[1]], [O[0], O[3]], [O[2], O[3]]].forEach(([x, z]) => {
      tur.push(cyl(0.55, 0.6, 7.0, 20, x, Y, z, TILE.whitewash));
      const d = lathe([[0, 0], [0.62, 0], [0.66, 0.25], [0.5, 0.75], [0.2, 1.05], [0.05, 1.3], [0, 1.4]], 20, TILE.whitewash, 1, Y + 7.0); d.translate(x, 0, z); tur.push(d);
      [1.5, 3.6, 6.4].forEach((yy) => reds.push(cyl(0.62, 0.62, 0.16, 20, x, Y + yy, z, TILE.red)));
    });
    root.add(mesh(merge(tur), c.mat('whitewash')));
    [[8.6, -6.4], [8.6, 6.4], [-8.6, -6.4], [-8.6, 6.4]].forEach(([x, z]) => {
      const g = new THREE.LatheGeometry([[0, 0], [1.25, 0], [1.3, 0.3], [1.38, 0.8], [1.1, 1.5], [0.55, 2.0], [0.12, 2.35], [0, 2.5]].map((p) => V2(p[0], p[1])), 64);
      g.translate(x, RY + 0.42, z); const gg = prep(g, TILE.whitewash);
      shade(gg, (px, py, pz) => { const a = Math.atan2(pz - z, px - x), st = Math.floor((a + Math.PI) / (Math.PI * 2) * 16) % 2; return st && py < RY + 2.5 ? [0.72, 0.12, 0.1] : 1; });
      root.add(mesh(gg, c.mat('whitewash')));
      root.add(mesh(cyl(0.02, 0.05, 0.6, 8, x, RY + 2.9, z, 1), c.mat('gold')));
    });
    // gate pavilion on the east
    const gp = [box(0.9, 4.2, 0.9, 11.5, Y, -1.9, TILE.whitewash), box(0.9, 4.2, 0.9, 11.5, Y, 1.9, TILE.whitewash), box(1.4, 0.6, 5.0, 11.5, Y + 4.2, 0, TILE.whitewash)];
    for (let i = 0; i < 3; i++) gp.push(box(1.6 - i * 0.35, 0.32, 5.4 - i * 1.2, 11.5, Y + 4.8 + i * 0.32, 0, TILE.whitewash));
    root.add(mesh(merge(gp), c.mat('whitewash'))); reds.push(box(1.45, 0.16, 5.05, 11.5, Y + 4.45, 0, TILE.red));
    root.add(mesh(merge(reds), c.mat('red')));
    blob(root, 0, Y, 0, 22, 17, 0.35);
    // town houses, lamp posts, a big tree and a tall flag
    const hr = rng(51), hp2 = [];
    for (let i = 0; i < 70; i++) { const a = hr() * Math.PI * 2, d = 38 + hr() * 70, x = Math.cos(a) * d, z = Math.sin(a) * d; if (river(x, z) > 66 || H(x, z) < -0.2) continue; hp2.push([x, z, 5 + hr() * 6, 5 + hr() * 6, 3.2 * (1 + Math.floor(hr() * 3)), a]); }
    const pastel = [[1, 0.93, 0.8], [0.93, 0.95, 1], [1, 0.86, 0.8], [0.9, 1, 0.9], [1, 1, 1], [0.97, 0.9, 0.98], [1, 0.97, 0.85]], walls = [], roofs = [];
    hp2.forEach(([x, z, w, d, h, a], i) => {
      const y = H(x, z) - 0.1, rot = Math.round(a / 1.57) * 1.57, tone = pastel[i % pastel.length];
      const parts = [box(w, h, d, 0, 0, 0, TILE.facade, tone)], rf = [box(w + 0.2, 0.18, d + 0.2, 0, h, 0, TILE.concrete, 0.85), box(w + 0.1, 0.8, 0.12, 0, h + 0.18, d / 2, TILE.concrete, 0.9), box(w + 0.1, 0.8, 0.12, 0, h + 0.18, -d / 2, TILE.concrete, 0.9)];
      if (i % 3 === 0) rf.push(cyl(0.55, 0.55, 1.1, 12, w * 0.25, h + 0.18, -d * 0.2, 1, 0.25));
      [parts, rf].forEach((L) => L.forEach((g) => { g.rotateY(rot); g.translate(x, y, z); }));
      walls.push(...parts); roofs.push(...rf);
    });
    if (walls.length) { const wg2 = merge(walls); weather(wg2, 0, 0.72, 0.8); const hm = mesh(wg2, c.mat('facade')); hm.userData.noFrame = true; root.add(hm); const rm = mesh(merge(roofs), c.mat('concrete')); rm.userData.noFrame = true; root.add(rm); }
    [[16, -12], [16, 12], [-14, -15], [-14, 15]].forEach(([x, z]) => lampPost(root, c, x, z, 7.5, 3, base));
    forest(root, c, [[17.5, 9.5, 1.55], [-17, -12.5, 1.3], [-20, 11, 1.2], [24, -14, 1.1]].concat(scatter(Math.round(40 * Q.trees), 52, 36, 120, (x, z) => river(x, z) < 66)));
    flag(root, 15, base, -6.5, 12, 'saffron', 1.6);
    grassTufts(root, c, 900, 53, 24, 70, (x, z) => (Math.abs(x - 2) > 24 || Math.abs(z) > 20) && river(x, z) < 70);
    root.userData.focus = { c: [0, 8.5, 0], r: 21 }; root.userData.shadow = { c: [0, 6, 0], r: 34 };
    return root;
  }
};

M.yogini = {
  title: 'Chausathi Yogini, Ranipur-Jharial', district: 'Balangir', cam: [0.85, 0.9, 1.0], fog: 0.0025,
  build(c) {
    const root = new THREE.Group(); root.userData.mat = c.mat; const Q = c.Q;
    const H = (x, z) => { const r = Math.hypot(x, z); let h = baseLand(x, z, 31, 30, 220, 700, 30) + 0.7 * Math.max(0, 1 - (r / 34) ** 2) + (fbm(x * 0.15, z * 0.15, 3, 3) - 0.5) * 0.25 * sstep(9, 14, r); h -= 1.4 * sstep(16, 9, Math.hypot(x - 46, z - 34)); return h; };
    world(root, c, { H, size: 1500, water: { level: -0.45 }, forest: { n: 700, r0: 90, r1: 900, seed: 6 } });
    patch(root, c, 'rock', 0, 0, 27, 0.05, 9, 22, 90, 0.3);
    patch(root, c, 'rock', -24, 18, 9, 0.12, 10); patch(root, c, 'rock', 20, -22, 7, 0.1, 11);
    const Y0 = 0.74, Ri = 7.5, Ro = 8.45, WH = 2.55, gap = 0.2, ph0 = Math.PI / 2 + gap / 2, phL = Math.PI * 2 - gap;
    // outer wall: lathe of the ring section, ashlar courses wrapped round the circle
    const prof = [[Ro + 0.3, 0], [Ro + 0.3, 0.22], [Ro + 0.18, 0.22], [Ro + 0.18, 0.42], [Ro + 0.05, 0.42], [Ro, 0.5], [Ro, WH - 0.32], [Ro + 0.1, WH - 0.28], [Ro + 0.12, WH - 0.12], [Ro - 0.1, WH], [Ri + 0.15, WH], [Ri, WH - 0.15], [Ri, 0]];
    const wg = nonIdx(new THREE.LatheGeometry(prof.map((p) => V2(p[0], p[1])), Q.level === 'low' ? 96 : 220, ph0, phL)); wg.translate(0, Y0 - 0.14, 0);
    const pp = wg.attributes.position, uvw = new Float32Array(pp.count * 2), tiles = Math.round(Math.PI * 2 * Ro / TILE.sandstone);
    for (let i = 0; i < pp.count; i++) { let a = Math.atan2(pp.getX(i), pp.getZ(i)) - ph0; a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); uvw[i * 2] = a / (Math.PI * 2) * tiles; uvw[i * 2 + 1] = pp.getY(i) / TILE.sandstone; }
    wg.setAttribute('uv', new THREE.BufferAttribute(uvw, 2)); setColor(wg, 1); weather(wg, Y0, 0.66, 0.85);
    root.add(mesh(wg, c.mat('sandstone')));
    const ent = []; [-1, 1].forEach((s) => { const a = Math.PI / 2 + s * gap / 2, x = Math.sin(a) * (Ri + Ro) / 2, z = Math.cos(a) * (Ri + Ro) / 2; ent.push(box(1.3, WH + 0.1, 0.5, x + 0.15, Y0 - 0.14, z - s * 0.12, TILE.sandstone)); });
    ent.push(box(1.6, 0.18, 1.9, (Ri + Ro) / 2 + 0.2, Y0 - 0.2, 0, TILE.sandstone));
    const eg = merge(ent); weather(eg, Y0, 0.66); root.add(mesh(eg, c.mat('sandstone')));
    // inner frieze: bench, lintel band, pilasters between 64 niches and the yogini figures
    root.add(mesh(merge([lathe([[Ri + 0.02, 0.58], [Ri - 0.22, 0.58], [Ri - 0.32, 0.5], [Ri - 0.32, 0], [Ri + 0.02, 0]].reverse(), 200, TILE.sandstone, 0.92, Y0 - 0.12, ph0, phL), lathe([[Ri + 0.02, 0], [Ri - 0.18, 0.04], [Ri - 0.26, 0.16], [Ri - 0.18, 0.3], [Ri + 0.02, 0.34]].reverse(), 200, TILE.sandstone, 1, Y0 + 1.86, ph0, phL)]), c.mat('sandstone')));
    const pil = cachedGeo('yPil', () => merge([box(0.15, 1.42, 0.24, 0, 0, 0, TILE.sandstone), box(0.2, 0.1, 0.28, 0, 1.32, 0, TILE.sandstone), box(0.2, 0.1, 0.28, 0, 0, 0, TILE.sandstone)]));
    const fig = cachedGeo('yFig', () => {
      const body = new THREE.LatheGeometry([[0, 0], [0.17, 0], [0.17, 0.1], [0.12, 0.12], [0.13, 0.3], [0.1, 0.5], [0.12, 0.62], [0.06, 0.7], [0, 0.71]].map((p) => V2(p[0], p[1])), 12);
      const head = new THREE.SphereGeometry(0.085, 10, 8); head.translate(0, 0.79, 0);
      const halo = new THREE.BoxGeometry(0.36, 0.95, 0.05); halo.translate(0, 0.5, -0.12);
      return merge([prep(body, TILE.darkStone), prep(head, TILE.darkStone), prep(halo, TILE.darkStone, 0.85)]);
    });
    const N = 64, pim = new THREE.InstancedMesh(pil, c.mat('sandstone'), N), fim = new THREE.InstancedMesh(fig, c.mat('darkStone'), N - 2), nim = new THREE.InstancedMesh(cachedGeo('yNiche', () => box(0.56, 1.3, 0.06, 0, 0, 0, 1, 0.45)), c.mat('sandstone'), N);
    let fi = 0;
    for (let i = 0; i < N; i++) {
      const ap = ph0 + i / N * phL, an = ph0 + (i + 0.5) / N * phL;
      q.setFromAxisAngle(UP, ap + Math.PI); m4.compose(new THREE.Vector3(Math.sin(ap) * (Ri - 0.1), Y0 + 0.46, Math.cos(ap) * (Ri - 0.1)), q, new THREE.Vector3(1, 1, 1)); pim.setMatrixAt(i, m4);
      q.setFromAxisAngle(UP, an + Math.PI); m4.compose(new THREE.Vector3(Math.sin(an) * (Ri - 0.01), Y0 + 0.5, Math.cos(an) * (Ri - 0.01)), q, new THREE.Vector3(1, 1, 1)); nim.setMatrixAt(i, m4);
      if (i === 17 || i === 41) continue;
      m4.compose(new THREE.Vector3(Math.sin(an) * (Ri - 0.2), Y0 + 0.46, Math.cos(an) * (Ri - 0.2)), q, new THREE.Vector3(1, 0.95 + (i % 5) * 0.03, 1)); fim.setMatrixAt(fi++, m4);
    }
    [pim, fim, nim].forEach((x) => { x.castShadow = x.receiveShadow = true; root.add(x); });
    // teal iron railing in front of the niches, as at the site today
    const RR = 6.75, nPost = Math.round(phL * RR / 1.1), rail = [];
    [0.35, 0.85, 1.28].forEach((h) => { const t = new THREE.TorusGeometry(RR, 0.022, 6, 180, phL); t.rotateX(Math.PI / 2); t.rotateY(ph0 + phL - Math.PI / 2); t.translate(0, Y0 - 0.1 + h, 0); rail.push(prep(t, 1)); });
    root.add(mesh(merge(rail), c.mat('teal'), true, false));
    const nb = Math.round(phL * RR / (Q.level === 'low' ? 0.3 : 0.14)), bar = new THREE.InstancedMesh(cachedGeo('bar', () => box(0.02, 1.0, 0.02, 0, 0, 0, 1)), c.mat('teal'), nb + nPost);
    for (let i = 0; i < nb; i++) { const a = ph0 + (i + 0.5) / nb * phL; m4.compose(new THREE.Vector3(Math.sin(a) * RR, Y0 + 0.28, Math.cos(a) * RR), q.identity(), new THREE.Vector3(1, 1, 1)); bar.setMatrixAt(i, m4); }
    for (let i = 0; i < nPost; i++) { const a = ph0 + (i + 0.5) / nPost * phL; m4.compose(new THREE.Vector3(Math.sin(a) * RR, Y0 - 0.12, Math.cos(a) * RR), q.identity(), new THREE.Vector3(2.4, 1.5, 2.4)); bar.setMatrixAt(nb + i, m4); }
    bar.castShadow = true; root.add(bar);
    // central mandapa: two-step platform, four block-built pillars, double slab roof
    const md = [box(4.3, 0.3, 4.3, 0, Y0 - 0.15, 0, TILE.sandstone), box(3.7, 0.3, 3.7, 0, Y0 + 0.15, 0, TILE.sandstone)];
    const pY = Y0 + 0.45;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
      const x = sx * 1.32, z = sz * 1.32;
      md.push(box(0.6, 0.32, 0.6, x, pY, z, TILE.sandstone), box(0.44, 0.58, 0.44, x, pY + 0.32, z, TILE.sandstone), box(0.46, 0.08, 0.46, x, pY + 0.9, z, TILE.sandstone), box(0.44, 0.58, 0.44, x, pY + 0.98, z, TILE.sandstone), box(0.5, 0.1, 0.5, x, pY + 1.56, z, TILE.sandstone), box(0.44, 0.3, 0.44, x, pY + 1.66, z, TILE.sandstone), box(0.7, 0.18, 0.7, x, pY + 1.96, z, TILE.sandstone));
    });
    md.push(box(3.95, 0.24, 3.95, 0, pY + 2.14, 0, TILE.sandstone), box(3.35, 0.3, 3.35, 0, pY + 2.38, 0, TILE.sandstone), box(2.5, 0.2, 2.5, 0, pY + 2.68, 0, TILE.sandstone));
    const mdg = merge(md); weather(mdg, Y0, 0.7, 0.86); root.add(mesh(mdg, c.mat('sandstone')));
    root.add(mesh(merge([box(0.7, 0.35, 0.5, 0, pY, 0, TILE.darkStone), cyl(0.2, 0.24, 0.8, 12, 0, pY + 0.35, 0, TILE.darkStone), box(0.75, 1.15, 0.08, 0, pY + 0.35, -0.2, TILE.darkStone)]), c.mat('darkStone')));
    // rainwater puddles on the rock floor
    [[3.2, 2.4, 1.6], [-3.4, -1.8, 1.2], [1.2, -4.2, 0.9], [-2.5, 3.6, 0.7]].forEach(([x, z, r], i) => { patch(root, c, 'puddle', x, z, r, 0.075, 30 + i, 4, 40, 0.45); });
    // small sandstone rekha shrines near the circle
    [[-15, 7, 1.0], [-17.5, -5, 0.85], [14, -14, 0.9], [18, 9, 0.75]].forEach(([x, z, s]) => {
      const st = stoneTower({ plan: (k) => rathaPlan(0.85 * s * k, 0.12 * s * k, [[0.5, 1]]), bada: 1.3 * s, H: 3.7 * s, bhumis: 4, per: 2, curve: 1.7, top: 0.58, tile: TILE.sandstone, bevel: Q.bevel ? 0.02 : 0, simple: Q.level === 'low' });
      const y = H(x, z) - 0.05; st.geo.translate(x, y, z); weather(st.geo, y, 0.66); root.add(mesh(st.geo, c.mat('sandstone')));
      const r = 0.85 * s * st.k, a = amalakaGeo(r * 1.1, r * 0.55, 18, TILE.sandstone); a.translate(x, y + st.top, z); root.add(mesh(a, c.mat('sandstone')));
      root.add(mesh(box(0.06, 0.8 * s, 0.5 * s, x + 0.85 * s * 1.1, y + 0.32 * s, z, 1), c.mat('dark'), false));
    });
    blob(root, 0, Y0 - 0.1, 0, 21, 21, 0.25);
    forest(root, c, scatter(Math.round(110 * Q.trees), 61, 34, 160, (x, z) => H(x, z) > -0.3 && Math.hypot(x - 46, z - 34) > 15));
    grassTufts(root, c, 2600, 62, 26, 90, (x, z) => H(x, z) > -0.3 && Math.hypot(x - 46, z - 34) > 15 && Math.hypot(x, z) > 27);
    root.userData.focus = { c: [0, 1.8, 0], r: 12.5 }; root.userData.shadow = { c: [0, 1, 0], r: 22 };
    return root;
  }
};

M.indralath = {
  title: 'Indralath brick temple', district: 'Balangir', cam: [1.0, 0.36, 0.78], fog: 0.0025,
  build(c) {
    const root = new THREE.Group(); root.userData.mat = c.mat; const Q = c.Q;
    const H = (x, z) => baseLand(x, z, 41, 16, 220, 700, 30);
    world(root, c, { H, size: 1500, groundMat: 'lawn', forest: { n: 700, r0: 90, r1: 900, seed: 7 } });
    // stepped stone plinth with a stair on the east
    const pl = [box(11.6, 0.9, 11.6, 0, -0.3, 0, TILE.greyStone), box(10.0, 0.75, 10.0, 0, 0.6, 0, TILE.greyStone), box(8.4, 0.55, 8.4, 0, 1.35, 0, TILE.greyStone)];
    for (let i = 0; i < 7; i++) pl.push(box(0.42, 2.2 - i * 0.3, 3.4, 4.6 + i * 0.42, -0.3, 0, TILE.greyStone));
    const plg = merge(pl); weather(plg, 0, 0.62, 0.82); root.add(mesh(plg, c.mat('greyStone')));
    const Y = 1.9, W = 2.75, DP = 0.62, tp = (k) => rathaPlan(W * k, DP * k, [[0.74, 0.42], [0.34, 1]]);
    const tw = stoneTower({ plan: tp, bada: 5.6, H: 17.3, bhumis: 9, per: 5, curve: 2.0, top: 0.67, tile: TILE.brick, bevel: Q.bevel ? 0.015 : 0 });
    tw.geo.translate(0, Y, 0);
    const topY = Y + tw.top;
    shade(tw.geo, (x, y, z, nx, ny) => { const t = sstep(topY - 6, topY, y), k = lerp(0.68, 1, sstep(Y, Y + 1.4, y)), up = ny > 0.6 ? 1 : 0; return [k * lerp(1, 0.62, Math.min(1, t * 0.8 + up * 0.25)), k * lerp(1, 0.78, Math.min(1, t * 0.6 + up * 0.15)), k * lerp(1, 0.55, Math.min(1, t * 0.8 + up * 0.25))]; });
    root.add(mesh(tw.geo, c.mat('brick')));
    // chaitya-arch (gavaksha) motifs on the central projection of each face
    const arcs = [], darks = [], face = W + DP;
    for (let f = 0; f < 4; f++) {
      const a = f * Math.PI / 2;
      [[Y + 2.6, 1.0, 0.62], [Y + 7.6, tw.kAt(0.1), 0.55], [Y + 10.4, tw.kAt(0.33), 0.5], [Y + 13.0, tw.kAt(0.57), 0.44]].forEach(([y, k, r]) => {
        if (f === 0 && y < Y + 4) return;
        const d = face * k, tor = new THREE.TorusGeometry(r, 0.09, 6, 18, Math.PI);
        const grp = merge([prep(tor, TILE.brick, 1.05), box(0.16, r * 1.1, 0.16, -r, -r * 1.1, 0, 1), box(0.16, r * 1.1, 0.16, r, -r * 1.1, 0, 1)]);
        const dd = prep(new THREE.CircleGeometry(r * 0.82, 16, 0, Math.PI), 1, 0.25);
        [[grp, 0.05], [dd, 0.012]].forEach(([gg, off]) => { gg.rotateY(a + Math.PI / 2); gg.translate(Math.cos(a) * (d + off), y, -Math.sin(a) * (d + off)); });
        arcs.push(grp); darks.push(dd);
      });
    }
    root.add(mesh(merge(arcs), c.mat('brick'))); root.add(mesh(merge(darks), c.mat('dark'), false));
    // doorway on the east
    root.add(mesh(box(0.3, 2.6, 1.25, face + 0.05, Y + 0.35, 0, 1), c.mat('dark'), false));
    root.add(mesh(merge([box(0.4, 3.0, 0.3, face + 0.12, Y + 0.3, 0.78, TILE.greyStone), box(0.4, 3.0, 0.3, face + 0.12, Y + 0.3, -0.78, TILE.greyStone), box(0.42, 0.34, 1.9, face + 0.12, Y + 3.2, 0, TILE.greyStone)]), c.mat('greyStone')));
    // the top is broken off: rough rubble with grass and two small shrubs
    const rr = rng(77), rub = [], kt = tw.k * W * 0.9;
    for (let i = 0; i < 22; i++) rub.push(box(0.4 + rr() * 0.5, 0.15 + rr() * 0.35, 0.3 + rr() * 0.4, (rr() - 0.5) * 2 * kt, topY - 0.1, (rr() - 0.5) * 2 * kt, TILE.brick, 0.7));
    const rg = merge(rub); shade(rg, () => [0.75, 0.85, 0.62]); root.add(mesh(rg, c.mat('brick')));
    const gsave = root.userData.ground; root.userData.ground = () => topY + 0.1;
    grassTufts(root, c, 60, 78, 0, tw.k * W * 0.95);
    forest(root, c, [[0.4, -0.3, 0.22], [-0.8, 0.6, 0.16]], { keepView: true });
    root.userData.ground = gsave;
    // fallen blocks, a street lamp and trees
    const bl = []; for (let i = 0; i < 14; i++) { const a = rr() * 6.28, d = 7 + rr() * 6, x = Math.cos(a) * d, z = Math.sin(a) * d; bl.push(box(0.5 + rr() * 0.6, 0.3 + rr() * 0.25, 0.35 + rr() * 0.3, x, H(x, z) - 0.06, z, TILE.greyStone, 0.8)); }
    root.add(mesh(merge(bl), c.mat('greyStone')));
    lampPost(root, c, 7.5, -6.5, 7, 1, undefined, Math.PI);
    forest(root, c, [[-12, 9, 1.2], [-13, -8, 1.35], [11, 12, 1.1], [15, -2, 1.0], [-4, 15, 1.25]].concat(scatter(Math.round(120 * Q.trees), 71, 20, 160)));
    grassTufts(root, c, 3200, 72, 6.2, 60, (x, z) => !(Math.abs(x) < 6.6 && Math.abs(z) < 6.6) && !(x > 5 && x < 8.2 && Math.abs(z) < 2));
    blob(root, 0, 0.05, 0, 15, 15, 0.3);
    root.userData.focus = { c: [0, 9, 0], r: 14 }; root.userData.shadow = { c: [0, 7, 0], r: 24 };
    return root;
  }
};

M.boudh = {
  title: 'Star-plan temples, Boudh', district: 'Boudh', cam: [1.0, 0.42, 0.62], fog: 0.0024,
  build(c) {
    const root = new THREE.Group(); root.userData.mat = c.mat; const Q = c.Q;
    const H = (x, z) => { let h = baseLand(x, z, 51, 30, 260, 800, 30); h -= 3.2 * sstep(-120, -138, z); h += 3 * sstep(-640, -680, z); return h; };
    world(root, c, { H, size: 1500, groundMat: 'lawn', water: { level: -1.6 }, forest: { n: 500, r0: 130, r1: 900, seed: 8, ok: (x, z) => z > -110 || z < -680 } });
    // paths, hedges and the cream boundary wall
    root.add(mesh(merge([box(21, 0.06, 2.4, 14.5, 0, 0, TILE.pavingCream), box(2.4, 0.06, 22, 5.6, 0, 0, TILE.pavingCream)]), c.mat('pavingCream'), false, true));
    const WX = 25, WZ = 17, WHt = 1.7, wsegs = [[-WX, -WZ, WX, -WZ], [-WX, WZ, WX, WZ], [-WX, -WZ, -WX, WZ], [WX, -WZ, WX, -2.2], [WX, 2.2, WX, WZ]];
    const wall = wsegs.map(([x0, z0, x1, z1]) => box(Math.abs(x1 - x0) + 0.4, WHt, Math.abs(z1 - z0) + 0.4, (x0 + x1) / 2, H((x0 + x1) / 2, (z0 + z1) / 2) - 0.1, (z0 + z1) / 2, TILE.cream));
    [-2.6, 2.6].forEach((z) => wall.push(box(0.9, 2.6, 0.9, WX, -0.1, z, TILE.cream)));
    const wgm = merge(wall); weather(wgm, 0, 0.65); root.add(mesh(wgm, c.mat('cream')));
    root.add(mesh(merge(wsegs.map(([x0, z0, x1, z1]) => box(Math.abs(x1 - x0) + 0.46, 0.14, Math.abs(z1 - z0) + 0.46, (x0 + x1) / 2, WHt - 0.18, (z0 + z1) / 2, TILE.red))), c.mat('red')));
    const hedge = cachedGeo('hedge', () => { const g = new THREE.BoxGeometry(1, 1, 1, 6, 3, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (vnoise(x * 9, y * 9 + z * 9, 4) - 0.5) * 0.07; p.setXYZ(i, x * k, y * k, z * k); } g.translate(0, 0.5, 0); g.computeVertexNormals(); setColor(g, 1); shade(g, (x, y) => 0.55 + 0.45 * y); return g; });
    const hl = [[11.5, 1.7, 13, 0.6, 0.8, 0], [11.5, -1.7, 13, 0.6, 0.8, 0], [7.2, 6, 0.6, 0.6, 9, 0], [7.2, -6, 0.6, 0.6, 9, 0], [-4, 13, 12, 0.5, 0.7, 1], [-4, -13, 12, 0.5, 0.7, 1], [16, 9, 6, 0.45, 2.2, 1], [16, -9, 6, 0.45, 2.2, 1]];
    const him = new THREE.InstancedMesh(hedge, c.mat('leavesB'), hl.length), hc = new THREE.Color();
    hl.forEach(([x, z, w, h, d, yel], i) => { m4.compose(new THREE.Vector3(x, 0, z), q.identity(), new THREE.Vector3(w, h, d)); him.setMatrixAt(i, m4); yel ? hc.setRGB(1.5, 1.25, 0.3) : hc.setRGB(0.9, 1, 0.85); him.setColorAt(i, hc); });
    him.castShadow = him.receiveShadow = true; root.add(him);
    // three shrines on stellate plans, each on its own platform with steps and a porch
    [[-8, 1.0], [0, 1.15], [8, 1.0]].forEach(([z, s]) => {
      const pl = [box(5.2 * s, 0.85, 5.2 * s, 0, -0.05, z, TILE.redAshlar)];
      for (let i = 0; i < 3; i++) pl.push(box(0.4, 0.8 - i * 0.26, 1.7 * s, 2.6 * s + 0.2 + i * 0.4, -0.05, z, TILE.redAshlar));
      const pg = merge(pl); weather(pg, 0, 0.6); root.add(mesh(pg, c.mat('redAshlar')));
      const Y = 0.8, R = 1.55 * s, plan = starPlanFn(R);
      const tw = stoneTower({ plan, bada: 2.3 * s, H: 7.1 * s, bhumis: 6, per: 3, curve: 2.6, top: 0.6, shoulder: 0.12, tile: TILE.redCarved, bevel: Q.bevel ? 0.012 : 0 });
      tw.geo.translate(0, Y, z); weather(tw.geo, Y, 0.66, 0.82); root.add(mesh(tw.geo, c.mat('redCarved')));
      crown(root, 0, Y + tw.top, z, R * tw.k * 1.18, c, { stone: 'redCarved', kalashaMat: 'redCarved', ribs: 36 });
      const fx = R * 1.08;
      const po = [box(1.25 * s, 0.1, 1.9 * s, fx + 0.5 * s, Y, z, TILE.redCarved), box(0.26 * s, 2.0 * s, 0.32 * s, fx + 0.95 * s, Y + 0.1, z + 0.72 * s, TILE.redCarved), box(0.26 * s, 2.0 * s, 0.32 * s, fx + 0.95 * s, Y + 0.1, z - 0.72 * s, TILE.redCarved), box(1.3 * s, 0.32 * s, 1.95 * s, fx + 0.5 * s, Y + 2.1 * s, z, TILE.redCarved)];
      for (let i = 0; i < 3; i++) po.push(box((1.15 - i * 0.25) * s, 0.22 * s, (1.7 - i * 0.4) * s, fx + 0.45 * s, Y + (2.42 + i * 0.22) * s, z, TILE.redCarved));
      po.push(box(1.0 * s, 1.9 * s, 1.5 * s, R * 0.9 + 0.2 * s, Y + 0.1, z, TILE.redCarved));
      const pgo = merge(po); weather(pgo, Y, 0.66); root.add(mesh(pgo, c.mat('redCarved')));
      root.add(mesh(box(0.08, 1.55 * s, 0.85 * s, fx + 0.75 * s, Y + 0.12, z, 1), c.mat('dark'), false));
      blob(root, 0, 0, z, 9 * s, 9 * s, 0.3);
    });
    forest(root, c, [[-20, 13, 1.5], [-21, -12, 1.3], [-12, 15, 1.2], [21, -13, 1.25], [20, 13, 1.1], [-20, 0, 1.0]].concat(scatter(Math.round(80 * Q.trees), 81, 30, 150, (x, z) => z > -112 && !(Math.abs(x) < 26 && Math.abs(z) < 18))));
    grassTufts(root, c, 1400, 82, 26, 90, (x, z) => z > -115 && !(Math.abs(x) < 25.5 && Math.abs(z) < 17.5));
    lampPost(root, c, 22.5, 4.5, 5.5, 1, undefined, Math.PI);
    root.userData.focus = { c: [0, 4.2, 0], r: 15.5 }; root.userData.shadow = { c: [0, 3, 0], r: 26 };
    return root;
  }
};

M.hirakud = {
  title: 'Hirakud Dam', district: 'Sambalpur', cam: [-0.62, 0.36, 1.0], fog: 0.00062,
  build(c) {
    const root = new THREE.Group(); root.userData.mat = c.mat; const Q = c.Q;
    const YR = 46, YD = 54, L = 260, NB = 20, pitch = L / NB;
    const bump = (x, z, cx, cz, h, r) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));
    const H = (x, z) => {
      const far = sstep(900, 2200, Math.hypot(x, z * 0.8));
      if (z < -12) return -16 + Math.pow(fbm(x * 0.003 + 3, z * 0.003, 91, 5), 2.2) * 150 * sstep(250, 700, -z) + far * 110;
      let h = 3.5 + (fbm(x * 0.01, z * 0.01, 92, 4) - 0.5) * 6 + far * 140 + Math.pow(fbm(x * 0.0035, z * 0.0035, 93, 5), 2) * 120 * sstep(500, 1200, Math.hypot(x, z));
      const rc = Math.abs(x - Math.sin(z * 0.004) * 120 * sstep(150, 600, z));
      h -= 7 * sstep(150, 110, rc) * sstep(10, 40, z);
      return h + bump(x, z, 330, 190, 46, 75) + bump(x, z, -330, 190, 40, 70);
    };
    world(root, c, { H, size: 3200, waters: [{ level: YR, mat: 'waterRes', w: 6000, d: 3000, z: -1512 }, { level: 1.0, w: 6000, d: 3000, z: 1520 }], forest: { n: 1500, r0: 160, r1: 1800, seed: 9, min: 2, ok: (x, z, h) => !(z > -12 && z < 160 && Math.abs(x) > 128) && (z > -12 || h > YR + 1) } });
    // concrete spillway: ogee crest and chute, extruded along the dam axis
    const prof = [[-10, -3], [-10, 37], [-9, 39.2], [-7.5, 40], [-5.5, 40.2]];
    for (let z = -4.5; z <= 19; z += 1.5) prof.push([z, 40.2 - Math.pow(z + 5, 1.85) / 11.7]);
    prof.push([22, 3.2], [25, 1.6], [29, 2.0], [33, 4.0], [33.6, 3.6], [33.6, -3]);
    const body = new THREE.ExtrudeGeometry(new THREE.Shape(prof.map(([z, y]) => V2(-z, y))), { depth: L + 6, bevelEnabled: false }); body.translate(0, 0, -(L + 6) / 2); body.rotateY(Math.PI / 2);
    const bg = prep(body, TILE.concrete); shade(bg, (x, y, z, nx, ny) => ny > 0.3 ? 0.82 : 1); root.add(mesh(bg, c.mat('concrete')));
    // piers with rounded noses, hoist houses on top
    const pierProf = [[-15, -3], [-15, YD], [7, YD], [7, 47], [9, 41], [12.5, 33], [16, 24], [19, 13], [22, 6.2], [26, 4.6], [26, -3]];
    const pg = new THREE.ExtrudeGeometry(new THREE.Shape(pierProf.map(([z, y]) => V2(-z, y))), { depth: 3, bevelEnabled: false }); pg.translate(0, 0, -1.5); pg.rotateY(Math.PI / 2);
    const nose = new THREE.CylinderGeometry(1.5, 1.5, YD + 3, 16, 1, false, Math.PI / 2, Math.PI); nose.translate(0, (YD + 3) / 2 - 3, -15);
    const pierG = merge([prep(pg, TILE.concrete), prep(nose, TILE.concrete)]); weather(pierG, 0, 0.75, 0.9);
    const pim = new THREE.InstancedMesh(pierG, c.mat('concrete'), NB + 1);
    for (let i = 0; i <= NB; i++) { m4.makeTranslation(-L / 2 + i * pitch, 0, 0); pim.setMatrixAt(i, m4); }
    pim.castShadow = pim.receiveShadow = true; root.add(pim);
    const him = new THREE.InstancedMesh(cachedGeo('hoist', () => merge([box(3.4, 3.2, 5.2, 0, 0, 0, TILE.concrete), box(3.8, 0.3, 5.6, 0, 3.2, 0, TILE.concrete, 0.55)])), c.mat('cream'), NB + 1);
    for (let i = 0; i <= NB; i++) { m4.makeTranslation(-L / 2 + i * pitch, YD + 1.2, 3.6); him.setMatrixAt(i, m4); }
    him.castShadow = true; root.add(him);
    // road deck, red and white parapet, lamps and the blue gantry crane
    root.add(mesh(merge([box(L + 8, 1.3, 23, 0, YD - 0.1, -4.2, TILE.concrete), box(L + 8, 0.5, 1.2, 0, YD + 1.2, -15.1, TILE.concrete), box(L + 8, 0.5, 1.2, 0, YD + 1.2, 6.7, TILE.concrete)]), c.mat('concrete')));
    root.add(mesh(box(L + 8, 0.06, 11, 0, YD + 1.2, -6, 1), c.mat('asphalt'), false, true));
    const np = Math.round((L + 8) / 1.2) * 2, par = new THREE.InstancedMesh(cachedGeo('pblock', () => box(1.0, 0.85, 0.32, 0, 0, 0, 1)), c.mat('painted'), np), pc = new THREE.Color();
    for (let i = 0; i < np; i++) { const s = i % 2, j = i >> 1; m4.makeTranslation(-(L + 8) / 2 + 0.6 + j * 1.2, YD + 1.7, s ? 6.7 : -15.1); par.setMatrixAt(i, m4); (j % 2) ? pc.setRGB(0.78, 0.14, 0.1) : pc.setRGB(0.92, 0.91, 0.88); par.setColorAt(i, pc); }
    par.castShadow = true; root.add(par);
    for (let i = 1; i < NB; i += 3) lampPost(root, c, -L / 2 + i * pitch, -14.4, 7.5, 1, YD + 1.2, 0);
    root.add(mesh(merge([box(1.0, 9, 1.0, 58, YD + 1.2, -12.5, 1), box(1.0, 9, 1.0, 58, YD + 1.2, 4.5, 1), box(1.0, 9, 1.0, 66, YD + 1.2, -12.5, 1), box(1.0, 9, 1.0, 66, YD + 1.2, 4.5, 1), box(9.2, 1.6, 18.5, 62, YD + 10.2, -4, 1), box(3.5, 2.6, 4, 62, YD + 11.8, -1, 1)]), c.mat('blue')));
    // radial gates: raised in the open bays, closed elsewhere
    const open = [6, 7, 8, 9, 10, 11, 12, 13];
    const gateG = cachedGeo('gate', () => { const g = new THREE.CylinderGeometry(13, 13, pitch - 3.2, 24, 1, true, Math.PI * 0.86, Math.PI * 0.28); g.rotateZ(Math.PI / 2); return prep(g, 1); });
    const gim = new THREE.InstancedMesh(gateG, c.mat('steel'), NB);
    for (let i = 0; i < NB; i++) { m4.makeTranslation(-L / 2 + (i + 0.5) * pitch, 40.5 + (open.includes(i) ? 8 : 0), 6.5); gim.setMatrixAt(i, m4); }
    gim.castShadow = true; root.add(gim);
    // water pouring down the open chutes
    const flowG = cachedGeo('flow', () => {
      const pts = prof.filter(([z]) => z >= -7.5 && z <= 33).map(([z, y]) => [z, y + 0.35]), pos = [], uv = [], col = [], idx = []; let s = 0;
      pts.forEach(([z, y], i) => { if (i) s += Math.hypot(z - pts[i - 1][0], y - pts[i - 1][1]); for (let k = 0; k <= 6; k++) { pos.push((k / 6 - 0.5) * (pitch - 3.1), y, z); uv.push(k / 6 * 1.5, s / 18); col.push(1, 1, 1, i < 2 ? 0.4 : 0.95); } });
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 6; k++) { const a = i * 7 + k, b = a + 7; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals(); return g;
    });
    const fim = new THREE.InstancedMesh(flowG, c.mat('foam'), open.length);
    open.forEach((b, i) => { m4.makeTranslation(-L / 2 + (b + 0.5) * pitch, 0, 0); fim.setMatrixAt(i, m4); }); fim.renderOrder = 2; root.add(fim);
    const ox = -L / 2 + (open[0] + open.length / 2) * pitch;
    // churning water below the spillway
    const tg = new THREE.PlaneGeometry(170, 120, 17, 12); tg.rotateX(-Math.PI / 2); const tpp = tg.attributes.position, tc = new Float32Array(tpp.count * 4);
    for (let i = 0; i < tpp.count; i++) { const x = tpp.getX(i), z = tpp.getZ(i); tc.set([1, 1, 1, sstep(80, 45, Math.abs(x)) * sstep(60, -45, z) * 0.95], i * 4); }
    tg.setAttribute('color', new THREE.BufferAttribute(tc, 4)); const tu = tg.attributes.uv; for (let i = 0; i < tu.count; i++) tu.setXY(i, tu.getX(i) * 4, tu.getY(i) * 3);
    const turb = new THREE.Mesh(tg, c.mat('foam')); turb.position.set(ox, 1.25, 92); turb.renderOrder = 3; turb.userData.noFrame = true; root.add(turb);
    // spray and mist
    const n = Math.round(2600 * Q.spray), sp = new Float32Array(n * 3), seed = new Float32Array(n * 4), r = rng(5);
    for (let i = 0; i < n; i++) { seed[i * 4] = -L / 2 + (open[0] + r() * open.length) * pitch; seed[i * 4 + 1] = r(); seed[i * 4 + 2] = 4 + r() * 6; seed[i * 4 + 3] = 4 + r() * 10; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const spray = new THREE.Points(sg, new THREE.PointsMaterial({ map: softTex(), color: 0xf4f8fa, size: 3.2, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true }));
    spray.frustumCulled = false; spray.userData.noFrame = true; root.add(spray);
    const mists = []; for (let i = 0; i < 9; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: 0xeef3f5, transparent: true, opacity: 0.3, depthWrite: false })); s.position.set(-L / 2 + (open[0] + r() * open.length) * pitch, 8 + r() * 10, 40 + r() * 30); s.scale.set(40, 26, 1); mists.push(s); root.add(s); }
    root.userData.tick = (t) => {
      for (let i = 0; i < n; i++) { const k = (seed[i * 4 + 1] + t * 0.22) % 1, tt = k * 3.2, y = 3.5 + seed[i * 4 + 2] * tt - 2.7 * tt * tt; sp[i * 3] = seed[i * 4] + (seed[((i * 7) % n) * 4 + 1] - 0.5) * 9; sp[i * 3 + 1] = Math.max(1.2, y); sp[i * 3 + 2] = 33 + seed[i * 4 + 3] * tt; }
      sg.attributes.position.needsUpdate = true;
      mists.forEach((s, i) => { s.material.opacity = 0.22 + 0.1 * Math.sin(t * 0.4 + i); });
    };
    // earth dam either side: stone pitching upstream, grassed slope downstream; concrete wing walls
    const upPts = [[-205, -14], [-10, YD + 1], [-4, YD + 1], [-4, -14]], dnPts = [[-4, -14], [-4, YD + 1], [4, YD + 1], [66, 30], [72, 30], [150, -3], [150, -14]];
    const up = new THREE.Shape(upPts.map(([z, y]) => V2(-z, y))), dn = new THREE.Shape(dnPts.map(([z, y]) => V2(-z, y)));
    const xg = (shape, depth, xc) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2); g.translate(xc, 0, 0); return g; };
    [-1, 1].forEach((sgn) => {
      const len = 820, xc = sgn * (L / 2 + 6 + len / 2);
      root.add(mesh(prep(xg(up, len, xc), TILE.rock), c.mat('rock'), false, true));
      const bb = prep(xg(dn, len, xc), TILE.ground); root.add(mesh(bb, c.mat('ground'), false, true));
      root.add(mesh(box(len, 0.06, 7.5, xc, YD + 1, -0.6, 1), c.mat('asphalt'), false, true));
      const wing = merge([prep(xg(up, 6, sgn * (L / 2 + 3)), TILE.concrete), prep(xg(dn, 6, sgn * (L / 2 + 3)), TILE.concrete)]); weather(wing, 0, 0.8, 0.9);
      root.add(mesh(wing, c.mat('concrete')));
    });
    // power house at the toe, observation towers on the hills
    const phY = H(210, 200) - 1;
    root.add(mesh(box(46, 16, 22, 210, phY, 200, TILE.concrete), c.mat('cream')));
    root.add(mesh(box(47, 0.6, 23, 210, phY + 16, 200, 1), c.mat('roofDark')));
    const tower = (x, z, pink) => {
      const y = H(x, z) - 0.5, P = [cyl(2.2, 2.6, 26, 8, x, y, z, TILE.cream), cyl(4.2, 3.4, 1.0, 24, x, y + 26, z, TILE.cream), cyl(4.0, 4.0, 0.6, 24, x, y + 27, z, TILE.cream), cyl(4.0, 4.0, 0.6, 24, x, y + 29.2, z, TILE.cream), cyl(4.4, 4.4, 0.4, 24, x, y + 29.8, z, TILE.cream)];
      const d = lathe([[0, 0], [3.2, 0], [2.6, 1.6], [1.2, 2.8], [0.2, 3.4], [0, 3.6]], 24, TILE.cream, 1, y + 30.2); d.translate(x, 0, z); P.push(d);
      root.add(mesh(merge(P), c.mat(pink ? 'pink' : 'cream')));
      root.add(mesh(cyl(3.9, 3.9, 1.6, 24, x, y + 27.6, z, 1), c.mat('glass')));
    };
    tower(330, 190, false); tower(-330, 190, true);
    farTrees(root, c, scatter(Math.round(360 * Q.trees), 91, 120, 700, (x, z) => z > 160 && H(x, z) > 2.2).concat(scatter(Math.round(160 * Q.trees), 92, 10, 95, (x, z) => H(x, z) > 2.2, 330, 190), scatter(Math.round(120 * Q.trees), 93, 10, 90, (x, z) => H(x, z) > 2.2, -330, 190)).map(([x, z, s]) => [x, z, s * 1.8]));
    root.userData.focus = { c: [0, 26, 14], r: 150 }; root.userData.shadow = { c: [0, 24, 20], r: 200 };
    return root;
  }
};

export const MODELS = M;

/* ===================================================================== sky */
function makeSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSunI: { value: 1 }, uCloud: { value: 0.4 }, uCloudTint: { value: new THREE.Color(1, 1, 1) }, uStars: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uSun, uZen, uHor, uGround, uSunCol, uCloudTint; uniform float uSunI, uCloud, uStars, uTime; varying vec3 vDir;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * n2(p); p = p * 2.03 + 1.7; a *= .5; } return s; }
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 col = mix(uHor, uZen, pow(clamp(h, 0., 1.), .48));
        col = mix(col, uGround, smoothstep(0.0, -0.1, h));
        float sd = max(dot(d, uSun), 0.);
        col += uSunCol * uSunI * (pow(sd, 6.) * .22 + pow(sd, 90.) * .7);
        col += uSunCol * uSunI * smoothstep(.99935, .99965, sd) * 14. * step(-0.02, h);
        if (h > 0. && uCloud > 0.){
          vec2 uv = d.xz / (h + .14) * 1.15 + vec2(uTime * .004, uTime * .0015);
          float c = fbm(uv * 3.2 + fbm(uv * 1.3) * 1.5); c = smoothstep(1.05 - uCloud * 1.1, 1.25 - uCloud * .7, c) * smoothstep(0.02, .3, h);
          vec3 cc = mix(uHor, vec3(1.), .75) * (.9 + .25 * pow(sd, 3.)) * uCloudTint;
          col = mix(col, cc, c * .7);
        }
        if (uStars > 0. && h > 0.){ vec2 g = d.xz / (h + .35) * 260.; float s = h21(floor(g)); col += vec3(step(.9978, s) * uStars * smoothstep(0., .3, h)) * (0.6 + 0.4 * h21(floor(g) + 3.1)); }
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  return { material, mesh: new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), material) };
}
const LOOKS = {
  day: { elev: 50, az: 130, zen: 0x2f6cc0, hor: 0xc4d9e8, ground: 0x9ea295, sunCol: 0xfff1dc, skySun: 1.0, sun: 3.3, cloud: 0.42, cloudTint: 0xffffff, stars: 0, env: 1.0, hemi: 0.22, exp: 1.0, fog: 0xb9cbe0 },
  dusk: { elev: 6, az: 250, zen: 0x22366a, hor: 0xf0975a, ground: 0x5c4c44, sunCol: 0xffa05a, skySun: 1.5, sun: 2.4, cloud: 0.5, cloudTint: 0xffc19a, stars: 0, env: 0.75, hemi: 0.16, exp: 1.1, fog: 0xc89a7e },
  night: { elev: 38, az: 200, zen: 0x040a18, hor: 0x16263c, ground: 0x0a0e14, sunCol: 0xa9bfff, skySun: 0.12, sun: 0.3, cloud: 0.16, cloudTint: 0x39455e, stars: 1, env: 0.6, hemi: 0.06, exp: 1.35, fog: 0x111b2a, lamps: true }
};

/* ================================================================== viewer */
export function createViewer(canvas, { onReady, quality } = {}) {
  let Q = qualityPreset(quality || defaultQuality());
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Q.pixelRatio);
  renderer.shadowMap.enabled = Q.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 9000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.485;
  controls.autoRotate = true; controls.autoRotateSpeed = 0.5;
  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x6b5a3a, 0.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; scene.add(sun, sun.target);
  const sky = makeSky(); sky.mesh.frustumCulled = false; sky.mesh.renderOrder = -10; scene.add(sky.mesh);
  const skyScene = new THREE.Scene(); skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), sky.material));
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;
  let mat = makeMatCache(Q), current = null, currentId = null, lookName = 'day', composer = null, lights = [];
  const sunDir = new THREE.Vector3();

  function updateEnv() { const old = envRT; envRT = pmrem.fromScene(skyScene, 0.03); scene.environment = envRT.texture; if (old) old.dispose(); }
  function setLook(name) {
    lookName = LOOKS[name] ? name : 'day'; const l = LOOKS[lookName], u = sky.material.uniforms;
    const e = THREE.MathUtils.degToRad(l.elev), a = THREE.MathUtils.degToRad(l.az);
    sunDir.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    u.uSun.value.copy(sunDir); u.uZen.value.set(l.zen); u.uHor.value.set(l.hor); u.uGround.value.set(l.ground); u.uSunCol.value.set(l.sunCol); u.uSunI.value = l.skySun;
    u.uCloud.value = l.cloud; u.uCloudTint.value.set(l.cloudTint); u.uStars.value = l.stars;
    sun.color.set(l.sunCol); sun.intensity = l.sun; hemi.intensity = l.hemi; renderer.toneMappingExposure = l.exp; scene.environmentIntensity = l.env;
    if (current) applyFog();
    updateEnv(); placeSun(); applyLamps(); setupComposer();
  }
  function applyFog() { scene.fog = new THREE.FogExp2(LOOKS[lookName].fog, (M[currentId] && M[currentId].fog) || 0.003); }
  function placeSun() {
    const sh = (current && current.userData.shadow) || { c: [0, 0, 0], r: 30 }, c = new THREE.Vector3(...sh.c), r = sh.r;
    sun.target.position.copy(c); sun.position.copy(c).addScaledVector(sunDir, r * 2.5);
    const sc = sun.shadow.camera; sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.near = r * 0.3; sc.far = r * 5; sc.updateProjectionMatrix();
    sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02 * r / 25; sun.castShadow = Q.shadows;
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  function applyLamps() {
    lights.forEach((l) => scene.remove(l)); lights = [];
    const on = !!LOOKS[lookName].lamps;
    mat('bulb').emissiveIntensity = on ? 4 : 0;
    if (!current) return;
    const big = current.userData.focus.r > 60;
    (current.userData.lamps || []).forEach((p, i) => {
      const b = new THREE.Mesh(cachedGeo('bulbG', () => new THREE.SphereGeometry(0.14, 12, 8)), mat('bulb')); b.position.set(...p); b.scale.setScalar(big ? 3 : 1); lights.push(b); scene.add(b);
      if (on && i < 5) { const L = new THREE.PointLight(0xffb866, big ? 1500 : 60, big ? 110 : 26, 2); L.position.set(p[0], p[1] - 0.2, p[2]); lights.push(L); scene.add(L); }
    });
  }
  function setupComposer() {
    const want = Q.bloom && lookName === 'night';
    if (!want) { if (composer) { composer.dispose && composer.dispose(); composer = null; } return; }
    if (composer) return;
    composer = new EffectComposer(renderer); composer.setPixelRatio(Q.pixelRatio);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.5, 0.82));
    composer.addPass(new OutputPass()); resize();
  }
  function show(id) {
    const def = M[id]; if (!def) return;
    if (current) { scene.remove(current); dispose(current); }
    currentId = id; current = def.build({ Q, mat, look: lookName, cam: def.cam }); scene.add(current);
    applyFog(); placeSun(); applyLamps(); frame(def);
  }
  function frame(def) {
    const f = current.userData.focus, c = new THREE.Vector3(...f.c), dir = new THREE.Vector3(...def.cam).normalize();
    const vfov = THREE.MathUtils.degToRad(camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = f.r / Math.sin(Math.min(vfov, hfov) / 2) * (def.zoom || 0.95);
    controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, dist);
    camera.near = Math.max(0.1, f.r * 0.012); camera.far = 9000; camera.updateProjectionMatrix();
    controls.minDistance = f.r * 0.45; controls.maxDistance = f.r * 4.5; controls.update();
  }
  function reset() { if (currentId) frame(M[currentId]); }
  function dispose(obj) { obj.traverse((o) => { if (o.geometry && !isCached(o.geometry)) o.geometry.dispose(); if (o.isMesh && o.material && o.material.isMeshBasicMaterial) o.material.dispose(); }); }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (composer) composer.setSize(w, h);
  }
  function setQuality(level) {
    if (!QUALITY_LEVELS.includes(level)) return;
    try { localStorage.setItem(Q_KEY, level); } catch (e) {}
    Q = qualityPreset(level);
    renderer.setPixelRatio(Q.pixelRatio); renderer.shadowMap.enabled = Q.shadows;
    if (current) { scene.remove(current); dispose(current); current = null; }
    lights.forEach((l) => scene.remove(l)); lights = [];
    mat.dispose(); disposeTextures();
    GEO.forEach((g) => { if (g.isBufferGeometry) g.dispose(); else { g.trunk && g.trunk.dispose(); g.crown && g.crown.dispose(); } }); GEO.clear();
    mat = makeMatCache(Q); if (composer) { composer.dispose && composer.dispose(); composer = null; }
    resize(); if (currentId) show(currentId); setupComposer();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  let raf = 0, visible = true; const clock = new THREE.Clock();
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.01 }); io.observe(canvas);
  function render() { if (composer) composer.render(); else renderer.render(scene, camera); }
  function step(t) {
    controls.update(); sky.mesh.position.copy(camera.position); sky.material.uniforms.uTime.value = t;
    if (current) {
      if (current.userData.tick) current.userData.tick(t);
      (current.userData.flags || []).forEach((cl) => { const p = cl.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(t * 4 + x * 5) * 0.09 * x); } p.needsUpdate = true; });
    }
    mat.all().forEach((m) => { if (m.userData.water) m.normalMap.offset.set(t * 0.006, t * 0.011); else if (m.userData.flow) m.map.offset.y = -t * 0.9; });
  }
  function loop() { raf = requestAnimationFrame(loop); if (!visible || document.hidden) return; step(clock.getElapsedTime()); render(); }
  setLook('day'); resize(); loop();
  onReady && onReady();
  return {
    show, reset, setLook, setQuality,
    get quality() { return Q.level; },
    setAutoRotate(v) { controls.autoRotate = v; },
    get autoRotate() { return controls.autoRotate; },
    snapshot() { step(clock.getElapsedTime()); render(); return canvas.toDataURL('image/png'); },
    _debug: { scene, camera, renderer, controls, step, render },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose(); if (current) dispose(current); mat.dispose(); if (envRT) envRT.dispose(); pmrem.dispose(); if (composer && composer.dispose) composer.dispose(); renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); }
  };
}
