/* Koshal 3D geomap
 * Interactive terrain model of the proposed Koshal state.
 * Elevation: live SRTM-derived Terrain Tiles (AWS Open Data, Terrarium encoding) when the
 * browser can reach them, otherwise the built-in NOAA ETOPO1 grid (about 9 km).
 * District shapes, rivers, towns and proposed routes come from the portal's own data.
 */
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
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

// Hirakud shoreline, Natural Earth 1:10m lakes, generalized to ~200 m.
const HIRAKUD=[
  [83.99107,21.65678],[84.01785,21.62793],[84.03463,21.61615],[83.97664,21.56582],[83.94014,21.54668],
  [83.91129,21.55463],[83.88981,21.54639],[83.86979,21.53432],[83.85537,21.51754],[83.84271,21.48192],
  [83.82563,21.48134],[83.78825,21.49929],[83.74704,21.57200],[83.72055,21.60615],[83.68522,21.60291],
  [83.67786,21.62175],[83.68611,21.62763],[83.69906,21.63058],[83.70583,21.64029],[83.69935,21.65619],
  [83.67109,21.67885],[83.66491,21.69504],[83.57543,21.72595],[83.54010,21.70888],[83.53098,21.69652],
  [83.52744,21.67473],[83.52008,21.66031],[83.48447,21.62528],[83.47299,21.60909],[83.45621,21.62999],
  [83.39056,21.68150],[83.37702,21.68386],[83.34641,21.68121],[83.31432,21.68298],[83.29549,21.69858],
  [83.39675,21.70093],[83.41088,21.69858],[83.42707,21.68916],[83.45856,21.66296],[83.47622,21.65766],
  [83.48947,21.66325],[83.49919,21.67650],[83.50713,21.70211],[83.50566,21.73361],[83.47917,21.75392],
  [83.49241,21.75951],[83.50684,21.75892],[83.51950,21.75392],[83.52744,21.74656],[83.54746,21.78129],
  [83.55835,21.76834],[83.61104,21.76893],[83.63047,21.76010],[83.63695,21.76010],[83.64401,21.78100],
  [83.65343,21.77629],[83.66432,21.76216],[83.67521,21.75392],[83.69464,21.75156],[83.71937,21.72595],
  [83.73026,21.73184],[83.76765,21.72242],[83.76529,21.71506],[83.75352,21.70211],[83.75852,21.68415],
  [83.77059,21.66090],[83.78442,21.64883],[83.79532,21.66443],[83.82946,21.63647],[83.83623,21.64382],
  [83.81209,21.66355],[83.80886,21.67120],[83.81504,21.67679],[83.84977,21.69181],[83.85213,21.67444],
  [83.86302,21.67267],[83.87214,21.68239],[83.87097,21.69858],[83.89834,21.68945],[83.90511,21.68504],
  [83.90070,21.67444],[83.89746,21.63647],[83.88627,21.62852],[83.88186,21.61998],[83.88745,21.61615],
  [83.90129,21.61468],[83.90511,21.60291],[83.92660,21.61380],[83.93514,21.61174],[83.93838,21.59938],
  [83.94161,21.59820],[83.94691,21.60350],[83.94986,21.61468],[83.94485,21.63028],[83.95839,21.64589],
  [83.95133,21.68150],[83.92542,21.74656],[83.90865,21.76481],[83.90511,21.77423],[83.91836,21.77717],
  [83.93396,21.77511],[83.94691,21.76834],[83.95780,21.74008],[83.98430,21.72566],[83.99313,21.71271],
  [84.01285,21.71712],[84.01933,21.70535],[84.01521,21.69298],[84.00343,21.69504],[83.98724,21.70623],
  [83.98312,21.69740],[83.98018,21.66443],[83.99107,21.65678],
].map(([lo,la])=>new THREE.Vector2(lonToX(lo),latToZ(la)));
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
  [-10, 0x2d6f8f], [0, 0x216651], [120, 0x418858], [220, 0x78a755], [320, 0xacc16d],
  [450, 0xbfa15f], [600, 0xb07f50], [800, 0x8f6346], [1000, 0x7c5a4a], [1250, 0xd8d0c4]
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
  const labels = h('div', { class: 'gmLabels gmNoCampuses' });
  const loading = h('div', { class: 'gmLoading' }, h('div', { class: 'gmSpinner' }), h('p', { text: T('Building the terrain…', 'ନକ୍ସା ଗଢ଼ା ହେଉଛେ…') }), h('small', { class: 'gmProg' }));
  const touch = window.matchMedia && matchMedia('(hover: none)').matches;
  const HINT = touch ? T('Drag to turn · pinch to zoom · tap a district', 'ଘୁରାଉନ୍ · ଜିଲ୍ଲା ଛୁଅଁନ୍') : T('Move over the map to read elevation', 'ନକ୍ସା ଉପରେ ମାଉସ୍ ଆନୁନ୍');
  const readout = h('div', { class: 'gmReadout' }, HINT);
  const source = h('div', { class: 'gmSource' });
  const card = h('div', { class: 'gmCard', hidden: true });

  const layers = { districts: true, monuments:true, routes: true, rail: true, hwy: true, flights: true, plan: true, railnet: true, hubs: true, rivers: true, ferry: true, towns: true, places: false, campuses: false, contours: true };
  const layerDefs = [
    ['districts', T('District borders', 'ଜିଲ୍ଲା ସୀମା'), '#ffffff'], ['routes', T('Expressways', 'ଏକ୍ସପ୍ରେସ୍‌ୱେ'), '#ff7a45'],
    ['rail', T('Bullet train', 'ବୁଲେଟ୍ ଟ୍ରେନ୍'), '#6ea8ff'], ['plan', T('Planned roads', 'ପ୍ରସ୍ତାବିତ୍ ରାସ୍ତା'), '#ffb25a'],
    ['hwy', T('Highways today', 'ଆଏଜ୍‌ର୍ ରାଜପଥ୍'), '#f2d36b'], ['railnet', T('Railways', 'ରେଲ୍ ଲାଇନ୍'), '#b9c2cc'],
    ['flights', T('Flights', 'ଉଡ଼ାନ୍'), '#ffdb92'], ['hubs', T('Airports and hubs', 'ବିମାନବନ୍ଦର୍ ଆର୍ ହବ୍'), '#9fd8c8'], ['rivers', T('Rivers', 'ନଏଦ୍'), '#56c2e6'], ['ferry', T('River cruises', 'ଡଙ୍ଗା ସେବା'), '#2fe3c8'],
    ['monuments',T('Landmarks','କୀର୍ତ୍ତି') ,'#ffc672'],
    ['campuses', T('Campuses', 'କ୍ୟାମ୍ପସ୍'), '#69eadc'],
    ['towns', T('Towns', 'ସହର୍'), '#ffe3a0'], ['places', T('Places to visit', 'ଦେଖିବାର୍ ଜାଗା'), '#f2b84b'], ['contours', T('Contours', 'ଉଚ୍ଚତା ରେଖା'), '#cfd8d3']
  ];
  const layerBox = h('div', { class: 'gmLayers' });
  layerDefs.forEach(([k, label, col]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(layers[k]), onclick: () => { layers[k] = !layers[k]; b.setAttribute('aria-pressed', String(layers[k])); applyLayers(); } },
      h('i', { style: 'background:' + col }), label);
    layerBox.appendChild(b);
  });
  const exInput = h('input', { type: 'range', min: '4', max: '36', step: '1', value: '24', 'aria-label': T('Height exaggeration', 'ଉଚ୍ଚତା') });
  const exVal = h('output', { text: '×24' });
  const distList = h('div', { class: 'gmDistList' });
  D.forEach((d, i) => distList.appendChild(h('button', { type: 'button', onclick: () => focusDistrict(i) }, h('i', { style: 'background:' + DISTRICT_COL[i % 11] }), d.name)));
  const panel = h('div', { class: 'gmPanel' },
    h('div', { class: 'gmPanelHead' }, h('small', { text: T('Koshal · 11 districts', 'କୋଶଲ · ୧୧ ଜିଲ୍ଲା') }), h('strong', { text: T('Koshal in motion', 'ଭୂଇଁର୍ ରୂପ୍') })),
    h('div', { class: 'gmGroup' }, h('span', { class: 'gmGroupLabel', text: T('Layers', 'ସ୍ତର') }), layerBox),
    h('div', { class: 'gmGroup' }, h('label', { class: 'gmGroupLabel' }, T('Height exaggeration ', 'ଉଚ୍ଚତା '), exVal), exInput),
    h('div', { class: 'gmGroup' }, h('span', { class: 'gmGroupLabel', text: T('Fly to a district', 'ଜିଲ୍ଲାକେ ଯିମା') }), distList));
  const tools = h('div', { class: 'gmTools' },
    tool('M3 10 12 3l9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', T('Reset view', 'ପହେଲା ଭଳି'), () => flyHome()),
    tool('M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5', T('Rotate', 'ଘୁରାଉନ୍'), (b) => { selectView('map'); controls.autoRotate = !controls.autoRotate; b.setAttribute('aria-pressed', String(controls.autoRotate)); }),
    tool('M5 3l14 9-14 9V3z', T('Take a tour', 'ବୁଲାଉନ୍'), () => tour()),
    tool('M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7', T('Full screen', 'ପୂରା ପରଦା'), () => { const el = stage; if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen && el.requestFullscreen(); }));
  function tool(d, label, fn) {
    const b = h('button', { type: 'button', class: 'gmTool', title: label, 'aria-label': label });
    b.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
    b.addEventListener('click', () => fn(b)); return b;
  }
  const compass = h('div', { class: 'gmCompass', title: 'North' }); compass.innerHTML = '<svg viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="20" r="18" fill="rgba(6,30,28,.65)" stroke="rgba(255,255,255,.35)"/><path d="M20 6l5 14h-10z" fill="#ff7a45"/><path d="M20 34l-5-14h10z" fill="#e9efe9"/><text x="20" y="5" font-size="0" /></svg>';
  const stage = h('div', { class: 'gmStage' }, canvas, labels, panel, tools, compass, card, readout, source, loading);
  const legend=tool('M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',T('Layers and labels','ସ୍ତର'),b=>{
    const expanded=stage.classList.toggle('gmExpanded');
    b.setAttribute('aria-expanded',String(expanded));
  });
  legend.setAttribute('aria-expanded','false');tools.appendChild(legend);
  root.appendChild(stage);
  root.appendChild(h('p', { class: 'gmNote' }, T('Simulated traffic, flights and river cruises illustrate the network. Heights, vehicles and route widths are exaggerated. Elevation readings use the original terrain data. Today’s highways, railways and airports are drawn between the towns they pass, so positions are approximate. Proposed roads, rail lines, airports and hubs come from the portal’s roads and rail plan; alignments are illustrative. Tap a road or line for its details.',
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
  controls.enableDamping = true; controls.dampingFactor = 0.07; controls.maxPolarAngle = 1.32; controls.minDistance = 40; controls.maxDistance = 950;
  controls.autoRotateSpeed = 0.5; controls.screenSpacePanning = false;
  scene.add(new THREE.HemisphereLight(0xe9f3ff, 0x52604e, 1.15));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4); sun.position.set(-260, 320, -180); scene.add(sun); // light from the north-west, as on printed relief maps

  // Local shadows ground the elevated structures without rendering a state-wide
  // shadow atlas. The orthographic light follows only the close camera views.
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  scene.add(sun.target);
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-31,right:31,top:31,bottom:-31,near:1,far:180});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.035;sun.shadow.bias=-.00025;
  const lightDir=sun.position.clone().normalize().multiplyScalar(82);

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
  const SEG = 360;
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
  const terrain = new THREE.Mesh(geo, mat); scene.add(terrain);terrain.receiveShadow=true;
  // base slab so the model reads as a physical relief
  const base = new THREE.Mesh(new THREE.BoxGeometry(W_KM, 6, H_KM), new THREE.MeshStandardMaterial({ color: 0x163b37, roughness: 1 }));
  base.position.y = -3.2; scene.add(base);

  let sample = etopoSampler(), ex = 24, srcName = 'etopo';
  const KM = 0.001; // metres -> km
  // The survey stays intact for elevation readouts. The display mesh is graded
  // separately, with a shared datum so overlapping routes agree at junctions.
  const stride=SEG+1, dx=W_KM/SEG, dz=H_KM/SEG;
  const grade=new Float32Array(N), corridor=new Float32Array(N);
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  function heightAt(x,z,field){
    const u=clamp((x+W_KM/2)/dx,0,SEG-.0001), v=clamp((z+H_KM/2)/dz,0,SEG-.0001);
    const i=Math.floor(u), j=Math.floor(v), a=u-i,b=v-j,k=j*stride+i;
    const val=n=>field?field[n]:pos.getY(n);
    return a+b<1 ? val(k)*(1-a-b)+val(k+1)*a+val(k+stride)*b :
      val(k+stride+1)*(a+b-1)+val(k+1)*(1-b)+val(k+stride)*(1-a);
  }
  const yAt=(lon,lat)=>heightAt(lonToX(lon),latToZ(lat));
  function blur(src,r){
    const tmp=new Float32Array(N),out=new Float32Array(N);
    for(let i=0;i<N;i++){
      const row=i-i%stride;
      for(let j=-r;j<=r;j++)tmp[i]+=src[clamp(i+j,row,row+SEG)]/(2*r+1);
    }
    for(let i=0;i<N;i++)for(let j=-r;j<=r;j++)
      out[i]+=tmp[clamp(Math.floor(i/stride)+j,0,SEG)*stride+i%stride]/(2*r+1);
    return out;
  }
  // Round corners in plan before setting elevations. This keeps wide strips
  // from turning inside out at the short segments around a town.
  function alignment(ll,offset=0){
    const path=ll.map(([lo,la])=>new THREE.Vector3(
      clamp(lonToX(lo),-W_KM/2,W_KM/2),0,clamp(latToZ(la),-H_KM/2,H_KM/2)));
    const closed=path[0].distanceTo(path[path.length-1])<.01;
    if(closed)path.pop();
    const curve=new THREE.CurvePath();
    let prev=path[0];
    for(let i=1;i<path.length-1;i++){
      const p=path[i],l=p.distanceTo(path[i-1]),r=p.distanceTo(path[i+1]);
      if(Math.min(l,r)<.001)continue;
      const d=Math.min(6,l*.43,r*.43),a=p.clone().lerp(path[i-1],d/l),b=p.clone().lerp(path[i+1],d/r);
      curve.add(new THREE.LineCurve3(prev,a));
      curve.add(new THREE.QuadraticBezierCurve3(a,p,b));prev=b;
    }
    curve.add(new THREE.LineCurve3(prev,path[path.length-1]));
    if(closed)curve.add(new THREE.LineCurve3(path[path.length-1],path[0]));
    const pts=curve.getSpacedPoints(Math.max(4,Math.ceil(curve.getLength()/.64)));
    return offset?stripFrame(pts,offset*2).L:pts;
  }
  function stamp(pts,radius){
    const range=Math.ceil((radius+4)/Math.min(dx,dz));
    for(const p of pts){
      const c=Math.round((p.x+W_KM/2)/dx),r=Math.round((p.z+H_KM/2)/dz);
      for(let j=Math.max(0,r-range);j<=Math.min(SEG,r+range);j++)
        for(let i=Math.max(0,c-range);i<=Math.min(SEG,c+range);i++){
          const k=j*stride+i,d=Math.hypot(pos.getX(k)-p.x,pos.getZ(k)-p.z);
          const a=clamp((radius+4-d)/4,0,1);
          corridor[k]=Math.max(corridor[k],a*a*(3-2*a));
        }
    }
  }
  function buildHeights(){
    for(let i=0;i<N;i++)elev[i]=sample(xToLon(pos.getX(i)),zToLat(pos.getZ(i)));
    if(!corridorReady){
      EXP.forEach(([,stops])=>stamp(alignment(stops.map(nodeLL).filter(Boolean)),3));
      if(BULLET.length>1){
        const main=linePlan(BULLET,false);
        stamp(main.pts,2.5);
        stamp(linePlan(western,true,main.sites.find(s=>s.name==='Hirakhand City')).pts,2.5);
      }
      for(const it of NET_ITEMS){
        if(it.pts?.length>1)stamp(alignment(it.pts),2.7);
        if(it.ll)stamp([new THREE.Vector3(lonToX(it.ll[0]),0,latToZ(it.ll[1]))],3.6);
      }
      for(const river of RIVERS)stamp(alignment(river),3.4);
      if(FERRY)stamp(alignment(FERRY.canal),3.4);
      corridorReady=true;
    }
    applyHeights();paint();
  }
  const basin=new Float32Array(N);
  const outline=new Path2D();
  HIRAKUD.forEach(({x,y},i)=>i?outline.lineTo(x,y):outline.moveTo(x,y));
  outline.closePath();
  const maskCanvas=document.createElement('canvas');
  maskCanvas.width=maskCanvas.height=stride;
  const mask=maskCanvas.getContext('2d');
  mask.translate(stride/2,stride/2);mask.scale(1/dx,1/dz);
  mask.lineWidth=3.4;mask.lineJoin='round';mask.fill(outline);mask.stroke(outline);
  const pixels=mask.getImageData(0,0,stride,stride).data;
  for(let i=0;i<N;i++)basin[i]=pixels[i*4+3]>0?1:0;
  const apron=blur(basin,5);
  let corridorReady=false;
  function applyHeights(){
    const soft=blur(elev,1), plain=blur(blur(soft,5),5);
    // Limit the grade in both axes, then ease the slope transitions.
    for(let i=0;i<N;i++)grade[i]=Math.max(0,plain[i])*KM*ex;
    for(let i=0;i<N;i++){
      if(i%stride)grade[i]=Math.min(grade[i],grade[i-1]+dx*.065);
      if(i>=stride)grade[i]=Math.min(grade[i],grade[i-stride]+dz*.065);
    }
    for(let i=N-1;i>=0;i--){
      if(i%stride<SEG)grade[i]=Math.min(grade[i],grade[i+1]+dx*.065);
      if(i<N-stride)grade[i]=Math.min(grade[i],grade[i+stride]+dz*.065);
    }
    grade.set(blur(grade,3));
    for(let i=0;i<N;i++){
      const terrainY=Math.max(0,elev[i]*.38+soft[i]*.62)*KM*ex;
      const bed=.19*ex;
      const flat=Math.max(basin[i],apron[i]);
      const y=THREE.MathUtils.lerp(terrainY,grade[i],corridor[i]);
      grade[i]=THREE.MathUtils.lerp(grade[i],bed,flat);
      pos.setY(i,THREE.MathUtils.lerp(y,bed,flat));
    }
    pos.needsUpdate=true;geo.attributes.elev.needsUpdate=true;
    geo.computeVertexNormals();geo.computeBoundingSphere();
    // Close all four sides of the relief down to the plinth.
    const wall=[];
    for(const [first,step] of [[0,1],[SEG,stride],[N-1,-1],[SEG*stride,-stride]]){
      for(let j=0;j<SEG;j++){
        const a=first+j*step,b=a+step;
        const A=[pos.getX(a),pos.getY(a),pos.getZ(a)],B=[pos.getX(b),pos.getY(b),pos.getZ(b)];
        const C=[A[0],-.22,A[2]],D=[B[0],-.22,B[2]];
        wall.push(...A,...B,...C,...C,...B,...D);
      }
    }
    sides.geometry.dispose();
    sides.geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(wall,3));
    sides.geometry.computeVertexNormals();
  }
  const sides=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({color:0x37635a,side:THREE.DoubleSide}));
  scene.add(sides);
  const sites=PLACES.filter(p=>p.model);
  const models=new Map(),loader=new GLTFLoader();
  let released=false;
  function releaseModels(){
    released=true;
    for(const mesh of models.values()){
      mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();
    }
  }
  async function loadMini(id){
    const src=window.KoshalGIS?.[id]||new URL('../models/gis/'+id+'.glb',import.meta.url).href;
    const {scene}=await loader.loadAsync(src);
    scene.updateMatrixWorld();
    const original=scene.getObjectByProperty('isMesh',true),g=original.geometry;
    // Expand normalized integer coordinates before applying the glTF node transform.
    const a=g.attributes.position,xyz=new Float32Array(a.count*3);
    for(let i=0;i<a.count;i++)new THREE.Vector3().fromBufferAttribute(a,i).toArray(xyz,i*3);
    g.setAttribute('position',new THREE.BufferAttribute(xyz,3));
    g.deleteAttribute('normal');g.applyMatrix4(original.matrixWorld);g.computeVertexNormals();
    g.computeBoundingBox();
    const center=g.boundingBox.getCenter(new THREE.Vector3());
    g.translate(-center.x,-g.boundingBox.min.y,-center.z);
    original.material.metalness=.06;original.material.roughness=.68;
    const mesh=new THREE.Mesh(g,original.material);
    mesh.userData.shared=true;mesh.castShadow=true;mesh.receiveShadow=true;
    models.set(id,mesh);
    if(id==='bullet'){
      // Preserve the cab texture's panel shading on the blue and silver service.
      const blue=mesh.clone();
      blue.material=mesh.material.clone();
      blue.material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          vec3 paint=diffuseColor.rgb;
          float lightness=dot(paint,vec3(.299,.587,.114));
          vec3 enamel=mix(vec3(.012,.16,.57),vec3(.40,.82,1.),smoothstep(.005,.18,lightness));
          diffuseColor.rgb=paint.r>paint.b*1.45 ? vec3(.8,.93,1.) : enamel;
        `);
      };
      models.set('blueBullet',blue);
    }
    if(released)releaseModels();
  }
  const loaded=Promise.all(['bullet','passenger','indralath',...sites.map(p=>p.model)].map(id=>
    loadMini(id).catch(e=>console.warn('Map model unavailable',id,e))));
  function installModels(group){
    loaded.then(()=>{
      if(released||groups.monuments!==group)return;
      for(const p of sites){
        const x=lonToX(p.lon),z=latToZ(p.lat),dam=p.model==='hirakud';
        const ids=p.model==='yogini'?['yogini','indralath']:[p.model];
        for(const id of ids){
          if(!models.has(id))continue;
          const m=models.get(id).clone(),size=m.geometry.boundingBox.getSize(new THREE.Vector3());
          m.name=id;m.scale.setScalar((dam?6:ids.length>1?1.85:3.4)/Math.max(size.x,size.y,size.z));
          m.position.set(x+(ids.length>1?(id==='yogini'?-1:1):0),dam ? .19*ex+.30 : yAt(p.lon,p.lat),z);
          if(dam)m.rotation.y=.86;
          m.userData.place=id==='indralath'?{...p,model:id,name:'Indralath brick temple'}:p;
          pickables.push(m);group.add(m);
        }
      }
      for(const tn of trains){
        if(tn.metro){
          tn.models=[];tn.scale=new THREE.Vector3(.22,.24,.44);
          tn.body=coaches(false,tn.carsN,false,true);
          tn.m.parent.add(tn.body);tn.m.visible=tn.stripe.visible=false;
          continue;
        }
        const id=tn.blue?'blueBullet':tn.bullet?'bullet':'passenger';
        if(tn.flat||!models.has(id))continue;
        const size=models.get(id).geometry.boundingBox.getSize(new THREE.Vector3());
        const scale=tn.bullet?new THREE.Vector3(.39,.44,1.01):new THREE.Vector3(.17,.2,.44);
        tn.models=[0,1].map(()=>{
          const cab=models.get(id).clone();
          cab.scale.copy(scale).divide(size);tn.m.parent.add(cab);return cab;
        });
        tn.body=coaches(tn.bullet,tn.carsN-2,tn.blue,false,tn.second);
        tn.m.parent.add(tn.body);tn.scale=scale;
        tn.m.visible=tn.stripe.visible=false;
      }
    });
  }

  const occupied=[];
  const supportJobs=[];
  // Shared bridge approaches preserve separation between all five deck levels.
  // The cruise channel has taller clearance than the smaller ferry canal.
  const channel=new Float32Array(N).fill(100),canalDistance=new Float32Array(N).fill(100);
  function distanceField(ll,field,range){
    for(const p of alignment(ll)){
      const c=Math.round((p.x+W_KM/2)/dx),r=Math.round((p.z+H_KM/2)/dz);
      for(let j=Math.max(0,r-range);j<=Math.min(SEG,r+range);j++)
        for(let i=Math.max(0,c-range);i<=Math.min(SEG,c+range);i++){
          const k=j*stride+i;
          field[k]=Math.min(field[k],Math.hypot(pos.getX(k)-p.x,pos.getZ(k)-p.z));
        }
    }
  }
  function deckHeight(x,z,level){
    const y=heightAt(x,z,grade)+level;
    if(level<.3)return y;
    const rise=2.05*(1-THREE.MathUtils.smoothstep(heightAt(x,z,channel),4.5,26));
    const ferry=.65*(1-THREE.MathUtils.smoothstep(heightAt(x,z,canalDistance),2.5,10));
    return y+Math.max(rise,ferry);
  }
  function deckPath(ll,level,offset=0){
    const pts=alignment(ll,offset);
    occupied.push({points:pts,radius:level<.3?2.9:level===2.46?1.76:1.37});
    for(const p of pts)p.y=deckHeight(p.x,p.z,level);
    return pts;
  }
  const cIn = new THREE.Color(), cOut = new THREE.Color(), grey = new THREE.Color(0x405f57), hiCol = new THREE.Color(0xffd27a);
  let hiDistrict = -1;
  function paint() {
    for (let i = 0; i < N; i++) {
      const e = elev[i], d = dist[i];
      ramp(e, cIn);
      if (e < 1) cIn.setHex(0x2d6f8f);
      if (d < 0) { cOut.copy(cIn).lerp(grey, 0.79).multiplyScalar(0.53); colors.set([cOut.r, cOut.g, cOut.b], i * 3); }
      else { if (d === hiDistrict) cIn.lerp(hiCol, 0.28); colors.set([cIn.r, cIn.g, cIn.b], i * 3); }
    }
    geo.attributes.color.needsUpdate = true;
  }

  /* overlays */
  const overlay = new THREE.Group(); scene.add(overlay);
  const groups = {};
  const lift = () => .36;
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
  const boats = [];
  /* river ferry (proposal): Hirakhand City by a canal to the Mahanadi, then upstream to Sambalpur and downstream to Sonepur */
  function ferryRoutes() {
    const R = RIVERS[0]; if (!R || R.length < 2) return null;
    const km = ([lo, la]) => [(lo - LON_C) * KX, (la - LAT_C) * KZ];
    const proj = ll => { const p = km(ll); let best = null;
      for (let i = 0; i < R.length - 1; i++) { const a = km(R[i]), b = km(R[i + 1]), dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)), d = Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
        if (!best || d < best.d) best = { i, t, d, ll: [R[i][0] + (R[i + 1][0] - R[i][0]) * t, R[i][1] + (R[i + 1][1] - R[i][1]) * t] }; }
      return best; };
    const between = (A, B) => { const out = [A.ll], fwd = A.i + A.t <= B.i + B.t;
      if (fwd) { for (let k = A.i + 1; k <= B.i; k++) out.push(R[k]); } else { for (let k = A.i; k > B.i; k--) out.push(R[k]); }
      out.push(B.ll); return out; };
    const lenKm = pts => { let s = 0; for (let k = 1; k < pts.length; k++) { const a = km(pts[k - 1]), b = km(pts[k]); s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; };
    const HK = nodeLL('Hirakhand City') || [83.459, 21.055];
    const J = proj(HK), SB = proj(nodeLL('Sambalpur') || [83.98, 21.467]), SN = proj(nodeLL('Sonepur') || [83.917, 20.833]);
    // canal: a gentle curve from the city to the junction
    const mid = [(HK[0] + J.ll[0]) / 2, (HK[1] + J.ll[1]) / 2], dl = [J.ll[0] - HK[0], J.ll[1] - HK[1]], n = Math.hypot(dl[0], dl[1]) || 1;
    const canal = []; for (let k = 0; k <= 12; k++) { const t = k / 12, b = Math.sin(Math.PI * t) * 0.06; canal.push([HK[0] + dl[0] * t - dl[1] / n * b, HK[1] + dl[1] * t + dl[0] / n * b]); }
    const up = canal.concat(between(J, SB).slice(1)), down = canal.concat(between(J, SN).slice(1));
    return { HK, J, SB, SN, canal, up, down, canalKm: lenKm(canal), upKm: lenKm(up), downKm: lenKm(down) };
  }
  const FERRY = ferryRoutes();
  if(FERRY){
    for(const river of RIVERS)distanceField(river,channel,28);
    distanceField(FERRY.canal,canalDistance,12);
  }
  const flights=[],cruises=[],flow={value:0};
  // All vehicle positions are in map kilometres. Bake the coloured components
  // together so each aircraft or ship needs a single draw call.
  function model(draw){
    const parts=[];
    function part(g,color,x,y,z,rx=0,ry=0,rz=0){
      g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z);
      if(g.index)g=g.toNonIndexed();
      g.deleteAttribute('uv');
      const c=new THREE.Color(color),rgb=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
      g.setAttribute('color',new THREE.BufferAttribute(rgb,3));parts.push(g);
    }
    const box=(w,h,d,...args)=>part(new THREE.BoxGeometry(w,h,d),...args);
    draw(part,box);
    return new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.51}));
  }
  const pearl=0xfff9ea,ink=0x153653,orange=0xff6028;
  function airliner(){
    return model((part,box)=>{
      const pod=(r,l,c,x,y,z)=>part(new THREE.CapsuleGeometry(r,l,4,12),c,x,y,z,Math.PI/2);
      pod(.33,4.1,pearl,0,0,0);
      pod(.29,.13,ink,0,.084,1.96);
      box(.12,.81,.62,orange,0,.56,-1.91,-.53);
      for(const s of [-1,1]){
        box(2.5,.11,.72,pearl,s*1.22,0,-.15,0,s*.47);
        box(.11,.32,.36,orange,s*2.33,.11,-.72,0,0,-s*.28);
        box(.86,.086,.37,ink,s*.6,.18,-1.85,0,s*.38);
        pod(.18,.58,orange,s*.92,-.21,.22);
        pod(.15,.04,ink,s*.92,-.21,.56);
        for(let j=0;j<13;j++)box(.035,.105,.115,ink,s*.32,.062,j*.245-1.46);
      }
    });
  }
  function buildFlights(group){
    const ports=new Map(NET_ITEMS.filter(it=>it.kind==='air'&&it.ll).map(it=>[it.id.slice(2),it]));
    const point=it=>new THREE.Vector3(lonToX(it.ll[0]),yAt(...it.ll)+lift()+.12+.13,latToZ(it.ll[1]));
    function runway(it,direction){
      const angle=(it.hdg??(30+(it.id.charCodeAt(2)%5)*25))*Math.PI/180;
      const axis=new THREE.Vector3(Math.sin(angle),0,-Math.cos(angle));
      return axis.multiplyScalar(axis.dot(direction)<0?-1:1);
    }
    for(const [from,to,phase] of [['hk','jrg',.26],['jrg','rkl',.59],['utk','hk',.72],['gtm','jmd',.42],['rkl','utk',.16]]){
      if(!ports.has(from)||!ports.has(to))continue;
      const a=point(ports.get(from)),b=point(ports.get(to)),length=a.distanceTo(b);
      const dir=b.clone().sub(a),start=runway(ports.get(from),dir),end=runway(ports.get(to),dir);
      const route=[a.clone().addScaledVector(start,-.8),a.clone(),a.clone().addScaledVector(start,.8)];
      const path=new THREE.CubicBezierCurve3(route[2],a.clone().addScaledVector(start,length*.29),
        b.clone().addScaledVector(end,-length*.29),b.clone().addScaledVector(end,-.8));
      for(let i=1;i<=100;i++){
        const u=i/100,p=path.getPoint(u);
        p.y+=Math.sin(Math.PI*u)*(14+ex*.6+length*.035)*Math.min(1,Math.min(u,1-u)*14);
        route.push(p);
      }
      route.push(b.clone(),b.clone().addScaledVector(end,.8));
      const plane=airliner();plane.name=from+' – '+to;group.add(plane);
      const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints(route),
        new THREE.LineDashedMaterial({color:0xffebbd,dashSize:1.3,gapSize:1.1,opacity:.56,transparent:true,depthWrite:false}));
      guide.computeLineDistances();group.add(guide);
      flights.push({plane,route:new THREE.CatmullRomCurve3(route),phase,duration:16+length/7});
    }
  }
  function cruiseShip(){
    return model((part,box)=>{
      part(new THREE.SphereGeometry(1,20,10).scale(.67,.45,2.75),ink,0,.08,0);
      box(1.19,.34,4.32,pearl,0,.36,-.11);
      for(let i=0;i<3;i++){
        box(1.07,.21,3.95-i*.54,ink,0,.62+.26*i,-.14);
        box(1.2,.10,4.06-i*.54,pearl,0,.75+.26*i,-.14);
      }
      box(.54,.51,.64,orange,0,1.5,-.72);
      box(.56,.12,.66,ink,0,1.77,-.72);
      box(.79,.21,.64,pearl,0,1.42,.82);
      for(const s of [-1,1]){
        for(let i=-3;i<=3;i++)box(.13,.21,.32,orange,s*.58,.65,i*.49);
        box(.10,.045,3.4,0xe0ffff,s*.93,.025,-3.18,0,-s*.23);
      }
    });
  }
  function addWoodland(){
    // Sparse clusters outside graded corridors give the relief scale up close.
    const m=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshStandardMaterial(),12500);
    const o=new THREE.Object3D(),color=new THREE.Color();
    let seed=335,i=0;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let n=0;n<2300&&i<m.count;n++){
      const x=(random()-.5)*W_KM,z=(random()-.5)*H_KM;
      if(districtAt(xToLon(x),zToLat(z))<0)continue;
      for(let j=0;j<25&&i<m.count;j++){
        const a=x+(random()-.5)*7,b=z+(random()-.5)*7;
        if(heightAt(a,b,basin)>.02||heightAt(a,b,corridor)>.93)continue;
        const r=.16+.39*random();
        o.position.set(a,heightAt(a,b)+r*.48,b);o.scale.set(r,r*(1+random()),r);
        o.rotation.y=random()*6;o.updateMatrix();m.setMatrixAt(i,o.matrix);
        m.setColorAt(i++,color.setHSL(.27+random()*.1,.42,.19+random()*.14));
      }
    }
    m.count=i;overlay.add(m);
  }
  // Symbolic town footprints keep the roads and waterfront clear.
  function buildCity(group){
    const blocks=[],tops=[],o=new THREE.Object3D();
    const colors=[0xe0e1d3,0x88abaf,0xd9b083,0x729aa7,0xdce5e7];
    let seed=258;
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    for(const name of ['Hirakhand City','Sambalpur','Bargarh','Balangir','Jharsuguda','Bhawanipatna','Sundargarh','Rourkela']){
      const ll=nodeLL(name);if(!ll)continue;
      const cx=lonToX(ll[0]),cz=latToZ(ll[1]),r=name==='Hirakhand City'?11:6;
      for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
        const d=Math.hypot(i,j)/r;if(d>1||random()>.9)continue;
        const x=cx+i*.94,z=cz+j*.94;
        if(heightAt(x,z,basin)>.02||occupied.some(({points,radius})=>points.some(p=>Math.abs(p.x-x)<radius&&Math.abs(p.z-z)<radius)))continue;
        const H=.52+(1.24-d)*random()**1.5*(r===11?7:3.3),y=heightAt(x,z);
        const w=.43+random()*.28,l=.43+random()*.26;
        o.position.set(x,y+H/2-.16,z);o.scale.set(w,H+.32,l);o.updateMatrix();
        blocks.push([o.matrix.clone(),colors[Math.floor(random()*colors.length)]]);
        o.position.y=y+H+.055;o.scale.set(w*.7,.11,l*.7);o.updateMatrix();
        tops.push([o.matrix.clone(),0xfff3dc]);
      }
    }
    const facade=canvasTex('skyline',64,128,g=>{
      g.fillStyle='#edf3f6';g.fillRect(0,0,64,128);
      for(let y=6;y<125;y+=12)for(let x=4;x<62;x+=10){
        g.fillStyle=(x+y)%7?'#65819a':'#efd298';g.fillRect(x,y,7,7);
      }
    });
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:facade}),blocks.length*2);
    [...blocks,...tops].forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new THREE.Color(color));});
    group.add(mesh);
  }

  function buildWater(G){
    const rivers=G('rivers');
    const lake=new THREE.ExtrudeGeometry(new THREE.Shape(HIRAKUD),{depth:.45,bevelEnabled:false}).rotateX(Math.PI/2);
    const reservoir=new THREE.Mesh(lake,new THREE.MeshStandardMaterial({color:0x158ca9,roughness:.48,side:THREE.DoubleSide}));
    reservoir.position.y=.19*ex+.31;
    reservoir.name='Hirakud Reservoir';
    rivers.add(reservoir);
    RIVERS.forEach((ll,i)=>{
      const pts=deckPath(ll,.2);
      rivers.add(ribbon(pts,i?3.8:4.6,0x18668a));
      const water=ribbon(pts.map(p=>p.clone().add(new THREE.Vector3(0,.025,0))),i?3.32:3.85,0x2397ad);
      water.material.onBeforeCompile=shader=>{
        shader.uniforms.flow=flow;
        shader.vertexShader='varying vec2 riverXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nriverXZ=position.xz;');
        shader.fragmentShader='varying vec2 riverXZ; uniform float flow;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          float wave=sin(riverXZ.x*9.0+flow*1.6+sin(riverXZ.y*5.0));
          float crest=sin(riverXZ.y*32.0+wave*1.7+flow*2.0);
          diffuseColor.rgb*=.96+.06*wave+.045*crest;
          diffuseColor.rgb+=vec3(.12,.21,.24)*smoothstep(1.89,2.,wave+crest);
        `);
      };
      rivers.add(water);
      if(i===1){
        const ferry=G('ferry'),river=new THREE.CatmullRomCurve3(pts);
        river.arcLengthDivisions=pts.length*2;
        for(const phase of [.18,1.22]){
          const ship=cruiseShip();ship.scale.setScalar(.64);ferry.add(ship);
          cruises.push({ship,river,phase,tel:true});
        }
        // The Sonepur jetty is shared with the Mahanadi service.
        for(const stop of [ll[0],ll[2]])ferry.add(jetty(stop));
      }
      if(i||!FERRY)return;
      const g=G('ferry');
      const canal=deckPath(FERRY.canal,.22);
      g.add(ribbon(canal,2.45,0x32a6bd));
      addBoats(g,canal,3);
      const river=new THREE.CatmullRomCurve3(pts);
      river.arcLengthDivisions=pts.length*2;
      // Share the water's centreline, with a separate lane on the return leg.
      for(const phase of [.115,.67]){
        const ship=cruiseShip();g.add(ship);cruises.push({ship,river,phase});
      }
      [FERRY.HK,FERRY.SB.ll,FERRY.SN.ll].forEach(ll=>g.add(jetty(ll)));
    });
  }
  function moveFleet(time){
    const far=active==='map'?clamp(camera.position.distanceTo(controls.target)/150,1,2.95):1;
    for(const {plane,route,phase,duration} of flights){
      const k=(time/duration+phase)%2,dir=k<1?1:-1,f=k%1;
      // Slow runway rolls, followed by a stop and turn before the return flight.
      const roll=1.6/route.getLength(),leg=f<.1?roll*f/.1:f<.8?roll+(1-2*roll)*(f-.1)/.7:
        1-roll+roll*(1-(1-clamp((f-.8)/.12,0,1))**2);
      const u=dir>0?leg:1-leg;
      const p=route.getPointAt(u),tangent=route.getTangentAt(u).multiplyScalar(dir);
      plane.position.copy(p);plane.lookAt(p.clone().add(tangent));
      plane.rotateY(Math.PI*THREE.MathUtils.smoothstep(f,.92,1));
      const air=THREE.MathUtils.smoothstep(Math.min(leg,1-leg),roll,.12);
      plane.rotateZ(.12*Math.sin(Math.PI*u)*dir*air);
      plane.scale.setScalar(.32+(far-.32)*air);
    }
    for(const {ship,river,phase} of cruises){
      const k=(time*2.6/river.getLength()+phase)%2,dir=k<1?1:-1;
      const u=.02+.96*(k<1?k:2-k);
      const p=river.getPointAt(u),v=river.getTangentAt(u).multiplyScalar(dir);
      ship.position.set(p.x-v.z*.83,p.y+.06,p.z+v.x*.83);
      ship.lookAt(ship.position.clone().add(v));
    }
  }

  function addBoats(group, pts, count) {
    const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
    const hull = new THREE.BoxGeometry(0.8, 0.3, 2); hull.translate(0, 0.15, 0);
    const cabin = new THREE.BoxGeometry(0.56, 0.26, 0.95); cabin.translate(0, 0.43, -0.12);
    const m = new THREE.InstancedMesh(hull, new THREE.MeshStandardMaterial({ color: 0xf7f8f5, roughness: 0.4 }), count);
    const c = new THREE.InstancedMesh(cabin, new THREE.MeshStandardMaterial({ color: 0x14a394, roughness: 0.3, emissive: 0x0a4a44 }), count);
    m.frustumCulled=c.frustumCulled=false;group.add(m, c); boats.push({ curve, m, c, count, v: 1.3 / len, off: .12 });
  }
  function jetty(ll) {
    const g = new THREE.Group(), [lo, la] = ll; g.position.set(lonToX(lo), heightAt(lonToX(lo),latToZ(la),grade)+.32, latToZ(la));
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x2fe3c8, roughness: 0.5, emissive: 0x0b5a52 }));
    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })); hall.position.y = 0.24;
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.1, 16, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x14a394, roughness: 0.4, side: THREE.DoubleSide })); roof.rotation.z = Math.PI / 2; roof.scale.set(0.35, 1, 1); roof.position.y = 0.42;
    g.add(pad, hall, roof); return g;
  }
  function buildOverlays() {
    overlay.traverse(o=>{
      if(o.userData.shared)return;
      o.geometry?.dispose();
      if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());
      else o.material?.dispose();
      if(o.isInstancedMesh)o.dispose();
    });
    supportJobs.length=0;occupied.length=0;overlay.clear(); flights.length=0;cruises.length=0; boats.length = 0; traffic.length = 0; trains.length = 0; pickables.length = 0;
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
    buildWater(G);
    buildFlights(G('flights'));
    // Expressways with a median, shoulders, continuous decks,
    // bridges where they cross rivers, circular interchanges and moving traffic
    const gE = G('routes');
    const nodeUse = {};
    EXP.forEach(([, stops]) => stops.forEach(n => { nodeUse[n] = (nodeUse[n] || 0) + 1; }));
    EXP.forEach(([name, stops]) => {
      const ll = stops.map(nodeLL).filter(Boolean); if (ll.length < 2) return;
      const pts=deckPath(ll,2.46);
      gE.add(tagPick(roadStrip(pts, ROAD_W, roadTex(), 9), NET_ITEMS.find(x => x.id === 'grid-' + name)));
      gE.add(skirts(pts, ROAD_W, .32, 0xc4d1cc));
      gE.add(piers(pts, 2.8, 0xbdb8ad, 0.21));
      addTraffic(gE, pts, ROAD_W);
    });
    Object.entries(nodeUse).forEach(([n, c]) => { if (c >= 2 && n !== 'Hirakhand City') { const l = nodeLL(n); if (l) gE.add(interchange(l)); } });
    const cap = nodeLL('Hirakhand City'); if (cap) gE.add(interchange(cap, 1.35));
    // bullet train: concrete viaduct with twin tracks, pylons and a moving train
    const gT = G('rail');
    const hub=BULLET.length>1?buildLine(gT,BULLET,false):null;
    if(hub){
      gT.userData.hub=hub.center;
      buildLine(gT,western,true,hub);
      localLine(G('railnet'),hub,true);
    }
    buildNetwork(G,hub);
    if(railViews.includes(active))startService(active,active==='west'?'Nuapada':'Hirakhand City');
    // Nearby road samples only. Checking both feet keeps the wider frames
    // out of neighbouring carriageways around the central ring.
    const cells=new Map();
    const cellKey=(x,z)=>Math.floor(x/5)*1024+Math.floor(z/5);
    for(const {points,radius} of occupied)for(const p of points){
      const id=cellKey(p.x,p.z);
      if(!cells.has(id))cells.set(id,[]);
      cells.get(id).push({p,radius,points});
    }
    function blocked(x,z,y,path){
      for(const a of [-5,0,5])for(const b of [-5,0,5]){
        const nearby=cells.get(cellKey(x+a,z+b));
        if(nearby?.some(({p,radius,points})=>points!==path&&p.y<y-.45&&
          (p.x-x)**2+(p.z-z)**2<radius**2))return true;
      }
      return false;
    }
    for(const build of supportJobs)build(blocked);
    supportJobs.length=0;
    const landmarks=G('monuments');
    for(const p of sites)occupied.push({points:[{x:lonToX(p.lon),z:latToZ(p.lat)}],radius:2.4});
    installModels(landmarks);
    buildCity(G('towns'));
    addWoodland();
    overlay.traverse(o=>{
      if(o.isMesh&&!o.material.isMeshBasicMaterial){
        o.castShadow=true;o.receiveShadow=true;
      }
    });
    applyLayers();
  }

  /* ---------- roads and rail plan: today's highways and railways, works in progress, proposals, airports and hubs */
  const pickables = [];
  const NET_ITEMS = (() => {
    if (!window.KoshalNetResolve) return [];
    const list = window.KoshalNetResolve(NODES);
    EXP.forEach(([name, stops, note]) => list.push({ id: 'grid-' + name, kind: 'xway', status: 'plan', lanes: 6, name: name + ' expressway', note, grid: true, phase: (window.KoshalNet.gridPhase || {})[name] }));
    if (BULLET.length) list.push({ id: 'bullet', kind: 'bullet', status: 'plan', name: 'Koshal bullet train', grid: true, phase: window.KoshalNet.bulletPhase, note: 'High-speed line from Bhawanipatna to Sundargarh through Hirakhand City, on a viaduct.' });
    list.push({id:'western',kind:'bullet',status:'plan',name:'Nuapada–Rourkela bullet train',grid:true,note:'Proposed corridor via Padampur, Hirakhand Central, Sonepur, Boudh, Athmallik and Deogarh.'});
    return list;
  })();
  const NET_TRAFFIC = new Set(['biju', 'nh53', 'nh26', 'nh55', 'nh49', 'nh57', 'tel-valley', 'hirakud-bridge', 'east-spine', 'south-lateral', 'hk-ring', 'sbp-ring']);
  const NET_TRAINS = { 'rl-hm': 'freight', 'rl-jv': 'passenger', 'rl-tr': 'freight', 'rl-st': 'freight', 'rl-kb': 'passenger', 'rp-ms': 'new', 'rp-sd': 'new', 'rp-hk': 'new' };
  const _tex = {};
  function canvasTex(key, w, hgt, draw, repeat = true) {
    if (_tex[key]) return _tex[key];
    const c = document.createElement('canvas'); c.width = w; c.height = hgt; const g = c.getContext('2d'); draw(g, w, hgt);
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return (_tex[key] = t);
  }
  const grain = (g, w, hgt, base, n = 1600, spread = 34) => { g.fillStyle = base; g.fillRect(0, 0, w, hgt); for (let i = 0; i < n; i++) { const v = 45 + Math.random() * spread; g.fillStyle = `rgba(${v},${v},${v + 3},.45)`; g.fillRect(Math.random() * w, Math.random() * hgt, 1.4, 1.4); } };
  const TEX = {
    nh2: () => canvasTex('nh2', 64, 256, (g, w, hh) => { // two-lane highway: worn asphalt, white edges, yellow dashed centre
      grain(g, w, hh, '#55575a'); g.fillStyle = '#9a917f'; g.fillRect(0, 0, 5, hh); g.fillRect(w - 5, 0, 5, hh);
      g.fillStyle = '#ecebe4'; g.fillRect(6, 0, 2, hh); g.fillRect(w - 8, 0, 2, hh);
      g.fillStyle = '#efc73f'; for (let y = 0; y < hh; y += 64) g.fillRect(w / 2 - 1.5, y, 3, 36);
    }),
    nh4: () => canvasTex('nh4', 96, 256, (g, w, hh) => { // four-lane divided highway
      grain(g, w, hh, '#4d4f52'); g.fillStyle = '#9a917f'; g.fillRect(0, 0, 6, hh); g.fillRect(w - 6, 0, 6, hh);
      g.fillStyle = '#5f7f45'; g.fillRect(w / 2 - 6, 0, 12, hh); g.fillStyle = '#c9c6bd'; g.fillRect(w / 2 - 1, 0, 2, hh);
      g.fillStyle = '#efeee6'; g.fillRect(7, 0, 2, hh); g.fillRect(w - 9, 0, 2, hh);
      g.fillStyle = '#e8c547'; g.fillRect(w / 2 - 8, 0, 2, hh); g.fillRect(w / 2 + 6, 0, 2, hh);
      g.fillStyle = '#efeee6'; for (const x of [w / 4 - 1, w * 3 / 4 - 1]) for (let y = 0; y < hh; y += 80) g.fillRect(x, y, 2, 40);
    }),
    corr: () => canvasTex('corr', 96, 256, (g, w, hh) => { // new four-lane road: fresh black asphalt, crisp markings, red-white kerb at median
      grain(g, w, hh, '#2f3134', 1400, 26); g.fillStyle = '#8b877d'; g.fillRect(0, 0, 6, hh); g.fillRect(w - 6, 0, 6, hh);
      g.fillStyle = '#4f7a3a'; g.fillRect(w / 2 - 6, 0, 12, hh); for (let y = 0; y < hh; y += 32) { g.fillStyle = y % 64 ? '#f4f1e6' : '#c8402f'; g.fillRect(w / 2 - 7, y, 2, 16); g.fillRect(w / 2 + 5, y, 2, 16); }
      g.fillStyle = '#f7f5ec'; g.fillRect(7, 0, 2, hh); g.fillRect(w - 9, 0, 2, hh);
      for (const x of [w / 4 - 1, w * 3 / 4 - 1]) for (let y = 0; y < hh; y += 64) g.fillRect(x, y, 2, 32);
    }),
    rural: () => canvasTex('rural', 32, 128, (g, w, hh) => { grain(g, w, hh, '#6a6a66', 400); g.fillStyle = '#a89a7c'; g.fillRect(0, 0, 3, hh); g.fillRect(w - 3, 0, 3, hh); g.fillStyle = '#e9e7dc'; for (let y = 0; y < hh; y += 48) g.fillRect(w / 2 - 1, y, 2, 20); }),
    build: () => canvasTex('build', 96, 256, (g, w, hh) => { // earthworks: graded soil, tyre tracks, part-laid asphalt, orange barriers
      g.fillStyle = '#a27b55'; g.fillRect(0, 0, w, hh);
      for (let i = 0; i < 1200; i++) { g.fillStyle = `rgba(${90 + Math.random() * 60},${60 + Math.random() * 40},${30 + Math.random() * 30},.5)`; g.fillRect(Math.random() * w, Math.random() * hh, 2, 2); }
      g.fillStyle = '#7c5c3d'; for (const x of [22, 30, 66, 74]) g.fillRect(x, 0, 2, hh);
      g.fillStyle = '#3a3b3d'; g.fillRect(12, 0, 30, hh * 0.55);
      for (let y = 0; y < hh; y += 24) { g.fillStyle = (y / 24) % 2 ? '#ffffff' : '#ff6a13'; g.fillRect(0, y, 5, 12); g.fillRect(w - 5, y, 5, 12); }
    }),
    rail: (n) => canvasTex('rail' + n, 64 * n, 128, (g, w, hh) => { // ballast, sleepers, steel rails
      g.fillStyle = '#7b7166'; g.fillRect(0, 0, w, hh);
      for (let i = 0; i < 900 * n; i++) { const v = 90 + Math.random() * 60; g.fillStyle = `rgb(${v},${v - 8},${v - 16})`; g.fillRect(Math.random() * w, Math.random() * hh, 1.6, 1.6); }
      for (let k = 0; k < n; k++) { const x0 = k * 64; g.fillStyle = '#4a3a2c'; for (let y = 0; y < hh; y += 8) g.fillRect(x0 + 8, y, 48, 4); g.fillStyle = '#dfe3e8'; g.fillRect(x0 + 18, 0, 3, hh); g.fillRect(x0 + 43, 0, 3, hh); }
    }),
    railNew: (n) => canvasTex('railNew' + n, 64 * n, 128, (g, w, hh) => { // new line: pale ballast, concrete sleepers, catenary-ready
      g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, w, hh);
      for (let i = 0; i < 700 * n; i++) { const v = 150 + Math.random() * 60; g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.fillRect(Math.random() * w, Math.random() * hh, 1.6, 1.6); }
      for (let k = 0; k < n; k++) { const x0 = k * 64; g.fillStyle = '#d8d6d0'; for (let y = 0; y < hh; y += 8) g.fillRect(x0 + 8, y, 48, 4); g.fillStyle = '#f0f3f6'; g.fillRect(x0 + 18, 0, 3, hh); g.fillRect(x0 + 43, 0, 3, hh); }
    }),
    railBuild: () => canvasTex('railBuild', 64, 128, (g, w, hh) => { // formation: compacted earth, ballast heaps, stacked sleepers
      g.fillStyle = '#9c7b58'; g.fillRect(0, 0, w, hh); g.fillStyle = '#8d8478'; g.fillRect(10, 0, 44, hh * 0.6);
      g.fillStyle = '#d6d2c9'; for (let y = 0; y < hh * 0.6; y += 8) g.fillRect(12, y, 40, 4);
      g.fillStyle = '#ff6a13'; for (let y = 0; y < hh; y += 32) { g.fillRect(0, y, 4, 10); g.fillRect(w - 4, y, 4, 10); }
    }),
    runway: () => canvasTex('runway', 64, 512, (g, w, hh) => {
      grain(g, w, hh, '#3b3d40'); g.fillStyle = '#f2f2ee'; g.fillRect(4, 0, 2, hh); g.fillRect(w - 6, 0, 2, hh);
      for (let y = 40; y < hh - 40; y += 34) g.fillRect(w / 2 - 1.5, y, 3, 18);
      for (let i = 0; i < 6; i++) { g.fillRect(9 + i * 8, 6, 4, 26); g.fillRect(9 + i * 8, hh - 32, 4, 26); }
    }, false),
    heli: () => canvasTex('heli', 128, 128, (g) => {
      g.fillStyle = '#4a4d50'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#ffd23a'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#ffffff'; g.fillRect(40, 32, 12, 64); g.fillRect(76, 32, 12, 64); g.fillRect(40, 58, 48, 12);
    }, false)
  };
  const STYLE = it => {
    const k = it.kind, st = it.status;
    if (k === 'rail') return st === 'now' ? { w: it.tracks >= 2 ? 0.95 : 0.6, tex: TEX.rail(it.tracks >= 2 ? 2 : 1), tile: 1.2, lift: 0.16, bank: 0x6f6658, group: 'railnet' }
      : st === 'build' ? { w: 0.75, tex: TEX.railBuild(), tile: 1.6, lift: 0.17, bank: 0x8a6c4d, group: 'railnet' }
        : { w: it.tracks >= 2 ? 1.0 : 0.68, tex: TEX.railNew(it.tracks >= 2 ? 2 : 1), tile: 1.2, lift: 0.19, bank: 0x7d7568, group: 'railnet', newRail: true };
    if (st === 'build') return { w: 1.9, tex: TEX.build(), tile: 4, lift: 0.2, bank: 0x8f6a45, group: 'plan' };
    if (k === 'nh') return it.lanes >= 4 ? { w: 1.65, tex: TEX.nh4(), tile: 6, lift: 0.12, bank: 0x7f7a5c, group: 'hwy' } : { w: 1.15, tex: TEX.nh2(), tile: 5, lift: 0.1, bank: 0x7f7a5c, group: 'hwy' };
    if (k === 'sx') return { w: 1.9, tex: TEX.nh4(), tile: 6, lift: 0.14, bank: 0x7c7a52, group: 'hwy' };
    if (k === 'rural') return { w: 0.72, tex: TEX.rural(), tile: 3, lift: 0.08, bank: 0x86805f, group: 'plan', thin: true };
    return { w: 1.9, tex: TEX.corr(), tile: 6, lift: 0.22, bank: 0x7c7a52, group: 'plan' }; // corr, ring, xway (non-grid)
  };
  function tagPick(mesh, it) { if (it) { mesh.userData.item = it; pickables.push(mesh); } return mesh; }
  let netLabelsDone = false;
  function buildNetwork(G,hub) {
    NET_ITEMS.forEach(it => {
      if (it.grid || !it.pts || it.pts.length < 2) return;
      const S = STYLE(it), grp = G(S.group);
      const isRail=S.group==='railnet';
      const level=isRail ? 3.42 : S.group==='plan' ? 1.58 : .83;
      if(hub&&it.id==='rp-hk'){localLine(grp,hub,false,it);return;}
      const pts=deckPath(it.pts,level);

      grp.add(tagPick(roadStrip(pts, S.w, S.tex, S.tile), it));
      grp.add(skirts(pts,S.w,.21,S.bank));
      grp.add(piers(pts,2.4,0xbcbcb3,isRail ? .12 : .15));
      if(NET_TRAFFIC.has(it.id)||it.kind==='ring')addTraffic(grp,pts,S.w,it.ring?2.5:9);
      if (NET_TRAINS[it.id]){
        addFreight(grp,pts,NET_TRAINS[it.id]);
        const train=trains.at(-1);
        train.lane=it.tracks>=2?(train.flat?-1:1)*S.w/4:0;

      }
      if (it.kind === 'rail' && it.status !== 'build') addCatenary(grp, pts, S.w);
    });
    // airports, logistics parks, helipads
    const gH = G('hubs');
    NET_ITEMS.forEach(it => {
      if (!it.ll) return; const [lo, la] = it.ll, x = lonToX(lo), z = latToZ(la), y = yAt(lo, la) + lift() + 0.12;
      const obj = it.kind === 'air' ? airport(it) : it.kind === 'hub' ? logisticsPark(it) : helipad(it);
      occupied.push({points:[{x,z}],radius:2.4});
      obj.position.set(x, y, z); obj.traverse(o => { if (o.isMesh) tagPick(o, it); }); gH.add(obj);
    });
    if (!netLabelsDone) {
      netLabelsDone = true;
      NET_ITEMS.forEach(it => {
        if (it.ll) {
          const sym = it.kind === 'air' ? '✈' : it.kind === 'hub' ? '▦' : 'H';
          addLabel(it.ll[0], it.ll[1], h('button', { type: 'button', class: 'gmLab gmLabHub gmHub-' + it.kind + ' gmSt-' + it.status, onclick: () => showItem(it) }, h('i', { text: sym }), h('span', { text: it.name.replace(/,.*$/, '') })), 2.2);
        } else if (it.pts && it.pts.length > 1 && !it.grid && it.kind !== 'rail' && it.kind !== 'rural') {
          const m = it.pts[Math.floor(it.pts.length / 2)];
          const lab = it.kind === 'nh' ? it.name : it.kind === 'sx' ? 'Biju Expwy' : it.name;
          addLabel(m[0], m[1], h('button', { type: 'button', class: 'gmLab gmShield ' + (it.status === 'now' ? 'gmShieldNow' : 'gmShieldPlan'), onclick: () => showItem(it) }, lab), 1.6);
        }
      });
    }
  }
  function airport(it) { // runway, taxiway, apron, terminal and tower; size 1 airstrip … 3 main airport
    const g = new THREE.Group(), L2 = [0, 2.2, 3.0, 3.8][it.size || 1], W2 = it.size >= 3 ? 0.55 : 0.42;
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(W2, L2), new THREE.MeshStandardMaterial({ map: TEX.runway(), roughness: 0.9 })); rw.rotation.x = -Math.PI / 2; g.add(rw);
    const tw = new THREE.Mesh(new THREE.PlaneGeometry(0.16, L2 * 0.8), new THREE.MeshStandardMaterial({ color: 0x505356, roughness: 1 })); tw.rotation.x = -Math.PI / 2; tw.position.set(0.55, 0.01, 0); g.add(tw);
    const ap = new THREE.Mesh(new THREE.PlaneGeometry(0.9, L2 * 0.3), new THREE.MeshStandardMaterial({ color: 0x6d7073, roughness: 1 })); ap.rotation.x = -Math.PI / 2; ap.position.set(1.1, 0.01, 0); g.add(ap);
    const term = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22 + 0.06 * (it.size || 1), L2 * 0.22), new THREE.MeshStandardMaterial({ color: it.status === 'plan' ? 0xffc89a : 0xe9eef2, roughness: 0.4, metalness: 0.2 })); term.position.set(1.72, 0.14, 0); g.add(term);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, L2 * 0.24), new THREE.MeshStandardMaterial({ color: 0x2f6f86, roughness: 0.5 })); roof.position.set(1.72, 0.28 + 0.06 * (it.size || 1), 0); g.add(roof);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.7, 10), new THREE.MeshStandardMaterial({ color: 0xdfe3e6 })); tower.position.set(1.4, 0.35, L2 * 0.2); g.add(tower);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.1, 10), new THREE.MeshStandardMaterial({ color: 0x2b5b78, metalness: 0.4, roughness: 0.3 })); cab.position.set(1.4, 0.74, L2 * 0.2); g.add(cab);
    if (it.status !== 'now') { // planned or announced: orange survey markers at the runway corners
      const mk = new THREE.MeshBasicMaterial({ color: 0xff7a2a, toneMapped: false });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.25, 8), mk); c.position.set(sx * W2 * 0.8, 0.12, sz * L2 * 0.5); g.add(c); }
    }
    for (let i = 0; i < (it.size || 1) + 1; i++) { // parked aircraft
      const pl = new THREE.Group(), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.28, 3, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
      body.rotation.z = Math.PI / 2; pl.add(body); const wing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.32), new THREE.MeshStandardMaterial({ color: 0xdadde0 })); pl.add(wing);
      pl.position.set(1.15, 0.05, (i - (it.size || 1) / 2) * 0.34); g.add(pl);
    }
    g.rotation.y = -((it.hdg != null ? it.hdg : 30 + (it.id.charCodeAt(2) % 5) * 25) * Math.PI / 180); return g; // runway heading, degrees from north
  }
  function logisticsPark(it) { // sheds, a rail siding and container stacks
    const g = new THREE.Group(), shed = new THREE.MeshStandardMaterial({ color: 0xdfe2e4, roughness: 0.6, metalness: 0.2 }), roof = new THREE.MeshStandardMaterial({ color: 0x3b6ea5, roughness: 0.5 });
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), new THREE.MeshStandardMaterial({ color: 0x8a8c8e, roughness: 1 })); yard.rotation.x = -Math.PI / 2; g.add(yard);
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.9), shed); b.position.set(-0.9 + i * 0.6, 0.1, -0.45); g.add(b); const r = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.03, 0.94), roof); r.position.set(b.position.x, 0.215, -0.45); g.add(r); }
    const cols = [0xc0392b, 0x2e86c1, 0xf39c12, 0x27ae60, 0x8e44ad, 0xd35400], box = new THREE.BoxGeometry(0.12, 0.06, 0.28);
    const inst = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.6 }), 48), o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < 48; i++) { o.position.set(-1 + (i % 12) * 0.16, 0.03 + Math.floor(i / 24) * 0.06, 0.45 + (Math.floor(i / 12) % 2) * 0.34); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); inst.setColorAt(i, c.setHex(cols[i % cols.length])); }
    g.add(inst);
    const sid = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.16), new THREE.MeshStandardMaterial({ map: TEX.rail(1), roughness: 1 })); sid.rotation.x = -Math.PI / 2; sid.rotation.z = Math.PI / 2; sid.position.set(0, 0.01, 1.0); sid.rotation.set(-Math.PI / 2, 0, Math.PI / 2); g.add(sid);
    g.rotation.y = (it.id.length % 4) * 0.4; return g;
  }
  function helipad() {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.08, 28), [new THREE.MeshStandardMaterial({ color: 0x8d9093 }), new THREE.MeshStandardMaterial({ map: TEX.heli(), roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0x8d9093 })]);
    pad.position.y = 0.04; g.add(pad);
    const sock = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.16, 6), new THREE.MeshBasicMaterial({ color: 0xff6a13, toneMapped: false })); sock.rotation.z = Math.PI / 2; sock.position.set(0.55, 0.32, 0); g.add(sock);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.32, 5), new THREE.MeshStandardMaterial({ color: 0xdddddd })); pole.position.set(0.48, 0.16, 0); g.add(pole);
    return g;
  }
  function addCatenary(group, pts, width) { // overhead-line masts beside electrified track
    const list = []; let acc = 0;
    for (let i = 1; i < pts.length; i++) { acc += pts[i].distanceTo(pts[i - 1]); if (acc < 1.6) continue; acc = 0; list.push(i); }
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.34, 0.03), new THREE.MeshStandardMaterial({ color: 0x9aa3ad }), Math.max(1, list.length)), o = new THREE.Object3D();
    const { L } = stripFrame(pts, width + 0.12);
    list.forEach((i, k) => { o.position.set(L[i].x, L[i].y + 0.17, L[i].z); o.updateMatrix(); m.setMatrixAt(k, o.matrix); });
    m.count = list.length; group.add(m);
  }
  function addFreight(group, pts, kind) { // a long goods train, or a passenger train on new lines
    const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength(), carsN = kind === 'freight' ? 22 : 10;
    const col = kind === 'freight' ? 0x6b3b24 : kind === 'new' ? 0xf5f7fa : 0x2f5aa8;
    const geo2 = kind === 'freight' ? new THREE.BoxGeometry(0.16, 0.13, 0.4) : new THREE.CapsuleGeometry(0.08, 0.36, 3, 8);
    const m = new THREE.InstancedMesh(geo2, new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, metalness: 0.2 }), carsN);
    const stripe = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.03, 0.41), new THREE.MeshStandardMaterial({ color: kind === 'freight' ? 0x2b2b2b : kind === 'new' ? 0xe8743b : 0xf2f2ee }), carsN);
    m.frustumCulled=stripe.frustumCulled=false; group.add(m, stripe); trains.push({ curve, m, stripe, carsN, gap: 0.45 / len, v: (kind === 'freight' ? 40 : 58) / len, off: (trains.length*.347)%1, flat: kind === 'freight', lane: kind === 'freight' ? -0.2 : 0.2 });
  }
  function showItem(it) {
    if (!it) return; card.hidden = false; card.innerHTML = '';
    const KIND = { xway: T('Six-lane expressway', 'ଛଅ ଲେନ୍ ଏକ୍ସପ୍ରେସ୍‌ୱେ'), corr: T('Four-lane corridor', 'ଚାର୍ ଲେନ୍ ରାସ୍ତା'), ring: T('Ring road or bypass', 'ରିଙ୍ଗ୍ ରୋଡ୍'), rural: T('Rural and tourism link', 'ଗାଁ ରାସ୍ତା'), nh: T('National highway', 'ଜାତୀୟ ରାଜପଥ୍'), sx: T('State expressway', 'ରାଜ୍ୟ ଏକ୍ସପ୍ରେସ୍‌ୱେ'), rail: T('Railway', 'ରେଲ୍'), bullet: T('High-speed rail', 'ବୁଲେଟ୍ ଟ୍ରେନ୍'), air: T('Airport or airstrip', 'ବିମାନବନ୍ଦର୍'), hub: T('Logistics park', 'ମାଲ୍ ପାର୍କ'), heli: T('Helipad', 'ହେଲିପ୍ୟାଡ୍') };
    const ST = { now: T('In use today', 'ଆଏଜ୍ ଚାଲୁଛେ'), build: T('Being built or announced', 'ତିଆରି ହେଉଛେ'), plan: T('Proposed', 'ପ୍ରସ୍ତାବ୍') + (it.phase ? ' · ' + T('phase ', 'ପର୍ଯ୍ୟାୟ ') + it.phase : '') };
    card.append(h('button', { type: 'button', class: 'gmClose', 'aria-label': 'Close', onclick: () => { card.hidden = true; } }, '×'),
      h('small', { text: KIND[it.kind] || '' }), h('h3', { text: it.name }),
      h('p', { class: 'gmStatus gmSt-' + it.status, text: ST[it.status] }),
      it.note ? h('p', { text: it.note }) : null,
      h('dl', null,
        it.km ? h('div', null, h('dt', { text: T('Length', 'ଲମ୍ବା') }), h('dd', { text: '≈ ' + fmt(it.km) + ' km' })) : null,
        it.lanes ? h('div', null, h('dt', { text: T('Lanes', 'ଲେନ୍') }), h('dd', { text: String(it.lanes) })) : null,
        it.tracks ? h('div', null, h('dt', { text: T('Tracks', 'ଲାଇନ୍') }), h('dd', { text: String(it.tracks) })) : null),
      h('a', { class: 'gmLink', href: '#/connect?item=' + encodeURIComponent(it.id) }, T('Open in the roads and rail plan →', 'ଯୋଜନାନେ ଦେଖୁନ୍ →')));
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
      if (i < n - 1) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  }
  function skirts(pts,width,depth,color){
    const {L,R}=stripFrame(pts,width),n=pts.length,p=[],idx=[];
    // Vertical fascias and soffit share the exact deck footprint.
    for(const E of [L,R]){
      const b=p.length/3;
      for(let i=0;i<n;i++){
        p.push(E[i].x,E[i].y,E[i].z,E[i].x,E[i].y-depth,E[i].z);
        if(i<n-1){
          const q=b+i*2;
          idx.push(q,q+1,q+2,q+1,q+3,q+2);
          if(E===R)idx.push(q+1,q+3,q+1-b,q+1-b,q+3,q+3-b);
        }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide }));
  }
  // Resolve supports after all the decks exist. Across a shared corridor,
  // a portal frame straddles the lower lanes instead of a post in traffic.
  function piers(pts,everyKm,color,radius){
    const g=new THREE.Group();
    supportJobs.push(blocked=>{
      const columns=[],caps=[];
      let acc=0;
      for(let i=1;i<pts.length;i++){
        const p=pts[i];
        acc+=p.distanceTo(pts[i-1]);
        if(acc<everyKm)continue;
        const wet=heightAt(p.x,p.z,channel)<2.9||heightAt(p.x,p.z,canalDistance)<1.75;
        if(wet&&acc<8)continue;
        const lower=blocked(p.x,p.z,p.y,pts);
        acc=0;
        function post(x,z){
          const base=heightAt(x,z)-.14,top=p.y-.18;
          if(top>base)columns.push([x,(base+top)/2,z,top-base]);
        }
        if(!lower&&!wet){post(p.x,p.z);continue;}
        const dir=p.clone().sub(pts[i-1]);dir.y=0;dir.normalize();
        const clear=(x,z)=>heightAt(x,z,channel)>2.65&&heightAt(x,z,canalDistance)>1.55&&!blocked(x,z,p.y,pts);
        for(const span of (wet?[3.6,4.6]:[1.84,2.6,3.5])){
          const x=dir.z*span,z=-dir.x*span;
          if(!clear(p.x+x,p.z+z)||!clear(p.x-x,p.z-z))continue;
          post(p.x+x,p.z+z);post(p.x-x,p.z-z);
          caps.push([p,span,Math.atan2(dir.x,dir.z)]);
          break;
        }
      }
      const o=new THREE.Object3D(),mat=new THREE.MeshStandardMaterial({color,roughness:.9});
      if(columns.length){
        const posts=new THREE.InstancedMesh(new THREE.CylinderGeometry(radius,radius*1.22,1,8),mat,columns.length);
        columns.forEach(([x,y,z,h],i)=>{
          o.position.set(x,y,z);o.scale.set(1,h,1);o.updateMatrix();posts.setMatrixAt(i,o.matrix);
        });
        g.add(posts);
      }
      if(caps.length){
        const beams=new THREE.InstancedMesh(new THREE.BoxGeometry(1,.2,.48),mat,caps.length);
        caps.forEach(([p,r,yaw],i)=>{
          o.position.copy(p);o.position.y-=.29;o.rotation.y=yaw;o.scale.set(r*2+.42,1,1);
          o.updateMatrix();beams.setMatrixAt(i,o.matrix);
        });
        g.add(beams);
      }
    });
    return g;
  }
  function interchange([lo,la],k=1){
    const g=new THREE.Group(),pts=[];
    for(let i=0;i<=72;i++){
      const a=i*Math.PI/36,x=lonToX(lo)+Math.cos(a)*3.05*k,z=latToZ(la)+Math.sin(a)*3.05*k;
      pts.push(new THREE.Vector3(x,deckHeight(x,z,2.5),z));
    }
    occupied.push({points:pts,radius:1});
    g.add(roadStrip(pts,.92,rampTex(),2),skirts(pts,.92,.28,0xaebdb9),piers(pts,2.35,0xbdb8ad,.17));
    addTraffic(g,pts,.92,4.2);
    return g;
  }
  const VEH_COL = [0xf2f2f2, 0xd94a3a, 0x2f5fbf, 0x1d1d1f, 0xe8c547, 0x9aa0a6, 0x2e8b57, 0xf08a24];
  function vehicleBatch(truck,count,width){
    const w=Math.min(.34,width*.2);
    const body=model((part,box)=>{
      if(truck){
        box(w,.32,.72,0xffffff,0,.105,-.14);
        box(w,.21,.26,0xe6edf1,0,.055,.37);
        box(w*.98,.085,.25,0x1a3047,0,.19,.37);
        box(w,.035,.26,0xffffff,0,.25,.37);
      }else{
        box(w,.13,.64,0xffffff,0,.015,0);
        box(w*.91,.105,.37,0x233449,0,.121,-.025);
        box(w*.84,.031,.26,0xffffff,0,.185,-.035);
      }
      for(const z of (truck?[-.35,.34]:[-.2,.2]))box(w*1.02,.11,.12,0x20232b,0,-.045,z);
    });
    return new THREE.InstancedMesh(body.geometry,body.material,count);
  }
  function addTraffic(group, pts, width, spacing = 3.8) {
    const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
    const per=Math.max(4,Math.round(len/spacing));
    const lane=width>1.6 ? .365 : .26;
    const cars=vehicleBatch(false,per*2,width);
    const trucks=vehicleBatch(true,width>1.6?Math.ceil(per/3)*2:0,width);
    const c = new THREE.Color(), list = [];
    for (let i = 0; i < per * 2; i++) { cars.setColorAt(i, c.setHex(VEH_COL[i % VEH_COL.length])); list.push({ m: cars, i, dir: i % 2 ? 1 : -1, lane: lane*width, off: (Math.floor(i/2)+.35*(i%2))/per, v: 48 / len }); }
    for (let i = 0; i < trucks.count; i++) { trucks.setColorAt(i, c.setHex([0xe9e4d8, 0x3b6ea5, 0xc0392b][i % 3])); list.push({ m: trucks, i, dir: i % 2 ? 1 : -1, lane: width*.148, off: (Math.floor(i/2)+.55)/Math.ceil(per/3), v: 31 / len }); }
    cars.frustumCulled=trucks.frustumCulled=false;
    group.add(cars, trucks); traffic.push({curve,list,cars,trucks});
  }
  // Both uploads are driving cabs. Build a continuous window band and matching
  // livery on the intermediate cars, using one instanced mesh per service.
  function coaches(fast,count,blue,metro,west){
    const map=canvasTex(metro?'metroCoach':west?'westCoach':blue?'blueCoach':fast?'expressCoach':'localCoach',512,160,g=>{
      g.fillStyle=metro?'#35ded1':west?'#efa339':blue?'#2784d8':fast?'#263341':'#e7e3dc';g.fillRect(0,0,512,160);
      g.fillStyle=metro?'#13525c':fast?'#101925':'#ac2833';g.fillRect(0,36,512,60);
      g.fillStyle=metro?'#fcffff':blue?'#f1faff':fast?'#ff642f':'#bb2630';g.fillRect(0,102,512,fast?6:13);
      g.fillStyle='#15202a';g.fillRect(0,135,512,25);
      for(let x=63;x<450;x+=43){
        const glass=g.createLinearGradient(0,42,0,86);
        glass.addColorStop(0,fast?'#a1c5db':'#476378');glass.addColorStop(1,'#162536');
        g.fillStyle=glass;g.beginPath();g.roundRect(x,43,34,40,6);g.fill();
      }
      for(const x of [12,462]){
        g.fillStyle=metro?'#e7ffff':blue?'#bbdaef':fast?'#475563':'#a52330';g.fillRect(x,26,38,106);
        g.fillStyle='#102332';g.fillRect(x+5,41,28,44);
      }
    },false);
    const body=new THREE.BoxGeometry(.96,.93,.97,1,10,1);
    const {position,uv}=body.attributes;
    for(let i=0;i<position.count;i++){
      const y=position.getY(i);
      position.setX(i,position.getX(i)*(1-Math.max(0,Math.abs(y)-.31)**2*7));
      if(i>=44)uv.setXY(i,.5,y>0?.95:.03);
    }
    body.translate(0,.5,0);body.computeVertexNormals();
    const cars=new THREE.InstancedMesh(body,new THREE.MeshStandardMaterial({map,roughness:.42,metalness:.18}),count);
    cars.castShadow=cars.receiveShadow=true;cars.frustumCulled=false;
    return cars;
  }

  // Existing station locations from DataMeet Railways. The high-speed alignments,
  // platform dimensions and unbuilt stops are illustrative.
  const stationCoords={
    Bhawanipatna:[83.158398,19.93393],Titlagarh:[83.154382,20.284399],
    Balangir:[83.494207,20.688591],Bargarh:[83.64352,21.33313],
    Sambalpur:[83.96033,21.48305],Jharsuguda:[84.018,21.863],
    Nuapada:[82.562564,20.809717],Padampur:[83.067,20.998],
    Sonepur:[83.915,20.833],Boudh:[84.32,20.84],Athmallik:[84.54,20.72],
    Sundargarh:[84.033,22.116],Deogarh:[84.735,21.54],Rourkela:[84.863132,22.22844]
  };
  const western=['Nuapada','Padampur','Hirakhand City','Sonepur','Boudh','Athmallik','Deogarh','Rourkela'];
  function linePlan(names,second,hub){
    const points=names.map(name=>{
      const [lo,la]=stationCoords[name]||nodeLL(name);
      const p=new THREE.Vector3(lonToX(lo),0,latToZ(la));
      if(name==='Hirakhand City')p.z+=2.5;
      if(hub&&name==='Hirakhand City')return hub.center.clone().addScaledVector(new THREE.Vector3(hub.axis.z,0,-hub.axis.x),1.19);
      if(second&&BULLET.includes(name))p.x+=2.8;
      return p;
    });
    const sites=points.map((center,i)=>{
      if(hub&&names[i]==='Hirakhand City')return {name:names[i],center,axis:hub.axis.clone().negate()};
      const before=center.clone().sub(points[i-1]||center).normalize();
      const after=(points[i+1]||center).clone().sub(center).normalize();
      return {name:names[i],center,axis:before.add(after).normalize()};
    });
    // Straight station throats joined with tangent-continuous curves.
    const pts=[];
    for(const [i,site] of sites.entries()){
      const {center,axis}=site;
      const half=site.name==='Hirakhand City'?17:10;
      const a=center.clone().addScaledVector(axis,-half*.5);
      if(i){
        const prev=sites[i-1],b=pts.at(-1),d=Math.min(12,b.distanceTo(a)*.36);
        const bend=new THREE.CubicBezierCurve3(b,b.clone().addScaledVector(prev.axis,d),a.clone().addScaledVector(axis,-d),a);
        pts.push(...bend.getSpacedPoints(Math.ceil(bend.getLength()/.55)).slice(1,-1));
      }
      site.index=pts.length+half;
      for(let j=-half;j<=half;j++)pts.push(center.clone().addScaledVector(axis,j*.5));
    }
    return {pts,sites};
  }

  function buildLine(group,names,second,hub){
    const {pts,sites}=linePlan(names,second,hub);
    const height=second?6.8:4.45;
    for(const p of pts)p.y=deckHeight(p.x,p.z,height);
    for(const site of sites){
      const shared=hub&&site.name==='Hirakhand City';
      site.center.y=shared?hub.center.y:pts[site.index].y;
      const half=site.name==='Hirakhand City'?17:10;
      for(let j=-half-14;j<=half+14;j++){
        const p=pts[site.index+j];
        if(p)p.y=THREE.MathUtils.lerp(site.center.y,p.y,THREE.MathUtils.smoothstep(Math.abs(j),half,half+14));
      }
      occupied.push({points:pts.slice(site.index-half,site.index+half+1),radius:site.name==='Hirakhand City'?3.8:1.7});
      if(!shared)stationModel(group,site);
    }
    occupied.push({points:pts,radius:1.4});
    group.add(tagPick(roadStrip(pts,second?.55:1.25,second?TEX.rail(1):railTex(),second?1.2:6),NET_ITEMS.find(x=>x.id===(second?'western':'bullet'))));
    group.add(skirts(pts,second?.55:1.25,.32,second?0x7eacb2:0xd9d4ca),piers(pts,2.6,0xcfcac0,.22));
    addTrain(group,pts);
    const train=trains.at(-1);
    train.second=second;
    if(second)train.lane=0;
    train.view=second?'west':'rail';
    timetable(train,sites,second?'Nuapada':'Hirakhand City');
    if(second)train.started=-4;
    if(!second){
      addTrain(group,pts);
      Object.assign(trains.at(-1),{blue:true,curve:train.curve,schedule:train.schedule,lane:-train.lane,view:'rail'});
    }
    return sites.find(s=>s.name==='Hirakhand City');
  }

  function timetable(train,sites,origin){
    const curve=train.curve,original=curve.getLength();
    curve.arcLengthDivisions=curve.points.length-1;
    curve.updateArcLengths();
    const lengths=curve.getLengths(),length=lengths.at(-1);
    const speed=train.v*.05*length;
    train.gap*=original/length;
    const calls=sites.map(site=>({name:site.name,s:lengths[site.index]}));
    const sequence=[...calls,...calls.slice(1,-1).reverse()];
    let period=0;
    for(const [i,call] of sequence.entries()){
      const next=sequence[(i+1)%sequence.length];
      const distance=Math.abs(next.s-call.s);
      const ramp=Math.min(2,Math.sqrt(distance/speed));
      const duration=distance/speed+ramp;
      sequence[i]={...call,start:period,next:next.s,ramp,duration};
      period+=4+duration;
    }
    const start=sequence.find(c=>c.name===origin).start;
    train.schedule={sequence,period,start,length,speed};
  }
  function scheduledHead(tn,t,tail){
    const {sequence,period,start,length,speed}=tn.schedule;
    const elapsed=tn.blue?11-t:t;
    const time=THREE.MathUtils.euclideanModulo(start+elapsed-(tn.second?4:3),period);
    const call=sequence.findLast(c=>c.start<=time)||sequence[0];
    const dt=Math.max(0,time-call.start-4),{ramp,duration,s,next}=call;
    const d=dt<ramp?dt*dt/(2*ramp):dt<duration-ramp?dt-ramp/2:
      duration-ramp-(duration-dt)**2/(2*ramp);
    if(tn.view===active&&!tn.blue&&!stops.hidden){
      const name=dt>duration/2||duration-dt<=4.01?sequence[(sequence.indexOf(call)+1)%sequence.length].name:call.name;
      if(stops.value!==name)stops.value=name;
    }
    return (s+Math.sign(next-s)*speed*d)/length+tail/2;
  }
  // Bring the conventional link and the city metro into the same station frame.
  function localLine(group,hub,metro,item){
    const offset=metro?1.73:-1.43;
    const center=hub.center.clone().addScaledVector(new THREE.Vector3(hub.axis.z,0,-hub.axis.x),offset);
    const axis=hub.axis.clone().negate();
    const at=d=>center.clone().addScaledVector(axis,d);
    const pts=[],sites=[];
    const ends=metro?[at(-13),at(13)]:[item.pts[0],item.pts.at(-1)].map(([x,y])=>new THREE.Vector3(lonToX(x),0,latToZ(y)));
    for(const [i,end] of ends.entries()){
      const sign=i?1:-1;
      const reach=at(sign*8.8);
      const approach=new THREE.QuadraticBezierCurve3(reach,at(sign*11),end);
      const path=approach.getSpacedPoints(Math.ceil(approach.getLength()/.48));
      for(const p of path){
        const d=p.distanceTo(center);
        p.y=THREE.MathUtils.lerp(center.y,deckHeight(p.x,p.z,metro?5.6:3.42),THREE.MathUtils.smoothstep(d,8.8,14));
      }
      if(!i){
        pts.push(...path.reverse());
        sites.push({name:'North',index:7},{name:hub.name,index:pts.length+21});
        for(let j=-21;j<=21;j++)pts.push(at(j*.4));
      }else pts.push(...path);
    }
    sites.push({name:'South',index:pts.length-8});
    const width=metro?.42:.81;
    group.add(tagPick(roadStrip(pts,width,TEX.rail(metro?1:2),1.2),item),skirts(pts,width,.18,0x919fa4),piers(pts,2.8,0xabadb0,.12));
    occupied.push({points:pts,radius:.69});
    addFreight(group,pts,'passenger');
    const train=trains.at(-1);
    Object.assign(train,{metro,regional:!metro,view:metro?'metro':'local',lane:metro?0:.20});
    if(metro){train.carsN=6;train.v*=.68;}
    timetable(train,sites,hub.name);
  }

  function stationModel(group,site){
    const root=new THREE.Group();
    root.name=site.name;
    root.position.copy(site.center);
    root.rotation.y=Math.atan2(site.axis.x,site.axis.z);
    group.add(root);
    const mats=new Map();
    function piece(geo,color,x,y,z){
      if(!mats.has(color))mats.set(color,new THREE.MeshStandardMaterial({color,roughness:.52}));
      const m=new THREE.Mesh(geo,mats.get(color));
      m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;root.add(m);return m;
    }
    const box=(x,y,z,w,h,l,c)=>piece(new THREE.BoxGeometry(w,h,l),c,x,y,z);
    const ivory=0xfff5db,steel=0x244352,glass=0x36829b,gold=0xffae42;
    const hub=site.name==='Hirakhand City';
    const title=hub?'Hirakhand Central':site.name;
    const width=hub?2.35:1.22;
    box(0,-.18,0,width*2,.3,hub?16:9.65,steel);
    const platforms=hub?[-2.14,-.78,.78,2.14]:[-.9,.9];
    const large=['Titlagarh','Jharsuguda','Sambalpur','Sundargarh','Rourkela'].includes(site.name);
    for(const x of platforms){
      box(x,.02,0,.39,.12,hub?15.75:9.5,0xd4c9b2);
      for(const s of [-1,1])box(x+s*.17,.087,0,.024,.014,hub?15.75:9.5,gold);
      for(let j=hub?-7:-4;j<=(hub?7:4);j++)box(x,.45,j,.038,.76,.038,steel);
      if(!hub){
        // Interrupted blue platform shelters and a cross-platform footbridge.
        const sections=large?4:['Bhawanipatna','Nuapada'].includes(site.name)?1:3;
        for(let j=0;j<sections;j++){
          const z=(j-(sections-1)/2)*2.12;
          box(x,.81,z,.56,.06,1.85,0x286496);
          box(x,.856,z,.09,.038,1.85,0xaadcea);
        }
      }
    }
    if(hub){
      // Folded valleys and staggered Saptapari skylights from hirakhand3d.js.
      for(const x of [-1.93,-.96,0,.96,1.93]){
        const w=x===0?1.06:.86;
        for(const side of [-1,1]){
          const wing=box(x+side*w/4,.86,3.54,w*.51,.045,8.92,0xf4f6ff);
          wing.rotation.z=side*.17;
        }
      }
      box(0,-.18,-4.55,5.8,.3,9.15,steel);
      for(const side of [-1,1]){
        box(side*2.59,.42,-4.55,.58,.88,9.15,glass);
        box(side*2.65,.62,-7.37,.46,1.25,.49,ivory);
        for(let j=0;j<=22;j++)box(side*2.89,.45,-.1-j*.4,.045,.96,.045,steel);
      }
      const SAPTA_CROSS = [[-2, -6], [2, -6], [2, -3], [5, -3], [5, -1], [6, -1], [6, 2], [3, 2], [3, 5], [1, 5], [1, 6], [-2, 6], [-2, 3], [-5, 3], [-5, 1], [-6, 1], [-6, -2], [-3, -2], [-3, -5], [-2, -5]];
      const size=256;
      const sapta=canvasTex('stationSapta',size,size,g=>{
          const s=size/2;g.save(); g.translate(s, s); g.rotate(Math.PI / 4); const k = s / Math.SQRT2 / 21.5; g.scale(k, k);
          g.fillStyle = '#b58027'; g.fillRect(-21.5, -21.5, 43, 43); g.fillStyle = '#fff3d6'; g.fillRect(-19.5, -19.5, 39, 39);
          g.fillStyle = '#a52c2a'; g.fillRect(-17, -17, 17, 17); g.fillRect(0, 0, 17, 17);
          g.fillStyle = '#1a3a36'; g.fillRect(0, -17, 17, 17); g.fillRect(-17, 0, 17, 17);
          g.fillStyle = '#ffedc3'; [[-8.5, -8.5], [-8.5, 8.5], [8.5, -8.5], [8.5, 8.5]].forEach(([cx, cy]) => { g.beginPath(); SAPTA_CROSS.forEach(([x, y], i) => i ? g.lineTo(cx + x, cy + y) : g.moveTo(cx + x, cy + y)); g.closePath(); g.fill(); });
          g.fillStyle = '#b17a2b'; g.beginPath(); g.moveTo(-4, 0); g.lineTo(0, -4); g.lineTo(4, 0); g.lineTo(0, 4); g.closePath(); g.fill();
          g.restore();
      },false);
      const panes=[];
      for(let row=0;row<9;row++)for(let col=-3;col<=3;col++){
        if((row+col)%2===0)continue;
        const x=col*.825,z=-.46-row*1.05,h=.41+.12*Math.sin(col*.45+row*.33)+.022*row;
        const shell=new THREE.CylinderGeometry(.462,.825,h,4,1,true).scale(1,1,1.05/.825);
        piece(shell,0xfff7ef,x,.97+h/2,z).material.side=THREE.DoubleSide;
        panes.push(new THREE.PlaneGeometry(.93,1.19).rotateX(-Math.PI/2).translate(x,.974+h,z));
      }
      root.add(new THREE.Mesh(mergeGeometries(panes),new THREE.MeshBasicMaterial({map:sapta,alphaTest:.45})));
      panes.forEach(p=>p.dispose());
      box(0,.87,-4.64,5.72,.1,9.15,steel);
      for(let i=-8;i<=8;i++){
        box(i*.32,.945,.045,.22,.16,.035,i%2?0xe6a555:0xb64a31).rotation.z=Math.PI/4;
      }
    }else{
      const z=large?1.03:3.85;
      box(0,.97,z,2.45,.12,.32,steel);
      box(0,1.12,z,2.45,.18,.24,0x91c4da);
      box(0,1.24,z,2.5,.045,.36,ivory);
      box(1.45,.22,0,.69,.6,large?5:3,0xffdfa6);
      box(1.45,.55,0,.82,.08,large?5.1:3.1,0xad5934);
    }
    const sign=canvasTex('railSign'+title,1024,116,g=>{
      g.fillStyle=hub?'#102c42':'#ffc649';g.fillRect(0,0,1024,116);
      g.fillStyle=hub?'#ffb85a':'#432d12';g.fillRect(0,105,1024,8);
      g.fillStyle=hub?'white':'#182d39';g.font='bold 82px sans-serif';g.textAlign='center';
      g.fillText(title.toUpperCase(),512,83,988);
    },false);
    const name=new THREE.Mesh(new THREE.PlaneGeometry(4.2,.48),new THREE.MeshBasicMaterial({map:sign}));
    name.rotation.y=-Math.PI/2;name.position.set(hub?2.14:.93,1.27,hub?4:-1.4);root.add(name);
    const back=name.clone();back.rotateY(Math.PI);root.add(back);
    for(const z of (hub?[2.4,5.6]:[-3,0]))box(name.position.x,.98,z,.038,.49,.038,steel);
    if(hub){
      const canopy=mats.get(0xf4f6ff);
      canopy.transparent=true;
      group.userData.canopy=canopy;
    }
    // Batch the repeated roof tiles, columns and platform sections by finish.
    for(const material of mats.values()){
      const parts=root.children.filter(m=>m.material===material);
      const merged=mergeGeometries(parts.map(m=>{
        m.updateMatrix();return m.geometry.applyMatrix4(m.matrix);
      }));
      root.remove(...parts);
      parts.forEach(m=>m.geometry.dispose());
      const batch=new THREE.Mesh(merged,material);
      batch.castShadow=batch.receiveShadow=true;root.add(batch);
    }
  }
  function addTrain(group, pts) {
    const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength(), carsN = 8;
    const m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.19, 0.75, 4, 10), new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.3, metalness: 0.4 }), carsN);
    const stripe = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.07, 0.8), new THREE.MeshStandardMaterial({ color: 0x2357d8, roughness: 0.5 }), carsN);
    m.frustumCulled=stripe.frustumCulled=false; group.add(m, stripe); trains.push({ curve, m, stripe, carsN, gap: 1.02 / len, v: 115 / len, off:.47, lane:.27, bullet:true });
  }
  const traffic = [], trains = [];
  function applyLayers() {
    // The river camera looks under the stacked viaducts. Keep the ship in
    // sight without changing which layers the user selected for the map.
    for(const [key,g] of Object.entries(groups)){
      g.visible=!!layers[key];
      if(active!=='map'&&key==='districts')g.visible=false;
      if(active==='ship'||active==='tel')g.visible=['ferry','towns','rivers','monuments'].includes(key);
      if(active==='dam')g.visible=['monuments','rivers','ferry'].includes(key);
    }
    uniforms.uContour.value = layers.contours ? 1 : 0;
    labels.classList.toggle('gmNoCampuses', !layers.campuses);
    if (!layers.campuses && card.querySelector('.gmCollegeLink')) card.hidden = true;
    labels.classList.toggle('gmNoTowns', !layers.towns); labels.classList.toggle('gmNoHubs', !layers.hubs); labels.classList.toggle('gmNoFerry', !layers.ferry); labels.classList.toggle('gmNoHwy', !layers.hwy); labels.classList.toggle('gmNoPlan', !layers.plan); labels.classList.toggle('gmNoPlaces', !layers.places); labels.classList.toggle('gmNoDist', !layers.districts);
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
  addLabel(83.74,21.64,h('button',{type:'button',class:'gmLab gmLabHub gmLabFerry',onclick:()=>follow('dam')},
    h('i',{text:'≈'}),h('span',{text:T('Hirakud Reservoir','ହୀରାକୁଦ୍ ଜଳଭଣ୍ଡାର୍')})),2);
  if (FERRY) {
    const info = [
      { ll: RIVERS[1][0], name:T('Kalahandi to Sonepur via the Tel','କଳାହାଣ୍ଡି ନୁ ସୋନପୁର୍'), short:'Tel · Kalahandi',tel:true },
      { ll: FERRY.HK, name: T('Hirakhand ferry ghat', 'ହୀରାଖଣ୍ଡ ଡଙ୍ଗା ଘାଟ୍'), short: T('Ferry ghat', 'ଡଙ୍ଗା ଘାଟ୍') },
      { ll: FERRY.SB.ll, name: T('Sambalpur ferry jetty', 'ସମ୍ବଲପୁର୍ ଡଙ୍ଗା ଘାଟ୍'), short: T('Sambalpur ferry', 'ସମ୍ବଲପୁର୍ ଡଙ୍ଗା') },
      { ll: FERRY.SN.ll, name: T('Sonepur ferry jetty', 'ସୋନପୁର୍ ଡଙ୍ଗା ଘାଟ୍'), short: T('Sonepur ferry', 'ସୋନପୁର୍ ଡଙ୍ଗା') }];
    info.forEach(f => addLabel(f.ll[0], f.ll[1], h('button', { type: 'button', class: 'gmLab gmLabHub gmLabFerry', onclick: () => showFerry(f) }, h('i', { text: '⛴' }), h('span', { text: f.short })), 2.4));
  }
  function showFerry(f) {
    if(f.tel){follow("tel");return;}
    card.hidden = false; card.innerHTML = '';
    card.append(h('button', { type: 'button', class: 'gmClose', 'aria-label': 'Close', onclick: () => { card.hidden = true; } }, '×'),
      h('small', { text: T('River ferry', 'ଡଙ୍ଗା ସେବା') }), h('h3', { text: f.name }),
      h('p', { class: 'gmStatus gmSt-plan', text: T('Proposed', 'ପ୍ରସ୍ତାବ୍') }),
      h('p', { text: T('Catamaran ferries from Hirakhand City run along a proposed canal of about ' + fmt(FERRY.canalKm) + ' km to the Mahanadi, then upstream to Sambalpur or downstream to Sonepur. Hirakhand City is not on the Mahanadi, so the canal is part of the proposal; routes are drawn as straight-line sketches.', 'ହୀରାଖଣ୍ଡରୁ ପ୍ରସ୍ତାବିତ୍ କେନାଲ୍ ଦେଇ ମହାନଦୀ, ତାର୍ ପରେ ସମ୍ବଲପୁର୍ ଆର୍ ସୋନପୁର୍ ଯାଏଁ ଡଙ୍ଗା।') }),
      h('dl', null,
        h('div', null, h('dt', { text: T('To Sambalpur', 'ସମ୍ବଲପୁର୍') }), h('dd', { text: '≈ ' + fmt(FERRY.upKm) + ' km' })),
        h('div', null, h('dt', { text: T('To Sonepur', 'ସୋନପୁର୍') }), h('dd', { text: '≈ ' + fmt(FERRY.downKm) + ' km' }))),
      h('a', { class: 'gmLink', href: '#/hirakhand' }, T('See the ferry ghat in Hirakhand City in 3D →', 'ହୀରାଖଣ୍ଡ 3D ନେ ଦେଖୁନ୍ →')));
  }
  PLACES.forEach((p, i) => {
    const c = (CATS[p.cat] || {}).color || '#f2b84b';
    addLabel(p.lon, p.lat, h('button', { type: 'button', class: 'gmLab gmLabPlace', title: p.name, style: '--c:' + c, onclick: () => showPlace(p) }, h('i', { text: String(i + 1) }), h('span', { text: p.name })), 1);
  });
  // Burla and Basantpur are very close to Sambalpur at state scale.
  // Keep them in one regional marker with a separate link for each site.
  const campuses = window.KoshalCampuses?.townGroups() || new Map();
  const nearby = new Map();
  for (const [town, list] of campuses) {
    const centre = ['Burla', 'Basantpur'].includes(town) ? 'Sambalpur' : town;
    if (!nearby.has(centre)) nearby.set(centre, []);
    nearby.get(centre).push(...list.map(item => ({...item, town})));
  }
  for (const [town, list] of nearby) {
    const ll = nodeLL(town); if (!ll) continue;
    const title = town === 'Sambalpur' ? 'Sambalpur · Burla · Basantpur' : town;
    const open = () => {
      card.replaceChildren(
        h('button', { type: 'button', class: 'gmClose', 'aria-label': 'Close', onclick: () => { card.hidden = true; } }, '×'),
        h('small', {}, T('Campuses', 'କ୍ୟାମ୍ପସ୍')), h('h3', {}, title));
      for (const real of [true, false]) {
        const matches = list.filter(item => item.real === real);
        if (!matches.length) continue;
        card.append(h('small', {}, real ? T('Campus photos', 'କ୍ୟାମ୍ପସ୍ ଫଟୁ') : T('Proposed sites', 'ପ୍ରସ୍ତାବିତ ଜାଗା')));
        for (const item of matches) card.append(h('a', {class: 'gmCollegeLink',href: item.href}, item.name + (town !== item.town ? ' · '+item.town : '')));
      }
      card.hidden=false;
      card.querySelector('.gmClose').focus({preventScroll:true});
      if (innerWidth < 761) card.scrollIntoView({block:'nearest'});
    };
    const button=h('button',{type:'button',class:'gmLab gmCampus',title,'aria-label':title+' · '+T('Campuses','କ୍ୟାମ୍ପସ୍'),onclick:open},
      h('i',{},String(list.length)),h('span',{},town));
    addLabel(ll[0],ll[1],button,3.5);
  }
  const v3 = new THREE.Vector3();
  function placeLabels() {
    const w = canvas.clientWidth, hgt = canvas.clientHeight, camDist = camera.position.distanceTo(controls.target);
    labels.classList.toggle('gmFar', camDist > 470); labels.classList.toggle('gmNear', camDist < 230);
    const compact=!stage.classList.contains('gmExpanded');
    for (const it of labelItems) {
      if(compact&&!it.el.matches('.gmCap,.gmLabPlace,.gmCampus')&&
         !(camDist>230?it.el.matches('.gmLabDist'):it.el.matches('.gmLabTown'))){
        it.el.style.display='none';continue;
      }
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
    if (active!=='map'||hoverRAF) return; hoverRAF = requestAnimationFrame(() => {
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
    ray.setFromCamera(mouse, camera);
    const vis = pickables.filter(m => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; });
    const pick = ray.intersectObjects(vis, false)[0], hit = ray.intersectObject(terrain)[0];
    if(pick?.object.userData.place){showPlace(pick.object.userData.place);return;}
    if (pick && (!hit || pick.distance < hit.distance + 2)) { showItem(pick.object.userData.item); return; }
    if (!hit) return;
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
      p.approx&&p.id==='ranipur-jharial'?h('p', {text:T('Approximate atlas location shared by the Ranipur-Jharial temples.','ଆନୁମାନିକ ଠିକଣା') }):null,
      h('a', { class: 'gmLink', href: '#/places?place=' + p.id }, T('Open in the places atlas →', 'ନକ୍ସାନେ ଦେଖୁନ୍ →')),
      p.model ? h('a', { class: 'gmLink', href: '#/landmarks?model=' + p.model }, T('See the 3D model →', '3D ନେ ଦେଖୁନ୍ →')) : null);
    flyTo(lonToX(p.lon), yAt(p.lon, p.lat), latToZ(p.lat), p.model?21:120, null, true);
  }

  /* camera motion */
  let anim = null;
  function flyTo(x, y, z, distance = 200, dirOverride, shift = false) {
    selectView('map');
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
  function flyHome() { card.hidden = true; const wide = canvas.clientWidth > 900; flyTo(wide && stage.classList.contains('gmExpanded') ? -48 : 3, 0, 23, wide ? 610 : Math.min(890,Math.max(675,655/camera.aspect)), HOME_DIR.clone()); }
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
    ex = +exInput.value; exVal.textContent = '×' + ex;
    clearTimeout(exTimer); exTimer = setTimeout(()=>{applyHeights();buildOverlays();}, 120);
  });

  // Follow a vehicle without changing the map data, layer choices or simulation clock.
  const views=h('div',{class:'gmViews',role:'group','aria-label':T('Transport views','ଯାତାୟାତ୍')});
  const cameras=[
    ['map',T('Map','ନକ୍ସା')],['city',T('City','ସହର୍'),'routes'],
    ['rail',T('Bullet','ବୁଲେଟ୍'),'rail'],['west',T('Nuapada','ନୂଆପଡ଼ା'),'rail'],['metro',T('Metro','ମେଟ୍ରୋ'),'railnet'],['local',T('Local','ରେଲ୍'),'railnet'],['air',T('Flight','ଉଡ଼ାନ୍'),'flights'],
    ['ship',T('Cruise','ଡଙ୍ଗା'),'ferry'],['tel','Tel','ferry'],['dam',T('Dam','ବନ୍ଧ'),'monuments']
  ];
  let active='map',paused=false,simTime=0;
  const railCenter=new THREE.Vector3(),railAxis=new THREE.Vector3();
  const railViews=['rail','west','metro','local'];
  const railMenu=h('div',{class:'gmRailMenu'});railMenu.hidden=true;
  const stops=h('select',{'aria-label':'Jump to station'});
  const overhead=h('button',{type:'button',text:T('Top view','ଉପରୁ'),'aria-pressed':'false',onclick:()=>{
    overhead.setAttribute('aria-pressed',String(overhead.getAttribute('aria-pressed')!=='true'));
  }});
  function startService(key,name){
    for(const train of trains){
      if(!train.schedule||(name!=='Hirakhand City'&&train.view!==key))continue;
      const call=train.schedule.sequence.find(c=>c.name===name);
      if(call){
        train.schedule.start=call.start;
        train.started=simTime-(paused?5:name==='Nuapada'?4:0);
      }
    }
  }
  stops.onchange=()=>startService(active,stops.value);
  railMenu.append(stops,overhead);stage.append(railMenu);
  function selectView(key){
    railMenu.hidden=!railViews.includes(key);
    stops.hidden=key!=='rail'&&key!=='west';
    if(!stops.hidden){
      stops.replaceChildren(...(key==='rail'?BULLET:western).map(n=>h('option',{value:n,text:n==='Hirakhand City'?'Hirakhand Central':n})));
      stops.value=key==='west'?'Nuapada':'Hirakhand City';
    }
    active=key;
    sun.castShadow=renderer.shadowMap.enabled=key!=='map';
    if(key==='map'){sun.target.position.set(0,0,0);sun.position.copy(lightDir);}
    applyLayers();
    stage.classList.toggle('gmTracking',active!=='map');
    views.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===key)));
  }
  function follow(key){
    clearInterval(touring);touring=null;anim=null;controls.autoRotate=false;
    card.hidden=true;setHi(-1);tools.children[1].setAttribute('aria-pressed','false');
    if(key==='map'){flyHome();return;}
    const layer=cameras.find(c=>c[0]===key)[2];
    if(!layers[layer])layerBox.children[layerDefs.findIndex(d=>d[0]===layer)].click();
    if(railViews.includes(key)){
      if(key==='metro'||key==='local'||key==='rail'){
        for(const layerName of ['rail','railnet']){
          if(!layers[layerName])layerBox.children[layerDefs.findIndex(d=>d[0]===layerName)].click();
        }
      }
      startService(key,key==='west'?'Nuapada':'Hirakhand City');
    }
    selectView(key);
  }
  for(const [key,label] of cameras){
    views.appendChild(h('button',{type:'button','data-view':key,'aria-pressed':String(key==='map'),onclick:()=>follow(key)},label));
  }
  const pause=tool('M8 5v14M16 5v14',T('Pause simulation','ଥମାଅନ୍'),b=>{
    paused=!paused;b.setAttribute('aria-pressed',String(paused));
    const label=paused?T('Resume simulation','ଚଲାଅନ୍'):T('Pause simulation','ଥମାଅନ୍');
    b.title=label;b.setAttribute('aria-label',label);
    b.querySelector('path').setAttribute('d',paused?'M6 4l13 8-13 8z':'M8 5v14M16 5v14');
  });
  views.appendChild(pause);stage.appendChild(views);
  controls.addEventListener('start',()=>{anim=null;selectView('map');});
  controls.minDistance=15;
  function track(){
    if(active==='map')return;
    const current=cameras.find(c=>c[0]===active);
    if(!layers[current[2]]){flyHome();return;}
    const city=nodeLL('Hirakhand City');
    const dam=sites.find(p=>p.model==='hirakud');
    const target=active==='dam'&&dam?new THREE.Vector3(lonToX(dam.lon),.19*ex,latToZ(dam.lat)):
      active==='tel'?cruises.find(c=>c.tel)?.ship.position:active==='city'&&city?new THREE.Vector3(lonToX(city[0]),yAt(...city)+1.8,latToZ(city[1])):
      active==='air'?flights[0]?.plane.position:railViews.includes(active)?railCenter:cruises[0]?.ship.position;
    if(!target){flyHome();return;}
    let offset={city:[-25,23,30],air:[-13,12,19],ship:[-11,10,10],tel:[-10,9,12],dam:[14,15,22]}[active];
    if(railViews.includes(active)){
      const scale=active==='rail'||active==='west'?1.18:1;
      const top=overhead.getAttribute('aria-pressed')==='true';
      const hub=groups.rail.userData.hub;
      const nearHub=hub?1-THREE.MathUtils.smoothstep(target.distanceTo(hub),5,14):0;
      if(top&&nearHub)target.lerp(hub,nearHub);
      offset=top?[-.0046*nearHub,25+15*nearHub,.01]:[(-railAxis.z*10-railAxis.x*4)*scale,7.6*scale,(railAxis.x*10-railAxis.z*4)*scale];
    }
    controls.target.copy(target);
    const zoom=active==='air'?clamp(flights[0].plane.scale.x,.36,1):1;
    camera.position.set(...offset).multiplyScalar(zoom*(camera.aspect<1?1.3:1)).add(target);
    camera.position.y=Math.max(camera.position.y,heightAt(camera.position.x,camera.position.z)+3);
    camera.lookAt(target);
    sun.target.position.copy(target);sun.position.copy(target).add(lightDir);

  }

  /* resize + loop */
  function resize() { const w = canvas.clientWidth, hh = canvas.clientHeight; if (!w || !hh) return; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  let visible = true; const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(canvas);
  const clock = new THREE.Clock(), mo = new THREE.Object3D();
  let raf = 0;
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden){clock.getDelta();return;}
    const delta=clock.getDelta();
    if(!paused&&!loading.isConnected)simTime+=Math.min(delta,.3);
    const t=simTime;
    if (anim) {
      const k = Math.min(1, (performance.now() - anim.t0) / anim.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      controls.target.lerpVectors(anim.fromT, anim.toT, e); camera.position.lerpVectors(anim.fromP, anim.toP, e);
      if (k >= 1) anim = null;
    }
    controls.update();
    flow.value=t;moveFleet(t);
    for (const b of boats) for (let i = 0; i < b.count; i++) { const u = (b.off + i / b.count + t * b.v) % 1, p = b.curve.getPointAt(u), tg = b.curve.getTangentAt(u); mo.position.copy(p); mo.position.y += 0.05; mo.lookAt(p.x + tg.x, mo.position.y, p.z + tg.z); mo.updateMatrix(); b.m.setMatrixAt(i, mo.matrix); b.c.setMatrixAt(i, mo.matrix); b.m.instanceMatrix.needsUpdate = true; b.c.instanceMatrix.needsUpdate = true; }
    for (const tr of traffic) for (const v of tr.list) {
      let u = (v.off + t * v.v * 0.05) % 1; if (v.dir < 0) u = 1 - u;
      const p = tr.curve.getPointAt(u), tg = tr.curve.getTangentAt(u).multiplyScalar(v.dir);
      const side = new THREE.Vector3(-tg.z, 0, tg.x).normalize().multiplyScalar(v.lane);
      mo.position.copy(p).add(side); mo.position.y += 0.1; mo.lookAt(mo.position.x + tg.x, mo.position.y + tg.y, mo.position.z + tg.z); mo.updateMatrix(); v.m.setMatrixAt(v.i, mo.matrix);
    }
    for(const tr of traffic){tr.cars.instanceMatrix.needsUpdate=true;tr.trucks.instanceMatrix.needsUpdate=true;}
    for (const tn of trains) {
      const phase=(tn.off+t*tn.v*.05)%2;
      const tail=(tn.carsN-1)*tn.gap;
      const head=tn.schedule?scheduledHead(tn,t-(tn.started||0),tail):tail+(1-tail)*(phase<1?phase:2-phase);
      for (let i = 0; i < tn.carsN; i++) {
        const u = clamp(head-i*tn.gap,0,1), p = tn.curve.getPointAt(u), tg = tn.curve.getTangentAt(u);
        if(tn.view===(railViews.includes(active)?active:'rail')&&!tn.blue&&i===Math.floor(tn.carsN/2)){
          railCenter.copy(p);railAxis.copy(tg);
        }
        mo.position.copy(p); if (tn.lane) { mo.position.x += -tg.z * tn.lane; mo.position.z += tg.x * tn.lane; }
        if(tn.models){
          mo.lookAt(mo.position.clone().add(tg));
          if(!tn.metro&&(i===0||i===tn.carsN-1)){
            const cab=tn.models[i===0?0:1];
            cab.position.copy(mo.position);cab.quaternion.copy(mo.quaternion);
            if(i!==0)cab.rotateY(Math.PI);
          }else{
            tn.body.setMatrixAt(tn.metro?i:i-1,mo.matrix.compose(mo.position,mo.quaternion,tn.scale));
          }
          continue;
        }
        if (tn.flat) { mo.position.y += 0.08; mo.lookAt(mo.position.x + tg.x, mo.position.y + tg.y, mo.position.z + tg.z); mo.updateMatrix(); tn.m.setMatrixAt(i, mo.matrix); mo.position.y += 0.075; mo.updateMatrix(); tn.stripe.setMatrixAt(i, mo.matrix); continue; }
        mo.position.y += tn.bullet ? .22 : .1; mo.lookAt(mo.position.x + tg.x, mo.position.y + tg.y, mo.position.z + tg.z); mo.rotateX(Math.PI / 2); mo.updateMatrix(); tn.m.setMatrixAt(i, mo.matrix);
        mo.rotateX(-Math.PI / 2); mo.position.y -= 0.02; mo.updateMatrix(); tn.stripe.setMatrixAt(i, mo.matrix);
      }
      if(tn.body)tn.body.instanceMatrix.needsUpdate=true;
      tn.m.instanceMatrix.needsUpdate = true; tn.stripe.instanceMatrix.needsUpdate = true;
    }
    track();
    const canopy=groups.rail?.userData.canopy;
    if(canopy)canopy.opacity=railViews.includes(active)&&overhead.getAttribute('aria-pressed')!=='true'?.18:1;
    const distance=camera.position.distanceTo(controls.target);
    scene.fog.near=Math.max(65,distance-95);
    scene.fog.far=Math.max(200,distance+450);
    const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    compass.style.transform = 'rotate(' + (az * 180 / Math.PI) + 'deg)';
    renderer.render(scene, camera);
    if(active==='map')placeLabels();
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
  const query=new URLSearchParams(location.hash.split('?')[1]);
  const initial=query.get('view');
  if(query.get('top')==='1')overhead.setAttribute('aria-pressed','true');
  if(cameras.some(([k])=>k===initial))follow(initial);else goStart();
  if(railViews.includes(initial)&&query.get('pause')==='1'){
    pause.click();
    startService(initial,initial==='west'?'Nuapada':'Hirakhand City');
  }
  let alive = true;
  if (opts.liveTerrain !== false) {
    tileSampler(8, f => { loading.querySelector('.gmProg').textContent = Math.round(f * 100) + '%'; })
      .then(s => { if (!alive) return; sample = s; buildHeights(); buildOverlays(); setSource('srtm'); loading.remove(); })
      .catch(() => { if (alive) loading.remove(); });
  } else loading.remove();

  return {
    destroy() { alive = false;releaseModels(); clearTimeout(exTimer); cancelAnimationFrame(raf); clearInterval(touring); ro.disconnect(); io.disconnect(); controls.dispose(); geo.dispose(); sun.shadow.dispose(); renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); root.innerHTML = ''; },
    focusLayer(name) {
      layers.flights=['all','plan','flights','hubs'].includes(name);
      layers.campuses = name === 'campuses';
      if (layers.campuses) { layers.towns = false; layers.ferry = false; }
      const sets = { all: ['routes', 'rail', 'plan', 'hwy', 'railnet', 'hubs'], plan: ['routes', 'rail', 'plan', 'hwy', 'railnet', 'hubs'], routes: ['routes', 'hwy', 'plan'], rail: ['rail', 'railnet'] }, on = sets[name] || [name];
      ['routes', 'rail', 'plan', 'hwy', 'railnet', 'hubs'].forEach(k => { layers[k] = on.includes(k); });
      layerBox.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(layers[layerDefs[i][0]])));
      applyLayers();
    }
  };
}
