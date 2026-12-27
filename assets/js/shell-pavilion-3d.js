/* Cultural Shell Pavilion — Rich Atmospheric 3D Scene (three.js r170)
 *
 * Combines:
 *  - Procedural PBR textures (brushed metallic cladding, stucco, terracotta tiles,
 *    grid stone paving, asphalt, tram livery, wood bark, grass, windows)
 *  - Parametric biomorphic brushed-silver shell pavilion with cantilevered glass foyer,
 *    visible interior slabs, staircases, mullions, skylights and strolling visitors
 *  - Historic cream-and-terracotta neoclassical wings with fluted colonnade, parapet
 *    statues, raised fly-tower, skylights and fountain plaza
 *  - Diagonal tram avenue with articulated moving trams, bus/cars, shelter & modern blocks
 *  - Alpha-cut instanced foliage (broadleaf canopies, conifers, shrubs, grass tufts)
 *    with per-instance colour variation and vertex-shader wind sway
 *  - PCFSoft soft shadows with tight architectural frustum
 *  - Real-time planar reflections (off-screen virtual camera + oblique clip plane +
 *    Fresnel-blended animated ripple GLSL water shader) on front, rear & fountain basins
 *  - Volumetric fog (FogExp2 + drifting fBm ground mist + diagonal Mie sun shafts)
 *  - ACES Filmic emissive bloom via EffectComposer / UnrealBloomPass / OutputPass
 *  - Quality tiers (High / Medium / Low for phones) + Lighting presets + Camera views + 4K PNG
 *
 * Usage (inside Koshal-State or any page with the three.js importmap):
 *   import { mountShellPavilion } from './assets/js/shell-pavilion-3d.js';
 *   const ctrl = mountShellPavilion(containerEl, { quality: 'high', lighting: 'morning' });
 *   // ctrl.dispose();
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from 'three/addons/postfx.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function fbm(x, y, oct = 4) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * noise2(x * f, y * f); f *= 2.02; a *= 0.5; }
  return v;
}

/* ================================================================ 1. PROCEDURAL TEXTURES */

