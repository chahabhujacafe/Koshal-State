/* Koshal 3D geomap: lane-based road traffic.
 *
 * The road network is turned into a graph: every road is cut where it meets another road at
 * the same level (a junction) or where one road ends on another (a T-junction). Each road
 * piece carries lanes in both directions, driven on the left as in India. Vehicles have a
 * type, a size, a top speed, a trip from an origin to a destination and a route found on the
 * graph. They follow the vehicle ahead with the Intelligent Driver Model (Treiber et al. 2000),
 * change lanes with a simplified MOBIL rule (Kesting et al. 2007), stop at red signals, wait
 * for room before entering a junction, park at car parks and leave the map at its edges.
 * A vehicle is only ever moved forward along its own lane, and never closer to the vehicle in
 * front than a minimum gap, so two vehicles never occupy the same place on a lane.
 *
 * Units follow the map: 1 unit = 1 km in plan, speeds in map units per simulated second.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ vehicle catalogue */
// length, width, height in map units; vmax relative to the road's limit; share of traffic;
// slow = not allowed on expressways. Body paint comes from PAINT unless a livery is fixed.
export const VEHICLE_TYPES = [
  { id: 'hatch', name: 'Compact hatchback', L: .40, W: .2, H: .16, v: 1, share: 9, body: 'hatch' },
  { id: 'phatch', name: 'Premium hatchback', L: .42, W: .21, H: .16, v: 1.04, share: 5, body: 'hatch' },
  { id: 'sedan', name: 'Family sedan', L: .48, W: .21, H: .15, v: 1.02, share: 8, body: 'sedan' },
  { id: 'lsedan', name: 'Luxury sedan', L: .52, W: .22, H: .15, v: 1.1, share: 2, body: 'sedan', lux: true },
  { id: 'esedan', name: 'Executive sedan', L: .5, W: .22, H: .15, v: 1.08, share: 2, body: 'sedan' },
  { id: 'csuv', name: 'Compact SUV', L: .44, W: .22, H: .19, v: 1, share: 7, body: 'suv' },
  { id: 'suv', name: 'Full-size SUV', L: .5, W: .23, H: .2, v: 1.02, share: 5, body: 'suv' },
  { id: 'lsuv', name: 'Luxury SUV', L: .52, W: .23, H: .2, v: 1.1, share: 1.5, body: 'suv', lux: true },
  { id: 'ev', name: 'Electric sedan', L: .48, W: .21, H: .15, v: 1.06, share: 1.5, body: 'sedan', ev: true },
  { id: 'esuv', name: 'Electric SUV', L: .46, W: .22, H: .19, v: 1.04, share: 1.5, body: 'suv', ev: true },
  { id: 'sport', name: 'Sports car', L: .46, W: .22, H: .12, v: 1.2, share: .6, body: 'sport' },
  { id: 'super', name: 'Supercar', L: .47, W: .23, H: .11, v: 1.25, share: .3, body: 'super' },
  { id: 'conv', name: 'Convertible', L: .45, W: .21, H: .12, v: 1.12, share: .4, body: 'conv' },
  { id: 'mpv', name: 'Multipurpose family vehicle', L: .48, W: .22, H: .2, v: .98, share: 4, body: 'mpv' },
  { id: 'pickup', name: 'Pickup truck', L: .5, W: .22, H: .19, v: .92, share: 2, body: 'pickup' },
  { id: 'van', name: 'Delivery van', L: .5, W: .22, H: .24, v: .9, share: 2.5, body: 'van' },
  { id: 'taxi', name: 'Taxi', L: .46, W: .21, H: .15, v: 1, share: 4, body: 'sedan', livery: 0xf3c623, plate: 'y' },
  { id: 'offroad', name: 'Off-road vehicle', L: .42, W: .22, H: .21, v: .95, share: 1, body: 'offroad' },
  { id: 'auto', name: 'Auto-rickshaw', L: .3, W: .15, H: .19, v: .62, share: 4, body: 'auto', livery: 0x2a8a3e, slow: true, plate: 'y' },
  { id: 'erick', name: 'Electric rickshaw', L: .3, W: .15, H: .19, v: .5, share: 2, body: 'erick', livery: 0x2f7fc4, slow: true, plate: 'y' },
  { id: 'moto', name: 'Motorcycle', L: .22, W: .08, H: .15, v: 1, share: 9, body: 'moto', slow: false },
  { id: 'scooter', name: 'Scooter', L: .2, W: .08, H: .14, v: .8, share: 6, body: 'scooter', slow: true },
  { id: 'bus', name: 'City bus', L: 1.0, W: .26, H: .3, v: .8, share: 2, body: 'bus', livery: 0x2f6fb5, plate: 'y' },
  { id: 'ebus', name: 'Electric bus', L: 1.0, W: .26, H: .3, v: .8, share: 1, body: 'bus', livery: 0x18a37a, ev: true, plate: 'y' },
  { id: 'coach', name: 'Intercity coach', L: 1.1, W: .26, H: .32, v: .92, share: 1.5, body: 'coach', livery: 0xe9ecef, plate: 'y' },
  { id: 'school', name: 'School bus', L: .9, W: .25, H: .29, v: .75, share: .8, body: 'bus', livery: 0xf2b705, plate: 'y' },
  { id: 'shuttle', name: 'Airport shuttle', L: .8, W: .25, H: .28, v: .85, share: .5, body: 'bus', livery: 0x5b3fa8, plate: 'y' },
  { id: 'truck', name: 'Container truck', L: 1.15, W: .26, H: .3, v: .72, share: 3, body: 'container', plate: 'y' },
  { id: 'tanker', name: 'Fuel tanker', L: 1.0, W: .26, H: .28, v: .7, share: 1, body: 'tanker', plate: 'y' },
  { id: 'lorry', name: 'Goods lorry', L: .8, W: .25, H: .3, v: .72, share: 2.5, body: 'lorry', livery: 0xd9822b, plate: 'y' },
  { id: 'mining', name: 'Mining dumper', L: .85, W: .28, H: .3, v: .6, share: .8, body: 'dumper', livery: 0xf0b323, slow: true, plate: 'y' },
  { id: 'tractor', name: 'Tractor with trolley', L: .7, W: .22, H: .22, v: .45, share: 1, body: 'tractor', livery: 0xc8322b, slow: true, plate: 'y' },
  { id: 'crane', name: 'Construction vehicle', L: .7, W: .25, H: .28, v: .5, share: .3, body: 'crane', livery: 0xf2a900, slow: true, plate: 'y' },
  { id: 'amb', name: 'Ambulance', L: .5, W: .22, H: .24, v: 1.1, share: .4, body: 'van', livery: 0xffffff, beacon: 0x2f7dff, plate: 'w' },
  { id: 'police', name: 'Police car', L: .48, W: .21, H: .16, v: 1.1, share: .4, body: 'sedan', livery: 0xffffff, beacon: 0xff2d2d, plate: 'w' },
  { id: 'fire', name: 'Fire engine', L: .85, W: .26, H: .3, v: .9, share: .2, body: 'fire', livery: 0xc8201e, plate: 'w' }
];
const PAINT = [0xf2f2f0, 0xf2f2f0, 0xc9ccd1, 0x8d939a, 0x24272c, 0x1c2a4a, 0xa4161a, 0x7b1e24, 0x2a5fa0, 0x3c7a4a, 0xd9a441, 0x6b4b2e, 0xe56b1f, 0x5a6d7c, 0xb7a58c];

