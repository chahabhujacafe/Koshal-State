/* Koshal 3D geomap
 * Interactive terrain model of the proposed Koshal state.
 * Elevation: live SRTM-derived Terrain Tiles (AWS Open Data, Terrarium encoding) when the
 * browser can reach them, otherwise the built-in NOAA ETOPO1 grid (about 9 km).
 * District shapes, rivers, towns and proposed routes come from the portal's own data.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

/* ------------------------------------------------------------------ geography */
// Portal map coordinates: x = (lon - 82.25) * 280, y = (22.6 - lat) * 300
const toLL = (x, y) => [x / 280 + 82.25, 22.6 - y / 300];
const BOX = { lon0: 82.05, lon1: 85.62, lat0: 19.22, lat1: 22.78 };
const LON_C = (BOX.lon0 + BOX.lon1) / 2, LAT_C = (BOX.lat0 + BOX.lat1) / 2;
const KX = 111.32 * Math.cos(LAT_C * Math.PI / 180), KZ = 110.6; // km per degree
const W_KM = (BOX.lon1 - BOX.lon0) * KX, H_KM = (BOX.lat1 - BOX.lat0) * KZ;
const lonToX = lon => (lon - LON_C) * KX;
const latToZ = lat => (LAT_C - lat) * KZ;
const xToLon = x => x / KX + LON_C;
const zToLat = z => LAT_C - z / KZ;

const TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/* ------------------------------------------------------------- elevation sources */
function etopoSampler() {
  const E = window.KoshalETOPO;
  return (lon, lat) => {
    const fx = (lon - E.lon0) / E.step, fy = (E.lat1 - lat) / E.step;
    const x0 = Math.max(0, Math.min(E.w - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(E.h - 2, Math.floor(fy)));
    const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
    // smoothstep weights soften the coarse grid without inventing detail
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const z = E.z, i = y0 * E.w + x0;
    return (z[i] * (1 - sx) + z[i + 1] * sx) * (1 - sy) + (z[i + E.w] * (1 - sx) + z[i + E.w + 1] * sx) * sy;
  };
}
function tileXY(lon, lat, z) {
  const n = 2 ** z, r = lat * Math.PI / 180;
  return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
}
async function tileSampler(z, onProgress) {
  const url = window.KoshalTerrainURL || TILE_URL;
  const [ax, ay] = tileXY(BOX.lon0, BOX.lat1, z), [bx, by] = tileXY(BOX.lon1, BOX.lat0, z);
  const x0 = Math.floor(ax), x1 = Math.floor(bx), y0 = Math.floor(ay), y1 = Math.floor(by);
  const cols = x1 - x0 + 1, rows = y1 - y0 + 1, S = 256;
  const cv = document.createElement('canvas'); cv.width = cols * S; cv.height = rows * S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  let done = 0; const total = cols * rows;
  const load = (tx, ty) => new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    const t = setTimeout(() => rej(new Error('timeout')), 15000);
    im.onload = () => { clearTimeout(t); g.drawImage(im, (tx - x0) * S, (ty - y0) * S); onProgress && onProgress(++done / total); res(); };
    im.onerror = () => { clearTimeout(t); rej(new Error('tile')); };
    im.src = url.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
  });
  const jobs = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push(load(tx, ty));
  await Promise.all(jobs);
  const px = g.getImageData(0, 0, cv.width, cv.height).data, Wd = cv.width, Ht = cv.height;
  const elev = new Float32Array(Wd * Ht);
  for (let i = 0; i < elev.length; i++) elev[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
  return (lon, lat) => {
    const [fx0, fy0] = tileXY(lon, lat, z);
    const fx = (fx0 - x0) * S - 0.5, fy = (fy0 - y0) * S - 0.5;
    const ix = Math.max(0, Math.min(Wd - 2, Math.floor(fx))), iy = Math.max(0, Math.min(Ht - 2, Math.floor(fy)));
    const tx = fx - ix, ty = fy - iy, i = iy * Wd + ix;
    return (elev[i] * (1 - tx) + elev[i + 1] * tx) * (1 - ty) + (elev[i + Wd] * (1 - tx) + elev[i + Wd + 1] * tx) * ty;
  };
}

/* ------------------------------------------------------------------ colours */
const RAMP = [ // metres -> colour (Koshal districts)
  [-10, 0x2d6f8f], [0, 0x6a9a5b], [120, 0x7fae62], [220, 0xa8bd6e], [320, 0xcdbf78],
  [450, 0xc9a266], [600, 0xb07f50], [800, 0x8f6346], [1000, 0x7c5a4a], [1250, 0xd8d0c4]
];
const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function ramp(h, out) {
  if (h <= RAMP[0][0]) return out.setHex(RAMP[0][1]);
  for (let i = 1; i < RAMP.length; i++) {
    if (h <= RAMP[i][0]) { const t = (h - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]); tmpA.setHex(RAMP[i - 1][1]); tmpB.setHex(RAMP[i][1]); return out.copy(tmpA).lerp(tmpB, t); }
  }
  return out.setHex(RAMP[RAMP.length - 1][1]);
}