function makeCanvasTex(w, h, draw, { repeat = [1, 1], srgb = true, anisotropy = 4, clampEdges = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = clampEdges ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

function createTextures(cityOnly=false) {
  const disposables = [];
  const track = (t) => { disposables.push(t); return t; };

  /* Iridescent mother-of-pearl pink-peach scallop shell (albedo + bump + roughness) */
  const shellColor = track(makeCanvasTex(512, 512, (g, w, h) => {
    const img = g.createImageData(w, h);
    // u = radial (0 = narrow hinge, 1 = broad scalloped outer rim), v = across 11 ribs
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const ribWave = Math.cos((v - 0.5) * TAU * 11.0);
      const ribCrest = Math.pow(Math.max(0, 0.5 + 0.5 * ribWave), 0.72);
      const valley = 1.0 - ribCrest;
      // Warm peach-apricot outer ribs, rose-pink central ribs, creamy ivory crest highlights
      const centerPink = Math.exp(-Math.pow((v - 0.44) / 0.34, 2));
      const rightPeach = smoothstep(0.45, 0.96, v);
      const leftIvory = smoothstep(0.42, 0.04, v);
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        // 5 concentric pearl growth-ring bands arcing gently across the fan
        const bandPos = u * 5.2 + 0.12 * Math.sin(v * Math.PI * 11.0);
        const bandFrac = bandPos - Math.floor(bandPos);
        const terrace = smoothstep(0.76, 0.92, bandFrac) * (1.0 - smoothstep(0.92, 1.0, bandFrac));
        const microStr = Math.sin(v * TAU * 132.0) * 0.025 + (hash2(x * 0.7, y * 0.7) - 0.5) * 0.02;

        // Base creamy ivory-pearl highlight
        let r = 255, gr = 236, b = 228;
        // Rich soft rose-pink across central fan (matching reference shell!)
        r = lerp(r, 224, centerPink * (0.38 + 0.44 * valley));
        gr = lerp(gr, 122, centerPink * (0.36 + 0.52 * valley));
        b = lerp(b, 148, centerPink * (0.32 + 0.46 * valley));
        // Warm apricot-peach toward right & outer edges
        const peachAmt = rightPeach * (0.48 + 0.44 * u) + smoothstep(0.68, 1.0, u) * 0.28;
        r = lerp(r, 226, clamp(peachAmt * 0.90, 0, 0.92));
        gr = lerp(gr, 148, clamp(peachAmt * 0.90, 0, 0.92));
        b = lerp(b, 102, clamp(peachAmt * 0.90, 0, 0.92));
        // Soft luminous ivory glint along left flank and rib crests
        r = lerp(r, 255, ribCrest * 0.42 + leftIvory * 0.22);
        gr = lerp(gr, 244, ribCrest * 0.40 + leftIvory * 0.20);
        b = lerp(b, 236, ribCrest * 0.34 + leftIvory * 0.18);
        // Subtle darker rosy-bronze crease inside rib valleys & growth-ring steps
        const darken = valley * 0.18 + terrace * 0.16 + (1.0 - smoothstep(0.0, 0.16, u)) * 0.08;
        r = clamp(Math.round((r * (1.0 - darken * 0.72) + microStr * 180)), 135, 255);
        gr = clamp(Math.round((gr * (1.0 - darken * 1.18) + microStr * 160)), 92, 255);
        b = clamp(Math.round((b * (1.0 - darken * 1.12) + microStr * 150)), 80, 255);

        const idx = (y * w + x) * 4;
        img.data[idx] = r; img.data[idx + 1] = gr; img.data[idx + 2] = b; img.data[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { repeat: [1, 1], clampEdges: true, anisotropy: 8 }));

  const shellBump = track(makeCanvasTex(512, 512, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const rib = Math.pow(Math.max(0, 0.5 + 0.5 * Math.cos((v - 0.5) * TAU * 11.0)), 0.7);
      const stria = Math.sin(v * TAU * 120.0) * 0.04;
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        const bp = u * 5.2;
        const frac = bp - Math.floor(bp);
        const ledge = smoothstep(0.0, 0.14, frac) * (1.0 - smoothstep(0.84, 1.0, frac));
        const val = clamp(Math.round((rib * 0.62 + ledge * 0.28 + stria + 0.10) * 255), 0, 255);
        const idx = (y * w + x) * 4;
        img.data[idx] = val; img.data[idx + 1] = val; img.data[idx + 2] = val; img.data[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { repeat: [1, 1], clampEdges: true, srgb: false, anisotropy: 8 }));

  const shellRough = track(makeCanvasTex(512, 512, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const rib = Math.pow(Math.max(0, 0.5 + 0.5 * Math.cos((v - 0.5) * TAU * 11.0)), 0.75);
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        const bp = u * 5.2;
        const frac = bp - Math.floor(bp);
        const stepRough = smoothstep(0.78, 0.94, frac) * 0.18;
        // Glossy pearl crests (low roughness ~0.16), slightly satin valleys (~0.34)
        const val = clamp(Math.round(lerp(88, 36, rib) + stepRough * 255), 26, 130);
        const idx = (y * w + x) * 4;
        img.data[idx] = val; img.data[idx + 1] = val; img.data[idx + 2] = val; img.data[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { repeat: [1, 1], clampEdges: true, srgb: false, anisotropy: 8 }));

  /* Cream neoclassical stucco */
  const stuccoColor = track(makeCanvasTex(256, 256, (g, w, h) => {
    const r = makeRng(201);
    g.fillStyle = '#e7d9b6';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      const l = r() > 0.5 ? 255 : 120;
      g.fillStyle = `rgba(${l},${l - 12},${l - 34},${r() * 0.08})`;
      g.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 4);
    }
    g.strokeStyle = 'rgba(130,108,76,0.14)';
    g.lineWidth = 1;
    for (let y = 0; y < h; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
  }, { repeat: [3, 2] }));

  const stuccoBump = track(makeCanvasTex(256, 256, (g, w, h) => {
    const r = makeRng(202);
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) {
      const v = Math.round(108 + r() * 40);
      g.fillStyle = `rgba(${v},${v},${v},0.35)`;
      g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3);
    }
  }, { repeat: [3, 2], srgb: false }));

  /* Terracotta roof tiles */
  const roofColor = track(makeCanvasTex(256, 256, (g, w, h) => {
    const r = makeRng(301);
    g.fillStyle = '#9c4b39';
    g.fillRect(0, 0, w, h);
    const th = 16, tw = 16;
    for (let y = 0; y < h; y += th) {
      const off = ((y / th) % 2) * (tw / 2);
      for (let x = -tw; x < w + tw; x += tw) {
        const rr = clamp(Math.round(148 + (r() - 0.5) * 32), 115, 178);
        const gg = clamp(Math.round(72 + (r() - 0.5) * 18), 52, 92);
        const bb = clamp(Math.round(54 + (r() - 0.5) * 14), 38, 70);
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
        g.fillRect(x + off + 0.5, y + 0.5, tw - 1, th - 1);
        g.fillStyle = 'rgba(40,12,6,0.28)';
        g.fillRect(x + off, y + th - 2.5, tw, 2.5);
        g.fillStyle = 'rgba(255,215,180,0.08)';
        g.fillRect(x + off, y, tw, 2);
      }
    }
  }, { repeat: [6, 5], anisotropy: 8 }));

  const roofBump = track(makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#707070'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      const gr = g.createLinearGradient(0, y, 0, y + 16);
      gr.addColorStop(0, '#c8c8c8'); gr.addColorStop(0.85, '#686868'); gr.addColorStop(1, '#202020');
      g.fillStyle = gr; g.fillRect(0, y, w, 16);
      const off = ((y / 16) % 2) * 8;
      g.strokeStyle = '#383838';
      for (let x = off; x < w; x += 16) {
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke();
      }
    }
  }, { repeat: [6, 5], srgb: false, anisotropy: 8 }));

  /* Plaza stone grid paving (matches diamond/square grid forecourt in reference) */
  const plazaColor = cityOnly?null:track(makeCanvasTex(512, 512, (g, w, h) => {
    const r = makeRng(401);
    g.fillStyle = '#b4b1aa'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) {
      for (let x = 0; x < w; x += 64) {
        const v = Math.round(168 + (r() - 0.5) * 18);
        g.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
        g.fillRect(x + 1, y + 1, 62, 62);
        // subtle framed square inlay every cell
        g.strokeStyle = 'rgba(72,68,62,0.42)';
        g.lineWidth = 3;
        g.strokeRect(x + 12, y + 12, 40, 40);
      }
    }
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(${r() > 0.5 ? 255 : 40},${r() > 0.5 ? 255 : 40},${r() > 0.5 ? 255 : 40},${r() * 0.06})`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
  }, { repeat: [5, 5], anisotropy: 8 }));

  const plazaBump = cityOnly?null:track(makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#909090'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#383838'; g.lineWidth = 2;
    for (let y = 0; y < h; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      g.beginPath(); g.moveTo(y, 0); g.lineTo(y, h); g.stroke();
    }
  }, { repeat: [10, 10], srgb: false }));

  /* Ground grass / park floor */
  const grassColor = cityOnly?null:track(makeCanvasTex(512, 512, (g, w, h) => {
    const r = makeRng(501);
    g.fillStyle = '#506c38'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const x = r() * w, y = r() * h, rad = 1 + r() * 4;
      const pick = r();
      g.fillStyle = pick < 0.35
        ? `rgba(60,86,38,${0.18 + r() * 0.2})`
        : pick < 0.72
          ? `rgba(98,128,54,${0.14 + r() * 0.16})`
          : `rgba(128,148,68,${0.1 + r() * 0.12})`;
      g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
  }, { repeat: [14, 14] }));

  /* Asphalt road */
  const roadColor = cityOnly?null:track(makeCanvasTex(512, 256, (g, w, h) => {
    const r = makeRng(601);
    g.fillStyle = '#55585c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8000; i++) {
      const v = Math.round(70 + r() * 48);
      g.fillStyle = `rgba(${v},${v},${v + 2},${0.25})`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    // subtle tire wear bands
    g.fillStyle = 'rgba(28,30,32,0.18)';
    g.fillRect(0, h * 0.2, w, h * 0.12);
    g.fillRect(0, h * 0.68, w, h * 0.12);
    // dashed lane lines
    g.fillStyle = 'rgba(235,232,220,0.72)';
    for (let x = 0; x < w; x += 64) g.fillRect(x, h * 0.49, 32, 3);
  }, { repeat: [10, 1], anisotropy: 8 }));

  /* Slate mansard roof */
  const slateColor = cityOnly?null:track(makeCanvasTex(256, 256, (g, w, h) => {
    const r = makeRng(701);
    g.fillStyle = '#474c54'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      const off = ((y / 16) % 2) * 12;
      for (let x = -12; x < w + 12; x += 24) {
        const v = Math.round(64 + (r() - 0.5) * 20);
        g.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
        g.fillRect(x + off, y, 23, 15);
      }
    }
  }, { repeat: [5, 3] }));

  /* Modern office window strip texture (albedo + emissive night map!) */
  const officeWin = cityOnly?null:track(makeCanvasTex(512, 256, (g, w, h) => {
    const r = makeRng(801);
    g.fillStyle = '#dcdad2'; g.fillRect(0, 0, w, h);
    const floors = 6, fh = h / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      g.fillStyle = '#2d3b43';
      g.fillRect(0, y + 7, w, fh - 16);
      for (let x = 0; x < w; x += 28) {
        const tone = r();
        g.fillStyle = tone > 0.72 ? '#4d6572' : tone > 0.35 ? '#354852' : '#24323a';
        g.fillRect(x + 2, y + 8, 24, fh - 18);
      }
      // balcony edge highlight
      g.fillStyle = '#f0eee6';
      g.fillRect(0, y, w, 6);
      g.fillStyle = '#a8a69d';
      g.fillRect(0, y + 6, w, 2);
    }
  }, { repeat: [3, 1] }));

  const officeWinEmit = cityOnly?null:track(makeCanvasTex(512, 256, (g, w, h) => {
    const r = makeRng(802);
    g.fillStyle = '#000000'; g.fillRect(0, 0, w, h);
    const floors = 6, fh = h / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      for (let x = 0; x < w; x += 28) {
        const lit = r();
        if (lit > 0.48) {
          g.fillStyle = lit > 0.8 ? '#ffd699' : '#e6f0ff';
          g.fillRect(x + 4, y + 10, 20, fh - 22);
        }
      }
    }
  }, { repeat: [3, 1] }));

  /* Historic cream window grid texture */
  const histWin = track(makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e7d9b6'; g.fillRect(0, 0, w, h);
    const cols = 4, rows = 3, cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 14, y = r * rh + 14, ww = cw - 28, hh = rh - 28;
        g.fillStyle = '#cbb890'; g.fillRect(x - 3, y - 3, ww + 6, hh + 6);
        g.fillStyle = '#2c3438'; g.fillRect(x, y, ww, hh);
        g.fillStyle = '#dcd4be';
        g.fillRect(x + ww / 2 - 1.5, y, 3, hh);
        g.fillRect(x, y + hh / 2 - 1.5, ww, 3);
      }
    }
  }, { repeat: [1, 1] }));

  const histWinEmit = track(makeCanvasTex(256, 256, (g, w, h) => {
    const rnd = makeRng(803);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const cols = 4, rows = 3, cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rnd() > 0.42) {
          const x = c * cw + 16, y = r * rh + 16, ww = cw - 32, hh = rh - 32;
          g.fillStyle = '#ffcb7d'; g.fillRect(x, y, ww, hh);
          g.fillStyle = '#18100a';
          g.fillRect(x + ww / 2 - 1.5, y, 3, hh);
          g.fillRect(x, y + hh / 2 - 1.5, ww, 3);
        }
      }
    }
  }, { repeat: [1, 1] }));

  /* Alpha-cut broadleaf cluster sprite (crisp individual leaves, zero blobs!) */
  const leafAlpha = cityOnly?null:track(makeCanvasTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const r = makeRng(901);
    const drawLeaf = (cx, cy, ang, len, wid, shade) => {
      g.save();
      g.translate(cx, cy);
      g.rotate(ang);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(len * 0.25, -wid * 0.85, len * 0.72, -wid * 0.7, len, 0);
      g.bezierCurveTo(len * 0.72, wid * 0.7, len * 0.25, wid * 0.85, 0, 0);
      const R = Math.round(78 + shade * 48);
      const G = Math.round(112 + shade * 58);
      const B = Math.round(44 + shade * 28);
      g.fillStyle = `rgb(${R},${G},${B})`;
      g.fill();
      g.strokeStyle = `rgba(${R - 20},${G - 22},${B - 14},0.55)`;
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.88, 0); g.stroke();
      g.restore();
    };
    // radiating twig structure
    const cx = w * 0.5, cy = h * 0.5;
    g.strokeStyle = '#3f4a2a'; g.lineWidth = 4;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + (r() - 0.5) * 0.35;
      const dist = 95 + r() * 80;
      g.beginPath(); g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist); g.stroke();
    }
    for (let i = 0; i < 120; i++) {
      const rad = Math.sqrt(r()) * 195;
      const a = r() * TAU;
      const lx = cx + Math.cos(a) * rad;
      const ly = cy + Math.sin(a) * rad;
      const ang = a + (r() - 0.5) * 1.4;
      const len = 34 + r() * 38;
      const wid = len * (0.42 + r() * 0.2);
      const shade = clamp(0.15 + (1 - ly / h) * 0.65 + (r() - 0.5) * 0.25, 0, 1);
      drawLeaf(lx, ly, ang, len, wid, shade);
    }
  }, { clampEdges: true, anisotropy: 4 }));

  /* Alpha-cut conifer bough sprite */
  const pineAlpha = cityOnly?null:track(makeCanvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const r = makeRng(902);
    const cx = w * 0.5, cy = h * 0.92;
    for (let i = 0; i < 140; i++) {
      const t = r();
      const y = lerp(h * 0.08, cy, t);
      const spread = (t * 0.92 + 0.08) * w * 0.44;
      const x = cx + (r() - 0.5) * 2 * spread;
      const len = 18 + r() * 24;
      const ang = Math.atan2(y - (cy - 40), x - cx) + (r() - 0.5) * 0.7;
      const shade = clamp(1 - t * 0.55 + (r() - 0.5) * 0.2, 0.1, 1);
      g.save();
      g.translate(x, y); g.rotate(ang);
      g.strokeStyle = `rgb(${Math.round(38 + shade * 38)},${Math.round(68 + shade * 52)},${Math.round(34 + shade * 24)})`;
      g.lineWidth = 4 + r() * 4;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke();
      g.restore();
    }
  }, { clampEdges: true }));

  /* Bark */
  const barkColor = cityOnly?null:track(makeCanvasTex(128, 256, (g, w, h) => {
    const r = makeRng(903);
    g.fillStyle = '#4e3c2d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(92,74,56,0.4)' : 'rgba(32,24,16,0.45)';
      g.fillRect(r() * w, r() * h, 2 + r() * 4, 14 + r() * 34);
    }
  }, { repeat: [1, 2] }));

  /* Soft radial mist puff for volumetric fog layers */
  const mistTex = cityOnly?null:track(makeCanvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x / w - 0.5) * 2, dy = (y / h - 0.5) * 2;
        const rad = Math.hypot(dx, dy);
        const mask = smoothstep(1.0, 0.15, rad);
        const n = fbm(x * 0.022 + 3.1, y * 0.022 + 1.7, 4);
        const alpha = clamp(mask * n * 1.15, 0, 1);
        const idx = (y * w + x) * 4;
        img.data[idx] = 240; img.data[idx + 1] = 246; img.data[idx + 2] = 250;
        img.data[idx + 3] = Math.round(alpha * 255);
      }
    }
    g.putImageData(img, 0, 0);
  }, { clampEdges: true, srgb: false }));

  /* Gravel park path */
  const pathColor = cityOnly?null:track(makeCanvasTex(256, 256, (g, w, h) => {
    const r = makeRng(904);
    g.fillStyle = '#9ea09b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4500; i++) {
      const v = Math.round(132 + r() * 58);
      g.fillStyle = `rgba(${v},${v - 2},${v - 4},0.35)`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
  }, { repeat: [6, 2] }));

  return {
    shellColor, shellBump, shellRough,
    stuccoColor, stuccoBump,
    roofColor, roofBump,
    plazaColor, plazaBump,
    grassColor, roadColor, slateColor,
    officeWin, officeWinEmit,
    histWin, histWinEmit,
    leafAlpha, pineAlpha, barkColor,
    mistTex, pathColor,
    dispose: () => disposables.forEach((t) => t.dispose())
  };
}

/* ================================================================ 2. SKY DOME + PMREM ENV */

function createSkyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#4a7eb0') },
      uHorizon: { value: new THREE.Color('#dce8ef') },
      uGround: { value: new THREE.Color('#5a6d49') },
      uSunDir: { value: new THREE.Vector3(-0.68, 0.56, -0.47).normalize() },
      uSunColor: { value: new THREE.Color('#fff1cf') },
      uSunPower: { value: 1.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHorizon, uGround, uSunDir, uSunColor;
      uniform float uSunPower;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 10.0) * 0.22 + pow(sd, 220.0) * 1.15) * uSunPower;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

function buildEnvMap(renderer, skyMat) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMat.clone());
  envScene.add(envSky);
  // Park & plaza bounce accents so brushed silver shell gets lush natural reflections
  const bounce = new THREE.Mesh(
    new THREE.CircleGeometry(46, 24),
    new THREE.MeshBasicMaterial({ color: '#4c653e', side: THREE.DoubleSide })
  );
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = -2;
  envScene.add(bounce);
  const brightCard = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff5dc').multiplyScalar(2.1), side: THREE.DoubleSide })
  );
  brightCard.position.copy(skyMat.uniforms.uSunDir.value).multiplyScalar(38);
  brightCard.lookAt(0, 0, 0);
  envScene.add(brightCard);
  const rt = pmrem.fromScene(envScene, 0.04);
  envSky.geometry.dispose(); envSky.material.dispose();
  bounce.geometry.dispose(); bounce.material.dispose();
  brightCard.geometry.dispose(); brightCard.material.dispose();
  pmrem.dispose();
  return rt;
}

/* ================================================================ 3. BIOMORPHIC SILVER SHELL PAVILION */

function buildShellGeometry() {
  /* Iridescent 11-ribbed scallop seashell pavilion matching the user's reference:
   *  - Narrow rounded hinge/umbo hovering right over the cantilevered glass foyer
   *  - 11 pronounced radiating fluted ribs with scalloped wavy outer edge
   *  - 5 concentric terraced pearl growth bands arching across the fan
   *  - Solid dorsal + ventral shell surfaces bridged smoothly along the scalloped rim
   */
  const RIBS = 11;
  const uSeg = 56;
  const vSeg = 132;
  const maxTheta = 1.04; // ~119 deg classic scallop fan opening
  const maxRadius = 30.0;

  const evalShellPoint = (u, v, layerOffset = 0) => {
    const theta = (v - 0.5) * 2.0 * maxTheta;
    // Center rib slightly longer & wider, classic scallop silhouette
    const fanOutline = 0.72 + 0.28 * Math.pow(Math.max(0, Math.cos(theta * 0.96)), 0.72);
    // Wavy scalloped outer margin matching the 11 ribs
    const ribCos = Math.cos((v - 0.5) * TAU * RIBS);
    const ribProfile = Math.pow(Math.max(0, 0.5 + 0.5 * ribCos), 0.72);
    const edgeScallop = 1.0 + smoothstep(0.55, 1.0, u) * (ribProfile * 0.09 - 0.03);
    const r = lerp(2.6, maxRadius * fanOutline * edgeScallop, Math.pow(u, 0.95));

    // Local shell space: hinge at (0,0,0), fan sweeps toward -Z (back-left when rotated)
    const lx = Math.sin(theta) * r;
    const lz = -Math.cos(theta) * r;

    // Monumental convex vault crest arching up over the park courtyard & dipping gently at rim
    const archU = Math.sin(Math.pow(u, 0.76) * Math.PI * 0.92);
    const domeAcross = Math.pow(Math.max(0, Math.cos((theta / maxTheta) * Math.PI * 0.48)), 0.72);
    const baseHeight = lerp(4.8, 1.6, smoothstep(0.0, 1.0, u));
    const vaultY = baseHeight + archU * (17.2 * (0.45 + 0.55 * domeAcross));

    // Pronounced radiating fluted ribs (deeper & prouder toward the outer fan)
    const ribAmp = lerp(0.28, 2.35, smoothstep(0.06, 0.85, u)) * (0.65 + 0.35 * domeAcross);
    const fluteY = (ribProfile - 0.35) * ribAmp;

    // 5 subtle terraced concentric pearl growth rings curving across the fan
    const bandPos = u * 5.2 + 0.08 * ribProfile;
    const frac = bandPos - Math.floor(bandPos);
    const growthRing = (smoothstep(0.0, 0.22, frac) * 0.28 - smoothstep(0.76, 0.96, frac) * 0.32) * smoothstep(0.14, 0.85, u);

    // Slight radial thickness bulge along ribs so shell reads solid & sculptural
    const shellThick = lerp(1.15, 0.65, smoothstep(0.1, 1.0, u)) + ribProfile * 0.45;
    const y = vaultY + fluteY + growthRing + layerOffset * shellThick;
    return new THREE.Vector3(lx, y, lz);
  };

  const positions = [];
  const uvs = [];
  const indices = [];
  const stride = vSeg + 1;

  // Upper dorsal surface (layer = 0)
  for (let i = 0; i <= uSeg; i++) {
    const u = i / uSeg;
    for (let j = 0; j <= vSeg; j++) {
      const v = j / vSeg;
      const p = evalShellPoint(u, v, 0);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }
  const bottomOffset = positions.length / 3;
  // Lower ventral surface (layer = -1)
  for (let i = 0; i <= uSeg; i++) {
    const u = i / uSeg;
    for (let j = 0; j <= vSeg; j++) {
      const v = j / vSeg;
      const p = evalShellPoint(u, v, -1.0);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  // Top surface triangles (+Y outward normal)
  for (let i = 0; i < uSeg; i++) {
    for (let j = 0; j < vSeg; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, b, d, c);
    }
  }
  // Bottom surface triangles (-Y outward normal)
  for (let i = 0; i < uSeg; i++) {
    for (let j = 0; j < vSeg; j++) {
      const a = bottomOffset + i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  // Stitch scalloped outer rim (i = uSeg), hinge edge (i = 0), and side edges (j = 0, vSeg)
  for (let j = 0; j < vSeg; j++) {
    const t0 = uSeg * stride + j, t1 = t0 + 1;
    const b0 = bottomOffset + t0, b1 = b0 + 1;
    indices.push(t0, t1, b0, b0, t1, b1);

    const ht0 = j, ht1 = j + 1;
    const hb0 = bottomOffset + ht0, hb1 = hb0 + 1;
    indices.push(ht0, hb0, ht1, ht1, hb0, hb1);
  }
  for (let i = 0; i < uSeg; i++) {
    const lt0 = i * stride, lt1 = (i + 1) * stride;
    const lb0 = bottomOffset + lt0, lb1 = bottomOffset + lt1;
    indices.push(lt0, lt1, lb0, lb0, lt1, lb1);

    const rt0 = i * stride + vSeg, rt1 = (i + 1) * stride + vSeg;
    const rb0 = bottomOffset + rt0, rb1 = bottomOffset + rt1;
    indices.push(rt0, rb0, rt1, rt1, rb0, rb1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, evalShellPoint, RIBS };
}

function buildAuricleGeometry(side = 1) {
  /* Compact sculpted hinge ear-wings tucked symmetrically beside the narrow umbo */
  const geo = new THREE.BoxGeometry(3.8, 1.35, 3.6, 4, 2, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Taper slightly outward & round top corners like a scallop shell auricle
    const t = clamp((x * side + 1.9) / 3.8, 0, 1);
    const flute = Math.sin(z * 2.2) * 0.14 * t;
    pos.setZ(i, z * lerp(0.85, 1.12, t) - t * 0.4);
    pos.setY(i, y * lerp(1.0, 0.52, t) + flute);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildShellPavilion(tex) {
  const group = new THREE.Group();
  const emissives = [];

  const { geo, evalShellPoint, RIBS } = buildShellGeometry();
  /* Glossy iridescent mother-of-pearl blush-pink / peach scallop material */
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: '#fff2ee',
    map: tex.shellColor,
    bumpMap: tex.shellBump,
    bumpScale: 0.36,
    roughnessMap: tex.shellRough,
    roughness: 0.22,
    metalness: 0.12,
    iridescence: 1.0,
    iridescenceIOR: 1.44,
    iridescenceThicknessRange: [180, 560],
    clearcoat: 0.96,
    clearcoatRoughness: 0.13,
    sheen: 0.72,
    sheenRoughness: 0.38,
    sheenColor: new THREE.Color('#ffc4d6'),
    emissive: new THREE.Color('#ffad9e'),
    emissiveIntensity: 0.04,
    envMapIntensity: 1.12
  });
  emissives.push({ mat: shellMat, day: 0.03, sunset: 0.14, night: 0.26 });

  const auricleMat = new THREE.MeshPhysicalMaterial({
    color: '#f2bfa8',
    roughness: 0.28,
    metalness: 0.10,
    iridescence: 0.75,
    iridescenceIOR: 1.40,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
    sheen: 0.55,
    sheenColor: new THREE.Color('#ffd0da'),
    emissive: new THREE.Color('#ffb69a'),
    emissiveIntensity: 0.02
  });
  emissives.push({ mat: auricleMat, day: 0.02, sunset: 0.12, night: 0.22 });

  // Orient scallop shell so narrow hinge rests right over the glass foyer at (+9.6, 0.2, +16.8)
  // and the lush 11-ribbed fan blossoms cleanly between both historic wings!
  const shellPivot = new THREE.Group();
  shellPivot.position.set(9.6, 0.2, 16.8);
  shellPivot.rotation.y = 0.36;

  const shellMesh = new THREE.Mesh(geo, shellMat);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  shellPivot.add(shellMesh);

  // Two compact ribbed hinge auricles tucked symmetrically beside the base of the scallop fan
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(buildAuricleGeometry(side), auricleMat);
    ear.position.set(side * 2.8, 5.2, -3.2);
    ear.rotation.z = side * -0.14;
    ear.rotation.y = side * -0.22;
    ear.castShadow = true; ear.receiveShadow = true;
    shellPivot.add(ear);
  });

  // Smooth glossy pearl umbo cap sealing the hinge beak cleanly over the foyer (no UV bullseye!)
  const umbo = new THREE.Mesh(new THREE.SphereGeometry(2.9, 28, 20), auricleMat);
  umbo.scale.set(1.22, 0.74, 1.15);
  umbo.position.set(0, 5.2, -2.5);
  umbo.castShadow = true; umbo.receiveShadow = true;
  shellPivot.add(umbo);

  // Delicate warm rose-gold recessed edge lights tucked inside the scalloped outer ribs (glow at sunset/night!)
  const coveMat = new THREE.MeshStandardMaterial({
    color: '#ffe4cf',
    emissive: new THREE.Color('#ffbe9a'),
    emissiveIntensity: 0.15,
    roughness: 0.3
  });
  emissives.push({ mat: coveMat, day: 0.12, sunset: 1.6, night: 3.4 });

  for (let k = 0; k < RIBS; k++) {
    const v = (k + 0.5) / RIBS;
    const pRim = evalShellPoint(0.94, v, -1.05);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), coveMat);
    bulb.position.copy(pRim);
    shellPivot.add(bulb);
  }
  group.add(shellPivot);

  /* Cantilevered Transparent Glass Foyer under the scalloped hinge (focal architectural base!) */
  const foyerGroup = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#e6eff5',
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    metalness: 0.08,
    transmission: 0.0,
    reflectivity: 0.85,
    side: THREE.DoubleSide
  });
  const slabMat = new THREE.MeshStandardMaterial({ color: '#dcdcd6', roughness: 0.72, metalness: 0.05 });
  const warmGlowMat = new THREE.MeshStandardMaterial({
    color: '#fff1d2',
    emissive: new THREE.Color('#ffcf84'),
    emissiveIntensity: 0.45,
    roughness: 0.4
  });
  emissives.push({ mat: warmGlowMat, day: 0.42, sunset: 1.5, night: 2.9 });

  // Ground floor terrace & curved glass nose drum
  const nosePts = [
    new THREE.Vector3(-4, 0, 2),
    new THREE.Vector3(10, 0, 6),
    new THREE.Vector3(16.5, 0, 17.5),
    new THREE.Vector3(14.5, 0, 23.0),
    new THREE.Vector3(7.5, 0, 21.5),
    new THREE.Vector3(-2, 0, 12.0)
  ];
  const floorShape = new THREE.Shape(nosePts.map((v) => new THREE.Vector2(v.x, -v.z)));
  const floorGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.55, bevelEnabled: false });
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = new THREE.Mesh(floorGeo, slabMat);
  floorMesh.position.y = 0.02;
  floorMesh.receiveShadow = true;
  foyerGroup.add(floorMesh);

  // Mezzanine balcony slab visible through glass
  const mezMesh = new THREE.Mesh(floorGeo, slabMat);
  mezMesh.scale.set(0.76, 1, 0.72);
  mezMesh.position.set(2.4, 3.6, 2.2);
  mezMesh.castShadow = true; mezMesh.receiveShadow = true;
  foyerGroup.add(mezMesh);

  // Warm illuminated interior ceiling coves
  const glowStrip1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.18, 2.2), warmGlowMat);
  glowStrip1.position.set(7.5, 3.45, 13.5);
  glowStrip1.rotation.y = -0.68;
  foyerGroup.add(glowStrip1);
  const glowStrip2 = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.18, 1.8), warmGlowMat);
  glowStrip2.position.set(9.5, 6.2, 16.5);
  glowStrip2.rotation.y = -0.68;
  foyerGroup.add(glowStrip2);

  // Glass perimeter curtain wall + dark slim mullions
  const mullionMat = new THREE.MeshStandardMaterial({ color: '#454c54', roughness: 0.45, metalness: 0.7 });
  for (let i = 0; i < nosePts.length; i++) {
    const a = nosePts[i], b = nosePts[(i + 1) % nosePts.length];
    const len = a.distanceTo(b);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const ang = Math.atan2(b.x - a.x, b.z - a.z);
    const paneH = i === 2 || i === 3 ? 6.2 : 7.0;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, paneH), glassMat);
    pane.position.set(mid.x, paneH * 0.5 + 0.3, mid.z);
    pane.rotation.y = ang + Math.PI / 2;
    foyerGroup.add(pane);

    const nMul = Math.max(2, Math.round(len / 2.2));
    for (let m = 0; m <= nMul; m++) {
      const mp = a.clone().lerp(b, m / nMul);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, paneH, 0.16), mullionMat);
      bar.position.set(mp.x, paneH * 0.5 + 0.3, mp.z);
      bar.castShadow = true;
      foyerGroup.add(bar);
    }
    const trans = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.18), mullionMat);
    trans.position.set(mid.x, 3.65, mid.z);
    trans.rotation.y = ang + Math.PI / 2;
    foyerGroup.add(trans);
  }

  // Dramatic diagonal interior escalator / staircase flights visible inside foyer!
  const stairMat = new THREE.MeshStandardMaterial({ color: '#2b3238', roughness: 0.55, metalness: 0.5 });
  const stair1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 1.35), stairMat);
  stair1.position.set(5.2, 2.0, 12.2);
  stair1.rotation.set(0, -0.78, 0.42);
  stair1.castShadow = true;
  foyerGroup.add(stair1);
  const stair2 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 1.25), stairMat);
  stair2.position.set(8.2, 3.0, 15.8);
  stair2.rotation.set(0, -0.62, -0.38);
  stair2.castShadow = true;
  foyerGroup.add(stair2);

  // Structural slender steel columns supporting cantilever overhang
  [[4.5, 10.5], [10.0, 14.5], [13.2, 19.6], [3.5, 15.5], [8.8, 19.8]].forEach(([cx, cz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 7.2, 12), slabMat);
    col.position.set(cx, 3.6, cz);
    col.castShadow = true;
    foyerGroup.add(col);
  });

  // Interior shadow-casting skylight cutout opening (visual depth inside glass nose)
  const darkEntry = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 6.0, 4.0),
    new THREE.MeshStandardMaterial({ color: '#1b2226', roughness: 0.9 })
  );
  darkEntry.position.set(-1.5, 3.0, 8.5);
  darkEntry.rotation.y = -0.65;
  foyerGroup.add(darkEntry);

  // Tiny indoor visitors in the foyer (adds unmistakable architectural scale!)
  const personGeo = new THREE.CapsuleGeometry(0.2, 0.85, 4, 8);
  const personMat = new THREE.MeshStandardMaterial({ color: '#1f282e', roughness: 0.85 });
  const foyerPeople = new THREE.InstancedMesh(personGeo, personMat, 22);
  const rngP = makeRng(444);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 22; i++) {
    const t = rngP();
    const upper = i >= 12;
    const x = lerp(1.5, 13.8, t) + (rngP() - 0.5) * 4.5;
    const z = lerp(9.0, 20.5, t) + (rngP() - 0.5) * 3.8;
    dummy.position.set(x, upper ? 4.35 : 0.85, z);
    dummy.scale.setScalar(0.9 + rngP() * 0.18);
    dummy.rotation.y = rngP() * TAU;
    dummy.updateMatrix();
    foyerPeople.setMatrixAt(i, dummy.matrix);
  }
  foyerPeople.instanceMatrix.needsUpdate = true;
  foyerGroup.add(foyerPeople);

  group.add(foyerGroup);
  return { group, emissives };
}

/* ================================================================ 4. HISTORIC NEOCLASSICAL WINGS */

function createHippedRoof(w, d, h, mat, ridgeRatio = 0.55) {
  const hw = w / 2, hd = d / 2;
  const rw = hw * ridgeRatio, rd = hd * (w >= d ? 0.0 : ridgeRatio);
  const isWide = w >= d;
  const r0 = isWide ? [-rw, h, 0] : [0, h, -hd * ridgeRatio];
  const r1 = isWide ? [rw, h, 0] : [0, h, hd * ridgeRatio];
  const c0 = [-hw, 0, -hd], c1 = [hw, 0, -hd], c2 = [hw, 0, hd], c3 = [-hw, 0, hd];

  const verts = isWide
    ? [
        ...c0, ...r1, ...c1, ...c0, ...r0, ...r1, // north
        ...c2, ...r0, ...c3, ...c2, ...r1, ...r0, // south
        ...c3, ...r0, ...c0,                      // west hip
        ...c1, ...r1, ...c2                       // east hip
      ]
    : [
        ...c3, ...r0, ...c0, ...c3, ...r1, ...r0, // west
        ...c1, ...r1, ...c2, ...c1, ...r0, ...r1, // east
        ...c0, ...r0, ...c1,                      // north hip
        ...c2, ...r1, ...c3                       // south hip
      ];
  const uvs = [];
  for (let i = 0; i < verts.length; i += 3) {
    uvs.push((verts[i] + verts[i + 2]) * 0.06, (verts[i + 1] + Math.abs(verts[i + 2])) * 0.06);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function buildHistoricWing(tex, emissives,cityOnly=false) {
  const group = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({
    color: '#efe2c3',
    map: tex.stuccoColor,
    bumpMap: tex.stuccoBump,
    bumpScale: 0.08,
    roughness: 0.86,
    metalness: 0.02
  });
  const winWallMat = new THREE.MeshStandardMaterial({
    color: '#efe2c3',
    map: tex.histWin,
    emissive: new THREE.Color('#ffcb7d'),
    emissiveMap: tex.histWinEmit,
    emissiveIntensity: 0.08,
    roughness: 0.78
  });
  emissives.push({ mat: winWallMat, day: 0.06, sunset: 0.65, night: 1.5 });

  const plinthMat = new THREE.MeshStandardMaterial({ color: '#c4ba9e', roughness: 0.9 });
  const corniceMat = new THREE.MeshStandardMaterial({ color: '#e6d8b8', roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#bd5940',
    map: tex.roofColor,
    bumpMap: tex.roofBump,
    bumpScale: 0.24,
    roughness: 0.80
  });
  const skylightMat = new THREE.MeshStandardMaterial({
    color: '#6b8fa4',
    roughness: 0.14,
    metalness: 0.3,
    emissive: new THREE.Color('#ffd38a'),
    emissiveIntensity: 0.05
  });
  emissives.push({ mat: skylightMat, day: 0.05, sunset: 0.7, night: 1.9 });

  const addBlock = (x, z, w, d, h, roofH = 3.8, useWin = true) => {
    const b = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 1.4, d + 0.5), plinthMat);
    base.position.y = 0.7; base.castShadow = true; base.receiveShadow = true;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), useWin ? winWallMat : wallMat);
    body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true;
    const corn = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.75, d + 0.9), corniceMat);
    corn.position.y = h + 0.2; corn.castShadow = true; corn.receiveShadow = true;
    b.add(base, body, corn);
    if (roofH > 0) {
      const rf = createHippedRoof(w + 1.4, d + 1.4, roofH, roofMat, 0.58);
      rf.position.y = h + 0.55;
      b.add(rf);
    }
    b.position.set(x, 0, z);
    group.add(b);
    return b;
  };

  /* 1. Left foreground L-wing hugging the lower-left curve of the scallop shell */
  addBlock(-25.5, 16.5, 22, 11.0, 10.6, 3.6);
  addBlock(-18.5, 23.0, 9.5, 9.5, 10.0, 3.2);
  addBlock(-32.0, 9.5, 9.0, 13.0, 10.0, 3.2);

  /* 2. Right grand neoclassical theatre/museum hall */
  addBlock(19.5, -16.5, 22, 16, 13.2, 4.2, false);
  // tall rear fly-tower block
  const fly = addBlock(19.5, -26.0, 15.5, 11.5, 19.6, 3.2, false);
  const flyWin = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.1, 0.2), new THREE.MeshStandardMaterial({ color: '#39464d', roughness: 0.25 }));
  flyWin.position.set(0, 15.4, 5.8);
  fly.add(flyWin);

  // Main colonnaded wing facing SOUTH (+Z) onto the patterned stone plaza & tram avenue!
  const eastHall = addBlock(33.5, -5.5, 26, 18, 13.8, 4.3, false);
  const colMat = new THREE.MeshStandardMaterial({ color: '#eee2c4', roughness: 0.72 });
  const portico = new THREE.Group();
  portico.position.set(0, 0, 9.8);
  const pFloor = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.9, 3.6), plinthMat);
  pFloor.position.set(0, 0.45, 0); pFloor.receiveShadow = true;
  portico.add(pFloor);
  // recessed dark lobby behind columns
  const backRecess = new THREE.Mesh(
    new THREE.BoxGeometry(19.8, 11.2, 0.6),
    new THREE.MeshStandardMaterial({ color: '#3c342b', roughness: 0.9 })
  );
  backRecess.position.set(0, 6.2, -1.3);
  portico.add(backRecess);
  // 6 grand fluted pillars facing +Z toward plaza & camera
  for (let i = 0; i < 6; i++) {
    const px = lerp(-8.6, 8.6, i / 5);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.74, 10.6, 16), colMat);
    col.position.set(px, 6.2, 0.9); col.castShadow = true; col.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.55, 1.65), colMat);
    cap.position.set(px, 11.6, 0.9);
    const cbase = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.6, 1.75), colMat);
    cbase.position.set(px, 1.2, 0.9);
    portico.add(col, cap, cbase);
  }
  const entab = new THREE.Mesh(new THREE.BoxGeometry(23.2, 2.3, 3.6), colMat);
  entab.position.set(0, 12.9, 0); entab.castShadow = true; entab.receiveShadow = true;
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(22.2, 0.7, 2.8), plinthMat);
  parapet.position.set(0, 14.3, 0.1);
  portico.add(entab, parapet);

  // 7 classical rooftop parapet statues on pedestals!
  const statueMat = new THREE.MeshStandardMaterial({ color: '#f5eedb', roughness: 0.65 });
  for (let i = 0; i < 7; i++) {
    const sx = lerp(-9.4, 9.4, i / 6);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), plinthMat);
    ped.position.set(sx, 14.95, 0.95);
    const fig = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.15, 5, 10), statueMat);
    fig.position.set(sx, 16.05, 0.95); fig.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), statueMat);
    head.position.set(sx, 16.9, 0.95);
    portico.add(ped, fig, head);
  }
  eastHall.add(portico);

  // Connector gallery linking right wing back beside the shell hinge
  addBlock(23.0, 5.5, 14, 11, 10.6, 3.5);
  // Roof skylights & chimneys sitting cleanly on terracotta roof ridge
  [[27, -7], [31, -7], [35, -7], [39, -7], [33, -4]].forEach(([sx, sz]) => {
    const sk = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 2.2), skylightMat);
    sk.position.set(sx, 17.6, sz); sk.castShadow = true;
    group.add(sk);
  });
  [[21, -20], [42, -11], [-22, 14.5]].forEach(([cx, cz]) => {
    const ch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.8, 1.1), wallMat);
    ch.position.set(cx, 16.2, cz); ch.castShadow = true;
    group.add(ch);
  });

  if(cityOnly)return group;
  /* 3. Upper-right avenue frontage building (dark slate hipped roof like top-right of reference) */
  const neBlock = new THREE.Group();
  const neBody = new THREE.Mesh(new THREE.BoxGeometry(44, 12.5, 14), winWallMat);
  neBody.position.y = 6.25; neBody.castShadow = true; neBody.receiveShadow = true;
  const neRoof = createHippedRoof(45.2, 15.2, 4.2, new THREE.MeshStandardMaterial({
    color: '#4f565e', map: tex.slateColor, roughness: 0.72, metalness: 0.15
  }), 0.72);
  neRoof.position.y = 12.6;
  neBlock.add(neBody, neRoof);
  neBlock.position.set(74, 0, -24);
  neBlock.rotation.y = -0.18;
  group.add(neBlock);

  /* 4. Opposite modern mid-rise urban blocks cleanly framing bottom-right across the tram avenue */
  const modWallMat = new THREE.MeshStandardMaterial({ color: '#d8d6ce', roughness: 0.72, metalness: 0.08 });
  const modWinMat = new THREE.MeshStandardMaterial({
    color: '#dfddd5',
    map: tex.officeWin,
    emissive: new THREE.Color('#ffdba6'),
    emissiveMap: tex.officeWinEmit,
    emissiveIntensity: 0.06,
    roughness: 0.36,
    metalness: 0.25
  });
  emissives.push({ mat: modWinMat, day: 0.05, sunset: 0.55, night: 1.4 });
  const modRoofMat = new THREE.MeshStandardMaterial({ color: '#858a8e', roughness: 0.88 });
  const hvacMat = new THREE.MeshStandardMaterial({ color: '#61676d', roughness: 0.6, metalness: 0.4 });
  const solarMat = new THREE.MeshStandardMaterial({ color: '#1b3552', roughness: 0.18, metalness: 0.65 });

  const addModern = (x, z, w, d, h, rot = 0, withSolar = false) => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), modWinMat);
    b.position.y = h / 2; b.castShadow = true; b.receiveShadow = true;
    const par = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.9, d + 0.5), modWallMat);
    par.position.y = h + 0.2; par.castShadow = true;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w - 0.8, 0.3, d - 0.8), modRoofMat);
    deck.position.y = h + 0.3; deck.receiveShadow = true;
    g.add(b, par, deck);
    const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, 1.8, d * 0.24), hvacMat);
    box.position.set(-w * 0.22, h + 1.2, 0); box.castShadow = true;
    g.add(box);
    if (withSolar) {
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, 0.16, d * 0.52), solarMat);
        sp.position.set(lerp(-w * 0.02, w * 0.36, i / 3), h + 0.95, 0);
        sp.rotation.z = -0.25; sp.castShadow = true;
        g.add(sp);
      }
    }
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    group.add(g);
  };

  addModern(52, 62, 24, 15, 19.0, 0, false);
  addModern(76, 58, 22, 15, 17.5, -0.04, true);
  addModern(66, 76, 24, 13, 15.5, 0, false);
  addModern(90, 72, 20, 14, 14.0, 0, false);

  return group;
}

/* ================================================================ 5. REAL-TIME PLANAR REFLECTION WATER */

function createWaterSystem(waterY = 0.22) {
  const group = new THREE.Group();
  const virtualCamera = new THREE.PerspectiveCamera();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterY + 0.06);
  const textureMatrix = new THREE.Matrix4();
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1
  );

  let reflRT = new THREE.WebGLRenderTarget(512, 512, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat
  });

  const waterMat = new THREE.ShaderMaterial({
    transparent: false,
    uniforms: {
      tReflection: { value: reflRT.texture },
      uTextureMatrix: { value: textureMatrix },
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color('#285164') },
      uShallowColor: { value: new THREE.Color('#4b7e94') },
      uSunDir: { value: new THREE.Vector3(-0.68, 0.56, -0.47).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d2') },
      uUseReflection: { value: 1.0 },
      uFogColor: { value: new THREE.Color('#dce8ef') },
      uFogDensity: { value: 0.0028 }
    },
    vertexShader: /* glsl */ `
      uniform mat4 uTextureMatrix;
      varying vec4 vReflUv;
      varying vec3 vWorldPos;
      varying float vDist;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vReflUv = uTextureMatrix * wp;
        vec4 mv = viewMatrix * wp;
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tReflection;
      uniform float uTime, uUseReflection, uFogDensity;
      uniform vec3 uDeepColor, uShallowColor, uSunDir, uSunColor, uFogColor;
      varying vec4 vReflUv;
      varying vec3 vWorldPos;
      varying float vDist;

      float wave(vec2 p, float t) {
        float w = sin(p.x * 0.9 + t * 1.15) * 0.45 + cos(p.y * 1.2 - t * 0.95) * 0.45;
        w += sin((p.x + p.y) * 1.9 + t * 1.7) * 0.25;
        w += cos((p.x * 2.7 - p.y * 1.8) - t * 2.1) * 0.14;
        return w;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 0.25;
        float hC = wave(p, uTime);
        float hX = wave(p + vec2(eps, 0.0), uTime);
        float hZ = wave(p + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3((hC - hX) * 0.09, 1.0, (hC - hZ) * 0.09));
        vec3 V = normalize(cameraPosition - vWorldPos);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        fresnel = clamp(0.28 + fresnel * 0.72, 0.0, 1.0);

        vec3 baseWater = mix(uDeepColor, uShallowColor, 0.4 + 0.15 * hC);
        vec3 reflCol = baseWater;
        if (uUseReflection > 0.5) {
          vec4 uv = vReflUv;
          uv.xy += N.xz * uv.w * 0.045;
          vec2 sampleUv = clamp(uv.xy / max(uv.w, 0.001), 0.002, 0.998);
          reflCol = texture2D(tReflection, sampleUv).rgb;
        }
        vec3 col = mix(baseWater, reflCol, fresnel * (uUseReflection > 0.5 ? 0.86 : 0.3));

        // Crisp sun specular sparkle
        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(N, H), 0.0), 190.0);
        col += uSunColor * spec * 1.45;

        // Match scene exponential fog
        float fogAmt = 1.0 - exp(-pow(vDist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const rimMat = new THREE.MeshStandardMaterial({ color: '#d4d0c6', roughness: 0.78 });
  const addPool = (x, z, w, d) => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), waterMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, waterY, z);
    group.add(plane);
    // crisp stone coping border
    const cw = 0.55;
    [[0, -d / 2, w + cw * 2, cw], [0, d / 2, w + cw * 2, cw], [-w / 2, 0, cw, d], [w / 2, 0, cw, d]].forEach(([ox, oz, bw, bd]) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(bw, waterY + 0.16, bd), rimMat);
      curb.position.set(x + ox, (waterY + 0.16) / 2, z + oz);
      curb.castShadow = true; curb.receiveShadow = true;
      group.add(curb);
    });
  };

  /* 1. Broad rear reflecting pool tucked behind the silver shell's left flank */
  addPool(-31, -13, 21, 18);
  /* 2. Front rectangular reflecting pool beside the cantilevered glass foyer */
  addPool(-6.5, 22.8, 9.6, 8.2);
  /* 3. Classical plaza fountain pool on the right forecourt */
  addPool(53, 8.5, 8.2, 6.2);

  // Classical fountain plinth + water spray column inside plaza pool
  const fPed = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 1.1, 12), rimMat);
  fPed.position.set(53, 0.55, 8.5); fPed.castShadow = true;
  const fBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 0.65, 0.35, 16), rimMat);
  fBowl.position.set(53, 1.15, 8.5); fBowl.castShadow = true;
  group.add(fPed, fBowl);

  const sprayMat = new THREE.MeshBasicMaterial({ color: '#eef7fc', transparent: true, opacity: 0.72 });
  const spray = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.2, 10), sprayMat);
  spray.position.set(53, 2.15, 8.5);
  spray.rotation.x = Math.PI;
  group.add(spray);

  /* Render planar reflection into reflRT using mirrored virtual camera & global clip plane */
  const _target = new THREE.Vector3();
  const _view = new THREE.Vector3();
  const _reflPos = new THREE.Vector3();
  const _reflLook = new THREE.Vector3();

  function updateReflection(renderer, scene, camera, skipObjects = []) {
    // Mirror camera position & look target across horizontal plane y = waterY
    camera.getWorldDirection(_view);
    _target.copy(camera.position).add(_view.multiplyScalar(50));
    _reflPos.set(camera.position.x, 2 * waterY - camera.position.y, camera.position.z);
    _reflLook.set(_target.x, 2 * waterY - _target.y, _target.z);

    virtualCamera.fov = camera.fov;
    virtualCamera.aspect = camera.aspect;
    virtualCamera.near = camera.near;
    virtualCamera.far = camera.far;
    virtualCamera.position.copy(_reflPos);
    virtualCamera.up.set(0, 1, 0);
    virtualCamera.lookAt(_reflLook);
    virtualCamera.updateMatrixWorld();
    virtualCamera.updateProjectionMatrix();

    textureMatrix.copy(biasMatrix);
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevClips = renderer.clippingPlanes;
    const prevVis = skipObjects.map((o) => o.visible);
    skipObjects.forEach((o) => { o.visible = false; });
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [clipPlane];
    group.visible = false;

    renderer.setRenderTarget(reflRT);
    renderer.clear();
    renderer.render(scene, virtualCamera);

    group.visible = true;
    skipObjects.forEach((o, idx) => { o.visible = prevVis[idx]; });
    renderer.clippingPlanes = prevClips;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setRenderTarget(prevTarget);
  }

  function resize(size) {
    if (reflRT.width !== size) {
      reflRT.dispose();
      reflRT = new THREE.WebGLRenderTarget(size, size, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat
      });
      waterMat.uniforms.tReflection.value = reflRT.texture;
    }
  }

  function dispose() {
    reflRT.dispose();
    waterMat.dispose();
    rimMat.dispose();
    sprayMat.dispose();
  }

  return { group, waterMat, spray, updateReflection, resize, dispose };
}

