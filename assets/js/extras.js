/* Koshal extras: Tourist places atlas, 3D landmarks and the home "Visit Koshal" band.
 * Plain JavaScript, no build step. The React portal calls KoshalExtras.mount(kind, el, ctx)
 * from inside its router, passing the district shapes and river lines it already holds.
 */
(function () {
  'use strict';
  var BASE = new URL('.', (document.currentScript && document.currentScript.src) || location.href).href; // .../assets/js/

  /* ---------------------------------------------------------------- language */
  var LANG_KEY = 'koshal-copy.historyLanguage';
  function getLang() {
    var q = new URLSearchParams((location.hash.split('?')[1] || '')).get('lang');
    if (q === 'spv' || q === 'en') return q === 'spv' ? 1 : 0;
    try { return localStorage.getItem(LANG_KEY) === 'spv' ? 1 : 0; } catch (e) { return 0; }
  }
  function setLang(l) { try { localStorage.setItem(LANG_KEY, l ? 'spv' : 'en'); } catch (e) {} }
  var T = {
    placesTitle: ['Places to visit', 'ଦେଖିବାର୍ ଜାଗା'],
    placesDesc: ['Temples, waterfalls, forests and riverside towns across the eleven districts of Koshal, on one map. Pick a theme, follow a suggested trail or tap any pin.',
      'କୋଶଲର୍ ଏଗାର୍ ଜିଲ୍ଲାର୍ ମନ୍ଦିର୍, ଝରନ୍, ବନ୍ ଆର୍ ନଏଦ୍ କୂଲର୍ ସହର୍, ଗୁଟେ ନକ୍ସାନେ।'],
    landTitle: ['Koshal in 3D', 'ତିନ୍ ଦିଗର୍ କୋଶଲ'],
    landDesc: ['Turn, zoom and light six landmarks of western Odisha, from the leaning temple at Huma to the long wall of Hirakud.',
      'ହୁମାର୍ ବକ୍ର ଦେଉଲ୍‌ନୁ ହୀରାକୁଦ ବନ୍ଧ୍ ତକ୍, ଛଅଟା କୀର୍ତ୍ତି ଘୁରାଇ ଦେଖୁନ୍।'],
    all: ['All', 'ସବୁ'], search: ['Search places', 'ଜାଗା ଖୋଜୁନ୍'], district: ['All districts', 'ସବୁ ଜିଲ୍ଲା'],
    places: ['places', 'ଜାଗା'], districts: ['districts', 'ଜିଲ୍ଲା'], trails: ['Suggested trails', 'ବୁଲିବାର୍ ବାଟ୍'],
    best: ['Best time', 'ଭଲ୍ ସମିଆ'], tip: ['Tip', 'ଜାନିରଖୁନ୍'], openMap: ['Open in OpenStreetMap', 'ନକ୍ସାନେ ଖୁଲୁନ୍'],
    view3d: ['View in 3D', '3D ନେ ଦେଖୁନ୍'], districtPage: ['District page', 'ଜିଲ୍ଲାର୍ ପେଜ୍'], source: ['Official page', 'ସରକାରୀ ପେଜ୍'],
    approx: ['Location approximate', 'ଜାଗା ପାଖାପାଖି'], clear: ['Clear trail', 'ବାଟ୍ ହଟାଉନ୍'], km: ['km in a straight line', 'କିମି ସିଧା ଧାଡ଼ିନେ'],
    none: ['No places match. Try another theme or district.', 'କାଁଇ ମିଲ୍ଲା ନାଇଁ।'],
    stops: ['stops', 'ଜାଗା'], drag: ['Drag to turn · pinch or scroll to zoom', 'ଘୁରାଉନ୍ · ବଡ଼ କରୁନ୍'],
    day: ['Day', 'ଦିନ୍'], dusk: ['Dusk', 'ସଞ୍ଜ୍'], night: ['Night', 'ରାତି'], spin: ['Auto-rotate', 'ନିଜେ ଘୁରୁ'],
    reset: ['Reset view', 'ପହେଲା ଭଳି'], full: ['Full screen', 'ପୂରା ପରଦା'], save: ['Save image', 'ଫଟୁ ରଖୁନ୍'],
    onMap: ['See on the tourist map', 'ନକ୍ସାନେ ଦେଖୁନ୍'], gfx: ['Graphics', 'ଗ୍ରାଫିକ୍ସ'], qlow: ['Low', 'କମ୍'], qmedium: ['Medium', 'ମଝି'], qhigh: ['High', 'ଭଲ୍'], qultra: ['Ultra', 'ସବୁଠୁ ଭଲ୍'],
    model: ['Interpretive model matched by eye to public photos and maps, not a survey.', 'ଛାପା ବିବରଣୀନୁ ଗଢ଼ା ମଡେଲ୍।'],
    visitLabel: ['Visit Koshal', 'କୋଶଲ ବୁଲୁନ୍'], visitTitle: ['Plan a trip, then step inside the monuments', 'ବାଟ୍ ବାଛୁନ୍, ମନ୍ଦିର୍ ଭିତରେ ପଶୁନ୍'],
    atlasCard: ['Tourist places atlas', 'ଦେଖିବାର୍ ଜାଗାର୍ ନକ୍ସା'], atlasText: ['38 places on the district map, with themes, seasons and four suggested trails.', '୩୮ ଜାଗା, ଚାରଟା ବୁଲିବାର୍ ବାଟ୍।'],
    landCard: ['3D landmarks', '3D କୀର୍ତ୍ତି'], landText: ['Six monuments you can turn and light, from Huma to Hirakud.', 'ଛଅଟା କୀର୍ତ୍ତି ଘୁରାଇ ଦେଖୁନ୍।'],
    loading: ['Loading 3D models…', 'ଲୋଡ୍ ହେଉଛେ…'], noGL: ['Your browser could not start 3D graphics. The descriptions below still work.', '3D ଚାଲୁ ହେଲା ନାଇଁ।'],
    lang: ['Language', 'ଭାଷା'],
    netTitle: ['Roads and rail plan', 'ରାସ୍ତା ଆର୍ ରେଲ୍ ଯୋଜନା'],
    netDesc: ['How Koshal connects today, the gaps between towns, mines, farms and tourist places, and a phased plan of expressways, ring roads, rural links, new rail lines, airports and logistics parks.',
      'ଆଏଜ୍ କୋଶଲ କେନ୍ତା ଯୋଡ଼ା ଅଛେ, କାଣା କମ୍ ଅଛେ, ଆର୍ ତିନ୍ ପର୍ଯ୍ୟାୟର୍ ନୁଆ ରାସ୍ତା, ରେଲ୍ ଆର୍ ବିମାନବନ୍ଦର୍ ଯୋଜନା।'],
    geoTitle: ['Koshal in relief', 'ଉଚା-ନିଚା କୋଶଲ'],
    geoDesc: ['A 3D terrain map of the eleven districts, from the Ib valley to the Eastern Ghats, with the rivers, towns and the proposed expressways and bullet train laid over the land.',
      'ଏଗାର୍ ଜିଲ୍ଲାର୍ 3D ନକ୍ସା: ଡଙ୍ଗର୍, ନଏଦ୍, ସହର୍ ଆର୍ ପ୍ରସ୍ତାବିତ ରାସ୍ତା।'],
    cityTitle: ['Hirakhand City in 3D', '3D ନେ ହୀରାଖଣ୍ଡ ସହର୍'],
    cityDesc: ['Tour the proposed capital in 3D. Explore the airport, motor racing circuit, university, sports complex, research centre, garden and zoo, and twin malls.',
      'ପ୍ରସ୍ତାବିତ ରାଜଧାନୀର୍ ଚଲନ୍ତି 3D ଛବି: ବିଧାନସଭା, ରିଙ୍ଗ୍ ରୋଡ୍, ଷ୍ଟେସନ୍, ନଏଦ୍ କୂଲ୍ ଆର୍ ବିମାନବନ୍ଦର୍, ଦିନ୍‌ନୁ ରାତି ତକ୍।'],
    raceTitle: ['Hira Rush', 'ହୀରା ରଶ୍'],
    raceDesc: ['An arcade street race through Hirakhand City. Pick a circuit and a car, drift through the corners to fill your boost and beat five rivals to the line.',
      'ହୀରାଖଣ୍ଡ ସହରର୍ ରାସ୍ତାନେ ଦଉଡ଼ ଖେଲ୍। ଗାଡ଼ି ବାଛୁନ୍, ବାଁକ୍‌ନେ ଡ୍ରିଫ୍ଟ କରୁନ୍, ପାଁଚ୍‌ଜନ୍‌କେ ହରାଉନ୍।'],
    geoCard: ['3D terrain map', '3D ନକ୍ସା'], geoText: ['Fly over the hills and valleys of all eleven districts, with the proposed routes.', 'ଡଙ୍ଗର୍ ଆର୍ ଉପତ୍ୟକା ଉପରେ ଉଡ଼ୁନ୍।']
  };
  function t(k, l) { return (T[k] || [k, k])[l] || T[k][0]; }

  /* -------------------------------------------------------------- helpers */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null) el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); }); }
    return el;
  }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs) { var el = document.createElementNS(SVGNS, tag); for (var k in attrs || {}) el.setAttribute(k, attrs[k]); for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i]); return el; }
  function icon(name) {
    var P = {
      pin: '<path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
      arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>', ext: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
      cube: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
      route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
      rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
      camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
      home: '<path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>', clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
      info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'
    };
    var sp = document.createElement('span'); sp.className = 'kxIcon';
    sp.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || '') + '</svg>';
    return sp;
  }
  function asset(name) { return (window.KoshalFiles && window.KoshalFiles['/' + name]) || BASE + '../img/' + name; }
  function hashParams() { return new URLSearchParams(location.hash.split('?')[1] || ''); }
  function setHashParam(path, key, val) {
    var p = hashParams(); if (val == null) p.delete(key); else p.set(key, val);
    var q = p.toString(); try { history.replaceState(null, '', '#' + path + (q ? '?' + q : '')); } catch (e) {}
  }
  // lat/lon -> portal map coordinates (least-squares fit to 27 town positions, error about 2 units)
  function project(lat, lon) { return [280.4232 * lon - 0.83857 * lat - 23047.394, -0.041005 * lon - 299.6341 * lat + 6776.358]; }
  function haversine(a, b) {
    var R = 6371, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r;
    var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  var ODIA_DIGITS = '୦୧୨୩୪୫୬୭୮୯';
  function num(n, l) { return l ? String(n).replace(/\d/g, function (d) { return ODIA_DIGITS[d]; }) : String(n); }

  var DISTRICT_OR = { sundargarh: 'ସୁନ୍ଦରଗଡ଼', jharsuguda: 'ଝାରସୁଗୁଡ଼ା', sambalpur: 'ସମ୍ବଲପୁର', deogarh: 'ଦେବଗଡ଼', bargarh: 'ବରଗଡ଼', subarnapur: 'ସୁବର୍ଣ୍ଣପୁର', boudh: 'ବଉଦ', balangir: 'ବଲାଙ୍ଗିର', nuapada: 'ନୂଆପଡ଼ା', kalahandi: 'କଳାହାଣ୍ଡି', athmallik: 'ଆଠମଲ୍ଲିକ' };

  window.KoshalDistrictOr = DISTRICT_OR;

  var TRAILS = [
    { id: 'mahanadi', en: 'The Mahanadi temple trail', or: 'ମହାନଦୀ କୂଲର୍ ମନ୍ଦିର୍ ବାଟ୍', days: 3,
      text: 'Follow the river from the dam to the star-plan temples of Boudh.', stops: ['hirakud', 'samaleswari', 'huma', 'lankeswari', 'sonepur-temples', 'rameswara-boudh', 'deulajhari'] },
    { id: 'falls', en: 'Waterfalls of the north', or: 'ଉତର୍ ଦିଗର୍ ଝରନ୍', days: 3,
      text: 'Monsoon and early winter, when the falls run full.', stops: ['koilighugar', 'vikramkhol', 'pradhanpat', 'vedvyas', 'khandadhar'] },
    { id: 'gandhamardan', en: 'Gandhamardan and the western plains', or: 'ଗନ୍ଧମାର୍ଦ୍ଦନ ଆର୍ ପଶ୍ଚିମ୍', days: 3,
      text: 'Hill shrines, an old royal town and the 64 yoginis.', stops: ['nrusinghanath', 'harishankar', 'patnagarh', 'ranipur-jharial'] },
    { id: 'kalahandi', en: 'Kalahandi and the Tel valley', or: 'କଳାହାଣ୍ଡି ଆର୍ ତେଲ୍ ଉପତ୍ୟକା', days: 2,
      text: 'Forts, a river confluence and the rainbow falls.', stops: ['belkhandi', 'manikeswari', 'rabandhara', 'phurlijharan', 'junagarh'] }
  ];

  /* ============================================================ PLACES PAGE */
  function mountPlaces(root, ctx) {
    var P = window.KoshalPlaces || [], C = window.KoshalPlaceCats || {}, D = (ctx && ctx.districts) || [], RIV = (ctx && ctx.rivers) || [];
    var byId = {}; P.forEach(function (p, i) { p.n = i + 1; byId[p.id] = p; var xy = project(p.lat, p.lon); p.x = xy[0]; p.y = xy[1]; });
    var dName = {}; D.forEach(function (d) { dName[d.slug] = d.name; });
    var L = getLang(), state = { cat: 'all', dist: 'all', q: '', sel: null, trail: null };
    var hp = hashParams(); if (hp.get('place') && byId[hp.get('place')]) state.sel = hp.get('place'); if (hp.get('trail')) state.trail = hp.get('trail');
    if (hp.get('theme') && C[hp.get('theme')]) state.cat = hp.get('theme');

    root.innerHTML = '';
    root.classList.add('kxPlaces');

    // --- toolbar
    var langSw = h('div', { class: 'hxSwitch kxLang', role: 'group', 'aria-label': t('lang', L) });
    ['English', 'ସମ୍ବଲପୁରୀ'].forEach(function (lab, i) {
      langSw.appendChild(h('button', { type: 'button', lang: i ? 'spv' : 'en', 'aria-pressed': String(L === i), onclick: function () { setLang(i); mountPlaces(root, ctx); } }, lab));
    });
    var chips = h('div', { class: 'chips kxChips', role: 'group', 'aria-label': 'Themes' });
    function addChip(key, label, color) {
      var b = h('button', { type: 'button', 'aria-pressed': String(state.cat === key), onclick: function () { state.cat = key; setHashParam('/places', 'theme', key === 'all' ? null : key); render(); } },
        color ? h('i', { class: 'kxDot', style: 'background:' + color }) : null, label);
      chips.appendChild(b);
    }
    addChip('all', t('all', L));
    Object.keys(C).forEach(function (k) { addChip(k, L ? C[k].or : C[k].en, C[k].color); });
    var sel = h('select', { class: 'kxSelect', 'aria-label': t('district', L), onchange: function (e) { state.dist = e.target.value; render(); } });
    sel.appendChild(h('option', { value: 'all' }, t('district', L)));
    D.forEach(function (d) { sel.appendChild(h('option', { value: d.slug }, L ? (DISTRICT_OR[d.slug] || d.name) : d.name)); });
    var search = h('label', { class: 'filter kxSearch' }, icon('pin'), h('input', { type: 'search', placeholder: t('search', L), 'aria-label': t('search', L), oninput: function (e) { state.q = e.target.value.trim().toLowerCase(); render(); } }));
    var stats = h('dl', { class: 'kxStats' },
      h('div', null, h('dt', null, t('places', L)), h('dd', null, num(P.length, L))),
      h('div', null, h('dt', null, t('districts', L)), h('dd', null, num(11, L))),
      h('div', null, h('dt', null, t('trails', L)), h('dd', null, num(TRAILS.length, L))));
    root.appendChild(h('div', { class: 'kxTop' }, stats, langSw));
    root.appendChild(h('div', { class: 'kxBar' }, chips, h('div', { class: 'kxBarRight' }, sel, search)));

    // --- map
    var svg = s('svg', { class: 'kxMap', viewBox: '-32 -12 954 1062', role: 'img', 'aria-label': 'Map of Koshal with places to visit' });
    var gD = s('g', { class: 'kxDistricts' });
    D.forEach(function (d) {
      var path = s('path', { d: d.path, 'data-slug': d.slug }); gD.appendChild(path);
    });
    svg.appendChild(gD);
    var gR = s('g', { class: 'kxRivers' });
    RIV.forEach(function (pts, i) { gR.appendChild(s('polyline', { points: pts, 'stroke-width': i ? 3 : 5 })); });
    svg.appendChild(gR);
    var gL = s('g', { class: 'kxDLabels' });
    D.forEach(function (d) { if (!d.mid) return; var tx = s('text', { x: d.mid[0], y: d.mid[1] + 34 }); tx.textContent = (L ? DISTRICT_OR[d.slug] : d.name) || d.name; gL.appendChild(tx); });
    svg.appendChild(gL);
    var gT = s('g', { class: 'kxTrailLine' }); svg.appendChild(gT);
    var gP = s('g', { class: 'kxPins' }); svg.appendChild(gP);
    var pinEls = {};
    P.forEach(function (p) {
      var g = s('g', { class: 'kxPin', tabindex: '0', role: 'button', 'aria-label': p.name, transform: 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ')' });
      var title = s('title'); title.textContent = p.name; g.appendChild(title);
      g.appendChild(s('circle', { r: 22, class: 'kxHit' }));
      g.appendChild(s('circle', { r: 13, fill: (C[p.cat] || {}).color || '#07594e' }));
      var tx = s('text', { y: 4.6 }); tx.textContent = p.n; g.appendChild(tx);
      g.addEventListener('click', function () { select(p.id, true); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(p.id, true); } });
      gP.appendChild(g); pinEls[p.id] = g; g._label = tx;
    });
    var detail = h('div', { class: 'kxDetail', hidden: true, 'aria-live': 'polite' });
    var mapBox = h('div', { class: 'kxMapBox' }, svg, detail, h('p', { class: 'kxMapNote' }, L ? 'ନକ୍ସା ପାଖାପାଖି।' : 'Map positions are approximate. Distances are straight-line.'));

    // --- list and trails
    var list = h('ol', { class: 'kxList' });
    var trailBox = h('div', { class: 'kxTrails' });
    var layout = h('div', { class: 'kxLayout' }, mapBox, h('div', { class: 'kxSide' }, list));
    root.appendChild(layout);
    root.appendChild(h('div', { class: 'sectionHead between kxTrailHead' }, h('div', null, h('div', { class: 'label' }, t('trails', L)), h('h2', null, L ? 'ଗୁଟେ ବାଟ୍ ବାଛୁନ୍' : 'Follow a trail'))));
    root.appendChild(trailBox);

    TRAILS.forEach(function (tr) {
      var dist = 0; for (var i = 1; i < tr.stops.length; i++) dist += haversine(byId[tr.stops[i - 1]], byId[tr.stops[i]]);
      var card = h('button', { type: 'button', class: 'kxTrail', 'data-id': tr.id, onclick: function () { state.trail = state.trail === tr.id ? null : tr.id; setHashParam('/places', 'trail', state.trail); render(); layout.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
        h('span', { class: 'kxTrailIcon' }, icon('route')),
        h('strong', null, L ? tr.or : tr.en),
        h('small', null, num(tr.stops.length, L) + ' ' + t('stops', L) + ' · ~' + num(Math.round(dist), L) + ' ' + t('km', L)),
        h('span', { class: 'kxTrailText' }, tr.text),
        h('ol', null, tr.stops.map(function (id) { return h('li', null, byId[id].name); })));
      trailBox.appendChild(card);
    });

    function matches(p) {
      if (state.trail) { var tr = TRAILS.filter(function (x) { return x.id === state.trail; })[0]; return tr && tr.stops.indexOf(p.id) > -1; }
      if (state.cat !== 'all' && p.cat !== state.cat) return false;
      if (state.dist !== 'all' && p.d !== state.dist) return false;
      if (state.q && (p.name + ' ' + p.or + ' ' + p.blurb + ' ' + (dName[p.d] || '')).toLowerCase().indexOf(state.q) < 0) return false;
      return true;
    }
    function render() {
      chips.querySelectorAll('button').forEach(function (b, i) { var key = i === 0 ? 'all' : Object.keys(C)[i - 1]; b.setAttribute('aria-pressed', String(state.cat === key && !state.trail)); });
      trailBox.querySelectorAll('.kxTrail').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.id === state.trail)); });
      var shown = P.filter(matches);
      if (state.trail) { var tr = TRAILS.filter(function (x) { return x.id === state.trail; })[0]; shown.sort(function (a, b) { return tr.stops.indexOf(a.id) - tr.stops.indexOf(b.id); }); }
      var trStops = state.trail ? TRAILS.filter(function (x) { return x.id === state.trail; })[0].stops : null;
      P.forEach(function (p) {
        var el = pinEls[p.id]; el.classList.toggle('kxDim', shown.indexOf(p) < 0); el.classList.toggle('kxOn', state.sel === p.id);
        el._label.textContent = trStops && trStops.indexOf(p.id) > -1 ? trStops.indexOf(p.id) + 1 : p.n;
        if (trStops && trStops.indexOf(p.id) > -1) gP.appendChild(el); // draw trail stops on top
      });
      gD.querySelectorAll('path').forEach(function (pa) { pa.classList.toggle('kxDistOn', state.dist === pa.getAttribute('data-slug')); });
      // trail line
      gT.innerHTML = '';
      if (state.trail) {
        var trl = TRAILS.filter(function (x) { return x.id === state.trail; })[0];
        gT.appendChild(s('polyline', { points: trl.stops.map(function (id) { return byId[id].x.toFixed(1) + ',' + byId[id].y.toFixed(1); }).join(' ') }));
      }
      list.innerHTML = '';
      if (state.trail) {
        list.appendChild(h('li', { class: 'kxTrailNote' }, h('span', null, icon('route'), L ? tr.or : tr.en), h('button', { type: 'button', class: 'kxLink', onclick: function () { state.trail = null; setHashParam('/places', 'trail', null); render(); } }, icon('x'), t('clear', L))));
      }
      if (!shown.length) list.appendChild(h('li', { class: 'nothing' }, h('p', null, t('none', L))));
      shown.forEach(function (p, i) {
        var c = C[p.cat] || {};
        var li = h('li', { class: 'kxItem' + (state.sel === p.id ? ' kxSel' : '') },
          h('button', { type: 'button', onclick: function () { select(p.id, false); } },
            h('span', { class: 'kxNum', style: 'background:' + c.color }, state.trail ? String(i + 1) : String(p.n)),
            h('span', { class: 'kxItemText' },
              h('small', null, (L ? (c.or || '') : (c.en || '')) + ' · ' + (L ? DISTRICT_OR[p.d] : dName[p.d] || p.d)),
              h('strong', null, L ? p.or : p.name),
              h('span', { class: 'kxOr', lang: L ? 'en' : 'spv' }, L ? p.name : p.or)),
            p.model ? h('span', { class: 'kx3dTag', title: t('view3d', L) }, '3D') : null));
        list.appendChild(li);
      });
      renderDetail();
      var selEl = list.querySelector('.kxSel');
      if (selEl && getComputedStyle(list).overflowY === 'auto') {
        var lr = list.getBoundingClientRect(), er = selEl.getBoundingClientRect();
        if (er.top < lr.top || er.bottom > lr.bottom) list.scrollTop += er.top - lr.top - 12;
      }
    }
    function select(id, fromMap) {
      state.sel = state.sel === id && fromMap ? null : id;
      setHashParam('/places', 'place', state.sel);
      render();
      if (state.sel && !fromMap) { var r = mapBox.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.6) mapBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (state.sel && fromMap && innerWidth < 900) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    function renderDetail() {
      var p = byId[state.sel];
      if (!p) { detail.hidden = true; return; }
      var c = C[p.cat] || {};
      detail.hidden = false; detail.innerHTML = '';
      var osm = 'https://www.openstreetmap.org/?mlat=' + p.lat + '&mlon=' + p.lon + '#map=' + (p.approx ? 11 : 14) + '/' + p.lat + '/' + p.lon;
      detail.appendChild(h('button', { type: 'button', class: 'kxClose', 'aria-label': 'Close', onclick: function () { state.sel = null; setHashParam('/places', 'place', null); render(); } }, icon('x')));
      detail.appendChild(h('small', { class: 'kxCat', style: 'color:' + c.color }, (L ? c.or : c.en) + ' · ' + (L ? DISTRICT_OR[p.d] : dName[p.d])));
      detail.appendChild(h('h3', null, p.name));
      detail.appendChild(h('p', { class: 'kxOrName', lang: 'spv' }, p.or));
      detail.appendChild(h('p', null, p.blurb));
      detail.appendChild(h('dl', { class: 'kxFacts' },
        h('div', null, h('dt', null, icon('clock'), t('best', L)), h('dd', null, p.best || '—')),
        p.tip ? h('div', null, h('dt', null, icon('info'), t('tip', L)), h('dd', null, p.tip)) : null));
      if (p.approx) detail.appendChild(h('p', { class: 'kxApprox' }, t('approx', L)));
      detail.appendChild(h('div', { class: 'kxActions' },
        p.model ? h('a', { class: 'btn kxBtn', href: '#/landmarks?model=' + p.model }, icon('cube'), t('view3d', L)) : null,
        h('a', { class: 'more', href: '#/districts/' + p.d }, t('districtPage', L), icon('arrow')),
        h('a', { class: 'more', href: osm, target: '_blank', rel: 'noopener noreferrer' }, t('openMap', L), icon('ext')),
        p.src ? h('a', { class: 'more', href: p.src, target: '_blank', rel: 'noopener noreferrer' }, t('source', L), icon('ext')) : null));
    }
    if (state.sel) { var p0 = byId[state.sel]; state.dist = 'all'; }
    render();
    return function () { root.innerHTML = ''; };
  }

  /* ========================================================= LANDMARKS PAGE */
  var LANDMARKS = [
    { id: 'huma', place: 'huma', name: 'Huma Leaning Temple', or: 'ହୁମାର୍ ବକ୍ର ଦେଉଲ୍', d: 'sambalpur',
      text: 'A Shiva temple on the bank of the Mahanadi whose main shrine leans visibly to one side, while the smaller shrines around it lean in other directions. Nobody has settled why: floods shifting the rocky bed and earth movement are the usual explanations.',
      facts: [['Rebuilt', '17th century, under Baliar Singh'], ['Lean', 'about 13.8°'], ['Deity', 'Shiva as Bimaleswar'], ['Where', '23 km south of Sambalpur']] },
    { id: 'samaleswari', place: 'samaleswari', name: 'Samaleswari Temple', or: 'ସମଲେଇ ମନ୍ଦିର୍', d: 'sambalpur',
      text: 'The temple of Maa Samalei, the goddess of Sambalpur, beside the Mahanadi. Devotees walk a covered passage carried on twelve stone pillars around the square sanctum, where eleven side goddesses are set into the outer wall.',
      facts: [['Built', '16th century, under Balaram Dev'], ['Walkway', '12 stone pillars'], ['Festivals', 'Nuakhai, Navaratri'], ['Where', 'Sambalpur, on the Mahanadi']] },
    { id: 'yogini', place: 'ranipur-jharial', name: 'Chausathi Yogini, Ranipur-Jharial', or: 'ରାଣୀପୁର ଝରିଆଲର୍ ଗୋଲ୍ ଦେଉଲ୍', d: 'balangir',
      text: 'A circular temple open to the sky. Sixty-four niches face inwards, one for each yogini, and 62 of the sandstone figures survive. A small four-pillared shrine in the middle holds a dancing Shiva.',
      facts: [['Date', '9th–10th century'], ['Plan', 'circle, about 15 m across'], ['Figures', '64 yoginis, 62 survive'], ['Material', 'sandstone']] },
    { id: 'indralath', place: 'ranipur-jharial', name: 'Indralath brick temple', or: 'ଇନ୍ଦ୍ରଲାଥ', d: 'balangir',
      text: 'Near the yogini circle at Ranipur-Jharial stands a tall temple built entirely of brick. It is described as the tallest brick temple in Odisha, among some fifty temples at the site.',
      facts: [['Material', 'fired brick'], ['Form', 'curving rekha tower'], ['Site', 'about 50 temples'], ['Where', '104 km south-west of Balangir']] },
    { id: 'boudh', place: 'rameswara-boudh', name: 'Star-plan temples, Boudh', or: 'ବଉଦର୍ ତରା ଆକାର୍ ମନ୍ଦିର୍', d: 'boudh',
      text: 'Inside the Rameswara compound in Boudh, three shrines (Paschima Somanatha, Bhubaneswar and Dhabaleswara) are built on a star-shaped plan: one square turned 45° over another. The form is rare in Odisha.',
      facts: [['Date', 'about 9th–10th century'], ['Plan', 'stellate, 8 points'], ['Material', 'red sandstone'], ['Height', 'about 8 m (Bhubaneswar shrine)']] },
    { id: 'hirakud', place: 'hirakud', name: 'Hirakud Dam', or: 'ହୀରାକୁଦ ବନ୍ଧ୍', d: 'sambalpur',
      text: 'The dam that holds back the Mahanadi above Sambalpur. The model shows a short, simplified stretch: the concrete spillway with its gates, earth embankments on either side and the two observation towers.',
      facts: [['Opened', '13 January 1957'], ['Main dam', '4.8 km (25.8 km with dykes)'], ['Height', 'about 61 m'], ['Reservoir', 'about 743 km²']] }
  ];

  function mountLandmarks(root) {
    var L = getLang(), viewer = null, cur = hashParams().get('model');
    if (!LANDMARKS.some(function (m) { return m.id === cur; })) cur = 'huma';
    root.innerHTML = ''; root.classList.add('kxLand');
    var canvas = h('canvas', { class: 'kxCanvas', 'aria-label': '3D model viewer' });
    var status = h('div', { class: 'kxStatus' }, t('loading', L));
    var title = h('div', { class: 'kxStageTitle' });
    var btn = function (ic, label, fn, extra) { return h('button', Object.assign({ type: 'button', class: 'kxTool', title: label, 'aria-label': label, onclick: fn }, extra || {}), icon(ic), h('span', null, label)); };
    var looks = h('div', { class: 'kxLooks', role: 'group', 'aria-label': 'Lighting' });
    ['day', 'dusk', 'night'].forEach(function (k, i) { looks.appendChild(h('button', { type: 'button', 'aria-pressed': String(i === 0), onclick: function (e) { viewer && viewer.setLook(k); looks.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === e.currentTarget)); }); } }, t(k, L))); });
    var gfxSel = h('select', { 'aria-label': t('gfx', L), onchange: function () { if (viewer && viewer.setQuality) { status.textContent = t('loading', L); stage.appendChild(status); setTimeout(function () { viewer.setQuality(gfxSel.value); status.remove(); }, 30); } } },
      ['low', 'medium', 'high', 'ultra'].map(function (q) { return h('option', { value: q }, t('q' + q, L)); }));
    var gfx = h('label', { class: 'kxGfx' }, h('span', null, t('gfx', L)), gfxSel);
    var spinBtn = btn('rotate', t('spin', L), function () { if (!viewer) return; viewer.setAutoRotate(!viewer.autoRotate); spinBtn.setAttribute('aria-pressed', String(viewer.autoRotate)); }, { 'aria-pressed': 'true' });
    var stage = h('div', { class: 'kxStage' }, canvas, status, title,
      h('div', { class: 'kxTools' }, looks, gfx, spinBtn,
        btn('home', t('reset', L), function () { viewer && viewer.reset(); }),
        btn('camera', t('save', L), function () { if (!viewer) return; var a = document.createElement('a'); a.href = viewer.snapshot(); a.download = 'koshal-' + cur + '.png'; a.click(); }),
        btn('expand', t('full', L), function () { var el = stage; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen(); })),
      h('p', { class: 'kxHint' }, t('drag', L)));
    var info = h('aside', { class: 'kxInfo' });
    var picker = h('div', { class: 'kxPicker', role: 'tablist', 'aria-label': 'Landmarks' });
    LANDMARKS.forEach(function (m, i) {
      picker.appendChild(h('button', { type: 'button', role: 'tab', 'data-id': m.id, onclick: function () { choose(m.id); } },
        h('span', { class: 'kxPickNum' }, String(i + 1).padStart(2, '0')),
        h('strong', null, L ? m.or : m.name),
        h('small', null, L ? DISTRICT_OR[m.d] : m.d.charAt(0).toUpperCase() + m.d.slice(1))));
    });
    root.appendChild(h('div', { class: 'kxLandGrid' }, stage, info));
    root.appendChild(picker);

    function choose(id) {
      cur = id; setHashParam('/landmarks', 'model', id);
      var m = LANDMARKS.filter(function (x) { return x.id === id; })[0];
      picker.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.id === id)); });
      title.textContent = ''; title.appendChild(h('small', null, L ? DISTRICT_OR[m.d] : m.d.toUpperCase())); title.appendChild(h('strong', null, m.name));
      info.innerHTML = '';
      info.appendChild(h('div', { class: 'label' }, (L ? DISTRICT_OR[m.d] : m.d.charAt(0).toUpperCase() + m.d.slice(1)) + ' · 3D'));
      info.appendChild(h('h2', null, m.name));
      info.appendChild(h('p', { class: 'kxOrName', lang: 'spv' }, m.or));
      info.appendChild(h('p', null, m.text));
      info.appendChild(h('dl', { class: 'kxFacts kxFactGrid' }, m.facts.map(function (f) { return h('div', null, h('dt', null, f[0]), h('dd', null, f[1])); })));
      info.appendChild(h('p', { class: 'kxApprox' }, t('model', L)));
      info.appendChild(h('div', { class: 'kxActions' },
        h('a', { class: 'btn kxBtn', href: '#/places?place=' + m.place }, icon('pin'), t('onMap', L)),
        h('a', { class: 'more', href: '#/districts/' + m.d }, t('districtPage', L), icon('arrow'))));
      if (viewer) viewer.show(id);
    }
    choose(cur);

    var alive = true;
    import(window.KoshalLandmarksURL || BASE + 'landmarks3d.js').then(function (mod) {
      if (!alive) return;
      try {
        viewer = mod.createViewer(canvas, {});
        if (viewer.quality) gfxSel.value = viewer.quality; else gfx.remove();
        viewer.show(cur); status.remove(); stage.classList.add('kxReady');
      } catch (e) { status.textContent = t('noGL', L); console.error(e); }
    }).catch(function (e) { status.textContent = t('noGL', L); console.error(e); });
    return function () { alive = false; if (viewer) viewer.destroy(); root.innerHTML = ''; };
  }

  /* ============================================================ 3D GEOMAP */
  function mountGeomap(root, ctx) {
    var L = getLang(), api = null, alive = true;
    root.innerHTML = ''; root.classList.add('kxGeo');
    var wait = h('div', { class: 'gmBoot' }, t('loading', L)); root.appendChild(wait);
    import(window.KoshalGeomapURL || BASE + (hashParams().get('next') === '1' ? 'geomap3d-next.js?v=' + Date.now() : 'geomap3d.js')).then(function (mod) {
      if (!alive) return;
      try { api = mod.mountGeomap(root, ctx, { lang: L }); var l = hashParams().get('layer'); if (l && api.focusLayer) api.focusLayer(l); }
      catch (e) { console.error(e); root.innerHTML = ''; root.appendChild(h('p', { class: 'nothing' }, t('noGL', L))); }
    }).catch(function (e) { console.error(e); wait.textContent = t('noGL', L); });
    return function () { alive = false; if (api) api.destroy(); root.innerHTML = ''; };
  }

  /* ============================================================ HIRAKHAND CITY 3D AND HIRA RUSH */
  function loadDEM() {
    if (window.KoshalHirakhandDEM) return Promise.resolve();
    return new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = window.KoshalHirakhandDEMURL || BASE + '../data/hirakhand-dem.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
  }
  function mountHirakhand(root, kind) {
    var L = getLang(), api = null, alive = true;
    root.innerHTML = ''; root.classList.add('kxGeo');
    var wait = h('div', { class: 'gmBoot' }, t('loading', L)); root.appendChild(wait);
    if (kind !== 'race' && !window.KoshalProjectsURL && !document.getElementById('hirakhand-styles')) {
      var link = document.createElement('link');
      link.id = 'hirakhand-styles'; link.rel = 'stylesheet';
      link.href = BASE + '../css/hirakhand-projects.css';
      document.head.appendChild(link);
    }
    Promise.all([loadDEM(), import(window.KoshalHirakhandURL || BASE + 'hirakhand3d.js'),
      kind === 'race' ? null : import(window.KoshalProjectsURL || BASE + 'hirakhand-projects.js').catch(function(e){console.error(e);return null;})]).then(function (r) {
      if (!alive) return; var mod = r[1];
      try { api = kind === 'race' ? mod.mountRace(root, { lang: L }) : r[2] ? r[2].mount(root, mod, L) : mod.mountCity(root, { lang: L }); }
      catch (e) { console.error(e); root.innerHTML = ''; root.appendChild(h('p', { class: 'nothing' }, t('noGL', L))); }
    }).catch(function (e) { console.error(e); wait.textContent = t('noGL', L); });
    return function () { alive = false; if (api) api.destroy(); root.innerHTML = ''; };
  }
  function cityCards(L) {
    return h('div', { class: 'kxCityBand' },
      h('a', { class: 'kxCityCard', href: '#/hirakhand' }, h('img', { src: asset('hirakhand-3d.webp'), alt: '', loading: 'lazy' }),
        h('div', { class: 'kxCityText' }, h('small', null, icon('cube'), L ? 'ପ୍ରସ୍ତାବିତ ରାଜଧାନୀ · 3D' : 'Proposed capital · 3D'), h('h3', null, t('cityTitle', L)), h('p', null, L ? 'ଦିନ୍‌ନୁ ରାତି ତକ୍ ଚଲନ୍ତି ସହର୍, ସିନେମା ଭଳି ବୁଲା ସଙ୍ଗେ।' : 'Watch the capital come alive from day to night, take the cinematic tour or explore freely.'))),
      h('a', { class: 'kxCityCard', href: '#/race' }, h('img', { src: asset('hira-rush.webp'), alt: '', loading: 'lazy' }),
        h('div', { class: 'kxCityText' }, h('small', null, icon('route'), L ? 'ଖେଲ୍' : 'Game'), h('h3', null, t('raceTitle', L) + (L ? ': ସହର୍‌ନେ ଦଉଡ଼' : ': race the city')), h('p', null, L ? 'ତିନ୍‌ଟା ସର୍କିଟ୍, ଛଅଟା ଗାଡ଼ି।' : 'Three street circuits, six cars, drifting and boost. Keyboard, touch or game controller.'))));
  }
  function mountCapitalBand(root) { var L = getLang(); root.innerHTML = ''; root.appendChild(cityCards(L)); return function () { root.innerHTML = ''; }; }

  /* ============================================================ ROADS AND RAIL PLAN */
  function mountConnect(root, ctx) {
    var stop = null;
    function go(L) { if (stop) stop(); root.classList.add('kxHostNet'); stop = window.KoshalNetworkPage ? window.KoshalNetworkPage.mount(root, ctx, L, function (l) { setLang(l); go(l); }) : null; }
    go(getLang());
    return function () { if (stop) stop(); root.innerHTML = ''; };
  }

  /* ============================================================ HOME BAND */
  function mountHome(root, ctx) {
    var L = getLang(), P = window.KoshalPlaces || [], C = window.KoshalPlaceCats || {}, D = (ctx && ctx.districts) || [];
    root.innerHTML = ''; root.classList.add('kxHome');
    var mini = s('svg', { class: 'kxMini', viewBox: '-32 -12 954 1062', 'aria-hidden': 'true' });
    var g = s('g'); D.forEach(function (d) { g.appendChild(s('path', { d: d.path })); }); mini.appendChild(g);
    P.forEach(function (p) { var xy = project(p.lat, p.lon); mini.appendChild(s('circle', { cx: xy[0].toFixed(1), cy: xy[1].toFixed(1), r: 12, fill: (C[p.cat] || {}).color })); });
    root.appendChild(h('div', { class: 'sectionHead between' }, h('div', null, h('div', { class: 'label' }, t('visitLabel', L)), h('h2', null, t('visitTitle', L)))));
    root.appendChild(h('a', { class: 'kxGeoFeature', href: '#/geomap' },
      h('img', { src: asset('geomap-preview.webp'), alt: '', loading: 'lazy' }),
      h('div', { class: 'kxGeoText' },
        h('small', null, icon('cube'), t('geoCard', L)),
        h('h3', null, L ? 'ଉଚା-ନିଚା କୋଶଲ, 3D ନେ' : 'See Koshal in relief'),
        h('p', null, t('geoText', L)),
        h('span', { class: 'btn kxBtn' }, L ? 'ନକ୍ସା ଖୁଲୁନ୍' : 'Open the 3D map', icon('arrow')))));
    root.appendChild(cityCards(L));
    root.appendChild(h('div', { class: 'kxHomeGrid' },
      h('a', { class: 'kxHomeCard kxHomeAtlas', href: '#/places' }, h('div', { class: 'kxHomeArt' }, mini),
        h('div', { class: 'kxHomeText' }, h('small', null, icon('pin'), t('atlasCard', L)), h('h3', null, L ? 'ଏଗାର୍ ଜିଲ୍ଲା, ଗୁଟେ ନକ୍ସା' : 'Eleven districts, one travel map'), h('p', null, t('atlasText', L))), h('span', { class: 'kxGo' }, icon('arrow'))),
      h('a', { class: 'kxHomeCard kxHome3d', href: '#/landmarks' }, h('div', { class: 'kxHomeArt kxHomeArt3d' }, h('img', { src: asset('landmark-3d.webp'), alt: '', loading: 'lazy' }), h('span', { class: 'kxCubeBadge' }, icon('cube'), '3D')),
        h('div', { class: 'kxHomeText' }, h('small', null, icon('cube'), t('landCard', L)), h('h3', null, L ? 'ମନ୍ଦିର୍ ଆର୍ ବନ୍ଧ୍, ଘୁରାଇ ଦେଖୁନ୍' : 'Temples and a dam you can turn'), h('p', null, t('landText', L))), h('span', { class: 'kxGo' }, icon('arrow')))));
    return function () { root.innerHTML = ''; };
  }

  /* ============================================================== PUBLIC */
  window.KoshalExtras = {
    getLang: getLang,
    meta: function (kind) {
      var L = getLang();
      if (kind === 'places') return { title: t('placesTitle', L), desc: t('placesDesc', L), trail: [['Explore', '/explore'], [t('placesTitle', L)]] };
      if (kind === 'landmarks') return { title: t('landTitle', L), desc: t('landDesc', L), trail: [['Explore', '/explore'], [t('landTitle', L)]] };
      if (kind === 'geomap') return { title: t('geoTitle', L), desc: t('geoDesc', L), trail: [['Explore', '/explore'], [t('geoTitle', L)]] };
      if (kind === 'connect') return { title: t('netTitle', L), desc: t('netDesc', L), trail: [['Explore', '/explore'], [t('netTitle', L)]] };
      if (kind === 'hirakhand') return { title: t('cityTitle', L), desc: t('cityDesc', L), trail: [['Capital', '/capital'], [t('cityTitle', L)]] };
      if (kind === 'race') return { title: t('raceTitle', L), desc: t('raceDesc', L), trail: [['Capital', '/capital'], ['Hirakhand City in 3D', '/hirakhand'], [t('raceTitle', L)]] };
      return { title: '', desc: '' };
    },
    mount: function (kind, el, ctx) {
      if (!el) return null;
      try {
        if (kind === 'places') return mountPlaces(el, ctx);
        if (kind === 'landmarks') return mountLandmarks(el, ctx);
        if (kind === 'home') return mountHome(el, ctx);
        if (kind === 'geomap') return mountGeomap(el, ctx);
        if (kind === 'connect') return mountConnect(el, ctx);
        if (kind === 'hirakhand' || kind === 'race') return mountHirakhand(el, kind);
        if (kind === 'capitalband') return mountCapitalBand(el);
      } catch (e) { console.error('KoshalExtras', e); }
      return null;
    },
    search: function (q) {
      q = (q || '').trim().toLowerCase(); if (!q) return [];
      var out = window.KoshalCampuses.search(q);
      if ('3d landmarks models temples monuments heritage hirakud'.indexOf(q) > -1 || q === '3d') out.push({ title: 'Koshal in 3D', info: 'Turn and light six monuments of western Odisha', href: '/landmarks', type: 'Visit' });
      if ('3d map terrain relief elevation hills geomap topography expressway'.indexOf(q) > -1) out.push({ title: 'Koshal in relief', info: '3D terrain map with districts, rivers and proposed routes', href: '/geomap', type: 'Visit' });
      if ('roads rail railway plan connectivity highway expressway ring road airport logistics bridge transport'.indexOf(q) > -1) out.push({ title: 'Roads and rail plan', info: 'Today’s network, the gaps and a phased plan for new roads, rail and airports', href: '/connect', type: 'Visit' });
      if ('hirakhand capital city 3d assembly skyline tower station'.indexOf(q) > -1) out.push({ title: 'Hirakhand City in 3D', info: 'A moving 3D concept of the proposed capital, from day to night', href: '/hirakhand', type: 'Capital' });
      if ('race racing game play drive car hira rush'.indexOf(q) > -1) out.push({ title: 'Hira Rush', info: 'An arcade street race through Hirakhand City', href: '/race', type: 'Game' });
      if ('tourist places visit travel atlas map trip tourism'.indexOf(q) > -1) out.push({ title: 'Places to visit', info: '38 places on the district map, with suggested trails', href: '/places', type: 'Visit' });
      (window.KoshalPlaces || []).forEach(function (p) {
        if ((p.name + ' ' + p.or + ' ' + p.blurb).toLowerCase().indexOf(q) > -1) out.push({ title: p.name, info: p.blurb.split('. ')[0] + '.', href: '/places?place=' + p.id, type: 'Visit' });
      });
      return out.slice(0, 12);
    }
  };
})();
