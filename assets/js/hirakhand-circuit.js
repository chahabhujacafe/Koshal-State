// Adapted from the supplied f1-circuit-3d.html. Both the city and the dedicated
// simulator use the same course, structures, car models and driving lines.
import * as THREE from 'three';

function park(scene,renderer,reflectRT,integrated=false,skyUniforms=null){
    let seed=5739;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    // =========================================================================
    // 3. PROCEDURAL PBR TEXTURES (ALBEDO + BUMP + ROUGHNESS + ALPHA-CUT FOLIAGE)
    // =========================================================================
    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

    function makeAsphaltPBR() {
      const c = document.createElement('canvas'); c.width = 512; c.height = 512;
      const g = c.getContext('2d');
      const b = document.createElement('canvas'); b.width = 512; b.height = 512;
      const bg = b.getContext('2d');
      const r = document.createElement('canvas'); r.width = 512; r.height = 512;
      const rg = r.getContext('2d');

      g.fillStyle = '#20242c'; g.fillRect(0, 0, 512, 512);
      bg.fillStyle = '#787878'; bg.fillRect(0, 0, 512, 512);
      rg.fillStyle = '#c8c8c8'; rg.fillRect(0, 0, 512, 512);

      // Dark rubbered-in glossy racing line (lower roughness = realistic specular sheen)
      const grad = g.createLinearGradient(0, 0, 512, 0);
      grad.addColorStop(0.0, 'rgba(12,14,18,0.12)');
      grad.addColorStop(0.28, 'rgba(7,9,13,0.48)');
      grad.addColorStop(0.50, 'rgba(18,22,28,0.08)');
      grad.addColorStop(0.74, 'rgba(7,9,13,0.44)');
      grad.addColorStop(1.0, 'rgba(12,14,18,0.12)');
      g.fillStyle = grad; g.fillRect(0, 0, 512, 512);

      const rGrad = rg.createLinearGradient(0, 0, 512, 0);
      rGrad.addColorStop(0.0, '#d0d0d0');
      rGrad.addColorStop(0.28, '#666666'); // polished rubber groove
      rGrad.addColorStop(0.50, '#bcbcbc');
      rGrad.addColorStop(0.74, '#6e6e6e');
      rGrad.addColorStop(1.0, '#d0d0d0');
      rg.fillStyle = rGrad; rg.fillRect(0, 0, 512, 512);

      // High-frequency mineral stone aggregate for albedo + bump
      for (let i = 0; i < 20000; i++) {
        const x = random() * 512, y = random() * 512;
        const v = 20 + random() * 38;
        g.fillStyle = `rgb(${v},${v+2},${v+5})`; g.fillRect(x, y, 2, 2);
        const bv = 90 + random() * 130;
        bg.fillStyle = `rgb(${bv},${bv},${bv})`; bg.fillRect(x, y, 2, 2);
      }
      // Crisp FIA white track edge lines
      g.fillStyle = '#f1f5f9'; g.fillRect(14, 0, 10, 512); g.fillRect(488, 0, 10, 512);

      const map = new THREE.CanvasTexture(c);
      const bumpMap = new THREE.CanvasTexture(b);
      const roughnessMap = new THREE.CanvasTexture(r);
      [map, bumpMap, roughnessMap].forEach(t => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1, 135); t.anisotropy = maxAniso;
      });
      return { map, bumpMap, roughnessMap };
    }

    function makeRunoffTex() {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#2b3544'; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = 'rgba(14, 116, 144, 0.58)'; g.lineWidth = 10;
      for (let y = -256; y < 512; y += 26) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + 128); g.stroke();
      }
      g.strokeStyle = 'rgba(220, 38, 38, 0.38)'; g.lineWidth = 4;
      for (let y = -256; y < 512; y += 52) {
        g.beginPath(); g.moveTo(0, y + 13); g.lineTo(256, y + 141); g.stroke();
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 110); t.anisotropy = maxAniso;
      return t;
    }

    function makeKerbPBR() {
      const c = document.createElement('canvas'); c.width = 64; c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#dc2626'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#f8fafc'; g.fillRect(0, 64, 64, 64);
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(0, 62, 64, 4);
      const b = document.createElement('canvas'); b.width = 64; b.height = 128;
      const bg = b.getContext('2d');
      bg.fillStyle = '#909090'; bg.fillRect(0, 0, 64, 128);
      for (let y = 0; y < 128; y += 16) {
        bg.fillStyle = '#e8e8e8'; bg.fillRect(0, y, 64, 8);
        bg.fillStyle = '#404040'; bg.fillRect(0, y + 8, 64, 8);
      }
      const map = new THREE.CanvasTexture(c), bumpMap = new THREE.CanvasTexture(b);
      [map, bumpMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 220); t.anisotropy = maxAniso; });
      return { map, bumpMap };
    }

    function makeGrassPBR() {
      const c = document.createElement('canvas'); c.width = 512; c.height = 512;
      const g = c.getContext('2d');
      const b = document.createElement('canvas'); b.width = 512; b.height = 512;
      const bg = b.getContext('2d');
      g.fillStyle = '#587844'; g.fillRect(0, 0, 512, 512);
      bg.fillStyle = '#808080'; bg.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 16; i++) {
        g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
        g.fillRect(0, i * 32, 512, 32);
      }
      for (let i = 0; i < 16000; i++) {
        const x = random() * 512, y = random() * 512;
        g.fillStyle = random() > 0.5 ? 'rgba(135,172,88,0.24)' : 'rgba(38,60,30,0.26)';
        g.fillRect(x, y, 2, 4);
        const bv = 70 + random() * 140;
        bg.fillStyle = `rgb(${bv},${bv},${bv})`; bg.fillRect(x, y, 2, 3);
      }
      const map = new THREE.CanvasTexture(c), bumpMap = new THREE.CanvasTexture(b);
      [map, bumpMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(28, 28); t.anisotropy = maxAniso; });
      return { map, bumpMap };
    }

    function makeGravelPBR() {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      const b = document.createElement('canvas'); b.width = 256; b.height = 256;
      const bg = b.getContext('2d');
      g.fillStyle = '#c4ae8c'; g.fillRect(0, 0, 256, 256);
      bg.fillStyle = '#707070'; bg.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 6) {
        g.fillStyle = 'rgba(110,90,60,0.2)'; g.fillRect(0, y, 256, 2);
        bg.fillStyle = '#c8c8c8'; bg.fillRect(0, y, 256, 3);
      }
      for (let i = 0; i < 6000; i++) {
        const x = random() * 256, y = random() * 256;
        const v = 140 + random() * 70;
        g.fillStyle = `rgb(${v},${v-12},${v-28})`; g.fillRect(x, y, 2, 2);
        const bv = 80 + random() * 150;
        bg.fillStyle = `rgb(${bv},${bv},${bv})`; bg.fillRect(x, y, 2, 2);
      }
      const map = new THREE.CanvasTexture(c), bumpMap = new THREE.CanvasTexture(b);
      [map, bumpMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); });
      return { map, bumpMap };
    }

    function makeBarkTex() {
      const c = document.createElement('canvas'); c.width = 128; c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#4a3525'; g.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 320; i++) {
        g.fillStyle = random() > 0.5 ? 'rgba(28,18,12,0.45)' : 'rgba(110,82,58,0.32)';
        g.fillRect(random() * 128, random() * 256, 3 + random() * 4, 18 + random() * 35);
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    }

    // Procedural Alpha-Cutout Botanical Leaf Cluster Texture (Transparent PNG Canvas)
    function makeAlphaFoliageTex() {
      const c = document.createElement('canvas'); c.width = 512; c.height = 512;
      const g = c.getContext('2d');
      g.clearRect(0, 0, 512, 512);
      // Woody twigs radiating from center
      g.strokeStyle = '#3d2a1d'; g.lineWidth = 7; g.lineCap = 'round';
      for (let b = 0; b < 9; b++) {
        const a = (b / 9) * Math.PI * 2 + 0.2;
        g.beginPath();
        g.moveTo(256, 256);
        g.quadraticCurveTo(256 + Math.cos(a + 0.25) * 90, 256 + Math.sin(a + 0.25) * 90, 256 + Math.cos(a) * 185, 256 + Math.sin(a) * 185);
        g.stroke();
      }
      // 220 layered organic leaves with alpha cutouts around edges
      for (let i = 0; i < 220; i++) {
        const ang = random() * Math.PI * 2;
        const rad = Math.pow(random(), 0.62) * 205;
        const lx = 256 + Math.cos(ang) * rad;
        const ly = 256 + Math.sin(ang) * rad;
        const rx = 18 + random() * 22;
        const ry = 9 + random() * 11;
        const shade = 0.62 + (1.0 - rad / 240) * 0.25 + (random() * 0.35);
        const r = Math.min(255, Math.round(78 * shade));
        const gr = Math.min(255, Math.round(138 * shade));
        const bl = Math.min(255, Math.round(62 * shade));
        g.save();
        g.translate(lx, ly);
        g.rotate(ang + (random() - 0.5) * 1.1);
        g.fillStyle = `rgb(${r},${gr},${bl})`;
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = `rgba(210,235,140,0.22)`; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(-rx * 0.7, 0); g.lineTo(rx * 0.7, 0); g.stroke();
        g.restore();
      }
      const t = new THREE.CanvasTexture(c);
      t.anisotropy = maxAniso;
      return t;
    }

    // Procedural Alpha-Cutout Grass & Bush Tuft Texture
    function makeAlphaBushTex() {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      g.clearRect(0, 0, 256, 256);
      for (let i = 0; i < 65; i++) {
        const x = 35 + random() * 186;
        const h = 95 + random() * 135;
        const bend = (random() - 0.5) * 70;
        const shade = 0.65 + random() * 0.5;
        g.strokeStyle = `rgb(${Math.round(72*shade)},${Math.round(126*shade)},${Math.round(52*shade)})`;
        g.lineWidth = 5 + random() * 5;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x, 252);
        g.quadraticCurveTo(x + bend * 0.5, 252 - h * 0.55, x + bend, 252 - h);
        g.stroke();
      }
      const t = new THREE.CanvasTexture(c);
      t.anisotropy = maxAniso;
      return t;
    }

    function makeCrowdTex() {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#334155'; g.fillRect(0, 0, 512, 128);
      const palette = ['#ef4444','#f59e0b','#f8fafc','#38bdf8','#10b981','#e2e8f0','#fb7185','#fde047','#1e293b'];
      for (let row = 0; row < 10; row++) {
        g.fillStyle = 'rgba(15,23,42,0.55)'; g.fillRect(0, row * 13, 512, 3);
        for (let col = 0; col < 120; col++) {
          if (random() < 0.14) continue;
          g.fillStyle = palette[Math.floor(random() * palette.length)];
          g.fillRect(col * 4.2 + 1, row * 13 + 3, 3, 8);
        }
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1);
      return t;
    }

    function makeWindowTex() {
      const c = document.createElement('canvas'); c.width = 128; c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#141e30'; g.fillRect(0, 0, 128, 256);
      for (let y = 6; y < 250; y += 12) {
        for (let x = 6; x < 122; x += 14) {
          const lit = random() > 0.36;
          g.fillStyle = lit ? (random() > 0.45 ? '#fde68a' : '#bae6fd') : '#1e293b';
          g.fillRect(x, y, 9, 7);
        }
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    }

    function makeBannerTex(text, bg, fg) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 96;
      const g = c.getContext('2d');
      g.fillStyle = bg; g.fillRect(0, 0, 512, 96);
      g.fillStyle = fg; g.fillRect(0, 0, 512, 8); g.fillRect(0, 88, 512, 8);
      g.font = '800 38px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 256, 48);
      return new THREE.CanvasTexture(c);
    }

    function makeSoftContactShadowTex() {
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(64, 64, 12, 64, 64, 62);
      gr.addColorStop(0, 'rgba(0,0,0,0.72)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.34)');
      gr.addColorStop(1, 'rgba(0,0,0,0.0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    }

    // =========================================================================
    // 4. FIA GRADE 1 CIRCUIT GEOMETRY & PLANAR-REFLECTION LAKESIDE WATER
    // =========================================================================
    const TRACK_W = 3.5;
    const WATER_Y = -0.32;
    // A longer, busier lap: the main straight, a climbing chicane sequence in the east, a double hairpin down to the
    // lakeside, an infield switchback past the lake and a twisting west loop over the crest before the last corner.
    const CONTROL_PTS = [
      [-65, 0.5,  62], [  0, 0.5,  62], [ 75, 0.8,  62],
      [112, 2.0,  60], [128, 3.4,  44], [118, 4.2,  28], [130, 4.6,  12], [114, 4.0,  -2],
      [ 96, 3.0, -10], [ 88, 2.4, -24], [106, 2.0, -38], [122, 1.6, -54], [108, 1.2, -70],
      [ 76, 0.8, -76], [ 52, 0.6, -74], [ 28, 0.4, -75], [  4, 0.3, -74], [-22, 0.3, -64],
      [-31, 0.4, -44], [-15, 0.8, -12], [-34, 1.4,  -2], [-20, 2.0,  14], [-46, 2.6,  22],
      [-78, 3.2,   6], [-70, 3.6, -20], [-96, 3.0, -44], [-124, 2.2, -34], [-132, 1.6, -6],
      [-114, 1.2, 14], [-130, 0.9, 34], [-108, 0.6, 52], [-86, 0.5, 62]
    ];

    const trackCurve = new THREE.CatmullRomCurve3(
      CONTROL_PTS.map(p => new THREE.Vector3(p[0], p[1], p[2])),
      true, 'catmullrom', 0.45
    );
    const SEGMENTS = 540;
    const trackPts = trackCurve.getSpacedPoints(SEGMENTS);

    const curvatures = new Float32Array(SEGMENTS + 1);
    for (let i = 0; i <= SEGMENTS; i++) {
      const prev = trackPts[(i - 2 + SEGMENTS) % SEGMENTS];
      const curr = trackPts[i % SEGMENTS];
      const next = trackPts[(i + 2) % SEGMENTS];
      const v1 = new THREE.Vector3().subVectors(curr, prev).setY(0).normalize();
      const v2 = new THREE.Vector3().subVectors(next, curr).setY(0).normalize();
      curvatures[i] = 1.0 - Math.max(-1, Math.min(1, v1.dot(v2)));
    }

    const trackSamples2D = [];
    for (let i = 0; i < 240; i++) {
      const p = trackCurve.getPointAt(i / 240);
      trackSamples2D.push([p.x, p.y, p.z]);
    }

    function terrainHeightAt(x, z) {
      let bestD2 = 1e9, bestY = 0;
      for (let i = 0; i < trackSamples2D.length; i++) {
        const dx = x - trackSamples2D[i][0], dz = z - trackSamples2D[i][2];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestY = trackSamples2D[i][1]; }
      }
      const dist = Math.sqrt(bestD2);
      let nat = Math.sin(x * 0.013) * Math.cos(z * 0.014) * 5.2
              + Math.sin(x * 0.031 + 1.2) * Math.sin(z * 0.027) * 2.1
              + Math.max(0, (Math.hypot(x, z) - 165) * 0.095);
      const lakeD = Math.hypot((x - 16) * 0.85, (z + 44) * 1.2);
      if (lakeD < 29) nat = Math.min(nat, -1.4 + (lakeD / 29) * 1.4);
      if (dist < 10.5) return bestY - 0.14;
      if (dist < 30) {
        const t = (dist - 10.5) / 19.5;
        const st = t * t * (3 - 2 * t);
        return (bestY - 0.14) * (1 - st) + nat * st;
      }
      if(integrated){
        // Meet the city terrain at the edges and leave space for the entry drive.
        const blend=THREE.MathUtils.smoothstep(Math.min(167-Math.abs(x),115-Math.abs(z)),0,16);
        if(Math.abs(x)<15 && z>80)return .25*blend;
        return nat*blend;
      }
      return nat;
    }

    // Procedural PBR Grass Terrain
    const grassPBR = makeGrassPBR();
    const TER_SIZE = 740, TER_SEG = 140;
    const terGeo = integrated ? new THREE.PlaneGeometry(334,230,168,116) : new THREE.PlaneGeometry(TER_SIZE, TER_SIZE, TER_SEG, TER_SEG);
    terGeo.rotateX(-Math.PI / 2);
    const terPos = terGeo.attributes.position;
    const terCols = new Float32Array(terPos.count * 3);
    const cTmp = new THREE.Color();
    for (let i = 0; i < terPos.count; i++) {
      const x = terPos.getX(i), z = terPos.getZ(i);
      const y = terrainHeightAt(x, z);
      terPos.setY(i, y);
      if (y < -0.25) cTmp.setHex(0x6b604e);
      else if (y < 4.5) cTmp.setHex(0x88a475).lerp(new THREE.Color(0x9bb683), Math.min(1, (y + 0.5) / 5));
      else cTmp.setHex(0x95a874).lerp(new THREE.Color(0xb89674), Math.min(1, (y - 4.5) / 15));
      terCols[i * 3] = cTmp.r; terCols[i * 3 + 1] = cTmp.g; terCols[i * 3 + 2] = cTmp.b;
    }
    terGeo.setAttribute('color', new THREE.BufferAttribute(terCols, 3));
    terGeo.computeVertexNormals();
    const terMesh = new THREE.Mesh(terGeo, new THREE.MeshStandardMaterial({
      map: grassPBR.map, bumpMap: grassPBR.bumpMap, bumpScale: 0.22,
      vertexColors: true, roughness: 0.94, metalness: 0.02
    }));
    terMesh.receiveShadow = true;
    scene.add(terMesh);

    // Real-Time Planar Reflection Water Shader (Mirrors Sky, City, Trees, Floodlights & F1 Cars!)
    const waterUniforms = {
      tReflect:       { value: reflectRT?.texture || null },
      uReflectMatrix: { value: new THREE.Matrix4() },
      uTime:          { value: 0 },
      uSunDir:        { value: skyUniforms?.sunDir.value ?? new THREE.Vector3(0,1,0) },
      uSunColor:      { value: new THREE.Color(0xffdfa0) },
      uDeepColor:     { value: new THREE.Color(0x072c3f) },
      uReflAmt:       { value: 1.0 }
    };
    const waterMat = new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: `
        uniform mat4 uReflectMatrix;
        varying vec4 vReflectPos;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vReflectPos = uReflectMatrix * wp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform sampler2D tReflect;
        uniform float uTime, uReflAmt;
        uniform vec3 uSunDir, uSunColor, uDeepColor;
        varying vec4 vReflectPos;
        varying vec3 vWorldPos;
        void main() {
          // Animated procedural dual-wave ripples
          float w1 = sin(vWorldPos.x * 0.85 + uTime * 1.9) * cos(vWorldPos.z * 0.72 - uTime * 1.4);
          float w2 = sin((vWorldPos.x - vWorldPos.z) * 1.65 - uTime * 2.5);
          vec2 ripple = vec2(w1, w2) * 0.014;
          vec3 N = normalize(vec3(ripple.x * 4.5, 1.0, ripple.y * 4.5));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = clamp(0.38 + 0.62 * pow(1.0 - max(dot(N, V), 0.0), 2.4), 0.0, 1.0);

          vec2 ruv = vReflectPos.xy / max(vReflectPos.w, 0.0001) * 0.5 + 0.5 + ripple;
          ruv = clamp(ruv, 0.004, 0.996);
          vec3 refl = texture2D(tReflect, ruv).rgb;

          vec3 baseCol = mix(uDeepColor, refl, fresnel * uReflAmt);
          // Crisp sun specular sparkle across water ripples
          vec3 H = normalize(normalize(uSunDir) + V);
          float spec = pow(max(dot(N, H), 0.0), 110.0) * 1.65;
          gl_FragColor = vec4(baseCol + uSunColor * spec, 1.0);
        }`
    });
    const lakeMesh = new THREE.Mesh(new THREE.CircleGeometry(24.8, 48), integrated ? new THREE.MeshStandardMaterial({color:0x26879a,roughness:.28}) : waterMat);
    lakeMesh.rotation.x = -Math.PI / 2;
    lakeMesh.scale.set(1.22, 0.85, 1);
    lakeMesh.position.set(16, WATER_Y, -44);
    scene.add(lakeMesh);

    // Track Ribbons: Painted FIA Runoff -> Bump-Mapped Kerbs -> Full PBR Asphalt
    function buildTrackRibbon(offsetL, offsetR, yLift, mat) {
      const pos = [], uvs = [], idx = [];
      for (let i = 0; i <= SEGMENTS; i++) {
        const p = trackPts[i % SEGMENTS];
        const tan = trackCurve.getTangentAt((i % SEGMENTS) / SEGMENTS).setY(0).normalize();
        const right = new THREE.Vector3(-tan.z, 0, tan.x);
        const pL = p.clone().addScaledVector(right, offsetL);
        const pR = p.clone().addScaledVector(right, offsetR);
        pos.push(pL.x, p.y + yLift, pL.z, pR.x, p.y + yLift, pR.z);
        uvs.push(0, i / SEGMENTS, 1, i / SEGMENTS);
        if (i < SEGMENTS) {
          const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
          idx.push(a, b, c, b, d, c);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      return m;
    }

    const asphaltPBR = makeAsphaltPBR();
    const kerbPBR = makeKerbPBR();
    const gravelPBR = makeGravelPBR();

    scene.add(buildTrackRibbon(-TRACK_W * 1.78, TRACK_W * 1.78, -0.04, new THREE.MeshStandardMaterial({ map: makeRunoffTex(), roughness: 0.90 })));
    const kerbMat = new THREE.MeshStandardMaterial({ map: kerbPBR.map, bumpMap: kerbPBR.bumpMap, bumpScale: 0.14, roughness: 0.62 });
    scene.add(buildTrackRibbon(-TRACK_W * 1.16, -TRACK_W * 0.96, 0.04, kerbMat));
    scene.add(buildTrackRibbon( TRACK_W * 0.96,  TRACK_W * 1.16, 0.04, kerbMat));
    scene.add(buildTrackRibbon(-TRACK_W, TRACK_W, 0.07, new THREE.MeshStandardMaterial({
      map: asphaltPBR.map, bumpMap: asphaltPBR.bumpMap, bumpScale: 0.09,
      roughnessMap: asphaltPBR.roughnessMap, roughness: 0.85, metalness: 0.16
    })));

    // Textured Tan Gravel Traps with Procedural Bump Maps
    const gravelMat = new THREE.MeshStandardMaterial({ map: gravelPBR.map, bumpMap: gravelPBR.bumpMap, bumpScale: 0.18, roughness: 0.98 });
    [[128, 2.3, 52, 16, 11, -0.4], [-22, 0.28, -56, 15, 9, 0.5], [-134, 1.15, 22, 11, 14, 0.2]].forEach(([gx, gy, gz, rx, rz, rot]) => {
      const gm = new THREE.Mesh(new THREE.CircleGeometry(1, 24), gravelMat);
      gm.rotation.x = -Math.PI / 2; gm.rotation.z = rot;
      gm.scale.set(rx, rz, 1); gm.position.set(gx, gy, gz); gm.receiveShadow = true;
      scene.add(gm);
    });

    // Checkered Start/Finish Line + 14 Staggered FIA Grid Boxes
    const sfCanvas = document.createElement('canvas'); sfCanvas.width = 64; sfCanvas.height = 256;
    const sfg = sfCanvas.getContext('2d');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 4; x++) {
      sfg.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#0f172a';
      sfg.fillRect(x * 16, y * 16, 16, 16);
    }
    const sfStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, TRACK_W * 1.92),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(sfCanvas), roughness: 0.6 })
    );
    sfStrip.rotation.x = -Math.PI / 2; sfStrip.position.set(12, 0.62, 62);
    scene.add(sfStrip);

    const gridMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 });
    for (let k = 0; k < 14; k++) {
      const gx = 4 - k * 3.8;
      const gz = 62 + (k % 2 === 0 ? -1.45 : 1.45);
      const box = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.14), gridMat);
      box.rotation.x = -Math.PI / 2; box.position.set(gx, 0.61, gz);
      scene.add(box);
    }

    // Tecpro / Armco Barriers
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.42, metalness: 0.48 });
    function buildBarrier(offset) {
      const pts = [];
      for (let i = 0; i <= 180; i++) {
        const u = (i % 180) / 180;
        const p = trackCurve.getPointAt(u);
        const tan = trackCurve.getTangentAt(u).setY(0).normalize();
        const right = new THREE.Vector3(-tan.z, 0, tan.x);
        pts.push(p.clone().addScaledVector(right, offset).add(new THREE.Vector3(0, 0.36, 0)));
      }
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 220, 0.24, 5, true), barrierMat);
      m.castShadow = true; m.receiveShadow = true;
      return m;
    }
    scene.add(buildBarrier(-TRACK_W * 1.82), buildBarrier(TRACK_W * 1.82));

    // =========================================================================
    // 5. PADDOCK, CROWD GRANDSTANDS, OVERPASS, VOLUMETRIC FLOODLIGHT CONES
    // =========================================================================
    const nightEmissives = [];
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0c1829, emissive: 0x38bdf8, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.85 });
    nightEmissives.push(glassMat);

    // Pit Lane + Pit Wall
    const pitAsphalt = new THREE.Mesh(new THREE.BoxGeometry(112, 0.15, 5.4), new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.78 }));
    pitAsphalt.position.set(4, 0.52, 53.5); pitAsphalt.receiveShadow = true;
    scene.add(pitAsphalt);
    const pitWall = new THREE.Mesh(new THREE.BoxGeometry(102, 0.9, 0.5), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }));
    pitWall.position.set(4, 0.95, 56.6); pitWall.castShadow = true;
    scene.add(pitWall);

    // Paddock Building with 10 Bloom-Lit Team Garages + Paddock Club Terrace
    const paddock = new THREE.Group();
    const padCore = new THREE.Mesh(new THREE.BoxGeometry(88, 6.2, 8.8), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.2 }));
    padCore.position.set(0, 3.1, 0); padCore.castShadow = true; padCore.receiveShadow = true;
    paddock.add(padCore);

    const bayLitMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0xfff4c2, emissiveIntensity: 0.85, roughness: 0.3 });
    nightEmissives.push(bayLitMat);
    for (let b = 0; b < 10; b++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.3, 0.4), bayLitMat);
      bay.position.set(-38 + b * 8.4, 1.25, 4.35);
      paddock.add(bay);
    }
    const padGlass = new THREE.Mesh(new THREE.BoxGeometry(88.4, 2.0, 9.0), glassMat);
    padGlass.position.set(0, 4.6, 0);
    const padRoof = new THREE.Mesh(new THREE.BoxGeometry(93, 0.55, 12.2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
    padRoof.position.set(0, 6.6, 0.8); padRoof.castShadow = true;
    const padBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 1.4),
      new THREE.MeshBasicMaterial({ map: makeBannerTex('HIRAKHAND INTERNATIONAL CIRCUIT', '#991b1b', '#fef08a') })
    );
    padBanner.position.set(0, 6.6, 6.95);
    paddock.add(padGlass, padRoof, padBanner);
    paddock.position.set(5, 0.5, 45.8);
    scene.add(paddock);

    // Race Control Tower
    const rcTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15, 5.6), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.4 }));
    rcTower.position.set(-44, 7.8, 46.5); rcTower.castShadow = true;
    const rcCrown = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 3.2, 3.4, 10), glassMat);
    rcCrown.position.set(-44, 16.2, 46.5); rcCrown.castShadow = true;
    scene.add(rcTower, rcCrown);

    // Packed Race-Day Grandstands
    const crowdMat = new THREE.MeshStandardMaterial({ map: makeCrowdTex(), roughness: 0.85 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.72 });
    function addGrandstand(x, y, z, rotY, len) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(len, 4.6, 10.5), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }));
      base.position.set(0, 2.3, 0); base.castShadow = true; base.receiveShadow = true;
      const deck = new THREE.Mesh(new THREE.PlaneGeometry(len - 1.5, 11.2), crowdMat);
      deck.rotation.x = -Math.PI / 2 + 0.42; deck.position.set(0, 3.6, -0.4);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 2.5, 0.42, 12.2), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
      roof.position.set(0, 8.2, 0.2); roof.rotation.x = 0.15; roof.castShadow = true;
      const cols = Math.max(4, Math.floor(len / 12));
      for (let c = 0; c <= cols; c++) {
        const px = -len / 2 + (c / cols) * len;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 8.2, 6), steelMat);
        col.position.set(px, 4.1, 4.8); col.castShadow = true;
        g.add(col);
      }
      g.add(base, deck, roof);
      g.position.set(x, y, z); g.rotation.y = rotY;
      scene.add(g);
    }
    addGrandstand(6, 0.5, 76.5, 0, 88);
    addGrandstand(139, 2.2, 61, 1.00, 40);
    addGrandstand(-136, 1.1, 52, -1.05, 40);

    // FIA Start/Finish Light Gantry (Emissive Bloom Red Start Lights)
    const gantry = new THREE.Group();
    const gMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 });
    const gp1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.4, 0.7), gMat); gp1.position.set(0, 3.7, -4.8); gp1.castShadow = true;
    const gp2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.4, 0.7), gMat); gp2.position.set(0, 3.7,  4.8); gp2.castShadow = true;
    const gBeam = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 10.6), gMat); gBeam.position.set(0, 6.9, 0); gBeam.castShadow = true;
    const fiaRed = new THREE.MeshBasicMaterial({ color: 0xff2828 });
    for (let k = -2; k <= 2; k++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.54, 0.54), fiaRed);
      lamp.position.set(0.66, 6.9, k * 1.15); gantry.add(lamp);
    }
    gantry.add(gp1, gp2, gBeam); gantry.position.set(12, 0.5, 62);
    scene.add(gantry);

    // Pedestrian Overpass Bridge
    const bridge = new THREE.Group();
    const bDeck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.6, 16.5), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }));
    bDeck.position.set(0, 6.8, 0); bDeck.castShadow = true;
    const bSign = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 1.3), new THREE.MeshBasicMaterial({ map: makeBannerTex('KOSHAL GRAND PRIX · HIRAKHAND', '#0f172a', '#f8fafc') }));
    bSign.rotation.y = -Math.PI / 2; bSign.position.set(-1.92, 6.8, 0);
    const bSign2 = bSign.clone(); bSign2.rotation.y = Math.PI / 2; bSign2.position.x = 1.92;
    const bp1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 7.2, 1.4), steelMat); bp1.position.set(0, 3.6, -7.8);
    const bp2 = bp1.clone(); bp2.position.z = 7.8;
    bridge.add(bDeck, bSign, bSign2, bp1, bp2);
    bridge.position.set(66, 0.72, 62);
    scene.add(bridge);

    // 24 Circuit Floodlight Towers + Volumetric Light Cones (Visible in Sunset / Night GP)
    const volGroup = new THREE.Group();
    const volBeamUniforms = {
      uColor:   { value: new THREE.Color(0xfff1c4) },
      uOpacity: { value: 0.14 },
      uTime:    { value: 0 }
    };
    const volBeamMat = new THREE.ShaderMaterial({
      uniforms: volBeamUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity, uTime;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.65);
          float fade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
          float dust = 0.88 + 0.12 * sin(vUv.y * 18.0 - uTime * 1.6 + vUv.x * 9.0);
          gl_FragColor = vec4(uColor, edge * fade * dust * uOpacity);
        }`
    });

    const floodLampMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
    const beamGeo = new THREE.ConeGeometry(4.8, 15.5, 16, 1, true);
    beamGeo.translate(0, -7.75, 0);
    beamGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 24; i++) {
      const u = i / 24;
      const p = trackCurve.getPointAt(u);
      const tan = trackCurve.getTangentAt(u).setY(0).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x);
      const pos = p.clone().addScaledVector(right, (i % 2 === 0 ? 1 : -1) * (TRACK_W * 2.2));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 13, 6), steelMat);
      pole.position.set(pos.x, pos.y + 6.5, pos.z); pole.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.75), floodLampMat);
      head.position.set(pos.x, pos.y + 13.0, pos.z); head.lookAt(p.x, p.y, p.z);
      scene.add(pole, head);

      const beam = new THREE.Mesh(beamGeo, volBeamMat);
      beam.position.set(pos.x, pos.y + 12.8, pos.z);
      beam.lookAt(p.x, p.y - 0.5, p.z);
      volGroup.add(beam);
    }

    // Layered Drifting Volumetric Ground Mist over the Lakeside Basin & Valley
    const mistUniforms = {
      uTime:    { value: 0 },
      uColor:   { value: new THREE.Color(0xc8a4b8) },
      uOpacity: { value: 0.22 }
    };
    const mistMat = new THREE.ShaderMaterial({
      uniforms: mistUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime, uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 centered = (vUv - 0.5) * 2.0;
          float radial = smoothstep(1.0, 0.15, length(centered));
          float n = fbm(vUv * 5.0 + vec2(uTime * 0.035, -uTime * 0.02));
          float alpha = radial * smoothstep(0.32, 0.78, n) * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }`
    });
    for (let layer = 0; layer < 4; layer++) {
      const mistPlane = new THREE.Mesh(new THREE.PlaneGeometry(240, 190), mistMat);
      mistPlane.rotation.x = -Math.PI / 2;
      mistPlane.position.set(14 + layer * 6, 0.85 + layer * 1.45, -42 - layer * 5);
      volGroup.add(mistPlane);
    }
    if(!integrated)scene.add(volGroup);

    // =========================================================================
    // 6. ALPHA-CUT FOLIAGE INSTANCING (TREES + BUSH TUFTS + DAPPLED SHADOWS)
    // =========================================================================
    // Build a 3-plane intersecting organic leaf-card canopy geometry
    function makeCrossedCanopyGeo() {
      const planes = [
        { rx: 0.15, ry: 0.0,             rz: 0.0,  py: 0.0,  s: 4.4 },
        { rx: -0.15, ry: Math.PI / 3,    rz: 0.1,  py: 0.35, s: 4.1 },
        { rx: 0.12, ry: 2 * Math.PI / 3, rz: -0.1, py: 0.20, s: 4.2 },
        { rx: Math.PI / 2.35, ry: 0.4,   rz: 0.0,  py: 0.85, s: 3.6 }
      ];
      const pos = [], norm = [], uv = [], idx = [];
      let vOff = 0;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3();
      planes.forEach(pl => {
        const g = new THREE.PlaneGeometry(pl.s, pl.s);
        e.set(pl.rx, pl.ry, pl.rz);
        q.setFromEuler(e);
        m4.compose(new THREE.Vector3(0, pl.py, 0), q, new THREE.Vector3(1, 1, 1));
        const pAttr = g.attributes.position, nAttr = g.attributes.normal, uAttr = g.attributes.uv;
        for (let i = 0; i < pAttr.count; i++) {
          v.fromBufferAttribute(pAttr, i).applyMatrix4(m4);
          n.fromBufferAttribute(nAttr, i).applyQuaternion(q);
          pos.push(v.x, v.y, v.z); norm.push(n.x, n.y, n.z);
          uv.push(uAttr.getX(i), uAttr.getY(i));
        }
        const gi = g.index;
        for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + vOff);
        vOff += pAttr.count;
      });
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      out.setIndex(idx);
      return out;
    }

    function makeCrossedBushGeo() {
      const pos = [], norm = [], uv = [], idx = [];
      let vOff = 0;
      [0, Math.PI / 3, 2 * Math.PI / 3].forEach(ry => {
        const g = new THREE.PlaneGeometry(1.75, 1.25);
        g.rotateY(ry); g.translate(0, 0.58, 0);
        const pA = g.attributes.position, nA = g.attributes.normal, uA = g.attributes.uv;
        for (let i = 0; i < pA.count; i++) {
          pos.push(pA.getX(i), pA.getY(i), pA.getZ(i));
          norm.push(nA.getX(i), nA.getY(i), nA.getZ(i));
          uv.push(uA.getX(i), uA.getY(i));
        }
        for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + vOff);
        vOff += pA.count;
      });
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      out.setIndex(idx);
      return out;
    }

    const leafTex = makeAlphaFoliageTex();
    const bushTex = makeAlphaBushTex();
    const barkTex = makeBarkTex();

    const treeCount = integrated?265:620;
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.30, 2.9, 6),
      new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.94 }),
      treeCount
    );
    trunkInst.castShadow = true; trunkInst.receiveShadow = true;

    const canopyMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02
    });
    const canopyInst = new THREE.InstancedMesh(makeCrossedCanopyGeo(), canopyMat, treeCount);
    canopyInst.castShadow = true; canopyInst.receiveShadow = true;
    // Alpha-cut depth material so shadows have crisp dappled leaf silhouettes!
    canopyInst.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: leafTex,
      alphaTest: 0.44
    });

    const dummy = new THREE.Object3D(), tCol = new THREE.Color();
    const foliageTints = [0x8eb86e, 0x76a85c, 0xa2c676, 0x679452, 0x9ab062];
    let placed = 0, tries = 0;
    while (placed < treeCount && tries < 6000) {
      tries++;
      const tx = (random() - 0.5) * (integrated?320:560), tz = (random() - 0.5) * (integrated?214:500);
      if (Math.hypot(tx - 16, tz + 44) < 30) continue;
      if (tx > -58 && tx < 70 && tz > 36 && (integrated||tz < 88)) continue;
      let tooClose = false;
      for (let k = 0; k < trackSamples2D.length; k += 2) {
        if (Math.hypot(tx - trackSamples2D[k][0], tz - trackSamples2D[k][2]) < 14.5) { tooClose = true; break; }
      }
      if (tooClose) continue;
      const ty = terrainHeightAt(tx, tz);
      const sc = 0.78 + random() * 0.95;
      dummy.position.set(tx, ty + 1.35 * sc, tz);
      dummy.rotation.set((random() - 0.5) * 0.08, random() * Math.PI * 2, (random() - 0.5) * 0.08);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(tx, ty + 3.85 * sc, tz);
      dummy.scale.set(sc * (0.95 + random() * 0.25), sc * (0.9 + random() * 0.25), sc * (0.95 + random() * 0.25));
      dummy.updateMatrix();
      canopyInst.setMatrixAt(placed, dummy.matrix);
      tCol.setHex(foliageTints[placed % foliageTints.length]);
      canopyInst.setColorAt(placed, tCol);
      placed++;
    }
    canopyInst.instanceColor.needsUpdate = true;
    scene.add(trunkInst, canopyInst);

    // 900 Alpha-Cut Instanced Roadside Grass & Shrub Tufts
    const bushCount = integrated?315:900;
    const bushInst = new THREE.InstancedMesh(
      makeCrossedBushGeo(),
      new THREE.MeshStandardMaterial({ map: bushTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85 }),
      bushCount
    );
    bushInst.receiveShadow = true;
    let bPlaced = 0, bTries = 0;
    while (bPlaced < bushCount && bTries < 7000) {
      bTries++;
      const bx = (random() - 0.5) * (integrated?320:340), bz = (random() - 0.5) * (integrated?214:260);
      if(integrated&&Math.abs(bx)<12&&bz>80)continue;
      if (Math.hypot(bx - 16, bz + 44) < 27) continue;
      if (bx > -56 && bx < 68 && bz > 38 && bz < 86) continue;
      let tooClose = false;
      for (let k = 0; k < trackSamples2D.length; k += 2) {
        if (Math.hypot(bx - trackSamples2D[k][0], bz - trackSamples2D[k][2]) < 9.2) { tooClose = true; break; }
      }
      if (tooClose) continue;
      const by = terrainHeightAt(bx, bz);
      const bsc = 0.65 + random() * 1.15;
      dummy.position.set(bx, by - 0.04, bz);
      dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.scale.setScalar(bsc);
      dummy.updateMatrix();
      bushInst.setMatrixAt(bPlaced, dummy.matrix);
      tCol.setHex(foliageTints[(bPlaced + 2) % foliageTints.length]);
      bushInst.setColorAt(bPlaced, tCol);
      bPlaced++;
    }
    bushInst.instanceColor.needsUpdate = true;
    scene.add(bushInst);

    let eyeGroup;
    if(!integrated){
    // =========================================================================
    // 7. WINDOW-LIT HIRAKHAND CITY 2.0 SKYLINE & HIRAKHAND EYE (BLOOM-LIT)
    // =========================================================================
    const skylineGroup = new THREE.Group();
    const winTex = makeWindowTex();
    const cityMat = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xffd58e, emissiveIntensity: 0.72, roughness: 0.4, metalness: 0.45 });
    nightEmissives.push(cityMat);

    const hiraTower = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.8, 48, 8), cityMat);
    hiraTower.position.set(-18, 25, -260);
    const hiraCrown = new THREE.Mesh(new THREE.OctahedronGeometry(5.6, 0), glassMat);
    hiraCrown.position.set(-18, 52, -260);

    eyeGroup = new THREE.Group();
    eyeGroup.position.set(44, 24, -252);
    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(15, 0.85, 8, 32), glassMat);
    eyeGroup.add(eyeRing);
    for (let s = 0; s < 12; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 30, 4), steelMat);
      spoke.rotation.z = (s / 12) * Math.PI;
      eyeGroup.add(spoke);
    }
    const eyeLegL = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.0, 26, 6), steelMat);
    eyeLegL.position.set(38, 12, -252); eyeLegL.rotation.z = -0.24;
    const eyeLegR = eyeLegL.clone(); eyeLegR.position.x = 50; eyeLegR.rotation.z = 0.24;
    skylineGroup.add(hiraTower, hiraCrown, eyeGroup, eyeLegL, eyeLegR);

    for (let i = 0; i < 34; i++) {
      const h = 10 + random() * 28;
      const b = new THREE.Mesh(new THREE.BoxGeometry(5.5 + random() * 6.5, h, 5.5 + random() * 6.5), cityMat);
      b.position.set(-175 + i * 10.6, h / 2 + 2, -250 - random() * 32);
      skylineGroup.add(b);
    }
    scene.add(skylineGroup);

    }
    // =========================================================================
    // 8. 6 UPGRADED 3D FORMULA 1 CARS (CONTACT SHADOWS + EMISSIVE RAIN LIGHTS)
    // =========================================================================
    const TEAMS = [
      { id: 1, name: "Koshal Apex",     code: "KSH", color: 0xdc2626, accent: 0xfef08a, tyre: 0xef4444, baseSpd: 0.0365 },
      { id: 2, name: "Mahanadi GP",     code: "MHN", color: 0x06b6d4, accent: 0xffffff, tyre: 0xfacc15, baseSpd: 0.0359 },
      { id: 3, name: "Hirakud Racing",  code: "HRK", color: 0xf59e0b, accent: 0x0f172a, tyre: 0xef4444, baseSpd: 0.0355 },
      { id: 4, name: "Sambalpuri F1",   code: "SBP", color: 0x8b5cf6, accent: 0xf8fafc, tyre: 0xf8fafc, baseSpd: 0.0351 },
      { id: 5, name: "Eastern Ghats",   code: "EGH", color: 0x10b981, accent: 0xffffff, tyre: 0xfacc15, baseSpd: 0.0347 },
      { id: 6, name: "Silver Koshal",   code: "SLV", color: 0x94a3b8, accent: 0x38bdf8, tyre: 0xef4444, baseSpd: 0.0343 }
    ];

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: makeSoftContactShadowTex(), transparent: true, depthWrite: false, opacity: 0.85
    });

    function buildF1Car(colorHex, accentHex, tyreRingHex) {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.18, metalness: 0.58 });
      const accMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.28, metalness: 0.35 });
      const carbonMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.48, metalness: 0.32 });
      const tyreMat = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.82 });
      const ringMat = new THREE.MeshBasicMaterial({ color: tyreRingHex });

      // Grounded soft contact shadow plane under car
      const cShad = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 4.4), contactShadowMat);
      cShad.rotation.x = -Math.PI / 2; cShad.position.set(0, 0.02, 0.35);

      const floor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.06, 2.55), carbonMat);
      floor.position.set(0, 0.14, 0.0); floor.castShadow = true;
      const tub = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 2.35), bodyMat);
      tub.position.set(0, 0.33, 0.12); tub.castShadow = true;
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.20, 1.45), bodyMat);
      nose.position.set(0, 0.26, 1.70);
      const podL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 1.50), bodyMat); podL.position.set(-0.48, 0.32, -0.05); podL.castShadow = true;
      const podR = podL.clone(); podR.position.x = 0.48;
      const fw = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.07, 0.44), accMat); fw.position.set(0, 0.16, 2.32);
      const rw = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.10, 0.38), accMat); rw.position.set(0, 0.86, -1.28);
      const epL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, 0.44), carbonMat); epL.position.set(-0.58, 0.62, -1.28);
      const epR = epL.clone(); epR.position.x = 0.58;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 6, 12, Math.PI), carbonMat);
      halo.rotation.x = Math.PI / 2; halo.position.set(0, 0.55, 0.26);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), accMat); helmet.position.set(0, 0.55, 0.05);
      const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.78), bodyMat); airbox.position.set(0, 0.65, -0.35);
      const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.08), new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
      rainLight.position.set(0, 0.36, -1.46);

      const wGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.32, 14); wGeo.rotateZ(Math.PI / 2);
      const rGeo = new THREE.TorusGeometry(0.20, 0.025, 6, 16); rGeo.rotateY(Math.PI / 2);
      [[-0.80, 0.27, 1.38], [0.80, 0.27, 1.38], [-0.84, 0.27, -0.96], [0.84, 0.27, -0.96]].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wGeo, tyreMat); w.position.set(wx, wy, wz); w.castShadow = true;
        const r = new THREE.Mesh(rGeo, ringMat); r.position.set(wx + (wx > 0 ? 0.165 : -0.165), wy, wz);
        g.add(w, r);
      });

      g.add(cShad, floor, tub, nose, podL, podR, fw, rw, epL, epR, halo, helmet, airbox, rainLight);
      g.scale.setScalar(1.38);
      return g;
    }

    const cars = TEAMS.map((t, idx) => {
      const mesh = buildF1Car(t.color, t.accent, t.tyre);
      scene.add(mesh);
      return { ...t, mesh, u: (0.04 - idx * 0.018 + 1) % 1, lane: (idx % 2 === 0 ? -0.78 : 0.78), laps: 1, kmh: 280, drs: false };
    });


    function drive(dt,state){
      cars.forEach((c, idx) => {
        const segIdx = Math.floor(c.u * SEGMENTS) % SEGMENTS;
        const curv = curvatures[segIdx];
        const cornerFactor = Math.max(0.36, 1.0 - curv * 18.0);
        const inDRS = (c.u < 0.14 || (c.u > 0.72 && c.u < 0.85)) && cornerFactor > 0.88;
        c.drs = inDRS;
        const spd = c.baseSpd * cornerFactor * (inDRS ? 1.12 : 1.0);
        c.kmh = Math.round(92 + cornerFactor * 208 + (inDRS ? 28 : 0));

        if (state.playing) {
          const prevU = c.u;
          c.u = (c.u + spd * dt * state.speedMult) % 1;
          if (c.u < prevU) c.laps++;
        }
        const p = trackCurve.getPointAt(c.u);
        const nextP = trackCurve.getPointAt((c.u + 0.004) % 1);
        const tan = new THREE.Vector3().subVectors(nextP, p).setY(0).normalize();
        const right = new THREE.Vector3(-tan.z, 0, tan.x);
        const lateral = c.lane * Math.cos(c.u * Math.PI * 6 + idx);
        c.mesh.position.set(p.x + right.x * lateral, p.y + 0.08, p.z + right.z * lateral);
        c.mesh.lookAt(nextP.x + right.x * lateral, nextP.y + 0.08, nextP.z + right.z * lateral);
      });
    }
    return {drive,cars,eyeGroup,trackCurve,volBeamUniforms,mistUniforms,waterUniforms,
      nightEmissives,floodLampMat,volGroup,lakeMesh,WATER_Y};
}