/* ================================================================ 6. GROUND, PLAZA, AVENUE & TRAMS */

function buildGroundAndAvenue(tex, emissives) {
  const group = new THREE.Group();

  /* Expansive lush park ground plane */
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(820, 820),
    new THREE.MeshStandardMaterial({ color: '#78944f', map: tex.grassColor, roughness: 0.96, metalness: 0.0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  /* Winding pale gravel footpaths through left wooded park */
  const pathMat = new THREE.MeshStandardMaterial({ color: '#b4b2aa', map: tex.pathColor, roughness: 0.95 });
  const buildPath = (pts, width = 3.2) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0.06, z)));
    const n = 48;
    const verts = [], uvs = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const nx = -tan.z, nz = tan.x;
      const l = Math.hypot(nx, nz) || 1;
      verts.push(p.x + (nx / l) * width * 0.5, 0.06, p.z + (nz / l) * width * 0.5);
      verts.push(p.x - (nx / l) * width * 0.5, 0.06, p.z - (nz / l) * width * 0.5);
      uvs.push(t * 14, 0, t * 14, 1);
      if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, pathMat); m.receiveShadow = true;
    group.add(m);
  };
  buildPath([[-88, -32], [-66, -12], [-58, 12], [-46, 36]], 3.6);
  buildPath([[-82, 4], [-58, 4], [-42, 4], [-35, 16]], 2.8);
  buildPath([[-74, -48], [-58, -32], [-44, -18]], 2.6);

  /* Stone forecourt plaza on the right + front entrance promenade */
  const plazaMat = new THREE.MeshStandardMaterial({
    color: '#c9c6be', map: tex.plazaColor, bumpMap: tex.plazaBump, bumpScale: 0.06, roughness: 0.88
  });
  const eastPlaza = new THREE.Mesh(new THREE.BoxGeometry(52, 0.14, 46), plazaMat);
  eastPlaza.position.set(52, 0.07, 6); eastPlaza.receiveShadow = true;
  group.add(eastPlaza);

  const frontPlaza = new THREE.Mesh(new THREE.BoxGeometry(46, 0.12, 26), plazaMat);
  frontPlaza.position.set(8, 0.06, 20.5); frontPlaza.receiveShadow = true;
  group.add(frontPlaza);

  /* Manicured bright-green stepped lawn parterres framing the front reflecting pool */
  const lawnMat = new THREE.MeshStandardMaterial({ color: '#6b9439', roughness: 0.92 });
  const lawn1 = new THREE.Mesh(new THREE.BoxGeometry(11, 0.18, 8.5), lawnMat);
  lawn1.position.set(5.5, 0.09, 25.0); lawn1.receiveShadow = true;
  const lawn2 = new THREE.Mesh(new THREE.BoxGeometry(12, 0.16, 13), lawnMat);
  lawn2.position.set(42, 0.08, 14); lawn2.receiveShadow = true;
  group.add(lawn1, lawn2);

  /* Diagonal/X-axis Avenue with twin tramway tracks, sidewalks, crosswalks & catenary poles */
  const avenue = new THREE.Mesh(
    new THREE.BoxGeometry(260, 0.1, 18.5),
    new THREE.MeshStandardMaterial({ color: '#c0c4ca', map: tex.roadColor, roughness: 0.9 })
  );
  avenue.position.set(22, 0.05, 42); avenue.receiveShadow = true;
  group.add(avenue);

  const sidewalkMat = new THREE.MeshStandardMaterial({ color: '#b7b6ae', roughness: 0.86 });
  [-10.8, 10.8].forEach((dz) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(240, 0.22, 3.6), sidewalkMat);
    sw.position.set(22, 0.11, 42 + dz); sw.receiveShadow = true;
    group.add(sw);
  });

  // Tram ballast bed & 4 steel rails (2 tracks)
  const railBed = new THREE.Mesh(new THREE.BoxGeometry(240, 0.12, 6.2), new THREE.MeshStandardMaterial({ color: '#6e6a62', roughness: 0.95 }));
  railBed.position.set(22, 0.06, 42); railBed.receiveShadow = true;
  group.add(railBed);
  const steelMat = new THREE.MeshStandardMaterial({ color: '#9ba2a8', metalness: 0.85, roughness: 0.3 });
  [-2.1, -0.7, 0.7, 2.1].forEach((dz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(240, 0.14, 0.11), steelMat);
    rail.position.set(22, 0.13, 42 + dz);
    group.add(rail);
  });

  // White zebra crosswalk beside front plaza
  const zebraMat = new THREE.MeshStandardMaterial({ color: '#e8e6de', roughness: 0.82 });
  for (let i = -3; i <= 3; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.75), zebraMat);
    st.position.set(1.5, 0.08, 42 + i * 2.2);
    st.receiveShadow = true;
    group.add(st);
  }

  // Sleek glass tram/bus shelter on north sidewalk
  const shelter = new THREE.Group();
  const shFrame = new THREE.MeshStandardMaterial({ color: '#394047', metalness: 0.65, roughness: 0.35 });
  const shGlass = new THREE.MeshPhysicalMaterial({ color: '#cfe4ed', transparent: true, opacity: 0.42, roughness: 0.08 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.24, 2.5), shFrame);
  roof.position.y = 3.05; roof.castShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(8.8, 2.7, 0.12), shGlass);
  back.position.set(0, 1.6, -1.1);
  shelter.add(roof, back);
  [-4.2, -1.4, 1.4, 4.2].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.0, 0.14), shFrame);
    post.position.set(px, 1.5, -1.1); post.castShadow = true;
    shelter.add(post);
  });
  shelter.position.set(15, 0.2, 32.0);
  group.add(shelter);

  // Overhead catenary poles + streetlamps with emissive bloom bulbs!
  const poleMat = new THREE.MeshStandardMaterial({ color: '#4c5258', metalness: 0.55, roughness: 0.45 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#fff4d6',
    emissive: new THREE.Color('#ffda96'),
    emissiveIntensity: 0.25,
    roughness: 0.2
  });
  emissives.push({ mat: lampMat, day: 0.22, sunset: 2.2, night: 4.5 });

  const lampCones = [];
  const coneMat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#ffdca0') },
      uOpacity: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float fres = pow(abs(dot(normalize(vNormal), normalize(vView))), 1.7);
        float vert = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        float a = fres * vert * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }
    `
  });

  for (let x = -52; x <= 96; x += 18) {
    [-10.1, 10.1].forEach((dz) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.6, 8), poleMat);
      pole.position.set(x, 3.8, 42 + dz); pole.castShadow = true;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.2 * (dz > 0 ? -1 : 1)), poleMat);
      arm.position.set(x, 7.4, 42 + dz - (dz > 0 ? 1.5 : -1.5));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), lampMat);
      bulb.position.set(x, 7.2, 42 + dz - (dz > 0 ? 2.4 : -2.4));
      group.add(pole, arm, bulb);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.8, 7.2, 12, 1, true), coneMat);
      cone.position.set(bulb.position.x, 3.6, bulb.position.z);
      group.add(cone);
      lampCones.push(cone);
    });
  }

  /* Articulated White-and-Blue Trams (2 moving smoothly in opposite directions!) */
  const tramBodyMat = new THREE.MeshPhysicalMaterial({ color: '#c8cfd6', roughness: 0.34, metalness: 0.18, clearcoat: 0.35 });
  const tramStripeMat = new THREE.MeshStandardMaterial({ color: '#1762a8', roughness: 0.38, metalness: 0.15 });
  const tramGlassMat = new THREE.MeshStandardMaterial({
    color: '#20313d', roughness: 0.14, metalness: 0.55,
    emissive: new THREE.Color('#ffdfb0'), emissiveIntensity: 0.10
  });
  emissives.push({ mat: tramGlassMat, day: 0.08, sunset: 0.95, night: 1.35 });
  const headLightMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#fff5d8'), emissiveIntensity: 0.7 });
  emissives.push({ mat: headLightMat, day: 0.65, sunset: 2.2, night: 3.8 });
  const tailLightMat = new THREE.MeshStandardMaterial({ color: '#ff3028', emissive: new THREE.Color('#ff2218'), emissiveIntensity: 0.65 });
  emissives.push({ mat: tailLightMat, day: 0.55, sunset: 2.0, night: 3.4 });

  const buildTram = () => {
    const t = new THREE.Group();
    [-9.4, -3.15, 3.15, 9.4].forEach((ox) => {
      const car = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.05, 2.45), tramBodyMat);
      car.position.set(ox, 1.9, 0); car.castShadow = true; car.receiveShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.84, 0.42, 2.48), tramStripeMat);
      stripe.position.set(ox, 0.95, 0);
      const win = new THREE.Mesh(new THREE.BoxGeometry(5.45, 1.25, 2.5), tramGlassMat);
      win.position.set(ox, 2.25, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.35, 2.05), tramBodyMat);
      roof.position.set(ox, 3.55, 0);
      t.add(car, stripe, win, roof);
    });
    // articulated bellows joints
    [-6.25, 0, 6.25].forEach((ox) => {
      const joint = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.75, 2.15), poleMat);
      joint.position.set(ox, 1.85, 0);
      t.add(joint);
    });
    // pantograph
    const panto = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.95, 0.14), poleMat);
    panto.position.set(-3.1, 4.15, 0);
    t.add(panto);
    // headlights & taillights
    [-0.75, 0.75].forEach((oz) => {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), headLightMat);
      hl.position.set(12.32, 0.95, oz);
      const tl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), tailLightMat);
      tl.position.set(-12.32, 0.95, oz);
      t.add(hl, tl);
    });
    return t;
  };

  const tramA = buildTram(); tramA.position.set(-8, 0.12, 40.6);
  const tramB = buildTram(); tramB.position.set(58, 0.12, 43.4); tramB.rotation.y = Math.PI;
  group.add(tramA, tramB);

  /* Animated Cars & White Bus on outer road lanes */
  const vehicles = [];
  const carColors = ['#c9d1d8', '#2a333b', '#8d9aa6', '#b84234', '#d9d7cf', '#3b5d7a'];
  const buildCar = (col, isBus = false) => {
    const c = new THREE.Group();
    const len = isBus ? 10.5 : 4.2, wid = isBus ? 2.4 : 1.75, h = isBus ? 2.7 : 0.88;
    const body = new THREE.Mesh(new THREE.BoxGeometry(len, h, wid), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.28, metalness: 0.35, clearcoat: 0.5 }));
    body.position.y = h * 0.5 + 0.35; body.castShadow = true;
    c.add(body);
    if (!isBus) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(len * 0.52, 0.68, wid * 0.88), tramGlassMat);
      cab.position.set(-0.2, h + 0.65, 0); cab.castShadow = true;
      c.add(cab);
    } else {
      const bwin = new THREE.Mesh(new THREE.BoxGeometry(len * 0.92, 1.0, wid + 0.04), tramGlassMat);
      bwin.position.y = 2.05;
      c.add(bwin);
    }
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, wid * 0.72), headLightMat);
    hl.position.set(len / 2 + 0.02, 0.78, 0);
    c.add(hl);
    return c;
  };
  for (let i = 0; i < 8; i++) {
    const lane = i % 2 === 0 ? 1 : -1;
    const isBus = i === 1 || i === 6;
    const v = buildCar(isBus ? '#d0d5da' : carColors[i % carColors.length], isBus);
    const z = 42 + (lane > 0 ? 6.6 : -6.6);
    v.position.set(-60 + i * 22, 0.12, z);
    if (lane < 0) v.rotation.y = Math.PI;
    group.add(v);
    vehicles.push({ mesh: v, dir: lane, speed: isBus ? 7.5 : 10.5 + (i % 3) * 2.2 });
  }

  /* Strolling pedestrians in natural small clusters with varied clothing tones */
  const pedGeo = new THREE.CapsuleGeometry(0.14, 0.82, 4, 8);
  const pedMat = new THREE.MeshStandardMaterial({ roughness: 0.88 });
  const peds = new THREE.InstancedMesh(pedGeo, pedMat, 42);
  const rngPed = makeRng(555);
  const dm = new THREE.Object3D();
  const pCol = new THREE.Color();
  const outfits = ['#2c3e50', '#8c3b3b', '#d9cbb8', '#3c6e71', '#6c7a89', '#b07b62', '#354f52'];
  const hubs = [[20, 20], [32, 16], [42, 12], [28, 24], [52, 16], [10, 24], [38, 20], [46, 8]];
  for (let i = 0; i < 42; i++) {
    const [hx, hz] = hubs[i % hubs.length];
    const px = hx + (rngPed() - 0.5) * 4.2;
    const pz = hz + (rngPed() - 0.5) * 4.2;
    dm.position.set(px, 0.72, pz);
    dm.scale.setScalar(0.86 + rngPed() * 0.22);
    dm.rotation.y = rngPed() * TAU;
    dm.updateMatrix();
    peds.setMatrixAt(i, dm.matrix);
    pCol.set(outfits[i % outfits.length]);
    peds.setColorAt(i, pCol);
  }
  peds.instanceMatrix.needsUpdate = true;
  if (peds.instanceColor) peds.instanceColor.needsUpdate = true;
  peds.castShadow = true;
  group.add(peds);

  return { group, trams: [tramA, tramB], vehicles, lampCones, coneMat };
}

/* ================================================================ 7. ALPHA-CUT INSTANCED FOLIAGE + WIND SWAY */

function buildFoliageSystem(tex) {
  const group = new THREE.Group();
  const swayUniforms = [];

  const attachWind = (mat, amp = 0.28) => {
    const uTime = { value: 0 };
    swayUniforms.push(uTime);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uTime;
      shader.uniforms.uWindAmp = { value: amp };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uWindTime, uWindAmp;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 _wInst = vec4(0.0, 0.0, 0.0, 1.0);
           #ifdef USE_INSTANCING
             _wInst = instanceMatrix * _wInst;
           #endif
           float _swayMask = clamp((transformed.y - 1.2) * 0.22, 0.0, 1.2);
           transformed.x += sin(uWindTime * 1.4 + _wInst.x * 0.19 + _wInst.z * 0.13 + transformed.y * 0.4) * uWindAmp * _swayMask;
           transformed.z += cos(uWindTime * 1.15 + _wInst.z * 0.21 + _wInst.x * 0.11) * uWindAmp * 0.65 * _swayMask;`
        );
    };
  };

  /* Build multi-plane volumetric broadleaf canopy (7 angled curved leaf cards -> 1 draw call!) */
  const cardGeos = [];
  const cardConfigs = [
    [0, 5.2, 0, 0, 0, 5.8, 5.4],
    [0, 5.4, 0, 0, Math.PI / 3, 5.8, 5.4],
    [0, 5.4, 0, 0, -Math.PI / 3, 5.8, 5.4],
    [0.8, 6.2, 0.5, 0.9, 0.3, 5.2, 5.0],
    [-0.9, 5.6, -0.4, -0.85, 1.1, 5.2, 4.9],
    [0.1, 7.2, -0.2, 1.15, 2.2, 4.6, 4.6],
    [-0.4, 4.6, 0.9, 0.55, 1.9, 4.8, 4.4]
  ];
  cardConfigs.forEach(([ox, oy, oz, rx, ry, w, h]) => {
    const p = new THREE.PlaneGeometry(w, h, 2, 2);
    // slight cup curve so silhouette looks lush & dimensional from aerial views
    const pos = p.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i);
      pos.setZ(i, -0.055 * (px * px + py * py));
    }
    p.computeVertexNormals();
    p.rotateX(rx); p.rotateY(ry); p.translate(ox, oy, oz);
    cardGeos.push(p);
  });
  const canopyGeo = mergeGeometries(cardGeos, false);
  cardGeos.forEach((g) => g.dispose());

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 4.6, 7);
  trunkGeo.translate(0, 2.3, 0);

  const canopyMat = new THREE.MeshStandardMaterial({
    map: tex.leafAlpha,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0
  });
  attachWind(canopyMat, 0.28);
  const trunkMat = new THREE.MeshStandardMaterial({ map: tex.barkColor, color: '#6b5642', roughness: 0.94 });

  /* Conifer / cypress multi-plane crossed geometry */
  const pineCards = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.PlaneGeometry(5.6, 11.5);
    p.translate(0, 6.2, 0);
    p.rotateY((i / 4) * Math.PI);
    pineCards.push(p);
  }
  const pineGeo = mergeGeometries(pineCards, false);
  pineCards.forEach((g) => g.dispose());
  const pineMat = new THREE.MeshStandardMaterial({
    map: tex.pineAlpha,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.82
  });
  attachWind(pineMat, 0.16);

  /* Placement filter: keep shell, wings, pools, plaza & avenue completely clear! */
  const isBlocked = (x, z) => {
    if (x > -39 && x < 49 && z > -34 && z < 32) return true; // core complex + scallop shell
    if (x > 26 && x < 80 && z > -16 && z < 31) return true;  // forecourt plaza + fountain
    if (x > -43 && x < -19 && z > -24 && z < -2) return true; // rear pool
    if (z > 29 && z < 56) return true;                        // diagonal tram avenue
    if (x > 36 && x < 104 && z >= 52 && z < 88) return true;  // modern opposite blocks
    if (x > 46 && x < 98 && z > -38 && z < -12) return true;  // NE slate building
    // keep main park footpaths clear
    if (Math.abs(z - 4) < 2.2 && x > -84 && x < -35) return true;
    return false;
  };

  const r = makeRng(2026);
  const broadPos = [];
  const pinePos = [];

  // Dense lush forest across the left, upper-left, and full rear horizon
  for (let i = 0; i < 2000 && broadPos.length < 385; i++) {
    const x = -132 + r() * 270;
    const z = -124 + r() * 228;
    if (isBlocked(x, z)) continue;
    if (x > 20 && z > -32 && z < 52 && r() > 0.35) continue;
    if (r() < 0.20 && pinePos.length < 105) {
      pinePos.push([x, z, 0.85 + r() * 0.72, r() * TAU]);
    } else {
      broadPos.push([x, z, 0.92 + r() * 1.15, r() * TAU]);
    }
  }

  // Carry the garden canopy out to the skyline, behind the main avenue.
  const leafy = makeRng(75233);
  for(let row=0;row<6;row++){
    for(let column=-13;column<=14;column++){
      const x=column*14+leafy()*12,z=-115-row*14+leafy()*9;
      broadPos.push([x,z,1.8+row*.13+leafy()*.9,leafy()*TAU]);
    }
  }

  // Curated street & plaza accent trees (framing avenue & front lawn cleanly!)
  [
    [-20, 31, 0.92], [-9, 31, 0.86], [1.5, 28.2, 0.74], [9.5, 27.6, 0.80], [29, 25, 0.88],
    [39, 22, 0.76], [46, 20, 0.72], [58, 22, 0.85], [64, 15, 0.75], [52, -1, 0.72],
    [-48, 26, 1.05], [-38, 26, 0.92], [18, 53.5, 0.78], [34, 53.5, 0.75], [-26, 54, 1.0]
  ].forEach(([x, z, s]) => broadPos.push([x, z, s, r() * TAU]));

  const broadCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, broadPos.length);
  const broadTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, broadPos.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  broadPos.forEach(([x, z, s, rot], i) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(s * (0.9 + r() * 0.22), s * (0.88 + r() * 0.28), s * (0.9 + r() * 0.22));
    dummy.updateMatrix();
    broadCanopies.setMatrixAt(i, dummy.matrix);
    broadTrunks.setMatrixAt(i, dummy.matrix);
    // vibrant sunlit olive-lime / emerald / forest hues
    const h = lerp(0.22, 0.34, r());
    const sat = lerp(0.36, 0.58, r());
    const lit = lerp(0.34, 0.54, r());
    col.setHSL(h, sat, lit);
    broadCanopies.setColorAt(i, col);
  });
  broadCanopies.instanceMatrix.needsUpdate = true;
  if (broadCanopies.instanceColor) broadCanopies.instanceColor.needsUpdate = true;
  broadTrunks.instanceMatrix.needsUpdate = true;
  broadCanopies.castShadow = true; broadCanopies.receiveShadow = true;
  broadTrunks.castShadow = true; broadTrunks.receiveShadow = true;
  group.add(broadCanopies, broadTrunks);

  const pines = new THREE.InstancedMesh(pineGeo, pineMat, pinePos.length);
  pinePos.forEach(([x, z, s, rot], i) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(s, s * (0.85 + r() * 0.25), s);
    dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix);
    col.setHSL(lerp(0.28, 0.39, r()), lerp(0.32, 0.50, r()), lerp(0.22, 0.34, r()));
    pines.setColorAt(i, col);
  });
  pines.instanceMatrix.needsUpdate = true;
  if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
  pines.castShadow = true; pines.receiveShadow = true;
  group.add(pines);

  /* Manicured boxwood hedges bordering the plaza fountain & lawn edges */
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#456b2e', roughness: 0.88 });
  const addHedge = (x, z, w, d, h = 1.0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hedgeMat);
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  };
  addHedge(53, 4.4, 9.8, 1.1); addHedge(53, 12.6, 9.8, 1.1);
  addHedge(47.8, 8.5, 1.1, 7.6); addHedge(58.2, 8.5, 1.1, 7.6);
  addHedge(2.8, 29.0, 9.5, 0.9, 0.75);

  /* Instanced alpha-cut undergrowth tufts tucked inside the surrounding wooded park (keeps manicured lawns crisp!) */
  const tuftGeo = mergeGeometries([
    new THREE.PlaneGeometry(0.9, 0.7).translate(0, 0.35, 0),
    new THREE.PlaneGeometry(0.9, 0.7).translate(0, 0.35, 0).rotateY(Math.PI / 2)
  ], false);
  const tuftMat = new THREE.MeshStandardMaterial({
    map: tex.leafAlpha, color: '#7ea448', alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.88
  });
  attachWind(tuftMat, 0.14);
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, 520);
  for (let i = 0; i < 520; i++) {
    const gx = -98 + r() * 58;
    const gz = -48 + r() * 76;
    dummy.position.set(gx, 0.05, gz);
    dummy.rotation.set(0, r() * TAU, 0);
    const sc = 0.6 + r() * 0.9;
    dummy.scale.set(sc, sc * (0.7 + r() * 0.6), sc);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
    col.setHSL(lerp(0.22, 0.30, r()), 0.46, lerp(0.36, 0.52, r()));
    tufts.setColorAt(i, col);
  }
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  group.add(tufts);

  return { group, swayUniforms, tufts, treeCount: broadPos.length + pinePos.length };
}

