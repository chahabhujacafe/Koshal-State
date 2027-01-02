"""Build dist/Koshal.html: the whole site in one file, for sharing offline or by message.

Usage: python3 tools/build_single_file.py
The 3D page still needs a browser with WebGL. City models work offline. Additional nature guide models load from Mint on demand.
"""
import base64, json, mimetypes, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def rd(p, mode='r'): return open(os.path.join(ROOT, p), mode, **({} if 'b' in mode else {'encoding': 'utf-8'})).read()
def data_uri(path, mime=None):
    mime = mime or mimetypes.guess_type(path)[0] or 'application/octet-stream'
    if path.endswith('.woff2'): mime = 'font/woff2'
    if path.endswith('.webp'): mime = 'image/webp'
    return 'data:%s;base64,%s' % (mime, base64.b64encode(rd(path, 'rb')).decode())
def js_string(s): return json.dumps(s).replace('</', '<\\/')

css = rd('assets/css/site.css') + '\n' + rd('assets/css/extras.css') + '\n' + rd('assets/css/campuses.css') + '\n' + rd('assets/css/hirakhand-projects.css')
css = re.sub(r'url\(\.\./(fonts|img)/([^)]+)\)', lambda m: 'url(%s)' % data_uri('assets/%s/%s' % (m.group(1), m.group(2))), css)

files = {}
for k, v in json.loads(rd('assets/js/files.js').split('window.KoshalFiles=', 1)[1].rstrip().rstrip(';')).items():
    files[k] = data_uri(v)

three = data_uri('assets/vendor/three/three.module.min.js', 'text/javascript')
orbit = data_uri('assets/vendor/three/addons/OrbitControls.js', 'text/javascript')
bgu = data_uri('assets/vendor/three/addons/BufferGeometryUtils.js', 'text/javascript')
land = data_uri('assets/js/landmarks3d.js', 'text/javascript')
geomap = data_uri('assets/js/geomap3d.js', 'text/javascript')
postfx = data_uri('assets/vendor/three/addons/postfx.js', 'text/javascript')
hk = data_uri('assets/js/hirakhand3d.js', 'text/javascript')
hkdem = data_uri('assets/data/hirakhand-dem.js', 'text/javascript')
gis = {name[:-4]: data_uri('assets/models/gis/' + name, 'model/gltf-binary') for name in sorted(os.listdir(os.path.join(ROOT, 'assets/models/gis'))) if name.endswith('.glb')}
marina = {name[:-4]: data_uri('assets/models/marina/' + name, 'model/gltf-binary')
          for name in sorted(os.listdir(os.path.join(ROOT, 'assets/models/marina'))) if name.endswith('.glb')}
models = {name[:-4]: data_uri('assets/models/' + kind + '/' + name, 'model/gltf-binary')
          for kind in ('neighbourhoods', 'wildlife', 'plants')
          for name in sorted(os.listdir(os.path.join(ROOT, 'assets/models', kind))) if name.endswith('.glb')}
nature = json.loads(rd('assets/data/hirakhand-nature.json'))
loader = data_uri('assets/vendor/three/addons/GLTFLoader.js', 'text/javascript')
importmap = json.dumps({'imports': {'three': three, 'three/addons/GLTFLoader.js': loader, 'three/addons/OrbitControls.js': orbit, 'three/addons/BufferGeometryUtils.js': bgu, 'three/addons/postfx.js': postfx}})

app = rd('assets/js/app.js').replace('src:"story-original.html"', 'srcDoc:window.KoshalOriginal')
head = rd('index.html').split('<link rel="preload"')[0].replace('href="assets/img/favicon.svg"', 'href="%s"' % data_uri('assets/img/favicon.svg', 'image/svg+xml'))
out = (head + '<style>' + css + '</style>\n<script type="importmap">' + importmap + '</script>\n</head>\n<body>\n<div id="root"></div>\n'
       '<noscript>Open Koshal in your browser with JavaScript enabled.</noscript>\n'
       '<script>window.KoshalFiles=' + json.dumps(files) + ';window.KoshalOriginal=' + js_string(rd('story-original.html')) +
       ';window.KoshalModels=' + json.dumps(models) + ';window.KoshalNature=' + json.dumps(nature) +
       ';window.KoshalAircraftURL=' + json.dumps(data_uri('assets/js/aircraft.js', 'text/javascript')) + ';window.KoshalGIS=' + json.dumps(gis) + ';window.KoshalMarina=' + json.dumps(marina) + ';window.KoshalPavilionURL=' + json.dumps(data_uri('assets/js/shell-pavilion-3d.js', 'text/javascript')) +
       ';window.KoshalCircuitURL=' + json.dumps(data_uri('assets/js/hirakhand-circuit.js', 'text/javascript')) + ';window.KoshalProjectsURL=' + json.dumps(data_uri('assets/js/hirakhand-projects.js', 'text/javascript')) + ';window.KoshalCampusURL=' + json.dumps(data_uri('assets/js/campus3d.js', 'text/javascript')) + ';window.KoshalLandmarksURL=' + json.dumps(land) + ';window.KoshalGeomapURL=' + json.dumps(geomap) + ';window.KoshalTrafficURL=' + json.dumps(data_uri('assets/js/geomap-traffic.js', 'text/javascript')) + ';window.KoshalHirakhandURL=' + json.dumps(hk) + ';window.KoshalHirakhandDEMURL=' + json.dumps(hkdem) + ';</script>\n'
       '<script>' + rd('assets/js/places-data.js') + '</script>\n<script>' + rd('assets/js/network-data.js') + '</script>\n<script>' + rd('assets/js/network.js') + '</script>\n<script>' + rd('assets/data/terrain-etopo.js') + '</script>\n<script>' + rd('assets/js/campuses.js') + '</script>\n<script>' + rd('assets/js/extras.js') + '</script>\n'
       '<script>' + app + '</script>\n</body>\n</html>\n')
os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
open(os.path.join(ROOT, 'dist', 'Koshal.html'), 'w', encoding='utf-8').write(out)
print('dist/Koshal.html', round(len(out) / 1e6, 1), 'MB')
