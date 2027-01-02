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
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from 'three/addons/postfx.js';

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
// Live train relay (tools/live-trains-worker). Empty until the relay is set up; live mode then
// says that live data is not connected and draws nothing, never timetable or simulated positions.
const LIVE_TRAINS_ENDPOINT = '';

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

  const layers = { districts: true, monuments:true, routes: true, traffic: true, rail: true, hwy: true, flights: true, plan: true, railnet: true, hubs: true, rivers: true, ferry: true, towns: true, places: false, campuses: false, contours: true };
  const layerDefs = [
    ['districts', T('District borders', 'ଜିଲ୍ଲା ସୀମା'), '#ffffff'], ['routes', T('Expressways', 'ଏକ୍ସପ୍ରେସ୍‌ୱେ'), '#ff7a45'], ['traffic', T('Traffic', 'ଗାଡ଼ି'), '#ffd166'],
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
  legend.setAttribute('aria-expanded','false');legend.classList.add('gmBarIcon');legend.append(h('span',{text:T('Layers','ସ୍ତର')}));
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
  const hemi=new THREE.HemisphereLight(0xe9f3ff, 0x52604e, 1.15);scene.add(hemi);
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
    const SOFT=6.5,range=Math.ceil((radius+SOFT)/Math.min(dx,dz));
    for(const p of pts){
      const c=Math.round((p.x+W_KM/2)/dx),r=Math.round((p.z+H_KM/2)/dz);
      for(let j=Math.max(0,r-range);j<=Math.min(SEG,r+range);j++)
        for(let i=Math.max(0,c-range);i<=Math.min(SEG,c+range);i++){
          const k=j*stride+i,d=Math.hypot(pos.getX(k)-p.x,pos.getZ(k)-p.z);
          const a=clamp((radius+SOFT-d)/SOFT,0,1);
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
        const west=linePlan(western,true,main.sites.find(s=>s.name==='Hirakhand City'));
        stamp(west.pts,2.5);
        for(const [plan,second] of [[main,false],[west,true]])for(const atEnd of [false,true]){
          const f=depotFrame(plan.pts,atEnd,second),spots=[];
          for(let z=0;z<=f.len;z+=.6)for(let x=-f.half;x<=f.half;x+=.9)spots.push(f.at(x,z));
          stamp(spots,1.2);
        }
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
  const basin=new Float32Array(N),rawY=new Float32Array(N);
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
      rawY[i]=terrainY;
      const bed=.19*ex;
      const flat=Math.max(basin[i],apron[i]);
      const y=THREE.MathUtils.lerp(terrainY,grade[i],corridor[i]*(1-tunnelMask[i]));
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
        if(tn.view==='ir')continue;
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
  let gardenHash=null;
  const batchStats={before:0,after:0};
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
    occupied.push({points:pts,radius:level<.3?2.9:level===2.46?1.76:1.37,level});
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
    m.userData.dimAtNight = true;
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
  // Trees drawn the way the Hira Rush game draws them (hirakhand3d.js, leafCardTexture and
  // cardTreeGeometry): a thin trunk and crossed leaf cards cut out of a painted canopy texture,
  // in three shapes (round, tall, umbrella), instead of single low-poly lumps.
  function leafCards(){return canvasTex('leafCards',256,256,g=>{
    g.clearRect(0,0,256,256);let sd=808;const r=()=>((sd=Math.imul(sd,1664525)+1013904223>>>0)/4294967296);
    for(const [cx,cy,rr] of [[128,122,92],[92,110,52],[164,112,54],[128,80,56],[110,150,50],[150,150,50]]){const gr=g.createRadialGradient(cx,cy,rr*.3,cx,cy,rr);gr.addColorStop(0,'rgba(58,96,40,1)');gr.addColorStop(.8,'rgba(58,96,40,.95)');gr.addColorStop(1,'rgba(58,96,40,0)');g.fillStyle=gr;g.beginPath();g.arc(cx,cy,rr,0,Math.PI*2);g.fill();}
    for(let i=0;i<900;i++){const a=r()*Math.PI*2,d=Math.sqrt(r())*112,x=128+Math.cos(a)*d,y=122+Math.sin(a)*d*.9;const l=30+r()*30|0;g.fillStyle=`hsl(${95+r()*30},${45+r()*20}%,${l}%)`;g.save();g.translate(x,y);g.rotate(r()*Math.PI*2);g.beginPath();g.ellipse(0,0,4+r()*5,2+r()*2.4,0,0,Math.PI*2);g.fill();g.restore();}
    g.fillStyle='#5b4632';g.fillRect(240,240,16,16); // bark texel for trunks
  },false);}
  function cardTree(kind){
    const P=[],bark=geo=>{const u=geo.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,.97,.03);return geo;};
    const trunk=new THREE.CylinderGeometry(.035,.07,kind==='umbrella'?.75:.55,5,1,true);trunk.translate(0,kind==='umbrella'?.37:.27,0);P.push(bark(trunk).toNonIndexed());
    const cards=kind==='umbrella'?[[.85,.32,.78,3]]:kind==='tall'?[[.42,1.1,.95,3],[.32,.6,1.35,2]]:[[.7,.7,.78,3],[.46,.46,1.12,2]];
    cards.forEach(([w,hh,y,n],ci)=>{for(let k=0;k<n;k++){const q=new THREE.PlaneGeometry(w*2,hh*2);q.rotateY(k/n*Math.PI+ci*.4);q.translate(0,y,0);P.push(q.toNonIndexed());}
      if(kind==='umbrella'||ci===0){const top=new THREE.PlaneGeometry(w*1.9,w*1.9);top.rotateX(-Math.PI/2);top.translate(0,y+hh*.35,0);P.push(top.toNonIndexed());}});
    return mergeGeometries(P);
  }
  function addWoodland(){
    const kinds=['round','tall','umbrella'],mat=new THREE.MeshStandardMaterial({map:leafCards(),alphaTest:.5,side:THREE.DoubleSide,roughness:.9});
    const meshes=kinds.map(k=>{const m=new THREE.InstancedMesh(cardTree(k),mat,6000);m.count=0;m.castShadow=true;m.receiveShadow=true;overlay.add(m);return m;});
    const o=new THREE.Object3D(),color=new THREE.Color();
    let seed=335;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let n=0;n<2300;n++){
      const x=(random()-.5)*W_KM,z=(random()-.5)*H_KM;
      if(districtAt(xToLon(x),zToLat(z))<0)continue;
      for(let j=0;j<25;j++){
        const a=x+(random()-.5)*7,b=z+(random()-.5)*7;
        if(heightAt(a,b,basin)>.02||heightAt(a,b,corridor)>.93)continue;
        const kk=random()<.55?0:random()<.6?1:2,m=meshes[kk];if(m.count>=6000)continue;
        const sc=.32+.55*random();
        o.position.set(a,heightAt(a,b)-.02,b);o.scale.set(sc,sc*(.85+random()*.4),sc);
        o.rotation.y=random()*6;o.updateMatrix();m.setMatrixAt(m.count,o.matrix);
        m.setColorAt(m.count,color.setHSL(.22+random()*.08,.35+random()*.25,.62+random()*.3));m.count++;
      }
    }
    meshes.forEach(m=>{if(m.instanceColor)m.instanceColor.needsUpdate=true;});
  }
  // Symbolic town footprints keep the roads and waterfront clear.
  function buildCity(group){
    const blocks=[],tops=[],o=new THREE.Object3D();
    const colors=[0xe0e1d3,0x88abaf,0xd9b083,0x729aa7,0xdce5e7];
    let seed=258;
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    for(const name of ['Hirakhand City','Sambalpur','Bargarh','Balangir','Jharsuguda','Bhawanipatna','Sundargarh','Rourkela','Deogarh','Sonepur','Boudh','Titlagarh','Kantabanji','Nuapada','Padampur','Burla']){
      const ll=placeLL(name);if(!ll)continue;
      const cx=lonToX(ll[0]),cz=latToZ(ll[1]),r=name==='Hirakhand City'?11:(TOWN_GRID.find(t=>t[0]===name)||[0,6])[1];
      for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
        const d=Math.hypot(i,j)/r;if(d>1||random()>.9)continue;
        const x=cx+i*.94,z=cz+j*.94;
        // Keep buildings off carriageways, rail decks, piers and rivers. Deck paths carry their level:
        // at-grade roads need only their own width plus the building's, viaducts a little more for piers.
        if(heightAt(x,z,basin)>.02||occupied.some(({points,radius,level})=>{const rr=level===undefined?radius:level===.22?1.6:level<.3?radius:level===2.46?1.7:level<1?.82:1.02;return points.some(p=>Math.abs(p.x-x)<rr&&Math.abs(p.z-z)<rr);}))continue;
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
    // Lit windows for the night view: a sparse warm pattern on the same grid as the facade.
    let ws=91;const wr=()=>((ws=Math.imul(1664525,ws)+1013904223>>>0)/4294967296);
    const lit=canvasTex('skylineLit',64,128,g=>{
      g.fillStyle='#000';g.fillRect(0,0,64,128);
      for(let y=6;y<125;y+=12)for(let x=4;x<62;x+=10){if(wr()<.42){g.fillStyle=wr()<.8?'#ffcf7a':'#cfe4ff';g.fillRect(x,y,7,7);}}
    });
    cityMat=new THREE.MeshStandardMaterial({map:facade,emissiveMap:lit,emissive:0xffffff,emissiveIntensity:0});
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),cityMat,blocks.length*2);
    mesh.castShadow=mesh.receiveShadow=true;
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
    supportJobs.length=0;gardenHash=null;occupied.length=0;roadPaths.length=0;parkings.length=0;railLines.length=0;bulletPaths.length=0;builtStations.length=0;elevatedDecks.length=0;clearanceFixes=[];Object.keys(interchangeStats).forEach(k=>{if(k==='list')interchangeStats.list.length=0;else interchangeStats[k]=0;});stationYards.length=0;yardSkip.length=0;integratedAt.length=0;sharedKm=0;carParkAt.clear();if(trafficSim){trafficSim.dispose();trafficSim=null;}overlay.clear(); flights.length=0;cruises.length=0; boats.length = 0; traffic.length = 0; trains.length = 0; pickables.length = 0;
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
    // Where two or more grid expressways meet, they meet at an elevated roundabout: each arm ends
    // on the ring, so vehicles can turn onto any other arm (the ring used to be drawn only).
    const hubsX=[];
    Object.entries(nodeUse).forEach(([n, c]) => { if (c >= 2 || n === 'Hirakhand City') { const l = nodeLL(n); if (l) hubsX.push({ name:n, c:new THREE.Vector2(lonToX(l[0]),latToZ(l[1])), r:3.05*(n==='Hirakhand City'?1.35:1), ll:l }); } });
    const hubAt=p=>hubsX.find(hb=>Math.hypot(p.x-hb.c.x,p.z-hb.c.y)<hb.r);
    const hubLegs=[];
    const edgePt=(a,b,hb)=>{let lo=0,hi=1;for(let k=0;k<24;k++){const m=(lo+hi)/2,x=a.x+(b.x-a.x)*m,z=a.z+(b.z-a.z)*m;if(Math.hypot(x-hb.c.x,z-hb.c.y)<hb.r)hi=m;else lo=m;}
      const x=a.x+(b.x-a.x)*lo,z=a.z+(b.z-a.z)*lo;return new THREE.Vector3(x,deckHeight(x,z,2.46),z);};
    // 1. cut each expressway at the hub circles, remembering which arm meets which hub
    const gridPieces=[];
    EXP.forEach(([name, stops]) => {
      const ll = stops.map(nodeLL).filter(Boolean); if (ll.length < 2) return;
      const full=deckPath(ll,2.46);let cur=[],startHub=null;
      const close=(endHub)=>{if(cur.length>1){const pc={name,stops,pts:cur,links:{}};gridPieces.push(pc);
          if(endHub)hubLegs.push({hb:endHub,name,pt:cur.at(-1),piece:pc,end:'b'});if(startHub)hubLegs.push({hb:startHub,name,pt:cur[0],piece:pc,end:'a'});}
        cur=[];startHub=null;};
      for(let i=0;i<full.length;i++){const p=full[i],hb=hubAt(p);
        if(!hb){if(!cur.length&&i){const hp=hubAt(full[i-1]);if(hp){cur.push(edgePt(p,full[i-1],hp));startHub=hp;}}cur.push(p);}
        else if(cur.length){cur.push(edgePt(full[i-1],p,hb));close(hb);}}
      close(null);
    });
    // 2. plan each hub: which arms are joined straight through, and which road flies over
    const hubPlans=[];
    for(const hb of hubsX){const plan=planHub(hb,hubLegs.filter(l=>l.hb===hb));if(plan)hubPlans.push(plan);else hb.roundabout=true;}
    // 3. join the arms into continuous roads, one deck and one median each, and lift the flyovers
    const chains=[],seen=new Set();
    const other=(pc,end)=>pc.links[end];
    for(const start of gridPieces){
      if(seen.has(start))continue;
      // walk back to one end of the chain
      let pc=start,end='a',guard=0;
      while(other(pc,end)&&guard++<50){const L=other(pc,end);if(L.piece===start)break;pc=L.piece;end=L.end==='a'?'b':'a';}
      // now walk forward from pc, entering at `end`
      const pts=[],names=[];let cur=pc,inEnd=end;guard=0;
      while(cur&&!seen.has(cur)&&guard++<50){seen.add(cur);names.push(cur);
        // orient each piece and connector by which of its ends meets the road so far, so the
        // chain never doubles back on itself where a piece meets a connector
        const near=(arr)=>{if(!pts.length)return arr;const q=pts.at(-1);return q.distanceToSquared(arr[0])<=q.distanceToSquared(arr.at(-1))?arr:arr.slice().reverse();};
        const seg=pts.length?near(cur.pts):(inEnd==='a'?cur.pts:cur.pts.slice().reverse());pts.push(...(pts.length?seg.slice(1):seg));
        const outEnd=seg[0]===cur.pts[0]?'b':'a',L=cur.links[outEnd];if(!L)break;
        const conn=near(L.conn.pts);pts.push(...conn.slice(1,-1));
        cur=L.piece;inEnd=L.end;}
      chains.push({name:start.name,stops:start.stops,pts});
    }
    for(const plan of hubPlans)if(plan.lift){const C=plan.C;
      const ch=chains.find(c=>c.pts.includes(plan.liftRef));if(!ch)continue;
      for(const p of ch.pts){const d=Math.hypot(p.x-C.x,p.z-C.z);if(d<8)p.y+=plan.lift*Math.cos(Math.PI/2*d/8)**2;}}
    const chainK=new Map();
    for(const ch of chains){
      const k=chainK.get(ch.name)||0;chainK.set(ch.name,k+1);
      const pts=ch.pts;
      gE.add(tagPick(roadStrip(pts, ROAD_W, roadTex(), 9), NET_ITEMS.find(x => x.id === 'grid-' + ch.name)));
      gE.add(skirts(pts, ROAD_W, .32, 0xc4d1cc));
      gE.add(piers(pts, 2.8, 0xbdb8ad, 0.21));
      occupied.push({points:pts,radius:2});
      roadPaths.push({ id: 'grid-' + ch.name + (k?'~'+k:''), name: ch.name + ' expressway', pts, width: ROAD_W, lanes: 8, limit: 3.0, cls: 'xway', towns: ch.stops.slice(), median: .5, grp: gE });
      gardenJob(roadPaths.at(-1));
      ch.rp=roadPaths.at(-1);
    }
    // 4. ramps, built on the finished roads
    for(const plan of hubPlans)buildHubRamps(gE,plan,chains);
    for(const hb of hubsX){if(!hb.roundabout)continue;const {g,pts}=interchange(hb.ll,hb.r/3.05);gE.add(g);
      roadPaths.push({id:'ring-'+hb.name,name:(hb.name==='Hirakhand City'?'Hirakhand Central':hb.name)+' roundabout',pts,width:1.3,lanes:2,limit:1.2,cls:'ramp',closed:true});interchangeStats.roundabouts++;}
    // bullet train: concrete viaduct with twin tracks, pylons and a moving train
    const gT = G('rail');
    const hub=BULLET.length>1?buildLine(gT,BULLET,false):null;
    if(hub){
      gT.userData.hub=hub.center;hubCenter=hub.center;
      buildLine(gT,western,true,hub);
      localLine(G('railnet'),hub,true);
    }
    buildNetwork(G,hub);
    connectLooseEnds(G('plan'));
    buildInterchanges(G('plan'),hubsX);
    const streets=buildTownStreets(G('hwy'));
    const zones=buildHighwayFurniture(G('hwy'));
    buildTunnels(G('hwy'));
    const gV=G('traffic');
    trafficReady.then(mod=>{
      if(groups.traffic!==gV||!alive)return;
      trafficCtx={group:gV,paths:roadPaths,parkings,zones,box:{minX:-W_KM/2,maxX:W_KM/2,minZ:-H_KM/2,maxZ:H_KM/2}};
      trafficSim=mod.createTraffic({...trafficCtx,quality:TQ});trafficSim.setNight(DAY[dayKey].night);
      addBusLines(gV);
      trimStreets(G('hwy'));
      if(window.__gm)window.__gm.traffic=trafficSim;
    }).catch(e=>console.warn('Traffic unavailable',e));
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
    batchStatic();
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

  /* ---------- network tidy: no loose ends.
   * A road that leaves Koshal runs on to the edge of the relief instead of stopping in
   * the neighbouring state. A road or line that stops short of the network is joined to
   * the nearest road or line at a proper junction. Spurs to a sight (falls, fort, temple,
   * dam, sanctuary) end in a turning loop with parking instead of a bare stub. */
  const NET_DEST = new Set(['Khandadhar', 'Asurgarh', 'Ranipur-Jharial', 'Vikramkhol', 'Deulajhari', 'Karlapat', 'Patora', 'Harishankar', 'Pradhanpat']);
  const NET_EXIT = { 'nh143:0': 1 }; // Birmitrapur: NH 143 goes on north into Jharkhand
  function tidyNet(list) {
    const KXl = KX, KZl = KZ, M = 0.012;
    const isExit = (it, k) => { const n = it.path && (k ? it.path[it.path.length - 1] : it.path[0]); return NET_EXIT[it.id + ':' + k] || (typeof n === 'string' && (/ side$/.test(n) || /\(CG\)$/.test(n))); };
    const endName = (it, k) => { const n = it.path && (k ? it.path[it.path.length - 1] : it.path[0]); return typeof n === 'string' ? n : ''; };
    function toEdge(p, q) { // continue the bearing q -> p until the edge of the relief
      const dx = p[0] - q[0], dy = p[1] - q[1]; let t = Infinity;
      if (dx > 1e-9) t = Math.min(t, (BOX.lon1 - M - p[0]) / dx); if (dx < -1e-9) t = Math.min(t, (BOX.lon0 + M - p[0]) / dx);
      if (dy > 1e-9) t = Math.min(t, (BOX.lat1 - M - p[1]) / dy); if (dy < -1e-9) t = Math.min(t, (BOX.lat0 + M - p[1]) / dy);
      if (!isFinite(t) || t <= 0) return [Math.min(BOX.lon1 - M, Math.max(BOX.lon0 + M, p[0])), Math.min(BOX.lat1 - M, Math.max(BOX.lat0 + M, p[1]))];
      return [p[0] + dx * t, p[1] + dy * t];
    }
    const km = (a, b) => Math.hypot((a[0] - b[0]) * KXl, (a[1] - b[1]) * KZl);
    function nearestOn(p, pts) { // nearest point on a polyline, in km
      let best = { d: Infinity, q: null };
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const ax = (a[0] - p[0]) * KXl, ay = (a[1] - p[1]) * KZl, vx = (b[0] - a[0]) * KXl, vy = (b[1] - a[1]) * KZl, L = vx * vx + vy * vy;
        const t = L ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / L)) : 0, d = Math.hypot(ax + vx * t, ay + vy * t);
        if (d < best.d) best = { d, q: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
      }
      return best;
    }
    const closed = it => km(it.pts[0], it.pts[it.pts.length - 1]) < .05;
    const roadKind = it => it.kind !== 'rail';
    // 0. roads drawn on top of each other: where two roads share an alignment for a long
    // stretch (the Biju Expressway runs with NH 53 between Sohela and Sambalpur), keep one
    // carriageway and let the other road join it at both ends of the shared stretch.
    const rank = it => ({ nh: 5, sx: 4, xway: 4, corr: 3, ring: 2, rural: 1 }[it.kind] || 2);
    const dense = pts => { const o = []; for (let i = 0; i < pts.length - 1; i++) { const n = Math.max(1, Math.ceil(km(pts[i], pts[i + 1]) / .5)); for (let k = 0; k < n; k++) o.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / n, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / n]); } o.push(pts[pts.length - 1]); return o; };
    let twinN = 1;
    for (let pass = 0; pass < 2; pass++) {
      const roads = list.filter(it => it.pts && it.pts.length > 1 && !it.grid && roadKind(it) && !closed(it) && !it.ring);
      for (const A of roads) for (const B of roads) {
        if (A === B || rank(A) > rank(B) || (rank(A) === rank(B) && A.id < B.id) || !A.pts || A.pts.length < 2) continue;
        const d = dense(A.pts), inside = d.map(p => nearestOn(p, B.pts).d < .9);
        let i = 0, cutRun = null;
        while (i < d.length) { if (!inside[i]) { i++; continue; } let j = i; while (j < d.length && inside[j]) j++; let L = 0; for (let k = i + 1; k < j; k++) L += km(d[k - 1], d[k]); if (L > 6 && (!cutRun || L > cutRun.L)) cutRun = { i, j, L }; i = j; }
        if (!cutRun) continue;
        const before = d.slice(0, cutRun.i + 1), after = d.slice(cutRun.j - 1);
        const keepB = before.length > 1 && (before.length > 3 || km(before[0], before[before.length - 1]) > 1.5);
        const keepA = after.length > 1 && (after.length > 3 || km(after[0], after[after.length - 1]) > 1.5);
        const path0 = A.path || [];
        if (keepB && keepA) {
          A.pts = before; A.path = [path0[0], 'shared'];
          const twin = { ...A, id: A.id.split('~')[0] + '~' + (++twinN), pts: after, path: ['shared', path0[path0.length - 1]], shares: B.id };
          list.push(twin);
        } else if (keepB) { A.pts = before; A.path = [path0[0], 'shared']; }
        else if (keepA) { A.pts = after; A.path = ['shared', path0[path0.length - 1]]; }
        A.shares = B.id;
      }
    }
    const lines = list.filter(it => it.pts && it.pts.length > 1 && !it.grid);
    // 1. exits run on to the edge of the relief
    for (const it of lines) {
      it.ends = [{ type: 'free' }, { type: 'free' }];
      if (closed(it) || it.ring) continue;
      for (const k of [0, 1]) if (isExit(it, k)) {
        const pts = it.pts, p = k ? pts[pts.length - 1] : pts[0], q = k ? pts[pts.length - 2] : pts[1];
        const e = toEdge(p, q);
        if (km(e, p) > 70) { // a long run through the next state: meet the line that already goes there
          let best = null;
          for (const o of lines) if (o !== it && roadKind(o) === roadKind(it) && !o.ring) { const n = nearestOn(p, o.pts); if (n.q && n.d < 25 && (!best || n.d < best.d)) best = { ...n, o }; }
          if (best) { if (k) pts.push(best.q); else pts.unshift(best.q); it.ends[k] = { type: 'junction', to: best.o.id, added: true }; continue; }
        }
        if (km(e, p) > .3) { if (k) pts.push(e); else pts.unshift(e); }
        it.ends[k] = { type: 'exit' };
      }
    }
    // 2. everything else joins the network or ends at a sight
    const grid = EXP.map(([name, stops]) => ({ id: 'grid-' + name, kind: 'xway', pts: stops.map(nodeLL).filter(Boolean) })).filter(g => g.pts.length > 1);
    for (const it of lines) {
      if (closed(it)) { it.ends = null; continue; }
      for (const k of [0, 1]) {
        if (it.ends[k].type === 'exit') continue;
        const pts = it.pts, p = k ? pts[pts.length - 1] : pts[0];
        const pool = (roadKind(it) ? [...lines.filter(o => roadKind(o)), ...grid] : lines.filter(o => !roadKind(o))).filter(o => o !== it);
        let best = null;
        for (const o of pool) {
          const n = nearestOn(p, o.pts); if (!n.q) continue;
          const w = n.d * (o.kind === 'rural' ? 1.5 : 1);
          if (!best || w < best.w) best = { w, d: n.d, q: n.q, o };
        }
        const name = endName(it, k);
        if (best && best.d < 1.2) { it.ends[k] = { type: 'junction', to: best.o.id }; continue; }
        if (NET_DEST.has(name) && roadKind(it)) { it.ends[k] = { type: 'dest', name }; continue; }
        if (best && best.d < 40) {
          if (k) pts.push(best.q); else pts.unshift(best.q);
          it.ends[k] = { type: 'junction', to: best.o.id, added: true };
          continue;
        }
        it.ends[k] = { type: roadKind(it) ? 'dest' : 'free', name };
      }
    }
  }
  const pickables = [];
  const NET_ITEMS = (() => {
    if (!window.KoshalNetResolve) return [];
    const list = window.KoshalNetResolve(NODES);
    EXP.forEach(([name, stops, note]) => list.push({ id: 'grid-' + name, kind: 'xway', status: 'plan', lanes: 6, name: name + ' expressway', note, grid: true, phase: (window.KoshalNet.gridPhase || {})[name] }));
    if (BULLET.length) list.push({ id: 'bullet', kind: 'bullet', status: 'plan', name: 'Koshal bullet train', grid: true, phase: window.KoshalNet.bulletPhase, note: 'High-speed line from Bhawanipatna to Sundargarh through Hirakhand City, on a viaduct.' });
    list.push({id:'western',kind:'bullet',status:'plan',name:'Nuapada–Rourkela bullet train',grid:true,note:'Proposed corridor via Padampur, Hirakhand Central, Sonepur, Boudh, Athmallik and Deogarh.'});
    tidyNet(list);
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
      g.fillStyle = '#5f7f45'; g.fillRect(w / 2 - 5, 0, 10, hh); g.fillStyle = '#e8c547'; g.fillRect(w / 2 - 7, 0, 2, hh); g.fillRect(w / 2 + 5, 0, 2, hh);
    }),
    nh4: () => canvasTex('nh4', 96, 256, (g, w, hh) => { // four-lane divided highway
      grain(g, w, hh, '#4d4f52'); g.fillStyle = '#9a917f'; g.fillRect(0, 0, 6, hh); g.fillRect(w - 6, 0, 6, hh);
      g.fillStyle = '#5f7f45'; g.fillRect(w / 2 - 6, 0, 12, hh); g.fillStyle = '#c9c6bd'; g.fillRect(w / 2 - 1, 0, 2, hh);
      g.fillStyle = '#efeee6'; g.fillRect(7, 0, 2, hh); g.fillRect(w - 9, 0, 2, hh);
      g.fillStyle = '#e8c547'; g.fillRect(w / 2 - 8, 0, 2, hh); g.fillRect(w / 2 + 6, 0, 2, hh);
      g.fillStyle = '#efeee6'; for (const x of [w / 4 - 1, w * 3 / 4 - 1]) for (let y = 0; y < hh; y += 80) g.fillRect(x, y, 2, 40);
    }),
    corr6: () => canvasTex('corr6', 128, 256, (g, w, hh) => { // six-lane divided road: 3 + 3 lanes, planted median
      grain(g, w, hh, '#2f3134', 1800, 26); g.fillStyle = '#8b877d'; g.fillRect(0, 0, 6, hh); g.fillRect(w - 6, 0, 6, hh);
      g.fillStyle = '#4f7a3a'; g.fillRect(w / 2 - 8, 0, 16, hh);
      g.fillStyle = '#f7f5ec'; g.fillRect(7, 0, 2, hh); g.fillRect(w - 9, 0, 2, hh);
      g.fillStyle = '#e8c547'; g.fillRect(w / 2 - 10, 0, 2, hh); g.fillRect(w / 2 + 8, 0, 2, hh);
      g.fillStyle = '#f7f5ec'; for (const x of [25, 42, w - 44, w - 27]) for (let y = 0; y < hh; y += 64) g.fillRect(x, y, 2, 24);
    }),
    corr: () => canvasTex('corr', 96, 256, (g, w, hh) => { // new four-lane road: fresh black asphalt, crisp markings, red-white kerb at median
      grain(g, w, hh, '#2f3134', 1400, 26); g.fillStyle = '#8b877d'; g.fillRect(0, 0, 6, hh); g.fillRect(w - 6, 0, 6, hh);
      g.fillStyle = '#4f7a3a'; g.fillRect(w / 2 - 6, 0, 12, hh); for (let y = 0; y < hh; y += 32) { g.fillStyle = y % 64 ? '#f4f1e6' : '#c8402f'; g.fillRect(w / 2 - 7, y, 2, 16); g.fillRect(w / 2 + 5, y, 2, 16); }
      g.fillStyle = '#f7f5ec'; g.fillRect(7, 0, 2, hh); g.fillRect(w - 9, 0, 2, hh);
      for (const x of [w / 4 - 1, w * 3 / 4 - 1]) for (let y = 0; y < hh; y += 64) g.fillRect(x, y, 2, 32);
    }),
    rural: () => canvasTex('rural', 32, 128, (g, w, hh) => { grain(g, w, hh, '#6a6a66', 400); g.fillStyle = '#a89a7c'; g.fillRect(0, 0, 3, hh); g.fillRect(w - 3, 0, 3, hh); g.fillStyle = '#5f7f45'; g.fillRect(w / 2 - 2, 0, 4, hh); g.fillStyle = '#e9e7dc'; g.fillRect(w / 2 - 3, 0, 1, hh); g.fillRect(w / 2 + 2, 0, 1, hh); }),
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
    if (k === 'sx') return { w: 2.5, tex: TEX.corr6(), tile: 6, lift: 0.14, bank: 0x7c7a52, group: 'hwy', lanes: 6 };
    if (k === 'rural') return { w: 0.72, tex: TEX.rural(), tile: 3, lift: 0.08, bank: 0x86805f, group: 'plan', thin: true };
    return { w: 2.5, tex: TEX.corr6(), tile: 6, lift: 0.22, bank: 0x7c7a52, group: 'plan', lanes: 6 }; // corr, ring, xway (non-grid): six lanes
  };
  function tagPick(mesh, it) { if (it) { mesh.userData.item = it; pickables.push(mesh); } return mesh; }
  let netLabelsDone = false;
  // Deck level of a road or line, so an ending road can ramp to meet it.
  function levelOf(id){
    if(!id)return null;
    if(id.startsWith('grid-'))return 2.46;
    const o=NET_ITEMS.find(x=>x.id===id);if(!o)return null;
    return deckLevel(o);
  }
  // Today's highways, rural roads and the proposed state roads run on the ground on low
  // embankments, as real roads do; only railways and the expressway grid ride on viaducts.
  function deckLevel(it){
    if(it.kind==='rail')return 3.42;
    if(it.kind==='rural')return .44;
    const g=STYLE(it).group;
    return g==='hwy'?.34:.52;
  }
  // A road that ends at another road ramps to that road's deck; a spur to a sight comes
  // down to the ground. No deck stops in mid-air.
  function easeEnds(it,pts,level){
    if(!it.ends)return;
    const n=pts.length;
    it.ends.forEach((e,k)=>{
      if(!e||(e.type!=='junction'&&e.type!=='dest'))return;
      const to=e.type==='dest'?.14:levelOf(e.to);
      if(to==null||Math.abs(to-level)<.01)return;
      const span=2.4+1.9*Math.abs(to-level);
      let acc=0;
      for(let j=0;j<n;j++){
        const i=k?n-1-j:j,p=pts[i];
        if(j){const q=pts[k?i+1:i-1];acc+=Math.hypot(p.x-q.x,p.z-q.z);}
        if(acc>span)break;
        const w=1-THREE.MathUtils.smoothstep(acc,0,span);
        const ty=to<.3?heightAt(p.x,p.z,grade)+to:deckHeight(p.x,p.z,to);
        p.y=THREE.MathUtils.lerp(p.y,ty,w*w*(3-2*w));
      }
    });
  }
  // End of a spur road at a sight: a turning loop, a car park with a few cars, a bus bay
  // and a small visitor shelter, all on the ground.
  function terminus(it,pts,k,S){
    const g=new THREE.Group(),n=pts.length;
    const end=k?pts[n-1]:pts[0],prev=k?pts[Math.max(0,n-4)]:pts[Math.min(n-1,3)];
    const dir=new THREE.Vector3(end.x-prev.x,0,end.z-prev.z).normalize(),side=new THREE.Vector3(-dir.z,0,dir.x);
    const R=1.05,c=end.clone().addScaledVector(dir,R);
    const ground=(x,z)=>heightAt(x,z,grade)+.14;
    const loop=[];
    for(let i=0;i<=48;i++){
      const a=Math.PI+Math.atan2(dir.z,dir.x)+i*Math.PI/24,x=c.x+Math.cos(a)*R,z=c.z+Math.sin(a)*R;
      loop.push(new THREE.Vector3(x,ground(x,z),z));
    }
    g.add(roadStrip(loop,S.w*.82,S.tex,S.tile),skirts(loop,S.w*.82,.12,S.bank));
    // car park beside the loop
    const lotTex=canvasTex('carpark',128,128,(cx,w,hh)=>{
      grain(cx,w,hh,'#4b4e52',900,26);cx.fillStyle='#e9e6dc';
      for(let x=8;x<w;x+=16){cx.fillRect(x,6,2,44);cx.fillRect(x,78,2,44);}
      cx.fillRect(0,62,w,3);
    },false);
    const lotC=c.clone().addScaledVector(side,R+1.05);
    const lot=new THREE.Mesh(new THREE.BoxGeometry(1.7,.06,1.25),new THREE.MeshStandardMaterial({map:lotTex,roughness:.9}));
    lot.position.set(lotC.x,ground(lotC.x,lotC.z)-.02,lotC.z);lot.rotation.y=Math.atan2(dir.x,dir.z);g.add(lot);
    // eight marked bays; the traffic simulation parks vehicles in them
    const bays=[];
    for(let i=0;i<8;i++){
      const row=i<4?-.34:.34,off=(i%4-1.5)*.36,p=lotC.clone().addScaledVector(side,off).addScaledVector(dir,row);
      p.y=lot.position.y+.035;bays.push({p,yaw:Math.atan2(dir.x,dir.z)+(row<0?0:Math.PI)});
    }
    parkings.push({at:end.clone(),bays,name:it.name});
    // visitor shelter: sandstone base, terracotta roof
    const hut=c.clone().addScaledVector(side,-(R+.75));
    const base=new THREE.Mesh(new THREE.BoxGeometry(.7,.22,.5),new THREE.MeshStandardMaterial({color:0xe8d3a8,roughness:.8}));
    base.position.set(hut.x,ground(hut.x,hut.z)+.09,hut.z);base.rotation.y=Math.atan2(dir.x,dir.z);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(.55,.3,4),new THREE.MeshStandardMaterial({color:0xa7472a,roughness:.7}));
    roof.position.set(hut.x,base.position.y+.26,hut.z);roof.rotation.y=base.rotation.y+Math.PI/4;roof.scale.set(1,1,.75);
    g.add(base,roof);
    occupied.push({points:loop,radius:.8});
    g.traverse(m=>{if(m.isMesh)tagPick(m,it);});
    return g;
  }
  /* ---------- Indian Railways services on today's lines: three Vande Bharat sets and three
   * express trains. Models are built here (no openly licensed Vande Bharat or LHB model could
   * be used): a raked-nose Vande Bharat driving car, a WAP-7 electric locomotive, and
   * Vande Bharat, LHB and ICF coach liveries. Sizes follow the map's exaggerated scale. */
  const IR_SERVICES=[ // [line id, livery, track side, cars]
    ['rl-tr','vb',1,8],   // Durg–Visakhapatnam Vande Bharat through Kantabanji and Titlagarh
    ['rl-hm','vbs',1,8],  // Rourkela Vande Bharat, saffron livery
    ['rl-jv','vb',-1,8],  // Rourkela–Puri Vande Bharat through Jharsuguda and Sambalpur
    ['rl-st','lhb',1,12], // express on the Sambalpur–Talcher line
    ['rl-tm','lhb',1,12], // express south towards Rayagada
    ['rl-lj','icf',1,10]  // Junagarh–Bhubaneswar style express on the Lanjigarh Road–Junagarh line (rl-kb is single track and already has a train)
  ];
  const IR_W=.2,IR_H=.22,IR_L=.46;
  const irParts={};
  function irCoach(livery,count){
    const key='irCoach-'+livery;
    const map=canvasTex(key,512,160,g=>{
      const L={vb:['#f3f5f7','#1b2a3a','#1f4fa0','#d7dce0'],vbs:['#ef7d22','#252b31','#60676e','#4d5359'],
        lhb:['#b3302a','#d6dadd','#7a1f1b','#3d4247'],icf:['#2b4f9e','#f0e3c2','#1f3b78','#4a5058']}[livery];
      g.fillStyle=L[0];g.fillRect(0,0,512,160);
      g.fillStyle=L[3];g.fillRect(0,0,512,20);
      g.fillStyle=L[1];g.fillRect(0,livery==='vbs'?40:36,512,livery==='vbs'?46:livery==='vb'?56:52);
      const glassy=livery==='vb'||livery==='vbs';
      for(let x=58;x<456;x+=(glassy?66:36)){
        const gr=g.createLinearGradient(0,42,0,84);gr.addColorStop(0,'#8fb3c9');gr.addColorStop(1,'#152331');
        g.fillStyle=gr;g.beginPath();g.roundRect(x,glassy?44:44,glassy?58:24,glassy?40:32,4);g.fill();
      }
      g.fillStyle=L[2];g.fillRect(0,livery==='vbs'?112:100,512,livery==='vbs'?20:12);
      if(livery==='vb')g.fillRect(0,118,512,4);
      for(const x of [10,466]){g.fillStyle=livery==='vbs'?'#5c636a':livery==='vb'?'#e1e6ea':L[0];g.fillRect(x,26,36,104);g.fillStyle='#142230';g.fillRect(x+6,40,24,40);}
      g.fillStyle='#1b2026';g.fillRect(0,136,512,24);
    },false);
    const body=new THREE.BoxGeometry(.96,.93,.97,1,10,1),{position,uv}=body.attributes;
    for(let i=0;i<position.count;i++){
      const y=position.getY(i);
      position.setX(i,position.getX(i)*(1-Math.max(0,Math.abs(y)-.31)**2*7));
      if(i>=44)uv.setXY(i,.5,y>0?.99:.03);
    }
    body.translate(0,.5,0);body.computeVertexNormals();
    const m=new THREE.InstancedMesh(body,new THREE.MeshStandardMaterial({map,roughness:.45,metalness:.2}),count);
    m.castShadow=m.receiveShadow=true;m.frustumCulled=false;return m;
  }
  function irCab(livery){
    if(irParts[livery])return irParts[livery];
    const W=IR_W,H=IR_H,L=IR_L;
    let mesh;
    if(livery==='lhb'||livery==='icf'){ // WAP-7 electric locomotive
      mesh=model((part,box)=>{
        box(W,H*.5,L*.96,0xb3261e,0,H*.34,0);
        box(W*1.01,H*.2,L*.94,0xf1ead8,0,H*.69,0);
        box(W*.94,H*.1,L*.92,0x484d53,0,H*.84,0);
        box(W*1.02,H*.04,L*.9,0x1f4fa0,0,H*.57,0);
        for(const s of [-1,1]){
          box(W*.78,H*.14,.006,0x17212b,0,H*.69,s*L*.48);
          box(W*.92,H*.06,.01,0xf2c94c,0,H*.12,s*L*.485);
          box(W*.3,.006,L*.24,0x2b2f33,0,H*.93,s*L*.22);
          box(.006,H*.09,.006,0x2b2f33,0,H*.96,s*L*.22);
        }
        box(W*1.02,H*.14,L*.82,0x24282c,0,H*.04,0);
      });
    }else{ // Vande Bharat driving car, nose towards +z
      const base=livery==='vbs'?0xef7d22:0xf3f5f7,band=livery==='vbs'?0x60676e:0x1f4fa0;
      const sh=new THREE.Shape();
      sh.moveTo(-L/2,.012);sh.lineTo(L/2-.03,.012);sh.lineTo(L/2,H*.2);
      sh.quadraticCurveTo(L/2-.02,H*.52,L/2-.12,H*.86);sh.quadraticCurveTo(L/2-.17,H,L/2-.22,H);sh.lineTo(-L/2,H);sh.closePath();
      const ex=new THREE.ExtrudeGeometry(sh,{depth:W*.9,bevelEnabled:true,bevelSize:W*.05,bevelThickness:W*.05,bevelSegments:2,curveSegments:10});
      ex.rotateY(-Math.PI/2);ex.translate(W*.45,0,0);
      const P=ex.attributes.position;
      for(let i=0;i<P.count;i++){const z=P.getZ(i),t=Math.max(0,(z-(L/2-.2))/.2);P.setX(i,P.getX(i)*(1-.28*t*t));}
      ex.computeVertexNormals();
      mesh=model((part,box)=>{
        part(ex,base,0,0,0);
        const zEnd=L/2-.2,bl=zEnd+L/2,bc=(zEnd-L/2)/2;
        box(W*1.02,H*.15,bl,livery==='vbs'?0x2a3440:0x22384a,0,H*.66,bc);
        box(W*1.02,H*(livery==='vbs'?.12:.06),bl,band,0,H*(livery==='vbs'?.3:.35),bc);
        const ang=Math.atan2(H*.34,.1);
        part(new THREE.BoxGeometry(W*.78,.014,.13),0x101820,0,H*.72,L/2-.085,ang,0,0); // wraparound windscreen
        box(W*.2,H*.05,.012,0xfff6d8,-W*.26,H*.3,L/2-.012);box(W*.2,H*.05,.012,0xfff6d8,W*.26,H*.3,L/2-.012); // headlamps
        if(livery==='vb')box(W*.92,H*.05,.03,band,0,H*.44,L/2-.04);
        box(W*1.02,H*.12,L*.8,0x24282c,0,H*.02,-.02);
        box(W*.35,.006,L*.2,0x2b2f33,0,H*1.01,-L*.25);
      });
    }
    mesh.userData.shared=true;mesh.castShadow=true;
    return (irParts[livery]=mesh);
  }
  function addIndianTrain(group,pts,livery,lane,cars){
    const curve=new THREE.CatmullRomCurve3(pts),len=curve.getLength();
    const dummy=()=>{const m=new THREE.InstancedMesh(new THREE.BoxGeometry(.01,.01,.01),new THREE.MeshBasicMaterial(),cars);m.visible=false;return m;};
    const m=dummy(),stripe=dummy();group.add(m,stripe);
    const body=irCoach(livery,cars-2);group.add(body);
    const cab=irCab(livery),models=[0,1].map(()=>{const c=cab.clone();group.add(c);return c;});
    const fast=livery==='vb'||livery==='vbs';
    trains.push({curve,m,stripe,carsN:cars,gap:(IR_L+.03)/len,v:(fast?82:60)/len,off:(trains.length*.291+.13)%2,lane,
      models,body,scale:new THREE.Vector3(IR_W/.96,IR_H/.93,IR_L/.97),view:'ir',kind:fast?'Vande Bharat':'Express'});
  }
  // Rail operations on today's lines. Every train on a running line gets its own state:
  // position, speed and direction. Trains run on the left-hand track in the direction
  // of travel, speed up and brake smoothly, stop at the stations named on the line,
  // dwell, and reverse at the ends of the line. Each line is cut into block sections
  // by three-aspect colour-light signals; a train may only enter a block that no other
  // train on the same track occupies, and the signal before an occupied block shows red,
  // the one before that yellow.
  const railLines=[],bulletPaths=[],builtStations=[];let sharedKm=0;
  // Platform counts from public station records (Wikipedia infoboxes and RailYatri station pages,
  // read 2 January 2027). Yards mark the big junctions with freight sidings beside the station.
  const STATION_REF={Sambalpur:{pf:6,yard:1},Jharsuguda:{pf:5,yard:1},Rourkela:{pf:7,yard:1},Titlagarh:{pf:3,yard:1},Balangir:{pf:3},'Bargarh Road':{pf:3},Bhawanipatna:{pf:1}};
  const MAJOR_STATIONS=new Set(['Sambalpur','Jharsuguda','Rourkela','Balangir','Titlagarh','Bargarh Road','Kesinga','Sambalpur City','Bhawanipatna','Kantabanji']),carParkAt=new Set();
  const SIG_SPACING=7;
  const placeLL=name=>{const P=window.KoshalNet&&window.KoshalNet.P;return P&&P[name]?P[name]:nodeLL(name);};
  const stationMats={concrete:new THREE.MeshStandardMaterial({color:0xb9b6ad,roughness:.85}),ballast:new THREE.MeshStandardMaterial({color:0x5a4f45,roughness:1}),
    rail:new THREE.MeshStandardMaterial({color:0xcfd3d6,metalness:.6,roughness:.35}),platform:new THREE.MeshStandardMaterial({color:0xcfc6b4,roughness:.9}),
    roof:new THREE.MeshStandardMaterial({color:0x9c3b2a,roughness:.6}),post:new THREE.MeshStandardMaterial({color:0x44505a}),fob:new THREE.MeshStandardMaterial({color:0x5f7f96,roughness:.6}),
    wagon:new THREE.MeshStandardMaterial({color:0x7a3b24,roughness:.8})};
  const stationYards=[],yardSkip=[],integratedAt=[],interchangeStats={roundabouts:0,diamonds:0,trumpets:0,parclos:0,cloverleafs:0,throughs:0};
  function setupRailLine(grp,it,pts,S,trainList){
    const curve=new THREE.CatmullRomCurve3(pts),len=curve.getLength();
    const N=Math.max(80,Math.ceil(len*4)),samples=curve.getSpacedPoints(N);
    const sAt=(x,z)=>{let best=0,bd=1e9;for(let i=0;i<=N;i++){const d=(samples[i].x-x)**2+(samples[i].z-z)**2;if(d<bd){bd=d;best=i;}}return {s:best/N*len,d:Math.sqrt(bd)};};
    const stops=[];
    for(const p of it.path||[]){
      if(typeof p!=='string')continue;
      const ll=placeLL(p);if(!ll)continue;
      const r=sAt(lonToX(ll[0]),latToZ(ll[1]));
      if(r.d>3||stops.some(o=>Math.abs(o.s-r.s)<2))continue;
      stops.push({s:Math.min(len-.6,Math.max(.6,r.s)),name:p});
    }
    stops.sort((a,b)=>a.s-b.s);
    const double=it.tracks>=2;
    // Block signals: one at each station throat and evenly spaced between them.
    const sig=new Set([0,len]);
    const marks=[0,...stops.map(o=>o.s),len];
    for(let i=1;i<marks.length;i++){const a=marks[i-1],b=marks[i],n=Math.max(1,Math.round((b-a)/SIG_SPACING));for(let k=1;k<n;k++)sig.add(a+(b-a)*k/n);}
    for(const o of stops){sig.add(Math.max(0,o.s-1.3));sig.add(Math.min(len,o.s+1.3));}
    const signals=[...sig].sort((a,b)=>a-b);
    const line={id:it.id,name:it.name,curve,len,stops,signals,double,w:S.w,trains:[],masts:[],lampMesh:null};
    railLines.push(line);
    // Signal masts: on the left of each running track, facing its trains.
    const tracks=double?[1,-1]:[1,-1]; // single track: signals for both directions on one track
    const mastGeo=new THREE.CylinderGeometry(.012,.016,.42,5),headGeo=new THREE.BoxGeometry(.06,.14,.05),lampGeo=new THREE.SphereGeometry(.026,8,6);
    const masts=[];
    for(const dir of tracks)for(const s of signals){
      if((dir>0&&s>=len-.01)||(dir<0&&s<=.01))continue;
      const u=clamp(s/len,0,1),p=curve.getPointAt(u),tg=curve.getTangentAt(u).multiplyScalar(dir);
      const left=new THREE.Vector3(tg.z,0,-tg.x).normalize();
      const off=S.w/2-.05; // on the deck, outside the track, so the mast never overhangs a viaduct
      masts.push({s,dir,pos:p.clone().addScaledVector(left,off),tg});
    }
    const mastM=new THREE.InstancedMesh(mastGeo,new THREE.MeshStandardMaterial({color:0x2e3236,roughness:.7}),masts.length);
    const headM=new THREE.InstancedMesh(headGeo,new THREE.MeshStandardMaterial({color:0x111214,roughness:.6}),masts.length);
    const lampM=new THREE.InstancedMesh(lampGeo,new THREE.MeshBasicMaterial({color:0xffffff}),masts.length);
    const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1),tmp=new THREE.Vector3();
    masts.forEach((m,i)=>{
      q.setFromAxisAngle(new THREE.Vector3(0,1,0),Math.atan2(m.tg.x,m.tg.z));
      m4.compose(tmp.copy(m.pos).setY(m.pos.y+.21),q,one);mastM.setMatrixAt(i,m4);
      m4.compose(tmp.copy(m.pos).setY(m.pos.y+.42),q,one);headM.setMatrixAt(i,m4);
      m4.compose(tmp.copy(m.pos).setY(m.pos.y+.45).addScaledVector(m.tg,-.028),q,one);lampM.setMatrixAt(i,m4);
      lampM.setColorAt(i,new THREE.Color(0x3ddc63));m.aspect=2;
    });
    lampM.instanceColor.needsUpdate=true;
    grp.add(mastM,headM,lampM);line.masts=masts;line.lampMesh=lampM;
    // Stations: a platform on each side (one on single track), a station building
    // and the yellow name board seen at Indian stations.
    for(const o of stops){
      const u=o.s/len,p=curve.getPointAt(u),tg=curve.getTangentAt(u);
      let side=new THREE.Vector3(-tg.z,0,tg.x).normalize(),rot=Math.atan2(tg.x,tg.z);
      // a station that another line already built (a junction) is shared, not built twice;
      // and no platform may reach across another line's tracks
      const dup=builtStations.some(b=>b.name===o.name||Math.hypot(b.p.x-p.x,b.p.z-p.z)<2.2);
      const clash=railLines.some(l=>l!==line&&[-1.1,0,1.1].some(k=>{const q=p.clone().addScaledVector(tg,k);let md=1e9;const pts=l.samples||(l.samples=l.curve.getSpacedPoints(Math.ceil(l.len/.4)));for(const c of pts){const d=Math.hypot(c.x-q.x,c.z-q.z);if(d<md)md=d;}return md<l.w/2+.5;}));
      if(dup||clash)continue;
      builtStations.push({name:o.name,p:p.clone()});
      // Where today's line runs beside the bullet deck, the two form one integrated station: the
      // platforms, loops and footbridge for today's trains go on the outer side, away from the bullet deck.
      let near=null;for(const bp of bulletPaths)for(const c of bp.pts){const d=Math.hypot(c.x-p.x,c.z-p.z);if(d<bp.w/2+S.w/2+.35&&(!near||d<near.d))near={c,d};}
      const integrated=!!near;if(integrated&&side.x*(near.c.x-p.x)+side.z*(near.c.z-p.z)>0)side.negate();
      const twoSided=double&&!integrated;
      const ref=STATION_REF[o.name]||{},pfTotal=Math.max(ref.pf||0,twoSided?2:1),extra=pfTotal-(twoSided?2:1);
      const o1=S.w/2+.11,loopAt=k=>o1+.2+k*.42,outer=extra?loopAt(extra-1)+.31:o1+.11,inner=twoSided?o1+.11:S.w/2+.02;
      const concrete=stationMats.concrete,ballast=stationMats.ballast,railM=stationMats.rail;
      // one station slab under every track and platform, on piers down to the ground
      {const w=outer+inner,mid=(outer-inner)/2,c=p.clone().addScaledVector(side,mid);
        const slab=new THREE.Mesh(new THREE.BoxGeometry(w,.1,2.5),concrete);slab.position.set(c.x,p.y-.055,c.z);slab.rotation.y=rot;slab.castShadow=slab.receiveShadow=true;grp.add(slab);
        for(const k of [-1,0,1])for(const e of [outer-.08,-inner+.08]){const q=p.clone().addScaledVector(side,e).addScaledVector(tg,k*1.05),g0=heightAt(q.x,q.z),hh=p.y-.1-g0;if(hh<.15)continue;
          const pier=new THREE.Mesh(new THREE.BoxGeometry(.1,hh,.1),concrete);pier.position.set(q.x,g0+hh/2,q.z);pier.rotation.y=rot;pier.castShadow=true;grp.add(pier);}}
      // loop lines and island platforms for the extra platforms, on the station-building side
      for(let k=0;k<extra;k++){
        const tc=p.clone().addScaledVector(side,loopAt(k)),pc=p.clone().addScaledVector(side,loopAt(k)+.21);
        const bal=new THREE.Mesh(new THREE.BoxGeometry(.17,.03,2.5),ballast);bal.position.set(tc.x,p.y+.015,tc.z);bal.rotation.y=rot;grp.add(bal);
        for(const r of [-.045,.045]){const rc=tc.clone().addScaledVector(side,r),rl=new THREE.Mesh(new THREE.BoxGeometry(.012,.012,2.5),railM);rl.position.set(rc.x,p.y+.036,rc.z);rl.rotation.y=rot;grp.add(rl);}
        const plat=new THREE.Mesh(new THREE.BoxGeometry(.22,.06,2.2),stationMats.platform);plat.position.set(pc.x,p.y+.03,pc.z);plat.rotation.y=rot;grp.add(plat);
        const roof=new THREE.Mesh(new THREE.BoxGeometry(.24,.02,1.2),stationMats.roof);roof.position.set(pc.x,p.y+.22,pc.z);roof.rotation.y=rot;grp.add(roof);
        for(const j of [-.5,0,.5]){const post=new THREE.Mesh(new THREE.BoxGeometry(.015,.16,.015),stationMats.post);post.position.set(pc.x+tg.x*j,p.y+.14,pc.z+tg.z*j);grp.add(post);}
      }
      // foot overbridge across every platform, with a stair at each one and a tower down to the street
      if(pfTotal>1){
        const fa=p.clone().addScaledVector(tg,.62),w=outer+inner,mid=(outer-inner)/2,fc=fa.clone().addScaledVector(side,mid);
        const deck=new THREE.Mesh(new THREE.BoxGeometry(w,.05,.09),stationMats.fob);deck.position.set(fc.x,p.y+.36,fc.z);deck.rotation.y=rot;deck.castShadow=true;grp.add(deck);
        const pfOffs=[twoSided?-o1:null,o1,...Array.from({length:extra},(_,k)=>loopAt(k)+.21)].filter(x=>x!=null);
        for(const off of pfOffs){const sc=fa.clone().addScaledVector(side,off).addScaledVector(tg,-.08),st=new THREE.Mesh(new THREE.BoxGeometry(.06,.3,.16),stationMats.fob);st.position.set(sc.x,p.y+.2,sc.z);st.rotation.y=rot;grp.add(st);}
      }
      // freight sidings beside the big junctions, with stabled wagons
      if(ref.yard){
        const s0=o.s+1.7,s1=Math.min(len-.4,o.s+5.2);
        if(s1-s0>1.5){
          const pts=[];for(let sv=s0;sv<=s1;sv+=.25)pts.push(curve.getPointAt(sv/len));
          const yw=.86,sgn=(side.x*-tg.z+side.z*tg.x)>0?1:-1,yardOff=integrated?sgn*(outer+.2+yw/2):-sgn*(inner+.5);
          const shift=(arr,d)=>arr.map((q,i)=>{const a=arr[Math.max(0,i-1)],b=arr[Math.min(arr.length-1,i+1)],tx=b.x-a.x,tz=b.z-a.z,l=Math.hypot(tx,tz)||1;return new THREE.Vector3(q.x-tz/l*d,q.y,q.z+tx/l*d);});
          const slabPts=shift(pts,yardOff).map(q=>q.clone().setY(q.y-.01));
          // only on a straight run, and never over or beside another railway deck
          const t0=curve.getTangentAt(s0/len),t1=curve.getTangentAt(s1/len);
          const clearOf=arr=>slabPts.every(q=>arr.every(c=>Math.hypot(c.x-q.x,c.z-q.z)>yw/2+.75));
          const others=[...railLines.filter(l=>l!==line).map(l=>l.samples||(l.samples=l.curve.getSpacedPoints(Math.ceil(l.len/.4)))),...bulletPaths.map(bp=>bp.pts)];
          if(t0.dot(t1)<.96||!others.every(clearOf))yardSkip.push(o.name);else{
          grp.add(ribbon(slabPts,yw,0x8b8d88));
          grp.add(wallStrip(slabPts,-yw/2,slabPts.map(()=>-.02),concrete),wallStrip(slabPts,yw/2,slabPts.map(()=>-.02),concrete));
          for(let k=0;k<4;k++){const sp=shift(pts,yardOff-yw/2+.12+k*.2).map(q=>q.clone().setY(q.y+.012));grp.add(ribbon(sp,.15,0x4a4038));}
          const wag=new THREE.InstancedMesh(new THREE.BoxGeometry(.13,.12,.34),stationMats.wagon,40);let n=0;
          for(const k of [0,2])for(let i=2;i<pts.length-2&&n<40;i+=1){if(((i*7+k)%9)<3)continue;const q=shift([pts[i-1],pts[i],pts[i+1]],yardOff-yw/2+.12+k*.2)[1],nx=pts[i+1];
            const m=new THREE.Matrix4().makeRotationY(Math.atan2(nx.x-pts[i-1].x,nx.z-pts[i-1].z));m.setPosition(q.x,q.y+.08,q.z);wag.setMatrixAt(n++,m);}
          wag.count=n;wag.castShadow=true;grp.add(wag);
          for(let i=0;i<slabPts.length;i+=4){const q=slabPts[i],g0=heightAt(q.x,q.z),hh=q.y-g0;if(hh<.15)continue;const pier=new THREE.Mesh(new THREE.BoxGeometry(.12,hh,.12),concrete);pier.position.set(q.x,g0+hh/2,q.z);grp.add(pier);}
          stationYards.push({name:o.name,sidings:4,wagons:n,p:p.clone(),pf:pfTotal});
        }}
      }
      if(integrated)integratedAt.push(o.name);
      const sides=twoSided?[1,-1]:[1];
      for(const sd of sides){
        const c=p.clone().addScaledVector(side,sd*(S.w/2+.11));
        const plat=new THREE.Mesh(new THREE.BoxGeometry(.2,.06,2.2),new THREE.MeshStandardMaterial({color:0xcfc6b4,roughness:.9}));
        plat.position.set(c.x,p.y+.03,c.z);plat.rotation.y=rot;grp.add(plat);
        const roof=new THREE.Mesh(new THREE.BoxGeometry(.24,.02,1.2),new THREE.MeshStandardMaterial({color:0x9c3b2a,roughness:.6}));
        roof.position.set(c.x,p.y+.22,c.z);roof.rotation.y=rot;grp.add(roof);
        for(const k of [-.5,0,.5]){const post=new THREE.Mesh(new THREE.BoxGeometry(.015,.16,.015),new THREE.MeshStandardMaterial({color:0x44505a}));
          post.position.set(c.x+tg.x*k,p.y+.14,c.z+tg.z*k);grp.add(post);}
      }
      if(MAJOR_STATIONS.has(o.name)&&!carParkAt.has(o.name)){carParkAt.add(o.name);stationCarPark(grp,p,side.clone().negate(),tg,o.name);}
      const b=p.clone().addScaledVector(side,Math.max(S.w/2+.42,outer+.3));
      {const tw=p.clone().addScaledVector(side,outer-.05).addScaledVector(tg,.62),g0=heightAt(tw.x,tw.z),hh=p.y+.36-g0;
        if(hh>.2){const tower=new THREE.Mesh(new THREE.BoxGeometry(.14,hh,.14),stationMats.fob);tower.position.set(tw.x,g0+hh/2,tw.z);tower.rotation.y=rot;tower.castShadow=true;grp.add(tower);}}
      const bld=new THREE.Mesh(new THREE.BoxGeometry(.34,.18,.7),new THREE.MeshStandardMaterial({color:0xe9d8b4,roughness:.85}));
      bld.position.set(b.x,heightAt(b.x,b.z)+.09,b.z);bld.rotation.y=rot;grp.add(bld);
      const br=new THREE.Mesh(new THREE.BoxGeometry(.38,.04,.76),new THREE.MeshStandardMaterial({color:0x8e3b26,roughness:.6}));
      br.position.set(b.x,bld.position.y+.11,b.z);br.rotation.y=rot;grp.add(br);
      const title=String(o.name).toUpperCase();
      const tex=canvasTex('irBoard'+title,256,64,c=>{c.fillStyle='#f4c31b';c.fillRect(0,0,256,64);c.strokeStyle='#111';c.lineWidth=5;c.strokeRect(3,3,250,58);c.fillStyle='#111';c.font='bold 30px sans-serif';c.textAlign='center';c.fillText(title,128,43,236);},false);
      for(const sd of [1,-1]){
        const bp=p.clone().addScaledVector(side,sd*(S.w/2+.2)).addScaledVector(tg,.75);
        // two one-sided faces back to back, so the name reads the right way round from both sides
        const bm=new THREE.MeshBasicMaterial({map:tex});
        for(const flip of [0,Math.PI]){const board=new THREE.Mesh(new THREE.PlaneGeometry(.36,.09),bm);
          board.position.set(bp.x,p.y+.3,bp.z);board.rotation.y=rot+Math.PI/2+flip;grp.add(board);}
        if(!twoSided)break;
      }
    }
    // Hand each train on this line its operating state.
    trainList.forEach((tn,k)=>{
      const tail=(tn.carsN-1)*tn.gap*len;
      const cruise=tn.view==='ir'?(tn.v*len*.05):tn.flat?2.0:2.9;
      const frac=(k+.35)/(trainList.length+.2);
      tn.lane=double?-S.w/4:0;
      tn.label=(tn.kind||(tn.flat?'Freight':'Passenger'))+' · '+(it.name||it.id).replace(/\s*\(.*\)$/,'');
      tn.ops={line,s:tail+frac*(len-2*tail)+tail*.5,v:0,dir:k%2?-1:1,dwell:2+k*1.5,vmax:cruise,acc:cruise/2.6,brk:cruise/2.2,
        tail,stopsAt:!tn.flat,lastStop:null,state:'dwell',station:null};
      line.trains.push(tn);
    });
  }
  function railOpsUpdate(dt){
    if(!(dt>0))return;
    for(const line of railLines){
      const {len,trains:list,stops,signals}=line;
      const track=tn=>line.double?tn.ops.dir:0;
      // rear position (in s) of each train
      for(const tn of list){const o=tn.ops;o.rear=o.s-o.dir*o.tail;}
      for(const tn of list){
        const o=tn.ops;
        if(o.state==='dwell'){
          o.v=0;o.dwell-=dt;
          if(o.dwell>0)continue;
          // At the end of the line: reverse onto the other track, once it is clear.
          if((o.dir>0&&o.s>=len-.35)||(o.dir<0&&o.s<=.35)){
            const nd=-o.dir;
            const blocked=list.some(b=>b!==tn&&(line.double?b.ops.dir===nd:true)&&Math.min(Math.abs(b.ops.s-o.s),Math.abs(b.ops.rear-o.s))<o.tail+SIG_SPACING*.6);
            if(blocked){o.dwell=.5;continue;}
            o.s+=nd*o.tail;o.dir=nd; // the rear cab becomes the front
            o.lastStop=null;
          }
          o.state='run';
        }
        // Next station stop ahead.
        let target=o.dir>0?len-.02:.02,kind='end';
        if(o.stopsAt)for(const st of (o.dir>0?stops:[...stops].reverse())){
          const ahead=(st.s-o.s)*o.dir;
          if(ahead>.05&&st!==o.lastStop){if(ahead<(target-o.s)*o.dir){target=st.s;kind='stop';o.station=st;}break;}
        }
        // Block occupancy: the nearest train ahead on the same track.
        let limit=null;
        for(const b of list){
          if(b===tn)continue;
          if(line.double&&b.ops.dir!==o.dir)continue;
          const r=(b.ops.rear-o.s)*o.dir<(b.ops.s-o.s)*o.dir?b.ops.rear:b.ops.s;
          if((r-o.s)*o.dir<=0)continue;
          // the signal in front of the block that holds the other train's rear
          let sg=null;
          if(o.dir>0){for(let i=signals.length-1;i>=0;i--)if(signals[i]<=r-.01){sg=signals[i];break;}}
          else{for(let i=0;i<signals.length;i++)if(signals[i]>=r+.01){sg=signals[i];break;}}
          if(sg==null)sg=r-o.dir*.3;
          const stopAt=sg-o.dir*.08;
          if(limit==null||(stopAt-o.s)*o.dir<(limit-o.s)*o.dir)limit=stopAt;
        }
        if(limit!=null&&(limit-o.s)*o.dir<(target-o.s)*o.dir){target=limit;kind='signal';}
        const dist=Math.max(0,(target-o.s)*o.dir);
        const vStop=Math.sqrt(2*o.brk*dist);
        const want=Math.min(o.vmax,vStop);
        o.v=o.v<want?Math.min(want,o.v+o.acc*dt):Math.max(want,o.v-o.brk*1.6*dt);
        let step=o.v*dt;if(step>dist)step=dist;
        o.s+=o.dir*step;
        if(dist-step<.01&&o.v<.35){
          o.v=0;
          if(kind==='stop'){o.state='dwell';o.dwell=tn.view==='ir'?3:2.2;o.lastStop=o.station;}
          else if(kind==='end'){o.state='dwell';o.dwell=5;}
        }
      }
      // Signal aspects: red when the block beyond is occupied, yellow when the next
      // block after it is, green otherwise.
      const occ=(dir,a,b)=>list.some(tn=>{const o=tn.ops;if(line.double&&o.dir!==dir)return false;const lo=Math.min(o.s,o.rear),hi=Math.max(o.s,o.rear);return hi>Math.min(a,b)&&lo<Math.max(a,b);});
      let changed=false;
      line.masts.forEach((m,i)=>{
        const k=signals.indexOf(m.s),n1=signals[k+m.dir],n2=signals[k+2*m.dir];
        let asp=2;
        if(n1!=null&&occ(m.dir,m.s,n1))asp=0;else if(n2!=null&&occ(m.dir,n1,n2))asp=1;
        if(asp!==m.aspect){m.aspect=asp;line.lampMesh.setColorAt(i,SIG_COL[asp]);changed=true;}
      });
      if(changed)line.lampMesh.instanceColor.needsUpdate=true;
    }
  }
  const SIG_COL=[new THREE.Color(0xff3b30),new THREE.Color(0xffc21a),new THREE.Color(0x3ddc63)];
  // Highway furniture on the road graph: direction signs and overhead gantries with
  // distances measured along the road to the next towns (English and Odia), toll
  // plazas where vehicles slow down, rest areas with fuel, food and parking, and
  // street lights near towns.
  const ODIA={'Sambalpur':'ସମ୍ବଲପୁର','Bargarh':'ବରଗଡ଼','Balangir':'ବଲାଙ୍ଗିର','Bolangir':'ବଲାଙ୍ଗିର','Jharsuguda':'ଝାରସୁଗୁଡ଼ା','Sundargarh':'ସୁନ୍ଦରଗଡ଼','Rourkela':'ରାଉରକେଲା',
    'Deogarh':'ଦେବଗଡ଼','Sonepur':'ସୋନପୁର','Subarnapur':'ସୁବର୍ଣ୍ଣପୁର','Boudh':'ବୌଦ୍ଧ','Bhawanipatna':'ଭବାନୀପାଟଣା','Titlagarh':'ଟିଟିଲାଗଡ଼','Kantabanji':'କାଣ୍ଟାବାଞ୍ଜି',
    'Nuapada':'ନୂଆପଡ଼ା','Khariar':'ଖଡ଼ିଆଳ','Padampur':'ପଦ୍ମପୁର','Hirakhand City':'ହୀରାଖଣ୍ଡ ନଗର','Burla':'ବୁର୍ଲା','Hirakud':'ହୀରାକୁଦ','Athmallik':'ଆଠମଲ୍ଲିକ',
    'Rairakhol':'ରେଢ଼ାଖୋଲ','Kuchinda':'କୁଚିଣ୍ଡା','Rajgangpur':'ରାଜଗାଙ୍ଗପୁର','Belpahar':'ବେଲପାହାଡ଼','Brajrajnagar':'ବ୍ରଜରାଜନଗର','Kesinga':'କେସିଙ୍ଗା','Junagarh':'ଜୁନାଗଡ଼',
    'Dharamgarh':'ଧରମଗଡ଼','Patnagarh':'ପାଟଣାଗଡ଼','Attabira':'ଅତାବିରା','Barpali':'ବରପାଲି','Birmaharajpur':'ବୀରମହାରାଜପୁର','Sohela':'ସୋହେଲା','Angul':'ଅନୁଗୁଳ',
    'Raipur':'ରାୟପୁର','Cuttack':'କଟକ','Bhubaneswar':'ଭୁବନେଶ୍ୱର','Ranchi':'ରାଞ୍ଚି','Lanjigarh':'ଲାଞ୍ଜିଗଡ଼','Kalahandi':'କଳାହାଣ୍ଡି','Bonai':'ବଣାଇ','Kiriburu':'କିରିବୁରୁ',
    'Gosala':'ଗୋଶାଳା','Maneswar':'ମାନେଶ୍ୱର','Jayantpur':'ଜୟନ୍ତପୁର','Reamal':'ରିଆମାଳ','Talcher':'ତାଳଚେର','Jamshedpur':'ଜାମସେଦପୁର','Raigarh':'ରାୟଗଡ଼'};
  const odiaOf=name=>ODIA[name]||ODIA[String(name).replace(/ (City|Road|Town)$/,'')]||'';
  function buildHighwayFurniture(grp){
    const MAJOR=new Set(['xway','nh','sx','corr']);
    const cum=pts=>{const L=[0];for(let i=1;i<pts.length;i++)L.push(L[i-1]+pts[i].distanceTo(pts[i-1]));return L;};
    const atS=(pts,L,s)=>{let i=1;while(i<L.length-1&&L[i]<s)i++;const f=(s-L[i-1])/((L[i]-L[i-1])||1);return {p:pts[i-1].clone().lerp(pts[i],clamp(f,0,1)),tg:pts[i].clone().sub(pts[i-1]).setY(0).normalize()};};
    const signs=[],tolls=[],rests=[],lamps=[];
    const plan=[];
    for(const r of roadPaths){
      if(!MAJOR.has(r.cls)||!r.towns||r.towns.length<2||r.pts.length<2)continue;
      const L=cum(r.pts),total=L.at(-1);if(total<12)continue;
      const towns=[];
      for(const name of r.towns){
        const ll=placeLL(name);if(!ll)continue;const x=lonToX(ll[0]),z=latToZ(ll[1]);
        let best=-1,bd=1e9;for(let i=0;i<r.pts.length;i++){const d=(r.pts[i].x-x)**2+(r.pts[i].z-z)**2;if(d<bd){bd=d;best=i;}}
        if(bd>9||towns.some(t=>Math.abs(t.s-L[best])<3))continue;towns.push({name,s:L[best]});
      }
      towns.sort((a,b)=>a.s-b.s);if(towns.length<2)continue;
      plan.push({r,L,total,towns});
    }
    // signs: 2.5 km before each town and every ~22 km between, both directions
    for(const {r,L,total,towns} of plan)for(const dir of [1,-1]){
      const seq=dir>0?towns:[...towns].reverse();
      const at=[];
      for(let k=1;k<seq.length;k++){
        const a=seq[k-1].s,b=seq[k].s,span=Math.abs(b-a);
        const n=Math.floor(span/22);for(let j=1;j<=n;j++)at.push(a+(b-a)*j/(n+1));
        at.push(b-dir*2.5);
      }
      at.push(seq[0].s+dir*2);
      for(const s of at){
        if(s<1||s>total-1)continue;
        const ahead=seq.filter(t=>(t.s-s)*dir>.8).slice(0,2);if(!ahead.length)continue;
        signs.push({r,L,s,dir,lines:ahead.map(t=>({name:t.name,km:Math.max(1,Math.round(Math.abs(t.s-s)))}))});
      }
    }
    // keep the busiest set within a texture budget
    signs.sort((a,b)=>(b.r.cls==='xway')-(a.r.cls==='xway'));
    const chosen=signs.slice(0,110);
    const post=new THREE.MeshStandardMaterial({color:0x9aa3a8,metalness:.5,roughness:.45});
    for(const sg of chosen){
      const {p,tg}=atS(sg.r.pts,sg.L,sg.s);tg.multiplyScalar(sg.dir);
      const left=new THREE.Vector3(tg.z,0,-tg.x);
      const key='hs'+sg.lines.map(l=>l.name+l.km).join('|');
      const tex=canvasTex(key,320,160,c=>{
        c.fillStyle='#0d6b3b';c.fillRect(0,0,320,160);c.strokeStyle='#fff';c.lineWidth=5;c.strokeRect(5,5,310,150);
        const fit=(txt,px,bold,maxW)=>{let f=px;do{c.font=(bold?'bold ':'')+f+'px sans-serif';f--;}while(c.measureText(txt).width>maxW&&f>10);};
        sg.lines.forEach((l,i)=>{const y=i*72;c.fillStyle='#fff';
          c.textAlign='right';c.font='bold 28px sans-serif';const kw=c.measureText(l.km+' km').width;c.fillText(l.km+' km',304,y+42);
          c.textAlign='left';fit(l.name,28,true,304-16-kw-14);c.fillText(l.name,16,y+42);
          const o=odiaOf(l.name);if(o){c.textAlign='right';c.font='21px sans-serif';const kw2=c.measureText(l.km+' କି.ମି.').width;c.fillText(l.km+' କି.ମି.',304,y+68);c.textAlign='left';fit(o,21,false,304-16-kw2-14);c.fillText(o,16,y+68);}});
        if(sg.lines.length===1){c.fillStyle='rgba(255,255,255,.85)';c.fillRect(16,98,288,3);c.font='bold 22px sans-serif';c.textAlign='center';c.fillText((sg.r.cls==='xway'?'Expressway':sg.r.name||'').slice(0,28),160,134,288);}
      },false);
      const over=sg.r.cls==='xway'||sg.r.cls==='sx'||(sg.r.lanes||2)>=4;
      const bw=over?Math.min(1.4,sg.r.width*.46):.56,bh=bw*.5;
      const board=new THREE.Mesh(new THREE.PlaneGeometry(bw,bh),new THREE.MeshBasicMaterial({map:tex}));
      const ang=Math.atan2(-tg.x,-tg.z);
      if(over){
        const c=p.clone().addScaledVector(left,sg.r.width/4).addScaledVector(tg,-.04);
        const y=p.y+.5+bh/2,top=p.y+.5+bh;
        board.position.set(c.x,y,c.z);board.rotation.y=ang;grp.add(board);
        const back=new THREE.Mesh(new THREE.PlaneGeometry(bw,bh),new THREE.MeshStandardMaterial({color:0x5f676b}));back.position.copy(board.position).addScaledVector(tg,.008);back.rotation.y=ang+Math.PI;grp.add(back);
        const half=sg.r.width/2+.12;
        for(const sd of [1,-1]){const q=p.clone().addScaledVector(left,sd*half);const m=new THREE.Mesh(new THREE.BoxGeometry(.04,top-p.y+.06,.04),post);m.position.set(q.x,(p.y+top+.06)/2,q.z);grp.add(m);}
        const beam=new THREE.Mesh(new THREE.BoxGeometry(.035,.035,sg.r.width+.28),post);
        beam.position.set(p.x,top+.03,p.z).addScaledVector(tg,.02);beam.rotation.y=Math.atan2(left.x,left.z);grp.add(beam);
        const beam2=beam.clone();beam2.position.y=p.y+.5+bh*.25;grp.add(beam2);
      }else{
        const c=p.clone().addScaledVector(left,sg.r.width/2+.35);
        board.position.set(c.x,p.y+.42,c.z);board.rotation.y=ang;grp.add(board);
        for(const sd of [1,-1]){const q=c.clone().addScaledVector(left,sd*bw*.35);const m=new THREE.Mesh(new THREE.BoxGeometry(.025,.5,.025),post);m.position.set(q.x,p.y+.2,q.z);grp.add(m);}
      }
    }
    // speed limit signs beside each road every ~15 km and near town entries
    const LIMIT={xway:100,sx:80,nh:80,corr:80,ring:60,rural:50,build:60};
    const limMat={};const limTex=v=>limMat[v]||(limMat[v]=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,transparent:true,map:canvasTex('lim'+v,64,64,c=>{c.clearRect(0,0,64,64);c.fillStyle='#fff';c.beginPath();c.arc(32,32,30,0,7);c.fill();c.lineWidth=8;c.strokeStyle='#d62a1e';c.beginPath();c.arc(32,32,26,0,7);c.stroke();c.fillStyle='#111';c.font='bold 24px sans-serif';c.textAlign='center';c.fillText(String(v),32,41);},false)}));
    const limGeo=new THREE.CircleGeometry(.08,20),limPost=new THREE.BoxGeometry(.012,.22,.012);let limN=0;
    for(const r of roadPaths){
      const v=LIMIT[r.cls];if(!v||r.pts.length<2)continue;
      const L=cum(r.pts),total=L.at(-1);
      for(let s=3;s<total-1&&limN<600;s+=15)for(const dir of [1,-1]){
        const a=atS(r.pts,L,dir>0?s:total-s),p=a.p,tg=a.tg.multiplyScalar(dir),left=new THREE.Vector3(tg.z,0,-tg.x),q=p.clone().addScaledVector(left,r.width/2+.14);
        const m=new THREE.Mesh(limGeo,limTex(v));m.position.set(q.x,p.y+.24,q.z);m.rotation.y=Math.atan2(-tg.x,-tg.z);grp.add(m);
        const po=new THREE.Mesh(limPost,post);po.position.set(q.x,p.y+.11,q.z);grp.add(po);limN++;
      }
    }
    // toll plazas: one on each expressway and state expressway, away from towns
    const zones=[];
    for(const {r,L,total,towns} of plan){
      if(r.cls!=='xway'&&r.cls!=='sx')continue;
      let s=total*.42;for(let k=0;k<12&&towns.some(t=>Math.abs(t.s-s)<5);k++)s+=3;
      if(s>total-2)continue;
      const {p,tg}=atS(r.pts,L,s),rot=Math.atan2(tg.x,tg.z),side=new THREE.Vector3(-tg.z,0,tg.x);
      const W=r.width+1.1;
      const pad=new THREE.Mesh(new THREE.BoxGeometry(W,.05,2.4),new THREE.MeshStandardMaterial({color:0x7d7f80,roughness:.85}));
      pad.position.set(p.x,p.y+.005,p.z);pad.rotation.y=rot;grp.add(pad);
      const lanes=10;
      for(let i=0;i<=lanes;i++){
        const off=-W/2+.1+i*(W-.2)/lanes,q=p.clone().addScaledVector(side,off);
        const island=new THREE.Mesh(new THREE.BoxGeometry(.1,.03,.9),new THREE.MeshStandardMaterial({color:0xe8d24a,roughness:.7}));island.position.set(q.x,p.y+.03,q.z);island.rotation.y=rot;grp.add(island);
        const booth=new THREE.Mesh(new THREE.BoxGeometry(.09,.2,.3),new THREE.MeshStandardMaterial({color:0xf2efe6,roughness:.6}));
        booth.position.set(q.x,p.y+.13,q.z);booth.rotation.y=rot;grp.add(booth);
        const bar=new THREE.Mesh(new THREE.BoxGeometry(.012,.012,.2),new THREE.MeshBasicMaterial({color:i%2?0xe23b2e:0xffffff}));
        bar.position.set(q.x,p.y+.14,q.z).addScaledVector(tg,.3);bar.rotation.y=rot+Math.PI/2;grp.add(bar);
      }
      const canopy=new THREE.Mesh(new THREE.BoxGeometry(W*.98,.03,.55),new THREE.MeshStandardMaterial({color:0xe9eef2,roughness:.5}));
      canopy.position.set(p.x,p.y+.5,p.z);canopy.rotation.y=rot;grp.add(canopy);
      const tex=canvasTex('tollSign',512,64,c=>{c.fillStyle='#1d5fa8';c.fillRect(0,0,512,64);c.fillStyle='#fff';c.font='bold 30px sans-serif';c.textAlign='center';c.fillText('TOLL PLAZA  ·  ଟୋଲ୍ ପ୍ଲାଜା',256,43);},false);
      for(const sd of [1,-1]){const sign=new THREE.Mesh(new THREE.PlaneGeometry(W*.9,.1),new THREE.MeshBasicMaterial({map:tex}));
        sign.position.set(p.x,p.y+.47,p.z).addScaledVector(tg,sd*.28);sign.rotation.y=rot+(sd>0?0:Math.PI);grp.add(sign);}
      zones.push({p:p.clone(),r:1.0,v:.45,path:r.id});
      tolls.push(p.clone());
    }
    // rest areas beside national highways and state expressways, every ~55 km
    let restN=0;
    for(const {r,L,total,towns} of plan){
      if(r.cls!=='nh'&&r.cls!=='sx')continue;
      for(let s=30,k=0;s<total-10&&restN<10;s+=55,k++){
        if(towns.some(t=>Math.abs(t.s-s)<6))continue;
        const {p,tg}=atS(r.pts,L,s),rot=Math.atan2(tg.x,tg.z);
        const sd=k%2?1:-1,side=new THREE.Vector3(-tg.z,0,tg.x).multiplyScalar(sd);
        const c=p.clone().addScaledVector(side,r.width/2+1.4),gy=heightAt(c.x,c.z)+lift();
        const lotTex=canvasTex('restLot',128,128,cx=>{cx.fillStyle='#5b5e61';cx.fillRect(0,0,128,128);cx.fillStyle='#f2f2f2';for(let x=6;x<128;x+=14){cx.fillRect(x,4,2,34);cx.fillRect(x,90,2,34);}},false);
        const lot=new THREE.Mesh(new THREE.BoxGeometry(2.2,.06,1.5),new THREE.MeshStandardMaterial({map:lotTex,roughness:.9}));
        lot.position.set(c.x,gy,c.z);lot.rotation.y=rot;grp.add(lot);
        const box=(w,h,d,col,dx,dz,y0=0)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:col,roughness:.6}));
          const q=c.clone().addScaledVector(side,dx).addScaledVector(tg,dz);m.position.set(q.x,gy+y0+h/2,q.z);m.rotation.y=rot;grp.add(m);return m;};
        box(.5,.16,.7,0xf1e6cf,.45,-.6);box(.56,.03,.76,0xb8442b,.45,-.6,.16);      // food court and toilets
        box(.7,.03,.5,0xe9e9e9,-.3,.55,.22);                                         // fuel canopy
        for(const dz of [.4,.7])box(.06,.12,.06,0x2d6fb8,-.3,dz);                     // pumps
        for(const dx of [-.68,-.54,-.4])box(.04,.1,.04,0x2fa25a,dx,-.62);               // EV chargers
        const bays=[];for(let i=0;i<8;i++){const q=c.clone().addScaledVector(side,-.55+(i%4)*.26).addScaledVector(tg,i<4?-.15:.15);q.y=gy+.035;bays.push({p:q,yaw:rot+(i<4?0:Math.PI)});}
        // a two-lane slip road in and out, joined to the highway
        const a=atS(r.pts,L,s-1.2).p,b=atS(r.pts,L,s+1.2).p;
        // the slip road runs along the lot's highway-side edge, clear of the buildings
        const mid=c.clone().addScaledVector(side,-1.0);mid.y=gy+.03;
        const slip=[a.clone(),a.clone().lerp(mid,.5).addScaledVector(side,.15),mid,b.clone().lerp(mid,.5).addScaledVector(side,.15),b.clone()];
        const curve=new THREE.CatmullRomCurve3(slip),sp=curve.getSpacedPoints(24);
        grp.add(roadStrip(sp,.45,rampTex(),4));
        roadPaths.push({id:'rest-'+r.id+'-'+k,name:(r.name||'')+' rest area',pts:sp.slice(0,13),width:.45,lanes:2,limit:1.2,cls:'ramp'});
        parkings.push({at:sp[12].clone(),bays,name:(r.name||'')+' rest area'});
        rests.push(c.clone());restN++;
      }
    }
    // street lights along major roads within 4 km of towns
    const lampPts=[];
    for(const {r,L,total,towns} of plan)for(const t of towns)for(let s=Math.max(.5,t.s-4);s<Math.min(total-.5,t.s+4);s+=.6){
      const {p,tg}=atS(r.pts,L,s);const side=new THREE.Vector3(-tg.z,0,tg.x);
      for(const sd of (r.cls==='xway'||r.cls==='sx')?[0]:[1,-1]){const q=p.clone().addScaledVector(side,sd*(r.width/2+.08));lampPts.push({q,tg,side:sd?side.clone().multiplyScalar(-sd):null});}
    }
    if(lampPts.length){
      const poleM=new THREE.InstancedMesh(new THREE.CylinderGeometry(.008,.012,.5,5),post,lampPts.length);
      streetLampMat=new THREE.MeshStandardMaterial({color:0xfff2c9,emissive:0xffd27a,emissiveIntensity:0});
      const headM=new THREE.InstancedMesh(new THREE.BoxGeometry(.09,.015,.03),streetLampMat,lampPts.length);
      const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1),v=new THREE.Vector3();
      lampPts.forEach((l,i)=>{m4.compose(v.copy(l.q).setY(l.q.y+.25),q.identity(),one);poleM.setMatrixAt(i,m4);
        q.setFromAxisAngle(new THREE.Vector3(0,1,0),Math.atan2(l.tg.x,l.tg.z)+Math.PI/2);m4.compose(v.copy(l.q).setY(l.q.y+.5).addScaledVector(l.side||new THREE.Vector3(),.03),q,one);headM.setMatrixAt(i,m4);});
      grp.add(poleM,headM);
    }
    hwyStats={limits:limN,signs:chosen.length,tolls:tolls.length,rests:rests.length,lamps:lampPts.length,zones:zones.length,where:{tolls,rests,signs:chosen.map(sg=>{const a=atS(sg.r.pts,sg.L,sg.s);return {p:a.p,tg:a.tg.multiplyScalar(sg.dir),cls:sg.r.cls};})}};
    return zones;
  }
  let streetLampMat=null,hwyStats=null,cityMat=null;
  // Town street grids: local streets between the building blocks of 15 towns, at road
  // level and joined to the highways that pass through, plus a car park in each town
  // and a multi-level car park at the main railway stations.
  const TOWN_GRID=[['Sambalpur',6],['Bargarh',6],['Balangir',6],['Jharsuguda',6],['Bhawanipatna',6],['Sundargarh',6],['Rourkela',6],
    ['Deogarh',4],['Sonepur',4],['Boudh',4],['Titlagarh',4],['Kantabanji',4],['Nuapada',4],['Padampur',4],['Burla',4]];
  const CELL=.94;
  const streetRuns=new Map();
  function buildTownStreets(grp){
    streetRuns.clear();
    const tex=TEX.nh2();
    let n=0;
    for(const [name,r] of TOWN_GRID){
      const ll=placeLL(name);if(!ll)continue;
      const cx=lonToX(ll[0]),cz=latToZ(ll[1]),R=r*CELL;
      const lines=[];
      for(let k=-r+1;k<r;k+=2){
        const o=(k+.5)*CELL; // buildings sit on whole cells, so the street runs between cell k and k+1
        const half=Math.sqrt(Math.max(0,R*R-o*o));if(half<1.2)continue;
        for(const axis of ['x','z']){
          const pts=[];
          for(let t=-half;t<=half+1e-6;t+=.45){
            const x=axis==='x'?cx+t:cx+o,z=axis==='x'?cz+o:cz+t;
            pts.push(new THREE.Vector3(x,heightAt(x,z)+.09,z)); // streets follow the ground
          }
          if(pts.length>=3)lines.push(pts);
        }
      }
      // Streets stop at other roads: where a street meets a road at about its level it
      // ends on that road's edge as a junction, rising to its deck; under a high viaduct it
      // passes beneath; it never runs through an embankment or another carriageway.
      const riverSegs=[];RIVERS.forEach((ll,ri)=>{const rp=alignment(ll);for(let i=1;i<rp.length;i++){const a=rp[i-1],b=rp[i];if(Math.min(a.x,b.x)>cx+R+3||Math.max(a.x,b.x)<cx-R-3||Math.min(a.z,b.z)>cz+R+3||Math.max(a.z,b.z)<cz-R-3)continue;riverSegs.push({a,b,w:(ri?3.8:4.6)/2+.25});}});
      const monSpots=sites.map(q=>({x:lonToX(q.lon),z:latToZ(q.lat)})).filter(q=>Math.hypot(q.x-cx,q.z-cz)<R+2);
      const segs=[];
      for(const r of roadPaths){if(r.cls==='street')continue;for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i];
        if(Math.min(a.x,b.x)>cx+R+2||Math.max(a.x,b.x)<cx-R-2||Math.min(a.z,b.z)>cz+R+2||Math.max(a.z,b.z)<cz-R-2)continue;segs.push({a,b,w:r.width});}}
      const near=p=>{let best=null;for(const sg of segs){const dx=sg.b.x-sg.a.x,dz=sg.b.z-sg.a.z,L2=dx*dx+dz*dz||1;const t=clamp(((p.x-sg.a.x)*dx+(p.z-sg.a.z)*dz)/L2,0,1);
        const qx=sg.a.x+dx*t,qz=sg.a.z+dz*t,d=Math.hypot(p.x-qx,p.z-qz)-sg.w/2;if(!best||d<best.d)best={d,y:sg.a.y+(sg.b.y-sg.a.y)*t,q:new THREE.Vector3(qx,0,qz),w:sg.w};}return best;};
      let k=0;const townRuns=[];
      for(const pts of lines){
        const runs=[];let cur=[];
        for(const p of pts){const nb=near(p);const blocked=(nb&&nb.d<.2&&(nb.y-p.y)<1.25)||heightAt(p.x,p.z,basin)>.02||monSpots.some(m=>Math.hypot(m.x-p.x,m.z-p.z)<1.6)||riverSegs.some(r=>{const dx=r.b.x-r.a.x,dz=r.b.z-r.a.z,L2=dx*dx+dz*dz||1,t=clamp(((p.x-r.a.x)*dx+(p.z-r.a.z)*dz)/L2,0,1);return Math.hypot(p.x-r.a.x-dx*t,p.z-r.a.z-dz*t)<r.w;});p.nb=nb;if(blocked){if(cur.length)runs.push(cur);cur=[];}else cur.push(p);}
        if(cur.length)runs.push(cur);
        for(const run of runs)if(run.length>=3)townRuns.push(run);
      }
      // A street end that reaches no road is cut back to its last crossing street, and a
      // street that ends up joined to nothing is left out: no street ends in a dead end.
      const hits=(run,p)=>townRuns.some(o=>o!==run&&o.some(q=>Math.abs(q.x-p.x)<.24&&Math.abs(q.z-p.z)<.24));
      for(let pass=0;pass<10;pass++)for(let r=townRuns.length-1;r>=0;r--){
        const run=townRuns[r];
        const endOk=i=>run[i].nb&&run[i].nb.d<=1.1&&Math.abs(run[i].nb.y-run[i].y)<.8;
        let a=0,b=run.length-1;
        if(!endOk(0))while(a<b&&!hits(run,run[a]))a++;
        if(!endOk(run.length-1))while(b>a&&!hits(run,run[b]))b--;
        const kept=run.slice(a,b+1);
        if(kept.length<2||(kept.length<3&&!endOk(0)&&!endOk(run.length-1)))townRuns.splice(r,1);else townRuns[r]=kept;
      }
      {
        for(const run of townRuns){
          if(run.length<2)continue;
          // ease each end that stops at a road up to that road's deck, onto its edge
          for(const end of [0,1]){
            const i0=end?run.length-1:0,p=run[i0],nb=p.nb;if(!nb||nb.d>1.1||Math.abs(nb.y-p.y)>=.8)continue;
            const dir=(end?run[i0].clone().sub(run[i0-1]):run[0].clone().sub(run[1])).setY(0).normalize();
            const tip=p.clone().addScaledVector(dir,Math.max(0,nb.d+Math.min(.5,nb.w*.3)));tip.y=nb.y-.02; // onto the road, so the junction joins
            if(end)run.push(tip);else run.unshift(tip);
            const m=run.length;for(let j=1;j<=3&&j<m-1;j++){const q=end?run[m-1-j]:run[j],f=1-j/4;q.y=THREE.MathUtils.lerp(q.y,tip.y,f);}
          }
          const sid='town-'+name+'-'+k;const sm=roadStrip(run,.28,tex,1.4),sk=skirts(run,.28,.12,0x8a8470);sm.userData.streetId=sk.userData.streetId=sid;grp.add(sm,sk);streetRuns.set(sid,run);
          roadPaths.push({id:'town-'+name+'-'+(k++),name:name+' street',pts:run,width:.28,lanes:2,limit:1.0,cls:'street'});
          n++;
        }
      }
      // town car park: a lot in a block by the centre, reached from the nearest street corner
      const lotC=new THREE.Vector3(cx+CELL*2,0,cz-CELL);lotC.y=heightAt(lotC.x,lotC.z)+lift()-.02;
      occupied.push({points:[{x:lotC.x,z:lotC.z}],radius:.5});
      const lotTex=canvasTex('townLot',128,128,c=>{c.fillStyle='#55585b';c.fillRect(0,0,128,128);c.fillStyle='#f0f0f0';for(let x=8;x<128;x+=15){c.fillRect(x,6,2,40);c.fillRect(x,82,2,40);}},false);
      const lot=new THREE.Mesh(new THREE.BoxGeometry(.7,.05,.7),new THREE.MeshStandardMaterial({map:lotTex,roughness:.9}));
      lot.position.copy(lotC);grp.add(lot);
      const bays=[];for(let i=0;i<8;i++){const p=new THREE.Vector3(lotC.x-.26+(i%4)*.17,lotC.y+.03,lotC.z+(i<4?-.2:.2));bays.push({p,yaw:i<4?0:Math.PI});}
      parkings.push({at:new THREE.Vector3(cx+CELL*1.5,lotC.y,cz-CELL*.5),bays,name:name+' town car park'});
    }
    return n;
  }
  function stationCarPark(grp,p,side,tg,name){
    // a three-level car park beside a busy station; cars park on the open roof deck
    const c=p.clone().addScaledVector(side,1.35);const gy=heightAt(c.x,c.z)+lift()-.05,rot=Math.atan2(tg.x,tg.z);
    const deckTex=canvasTex('mlcpSide',64,64,g=>{g.fillStyle='#d9d4c8';g.fillRect(0,0,64,64);g.fillStyle='#3b4247';for(let y=10;y<64;y+=21)g.fillRect(0,y,64,7);},true);
    const body=new THREE.Mesh(new THREE.BoxGeometry(.9,.36,.6),new THREE.MeshStandardMaterial({map:deckTex,roughness:.8}));
    body.position.set(c.x,gy+.18,c.z);body.rotation.y=rot;grp.add(body);
    const roofTex=canvasTex('mlcpRoof',128,64,g=>{g.fillStyle='#62666a';g.fillRect(0,0,128,64);g.fillStyle='#eee';for(let x=6;x<128;x+=13){g.fillRect(x,3,2,22);g.fillRect(x,39,2,22);}},false);
    const roof=new THREE.Mesh(new THREE.BoxGeometry(.92,.02,.62),new THREE.MeshStandardMaterial({map:roofTex}));roof.position.set(c.x,gy+.37,c.z);roof.rotation.y=rot;grp.add(roof);
    const signT=canvasTex('mlcpSign',128,64,g=>{g.fillStyle='#1d5fa8';g.fillRect(0,0,128,64);g.fillStyle='#fff';g.font='bold 44px sans-serif';g.textAlign='center';g.fillText('P',64,48);},false);
    const sg=new THREE.Mesh(new THREE.PlaneGeometry(.16,.08),new THREE.MeshBasicMaterial({map:signT,side:THREE.DoubleSide}));sg.position.set(c.x,gy+.45,c.z);sg.rotation.y=rot;grp.add(sg);
    const bays=[];for(let i=0;i<10;i++){const q=c.clone().addScaledVector(tg,-.36+(i%5)*.18).addScaledVector(side,i<5?-.16:.16);q.y=gy+.39;bays.push({p:q,yaw:rot+Math.PI/2+(i<5?0:Math.PI)});}
    occupied.push({points:[{x:c.x,z:c.z}],radius:.7});
    parkings.push({at:c.clone().setY(gy),bays,name:name+' station car park'});
  }
  // Bus lines between towns and the Hirakhand Central terminal: buses keep to their line
  // and wait at each stop; every stop has a shelter with a sign, the terminal a bus station.
  const BUS_LINES=[
    ['1 · Sambalpur–Burla–Hirakhand Central',['Sambalpur','Burla','Hirakhand City']],
    ['2 · Bargarh–Sambalpur–Jharsuguda',['Bargarh','Sambalpur','Jharsuguda']],
    ['3 · Balangir–Titlagarh–Kantabanji',['Balangir','Titlagarh','Kantabanji']],
    ['4 · Sundargarh–Rourkela',['Sundargarh','Rourkela']],
    ['5 · Sonepur–Hirakhand Central–Boudh',['Sonepur','Hirakhand City','Boudh']],
    ['6 · Bhawanipatna–Kesinga–Titlagarh',['Bhawanipatna','Kesinga','Titlagarh']]];
  let busLines=[],busStops=[],hubCenter=null;
  function clearOfRoads(q,d,skip){
    for(const r of roadPaths){if(r===skip)continue;const pts=r.pts;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];
      const dx=b.x-a.x,dz=b.z-a.z,L2=dx*dx+dz*dz||1,t=clamp(((q.x-a.x)*dx+(q.z-a.z)*dz)/L2,0,1);
      if(Math.hypot(q.x-a.x-dx*t,q.z-a.z-dz*t)<d+r.width/2)return false;}}
    return true;
  }
  function addBusLines(grp){
    if(!trafficSim.addTransit)return;
    const lines=BUS_LINES.map(([name,towns])=>({name,stops:towns.map(placeLL).filter(Boolean).map(ll=>new THREE.Vector3(lonToX(ll[0]),0,latToZ(ll[1])))}));
    busLines=trafficSim.addTransit(lines,TQ==='mobile'?2:3);busStops.length=0;
    const done=new Set();
    const signTex=canvasTex('busStop',128,64,c=>{c.fillStyle='#1d5fa8';c.fillRect(0,0,128,64);c.fillStyle='#fff';c.font='bold 30px sans-serif';c.textAlign='center';c.fillText('BUS',64,30);c.font='20px sans-serif';c.fillText('ବସ୍',64,56);},false);
    for(const l of busLines)for(const p of l.stops){
      const key=p.x.toFixed(1)+','+p.z.toFixed(1);if(done.has(key))continue;done.add(key);
      let big=l.stops.indexOf(p)>=0&&BUS_LINES.some(([,t])=>t.includes('Hirakhand City'))&&nodeLL('Hirakhand City')&&Math.hypot(p.x-lonToX(nodeLL('Hirakhand City')[0]),p.z-latToZ(nodeLL('Hirakhand City')[1]))<5;
      // a lay-by with the shelter on the kerb of a road at the stop, on the left as buses stop
      let c=null,rot=0;
      const node=trafficSim.nodes.reduce((b,n)=>{const d=Math.hypot(n.p.x-p.x,n.p.z-p.z);return !b||d<b.d?{n,d}:b;},null);
      const place=(bg,wide)=>{
        const edgesHere=wide?trafficSim.edges.filter(e=>e.cls!=='xway'&&e.L>1.2&&Math.min(e.a.p.distanceTo(p.clone().setY(e.a.p.y)),e.b.p.distanceTo(p.clone().setY(e.b.p.y)))<12).sort((a,b)=>Math.min(a.a.p.distanceTo(p),a.b.p.distanceTo(p))-Math.min(b.a.p.distanceTo(p),b.b.p.distanceTo(p)))
          :node?[...node.n.edges,...node.n.edges.flatMap(e=>(e.a===node.n?e.b:e.a).edges)].filter((e,i,a)=>a.indexOf(e)===i&&e.cls!=='xway'&&(bg||e.cls!=='ramp')&&e.L>1).sort((a,b)=>(a.cls==='street')-(b.cls==='street')):[];
        for(const d of [.8,1.3,1.9,2.6])for(const e of edgesHere){
          if(e.L<d+.3)continue;
          const near=wide?(e.a.p.distanceTo(p)<e.b.p.distanceTo(p)?e.a:e.b):node.n;
          const fromA=e.a===near,L=e.L,sAt=fromA?d:L-d;
          let i=1;while(i<e.len.length-1&&e.len[i]<sAt)i++;
          const a=e.pts[i-1],b=e.pts[i],q=a.clone().lerp(b,.5),tg=b.clone().sub(a).setY(0).normalize();if(!fromA)tg.negate();
          const left=new THREE.Vector3(tg.z,0,-tg.x),off=e.path.width/2+(bg?.42:.16);
          const cand=q.clone().addScaledVector(left,off);
          if(clearOfRoads(cand,bg?.12:.06,e.path)){c=cand;rot=Math.atan2(tg.x,tg.z);return true;}
        }
        return false;
      };
      if(!(big&&(place(true)||place(true,true)))){big=false;place(false)||place(false,true);}
      if(!c)continue;
      busStops.push({c:c.clone(),big});
      const y=c.y;
      const len=big?1.6:.5;
      const sgrp=new THREE.Group();sgrp.position.set(c.x,0,c.z);sgrp.rotation.y=rot;grp.add(sgrp);c=new THREE.Vector3(0,0,0);const grpS=sgrp;
      const roof=new THREE.Mesh(new THREE.BoxGeometry(big?.7:.22,.025,len),new THREE.MeshStandardMaterial({color:big?0xf2f4f5:0x1d5fa8,roughness:.5}));roof.position.set(c.x,y+.22,c.z);grpS.add(roof);
      const gy0=heightAt(sgrp.position.x,sgrp.position.z),ph=Math.max(.03,y-gy0+.03); // a kerbside platform down to the ground
      const base=new THREE.Mesh(new THREE.BoxGeometry(big?.76:.26,ph,len+.06),new THREE.MeshStandardMaterial({color:0xc9c3b4,roughness:.9}));base.position.set(c.x,y+.03-ph/2,c.z);grpS.add(base);
      for(const dz of big?[-.7,-.35,0,.35,.7]:[-.2,.2])for(const dx of big?[-.3,.3]:[-.08]){const post=new THREE.Mesh(new THREE.BoxGeometry(.015,.2,.015),new THREE.MeshStandardMaterial({color:0x44505a}));post.position.set(c.x+dx,y+.11,c.z+dz);grpS.add(post);}
      for(const flip of [0,Math.PI]){const sg=new THREE.Mesh(new THREE.PlaneGeometry(.18,.09),new THREE.MeshBasicMaterial({map:signTex}));sg.position.set(c.x+(big?.38:.14),y+.3,c.z+len/2);sg.rotation.y=flip;grpS.add(sg);}
      if(big){const tt=canvasTex('busTerm',512,64,g=>{g.fillStyle='#12322f';g.fillRect(0,0,512,64);g.fillStyle='#f9cf83';g.font='bold 28px sans-serif';g.textAlign='center';g.fillText('HIRAKHAND CENTRAL BUS TERMINAL · ବସ୍ ଷ୍ଟାଣ୍ଡ',256,42,496);},false);
        const tb=new THREE.Mesh(new THREE.PlaneGeometry(1.4,.12),new THREE.MeshBasicMaterial({map:tt,side:THREE.DoubleSide}));tb.position.set(c.x+.36,y+.32,c.z);tb.rotation.y=Math.PI/2;grpS.add(tb);}
    }
  }
  // Shared elevated railway: where a conventional line runs beside a bullet line, it is
  // raised to the bullet deck and laid alongside it, so both sit on one wide structure
  // with separate tracks. Past a bullet station the conventional tracks keep clear of its
  // platforms. The line eases off the shared deck where the corridors part.
  // Bridge clearance: where this line crosses a bullet viaduct, an expressway deck, a roundabout
  // or another line already built with too little height between them, it dips under or rises
  // over in a gentle curve, never below the ground.
  const elevatedDecks=[];let clearanceFixes=[];
  function clearDecks(pts,id){
    const NEED=.95,R=2.4,obst=[...bulletPaths.map((b,i)=>({id:'bullet'+i,pts:b.pts})),...roadPaths.filter(r=>/^(grid-|ring-|hub-)/.test(r.id)&&r.id!==id).map(r=>({id:r.id,pts:r.closed?[...r.pts,r.pts[0]]:r.pts})),...elevatedDecks];
    const L=[0];for(let i=1;i<pts.length;i++)L.push(L[i-1]+Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z));
    const bumps=[];
    for(const o of obst){const q=o.pts;
      for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1];
        for(let j=0;j<q.length-1;j++){const c=q[j],d=q[j+1];
          if(Math.max(a.x,b.x)<Math.min(c.x,d.x)||Math.min(a.x,b.x)>Math.max(c.x,d.x)||Math.max(a.z,b.z)<Math.min(c.z,d.z)||Math.min(a.z,b.z)>Math.max(c.z,d.z))continue;
          const r1x=b.x-a.x,r1z=b.z-a.z,r2x=d.x-c.x,r2z=d.z-c.z,den=r1x*r2z-r1z*r2x;if(Math.abs(den)<1e-9)continue;
          const t=((c.x-a.x)*r2z-(c.z-a.z)*r2x)/den,u=((c.x-a.x)*r1z-(c.z-a.z)*r1x)/den;if(t<0||t>1||u<0||u>1)continue;
          if(Math.abs(r1x*r2x+r1z*r2z)/(Math.hypot(r1x,r1z)*Math.hypot(r2x,r2z)||1)>.9)continue; // merging, not crossing
          const ya=a.y+(b.y-a.y)*t,yb=c.y+(d.y-c.y)*u,dy=ya-yb;if(Math.abs(dy)>=NEED||(Math.abs(dy)<.3&&!/^(bullet|western)$/.test(id)))continue; // level road crossings are junctions; a railway never is
          const x=a.x+r1x*t,z=a.z+r1z*t,ground=heightAt(x,z)+.3;
          let delta=dy>=0?NEED-dy:-(NEED+dy);if(ya+delta<ground)delta=NEED-dy;
          bumps.push({s:L[i]+(L[i+1]-L[i])*t,delta});clearanceFixes.push([id,o.id,+dy.toFixed(2),+delta.toFixed(2)]);}}}
    if(!bumps.length)return;
    for(let k=0;k<pts.length;k++){let best=0;for(const bp of bumps){const f=Math.abs(L[k]-bp.s)/R;if(f>=1)continue;const v=bp.delta*(.5+.5*Math.cos(Math.PI*f));if(Math.abs(v)>Math.abs(best))best=v;}pts[k].y+=best;}
  }
  function shareDeck(pts,w){
    if(!bulletPaths.length||pts.length<4)return 0;
    const near=pts.map(p=>{
      let best=null;
      for(const b of bulletPaths)for(let j=0;j<b.pts.length;j++){const q=b.pts[j],d=(q.x-p.x)**2+(q.z-p.z)**2;if(!best||d<best.d)best={d,b,j};}
      const {b,j}=best,q=b.pts[j],q2=b.pts[Math.min(j+1,b.pts.length-1)],q0=b.pts[Math.max(j-1,0)];
      const tg=q2.clone().sub(q0).setY(0).normalize(),n=new THREE.Vector3(-tg.z,0,tg.x);
      const side=Math.sign(n.x*(p.x-q.x)+n.z*(p.z-q.z))||1;
      const st=b.sites.some(s=>Math.hypot(s.center.x-q.x,s.center.z-q.z)<4.5);
      return {d:Math.sqrt(best.d),b,q,n,side,st};
    });
    const seg=[0];for(let i=1;i<pts.length;i++)seg.push(seg[i-1]+pts[i].distanceTo(pts[i-1]));
    let shared=0;
    for(let i=0;i<pts.length;){
      if(near[i].d>=3.5){i++;continue;}
      let k=i;while(k+1<pts.length&&near[k+1].d<3.5)k++;
      // keep the run on one side of the bullet line
      const votes=near.slice(i,k+1).reduce((a,o)=>a+o.side,0),side=votes>=0?1:-1;
      let a=i,b=k;while(a<b&&near[a].side!==side)a++;while(b>a&&near[b].side!==side)b--;
      if(seg[b]-seg[a]>=6){
        const L0=seg[a],L1=seg[b];
        for(let m=a;m<=b;m++){
          const o=near[m],off=(o.st?(o.b.second?1.3:2.6):o.b.w/2)+w/2-.01;
          const target=o.q.clone().addScaledVector(o.n,side*off);target.y=o.q.y;
          const f=THREE.MathUtils.smoothstep(Math.min(seg[m]-L0,L1-seg[m]),0,2.8);
          pts[m].x=THREE.MathUtils.lerp(pts[m].x,target.x,f);pts[m].z=THREE.MathUtils.lerp(pts[m].z,target.z,f);pts[m].y=THREE.MathUtils.lerp(pts[m].y,target.y,f);
        }
        shared+=L1-L0;
      }
      i=k+1;
    }
    // smooth the eased sections so the alignment has broad curves
    for(let pass=0;pass<2;pass++)for(let i=1;i<pts.length-1;i++){const p=pts[i];p.x=(pts[i-1].x+2*p.x+pts[i+1].x)/4;p.z=(pts[i-1].z+2*p.z+pts[i+1].z)/4;p.y=(pts[i-1].y+2*p.y+pts[i+1].y)/4;}
    return shared;
  }
  // Draw only the part of each town street that the traffic network uses, so a stub
  // that leads nowhere is not shown.
  function trimStreets(grp){
    if(!trafficSim.streetSpans)return;
    const drop=[];
    grp.traverse(o=>{const id=o.userData.streetId;if(id&&!o.userData.trimmed)drop.push(o);});
    const done=new Set();
    for(const o of drop){
      const id=o.userData.streetId;o.parent.remove(o);o.geometry?.dispose();
      if(done.has(id))continue;done.add(id);
      const run=streetRuns.get(id),span=trafficSim.streetSpans.get(id);if(!run||!span)continue;
      const L=[0];for(let i=1;i<run.length;i++)L.push(L[i-1]+Math.hypot(run[i].x-run[i-1].x,run[i].z-run[i-1].z));
      const at=s=>{let i=1;while(i<L.length-1&&L[i]<s)i++;const f=(s-L[i-1])/((L[i]-L[i-1])||1);return run[i-1].clone().lerp(run[i],clamp(f,0,1));};
      const a=Math.max(0,span[0]),b=Math.min(L.at(-1),span[1]);if(b-a<.3)continue;
      const pts=[at(a),...run.filter((p,i)=>L[i]>a&&L[i]<b),at(b)];
      const sm=roadStrip(pts,.28,TEX.nh2(),1.4),sk=skirts(pts,.28,.12,0x8a8470);
      sm.userData={streetId:id,trimmed:true};sk.userData={streetId:id,trimmed:true};grp.add(sm,sk);
    }
  }
  // Tunnels, cuttings and retaining walls. Where a road or railway meets a hill that rises
  // well above it, the hill is kept whole over the alignment and the line runs through a
  // tunnel with a portal at each end; where the hill rises less, the line runs in a cutting
  // between concrete retaining walls.
  const tunnelMask=new Float32Array(N);let tunnelStats=null;
  function wallStrip(pts,offset,hs,mat){
    const pos=[],idx=[];
    for(let i=0;i<pts.length;i++){
      const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],tx=b.x-a.x,tz=b.z-a.z,l=Math.hypot(tx,tz)||1;
      const nx=-tz/l*offset,nz=tx/l*offset,p=pts[i];
      pos.push(p.x+nx,p.y-.05,p.z+nz,p.x+nx,p.y+hs[i],p.z+nz);
      if(i){const k=i*2;idx.push(k-2,k-1,k,k-1,k+1,k);}
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
    const m=new THREE.Mesh(g,mat);return m;
  }
  function buildTunnels(grp){
    tunnelMask.fill(0);
    const wallMat=new THREE.MeshStandardMaterial({color:0xb9b4a8,roughness:.85,side:THREE.DoubleSide});
    const portalMat=new THREE.MeshStandardMaterial({color:0xcfc9bb,roughness:.7});
    const darkMat=new THREE.MeshBasicMaterial({color:0x0b0d0f,side:THREE.DoubleSide});
    const lines=[];
    for(const r of roadPaths)if(r.cls!=='street'&&r.cls!=='ramp'&&r.pts.length>2)lines.push({pts:r.pts,w:r.width,id:r.id,road:true,major:['xway','nh','sx','corr'].includes(r.cls)});
    for(const l of railLines)lines.push({pts:l.curve.getSpacedPoints(Math.ceil(l.len/.3)),w:l.w,id:l.id,road:false,major:true});
    const others=[];for(const L of lines)for(let i=1;i<L.pts.length;i++)others.push({a:L.pts[i-1],b:L.pts[i],id:L.id});
    const nearOther=(x,z,id)=>others.some(o=>{if(o.id===id)return false;const dx=o.b.x-o.a.x,dz=o.b.z-o.a.z,L2=dx*dx+dz*dz||1,t=clamp(((x-o.a.x)*dx+(z-o.a.z)*dz)/L2,0,1);return Math.hypot(x-o.a.x-dx*t,z-o.a.z-dz*t)<1.6;});
    let tunnels=0,tunnelKm=0,cutKm=0;const portals=[];
    for(const L of lines){
      // resample at 0.3 km
      const src=L.pts,P=[src[0].clone()];
      for(let i=1;i<src.length;i++){const a=src[i-1],b=src[i],n=Math.max(1,Math.round(a.distanceTo(b)/.3));for(let k=1;k<=n;k++)P.push(a.clone().lerp(b,k/n));}
      const ex=P.map(p=>heightAt(p.x,p.z,rawY)-p.y);
      // tunnels: runs where the hill stands 2.6 or more above the line for at least 1.5 km
      const inT=new Array(P.length).fill(false);
      for(let i=0;i<P.length;){
        if(ex[i]<2.6){i++;continue;}let k=i;while(k+1<P.length&&ex[k+1]>=2.6)k++;
        if((k-i)*.3>=1.5&&(k-i)*.3<=6&&i>2&&k<P.length-3&&L.major){
          const a=i+1,b=k-1;
          // only where the hill can be kept whole: no other road or line close by
          let clear=0;for(let m=a;m<=b;m++)if(!nearOther(P[m].x,P[m].z,L.id)&&heightAt(P[m].x,P[m].z,channel)>4)clear++;
          if(clear<(b-a+1)*.9){i=k+1;continue;}
          for(let m=a;m<=b;m++)inT[m]=true;
          // keep the hill over the tunnel, away from other lines and rivers; the hill
          // starts just behind each portal, so the portal stands in the hill face
          for(let m=a;m<=b;m++){const p=P[m],R=L.w/2+1.1,tgm=P[Math.min(m+1,P.length-1)].clone().sub(P[Math.max(m-1,0)]).setY(0).normalize();
            for(let x=p.x-R;x<=p.x+R;x+=dx*.9)for(let z=p.z-R;z<=p.z+R;z+=dz*.9){if(Math.hypot(x-p.x,z-p.z)>R)continue;
              const gi=Math.round((x+W_KM/2)/dx),gj=Math.round((z+H_KM/2)/dz);if(gi<0||gj<0||gi>SEG||gj>SEG)continue;
              const along=(x-p.x)*tgm.x+(z-p.z)*tgm.z;if((m-a)*.3+along<.25||(b-m)*.3-along<.25)continue; // nothing in front of a portal
              if(nearOther(x,z,L.id)||heightAt(x,z,channel)<4)continue;const kk=gj*stride+gi;tunnelMask[kk]=Math.max(tunnelMask[kk],1-Math.hypot(x-p.x,z-p.z)/R*.35);}}
          // a portal at each end
          for(const [m,dirSign] of [[a,1],[b,-1]]){
            const p=P[m],q=P[m+dirSign],tg=q.clone().sub(p).setY(0).normalize(),side=new THREE.Vector3(-tg.z,0,tg.x),rot=Math.atan2(tg.x,tg.z);
            const W=L.w+.5,H=L.road?.55:.7,T=.18;
            const mk=(w,h,d,ox,oy,mat)=>{const mm=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);const c=p.clone().addScaledVector(side,ox);mm.position.set(c.x,p.y+oy,c.z);mm.rotation.y=rot;grp.add(mm);return mm;};
            mk(W,.22,T,0,H+.11,portalMat);                       // lintel
            mk(.25,H+.22,T,W/2-.12,(H+.22)/2-.05,portalMat);     // side piers
            mk(.25,H+.22,T,-W/2+.12,(H+.22)/2-.05,portalMat);
            const face=new THREE.Mesh(new THREE.PlaneGeometry(W-.5,H),darkMat);face.position.set(p.x,p.y+H/2,p.z).addScaledVector(tg,.12*dirSign);face.rotation.y=rot;grp.add(face);
            // wing walls into the hillside
            for(const sd of [1,-1]){const wall=new THREE.Mesh(new THREE.BoxGeometry(.12,H*.8,1.1),portalMat);const c=p.clone().addScaledVector(side,sd*(W/2+.1)).addScaledVector(tg,-.55*dirSign);wall.position.set(c.x,p.y+H*.4,c.z);wall.rotation.y=rot;grp.add(wall);}
          }
          tunnels++;tunnelKm+=(b-a)*.3;portals.push([xToLon(P[a].x),zToLat(P[a].z),L.id,+((b-a)*.3).toFixed(1)]);
        }
        i=k+1;
      }
      // cuttings: retaining walls on both sides where the hill stands 0.5 or more above the line
      for(let i=0;i<P.length;){
        if(ex[i]<.5||inT[i]){i++;continue;}let k=i;while(k+1<P.length&&ex[k+1]>=.5&&!inT[k+1])k++;
        if(k-i>=2){
          const seg=P.slice(i,k+1),hs=ex.slice(i,k+1).map((e,j)=>Math.min(.75,e*.35)*Math.min(1,j/2,(k-i-j)/2));
          for(const sd of [1,-1])grp.add(wallStrip(seg,sd*(L.w/2+.12),hs,wallMat));
          cutKm+=(k-i)*.3;
        }
        i=k+1;
      }
    }
    tunnelStats={tunnels,tunnelKm:+tunnelKm.toFixed(1),cutKm:+cutKm.toFixed(1),portals};
    if(tunnels){applyHeights();paint();}
  }
  // A road end that meets no road at its own level (an expressway stopping at a town where
  // the local roads run at ground level, for example) gets a slip road down or up to the
  // nearest road, so every road end joins the network.
  // Where an elevated grid expressway crosses a national highway, state road or corridor at
  // ground level, four ramps join the two: a diamond where the crossing road is a highway, and
  // a partial cloverleaf (two diagonal ramps, two loops) where it is a busier corridor or ring.
  function buildInterchanges(grp,hubs){
    const xs=roadPaths.filter(r=>r.cls==='xway'&&String(r.id).startsWith('grid-'));
    const locals=roadPaths.filter(r=>/^(nh|sx|corr|ring)$/.test(r.cls));
    const found=[];
    const walk=(pts,i,t,dist)=>{ // point `dist` km along a polyline from segment i at fraction t
      let p=pts[i].clone().lerp(pts[i+1],t);const dir=Math.sign(dist);let left=Math.abs(dist),j=dir>0?i+1:i;
      while(left>0&&j>=0&&j<pts.length){const q=pts[j],d=Math.hypot(q.x-p.x,q.z-p.z);if(d>=left){p=p.clone().lerp(q,left/d);left=0;break;}left-=d;p=q.clone();j+=dir;}
      return left>0?null:p;};
    for(const x of xs)for(let i=0;i<x.pts.length-1;i++){const a=x.pts[i],b=x.pts[i+1];
      for(const l of locals)for(let j=0;j<l.pts.length-1;j++){const c=l.pts[j],d=l.pts[j+1];
        const r1x=b.x-a.x,r1z=b.z-a.z,r2x=d.x-c.x,r2z=d.z-c.z,den=r1x*r2z-r1z*r2x;if(Math.abs(den)<1e-6)continue;
        const t=((c.x-a.x)*r2z-(c.z-a.z)*r2x)/den,u=((c.x-a.x)*r1z-(c.z-a.z)*r1x)/den;if(t<0||t>1||u<0||u>1)continue;
        const X=new THREE.Vector3(a.x+r1x*t,0,a.z+r1z*t),yx=a.y+(b.y-a.y)*t,yl=c.y+(d.y-c.y)*u;
        if(yx-yl<1.2)continue;
        const ang=Math.abs(r1x*r2x+r1z*r2z)/Math.hypot(r1x,r1z)/Math.hypot(r2x,r2z);if(ang>.6)continue; // too shallow a crossing for ramps
        if(hubs.some(hb=>Math.hypot(X.x-hb.c.x,X.z-hb.c.y)<hb.r+3.2))continue;
        if(found.some(f=>f.X.distanceTo(X)<9))continue;
        found.push({X,x,i,t,l,j,u,type:l.cls==='nh'||l.cls==='sx'?'diamond':'parclo'});}}
    const ramp=(A,c1,c2,B,k)=>{
      const curve=new THREE.CubicBezierCurve3(A,c1,c2,B),pts=curve.getSpacedPoints(Math.max(10,Math.ceil(curve.getLength()/.3)));
      pts.forEach((q,n)=>{const f=THREE.MathUtils.smoothstep(n/(pts.length-1),.08,.92);q.y=THREE.MathUtils.lerp(A.y,B.y,f);});
      pts[0].copy(A);pts[pts.length-1].copy(B);
      grp.add(roadStrip(pts,.55,rampTex(),2),skirts(pts,.55,.2,0xaebdb9),piers(pts,1.6,0xbdb8ad,.12));
      occupied.push({points:pts,radius:.6});
      roadPaths.push({id:k,name:'Interchange ramp',pts,width:.55,lanes:2,limit:1.2,cls:'ramp'});
    };
    found.slice(0,16).forEach((f,m)=>{
      const xa=f.x.pts[f.i],xb=f.x.pts[f.i+1],U=new THREE.Vector3(xb.x-xa.x,0,xb.z-xa.z).normalize(),N=new THREE.Vector3(-U.z,0,U.x);
      for(const sd of [1,-1])for(const dd of [1,-1]){
        const P=walk(f.x.pts,f.i,f.t,dd*4.2);if(!P)continue;
        const A=P.clone().addScaledVector(N,sd*.75);A.y=P.y;
        // the point on the crossing road, on this side of the expressway
        const l=f.l,lc=l.pts[f.j],ld=l.pts[f.j+1],V=new THREE.Vector3(ld.x-lc.x,0,ld.z-lc.z).normalize(),vs=Math.sign(V.dot(N))*sd||1;
        const loop=f.type==='parclo'&&sd<0;
        const B=walk(l.pts,f.j,f.u,vs*(loop?2.4:3.2));if(!B)continue;
        if(loop)ramp(A,A.clone().addScaledVector(U,dd*2.6),B.clone().addScaledVector(N,sd*3.0),B,'ic'+m+'-'+sd+dd);
        else ramp(A,A.clone().addScaledVector(U,-dd*1.6),B.clone().addScaledVector(U,dd*1.4),B,'ic'+m+'-'+sd+dd);
      }
      interchangeStats[f.type==='diamond'?'diamonds':'parclos']++;
      (interchangeStats.list||(interchangeStats.list=[])).push([f.type,+xToLon(f.X.x).toFixed(3),+zToLat(f.X.z).toFixed(3),f.l.name||f.l.id]);
    });
  }
  function connectLooseEnds(grp){
    const list=roadPaths.slice();
    const near=(p,self,maxD,maxDy)=>{
      let best=null;
      for(const o of list){if(o===self)continue;const q=o.pts;
        for(let i=0;i<q.length-1;i+=1){const a=q[i],b=q[i+1],vx=b.x-a.x,vz=b.z-a.z,L=vx*vx+vz*vz;
          const t=L?Math.max(0,Math.min(1,((p.x-a.x)*vx+(p.z-a.z)*vz)/L)):0,x=a.x+vx*t,z=a.z+vz*t,y=a.y+(b.y-a.y)*t,d=Math.hypot(x-p.x,z-p.z);
          if(d<maxD&&Math.abs(y-p.y)<maxDy&&(!best||d<best.d))best={d,q:new THREE.Vector3(x,y,z),o,dir:new THREE.Vector3(vx,0,vz).normalize()};}}
      return best;
    };
    for(const r of list){
      if(r.closed)continue;
      for(const k of [0,1]){
        const n=r.pts.length,p=k?r.pts[n-1]:r.pts[0];
        if(Math.abs(p.x)>W_KM/2-1.6||Math.abs(p.z)>H_KM/2-1.6)continue; // leaves the map
        {const nb=near(p,r,1.4,.9);if(nb){
          // the road stops a little short of the road it meets: pave the gap so the two join
          if(nb.d>.08&&!/^hub-/.test(nb.o.id)&&nb.o.cls!=='ramp'){const w=Math.min(r.width||1,1.4),pts=[p.clone(),p.clone().lerp(nb.q,.5),nb.q.clone()];
            grp.add(roadStrip(pts,w,r.tex||rampTex(),2),skirts(pts,w,.2,0xaebdb9));
            roadPaths.push({id:r.id+'-join'+k,name:r.name||'',pts,width:w,lanes:r.lanes||2,limit:r.limit||1.8,cls:r.cls==='xway'?'sx':(r.cls||'ramp')});
            (interchangeStats.list||(interchangeStats.list=[])).push(['joined',r.id,+nb.d.toFixed(2),nb.o.id]);}
          continue;}}
        if(parkings.some(pk=>pk.at.distanceTo(p)<1.5))continue; // ends at a car park
        const t=near(p,r,9,99);if(!t)continue;
        // ramp: leave along the road's own direction, then curve onto the target road
        const prev=k?r.pts[Math.max(0,n-4)]:r.pts[Math.min(n-1,3)],out=new THREE.Vector3(p.x-prev.x,0,p.z-prev.z).normalize();
        const span=Math.max(2.5,t.d*.6),c1=p.clone().addScaledVector(out,span*.5),c2=t.q.clone().addScaledVector(out,span*.25);
        const curve=new THREE.CubicBezierCurve3(p.clone(),c1,c2,t.q.clone()),pts=curve.getSpacedPoints(Math.max(8,Math.ceil(curve.getLength()/.35)));
        pts.forEach((q,i)=>{const f=THREE.MathUtils.smoothstep(i/(pts.length-1),.05,.95);q.y=THREE.MathUtils.lerp(p.y,t.q.y,f);});
        pts[0].copy(p);pts[pts.length-1].copy(t.q);
        const w=(r.lanes||2)>=6?1.5:1.0;
        grp.add(roadStrip(pts,w,rampTex(),2),skirts(pts,w,.2,0xaebdb9),piers(pts,1.8,0xbdb8ad,.13));
        occupied.push({points:pts,radius:.7});
        roadPaths.push({id:r.id+'-slip'+k,name:(r.name||'')+' slip road',pts,width:w,lanes:(r.lanes||2)>=6?4:2,limit:1.8,cls:'ramp'});
      }
    }
  }
  function buildNetwork(G,hub) {
    NET_ITEMS.forEach(it => {
      if (it.grid || !it.pts || it.pts.length < 2) return;
      const S = STYLE(it), grp = G(S.group);
      const isRail=S.group==='railnet';
      const level=deckLevel(it);
      if(hub&&it.id==='rp-hk'){localLine(grp,hub,false,it);return;}
      const pts=deckPath(it.pts,level);
      easeEnds(it,pts,level);
      if(isRail&&it.kind==='rail'&&it.status==='now')sharedKm+=shareDeck(pts,S.w);
      clearDecks(pts,it.id);if(level>=1)elevatedDecks.push({id:it.id,pts});
      if(it.ends)it.ends.forEach((e,k)=>{if(e.type==='dest')grp.add(terminus(it,pts,k,S));});

      grp.add(tagPick(roadStrip(pts, S.w, S.tex, S.tile), it));
      grp.add(skirts(pts,S.w,level<1?level+.12:.21,S.bank));
      grp.add(piers(pts,2.4,0xbcbcb3,isRail ? .12 : .15));
      if(!isRail)roadPaths.push({id:it.id,name:it.name,towns:(it.path||[]).filter(x=>typeof x==='string'),pts,width:S.w,lanes:S.lanes||it.lanes||2,cls:it.kind==='nh'?'nh':it.kind==='sx'?'sx':it.kind==='rural'?'rural':it.status==='build'?'build':it.kind,
        limit:it.kind==='sx'?2.6:it.kind==='nh'?2.3:it.kind==='rural'?1.5:it.kind==='ring'?2.1:2.4,closed:!it.ends,
        median:it.status==='build'?0:S.thin?.1:S.lanes===6?.31:+(S.w*.14).toFixed(3),grp});
      if(!isRail)gardenJob(roadPaths.at(-1));
      const trainsBefore=trains.length;
      if (NET_TRAINS[it.id]){
        addFreight(grp,pts,NET_TRAINS[it.id]);
        const train=trains.at(-1);
        train.lane=it.tracks>=2?(train.flat?-1:1)*S.w/4:0;

      }
      if (it.kind === 'rail' && it.status !== 'build') addCatenary(grp, pts, S.w);
      for(const [id,livery,side,cars] of IR_SERVICES)if(id===it.id)addIndianTrain(grp,pts,livery,it.tracks>=2?side*S.w/4:0,cars);
      if(isRail&&it.status!=='build'&&trains.length>trainsBefore)setupRailLine(grp,it,pts,S,trains.slice(trainsBefore));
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

  const ROAD_W = 3.4; // eight-lane expressway (4 + 4), as IRC:SP:99-2013 allows
  let _roadTex = null, _railTex = null, _rampTex = null;
  // Six-lane expressway cross-section in the proportions of IRC:SP:99-2013 section 2 (lanes, paved
  // shoulder, median edge strip and a landscaped central median), widened a little so the map's
  // vehicles fit their lanes. Across 128 px = ROAD_W: verge and barrier | shoulder | 3 lanes |
  // median | 3 lanes | shoulder | verge and barrier.
  function roadTex() {
    if (_roadTex) return _roadTex;
    // px across: verge 5 | shoulder 7 | 4 lanes x 16 | edge 2 | median 28 | edge 2 | 4 lanes | shoulder | verge = 184
    const W = 184, c = document.createElement('canvas'); c.width = W; c.height = 512; const g = c.getContext('2d');
    g.fillStyle = '#303236'; g.fillRect(0, 0, W, 512);
    for (let i = 0; i < 4200; i++) { const v = 36 + Math.random() * 42; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(Math.random() * W, Math.random() * 512, 1.5, 1.5); }
    const side = (x0, dir) => { // x0 = outer edge, dir = +1 from the left edge inwards, -1 from the right
      const X = (o, w) => dir > 0 ? x0 + o : x0 - o - w;
      g.fillStyle = '#6f8f55'; g.fillRect(X(0, 4), 0, 4, 512);                  // grass verge
      g.fillStyle = '#c3c6c9'; g.fillRect(X(4, 1), 0, 1, 512);                  // crash barrier
      g.fillStyle = '#67655f'; g.fillRect(X(5, 7), 0, 7, 512);                  // paved shoulder
      g.fillStyle = '#f4f1e6'; g.fillRect(X(12, 1.5), 0, 1.5, 512);             // edge line
      for (let k = 1; k < 4; k++) for (let y = 0; y < 512; y += 128) g.fillRect(X(12 + k * 16, 1.5), y, 1.5, 48); // lane dashes 3:5
      g.fillStyle = '#e8c547'; g.fillRect(X(76, 1.5), 0, 1.5, 512);             // median edge line
    };
    side(0, 1); side(W, -1);
    g.fillStyle = '#4f7a3a'; g.fillRect(78, 0, 28, 512);                        // landscaped median
    for (let i = 0; i < 600; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(30,70,25,.5)' : 'rgba(120,170,80,.4)'; g.fillRect(78 + Math.random() * 28, Math.random() * 512, 2, 2); }
    g.fillStyle = '#c9c6bd'; g.fillRect(78, 0, 1, 512); g.fillRect(105, 0, 1, 512); // median barriers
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
  const _stripMats = new Map(), _skirtMats = new Map();
  function roadStrip(pts, width, tex, tileKm) {
    const { L, R, len } = stripFrame(pts, width), n = pts.length;
    const p = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
    for (let i = 0; i < n; i++) {
      p.set([L[i].x, L[i].y, L[i].z, R[i].x, R[i].y, R[i].z], i * 6);
      uv.set([0, len[i] / tileKm, 1, len[i] / tileKm], i * 4);
      if (i < n - 1) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const key = tex ? tex.uuid : 'plain';
    if (!_stripMats.has(key)) _stripMats.set(key, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    return new THREE.Mesh(g, _stripMats.get(key)); // shared, so strips on one layer can be merged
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
    if (!_skirtMats.has(color)) _skirtMats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide }));
    return new THREE.Mesh(g, _skirtMats.get(color));
  }
  // Resolve supports after all the decks exist. Across a shared corridor,
  // a portal frame straddles the lower lanes instead of a post in traffic.
  // Every two-way road is a pair of one-way carriageways with a small garden between them:
  // a raised kerbed strip of grass with clipped bushes and flowering shrubs. The strip opens
  // wherever another road meets or crosses at the same level, so junctions stay passable.
  function gardenTex(){return canvasTex('garden',64,128,(g,w,hh)=>{
    g.fillStyle='#5b8a3c';g.fillRect(0,0,w,hh);
    for(let i=0;i<900;i++){const v=Math.random();g.fillStyle=v<.5?'rgba(40,90,30,.45)':'rgba(140,190,90,.35)';g.fillRect(Math.random()*w,Math.random()*hh,2,2);}
    g.fillStyle='#3f6e2c';g.fillRect(w*.3,0,w*.4,hh);
    for(let i=0;i<60;i++){g.fillStyle=['#e85d8a','#f4c542','#f7f2e8','#c33b2f'][i%4];g.fillRect(w*.3+Math.random()*w*.4,Math.random()*hh,2,2);}
    g.fillStyle='#d9d3c3';g.fillRect(0,0,3,hh);g.fillRect(w-3,0,3,hh);
  });}
  let _hedgeMat=null,gardenStripMat=null;
  function hedgeMat(){return _hedgeMat||(_hedgeMat=new THREE.MeshStandardMaterial({color:0x2f6a29,roughness:.95,polygonOffset:true,polygonOffsetFactor:-6}));}
  function gardenJob(rp){
    if(!rp||!(rp.median>0)||!rp.grp)return;
    supportJobs.push(()=>{
      if(!gardenHash){gardenHash=new Map();
        for(const r of roadPaths)for(const q of r.pts){const k=Math.floor(q.x/2)*4096+Math.floor(q.z/2);if(!gardenHash.has(k))gardenHash.set(k,[]);gardenHash.get(k).push({q,r});}}
      const w=rp.median,pts=rp.pts,n=pts.length;
      const gap=pts.map(p=>{const cx=Math.floor(p.x/2),cz=Math.floor(p.z/2);
        for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const l=gardenHash.get((cx+a)*4096+cz+b);if(!l)continue;
          for(const {q,r} of l){if(r===rp||r.cls==='street')continue;if(Math.abs(q.y-p.y)>.35)continue;
            if(Math.hypot(q.x-p.x,q.z-p.z)<r.width/2+w/2+.25)return true;}}
        return false;});
      // open the strip a little beyond each junction, and at the open ends of the road
      const open=gap.slice();for(let i=0;i<n;i++)if(gap[i])for(let d=-2;d<=2;d++)if(i+d>=0&&i+d<n)open[i+d]=true;
      if(!rp.closed){open[0]=open[n-1]=true;}
      const runs=[];let cur=[];
      for(let i=0;i<n;i++){if(open[i]){if(cur.length>2)runs.push(cur);cur=[];}else cur.push(pts[i].clone().setY(pts[i].y+.03));}
      if(cur.length>2)runs.push(cur);
      if(!runs.length)return;
      const g=new THREE.Group();g.name='garden';
      const bushes=[],flowers=[],lamps=[];
      for(const run of runs){
        if(rp.cls==='xway'){let a2=0;for(let i=1;i<run.length-1;i++){a2+=run[i].distanceTo(run[i-1]);if(a2<1.1)continue;a2=0;lamps.push([run[i],Math.atan2(run[i+1].x-run[i-1].x,run[i+1].z-run[i-1].z)]);}}
        const strip=roadStrip(run,w,gardenTex(),.8);strip.material=gardenStripMat||(gardenStripMat=new THREE.MeshStandardMaterial({map:gardenTex(),roughness:.9,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4}));strip.receiveShadow=true;g.add(strip);
        g.add(skirts(run,w,.045,0xd9d3c3));
        // a clipped hedge down the middle, with small shrubs on either side of it
        const top=run.map(q=>q.clone().setY(q.y+.05)),hedge=roadStrip(top,w*.3,null,1);hedge.material=hedgeMat();g.add(hedge,skirts(top,w*.3,.05,0x2f5a26));
        let acc=0,k=0;
        for(let i=1;i<run.length-1;i++){acc+=run[i].distanceTo(run[i-1]);if(acc<.16)continue;acc=0;k++;
          const q=run[i],nx=-(run[i+1].z-run[i-1].z),nz=run[i+1].x-run[i-1].x,nl=Math.hypot(nx,nz)||1,off=(k%2?1:-1)*w*.32;
          (k%4===0?flowers:bushes).push(new THREE.Vector3(q.x+nx/nl*off,q.y,q.z+nz/nl*off));}
      }
      const o=new THREE.Object3D(),col=new THREE.Color();
      const make=(list,geo,mat,tint)=>{if(!list.length)return;const m=new THREE.InstancedMesh(geo,mat,list.length);
        list.forEach((p,i)=>{const s=.75+Math.random()*.5;o.position.set(p.x,p.y,p.z);o.rotation.set(0,Math.random()*6.28,0);o.scale.set(s,s*(.8+Math.random()*.4),s);o.updateMatrix();m.setMatrixAt(i,o.matrix);m.setColorAt(i,col.setHex(tint()));});
        m.castShadow=true;g.add(m);};
      const bushGeo=new THREE.IcosahedronGeometry(w*.11,1);bushGeo.scale(1,.8,1);bushGeo.translate(0,w*.07,0);
      make(bushes,bushGeo,new THREE.MeshStandardMaterial({roughness:.9,flatShading:false}),()=>[0x2f6b2a,0x3c7d32,0x2a5e27,0x467f36][Math.random()*4|0]);
      const flowerGeo=new THREE.IcosahedronGeometry(w*.09,1);flowerGeo.translate(0,w*.07,0);
      make(flowers,flowerGeo,new THREE.MeshStandardMaterial({roughness:.8}),()=>[0xe0568a,0xf2c23c,0xf3efe4,0xd2452f,0x9b59c9][Math.random()*5|0]);
      if(lamps.length){ // twin-arm median lighting columns
        const parts=[new THREE.CylinderGeometry(.011,.016,.62,6).translate(0,.31,0),new THREE.BoxGeometry(.5,.014,.014).translate(0,.62,0),
          new THREE.BoxGeometry(.07,.02,.035).translate(.24,.605,0),new THREE.BoxGeometry(.07,.02,.035).translate(-.24,.605,0)];
        const geo=mergeGeometries(parts.map(q=>q.index?q.toNonIndexed():q));
        const m=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({color:0x9aa1a8,metalness:.6,roughness:.4}),lamps.length);
        lamps.forEach(([p,yaw],i)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(0,yaw,0);o.scale.set(1,1,1);o.updateMatrix();m.setMatrixAt(i,o.matrix);});
        m.castShadow=true;g.add(m);
        // lamp heads that glow after dark, and the pools of light they throw on each carriageway
        const heads=new THREE.InstancedMesh(new THREE.BoxGeometry(.06,.008,.028),medianLampMat(),lamps.length*2);
        const pools=new THREE.InstancedMesh(poolGeo(),poolMat(),lamps.length*2);let hi=0;
        const halfRoad=rp.width/2;
        for(const [p,yaw] of lamps){for(const sx of [-1,1]){
          o.position.set(p.x,p.y,p.z);o.rotation.set(0,yaw,0);o.scale.set(1,1,1);o.translateX(sx*.24);o.translateY(.593);o.updateMatrix();heads.setMatrixAt(hi,o.matrix);
          o.position.set(p.x,p.y,p.z);o.translateX(sx*(w/2+(halfRoad-w/2)*.5));o.translateY(.014);o.scale.set((halfRoad-w/2)*.6,1,.42);o.updateMatrix();pools.setMatrixAt(hi,o.matrix);hi++;}}
        pools.visible=(()=>{try{return DAY[dayKey].night;}catch(e){return false;}})();if(_medLamp&&pools.visible)_medLamp.emissiveIntensity=2.4;pools.renderOrder=3;poolMeshes.push(pools);g.add(heads,pools);
      }
      if(rp.cls==='xway'){ // overhead sign gantries across both carriageways, about every 14 km
        const W2=rp.width/2+.08,steel=gantryMat(),board=gantryBoard(rp);
        for(const run of runs){let a3=7;for(let i=1;i<run.length-1;i++){a3+=run[i].distanceTo(run[i-1]);if(a3<14)continue;a3=0;
          const p=run[i],yaw=Math.atan2(run[i+1].x-run[i-1].x,run[i+1].z-run[i-1].z),G=new THREE.Group();G.position.copy(p);G.rotation.y=yaw;
          for(const sx of [-1,1]){const post=new THREE.Mesh(new THREE.BoxGeometry(.05,.95,.05),steel);post.position.set(sx*W2,.475,0);G.add(post);}
          const beam=new THREE.Mesh(new THREE.BoxGeometry(W2*2,.06,.08),steel);beam.position.set(0,.93,0);G.add(beam);
          for(const sx of [-1,1]){const b=new THREE.Mesh(new THREE.PlaneGeometry(1.25,.34),board);b.position.set(sx*(w/2+.68),.74,-sx*.045);b.rotation.y=sx>0?Math.PI:0;G.add(b);const back=new THREE.Mesh(new THREE.BoxGeometry(1.27,.36,.02),steel);back.position.set(sx*(w/2+.68),.74,-sx*.03);G.add(back);}
          G.updateMatrixWorld(true);for(const c of [...G.children]){c.applyMatrix4(G.matrix);g.add(c);}
        }}
      }
      rp.grp.add(g);
    });
  }
  let _gantryMat=null;const _boards=new Map();
  let _medLamp=null,_poolMat=null,_poolGeo=null;const poolMeshes=[];
  function medianLampMat(){return _medLamp||(_medLamp=new THREE.MeshStandardMaterial({color:0xfff2c9,emissive:0xffd27a,emissiveIntensity:0}));}
  function poolGeo(){if(!_poolGeo){_poolGeo=new THREE.PlaneGeometry(2,2);_poolGeo.rotateX(-Math.PI/2);}return _poolGeo;}
  function poolMat(){
    if(_poolMat)return _poolMat;
    const tex=canvasTex('lampPool',128,128,g=>{const gr=g.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,214,150,.85)');gr.addColorStop(.45,'rgba(255,196,120,.35)');gr.addColorStop(1,'rgba(255,180,100,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);},false);
    _poolMat=new THREE.MeshBasicMaterial({map:tex,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.34,polygonOffset:true,polygonOffsetFactor:-2});
    _poolMat.userData.glow=true;return _poolMat;
  }
  function gantryMat(){return _gantryMat||(_gantryMat=new THREE.MeshStandardMaterial({color:0x8e969c,metalness:.6,roughness:.4}));}
  function gantryBoard(rp){
    const label=(rp.name||'Expressway').replace(/ expressway$/,'');
    if(_boards.has(label))return _boards.get(label);
    const tex=canvasTex('gantry-'+label,512,140,g=>{g.fillStyle='#0e6b3a';g.fillRect(0,0,512,140);g.strokeStyle='#f4f4ee';g.lineWidth=5;g.strokeRect(6,6,500,128);
      g.fillStyle='#f4f4ee';g.font='bold 46px sans-serif';g.textBaseline='middle';g.fillText(label.slice(0,22),26,52);
      g.font='30px sans-serif';g.fillText('Expressway  ·  100',26,104);g.beginPath();g.arc(470,104,22,0,Math.PI*2);g.lineWidth=4;g.stroke();},false);
    const m=new THREE.MeshStandardMaterial({map:tex,roughness:.5,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:.12});_boards.set(label,m);return m;
  }
  // Viaduct supports: a single oval column with a hammerhead cap under the deck wherever the
  // ground is free. Where a lower road or water sits under the deck the pier slides along the
  // deck (up to about a kilometre) to the nearest free spot; a short straddle frame is used only
  // when that fails and the gap is narrow, otherwise the span is simply left longer.
  function piers(pts,everyKm,color,radius){
    const g=new THREE.Group();
    supportJobs.push(blocked=>{
      const singles=[],frames=[];
      const wetAt=(x,z)=>heightAt(x,z,channel)<2.9||heightAt(x,z,canalDistance)<1.75;
      const free=(q)=>!wetAt(q.x,q.z)&&!blocked(q.x,q.z,q.y,pts)&&q.y-heightAt(q.x,q.z)>.55;
      const yawAt=(k)=>{const a=pts[Math.max(0,k-1)],b=pts[Math.min(pts.length-1,k+1)];return Math.atan2(b.x-a.x,b.z-a.z);};
      let acc=0,since=0;
      for(let i=1;i<pts.length;i++){
        const step=pts[i].distanceTo(pts[i-1]);acc+=step;since+=step;
        if(acc<everyKm)continue;
        let done=false;
        // look for a free spot near this one, nearest first, up to ~1.1 km either way
        let dF=0,dB=0;
        for(let k=0;k<40&&!done;k++){
          const off=k===0?0:(k%2?Math.ceil(k/2):-Math.ceil(k/2)),j=i+off;
          if(j<1||j>=pts.length-1)continue;
          const d=Math.abs(off)*step; if(d>1.1)break;
          if(free(pts[j])){singles.push([pts[j],yawAt(j)]);done=true;}
        }
        if(!done){
          const p=pts[i],dir=p.clone().sub(pts[i-1]);dir.y=0;dir.normalize();
          for(const span of (radius<.14?[.55]:[.75])){
            const x=dir.z*span,z=-dir.x*span;
            const A=new THREE.Vector3(p.x+x,p.y,p.z+z),B=new THREE.Vector3(p.x-x,p.y,p.z-z);
            if(!free(A)||!free(B))continue;
            frames.push([p,span,Math.atan2(dir.x,dir.z)]);done=true;break;
          }
        }
        if(done){acc=0;since=0;}
        else if(since>everyKm*3.2){acc=everyKm*.6;} // keep trying a little further on
      }
      const o=new THREE.Object3D();
      const mat=new THREE.MeshStandardMaterial({color,roughness:.82,metalness:.02});
      const colGeo=new THREE.CylinderGeometry(radius*.92,radius*1.18,1,14,1);colGeo.scale(1.55,1,1);
      const capGeo=(()=>{ // hammerhead: wide at the top, tapering underneath
        const w=1,h=.2,sh=new THREE.Shape();sh.moveTo(-w/2,0);sh.lineTo(w/2,0);sh.lineTo(w/2,-h*.45);sh.lineTo(w*.22,-h);sh.lineTo(-w*.22,-h);sh.lineTo(-w/2,-h*.45);sh.closePath();
        const e=new THREE.ExtrudeGeometry(sh,{depth:1,bevelEnabled:false});e.translate(0,0,-.5);return e;})();
      const cols=[],caps=[];
      const post=(x,z,top,yaw)=>{const base=heightAt(x,z)-.14;if(top>base)cols.push([x,(base+top)/2,z,top-base,yaw]);};
      for(const [p,yaw] of singles){
        post(p.x,p.z,p.y-.34,yaw);
        caps.push([p.x,p.y-.16,p.z,yaw,Math.max(radius*5.2,.42),radius*2.2]);
      }
      for(const [p,span,yaw] of frames){
        const x=Math.cos(yaw)*span,z=-Math.sin(yaw)*span;
        post(p.x+x,p.z+z,p.y-.34,yaw);post(p.x-x,p.z-z,p.y-.34,yaw);
        caps.push([p.x,p.y-.16,p.z,yaw,span*2+radius*3,radius*2.2]);
      }
      if(cols.length){
        const posts=new THREE.InstancedMesh(colGeo,mat,cols.length);
        cols.forEach(([x,y,z,h,yaw],i)=>{o.position.set(x,y,z);o.rotation.set(0,yaw,0);o.scale.set(1,h,1);o.updateMatrix();posts.setMatrixAt(i,o.matrix);});
        posts.castShadow=posts.receiveShadow=true;g.add(posts);
      }
      if(caps.length){
        const beams=new THREE.InstancedMesh(capGeo,mat,caps.length);
        caps.forEach(([x,y,z,yaw,w,d],i)=>{o.position.set(x,y,z);o.rotation.set(0,yaw,0);o.scale.set(w,1,d);o.updateMatrix();beams.setMatrixAt(i,o.matrix);});
        beams.castShadow=beams.receiveShadow=true;g.add(beams);
      }
    });
    return g;
  }
  /* Expressway-to-expressway junctions at the hubs, built as the system interchanges described in
   * Wikipedia's "Interchange (road)" and "Cloverleaf interchange" articles and listed in India's
   * expressway manual (IRC:SP:99-2013, section 3): no roundabout, no crossing at grade.
   *  - two expressways crossing: a cloverleaf. One road passes over the other; each corner has a
   *    270° loop ramp for one turn and an outer slip ramp, outside the loop, for the other.
   *  - one expressway ending on another: a trumpet. The stem splits into a direct ramp and a
   *    loop ramp that climbs over the direct ramp.
   *  - one expressway simply passing through: the two halves are joined.
   * Anything else keeps the roundabout. The arms of the expressways stay exactly where they were;
   * only the junction inside the hub circle changes. */
  // Draw calls, not triangles, were what held the frame rate down (about 3,600 a frame). Every
  // small fixed part (sign posts, station pieces, kerbs, garden strips) was its own mesh. After the
  // map is built, the fixed parts of each layer that share a material are merged into one mesh, so
  // the layer switches still work. Moving things (trains, aircraft, vehicles), anything that can be
  // clicked, and named models are left alone.
  function batchStatic(){
    const PRIM=new Set(['BoxGeometry','CircleGeometry','PlaneGeometry','CylinderGeometry','ConeGeometry','SphereGeometry','ExtrudeGeometry','ShapeGeometry','TorusGeometry','CapsuleGeometry','IcosahedronGeometry','RingGeometry','BufferGeometry']);
    const pick=new Set(pickables);
    for(const grp of Object.values(groups)){
      if(!grp||grp===groups.traffic||grp===groups.flights)continue;
      grp.updateMatrixWorld(true);
      const inv=new THREE.Matrix4().copy(grp.matrixWorld).invert();
      const buckets=new Map();
      grp.traverse(o=>{
        if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||Array.isArray(o.material)||!PRIM.has(o.geometry.type))return;
        if(pick.has(o)||Object.keys(o.userData).length||!o.visible)return;
        for(let q=o.parent;q&&q!==grp;q=q.parent){if(!q.visible||pick.has(q)||q.userData.item||(q.name&&q.name!=='garden'))return;}
        const geo=o.geometry;if(!geo.attributes.position||!geo.attributes.normal)return;
        if(geo.type==='BufferGeometry'&&o.material.map&&!geo.attributes.uv)return;
        const sig=Object.keys(geo.attributes).sort().map(k=>k+geo.attributes[k].itemSize).join(',');
        const key=o.material.uuid+'|'+sig+'|'+(o.castShadow?1:0)+(o.receiveShadow?1:0)+'|'+o.renderOrder;
        if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(o);
      });
      for(const list of buckets.values()){
        if(list.length<3)continue;
        const geos=[];
        for(const o of list){const g2=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
          for(const k of Object.keys(g2.morphAttributes||{}))delete g2.morphAttributes[k];g2.groups=[];
          g2.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld));geos.push(g2);}
        let merged=null;try{merged=mergeGeometries(geos,false);}catch(e){merged=null;}
        geos.forEach(g2=>g2.dispose());
        if(!merged)continue;
        const m=new THREE.Mesh(merged,list[0].material);m.castShadow=list[0].castShadow;m.receiveShadow=list[0].receiveShadow;m.renderOrder=list[0].renderOrder;m.frustumCulled=true;
        for(const o of list)o.parent.remove(o);
        grp.add(m);batchStats.before+=list.length;batchStats.after++;
      }
    }
  }
  function planHub(hb,legs){
    if(!legs.length)return null;
    const C=new THREE.Vector3(hb.c.x,0,hb.c.y);
    legs.forEach(l=>{l.dir=new THREE.Vector3(l.pt.x-C.x,0,l.pt.z-C.z).normalize();});
    const byName=new Map();legs.forEach(l=>{if(!byName.has(l.name))byName.set(l.name,[]);byName.get(l.name).push(l);});
    const throughs=[],ends=[];
    for(const [,ls] of byName){if(ls.length===2)throughs.push(ls);else ends.push(...ls);}
    if(!throughs.length&&ends.length===2){throughs.push([ends[0],ends[1]]);ends.length=0;} // two arms: one road bending through
    if(ends.length>=2){let best=null;for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){const d=ends[i].dir.dot(ends[j].dir);if(!best||d<best.d)best={d,i,j};}
      if(best.d<-.5){throughs.push([ends[best.i],ends[best.j]]);ends.splice(best.j,1);ends.splice(best.i,1);}}
    const kind=throughs.length===2&&!ends.length?'clover':throughs.length===1&&ends.length===1?'trumpet':throughs.length===1&&!ends.length?'through':null;
    if(!kind){(interchangeStats.list||(interchangeStats.list=[])).push(['kept',hb.name,legs.map(l=>l.name)]);return null;}
    // join each through pair with a smooth connector across the hub
    for(const [l1,l2] of throughs){
      const A=l1.pt,B=l2.pt,a1=l1.piece.pts,b1=l2.piece.pts;
      // heading into the hub at each arm's end, measured over the last ~1.5 km of the arm so a
      // short last segment can't tip it (an 'a' end heads from pts[k] toward pts[0])
      const head=(arr,end,P)=>{let q=null,dd=0;const seq=end==='b'?arr.slice().reverse():arr;for(let i=1;i<seq.length;i++){q=seq[i];dd=P.distanceTo(q);if(dd>1.5)break;}return P.clone().sub(q).setY(0).normalize();};
      const ta=head(a1,l1.end,A),tb=head(b1,l2.end,B);
      const span=A.distanceTo(B);
      const curve=new THREE.CubicBezierCurve3(A.clone(),A.clone().addScaledVector(ta,span*.38),B.clone().addScaledVector(tb,span*.38),B.clone());
      const n=Math.max(8,Math.ceil(curve.getLength()/.25)),pts=curve.getSpacedPoints(n);
      pts.forEach((p,i)=>{p.y=THREE.MathUtils.lerp(A.y,B.y,i/n);});pts[0]=A;pts[pts.length-1]=B;
      const conn={from:l1.piece,pts};
      l1.piece.links[l1.end]={piece:l2.piece,end:l2.end,conn};l2.piece.links[l2.end]={piece:l1.piece,end:l1.end,conn};
    }
    const plan={hb,C,kind,throughs,ends};
    if(kind==='clover'){plan.lift=1.35;plan.liftRef=throughs[1][0].pt;}
    if(kind==='through')interchangeStats.throughs++;
    return plan;
  }
  function buildHubRamps(gE,plan,chains){
    const {hb,C,kind}=plan,halfW=ROAD_W/2;
    if(kind==='through')return;
    const chainOf=l=>chains.find(c=>c.pts.includes(l.pt));
    const sample=(curve,step=.25)=>{const n=Math.max(8,Math.ceil(curve.getLength()/step));return curve.getSpacedPoints(n);};
    function heightOn(road,p){let best=null;for(const q of road){const d=(q.x-p.x)**2+(q.z-p.z)**2;if(!best||d<best.d)best={d,y:q.y};}return best?best.y:deckHeight(p.x,p.z,2.46);}
    // Drop points that step backwards or sit on top of each other (where an offset line folds
    // at a tight bend, or a spline overshoots), then resample evenly so the ramp has no kinks.
    function cleanPath(pts,maxTurn=70,step=.25){
      const keep=[pts[0]];
      for(let i=1;i<pts.length;i++){const q=pts[i],a=keep.at(-1),dx=q.x-a.x,dz=q.z-a.z,l=Math.hypot(dx,dz);
        if(l<step*.4&&i<pts.length-1)continue;
        if(keep.length>1){const b=keep.at(-2),ex=a.x-b.x,ez=a.z-b.z,le=Math.hypot(ex,ez)||1;
          if((dx*ex+dz*ez)/(l*le)<Math.cos(maxTurn*Math.PI/180)){if(i===pts.length-1){keep[keep.length-1]=q;}continue;}}
        keep.push(q);}
      if(keep.length<3)return pts;
      const out=sample(new THREE.CatmullRomCurve3(keep,false,'centripetal'),step);
      out[0].copy(pts[0]);out[out.length-1].copy(pts.at(-1));return out;
    }
    function ramp(pts,id,hump=0){
      pts=cleanPath(pts);
      for(let it=0;it<4;it++){const c=pts.map(q=>q.clone());for(let i=2;i<pts.length-2;i++){pts[i].x=.25*c[i-1].x+.5*c[i].x+.25*c[i+1].x;pts[i].z=.25*c[i-1].z+.5*c[i].z+.25*c[i+1].z;}}
      const y0=pts[0].y,y1=pts.at(-1).y;
      pts.forEach((p,i)=>{const t=i/(pts.length-1);p.y=THREE.MathUtils.lerp(y0,y1,t)+hump*Math.sin(Math.PI*t);});
      gE.add(roadStrip(pts,.55,rampTex(),2),skirts(pts,.55,.2,0xaebdb9),piers(pts,1.7,0xbdb8ad,.11));
      occupied.push({points:pts,radius:.6});
      roadPaths.push({id:'hub-'+hb.name+'-'+id,name:(hb.name==='Hirakhand City'?'Hirakhand Central':hb.name)+' interchange ramp',pts,width:.55,lanes:2,limit:1.3,cls:'ramp'});
    }
    const side=(h,toward)=>{const n=new THREE.Vector3(-h.z,0,h.x);return n.dot(toward)>=0?n:n.negate();};
    const onRoad=(road,h,d,n)=>{const p=C.clone().addScaledVector(h,d).addScaledVector(n,halfW*.55);p.y=heightOn(road,p);return p;};
    const par=(road,h,n,d)=>{const p=C.clone().addScaledVector(h,d).addScaledVector(n,halfW+1.2);p.y=heightOn(road,p);return p;};
    const rot=(v,a)=>new THREE.Vector3(v.x*Math.cos(a)-v.z*Math.sin(a),0,v.x*Math.sin(a)+v.z*Math.cos(a));
    if(kind==='clover'){
      const [P,Q]=plan.throughs,rA=chainOf(P[0]).pts,rB=chainOf(Q[0]).pts;
      const axes=[{h:P[0].dir,r:rA},{h:P[1].dir,r:rA},{h:Q[0].dir,r:rB},{h:Q[1].dir,r:rB}];
      axes.forEach(a=>a.ang=Math.atan2(a.h.z,a.h.x));axes.sort((a,b)=>a.ang-b.ang);
      const R=2.3,gap=1.2,CDO=halfW+.55,reach=15;
      // Collector-distributor roads, as TxDOT's Roadway Design Manual (section 15-3) asks of
      // cloverleafs: on each side of each road a separate two-lane road beside the main lanes
      // collects and distributes the ramp traffic, so the weaving between loops happens off the
      // expressway. Each leaves the main lanes before the interchange and rejoins after it.
      const cd=new Map();
      for(const road of [rA,rB])for(const sgnSide of [1,-1]){
        const idx=[];road.forEach((q,i)=>{if(Math.hypot(q.x-C.x,q.z-C.z)<reach)idx.push(i);});
        if(idx.length<6)continue;const i0=idx[0],i1=idx[idx.length-1];
        const out=[];for(let i=i0;i<=i1;i++){const a=road[Math.max(0,i-1)],b=road[Math.min(road.length-1,i+1)],nx=-(b.z-a.z),nz=b.x-a.x,nl=Math.hypot(nx,nz)||1;
          const tt=Math.min(i-i0,i1-i)*.25,off=THREE.MathUtils.lerp(halfW*.55,CDO,THREE.MathUtils.smoothstep(tt,0,1.6));
          out.push(new THREE.Vector3(road[i].x+nx/nl*off*sgnSide,road[i].y,road[i].z+nz/nl*off*sgnSide));}
        {const c=cleanPath(out);out.length=0;out.push(...c);}
        const key=(road===rA?'A':'B')+sgnSide;cd.set(key,{pts:out,road,sgnSide});
        gE.add(roadStrip(out,.55,rampTex(),2),skirts(out,.55,.2,0xaebdb9));
        occupied.push({points:out,radius:.5});
        roadPaths.push({id:'hub-'+hb.name+'-cd'+key,name:(hb.name==='Hirakhand City'?'Hirakhand Central':hb.name)+' collector road',pts:out,width:.55,lanes:2,limit:1.5,cls:'ramp'});
      }
      // which collector road lies on side n of a road, and a point on it at distance d along axis h
      const cdOf=(road,n)=>{for(const [,c] of cd)if(c.road===road){const i=Math.floor(c.pts.length/2),q=c.pts[i],r=c.road.reduce((b,p)=>{const dd=(p.x-q.x)**2+(p.z-q.z)**2;return !b||dd<b.d?{d:dd,p}:b;},null).p;
          if((q.x-r.x)*n.x+(q.z-r.z)*n.z>0)return c;}return null;};
      const onCD=(road,h,d,n)=>{const c=cdOf(road,n),target=C.clone().addScaledVector(h,d).addScaledVector(n,CDO);if(!c)return onRoad(road,h,d,n);
        let best=null;for(const q of c.pts){const dd=(q.x-target.x)**2+(q.z-target.z)**2;if(!best||dd<best.d)best={d:dd,q};}return best.q.clone();};
      // Loops and outer ramps built on the real geometry: find where the two roads actually cross,
      // measure each arm's direction over 2-9 km from the crossing, and fit each loop as a circle
      // tangent to the two collector roads of its quadrant, so it leaves and rejoins them smoothly.
      let X=null,iA=0,iB=0;{let bd=1e9;for(let i=0;i<rA.length;i+=2)for(let j=0;j<rB.length;j+=2){const d=(rA[i].x-rB[j].x)**2+(rA[i].z-rB[j].z)**2;if(d<bd){bd=d;iA=i;iB=j;}}
        X=new THREE.Vector3((rA[iA].x+rB[iB].x)/2,0,(rA[iA].z+rB[iB].z)/2);}
      const arm=(road,i0,sg)=>{let acc=0,P2=null,P9=null;for(let i=i0+sg;i>=0&&i<road.length;i+=sg){acc+=Math.hypot(road[i].x-road[i-sg].x,road[i].z-road[i-sg].z);if(!P2&&acc>=2)P2=road[i];if(acc>=9){P9=road[i];break;}P9=road[i];}
        if(!P2||!P9||P2===P9)return null;const d=new THREE.Vector3(P9.x-P2.x,0,P9.z-P2.z).normalize();return {road,sg,dir:d,key:road===rA?'A':'B'};};
      const arms=[arm(rA,iA,1),arm(rA,iA,-1),arm(rB,iB,1),arm(rB,iB,-1)].filter(Boolean);
      arms.forEach(a=>a.ang=Math.atan2(a.dir.z,a.dir.x));arms.sort((p,q)=>p.ang-q.ang);
      const proj=(p,a)=>(p.x-X.x)*a.dir.x+(p.z-X.z)*a.dir.z;
      const cdFor=(a,toward)=>{const t=a.dir.clone().multiplyScalar(a.sg),nrm=new THREE.Vector3(-t.z,0,t.x);return cd.get(a.key+(nrm.dot(toward)>=0?1:-1));};
      const fitLine=(c,a)=>{const pts=c.pts.filter(q=>{const u=proj(q,a);return u>=1.5&&u<=6.5;});if(pts.length<4)return null;
        const p0=pts.reduce((b,q)=>proj(q,a)<proj(b,a)?q:b),p1=pts.reduce((b,q)=>proj(q,a)>proj(b,a)?q:b);
        return {p:new THREE.Vector3(p0.x,0,p0.z),d:new THREE.Vector3(p1.x-p0.x,0,p1.z-p0.z).normalize()};};
      const nearestOn=(c,T)=>{let best=null;for(const q of c.pts){const dd=(q.x-T.x)**2+(q.z-T.z)**2;if(!best||dd<best.d)best={d:dd,q};}return best;};
      const atProj=(c,a,u)=>{let best=null;for(const q of c.pts){const dd=Math.abs(proj(q,a)-u)+.5*Math.abs(((q.x-X.x)*-a.dir.z+(q.z-X.z)*a.dir.x))*0;if(!best||dd<best.d)best={d:dd,q};}return best&&best.d<.5?best.q:null;};
      for(let k=0;k<arms.length;k++){
        const a1=arms[k],a2=arms[(k+1)%arms.length];if(a1.road===a2.road)continue;
        const c1=cdFor(a1,a2.dir),c2=cdFor(a2,a1.dir);if(!c1||!c2)continue;
        const L1=fitLine(c1,a1),L2=fitLine(c2,a2);if(!L1||!L2)continue;
        // corner V where the two collector lines meet, then the tangent circle in the quadrant
        const den=L1.d.x*L2.d.z-L1.d.z*L2.d.x;if(Math.abs(den)<.05)continue;
        const w0x=L2.p.x-L1.p.x,w0z=L2.p.z-L1.p.z,t1=(w0x*L2.d.z-w0z*L2.d.x)/den;
        const V=L1.p.clone().addScaledVector(L1.d,t1);
        const th=Math.acos(THREE.MathUtils.clamp(L1.d.dot(L2.d),-1,1))/2,tl=R/Math.tan(th);
        const T1=V.clone().addScaledVector(L1.d,tl),T2=V.clone().addScaledVector(L2.d,tl);
        const n1=new THREE.Vector3(-L1.d.z,0,L1.d.x);if(n1.dot(L2.d)<0)n1.negate();
        const O=T1.clone().addScaledVector(n1,R);
        const s1=nearestOn(c1,T1),s2=nearestOn(c2,T2);if(s1.d>.64||s2.d>.64){(interchangeStats.list||(interchangeStats.list=[])).push(['loop-skipped',hb.name,k]);continue;}
        const ph1=Math.atan2(T1.z-O.z,T1.x-O.x),ph2=Math.atan2(T2.z-O.z,T2.x-O.x);
        const sg=(-Math.sin(ph1)*L1.d.x+Math.cos(ph1)*L1.d.z)>0?1:-1;
        let sw=(ph2-ph1)*sg;sw=((sw%(Math.PI*2))+Math.PI*2)%(Math.PI*2);
        const nArc=Math.max(24,Math.ceil(sw*R/.22)),loop=[s1.q.clone()];
        for(let i=1;i<nArc;i++){const ph=ph1+sg*sw*i/nArc;loop.push(new THREE.Vector3(O.x+Math.cos(ph)*R,0,O.z+Math.sin(ph)*R));}
        loop.push(s2.q.clone());ramp(loop,'loop'+k);
        // outer ramp for the other turn, round the outside of the loop
        const u1=proj(T1,a1)+R+1.4,u2=proj(T2,a2)+R+1.4,Q1=atProj(c1,a1,u1),Q2=atProj(c2,a2,u2);
        if(!Q1||!Q2){(interchangeStats.list||(interchangeStats.list=[])).push(['slip-skipped',hb.name,k]);continue;}
        let kk=Q1.distanceTo(Q2)*.5,curve=null;
        for(let it=0;it<6;it++){curve=new THREE.CubicBezierCurve3(new THREE.Vector3(Q1.x,0,Q1.z),new THREE.Vector3(Q1.x,0,Q1.z).addScaledVector(L1.d,kk),new THREE.Vector3(Q2.x,0,Q2.z).addScaledVector(L2.d,kk),new THREE.Vector3(Q2.x,0,Q2.z));
          const sp=curve.getSpacedPoints(60);curve.clear=Math.min(...sp.map(q=>Math.hypot(q.x-O.x,q.z-O.z)))>=R+1;if(curve.clear)break;kk*=1.3;}
        if(!curve.clear){(interchangeStats.list||(interchangeStats.list=[])).push(['slip-skipped',hb.name,k]);continue;}
        const op=sample(curve,.25);op[0]=Q1.clone();op[op.length-1]=Q2.clone();ramp(op,'slip'+k);
      }
      interchangeStats.cloverleafs++;(interchangeStats.list||(interchangeStats.list=[])).push(['cloverleaf',hb.name]);return;
    }
    // trumpet: the stem ends on the through road and splits into a direct ramp and a loop ramp
    const [T0,T1]=plan.throughs[0],stem=plan.ends[0],road=chainOf(T0).pts;
    const hS=stem.dir,E0=stem.pt.clone();
    const sideA=T0.dir.dot(hS)>T1.dir.dot(hS)?T0.dir:T1.dir,sideB=sideA===T0.dir?T1.dir:T0.dir;
    const nA=side(sideA,hS),nB=side(sideB,hS);
    const Jd=onRoad(road,sideA,halfW+5.5,nA),Jl=onRoad(road,sideB,halfW+3.5,nB);
    const K=C.clone().addScaledVector(hS,halfW+2.0);K.y=E0.y;
    const d1=sample(new THREE.CatmullRomCurve3([E0,K.clone().lerp(E0,.5),C.clone().addScaledVector(hS,halfW+1.0).addScaledVector(sideA,1.2),Jd],false,'centripetal'));d1[0].copy(E0);d1[d1.length-1].copy(Jd);ramp(d1,'direct');
    const bis=hS.clone().add(sideA).normalize(),R=2.1,O=C.clone().addScaledVector(bis,(halfW+.35+R)/Math.max(Math.sin(Math.acos(THREE.MathUtils.clamp(hS.dot(sideA),-1,1))/2),.35));
    const ring=[];for(let i=0;i<=24;i++){const a=Math.atan2(bis.z,bis.x)+Math.PI*.75-Math.PI*1.5*i/24;ring.push(new THREE.Vector3(O.x+Math.cos(a)*R,0,O.z+Math.sin(a)*R));}
    const d2=sample(new THREE.CatmullRomCurve3([E0,K,...ring,C.clone().addScaledVector(sideB,halfW+.6).addScaledVector(hS,halfW+.3),Jl],false,'centripetal'),.2);d2[0].copy(E0);d2[d2.length-1].copy(Jl);ramp(d2,'loop',1.35);
    interchangeStats.trumpets++;(interchangeStats.list||(interchangeStats.list=[])).push(['trumpet',hb.name]);
  }
  function interchange([lo,la],k=1){
    const g=new THREE.Group(),pts=[];
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36,x=lonToX(lo)+Math.cos(a)*3.05*k,z=latToZ(la)+Math.sin(a)*3.05*k;
      pts.push(new THREE.Vector3(x,deckHeight(x,z,2.46),z));
    }
    occupied.push({points:pts,radius:1});
    const loop=[...pts,pts[0].clone()];
    g.add(roadStrip(loop,1.3,rampTex(),2),skirts(loop,1.3,.28,0xaebdb9),piers(loop,2.35,0xbdb8ad,.17));
    return {g,pts};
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
    // A station must not stand on top of a road interchange: slide it along its own line (same
    // alignment, same direction) to the nearest spot where its platforms clear every ramp and
    // collector road, trying a little further each way until it fits.
    const rampPts=[];for(const r of roadPaths)if(r.cls==='ramp'||/^hub-/.test(r.id))for(let i=0;i<r.pts.length;i+=2)rampPts.push(r.pts[i]);
    for(const site of sites){
      if(hub&&site.name==='Hirakhand City')continue;
      const L=(site.name==='Hirakhand City'?16:9.65)/2+.8,Wc=(site.name==='Hirakhand City'?2.35:1.22)+.9;
      const hits=sh=>{const a=site.center.clone().addScaledVector(site.axis,sh);let n=0;
        for(const q of rampPts){const dx=q.x-a.x,dz=q.z-a.z,u=dx*site.axis.x+dz*site.axis.z;if(Math.abs(u)>L)continue;if(Math.abs(dx*site.axis.z-dz*site.axis.x)<Wc)n++;}return n;};
      // at most 12 km along the line, so the station stays by its town; where no spot is fully
      // clear, take the one with the least ramp under it
      let best={sh:0,n:hits(0)};
      for(let k=1;k<=8&&best.n;k++)for(const sg of [1,-1]){const sh=sg*k*1.5,n=hits(sh);if(n<best.n)best={sh,n};}
      if(best.sh){site.center.addScaledVector(site.axis,best.sh);(interchangeStats.list||(interchangeStats.list=[])).push(['station-moved',site.name,best.sh,best.n]);}
    }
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

  /* ---------- bullet line termini: every end of a high-speed line runs on past the
   * station into a stabling yard with a maintenance depot, instead of stopping in the air.
   * Layout (in line direction): descending lead, ladder of points, six stabling roads,
   * a covered inspection shed over two roads, a wash plant, offices, fence and floodlights. */
  function depotFrame(pts,atEnd,second){
    const n=pts.length,end=(atEnd?pts[n-1]:pts[0]).clone(),prev=atEnd?pts[Math.max(0,n-7)]:pts[Math.min(n-1,6)];
    const dir=new THREE.Vector3(end.x-prev.x,0,end.z-prev.z).normalize(),side=new THREE.Vector3(-dir.z,0,dir.x);
    const T=6,sp=second?.62:.8,lead=5.2,fan=3.8,yard=9.6;
    const at=(x,z)=>new THREE.Vector3(end.x+side.x*x+dir.x*z,0,end.z+side.z*x+dir.z*z);
    return {end,dir,side,T,sp,lead,fan,yard,len:lead+fan+yard+1.5,half:(T-1)/2*sp+1.6,at};
  }
  function bulletDepot(group,pts,stationName,atEnd,second){
    const f=depotFrame(pts,atEnd,second),{T,sp,lead,fan,yard,at,dir}=f;
    const g=new THREE.Group();g.name='depot-'+stationName;group.add(g);
    const gy=(x,z)=>heightAt(x,z,grade)+.13;
    const deckY=f.end.y;
    const rot=Math.atan2(dir.x,dir.z);
    const mats=new Map(),M=c=>{if(!mats.has(c))mats.set(c,new THREE.MeshStandardMaterial({color:c,roughness:.62,metalness:.08}));return mats.get(c);};
    const boxAt=(x,z,w,h,l,c,lift=0)=>{const p=at(x,z),m=new THREE.Mesh(new THREE.BoxGeometry(w,h,l),M(c));m.position.set(p.x,gy(p.x,p.z)+lift+h/2,p.z);m.rotation.y=rot;m.castShadow=m.receiveShadow=true;g.add(m);return m;};
    // 1. lead track: the viaduct comes down to the yard
    const leadPts=[];
    for(let z=0;z<=lead+.01;z+=.35){
      const p=at(0,z),k=THREE.MathUtils.smoothstep(z,.6,lead-.6);
      p.y=THREE.MathUtils.lerp(deckY,gy(p.x,p.z),k);leadPts.push(p);
    }
    const w=second?.42:.55;
    g.add(roadStrip(leadPts,w,TEX.rail(1),1.2),skirts(leadPts,w,.25,second?0x7eacb2:0xd9d4ca),piers(leadPts,1.8,0xcfcac0,second?.09:.15));
    // 2. ground pad (ballast) and fence
    const padTex=canvasTex('depotPad',128,128,(c,W,H)=>grain(c,W,H,'#7d776c',2200,40));
    const padL=fan+yard+1.2,padW=(T-1)*sp+2.6,pc=at(0,lead+padL/2-.3);
    const pad=new THREE.Mesh(new THREE.BoxGeometry(padW,.08,padL),new THREE.MeshStandardMaterial({map:padTex,roughness:1}));
    pad.position.set(pc.x,gy(pc.x,pc.z)-.06,pc.z);pad.rotation.y=rot;pad.receiveShadow=true;g.add(pad);
    for(const s of [-1,1])boxAt(s*padW/2,lead+padL/2-.3,.03,.12,padL,0x9aa3a8);
    boxAt(0,lead+padL-.3,padW,.12,.03,0x9aa3a8);
    // 3. ladder and stabling roads
    const roads=[];
    for(let i=0;i<T;i++){
      const x=(i-(T-1)/2)*sp,curve=new THREE.CubicBezierCurve3(at(0,lead),at(0,lead+fan*.5),at(x,lead+fan*.5),at(x,lead+fan));
      const path=curve.getSpacedPoints(14);
      for(let z=lead+fan+.5;z<=lead+fan+yard+.01;z+=.5)path.push(at(x,z));
      for(const p of path)p.y=gy(p.x,p.z)+.02*i;
      g.add(roadStrip(path,.34,TEX.rail(1),1.2));
      roads.push(x);
      // buffer stop at the end of each road
      boxAt(x,lead+fan+yard+.15,.3,.14,.08,0xd23c2c);
      boxAt(x,lead+fan+yard+.2,.34,.03,.1,0xf2f2ee,.14);
    }
    occupied.push({points:[at(0,0),at(0,lead),at(0,lead+fan),at(0,lead+fan+yard)],radius:f.half});
    // 4. inspection and maintenance shed over the two outer roads
    const shedX=(roads[T-1]+roads[T-2])/2,shedW=sp*2+.5,shedZ=lead+fan+yard-3.4,shedL=5.6;
    for(const s of [-1,1])boxAt(shedX+s*shedW/2,shedZ,.06,.62,shedL,0xe9eef0);
    boxAt(shedX,shedZ+shedL/2,shedW,.62,.06,0xe9eef0);
    boxAt(shedX,shedZ,shedW,.05,shedL,0x3a5a72,.6);
    for(let j=0;j<6;j++){ // north-light roof: rows of sloped glazing
      const r=boxAt(shedX,shedZ-shedL/2+.47+j*.93,shedW-.04,.04,.6,0x86b6cf,.74);
      r.rotateX(.5);
      boxAt(shedX,shedZ-shedL/2+.2+j*.93,shedW-.04,.2,.05,0xf3f4f1,.66);
    }
    boxAt(shedX,shedZ-shedL/2-.02,shedW,.12,.06,0x1f6f8b,.5); // door header
    // depot sign on the shed gable
    const title=stationName.toUpperCase()+' HSR DEPOT';
    const sign=canvasTex('depotSign'+title,512,64,c=>{c.fillStyle='#1f6f8b';c.fillRect(0,0,512,64);c.fillStyle='#fff';c.font='bold 40px sans-serif';c.textAlign='center';c.fillText(title,256,46,496);},false);
    const sp2=at(shedX,shedZ-shedL/2-.06),pl=new THREE.Mesh(new THREE.PlaneGeometry(shedW*.9,.13),new THREE.MeshBasicMaterial({map:sign}));
    pl.position.set(sp2.x,gy(sp2.x,sp2.z)+.5,sp2.z);pl.rotation.y=rot+Math.PI;g.add(pl);
    // 5. wash plant gantries over road 0, offices, traction substation
    for(const z of [lead+fan+.9,lead+fan+1.5]){boxAt(roads[0]-.24,z,.05,.42,.05,0x5d7b8a);boxAt(roads[0]+.24,z,.05,.42,.05,0x5d7b8a);boxAt(roads[0],z,.52,.06,.18,0x2a8fc7,.38);}
    boxAt(-f.half+.55,lead+fan+2.2,.7,.5,1.4,0xf1e4c6);boxAt(-f.half+.55,lead+fan+2.2,.78,.05,1.48,0xa7472a,.5);
    boxAt(-f.half+.55,lead+fan+4.2,.55,.9,.55,0xe9eef0);boxAt(-f.half+.55,lead+fan+4.2,.66,.08,.66,0x1f6f8b,.9); // control tower
    for(let k=0;k<3;k++)boxAt(-f.half+.45,lead+fan+6+k*.5,.32,.28,.3,0x8d969c);
    // 6. floodlight masts
    for(const x of [-f.half+.25,f.half-.25])for(const z of [lead+fan+1,lead+fan+yard*.5,lead+fan+yard-.5]){
      boxAt(x,z,.03,1.05,.03,0x9aa3ad);
      const lamp=boxAt(x,z,.16,.05,.1,0xfff3c4,1.02);lamp.material=new THREE.MeshStandardMaterial({color:0xfff3c4,emissive:0xffe49a,emissiveIntensity:.7});
    }
    // 7. parked trainsets on four roads (one inside the shed)
    const parked=[[0,8],[1,8],[2,8],[T-1,8]];
    for(const [r,cars] of parked){
      const blue=!second&&r%2===1,start=lead+fan+yard-.7-(r===T-1?1.2:0);
      const pos=[];for(let i=0;i<cars;i++){const p=at(roads[r],start-i*1.02);p.y=gy(p.x,p.z)+.02*r;pos.push(p);}
      depotTrains.push({g,pos,dir:dir.clone().negate(),blue,second,cars});
    }
    placeDepotTrains();
  }
  const depotTrains=[];
  function placeDepotTrains(){
    loaded.then(()=>{
      for(const d of depotTrains.splice(0)){
        let top=d.g;while(top.parent)top=top.parent;
        if(released||top!==scene)continue;
        const id=d.blue?'blueBullet':'bullet',scale=new THREE.Vector3(.39,.44,1.01),o=new THREE.Object3D();
        const body=coaches(true,d.cars-2,d.blue,false,d.second);d.g.add(body);
        d.pos.forEach((p,i)=>{
          o.position.copy(p);o.lookAt(p.clone().add(d.dir));
          if(i===0||i===d.cars-1){
            if(!models.has(id))return;
            const cab=models.get(id).clone(),size=models.get(id).geometry.boundingBox.getSize(new THREE.Vector3());
            cab.scale.copy(scale).divide(size);cab.position.copy(o.position);cab.quaternion.copy(o.quaternion);
            if(i)cab.rotateY(Math.PI);d.g.add(cab);
          }else body.setMatrixAt(i-1,o.matrix.compose(o.position,o.quaternion,scale));
        });
        body.instanceMatrix.needsUpdate=true;
      }
    });
  }
  function buildLine(group,names,second,hub){
    const {pts,sites}=linePlan(names,second,hub);
    const height=second?6.8:4.45;
    for(const p of pts)p.y=deckHeight(p.x,p.z,height);
    clearDecks(pts,second?'western':'bullet'); // rise over interchange ramps that come too close below
    bulletPaths.push({pts,w:second?.55:1.25,second,sites});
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
    group.add(skirts(pts,second?.55:1.25,.32,second?0x7eacb2:0xd9d4ca),piers(pts,second?3.2:2.6,0xcfcac0,second?.1:.2));
    for(const atEnd of [false,true])bulletDepot(group,pts,sites[atEnd?sites.length-1:0].name,atEnd,second);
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
  // lane-based traffic (geomap-traffic.js): every road path drawn on the map is fed to it
  const roadPaths = [], parkings = [];
  let trafficSim = null, trafficCtx = null;
  const trafficReady = import(new URL('./geomap-traffic-next.js?v=' + Date.now(), import.meta.url).href);
  let TQ = (new URLSearchParams(location.hash.split('?')[1] || '').get('traffic')) || (matchMedia('(hover: none)').matches ? 'mobile' : 'medium');
  function applyLayers() {
    // The river camera looks under the stacked viaducts. Keep the ship in
    // sight without changing which layers the user selected for the map.
    for(const [key,g] of Object.entries(groups)){
      g.visible=!!layers[key];
      if(active!=='map'&&key==='districts')g.visible=false;
      if(active==='ship'||active==='tel')g.visible=['ferry','towns','rivers','monuments'].includes(key);
      if(active==='dam')g.visible=['monuments','rivers','ferry'].includes(key);
    }
    if(stage.classList.contains('krOn'))for(const [k,g] of Object.entries(groups))g.visible=['districts','rivers'].includes(k);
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
    // the district and state border ribbons are drawn wide to read from far away; close to the
    // ground they look like paper strips lying on the fields, so they fade out there
    if (groups.districts) groups.districts.visible = !!layers.districts && camDist > 45;
    const compact=!stage.classList.contains('gmExpanded');
    for (const it of labelItems) {
      if(compact&&!it.el.matches('.gmCap,.gmLabPlace,.gmCampus')&&
         !(camDist>230?it.el.matches('.gmLabDist'):it.el.matches('.gmLabTown'))){
        it.el.style.display='none';continue;
      }
      v3.set(lonToX(it.lon), yAt(it.lon, it.lat) + it.lift + lift(), latToZ(it.lat));
      // in close and driving views, names of places far beyond the horizon only crowd the sky
      if (camDist < 60 && Math.hypot(v3.x - camera.position.x, v3.z - camera.position.z) > 45) { it.el.style.display = 'none'; continue; }
      v3.project(camera);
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
    if(radar.enabled){radar.pick(e);return}
    { const rr=canvas.getBoundingClientRect(); if(pickMover(e.clientX-rr.left,e.clientY-rr.top))return; }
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
  // Every view that can be followed. The toolbar shows the primary ones; corridor, river and dam
  // choices sit in the small row that opens under the toolbar.
  const cameras=[
    ['map',T('Map','ନକ୍ସା')],['city',T('City','ସହର୍'),'routes'],['traffic',T('Traffic','ଗାଡ଼ି'),'traffic'],
    ['rail',T('Bullet','ବୁଲେଟ୍'),'rail'],['west',T('Nuapada','ନୂଆପଡ଼ା'),'rail'],['metro',T('Metro','ମେଟ୍ରୋ'),'railnet'],['local',T('Local','ରେଲ୍'),'railnet'],['air',T('Flight','ଉଡ଼ାନ୍'),'flights'],
    ['ship',T('Waterways','ଜଳପଥ'),'ferry'],['tel','Tel','ferry'],['dam',T('Dam','ବନ୍ଧ'),'monuments']
  ];
  const PRIMARY=['map','traffic','rail','livetrains','local','metro','air','ship'];
  const groupOf=k=>k==='west'?'rail':k==='tel'||k==='dam'?'ship':k==='city'?'traffic':k;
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
  const subBtn=(key,label)=>h('button',{type:'button','data-sub':key,'aria-pressed':'false',onclick:()=>key.startsWith('cam:')?trafficCam(key.slice(4)):follow(key)},label);
  const corridorRow=h('div',{class:'gmSubRow'},subBtn('rail',T('Bhawanipatna – Sundargarh','ଭବାନୀପାଟଣା – ସୁନ୍ଦରଗଡ଼')),subBtn('west',T('Nuapada – Rourkela','ନୂଆପଡ଼ା – ରାଉରକେଲା')));
  const waterRow=h('div',{class:'gmSubRow'},subBtn('ship',T('Mahanadi cruise','ମହାନଦୀ')),subBtn('tel',T('Tel cruise','ତେଲ୍')),subBtn('dam',T('Hirakud dam','ହୀରାକୁଦ ବନ୍ଧ')));
  const trafficRow=h('div',{class:'gmSubRow'},subBtn('cam:car',T('Follow a car','ଗାଡ଼ି ପଛେ')),subBtn('cam:highway',T('Highway','ରାଜପଥ')),subBtn('cam:driver',T('Driver view','ଚାଳକ')),subBtn('cam:bus',T('Bus','ବସ୍')),subBtn('cam:junction',T('Junction','ଛକ')),subBtn('city',T('Old flow view','ପୁରୁଣା')));
  trafficRow.lastChild.remove();
  railMenu.append(corridorRow,waterRow,trafficRow,stops,overhead);stage.append(railMenu);
  function trafficCam(mode){
    if(!layers.traffic)layerBox.children[layerDefs.findIndex(d=>d[0]==='traffic')].click();
    selectView('map','traffic');
    if(mode==='bus'){setCamera('car');const list=trafficSim?trafficSim.vehicles.filter(v=>v.state==='drive'&&/bus|coach|shuttle|school/.test(v.t.id)):[];camSubject=list[(Math.random()*list.length)|0]||camSubject;camMode='car';}
    else setCamera(mode);
    trafficRow.querySelectorAll('[data-sub]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sub==='cam:'+mode)));
    showFollow();
  }
  function selectView(key,shown=key){
    const grp=groupOf(shown);
    railMenu.hidden=!(railViews.includes(key)||grp==='ship'||grp==='traffic');
    corridorRow.hidden=grp!=='rail';waterRow.hidden=grp!=='ship';trafficRow.hidden=grp!=='traffic';overhead.hidden=grp==='ship'||grp==='traffic';
    railMenu.querySelectorAll('[data-sub]').forEach(b=>{if(!b.dataset.sub.startsWith('cam:'))b.setAttribute('aria-pressed',String(b.dataset.sub===key));});
    stops.hidden=key!=='rail'&&key!=='west';
    if(!stops.hidden){
      stops.replaceChildren(...(key==='rail'?BULLET:western).map(n=>h('option',{value:n,text:n==='Hirakhand City'?'Hirakhand Central':n})));
      stops.value=key==='west'?'Nuapada':'Hirakhand City';
    }
    active=key;
    if(key==='map'){sun.target.position.set(0,0,0);sun.position.copy(lightDir);}
    applyLayers();
    stage.classList.toggle('gmTracking',active!=='map');
    views.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===grp)));
    const on=views.querySelector('[data-view="'+grp+'"]');if(on&&views.scrollWidth>views.clientWidth)views.scrollTo({left:on.offsetLeft-views.clientWidth/2+on.offsetWidth/2,behavior:'smooth'});
    if(shown!=='traffic'&&camMode!=='orbit'&&key!=='map')setCamera('orbit');
  }
  function follow(key){
    clearInterval(touring);touring=null;anim=null;controls.autoRotate=false;
    card.hidden=true;setHi(-1);tools.children[1].setAttribute('aria-pressed','false');
    if(key==='livetrains'){radar.toggle(true);radar.setMode('live');return;}
    if(key==='traffic'){trafficCam('car');return;}
    if(camMode!=='orbit')setCamera('orbit');
    if(key==='map'){selectView('map');flyHome();return;}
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
  for(const key of PRIMARY){
    const label=key==='livetrains'?T('Live trains','ଲାଇଭ୍ ଟ୍ରେନ୍'):cameras.find(c=>c[0]===key)[1];
    views.appendChild(h('button',{type:'button','data-view':key,'aria-pressed':String(key==='map'),onclick:()=>follow(key)},label));
  }
  const pause=tool('M8 5v14M16 5v14',T('Pause simulation','ଥମାଅନ୍'),b=>{
    paused=!paused;b.setAttribute('aria-pressed',String(paused));
    const label=paused?T('Resume simulation','ଚଲାଅନ୍'):T('Pause simulation','ଥମାଅନ୍');
    b.title=label;b.setAttribute('aria-label',label);
    b.querySelector('path').setAttribute('d',paused?'M6 4l13 8-13 8z':'M8 5v14M16 5v14');
  });
  stage.appendChild(views);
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
    sun.target.position.copy(target);sun.position.copy(target).add(lightDir);shadowFollow=false;

  }

  /* resize + loop */
  function resize() { const w = canvas.clientWidth, hh = canvas.clientHeight; if (!w || !hh) return; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); if(composer)composer.setSize(w,hh); }
  /* shadows and night glow. Shadows switch on for close views (and every tracking view); the
     shadow box shrinks with the camera distance so a close look gets crisp shadows. Bloom runs only
     at evening and night, and only above the mobile and low quality levels. */
  let composer=null,bloomPass=null,shadowFollow=true,GQ=TQ==='mobile'||TQ==='low'?'basic':'standard';
  function shadowsFor(distance){
    const want=GQ!=='basic'&&!radar.enabled&&(active!=='map'||distance<(sun.castShadow?120:95));
    if(want!==sun.castShadow){sun.castShadow=renderer.shadowMap.enabled=want;if(!want&&active==='map'){sun.target.position.set(0,0,0);sun.position.copy(lightDir);}}
    if(!want)return;
    if(active==='map'||shadowFollow){sun.target.position.copy(controls.target);sun.position.copy(controls.target).add(lightDir);}
    shadowFollow=true;
    const half=clamp(distance*.5,4,31),c=sun.shadow.camera;
    if(Math.abs(half-c.right)>half*.12){c.left=c.bottom=-half;c.right=c.top=half;c.updateProjectionMatrix();}
    const size=GQ==='best'?2048:1024;
    if(sun.shadow.mapSize.x!==size){sun.shadow.mapSize.set(size,size);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}}
  }
  function glowOn(){return DAY[dayKey].night&&GQ!=='basic';}
  function drawFrame(){
    if(!glowOn()){renderer.render(scene,camera);return;}
    if(!composer){
      const rt=new THREE.WebGLRenderTarget(16,16,{type:THREE.HalfFloatType,samples:4});
      composer=new EffectComposer(renderer,rt);composer.addPass(new RenderPass(scene,camera));
      bloomPass=new UnrealBloomPass(new THREE.Vector2(256,256),.55,.45,.82);composer.addPass(bloomPass);composer.addPass(new OutputPass());
      composer.setPixelRatio(renderer.getPixelRatio());composer.setSize(canvas.clientWidth||16,canvas.clientHeight||16);
    }
    bloomPass.strength=dayKey==='night'?.62:.42;
    composer.render();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  let visible = true; const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(canvas);
  const clock = new THREE.Clock(), mo = new THREE.Object3D();
  let raf = 0;
  let lastRadarFrame=0;
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden){clock.getDelta();return;}
    const delta=clock.getDelta();
    if(!paused&&!loading.isConnected)simTime+=Math.min(delta,.3)*simSpeed;
    adaptResolution(delta);
    const t=simTime;
    if (anim) {
      const k = Math.min(1, (performance.now() - anim.t0) / anim.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      controls.target.lerpVectors(anim.fromT, anim.toT, e); camera.position.lerpVectors(anim.fromP, anim.toP, e);
      if (k >= 1) anim = null;
    }
    controls.update();
    if(radar.enabled){
      // Static terrain only needs repainting when its camera or elevation changes.
      const stamp=performance.now();
      const pose=camera.matrixWorld.elements.join(',')+camera.aspect+canvas.width+srcName;
      if(lastRadarFrame===pose&&stamp-radar.frameAt<1500){radar.draw();return}
      lastRadarFrame=pose;radar.frameAt=stamp;
    }else lastRadarFrame=0;
    flow.value=t;moveFleet(t);
    if(trafficSim)trafficSim.update(paused||loading.isConnected?0:Math.min(delta,.3)*simSpeed,camMode==="orbit"||camMode==="top"||camMode==="drone"?camera.position.distanceTo(controls.target):0);
    railOpsUpdate(paused||loading.isConnected?0:Math.min(delta,.3)*simSpeed);
    followCamera();updateFollow();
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
      const od=tn.ops?tn.ops.dir:1;
      const head=tn.ops?tn.ops.s/tn.ops.line.len:tn.schedule?scheduledHead(tn,t-(tn.started||0),tail):tail+(1-tail)*(phase<1?phase:2-phase);
      for (let i = 0; i < tn.carsN; i++) {
        const u = clamp(head-od*i*tn.gap,0,1), p = tn.curve.getPointAt(u), tg = tn.curve.getTangentAt(u);
        if(od<0)tg.negate();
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
    shadowsFor(distance);
    const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    compass.style.transform = 'rotate(' + (az * 180 / Math.PI) + 'deg)';
    drawFrame();
    if(radar.enabled)radar.draw();else if(active==='map')placeLabels();
  }

  /* data source */
  function setSource(kind) {
    srcName = kind;
    source.innerHTML = '';
    source.append(kind === 'srtm'
      ? h('span', null, T('Elevation: ', 'ଉଚ୍ଚତା: '), h('a', { href: 'https://registry.opendata.aws/terrain-tiles/', target: '_blank', rel: 'noopener noreferrer', text: 'Terrain Tiles on AWS' }), ' (SRTM and other public data, ≈600 m)')
      : h('span', null, T('Elevation: ', 'ଉଚ୍ଚତା: '), h('a', { href: 'https://www.ncei.noaa.gov/products/etopo-global-relief-model', target: '_blank', rel: 'noopener noreferrer', text: 'NOAA ETOPO1' }), ' (≈9 km grid, built in)'));
  }

  const radar=regionalRail({stage,panel,canvas,card,camera,controls,yAt,flyTo,T,focus(on){
    clearInterval(touring);touring=null;controls.autoRotate=false;selectView('map');
    stage.classList.toggle('gmExpanded',on);legend.setAttribute('aria-expanded',String(on));
    applyLayers();flyHome();
  }});

  /* ---------- settings: time of day, quality, simulation speed, camera */
  const DAY={
    morning:{label:T('Morning','ସକାଳ'),bg:0x16384a,hemi:[0xdfefff,0x5a6650,1.05],sun:[0xfff0d6,2.1,[260,170,-60]],exp:1.04,night:false},
    afternoon:{label:T('Afternoon','ଦିନ୍'),bg:0x0b2624,hemi:[0xe9f3ff,0x52604e,1.15],sun:[0xfff4e0,2.4,[-260,320,-180]],exp:1.08,night:false},
    golden:{label:T('Golden hour','ସଞ୍ଜ ଆଗେ'),bg:0x2a2218,hemi:[0xffe1bd,0x5a4a38,.85],sun:[0xffb066,2.2,[-320,110,60]],exp:1.02,night:false},
    evening:{label:T('Evening','ସଞ୍ଜ'),bg:0x232a48,hemi:[0x9fb0e0,0x4a4048,.78],sun:[0xff8a5c,1.05,[-340,40,120]],exp:1.02,night:true},
    night:{label:T('Night','ରାତି'),bg:0x0b1626,hemi:[0x6a7cb0,0x262a34,.46],sun:[0xa8bcff,.55,[120,300,-200]],exp:1,night:true}
  };
  let dayKey='afternoon',simSpeed=1,camMode='orbit',camSubject=null;
  const camV=new THREE.Vector3(),camT=new THREE.Vector3();
  function setDay(k){
    const d=DAY[k];if(!d)return;dayKey=k;
    scene.background.setHex(d.bg);scene.fog.color.setHex(d.bg);
    hemi.color.setHex(d.hemi[0]);hemi.groundColor.setHex(d.hemi[1]);hemi.intensity=d.hemi[2];
    sun.color.setHex(d.sun[0]);sun.intensity=d.sun[1];sun.position.set(...d.sun[2]);
    renderer.toneMappingExposure=d.exp;
    lightDir.set(...d.sun[2]).normalize().multiplyScalar(82);
    if(active==='map'){sun.target.position.set(0,0,0);sun.position.copy(lightDir);}
    if(cityMat)cityMat.emissiveIntensity=k==='night'?.55:k==='evening'?.35:0;
    // Unlit map strips (rivers, route ribbons) and sign faces would stay at full brightness in the
    // dark, so scale them with the light. Lamps and headlights keep their colour.
    const dim=k==='night'?.12:k==='evening'?.3:k==='golden'?.78:1,seen=new Set();
    scene.traverse(o=>{const ms=o.material?(Array.isArray(o.material)?o.material:[o.material]):[];
      for(const m of ms){if(seen.has(m)||!m.isMeshBasicMaterial||m.userData.glow||!(m.userData.dimAtNight||m.map))continue;seen.add(m);
        m.userData.base=m.userData.base||m.color.clone();m.color.copy(m.userData.base).multiplyScalar(m.map?Math.max(dim,.35):dim);}});
    if(trafficSim)trafficSim.setNight(d.night);
    if(streetLampMat)streetLampMat.emissiveIntensity=d.night?2.2:0;
    if(_medLamp)_medLamp.emissiveIntensity=d.night?2.4:0;
    if(_poolMat)_poolMat.opacity=k==='night'?.5:.34;
    for(const pm of poolMeshes)pm.visible=d.night;
    for(const bm of _boards.values())bm.emissiveIntensity=d.night?.55:.12;
    settingsBox.querySelectorAll('[data-day]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.day===k)));
  }
  function setQuality(q){
    TQ=q;settingsBox.querySelectorAll('[data-q]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.q===q)));
    if(!trafficSim||!trafficCtx)return;
    trafficSim.dispose();trafficSim=null;
    trafficReady.then(mod=>{trafficSim=mod.createTraffic({...trafficCtx,quality:TQ});trafficSim.setNight(DAY[dayKey].night);if(window.__gm)window.__gm.traffic=trafficSim;});
  }
  function setCamera(mode){
    camMode=mode;camSubject=null;
    settingsBox.querySelectorAll('[data-cam]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cam===mode)));
    controls.autoRotate=false;controls.minDistance=mode==='orbit'?40:.2;
    if(mode==='drone'){controls.minDistance=8;controls.autoRotate=true;controls.autoRotateSpeed=.8;
      const d=camera.position.distanceTo(controls.target);if(d>60){camera.position.lerp(controls.target,1-40/d);}}
    if(mode==='car'||mode==='driver'){const list=trafficSim?trafficSim.vehicles.filter(v=>v.state==='drive'&&v.v>.3&&v.t.L<1):[];camSubject=list[(Math.random()*list.length)|0]||null;}
    if(mode==='train'){const list=trains.filter(t=>t.ops&&t.view==='ir');camSubject=list[(Math.random()*list.length)|0]||null;}
    if(mode==='highway'){const list=trafficSim?trafficSim.vehicles.filter(v=>v.state==='drive'&&v.v>.5&&v.ln&&(v.ln.e.cls==='xway'||v.ln.e.cls==='sx')):[];camSubject=list[(Math.random()*list.length)|0]||null;}
    if(mode==='metro'){camMode='orbit';follow('metro');return;}
    if(mode==='live'){
      const list=radar.liveTrains||[];
      if(!list.length){camMode='orbit';camSubject=null;followCard.hidden=false;followShown=null;
        followCard.replaceChildren(h('b',{text:T('No live train to follow','ଲାଇଭ୍ ଟ୍ରେନ୍ ନାଇଁ')}),h('span',{text:T('Live data is not connected yet, so there is no verified train position. Simulated trains are never shown as live.','ଲାଇଭ୍ ଡାଟା ଏବେ ଯୋଡ଼ା ହେଇନାଇଁ।')}),
          h('button',{type:'button',text:T('Open live trains','ଲାଇଭ୍ ଟ୍ରେନ୍'),onclick:()=>{followCard.hidden=true;follow('livetrains');}}));return;}
      const c=controls.target;list.sort((a,b)=>Math.hypot(lonToX(a.shown[0])-c.x,latToZ(a.shown[1])-c.z)-Math.hypot(lonToX(b.shown[0])-c.x,latToZ(b.shown[1])-c.z));
      camSubject={live:list[0].number};controls.minDistance=2;showFollow();return;}
    if(mode==='top'){const d=Math.max(30,camera.position.distanceTo(controls.target));controls.minDistance=1;camera.position.set(controls.target.x,controls.target.y+d,controls.target.z+.01);}
    if(mode==='station'){const stops=railLines.flatMap(l=>l.stops.map(st=>({l,st})));const k=stops[(Math.random()*stops.length)|0];
      if(k){const p=k.l.curve.getPointAt(k.st.s/k.l.len),tg=k.l.curve.getTangentAt(k.st.s/k.l.len);controls.minDistance=.5;controls.target.copy(p);camera.position.set(p.x-tg.z*2.2+tg.x*1.6,p.y+1.3,p.z+tg.x*2.2+tg.z*1.6);}}
    if(mode==='junction'&&trafficSim){
      // only junctions with open sky above, so no flyover deck hides the view
      const overhead=n=>[...roadPaths.map(r=>r.pts),...bulletPaths.map(b=>b.pts)].some(pts=>pts.some(q=>q.y>n.p.y+.5&&Math.hypot(q.x-n.p.x,q.z-n.p.z)<2.2));
      const js=trafficSim.nodes.filter(n=>n.signal&&!overhead(n)).sort((a,b)=>b.inLanes.length-a.inLanes.length).slice(0,12);const n=js[(Math.random()*js.length)|0];
      if(n){controls.minDistance=.5;controls.target.copy(n.p);camera.position.set(n.p.x+2.2,n.p.y+6.2,n.p.z+2.6);}}
    if((mode==='car'||mode==='driver'||mode==='train'||mode==='highway')&&!camSubject)setCamera('orbit');
  }
  let livePollAt=0;
  function followCamera(){
    if(camMode==='orbit'||camMode==='drone'||camMode==='top'||camMode==='station'||camMode==='junction'||!camSubject)return;
    if(camMode==='live'){
      const t=(radar.liveTrains||[]).find(x=>x.number===camSubject.live);if(!t){setCamera('orbit');return;}
      if(performance.now()-livePollAt>120000){livePollAt=performance.now();radar.pollFollow();}
      t.shown=[t.shown[0]+(t.target[0]-t.shown[0])*.02,t.shown[1]+(t.target[1]-t.shown[1])*.02];
      camT.set(lonToX(t.shown[0]),yAt(t.shown[0],t.shown[1])+.6,latToZ(t.shown[1]));
      camV.copy(camT).add(new THREE.Vector3(-4,5,6));
      camera.position.lerp(camV,.08);controls.target.lerp(camT,.12);camera.lookAt(controls.target);return;
    }
    if(camMode==='train'){
      const o=camSubject.ops,u=clamp(o.s/o.line.len,0,1),p=camSubject.curve.getPointAt(u),tg=camSubject.curve.getTangentAt(u);if(o.dir<0)tg.negate();
      p.x+=-tg.z*camSubject.lane;p.z+=tg.x*camSubject.lane;
      camT.copy(p).addScaledVector(tg,1.5);camV.copy(p).addScaledVector(tg,-3.2);camV.y+=1.4;
    }else{
      const v=camSubject;if(v.state!=='drive'||!v.ln){setCamera(camMode);return;}
      trafficSim.posOn(v.ln,v.s,v.lat,camT,camV);const tg=camV.clone();
      if(camMode==='driver'){camV.copy(camT).addScaledVector(tg,v.t.L*.2);camV.y+=v.t.H*.9+.02;camT.addScaledVector(tg,3);camT.y=camV.y-.15;}
      else if(camMode==='highway'){const side=new THREE.Vector3(tg.z,0,-tg.x);camV.copy(camT).addScaledVector(tg,-2.6).addScaledVector(side,-1.1);camV.y+=1.3;camT.addScaledVector(tg,1.2);}
      else{camV.copy(camT).addScaledVector(tg,-1.4);camV.y+=.55;camT.addScaledVector(tg,.6);}
    }
    camera.position.lerp(camV,.2);controls.target.lerp(camT,.25);camera.lookAt(controls.target);
  }
  const btnRow=(items,attr,fn)=>h('div',{class:'gmSetRow'},...items.map(([k,label])=>h('button',{type:'button',['data-'+attr]:k,'aria-pressed':'false',onclick:()=>fn(k)},label)));
  const sect=(title,open,...kids)=>h('details',{class:'gmSect',open:open||null},h('summary',{text:title}),...kids);
  const findVehicle=h('input',{type:'search',placeholder:T('Vehicle type or number plate','ଗାଡ଼ି ବା ନମ୍ବର୍'),'aria-label':T('Vehicle search','ଗାଡ଼ି ଖୁଜୁନ୍'),list:'gmVehTypes'});
  const vehTypes=h('datalist',{id:'gmVehTypes'});
  const findTrain=h('input',{type:'search',placeholder:T('Train number, name or station','ଟ୍ରେନ୍ ନମ୍ବର୍'),'aria-label':T('Train number search','ଟ୍ରେନ୍ ଖୁଜୁନ୍')});
  const findNote=h('small',{class:'gmFindNote'});
  const stationPick=h('select',{'aria-label':T('Station','ଷ୍ଟେସନ୍')});
  const routePick=h('select',{'aria-label':T('Route','ରୁଟ୍')});
  const liveStatus=h('small',{class:'gmLiveStatus'});
  const GQ_LABEL=[['basic',T('Basic','ସାଧା')],['standard',T('Standard','ମଝି')],['best',T('Best','ଭଲ')]];
  const settingsBox=h('div',{class:'gmSettings',hidden:true},
    h('strong',{text:T('Find and settings','ଖୋଜ ଆର୍ ସେଟିଂ')}),
    sect(T('Find','ଖୋଜ'),true,
      h('form',{class:'gmFind',onsubmit:e=>{e.preventDefault();searchVehicle(findVehicle.value);}},findVehicle,vehTypes,h('button',{type:'submit',text:T('Follow','ପଛେ')})),
      h('form',{class:'gmFind',onsubmit:e=>{e.preventDefault();searchTrain(findTrain.value);}},findTrain,h('button',{type:'submit',text:T('Find','ଖୋଜ')})),
      findNote,
      h('label',{class:'gmSetLabel'},T('Station','ଷ୍ଟେସନ୍')),stationPick,
      h('label',{class:'gmSetLabel'},T('Route','ରୁଟ୍')),routePick),
    sect(T('Time of day','ବେଳା'),false,btnRow(Object.entries(DAY).map(([k,d])=>[k,d.label]),'day',setDay)),
    sect(T('Camera','କ୍ୟାମେରା'),false,btnRow([['orbit',T('Orbit','ଘୁରା')],['top',T('Top view','ଉପରୁ')],['drone',T('Drone','ଡ୍ରୋନ୍')],['car',T('Follow a car','ଗାଡ଼ି ପଛେ')],['driver',T('Driver view','ଚାଳକ')],['highway',T('Highway','ରାଜପଥ୍')],['train',T('Follow a train','ଟ୍ରେନ୍ ପଛେ')],['station',T('Station','ଷ୍ଟେସନ୍')],['junction',T('Junction','ଛକ')],['metro',T('Metro','ମେଟ୍ରୋ')],['live',T('Live train','ଲାଇଭ୍ ଟ୍ରେନ୍')]],'cam',setCamera)),
    sect(T('Simulation','ଚଲାଚଲ୍'),false,
      h('div',{class:'gmSetRow gmPauseRow'},pause,h('span',{text:T('Pause or resume','ଥମାଅନ୍ ବା ଚଲାଅନ୍')})),
      h('span',{class:'gmSetLabel',text:T('Speed','ବେଗ୍')}),btnRow([['0.5','½×'],['1','1×'],['2','2×'],['4','4×']],'speed',k=>{simSpeed=+k;settingsBox.querySelectorAll('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.speed===k)));}),
      h('span',{class:'gmSetLabel',text:T('Traffic density','ଗାଡ଼ି ସଂଖ୍ୟା')}),btnRow([['mobile',T('Phone','ଫୋନ୍')],['low',T('Low','କମ୍')],['medium',T('Medium','ମଝି')],['high',T('High','ବେଶି')],['ultra',T('Ultra','ଖୁବ୍ ବେଶି')]],'q',setQuality),
      h('small',{text:T('Phone about 220 vehicles, Low 450, Medium 1,000, High 2,000, Ultra 4,000.','ଗାଡ଼ି ସଂଖ୍ୟା ବଦଲାଉ।')})),
    sect(T('Graphics','ଛବି'),false,btnRow(GQ_LABEL,'gq',setGraphics),
      h('small',{text:T('Basic has no shadows or glow. Standard adds sun shadows in close views and soft night glow. Best sharpens the shadows. The picture also sharpens or softens itself to keep the motion smooth.','ଛାଇ ଆର୍ ଆଲୁଅ।')})),
    sect(T('Live tracking','ଲାଇଭ୍'),false,liveStatus,h('button',{type:'button',class:'gmWide',text:T('Open live trains','ଲାଇଭ୍ ଟ୍ରେନ୍ ଦେଖୁନ୍'),onclick:()=>{settingsBox.hidden=true;follow('livetrains');}})));
  stage.appendChild(settingsBox);
  const gear=tool('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',T('View settings','ଦେଖିବା'),b=>{
    settingsBox.hidden=!settingsBox.hidden;b.setAttribute('aria-expanded',String(!settingsBox.hidden));
    if(!settingsBox.hidden){fillPickers();liveStatus.textContent=radar.liveText;}
  });
  gear.setAttribute('aria-expanded','false');gear.classList.add('gmBarIcon');gear.append(h('span',{text:T('Settings','ସେଟିଂ')}));
  views.append(legend,gear);
  settingsBox.querySelectorAll('[data-day=afternoon],[data-cam=orbit],[data-speed="1"],[data-gq='+GQ+']').forEach(b=>b.setAttribute('aria-pressed','true'));
  // Station and route pickers are filled on first open, once the network has been built.
  let pickersFor=null;
  function fillPickers(){
    if(pickersFor===railLines.length+':'+roadPaths.length+':'+busLines.length)return;
    pickersFor=railLines.length+':'+roadPaths.length+':'+busLines.length;
    const opt=(v,t)=>h('option',{value:v,text:t});
    const st=new Map();
    for(const n of BULLET)st.set(n,'b:'+n);for(const n of western)st.set(n,'b:'+n);
    for(const l of railLines)for(const x of l.stops)if(!st.has(x.name))st.set(x.name,'r:'+l.id+':'+x.s.toFixed(2));
    stationPick.replaceChildren(opt('',T('Choose a station…','ଷ୍ଟେସନ୍ ବାଛୁନ୍…')),...[...st].sort((a,b)=>a[0].localeCompare(b[0])).map(([n,v])=>opt(v,n==='Hirakhand City'?'Hirakhand Central':n)));
    const rt=[];
    rt.push(opt('',T('Choose a route…','ରୁଟ୍ ବାଛୁନ୍…')));
    const grp=(label,items)=>{const g=h('optgroup',{label});g.append(...items);return g;};
    rt.push(grp(T('Bullet corridors','ବୁଲେଟ୍'),bulletPaths.map((b,i)=>opt('bp:'+i,i?T('Nuapada – Rourkela','ନୂଆପଡ଼ା – ରାଉରକେଲା'):T('Bhawanipatna – Sundargarh','ଭବାନୀପାଟଣା – ସୁନ୍ଦରଗଡ଼')))));
    rt.push(grp(T('Railway lines','ରେଲ୍'),railLines.map(l=>opt('rl:'+l.id,l.name||l.id))));
    rt.push(grp(T('Bus lines','ବସ୍'),busLines.map((b,i)=>opt('bus:'+i,b.name))));
    const seen=new Set(),roads=roadPaths.filter(r=>/xway|nh|sx|ring|corr/.test(r.cls)&&r.name&&!/slip|rest|grid/.test(r.id)&&!seen.has(r.name)&&seen.add(r.name));
    rt.push(grp(T('Roads','ରାସ୍ତା'),roads.sort((a,b)=>a.name.localeCompare(b.name)).map(r=>opt('rd:'+r.id,r.name))));
    routePick.replaceChildren(...rt);
    vehTypes.replaceChildren(...[...new Set((trafficSim?.vehicles||[]).map(v=>v.t.name))].sort().map(n=>h('option',{value:n})));
  }
  const fitPts=pts=>{const b=new THREE.Box3();for(const p of pts)b.expandByPoint(new THREE.Vector3(p.x,p.y||0,p.z));const c=b.getCenter(new THREE.Vector3()),sz=b.getSize(new THREE.Vector3());
    setCamera('orbit');selectView('map');flyTo(c.x,c.y,c.z,clamp(Math.max(sz.x,sz.z)*1.25,45,620));};
  stationPick.onchange=()=>{
    const v=stationPick.value;if(!v)return;setCamera('orbit');selectView('map');closeSettings();
    if(v.startsWith('b:')){const ll=placeLL(v.slice(2));if(ll)flyTo(lonToX(ll[0]),yAt(ll[0],ll[1]),latToZ(ll[1]),45);return;}
    const [,id,sv]=v.split(':'),l=railLines.find(x=>x.id===id);if(!l)return;
    const u=clamp(+sv/l.len,0,1),p=l.curve.getPointAt(u);flyTo(p.x,p.y,p.z,42);
  };
  routePick.onchange=()=>{
    const [k,id]=routePick.value.split(':');if(!k)return;closeSettings();
    if(k==='bp')fitPts(bulletPaths[+id].pts);
    else if(k==='rl'){const l=railLines.find(x=>x.id===id);if(l)fitPts(l.curve.getSpacedPoints(40));}
    else if(k==='bus'){const b=busLines[+id];if(b)fitPts(b.stops);}
    else if(k==='rd'){const r=roadPaths.find(x=>x.id===id);if(r)fitPts(r.pts);}
  };
  // Tap a vehicle or a train in a close view to follow it.
  const pickV=new THREE.Vector3(),pickT=new THREE.Vector3();
  function pickMover(cx,cy){
    if(camera.position.distanceTo(controls.target)>110)return false;
    const r=canvas.getBoundingClientRect(),best={d:16,v:null,t:null};
    const test=(p,what,isTrain)=>{pickV.copy(p).project(camera);if(pickV.z>1)return;const x=(pickV.x+1)/2*r.width,y=(1-pickV.y)/2*r.height,d=Math.hypot(x-cx,y-cy);if(d<best.d){best.d=d;best.v=isTrain?null:what;best.t=isTrain?what:null;}};
    if(trafficSim&&layers.traffic)for(const v of trafficSim.vehicles){if(v.state!=='drive'||!v.ln)continue;trafficSim.posOn(v.ln,v.s,v.lat,pickT,pickV);test(pickT.clone(),v,false);}
    for(const tn of trains){if(!tn.ops)continue;const u=clamp(tn.ops.s/tn.ops.line.len,0,1);test(tn.curve.getPointAt(u),tn,true);}
    if(best.v){followVehicle(best.v);return true;}
    if(best.t){followTrain(best.t);return true;}
    return false;
  }
  function setGraphics(k){GQ=k;settingsBox.querySelectorAll('[data-gq]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.gq===k)));}
  /* number plates: simulated Indian-style registrations, stable for each vehicle in this session */
  const RTO=['OD-15','OD-17','OD-03','OD-16','OD-23','OD-14','OD-08','OD-26','OD-31','OD-27','OD-28'];
  const plateOf=v=>{if(!v.plate){let x=(trafficSim.vehicles.indexOf(v)+1)*2654435761>>>0;const L='ABCDEFGHJKLMNPRSTUVWXYZ';
    v.plate=RTO[x%RTO.length]+' '+L[(x>>>5)%L.length]+L[(x>>>11)%L.length]+' '+String(1000+(x>>>3)%9000);}return v.plate;};
  const kmh=v=>Math.round(Math.max(0,v.v)*33);
  function searchVehicle(q){
    q=q.trim().toLowerCase();if(!q||!trafficSim)return;
    const norm=x=>x.toLowerCase().replace(/[^a-z0-9]/g,'');
    let list=trafficSim.vehicles.filter(v=>v.state==='drive'&&v.ln&&norm(plateOf(v)).includes(norm(q)));
    if(!list.length)list=trafficSim.vehicles.filter(v=>v.state==='drive'&&v.ln&&(v.t.name.toLowerCase().includes(q)||v.t.id===q));
    if(!list.length){findNote.textContent=T('No moving vehicle matches that. Try a type such as ambulance, auto-rickshaw or bus, or a plate such as OD-15.','ମିଲଲା ନାଇଁ।');return;}
    // the nearest match to what the camera is looking at
    const p=new THREE.Vector3(),tg=new THREE.Vector3();
    list.sort((a,b)=>{trafficSim.posOn(a.ln,a.s,a.lat,p,tg);const da=p.distanceToSquared(controls.target);trafficSim.posOn(b.ln,b.s,b.lat,p,tg);return da-p.distanceToSquared(controls.target);});
    followVehicle(list[0]);findNote.textContent='';
  }
  // On a phone the panel covers the view, so it folds away once something is chosen.
  const closeSettings=()=>{if(canvas.clientWidth<900){settingsBox.hidden=true;gear.setAttribute('aria-expanded','false');}};
  function followVehicle(v){closeSettings();
    if(!layers.traffic)layerBox.children[layerDefs.findIndex(d=>d[0]==='traffic')].click();
    selectView('map','traffic');setCamera('car');camSubject=v;camMode='car';showFollow();
  }
  function followTrain(tn){closeSettings();
    selectView('map');setCamera('train');camSubject=tn;camMode='train';showFollow();
  }
  function searchTrain(q){
    q=q.trim();if(!q)return;
    const lower=q.toLowerCase(),sims=trains.filter(t=>t.ops&&t.label&&t.label.toLowerCase().includes(lower));
    if(sims.length&&!/^\d{3,5}$/.test(q)){findNote.textContent='';followTrain(sims[0]);return;}
    settingsBox.hidden=true;gear.setAttribute('aria-expanded','false');radar.find(q);
  }
  // follow card: what is being followed, with a way out
  const followCard=h('div',{class:'gmFollow',hidden:true});stage.appendChild(followCard);
  let followShown=null;
  function showFollow(){
    followShown=camSubject;followCard.hidden=!camSubject;if(!camSubject)return;
    followCard.replaceChildren(h('b'),h('span'),h('button',{type:'button',text:T('Stop following','ଛାଡ଼ୁନ୍'),onclick:()=>{setCamera('orbit');followCard.hidden=true;}}));
    updateFollow(true);
  }
  let followTick=0;
  function updateFollow(force){
    if(followCard.hidden)return;
    if(!camSubject||camSubject!==followShown){followCard.hidden=true;return;}
    const now=performance.now();if(!force&&now-followTick<500)return;followTick=now;
    const [b,sp]=followCard.children;
    if(camSubject.live){const t=(radar.liveTrains||[]).find(x=>x.number===camSubject.live);if(!t){followCard.hidden=true;return;}
      const stale=radar.liveStale||Date.now()-t.updatedMs>15*60000,at=new Date(t.updatedMs).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
      b.textContent=t.number+' '+(t.name||'')+' · '+(stale?T('LAST SEEN','ଶେଷ ଦେଖା'):T('LIVE','ଲାଇଭ୍'));
      sp.textContent=(t.delay!=null?(t.delay>0?t.delay+' '+T('min late','ମିନିଟ୍ ଡେରି'):T('on time','ଠିକ୍ ସମିଆ'))+' · ':'')+(t.next?T('next','ଆଗକୁ')+' '+t.next+' · ':'')+T('reported','ଖବର୍')+' '+at+' IST';return;}
    if(camSubject.ops){const o=camSubject.ops,next=o.stopsAt?(o.dir>0?o.line.stops.find(st=>st.s>o.s+.05):[...o.line.stops].reverse().find(st=>st.s<o.s-.05)):null;
      b.textContent=(camSubject.label||T('Train','ଟ୍ରେନ୍'))+' · '+T('simulated','ଅନୁକରଣ');
      sp.textContent=(o.state==='dwell'?T('At the platform','ପ୍ଲାଟଫର୍ମେ'):Math.round(o.v*32)+' km/h')+(next?.name?' · '+T('next','ଆଗକୁ')+' '+next.name:'');}
    else{b.textContent=camSubject.t.name+' · '+plateOf(camSubject);sp.textContent=kmh(camSubject)+' km/h · '+T('simulated vehicle','ଅନୁକରଣ ଗାଡ଼ି');}
  }settingsBox.querySelector('[data-q='+TQ+']')?.setAttribute('aria-pressed','true');
  // dynamic resolution: drop the pixel ratio when frames run slow, raise it when there is headroom
  const DPR_MAX=Math.min(window.devicePixelRatio||1,1.75);let dpr=DPR_MAX,frameAvg=16,dprCheck=0;
  function adaptResolution(delta){
    frameAvg=frameAvg*.95+Math.min(delta*1000,100)*.05;
    if((dprCheck+=delta)<2)return;dprCheck=0;
    const next=frameAvg>34?Math.max(.6,dpr-.15):frameAvg<20?Math.min(DPR_MAX,dpr+.1):dpr;
    if(Math.abs(next-dpr)>.01){dpr=next;renderer.setPixelRatio(dpr);if(composer)composer.setPixelRatio(dpr);resize();}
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
  if(query.get('gmtest')==='1')window.__gm={get renderer(){return renderer},batchStats,get tunnelStats(){return tunnelStats},get clearanceFixes(){return clearanceFixes},interchangeStats,stationYards,yardSkip,integratedAt,builtStations,rawAt:(x,z)=>heightAt(x,z,rawY),heightAt:(x,z)=>heightAt(x,z),get roadPaths(){return roadPaths},get sharedKm(){return sharedKm},bulletPaths,get busStops(){return busStops},get busLines(){return busLines},railLines,railOpsUpdate,setDay,setCamera,setQuality,get hwyStats(){return hwyStats},irCab,irCoach,scene,trains,NET_ITEMS,EXP,BULLET,western,nodeLL,NODES,lonToX,latToZ,xToLon,zToLat,layers,applyLayers,camera,controls,stage,get overlay(){return overlay}};
  const initial=query.get('view');
  if(query.get('top')==='1')overhead.setAttribute('aria-pressed','true');
  if(initial==='radar')radar.toggle(true);else if(cameras.some(([k])=>k===initial))follow(initial);else goStart();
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

/* Regional timetable and polyline decoding adapted from CodeSarthak/trainradar.
MIT License

Copyright (c) 2026 Sarthak Aggarwal (https://x.com/_sarthak4)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Regional timetable overlay. Geographic points stay in longitude/latitude
// until projected through the same terrain camera as the rest of the map.
function regionalRail({stage,panel,canvas,card,camera,controls,yAt,flyTo,T,focus}){
  const {stations,trains,lines,routes,asof}=regionalSnapshot();
  const fmt=t=>[Math.floor(t/60)%24,Math.floor(t)%60].map(x=>String(x).padStart(2,'0')).join(':');
  const decode=str=>{
    let i=0,x=0,y=0;const pts=[];
    function next(){
      let bits=0,b,shift=0;
      do{b=str.charCodeAt(i++)-63;bits|=(b&31)<<shift;shift+=5}while(b>=32);
      return bits&1?-(bits+1)/2:bits/2;
    }
    while(i<str.length)pts.push([(x+=next())/1e5,(y+=next())/1e5]);
    return pts;
  };
  const decoded=lines.map(decode),legs=new Map();
  for(const [id,seq] of Object.entries(routes)){
    const [a,b]=id.split('-'),points=[stations[a]],dist=[0];
    for(const e of seq){
      const arr=decoded[Math.abs(e)-1];
      points.push(...(e<0?arr.slice().reverse():arr));
    }
    points.push(stations[b]);
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],[u,v]=points[i];
      dist.push(dist.at(-1)+Math.hypot((u-x)*KX,(v-y)*KZ));
    }
    legs.set(id,{points,dist});
  }
  const key=(a,b)=>a<b?a+'-'+b:b+'-'+a;
  const position=(calls,time)=>{
    for(let i=0;i<calls.length;i++){
      const [code,arr,dep]=calls[i];
      if(time>dep)continue;
      if(time>=arr||!i)return {point:stations[code],where:stations[code][2]};
      const [prev,,start]=calls[i-1],{points,dist}=legs.get(key(prev,code));
      const t=(time-start)/(arr-start),s=dist.at(-1)*(prev<code?t:1-t);
      let j=1;while(j<dist.length-1&&dist[j]<s)j++;
      const [x,y]=points[j-1],[u,v]=points[j],f=(s-dist[j-1])/(dist[j]-dist[j-1]||1);
      return {point:[x+f*(u-x),y+f*(v-y)],where:prev+' → '+code+' · '+fmt(arr)};
    }
  };
  const style=h('style',{text:`
  .gmStage .krLaunch,.krBox button,.krBox input,.krBox select{font:inherit;cursor:pointer;border:1px solid #ffffff38;border-radius:10px;background:#153e39;color:white;padding:8px;min-width:0}
  .gmStage .krLaunch{background:#f9cf83;color:#12322f;font-size:14px;font-weight:750;display:flex;justify-content:space-between;width:100%}
  .krBox{font-size:13px;color:#f7fffc;display:grid;gap:10px}
  .krBox strong{font-size:19px}.krBox small{font-size:12px;color:#b9d3cd}.krBox input[type=search]{width:100%;cursor:text;background:#fff;color:#17362e}
  .krBox .krRow{display:flex;gap:6px;align-items:center;justify-content:space-between}.krBox input[type=range]{margin:0}
  .krBox output{color:#ffda97;font-size:16px;font-weight:700}
  .krList{overflow:auto;max-height:230px;display:grid;gap:5px;overscroll-behavior:contain}
  .krList button{text-align:left;display:grid;gap:3px;white-space:normal;line-height:1.3}
  .krList button:hover,.krList button:focus{border-color:#ffe2a8;background:#28544e}
  .krList b{color:#ffdc97}.krList span{font-size:12px}.krBox a{color:#bce9df;text-decoration:underline}
  .krChart{position:absolute;top:0;left:0;pointer-events:none}
  .gmSettings{position:absolute;right:70px;top:72px;width:300px;max-height:calc(100% - 90px);overflow:auto;background:#06201dd9;backdrop-filter:blur(14px);border:1px solid #ffffff1f;border-radius:18px;padding:14px;color:#f7fffc;font-size:13px;display:grid;gap:8px;z-index:6}
  .gmSettings[hidden]{display:none}.gmSettings strong{font-size:16px}.gmSettings small{color:#b9d3cd;font-size:11.5px;line-height:1.35}
  .gmSetLabel{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#9fc4bb}
  .gmSetRow{display:flex;flex-wrap:wrap;gap:5px}.gmSetRow button{font:inherit;font-size:12px;cursor:pointer;border:1px solid #ffffff38;border-radius:9px;background:#153e39;color:#fff;padding:6px 9px}
  .gmSetRow button[aria-pressed=true]{background:#f9cf83;color:#12322f;border-color:#f9cf83;font-weight:700}
  @media(max-width:900px){.gmSettings{right:8px;left:8px;width:auto;top:60px}}
  .krOn .gmLabels,.krOn .gmCard,.krOn .gmReadout,.krOn .gmLoading,.krOn .gmPanel>:not(.krBox){display:none!important}
  .krOn .gmPanel{display:block;z-index:5}
  .krOn .gmViews,.krOn .gmTools button:nth-child(3){display:none!important}
  .gmSect{border-top:1px solid #ffffff1a;padding-top:8px}.gmSect>summary{cursor:pointer;font-weight:700;font-size:13px;list-style:none;display:flex;justify-content:space-between}
  .gmSect>summary::after{content:'+';color:#9fc4bb}.gmSect[open]>summary::after{content:'–'}.gmSect[open]{display:grid;gap:7px}
  .gmFind{display:flex;gap:6px}.gmFind input,.gmSettings select{flex:1;min-width:0;font:inherit;font-size:12.5px;padding:7px 9px;border-radius:9px;border:1px solid #ffffff38;background:#0d2f2b;color:#fff}
  .gmSettings select{width:100%}.gmFind button,.gmWide{font:inherit;font-size:12px;font-weight:700;cursor:pointer;border:0;border-radius:9px;background:#f9cf83;color:#12322f;padding:7px 11px}
  .gmFindNote{color:#ffd9a6!important}.gmPauseRow{align-items:center}.gmPauseRow .gmTool{width:32px;height:32px;display:grid;place-items:center;border-radius:9px;border:1px solid #ffffff38;background:#153e39;color:#fff;cursor:pointer}
  .gmRailMenu .gmSubRow{display:flex;gap:4px;flex-wrap:wrap}.gmRailMenu [hidden]{display:none!important}
  .gmSettings select{appearance:auto;color-scheme:dark;background:#0d2f2b!important;color:#fff!important}
  .gmStage:has(.gmFollow:not([hidden])) .gmReadout{display:none}
  .gmRailMenu select{color-scheme:dark;background:#06201dd9!important;color:#fff!important;border:1px solid #ffffff30!important;border-radius:18px!important;font:700 .74rem DM,Kosli,sans-serif}
  @media(max-width:700px){.gmViews{overflow-x:auto;scrollbar-width:none;justify-content:flex-start}.gmViews::-webkit-scrollbar{display:none}}
  .gmRailMenu .gmSubRow button{font:700 .74rem DM,Kosli,sans-serif;cursor:pointer;border:1px solid #ffffff30;border-radius:18px;background:#06201dd9;color:#eaf4ed;padding:6px 11px}
  .gmRailMenu .gmSubRow button[aria-pressed=true]{background:#ffd27a;color:#092c26;border-color:#ffd27a}
  .gmViews .gmBarIcon{display:flex!important;align-items:center;gap:5px;width:auto!important;padding:0 11px 0 9px!important;border-radius:22px!important;height:34px;color:#eaf4ed;background:transparent!important}
  .gmViews .gmBarIcon svg{width:16px;height:16px}.gmViews .gmBarIcon[aria-expanded=true]{background:#ffd27a!important;color:#092c26}
  .gmFollow{position:absolute;left:50%;bottom:62px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;background:#06201de6;border:1px solid #ffffff30;border-radius:16px;padding:8px 10px 8px 14px;color:#f1fbf7;font-size:12.5px;z-index:4;max-width:calc(100% - 20px)}
  .gmFollow[hidden]{display:none}.gmFollow b{font-size:13px}.gmFollow span{color:#b9d3cd}.gmFollow button{font:inherit;font-weight:700;font-size:12px;cursor:pointer;border:0;border-radius:10px;background:#f9cf83;color:#12322f;padding:6px 10px}
  @media(max-width:700px){.gmViews .gmBarIcon span{display:none}.gmViews .gmBarIcon{padding:0 8px!important}.gmFollow{flex-wrap:wrap;bottom:54px}}
  @media(max-width:900px){
    .gmStage.krOn{height:auto;max-height:none;overflow:auto}
    .gmStage.krOn .gmPanel{position:relative;inset:auto;width:100%;max-height:none;padding:12px;order:5}
    .krOn .gmCanvas{height:47vh;min-height:315px}
    .krOn .gmTools{top:8px}
    .krList{max-height:170px}
  }.krOn .gmCanvas{cursor:crosshair}
  .krBox[hidden],.krChart[hidden]{display:none!important}
  .krBox details{font-size:12px;line-height:1.65}.krBox summary{cursor:pointer;color:#c0d7d0}
  .krModes button{flex:1}.krModes button[aria-pressed=true]{background:#f9cf83;color:#12322f;border-color:#f9cf83}
  .krLive{color:#9ff2c0!important}.krLive:empty{display:none}
  `});
  const button=(text,onclick)=>h('button',{type:'button',onclick},text);
  const launch=button(T('Koshal Rail Radar','କୋଶଲ ରେଲ୍ ନକ୍ସା')+'  ↗',()=>toggle(true));launch.className='krLaunch';
  panel.firstChild.after(launch);
  const chart=h('canvas',{class:'krChart',hidden:true,'aria-hidden':'true'}),ctx=chart.getContext('2d');
  canvas.after(chart);stage.append(style);
  const now=()=>Date.now()/60000+330;
  let time=now(),rate=1,previous=performance.now(),enabled=false,selected=null,marks=[],last='',nextDraw=0;
  const output=h('output'),day=h('select',{'aria-label':T('Weekday','ଦିନ୍')});
  const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  days.forEach((d,i)=>day.append(h('option',{value:String(i)},d)));
  const minute=h('input',{type:'range',min:0,max:1439,step:1,'aria-label':'IST'});
  const search=h('input',{type:'search',placeholder:T('Train number or station','ଟ୍ରେନ୍ ନମ୍ବର୍ ବା ଷ୍ଟେସନ୍'),'aria-label':T('Search services','ଟ୍ରେନ୍ ଖୁଜୁନ୍')});
  const list=h('div',{class:'krList'}),status=h('small'),row=(...c)=>h('div',{class:'krRow'},...c);
  const weekday=d=>((d+4)%7+7)%7;
  const play=button('',()=>{rate=rate===60?0:60;refresh()});
  const reset=button(T('Now','ଏବେ'),()=>{time=now();rate=1;refresh()});
  const back=button(T('All trains','ସବୁ ଟ୍ରେନ୍'),()=>{selected=null;search.value='';refresh()});
  const close=button(T('Exit','ବାହାର୍'),()=>toggle(false));
  const link=(label,href)=>h('a',{href,target:'_blank',rel:'noopener'},label);
  /* live mode: Timetable | Live | Both. Live positions come only from the relay. */
  let mode='timetable',live=[],liveState=LIVE_TRAINS_ENDPOINT?'idle':'off',liveAt=0,liveTimer=0;
  const liveNote=h('small',{class:'krLive'});
  const modeBtns=[['timetable',T('Timetable','ସମିଆ')],['live',T('Live','ଲାଇଭ୍')],['both',T('Both','ଦୁଇଟା')]].map(([k,l])=>{
    const b=button(l,()=>{mode=k;modeBtns.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));if(k!=='timetable')pollLive(true);setLiveNote();refresh();});
    b.setAttribute('aria-pressed',String(k==='timetable'));return b;});
  const modeRow=h('div',{class:'krRow krModes'},...modeBtns);
  function setLiveNote(){
    const t=liveAt?new Date(liveAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}):'';
    liveNote.textContent=mode==='timetable'?'':liveState==='off'?T('Live data is not connected yet, so no live trains are shown.','ଲାଇଭ୍ ଡାଟା ଏବେ ଯୋଡ଼ା ହେଇନାଇଁ।')
      :liveState==='error'?T('Live source unavailable. Showing last known positions, marked stale','ଲାଇଭ୍ ଉତ୍ସ ମିଲୁନାଇଁ')+(t?' ('+t+' IST).':'.')
      :liveState==='idle'?T('Connecting to live data…','ଲାଇଭ୍ ଡାଟା ଯୋଡ଼ୁଛେ…'):live.length+' '+T('live trains','ଲାଇଭ୍ ଟ୍ରେନ୍')+' · '+T('updated','ଅପଡେଟ୍')+' '+t+' IST';
  }
  async function pollLive(force){
    if(!LIVE_TRAINS_ENDPOINT||mode==='timetable'||!enabled)return;
    const stamp=Date.now();if(!force&&stamp-liveTimer<120000)return;liveTimer=stamp;
    const wanted=[...new Set(marks.map(m=>m.s.num))].slice(0,15);
    if(!wanted.length)return;
    try{
      const r=await fetch(LIVE_TRAINS_ENDPOINT.replace(/\/$/,'')+'/trains?n='+wanted.join(','),{mode:'cors'});
      if(!r.ok)throw new Error(r.status);
      const j=await r.json();
      const prev=new Map(live.map(t=>[t.number,t]));
      live=(j.trains||[]).map(t=>{const at=livePoint(t),old=prev.get(t.number);return {...t,target:at,shown:old?.shown||at,updatedMs:Date.parse(t.updated||j.fetchedAt)||Date.now()};}).filter(t=>t.target);
      liveState='ok';liveAt=Date.now();
    }catch(e){liveState='error';}
    setLiveNote();
  }
  function livePoint(t){ // map-match a reported position onto the regional rail legs
    const a=stations[t.station],b=stations[t.next];
    if(a&&b&&!t.atStation&&t.progress!=null){
      const leg=legs.get(key(t.station,t.next));
      if(leg){const {points,dist}=leg,s=dist.at(-1)*(t.station<t.next?t.progress:1-t.progress);let j=1;while(j<dist.length-1&&dist[j]<s)j++;
        const [x,y]=points[j-1],[u,v]=points[j],f=(s-dist[j-1])/(dist[j]-dist[j-1]||1);return [x+f*(u-x),y+f*(v-y)];}
      return [a[0]+(b[0]-a[0])*t.progress,a[1]+(b[1]-a[1])*t.progress];
    }
    return a?[a[0],a[1]]:null;
  }
  const download=h('a',{href:'#',download:'koshal-rail.json',onclick:e=>{
    const u=URL.createObjectURL(new Blob([JSON.stringify(regionalSnapshot())],{type:'application/json'}));
    e.currentTarget.href=u;setTimeout(()=>URL.revokeObjectURL(u),30000);
  }},T('Download regional data','ଡାଟା ନିଅନ୍'));
  const box=h('div',{class:'krBox',hidden:true},
    row(h('strong',null,T('Rail Radar','ରେଲ୍ ନକ୍ସା')),close),
    modeRow,liveNote,
    h('small',null,T('Orange dots: timetable estimates, not live. Green rings: live positions from the railway data provider.','କମଳା: ସମିଆ ହିସାବେ ଅନୁମାନ୍। ସବୁଜ୍: ଲାଇଭ୍।')),
    row(day,output),minute,row(play,reset,back),search,status,list,
    h('details',null,h('summary',null,trains.length+' '+T('services','ଟ୍ରେନ୍')+' · '+Object.keys(stations).length+' '+T('stations','ଷ୍ଟେସନ୍')),
      T('Regional legs only. Times exclude delays and cancellations. Snapshot ','ଖାଲି ଅଞ୍ଚଲର୍ ରୁଟ୍। ଡାଟା '),asof,h('br'),
      link('TrainRadar · Sarthak Aggarwal','https://github.com/CodeSarthak/trainradar/tree/02039de52b7284073e050e271381ea0141d042b9'),h('br'),
      link('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright'),' · ',link('ODbL 1.0','https://opendatacommons.org/licenses/odbl/1-0/'),h('br'),
      link('pjay-in · regional timetable','https://huggingface.co/datasets/pjay-in/indian-railways-delays'),' · ',link('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/'),h('br'),download));
  panel.append(box);
  const records=trains.map(([num,name,mask,calls])=>({
    num,name,mask,calls,first:calls[0][1],end:calls.at(-1)[2],
    text:[num,name,...calls.map(([k])=>k+' '+stations[k][2])].join(' ').toLowerCase()
  }));
  const runs=(s,d)=>s.mask&(1<<weekday(d));
  const current=s=>{
    const day=Math.floor((time-s.first)/1440),t=time-day*1440;
    return runs(s,day)&&t<=s.end?position(s.calls,t):null;
  };
  function seek(s,at){
    let d=Math.floor((time-s.first)/1440);
    if(!runs(s,d)||time>d*1440+s.end)d++;
    for(let j=0;j<7&&!runs(s,d);j++)d++;
    time=d*1440+at;rate=0;
  }
  function select(s,at){
    selected=s;
    if(at!=null||!current(s))seek(s,at??s.first);
    const [x,y]=current(s)?.point||stations[s.calls[0][0]];
    flyTo(lonToX(x),yAt(x,y),latToZ(y),158,new THREE.Vector3(0,1,.28).normalize(),true);
    refresh();
  }
  function refresh(){last='';nextDraw=0;update()}
  minute.oninput=()=>{time=Math.floor(time/1440)*1440+Number(minute.value);rate=0;refresh()};
  day.onchange=()=>{time+=(Number(day.value)-weekday(Math.floor(time/1440)))*1440;rate=0;refresh()};
  search.oninput=()=>{selected=null;refresh()};
  function update(){
    const dayNo=Math.floor(time/1440),m=Math.floor(time%1440);
    const q=search.value.trim().toLowerCase();
    const state=Math.floor(time)+'/'+q+'/'+selected?.num;
    if(last!==state){
    day.value=String(weekday(dayNo));minute.value=String(m);
    output.textContent=fmt(m)+' IST';
    play.textContent=rate===60?'Ⅱ '+T('Pause','ଥାମ୍'):'▶ 60×';
    }
    const filtered=records.filter(s=>!q||s.text.includes(q));
    marks=[];
    for(const s of filtered){const f=current(s);if(f)marks.push({...f,s})}
    if(last===state)return;
    const scroll=last?list.scrollTop:0;last=state;list.replaceChildren();
    if(selected){
      const active=current(selected);
      status.textContent=selected.num+' · '+(active?.where||T('Outside time window','ଇ ସମିଆରେ ନାଇଁ'));
      list.append(h('b',null,selected.name));
      for(const [k,a,b] of selected.calls){
        const btn=button('',()=>select(selected,a));
        btn.append(h('b',null,stations[k][2]+' · '+k),h('span',null,fmt(a)+(a===b?'':' – '+fmt(b))+' IST'));
        list.append(btn);
      }
    }else{
      status.textContent=marks.length+' '+T('on map','ନକ୍ସାରେ')+' · '+filtered.length+' '+T('services','ଟ୍ରେନ୍');
      const active=new Map(marks.map(m=>[m.s,m]));
      for(const s of [...active.keys(),...filtered.filter(s=>!active.has(s))]){
        const btn=button('',()=>select(s));
        btn.append(h('b',null,s.num+' · '+(active.get(s)?.where||fmt(s.first)+' IST')),h('span',null,s.name));
        list.append(btn);
      }
      if(!filtered.length)list.append(T('No matching services','ଟ୍ରେନ୍ ନାଇଁ ମିଲଲା'));
    }
    list.scrollTop=scroll;
  }
  function toggle(on){
    enabled=on;stage.classList.toggle('krOn',on);chart.hidden=box.hidden=!on;card.hidden=true;
    panel.scrollTop=0;focus(on);previous=performance.now();
    if(on){time=now();rate=1;selected=null;search.value='';refresh();setLiveNote()}
  }
  const v=new THREE.Vector3(),major=['SBP','JSG','ROU','TIG','BLGR','BWIP','NPD','BRGA','KBJ'];
  function draw(){
    const stamp=performance.now();
    if(!enabled||stamp<nextDraw)return;
    time+=rate*(stamp-previous)/60000;previous=stamp;nextDraw=stamp+50;update();
    const w=canvas.clientWidth,H=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio);
    if(!w||!H)return;
    if(chart.width!==Math.round(w*dpr)||chart.height!==Math.round(H*dpr)){
      chart.width=Math.round(w*dpr);chart.height=Math.round(H*dpr);
      chart.style.width=w+'px';chart.style.height=H+'px';
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,H);
    const project=([x,y])=>{
      v.set(lonToX(x),yAt(x,y)+.85,latToZ(y)).project(camera);
      return [(1+v.x)*w/2,(1-v.y)*H/2];
    };
    ctx.fillStyle='#09272455';ctx.fillRect(0,0,w,H);
    const stroke=(color,width)=>{ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()};
    function route(paths,accent){
      ctx.beginPath();
      for(const path of paths){
        let prev=null;
        for(const point of path){
          const [x,y]=project(point);
          if(!prev)ctx.moveTo(x,y);else ctx.lineTo(x,y);
          prev=true;
        }
      }
      stroke('#072830',accent?6:3.4);stroke(accent?'#ffd77c':'#89eada',accent?3.7:1.65);
    }
    route(decoded,false);
    if(selected)route(selected.calls.slice(1).map(([k],i)=>legs.get(key(k,selected.calls[i][0])).points),true);
    const dot=(x,y,r,color)=>{ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();stroke('#0a3635',1.6)};
    const taken=[];
    const label=(x,y,str,c)=>{
      const width=ctx.measureText(str).width;
      const fits=(u,v)=>u>3&&u+width<w-4&&v>13&&v<H-5&&!(u+width>w-48&&v<160)&&
        taken.every(([a,b,r])=>Math.abs(v-b)>15||u>r+5||u+width<a-5);
      const spot=[[x,y],[x-width-16,y],[x,y+17],[x-width-16,y+17]].find(([u,v])=>fits(u,v));
      if(!spot)return;
      [x,y]=spot;taken.push([x,y,x+width]);
      ctx.lineWidth=3.6;ctx.lineJoin='round';ctx.strokeStyle='#092a29';ctx.strokeText(str,x,y);ctx.fillStyle=c;ctx.fillText(str,x,y);
    };
    ctx.font='600 12px system-ui';
    const closeUp=camera.position.distanceTo(controls.target)<200;
    for(const [k,p] of Object.entries(stations)){
      const [x,y]=project(p);
      dot(x,y,major.includes(k)?4:2.6,'#fff8dc');
      if(major.includes(k)||(closeUp&&selected?.calls.some(c=>c[0]===k)))label(x+7,y-7,p[2],'#fff9e7');
    }
    if(mode!=='timetable'){
      pollLive(false);
      for(const t of live){
        t.shown=[t.shown[0]+(t.target[0]-t.shown[0])*.06,t.shown[1]+(t.target[1]-t.shown[1])*.06]; // glide between reports
        const [x,y]=project(t.shown),stale=liveState==='error'||Date.now()-t.updatedMs>15*60000;
        ctx.beginPath();ctx.arc(x,y,9,0,2*Math.PI);ctx.lineWidth=3;ctx.strokeStyle=stale?'#9aa5a2':'#38f08a';ctx.stroke();
        dot(x,y,4.5,stale?'#c9d1cf':'#eafff2');
        label(x+11,y-9,(stale?T('LAST SEEN ','ଶେଷ୍ ')+t.number:'LIVE '+t.number)+(t.delay?' · +'+t.delay+' min':''),stale?'#c9d1cf':'#8ff7bb');
      }
    }
    for(const mark of (mode==='live'?[]:marks)){
      const [x,y]=project(mark.point),sel=selected===mark.s;
      mark.xy=[x,y];dot(x,y,sel?10:7,sel?'#fff7cb':'#ffad51');dot(x,y,2.6,'#133b3b');
      if(sel||(!selected&&(w>600||closeUp)))label(x+9,y+13,mark.s.num,'#ffda95');
    }
  }
  return {toggle,draw,get enabled(){return enabled},
    find(q){if(!enabled)toggle(true);selected=null;search.value=q;refresh();},
    get liveTrains(){return live},get liveStale(){return liveState==='error'},
    pollFollow(){if(!LIVE_TRAINS_ENDPOINT||!marks.length)return;const was=enabled,m=mode;enabled=true;if(mode==='timetable')mode='both';pollLive(false).finally(()=>{enabled=was;mode=m;});},
    setMode(k){const b=modeBtns[['timetable','live','both'].indexOf(k)];if(b)b.click();},
    get liveText(){return liveState==='off'?T('Live data is not connected yet. Timetable and simulated trains are shown, marked as such.','ଲାଇଭ୍ ଡାଟା ଏବେ ଯୋଡ଼ା ହେଇନାଇଁ।'):liveState==='error'?T('Live source unavailable; last known positions are marked stale.','ଲାଇଭ୍ ଉତ୍ସ ମିଲୁନାଇଁ'):liveState==='ok'?live.length+' '+T('live trains from the relay','ଲାଇଭ୍ ଟ୍ରେନ୍'):T('Connecting to live data…','ଯୋଡ଼ୁଛେ…');},
    pick(e){
    const r=canvas.getBoundingClientRect();
    const dist=m=>Math.hypot(e.clientX-r.left-m.xy[0],e.clientY-r.top-m.xy[1]);
    const nearest=marks.filter(m=>m.xy&&dist(m)<16).sort((a,b)=>dist(a)-dist(b))[0];
    if(nearest)select(nearest.s);
  }};
}

function regionalSnapshot(){return {"asof":"2026-12-20","stations":{"SBP":[83.96131,21.48292,"Sambalpur"],"BRGA":[83.64341,21.33305,"Bargarh Road"],"BLGR":[83.4945,20.68912,"Balangir"],"TIG":[83.15353,20.28523,"Titlagarh"],"KSNG":[83.22292,20.19075,"Kesinga"],"JSG":[84.01893,21.86317,"Jharsuguda"],"ROU":[84.86316,22.22809,"Rourkela"],"GP":[84.58344,22.18623,"Rajgangpur"],"KBJ":[82.90735,20.47401,"Kantabanji"],"HSK":[82.76532,20.62707,"Harishanker Rd"],"KRAR":[82.51117,20.90141,"Khariar Road"],"BMB":[84.29149,22.05176,"Bamra"],"NRLR":[83.37353,20.04082,"Norla Road"],"NPD":[82.56263,20.8098,"Nawapara Road"],"BNDM":[84.92551,22.23583,"Bondamunda"],"GPH":[84.42034,22.1346,"Garposh"],"BEH":[84.18662,21.95133,"Bagdihi"],"RGL":[84.04232,21.63607,"Rengali"],"HKG":[83.90536,21.47983,"Hirakud"],"BRPL":[83.5955,21.18417,"Barpali"],"DJX":[83.55923,21.06078,"Dungripali"],"LSX":[83.51433,20.85269,"Loisingha"],"SFC":[83.33487,20.43387,"Saintala"],"LJR":[83.40109,19.94423,"Lanjigarh Road"],"BWIP":[83.15841,19.93393,"Bhawanipatna"],"JNRD":[82.94673,19.87395,"Junagarh Road"],"JSGR":[84.01171,21.84615,"Jharsuguda Road"],"BHPI":[83.61671,20.7351,"Bichhupali"],"NXN":[84.93786,22.39433,"Nuagaon"],"ATS":[83.79281,21.38814,"Attabira"],"BZR":[84.99784,22.24787,"Bisra"],"RPRD":[83.33164,20.08466,"Rupra Road"],"PPO":[84.80532,22.22855,"Panposh"],"KLG":[84.73398,22.22204,"Kalunga"],"KXN":[84.66751,22.21236,"Kansbahal"],"SXN":[84.52008,22.16642,"Sonakhan"],"PNPL":[84.13961,21.91574,"Panpali"],"DTV":[84.09122,21.8971,"Dhutra"],"BUL":[85.06062,22.26646,"Bhalulata"],"SOGR":[84.46033,22.1524,"Sogra"],"SBPY":[84.00767,21.47651,"Sambalpur City"],"DFR":[83.43003,20.55478,"Deogan Road"],"BUDM":[83.27167,20.38493,"Badmal"],"MRBL":[83.01749,20.38546,"Muribahal"],"TRKR":[82.81441,20.56275,"Turekala Road"],"KDLR":[83.27708,20.12895,"Kandel Road"],"DMF":[84.9328,22.21391,"Dumetra"],"LTK":[84.89104,22.14067,"Lathikata"],"CJQ":[84.90946,22.06501,"Champajharan"],"CPE":[84.91956,22.02933,"Chandiposh"],"PSJ":[84.95013,21.98436,"Patasahi"],"BUF":[85.01004,21.96777,"Bimlagarh"],"BXF":[85.11932,21.84454,"Barsuan"],"LKNA":[82.66298,20.7301,"Lakhna"],"RNBT":[83.09544,20.3242,"Rahenbata"],"SFK":[83.19954,20.33777,"Sikir"],"BNRD":[83.49928,20.70658,"Balangir Road"],"KHPL":[83.53606,20.9491,"Khaliapali"],"DOBH":[83.73587,21.37169,"Deobahal"],"GBQ":[83.85754,21.41684,"Godbhaga"],"SLRA":[84.01463,21.50654,"Sarla"],"SSN":[84.03915,21.5594,"Sason"],"LPG":[84.03972,21.73252,"Lapanga"],"BXQ":[84.0165,21.80653,"Brundamal"],"GRCP":[83.34808,19.99095,"Ramchandrapur P.H."],"DPUR":[83.27161,19.97604,"Deypur P.H."],"KTRK":[83.05849,19.90397,"Kutrukhamar PH"],"BGKA":[84.97099,22.28677,"Bangurkela"]},"trains":[["08311","SBP-PTJ SPECIAL",8,[["SBP",695,695],["BRGA",738,740],["BLGR",810,815],["TIG",875,885],["KSNG",903,905]]],["08312","PTJ-SBP SPECIAL",32,[["KSNG",2570,2572],["TIG",2605,2615],["BLGR",2675,2680],["BRGA",2745,2747],["SBP",2835,2835]]],["12101","JNANESHWARI EXP",102,[["JSG",2595,2597],["ROU",2682,2690]]],["12102","JANANESWARI EXP",27,[["ROU",1590,1598],["JSG",1708,1710]]],["12129","AZAD HIND EXP",127,[["JSG",2630,2632],["GP",2684,2685],["ROU",2710,2718]]],["12130","AZAD HIND EXP",78,[["ROU",1672,1680],["GP",1706,1707],["JSG",1785,1787]]],["12151","LTT SHM SF EXP",24,[["JSG",2643,2645],["ROU",2722,2730]]],["12152","SAMARSATA EXP",96,[["ROU",1702,1710],["JSG",1813,1815]]],["12375","TBM JSME SF EXP",64,[["KSNG",1918,1920],["TIG",1940,1950],["BLGR",2005,2010],["BRGA",2070,2072],["SBP",2130,2140],["JSG",2220,2225],["ROU",2302,2310]]],["12376","JSME TBM EXP",8,[["ROU",1245,1250],["JSG",1345,1350],["SBP",1405,1415],["BRGA",1456,1458],["BLGR",1510,1515],["TIG",1570,1580],["KSNG",1598,1600]]],["12807","SAMTA EXPRESS",93,[["KSNG",860,862],["TIG",880,890],["KBJ",925,935],["HSK",955,957],["KRAR",990,992]]],["12808","SAMTA EXPRESS",118,[["KRAR",1913,1915],["HSK",1948,1950],["KBJ",1970,1980],["TIG",2030,2040],["KSNG",2060,2062]]],["12809","HOWRAH MAIL",127,[["JSG",2750,2755],["ROU",2830,2838]]],["12812","HTE LTT EXP",32,[["ROU",712,720],["JSG",830,832]]],["12833","ADI HWH EXP",127,[["JSG",1758,1760],["BMB",1788,1790],["GP",1813,1815],["ROU",1852,1860]]],["12834","HWH ADI SUF EXP",127,[["ROU",1757,1765],["GP",1790,1792],["BMB",1819,1820],["JSG",1890,1892]]],["12835","HTE SMVB EXP",5,[["ROU",1210,1215],["JSG",1345,1350],["SBP",1405,1415],["BRGA",1456,1458],["BLGR",1510,1515],["TIG",1570,1580],["KSNG",1598,1600]]],["12843","PURI ADI S F",116,[["NRLR",1680,1682],["KSNG",1702,1704],["TIG",1735,1745],["KBJ",1780,1790],["NPD",1828,1830],["KRAR",1844,1846]]],["12844","ADI PURI SF EXP",83,[["KRAR",2498,2500],["NPD",2515,2517],["KBJ",2565,2575],["TIG",2615,2625],["KSNG",2643,2645],["NRLR",2665,2667]]],["12859","GITANJALI EXP",127,[["JSG",1708,1710],["ROU",1787,1795]]],["12860","GITANJALI EXP",127,[["ROU",1172,1180],["JSG",1308,1310]]],["12869","CSMT HOWRAH EXP",1,[["JSG",2103,2105],["ROU",2177,2185]]],["12870","HWH CSMT SF EXP",32,[["ROU",1192,1200],["JSG",1323,1325]]],["12871","JNRD ISPAT EXP",74,[["BNDM",761,762],["ROU",777,785],["GP",811,812],["GPH",824,825],["BMB",839,840],["BEH",854,855],["JSG",885,890],["RGL",910,912],["SBP",950,960],["HKG",973,975],["BRGA",1008,1010],["BRPL",1025,1027],["DJX",1040,1042],["LSX",1060,1061],["BLGR",1080,1085],["SFC",1110,1111],["TIG",1155,1165],["KSNG",1180,1182],["LJR",1215,1235],["BWIP",1305,1310],["JNRD",1355,1355]]],["12872","ISPAT EXP",17,[["JNRD",135,135],["BWIP",170,175],["LJR",235,255],["KSNG",278,280],["TIG",305,315],["SFC",345,346],["BLGR",370,375],["LSX",390,391],["DJX",410,412],["BRPL",423,425],["BRGA",440,442],["HKG",470,472],["SBP",490,500],["RGL",520,522],["JSG",570,575],["BEH",592,593],["BMB",607,608],["GPH",619,620],["GP",633,635],["ROU",657,665]]],["12879","LTT BBS EXPRESS",72,[["JSGR",1400,1405],["SBP",1450,1470]]],["12880","BBS LTT S F",18,[["SBP",735,755],["JSGR",810,815]]],["12893","BBS PUKK SF EXP",127,[["SBP",665,675],["HKG",688,690],["BRGA",720,722],["BRPL",738,740],["LSX",766,768],["BLGR",805,825],["BHPI",840,842]]],["12894","PUKK BBS SF EXP",127,[["BHPI",805,807],["BLGR",865,885],["LSX",900,902],["BRPL",928,930],["BRGA",945,947],["HKG",972,974],["SBP",990,1000]]],["12905","SHALIMAR SF EXP",24,[["JSG",2595,2597],["ROU",2682,2690]]],["12906","SHM PBR SUF EXP",96,[["ROU",1590,1598],["JSG",1708,1710]]],["12949","KAVIGURU EXP",32,[["JSG",2643,2645],["ROU",2722,2730]]],["13287","SOUTH BIHAR EXP",112,[["JSG",810,815],["BEH",835,837],["BMB",850,852],["GP",878,880],["ROU",912,920]]],["13288","SOUTH BIHAR EXP",104,[["ROU",2092,2100],["GP",2128,2130],["BMB",2156,2158],["BEH",2182,2184],["JSG",2225,2230]]],["13351","DHN ALAPPUZHA EX",127,[["NXN",1104,1105],["BNDM",1123,1125],["ROU",1157,1165],["GP",1191,1193],["BMB",1221,1222],["JSG",1285,1290],["RGL",1310,1312],["SBP",1350,1360],["ATS",1385,1387],["BRGA",1402,1407],["BRPL",1422,1424],["BLGR",1465,1470],["TIG",1520,1530],["KSNG",1550,1552],["NRLR",1572,1574]]],["13352","ALLP DHN EXPRESS",127,[["NRLR",2538,2540],["KSNG",2565,2567],["TIG",2590,2600],["BLGR",2655,2660],["BRPL",2708,2710],["BRGA",2725,2730],["ATS",2750,2752],["SBP",2780,2790],["RGL",2828,2830],["JSG",2895,2900],["BMB",2929,2930],["GP",2955,2957],["ROU",2987,2995]]],["15027","MAURYA EXPRESS",117,[["SBP",545,545],["RGL",568,570],["JSG",620,625],["GP",675,676],["ROU",702,710]]],["15028","MAURYA EXPRESS",122,[["ROU",2082,2090],["GP",2119,2120],["JSG",2230,2235],["RGL",2255,2257],["SBP",2330,2330]]],["17005","HYB RXL EXP",16,[["JSG",2525,2527],["ROU",2605,2613]]],["17007","CHZ DBG EXPRESS",4,[["JSG",2525,2527],["ROU",2605,2613]]],["17008","DBG CHZ EXPRESS",32,[["ROU",1442,1447],["JSG",1543,1545]]],["17481","BSP TPTY EXP",68,[["KRAR",1158,1160],["NPD",1173,1175],["HSK",1195,1197],["KBJ",1220,1225],["TIG",1255,1265],["KSNG",1278,1280],["NRLR",1298,1300]]],["17482","TPTY BSP EXP",17,[["NRLR",2048,2050],["KSNG",2053,2055],["TIG",2070,2080],["KBJ",2115,2120],["HSK",2140,2142],["NPD",2166,2168],["KRAR",2185,2187]]],["18005","SAMBALESWARI EX",127,[["BZR",1726,1727],["ROU",1747,1755],["GP",1783,1785],["GPH",1799,1800],["BMB",1813,1815],["BEH",1829,1830],["JSG",1910,1920],["RGL",1940,1942],["SBP",1970,1980],["HKG",1998,2000],["BRGA",2030,2035],["BRPL",2050,2052],["LSX",2081,2083],["BLGR",2100,2105],["SFC",2130,2132],["TIG",2160,2170],["KSNG",2183,2188],["RPRD",2200,2202],["NRLR",2210,2212]]],["18006","SAMALESWARI EXP",127,[["NRLR",823,825],["RPRD",833,835],["KSNG",855,860],["TIG",875,885],["SFC",914,916],["BLGR",940,945],["LSX",960,962],["BRPL",988,990],["BRGA",1010,1015],["HKG",1045,1047],["SBP",1095,1105],["RGL",1135,1137],["JSG",1180,1185],["BEH",1203,1205],["BMB",1218,1220],["GPH",1233,1235],["GP",1248,1250],["ROU",1292,1300],["BZR",1319,1320]]],["18029","LTT SHALIMAR EXP",127,[["JSG",2985,2990],["BMB",3019,3020],["GP",3046,3048],["ROU",3082,3090]]],["18030","SHM LTT EXPRESS",127,[["ROU",1360,1368],["GP",1391,1393],["BMB",1419,1420],["JSG",1475,1480]]],["18107","INTERCITY EXP",121,[["ROU",1075,1075],["GP",1096,1098],["BMB",1126,1127],["JSG",1180,1185],["SBP",1240,1250],["BRGA",1292,1294],["BRPL",1310,1312],["BLGR",1350,1355],["TIG",1410,1420],["KSNG",1435,1437]]],["18108","JDB ROU EXPRESS",115,[["KSNG",1390,1392],["TIG",1415,1425],["BLGR",1475,1480],["BRPL",1520,1522],["BRGA",1538,1540],["SBP",1610,1620],["JSG",1715,1720],["BMB",1749,1750],["GP",1775,1777],["ROU",1850,1850]]],["18109","TATA  NITR EXP",80,[["BZR",606,607],["ROU",625,635],["PPO",644,645],["KLG",654,655],["KXN",664,665],["GP",674,675],["SXN",682,683],["GPH",694,695],["BMB",707,708],["BEH",722,723],["PNPL",729,730],["DTV",737,738],["JSG",875,885]]],["18110","NITR TATA EXP",80,[["JSG",840,855],["DTV",864,865],["PNPL",871,872],["BEH",879,880],["BMB",892,893],["GPH",906,907],["SXN",916,917],["GP",924,925],["KXN",933,934],["KLG",941,942],["PPO",949,950],["ROU",965,975],["BZR",986,987]]],["18111","TATA YPR EXP",16,[["ROU",1210,1215],["JSG",1345,1350],["SBP",1405,1415],["BRGA",1456,1458],["BLGR",1510,1515],["TIG",1570,1580],["KSNG",1598,1600]]],["18113","TATA BSP EXPRESS",121,[["BUL",1311,1312],["BZR",1317,1318],["ROU",1350,1360],["PPO",1369,1370],["KLG",1377,1378],["GP",1393,1395],["SOGR",1405,1406],["GPH",1412,1413],["BMB",1427,1428],["BEH",1437,1438],["PNPL",1445,1446],["JSG",1560,1570]]],["18114","BSP TATA EXPRESS",114,[["JSG",1375,1385],["PNPL",1399,1400],["BEH",1407,1408],["BMB",1419,1420],["GPH",1434,1435],["SOGR",1451,1452],["GP",1464,1465],["KLG",1479,1480],["ROU",1490,1500],["BZR",1514,1515],["BUL",1521,1522]]],["18117","RAJYARANI EXP",127,[["ROU",1280,1280],["GP",1304,1305],["GPH",1321,1322],["BMB",1337,1338],["BEH",1354,1355],["JSG",1395,1400],["SBPY",1450,1455]]],["18118","RAJYARANI EXP",127,[["SBPY",1680,1685],["JSG",1780,1785],["BEH",1800,1801],["BMB",1811,1813],["GPH",1827,1828],["GP",1841,1843],["ROU",1950,1950]]],["18189","TATA ERS EXP",111,[["BZR",445,446],["ROU",470,475],["GP",498,500],["BMB",524,525],["JSG",580,585],["SBP",645,655],["BRGA",695,700],["BLGR",763,768],["TIG",830,840],["KSNG",860,862]]],["18301","SBP RGDA EXPRES",127,[["SBP",365,365],["HKG",375,377],["ATS",390,392],["BRGA",405,410],["BRPL",425,427],["LSX",458,460],["BLGR",475,480],["DFR",494,496],["SFC",508,510],["BUDM",518,520],["TIG",545,555],["KSNG",572,574],["RPRD",586,588],["NRLR",594,596],["LJR",605,607]]],["18302","RGDA SBP EXPRESS",127,[["LJR",901,903],["NRLR",912,914],["RPRD",920,922],["KSNG",934,936],["TIG",950,960],["BUDM",980,982],["SFC",990,992],["DFR",1006,1008],["BLGR",1020,1025],["LSX",1040,1042],["BRPL",1067,1069],["BRGA",1083,1088],["ATS",1108,1110],["HKG",1140,1142],["SBP",1185,1185]]],["18309","SBP JAT EXPRESS",80,[["SBP",640,640],["RGL",660,662],["JSG",705,710],["BMB",734,735],["GP",759,760],["ROU",795,803]]],["18310","JAT SBP EXPRESS",5,[["ROU",3637,3645],["GP",3668,3670],["BMB",3697,3698],["JSG",3780,3785],["RGL",3805,3807],["SBP",3870,3870]]],["18311","SBP BOUDH EXP",1,[["SBP",1165,1165],["BRGA",1208,1210],["BRPL",1225,1227],["BLGR",1275,1295],["BHPI",1310,1312]]],["18312","BOUDH SBP EXP",4,[["BHPI",845,847],["BLGR",900,920],["BRPL",958,960],["BRGA",983,985],["SBP",1080,1080]]],["18313","BOUDH BBSN EXP",2,[["BHPI",512,514],["BLGR",575,595],["BRPL",638,640],["BRGA",655,657],["SBP",700,720]]],["18314","BBSN BOUDH EXP",2,[["SBP",1715,1735],["BRGA",1775,1777],["BRPL",1792,1794],["BLGR",1840,1860],["BHPI",1875,1877]]],["18403","BBS DHN EXPRESS",127,[["SBPY",1480,1485],["JSG",1570,1575],["ROU",1655,1660]]],["18404","DHN BBS EXPRESS",127,[["ROU",1395,1405],["JSG",1515,1520],["SBPY",1555,1560]]],["18407","PURI KORAPUT EXP",82,[["SBP",800,810],["BRGA",860,862],["BLGR",920,922],["TIG",985,995],["KSNG",1013,1015]]],["18408","KORAPUT PURI EXP",37,[["KSNG",680,682],["TIG",700,710],["BLGR",775,777],["BRGA",840,842],["SBP",890,900]]],["18421","PURI SONEPUR EXP",16,[["SBP",1545,1555],["BRGA",1597,1602],["BLGR",1660,1680],["BHPI",1695,1697]]],["18422","SONEPUR PURI EXP",32,[["BHPI",1160,1162],["BLGR",1230,1250],["BRGA",1300,1305],["SBP",1365,1375]]],["18425","PURI DURG EXP",127,[["SBP",1575,1585],["BRGA",1625,1630],["BRPL",1645,1647],["DJX",1658,1660],["LSX",1678,1680],["BLGR",1695,1700],["BUDM",1730,1732],["TIG",1770,1790],["MRBL",1808,1810],["KBJ",1825,1830],["HSK",1848,1850],["NPD",1872,1874],["KRAR",1890,1892]]],["18426","DURG PURI EXP",127,[["KRAR",1128,1130],["NPD",1145,1147],["HSK",1170,1172],["KBJ",1205,1210],["MRBL",1225,1227],["TIG",1245,1265],["BUDM",1285,1287],["BLGR",1325,1330],["LSX",1345,1347],["DJX",1365,1367],["BRPL",1378,1380],["BRGA",1395,1400],["SBP",1470,1480]]],["18451","TAPASWINI EXP",127,[["NXN",1034,1035],["ROU",1092,1100],["KLG",1119,1120],["GP",1135,1137],["GPH",1156,1157],["BMB",1171,1173],["BEH",1187,1188],["JSG",1255,1260],["RGL",1280,1282],["SBP",1325,1345]]],["18452","TAPASWINI EXP",127,[["SBP",1670,1690],["RGL",1716,1718],["JSG",1765,1770],["BEH",1785,1787],["BMB",1798,1800],["GPH",1813,1815],["GP",1828,1830],["KLG",1848,1850],["ROU",1877,1885],["NXN",1920,1921]]],["18477","UTKAL EXPRESS",88,[["BZR",1931,1932],["ROU",1954,1962],["GP",1990,1992],["BMB",2031,2032],["JSG",2075,2080]]],["18478","KALINGAUTKAL EXP",61,[["JSG",2230,2240],["BMB",2263,2265],["GP",2288,2290],["ROU",2322,2330],["BZR",2347,2348]]],["18517","KRBA VSKP EXP",65,[["KRAR",1315,1317],["NPD",1334,1336],["HSK",1358,1360],["KBJ",1380,1390],["MRBL",1403,1405],["TIG",1425,1435],["KSNG",1445,1447],["RPRD",1463,1465],["NRLR",1478,1480]]],["18518","VSKP KRBA EXP",96,[["NRLR",1556,1558],["RPRD",1565,1567],["KSNG",1580,1582],["TIG",1600,1610],["MRBL",1628,1630],["KBJ",1645,1655],["HSK",1673,1675],["NPD",1698,1700],["KRAR",1713,1715]]],["18523","VSKP BNRS EXP",8,[["KSNG",545,547],["TIG",570,580],["BLGR",635,637],["BRGA",695,697],["SBP",755,765],["RGL",785,787],["JSG",835,840],["GP",888,890],["ROU",927,935],["NXN",973,975]]],["18524","BNRS VSKP EXP",16,[["NXN",1839,1840],["ROU",1882,1890],["GP",1913,1915],["JSG",1995,2000],["RGL",2020,2022],["SBP",2055,2065],["BRGA",2105,2107],["BLGR",2160,2162],["TIG",2215,2225],["KSNG",2245,2247]]],["18529","DURG VSKP EXP",127,[["KRAR",1352,1354],["NPD",1364,1366],["HSK",1387,1389],["TRKR",1397,1399],["KBJ",1410,1412],["MRBL",1424,1426],["TIG",1450,1460],["KSNG",1478,1480],["KDLR",1488,1490],["RPRD",1498,1500],["NRLR",1506,1508],["LJR",1518,1520]]],["18530","VSKP DURG EXP",127,[["LJR",1349,1351],["NRLR",1360,1362],["RPRD",1368,1370],["KDLR",1377,1379],["KSNG",1386,1388],["TIG",1400,1410],["MRBL",1431,1433],["KBJ",1445,1447],["TRKR",1458,1460],["HSK",1468,1470],["NPD",1491,1493],["KRAR",1503,1505]]],["18573","VSKP BGKT EXP",16,[["KSNG",613,615],["TIG",630,640],["KBJ",670,680],["KRAR",745,747]]],["18574","BGKT VSKP EXP",64,[["KRAR",2980,2982],["KBJ",3030,3040],["TIG",3075,3085],["KSNG",3103,3105]]],["18641","HTE DURG EXP",20,[["ROU",1352,1357],["JSG",1450,1452]]],["18642","DURG HTE EXP",40,[["JSG",1603,1605],["ROU",1685,1695]]],["19021","BAM AMRIT BHARAT",127,[["KRAR",1586,1588],["KBJ",1635,1637],["TIG",1670,1680],["KSNG",1698,1700]]],["19022","AMRIT BHARAT EXP",127,[["KSNG",2008,2010],["TIG",2025,2035],["KBJ",2068,2070],["KRAR",2120,2122]]],["20807","HIRAKUD EXPRESS",100,[["SBP",770,790],["JSGR",850,855]]],["20808","HIRAKUND EXP",73,[["JSGR",3320,3325],["SBP",3390,3410]]],["20809","SBP NED S F",35,[["SBP",650,650],["ATS",670,672],["BRGA",693,695],["BLGR",745,750],["TIG",805,815],["KSNG",835,837]]],["20810","NED SBP SF EXP",70,[["KSNG",2312,2314],["TIG",2340,2350],["BLGR",2400,2405],["BRGA",2465,2467],["ATS",2486,2488],["SBP",2565,2565]]],["20813","PURI JU S F",8,[["SBP",1365,1385],["JSGR",1445,1450]]],["20814","JU PURI SF EXP",64,[["JSGR",2950,2955],["SBP",3005,3025]]],["20817","TEJAS RAJ EXP",64,[["SBPY",683,685],["JSG",753,755],["ROU",840,848]]],["20823","PURI AII S F",18,[["SBP",1750,1760],["BRGA",1802,1804],["BLGR",1860,1865],["TIG",1920,1940],["KBJ",1975,1980],["KRAR",2032,2034]]],["20824","AII PURI SF EXP",20,[["KRAR",3038,3040],["KBJ",3105,3110],["TIG",3145,3165],["BLGR",3217,3222],["BRGA",3278,3280],["SBP",3330,3340]]],["20827","JBP SRC HUMSAFAR",16,[["JSG",1895,1897],["ROU",1972,1980]]],["20828","HUMSAFAR EXP",8,[["ROU",1567,1572],["JSG",1668,1670]]],["20829","VANDE BHARAT EXP",111,[["KRAR",448,450],["KBJ",493,495],["TIG",525,530],["KSNG",540,542]]],["20830","VANDE BHARAT EXP",111,[["KSNG",1130,1132],["TIG",1145,1150],["KBJ",1175,1177],["KRAR",1220,1222]]],["20835","VANDE BHARAT EXP",113,[["ROU",840,840],["JSG",918,920],["SBPY",950,955]]],["20836","VANDE BHARAT EXP",113,[["SBPY",605,610],["JSG",673,675],["ROU",765,765]]],["20837","BBS JNRD S F",127,[["LJR",1882,1884],["BWIP",1930,1935],["JNRD",1995,1995]]],["20838","JNRD BBS S F",127,[["JNRD",1050,1050],["BWIP",1070,1075],["LJR",1105,1107]]],["20857","PURI SNSI SF EXP",32,[["SBP",1750,1760],["BRGA",1802,1804],["BLGR",1860,1865],["TIG",1920,1940],["KBJ",1970,1980],["KRAR",2032,2034]]],["20858","SNSI PURI EXP",1,[["KRAR",1960,1962],["KBJ",2025,2035],["TIG",2075,2095],["BLGR",2147,2152],["BRGA",2204,2206],["SBP",2250,2260]]],["20861","PURI ADI SF",8,[["SBP",1545,1555],["HKG",1570,1572],["BRGA",1600,1602],["BLGR",1660,1665],["TIG",1725,1745],["KBJ",1785,1790],["KRAR",1844,1846]]],["20862","ADI PURI EXP",32,[["KRAR",2498,2500],["KBJ",2570,2575],["TIG",2615,2635],["BLGR",2685,2690],["BRGA",2743,2745],["HKG",2783,2785],["SBP",2805,2815]]],["20971","UDZ SHM EXP",64,[["JSG",1505,1510],["ROU",1592,1600]]],["22169","SRC HUMSAFAR",8,[["JSG",1895,1897],["ROU",1972,1980]]],["22170","RKMP HUMSAFAR",16,[["ROU",1567,1572],["JSG",1668,1670]]],["22357","LTT GAYA SF EXP",32,[["JSG",2078,2080],["ROU",2152,2160]]],["22358","GAYA LTT SUP EXP",8,[["ROU",1630,1635],["JSG",1728,1730]]],["22805","BBS ANVT S F",64,[["SBPY",1020,1025],["JSG",1110,1115],["ROU",1202,1210]]],["22827","PURI ST S F",1,[["SBP",1545,1555],["BRGA",1600,1602],["BLGR",1660,1665],["TIG",1725,1745],["KBJ",1780,1790]]],["22828","SURAT PURI EXP",4,[["KBJ",1660,1670],["TIG",1705,1725],["BLGR",1777,1782],["BRGA",1838,1840],["SBP",1890,1900]]],["22839","INTERCITY EXP",123,[["ROU",300,300],["GP",323,325],["BMB",349,350],["BEH",361,362],["JSG",395,400],["RGL",420,422],["SBPY",454,456]]],["22840","INTERCITY SF EX",122,[["SBPY",1080,1082],["RGL",1098,1100],["JSG",1155,1160],["BEH",1178,1180],["BMB",1191,1193],["GP",1216,1218],["ROU",1275,1275]]],["22843","BSP BXR SF EXP",32,[["JSG",1405,1407],["GP",1456,1458],["ROU",1490,1495]]],["22845","PUNE HATIA EXP",9,[["JSG",2145,2147],["ROU",2222,2230]]],["22846","HTE PUNE SF EXP",34,[["ROU",1352,1357],["JSG",1450,1452]]],["22847","VSKP LTT S F",1,[["KSNG",780,782],["TIG",815,825],["KBJ",860,870],["KRAR",920,922]]],["22848","LTT VSKP EXPRESS",4,[["KRAR",1216,1218],["KBJ",1265,1275],["TIG",1315,1325],["KSNG",1343,1345]]],["22862","KBJ ISPAT EXP",74,[["KBJ",265,265],["TIG",295,315],["SFC",345,346],["BLGR",370,375],["LSX",390,391],["DJX",410,412],["BRPL",423,425],["BRGA",440,442],["HKG",470,472],["SBP",490,500],["RGL",520,522],["JSG",570,575],["GP",633,635],["ROU",657,665]]],["22865","LTT PURI EXPRESS",16,[["JSGR",1400,1405],["SBP",1450,1470]]],["22866","PURI LTT S F",4,[["SBP",735,755],["JSGR",810,815]]],["22893","SNSI HOWRAH EXP",64,[["JSG",2103,2105],["ROU",2177,2185]]],["22894","HWH SNSI SF EXP",16,[["ROU",1192,1200],["JSG",1323,1325]]],["58151","BRMP-BXF PASSENGER",94,[["ROU",475,485],["BNDM",500,501],["DMF",511,512],["LTK",525,526],["CJQ",540,541],["CPE",553,554],["PSJ",567,568],["BUF",580,581],["BXF",660,660]]],["58152","BXF-BRMP PASSENGER",126,[["BXF",875,875],["BUF",904,905],["PSJ",917,918],["CPE",930,931],["CJQ",943,944],["LTK",957,958],["DMF",972,973],["BNDM",983,984],["ROU",1010,1020]]],["58207","R-JNRD PASS",127,[["KRAR",971,973],["NPD",983,984],["LKNA",995,996],["HSK",1008,1009],["TRKR",1017,1018],["KBJ",1030,1035],["MRBL",1047,1048],["RNBT",1057,1058],["TIG",1075,1085],["KSNG",1102,1104],["KDLR",1111,1112],["RPRD",1119,1120],["NRLR",1126,1127],["LJR",1140,1160],["BWIP",1210,1215],["JNRD",1305,1305]]],["58208","JNRD-R PASS",127,[["JNRD",90,90],["BWIP",110,115],["LJR",180,200],["NRLR",214,215],["RPRD",221,222],["KDLR",229,230],["KSNG",237,239],["TIG",260,270],["RNBT",284,285],["MRBL",294,295],["KBJ",310,315],["TRKR",326,327],["HSK",340,341],["LKNA",358,359],["NPD",370,371],["KRAR",381,383]]],["58213","TIG-BSP PASS",124,[["TIG",600,600],["SFK",613,615],["BUDM",624,626],["SFC",634,636],["DFR",649,651],["BLGR",665,670],["BNRD",675,677],["LSX",690,692],["KHPL",702,704],["DJX",715,717],["BRPL",728,730],["BRGA",745,750],["DOBH",764,765],["ATS",772,774],["GBQ",790,792],["HKG",810,812],["SBP",830,840],["SLRA",855,857],["SSN",870,872],["RGL",885,887],["LPG",900,902],["BXQ",930,932],["JSGR",975,980]]],["58214","BSP-TIG PASS",127,[["JSGR",730,735],["BXQ",745,747],["LPG",760,762],["RGL",775,777],["SSN",790,792],["SLRA",805,807],["SBP",830,840],["HKG",857,859],["GBQ",868,870],["ATS",879,881],["DOBH",888,889],["BRGA",900,905],["BRPL",920,922],["DJX",933,935],["KHPL",951,953],["LSX",963,965],["BNRD",978,980],["BLGR",985,990],["DFR",1013,1015],["SFC",1035,1037],["BUDM",1065,1067],["SFK",1095,1097],["TIG",1140,1140]]],["58217","TIG-R PASS",126,[["TIG",1190,1190],["RNBT",1205,1207],["MRBL",1217,1219],["KBJ",1235,1245],["TRKR",1258,1260],["HSK",1270,1272],["LKNA",1285,1287],["NPD",1300,1302],["KRAR",1313,1315]]],["58218","R-TIG",125,[["KRAR",240,242],["NPD",253,255],["LKNA",267,269],["HSK",282,284],["TRKR",293,295],["KBJ",315,325],["MRBL",345,347],["RNBT",374,376],["TIG",420,420]]],["58303","SBP-JNRD PASSENGER",127,[["SBP",420,420],["HKG",432,434],["GBQ",443,445],["ATS",454,456],["DOBH",463,464],["BRGA",475,480],["BRPL",495,497],["DJX",508,510],["KHPL",521,523],["LSX",533,535],["BNRD",548,550],["BLGR",555,560],["DFR",575,577],["SFC",590,592],["BUDM",602,604],["SFK",614,616],["TIG",640,650],["KSNG",668,670],["KDLR",678,680],["RPRD",688,690],["NRLR",698,700],["LJR",710,730],["GRCP",749,751],["DPUR",764,766],["BWIP",785,790],["KTRK",810,812],["JNRD",890,890]]],["58304","JNRD-SBP PASSENGER",127,[["JNRD",585,585],["KTRK",595,597],["BWIP",610,615],["DPUR",628,630],["GRCP",640,642],["LJR",680,700],["NRLR",715,717],["RPRD",724,726],["KDLR",734,736],["KSNG",744,746],["TIG",760,770],["SFK",788,790],["BUDM",803,805],["SFC",818,820],["DFR",833,835],["BLGR",850,855],["BNRD",860,862],["LSX",875,877],["KHPL",887,889],["DJX",906,908],["BRPL",935,937],["BRGA",960,965],["DOBH",980,981],["ATS",988,990],["GBQ",1003,1005],["HKG",1018,1020],["SBP",1065,1065]]],["58305","BLGR-PUKK PASSENGER",127,[["BLGR",580,580],["BHPI",593,595]]],["58306","PUKK-BLGR PASSENGER",127,[["BHPI",940,942],["BLGR",990,990]]],["58307","BLGR-PUKK PASSENGER",127,[["BLGR",1065,1065],["BHPI",1080,1082]]],["58308","PUKK-BLGR PASSENGER",127,[["BHPI",1410,1412],["BLGR",1435,1435]]],["58309","BLGR-SNPU PASSENGER",127,[["BLGR",1260,1260],["BHPI",1275,1277]]],["58310","SNPU-BLGR PASSENGER",127,[["BHPI",334,336],["BLGR",360,360]]],["58503","BWIP-VSKP PASSENGER",127,[["BWIP",75,75],["DPUR",93,94],["GRCP",106,107],["LJR",120,121]]],["58504","VSKP-BWIP PASSENGER",127,[["LJR",1429,1430],["GRCP",1443,1444],["DPUR",1456,1457],["BWIP",1485,1485]]],["58527","R-VSKP PASSENGER",127,[["KRAR",465,470],["NPD",485,487],["LKNA",500,502],["HSK",518,520],["TRKR",533,535],["KBJ",550,560],["MRBL",573,575],["RNBT",585,587],["TIG",605,615],["KSNG",630,635],["KDLR",650,652],["RPRD",663,668],["NRLR",678,680],["LJR",690,692]]],["58528","VSKP-R PASSENGER",127,[["LJR",675,677],["NRLR",693,695],["RPRD",705,710],["KDLR",722,724],["KSNG",732,737],["TIG",750,760],["RNBT",775,777],["MRBL",786,788],["KBJ",805,815],["TRKR",826,828],["HSK",836,838],["LKNA",850,852],["NPD",863,865],["KRAR",875,880]]],["58659","HTE-ROU PASS",127,[["NXN",1286,1287],["BGKA",1299,1300],["BNDM",1314,1315],["ROU",1395,1395]]],["58660","ROU-HTE PASS",127,[["ROU",250,250],["BNDM",262,263],["BGKA",279,280],["NXN",301,303]]],["68025","CKP-ROU MEMU",127,[["BUL",463,464],["BZR",469,470],["BNDM",477,478],["ROU",520,520]]],["68026","ROU-CKP MEMU",127,[["ROU",960,960],["BNDM",971,972],["BZR",979,980],["BUL",986,987]]],["68043","TATA-ROU MEMU",27,[["BUL",1091,1093],["BZR",1103,1105],["ROU",1175,1175]]],["68044","ROU-TATA MEMU",90,[["ROU",310,310],["BZR",324,326],["BUL",331,333]]]],"routes":{"BRGA-SBP":[-1,-2,-3,-4,-5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64],"BLGR-BRGA":[65,66,67,68,69,-70,71,72,73,74,-75,76,-77,-78,79,-80,-81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118,119,120,121,122,123,124,125,-126,-127,-128,-129,-130,-131,-132,-133,-134,-135,136,137,138,139,140,141,142,143,144,145,146,147,148,149,150,151,152,153,154,155,156,157,158,159,160,-161,-162,-163,-164,-165],"BLGR-TIG":[-166,-167,-168,-169,-170,-171,-172,-173,-174,-175,-176,-177,-178,-179,-180,-181,-182,-183,-184,-185,-186,-187,-188,-189,-190,-191,-192,-193,194,195,196,197,198,199],"KSNG-TIG":[-200,-201,-202,-203,-204,-205,-206],"JSG-ROU":[207,208,209,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224,225,226,227,228,229,230,231,232,233,234,235,236,237,238,239,240,241,242,243,244,245,246,247,248,249,250,251,252,253,254,255,256,257,258,259,260,261,262,263,264,265,266,267,268,269,270,271,272,273,274,275,276,277,278],"GP-JSG":[-279,-280,-281,-282,-283,-284,-285,-286,-287,-288,-289,-290,-291,-292,-293,-294,-295,-296,-297,-298,-299,-300,-301,-302,-303,-304,-305,-306,-307,-308,-309,-310,-311,-312,-313,-314,-210,-209,-208,-207],"GP-ROU":[315,316,256,257,258,259,260,261,262,263,264,265,266,267,268,269,270,271,272,273,274,275,276,277,278],"JSG-SBP":[-317,-318,-319,-320,-321,-322,-323,-324,-325,-326,327,328,329,330,331,332,333,334,335,336,337,338,339,340,341,342,343,344,345,-346,347,348,349,350,351,352,353,354,355,356,357,358,359,360,361,-362,-363,-364,-365,-366,-367,-368,-369,-370,-371,-372,-373,-374,-375,-376,-377,-378,-379,-380,-381,-382,-383,-384,-385,-386,-387,-388,-389,-390,-391,-392,-393,-394,-395,-396,-397,-398,-399,-400,-401,-402,-403,-404,-405,-406,-407,-408,-409,-410,-411],"KBJ-TIG":[412,413,414,415,416,417,418,419,420,421,422,423,424,425,426,427,428,429,430,431,432,433,434,435,436,437,195,196,197,198,199],"HSK-KBJ":[438,439,440,441,442,443,444,445,446,447,448,449,450,451],"HSK-KRAR":[-452,-453,-454,-455,-456,-457,-458,-459,-460,-461,-462,-463,-464,-465,-466,-467,-468,-469,-470,-471,-472,-473,-474,-475,-476,-477,-478,-479,-480,-481,-482,-483,-484,-485],"BMB-JSG":[-297,-298,-299,-300,-301,-302,-303,-304,-305,-306,-307,-308,-309,-310,-311,-312,-313,-314,-210,-209,-208,-207],"BMB-GP":[296,295,294,293,292,291,290,289,288,287,286,285,284,283,282,281,280,279],"KSNG-NRLR":[486,487,488,489,490,491,492,493],"KBJ-NPD":[-451,-450,-449,-448,-447,-446,-445,-444,-443,-442,-441,-440,-439,-438,-452,-453,-454,-455,-456,-457,-458,-459,-460,-461,-462,-463,-464,-465,-466,-467,-468,-469,-470,-471,-472,-473,-474,-475,-476,-477],"KRAR-NPD":[485,484,483,482,481,480,479,478],"BNDM-ROU":[-494,-495,-496,-497,-498,-499,-500,-501,-502,-503],"GP-GPH":[-279,-280,-281,-282,-283,-284,-285,-286,-287,-288,-289,-290],"BMB-GPH":[296,295,294,293,292,291],"BEH-BMB":[299,298,297],"BEH-JSG":[-300,-301,-302,-303,-304,-305,-306,-307,-308,-309,-310,-311,-312,-313,-314,-210,-209,-208,-207],"JSG-RGL":[-317,-318,-319,-320,-321,-322,-323,-324,-325,-326,327,328,329,330,331,332,333,334,335,336,337,338,339,340,341,342,343,344,345,-346,347,348,349,350,351,352,353,354,355,356,357,358,359,360,361,-362,-363,-364,-365,-366],"RGL-SBP":[-367,-368,-369,-370,-371,-372,-373,-374,-375,-376,-377,-378,-379,-380,-381,-382,-383,-384,-385,-386,-387,-388,-389,-390,-391,-392,-393,-394,-395,-396,-397,-398,-399,-400,-401,-402,-403,-404,-405,-406,-407,-408,-409,-410,-411],"HKG-SBP":[54,55,56,57,58,59,60,61,62,63,64],"BRGA-HKG":[-1,-2,-3,-4,-5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53],"BRGA-BRPL":[165,164,163,162,161,-160,-159,-158,-157,-156,-155,-154,-153,-152,-151,-150,-149,-148,-147,-146,-145,-144,-143,-142,-141,-140,-139,-138,-137,-136,135,134,133,132,131,130,129,128,127,126,-125,-124,-123,-122],"BRPL-DJX":[-121,-120,-119,-118,-117,-116,-115,-114,-113,-112,-111,-110,-109,-108,-107,-106,-105,-104,-103,-102,-101,-100,-99,-98,-97,-96,-95,-94,-93,-92,-91],"DJX-LSX":[-90,-89,-88,-87,-86,-85,-84,-83,-82,81,80,-79],"BLGR-LSX":[65,66,67,68,69,-70,71,72,73,74,-75,76,-77,-78],"BLGR-SFC":[-166,-167,-168,-169,-170,-171,-172,-173,-174,-175,-176,-177,-178],"SFC-TIG":[-179,-180,-181,-182,-183,-184,-185,-186,-187,-188,-189,-190,-191,-192,-193,194,195,196,197,198,199],"KSNG-LJR":[486,487,488,489,490,491,492,493,504,505,506,507,508,509],"BWIP-LJR":[510,511,512,513,514,515,516,517,518,519,520,521,522,523,524,525,526,527,528,529,530,531,532,533,534,535,536,537,538,539,540,541,542,505,506,507,508,509],"BWIP-JNRD":[-543,-544,-545,-546,-547,-548,-549,-550,-551,-552,-553,-554,-555,-556,-557,-558,-559,-560,-561,-562,-563,-564,-565,-566,-567,-568,-569,-570,-571,-572,-573,-574,-575,-576,-577,-578,-579,-580,-581,-582,-583],"JSGR-SBP":[584,585,586,587,588,589,590,591,592,593,594,595,596,597,598,599,-600,601,602,603,604,605,606,607,608,609,610,611,612,613,-614,-615,-616,-617,-618,-619,-620,-621,-622,-623,-624,-625,-626,-627,-628,-629,-630,-631,-632,-633,-634,-635,-636,-637,-638,-639,-640,-641,-642,-643,-644,-645,-646,-647,-648,-649,-650,-651,-652,-653,-654,-655,-656,-657,-658,-406,-407,-408,-409,-410,-411],"BRPL-LSX":[-121,-120,-119,-118,-117,-116,-115,-114,-113,-112,-111,-110,-109,-108,-107,-106,-105,-104,-103,-102,-101,-100,-99,-98,-97,-96,-95,-94,-93,-92,-91,-90,-89,-88,-87,-86,-85,-84,-83,-82,81,80,-79],"BHPI-BLGR":[-659,-660,-661,-662,-663,-664,-665,-666,-667,-668,-669,-670,-671,-672,-673,-674,-675,-676,-677,-678,-679,-680,-681,-682,-683,-684,-66,-65],"BNDM-NXN":[685,686,687,688,689,690,691,692,693,694,695,696,697,698,699,700,701,702,-703,-704,-705,-706,-707,-708,-709,-710,-711,-712,-713,-714,-715,-716,-717,-718,-719,-720,-721,-722,-723,-724,-725,-726,-727],"ATS-SBP":[728,729,730,731,732,733,734,735,736,737,738,739,740,741,742,743,744,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64],"ATS-BRGA":[-745,-746,-747,-748,-749,-750,-751,-752,-753,-754,-755,-756,-757,-758,-13,-12,-11,-10,-9,-8,-7,-6,5,4,3,2,1],"BLGR-BRPL":[65,66,67,68,69,-70,71,72,73,74,-75,76,-77,-78,79,-80,-81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118,119,120,121],"HSK-NPD":[-452,-453,-454,-455,-456,-457,-458,-459,-460,-461,-462,-463,-464,-465,-466,-467,-468,-469,-470,-471,-472,-473,-474,-475,-476,-477],"BZR-ROU":[-759,-760,-761,-762,-763,-764,-765,-766,-767,-768,-494,-495,-496,-497,-498,-499,-500,-501,-502,-503],"KSNG-RPRD":[769,770,771],"NRLR-RPRD":[-772,-773,-774,-775],"PPO-ROU":[776,777],"KLG-PPO":[778,779,780,781,782],"KLG-KXN":[-783,-268,-267,-266,-265,-264,-263,-262],"GP-KXN":[315,316,256,257,258,259,260,261],"GP-SXN":[-279,-280,-281,-282,-283,-284],"GPH-SXN":[290,289,288,287,286,285],"BEH-PNPL":[-300,-301],"DTV-PNPL":[304,303,302],"DTV-JSG":[-305,-306,-307,-308,-309,-310,-311,-312,-313,-314,-210,-209,-208,-207],"BUL-BZR":[-784,-785,-786,-787,-788,-789],"GP-KLG":[315,316,256,257,258,259,260,261,262,263,264,265,266,267,268,783],"GP-SOGR":[-790,-250,-249,-248,-247,-246,-245,-244,-243,-242],"GPH-SOGR":[290,289,288,791],"JSG-PNPL":[207,208,209,210,314,313,312,311,310,309,308,307,306,305,304,303,302],"KLG-ROU":[792,272,273,274,275,276,277,278],"JSG-SBPY":[-317,-318,-319,-320,-321,-322,-323,-324,-325,-326,327,328,329,330,331,332,333,334,335,336,337,338,339,340,341,342,343,344,345,-346,347,348,349,350,351,352,353,354,355,356,357,358,359,360,361,-362,-363,-364,-365,-366,-367,-368,-369,-370,-371,-372,-373,-374,-375,-376,-377,-378,-379,-380,-381,-382,-383,-384,-385,-386,-387,-388,-389,-390,-391,-392,-393,-394,-395,-396,-793,-794,-795,-796,-797,-798,-799,800,801,802],"ATS-HKG":[728,729,730,731,732,733,734,735,736,737,738,739,740,741,742,743,744,45,46,47,48,49,50,51,52,53],"BLGR-DFR":[-166,-167,-168,-169,-170,-171,-172],"DFR-SFC":[-173,-174,-175,-176,-177,-178],"BUDM-SFC":[184,183,182,181,180,179],"BUDM-TIG":[-185,-186,-187,-188,-189,-190,-191,-192,-193,194,195,196,197,198,199],"LJR-NRLR":[-509,-508,-507,-506,-505,-504],"BLGR-BUDM":[-166,-167,-168,-169,-170,-171,-172,-173,-174,-175,-176,-177,-178,-179,-180,-181,-182,-183,-184],"MRBL-TIG":[418,419,420,421,422,423,424,425,426,427,428,429,430,431,432,433,434,435,436,437,195,196,197,198,199],"KBJ-MRBL":[412,413,414,415,416,417],"NXN-ROU":[727,726,725,724,723,722,721,720,719,718,717,716,715,714,713,712,711,710,709,708,707,706,705,-803,-804,-805,-806,-807,-808,-809,-810,-811,-812,-813,-814],"HSK-TRKR":[438,439,440,441,442,443,444],"KBJ-TRKR":[-451,-450,-449,-448,-447,-446,-445],"KDLR-KSNG":[-770,-769],"KDLR-RPRD":[771],"KBJ-KRAR":[-451,-450,-449,-448,-447,-446,-445,-444,-443,-442,-441,-440,-439,-438,-452,-453,-454,-455,-456,-457,-458,-459,-460,-461,-462,-463,-464,-465,-466,-467,-468,-469,-470,-471,-472,-473,-474,-475,-476,-477,-478,-479,-480,-481,-482,-483,-484,-485],"RGL-SBPY":[-367,-368,-369,-370,-371,-372,-373,-374,-375,-376,-377,-378,-379,-380,-381,-382,-383,-384,-385,-386,-387,-388,-389,-390,-391,-392,-393,-394,-395,-396,-793,-794,-795,-796,-797,-798,-799,800,801,802],"BNDM-DMF":[685,686,687,688,689,690,691,692,693,815,-816,-817,-818,-819,-820],"DMF-LTK":[-821,-822,-823,-824,-825,-826,-827,-828,-829,-830],"CJQ-LTK":[831,832,833,834,-835,-836,837,838],"CJQ-CPE":[-839,-840,841,842,-843,-844,-845,-846,847,848,849,-850,-851,-852],"CPE-PSJ":[-853,-854,-855,856,857,858,859,860,861,862],"BUF-PSJ":[-863,-864,-865,-866,-867,-868,-869,-870,-871,-872,-873,-874,-875],"BUF-BXF":[876,877,878,879,880,881,882,883,884,885,886,887,888,889,890,-891,-892,-893],"LKNA-NPD":[-463,-464,-465,-466,-467,-468,-469,-470,-471,-472,-473,-474,-475,-476,-477],"HSK-LKNA":[-452,-453,-454,-455,-456,-457,-458,-459,-460,-461,-462],"MRBL-RNBT":[418,419,420,421,422,423,424,425,426,427,428],"RNBT-TIG":[429,430,431,432,433,434,435,436,437,195,196,197,198,199],"SFK-TIG":[-189,-190,-191,-192,-193,194,195,196,197,198,199],"BUDM-SFK":[-185,-186,-187,-188],"BLGR-BNRD":[65,66,67,68],"BNRD-LSX":[69,-70,71,72,73,74,-75,76,-77,-78],"KHPL-LSX":[-894,895,81,80,-79],"DJX-KHPL":[-90,-89,-88,-87,-86,-896,-897],"BRGA-DOBH":[-1,-2,-3,-4,-5,6,7,8,9,10,11,12,13,758,757,756],"ATS-DOBH":[-745,-746,-747,-748,-749,-750,-751,-752,-753,-754,-755],"ATS-GBQ":[728,729,730,731,732,733,734,735,736,737,738,739,740,741],"GBQ-HKG":[742,743,744,45,46,47,48,49,50,51,52,53],"SBP-SLRA":[411,410,409,408,407,406,658,657,656,655,654,653,652,651,650,649],"SLRA-SSN":[648,647,646,645,644,643,642,641,640,639,638,637,636,635,634,633,632,631],"RGL-SSN":[-367,-368,-369,-898,-622,-623,-624,-625,-626,-627,-628,-629,-630],"LPG-RGL":[607,899,355,356,357,358,359,360,361,-362,-363,-364,-365,-366],"BXQ-LPG":[593,594,595,596,597,598,599,-600,601,602,603,604,605,606],"BXQ-JSGR":[-592,-591,-590,-589,-588,-587,-586,-585,-584],"GRCP-LJR":[532,533,534,535,536,537,538,539,540,541,542,505,506,507,508,509],"DPUR-GRCP":[524,525,526,527,528,529,530,531],"BWIP-DPUR":[510,511,512,513,514,515,516,517,518,519,520,521,522,523],"BWIP-KTRK":[-543,-544,-545,-546,-547,-548,-549,-550,-551,-552,-553,-554,-555,-556,-557],"JNRD-KTRK":[583,582,581,580,579,578,577,576,575,574,573,572,571,570,569,568,567,566,565,564,563,562,561,560,559,558],"BGKA-NXN":[-710,-711,-712,-713,-714,-715,-716,-717,-718,-719,-720,-721,-722,-723,-724,-725,-726,-727],"BGKA-BNDM":[709,708,707,706,705,704,703,-702,-701,-700,-699,-698,-697,-696,-695,-694,-693,-692,-691,-690,-689,-688,-687,-686,-685],"BNDM-BZR":[768,767,766,765,764,763,762,761,760,759]},"lines":["gro}N{reaCAH","sjo}NujfaCsFxV","_io}N}ofaCs@fD","cho}N{rfaC[|A","{ao}NyahaChA~EPvBGbFQpAiGnY","{ao}NyahaC{@mBgBgC}CoCcE}BoKoE","q~o}NmxhaC{Cq@yBWgEI}hAFoBAwDWcE}@eBk@qBaAsg@u^gDiBcC_AkCu@{Dy@cCYabBcN","_qx}NmyjaCmK{@","m}x}Ni{jaCgu@gGiCUkB[","k{z}NcekaCwFyA","cc{}N}gkaCyf@aP","}j|}N_ykaCsMeEuGeB_LmBeFq@","mv}}NkglaCux@kKmc@kG","qt`~Nc|laC}Aa@","ow`~Ne}laCoAS","_z`~Ny}laCkWaE","kra~N{cmaCw@M","cta~NidmaCa[_F","epb~NikmaCaFy@","gwb~NcmmaCoLkB","wdc~NopmaCcIuA","{nc~NesmaCy@M","upc~NssmaCyz@uMaY_E}f@mGaE{@cHoBeIwC}PcH{Bu@iHuAwGu@","woi~NajoaCqN}A","i_j~N_moaCiY_DsIkAgFeA_Dy@sE_B","cwk~Nk{oaCaFkB","e~k~Nw~oaCkWuJ","qvl~NmjpaCk@S","}wl~NakpaCsVkJ","qom~NmvpaCaFmB","svm~N{ypaCoM{EuC}@cBa@gGu@","eun~NmeqaCyGs@","_~n~NagqaCsHeAyA_@wAi@oE{BcKgHyVuRuNqKiMcKuCiB","izq~NkhsaC[Q","e{q~N}hsaCkGiDaE_B}LsD","qwr~N{vsaCah@sN","s`t~NoftaCg@O","{at~N_gtaCos@gRai@aO","m`w~NijuaC[@","iaw~NgjuaCmFmAkDa@aG[iEG}Fe@_Eu@kI}B","ytx~NuuuaC{Cw@","uyx~NmwuaC{QaF","qly~No~uaCi`@oK","{mz~N_kvaCiFwA","euz~NwmvaCk|@aV","qr|~NydwaCkA[","}t|~NuewaCalAa\\eDwAcBgAcCsBaBgBoBmDo@gBo@iCuG}_@","u``_Oq|yaCCM","y``_O_}yaC{A_K","uc`_O_izaCGS","}c`_OsizaCiNiz@cL}o@{@wD{e@seB","cib_OgbabCcDsL","gnb_O{oabCgHaW","owb_O}gbbCkH_X","{`c_O}`cbCqAcF","mcc_OahcbCuJo]","coc_OqfdbC}@qD","aqc_OcldbCgAsCe@{@gBuBiC{AsQkJ","und_OqdebCkj@eY","aze_Ow~ebCaEkAaDO}CZ}IvBcBXkDXkYn@sSp@_F\\{B^mFvAmCdAwAt@ue@fZ","wlj_OotdbCgAp@","_oj_O}rdbC{s@fd@{DfBaCv@wEjAkCf@","}xl_OaecbCsCn@","q}l_OqccbCsVhG","sor|N_zg}BqEuN","evr|Nuih}BeHyV","k_s|Noai}B{D_Nm@kCg@kEaDsf@","_ms|N{bk}BOgC","oms|Ncgk}BImA","yes|Nmsn}Bp@zh@CtDKjB_@xCs@|CwCbKo@lCc@|CQ`CCfDr@jM","yes|Nmsn}BCoA","}es|N}un}BsBybB","qis|Nwyq}BCaA","uis|Ny{q}Bc@{ZIyAy@{Fcf@anBgB{Hm@}Eca@amEy@}KIgJd@qlA","w{u|Nwma~BAtV","w{u|Nwma~BP_n@CyCMeBq@iFoAmEoQ}c@m@yB_@sCGgDl@yJ","csv|Nyte~BMzB","qkv|Nixg~BqFnbA","qkv|Nixg~BdD}l@N_EEuEk@kFg@}By@gCweAmlC_Mo[i@iBsAiGaY{}AeIgc@uHic@oFgXsHua@W{DHgHjDyYpCyS","mxz|Ns{x~BIl@","arz|N_yy~BkEj\\","arz|N_yy~Bh@{FFaCSaEq@gD","urz|Ngpz~Be@sA","{sz|N{rz~BoKsT","k`{|Noh{~Bi@mA","ua{|N}j{~B_]wq@wAiDs@cCe@{BcS_zA","ky||N_f`_CsFwa@","_a}|Nwha_C_CcSKuBAqBXoFrBkQFcBG{DMgByb@cvDc@}EY}Fc@}sBD{SKiMi@cFm@oCqLo]","yx~|Noro_CqIoW","kc_}N_kp_CY{@","ed_}N{lp_CcHeT","im_}Nabq_Ce@uA","on_}Nwdq_Cop@cqB","_`a}N{vt_CsLk^","sma}Ngvu_CIQ","}ma}Nyvu_CyCoJe@sB","}sa}N}ev_CYoA","wta}Nmhv_CqH{[","i~a}Niew_Ck`@ecB","u_c}Noiz_CeJea@aAuGq@oH","onc}N{}{_CAQ","qnc}Nm~{_CIuA","{nc}Nca|_CQcB","moc}Ngd|_CcEyd@","quc}Naj}_CAM","suc}Noj}_CkCm[","_zc}N}f~_C]qD","}zc}Nol~_CyFoo@","wbd}N_}_`CkAaN","ced}Nal``C}Ggw@","and}Nidb`CCU","end}N_eb`CwK}nA","}zd}N}td`Ck@kG}AkJaDsL","ide}Nive`CqJw\\","{oe}Natf`C[gA","wpe}Nivf`CkFgR","cxe}Nqig`Ck@sB","oye}Nemg`CsAwE","c|e}N}sg`C_AeD","c~e}Ncyg`CqFyR","uef}N}lh`Ce@cB","{ff}Naph`Ci@mB","ehf}Nosh`CeGqT","kpf}Naii`Ce@eB","qqf}Ngli`C_A_Dk@uC","ytf}N}hj`C]pEH~GNlB","srf}Nerj`CeAfH","krf}Nasj`CGZ","gnf}Nick`CcCfO","cnf}N}ck`CCR","_kf}Napk`CcBbK","eff}Nqcl`CyCnR","kcf}Nmnl`CyAzI","gcf}N}nl`CCN","k`f}N_in`CXd_@CzB[tHc@|Dq@jE","k`f}N_in`Cw@g~@","cbf}Nghp`C?K","cbf}Nshp`CA{@","ebf}Nojp`CS}V","ybf}Nmbq`CKgIQuB","wcf}Nkpq`CCQ","{cf}N}pq`Ce@eBa@aAeCiE","ijf}No|q`CuA}B","_mf}Nm`r`CuEoH{A{C","qvf}Nynr`CgPc]","ygg}N}ls`Cc`@ay@","}hh}N_gu`CKU","iih}Nugu`Csf@ydAeByCeC}CgCwBmBuAaGmCwBs@c\\kH","}hk}Ncmx`C_Ba@","}kk}Nenx`C}a@qJiNaF{PuG","apm}Noiy`CsKcE","u|m}Nsoy`C}UuI","ssn}Nizy`C[M","otn}Nwzy`CqKsEkEyCwBsBuBeCcCqEeAyCcAcGoGek@","y_p}Num|`CEa@","_`p}Nwn|`C{E_c@","{fp}Nwr}`CAK","}fp}Ncs}`C_@oD","}gp}Nsx}`CGa@","ehp}Nuy}`CoOqvA","eep}NkvcaCsS|_Ai@jDUhD@bG`BjP","udp}NcxcaCOv@","kzo}NoxdaCiIj_@","syo}Na{daCWpA","iro}NqreaCiFnV","ynr|N_xg}BY_A","ebr|Nowf}BeB}GmHqV","q}q|Nalf}BsCmJ","e|q|Nohf}Bk@qB","{pg|N{ay|BeBmEgCaEwD}DiDaCkCuAudBws@_DsB}@{@kI{J}AqAwBsAyB}@kReGyEyBoDkDeB}Bwf@ct@}BwDq@sBe@gCqIsl@uAmGsAuDqp@k|AiCsG{ZkeA","spg|Ngay|BGS","u|e|Nkrm|B`BgiFCmF_@_Ew@eEaBcFap@{hB","are|Nazi|BqE{h@_AsIgAkQG_ILmf@","eoe|Nihi|B{AwP","yl}{Noz_|BgKsSsbAcbBwa@kq@_HoLyAuBwAcB_B{A}AiAeGuDc_Bmy@eBeAoDgDyAyBo@oAo@qB]gB[oCsA_P","ok}{Ncx_|Bi@kA","mxs{Nekv{Bc`@u[qLaKy~BcmBseA}|@iHkIaKwK_E{EiPu[gPm\\","}is{Nu~u{BoMoK","}ur{Numu{B_S_P","oyq{Nyyt{BwL}FwBqA}IkH","ubq{Nqlt{ByUgL","{wg{Nqpl{BkLeA_Fo@iCo@mFoByD}B{QgOiyDacDmH}GmB}BwCkEsDgHqGyKyAaBgD{CcC_BuJyE","sug{Ngpl{BgAI","}~f{Nyll{BuUmB","u`f{Nghl{Bg]qC","o}e{Nygl{BeBM","yme{Nmel{BuNkA","c|xzNafc{Buf@iUsC_BkBuAgBcBmBwBeBwCuA_Dq@eC_Mi`@wBoEsBgCqBoBqO{KwQiLsGqEmCkCeCyDyAsCgf@srAwAaCwB{BgCkB{D}Asx@uTuIcBkGq@{[oCcaBuM","i`wzNedb{Byz@{`@","g_wzNqcb{Ba@S","c{uzNgoa{Bcc@iS","ozuzN{na{BSK","oynzNguyzB~JiF|FuDfToOvAsArAgBdAwBp@mCZsC?kCWiCk@eCgAcCuAmBkb@oe@kCyBkDyBaBu@uDqAuCs@olAqWkC{@oFkCaDoCmf@ud@u[}YiDeC_IoEu_@kQ","oynzNguyzBiC`B","y}nzNeryzBoBdA","iaozN_pyzBqAn@","{cozNonyzBmBbA","igozNklyzBiEvB","smozNshyzBeDhBwHrF","eq|zN}zgzBgCdJkBpEu@vAqD`FeMdO","kd|zNw~hzByKxb@","miyzNgemzBuA~BsfA`}AkDtGkBxE{F|S","qfqzNy|wzBoDzCkHlIuCfEiCzE_pA|pC}CtFoD~EuGfHom@jl@ok@|j@eFhGq_@xi@cCxC","abqzNk`xzBoCpB","e_qzNubxzB{AhA","q|ozNu}xzBsa@~Y","i}x_OycmdCqW_R","{uy_OyvmdC_DsB","{zy_OmzmdCsFuC","obz_Oc_ndCaC_A","qfz_OcandCaBc@mDm@","aoz_OucndCmAS","oqz_OidndC_DW_BC","oyz_OeendCkiAy@","{c}_O_gndCQ?","md}_O_gndCiCC}DW","un}_O{gndCcD]mB]cD_AeHcDwZeQmf@eXiu@ob@","a_b`Ow_qdCyMiHiSiL","ebc`OkvqdC_CsA","efc`O_yqdCk@[","qgc`O{yqdCyw@yc@sE{BgDuA_F_BsFwAce@gL","_ag`OgxsdCsnA_[kt@iRkIsCuJwE{]}QgOkHcGmCwCcAiFwA{GqAkdA_P","smp`OclwdC{@O","oop`OslwdCmhA{Q_D{@aDkAgDkBgE}CiDyDcRo\\aBiBeCwBeDyB}g@_VyJ}E}DaCePoM{CyBiC{AqDwAe`@{LuEeCeBqAmDqD_BwB}AyCsBgGm@aC{F{ZsBwJ","_uy`O{j~dC]cB","}uy`O_n~dCeD_QkDaSw@eD_AsCeA_CwEeI{Tq^oC_F","qg{`OsraeC{FaIsD_EgD{CupCybCyDsDmMyK{DuDqH_JkAgBwB_Eoc@i~@w@yAeFwHiGwGiq@gm@qEaDcEaCiD_ByCkA{o@_Y_DyA}CgB{JyGuqAo`Ae^iWsHyFcEkCmFqCmZwM","{_maOikqeC{PoH","wqmaOytqeC}Q}H","udnaOw~qeCQI","genaOa_reC_VuK","g|naOwkreCwaAub@me@}SiGsDoB{AkHoG}m@in@wFaEsKcG_qBe~@gdBsv@weAof@m{@_g@cLgGmd@wT","}jabOew}eCo@[","mlabOax}eCuRuJoCaBwFeE{z@wt@mLsJyDcC","o{dbOor`fCoMaH","_jebOq{`fCMI","mjebO{{`fCgl@e\\cCaB}LuG","wigbOydbfCq@_@","ikgbOyebfCwHqD{NyH","}dhbOeubfCWM","uehbOsubfCcLmGmGaEmA_AqDkDqKmLsBoB_EqC_Bw@uCiAwG}Ay]uEkzByc@","adobOosefCmR}DcFyAmFkBcFkCeEgCw[gTaEqBqC}@gEaAyDe@o_@aCuD]eEy@cDeA{UaJmDkAoDy@mpA_RyEc@}EWoGI_HLcy@tD","}dzbOqmhfCqSdA","oyzbOkkhfCc@B","szzbOgkhfCeT~@","yo{bOgihfCcxBbKyCJaCE_FWuC_@mHeB{Ao@mDiBoCoB_u@sn@eGyDcJuEwDaBePcFm\\cM","mqdcOs~jfCs@W","asdcOk_kfCaYsK","cmecO_lkfCcJkD","gxecOkqkfCiAa@","qzecOmrkfCii@kS","{dgcOyflfCQI","megcOcglfCyKeE","grgcOimlfCqAe@","ytgcOonlfCm@K","gvgcO{nlfC}`Bsn@wHaCeHeB_F{@ga@gE","ktlcO{mnfCa@E","mulcOannfCeGk@sF{@aJaCkKaE{F{Cqc@e[cJmE_IqCsDaAcDs@iHcA{v@kHyJ]ca@@","cxscOqwpfCqB?","u{scOqwpfCwm@JgHAiFKqEWuEg@sIwAmCk@{Ag@","ezvcO__qfCwWgJ","}rwcOgjqfCcUiI","aixcOqtqfCmLyD{h@yRuDcAkFkA{Ew@oEe@_z@_E","yu|cOs{rfC]C","wv|cOw{rfCs|AkGed@wAqHIek@J_]N","imcdOifsfC_B@","ipcdOgfsfC}C@","gucdOefsfC{A@","cxcdOcfsfCeYL","irddOuesfCgA@","qtddOsesfCaMBmEMcGu@kDy@","qvedOmisfC}Ai@wAq@}O}Ik[gPqEkBoEyAaIkB_m@eK{HeAcIm@cDKsFA_KZqhBjOcETiFL_l@NmWvAeJ@","acqdOsltfCa[D","c_rdOmltfCcOC","gordOqltfCk@C","sprdOultfCaM{@oHSiVB_PPcb@JyiDb@wMKeN@","k|{dOimtfCmE?","yb|dOimtfC}BJ_r@J","eegcOwflfCIE","g|ecO}rkfC}g@yR","suecOuokfCsEgB","gsdcOe_kfCka@oO","sqdcOk~jfCs@Y","oyzbOckhfCyqCnM}DCmESoC[wCm@uGuByCaBsBwA_r@al@yDuCuCiBiFiCsKkEiR}GyXoK","wxzbOekhfCW@","edobOesefC{QuD_JoCqDwA}FcDaC{AwZqSeFgCuFaBuG}@u[sByGi@{B]gFwAk[qLuGsAyDm@wiAePgKs@sDIoKLelAtF","w`obOerefCmB_@","yehbOmubfCyJoF}H}EgGmFcNeOsDoCiEuBsAc@qG}AkZ{DoF}@yrBsa@","aehbO}tbfCWO","cjgbOgdbfC}YuO","khgbOecbfCw@a@","qjebOq{`fCy|@sf@","ajebOi{`fCOG","slabOyw}eCwQ_JqDwBmIuGmx@sr@eJqHoFqDqMiH","akabO{v}eCq@]","ydnaOo~qeCs\\kOkbA{b@{_@aQgDoB}CuBqEsDmq@uq@iF_EaH}DyvBsaAqoB{|@}q@k[oL_GqHeEuZyQiW_Omi@wW","obnaOe}qeCiAi@","evy`Osm~dCyA{G{Fi\\sByHiAgCc]ck@gF}HuGaIwtA_mAmrAajAyEmEqDuDeCaDqD_Gm^uu@iHoNyA_C_EgF}DkE_q@_m@eCmBsGyDuDiBep@}XuGuCiCwAyGkEug@}^eU{P_t@mh@_HiFiFqD}CgBeV{K_j@qU","kuy`Oyj~dCYyA","_qp`OwlwdC_gAmQgDy@cDqAaGmDkB}AuDgEePwYiAgBoEaE_DsB{Au@wd@eTyLeG{F}DcQaNaBcAuGkCg_@qLaEyBgEgDmDuEcBwCaDqK{F{ZsB{J","qop`OklwdCm@K","gqg`Os}sdCyvA_^w]gJaFaBcDuA_a@uSyRuJqFeCcGyBmDaAeOmCm_A{N","keg`OkysdC{JgC","cag`O{wsdCgCo@","o|f`OevsdCsCu@","knc`O{}qdCiq@o_@sJiEsE}AgHkBi_@eJ","ugc`OuyqdCuEeC","gfc`OwxqdCm@]","cg}_OyfndCuDMgIcAkDaAqCgAi}B{pA{MkHaWyN","y}|_OqfndCiHG","{{z_O}dndC}`As@","}lz_O}bndCuEm@gGQ","khz_OqandCqCk@","qfz_OcandCy@M","oegcO}flfCoLkE","_sgcOimlfCgBq@","gkx_O_vldCaQyL","qix_OgtldCu@w@","cdx_OapldCmDeC","gbx_OsnldC{@m@","g_x_OklldC_BgA","_{w_OchldCgCgC","azw_OcgldC]_@","wtw_Ok`ldCiDwE","arw_Ow|kdCuAsB","klw_O_vjdCt@oL@oBOaCu@yE[gAw@_CsAsC","klw_O_vjdCcAhN","onw_OufjdC{@nK","kpw_OezidCCT","opw_OoyidCaDbb@","quw_OkvhdCOjB","avw_O_shdCc@nF","eww_OokhdCaJdmA{D`dA","chx_OgxcdCu@xS","yix_OmccdCu@xRWtD]vB","emx_OefbdCS`A","ymx_OcdbdCY`A","snx_OabbdC_@nA","sox_Oq_bdC}AlDmEjH","_yx_OwpadC}@rA","}zx_OcnadCoFjI","mby_OwcadC{@rA","idy_OcaadCQX","{dy_Oi`adC}@rA","yfy_Ou}`dC_JfNmAxDWfCAxBJhBl@rCjB|D","sdy_Ow~~cCgJ}R","sdy_Ow~~cC|BjFt@pC\\fCLzBC|BQdCk@nCiNdg@","_oy_O{u|cC}b@||AaBhEsBlEkR`_@wBfFkNpn@{BhJsLlj@","sq|_Oq}tcCk@dC","_s|_OkytcC?D","_s|_OeytcCy@pD","yt|_OsstcC{If_@","u_}_OksscCCD","y_}_OesscC}FxW","wg}_OkzrcCe@lB","}h}_O}vrcCoBvI","ml}_OelrcCc@dB","qm}_O_ircCq@zC","co}_OcdrcCgKna@}Pju@","im~_OgkocCK`@","um~_OejocCiBbJm@zD[xCeHhcBAfBLfExArS","yx~_O_njcCO}B","qs}_OcwacCi@qHeCwUqDog@eCs`@a@_KyGofAmFes@uCwc@","ir}_OenacCg@}G","yq}_OyiacCOkC","oo}_Omx`cCiAkP","io}_O{v`cCEq@","ak}_Oqu_cCgCi`@","oj}_Ouq_cCQ{B","ai}_Omf_cCm@gJ","ae}_OelubC_O_~@_@kDGmBNcFXiCz@iE~Tap@zAgGZaECoEsCkd@i@iKC{Cr@kQ?mAu@qV{@iOyEqa@W_D","yd}_OgkubCG]","ib}_OeaubCoAaI","}a}_Ou_ubCKo@","g||_OgvrbCMsm@e@wJu@}EkAcG","g||_OisrbC?}A","_||_Og{qbCGaW","_||_OgyqbC?_A","wy|_Oc_qbCq@aIQsDCmI","oy|_Ok}pbCGw@","yx|_OyxpbCUqC","wx|_OixpbCAO","_x|_OqspbCWwC","ij{_Os`mbCuV}m@qKiW}AmEYiAi@mEkCo[","eh{_Oq|lbCcAaC","cyz_Oo_lbC{GoPeEqJ","sxz_Oq~kbCO]","cfy_OsjibC}BoEaGgKoe@e`A","wey_O}iibCKU","awx_OiqhbCuMsW","eux_OcnhbC{@eB","mrx_OoihbCwAsC","kcx_OwogbCaNwX","wbx_OwngbCS_@","_ww_O}zfbCwJyR","wuw_OyxfbCg@cA","cow_OmmfbCsEkJ","snw_OslfbCOY","{mw_OkkfbCWg@","{pu_O__dbCmIuDoEkCmC{BkCuCgBcCyAiCe\\ip@","apu_Oq~cbCYM","mko_OwhbbCmk@jNwF`AoF`@yB@aDEsGs@oBa@{E}Ai~Awy@oE{BgF}B","meo_O{jbbC_EbA","eco_OukbbCgAX","o{n_OinbbCuFrA","eyn_OcobbCiAX","{un_OapbbCiB\\","atn_OupbbCy@R","csn_OaqbbC]J","yqn_OoqbbCi@L","eum_Og{bbCs[vH","}y_yNqy}{BID","gz_yNky}{BwR~N","_n`yNki}{B{G`F","{v`yNib}{BgSlOeKlH}DdC}dA`l@}HbF_hAbv@kMvJuJbJic@f`@u]jV_n@db@{MnJ_HnE{UhPaKnHmnFnlE","mltyN}km{BgEvD","urtyNefm{BsV`U","ijuyNcpl{BmAfA","wluyN{ml{BiLfK","azuyNsal{BkIxH","mdvyNywk{BmG`FyjBfoAcL~HsS~M","mzzyNogh{B[R","i{zyN{fh{BqlCnhBeh@d^_uA~iA","ahczNesa{BUP","whczNsra{ByAjA","qkczNgpa{B}AdA","onczNana{BsC|B","csczNcja{B{QtO{EfDsC|A","oqdzNgq`{BwBnA","gudzNwn`{BwPnJ","_gezNgc`{ByDtB","ylezNq_`{BcuDhuB","}bkzNgi|zBGD","eckzNai|zB{NhI","askzNw~{zBs@^","utkzNw}{zBgN~HkGxDgIbGe`@fXaLfIwFtDyFvC","ktnzN{wyzBmHtD","gbdxNev{|Bw^rh@w_@pj@","wbfxN_ay|Bc@r@","{cfxNk_y|B}PdVwAbBiBbBoClBgBdAuD|Ac[fH","mehxNcpw|Bc@J","qfhxNwow|B}t@pPeHnByDdBsBlA{BdBmBnBoBtCaCdF}@zC_ApG{F|z@gEnk@e@pDkBtFsB|Do_@rl@","wxlxNykp|B[f@","sylxNqjp|BmZje@","aumxNedo|Bc@r@","evmxNqbo|Bca@do@eLvP","oeoxNs`m|BU\\","efoxNu_m|Baq@daA_DzDshArhA_EnDa`@vY","}mtxNwmg|BepFhbEuGdGg}@b}@uRjO","wy~xNws~{BeCfB","}}~xNop~{B_[|U","kacxN}a}|B{_@vj@","m`cxNcc}|B]d@","ki~wN{kb}BejBfrBuOfQ_InKePvU","eh~wNcmb}Be@f@","uszwN_tf}B{K~SmGjJiOdQiIhIwF|Gy{@``A","cszwN{tf}BQZ","yxswNkhm}BahBrrAaOfMil@xh@}KhKsE|FgCfEa[hl@","wwswNgim}Ba@Z","y~pwNoio}BqLfGgMdGgF`D{t@vi@","{zpwN{ko}B}BjA","sbpwNczo}BgWfM","enowNifp}BmSdK","_kowNghp}BeB|@","wgowN{ip}BgBr@","cbjwN{ms}BaEtC_DjBilCxrAgLbG","eajwNqns}B]T","exhwNqrt}B_h@~b@","gwhwNkst}B]X","gkgwNgzu}B_k@ze@","gjgwNa{u}B_@X","apfwN_rv}BeY|U","q~ewNiaw}BoPhN","w~bwN}uy}By~ArsA","{}bwNuvy}B[V","oe}vN{x~}BkwDdaD","mo|vNgl_~BaUjR","ao|vNql_~BKH","_`|vN}y_~BaNjL","q}yvNqcd~BmQxVwA`CwAdDoAjEoT~aAwB`Jy@fCiBnDyArByEvE","s|wvNgwf~B}_AtrA","e{wvNcyf~Bm@z@","yyrvN_pp~BeJxVsh@duAmp@vdB_KlXuNx^_CjEiEhGcTdZ","_orvNmfq~BeGlPsA~C","ymrvNyhq~Be@jA","gn}zNeofzBcb@vf@qDdFqBjD{ApDwE`NeDzHuCbF{BzCqDjEk`@lb@uGzFwrAffAyGvFcCbCaHxI}`A|qAgr@b`A","m`h{NulzyB_AnA","mbh{NejzyB{e@`p@}EpFaFjEykBl}AoIrF_vCzaB","ser{NgbryB{NlI","our{NywqyBqDtB}T|N","_qs{NedqyBet@te@yNbJ","_vu{NkroyBuA|@","uxu{NmpoyBcz@fj@eGjE{BxB{DlE_ErFqBrDkBdE_Thk@{ClG_n@feA","e~ieOu|ufCg@G","qcfeO_hufCsyBuS","o|eeO{fufCaFc@","apeeOwdufCmKcA","coeeOsdufC]C","ib_eOsltfCev@DkOk@gdCyU","o__eOiltfCyAI","m|~dOiltfCaB?","il~dOmltfCcOB","wy}dOqltfCqQB","q{z{NcfiyBaRj[oAjDoBrGqc@n|B}CnP{AtJa@pGKjHtCh_BZ|SC|HOjE]rDi@pD}Lbq@w@tDwBzHm`@`iAeD~GkBzCkWp`@cAhBeA|Bs@pBk@zBk@~C","g~_|NoowxBW~A","__`|NolwxBg@`B","g``|NmiwxBi@pD","qa`|N{cwxBwDnV","ig`|NklvxBO|@","a{pzNajtxBGA","i{pzNcjtxBkZoE","uvqzNsptxBmGeA","c_rzNyrtxBcFeBqBaAgh@{Y","asszN}ruxBw@e@","ytszNctuxBoGiDcDuA","mbtzNc|uxByFaByVmG","abuzNsgvxBavAe^mc@qI","q}xzNkqwxBi@K","{~xzNwqwxB{YwF","wyyzNoywxB]I","uzyzNyywxBsb@aIeYkE","ox{zNgjxxBmO}B","}h|zNenxxBqw@yLgGwAsH}CcdCqvAmFsCqD{AeFoAeC_@oCQ_{@eEel@gC","q~f{Ngq|xBkCM","}bg{Nuq|xBwPw@sGg@kGqAmf@_MaJkCuJcC","{cj{Nwm}xBcCo@","_hj{Ngo}xB{`@gK{X_HikAyZ{g@mL{Du@aEi@kIYoYH","wiq{Ngq_yBe\\R","}fr{Nsp_yBw[N","ucs{Ncp_yB}@?","ses{Ncp_yB{uAt@","o|u{Nmn_yBsw@^","cuw{Nmm_yBY?","}uw{Nmm_yBaFD","_}w{Ngm_yBQ?","q}w{Ngm_yBsc@V","eby{Nol_yBI?","oby{Nol_yBwb@N{DQgGe@","ktz{Nwm_yBqBO","}wz{Ngn_yBuSwAuEAsFd@mB\\wDjAcCnAkC~AkDtDgB|CoAfDyBzK","q{|{Nij~xBqAfGuOvz@_ApDg`@rhAgCrGcBbDuZle@gAlBeAtBaBhFMx@","a}_|NurwxBe@dB","k`pzNmctxBuYsE","ytozNy`txBqJsA","wfozNk}sxBaMmB","_eozN_}sxBw@K","e~mzNossxBye@oH","}|mzNessxBg@I","}hlzNwcsxBkGyBiJwBi_@{F","kflzNwbsxBqA_@","yxkzNm|rxBqLiE","exkzNc|rxBSI","ahjzNifrxBco@yT","egjzN{erxB[M","y}dzNazpxBeuAaIqEYwBWiE}@oBm@a~@y[","g|dzN}ypxBq@C","qj}yNynnxB_}B{y@}DoAmEu@mE_@{_BaJ","_v{yN}|mxBy\\mGqD{@iGmB{GcC","yt{yNs|mxBe@I","yozyNwwmxB}IJiFO{Da@{KuB","mizyNaxmxBkEH","cqyyNkymxBiWh@","}oyyNmymxBe@@","ayuyNuomxBsc@`A{CDaEGsFg@w`@qGqHcAwFKsKP","oxuyNwomxBQ@","qltyNmemxBaYqG}Ek@uDMgD@","}ktyNgemxBSE","upryNkqlxBgz@{R","ooryN_qlxBe@K","{qqyNcglxBs\\{H","upqyNuflxBe@M","egqyNoclxBoHeB","_npyN_{kxBeXoG","}zoyNutkxBaRiE","_uoyNurkxB}D_A","gtoyNmrkxBWG","yroyN_rkxBm@M","{rnyNigkxB}^uI","{kiyNodixBmXoFgDcA{G}CoP}J_FmCqEiB}Ag@m|Ai^","gkiyNidixBSE","ghiyNmcixB_B[","qeiyNsbixBuAY","apgyNeshxBot@mN","epw_OmyidCoCn^","utw_O}yhdCUfC","kuw_OuuhdCw@vK","cww_O}hhdCwIpjAgBdd@sA|a@","wgx_OgucdCc@pL","{hx_OugcdC}@~V[xD_@xB","ulx_OafbdCQ|@","gmx_OcdbdCYbA","anx_O_bbdCAD","cnx_OyabdC_@nA","cox_Oi_bdC_BlDqGtK","uzx_OemadCcAxA","y|x_OkjadCgAbB","a_y_OggadCeDbF","gdy_Oc`adC_CdD","ghy_O}z`dCmEpG_AhB_AfEMvB@tBPlB^tAxB`F","eby_Oa`_dCoJcS","eby_Oa`_dCtBbFv@tC\\zCDxBItC[lCs@nCwNbg@","eny_Oyu|cCcL|`@uUd{@iBnEeQn]uChFeCrGe_@`bB","qp|_Ou_ucC_BdH","qs|_OovtcCOn@","at|_O_utcCsB|I","uw|_OajtcCqFxU","g_}_OgsscCiF`U","qf}_Oe}rcCwC|M","ik}_OgnrcCUbA","_l}_OclrcCuBrI","uo}_OoarcCeBjImXhkA","il~_OyjocCI\\","sl~_O{iocCiBzIeApIeH`_BG`FTpE|A`T","mw~_OanjcCOsB","ks}_OexacCg@wG}Cs\\{Ewq@_AgO]cKeAoTmEaq@uA}QwG{dA","}r}_OcuacCMaB","uq}_OqkacCg@qH","eo}_Omx`cCoAcR","_o}_O{v`cCEq@","cj}_Owq_cC{Ccd@","wi}_O}n_cCKyA","ci}_O}i_cCS_D","ed}_OelubCyD}SyIci@]iDEmBLcFXeCz@iEdVyr@v@qD^cECoEuCkd@m@qMDeEl@{MBwCWqHQuJk@wJaFqa@_A_L","ad}_OskubCCQ","qa}_OoaubCoAcI","ea}_O}_ubCKq@","}{|_O_yrbCMkm@c@gIuBiM","{{|_OqsrbCAmD","w{|_Oe{qbCCkW","u{|_OgyqbCA}@","sy|_Os`qbCk@sGOqDEmI","wx|_OszpbC[_E","ox|_O_ypbCGs@","kx|_OkxpbCCS","cx|_OovpbCG{@","ki{_O_ambCyc@_fA}AkEgAyGwCi^","}h{_Oc`mbCM[","ch{_Os~lbCYo@","qg{_Oq}lbCQa@","cxz_Oa`lbCmNo\\","uwz_Oc_lbCM]","wey_OyjibCyByEqBiFyVmg@}G{McFeIuAuC","mey_OcjibCIU","cxx_OwshbCiLkU","usx_OclhbCmCsF","erx_OqihbCo@qA","acx_O{ogbCcNuX","mbx_O{ngbCS_@","yvw_Oe{fbCsJuR","ynw_OsmfbC_GqL","inw_OylfbCOY","ipu_Ow_dbCsKwFuEqCmCyBmDaE{AiC}\\qq@","qou_Oi_dbCWM","{go_OijbbCeo@lOwFdAmF\\{BF}CGoGs@yEgAmBq@soAqp@c[qP","mdo_OokbbCmBd@","u_o_OembbCwCt@","q~n_OqmbbCc@J","o{n_OinbbCaBV","uhj}Nmyp}BwA@","qli}Nwyp}Bc[H","_hi}Nyyp}BqC@","_yh}N_zp}B_ND","gwh}N_zp}Bw@?","img}Nmzp}B}h@L","kwf}Nwzp}B}TH","qqe}Nu{p}Byd@\\","ape}Nu{p}Bo@?","shd}N}np}ByEeDyAy@wCqAaCs@qFi@uDGwF?","igd}Nymp}Bi@c@","gi`}Nohn}Bif@{JkKoCmFmBaD}AaIsEyr@}f@","qg`}N}gn}Bu@Q","uo_}Ny`n}B{VcF","in_}Nk`n}Bk@M","m~||Nchm}B{nAgW","y|||Nsgm}Bs@O","kpy|N{ql}BgD{@{G}@iCSq^oAaFUwEe@iJwAaWeFgH_B","uny|Ncql}Bu@W","mbv|Novj}ByE{@qCq@kHkCi\\}Oun@c[oIwD","w`v|Ncvj}Bu@K","sos|Nucj}B{@{AcAqA_BsAkCwAyBm@eBWcE[sj@oAyGc@eC]","gos|N_cj}BKU","wgs|Neui}BiBaFeCwE","ybs|N{gi}B}CiL","k_s|Noai}BmBkE","m_jeO}|ufC_@C]A_@C]C_@Cew@kH","o|keO{fvfCs@I","c~keOegvfCsJaA","wileOgivfC{O{A","szleOclvfC[C","o{leOglvfCyKcA","ihmeOknvfCc{AqN","mdpeO}}vfC{B[","ihpeOy~vfCsFgA","}opeOaawfCqHaBaDi@uBOcB?","keqeO}ewfCmEJeVtBmb@bDqED","_mseOq|vfCiE]_Ce@yBq@wCsA","{_teO{bwfCa@W","}`teOscwfCqDqDmBaDs@sBk@_Cs@_G","qnteO{}wfCGw@","ynteOs_xfC{@{Ji@uE","_rteOerxfCAM","arteOsrxfCi@}E","skteOagzfCcE~L}@|DUfBOlBCfFX`FXpC","svseOq`|fCYxGm@|Da@fBuKz[_DrI","uuseOmj|fC]zH","kuseOym|fCIjB","_eseOiy~fCkGh]_CpNyA~Oe@rK","gcseO{__gCw@pE","u{reOi{_gCqFlZ","o{reOa|_gCEV","}ureOap`gCqD~R","iureOgr`gCSdA","wtreOet`gCQ|@","coreOkiagCsDdT","_kreOsxagCcCfN","e{oeOysmgCm@bEo@fJ}FzaBo@`Nq@vGqAdGuDbUcFnWqi@v{C}FpZ","}zoeOstmgCGX","eaneOmnqgCqExVw@~Bw@dBaBtCsYt^sCjG_@tAkKjj@","{`neOooqgCI`@","}pmeOwcsgCaAhCiAtEqJfh@","ipmeO_esgCSf@","q_meOo_tgC}KtRyBxE","y~leOu`tgCWd@","{}leOibtgC]r@","wzleOuftgCcBjC","gmleOuztgCoL~R","slleOq{tgCSZ","axl~N{jpaC}U}I","_om~NyupaCwFwB","wvm~NqypaCgDoAkFsAuQkB","avn~NabqaCoGq@","q~n~NscqaCkGaA{@WsAu@uGuEub@e\\}NwKcM}JoCkB","kzq~NahsaC]S","i{q~NuhsaCiGcD{D_BiMwD","ywr~NqvsaCeUcGwQgF","w`t~N}etaCi@O","abt~NmftaCupAo]{KcD","s`w~NajuaC[B","oaw~N}iuaCaFgAyFm@aHOeG[{GmAmMmD","}xx~N{vuaC]I","{yx~NewuaCwQaF","sly~Ng~uaCma@}K","aoz~NekvaCmA[","oqz~NalvaCuBu@","qvl~NcjpaCo@W","__l~Nw~oaCqVkJ","ezk~Nm|oaCyCiA","i_j~NuloaCo^_EwDk@cK_CoHkC","yoi~NwioaCoN}A","upc~N_smaCqtA}Skg@qG}Dw@kHoBcVoJuGaCkHsAuGy@","coc~NsrmaCq@K","}dc~NcpmaCeIoA","cxb~NammaCyKaB","itb~NclmaCyB]","eta~NadmaCc_@aG","mra~NscmaCw@M","cz`~Nq}laCiWaE","qt`~Nc|laCqDm@","waxeOghxfCw@@","wopeOiawfCua@oJ_GgA{Fy@slAmMyQcBcLs@a^k@yq@yA","skpeOa`wfCcCg@","khpeOc_wfCgB]","i_peOi}vfCaHy@","m{leOolvfC{bByO","qzleOklvfC[C","i{keOagvfCg^iD","svkeOgfvfCuCY","m_jeO}|ufCev@iH","gn}zNeofzB]^c@^e@^c@`@_@\\iHtIiUxWiEhHgAxBwGbRiD|HqC|EyIpKkc@de@_vAjiAyKnJcDlDksAfiBub@pl@","s~g{NuozyBcAvA","w`h{N}lzyBii@jt@yF~FupBtaBiH|Ei_DvgBqF`D","_zz{NeiiyBq@`B","iyu{NaqoyBgJjGmIdGsErCyYpRcGfEmCtBmChCmC~C}CfEsFdK{IdVwEvLqErKoEvIsN|VgXdd@","wvu{N{royBqAx@","wur{NcxqyBeGrDyRfMwo@rb@_IjEgIjF","gprdOmotfCkn@B{ONeb@LwiDb@yMKsZD","{h|dOmmtfC_k@H_@@_@B]D_@B]@","krddOwfsfCyABcBDeBHgBFeA?_A?{AAuDSqF_A","asedOqhsfCgEoA","iyedOaksfCcCkA_IqE_a@uSqEmBoEyAaImB_m@cK}HeAeIo@sFMcD?aKZohBjOcEVwHLomAL","kcqdOwotfCwZD","c_rdOqotfCcPB","cxcdOcfsfCgRHm@Ak@Gk@Ik@Gm@A","u}bfOsb{fCmL{DuLiFsHsDmH}E","mu{eOq|xfC_GeBgRoEeRqDsS}C}]aEqWkDkn@{LkNaDcL}Cy`@qM","cr{eOo{xfCiBa@","cwyeOckxfCkEe@aG}@uRgE{W_F","muyeO{jxfCu@G","ocxeOehxfC}p@uA","qzecOmrkfC_e@iQ]M_@Ma@Ma@M[M","w`obOerefCiBi@","krddOwfsfC_BBiBFmBJiBFeBD[?qDKcGu@kDy@","auw_O}vfbCU{@","kow_OimfbCuDsH","}nw_OolfbCMY","ulw_OyhfbCgAuB","{_w_OesebCyKsT","opv_OcydbCkNaY","ecv_OeccbCbA{Dh@qFAyB]mEi@qCsAmDyJgS","ecv_OeccbCcBnG","ifv_OuzbbCwDvL","alv_O}lbbC{ItX","qvseOg}{fCAiB","_rseOszzfC{A{Ce@{A[wAMoAMqDf@aO","mqseOwyzfCQ[","{rreOeqyfCq]qg@","keqeO_uwfCsR_YgDsF_DaG{EqFwG}I","wipeOgbwfCwAQeFmAoDaBoDoCgAmAmCwD","ggpeOsawfCoAS","o}oeO_awfCwHS","c_keOg`wfCuTiBwFI}_CzA","szfeOyevfC}[cG}Di@s`B_P","cu~dO}ltfCi|@JaFEiOi@c^iDwGkAsFyAuDqA}_@cOyJmCop@gMk\\{F","wy}dOqltfC_@A]C_@C]C_@AoUB","}opeOaawfC{D_@","kfleOemrfC{x@ow@gN_MoBuA{As@eCs@e_AqP{Bs@mCqAqDcDw@aA_CyF]}AMuAGiDH{A~@cGnA}CpBuB|AcAbAe@fDo@~EI","kdleOgkrfC_A}@","saleOmhrfCwAyA","u`leOegrfC]g@","_mkeO}sqfCuRgR","skkeOurqfCk@g@","u~jeOyeqfC}K{K","stjeO{{pfCaI}H","kmeeO}bhfCmGu\\cAsHaC_O_@cBmAyCyB{C_B}A_ZsWmDcDeBoBoc@wl@_BgCy@}Aay@mqBuAcCuCcD","qkeeOa}gfCy@{D","}tdeO{uefCwJye@iFsSqBwJ","oedeOihdfCkB{EaKue@","obdeOqcdfC_BwC","whceO}jcfCyR}PoAqAmBcC","_hceOejcfCWW","c{feOiqteCMW","q{feOarteCqEaL","cbgeOc_ueCmAsC","qdgeOwcueCeA_D}@eEA{EXkBh@wBpKkZZ{AFkAEuAe@aDiBqDmNuPaAkBw@aDK}D`@kDb@kB","engeOkvxeC[tA","sxbeOg|bfCvApArCzCt@jAl@xAr@hDHnBExAgNhz@q]fqBe@rBm@bBmB`D}@`Aq~A`{AmCdDsCrFm@|A}@jE","sxbeOg|bfCoAgA","c{beOo~bfC{KuJ","ymfeOwuseC}G_RkCqG","ukfeOkbseC\\oFCoA_@aD}@iC","ukfeOkbseCAR","wkfeOwaseCY~D@hD","mlfeOsureCAY","kifeOaereCaBqO","khfeO}_reC_@cD","ugfeOw{qeCUeC","ugfeOw{qeCAzAOdA_@jA","gifeOitqeCaBfC{AzA}BrA{Bp@oARyEA","i`geOmhqeCmBYkBm@cS}H_C]qBCyBFaC^mA^mAp@qAz@w@|@w@|@m@bBeAbF}GnOm@|A]hBM~DXnFrApKlApN","k}heOiuneCw@eK","i}heOmtneCA[","gzheOirmeCaBca@","cyheOsbmeCc@uN","yxheO}~leCIuB","uwheO}qleCc@_L","uwheO}qleCRfFl@jDvLrf@d@vC`BdW@fCA~@StAq@dBkAhBoIjJ}CzBiD|@cCNq@AeBKqAUiDyA}CkCkGeIcAaAyAaAqBu@gBc@_C]{BGoDPwATuBj@gCnAsA`AoB~B{@dBaA|CkGpUs@xByAhDkHhKkF`HuEpFwAfA}Ap@aBb@kMfBaDdA{NrHaBfAy@t@uAbB","w`neOgofeCcB|C","{cneOijfeCsApC","ofneOwefeCgBrEq@vC","ikneOkzeeCoAzEqAhE","kpneOemeeC]fA","iqneO}jeeC_GtP","}mzeOoraeCy@\\","myyeOc}aeCoSrI","suyeOc_beCyB~@","_jyeOaebeCsJ|D","qfyeO{fbeCmBx@","ixweOgvbeCgCImEBgEd@iB`@cHnC{OxG","omueOijbeCgWeF{WsAuXcA","glueO{ibeCg@M","{freOijaeCwGcBmm@sMem@yL","uhoeOsvceCsJvW{F`QgGvRsAxB}C|C_Bt@oC`A_NhEuDr@wDJuE_@gQaE","{goeOmxceCYx@","gfoeOg|ceCs@xB","iyneOgydeC}K~[","wozeOqqaeC_QbH","wa{eOmhaeCgAd@","_d{eOggaeCaC`A","ah{eOeeaeCaAl@","cj{eOwcaeCy@\\","}k{eOybaeCeDrA","cq{eOe`aeC}VfK","ai|eO}s`eCWJ","yi|eOqs`eC_j@bUgB|@mBxAo@`A_@|@e@lBKpALbICvAUrAc@`AyAjBwDpCmAn@qC|@uALeAAeBK}AYaLqDoAKeAAqCZmChA{AjAkK~I{EpEq@~@{ArC[fA[lBoBfoAUtBk@nBwI|P","_cafOwkzdCw@zA","wdafO{hzdCu[`m@","mabfOyzxdCEH","sabfOozxdCqLnUqHrMkBfCuBpBoCzAqCbAcl@zM}BXeaAdDkCZwBp@gBbAwBzBm@fAk@rBYjBBnEJfCEpBQtAe@jAw@pA}D`Fi@`Ak@zAOxCHdAjBtJFdDOrAa@hBy@bBmA~AgCfBwj@v]yBp@gC`@{BNkDEoFu@sf@_JaCGmBPoBf@yAv@eApAu@rA_@dAY~A]jPZlDh@tClFlM\\vBFjBI~Ai@xBkEdL","c_lfOcqpdC_A~B","calfOcmpdCo@tBmFjN}@|AeAjAmDrBwA\\qARwN^{Dt@aBv@sU~N_A~@g@v@}@dCOrA?jANxA`@pAd@|@pHrI|@fB`@fC?pAQ`BUx@c@|@aAhAuB`BcDtB_GjE{AfBaA|AsAlCaMrY{HrPsClHqBlE_@hAObA","i|ofOcvidCiAaKCw@t@yK","yzofOuoidCo@mE","wzofOkoidCAI","_rz|Nyoz~Bk@aB","_rz|Nyoz~B\\xATbCJnCGtBy@tF","usz|Nssz~B_MiV","ksz|N{rz~BIW","wi}_O}n_cCWwA","qf}_Oe}rcCe@xA"],"source":"Regional subset of CodeSarthak/trainradar 02039de. Rail and station geometry © OpenStreetMap contributors via Geofabrik, ODbL 1.0. Timetable derived from pjay-in Indian Railways Delays, CC BY 4.0. See https://github.com/CodeSarthak/trainradar/blob/02039de/public/data/README.txt"}}