/* ================================================================ 8. VOLUMETRIC FOG, MIST & SUN SHAFTS */

function buildAtmosphere(tex) {
  const group = new THREE.Group();

  /* Drifting volumetric park mist sheets hugging the treetops & rear reflecting pool */
  const mistMat = new THREE.MeshBasicMaterial({
    map: tex.mistTex,
    color: '#dce8f0',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mistLayers = [];
  const r = makeRng(777);
  for (let i = 0; i < 10; i++) {
    const sz = 28 + r() * 28;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), mistMat);
    m.rotation.x = -Math.PI / 2;
    const x = -68 + r() * 105;
    const z = -48 + r() * 82;
    const y = 3.8 + r() * 9.5;
    m.position.set(x, y, z);
    m.rotation.z = r() * TAU;
    group.add(m);
    mistLayers.push({ mesh: m, baseX: x, baseZ: z, speed: 0.45 + r() * 0.55, phase: r() * TAU });
  }

  /* Volumetric angled Mie sun shafts slicing across the park and silver shell */
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#ffe8bc') },
      uIntensity: { value: 0.085 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float edge = pow(abs(dot(normalize(vNormal), normalize(vView))), 1.6);
        float vertical = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float a = edge * vertical * uIntensity;
        gl_FragColor = vec4(uColor * a, a);
      }
    `
  });

  const shafts = [];
  [[-36, 22, -16], [-18, 26, -6], [-4, 24, 12], [-50, 18, 6]].forEach(([sx, sy, sz], i) => {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 11.5, 68, 16, 1, true), shaftMat);
    s.position.set(sx, sy, sz);
    s.rotation.set(0.32, 0.15 * i, -0.58);
    group.add(s);
    shafts.push(s);
  });

  return { group, mistMat, mistLayers, shaftMat, shafts };
}

/* ================================================================ 9. LIGHTING & CAMERA PRESETS */

const LIGHTING_PRESETS = {
  morning: {
    skyTop: '#3e77b3', skyHorizon: '#d9e7f0', skyGround: '#4a623a',
    sunDir: [-0.62, 0.58, 0.36], sunColor: '#fff0d6', sunIntensity: 2.75, sunPower: 1.0,
    hemiSky: '#cfe2f5', hemiGround: '#445435', hemiIntensity: 0.92,
    fogColor: '#d7e4ec', fogDensity: 0.0021,
    mistColor: '#e9f0f4', mistOpacity: 0.11,
    shaftColor: '#ffe7c4', shaftIntensity: 0.055,
    bloomStrength: 0.14, bloomThreshold: 1.24, bloomRadius: 0.38,
    exposure: 1.02, lampCone: 0.0,
    waterDeep: '#285164', waterShallow: '#4b7e94', phase: 'day'
  },
  sunset: {
    skyTop: '#2b3e68', skyHorizon: '#f29c64', skyGround: '#4a3d33',
    sunDir: [-0.82, 0.28, 0.25], sunColor: '#ffae66', sunIntensity: 2.65, sunPower: 1.35,
    hemiSky: '#a89ec0', hemiGround: '#5a3f2d', hemiIntensity: 0.78,
    fogColor: '#dfa078', fogDensity: 0.0034,
    mistColor: '#f5c295', mistOpacity: 0.18,
    shaftColor: '#ffad60', shaftIntensity: 0.12,
    bloomStrength: 0.34, bloomThreshold: 0.90, bloomRadius: 0.56,
    exposure: 1.03, lampCone: 0.10,
    waterDeep: '#243a4d', waterShallow: '#5d6b7a', phase: 'sunset'
  },
  night: {
    skyTop: '#050d1a', skyHorizon: '#16283f', skyGround: '#0b1218',
    sunDir: [0.45, 0.62, -0.58], sunColor: '#8fb3e8', sunIntensity: 0.75, sunPower: 0.25,
    hemiSky: '#28456c', hemiGround: '#101815', hemiIntensity: 0.55,
    fogColor: '#122133', fogDensity: 0.0046,
    mistColor: '#3a5978', mistOpacity: 0.14,
    shaftColor: '#6ea2e0', shaftIntensity: 0.03,
    bloomStrength: 0.42, bloomThreshold: 0.90, bloomRadius: 0.62,
    exposure: 1.04, lampCone: 0.18,
    waterDeep: '#091524', waterShallow: '#162e47', phase: 'night'
  }
};

const CAMERA_PRESETS = {
  aerial: { label: 'Aerial View', pos: [-12, 58, 96], target: [12, 6, 4] },
  foyer: { label: 'Glass Foyer', pos: [16, 8.8, 34], target: [6, 7.5, 10] },
  pool: { label: 'Rear Pool Mirror', pos: [-50, 9.5, -2], target: [-6, 8.5, -8] },
  tram: { label: 'Tram Avenue', pos: [-26, 7.2, 48], target: [28, 6.0, 32] },
  plaza: { label: 'Colonnade Plaza', pos: [52, 13.0, 32], target: [26, 7.5, -4] }
};

/* ================================================================ 10. MAIN MOUNT FUNCTION */

export function mountShellPavilion(container, opts = {}) {
  const state = {
    quality: opts.quality || 'high',
    lighting: opts.lighting || 'morning',
    paused: false,
    reflections: opts.reflections !== false,
    fog: opts.fog !== false,
    bloom: opts.bloom !== false,
    shadows: opts.shadows !== false
  };

  const renderer = new THREE.WebGLRenderer({ antialias: state.quality!=='low', powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, state.quality === 'high' ? 2 : 1.25));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2('#d7e3eb', 0.0029);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.4, 710);
  camera.position.set(...CAMERA_PRESETS.aerial.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.target.set(...CAMERA_PRESETS.aerial.target);
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 12;
  controls.maxDistance = 195;
  controls.update();

  /* Lights */
  const hemi = new THREE.HemisphereLight('#c7dff2', '#4a5a3a', 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff2d0', 2.95);
  sun.position.set(-68, 56, -44);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(state.quality==='high'?2048:1024);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 260;
  const shExt = 88;
  sun.shadow.camera.left = -shExt;
  sun.shadow.camera.right = shExt;
  sun.shadow.camera.top = shExt;
  sun.shadow.camera.bottom = -shExt;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const fill = new THREE.DirectionalLight('#bcd6ee', 0.45);
  fill.position.set(55, 28, 65);
  scene.add(fill);

  // Subtle architectural night floodlights on the silver shell & foyer
  const foyerLight = new THREE.PointLight('#ffd08a', 0, 38, 1.4);
  foyerLight.position.set(9.5, 5.2, 16.5);
  scene.add(foyerLight);
  const colonnadeLight = new THREE.PointLight('#ffcf84', 0, 42, 1.4);
  colonnadeLight.position.set(40, 8.5, -7);
  scene.add(colonnadeLight);

  /* Sky dome + procedural PMREM environment */
  const skyMat = createSkyMaterial();
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(415, 32, 20), skyMat);
  scene.add(skyDome);
  let envRT;

  /* Assets */
  const tex = createTextures();
  const pavilion = buildShellPavilion(tex);
  scene.add(pavilion.group);

  const allEmissives = [...pavilion.emissives];
  const wings = buildHistoricWing(tex, allEmissives);
  scene.add(wings);

  const avenue = buildGroundAndAvenue(tex, allEmissives);
  scene.add(avenue.group);

  const water = createWaterSystem(0.22);
  scene.add(water.group);

  const foliage = buildFoliageSystem(tex);
  scene.add(foliage.group);

  const atmos = buildAtmosphere(tex);
  scene.add(atmos.group);

  /* Post-processing: RenderPass -> UnrealBloomPass -> OutputPass */
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1024, 576), 0.22, 0.45, 0.92);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  /* Smooth camera transitions */
  let camAnim = null;
  function fit(pos,target,aspect){
    // Maintain a horizontal view of the property in portrait orientations.
    const k=clamp(1.34/aspect,1,1.92);
    return new THREE.Vector3(...pos).sub(new THREE.Vector3(...target)).multiplyScalar(k).add(new THREE.Vector3(...target));
  }
  let preset=CAMERA_PRESETS.aerial;
  controls.addEventListener('start',()=>{camAnim=null;preset=null});
  function flyTo(presetKey) {
    const p = CAMERA_PRESETS[presetKey];
    if (!p) return;
    preset=p;
    camAnim = {
      startPos: camera.position.clone(),
      endPos: fit(p.pos,p.target,camera.aspect),
      startTgt: controls.target.clone(),
      endTgt: new THREE.Vector3(...p.target),
      t: 0
    };
  }

  function applyLighting(key) {
    state.lighting = LIGHTING_PRESETS[key] ? key : 'morning';
    const p = LIGHTING_PRESETS[state.lighting];
    skyMat.uniforms.uTop.value.set(p.skyTop);
    skyMat.uniforms.uHorizon.value.set(p.skyHorizon);
    skyMat.uniforms.uGround.value.set(p.skyGround);
    skyMat.uniforms.uSunDir.value.set(...p.sunDir).normalize();
    skyMat.uniforms.uSunColor.value.set(p.sunColor);
    skyMat.uniforms.uSunPower.value = p.sunPower;

    sun.position.set(...p.sunDir).normalize().multiplyScalar(115);
    sun.color.set(p.sunColor);
    sun.intensity = p.sunIntensity;
    hemi.color.set(p.hemiSky);
    hemi.groundColor.set(p.hemiGround);
    hemi.intensity = p.hemiIntensity;

    foyerLight.intensity = p.phase === 'night' ? 42 : p.phase === 'sunset' ? 18 : 0;
    colonnadeLight.intensity = p.phase === 'night' ? 36 : p.phase === 'sunset' ? 14 : 0;

    fog.color.set(p.fogColor);
    fog.density = state.fog ? p.fogDensity : 0;
    water.waterMat.uniforms.uSunDir.value.copy(skyMat.uniforms.uSunDir.value);
    water.waterMat.uniforms.uSunColor.value.set(p.sunColor);
    water.waterMat.uniforms.uFogColor.value.set(p.fogColor);
    water.waterMat.uniforms.uFogDensity.value = state.fog ? p.fogDensity : 0;
    water.waterMat.uniforms.uDeepColor.value.set(p.waterDeep);
    water.waterMat.uniforms.uShallowColor.value.set(p.waterShallow);

    atmos.mistMat.color.set(p.mistColor);
    atmos.mistMat.opacity = state.fog ? p.mistOpacity : 0;
    atmos.shaftMat.uniforms.uColor.value.set(p.shaftColor);
    atmos.shaftMat.uniforms.uIntensity.value = state.fog ? p.shaftIntensity : 0;
    avenue.coneMat.uniforms.uOpacity.value = state.fog ? p.lampCone : 0;

    bloomPass.strength = p.bloomStrength;
    bloomPass.radius = p.bloomRadius;
    bloomPass.threshold = p.bloomThreshold;
    renderer.toneMappingExposure = p.exposure;

    allEmissives.forEach((e) => { e.mat.emissiveIntensity = e[p.phase]; });

    // Rebuild PMREM reflection map so silver shell reflects accurate morning/sunset/night sky
    const oldEnv = envRT;
    envRT = buildEnvMap(renderer, skyMat);
    scene.environment = envRT.texture;
    oldEnv?.dispose();
  }

  function applyQuality(q) {
    state.quality = ['low', 'medium', 'high'].includes(q) ? q : 'high';
    const shadowSize=state.quality==='high'?2048:1024;
    if(sun.shadow.mapSize.x!==shadowSize){
      sun.shadow.map?.dispose();sun.shadow.map=null;
      sun.shadow.mapSize.setScalar(shadowSize);
    }
    if (state.quality === 'low') {
      state.reflections = false; state.fog = false; state.bloom = false; state.shadows = false;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.0));
    } else if (state.quality === 'medium') {
      state.reflections = true; state.fog = true; state.bloom = true; state.shadows = true;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      water.resize(384);
    } else {
      state.reflections = true; state.fog = true; state.bloom = true; state.shadows = true;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
      water.resize(512);
    }
    syncEffects();
    handleResize();
    needsRender = true;
  }

  let prevShadows = state.shadows;
  function syncEffects() {
    const shadowsChanged = prevShadows !== state.shadows;
    prevShadows = state.shadows;
    renderer.shadowMap.enabled = state.shadows;
    sun.castShadow = state.shadows;
    water.waterMat.uniforms.uUseReflection.value = state.reflections ? 1.0 : 0.0;
    atmos.group.visible = state.fog;
    const p = LIGHTING_PRESETS[state.lighting];
    fog.density = state.fog ? p.fogDensity : 0;
    water.waterMat.uniforms.uFogDensity.value = state.fog ? p.fogDensity : 0;
    avenue.coneMat.uniforms.uOpacity.value = state.fog ? p.lampCone : 0;
    if (shadowsChanged) {
      scene.traverse((o) => {
        if (o.isMesh && o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => { m.needsUpdate = true; });
        }
      });
    }
    needsRender = true;
  }

  let needsRender = true;
  function handleResize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    if(preset){
      const position=fit(preset.pos,preset.target,camera.aspect);
      if(camAnim)camAnim.endPos.copy(position);
      else camera.position.copy(position);
    }
    composer.setPixelRatio(renderer.getPixelRatio());
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
    needsRender = true;
  }
  const ro = new ResizeObserver(handleResize);
  ro.observe(container);
  handleResize();

  controls.addEventListener('change', () => { needsRender = true; });

  applyLighting(state.lighting);
  applyQuality(state.quality);

  /* Animation loop with accurate multi-pass stats & zero-cost pause */
  renderer.info.autoReset = false;
  const clock = new THREE.Clock();
  let simTime = 0, raf = 0, disposed = false;
  let lastStats = { calls: 0, triangles: 0 };
  const reflSkip = [atmos.group, foliage.tufts];

  function renderFrame() {
    renderer.info.reset();
    if (state.reflections) water.updateReflection(renderer, scene, camera, reflSkip);
    if (state.bloom) composer.render();
    else renderer.render(scene, camera);
    lastStats = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    };
  }

  function animate() {
    if (disposed) return;
    raf = requestAnimationFrame(animate);
    if(document.hidden)return;
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!state.paused) simTime += dt;

    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + dt * 1.15);
      const ease = camAnim.t * camAnim.t * (3 - 2 * camAnim.t);
      camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
      controls.target.lerpVectors(camAnim.startTgt, camAnim.endTgt, ease);
      if (camAnim.t >= 1) camAnim = null;
      needsRender = true;
    }
    controls.update();

    if (state.paused && !needsRender) return;
    needsRender = false;

    // Animate trams sliding gently along opposite avenue tracks
    avenue.trams[0].position.x = ((simTime * 8.2 + 52) % 190) - 70;
    avenue.trams[1].position.x = 120 - ((simTime * 7.4 + 14) % 190);
    // Animate outer-lane cars & bus
    avenue.vehicles.forEach((v) => {
      v.mesh.position.x += v.dir * v.speed * (state.paused ? 0 : dt);
      if (v.mesh.position.x > 125) v.mesh.position.x = -85;
      if (v.mesh.position.x < -85) v.mesh.position.x = 125;
    });
    // Wind sway + water ripples + drifting mist + fountain spray pulse
    foliage.swayUniforms.forEach((u) => { u.value = simTime; });
    water.waterMat.uniforms.uTime.value = simTime;
    water.spray.scale.set(1 + Math.sin(simTime * 5) * 0.08, 1 + Math.cos(simTime * 4.2) * 0.1, 1 + Math.sin(simTime * 5) * 0.08);
    atmos.mistLayers.forEach((ml) => {
      ml.mesh.position.x = ml.baseX + Math.sin(simTime * 0.12 * ml.speed + ml.phase) * 5.2;
      ml.mesh.position.z = ml.baseZ + Math.cos(simTime * 0.09 * ml.speed + ml.phase) * 3.8;
    });

    renderFrame();
  }

  function export4K() {
    const prevW = container.clientWidth, prevH = container.clientHeight;
    const prevPR = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    camera.aspect = 3840 / 2160;
    camera.updateProjectionMatrix();
    renderer.setSize(3840, 2160, false);
    composer.setPixelRatio(1);
    composer.setSize(3840, 2160);
    bloomPass.resolution.set(3840, 2160);
    renderFrame();
    const url = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url; a.download = `shell-pavilion-${state.lighting}-4k.png`;
    a.click();
    renderer.setPixelRatio(prevPR);
    camera.aspect = Math.max(1, prevW) / Math.max(1, prevH);
    camera.updateProjectionMatrix();
    renderer.setSize(prevW, prevH, false);
    composer.setPixelRatio(prevPR);
    composer.setSize(prevW, prevH);
    bloomPass.resolution.set(prevW, prevH);
    needsRender = true;
  }

  animate();

  return {
    state,
    presets: CAMERA_PRESETS,
    lightingPresets: Object.keys(LIGHTING_PRESETS),
    setLighting(k) { applyLighting(k); needsRender = true; },
    setQuality: applyQuality,
    flyTo(k) { flyTo(k); needsRender = true; },
    setEffect(name, val) { state[name] = !!val; syncEffects(); },
    setPaused(val) { state.paused = !!val; if (!state.paused) needsRender = true; },
    export4K,
    stats: () => ({ trees: foliage.treeCount, drawCalls: lastStats.calls, triangles: lastStats.triangles }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      tex.dispose();
      water.dispose();
      envRT.dispose();
      composer.dispose();
      scene.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of [].concat(o.material))m.dispose();if(o.isInstancedMesh)o.dispose()});
      renderer.dispose();renderer.forceContextLoss();
    }
  };
}

// The city uses the architectural core of the supplied pavilion. The tram
// avenue and surrounding blocks belong to the separate close-up scene.
export const pavilion={
  id:'pavilion', short:['Pavilion','ମଣ୍ଡପ୍'],
  name:['Cultural Shell Pavilion','ସାଂସ୍କୃତିକ ଶଙ୍ଖ ମଣ୍ଡପ୍'],
  text:['A pearl shell arches over the glass foyer beside the Assembly garden walk.','ବିଧାନସଭା ବଗିଚାନେ କାଚର୍ ଦୁଆର୍ ଉପରେ ଶଙ୍ଖ ଆକାରର୍ ଛାତ୍।']
};

export function installPavilion(city) {
  const {scene,ground:{h},mats}=city;
  // Tangent to the southwestern garden, with its foyer facing the circular walk.
  const angle=-255*Math.PI/180,co=Math.cos(angle),si=Math.sin(angle);
  const x=-497*si,z=-497*co;
  const at=(u,v)=>[x+co*u+si*v,z-si*u+co*v];
  const levels=[];
  for(let u=-47;u<=63;u+=10)for(let v=-37;v<=33;v+=10)levels.push(h(...at(u,v)));
  const y=Math.max(...levels)+.32;
  const world=(u,height,v)=>{const [a,b]=at(u,v);return new THREE.Vector3(a,y+height,b)};
  city.inPavilion=(a,b,r=0)=>{
    const u=(a-x)*co-(b-z)*si,v=(a-x)*si+(b-z)*co;
    return u>=-50-r&&u<=66+r&&v>=-41-r&&v<=43+r;
  };
  const tex=createTextures(true),core=buildShellPavilion(tex),hall=buildHistoricWing(tex,core.emissives,true);
  const precinct=new THREE.Group();
  precinct.name=pavilion.name[0];
  precinct.position.set(x,y,z);precinct.rotation.y=angle;
  scene.add(precinct);
  function block(u,b,v,w,H,d,mat){
    const box=new THREE.Mesh(new THREE.BoxGeometry(w,H,d),mat);
    box.position.set(u,b+H*.5,v);box.receiveShadow=city.Q.shadows;
    precinct.add(box);
  }
  const base=y-Math.min(...levels)+.5;
  block(8,-base,-2,110,base,70,mats.sandstone);
  const paving=new THREE.PlaneGeometry(110,70).rotateX(-Math.PI/2);
  const mat=new THREE.MeshStandardMaterial({map:city.T.paving,roughness:.84,color:0xe9dbce});
  const uv=paving.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*13,uv.getY(i)*8);
  const plaza=new THREE.Mesh(paving,mat);
  plaza.position.set(8,.019,-2);plaza.receiveShadow=city.Q.shadows;precinct.add(plaza);
  // A graded apron meets the footpath on the inside of the garden ring.
  const ramp=new THREE.PlaneGeometry(98,1,24,2).rotateX(-Math.PI/2);
  const pos=ramp.getAttribute('position');
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i)+8,t=pos.getZ(i)+.5,v=lerp(33,497-Math.sqrt(458*458-u*u),t);
    pos.setXYZ(i,u,lerp(.02,h(...at(u,v))-y+.185,t),v);
  }
  ramp.computeVertexNormals();
  const approach=new THREE.Mesh(ramp,mats.granite);approach.receiveShadow=city.Q.shadows;
  precinct.add(approach);
  for(const [u,v,w,d] of [[-31,-13,21,18],[-6.5,22.8,9.6,8.2],[53,8.5,8.2,6.2]]){
    block(u,.01,v,w+1,.18,d+1,mats.marble);
    block(u,.19,v,w,.045,d,mats.waterShallow);
  }
  block(53,.25,8.5,1.5,1.25,1.5,mats.marble);
  const bowl=new THREE.Mesh(new THREE.CylinderGeometry(1.5,.64,.48,20),mats.sandstone);
  bowl.position.set(53,1.56,8.5);precinct.add(bowl);
  // Batch the static architecture by shared material. Keep the ribbed shell
  // and glass normals intact, including both surfaces of the scallop.
  const buckets=new Map();
  for(const root of [core.group,hall]){
    root.updateMatrixWorld(true);
    root.traverse(o=>{
      if(!o.isMesh)return;
      const g=(o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()).applyMatrix4(o.matrixWorld);
      if(!g.attributes.normal)g.computeVertexNormals();
      if(!g.attributes.uv)g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(2*g.attributes.position.count),2));
      for(const attr of Object.keys(g.attributes))if(!['position','normal','uv'].includes(attr))g.deleteAttribute(attr);
      if(!buckets.has(o.material))buckets.set(o.material,[]);
      buckets.get(o.material).push(g);
    });
  }
  const materials=[mat];
  for(const [material,parts] of buckets){
    const mesh=new THREE.Mesh(mergeGeometries(parts),material);
    materials.push(material);
    mesh.castShadow=mesh.receiveShadow=city.Q.shadows&&!material.transparent;
    precinct.add(mesh);
    parts.forEach(g=>g.dispose());
  }
  city.nightHooks.push(n=>core.emissives.forEach(e=>e.mat.emissiveIntensity=lerp(e.day,e.night,n)));
  city.disposePavilion=()=>{materials.forEach(m=>m.dispose());tex.dispose()};
  city.labels.push({id:pavilion.id,name:pavilion.name[0],or:pavilion.name[1],
    p:world(5,24,0).toArray(),cam:world(-15,48,92).toArray(),text:pavilion.text[0]});
  city.pavilionShot=L=>({id:pavilion.id,name:pavilion.name[L],sub:pavilion.text[L],dur:16,fn:t=>{
    const k=clamp(1.4/city.camera.aspect,1,1.85),f=t*t*(3-2*t);
    const a=lerp(-.21,.35,t),r=lerp(83*k,47*Math.sqrt(k),f);
    return {p:world(6+Math.sin(a)*r,lerp(57*k,20*Math.sqrt(k),f),Math.cos(a)*r+4),
      l:world(lerp(6,1,f),10,lerp(-1,6,f))};
  }});
}
