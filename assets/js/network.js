/* Koshal connectivity plan page (#/connect).
 * A 2D planning map on the shaded-relief basemap: today's highways, rail and airports, what is being built,
 * and the proposed network, with phases, lengths and a project list. Data: assets/js/network-data.js.
 */
(function () {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  function h(tag, attrs) {
    var el = document.createElement(tag);
    for (var k in attrs || {}) { var v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(el, x); }); else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); }
  function s(tag, attrs) { var el = document.createElementNS(SVGNS, tag); for (var k in attrs || {}) if (attrs[k] != null) el.setAttribute(k, attrs[k]); return el; }
  var XY = function (p) { return [(p[0] - 82.25) * 280, (22.6 - p[1]) * 300]; };
  var pstr = function (pts) { return pts.map(function (p) { var q = XY(p); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '); };
  var DIG = '୦୧୨୩୪୫୬୭୮୯';
  function num(n, L) { var t = Math.round(n).toLocaleString('en-IN'); return L ? t.replace(/\d/g, function (d) { return DIG[d]; }) : t; }

  var TX = {
    roadNew: ['km of new and upgraded road', 'କିମି ନୁଆ ରାସ୍ତା'], railNew: ['km of new rail', 'କିମି ନୁଆ ରେଲ୍'], air: ['airports and airstrips', 'ବିମାନବନ୍ଦର୍'], hubs: ['logistics parks', 'ମାଲ୍ ପାର୍କ'],
    now: ['Today', 'ଆଏଜ୍'], build: ['Being built', 'ତିଆରି ହେଉଛେ'], plan: ['Proposed', 'ପ୍ରସ୍ତାବ୍'],
    all: ['All phases', 'ସବୁ ପର୍ଯ୍ୟାୟ'], phase: ['Phase', 'ପର୍ଯ୍ୟାୟ'], view3d: ['View the plan in 3D', '3D ନେ ଦେଖୁନ୍'],
    gaps: ['What is missing today', 'ଆଏଜ୍ କାଣା ନାହିଁ'], timeline: ['Build it in three phases', 'ତିନ୍ ପର୍ଯ୍ୟାୟ'], list: ['Every project', 'ସବୁ ପ୍ରକଳ୍ପ'],
    sources: ['Sources for today’s network', 'ଆଧାର୍'], legend: ['Map key', 'ନକ୍ସାର୍ ସଙ୍କେତ୍'], len: ['Length', 'ଲମ୍ବା'], status: ['Status', 'ଅବସ୍ଥା'],
    type: ['Type', 'ପ୍ରକାର୍'], project: ['Project', 'ପ୍ରକଳ୍ପ'], km: ['km', 'କିମି'], tap: ['Tap a road, line or symbol for details.', 'ରାସ୍ତା କି ରେଲ୍ ଛୁଅଁନ୍।'],
    lang: ['Language', 'ଭାଷା'], see3d: ['See it in 3D', '3D ନେ ଦେଖୁନ୍']
  };
  var t = function (k, L) { return (TX[k] || [k, k])[L ? 1 : 0]; };
  var KIND = {
    xway: ['Six-lane expressway', 'ଛଅ ଲେନ୍ ଏକ୍ସପ୍ରେସ୍‌ୱେ'], corr: ['Four-lane corridor', 'ଚାର୍ ଲେନ୍ ରାସ୍ତା'], ring: ['Ring road or bypass', 'ରିଙ୍ଗ୍ ରୋଡ୍'],
    rural: ['Rural and tourism link', 'ଗାଁ ଆର୍ ପର୍ଯ୍ୟଟନ୍ ରାସ୍ତା'], nh: ['National highway', 'ଜାତୀୟ ରାଜପଥ୍'], sx: ['State expressway', 'ରାଜ୍ୟ ଏକ୍ସପ୍ରେସ୍‌ୱେ'],
    rail: ['Railway', 'ରେଲ୍'], bullet: ['High-speed rail', 'ବୁଲେଟ୍ ଟ୍ରେନ୍'], air: ['Airport or airstrip', 'ବିମାନବନ୍ଦର୍'], hub: ['Logistics park', 'ମାଲ୍ ପାର୍କ'], heli: ['Helipad', 'ହେଲିପ୍ୟାଡ୍']
  };
  var GROUPS = [ // filter chips
    ['roads', ['Expressways and corridors', 'ଏକ୍ସପ୍ରେସ୍‌ୱେ'], ['xway', 'corr', 'sx'], '#e8743b'], ['nh', ['National highways', 'ରାଜପଥ୍'], ['nh'], '#f2c94c'],
    ['ring', ['Ring roads', 'ରିଙ୍ଗ୍ ରୋଡ୍'], ['ring'], '#c0582b'], ['rural', ['Rural links', 'ଗାଁ ରାସ୍ତା'], ['rural'], '#b49268'],
    ['rail', ['Rail', 'ରେଲ୍'], ['rail', 'bullet'], '#2a3f8f'], ['air', ['Airports', 'ବିମାନବନ୍ଦର୍'], ['air'], '#0b6e63'],
    ['hub', ['Logistics parks', 'ମାଲ୍ ପାର୍କ'], ['hub'], '#7a4fb0'], ['heli', ['Helipads', 'ହେଲିପ୍ୟାଡ୍'], ['heli'], '#d23c3c']
  ];
  var GAPS = [
    ['No direct road from Kalahandi to Boudh.', 'Trips go round through Balangir and Sonepur because there is no Tel bridge between Kantamal and Narla.', 'tel-valley'],
    ['Nuapada and Kalahandi meet only on narrow roads.', 'There is no fast road from Khariar to Titlagarh and Kesinga.', 'south-lateral'],
    ['The Hirakud reservoir is a 60 km wall.', 'Bargarh’s farms reach the Ib valley mines and plants only by going round through Sambalpur.', 'hirakud-bridge'],
    ['The east side has no north–south highway.', 'Bonaigarh, Deogarh and Athmallik are linked only by two-lane roads through the hills.', 'east-spine'],
    ['Deogarh town and Athmallik have no railway.', 'Boudh district got its first trains only in 2025, on the Khurda Road–Balangir line.', 'rp-sd'],
    ['Sonepur and Boudh reach Sambalpur by rail only through Balangir.', 'A line down the Mahanadi would cut the trip by more than half.', 'rp-ms'],
    ['Kalahandi has no fast road to a port.', 'The Raipur–Visakhapatnam corridor passes just south, in Nabarangpur district.', 'rvec-link'],
    ['Trucks drive through town centres.', 'Bargarh, Balangir, Bhawanipatna and Rourkela have no full bypass; Sambalpur’s ring road is now being built.', 'blg-ring'],
    ['Hill blocks and tourist sites lose roads in the rains.', 'Thuamul Rampur, the Sunabeda plateau, Kundheigola and several waterfalls need all-weather links.', 'r-lanjigarh'],
    ['Only three working airfields, no air cargo and no emergency helipads.', 'Four state airstrips are announced; Jharsuguda can grow into a cargo hub.', 'a-jrg']
  ];

  function mount(root, ctx, L, relaunch) {
    var NET = window.KoshalNet; if (!NET) { root.textContent = 'Plan data did not load.'; return function () {}; }
    var D = (ctx && ctx.districts) || [], RIV = (ctx && ctx.rivers) || [], NODES = (ctx && ctx.nodes) || {};
    var items = window.KoshalNetResolve(NODES);
    var toLL = function (n) { var o = NODES[n]; return o ? [o.x / 280 + 82.25, 22.6 - o.y / 300] : null; };
    // add the portal's earlier six expressways and bullet train to the plan
    (ctx.express || []).forEach(function (e, i) {
      var pts = e[1].map(toLL).filter(Boolean), km = 0;
      for (var k = 1; k < pts.length; k++) km += Math.hypot((pts[k][0] - pts[k - 1][0]) * 104.1, (pts[k][1] - pts[k - 1][1]) * 110.6);
      items.push({ id: 'grid-' + e[0], kind: 'xway', status: 'plan', phase: NET.gridPhase[e[0]] || 3, lanes: 6, name: e[0] + ' expressway', pts: pts, km: Math.round(km * 1.15 / 5) * 5, note: e[2], grid: true });
    });
    if ((ctx.bullet || []).length) {
      var bp = ctx.bullet.map(toLL).filter(Boolean), bk = 0;
      for (var q = 1; q < bp.length; q++) bk += Math.hypot((bp[q][0] - bp[q - 1][0]) * 104.1, (bp[q][1] - bp[q - 1][1]) * 110.6);
      items.push({ id: 'bullet', kind: 'bullet', status: 'plan', phase: NET.bulletPhase, tracks: 2, name: 'Koshal bullet train', pts: bp, km: Math.round(bk * 1.1 / 5) * 5, note: 'The portal’s high-speed line from Bhawanipatna to Sundargarh through Hirakhand City, on a viaduct for most of its length.', grid: true });
    }
    var byId = {}; items.forEach(function (it) { byId[it.id] = it; });
    var state = { status: { now: true, build: true, plan: true }, groups: {}, phase: 0, sel: null };
    GROUPS.forEach(function (g) { state.groups[g[0]] = true; });
    var hp = new URLSearchParams(location.hash.split('?')[1] || '');
    if (byId[hp.get('item')]) state.sel = hp.get('item');
    if (+hp.get('phase')) state.phase = +hp.get('phase');

    root.innerHTML = ''; root.classList.add('knPage');

    /* ---- stats */
    var roadKm = 0, railKm = 0;
    items.forEach(function (it) { if (it.status === 'plan' && it.km) { if (it.kind === 'rail' || it.kind === 'bullet') railKm += it.km; else roadKm += it.km; } });
    var nAir = items.filter(function (i) { return i.kind === 'air'; }).length, nHub = items.filter(function (i) { return i.kind === 'hub'; }).length;
    var langSw = h('div', { class: 'hxSwitch kxLang', role: 'group', 'aria-label': t('lang', L) });
    ['English', 'ସମ୍ବଲପୁରୀ'].forEach(function (lab, i) { langSw.appendChild(h('button', { type: 'button', lang: i ? 'spv' : 'en', 'aria-pressed': String(L === i), onclick: function () { relaunch(i); } }, lab)); });
    root.appendChild(h('div', { class: 'kxTop' }, h('dl', { class: 'kxStats knStats' },
      h('div', null, h('dt', null, t('roadNew', L)), h('dd', null, '≈' + num(roadKm, L))),
      h('div', null, h('dt', null, t('railNew', L)), h('dd', null, '≈' + num(railKm, L))),
      h('div', null, h('dt', null, t('air', L)), h('dd', null, num(nAir, L))),
      h('div', null, h('dt', null, t('hubs', L)), h('dd', null, num(nHub, L)))), langSw));

    /* ---- toolbar */
    var stChips = h('div', { class: 'chips kxChips knStatus', role: 'group', 'aria-label': t('status', L) });
    ['now', 'build', 'plan'].forEach(function (k) {
      var b = h('button', { type: 'button', 'aria-pressed': 'true', onclick: function () { state.status[k] = !state.status[k]; b.setAttribute('aria-pressed', String(state.status[k])); render(); } }, h('i', { class: 'knSw knSw-' + k }), t(k, L));
      stChips.appendChild(b);
    });
    var phSel = h('select', { class: 'kxSelect', 'aria-label': t('phase', L), onchange: function (e) { state.phase = +e.target.value; render(); } });
    phSel.appendChild(h('option', { value: '0' }, t('all', L)));
    NET.phases.forEach(function (p) { phSel.appendChild(h('option', { value: String(p.n) }, t('phase', L) + ' ' + num(p.n, L) + ' · ' + p.years)); });
    phSel.value = String(state.phase);
    var grChips = h('div', { class: 'chips kxChips knGroups', role: 'group', 'aria-label': t('type', L) });
    GROUPS.forEach(function (g) {
      var b = h('button', { type: 'button', 'aria-pressed': 'true', onclick: function () { state.groups[g[0]] = !state.groups[g[0]]; b.setAttribute('aria-pressed', String(state.groups[g[0]])); render(); } }, h('i', { class: 'kxDot', style: 'background:' + g[3] }), g[1][L ? 1 : 0]);
      grChips.appendChild(b);
    });
    root.appendChild(h('div', { class: 'kxBar knBar' }, stChips, h('div', { class: 'kxBarRight' }, phSel, h('a', { class: 'btn kxBtn knBtn3d', href: '#/geomap?layer=plan' }, t('view3d', L)))));
    root.appendChild(h('div', { class: 'knGroupsRow' }, grChips));

    /* ---- map */
    var svg = s('svg', { class: 'knMap', viewBox: '-67 -6 1050 1072', role: 'img', 'aria-label': 'Koshal roads, rail and airports: today and proposed' });
    var defs = s('defs');
    defs.innerHTML = '<filter id="knSh" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.4" flood-color="#000" flood-opacity=".28"/></filter>' +
      '<pattern id="knHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#ffd23a"/><rect width="4" height="8" fill="#2b2b2b"/></pattern>';
    svg.appendChild(defs);
    var relief = s('image', { href: (window.KoshalFiles && window.KoshalFiles['/relief.webp']) || 'assets/img/relief.webp', x: -67, y: -6, width: 1050, height: 1072, preserveAspectRatio: 'none', class: 'knRelief' });
    svg.appendChild(relief);
    var gD = s('g', { class: 'knDistricts' }); D.forEach(function (d) { gD.appendChild(s('path', { d: d.path })); }); svg.appendChild(gD);
    var gR = s('g', { class: 'knRivers' }); RIV.forEach(function (p, i) { gR.appendChild(s('polyline', { points: p, 'stroke-width': i ? 3.2 : 5 })); }); svg.appendChild(gR);
    var gLines = s('g', { class: 'knLines' }), gBridges = s('g', { class: 'knBridges' }), gSyms = s('g', { class: 'knSyms' }), gTowns = s('g', { class: 'knTowns' });
    svg.appendChild(gBridges); svg.appendChild(gLines); svg.appendChild(gSyms); svg.appendChild(gTowns);

    // town labels: district headquarters and the capital
    var HQ = {}; D.forEach(function (d) { if (d.hq) HQ[d.hq] = 1; }); HQ['Hirakhand City'] = 1; HQ.Rourkela = 1;
    Object.keys(HQ).forEach(function (n) {
      var ll = toLL(n); if (!ll) return; var xy = XY(ll), cap = n === 'Hirakhand City';
      var g = s('g', { class: 'knTown' + (cap ? ' knCap' : ''), transform: 'translate(' + xy[0].toFixed(1) + ' ' + xy[1].toFixed(1) + ')' });
      g.appendChild(s('circle', { r: cap ? 7 : 5 }));
      var tx = s('text', { x: 9, y: -8 }); tx.textContent = n; g.appendChild(tx); gTowns.appendChild(g);
    });

    // river crossings of new roads and rail -> bridge marks
    var riv = RIV.map(function (p) { return p.split(' ').map(function (c) { return c.split(',').map(Number); }); });
    function crossings(pts) {
      var out = [], xy = pts.map(XY);
      for (var i = 1; i < xy.length; i++) riv.forEach(function (r) {
        for (var k = 1; k < r.length; k++) { var x = segX(xy[i - 1], xy[i], r[k - 1], r[k]); if (x) out.push([x[0], x[1], Math.atan2(xy[i][1] - xy[i - 1][1], xy[i][0] - xy[i - 1][0])]); }
      });
      return out;
    }
    function segX(a, b, c, d) {
      var r0 = b[0] - a[0], r1 = b[1] - a[1], q0 = d[0] - c[0], q1 = d[1] - c[1], den = r0 * q1 - r1 * q0; if (Math.abs(den) < 1e-9) return null;
      var u = ((c[0] - a[0]) * q1 - (c[1] - a[1]) * q0) / den, v = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
      return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [a[0] + u * r0, a[1] + u * r1] : null;
    }

    // road and rail styles: casing, carriageway and markings, drawn as layered strokes
    function styleOf(it) {
      var k = it.kind, st = it.status;
      if (k === 'nh') return it.lanes >= 4 ? [['#5b4512', 8.5], ['#f7d26a', 6.4], ['#8a6a1d', 0.9]] : [['#6b5418', 6.6], ['#f9dc7c', 4.6]];
      if (k === 'sx') return [['#4b3410', 10], ['#f0a93e', 7.6], ['#fff6df', 1, '6 5']];
      if (st === 'build' && k !== 'rail') return [['#2b2b2b', 9.5], ['url(#knHatch)', 6.5]];
      if (k === 'xway') return [['#fffdf6', 15], ['#6b2f14', 11.5], ['#f6a75a', 8.5], ['#fff8ec', 1.4, '7 6']];
      if (k === 'corr' || k === 'ring') return [['#fffdf6', 12], ['#7a3510', 9], ['#ff9b5c', 6.4], ['#fff8ec', 1.1, '6 6']];
      if (k === 'rural') return [['#fffdf6', 6.8], ['#8b6a43', 4.6], ['#fff1d8', 2.6]];
      if (k === 'bullet') return [['#fffdf6', 12], ['#1c3f9e', 7], ['#ffffff', 3.4, '10 10']];
      if (k === 'rail') {
        if (st === 'now') return it.tracks >= 2 ? [['#fffdf6', 8], ['#2a2a2a', 5.4], ['#fffdf6', 2.6, '9 9']] : [['#fffdf6', 6.4], ['#2a2a2a', 4], ['#fffdf6', 1.8, '8 8']];
        if (st === 'build') return [['#fffdf6', 7.4], ['#6a5a48', 4.8], ['#ffd23a', 2.2, '5 7']];
        return [['#fffdf6', 8.2], ['#2a52c8', 5.4], ['#fffdf6', 2.4, '9 9']];
      }
      return [['#333', 3]];
    }
    var lineEls = {}, symEls = {}, bridgeEls = {};
    var ORDER = { rural: 1, nh: 2, rail: 3, sx: 4, ring: 5, corr: 6, xway: 7, bullet: 8 };
    items.filter(function (it) { return it.pts && it.pts.length > 1; }).sort(function (a, b) { return (ORDER[a.kind] || 0) - (ORDER[b.kind] || 0) + (a.status === 'now' ? -10 : 0) - (b.status === 'now' ? -10 : 0); }).forEach(function (it) {
      var g = s('g', { class: 'knLine knK-' + it.kind + ' knS-' + it.status, tabindex: '0', role: 'button', 'aria-label': it.name, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', fill: 'none', filter: it.kind === 'rural' ? null : 'url(#knSh)' });
      var title = s('title'); title.textContent = it.name; g.appendChild(title);
      var pts = pstr(it.pts);
      g.appendChild(s('polyline', { points: pts, stroke: 'transparent', 'stroke-width': 22, class: 'knHit' }));
      styleOf(it).forEach(function (st) { g.appendChild(s('polyline', { points: pts, stroke: st[0], 'stroke-width': st[1], 'stroke-dasharray': st[2] || null, 'stroke-linecap': st[2] ? 'butt' : 'round' })); });
      g.addEventListener('click', function (e) { e.stopPropagation(); select(it.id); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(it.id); } });
      gLines.appendChild(g); lineEls[it.id] = g;
      if (it.status !== 'now' && it.kind !== 'rural') {
        var bg = s('g'); crossings(it.pts).forEach(function (c) {
          var deg = c[2] * 180 / Math.PI, w = (styleOf(it)[0] || [0, 12])[1] + 5; // bridge: dark parapets either side of the deck, with wing ends
          var b = s('g', { transform: 'translate(' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + ') rotate(' + deg.toFixed(1) + ')', class: 'knBridge' });
          b.appendChild(s('rect', { x: -13, y: -w / 2, width: 26, height: w, rx: 1.5 }));
          b.appendChild(s('path', { d: 'M-17 ' + (-w / 2 - 4) + 'l4 4h26l4-4M-17 ' + (w / 2 + 4) + 'l4-4h26l4 4' }));
          bg.appendChild(b);
        });
        gBridges.appendChild(bg); bridgeEls[it.id] = bg;
      }
    });
    // point symbols
    var SYM = {
      air: function (it) { var r = 8 + (it.size || 1) * 2.5; return '<circle r="' + r + '"/><path transform="scale(' + (r / 11) + ')" d="M0-7.5 1.3-2.5 7 0.6v1.8L1.3 1 1 5.2l2.3 1.6v1.2L0 7.2-3.3 8V6.8L-1 5.2-1.3 1-7 2.4V0.6L-1.3-2.5z"/>'; },
      hub: function () { return '<rect x="-10" y="-10" width="20" height="20" rx="4"/><path d="M-6 3v-5l6-3.5 6 3.5v5zM-3 3v-3h6v3"/>'; },
      heli: function () { return '<circle r="8.5"/><path d="M-3.4-4.4v8.8M3.4-4.4v8.8M-3.4 0h6.8"/>'; }
    };
    items.filter(function (it) { return it.ll; }).forEach(function (it) {
      var xy = XY(it.ll);
      var g = s('g', { class: 'knSym knK-' + it.kind + ' knS-' + it.status, transform: 'translate(' + xy[0].toFixed(1) + ' ' + xy[1].toFixed(1) + ')', tabindex: '0', role: 'button', 'aria-label': it.name });
      g.innerHTML = '<circle r="16" class="knHit"/>' + SYM[it.kind](it);
      var ti = s('title'); ti.textContent = it.name; g.insertBefore(ti, g.firstChild);
      g.addEventListener('click', function (e) { e.stopPropagation(); select(it.id); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(it.id); } });
      gSyms.appendChild(g); symEls[it.id] = g;
    });
    svg.addEventListener('click', function () { select(null); });

    var detail = h('div', { class: 'kxDetail knDetail', hidden: true, 'aria-live': 'polite' });
    var hint = h('p', { class: 'kxMapNote' }, t('tap', L) + ' ' + (L ? 'ନକ୍ସା ପାଖାପାଖି।' : 'Alignments are sketches between towns, not surveyed routes. Lengths are rough.'));
    var mapBox = h('div', { class: 'kxMapBox knMapBox' }, svg, detail, hint);

    /* ---- legend */
    function sw(styles, w) { // legend swatch; the hatch pattern lives in the map's defs
      var v = s('svg', { viewBox: '0 0 56 18', width: w || 56, height: 18, 'aria-hidden': 'true' });
      styles.forEach(function (st) { v.appendChild(s('line', { x1: 4, y1: 9, x2: 52, y2: 9, stroke: st[0], 'stroke-width': Math.min(st[1], 14) * 0.9, 'stroke-dasharray': st[2] || null, 'stroke-linecap': st[2] ? 'butt' : 'round' })); });
      return v;
    }
    function symSw(kind, cls) { var v = s('svg', { viewBox: '-14 -14 28 28', width: 24, height: 24, class: 'knSym knK-' + kind + ' ' + cls, 'aria-hidden': 'true' }); v.innerHTML = SYM[kind]({ size: 1 }); return v; }
    var LEG = [
      [sw(styleOf({ kind: 'xway', status: 'plan' })), ['Proposed six-lane expressway', 'ପ୍ରସ୍ତାବିତ୍ ଛଅ ଲେନ୍']],
      [sw(styleOf({ kind: 'corr', status: 'plan' })), ['Proposed four-lane corridor or ring road', 'ପ୍ରସ୍ତାବିତ୍ ଚାର୍ ଲେନ୍']],
      [sw(styleOf({ kind: 'rural', status: 'plan' })), ['Proposed rural or tourism link', 'ପ୍ରସ୍ତାବିତ୍ ଗାଁ ରାସ୍ତା']],
      [sw(styleOf({ kind: 'corr', status: 'build' })), ['Road being built', 'ତିଆରି ହେଉଥିବା ରାସ୍ତା']],
      [sw(styleOf({ kind: 'sx', status: 'now' })), ['Biju Expressway today (four lanes)', 'ବିଜୁ ଏକ୍ସପ୍ରେସ୍‌ୱେ']],
      [sw(styleOf({ kind: 'nh', status: 'now', lanes: 4 })), ['National highway today', 'ଜାତୀୟ ରାଜପଥ୍']],
      [sw(styleOf({ kind: 'rail', status: 'now', tracks: 2 })), ['Railway today', 'ଆଏଜ୍‌ର୍ ରେଲ୍']],
      [sw(styleOf({ kind: 'rail', status: 'build' })), ['Railway being built', 'ତିଆରି ହେଉଥିବା ରେଲ୍']],
      [sw(styleOf({ kind: 'rail', status: 'plan' })), ['Proposed railway', 'ପ୍ରସ୍ତାବିତ୍ ରେଲ୍']],
      [sw(styleOf({ kind: 'bullet', status: 'plan' })), ['Proposed bullet train', 'ବୁଲେଟ୍ ଟ୍ରେନ୍']],
      [h('span', { class: 'knSymRow' }, symSw('air', 'knS-now'), symSw('air', 'knS-build'), symSw('air', 'knS-plan')), ['Airport: working, announced, proposed', 'ବିମାନବନ୍ଦର୍']],
      [h('span', { class: 'knSymRow' }, symSw('hub', 'knS-plan'), symSw('heli', 'knS-plan')), ['Logistics park, helipad', 'ମାଲ୍ ପାର୍କ, ହେଲିପ୍ୟାଡ୍']],
      [h('span', { class: 'knSymRow' }, (function () { var v = s('svg', { viewBox: '-14 -12 28 24', width: 26, height: 22, 'aria-hidden': 'true' }); v.innerHTML = '<g class="knBridge"><rect x="-10" y="-7" width="20" height="14" rx="1.5"/><path d="M-13 -10l3 3h20l3-3M-13 10l3-3h20l3 3"/></g><line x1="-14" y1="0" x2="14" y2="0" stroke="#ff9b5c" stroke-width="6"/>'; return v; })()), ['New river bridge', 'ନୁଆ ପୋଲ୍']]
    ];
    var legend = h('div', { class: 'knLegend' }, h('h3', null, t('legend', L)), h('ul', null, LEG.map(function (r) { return h('li', null, r[0], h('span', null, r[1][L ? 1 : 0])); })));
    root.appendChild(h('div', { class: 'kxLayout knLayout' }, mapBox, h('div', { class: 'kxSide knSide' }, legend)));

    /* ---- gaps */
    root.appendChild(h('div', { class: 'sectionHead knHead' }, h('div', null, h('div', { class: 'label' }, L ? 'ଆଏଜ୍‌ର୍ ଜାଲ୍' : 'Today’s network'), h('h2', null, t('gaps', L)))));
    root.appendChild(h('p', { class: 'knLead' }, 'Koshal today has seven national highways, the four-lane Biju Expressway from Rourkela to Nuapada and beyond, about 1,150 km of railway, and three working airfields at Jharsuguda, Rourkela and Utkela. These are the gaps that shaped the plan.'));
    root.appendChild(h('ol', { class: 'knGaps' }, GAPS.map(function (g) {
      return h('li', null, h('button', { type: 'button', onclick: function () { select(g[2]); mapBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, h('strong', null, g[0]), h('span', null, g[1]), h('em', null, (byId[g[2]] || {}).name ? (L ? 'ସମାଧାନ୍: ' : 'Answer: ') + byId[g[2]].name + ' →' : '')));
    })));

    /* ---- phases */
    root.appendChild(h('div', { class: 'sectionHead knHead' }, h('div', null, h('div', { class: 'label' }, L ? 'ସମିଆ' : 'Timeline'), h('h2', null, t('timeline', L)))));
    var phaseBox = h('div', { class: 'knPhases' });
    NET.phases.forEach(function (p) {
      var its = items.filter(function (i) { return i.status === 'plan' && i.phase === p.n; });
      var rk = 0, lk = 0; its.forEach(function (i) { if (!i.km) return; if (i.kind === 'rail' || i.kind === 'bullet') lk += i.km; else rk += i.km; });
      phaseBox.appendChild(h('article', { class: 'knPhase knPh' + p.n },
        h('header', null, h('span', { class: 'knPhN' }, num(p.n, L)), h('div', null, h('small', null, p.years), h('h3', null, p.title))),
        h('p', null, p.text),
        h('dl', null, h('div', null, h('dt', null, L ? 'ରାସ୍ତା' : 'Road'), h('dd', null, '≈' + num(rk, L) + ' ' + t('km', L))), h('div', null, h('dt', null, L ? 'ରେଲ୍' : 'Rail'), h('dd', null, '≈' + num(lk, L) + ' ' + t('km', L))), h('div', null, h('dt', null, L ? 'ପ୍ରକଳ୍ପ' : 'Projects'), h('dd', null, num(its.length, L)))),
        h('button', { type: 'button', class: 'knPhBtn', onclick: function () { state.phase = p.n; phSel.value = String(p.n); render(); mapBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, (L ? 'ନକ୍ସାନେ ଦେଖୁନ୍' : 'Show on the map') + ' →')));
    });
    root.appendChild(phaseBox);

    /* ---- project list */
    root.appendChild(h('div', { class: 'sectionHead knHead' }, h('div', null, h('div', { class: 'label' }, L ? 'ପ୍ରସ୍ତାବ୍' : 'The plan'), h('h2', null, t('list', L)))));
    var table = h('div', { class: 'knTableWrap' });
    root.appendChild(table);
    function drawTable() {
      table.innerHTML = '';
      var rows = items.filter(visible).filter(function (i) { return i.status !== 'now'; }).sort(function (a, b) { return (a.status === 'build' ? 0 : a.phase || 9) - (b.status === 'build' ? 0 : b.phase || 9) || (b.km || 0) - (a.km || 0); });
      var tb = h('tbody');
      rows.forEach(function (i) {
        tb.appendChild(h('tr', { class: state.sel === i.id ? 'on' : null, onclick: function () { select(i.id); mapBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
          h('td', null, h('strong', null, i.name), h('small', null, KIND[i.kind][L ? 1 : 0])),
          h('td', null, h('span', { class: 'knBadge knS-' + i.status }, i.status === 'build' ? t('build', L) : t('phase', L) + ' ' + num(i.phase, L))),
          h('td', { class: 'knNum' }, i.km ? '≈' + num(i.km, L) : '—')));
      });
      table.appendChild(h('table', { class: 'knTable' }, h('thead', null, h('tr', null, h('th', null, t('project', L)), h('th', null, t('status', L)), h('th', { class: 'knNum' }, t('len', L) + ', ' + t('km', L)))), tb));
    }

    /* ---- sources */
    root.appendChild(h('details', { class: 'knSources' }, h('summary', null, t('sources', L)),
      h('ul', null, NET.sources.map(function (sr) { return h('li', null, h('a', { href: sr[1], target: '_blank', rel: 'noopener noreferrer' }, sr[0])); })),
      h('p', null, 'Positions of today’s roads and lines are drawn between the towns they pass, so they are approximate. Everything marked proposed is this portal’s idea for discussion, not a government plan.')));

    /* ---- behaviour */
    function groupOf(it) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][2].indexOf(it.kind) > -1) return GROUPS[i][0]; return null; }
    function visible(it) {
      if (!state.status[it.status]) return false;
      if (!state.groups[groupOf(it)]) return false;
      if (state.phase && it.status === 'plan' && it.phase !== state.phase) return false;
      return true;
    }
    function render() {
      items.forEach(function (it) {
        var v = visible(it), on = state.sel === it.id;
        [lineEls[it.id], symEls[it.id], bridgeEls[it.id]].forEach(function (el) { if (!el) return; el.style.display = v ? '' : 'none'; el.classList.toggle('on', on); el.classList.toggle('dim', !!state.sel && !on); });
      });
      if (state.sel && lineEls[state.sel]) lineEls[state.sel].parentNode.appendChild(lineEls[state.sel]);
      drawTable();
    }
    function select(id) {
      state.sel = id; var it = byId[id];
      try { var p = new URLSearchParams(location.hash.split('?')[1] || ''); if (id) p.set('item', id); else p.delete('item'); history.replaceState(null, '', '#/connect' + (p.toString() ? '?' + p : '')); } catch (e) {}
      if (!it) { detail.hidden = true; render(); return; }
      if (!visible(it)) { state.status[it.status] = true; state.groups[groupOf(it)] = true; if (state.phase && it.phase !== state.phase) { state.phase = 0; phSel.value = '0'; } syncChips(); }
      var mid = it.ll || it.pts[Math.floor(it.pts.length / 2)];
      var dist3d = it.ll ? 60 : Math.max(90, Math.min(330, (it.km || 60) * 0.9));
      detail.hidden = false; detail.innerHTML = '';
      add(detail, [
        h('button', { type: 'button', class: 'kxClose', 'aria-label': 'Close', onclick: function () { select(null); } }, '×'),
        h('small', { class: 'knKind' }, KIND[it.kind][L ? 1 : 0]),
        h('h3', null, it.name),
        h('div', { class: 'knMeta' }, h('span', { class: 'knBadge knS-' + it.status }, it.status === 'plan' ? t('plan', L) + ' · ' + t('phase', L) + ' ' + num(it.phase, L) : t(it.status, L)),
          it.km ? h('span', null, '≈' + num(it.km, L) + ' ' + t('km', L)) : null,
          it.lanes ? h('span', null, it.lanes + (L ? ' ଲେନ୍' : ' lanes')) : null,
          it.tracks ? h('span', null, it.tracks === 1 ? (L ? 'ଗୁଟେ ଲାଇନ୍' : 'single line') : it.tracks + (L ? ' ଲାଇନ୍' : ' tracks')) : null),
        it.note ? h('p', null, it.note) : null,
        h('a', { class: 'kxLink', href: '#/geomap?layer=' + (it.status === 'now' ? 'all' : 'plan') + '&at=' + mid[0].toFixed(3) + ',' + mid[1].toFixed(3) + ',' + Math.round(dist3d) }, t('see3d', L) + ' →')
      ]);
      render();
    }
    function syncChips() {
      stChips.querySelectorAll('button').forEach(function (b, i) { b.setAttribute('aria-pressed', String(state.status[['now', 'build', 'plan'][i]])); });
      grChips.querySelectorAll('button').forEach(function (b, i) { b.setAttribute('aria-pressed', String(state.groups[GROUPS[i][0]])); });
    }
    if (state.sel) select(state.sel); else render();
    return function () { root.innerHTML = ''; };
  }

  window.KoshalNetworkPage = { mount: mount };
})();