/* ------------------------------------------------------------------ geometry helpers */
function colored(g, color) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// A box whose edges are rounded in side view and bevelled across, so vehicles read as pressed
// metal rather than blocks. Length runs along z, as with BoxGeometry.
function roundBox(w, h, l, r) {
  const bs = Math.min(w * .1, h * .12, l * .12), hl = l / 2 - bs, hh = h / 2 - bs;
  r = Math.max(0, Math.min(r, hh * .9, hl * .9));
  const sh = new THREE.Shape();
  sh.moveTo(-hl + r, -hh); sh.lineTo(hl - r, -hh); sh.quadraticCurveTo(hl, -hh, hl, -hh + r); sh.lineTo(hl, hh - r); sh.quadraticCurveTo(hl, hh, hl - r, hh);
  sh.lineTo(-hl + r, hh); sh.quadraticCurveTo(-hl, hh, -hl, hh - r); sh.lineTo(-hl, -hh + r); sh.quadraticCurveTo(-hl, -hh, -hl + r, -hh);
  const d = Math.max(w - 2 * bs, .001);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bs > 0, bevelThickness: bs, bevelSize: bs, bevelSegments: 1, curveSegments: 2 });
  g.translate(0, 0, -d / 2); g.rotateY(-Math.PI / 2); return g;
}
// A car panel drawn as a side silhouette (z along the length, y up, as fractions of L and H)
// and pushed out across the width with rounded shoulders, the way the Hira Rush cars are made.
function sideShape(pts, L, H, w, bevel) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => i ? sh.lineTo(z * L, y * H) : sh.moveTo(z * L, y * H)); sh.closePath();
  const d = Math.max(w - 2 * bevel, .001);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * .55, bevelSegments: 2, curveSegments: 2 });
  g.translate(0, 0, -d / 2); g.rotateY(-Math.PI / 2); return g;
}
const CAR_SHAPES = {
  sedan: { body: [[-.5, .24], [.5, .24], [.5, .38], [.485, .47], [.42, .53], [.2, .58], [-.2, .6], [-.42, .6], [-.49, .55], [-.5, .45]],
    glass: [[-.36, .57], [.16, .57], [.05, .8], [-.02, .9], [-.2, .92], [-.3, .88], [-.41, .62]], roof: [-.12, .26, .9] },
  hatch: { body: [[-.5, .24], [.5, .24], [.5, .38], [.48, .48], [.4, .54], [.18, .58], [-.46, .6], [-.5, .52], [-.5, .4]],
    glass: [[-.47, .57], [.15, .57], [.02, .86], [-.08, .93], [-.4, .94], [-.47, .8], [-.49, .62]], roof: [-.24, .36, .93] },
  suv: { body: [[-.5, .24], [.5, .24], [.5, .42], [.48, .55], [.38, .6], [.2, .62], [-.5, .63], [-.5, .4]],
    glass: [[-.48, .6], [.2, .6], [.08, .9], [0, .96], [-.46, .96], [-.49, .66]], roof: [-.23, .5, .96] },
  mpv: { body: [[-.5, .24], [.5, .24], [.5, .42], [.48, .55], [.4, .59], [.3, .6], [-.5, .61], [-.5, .4]],
    glass: [[-.48, .58], [.32, .58], [.13, .9], [.04, .96], [-.46, .96], [-.49, .66]], roof: [-.2, .56, .96] },
  sport: { body: [[-.5, .22], [.5, .22], [.5, .32], [.46, .4], [.3, .46], [.05, .5], [-.3, .54], [-.5, .52], [-.5, .4]],
    glass: [[-.33, .5], [.12, .5], [0, .78], [-.1, .84], [-.22, .83], [-.37, .56]], roof: [-.15, .18, .83] },
  pickup: { body: [[-.5, .24], [.5, .24], [.5, .42], [.48, .55], [.36, .6], [.2, .62], [-.5, .62], [-.5, .4]],
    glass: [[-.08, .6], [.2, .6], [.08, .92], [-.04, .95], [-.1, .9], [-.11, .64]], roof: [.01, .14, .95] }
};
// Builds two merged meshes for a vehicle: paint (white, tinted per vehicle) and fixed parts.
function vehicleGeometry(t) {
  const paint = [], fixed = [];
  const B = (w, h, l, x, y, z, color, list = fixed, rx = 0) => { const g = Math.min(w, h, l) > .035 ? roundBox(w, h, l, Math.min(h, l) * .2) : new THREE.BoxGeometry(w, h, l); if (rx) g.rotateX(rx); g.translate(x, y, z); list.push(colored(g, color)); };
  const P = (w, h, l, x, y, z, rx = 0) => B(w, h, l, x, y, z, 0xffffff, paint, rx);
  // a tapered cabin made from a box whose top is narrowed and pulled back
  const cabin = (w, h, l, x, y, z, rake = .25, list = paint, color = 0xffffff) => {
    const g = new THREE.BoxGeometry(w, h, l, 1, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * .86); p.setZ(i, p.getZ(i) * (1 - rake) - l * rake * .15); }
    g.translate(x, y, z); list.push(colored(g, color));
  };
  const wheel = (x, z, r, w) => { w *= 1.6; const g = new THREE.CylinderGeometry(r, r, w, 12); g.rotateZ(Math.PI / 2); g.translate(x, r, z); fixed.push(colored(g, 0x16181b)); const h = new THREE.CylinderGeometry(r * .6, r * .6, w * 1.04, 8); h.rotateZ(Math.PI / 2); h.translate(x, r, z); fixed.push(colored(h, 0xb8bec6)); };
  const { L, W, H, body } = t, glass = 0x1d2b38, lamp = 0xfff2c8, tail = 0xb01217;
  const four = (r = H * .22, inset = .17) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) wheel(sx * (W / 2 - .012), sz * L * (.5 - inset), r, .035); };
  const lights = (y, front = L / 2) => { for (const s of [-1, 1]) { B(W * .2, H * .07, .006, s * W * .32, y, front, lamp); B(W * .2, H * .07, .006, s * W * .32, y, -front, tail); } };
  const plate = (y, col) => { B(W * .38, H * .07, .004, 0, y, L / 2 + .003, col); B(W * .38, H * .07, .004, 0, y, -L / 2 - .003, col); };
  const plateCol = t.plate === 'y' ? 0xf2c400 : 0xf7f7f2;
  if (['hatch', 'sedan', 'suv', 'mpv', 'sport', 'super', 'conv', 'offroad', 'pickup'].includes(body)) {
    const clear = H * .2, bodyH = body === 'super' || body === 'sport' ? H * .3 : H * .38;
    const key = body === 'super' || body === 'conv' ? 'sport' : body === 'offroad' ? 'suv' : body;
    const S = CAR_SHAPES[key] || CAR_SHAPES.sedan, bev = W * .07;
    paint.push(colored(sideShape(S.body, L, H, W, bev), 0xffffff));
    if (body === 'conv') { B(W * .84, H * .2, .012, 0, H * .62, L * .06, glass); B(W * .8, H * .05, L * .3, 0, H * .52, -L * .16, 0x2a1d17); }
    else {
      fixed.push(colored(sideShape(S.glass, L, H, W * .86, W * .05), glass));
      const [rz, rl, ry] = S.roof; B(W * .86, H * .07, L * (rl + .05), 0, H * ry + H * .025, L * rz, 0xffffff, paint);
      // pillars between the side windows, in body colour
      const gz = S.glass.map(q => q[0]), gmin = Math.min(...gz), gmax = Math.max(...gz), gy0 = S.glass[0][1], gy1 = ry;
      B(W * .875, H * (gy1 - gy0) * .92, L * .035, 0, H * (gy0 + gy1) / 2, L * (rz + (rl / 2) * .05), 0xffffff, paint);
      if (key === 'suv' || key === 'mpv') B(W * .875, H * (gy1 - gy0) * .9, L * .04, 0, H * (gy0 + gy1) / 2, L * (gmin + .06), 0xffffff, paint);
    }
    if (body === 'pickup') { B(W * .9, H * .05, L * .44, 0, H * .6, -L * .27, 0x24272b); for (const sx of [-1, 1]) B(W * .05, H * .12, L * .44, sx * W * .44, H * .64, -L * .27, 0xffffff, paint); }
    B(W * .92, H * .06, L * .86, 0, H * .25, 0, 0x16181b); // sills and underbody
    B(W * .8, H * .08, .02, 0, H * .3, L / 2, 0x1c1f22); // grille
    B(W * .9, H * .07, .02, 0, H * .28, -L / 2, 0x1c1f22); // rear bumper
    if (body === 'offroad') { B(W * .8, H * .05, L * .45, 0, H * 1.0, -L * .2, 0x2b2e33); const sp = new THREE.CylinderGeometry(H * .16, H * .16, .04, 14); sp.rotateX(Math.PI / 2); sp.translate(0, H * .45, -L / 2 - .02); fixed.push(colored(sp, 0x1b1d20)); }
    if (t.ev) B(W * .6, H * .03, .006, 0, H * .4, L / 2 + .003, 0x3fd2ff);
    lights(H * .44, L / 2 - .004); plate(H * .33, t.id === 'taxi' ? 0xf2c400 : plateCol);
    if (t.id === 'taxi') B(W * .3, H * .08, L * .1, 0, H * .95, -L * .08, 0xffe27a);
    if (t.beacon) { B(W * .5, H * .07, L * .08, 0, H * .95, -L * .1, t.beacon); B(W * 1.01, H * .06, L * .9, 0, H * .46, 0, t.beacon === 0xff2d2d ? 0x1d3f9a : 0xd81f26); }
    four(H * .2, body === 'sedan' ? .16 : .15);
  } else if (body === 'van') {
    P(W, H * .72, L, 0, H * .12 + H * .36, 0); B(W * .92, H * .24, L * .16, 0, H * .62, L * .4, glass);
    B(W * 1.005, H * .16, L * .6, 0, H * .62, -L * .12, glass);
    if (t.beacon) { B(W * .5, H * .07, L * .1, 0, H * .88, L * .32, t.beacon); B(W * 1.01, H * .1, L * .98, 0, H * .45, 0, 0xd81f26); }
    lights(H * .4); plate(H * .24, plateCol); four(H * .16, .16);
  } else if (body === 'bus' || body === 'coach' || body === 'fire') {
    P(W, H * .78, L, 0, H * .1 + H * .39, 0);
    B(W * 1.006, H * .28, L * .9, 0, H * .58, -L * .02, glass); B(W * .94, H * .34, .006, 0, H * .55, L / 2 + .002, glass);
    if (t.ev) B(W * .7, H * .1, L * .5, 0, H * .92, 0, 0x5f6b75);
    if (body === 'coach') B(W * 1.007, H * .07, L * .98, 0, H * .28, 0, 0x2a5fa0);
    if (body === 'fire') { B(W * .6, H * .12, L * .6, 0, H * .95, -L * .1, 0xc9ccd1); B(W * .5, H * .07, L * .08, 0, H * .93, L * .4, 0x2f7dff); }
    if (t.id === 'school') B(W * 1.007, H * .06, L * .98, 0, H * .3, 0, 0x1b1b1b);
    lights(H * .25); plate(H * .16, plateCol);
    for (const sx of [-1, 1]) for (const z of [L * .34, -L * .3]) wheel(sx * (W / 2 - .01), z, H * .14, .04);
  } else if (body === 'container' || body === 'tanker' || body === 'lorry' || body === 'dumper' || body === 'crane') {
    const cabL = L * .24;
    B(W, H * .55, cabL, 0, H * .12 + H * .28, L / 2 - cabL / 2, body === 'lorry' || body === 'dumper' || body === 'crane' ? 0xffffff : 0xe8e2d6, body === 'lorry' || body === 'dumper' || body === 'crane' ? paint : fixed);
    B(W * .94, H * .2, .006, 0, H * .52, L / 2 + .002, glass);
    if (body === 'container') { const cols = [0x2a6fb0, 0xb8362a, 0x2f8a55, 0xd68a22]; P(W, H * .62, L * .72, 0, H * .16 + H * .31, -L * .12); B(W * 1.004, H * .04, L * .72, 0, H * .3, -L * .12, 0x3a3f45); }
    if (body === 'tanker') { const g = new THREE.CylinderGeometry(W * .46, W * .46, L * .68, 12); g.rotateX(Math.PI / 2); g.translate(0, H * .42, -L * .13); paint.push(colored(g, 0xffffff)); }
    if (body === 'lorry') { B(W, H * .45, L * .66, 0, H * .16 + H * .23, -L * .14, 0x8a5a2b); B(W * 1.004, H * .2, L * .66, 0, H * .52, -L * .14, 0x2f7b4a); }
    if (body === 'dumper') { const g = new THREE.BoxGeometry(W * 1.04, H * .45, L * .64); g.translate(0, H * .5, -L * .14); paint.push(colored(g, 0xffffff)); B(W * .9, H * .12, L * .5, 0, H * .78, -L * .14, 0x5b4636); }
    if (body === 'crane') { B(W * .9, H * .3, L * .5, 0, H * .35, -L * .16, 0x4a4f55); const g = new THREE.BoxGeometry(W * .16, W * .16, L * .8); g.rotateX(-.35); g.translate(0, H * .8, -L * .05); paint.push(colored(g, 0xffffff)); }
    lights(H * .3); plate(H * .2, plateCol);
    for (const sx of [-1, 1]) for (const z of [L * .36, -L * .12, -L * .32]) wheel(sx * (W / 2 - .01), z, H * .13, .04);
  } else if (body === 'tractor') {
    P(W * .7, H * .4, L * .34, 0, H * .45, L * .3); B(W * .6, H * .35, L * .16, 0, H * .85, L * .2, 0x2b2e33);
    wheel(-W * .38, L * .2, H * .28, .05); wheel(W * .38, L * .2, H * .28, .05); wheel(-W * .3, L * .44, H * .15, .04); wheel(W * .3, L * .44, H * .15, .04);
    B(W, H * .35, L * .46, 0, H * .4, -L * .24, 0x6f8a3c); wheel(-W * .45, -L * .24, H * .15, .04); wheel(W * .45, -L * .24, H * .15, .04);
  } else if (body === 'auto' || body === 'erick') {
    P(W, H * .5, L * .78, 0, H * .12 + H * .25, -L * .06);
    const roof = new THREE.BoxGeometry(W * 1.04, H * .06, L * .84); roof.translate(0, H * .92, -L * .06); (body === 'auto' ? fixed : paint).push(colored(roof, body === 'auto' ? 0xf2c400 : 0xffffff));
    B(W * .06, H * .4, .02, W * .42, H * .7, L * .3, 0x2b2e33); B(W * .06, H * .4, .02, -W * .42, H * .7, L * .3, 0x2b2e33);
    B(W * .8, H * .28, .006, 0, H * .72, L * .33, glass);
    wheel(0, L * .38, H * .14, .03); wheel(-W * .42, -L * .3, H * .14, .03); wheel(W * .42, -L * .3, H * .14, .03);
    B(W * .16, H * .08, .006, 0, H * .45, L * .42, lamp); plate(H * .2, plateCol);
  } else if (body === 'moto' || body === 'scooter') {
    P(W * .7, H * .25, L * .6, 0, H * .45, 0);
    B(W * .9, H * .4, W * .9, 0, H * .78, -L * .05, 0x253040); // rider
    B(W * .8, H * .18, W * .8, 0, H * 1.05, -L * .04, body === 'moto' ? 0x1a1a1a : 0xd84a2a); // helmet
    wheel(0, L * .36, H * .22, .02); wheel(0, -L * .34, H * .22, .02);
    B(W * .4, H * .1, .006, 0, H * .6, L * .42, lamp);
  }
  return { paint: mergeGeometries(paint), fixed: mergeGeometries(fixed) };
}

