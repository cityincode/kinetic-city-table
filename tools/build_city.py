"""Builds public/city.json for the table model from KINETIC CITY's open data.

Run from this folder:  python tools/build_city.py
Reads chapter 03's Lands Department files and data/osm-roads.json (OpenStreetMap).
Units: metres from the project origin, x east, y north, z above Principal Datum.
"""
import json, math, sys
from pathlib import Path
import numpy as np

KC = Path('../superstructure'); C3 = KC / 'projects/03-shards'
sys.path.insert(0, str(C3 / 'src'))
from shards import geo, fetch

load = lambda p: json.loads(Path(p).read_text(encoding='utf-8'))
place = load(KC / 'shared/place.json'); o = place['origin']; kx = 111320 * math.cos(math.radians(o['lat']))
local = lambda lon, lat: ((lon - o['lon']) * kx, (lat - o['lat']) * 110540)

# the model's footprint: a clean rectangle inside the surveyed area
X0, X1, Y0, Y1, STEP = -1500, 1500, -1320, 1320, 15

# ---- ground, from the 5 m terrain model
ctrl = load(C3 / 'data/raw/hk80.json')
A = geo.fit_affine(np.array([[c['lon'], c['lat']] for c in ctrl]), np.array([[c['E'], c['N']] for c in ctrl]))
toEN = lambda x, y: geo.apply_affine(A, [[o['lon'] + x / kx, o['lat'] + y / 110540]])[0]
(e0, n0), (e1, n1) = toEN(X0, Y0), toEN(X1, Y1)
Z, Es, Ns = fetch._read_dtm_window(C3 / 'data/raw/dtm5m.zip', e0 - 30, e1 + 30, n0 - 30, n1 + 30)
nx, ny = (X1 - X0) // STEP + 1, (Y1 - Y0) // STEP + 1
pts = np.array([[X0 + i * STEP, Y0 + j * STEP] for j in range(ny) for i in range(nx)], float)
en = geo.apply_affine(A, np.c_[o['lon'] + pts[:, 0] / kx, o['lat'] + pts[:, 1] / 110540])
z = np.asarray(fetch._bilinear(Z, Es, Ns, en[:, 0], en[:, 1]), float); z = np.where(np.isfinite(z), np.maximum(z, 0), 0)
ground = z.reshape(ny, nx)
def height(x, y):
    u, v = np.clip((x - X0) / STEP, 0, nx - 1.001), np.clip((y - Y0) / STEP, 0, ny - 1.001); i, j = int(u), int(v); u -= i; v -= j
    return (1-u)*(1-v)*ground[j, i] + u*(1-v)*ground[j, i+1] + (1-u)*v*ground[j+1, i] + u*v*ground[j+1, i+1]

def simplify(p, tol):
    """Douglas-Peucker on an open line."""
    if len(p) < 3: return p
    a, b = np.array(p[0]), np.array(p[-1]); d = b - a; L = np.hypot(*d); q = np.array(p) - a
    dist = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / L if L > 1e-9 else np.hypot(q[:, 0], q[:, 1])
    k = int(dist.argmax())
    return [p[0], p[-1]] if dist[k] <= tol else simplify(p[:k + 1], tol)[:-1] + simplify(p[k:], tol)
def ring(r, tol=1.2):
    p = [local(*c[:2]) for c in r[:-1]]
    if len(p) < 3: return None
    far = max(range(len(p)), key=lambda i: (p[i][0] - p[0][0]) ** 2 + (p[i][1] - p[0][1]) ** 2)
    s = simplify(p[:far + 1], tol)[:-1] + simplify(p[far:] + [p[0]], tol)[:-1]
    return s if len(s) >= 3 else None
def inside(x, y, poly):
    hit = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0: hit = not hit
    return hit

# ---- buildings: surveyed outline, height and the year of the occupation permit
F = load(C3 / 'data/hk-buildings.json'); col = {k: i for i, k in enumerate(F['fields'])}
rows = {r[0]: r for r in F['rows']}
# permits missing from the dataset for a landmark everyone will look for; year of completion
YEARS = {'Two International Finance Centre': 2003}
out = []
for f in load(C3 / 'data/raw/bldg.geojson')['features']:
    r = rows.get(f['properties']['BuildingCSUID'])
    if not r or r[col['type']] == 'Temporary Structure': continue
    for poly in f['geometry']['coordinates']:
        p = ring(poly[0])
        if not p or any(not (X0 + 4 < x < X1 - 4 and Y0 + 4 < y < Y1 - 4) for x, y in p): continue
        h, base = r[col['height_m']], r[col['base_mpd']]
        if h < 2.5: continue
        low = min([base] + [height(x, y) for x, y in p])
        out.append(dict(p=p, b=base, t=max(r[col['top_mpd']], base + h), low=low - 2, n=r[col['name']] or '', k=r[col['type']],
                        y=r[col['op_year']] or YEARS.get(r[col['name']]), cx=r[col['cx']], cy=r[col['cy']], inferred=False))