// On the north-west outskirts, outside the Saptapari Outer Ring, so the land inside the ring stays for the city.
// The horizontal scale matches the supplied centreline. The south gate's access road runs south-east to the
// ring road's service road.
const x=-4350,z=-3950, scale=5420/773.2244665217728;
const width=167*scale,depth=115*scale;
const gateR=Math.hypot(x,z+depth), toRing=(3480+41)/gateR;
export const entrance=[[x,z+depth],[x*toRing,(z+depth)*toRing]];
export function cutSite(ground){
  const {n,step,g,half}=ground,level=ground.h(x,z);
  ground.circuitLevel=level;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const d=Math.max(Math.abs(step*j-half-x)-width,Math.abs(step*i-half-z)-depth);
    if(d>160)continue;
    // Cut the land beneath the lake. The rim meets the existing terrain.
    const inset=THREE.MathUtils.smoothstep(-d,-1,67);
    g[i*n+j]=THREE.MathUtils.lerp(level-58*inset,g[i*n+j],THREE.MathUtils.smoothstep(d,46,160));
  }
}

export const circuit={
  id:'circuit',name:['Hirakhand International Circuit','ହୀରାଖଣ୍ଡ ଆନ୍ତର୍ଜାତୀୟ ରେସ୍ ଟ୍ରାକ୍'],
  short:['Circuit','ରେସ୍ ଟ୍ରାକ୍'],
  text:['The proposed 6.44 km course on the north-west outskirts climbs a chicane sequence, drops through a double hairpin to the lake and twists round a west loop over a crest. Follow six cars in the circuit viewer.',
    '୬.୪୪ କିମିର୍ ରେସ୍ ଟ୍ରାକ୍‌ନେ ୩୦ଟା ମୋଡ଼୍। ଛଅଟା ଗାଡ଼ିର୍ ଦଉଡ଼ ଦେଖୁନ୍।']
};