/* ------------------------------------------------------------------ IDM parameters */
const IDM = { a: 1.3, b: 2.2, s0: .07, T: .28, delta: 4, bSafe: 3.5, politeness: .25, athr: .12 };

/* ------------------------------------------------------------------ main */
// ctx: { group, paths: [{ id, name, pts: Vector3[], width, lanes (total), limit, cls, closed }], zones: [{ p, r, v, path }],
//        parkings: [{ at: Vector3, bays: [{ p: Vector3, yaw }] }], box: { minX, maxX, minZ, maxZ },
//        quality: 'low'|'medium'|'high'|'mobile', onVehicle? }
export function createTraffic(ctx) {
  const { group } = ctx;
  const root = new THREE.Group(); root.name = 'traffic'; group.add(root);

  /* ---- 1. resample paths and find junctions */
  const paths = ctx.paths.filter(p => p.pts && p.pts.length > 1).map((p, i) => {
    const pts = resample(p.pts, .25, p.closed);
    return { ...p, idx: i, pts, len: cumulative(pts), cuts: [] };
  });
  function resample(src, step, closed) {
    const pts = src.map(v => v.clone());
    if (closed && pts[0].distanceTo(pts[pts.length - 1]) > .01) pts.push(pts[0].clone());
    const out = [pts[0].clone()];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = a.distanceTo(b);
      let s = step - carry;
      while (s < d) { out.push(a.clone().lerp(b, s / d)); s += step; }
      carry = d - (s - step);
    }
    if (out[out.length - 1].distanceTo(pts[pts.length - 1]) > .02) out.push(pts[pts.length - 1].clone());
    return out;
  }
  function cumulative(pts) { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)); return L; }
  // spatial hash of segments
  const CELL = 2, hash = new Map();
  const key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  paths.forEach(p => { for (let i = 0; i < p.pts.length - 1; i++) { const a = p.pts[i], b = p.pts[i + 1]; const k1 = key((a.x + b.x) / 2, (a.z + b.z) / 2); if (!hash.has(k1)) hash.set(k1, []); hash.get(k1).push([p, i]); } });
  function nearSegs(x, z, r = 1) { const out = []; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) { const l = hash.get((Math.floor(x / CELL) + dx) + ',' + (Math.floor(z / CELL) + dz)); if (l) out.push(...l); } return out; }
  function projectOn(p, path, i) { const a = path.pts[i], b = path.pts[i + 1], vx = b.x - a.x, vz = b.z - a.z, L = vx * vx + vz * vz; const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / L)) : 0; return { t, s: path.len[i] + (path.len[i + 1] - path.len[i]) * t, q: a.clone().lerp(b, t) }; }
  const nodes = []; // {p, edges:[], id}
  function nodeAt(p) { for (const n of nodes) if (Math.hypot(n.p.x - p.x, n.p.z - p.z) < .7 && Math.abs(n.p.y - p.y) < .6) return n; const n = { p: p.clone(), edges: [], id: nodes.length, inc: [] }; nodes.push(n); return n; }
  function cut(path, s, p) { const n = nodeAt(p); if (!path.cuts.some(c => Math.abs(c.s - s) < .5)) path.cuts.push({ s, n }); else { const c = path.cuts.find(c => Math.abs(c.s - s) < .5); return c.n; } return n; }
  // a. road ends meeting another road
  for (const p of paths) {
    if (p.closed) continue;
    for (const end of [0, 1]) {
      const e = end ? p.pts[p.pts.length - 1] : p.pts[0];
      let best = null;
      for (const [o, i] of nearSegs(e.x, e.z)) {
        if (o === p) continue;
        const pr = projectOn(e, o, i), d = Math.hypot(pr.q.x - e.x, pr.q.z - e.z), dy = Math.abs(pr.q.y - e.y);
        if (d < 1.4 && dy < .9 && (!best || d < best.d)) best = { d, o, pr };
      }
      if (best) {
        const n = cut(best.o, best.pr.s, best.pr.q);
        // pull the ending road onto the node so vehicles pass without a jump
        const tgt = end ? p.pts.length - 1 : 0; p.pts[tgt].copy(n.p);
        cut(p, end ? p.len[p.len.length - 1] : 0, n.p);
      } else cut(p, end ? p.len[p.len.length - 1] : 0, e).end = true;
    }
  }
  // b. crossings at the same level are junctions; a level difference means a bridge
  const seen = new Set();
  for (const p of paths) for (let i = 0; i < p.pts.length - 1; i++) {
    const a = p.pts[i], b = p.pts[i + 1];
    for (const [o, j] of nearSegs((a.x + b.x) / 2, (a.z + b.z) / 2)) {
      if (o.idx <= p.idx) continue;
      const k = p.idx + ':' + i + ':' + o.idx + ':' + j; if (seen.has(k)) continue; seen.add(k);
      const c = o.pts[j], d = o.pts[j + 1];
      const den = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x); if (Math.abs(den) < 1e-9) continue;
      const t = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const P1 = a.clone().lerp(b, t), P2 = c.clone().lerp(d, u);
      if (Math.abs(P1.y - P2.y) > .35) continue;
      const n = nodeAt(P1.clone().lerp(P2, .5));
      cut(p, p.len[i] + (p.len[i + 1] - p.len[i]) * t, n.p); cut(o, o.len[j] + (o.len[j + 1] - o.len[j]) * u, n.p);
    }
  }
  /* ---- 2. edges between cuts */
  const edges = [];
  for (const p of paths) {
    const total = p.len[p.len.length - 1];
    if (!p.closed) { if (!p.cuts.some(c => c.s < .3)) p.cuts.push({ s: 0, n: nodeAt(p.pts[0]) }); if (!p.cuts.some(c => c.s > total - .3)) p.cuts.push({ s: total, n: nodeAt(p.pts[p.pts.length - 1]) }); }
    else if (!p.cuts.length) p.cuts.push({ s: 0, n: nodeAt(p.pts[0]) });
    p.cuts.sort((x, y) => x.s - y.s);
    const list = p.closed ? [...p.cuts, { s: p.cuts[0].s + total, n: p.cuts[0].n }] : p.cuts;
    for (let k = 0; k < list.length - 1; k++) {
      const s0 = list[k].s, s1 = list[k + 1].s; if (s1 - s0 < .2) continue;
      const pts = [];
      const at = s => { s = ((s % total) + total) % total; let i = 1; while (i < p.len.length - 1 && p.len[i] < s) i++; const f = (s - p.len[i - 1]) / ((p.len[i] - p.len[i - 1]) || 1); return p.pts[i - 1].clone().lerp(p.pts[i], f); };
      for (let s = s0; s < s1; s += .25) pts.push(at(s));
      pts.push(list[k + 1].n.p.clone()); pts[0] = list[k].n.p.clone();
      const e = { id: edges.length, path: p, a: list[k].n, b: list[k + 1].n, pts, len: cumulative(pts), lanes: [[], []], s0, s1 };
      e.L = e.len[e.len.length - 1];
      e.perDir = Math.max(1, Math.round((p.lanes || 2) / 2)); e.limit = p.limit || 2.2; e.cls = p.cls;
      // each direction keeps to its own carriageway, outside the central garden strip
      const half = p.width / 2, shoulder = p.width * .07, med = p.median || 0;
      const laneW = Math.min(.42, (half - shoulder - med / 2) / e.perDir);
      for (const dir of [0, 1]) for (let l = 0; l < e.perDir; l++) e.lanes[dir].push({ e, dir, idx: l, veh: [], off: half - shoulder - (l + .5) * laneW });
      edges.push(e); e.a.edges.push(e); e.b.edges.push(e);
    }
  }
  // speed zones (toll plazas and the like): a lower limit over part of an edge
  for (const z of ctx.zones || []) for (const e of edges) {
    if (z.path && z.path !== e.path.id) continue;
    let s0 = null, s1 = null;
    for (let i = 0; i < e.pts.length; i++) if (e.pts[i].distanceTo(z.p) < z.r) { if (s0 == null) s0 = e.len[i]; s1 = e.len[i]; }
    if (s0 != null) (e.zones || (e.zones = [])).push({ s0: s0 - .6, s1: s1 + .3, v: z.v });
  }
  const zoneLimit = (ln, s) => { const z = ln.e.zones; if (!z) return 9; const c = ln.dir === 0 ? s : ln.e.L - s; let v = 9; for (const q of z) if (c > q.s0 && c < q.s1) v = Math.min(v, q.v); return v; };
  // prune street stubs that lead nowhere (a street end that joins no road), so no
  // vehicle is sent into a dead end; the ids of streets left without any edge are kept
  const pruned = new Set();
  for (let changed = true; changed;) {
    changed = false;
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i]; if (e.cls !== 'street') continue;
      const dead = n => n.edges.length === 1 && !(ctx.parkings || []).some(pk => pk.at && Math.hypot(pk.at.x - n.p.x, pk.at.z - n.p.z) < 3) && !(n.p.x < ctx.box.minX + 1.5 || n.p.x > ctx.box.maxX - 1.5 || n.p.z < ctx.box.minZ + 1.5 || n.p.z > ctx.box.maxZ - 1.5);
      if (dead(e.a) || dead(e.b)) { edges.splice(i, 1); e.a.edges.splice(e.a.edges.indexOf(e), 1); e.b.edges.splice(e.b.edges.indexOf(e), 1); changed = true; }
    }
  }
  edges.forEach((e, i) => { e.id = i; });
  const live = new Set(edges.map(e => e.path.id));
  for (const p of paths) if (p.cls === 'street' && !live.has(p.id)) pruned.add(p.id);
  const streetSpans = new Map();
  for (const e of edges) if (e.cls === 'street') { const sp = streetSpans.get(e.path.id) || [1e9, -1e9]; sp[0] = Math.min(sp[0], e.s0); sp[1] = Math.max(sp[1], e.s1); streetSpans.set(e.path.id, sp); }
  /* ---- 3. node roles: signals at busy at-grade junctions, free merges elsewhere */
  const boxM = ctx.box;
  for (const n of nodes) {
    n.deg = n.edges.length;
    n.exit = n.deg === 1 && (n.p.x < boxM.minX + 1.5 || n.p.x > boxM.maxX - 1.5 || n.p.z < boxM.minZ + 1.5 || n.p.z > boxM.maxZ - 1.5);
    n.turn = n.deg === 1 && !n.exit;
    // no signals on expressway-class roads: anything with 3 lanes each way, or named an expressway,
    // is treated as passing over the side roads on a flyover
    n.signal = n.deg >= 3 && !n.edges.some(e => e.cls === 'xway' || e.perDir >= 3 || /expressway/i.test(e.path.name || '')) && !n.edges.every(e => e.cls === 'street') && !n.edges.every(e => e.cls === 'ramp');
    n.phaseT = Math.random() * 20;
    // two signal phases by axis: approaches that line up (both directions of one road, or
    // streets crossing a highway on the same line) go together, as at a real crossroads
    const RANK = { xway: 6, sx: 5, nh: 5, corr: 4, ring: 3, build: 3, rural: 2, ramp: 2, street: 1 };
    const axis = e => { const pts = e.pts, fromA = e.a === n, p0 = fromA ? pts[0] : pts[pts.length - 1], p1 = fromA ? pts[Math.min(3, pts.length - 1)] : pts[Math.max(0, pts.length - 4)]; return ((Math.atan2(p1.z - p0.z, p1.x - p0.x) % Math.PI) + Math.PI) % Math.PI; };
    if (!n.edges.length) { n.signal = false; n.phaseOf = new Map(); n.phases = []; continue; }
    const main = n.edges.reduce((b, e) => (RANK[e.cls] || 2) > (RANK[b.cls] || 2) ? e : b, n.edges[0]);
    const ref = axis(main);
    const phaseFor = e => { let d = Math.abs(axis(e) - ref); d = Math.min(d, Math.PI - d); return d > Math.PI / 4 ? 1 : 0; };
    n.phaseOf = new Map(n.edges.map(e => [e.id + ':' + (e.b === n ? 0 : 1), phaseFor(e)]));
    n.phases = [...new Set(n.phaseOf.values())];
    if (n.phases.length < 2) { n.signal = false; n.phaseOf = new Map([...n.phaseOf].map(([k]) => [k, 0])); }
  }
  // lane helpers: dir 0 runs a->b, dir 1 runs b->a
  const laneEndNode = ln => ln.dir === 0 ? ln.e.b : ln.e.a, laneStartNode = ln => ln.dir === 0 ? ln.e.a : ln.e.b;
  function posOn(ln, s, lat, out, tan) {
    const e = ln.e, L = e.L, c = ln.dir === 0 ? s : L - s;
    const len = e.len; let lo = 0, hi = len.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= c) lo = m; else hi = m; }
    const a = e.pts[lo], b = e.pts[hi], f = (c - len[lo]) / ((len[hi] - len[lo]) || 1);
    out.copy(a).lerp(b, Math.max(0, Math.min(1, f)));
    let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    if (ln.dir === 1) { tx = -tx; ty = -ty; tz = -tz; }
    tan.set(tx, ty, tz);
    // keep left: the left of travel direction is (tz, 0, -tx)
    const h = Math.hypot(tx, tz) || 1;
    out.x += tz / h * lat; out.z += -tx / h * lat;
  }
  /* ---- 4. routing */
  function route(from, to, slow) { // Dijkstra on nodes; returns list of [edge, dir]
    const dist = new Map([[from, 0]]), prev = new Map(), open = [from];
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bi])) bi = i;
      const n = open.splice(bi, 1)[0]; if (n === to) break;
      for (const e of n.edges) {
        if (slow && e.cls === 'xway') continue;
        const m = e.a === n ? e.b : e.a, dr = e.a === n ? 0 : 1; let cnt = 0; for (const ln of e.lanes[dr]) cnt += ln.veh.length;
        // travel time, longer where the road is already crowded or narrow, so trips spread over other roads
        const d = dist.get(n) + e.L / e.limit * Math.min(8, 1 + .6 * cnt / Math.max(.3, e.L * e.perDir)) * (e.perDir < 2 && e.cls !== 'street' ? 1.25 : 1);
        if (!dist.has(m) || d < dist.get(m)) { if (!dist.has(m)) open.push(m); dist.set(m, d); prev.set(m, [e, e.a === n ? 0 : 1, n]); }
      }
    }
    if (!prev.has(to)) return null;
    const out = []; let n = to; while (n !== from) { const [e, dir, p] = prev.get(n); out.unshift([e, dir]); n = p; }
    return out;
  }
  /* ---- 5. parking */
  const parks = (ctx.parkings || []).map(pk => {
    let best = null; for (const n of nodes) { const d = n.p.distanceTo(pk.at); if (!best || d < best.d) best = { n, d }; }
    const P = { ...pk, node: best && best.d < 3 ? best.n : null, used: pk.bays.map(() => null) };
    if (P.node) P.node.park = P;
    return P;
  }).filter(p => p.node);
  const destNodes = nodes.filter(n => n.deg >= 3 || n.exit || n.turn || n.park), parkNodes = parks.map(p => p.node);
  /* ---- 6. vehicles */
  const Q = ctx.quality || 'medium', TARGET = { mobile: 220, low: 450, medium: 1400, high: 2400, ultra: 4000 }[Q] || 700;
  const totalShare = VEHICLE_TYPES.reduce((s, t) => s + t.share, 0);
  function pickType(cls) {
    for (let k = 0; k < 8; k++) {
      let r = Math.random() * totalShare;
      for (const t of VEHICLE_TYPES) { r -= t.share; if (r <= 0) { if (cls === 'xway' && t.slow) break; if ((cls === 'rural' || cls === 'street') && (t.body === 'container' || t.lux)) break; return t; } }
    }
    return VEHICLE_TYPES[2];
  }
  // instanced meshes per type (paint + fixed), plus brake lights
  const meshes = new Map();
  const counts = new Map();
  const vehicles = [];
  const laneLen = edges.reduce((s, e) => s + e.L * e.perDir * 2 * (e.cls === 'xway' ? 1.2 : e.cls === 'rural' ? .35 : e.cls === 'nh' || e.cls === 'sx' ? 1 : .7), 0);
  const per = TARGET / Math.max(1, laneLen);
  for (const e of edges) for (const dir of [0, 1]) for (const ln of e.lanes[dir]) {
    const w = (e.cls === 'xway' ? 1.2 : e.cls === 'rural' ? .35 : e.cls === 'street' ? .5 : e.cls === 'nh' || e.cls === 'sx' ? 1 : .7);
    let n = Math.floor(e.L * per * w + Math.random());
    const spacing = e.L / Math.max(1, n);
    for (let k = 0; k < n; k++) {
      const t = pickType(e.cls); const s = spacing * (k + .3 + Math.random() * .4);
      if (ln.veh.length && s - ln.veh[ln.veh.length - 1].s < t.L + .25) continue;
      const v = spawn(t, ln, s); ln.veh.push(v);
    }
  }
  function spawn(t, ln, s) {
    const v = { t, ln, s, v: 0, lat: ln.off, latT: ln.off, route: [], dest: null, idx: counts.get(t.id) || 0, color: t.livery ?? PAINT[(Math.random() * PAINT.length) | 0], lc: Math.random(), brake: 0, state: 'drive', vmax: t.v * (0.9 + Math.random() * .2) };
    counts.set(t.id, v.idx + 1); v.v = Math.min(ln.e.limit * v.vmax, 1.6) * .8;
    newTrip(v); vehicles.push(v); return v;
  }
  function newTrip(v) {
    const from = laneEndNode(v.ln);
    for (let k = 0; k < 6; k++) {
      const to = destNodes[(Math.random() * destNodes.length) | 0]; if (!to || to === from) continue;
      const r = route(from, to, v.t.slow); if (r && r.length) { v.route = r; v.dest = to; return; }
    }
    v.route = []; v.dest = null; // wander: pick at each node
  }
  for (const t of VEHICLE_TYPES) {
    const n = counts.get(t.id) || 0; if (!n) continue;
    const g = vehicleGeometry(t);
    const paint = new THREE.InstancedMesh(g.paint, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: t.lux ? .22 : .35, metalness: t.lux ? .7 : .45, envMapIntensity: 1 }), n + 4);
    const fixed = new THREE.InstancedMesh(g.fixed, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .25 }), n + 4);
    paint.frustumCulled = fixed.frustumCulled = false; paint.castShadow = fixed.castShadow = true;
    paint.count = fixed.count = n;
    meshes.set(t.id, { paint, fixed }); root.add(paint, fixed);
  }
  const col = new THREE.Color();
  for (const v of vehicles) { const m = meshes.get(v.t.id); if (m) m.paint.setColorAt(v.idx, col.setHex(v.color)); }
  for (const { paint } of meshes.values()) if (paint.instanceColor) paint.instanceColor.needsUpdate = true;
  const brakeGeo = new THREE.BoxGeometry(1, 1, 1);
  const brakes = new THREE.InstancedMesh(brakeGeo, new THREE.MeshBasicMaterial({ color: 0xff2a1a }), vehicles.length + 8);
  brakes.frustumCulled = false; brakes.count = vehicles.length; root.add(brakes);
  const heads = new THREE.InstancedMesh(brakeGeo, new THREE.MeshBasicMaterial({ color: 0xfff1c2 }), vehicles.length + 8);
  heads.frustumCulled = false; heads.count = vehicles.length; heads.visible = false; root.add(heads);
  /* signal heads at signalled junctions */
  const sigList = [];
  for (const n of nodes) if (n.signal) n.edges.forEach((e, k) => {
    const into = e.b === n ? 0 : 1, ln = e.lanes[into][0], p = new THREE.Vector3(), tg = new THREE.Vector3();
    posOn(ln, Math.max(0, e.L - .45), e.path.width / 2 + .05, p, tg); // on the left kerb, outside the carriageway
    sigList.push({ n, k, p });
  });
  const poleGeo = new THREE.CylinderGeometry(.012, .012, .32, 5); poleGeo.translate(0, .16, 0);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x30363c }), Math.max(1, sigList.length));
  const lampGeo = new THREE.SphereGeometry(.035, 8, 6);
  const redL = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xff3b2f }), Math.max(1, sigList.length));
  const greenL = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0x35e07a }), Math.max(1, sigList.length));
  const mo = new THREE.Object3D();
  sigList.forEach((s, i) => { mo.position.copy(s.p); mo.rotation.set(0, 0, 0); mo.scale.set(1, 1, 1); mo.updateMatrix(); poles.setMatrixAt(i, mo.matrix); });
  poles.count = redL.count = greenL.count = sigList.length; root.add(poles, redL, greenL);
  /* ---- 7. simulation step */
  // vehicle-actuated signals: a phase stays green while traffic keeps arriving, up to
  // GREEN_MAX, and hands over early (after GREEN_MIN) when its approaches are empty and
  // another approach has traffic waiting; AMBER separates the phases
  const GREEN_MIN = 5, GREEN_MAX = 22, AMBER = 1.8;
  for (const n of nodes) { n.cur = 0; n.tIn = Math.random() * 8; n.amber = false; n.tA = 0; n.inLanes = []; }
  for (const e of edges) for (const lanes of e.lanes) for (const ln of lanes) { const n = ln.dir === 0 ? e.b : e.a; if (n.signal) n.inLanes.push(ln); }
  function updateSignals(dt) {
    for (const n of nodes) {
      if (!n.signal) continue;
      if (n.amber) { n.tA += dt; if (n.tA >= AMBER) { n.amber = false; n.tIn = 0; n.cur = n.next; } continue; }
      n.tIn += dt;
      const demand = [false, false];
      for (const ln of n.inLanes) { const f = ln.veh[ln.veh.length - 1]; if (f && ln.e.L - f.s < 2.5) demand[n.phaseOf.get(ln.e.id + ':' + ln.dir)] = true; }
      const other = 1 - n.cur;
      if (demand[other] && (n.tIn > GREEN_MAX || (n.tIn > GREEN_MIN && !demand[n.cur]))) { n.amber = true; n.tA = 0; n.next = other; }
    }
  }
  function nodeGreen(n, approachId) { if (!n.signal) return true; return !n.amber && n.phaseOf.get(approachId) === n.cur; }
  function accel(v, gap, dv, v0) {
    const sStar = IDM.s0 + Math.max(0, v.v * IDM.T + v.v * dv / (2 * Math.sqrt(IDM.a * IDM.b)));
    return IDM.a * (1 - Math.pow(v.v / Math.max(.05, v0), IDM.delta) - Math.pow(sStar / Math.max(.01, gap), 2));
  }
  function nextLaneFor(v) { // the lane a vehicle takes after its current lane ends
    const n = laneEndNode(v.ln);
    let step = v.route[0];
    if (step && (step[1] === 0 ? step[0].a : step[0].b) !== n) { v.route = []; step = null; }
    if (!step) {
      if (n.exit || n.turn) return null;
      if (v.ln.e.a === v.ln.e.b && n.edges.every(e => e === v.ln.e)) return v.ln; // a ring with no junctions: go round again
      const opts = n.edges.filter(e => e !== v.ln.e && !(v.t.slow && e.cls === 'xway')); if (!opts.length) return null;
      const e = opts[(Math.random() * opts.length) | 0]; step = [e, e.a === n ? 0 : 1]; v.route = [step];
    }
    const [e, dir] = step, list = e.lanes[dir];
    return list[Math.min(v.ln.idx, list.length - 1)];
  }
  function leaderInfo(v, i, ln) { // gap and speed difference to whatever is ahead
    const next = ln.veh[i + 1];
    if (next) return [next.s - next.t.L / 2 - (v.s + v.t.L / 2), v.v - next.v];
    const rest = ln.e.L - v.s;
    if (rest > 2.5) return [50, 0];
    const n = laneEndNode(ln);
    const stop = () => [Math.max(.01, rest - .12 - v.t.L / 2), v.v];
    if (n.exit) return [50, 0];
    if (!nodeGreen(n, ln.e.id + ':' + ln.dir)) return stop();
    if (!v.nextLane) v.nextLane = nextLaneFor(v);
    const nl = v.nextLane;
    if (!nl) return n.turn || n.park ? [rest + .3, v.v * .5] : stop(); // a turning loop or car park: slow down and roll in
    const last = nl.veh[0];
    if (last) { const g = rest + last.s - last.t.L / 2 - v.t.L / 2; if (g < v.t.L + .12) return stop(); return [g, v.v - last.v]; }
    return [50, 0];
  }
  function step(dt) {
    updateSignals(dt);
    // longitudinal: IDM on every lane, front to back
    for (const e of edges) for (const lanes of e.lanes) for (const ln of lanes) {
      const arr = ln.veh;
      for (let i = arr.length - 1; i >= 0; i--) {
        const v = arr[i];
        const v0 = Math.min(e.limit * v.vmax * (v.t.slow ? .7 : 1), zoneLimit(ln, v.s));
        if (v.dwell > 0) v.dwell -= dt;
        const [gap, dv] = leaderInfo(v, i, ln);
        const a = Math.max(-IDM.bSafe * 2, accel(v, gap, dv, v0));
        v.brake = a < -.4 ? 1 : 0; v.acc = a;
        v.v = Math.max(0, v.v + a * dt);
        let ds = v.v * dt;
        const ahead = arr[i + 1];
        if (ahead) ds = Math.min(ds, Math.max(0, ahead.s - ahead.t.L / 2 - v.t.L / 2 - IDM.s0 * .4 - v.s));
        v.s += ds;
        v.still = v.v < .05 ? (v.still || 0) + dt : 0;
        // Gridlock breaker: the front vehicle of a lane that has waited a long time for room on its
        // next lane (not for a red light) first takes another way, and in the end gives up the
        // trip and leaves, as drivers do, so a knot of lanes waiting on each other always unties.
        if (i === arr.length - 1 && v.still > 0 && e.L - v.s < .6) {
          const n = laneEndNode(ln);
          if (nodeGreen(n, ln.e.id + ':' + ln.dir)) v.hold = (v.hold || 0) + dt; else v.hold = 0;
          if (v.hold > 10 && !v.rerouted) { v.rerouted = true; v.route = []; v.dest = null; v.nextLane = null;
            const opts = n.edges.filter(x => x !== ln.e); if (opts.length) { const x = opts[(Math.random() * opts.length) | 0], d = x.a === n ? 0 : 1, list = x.lanes[d]; v.nextLane = list[(Math.random() * list.length) | 0]; v.route = [[x, d]]; } }
          if (v.hold > 30) { arr.splice(i, 1); v.hold = 0; v.rerouted = false; v.still = 0; v.gaveUp = (v.gaveUp || 0) + 1; respawn(v); continue; }
        } else if (v.still === 0) { v.hold = 0; v.rerouted = false; }
      }
    }
    // hand-over at lane ends (front vehicle of each lane only)
    for (const e of edges) for (const lanes of e.lanes) for (const ln of lanes) {
      const arr = ln.veh;
      while (arr.length) {
        const v = arr[arr.length - 1]; if (v.s < ln.e.L) break;
        const n = laneEndNode(ln);
        arr.pop();
        if (n.exit) { respawn(v); continue; }
        if (v.line && v.dest === n) { // a line bus at its stop: wait with the doors open, then head for the next stop
          if (v.dwell == null) v.dwell = 6 + Math.random() * 3;
          if (v.dwell > 0) { v.s = ln.e.L - 1e-3; v.v = 0; arr.push(v); break; }
          v.dwell = null; v.stopIdx = (v.stopIdx + 1) % v.line.length; v.dest = v.line[v.stopIdx]; v.route = route(n, v.dest, false) || []; v.nextLane = null; v.served = (v.served || 0) + 1;
        }
        else if (v.dest === n && !v.arrived) { // trip complete: park here if there is a car park, else plan the next trip
          if (n.park && parkVehicle(v, n.park)) continue;
          newTripFrom(v, n); v.nextLane = null; v.arrived = false; v.trips = (v.trips || 0) + 1;
        }
        let nl = v.nextLane || nextLaneFor(v), turned = false;
        if (!nl) { // turning circle or end of the road: come back on the other carriageway
          const back = ln.e.lanes[1 - ln.dir]; nl = back[Math.min(ln.idx, back.length - 1)]; turned = true;
        }
        const first = nl.veh[0], over = v.s - ln.e.L;
        if (first && first.s - first.t.L / 2 < v.t.L / 2 + over + .03) { // no room yet: wait at the stop line
          v.s = ln.e.L - 1e-3; v.v = 0; v.nextLane = nl; arr.push(v); break;
        }
        v.nextLane = null; if (turned) v.route = []; else v.route.shift();
        v.s = Math.max(0, over); v.ln = nl; v.lat = nl.off; v.latT = nl.off; nl.veh.unshift(v);
        if (!v.route.length && v.dest && laneEndNode(nl) !== v.dest) { const r = route(laneEndNode(nl), v.dest, v.t.slow); v.route = r || []; if (!r) v.dest = null; }
        if (!v.dest) { if (v.line) { v.dest = v.line[v.stopIdx]; const r = route(laneEndNode(nl), v.dest, false); v.route = r || []; } else newTripFrom(v, laneEndNode(nl)); }
      }
    }
    // lane changes (simplified MOBIL), a few vehicles each step
    for (const e of edges) { if (e.perDir < 2) continue; for (const lanes of e.lanes) for (const ln of lanes) for (let i = ln.veh.length - 1; i >= 0; i--) {
      const v = ln.veh[i]; v.lc -= dt; if (v.lc > 0) continue; v.lc = .6 + Math.random() * .6;
      if (v.s < .5 || e.L - v.s < 1.2) continue;
      const here = accel(v, ...leaderInfo(v, i, ln), e.limit * v.vmax);
      for (const d of [-1, 1]) {
        const tl = lanes[ln.idx + d]; if (!tl) continue;
        let j = 0; while (j < tl.veh.length && tl.veh[j].s < v.s) j++;
        const ahead = tl.veh[j], behind = tl.veh[j - 1];
        const gapA = ahead ? ahead.s - ahead.t.L / 2 - v.s - v.t.L / 2 : 50, gapB = behind ? v.s - v.t.L / 2 - behind.s - behind.t.L / 2 : 50;
        if (gapA < IDM.s0 + .05 || gapB < IDM.s0 + .08) continue;
        if (behind && accel(behind, gapB, behind.v - v.v, e.limit * behind.vmax) < -IDM.bSafe) continue;
        const there = accel(v, gapA, ahead ? v.v - ahead.v : 0, e.limit * v.vmax);
        const bias = d < 0 ? .08 : -.08; // keep left unless overtaking
        if (there - here + bias > IDM.athr) { ln.veh.splice(i, 1); tl.veh.splice(j, 0, v); v.ln = tl; v.latT = tl.off; v.nextLane = null; break; }
      }
    } }
    // parked vehicles leave when their time is up and the lane is clear
    for (const P of parks) P.used.forEach((v, k) => {
      if (!v || (v.until -= dt) > 0) return;
      const e = P.node.edges[0]; if (!e) return; const dir = e.a === P.node ? 0 : 1, ln = e.lanes[dir][0];
      if (ln.veh.length && ln.veh[0].s < v.t.L + .3) return;
      P.used[k] = null; v.trips = (v.trips || 0) + 1; v.state = 'drive'; v.ln = ln; v.s = 0; v.v = .2; v.lat = v.latT = ln.off; ln.veh.unshift(v); newTripFrom(v, laneEndNode(ln));
    });
  }
  function newTripFrom(v, from) {
    for (let k = 0; k < 5; k++) { const to = parkNodes.length && Math.random() < (v.t.id === 'taxi' || v.t.id === 'auto' || v.t.id === 'erick' ? .5 : .12) && !v.t.body.match(/container|tanker|dumper|crane|bus|coach/) ? parkNodes[(Math.random() * parkNodes.length) | 0] : destNodes[(Math.random() * destNodes.length) | 0]; if (!to || to === from) continue; const r = route(from, to, v.t.slow); if (r && r.length) { v.route = r; v.dest = to; return; } }
    v.route = []; v.dest = null;
  }
  function parkVehicle(v, P) {
    const k = P.used.indexOf(null); if (k < 0) return false;
    P.used[k] = v; v.state = 'park'; v.bay = P.bays[k]; v.until = 15 + Math.random() * 40; v.v = 0; return true;
  }
  const entries = nodes.filter(n => n.exit);
  function respawn(v) { // a vehicle that left Koshal is replaced by one arriving from another edge
    const n = entries[(Math.random() * entries.length) | 0]; if (!n) { v.state = 'gone'; return; }
    const e = n.edges[0], dir = e.a === n ? 0 : 1, list = e.lanes[dir], ln = list[(Math.random() * list.length) | 0];
    if (ln.veh.length && ln.veh[0].s < v.t.L + .4) { v.state = 'wait'; v.waitLane = ln; return; }
    v.ln = ln; v.s = 0; v.lat = v.latT = ln.off; v.nextLane = null; v.state = 'drive'; ln.veh.unshift(v); newTripFrom(v, laneEndNode(ln));
  }
  /* ---- 8. drawing */
  const P0 = new THREE.Vector3(), TG = new THREE.Vector3(), OFF = new THREE.Vector3();
  let acc = 0, night = false;
  // Distance level of detail: from the overview the vehicles are smaller than a pixel, so the
  // simulation keeps running but nothing is redrawn; only queued vehicles are let onto the road.
  let shown = true;
  function draw(full = true) {
    if (!full) {
      for (const v of vehicles) if (v.state === 'wait' && (!v.waitLane.veh.length || v.waitLane.veh[0].s > v.t.L + .4)) { const ln = v.waitLane; v.ln = ln; v.s = 0; v.lat = v.latT = ln.off; v.state = 'drive'; ln.veh.unshift(v); newTripFrom(v, laneEndNode(ln)); }
      if (shown) { root.visible = false; shown = false; }
      return;
    }
    if (!shown) { root.visible = true; shown = true; }
    const S = new THREE.Vector3(1, 1, 1), HIDE = new THREE.Vector3(0, 0, 0);
    let b = 0;
    for (const v of vehicles) {
      const m = meshes.get(v.t.id); if (!m) continue;
      if (v.state === 'wait') { if (!v.waitLane.veh.length || v.waitLane.veh[0].s > v.t.L + .4) { const ln = v.waitLane; v.ln = ln; v.s = 0; v.lat = v.latT = ln.off; v.state = 'drive'; ln.veh.unshift(v); newTripFrom(v, laneEndNode(ln)); } }
      if (v.state === 'gone' || v.state === 'wait') { mo.position.set(0, -50, 0); mo.scale.copy(HIDE); mo.updateMatrix(); m.paint.setMatrixAt(v.idx, mo.matrix); m.fixed.setMatrixAt(v.idx, mo.matrix); continue; }
      if (v.state === 'park') { P0.copy(v.bay.p); mo.position.copy(P0); mo.rotation.set(0, v.bay.yaw, 0); }
      else {
        v.lat += (v.latT - v.lat) * .12;
        posOn(v.ln, Math.min(v.s, v.ln.e.L), v.lat, P0, TG);
        mo.position.copy(P0); mo.position.y += .015;
        mo.lookAt(P0.x + TG.x, mo.position.y + TG.y, P0.z + TG.z);
        // body motion: the nose dips under braking and lifts when pulling away, and the body leans
        // into a lane change; heavy vehicles move less
        const heavy = v.t.L > .7 ? .45 : 1;
        v.pitch = (v.pitch || 0) + (THREE.MathUtils.clamp(-(v.acc || 0) * .018, -.035, .045) * heavy - (v.pitch || 0)) * .15;
        v.roll = (v.roll || 0) + (THREE.MathUtils.clamp((v.latT - v.lat) * .9, -.06, .06) * heavy - (v.roll || 0)) * .15;
        mo.rotateX(v.pitch); mo.rotateZ(v.roll);
      }
      mo.scale.copy(S); mo.updateMatrix();
      m.paint.setMatrixAt(v.idx, mo.matrix); m.fixed.setMatrixAt(v.idx, mo.matrix);
      // brake lights at the rear, headlights at the front
      if (v.state === 'drive') {
        const q = mo.quaternion;
        mo.position.copy(P0).addScaledVector(OFF.set(0, 0, -v.t.L / 2 - .004).applyQuaternion(q), 1); mo.position.y += v.t.H * .45 + .015;
        mo.scale.set(v.t.W * .8, v.t.H * .06, .004).multiplyScalar(v.brake || night ? 1 : 0); mo.updateMatrix(); brakes.setMatrixAt(b, mo.matrix);
        mo.position.copy(P0).addScaledVector(OFF.set(0, 0, v.t.L / 2 + .006).applyQuaternion(q), 1); mo.position.y += v.t.H * .45 + .015;
        mo.scale.set(v.t.W * .75, v.t.H * .06, .004); mo.updateMatrix(); heads.setMatrixAt(b, mo.matrix);
      } else { mo.scale.set(0, 0, 0); mo.updateMatrix(); brakes.setMatrixAt(b, mo.matrix); heads.setMatrixAt(b, mo.matrix); }
      b++;
    }
    for (const m of meshes.values()) { m.paint.instanceMatrix.needsUpdate = true; m.fixed.instanceMatrix.needsUpdate = true; }
    brakes.count = heads.count = b; brakes.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    sigList.forEach((s, i) => {
      const e = s.n.edges[s.k], g = nodeGreen(s.n, e.id + ':' + (e.b === s.n ? 0 : 1));
      mo.position.copy(s.p); mo.position.y += .33; mo.rotation.set(0, 0, 0);
      mo.scale.setScalar(g ? 0 : 1); mo.updateMatrix(); redL.setMatrixAt(i, mo.matrix);
      mo.scale.setScalar(g ? 1 : 0); mo.updateMatrix(); greenL.setMatrixAt(i, mo.matrix);
    });
    redL.instanceMatrix.needsUpdate = greenL.instanceMatrix.needsUpdate = true;
  }
  const FIXED = 1 / 20;
  return {
    update(delta, viewDistance = 0) { acc = Math.min(acc + delta, .5); while (acc >= FIXED) { step(FIXED); acc -= FIXED; } draw(true); },
    setNight(on) { night = on; heads.visible = on; },
    load() { // vehicles on each road, busiest first, with the road's length in km
      const m = new Map();
      for (const e of edges) { const id = e.path.id; const r = m.get(id) || { id, name: e.path.name, n: 0, km: 0 }; r.km += e.L; for (const lanes of e.lanes) for (const ln of lanes) r.n += ln.veh.length; m.set(id, r); }
      return [...m.values()].map(r => ({ ...r, perKm: +(r.n / Math.max(r.km, .5)).toFixed(2), km: +r.km.toFixed(1) })).sort((a, b) => b.perKm - a.perKm);
    },
    stats() {
      let overlaps = 0, moving = 0;
      for (const e of edges) for (const lanes of e.lanes) for (const ln of lanes) for (let i = 1; i < ln.veh.length; i++) { const a = ln.veh[i - 1], b2 = ln.veh[i]; if (b2.s - b2.t.L / 2 < a.s + a.t.L / 2 - 1e-6) overlaps++; }
      let stuck30 = 0, gaveUp = 0; for (const v of vehicles) { if (v.state === 'drive' && v.v > .05) moving++; if (v.state === 'drive' && (v.still || 0) > 30) stuck30++; gaveUp += v.gaveUp || 0; }
      const types = new Set(vehicles.map(v => v.t.id)).size, trips = vehicles.reduce((s, v) => s + (v.trips || 0), 0);
      const dead = nodes.filter(n => n.deg === 1 && !n.exit && !n.turn).length;
      return { vehicles: vehicles.length, moving, stuck30, gaveUp, overlaps, nodes: nodes.length, edges: edges.length, signals: nodes.filter(n => n.signal).length, exits: entries.length, turns: nodes.filter(n => n.turn).length, parked: parks.reduce((s, p) => s + p.used.filter(Boolean).length, 0), types, dead, trips };
    },
    // fixed bus lines: each line is a list of stop positions; buses already on the road are
    // given the line, and wait at each stop before driving to the next
    addTransit(lines, perLine = 3) {
      const out = [];
      const buses = vehicles.filter(v => v.state === 'drive' && (v.t.id === 'bus' || v.t.id === 'ebus' || v.t.id === 'coach') && !v.line);
      for (const [li, line] of lines.entries()) {
        const stops = [];
        for (const p of line.stops) { let best = null; for (const n of nodes) { if (n.deg < 2) continue; const d = Math.hypot(n.p.x - p.x, n.p.z - p.z); if (!best || d < best.d) best = { n, d }; } if (best && best.d < 5 && !stops.includes(best.n)) stops.push(best.n); }
        if (stops.length < 2) continue;
        const ring = [...stops, ...stops.slice(1, -1).reverse()];
        for (let k = 0; k < perLine && buses.length; k++) { const v = buses.pop(); v.line = ring; v.stopIdx = (k * 2) % ring.length; v.dest = ring[v.stopIdx]; v.route = []; v.nextLane = null; v.lineName = line.name; }
        out.push({ name: line.name, stops: stops.map(n => n.p.clone()) });
      }
      return out;
    },
    vehicles, nodes, edges, parks, route, posOn, pruned, streetSpans,
    dispose() { root.traverse(o => { o.geometry?.dispose(); if (o.material) o.material.dispose?.(); }); root.parent?.remove(root); }
  };
}
export const vehicleGeometryForTest = vehicleGeometry;
