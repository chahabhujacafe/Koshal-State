/* Koshal 3D landmarks
 * Original, procedural models of western Odisha monuments built with three.js.
 * These are interpretive models made from published descriptions (plan, proportions,
 * materials), not surveyed replicas.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

/* ---------------------------------------------------------------- textures */
function canvasTexture(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function stoneTexture(base, seed = 1) {
  return canvasTexture(256, 256, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const a = r() * 0.12, l = r() > 0.5 ? 255 : 0;
      g.fillStyle = `rgba(${l},${l},${l},${a})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
    }
    // ashlar courses
    g.strokeStyle = 'rgba(40,20,10,.22)'; g.lineWidth = 1.2;
    for (let y = 0; y < h; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      const off = (y / 32) % 2 ? 0 : 40;
      for (let x = off; x < w; x += 80) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); }
    }
  });
}
function brickTexture(seed = 7) {
  return canvasTexture(256, 256, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = '#6b3524'; g.fillRect(0, 0, w, h);
    const bh = 16, bw = 42;
    for (let y = 0, row = 0; y < h; y += bh, row++) {
      for (let x = (row % 2) * -bw / 2; x < w; x += bw) {
        const k = 0.75 + r() * 0.35;
        g.fillStyle = `rgb(${Math.floor(170 * k)},${Math.floor(86 * k)},${Math.floor(56 * k)})`;
        g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }
  });
}
function grassTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = '#6f8f4a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const k = r();
      g.fillStyle = k > 0.6 ? 'rgba(160,170,90,.35)' : k > 0.3 ? 'rgba(60,95,45,.35)' : 'rgba(150,120,80,.25)';
      g.fillRect(r() * w, r() * h, 1, 2 + r() * 3);
    }
  }, [18, 18]);
}

/* -------------------------------------------------------------- geometry */
// Pancharatha / saptaratha plan: a square whose sides step outwards towards the centre.
function rathaPlan(w, depth, steps = [[0.72, 0.5], [0.36, 1]]) {
  const pts = [[w, -w]];
  let prev = 0;
  for (const [f, d] of steps) { pts.push([w + depth * prev, -f * w]); pts.push([w + depth * d, -f * w]); prev = d; }
  const rev = steps.slice().reverse();
  for (let i = 0; i < rev.length; i++) {
    const [f, d] = rev[i]; const next = rev[i + 1] ? rev[i + 1][1] : 0;
    pts.push([w + depth * d, f * w]); pts.push([w + depth * next, f * w]);
  }
  const out = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    for (const [x, y] of pts) out.push(new THREE.Vector2(x * c - y * s, x * s + y * c));
  }
  return new THREE.Shape(out);
}
function starPlan(R) {
  const pts = [], r = R * Math.cos(Math.PI / 4) / Math.cos(Math.PI / 8);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, rad = i % 2 ? r : R;
    pts.push(new THREE.Vector2(Math.cos(a) * rad, Math.sin(a) * rad));
  }
  return new THREE.Shape(pts);
}
function slab(shape, y, h) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  return g;
}
// UVs from extrude are in shape units; scale for texture density
function scaleUV(g, k) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k); return g; }

function amalaka(r, h, ribs = 24) {
  const g = new THREE.SphereGeometry(r, ribs * 2, 10);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x), k = 1 + 0.07 * Math.cos(a * ribs);
    p.setXYZ(i, v.x * k, v.y * (h / r), v.z * k);
  }
  g.computeVertexNormals();
  return g;
}
function kalasha(r) {
  const pts = [[0, 0], [r * 0.55, 0], [r * 0.7, r * 0.25], [r * 0.95, r * 0.75], [r * 0.7, r * 1.25], [r * 0.32, r * 1.45], [r * 0.45, r * 1.6], [r * 0.12, r * 1.75], [r * 0.1, r * 2.4], [0, r * 2.5]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 24);
}
function ghanta(r) { // bell crowning a pidha roof
  const pts = [[0, 0], [r, 0], [r * 0.95, r * 0.25], [r * 0.7, r * 0.75], [r * 0.45, r * 1.05], [r * 0.25, r * 1.2], [0, r * 1.25]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28);
}

/* Rekha deula: curvilinear tower made of horizontal courses (bhumis). */
function rekhaTower({ w = 2, base = 2.4, height = 9, courses = 22, depth = 0.35, plan = 'ratha', mat, capMat }) {
  const geos = [];
  const shapeAt = (ww) => plan === 'star' ? starPlan(ww * 1.25) : rathaPlan(ww, depth * ww / w);
  // bada (vertical walls)
  geos.push(slab(shapeAt(w * 1.06), 0, 0.25));
  geos.push(slab(shapeAt(w), 0.25, base));
  geos.push(slab(shapeAt(w * 1.05), 0.25 + base, 0.18));
  // gandi (curving spire)
  const y0 = 0.43 + base, H = height - y0, ch = H / courses;
  for (let i = 0; i < courses; i++) {
    const t = i / courses;
    const ww = w * (0.98 - 0.42 * Math.pow(t, 1.9));
    geos.push(slab(shapeAt(ww), y0 + i * ch, ch * 0.78));
    geos.push(slab(shapeAt(ww * 0.95), y0 + i * ch + ch * 0.78, ch * 0.22));
  }
  const tower = mergeGeometries(geos.map(g => scaleUV((g.index ? g.toNonIndexed() : g), 0.5)));
  const grp = new THREE.Group();
  const m = new THREE.Mesh(tower, mat); m.castShadow = m.receiveShadow = true; grp.add(m);
  const topW = w * 0.56;
  const beki = new THREE.Mesh(new THREE.CylinderGeometry(topW * 0.55, topW * 0.6, 0.25, 24), mat); beki.position.y = height + 0.1; grp.add(beki);
  const am = new THREE.Mesh(amalaka(topW * 0.95, topW * 0.38), mat); am.position.y = height + 0.48; am.castShadow = true; grp.add(am);
  const kh = new THREE.Mesh(new THREE.CylinderGeometry(topW * 0.35, topW * 0.4, 0.2, 20), mat); kh.position.y = height + 0.86; grp.add(kh);
  const k = new THREE.Mesh(kalasha(topW * 0.3), capMat || mat); k.position.y = height + 0.95; k.castShadow = true; grp.add(k);
  return grp;
}

/* Pidha deula: porch hall with a pyramid of stepped slabs. */
function pidhaHall({ w = 1.8, wall = 2, tiers = 3, perTier = 3, mat, capMat }) {
  const geos = [];
  geos.push(slab(rathaPlan(w * 1.06, 0.15), 0, 0.22));
  geos.push(slab(rathaPlan(w, 0.18), 0.22, wall));
  let y = 0.22 + wall, ww = w * 1.12;
  for (let t = 0; t < tiers; t++) {
    for (let p = 0; p < perTier; p++) {
      geos.push(slab(rathaPlan(ww, 0.12), y, 0.22)); y += 0.22;
      ww *= 0.93;
      geos.push(slab(rathaPlan(ww * 0.94, 0.1), y, 0.1)); y += 0.1;
    }
    ww *= 0.92; // kanthi recess between tiers
    geos.push(slab(rathaPlan(ww * 0.88, 0.08), y, 0.18)); y += 0.18;
  }
  const g = mergeGeometries(geos.map(x => scaleUV((x.index ? x.toNonIndexed() : x), 0.5)));
  const grp = new THREE.Group();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; grp.add(m);
  const b = new THREE.Mesh(ghanta(ww * 0.9), mat); b.position.y = y; b.castShadow = true; grp.add(b);
  const am = new THREE.Mesh(amalaka(ww * 0.5, ww * 0.22), mat); am.position.y = y + ww * 1.2; grp.add(am);
  const k = new THREE.Mesh(kalasha(ww * 0.18), capMat || mat); k.position.y = y + ww * 1.38; grp.add(k);
  return grp;
}
function doorway(w, h, depth, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 1 }));
  m.position.set(0, h / 2 + 0.22, z);
  return m;
}
function platform(w, d, h, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.y = h / 2; m.receiveShadow = m.castShadow = true; return m;
}

/* -------------------------------------------------------------- models */
const M = {};
const mats = {};
function getMats() {
  if (mats.sand) return mats;
  mats.sand = new THREE.MeshStandardMaterial({ map: stoneTexture('#b9946a', 11), roughness: 0.92 });
  mats.lime = new THREE.MeshStandardMaterial({ map: stoneTexture('#e7dcc6', 5), roughness: 0.85 });
  mats.red = new THREE.MeshStandardMaterial({ map: stoneTexture('#a3593c', 21), roughness: 0.9 });
  mats.grey = new THREE.MeshStandardMaterial({ map: stoneTexture('#9b968c', 31), roughness: 0.95 });
  mats.brick = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.95 });
  mats.gold = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.7, roughness: 0.35 });
  mats.concrete = new THREE.MeshStandardMaterial({ map: stoneTexture('#c9c4b6', 41), roughness: 0.8 });
  mats.earth = new THREE.MeshStandardMaterial({ color: 0x7f7a52, roughness: 1 });
  mats.water = new THREE.MeshStandardMaterial({ color: 0x2c6f86, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.92 });
  mats.dark = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 1 });
  mats.flag = new THREE.MeshStandardMaterial({ color: 0xd84b2a, roughness: 0.8, side: THREE.DoubleSide });
  return mats;
}
function flag(h, mat) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, h, 6), getMats().dark); pole.position.y = h / 2; g.add(pole);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.45, 8, 1), mat || getMats().flag); cloth.position.set(0.42, h - 0.3, 0); g.add(cloth);
  g.userData.cloth = cloth; return g;
}

M.huma = {
  title: 'Huma Leaning Temple', district: 'Sambalpur', cam: [14, 9, 16], target: [0, 3.5, 0],
  build() {
    const m = getMats(), root = new THREE.Group();
    // river and bank
    const river = new THREE.Mesh(new THREE.PlaneGeometry(80, 22), m.water); river.rotation.x = -Math.PI / 2; river.position.set(0, 0.03, -16); root.add(river);
    root.add(platform(12, 10, 0.6, m.grey));
    // main temple, leaning
    const t = new THREE.Group();
    const tw = rekhaTower({ w: 1.4, base: 1.8, height: 7.2, courses: 18, mat: m.lime, capMat: m.gold });
    const hall = pidhaHall({ w: 1.25, wall: 1.5, tiers: 2, perTier: 3, mat: m.lime, capMat: m.gold });
    hall.position.z = 3.1; t.add(tw, hall);
    t.add(doorway(0.7, 1.2, 0.3, 4.4));
    const fl = flag(1.6); fl.position.y = 8.2; t.add(fl);
    t.position.y = 0.6; t.rotation.z = THREE.MathUtils.degToRad(-12); t.position.x = 0.6;
    root.add(t);
    // side shrines lean other ways
    [[-4.2, 2.6, 7], [4.4, 2.2, -6]].forEach(([x, z, tilt]) => {
      const s = rekhaTower({ w: 0.6, base: 0.9, height: 3, courses: 10, mat: m.lime, capMat: m.gold });
      s.position.set(x, 0.6, z); s.rotation.z = THREE.MathUtils.degToRad(tilt); s.rotation.x = THREE.MathUtils.degToRad(tilt * 0.4); root.add(s);
    });
    root.userData.flags = [fl];
    return root;
  }
};

M.samaleswari = {
  title: 'Samaleswari Temple', district: 'Sambalpur', cam: [16, 10, 18], target: [0, 3.5, 0],
  build() {
    const m = getMats(), root = new THREE.Group();
    const river = new THREE.Mesh(new THREE.PlaneGeometry(90, 26), m.water); river.rotation.x = -Math.PI / 2; river.position.set(0, 0.03, -20); root.add(river);
    root.add(platform(16, 16, 0.5, m.grey));
    // sanctum sits within a covered walkway carried on 12 pillars
    const core = new THREE.Group(); core.position.y = 0.5; root.add(core);
    const walk = 4.2;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(walk * 2 + 0.6, 0.35, walk * 2 + 0.6), m.lime); roof.position.y = 2.6; roof.castShadow = roof.receiveShadow = true; core.add(roof);
    const pillarG = new THREE.CylinderGeometry(0.17, 0.2, 2.4, 10);
    const pos = [];
    for (let i = 0; i < 4; i++) for (const f of [-1, -1 / 3, 1 / 3]) { // 12 pillars on the perimeter
      const a = i * Math.PI / 2, x = walk, y = f * walk;
      pos.push([x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
    }
    pos.forEach(([x, z]) => { const p = new THREE.Mesh(pillarG, m.lime); p.position.set(x, 1.2, z); p.castShadow = true; core.add(p); });
    const tower = rekhaTower({ w: 2.2, base: 2.2, height: 11, courses: 22, depth: 0.45, mat: m.lime, capMat: m.gold });
    core.add(tower);
    core.add(doorway(0.9, 1.6, 0.4, 2.45));
    const fl = flag(1.8); fl.position.y = 12.6; core.add(fl);
    // porch (jagamohana) to the east
    const hall = pidhaHall({ w: 2.0, wall: 2.0, tiers: 3, perTier: 2, mat: m.lime, capMat: m.gold }); hall.position.z = 6.6; core.add(hall);
    root.userData.flags = [fl];
    return root;
  }
};

M.yogini = {
  title: 'Chausathi Yogini, Ranipur-Jharial', district: 'Balangir', cam: [13, 11, 15], target: [0, 1, 0], zoom: 0.62,
  build() {
    const m = getMats(), root = new THREE.Group();
    // rocky outcrop
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(11, 13, 0.8, 40), m.grey); rock.position.y = 0.4; rock.receiveShadow = true; root.add(rock);
    const R = 7.6, r = 6.7, H = 2.3, N = 64;
    const ringShape = new THREE.Shape(); ringShape.absarc(0, 0, R, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, r, 0, Math.PI * 2, true); ringShape.holes.push(hole);
    // leave a gap for the entrance (east)
    const wallG = new THREE.ExtrudeGeometry(ringShape, { depth: H, bevelEnabled: false, curveSegments: 96 });
    wallG.rotateX(-Math.PI / 2); wallG.translate(0, 0.8, 0);
    const wall = new THREE.Mesh(scaleUV(wallG, 0.35), m.sand); wall.castShadow = wall.receiveShadow = true; root.add(wall);
    const coping = new THREE.Mesh(new THREE.TorusGeometry((R + r) / 2, 0.55, 6, 96), m.sand); coping.rotation.x = Math.PI / 2; coping.position.y = 0.8 + H; coping.scale.z = 0.4; root.add(coping);
    // 64 niches facing inwards, each with a yogini figure (62 survive at the real site)
    const nicheG = new THREE.BoxGeometry(0.38, 1.25, 0.25), figG = new THREE.CapsuleGeometry(0.11, 0.5, 4, 8), pilG = new THREE.BoxGeometry(0.12, 1.6, 0.18);
    const niches = new THREE.InstancedMesh(nicheG, m.dark, N), figs = new THREE.InstancedMesh(figG, m.grey, N), pils = new THREE.InstancedMesh(pilG, m.sand, N);
    const o = new THREE.Object3D();
    let fi = 0;
    for (let i = 0; i < N; i++) {
      const a = (i + 0.5) / N * Math.PI * 2;
      o.position.set(Math.cos(a) * (r + 0.08), 1.75, Math.sin(a) * (r + 0.08)); o.lookAt(0, 1.75, 0); o.updateMatrix(); niches.setMatrixAt(i, o.matrix);
      const pa = i / N * Math.PI * 2; o.position.set(Math.cos(pa) * (r - 0.05), 1.65, Math.sin(pa) * (r - 0.05)); o.lookAt(0, 1.65, 0); o.updateMatrix(); pils.setMatrixAt(i, o.matrix);
      if (i === 17 || i === 41) continue; // two lost images
      o.position.set(Math.cos(a) * (r - 0.12), 1.55, Math.sin(a) * (r - 0.12)); o.lookAt(0, 1.55, 0); o.updateMatrix(); figs.setMatrixAt(fi++, o.matrix);
    }
    figs.count = fi;
    [niches, figs, pils].forEach(x => { x.castShadow = true; root.add(x); });
    // entrance gate
    const gate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.9, 1.3), m.dark); gate.position.set(R - 0.4, 1.75, 0); root.add(gate);
    // central four-pillared shrine
    const c = new THREE.Group(); c.position.y = 0.8; root.add(c);
    c.add(platform(2.6, 2.6, 0.45, m.sand));
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([x, z]) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.8, 0.22), m.sand); p.position.set(x * 0.95, 1.35, z * 0.95); p.castShadow = true; c.add(p); });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.3, 2.7), m.sand); top.position.y = 2.4; top.castShadow = true; c.add(top);
    const top2 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.25, 2.1), m.sand); top2.position.y = 2.67; c.add(top2);
    const idol = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.7, 4, 8), m.grey); idol.position.y = 1.05; c.add(idol);
    // trees
    root.add(trees([[10, 6], [-9, 8], [-10, -7], [9, -9], [2, 11]]));
    return root;
  }
};

M.indralath = {
  title: 'Indralath brick temple', district: 'Balangir', cam: [14, 8, 17], target: [0, 5, 0], zoom: 0.72,
  build() {
    const m = getMats(), root = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 0.6, 32), m.grey); rock.position.y = 0.3; rock.receiveShadow = true; root.add(rock);
    const plinth = platform(6.2, 6.2, 1.1, m.brick); plinth.position.y = 1.15; root.add(plinth);
    const t = rekhaTower({ w: 2.0, base: 2.4, height: 12.5, courses: 26, depth: 0.5, mat: m.brick });
    t.position.y = 1.7; root.add(t);
    const dr = doorway(0.8, 1.6, 0.4, 2.3); dr.position.y += 1.7; root.add(dr);
    root.add(trees([[7, 5], [-7, 6], [-6, -6], [6, -7]]));
    return root;
  }
};

M.boudh = {
  title: 'Star-plan temples, Boudh', district: 'Boudh', cam: [15, 9, 15], target: [0, 3, 0],
  build() {
    const m = getMats(), root = new THREE.Group();
    const river = new THREE.Mesh(new THREE.PlaneGeometry(90, 26), m.water); river.rotation.x = -Math.PI / 2; river.position.set(-16, 0.03, 0); river.rotation.z = Math.PI / 2; root.add(river);
    const yard = platform(18, 12, 0.4, m.grey); root.add(yard);
    // three shrines on star-shaped (stellate) plans
    [[-5, 0, 1], [0, 0, 1.15], [5, 0, 1]].forEach(([x, z, s]) => {
      const t = rekhaTower({ w: 1.25 * s, base: 1.7 * s, height: 7.2 * s, courses: 18, plan: 'star', mat: m.red });
      t.position.set(x, 0.4, z); t.rotation.y = Math.PI / 8; root.add(t);
      const d = doorway(0.55 * s, 1 * s, 0.3, 0); d.position.set(x, 0.4 + 0.5 * s + 0.2, z + 1.55 * s); root.add(d);
    });
    root.add(trees([[8, 5], [-8, 6], [7, -5]]));
    return root;
  }
};

M.hirakud = {
  title: 'Hirakud Dam', district: 'Sambalpur', cam: [26, 16, 40], target: [0, 3, 0], zoom: 0.78,
  build() {
    const m = getMats(), root = new THREE.Group();
    // reservoir upstream (z<0), river downstream (z>0)
    const res = new THREE.Mesh(new THREE.PlaneGeometry(220, 90), m.water); res.rotation.x = -Math.PI / 2; res.position.set(0, 3.2, -48); root.add(res);
    const riv = new THREE.Mesh(new THREE.PlaneGeometry(26, 80), m.water); riv.rotation.x = -Math.PI / 2; riv.position.set(0, 0.03, 34); root.add(riv);
    // dam axis along a gentle curve
    const L = 84, seg = 42, geosE = [], spill = 24;
    for (let i = 0; i < seg; i++) {
      const x = -L / 2 + (i + 0.5) * L / seg, z = Math.pow(x / (L / 2), 2) * -6;
      const isSpill = Math.abs(x) < spill / 2;
      if (isSpill) continue;
      const g = new THREE.BoxGeometry(L / seg + 0.05, 5, 5); // earthen section
      const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k); if (y > 0) p.setZ(k, p.getZ(k) * 0.35); }
      g.translate(x, 2.5, z); geosE.push(g);
    }
    const earth = new THREE.Mesh(mergeGeometries(geosE), m.earth); earth.castShadow = earth.receiveShadow = true; root.add(earth);
    // concrete spillway with piers and gates
    const sp = new THREE.Mesh(new THREE.BoxGeometry(spill, 5.6, 3.2), m.concrete); sp.position.set(0, 2.8, 0); sp.castShadow = sp.receiveShadow = true; root.add(sp);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(spill + 1, 0.4, 2.2), m.concrete); deck.position.set(0, 6.6, -0.2); root.add(deck);
    const nG = 20, pierG = new THREE.BoxGeometry(0.35, 1.6, 2.4), gateG = new THREE.BoxGeometry(spill / nG - 0.4, 1.1, 0.15);
    const piers = new THREE.InstancedMesh(pierG, m.concrete, nG + 1), gates = new THREE.InstancedMesh(gateG, new THREE.MeshStandardMaterial({ color: 0x3e4a4f, metalness: 0.5, roughness: 0.5 }), nG);
    const o = new THREE.Object3D();
    for (let i = 0; i <= nG; i++) { o.position.set(-spill / 2 + i * spill / nG, 6.1, -0.2); o.updateMatrix(); piers.setMatrixAt(i, o.matrix); }
    for (let i = 0; i < nG; i++) { o.position.set(-spill / 2 + (i + 0.5) * spill / nG, 5.95, -1.1); o.updateMatrix(); gates.setMatrixAt(i, o.matrix); }
    root.add(piers, gates);
    jetsOpenings(root, [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]);
    // water released through sluices
    const jets = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5], n = 900, pg = new THREE.BufferGeometry(), arr = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { arr[i * 3] = jets[i % jets.length] + (Math.random() - 0.5) * 0.7; seed[i] = Math.random(); }
    pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xe8f6ff, size: 0.22, transparent: true, opacity: 0.85, depthWrite: false }));
    root.add(pts);
    root.userData.tick = (t) => {
      for (let i = 0; i < n; i++) {
        const k = (seed[i] + t * 0.35) % 1;
        arr[i * 3 + 1] = 3.4 - k * k * 3.3; arr[i * 3 + 2] = 1.7 + k * 4.5 + (seed[(i * 7) % n] - 0.5) * k * 1.5;
      }
      pg.attributes.position.needsUpdate = true;
    };
    // two observation towers, one on each side of the reservoir
    [[-L / 2 + 6, 'Gandhi Minar'], [L / 2 - 6, 'Jawahar Minar']].forEach(([x]) => {
      const tw = new THREE.Group(), z = -6.5;
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 9, 12), m.lime); sh.position.y = 4.5; sh.castShadow = true; tw.add(sh);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.5, 1.4, 16), m.lime); cab.position.y = 9.6; cab.castShadow = true; tw.add(cab);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.6, 16), new THREE.MeshStandardMaterial({ color: 0x24404a, metalness: 0.4, roughness: 0.2 })); glass.position.y = 9.7; tw.add(glass);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.2, 16), m.lime); cap.position.y = 10.9; tw.add(cap);
      tw.position.set(x, 4, z); root.add(tw);
      const hill = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5e7a3e, roughness: 1 }));
      hill.scale.y = 0.45; hill.position.set(x, 0, z); hill.receiveShadow = true; root.add(hill);
    });
    root.add(trees([[-30, 14], [-22, 18], [24, 16], [32, 12], [-40, 6], [44, 4]], 1.6));
    return root;
  }
};

function jetsOpenings(root, xs) {
  const m = new THREE.MeshStandardMaterial({ color: 0x1d2a2e, roughness: 1 });
  xs.forEach(x => { const o = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.1), m); o.position.set(x, 3.4, 1.62); root.add(o); });
  const apron = new THREE.Mesh(new THREE.BoxGeometry(24, 0.5, 7), new THREE.MeshStandardMaterial({ map: stoneTexture('#b8b2a3', 51), roughness: 0.9 })); apron.position.set(0, 0.25, 5); apron.receiveShadow = true; root.add(apron);
}
function trees(list, s = 1) {
  const g = new THREE.Group(), trunk = new THREE.MeshStandardMaterial({ color: 0x5a3e2a, roughness: 1 }), leaf = new THREE.MeshStandardMaterial({ color: 0x3f6b35, roughness: 1, flatShading: true });
  list.forEach(([x, z], i) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 1.4 * s, 6), trunk); t.position.set(x, 0.7 * s, z);
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry((0.9 + (i % 3) * 0.25) * s, 0), leaf); c.position.set(x, 1.9 * s, z); c.scale.y = 0.85;
    t.castShadow = c.castShadow = true; g.add(t, c);
  });
  return g;
}

export const MODELS = M;

/* ------------------------------------------------------------- viewer */
export function createViewer(canvas, { onReady } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 5; controls.maxDistance = 120;
  controls.autoRotate = true; controls.autoRotateSpeed = 0.6;

  const hemi = new THREE.HemisphereLight(0xdfefff, 0x6b5a3a, 0.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2); sun.position.set(18, 26, 12); sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536); const sc = sun.shadow.camera; sc.left = sc.bottom = -40; sc.right = sc.top = 40; sc.near = 1; sc.far = 120; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(260, 64), new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);

  const looks = {
    day: { bg: 0xcfe3ea, fog: [0xcfe3ea, 70, 260], sun: [0xfff1d6, 2.2], pos: [18, 26, 12], hemi: 0.9, exp: 1.05 },
    dusk: { bg: 0xf0b27a, fog: [0xe7a878, 55, 220], sun: [0xffb070, 1.6], pos: [-26, 9, 14], hemi: 0.55, exp: 1.0 },
    night: { bg: 0x0d1b2a, fog: [0x0d1b2a, 50, 200], sun: [0x9fb8ff, 0.55], pos: [10, 30, -14], hemi: 0.25, exp: 1.25 }
  };
  function setLook(name) {
    const l = looks[name] || looks.day;
    scene.background = new THREE.Color(l.bg); scene.fog = new THREE.Fog(...l.fog);
    sun.color.set(l.sun[0]); sun.intensity = l.sun[1]; sun.position.set(...l.pos); hemi.intensity = l.hemi; renderer.toneMappingExposure = l.exp;
  }
  setLook('day');

  let current = null, currentId = null;
  function show(id) {
    const def = M[id]; if (!def) return;
    if (current) { scene.remove(current); dispose(current); }
    current = def.build(); currentId = id; scene.add(current);
    frame(def);
  }
  // Fit the model's main structure in view, looking from the model's preferred direction.
  function frame(def) {
    const focus = new THREE.Box3();
    current.updateMatrixWorld(true);
    current.traverse(o => { if (o.isMesh && !o.userData.noFrame && o.geometry) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (b.max.x - b.min.x < 60 && b.max.z - b.min.z < 60) focus.union(b); } });
    const sphere = focus.getBoundingSphere(new THREE.Sphere());
    const dir = new THREE.Vector3(...def.cam).sub(new THREE.Vector3(...def.target)).normalize();
    const vfov = THREE.MathUtils.degToRad(camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = sphere.radius / Math.sin(Math.min(vfov, hfov) / 2) * (def.zoom || 0.92);
    controls.target.copy(sphere.center); camera.position.copy(sphere.center).addScaledVector(dir, dist); controls.update();
  }
  function reset() { if (currentId) frame(M[currentId]); }
  function dispose(obj) {
    obj.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  let raf = 0, visible = true; const clock = new THREE.Clock();
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.01 }); io.observe(canvas);
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    controls.update();
    if (current?.userData.tick) current.userData.tick(t);
    (current?.userData.flags || []).forEach(f => { const c = f.userData.cloth, p = c.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.4; p.setZ(i, Math.sin(t * 4 + x * 6) * 0.08 * x); } p.needsUpdate = true; });
    renderer.render(scene, camera);
  }
  resize(); loop();
  onReady && onReady();
  return {
    show, reset, setLook,
    setAutoRotate(v) { controls.autoRotate = v; },
    get autoRotate() { return controls.autoRotate; },
    snapshot() { renderer.render(scene, camera); return canvas.toDataURL('image/png'); },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose(); if (current) dispose(current); renderer.dispose(); renderer.forceContextLoss?.(); }
  };
}