export function install(city){
  const y=city.ground.circuitLevel;
  const group=new THREE.Group();
  group.name=circuit.name[0];
  group.position.set(x,y+.27,z);group.scale.setScalar(scale);
  const {drive,nightEmissives,floodLampMat}=park(group,city.renderer,null,true);
  const gate=new THREE.Mesh(new THREE.BoxGeometry(3,.12,32),new THREE.MeshStandardMaterial({color:0x494b50}));
  gate.position.set(0,.29,99);group.add(gate);
  city.scene.add(group);
  city.inCircuit=(cx,cz,margin=0)=>Math.abs(cx-x)<width+margin&&Math.abs(cz-z)<depth+margin;
  const session={playing:true,speedMult:.44};
  city.movers.push(dt=>drive(dt,session));
  city.nightHooks.push(n=>{
    nightEmissives.forEach(m=>m.emissiveIntensity=.14+1.6*n);
    floodLampMat.color.setHex(n>.15?0xfff4cb:0x99abb7);
  });
  city.labels.push({id:circuit.id,name:circuit.name[0],or:circuit.name[1],text:circuit.text[0],
    p:[x,y+87,z],cam:[x+185,y+1360,z+1330]});
  city.circuitShot=L=>({id:circuit.id,name:circuit.name[L],sub:circuit.text[L],dur:16,fn:t=>{
    const f=t*t*(3-2*t),a=.28-.57*t;
    const k=THREE.MathUtils.clamp(1.4/city.camera.aspect,1,2.65);
    const zoom=THREE.MathUtils.lerp(k,Math.sqrt(k),f);
    const d=THREE.MathUtils.lerp(1380,464,f)*zoom;
    const focus=new THREE.Vector3(x,y+9,z+406*f);
    const p=new THREE.Vector3(x+Math.sin(a)*d,y+THREE.MathUtils.lerp(1710,310,f)*zoom,focus.z+Math.cos(a)*d);
    return {p,l:focus};
  }});
}