/* --------------------------------------------------------------- helpers */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}
const fmt = n => Math.round(n).toLocaleString('en-IN');
function parsePath(d) { // "M x,y x,y ... Z" polygons used by the portal
  const rings = []; let cur = null;
  d.replace(/([MLZ])|(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (m, cmd, x, y) => {
    if (cmd === 'M') { cur = []; rings.push(cur); } else if (cmd === 'Z') { cur = null; } else if (x != null) { if (!cur) { cur = []; rings.push(cur); } cur.push([+x, +y]); }
    return m;
  });
  return rings;
}

const DISTRICT_COL = ['#2e7d6b', '#3d8f7a', '#4a9a6f', '#2f6f86', '#5c8f4f', '#7b8f43', '#3b7f93', '#8a7a3c', '#4f7f5a', '#9a6a3a', '#5f6f9a'];

/* ================================================================= mount */
export function mountGeomap(root, ctx = {}, opts = {}) {
  const L = opts.lang || 0;
  const D = ctx.districts || [], NODES = ctx.nodes || {}, EXP = ctx.express || [], BULLET = ctx.bullet || [], AIR = ctx.airports || [];
  const PLACES = window.KoshalPlaces || [], CATS = window.KoshalPlaceCats || {};
  const RIVERS = window.KoshalRivers || [];
  const T = (en, or) => L ? or : en;

  /* ---------- DOM */
  root.innerHTML = '';
  root.classList.add('gmRoot');
  const canvas = h('canvas', { class: 'gmCanvas', 'aria-label': T('3D terrain map of Koshal', 'କୋଶଲର୍ 3D ନକ୍ସା') });
  const labels = h('div', { class: 'gmLabels', 'aria-hidden': 'true' });
  const loading = h('div', { class: 'gmLoading' }, h('div', { class: 'gmSpinner' }), h('p', { text: T('Building the terrain…', 'ନକ୍ସା ଗଢ଼ା ହେଉଛେ…') }), h('small', { class: 'gmProg' }));
  const touch = window.matchMedia && matchMedia('(hover: none)').matches;
  const HINT = touch ? T('Drag to turn · pinch to zoom · tap a district', 'ଘୁରାଉନ୍ · ଜିଲ୍ଲା ଛୁଅଁନ୍') : T('Move over the map to read elevation', 'ନକ୍ସା ଉପରେ ମାଉସ୍ ଆନୁନ୍');
  const readout = h('div', { class: 'gmReadout' }, HINT);
  const source = h('div', { class: 'gmSource' });
  const card = h('div', { class: 'gmCard', hidden: true });

  const layers = { districts: true, routes: true, rail: true, rivers: true, towns: true, places: false, contours: true };
  const layerDefs = [
    ['districts', T('District borders', 'ଜିଲ୍ଲା ସୀମା'), '#ffffff'], ['routes', T('Expressways', 'ଏକ୍ସପ୍ରେସ୍‌ୱେ'), '#ff7a45'],
    ['rail', T('Bullet train', 'ବୁଲେଟ୍ ଟ୍ରେନ୍'), '#6ea8ff'], ['rivers', T('Rivers', 'ନଏଦ୍'), '#56c2e6'],
    ['towns', T('Towns', 'ସହର୍'), '#ffe3a0'], ['places', T('Places to visit', 'ଦେଖିବାର୍ ଜାଗା'), '#f2b84b'], ['contours', T('Contours', 'ଉଚ୍ଚତା ରେଖା'), '#cfd8d3']
  ];
  const layerBox = h('div', { class: 'gmLayers' });
  layerDefs.forEach(([k, label, col]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(layers[k]), onclick: () => { layers[k] = !layers[k]; b.setAttribute('aria-pressed', String(layers[k])); applyLayers(); } },
      h('i', { style: 'background:' + col }), label);
    layerBox.appendChild(b);
  });
  const exInput = h('input', { type: 'range', min: '4', max: '30', step: '1', value: '12', 'aria-label': T('Height exaggeration', 'ଉଚ୍ଚତା') });
  const exVal = h('output', { text: '×12' });
  const distList = h('div', { class: 'gmDistList' });
  D.forEach((d, i) => distList.appendChild(h('button', { type: 'button', onclick: () => focusDistrict(i) }, h('i', { style: 'background:' + DISTRICT_COL[i % 11] }), d.name)));
  const panel = h('div', { class: 'gmPanel' },
    h('div', { class: 'gmPanelHead' }, h('small', { text: T('Koshal · 11 districts', 'କୋଶଲ · ୧୧ ଜିଲ୍ଲା') }), h('strong', { text: T('Terrain explorer', 'ଭୂଇଁର୍ ରୂପ୍') })),
    h('div', { class: 'gmGroup' }, h('span', { class: 'gmGroupLabel', text: T('Layers', 'ସ୍ତର') }), layerBox),
    h('div', { class: 'gmGroup' }, h('label', { class: 'gmGroupLabel' }, T('Height exaggeration ', 'ଉଚ୍ଚତା '), exVal), exInput),
    h('div', { class: 'gmGroup' }, h('span', { class: 'gmGroupLabel', text: T('Fly to a district', 'ଜିଲ୍ଲାକେ ଯିମା') }), distList));
  const tools = h('div', { class: 'gmTools' },
    tool('M3 10 12 3l9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', T('Reset view', 'ପହେଲା ଭଳି'), () => flyHome()),
    tool('M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5', T('Rotate', 'ଘୁରାଉନ୍'), (b) => { controls.autoRotate = !controls.autoRotate; b.setAttribute('aria-pressed', String(controls.autoRotate)); }),
    tool('M5 3l14 9-14 9V3z', T('Take a tour', 'ବୁଲାଉନ୍'), () => tour()),
    tool('M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7', T('Full screen', 'ପୂରା ପରଦା'), () => { const el = stage; if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen && el.requestFullscreen(); }));
  function tool(d, label, fn) {
    const b = h('button', { type: 'button', class: 'gmTool', title: label, 'aria-label': label });
    b.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
    b.addEventListener('click', () => fn(b)); return b;
  }
  const compass = h('div', { class: 'gmCompass', title: 'North' }); compass.innerHTML = '<svg viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="20" r="18" fill="rgba(6,30,28,.65)" stroke="rgba(255,255,255,.35)"/><path d="M20 6l5 14h-10z" fill="#ff7a45"/><path d="M20 34l-5-14h10z" fill="#e9efe9"/><text x="20" y="5" font-size="0" /></svg>';
  const stage = h('div', { class: 'gmStage' }, canvas, labels, panel, tools, compass, card, readout, source, loading);
  root.appendChild(stage);
  root.appendChild(h('p', { class: 'gmNote' }, T('Heights are exaggerated so the hills read clearly. District borders, rivers, towns and the proposed expressways and bullet train come from the Koshal portal data; routes are proposals and alignments are illustrative.',
    'ଉଚ୍ଚତା ବଢ଼ାଇ ଦେଖାହେଇଛେ। ରାସ୍ତା ଆର୍ ରେଲ୍ ପ୍ରସ୍ତାବ୍ ଲାଗି।')));

  /* ---------- three.js scene */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b2624);
  scene.fog = new THREE.Fog(0x0b2624, 420, 900);
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 3000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.07; controls.maxPolarAngle = 1.32; controls.minDistance = 40; controls.maxDistance = 900;
  controls.autoRotateSpeed = 0.5; controls.screenSpacePanning = false;
  scene.add(new THREE.HemisphereLight(0xe9f3ff, 0x3a3020, 0.85));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4); sun.position.set(-260, 320, -180); scene.add(sun); // light from the north-west, as on printed relief maps

  /* district raster: which district does each point fall in? */
  const RW = 960, RH = 1070, owner = new Int8Array(RW * RH).fill(-1);
  {
    const rast = document.createElement('canvas'); rast.width = RW; rast.height = RH;
    const rg = rast.getContext('2d', { willReadFrequently: true });
    D.forEach((d, i) => { // one pass per district; a pixel belongs to it when mostly covered
      rg.clearRect(0, 0, RW, RH); rg.fillStyle = '#fff'; rg.fill(new Path2D(d.path));
      const a = rg.getImageData(0, 0, RW, RH).data;
      for (let k = 0; k < owner.length; k++) if (a[k * 4 + 3] > 127) owner[k] = i;
    });
  }
  const districtAt = (lon, lat) => {
    const x = Math.round((lon - 82.25) * 280), y = Math.round((22.6 - lat) * 300);
    if (x < 0 || y < 0 || x >= RW || y >= RH) return -1;
    return owner[y * RW + x];
  };

  /* terrain mesh */
  const SEG = 300;
  const geo = new THREE.PlaneGeometry(W_KM, H_KM, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, N = pos.count;
  const elev = new Float32Array(N), dist = new Int8Array(N), colors = new Float32Array(N * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('elev', new THREE.BufferAttribute(elev, 1));
  for (let i = 0; i < N; i++) dist[i] = districtAt(xToLon(pos.getX(i)), zToLat(pos.getZ(i)));
  const uniforms = { uContour: { value: 1 }, uHi: { value: -1 } };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uContour = uniforms.uContour;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float elev;\nvarying float vElev;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvElev = elev;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uContour;\nvarying float vElev;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (uContour > 0.5 && vElev > 5.0) {
        float c = vElev / 50.0; float f = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 1e-4);
        float line = 1.0 - min(f, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, line * 0.45);
      }`);
  };
  const terrain = new THREE.Mesh(geo, mat); scene.add(terrain);
  // base slab so the model reads as a physical relief
  const base = new THREE.Mesh(new THREE.BoxGeometry(W_KM, 6, H_KM), new THREE.MeshStandardMaterial({ color: 0x163b37, roughness: 1 }));
  base.position.y = -3.2; scene.add(base);

  let sample = etopoSampler(), ex = 12, srcName = 'etopo';
  const KM = 0.001; // metres -> km
  const yAt = (lon, lat) => Math.max(sample(lon, lat), 0) * KM * ex;

  function buildHeights() {
    for (let i = 0; i < N; i++) elev[i] = sample(xToLon(pos.getX(i)), zToLat(pos.getZ(i)));
    applyHeights(); paint();
  }
  function applyHeights() {
    for (let i = 0; i < N; i++) pos.setY(i, Math.max(elev[i], 0) * KM * ex);
    pos.needsUpdate = true; geo.attributes.elev.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
  }
  const cIn = new THREE.Color(), cOut = new THREE.Color(), grey = new THREE.Color(0x8d9a92), hiCol = new THREE.Color(0xffd27a);
  let hiDistrict = -1;
  function paint() {
    for (let i = 0; i < N; i++) {
      const e = elev[i], d = dist[i];
      ramp(e, cIn);
      if (e < 1) cIn.setHex(0x2d6f8f);
      if (d < 0) { cOut.copy(cIn).lerp(grey, 0.62).multiplyScalar(0.62); colors.set([cOut.r, cOut.g, cOut.b], i * 3); }
      else { if (d === hiDistrict) cIn.lerp(hiCol, 0.28); colors.set([cIn.r, cIn.g, cIn.b], i * 3); }
    }
    geo.attributes.color.needsUpdate = true;
  }

  /* overlays */
  const overlay = new THREE.Group(); scene.add(overlay);
  const groups = {};
  const lift = () => 0.35 + ex * 0.04;
  function drape(points, step = 1.2, extra = 0) { // points: [[lon,lat],...] -> Vector3 sampled every ~step km
    const out = [];
    for (let k = 0; k < points.length - 1; k++) {
      const [a0, b0] = points[k], [a1, b1] = points[k + 1];
      const dx = (a1 - a0) * KX, dz = (b1 - b0) * KZ, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step));
      for (let s = 0; s < n; s++) { const t = s / n, lo = a0 + (a1 - a0) * t, la = b0 + (b1 - b0) * t; out.push(new THREE.Vector3(lonToX(lo), yAt(lo, la) + lift() + extra, latToZ(la))); }
    }
    const [lo, la] = points[points.length - 1]; out.push(new THREE.Vector3(lonToX(lo), yAt(lo, la) + lift() + extra, latToZ(la)));
    return out;
  }
  function ribbon(pts, width, color, opacity = 1, emissive = 0) {
    // flat strip facing up, wide enough to read from far away
    const n = pts.length, p = new Float32Array(n * 6), idx = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * width / 2, nz = dx / l * width / 2;
      p.set([pts[i].x + nx, pts[i].y, pts[i].z + nz, pts[i].x - nx, pts[i].y, pts[i].z - nz], i * 6);
      if (i < n - 1) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity >= 1, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
    return new THREE.Mesh(g, m);
  }
  const nodeLL = name => { const n = NODES[name]; return n ? toLL(n.x, n.y) : null; };
  const movers = [];
  function buildOverlays() {
    overlay.clear(); movers.length = 0; traffic.length = 0; trains.length = 0;
    Object.keys(groups).forEach(k => delete groups[k]);
    const G = k => (groups[k] = groups[k] || new THREE.Group(), overlay.add(groups[k]), groups[k]);
    // district borders: shared edges thin, outer state border bold
    const edgeCount = new Map(), key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
    const rings = D.map(d => parsePath(d.path));
    rings.forEach(rs => rs.forEach(r => { for (let i = 0; i < r.length; i++) { const a = r[i].join(','), b = r[(i + 1) % r.length].join(','); const k = key(a, b); edgeCount.set(k, (edgeCount.get(k) || 0) + 1); } }));
    const gB = G('districts');
    rings.forEach(rs => rs.forEach(r => {
      // split ring into runs of inner vs outer edges
      let run = [r[0]], outer = edgeCount.get(key(r[0].join(','), r[1 % r.length].join(','))) === 1;
      const flush = () => { if (run.length > 1) { const pts = drape(run.map(([x, y]) => toLL(x, y)), 1.5, outer ? 0.25 : 0.1); gB.add(ribbon(pts, outer ? 1.6 : 0.55, outer ? 0xfff3d6 : 0xffffff, outer ? 1 : 0.55)); } };
      for (let i = 1; i <= r.length; i++) {
        const p = r[i % r.length], prev = r[i - 1], isOuter = edgeCount.get(key(prev.join(','), p.join(','))) === 1;
        if (isOuter !== outer) { flush(); run = [prev]; outer = isOuter; }
        run.push(p);
      }
      flush();
    }));
    // rivers
    const gR = G('rivers');
    RIVERS.forEach((r, i) => gR.add(ribbon(drape(r, 1.2, 0.05), i ? 1.6 : 2.6, 0x56c2e6, 0.95)));
    // expressways: textured six-lane roads with a median, shoulders, embankments,
    // bridges where they cross rivers, cloverleaf interchanges and moving traffic
    const gE = G('routes');
    const riverSegs = RIVERS.map(r => r.map(([lo, la]) => [lonToX(lo), latToZ(la)]));
    const nodeUse = {};
    EXP.forEach(([, stops]) => stops.forEach(n => { nodeUse[n] = (nodeUse[n] || 0) + 1; }));
    EXP.forEach(([name, stops]) => {
      const ll = stops.map(nodeLL).filter(Boolean); if (ll.length < 2) return;
      let pts = smooth(drape(ll, 1.0, 0.25));
      pts = bridgeLift(pts, riverSegs, 1.1 + ex * 0.05);
      gE.add(roadStrip(pts, ROAD_W, roadTex(), 9));
      gE.add(skirts(pts, ROAD_W, 0.75 + ex * 0.02, 0x7c7a52, 1.1));
      gE.add(piers(pts, 0.9, 0xbdb8ad, 0.18));
      addTraffic(gE, pts, ROAD_W);
    });
    Object.entries(nodeUse).forEach(([n, c]) => { if (c >= 2 && n !== 'Hirakhand City') { const l = nodeLL(n); if (l) gE.add(cloverleaf(l)); } });
    const cap = nodeLL('Hirakhand City'); if (cap) gE.add(cloverleaf(cap, 1.35));
    // bullet train: concrete viaduct with twin tracks, pylons and a moving train
    const gT = G('rail');
    const bl = BULLET.map(nodeLL).filter(Boolean);
    if (bl.length > 1) {
      const pts = smooth(drape(bl, 1.0, 2.0 + ex * 0.09));
      gT.add(roadStrip(pts, 1.25, railTex(), 6));
      gT.add(skirts(pts, 1.25, 0.32, 0xd9d4ca));
      gT.add(piers(pts, 1.6, 0xcfcac0, 0.22, true));
      addTrain(gT, pts);
    }
    applyLayers();
  }

  const ROAD_W = 2.6;
  let _roadTex = null, _railTex = null, _rampTex = null;
  function roadTex() { // across: shoulder | 3 lanes | median | 3 lanes | shoulder ; along: dashed lane lines
    if (_roadTex) return _roadTex;
    const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d');
    g.fillStyle = '#3a3c3f'; g.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 2600; i++) { const v = 40 + Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(Math.random() * 128, Math.random() * 512, 1.5, 1.5); }
    g.fillStyle = '#8b877d'; g.fillRect(0, 0, 8, 512); g.fillRect(120, 0, 8, 512);            // paved shoulders
    g.fillStyle = '#4f7a3a'; g.fillRect(58, 0, 12, 512);                                       // planted median
    g.fillStyle = '#c9c6bd'; g.fillRect(63, 0, 2, 512);                                        // crash barrier
    g.fillStyle = '#f4f1e6'; g.fillRect(8, 0, 2, 512); g.fillRect(118, 0, 2, 512);             // edge lines
    g.fillStyle = '#e8c547'; g.fillRect(55, 0, 2, 512); g.fillRect(71, 0, 2, 512);             // inner edge lines
    g.fillStyle = '#f4f1e6';
    for (const x of [24, 40, 87, 103]) for (let y = 0; y < 512; y += 128) g.fillRect(x, y, 2, 64); // lane dashes
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return (_roadTex = t);
  }
  function rampTex() {
    if (_rampTex) return _rampTex;
    const c = document.createElement('canvas'); c.width = 32; c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#3d3f42'; g.fillRect(0, 0, 32, 128); g.fillStyle = '#8b877d'; g.fillRect(0, 0, 4, 128); g.fillRect(28, 0, 4, 128);
    g.fillStyle = '#f4f1e6'; g.fillRect(4, 0, 2, 128); g.fillRect(26, 0, 2, 128);
    const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return (_rampTex = t);
  }
  function railTex() { // concrete deck, ballast, sleepers and two pairs of rails
    if (_railTex) return _railTex;
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#d8d3c8'; g.fillRect(0, 0, 128, 256);
    for (const x0 of [14, 70]) {
      g.fillStyle = '#7d766c'; g.fillRect(x0, 0, 44, 256);
      g.fillStyle = '#b8b0a2'; for (let y = 0; y < 256; y += 10) g.fillRect(x0 + 3, y, 38, 5);
      g.fillStyle = '#e9edf2'; g.fillRect(x0 + 10, 0, 3, 256); g.fillRect(x0 + 31, 0, 3, 256);
    }
    g.fillStyle = '#9aa3ad'; g.fillRect(0, 0, 5, 256); g.fillRect(123, 0, 5, 256);
    const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return (_railTex = t);
  }
  function stripFrame(pts, width) { // left/right edge points and cumulative length
    const n = pts.length, L = [], R = [], len = [0];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * width / 2, nz = dx / l * width / 2;
      L.push(new THREE.Vector3(pts[i].x + nx, pts[i].y, pts[i].z + nz)); R.push(new THREE.Vector3(pts[i].x - nx, pts[i].y, pts[i].z - nz));
      if (i) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
    }
    return { L, R, len };
  }
  function roadStrip(pts, width, tex, tileKm) {
    const { L, R, len } = stripFrame(pts, width), n = pts.length;
    const p = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
    for (let i = 0; i < n; i++) {
      p.set([L[i].x, L[i].y, L[i].z, R[i].x, R[i].y, R[i].z], i * 6);
      uv.set([0, len[i] / tileKm, 1, len[i] / tileKm], i * 4);
      if (i < n - 1) { const q = i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  }
  function skirts(pts, width, depth, color, spread = 0) { // embankment slopes (spread > 0) or deck sides down from both edges
    const { L, R } = stripFrame(pts, width), W2 = stripFrame(pts, width + spread * 2), n = pts.length, p = [], idx = [];
    // over a bridge the sides become a thin deck slab instead of an earth bank
    const clearance = pts.map(q => q.y - (yAt(xToLon(q.x), zToLat(q.z)) + lift()));
    [[L, W2.L], [R, W2.R]].forEach(([E, F]) => {
      const b = p.length / 3;
      for (let i = 0; i < n; i++) {
        const bridge = spread > 0 && clearance[i] > 0.7, dd = bridge ? 0.28 : depth, G2 = bridge ? E[i] : F[i];
        p.push(E[i].x, E[i].y, E[i].z, G2.x, E[i].y - dd, G2.z); if (i < n - 1) { const q = b + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide }));
  }
  function piers(pts, everyKm, color, radius, always = false) { // columns wherever the deck stands clear of the ground
    const list = []; let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      acc += pts[i].distanceTo(pts[i - 1]); if (acc < everyKm) continue; acc = 0;
      const p = pts[i], gy = yAt(xToLon(p.x), zToLat(p.z)) + lift() * 0.5, hgt = p.y - gy;
      if (always ? hgt > 0.15 : hgt > 0.6) list.push([p, gy, hgt]);
    }
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(radius, radius * 1.3, 1, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), Math.max(1, list.length));
    const o = new THREE.Object3D();
    list.forEach(([p, gy, hgt], i) => { o.position.set(p.x, gy + hgt / 2, p.z); o.scale.set(1, hgt, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.count = list.length; return m;
  }
  function segX(a, b, c, d) { // 2D segment intersection -> point or null
    const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
  }
  function bridgeLift(pts, rivers, clear) { // raise the deck over river crossings, with ramps either side
    const xs = [];
    for (let i = 1; i < pts.length; i++) for (const r of rivers) for (let k = 1; k < r.length; k++) {
      const hit = segX([pts[i - 1].x, pts[i - 1].z], [pts[i].x, pts[i].z], r[k - 1], r[k]); if (hit) xs.push(hit);
    }
    if (!xs.length) return pts;
    return pts.map(p => {
      let best = 1e9, deck = 0;
      for (const [x, z] of xs) { const d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; deck = yAt(xToLon(x), zToLat(z)) + lift() + clear; } }
      const w = best < 2.2 ? 1 : best > 5 ? 0 : 1 - (best - 2.2) / 2.8, s = w * w * (3 - 2 * w);
      return p.clone().setY(Math.max(p.y, p.y * (1 - s) + deck * s));
    });
  }
  function cloverleaf([lo, la], k = 1) { // ring ramp with four loops where expressways meet
    const g = new THREE.Group(), cx = lonToX(lo), cz = latToZ(la);
    const ring = (ox, oz, r, n = 40) => { const pts = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, x = cx + ox + Math.cos(a) * r, z = cz + oz + Math.sin(a) * r; pts.push(new THREE.Vector3(x, yAt(xToLon(x), zToLat(z)) + lift() + 0.55, z)); } return pts; };
    g.add(roadStrip(ring(0, 0, 2.3 * k), 0.75, rampTex(), 2));
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.add(roadStrip(ring(sx * 2.2 * k, sz * 2.2 * k, 1.1 * k, 24), 0.55, rampTex(), 1.5));
    return g;
  }
  const VEH_COL = [0xf2f2f2, 0xd94a3a, 0x2f5fbf, 0x1d1d1f, 0xe8c547, 0x9aa0a6, 0x2e8b57, 0xf08a24];
  function addTraffic(group, pts, width) {
    const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
    const per = Math.max(10, Math.round(len / 6)), lanes = [0.22, 0.31, 0.4].map(f => f * width);
    const cars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.17, 0.55), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }), per * 2);
    const trucks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 1.05), new THREE.MeshStandardMaterial({ roughness: 0.6 }), Math.ceil(per / 3) * 2);
    const c = new THREE.Color(), list = [];
    for (let i = 0; i < per * 2; i++) { cars.setColorAt(i, c.setHex(VEH_COL[i % VEH_COL.length])); list.push({ m: cars, i, dir: i % 2 ? 1 : -1, lane: lanes[i % 3 === 2 ? 1 : (i % 3)], off: Math.random(), v: (0.85 + Math.random() * 0.35) * 22 / len }); }
    for (let i = 0; i < trucks.count; i++) { trucks.setColorAt(i, c.setHex([0xe9e4d8, 0x3b6ea5, 0xc0392b][i % 3])); list.push({ m: trucks, i, dir: i % 2 ? 1 : -1, lane: lanes[0] * 0.9, off: Math.random(), v: 0.7 * 22 / len }); }
    group.add(cars, trucks); traffic.push({ curve, list });
  }
  function addTrain(group, pts) {
    const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength(), carsN = 8;
    const m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.19, 0.75, 4, 10), new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.3, metalness: 0.4 }), carsN);
    const stripe = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.07, 0.8), new THREE.MeshStandardMaterial({ color: 0x2357d8, roughness: 0.5 }), carsN);
    group.add(m, stripe); trains.push({ curve, m, stripe, carsN, gap: 1.02 / len, v: 30 / len });
  }
  const traffic = [], trains = [];
  function smooth(pts) { if (pts.length < 4) return pts; const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); return c.getSpacedPoints(Math.max(20, pts.length)); }
  function addMovers(group, pts, color, count, speed, size = 1.1) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 10, 8), new THREE.MeshBasicMaterial({ color, toneMapped: false }), count);
    group.add(m); movers.push({ m, curve, count, speed: speed / curve.getLength() * 60, off: Math.random() });
  }
  function applyLayers() {
    Object.entries(groups).forEach(([k, g]) => { g.visible = !!layers[k]; });
    uniforms.uContour.value = layers.contours ? 1 : 0;
    labels.classList.toggle('gmNoTowns', !layers.towns); labels.classList.toggle('gmNoPlaces', !layers.places); labels.classList.toggle('gmNoDist', !layers.districts);
  }

  /* labels (DOM, projected each frame) */
  const labelItems = [];
  function addLabel(lon, lat, el, lift = 0) { labels.appendChild(el); labelItems.push({ lon, lat, el, lift }); }
  D.forEach((d, i) => {
    if (!d.mid) return; const [lo, la] = toLL(d.mid[0], d.mid[1]);
    addLabel(lo, la, h('button', { type: 'button', class: 'gmLab gmLabDist', onclick: () => focusDistrict(i) }, L && window.KoshalDistrictOr ? window.KoshalDistrictOr[d.slug] || d.name : d.name), 6);
  });
  const townSet = new Set([...BULLET, ...EXP.flatMap(e => e[1]), ...AIR]);
  townSet.forEach(name => {
    const ll = nodeLL(name); if (!ll) return; const cap = name === 'Hirakhand City';
    addLabel(ll[0], ll[1], h('div', { class: 'gmLab gmLabTown' + (cap ? ' gmCap' : '') }, h('i'), name + (AIR.includes(name) ? ' ✈' : '')), 1.5);
  });
  PLACES.forEach((p, i) => {
    const c = (CATS[p.cat] || {}).color || '#f2b84b';
    addLabel(p.lon, p.lat, h('button', { type: 'button', class: 'gmLab gmLabPlace', title: p.name, style: '--c:' + c, onclick: () => showPlace(p) }, h('i', { text: String(i + 1) }), h('span', { text: p.name })), 1);
  });
  const v3 = new THREE.Vector3();
  function placeLabels() {
    const w = canvas.clientWidth, hgt = canvas.clientHeight, camDist = camera.position.distanceTo(controls.target);
    labels.classList.toggle('gmFar', camDist > 470); labels.classList.toggle('gmNear', camDist < 230);
    for (const it of labelItems) {
      v3.set(lonToX(it.lon), yAt(it.lon, it.lat) + it.lift + lift(), latToZ(it.lat)).project(camera);
      const vis = v3.z < 1 && v3.x > -1.1 && v3.x < 1.1 && v3.y > -1.1 && v3.y < 1.1;
      it.el.style.display = vis ? '' : 'none';
      if (vis) it.el.style.transform = `translate(${((v3.x + 1) / 2 * w).toFixed(1)}px,${((1 - v3.y) / 2 * hgt).toFixed(1)}px)`;
    }
  }

  /* interaction */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let hoverRAF = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (hoverRAF) return; hoverRAF = requestAnimationFrame(() => {
      hoverRAF = 0; const r = canvas.getBoundingClientRect();
      mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(mouse, camera); const hit = ray.intersectObject(terrain)[0];
      if (!hit) { readout.textContent = HINT; setHi(-1); return; }
      const lon = xToLon(hit.point.x), lat = zToLat(hit.point.z), d = districtAt(lon, lat), m = Math.max(0, sample(lon, lat));
      readout.innerHTML = '';
      readout.append(h('b', { text: d >= 0 ? D[d].name : T('Outside Koshal', 'କୋଶଲ ବାହାରେ') }), ' · ' + fmt(m) + ' m · ' + lat.toFixed(2) + '°N ' + lon.toFixed(2) + '°E');
      setHi(d);
    });
  });
  canvas.addEventListener('pointerleave', () => setHi(-1));
  let downAt = null;
  canvas.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; controls.autoRotate = false; });
  canvas.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(mouse, camera); const hit = ray.intersectObject(terrain)[0]; if (!hit) return;
    const d = districtAt(xToLon(hit.point.x), zToLat(hit.point.z)); if (d >= 0) focusDistrict(d);
  });
  function setHi(d) { if (d === hiDistrict) return; hiDistrict = d; paint(); }

  function showDistrict(i) {
    const d = D[i]; card.hidden = false; card.innerHTML = '';
    let hi = -Infinity, hiAt = null;
    for (let k = 0; k < N; k++) if (dist[k] === i && elev[k] > hi) { hi = elev[k]; hiAt = k; }
    card.append(
      h('button', { type: 'button', class: 'gmClose', 'aria-label': 'Close', onclick: () => { card.hidden = true; } }, '×'),
      h('small', { text: T('District', 'ଜିଲ୍ଲା') + (d.hq ? ' · HQ ' + d.hq : '') }), h('h3', { text: d.name }),
      d.tag ? h('p', { text: d.tag }) : null,
      h('dl', null,
        d.pop ? h('div', null, h('dt', { text: T('Population 2011', 'ଲୋକସଂଖ୍ୟା') }), h('dd', { text: fmt(d.pop) })) : null,
        d.area ? h('div', null, h('dt', { text: T('Area', 'ଆୟତନ') }), h('dd', { text: fmt(d.area) + ' km²' })) : null,
        hiAt != null ? h('div', null, h('dt', { text: T('Highest point on this map', 'ସବୁଠୁଁ ଉଚ୍ଚା') }), h('dd', { text: '≈ ' + fmt(hi) + ' m' })) : null),
      h('a', { class: 'gmLink', href: '#/districts/' + d.slug }, T('Open the district guide →', 'ଜିଲ୍ଲାର୍ ପେଜ୍ →')));
  }
  function showPlace(p) {
    card.hidden = false; card.innerHTML = '';
    card.append(h('button', { type: 'button', class: 'gmClose', 'aria-label': 'Close', onclick: () => { card.hidden = true; } }, '×'),
      h('small', { text: ((CATS[p.cat] || {}).en || '') }), h('h3', { text: p.name }), h('p', { class: 'gmOr', lang: 'spv', text: p.or }),
      h('p', { text: p.blurb.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.') }),
      h('dl', null, h('div', null, h('dt', { text: T('Elevation', 'ଉଚ୍ଚତା') }), h('dd', { text: '≈ ' + fmt(Math.max(0, sample(p.lon, p.lat))) + ' m' })), h('div', null, h('dt', { text: T('Best time', 'ଭଲ୍ ସମିଆ') }), h('dd', { text: p.best || '—' }))),
      h('a', { class: 'gmLink', href: '#/places?place=' + p.id }, T('Open in the places atlas →', 'ନକ୍ସାନେ ଦେଖୁନ୍ →')),
      p.model ? h('a', { class: 'gmLink', href: '#/landmarks?model=' + p.model }, T('See the 3D model →', '3D ନେ ଦେଖୁନ୍ →')) : null);
    flyTo(lonToX(p.lon), yAt(p.lon, p.lat), latToZ(p.lat), 120, null, true);
  }

  /* camera motion */
  let anim = null;
  function flyTo(x, y, z, distance = 200, dirOverride, shift = false) {
    const dir = dirOverride || camera.position.clone().sub(controls.target).normalize();
    if (dir.y < 0.35) { dir.y = 0.55; dir.normalize(); }
    const toT = new THREE.Vector3(x, y, z);
    if (shift && canvas.clientWidth > 900) { const right = new THREE.Vector3().crossVectors(camera.up, dir).normalize(); toT.addScaledVector(right, distance * 0.06); }
    const toP = toT.clone().addScaledVector(dir, distance);
    anim = { t0: performance.now(), dur: 1400, fromT: controls.target.clone(), fromP: camera.position.clone(), toT, toP };
  }
  function focusDistrict(i) {
    const d = D[i]; if (!d) return; controls.autoRotate = false;
    let sx = 0, sz = 0, c = 0, maxR = 0;
    for (let k = 0; k < N; k++) if (dist[k] === i) { sx += pos.getX(k); sz += pos.getZ(k); c++; }
    if (!c) return; sx /= c; sz /= c;
    for (let k = 0; k < N; k++) if (dist[k] === i) maxR = Math.max(maxR, Math.hypot(pos.getX(k) - sx, pos.getZ(k) - sz));
    flyTo(sx, yAt(xToLon(sx), zToLat(sz)), sz, Math.max(160, maxR * 3.4), null, true);
    showDistrict(i); setHi(i);
  }
  const HOME_DIR = new THREE.Vector3(0.05, 0.92, 0.72).normalize();
  function flyHome() { card.hidden = true; const wide = canvas.clientWidth > 900; flyTo(wide ? -34 : 0, 0, 22, wide ? 560 : 640, HOME_DIR.clone()); }
  let touring = null;
  function tour() {
    if (touring) { clearInterval(touring); touring = null; return; }
    const order = [0, 1, 2, 3, 4, 5, 6, 10, 7, 8, 9].filter(i => D[i]); let k = 0;
    const step = () => { focusDistrict(order[k % order.length]); k++; if (k > order.length) { clearInterval(touring); touring = null; flyHome(); } };
    step(); touring = setInterval(step, 4200);
  }

  /* exaggeration */
  let exTimer = 0;
  exInput.addEventListener('input', () => {
    ex = +exInput.value; exVal.textContent = '×' + ex; applyHeights();
    clearTimeout(exTimer); exTimer = setTimeout(buildOverlays, 120);
  });

  /* resize + loop */
  function resize() { const w = canvas.clientWidth, hh = canvas.clientHeight; if (!w || !hh) return; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  let visible = true; const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(canvas);
  const clock = new THREE.Clock(), mo = new THREE.Object3D();
  let raf = 0;
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    if (anim) {
      const k = Math.min(1, (performance.now() - anim.t0) / anim.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      controls.target.lerpVectors(anim.fromT, anim.toT, e); camera.position.lerpVectors(anim.fromP, anim.toP, e);
      if (k >= 1) anim = null;
    }
    controls.update();
    for (const mv of movers) { for (let i = 0; i < mv.count; i++) { const u = (mv.off + i / mv.count + t * mv.speed * 0.01) % 1; mo.position.copy(mv.curve.getPointAt(u)); mo.position.y += 0.4; mo.updateMatrix(); mv.m.setMatrixAt(i, mo.matrix); } mv.m.instanceMatrix.needsUpdate = true; }
    for (const tr of traffic) for (const v of tr.list) {
      let u = (v.off + t * v.v * 0.05) % 1; if (v.dir < 0) u = 1 - u;
      const p = tr.curve.getPointAt(u), tg = tr.curve.getTangentAt(u).multiplyScalar(v.dir);
      const side = new THREE.Vector3(-tg.z, 0, tg.x).normalize().multiplyScalar(v.lane);
      mo.position.copy(p).add(side); mo.position.y += 0.1; mo.lookAt(mo.position.x + tg.x, mo.position.y + tg.y, mo.position.z + tg.z); mo.updateMatrix(); v.m.setMatrixAt(v.i, mo.matrix);
    }
    for (const tr of traffic) { tr.list[0].m.instanceMatrix.needsUpdate = true; tr.list[tr.list.length - 1].m.instanceMatrix.needsUpdate = true; }
    for (const tn of trains) {
      const head = (t * tn.v * 0.05) % 1;
      for (let i = 0; i < tn.carsN; i++) {
        const u = (head - i * tn.gap + 1) % 1, p = tn.curve.getPointAt(u), tg = tn.curve.getTangentAt(u);
        mo.position.copy(p); mo.position.y += 0.22; mo.lookAt(p.x + tg.x, mo.position.y + tg.y, p.z + tg.z); mo.rotateX(Math.PI / 2); mo.updateMatrix(); tn.m.setMatrixAt(i, mo.matrix);
        mo.rotateX(-Math.PI / 2); mo.position.y -= 0.02; mo.updateMatrix(); tn.stripe.setMatrixAt(i, mo.matrix);
      }
      tn.m.instanceMatrix.needsUpdate = true; tn.stripe.instanceMatrix.needsUpdate = true;
    }
    const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    compass.style.transform = 'rotate(' + (az * 180 / Math.PI) + 'deg)';
    renderer.render(scene, camera);
    placeLabels();
  }

  /* data source */
  function setSource(kind) {
    srcName = kind;
    source.innerHTML = '';
    source.append(kind === 'srtm'
      ? h('span', null, T('Elevation: ', 'ଉଚ୍ଚତା: '), h('a', { href: 'https://registry.opendata.aws/terrain-tiles/', target: '_blank', rel: 'noopener noreferrer', text: 'Terrain Tiles on AWS' }), ' (SRTM and other public data, ≈600 m)')
      : h('span', null, T('Elevation: ', 'ଉଚ୍ଚତା: '), h('a', { href: 'https://www.ncei.noaa.gov/products/etopo-global-relief-model', target: '_blank', rel: 'noopener noreferrer', text: 'NOAA ETOPO1' }), ' (≈9 km grid, built in)'));
  }

  /* start */
  buildHeights(); buildOverlays(); setSource('etopo');
  resize(); camera.position.set(0, 470, 380); controls.target.set(0, 0, 18); controls.update();
  loop();
  loading.querySelector('p').textContent = T('Loading sharper terrain…', 'ଆହୁରି ସଫା ନକ୍ସା ଲୋଡ୍ ହେଉଛେ…');
  const startDistrict = new URLSearchParams(location.hash.split('?')[1] || '').get('district');
  const startIdx = D.findIndex(d => d.slug === startDistrict);
  const at = (new URLSearchParams(location.hash.split('?')[1] || '').get('at') || '').split(',').map(Number);
  const goStart = () => at.length >= 3 && at.every(isFinite) ? flyTo(lonToX(at[0]), yAt(at[0], at[1]), latToZ(at[1]), at[2], new THREE.Vector3(Math.sin(at[3] || 0) * 0.62, 0.6, Math.cos(at[3] || 0) * 0.62).normalize()) : startIdx >= 0 ? focusDistrict(startIdx) : flyHome();
  setTimeout(goStart, 300);
  let alive = true;
  if (opts.liveTerrain !== false) {
    tileSampler(8, f => { loading.querySelector('.gmProg').textContent = Math.round(f * 100) + '%'; })
      .then(s => { if (!alive) return; sample = s; buildHeights(); buildOverlays(); setSource('srtm'); loading.remove(); goStart(); })
      .catch(() => { if (alive) loading.remove(); });
  } else loading.remove();

  return {
    destroy() { alive = false; cancelAnimationFrame(raf); clearInterval(touring); ro.disconnect(); io.disconnect(); controls.dispose(); geo.dispose(); renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); root.innerHTML = ''; },
    focusLayer(name) { Object.keys(layers).forEach(k => { if (['routes', 'rail'].includes(k)) layers[k] = name === 'all' || k === name; }); applyLayers(); }
  };
}