# a podium with no permit of its own takes the year of the earliest tower standing on it
for b in out:
    if b['y'] is None and b['k'] != 'Tower':
        ys = [c['y'] for c in out if c['y'] and c['k'] == 'Tower' and abs(c['cx'] - b['cx']) < 150 and abs(c['cy'] - b['cy']) < 150 and inside(c['cx'], c['cy'], b['p'])]
        if ys: b['y'], b['inferred'] = min(ys), True

# ---- main roads, draped on the ground
RANK = {'trunk': 3, 'primary': 3, 'secondary': 2, 'tertiary': 1}
roads = []
for w in load('data/osm-roads.json')['elements']:
    t = w.get('tags', {}); rank = RANK.get(t.get('highway', '').replace('_link', ''))
    if not rank or t.get('tunnel') in ('yes', 'building_passage') or t.get('area') == 'yes': continue
    run = []
    for x, y in simplify([local(g['lon'], g['lat']) for g in w['geometry']], 1.5) + [(1e9, 0)]:
        if X0 < x < X1 and Y0 < y < Y1: run.append((x, y)); continue
        if len(run) > 1: roads.append(dict(r=rank, l=max(0, int(t.get('layer', 0) or 0)) if t.get('bridge') else 0, one=t.get('oneway') == 'yes', p=run))
        run = []

# OpenStreetMap splits streets at every junction; join them end to end so cars can drive on
def chain(roads):
    key = lambda q: (round(q[0] * 2), round(q[1] * 2))
    starts = {}
    for i, r in enumerate(roads): starts.setdefault(key(r['p'][0]), []).append(i)
    ends = {key(r['p'][-1]) for r in roads}; used, done = set(), []
    for i in sorted(range(len(roads)), key=lambda i: key(roads[i]['p'][0]) in ends):
        if i in used: continue
        used.add(i); r = dict(roads[i], p=list(roads[i]['p']))
        while True:
            a, b = r['p'][-2:]; h = math.atan2(b[1] - a[1], b[0] - a[0]); best = None
            for j in starts.get(key(b), []):
                if j in used or abs(roads[j]['r'] - r['r']) > 1: continue
                c, d = roads[j]['p'][:2]; turn = abs((math.atan2(d[1] - c[1], d[0] - c[0]) - h + math.pi) % (2 * math.pi) - math.pi)
                if turn < 1.3 and (best is None or turn < best[0]): best = (turn, j)
            if not best: break
            used.add(best[1]); r['p'] += roads[best[1]]['p'][1:]; r['l'] = max(r['l'], roads[best[1]]['l'])
        done.append(r)
    return done
drives = chain(roads)

flat = lambda p: [round(v * 10) for xy in p for v in xy]
names = sorted({b['n'] for b in out if b['n']}); at = {n: i for i, n in enumerate(names)}
traffic = load(KC / 'projects/02-crowd/data/hk-traffic.json')
city = dict(
    place=place['name'], box=[X0, X1, Y0, Y1],
    credit='Lands Department and Transport Department, HKSAR, via DATA.GOV.HK. Roads: OpenStreetMap contributors (ODbL).',
    ground=dict(step=STEP, nx=nx, ny=ny, dm=[int(round(v * 10)) for v in ground.ravel()]),
    names=names,
    # outline (decimetres), low, base, top (decimetres), year or 0, name index or -1
    buildings=[[flat(b['p']), round(b['low'] * 10), round(b['b'] * 10), round(b['t'] * 10), b['y'] or 0, at.get(b['n'], -1)] for b in out],
    roads=[[r['r'], r['l'], int(r['one']), flat(r['p'])] for r in roads],
    drives=[[r['r'], int(r['one']), flat(r['p'])] for r in drives if sum(math.dist(a, b) for a, b in zip(r['p'], r['p'][1:])) > 150],
    traffic=dict(date=traffic['date'], perHour=[sum(d['vehPerHour'][h] for d in traffic['detectors']) for h in range(24)]))
Path('public/city.json').write_text(json.dumps(city, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
known = [b for b in out if b['y']]; tall = [b for b in out if b['t'] - b['b'] > 60]
print(f"buildings {len(out)}, with a year {len(known)} (podiums inferred {sum(b['inferred'] for b in out)}), over 60 m {len(tall)}, of those without a year {sum(not b['y'] for b in tall)}")
print('drives', len(city['drives']))
print('corners', sum(len(b['p']) for b in out), 'roads', len(roads), 'ground', nx, ny, ground.max(), 'km road', round(sum(math.dist(a, b) for r in roads for a, b in zip(r['p'], r['p'][1:])) / 1000, 1), 'bytes', Path('public/city.json').stat().st_size)