// Keep the original control panel isolated from the portal's type and spacing.
/* Compiled Tailwind CSS 3.4.17
MIT License

Copyright (c) Tailwind Labs, Inc.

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
const markup = "<style>*,:after,:before{--tw-border-spacing-x:0;--tw-border-spacing-y:0;--tw-translate-x:0;--tw-translate-y:0;--tw-rotate:0;--tw-skew-x:0;--tw-skew-y:0;--tw-scale-x:1;--tw-scale-y:1;--tw-pan-x: ;--tw-pan-y: ;--tw-pinch-zoom: ;--tw-scroll-snap-strictness:proximity;--tw-gradient-from-position: ;--tw-gradient-via-position: ;--tw-gradient-to-position: ;--tw-ordinal: ;--tw-slashed-zero: ;--tw-numeric-figure: ;--tw-numeric-spacing: ;--tw-numeric-fraction: ;--tw-ring-inset: ;--tw-ring-offset-width:0px;--tw-ring-offset-color:#fff;--tw-ring-color:rgba(59,130,246,.5);--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000;--tw-shadow:0 0 #0000;--tw-shadow-colored:0 0 #0000;--tw-blur: ;--tw-brightness: ;--tw-contrast: ;--tw-grayscale: ;--tw-hue-rotate: ;--tw-invert: ;--tw-saturate: ;--tw-sepia: ;--tw-drop-shadow: ;--tw-backdrop-blur: ;--tw-backdrop-brightness: ;--tw-backdrop-contrast: ;--tw-backdrop-grayscale: ;--tw-backdrop-hue-rotate: ;--tw-backdrop-invert: ;--tw-backdrop-opacity: ;--tw-backdrop-saturate: ;--tw-backdrop-sepia: ;--tw-contain-size: ;--tw-contain-layout: ;--tw-contain-paint: ;--tw-contain-style: }::backdrop{--tw-border-spacing-x:0;--tw-border-spacing-y:0;--tw-translate-x:0;--tw-translate-y:0;--tw-rotate:0;--tw-skew-x:0;--tw-skew-y:0;--tw-scale-x:1;--tw-scale-y:1;--tw-pan-x: ;--tw-pan-y: ;--tw-pinch-zoom: ;--tw-scroll-snap-strictness:proximity;--tw-gradient-from-position: ;--tw-gradient-via-position: ;--tw-gradient-to-position: ;--tw-ordinal: ;--tw-slashed-zero: ;--tw-numeric-figure: ;--tw-numeric-spacing: ;--tw-numeric-fraction: ;--tw-ring-inset: ;--tw-ring-offset-width:0px;--tw-ring-offset-color:#fff;--tw-ring-color:rgba(59,130,246,.5);--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000;--tw-shadow:0 0 #0000;--tw-shadow-colored:0 0 #0000;--tw-blur: ;--tw-brightness: ;--tw-contrast: ;--tw-grayscale: ;--tw-hue-rotate: ;--tw-invert: ;--tw-saturate: ;--tw-sepia: ;--tw-drop-shadow: ;--tw-backdrop-blur: ;--tw-backdrop-brightness: ;--tw-backdrop-contrast: ;--tw-backdrop-grayscale: ;--tw-backdrop-hue-rotate: ;--tw-backdrop-invert: ;--tw-backdrop-opacity: ;--tw-backdrop-saturate: ;--tw-backdrop-sepia: ;--tw-contain-size: ;--tw-contain-layout: ;--tw-contain-paint: ;--tw-contain-style: }/*! tailwindcss v3.4.17 | MIT License | https://tailwindcss.com*/*,:after,:before{box-sizing:border-box;border:0 solid #e5e7eb}:after,:before{--tw-content:\"\"}:host,html{line-height:1.5;-webkit-text-size-adjust:100%;-moz-tab-size:4;-o-tab-size:4;tab-size:4;font-family:ui-sans-serif,system-ui,sans-serif,Apple Color Emoji,Segoe UI Emoji,Segoe UI Symbol,Noto Color Emoji;font-feature-settings:normal;font-variation-settings:normal;-webkit-tap-highlight-color:transparent}body{margin:0;line-height:inherit}hr{height:0;color:inherit;border-top-width:1px}abbr:where([title]){-webkit-text-decoration:underline dotted;text-decoration:underline dotted}h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:inherit}b,strong{font-weight:bolder}code,kbd,pre,samp{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace;font-feature-settings:normal;font-variation-settings:normal;font-size:1em}small{font-size:80%}sub,sup{font-size:75%;line-height:0;position:relative;vertical-align:baseline}sub{bottom:-.25em}sup{top:-.5em}table{text-indent:0;border-color:inherit;border-collapse:collapse}button,input,optgroup,select,textarea{font-family:inherit;font-feature-settings:inherit;font-variation-settings:inherit;font-size:100%;font-weight:inherit;line-height:inherit;letter-spacing:inherit;color:inherit;margin:0;padding:0}button,select{text-transform:none}button,input:where([type=button]),input:where([type=reset]),input:where([type=submit]){-webkit-appearance:button;background-color:transparent;background-image:none}:-moz-focusring{outline:auto}:-moz-ui-invalid{box-shadow:none}progress{vertical-align:baseline}::-webkit-inner-spin-button,::-webkit-outer-spin-button{height:auto}[type=search]{-webkit-appearance:textfield;outline-offset:-2px}::-webkit-search-decoration{-webkit-appearance:none}::-webkit-file-upload-button{-webkit-appearance:button;font:inherit}summary{display:list-item}blockquote,dd,dl,figure,h1,h2,h3,h4,h5,h6,hr,p,pre{margin:0}fieldset{margin:0}fieldset,legend{padding:0}menu,ol,ul{list-style:none;margin:0;padding:0}dialog{padding:0}textarea{resize:vertical}input::-moz-placeholder,textarea::-moz-placeholder{opacity:1;color:#9ca3af}input::placeholder,textarea::placeholder{opacity:1;color:#9ca3af}[role=button],button{cursor:pointer}:disabled{cursor:default}audio,canvas,embed,iframe,img,object,svg,video{display:block;vertical-align:middle}img,video{max-width:100%;height:auto}[hidden]:where(:not([hidden=until-found])){display:none}.pointer-events-none{pointer-events:none}.visible{visibility:visible}.fixed{position:fixed}.absolute{position:absolute}.relative{position:relative}.bottom-20{bottom:5rem}.bottom-3{bottom:.75rem}.left-1\\/2{left:50%}.left-3{left:.75rem}.right-3{right:.75rem}.top-3{top:.75rem}.z-20{z-index:20}.z-30{z-index:30}.mb-1\\.5{margin-bottom:.375rem}.mb-2{margin-bottom:.5rem}.ml-1{margin-left:.25rem}.mr-1{margin-right:.25rem}.mt-0\\.5{margin-top:.125rem}.block{display:block}.inline-block{display:inline-block}.flex{display:flex}.grid{display:grid}.hidden{display:none}.h-2\\.5{height:.625rem}.h-3{height:.75rem}.h-36{height:9rem}.h-7{height:1.75rem}.h-full{height:100%}.w-1\\.5{width:.375rem}.w-3{width:.75rem}.w-36{width:9rem}.w-full{width:100%}.flex-1{flex:1 1 0%}.flex-shrink{flex-shrink:1}.-translate-x-1\\/2{--tw-translate-x:-50%;transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.resize{resize:both}.grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.grid-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.flex-col{flex-direction:column}.flex-wrap{flex-wrap:wrap}.items-center{align-items:center}.justify-between{justify-content:space-between}.gap-1\\.5{gap:.375rem}.gap-2{gap:.5rem}.gap-3{gap:.75rem}.gap-4{gap:1rem}.space-y-1>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.25rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.25rem*var(--tw-space-y-reverse))}.space-y-2>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.5rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.5rem*var(--tw-space-y-reverse))}.space-y-4>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(1rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(1rem*var(--tw-space-y-reverse))}.overflow-hidden{overflow:hidden}.overflow-y-auto{overflow-y:auto}.rounded{border-radius:.25rem}.rounded-full{border-radius:9999px}.rounded-lg{border-radius:.5rem}.rounded-sm{border-radius:.125rem}.rounded-xl{border-radius:.75rem}.border{border-width:1px}.border-b{border-bottom-width:1px}.border-r{border-right-width:1px}.border-t{border-top-width:1px}.border-amber-400{--tw-border-opacity:1;border-color:rgb(251 191 36/var(--tw-border-opacity,1))}.border-emerald-400{--tw-border-opacity:1;border-color:rgb(52 211 153/var(--tw-border-opacity,1))}.border-red-500{--tw-border-opacity:1;border-color:rgb(239 68 68/var(--tw-border-opacity,1))}.border-red-500\\/40{border-color:rgba(239,68,68,.4)}.border-slate-700{--tw-border-opacity:1;border-color:rgb(51 65 85/var(--tw-border-opacity,1))}.border-slate-700\\/80{border-color:rgba(51,65,85,.8)}.border-slate-800{--tw-border-opacity:1;border-color:rgb(30 41 59/var(--tw-border-opacity,1))}.border-slate-800\\/80{border-color:rgba(30,41,59,.8)}.bg-amber-500\\/20{background-color:rgba(245,158,11,.2)}.bg-emerald-500\\/20{background-color:rgba(16,185,129,.2)}.bg-emerald-600{--tw-bg-opacity:1;background-color:rgb(5 150 105/var(--tw-bg-opacity,1))}.bg-red-500{--tw-bg-opacity:1;background-color:rgb(239 68 68/var(--tw-bg-opacity,1))}.bg-red-500\\/20{background-color:rgba(239,68,68,.2)}.bg-red-600{--tw-bg-opacity:1;background-color:rgb(220 38 38/var(--tw-bg-opacity,1))}.bg-red-600\\/25{background-color:rgba(220,38,38,.25)}.bg-slate-800{--tw-bg-opacity:1;background-color:rgb(30 41 59/var(--tw-bg-opacity,1))}.bg-slate-900{--tw-bg-opacity:1;background-color:rgb(15 23 42/var(--tw-bg-opacity,1))}.bg-slate-900\\/90{background-color:rgba(15,23,42,.9)}.bg-slate-950{--tw-bg-opacity:1;background-color:rgb(2 6 23/var(--tw-bg-opacity,1))}.bg-slate-950\\/70{background-color:rgba(2,6,23,.7)}.bg-slate-950\\/85{background-color:rgba(2,6,23,.85)}.bg-slate-950\\/90{background-color:rgba(2,6,23,.9)}.bg-slate-950\\/95{background-color:rgba(2,6,23,.95)}.bg-gradient-to-r{background-image:linear-gradient(to right,var(--tw-gradient-stops))}.from-emerald-400{--tw-gradient-from:#34d399 var(--tw-gradient-from-position);--tw-gradient-to:rgba(52,211,153,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)}.from-red-950\\/60{--tw-gradient-from:rgba(69,10,10,.6) var(--tw-gradient-from-position);--tw-gradient-to:rgba(69,10,10,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)}.via-amber-400{--tw-gradient-to:rgba(251,191,36,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),#fbbf24 var(--tw-gradient-via-position),var(--tw-gradient-to)}.to-red-500{--tw-gradient-to:#ef4444 var(--tw-gradient-to-position)}.to-slate-950{--tw-gradient-to:#020617 var(--tw-gradient-to-position)}.p-2\\.5{padding:.625rem}.p-3{padding:.75rem}.p-3\\.5{padding:.875rem}.px-1\\.5{padding-left:.375rem;padding-right:.375rem}.px-2{padding-left:.5rem;padding-right:.5rem}.px-2\\.5{padding-left:.625rem;padding-right:.625rem}.px-3{padding-left:.75rem;padding-right:.75rem}.px-3\\.5{padding-left:.875rem;padding-right:.875rem}.px-4{padding-left:1rem;padding-right:1rem}.py-0\\.5{padding-top:.125rem;padding-bottom:.125rem}.py-1{padding-top:.25rem;padding-bottom:.25rem}.py-1\\.5{padding-top:.375rem;padding-bottom:.375rem}.py-2{padding-top:.5rem;padding-bottom:.5rem}.py-2\\.5{padding-top:.625rem;padding-bottom:.625rem}.py-3\\.5{padding-top:.875rem;padding-bottom:.875rem}.text-left{text-align:left}.text-right{text-align:right}.text-2xl{font-size:1.5rem;line-height:2rem}.text-\\[10px\\]{font-size:10px}.text-\\[11px\\]{font-size:11px}.text-base{font-size:1rem;line-height:1.5rem}.text-sm{font-size:.875rem;line-height:1.25rem}.text-xs{font-size:.75rem;line-height:1rem}.font-bold{font-weight:700}.font-extrabold{font-weight:800}.font-medium{font-weight:500}.font-normal{font-weight:400}.font-semibold{font-weight:600}.uppercase{text-transform:uppercase}.tracking-\\[0\\.2em\\]{letter-spacing:.2em}.tracking-tight{letter-spacing:-.025em}.tracking-wider{letter-spacing:.05em}.tracking-widest{letter-spacing:.1em}.text-amber-200{--tw-text-opacity:1;color:rgb(253 230 138/var(--tw-text-opacity,1))}.text-amber-300{--tw-text-opacity:1;color:rgb(252 211 77/var(--tw-text-opacity,1))}.text-emerald-200{--tw-text-opacity:1;color:rgb(167 243 208/var(--tw-text-opacity,1))}.text-emerald-300{--tw-text-opacity:1;color:rgb(110 231 183/var(--tw-text-opacity,1))}.text-emerald-400{--tw-text-opacity:1;color:rgb(52 211 153/var(--tw-text-opacity,1))}.text-red-200{--tw-text-opacity:1;color:rgb(254 202 202/var(--tw-text-opacity,1))}.text-red-300{--tw-text-opacity:1;color:rgb(252 165 165/var(--tw-text-opacity,1))}.text-red-400{--tw-text-opacity:1;color:rgb(248 113 113/var(--tw-text-opacity,1))}.text-sky-300{--tw-text-opacity:1;color:rgb(125 211 252/var(--tw-text-opacity,1))}.text-slate-200{--tw-text-opacity:1;color:rgb(226 232 240/var(--tw-text-opacity,1))}.text-slate-300{--tw-text-opacity:1;color:rgb(203 213 225/var(--tw-text-opacity,1))}.text-slate-400{--tw-text-opacity:1;color:rgb(148 163 184/var(--tw-text-opacity,1))}.text-slate-500{--tw-text-opacity:1;color:rgb(100 116 139/var(--tw-text-opacity,1))}.text-white{--tw-text-opacity:1;color:rgb(255 255 255/var(--tw-text-opacity,1))}.shadow{--tw-shadow:0 1px 3px 0 rgba(0,0,0,.1),0 1px 2px -1px rgba(0,0,0,.1);--tw-shadow-colored:0 1px 3px 0 var(--tw-shadow-color),0 1px 2px -1px var(--tw-shadow-color)}.shadow,.shadow-2xl{box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.shadow-2xl{--tw-shadow:0 25px 50px -12px rgba(0,0,0,.25);--tw-shadow-colored:0 25px 50px -12px var(--tw-shadow-color)}.shadow-lg{--tw-shadow:0 10px 15px -3px rgba(0,0,0,.1),0 4px 6px -4px rgba(0,0,0,.1);--tw-shadow-colored:0 10px 15px -3px var(--tw-shadow-color),0 4px 6px -4px var(--tw-shadow-color)}.shadow-lg,.shadow-xl{box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.shadow-xl{--tw-shadow:0 20px 25px -5px rgba(0,0,0,.1),0 8px 10px -6px rgba(0,0,0,.1);--tw-shadow-colored:0 20px 25px -5px var(--tw-shadow-color),0 8px 10px -6px var(--tw-shadow-color)}.backdrop-blur{--tw-backdrop-blur:blur(8px)}.backdrop-blur,.backdrop-blur-md{-webkit-backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia);backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia)}.backdrop-blur-md{--tw-backdrop-blur:blur(12px)}.transition{transition-property:color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform,filter,-webkit-backdrop-filter;transition-property:color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform,filter,backdrop-filter;transition-property:color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform,filter,backdrop-filter,-webkit-backdrop-filter;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.transition-all{transition-property:all;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.duration-75{transition-duration:75ms}.hover\\:border-slate-500:hover{--tw-border-opacity:1;border-color:rgb(100 116 139/var(--tw-border-opacity,1))}.hover\\:bg-red-500:hover{--tw-bg-opacity:1;background-color:rgb(239 68 68/var(--tw-bg-opacity,1))}.hover\\:bg-slate-700:hover{--tw-bg-opacity:1;background-color:rgb(51 65 85/var(--tw-bg-opacity,1))}.hover\\:bg-slate-800:hover{--tw-bg-opacity:1;background-color:rgb(30 41 59/var(--tw-bg-opacity,1))}.hover\\:bg-slate-900:hover{--tw-bg-opacity:1;background-color:rgb(15 23 42/var(--tw-bg-opacity,1))}@media (min-width:640px){.sm\\:flex{display:flex}}\n    :host {\n      margin: 0; padding: 0; width: 100%; height: 100%;\n      overflow: hidden; background: #090d16; color: #f8fafc;\n      font-family: DM, system-ui, -apple-system, sans-serif;\n      user-select: none;\n    }\n    .font-mono-f1 { font-family: ui-monospace, ui-monospace, monospace; }\n    #app-shell {\n      position:absolute; inset:0; display:flex; width:100%; height:100%;\n      overflow: hidden; background: #090d16;\n    }\n    #sidebar {\n      width: 300px; max-width: 85vw; height: 100%; flex-shrink: 0;\n    }\n    @media (max-width: 900px) {\n      #sidebar { position: absolute; top: 0; left: 0; bottom: 0; z-index: 40; }\n    }\n    #viewport-wrap {\n      position: relative; flex: 1 1 auto; min-width: 0; min-height: 0;\n      width: 100%; height: 100%; overflow: hidden;\n    }\n    #gl-canvas { display: block; width: 100%; height: 100%; cursor: grab; }\n    #gl-canvas.dragging { cursor: grabbing; }\n    .f1-scroll::-webkit-scrollbar { width: 5px; }\n    .f1-scroll::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.35); border-radius: 4px; }\n:host{display:block;position:relative;isolation:isolate;container-type:inline-size;line-height:1.42}\nbutton:focus-visible{outline:2px solid #ffdf8e;outline-offset:1px}\n#gl-canvas{touch-action:none}\n#closeSidebar{display:none}\n#sidebar.hidden{display:none}\n#viewport-wrap{container-type:inline-size}\n@container(max-width:900px){\n  #sidebar{position:absolute;left:0;top:0;bottom:0;z-index:40;width:min(310px,100cqw);max-width:100cqw}\n  #closeSidebar{position:absolute;top:6px;right:6px;width:30px;height:30px;font-size:22px;display:block;color:white;line-height:28px}\n  #sidebar>div:first-of-type{padding-right:40px}\n}\n@container(max-width:600px){\n .gpHud{padding:9px;gap:4px;justify-content:center}\n .gpHud>div:first-child{gap:6px;flex-wrap:wrap;justify-content:center}\n .gpHud>div:nth-child(2){display:none}\n .gpBadge{display:none}\n #tel-drs{padding:4px;font-size:10px}\n}\n@container(max-width:430px){\n .gpHud>div>div:first-child{display:none}\n .gpHud>div{font-size:11px}\n #tel-speed{font-size:18px}\n}\n\n</style>  <div id=\"app-shell\">\n    <!-- Left F1 Circuit Control Panel -->\n    <aside id=\"sidebar\" class=\"z-30 flex flex-col bg-slate-950/95 backdrop-blur-md border-r border-slate-800\">\n      <button id=\"closeSidebar\" aria-label=\"Close controls\">×</button>\n      <div class=\"px-4 py-3.5 border-b border-slate-800 bg-gradient-to-r from-red-950/60 to-slate-950\">\n        <div class=\"flex items-center justify-between\">\n          <span class=\"text-[10px] font-extrabold tracking-[0.2em] uppercase text-red-400\">Grade 1 circuit concept</span>\n          <span class=\"text-[10px] font-mono-f1 px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40\">6.44 KM</span>\n        </div>\n        <h2 class=\"text-base font-extrabold tracking-tight text-white mt-0.5\">Hirakhand International Circuit</h2>\n        <p class=\"text-[11px] text-slate-400\">Outskirts of Hirakhand City · 30 Turns · 2 DRS Zones</p>\n      </div>\n\n      <div class=\"flex-1 overflow-y-auto f1-scroll p-3.5 space-y-4\">\n        <!-- Camera Modes -->\n        <div>\n          <div class=\"text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2\">Camera Mode</div>\n          <div class=\"grid grid-cols-2 gap-1.5\">\n            <button data-cam=\"orbit\" class=\"cam-btn px-2.5 py-2 rounded-lg text-xs font-semibold border text-left transition bg-red-600/25 border-red-500 text-red-200\">\n              <div>Free 3D Orbit</div>\n              <div class=\"text-[10px] text-slate-400 font-normal\">Drag &amp; Zoom</div>\n            </button>\n            <button data-cam=\"onboard\" class=\"cam-btn px-2.5 py-2 rounded-lg text-xs font-semibold border text-left transition bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500\">\n              <div>F1 Onboard</div>\n              <div class=\"text-[10px] text-slate-400 font-normal\">Halo T-Cam</div>\n            </button>\n            <button data-cam=\"heli\" class=\"cam-btn px-2.5 py-2 rounded-lg text-xs font-semibold border text-left transition bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500\">\n              <div>TV Helicopter</div>\n              <div class=\"text-[10px] text-slate-400 font-normal\">Aerial Track</div>\n            </button>\n            <button data-cam=\"grandstand\" class=\"cam-btn px-2.5 py-2 rounded-lg text-xs font-semibold border text-left transition bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500\">\n              <div>Main Stand</div>\n              <div class=\"text-[10px] text-slate-400 font-normal\">Pit Straight</div>\n            </button>\n          </div>\n        </div>\n\n        <!-- Time of Day / Lighting -->\n        <div>\n          <div class=\"text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2\">Session Lighting</div>\n          <div class=\"grid grid-cols-3 gap-1.5\">\n            <button data-tod=\"day\" class=\"tod-btn py-1.5 rounded-lg text-xs font-semibold border bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500 transition\">Day</button>\n            <button data-tod=\"sunset\" class=\"tod-btn py-1.5 rounded-lg text-xs font-semibold border bg-amber-500/20 border-amber-400 text-amber-200 transition\">Sunset</button>\n            <button data-tod=\"night\" class=\"tod-btn py-1.5 rounded-lg text-xs font-semibold border bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500 transition\">Night GP</button>\n          </div>\n        </div>\n\n        <!-- Realism Pipeline Toggles -->\n        <div>\n          <div class=\"text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2\">Graphics Pipeline</div>\n          <div class=\"grid grid-cols-2 gap-1.5\">\n            <button data-fx=\"bloom\" class=\"fx-btn px-2 py-1.5 rounded-lg text-[11px] font-semibold border bg-emerald-500/20 border-emerald-400 text-emerald-200 transition\">✦ Emissive Bloom</button>\n            <button data-fx=\"reflection\" class=\"fx-btn px-2 py-1.5 rounded-lg text-[11px] font-semibold border bg-emerald-500/20 border-emerald-400 text-emerald-200 transition\">◈ Planar Refl.</button>\n            <button data-fx=\"volfog\" class=\"fx-btn px-2 py-1.5 rounded-lg text-[11px] font-semibold border bg-emerald-500/20 border-emerald-400 text-emerald-200 transition\">☁ Volumetric Fog</button>\n            <button data-fx=\"shadows\" class=\"fx-btn px-2 py-1.5 rounded-lg text-[11px] font-semibold border bg-emerald-500/20 border-emerald-400 text-emerald-200 transition\">◐ Soft Shadows</button>\n          </div>\n        </div>\n\n        <!-- Live Track Minimap -->\n        <div class=\"p-2.5 rounded-xl bg-slate-900/90 border border-slate-800\">\n          <div class=\"flex items-center justify-between mb-1.5\">\n            <span class=\"text-[10px] font-bold uppercase tracking-wider text-slate-400\">Live Circuit Radar</span>\n            <span class=\"text-[10px] font-mono-f1 text-emerald-400\">● GREEN FLAG</span>\n          </div>\n          <canvas id=\"minimap-canvas\" width=\"248\" height=\"156\" class=\"w-full h-36 rounded-lg bg-slate-950/90 border border-slate-800/80\"></canvas>\n        </div>\n\n        <!-- Jump to Circuit Sectors -->\n        <div>\n          <div class=\"text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2\">Inspect Track Sectors</div>\n          <div class=\"flex flex-wrap gap-1.5\">\n            <button data-spot=\"start\" class=\"spot-btn px-2 py-1 rounded text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200\">Start / Paddock</button>\n            <button data-spot=\"t1\" class=\"spot-btn px-2 py-1 rounded text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200\">T1–T2 Crest</button>\n            <button data-spot=\"esses\" class=\"spot-btn px-2 py-1 rounded text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200\">Saptapari Esses</button>\n            <button data-spot=\"lake\" class=\"spot-btn px-2 py-1 rounded text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200\">Lakeside Hairpin</button>\n            <button data-spot=\"back\" class=\"spot-btn px-2 py-1 rounded text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200\">Hirakhand Straight</button>\n            <button data-spot=\"skyline\" class=\"spot-btn px-2 py-1 rounded text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200\">City Skyline View</button>\n          </div>\n        </div>\n\n        <!-- Live Timing Tower -->\n        <div class=\"p-2.5 rounded-xl bg-slate-900/90 border border-slate-800\">\n          <div class=\"flex items-center justify-between mb-2\">\n            <span class=\"text-[10px] font-bold uppercase tracking-wider text-slate-400\">Live Grid (6 Cars)</span>\n            <span id=\"hud-lap\" class=\"text-[10px] font-mono-f1 text-slate-300\">LAP 1 / 57</span>\n          </div>\n          <div id=\"timing-list\" class=\"space-y-1 text-[11px] font-mono-f1\"></div>\n        </div>\n      </div>\n\n      <!-- Bottom Playback & 4K Export -->\n      <div class=\"p-3 border-t border-slate-800 bg-slate-950 space-y-2\">\n        <div class=\"grid grid-cols-3 gap-1.5\">\n          <button id=\"btn-play\" class=\"py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white transition\">⏸ Pause</button>\n          <button id=\"btn-speed\" class=\"py-1.5 rounded-lg text-xs font-mono-f1 font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 transition\">1.0× Spd</button>\n          <button id=\"btn-export-4k\" class=\"py-1.5 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-500 text-white transition\">⬇ 4K PNG</button>\n        </div>\n      </div>\n    </aside>\n\n    <!-- Main 3D Viewport -->\n    <main id=\"viewport-wrap\">\n      <canvas id=\"gl-canvas\"></canvas>\n\n      <div class=\"absolute top-3 left-3 z-20 flex items-center gap-2\">\n        <button id=\"btn-toggle-sidebar\" class=\"px-3 py-2 rounded-lg bg-slate-950/85 hover:bg-slate-900 backdrop-blur border border-slate-700 text-xs font-bold text-white shadow-lg\">\n          ☰ Circuit Controls\n        </button>\n      </div>\n\n      <div class=\"gpBadge absolute top-3 right-3 z-20 px-3.5 py-2 rounded-xl bg-slate-950/85 backdrop-blur border border-slate-700/80 shadow-lg text-right pointer-events-none\">\n        <div class=\"text-[10px] font-bold uppercase tracking-widest text-red-400\">Hirakhand GP · Simulation</div>\n        <div class=\"text-[11px] font-mono-f1 text-slate-200\">Northwest Hirakhand · 6.44 km</div>\n      </div>\n\n      <!-- Bottom Live F1 Car #1 Telemetry Bar -->\n      <div class=\"gpHud absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-950/90 backdrop-blur-md border border-slate-800 shadow-2xl pointer-events-none\">\n        <div class=\"flex items-center gap-4\">\n          <div class=\"flex items-center gap-2\">\n            <span class=\"w-1.5 h-7 rounded-full bg-red-500 inline-block\"></span>\n            <div>\n              <div class=\"text-[10px] uppercase tracking-wider text-slate-400 font-bold\">Koshal Apex</div>\n              <div class=\"text-xs font-bold text-white\">CAR #01 Telemetry</div>\n            </div>\n          </div>\n          <div class=\"font-mono-f1\">\n            <span id=\"tel-speed\" class=\"text-2xl font-extrabold text-white\">298</span>\n            <span class=\"text-[10px] text-slate-400 ml-1\">KM/H</span>\n          </div>\n          <div class=\"px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono-f1 text-xs\">\n            <span class=\"text-slate-400 mr-1\">GEAR</span><strong id=\"tel-gear\" class=\"text-amber-300 text-sm\">7</strong>\n          </div>\n          <div id=\"tel-drs\" class=\"px-2.5 py-1 rounded text-[11px] font-mono-f1 font-extrabold border bg-emerald-500/20 border-emerald-400 text-emerald-300\">\n            DRS OPEN\n          </div>\n        </div>\n        <div class=\"hidden sm:flex items-center gap-3\">\n          <div class=\"w-36 h-2.5 rounded-full bg-slate-800 overflow-hidden border border-slate-700\">\n            <div id=\"tel-rpm\" class=\"h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all duration-75\" style=\"width:82%\"></div>\n          </div>\n          <span id=\"tel-sector\" class=\"text-[11px] font-mono-f1 text-sky-300 font-bold\">SECTOR 1</span>\n        </div>\n      </div>\n\n      <div id=\"toast\" class=\"hidden absolute bottom-20 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold shadow-xl\"></div>\n    </main>\n  </div>\n";

export function mountCircuit(host) {
    const ui=host.attachShadow({mode:'open'});
    ui.innerHTML=markup;
    let raf=0,disposed=false,visible=true;
    // =========================================================================
    // 1. STATE, RENDERER (PCF SOFT SHADOWS) & POST-PROCESSING BLOOM PIPELINE
    // =========================================================================
    const state = {
      camMode: 'orbit',
      tod: 'sunset',
      playing: true,
      speedMult: 1.0,
      sidebarOpen: host.clientWidth >= 900,
      fx: {
        bloom: host.clientWidth>650,
        reflection: host.clientWidth>650,
        volfog: true,
        shadows: host.clientWidth>650
      }
    };
    if (!state.sidebarOpen) ui.getElementById('sidebar').classList.add('hidden');

    const canvas = ui.getElementById('gl-canvas');
    const wrap = ui.getElementById('viewport-wrap');
    const initW = Math.max(1, wrap.clientWidth || window.innerWidth || 900);
    const initH = Math.max(320, wrap.clientHeight || window.innerHeight || 600);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(initW, initH, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.NoToneMapping; // ACES Filmic applied in final bloom composite pass

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x3a2e45, 0.00095);

    const camera = new THREE.PerspectiveCamera(44, initW / initH, 0.25, 2200);
    const reflectCamera = new THREE.PerspectiveCamera(44, initW / initH, 0.25, 2200);

    // Multi-Pass Emissive Bloom + ACES Tone-Mapping Pipeline (Zero External Scripts)
    const rtOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat };
    let sceneRT = new THREE.WebGLRenderTarget(initW, initH, rtOpts);
    let bloomRT1 = new THREE.WebGLRenderTarget(Math.max(128, Math.floor(initW / 2)), Math.max(128, Math.floor(initH / 2)), rtOpts);
    let bloomRT2 = new THREE.WebGLRenderTarget(Math.max(128, Math.floor(initW / 2)), Math.max(128, Math.floor(initH / 2)), rtOpts);
    const reflectRT = new THREE.WebGLRenderTarget(512, 512, rtOpts);

    const postScene = new THREE.Scene();
    const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const postQuadGeo = new THREE.PlaneGeometry(2, 2);

    const brightPassMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.68 },
        uSoftKnee: { value: 0.35 }
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uThreshold, uSoftKnee;
        varying vec2 vUv;
        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float knee = uThreshold * uSoftKnee + 0.0001;
          float soft = clamp(lum - uThreshold + knee, 0.0, 2.0 * knee);
          soft = (soft * soft) / (4.0 * knee);
          float contrib = max(soft, lum - uThreshold) / max(lum, 0.0001);
          gl_FragColor = vec4(col * max(contrib, 0.0), 1.0);
        }`
    });

    const blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1 / initW, 1 / initH) },
        uDir: { value: new THREE.Vector2(1, 0) }
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 uTexel, uDir;
        varying vec2 vUv;
        void main() {
          vec2 stepUV = uDir * uTexel * 2.2;
          vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
          sum += texture2D(tDiffuse, vUv + stepUV * 1.0).rgb * 0.1945946;
          sum += texture2D(tDiffuse, vUv - stepUV * 1.0).rgb * 0.1945946;
          sum += texture2D(tDiffuse, vUv + stepUV * 2.0).rgb * 0.1216216;
          sum += texture2D(tDiffuse, vUv - stepUV * 2.0).rgb * 0.1216216;
          sum += texture2D(tDiffuse, vUv + stepUV * 3.0).rgb * 0.054054;
          sum += texture2D(tDiffuse, vUv - stepUV * 3.0).rgb * 0.054054;
          sum += texture2D(tDiffuse, vUv + stepUV * 4.0).rgb * 0.016216;
          sum += texture2D(tDiffuse, vUv - stepUV * 4.0).rgb * 0.016216;
          gl_FragColor = vec4(sum, 1.0);
        }`
    });

    const compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uBloomStrength: { value: 0.72 },
        uExposure: { value: 1.15 }
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tScene, tBloom;
        uniform float uBloomStrength, uExposure;
        varying vec2 vUv;
        vec3 aces(vec3 x) {
          return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
        }
        void main() {
          vec3 col = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloomStrength;
          col = aces(col * uExposure);
          float vig = 1.0 - dot((vUv - 0.5) * 1.12, (vUv - 0.5) * 1.12) * 0.22;
          gl_FragColor = vec4(col * vig, 1.0);
          #include <colorspace_fragment>
        }`
    });

    const postQuad = new THREE.Mesh(postQuadGeo, compositeMat);
    postScene.add(postQuad);

    // =========================================================================
    // 2. PROCEDURAL ATMOSPHERIC SKY DOME + VOLUMETRIC HORIZON HAZE
    // =========================================================================
    const skyUniforms = {
      topColor:    { value: new THREE.Color(0x14203e) },
      midColor:    { value: new THREE.Color(0x704560) },
      horColor:    { value: new THREE.Color(0xf6a056) },
      sunDir:      { value: new THREE.Vector3(0.65, 0.22, -0.72).normalize() },
      sunColor:    { value: new THREE.Color(0xffe4a8) },
      starAmt:     { value: 0.15 },
      hazeAmt:     { value: 0.45 }
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform vec3 topColor, midColor, horColor, sunDir, sunColor;
        uniform float starAmt, hazeAmt;
        varying vec3 vWorldPos;
        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1); p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        void main() {
          vec3 d = normalize(vWorldPos);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horColor, midColor, smoothstep(0.0, 0.26, h));
          col = mix(col, topColor, smoothstep(0.22, 0.85, h));
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * pow(sd, 10.0) * (0.45 + hazeAmt * 0.35);
          col += vec3(1.0, 0.98, 0.92) * smoothstep(0.9984, 0.9996, sd) * 2.8;
          // Volumetric horizon scattering band
          col = mix(col, horColor * 1.08, exp(-h * 9.0) * hazeAmt * 0.45);
          if (starAmt > 0.01 && h > 0.1) {
            float st = hash(floor(d * 240.0));
            if (st > 0.996) col += vec3(0.85, 0.92, 1.0) * starAmt * smoothstep(0.1, 0.45, h);
          }
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(950, 32, 20), skyMat));

    // Lighting with 2048x2048 Real-Time Soft Shadows (PCFSoft + Soft Penumbra Radius)
    const hemiLight = new THREE.HemisphereLight(0xffdcb8, 0x26382b, 0.82);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffb56b, 1.72);
    sunLight.position.set(175, 68, -155);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.radius = 3.5;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 520;
    const sc = 175;
    sunLight.shadow.camera.left = -sc; sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;   sunLight.shadow.camera.bottom = -sc;
    sunLight.shadow.bias = -0.00045;
    sunLight.shadow.normalBias = 0.04;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.67);
    fillLight.position.set(-140, 75, 130);
    scene.add(fillLight);

    const { drive,cars,eyeGroup,trackCurve,volBeamUniforms,mistUniforms,waterUniforms,
      nightEmissives,floodLampMat,volGroup,lakeMesh,WATER_Y }=park(scene,renderer,reflectRT,false,skyUniforms);
    // =========================================================================
    // 9. CAMERA CONTROLLER, LIGHTING MODES, PIPELINE TOGGLES & UI HANDLERS
    // =========================================================================
    // Fit the entire lap before visitors move to one of the trackside cameras.
    const overviewRadius=()=>Math.min(690,Math.max(326,40+410/camera.aspect));
    const camState = {
      target: new THREE.Vector3(0,1,8),
      goalTarget: new THREE.Vector3(0,1,8),
      theta: .23, goalTheta: .23,
      phi: .8, goalPhi: .8,
      radius: overviewRadius(), goalRadius: overviewRadius()
    };
    let overview=true;
    const pointers=new Map();
    function pinchDistance(){
      const [a,b]=pointers.values();
      return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
    }

    let isDrag = false, dragMode = 'orbit', lx = 0, ly = 0;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      if (state.camMode !== 'orbit') setCamMode('orbit');
      overview=false;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      isDrag = true; dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
      lx = e.clientX; ly = e.clientY;
      canvas.classList.add('dragging'); canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!isDrag||!pointers.has(e.pointerId))return;
      const before=pinchDistance();
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pointers.size>1){
        const after=pinchDistance();
        if(before&&after)camState.goalRadius=THREE.MathUtils.clamp(camState.goalRadius*before/after,20,740);
        return;
      }
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      if (dragMode === 'orbit') {
        camState.goalTheta -= dx * 0.006;
        camState.goalPhi = Math.max(0.12, Math.min(1.46, camState.goalPhi - dy * 0.006));
      } else {
        const ps = camState.radius * 0.0014;
        const fwd = new THREE.Vector3(-Math.sin(camState.theta), 0, -Math.cos(camState.theta));
        const rgt = new THREE.Vector3(Math.cos(camState.theta), 0, -Math.sin(camState.theta));
        camState.goalTarget.addScaledVector(rgt, -dx * ps).addScaledVector(fwd, dy * ps);
      }
    });
    function release(e){
      pointers.delete(e.pointerId);
      isDrag=pointers.size>0;
      if(isDrag){const p=pointers.values().next().value;lx=p.x;ly=p.y}
      else canvas.classList.remove('dragging');
    }
    canvas.addEventListener('pointerup',release);
    canvas.addEventListener('pointercancel',release);
    canvas.addEventListener('lostpointercapture',release);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      if (state.camMode !== 'orbit') setCamMode('orbit');
      overview=false;
      camState.goalRadius = Math.max(20, Math.min(740, camState.goalRadius * (1 + Math.sign(e.deltaY) * 0.11)));
    }, { passive: false });

    function applyTimeOfDay(tod) {
      state.tod = tod;
      ui.querySelectorAll('.tod-btn').forEach(b => {
        const active = b.dataset.tod === tod;
        b.className = `tod-btn py-1.5 rounded-lg text-xs font-semibold border transition ${
          active ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
        }`;
      });
      if (tod === 'day') {
        skyUniforms.topColor.value.setHex(0x2563eb); skyUniforms.midColor.value.setHex(0x60a5fa); skyUniforms.horColor.value.setHex(0xdbeafe);
        skyUniforms.sunDir.value.set(0.55, 0.72, -0.42).normalize(); skyUniforms.sunColor.value.setHex(0xfffbeb); skyUniforms.starAmt.value = 0.0; skyUniforms.hazeAmt.value = 0.25;
        scene.fog.color.setHex(0xbfd8f5); scene.fog.density = state.fx.volfog ? 0.00075 : 0.00018;
        hemiLight.color.setHex(0xe0f2fe); hemiLight.groundColor.setHex(0x4b6b42); hemiLight.intensity = 1.0;
        sunLight.color.setHex(0xfffbeb); sunLight.intensity = 1.60; sunLight.position.set(140, 185, -105);
        nightEmissives.forEach(m => m.emissiveIntensity = 0.12);
        floodLampMat.color.setHex(0x94a3b8);
        volBeamUniforms.uOpacity.value = 0.02;
        mistUniforms.uColor.value.setHex(0xdbeafe); mistUniforms.uOpacity.value = 0.14;
        waterUniforms.uSunColor.value.setHex(0xfffbeb); waterUniforms.uDeepColor.value.setHex(0x0b4c6b);
        brightPassMat.uniforms.uThreshold.value = 0.80;
        compositeMat.uniforms.uBloomStrength.value = 0.42;
      } else if (tod === 'sunset') {
        skyUniforms.topColor.value.setHex(0x14203e); skyUniforms.midColor.value.setHex(0x704560); skyUniforms.horColor.value.setHex(0xf6a056);
        skyUniforms.sunDir.value.set(0.65, 0.22, -0.72).normalize(); skyUniforms.sunColor.value.setHex(0xffe4a8); skyUniforms.starAmt.value = 0.15; skyUniforms.hazeAmt.value = 0.55;
        scene.fog.color.setHex(0x47384d); scene.fog.density = state.fx.volfog ? 0.00095 : 0.00022;
        hemiLight.color.setHex(0xffd4a3); hemiLight.groundColor.setHex(0x26342a); hemiLight.intensity = 0.85;
        sunLight.color.setHex(0xffa458); sunLight.intensity = 1.75; sunLight.position.set(175, 68, -155);
        nightEmissives.forEach(m => m.emissiveIntensity = 0.72);
        floodLampMat.color.setHex(0xfff5c2);
        volBeamUniforms.uColor.value.setHex(0xffe9b5); volBeamUniforms.uOpacity.value = 0.13;
        mistUniforms.uColor.value.setHex(0xd4a498); mistUniforms.uOpacity.value = 0.15;
        waterUniforms.uSunColor.value.setHex(0xffd894); waterUniforms.uDeepColor.value.setHex(0x092a3d);
        brightPassMat.uniforms.uThreshold.value = 0.66;
        compositeMat.uniforms.uBloomStrength.value = 0.72;
      } else {
        skyUniforms.topColor.value.setHex(0x030712); skyUniforms.midColor.value.setHex(0x0b132b); skyUniforms.horColor.value.setHex(0x1e293b);
        skyUniforms.sunDir.value.set(0.0, -0.5, -0.8).normalize(); skyUniforms.sunColor.value.setHex(0x1e293b); skyUniforms.starAmt.value = 0.95; skyUniforms.hazeAmt.value = 0.35;
        scene.fog.color.setHex(0x090f1d); scene.fog.density = state.fx.volfog ? 0.0012 : 0.00028;
        hemiLight.color.setHex(0x3b4d6b); hemiLight.groundColor.setHex(0x0f172a); hemiLight.intensity = 0.85;
        sunLight.color.setHex(0xe0f2fe); sunLight.intensity = 1.22; sunLight.position.set(15, 165, 25);
        nightEmissives.forEach(m => m.emissiveIntensity = 1.65);
        floodLampMat.color.setHex(0xffffff);
        volBeamUniforms.uColor.value.setHex(0xdbf0ff); volBeamUniforms.uOpacity.value = 0.24;
        mistUniforms.uColor.value.setHex(0x334b6e); mistUniforms.uOpacity.value = 0.26;
        waterUniforms.uSunColor.value.setHex(0x93c5fd); waterUniforms.uDeepColor.value.setHex(0x041322);
        brightPassMat.uniforms.uThreshold.value = 0.54;
        compositeMat.uniforms.uBloomStrength.value = 1.05;
      }
      // Restore ambient fill for physically based lighting in Three r170.
      hemiLight.intensity*=1.62;
      sunLight.intensity*=1.34;
    }
    applyTimeOfDay('sunset');
    syncFxUI();

    function syncFxUI() {
      ui.querySelectorAll('.fx-btn').forEach(b => {
        const on = state.fx[b.dataset.fx];
        b.className = `fx-btn px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
          on ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200' : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500'
        }`;
      });
      volGroup.visible = state.fx.volfog;
      waterUniforms.uReflAmt.value = state.fx.reflection ? 1.0 : 0.0;
      sunLight.castShadow = state.fx.shadows;
      renderer.shadowMap.enabled = state.fx.shadows;
      applyTimeOfDay(state.tod);
    }
    ui.querySelectorAll('.fx-btn').forEach(b => {
      b.addEventListener('click', () => {
        state.fx[b.dataset.fx] = !state.fx[b.dataset.fx];
        syncFxUI();
      });
    });

    function setCamMode(mode) {
      state.camMode = mode;
      ui.querySelectorAll('.cam-btn').forEach(b => {
        const active = b.dataset.cam === mode;
        b.className = `cam-btn px-2.5 py-2 rounded-lg text-xs font-semibold border text-left transition ${
          active ? 'bg-red-600/25 border-red-500 text-red-200' : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
        }`;
      });
    }
    ui.querySelectorAll('.cam-btn').forEach(b=>b.addEventListener('click',()=>{
      setCamMode(b.dataset.cam);
      overview=state.camMode==='orbit';
      if(overview){
        camState.goalTarget.set(0,1,8);
        camState.goalPhi=.8;camState.goalTheta=.23;camState.goalRadius=overviewRadius();
      }
    }));
    ui.querySelectorAll('.tod-btn').forEach(b => b.addEventListener('click', () => applyTimeOfDay(b.dataset.tod)));

    const SPOTS = {
      start:   { tx: 10,   ty: 2, tz: 58,  theta: 0.42,  phi: 1.08, radius: 66 },
      t1:      { tx: 112,  ty: 3, tz: 44,  theta: 1.15,  phi: 1.04, radius: 72 },
      esses:   { tx: 96,   ty: 2, tz: -28, theta: 2.05,  phi: 0.98, radius: 85 },
      lake:    { tx: 16,   ty: 1, tz: -44, theta: 0.25,  phi: 1.24, radius: 62 },
      back:    { tx: -116, ty: 2, tz: -8,  theta: -1.35, phi: 1.05, radius: 88 },
      skyline: { tx: 4,    ty: 10, tz: -55, theta: 0.08, phi: 1.28, radius: 220 }
    };
    ui.querySelectorAll('.spot-btn').forEach(b => {
      b.addEventListener('click', () => {
        setCamMode('orbit');
        overview=false;
        const sp = SPOTS[b.dataset.spot];
        camState.goalTarget.set(sp.tx, sp.ty, sp.tz);
        camState.goalTheta = sp.theta; camState.goalPhi = sp.phi; camState.goalRadius = sp.radius;
      });
    });

    ui.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      state.sidebarOpen = !state.sidebarOpen;
      ui.getElementById('sidebar').classList.toggle('hidden', !state.sidebarOpen);
      setTimeout(() => { lastW = 0; onResize(); }, 60);
    });

    const toggle=ui.getElementById('btn-toggle-sidebar');
    const close=ui.getElementById('closeSidebar');
    const hideMobile=()=>{if(host.clientWidth<900 && state.sidebarOpen)toggle.click()};
    close.onclick=hideMobile;
    ui.querySelectorAll('.cam-btn,.spot-btn,.tod-btn').forEach(b=>b.addEventListener('click',hideMobile));
    ui.addEventListener('keydown',e=>{if(e.key==='Escape')hideMobile()});
    const btnPlay = ui.getElementById('btn-play');
    btnPlay.addEventListener('click', () => {
      state.playing = !state.playing;
      btnPlay.textContent = state.playing ? '⏸ Pause' : '▶ Play';
    });

    const btnSpeed = ui.getElementById('btn-speed');
    const speeds = [0.5, 1.0, 2.0]; let spIdx = 1;
    btnSpeed.addEventListener('click', () => {
      spIdx = (spIdx + 1) % speeds.length;
      state.speedMult = speeds[spIdx];
      btnSpeed.textContent = state.speedMult.toFixed(1) + '× Spd';
    });

    // Render Full Pipeline (Planar Reflection -> Scene -> Multi-Pass Emissive Bloom)
    const tmpDir = new THREE.Vector3(), tmpLook = new THREE.Vector3();
    function renderPipeline(renderW, renderH) {
      // 1. Planar Reflection Pass (Mirrored across WATER_Y)
      if (state.fx.reflection) {
        camera.getWorldDirection(tmpDir);
        reflectCamera.fov = camera.fov;
        reflectCamera.aspect = camera.aspect;
        reflectCamera.near = camera.near;
        reflectCamera.far = camera.far;
        reflectCamera.position.set(camera.position.x, 2 * WATER_Y - camera.position.y, camera.position.z);
        tmpLook.set(reflectCamera.position.x + tmpDir.x, reflectCamera.position.y - tmpDir.y, reflectCamera.position.z + tmpDir.z);
        reflectCamera.up.set(0, 1, 0);
        reflectCamera.lookAt(tmpLook);
        reflectCamera.updateProjectionMatrix();
        reflectCamera.updateMatrixWorld();
        waterUniforms.uReflectMatrix.value.multiplyMatrices(reflectCamera.projectionMatrix, reflectCamera.matrixWorldInverse);

        lakeMesh.visible = false;
        renderer.setRenderTarget(reflectRT);
        renderer.render(scene, reflectCamera);
        lakeMesh.visible = true;
      }

      // 2. Main Scene + Multi-Pass Emissive Bloom
      if (state.fx.bloom) {
        renderer.setRenderTarget(sceneRT);
        renderer.render(scene, camera);

        // Bright-pass threshold extraction
        brightPassMat.uniforms.tDiffuse.value = sceneRT.texture;
        postQuad.material = brightPassMat;
        renderer.setRenderTarget(bloomRT1);
        renderer.render(postScene, postCam);

        // Separable 9-tap Gaussian Blur (2 iterations H+V for silky glow)
        blurMat.uniforms.uTexel.value.set(1 / bloomRT1.width, 1 / bloomRT1.height);
        postQuad.material = blurMat;
        for (let iter = 0; iter < 2; iter++) {
          blurMat.uniforms.tDiffuse.value = bloomRT1.texture;
          blurMat.uniforms.uDir.value.set(1, 0);
          renderer.setRenderTarget(bloomRT2);
          renderer.render(postScene, postCam);

          blurMat.uniforms.tDiffuse.value = bloomRT2.texture;
          blurMat.uniforms.uDir.value.set(0, 1);
          renderer.setRenderTarget(bloomRT1);
          renderer.render(postScene, postCam);
        }

        // Final ACES Filmic + Bloom Composite to Screen
        compositeMat.uniforms.tScene.value = sceneRT.texture;
        compositeMat.uniforms.tBloom.value = bloomRT1.texture;
        postQuad.material = compositeMat;
        renderer.setRenderTarget(null);
        renderer.render(postScene, postCam);
      } else {
        renderer.setRenderTarget(sceneRT);
        renderer.render(scene, camera);
        compositeMat.uniforms.tScene.value = sceneRT.texture;
        compositeMat.uniforms.tBloom.value = bloomRT1.texture;
        const prevStr = compositeMat.uniforms.uBloomStrength.value;
        compositeMat.uniforms.uBloomStrength.value = 0.0;
        postQuad.material = compositeMat;
        renderer.setRenderTarget(null);
        renderer.render(postScene, postCam);
        compositeMat.uniforms.uBloomStrength.value = prevStr;
      }
    }

    function resizeTargets(w, h) {
      const pr = renderer.getPixelRatio();
      const rw = Math.max(64, Math.floor(w * pr));
      const rh = Math.max(64, Math.floor(h * pr));
      sceneRT.setSize(rw, rh);
      bloomRT1.setSize(Math.max(64, Math.floor(rw / 2)), Math.max(64, Math.floor(rh / 2)));
      bloomRT2.setSize(Math.max(64, Math.floor(rw / 2)), Math.max(64, Math.floor(rh / 2)));
    }
    resizeTargets(initW, initH);

    ui.getElementById('btn-export-4k').addEventListener('click', () => {
      const ow = wrap.clientWidth, oh = wrap.clientHeight, opr = renderer.getPixelRatio();
      try {
        renderer.setPixelRatio(1); renderer.setSize(3840, 2160, false);
        resizeTargets(3840, 2160);
        camera.aspect = 3840 / 2160; camera.updateProjectionMatrix();
        renderPipeline(3840, 2160);
        const a = document.createElement('a');
        a.download = `hirakhand-f1-circuit-${state.tod}-4k.png`;
        a.href = renderer.domElement.toDataURL('image/png');
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        const toast = ui.getElementById('toast');
        toast.textContent = 'Downloaded clean 4K (3840×2160) PNG — zero watermarks!';
        toast.classList.remove('hidden'); setTimeout(() => toast.classList.add('hidden'), 3000);
      } finally {
        renderer.setPixelRatio(opr); renderer.setSize(ow, oh, false);
        resizeTargets(ow, oh);
        camera.aspect = ow / oh; camera.updateProjectionMatrix();
      }
    });

    // Live 2D Track Radar Minimap
    const mmCanvas = ui.getElementById('minimap-canvas');
    const mmCtx = mmCanvas.getContext('2d');
    function drawMinimap() {
      const W = mmCanvas.width, H = mmCanvas.height;
      mmCtx.clearRect(0, 0, W, H);
      const toMM = (x, z) => [((x + 150) / 300) * W, ((z + 92) / 184) * H];
      mmCtx.fillStyle = 'rgba(14, 107, 138, 0.45)';
      const [lx0, ly0] = toMM(16, -44);
      mmCtx.beginPath(); mmCtx.ellipse(lx0, ly0, 20, 11, 0, 0, Math.PI * 2); mmCtx.fill();
      mmCtx.strokeStyle = '#94a3b8'; mmCtx.lineWidth = 4; mmCtx.beginPath();
      for (let i = 0; i <= 140; i++) {
        const p = trackCurve.getPointAt((i % 140) / 140);
        const [mx, my] = toMM(p.x, p.z);
        i === 0 ? mmCtx.moveTo(mx, my) : mmCtx.lineTo(mx, my);
      }
      mmCtx.closePath(); mmCtx.stroke();
      cars.forEach(c => {
        const [cx, cy] = toMM(c.mesh.position.x, c.mesh.position.z);
        mmCtx.fillStyle = '#' + c.color.toString(16).padStart(6, '0');
        mmCtx.beginPath(); mmCtx.arc(cx, cy, c.id === 1 ? 4.2 : 3.0, 0, Math.PI * 2); mmCtx.fill();
        mmCtx.strokeStyle = '#ffffff'; mmCtx.lineWidth = 1; mmCtx.stroke();
      });
    }

    // =========================================================================
    // 10. RESIZE & ANIMATION LOOP
    // =========================================================================
    let lastW = initW, lastH = initH;
    function onResize() {
      if(disposed)return;
      const w = wrap.clientWidth || window.innerWidth;
      const h = wrap.clientHeight || window.innerHeight;
      if (!w || !h || (w === lastW && h === lastH)) return;
      lastW = w; lastH = h;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      if(overview)camState.goalRadius=overviewRadius();
      renderer.setSize(w, h, false);
      resizeTargets(w, h);
    }
    const ro=new ResizeObserver(onResize);
    ro.observe(wrap);
    const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting});
    io.observe(host);

    let prevT = performance.now(), uiTick = 0, elapsed = 0;
    let slowFrames=0,adjusted=false,customFx=false;
    ui.querySelectorAll('.fx-btn').forEach(b=>b.addEventListener('click',()=>{customFx=true}));
    function animate() {
      if(disposed)return;
      raf=requestAnimationFrame(animate);
      if(document.hidden||!visible)return;
      if (wrap.clientWidth > 0 && wrap.clientHeight > 0 && (wrap.clientWidth !== lastW || wrap.clientHeight !== lastH)) onResize();

      const now = performance.now();
      // Reduce the expensive passes on slower hardware. User choices take priority.
      if(!adjusted&&!customFx){
        slowFrames=now-prevT>120 ? slowFrames+1 : Math.max(0,slowFrames-1);
        if(slowFrames>=4){
          adjusted=true;
          state.fx.shadows=state.fx.reflection=state.fx.bloom=false;
          renderer.setPixelRatio(Math.min(renderer.getPixelRatio(),1));
          renderer.setSize(lastW,lastH,false);
          resizeTargets(lastW,lastH);
          syncFxUI();
        }
      }
      const dt = Math.min(0.08, (now - prevT) / 1000);
      prevT = now;
      elapsed += dt;

      waterUniforms.uTime.value = elapsed;
      volBeamUniforms.uTime.value = elapsed;
      mistUniforms.uTime.value = elapsed;
      eyeGroup.rotation.z += dt * 0.14;

      drive(dt,state);

      const lead = cars[0];
      if (state.camMode === 'orbit') {
        const d = 0.12;
        camState.target.lerp(camState.goalTarget, d);
        camState.theta += (camState.goalTheta - camState.theta) * d;
        camState.phi += (camState.goalPhi - camState.phi) * d;
        camState.radius += (camState.goalRadius - camState.radius) * d;
        const sp = Math.sin(camState.phi);
        camera.position.set(
          camState.target.x + camState.radius * sp * Math.sin(camState.theta),
          camState.target.y + camState.radius * Math.cos(camState.phi),
          camState.target.z + camState.radius * sp * Math.cos(camState.theta)
        );
        camera.lookAt(camState.target);
      } else if (state.camMode === 'onboard') {
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(lead.mesh.quaternion);
        camera.position.copy(lead.mesh.position).add(new THREE.Vector3(0, 1.55, 0)).addScaledVector(fwd, -1.85);
        camera.lookAt(lead.mesh.position.clone().addScaledVector(fwd, 28).add(new THREE.Vector3(0, 0.7, 0)));
      } else if (state.camMode === 'heli') {
        const ang = now * 0.00025;
        camera.position.lerp(lead.mesh.position.clone().add(new THREE.Vector3(Math.cos(ang) * 40, 26, Math.sin(ang) * 40)), 0.07);
        camera.lookAt(lead.mesh.position);
      } else if (state.camMode === 'grandstand') {
        camera.position.lerp(new THREE.Vector3(8, 12, 82), 0.08);
        camera.lookAt(lead.mesh.position.x * 0.4 + 20, 2, lead.mesh.position.z * 0.35 + 42);
      }

      if (now - uiTick > 80) {
        uiTick = now;
        ui.getElementById('tel-speed').textContent = lead.kmh;
        ui.getElementById('tel-gear').textContent = Math.min(8, Math.max(2, Math.floor((lead.kmh - 60) / 34) + 1));
        ui.getElementById('tel-rpm').style.width = Math.min(100, Math.round(45 + ((lead.kmh % 45) / 45) * 55)) + '%';
        const drsEl = ui.getElementById('tel-drs');
        drsEl.textContent = lead.drs ? 'DRS OPEN' : 'DRS CLOSED';
        drsEl.className = `px-2.5 py-1 rounded text-[11px] font-mono-f1 font-extrabold border ${
          lead.drs ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-500'
        }`;
        ui.getElementById('tel-sector').textContent = lead.u < 0.33 ? 'SECTOR 1' : (lead.u < 0.66 ? 'SECTOR 2' : 'SECTOR 3');
        ui.getElementById('hud-lap').textContent = `LAP ${lead.laps} / 57`;

        const sorted = [...cars].sort((a, b) => (b.laps + b.u) - (a.laps + a.u));
        ui.getElementById('timing-list').innerHTML = sorted.map((c, i) => `
          <div class="flex items-center justify-between px-2 py-1 rounded bg-slate-950/70">
            <span class="flex items-center gap-2">
              <span class="text-slate-500 w-3">${i + 1}</span>
              <span class="w-1.5 h-3 rounded-sm inline-block" style="background:#${c.color.toString(16).padStart(6,'0')}"></span>
              <span class="text-white font-bold">${c.code}</span>
            </span>
            <span class="text-slate-400">${c.kmh} km/h</span>
          </div>
        `).join('');
        drawMinimap();
      }

      renderPipeline(lastW, lastH);
    }
    animate();
    return ()=>{
      disposed=true;cancelAnimationFrame(raf);ro.disconnect();io.disconnect();
      scene.traverse(o=>{
        o.geometry?.dispose();
        if(o.isInstancedMesh)o.dispose();
        for(const m of [o.material,o.customDepthMaterial].flat()){
          if(!m)continue;
          for(const v of Object.values(m))if(v?.isTexture)v.dispose();
          m.dispose();
        }
      });
      for(const item of [sceneRT,reflectRT,bloomRT1,bloomRT2,postQuadGeo,brightPassMat,blurMat,compositeMat,sunLight.shadow])item.dispose();
      renderer.dispose();renderer.forceContextLoss();ui.replaceChildren();
    };
}
