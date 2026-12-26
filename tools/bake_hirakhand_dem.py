"""Bake the terrain around the proposed Hirakhand City site into assets/data/hirakhand-dem.js.
Source: Terrain Tiles on AWS (Terrarium encoding, zoom 13, mostly SRTM 30 m), via
https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
Usage: python3 tools/bake_hirakhand_dem.py TILE_DIR assets/data/hirakhand-dem.js
TILE_DIR holds t_{x}_{y}.png for x 5993..5997, y 3604..3607.
"""
import sys, math, base64, numpy as np
from PIL import Image
tiles, out = sys.argv[1], sys.argv[2]
Z, X0, Y0, NX, NY = 13, 5993, 3604, 5, 4
LAT, LON = 21.055, 83.459            # site of Hirakhand City given on the portal's capital page
N, STEP = 321, 40.0                  # 321 x 321 samples, 40 m apart: 12.8 km square
M = np.zeros((NY * 256, NX * 256))
for i in range(NX):
    for j in range(NY):
        a = np.asarray(Image.open(f'{tiles}/t_{X0+i}_{Y0+j}.png').convert('RGB')).astype(float)
        M[j*256:(j+1)*256, i*256:(i+1)*256] = a[..., 0]*256 + a[..., 1] + a[..., 2]/256 - 32768
n = 2 ** Z
def px(lon, lat):
    r = math.radians(lat)
    return ((lon+180)/360*n - X0)*256, ((1 - math.log(math.tan(r) + 1/math.cos(r))/math.pi)/2*n - Y0)*256
KX = 111320*math.cos(math.radians(LAT)); KZ = 110600.0
def bil(x, y):
    x0, y0 = int(x), int(y); tx, ty = x-x0, y-y0
    return (M[y0,x0]*(1-tx)+M[y0,x0+1]*tx)*(1-ty)+(M[y0+1,x0]*(1-tx)+M[y0+1,x0+1]*tx)*ty
H = np.zeros((N, N))
half = (N-1)/2*STEP
for r in range(N):
    for c in range(N):
        x = -half + c*STEP; z = -half + r*STEP           # metres east / south of the site
        H[r, c] = bil(*px(LON + x/KX, LAT - z/KZ))
# light 3x3 smoothing removes SRTM speckle without moving landforms
K = np.array([[1,2,1],[2,4,2],[1,2,1]])/16.0
P = np.pad(H, 1, mode='edge'); S = sum(K[i,j]*P[i:i+N, j:j+N] for i in range(3) for j in range(3))
q = np.round(S*10).astype('<i2')
js = ('/* Terrain around the proposed Hirakhand City site (21.055 N, 83.459 E), 12.8 km square, 40 m grid.\n'
      ' * Elevation in decimetres above sea level, row 0 = north, column 0 = west.\n'
      ' * Source: Terrain Tiles on AWS (Terrarium, zoom 13; SRTM and other public data), https://registry.opendata.aws/terrain-tiles/ */\n'
      'window.KoshalHirakhandDEM={n:%d,step:%d,lat:%s,lon:%s,min:%.1f,max:%.1f,b64:"%s"};\n'
      % (N, STEP, LAT, LON, S.min(), S.max(), base64.b64encode(q.tobytes()).decode()))
open(out, 'w').write(js)
print('ok', S.min(), S.max(), len(js))
