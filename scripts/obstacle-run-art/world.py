"""Builds public/sprint/assets/world.glb: track, city, station, park, tunnel, trains, hazards and collectibles.

Usage: Blender -b --factory-startup -P world.py -- <KayKit City Builder Bits gltf folder> <output.glb>
KayKit buildings and street props are CC0; their palette texture is baked to vertex colours. Everything else is authored here.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlart import *

KAYKIT, OUTPUT = sys.argv[sys.argv.index('--') + 1:][:2]
INK, PAPER, YELLOW, PURPLE, PINK, LIME, CYAN = '#2a2233', '#fff6e6', '#ffc800', '#6a1fd0', '#ff2f8e', '#a7d82e', '#12c8e6'
STEEL, CONCRETE, DARK = '#b9c2d6', '#c9c3d3', '#4a4260'
LANES, CHUNK = (-2.2, 0, 2.2), 45
parts = {}


def put(name, *meshes, ao=True, **options):
    m = join(meshes, name)
    if ao:
        bake(m, **{'reach': .9, 'rays': 28, 'strength': .8, **options})
    parts[name] = m
    print(name, len(m.v), len(m.t))
    return m


def sheet(x0, x1, z0, z1, y, color, nx=1, nz=1, glow=0.0):
    xs, zs = np.linspace(x0, x1, nx + 1), np.linspace(z0, z1, nz + 1)
    v = np.array([(x, y, z) for z in zs for x in xs])
    t = []
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            t += [(a, a + nx + 1, a + 1), (a + 1, a + nx + 1, a + nx + 2)]
    c = np.tile([*(rgb(color) if isinstance(color, str) else color), glow], (len(v), 1))
    t = np.array(t)
    if z1 < z0:
        t = t[:, ::-1]
    return Mesh(v, np.tile([0, 1, 0], (len(v), 1)), t, c)


def mix(a, b, k):
    a, b = rgb(a) if isinstance(a, str) else a, rgb(b) if isinstance(b, str) else b
    return tuple(x + (y - x) * k for x, y in zip(a, b))


# ---------- track: rubber sprint lanes set into the metro line. z runs from 0 to -15 ----------
def track():
    out = [sheet(-3.75, 3.75, 0, -15, 0, '#8f86a8', 1, 5)]
    for k, x in enumerate(LANES):
        lane = ('#4d49c4', '#5a53d6', '#4d49c4')[k]
        for i in range(5):
            out.append(sheet(x - 1.0, x + 1.0, -3 * i, -3 * i - 3, .012, mix(lane, '#3b36a8', .0 if i % 2 else .22)))
        for r in (-.56, .56):
            out.append(box((x + r, .035, -7.5), (.17, .012, 15), '#37306e'))
            out.append(box((x + r, .06, -7.5), (.075, .07, 15), STEEL, .012))
        for i in range(5):
            out.append(box((x, .022, -3 * i - .1), (1.5, .012, .2), '#3f3a9c'))
        # Direction chevrons make speed readable without adding clutter.
        for w in (-1, 1):
            out.append(extrude([(x, -7.0), (x, -7.34), (x + w * .36, -6.84), (x + w * .36, -6.5)], .014, .022, '#8f8af0', axis=1))
    for x in (-1.1, 1.1):
        out.append(sheet(x - .06, x + .06, 0, -15, .02, PAPER))
    for s in (-1, 1):
        out.append(sheet(s * 3.27 - .07, s * 3.27 + .07, 0, -15, .02, PAPER))
        out.append(box((s * 3.92, .1, -7.5), (.44, .3, 15), '#e8e0ee', .04))
        out.append(box((s * 3.66, .13, -7.5), (.1, .3, 15), YELLOW, .02))
    put('track', *out, ao=False)


def hoarding():
    """Stadium-style boards at the track edge. Sign faces are separate quads placed at runtime."""
    out = [box((0, .72, 0), (.1, .92, 3.62), INK, .03), box((-.055, .72, 0), (.02, .8, 3.5), PAPER)]
    for z in (-1.7, 0, 1.7):
        out += [box((.12, .45, z), (.12, .9, .08), DARK, .02), box((.24, .06, z), (.42, .1, .12), DARK, .02)]
    put('hoarding', *out, ground=0)


# ---------- KayKit ----------
def kaykit(file, name, scale=1.0, tint=None, detail=False, wheels=False):
    reader = GlbReader(os.path.join(KAYKIT, file + '.gltf'))
    image = bpy.data.images.load(os.path.join(KAYKIT, 'citybits_texture.png'), check_existing=True)
    w, h = image.size
    pixels = np.array(image.pixels[:]).reshape(h, w, 4)
    pieces = []

    def visit(i, offset):
        node = reader.json['nodes'][i]
        at = offset + np.array(node.get('translation', [0, 0, 0]))
        assert 'rotation' not in node or abs(node['rotation'][3]) > .999, node
        if 'mesh' in node:
            for p in reader.json['meshes'][node['mesh']]['primitives']:
                a = p['attributes']
                v, n, uv = (reader.read(a[k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0'))
                px = np.clip((uv[:, 0] % 1 * w).astype(int), 0, w - 1)
                py = np.clip(((1 - uv[:, 1] % 1) * h).astype(int), 0, h - 1)
                c = pixels[py, px, :3] * 255
                pieces.append(Mesh(v * np.array(node.get('scale', [1, 1, 1])) + at, n, reader.read(p['indices']).reshape(-1, 3), np.column_stack([c, np.zeros(len(c))])))
        for child in node.get('children', []):
            visit(child, at)
    for i in reader.json['scenes'][0]['nodes']:
        visit(i, np.zeros(3))
    m = join(pieces)
    m.v = m.v * scale
    # Lift the muted source palette towards the brand's saturated daylight look.
    c = m.c[:, :3] / 255
    grey = c.mean(1, keepdims=True)
    c = np.clip(grey + (c - grey) * 1.32, 0, 1) ** .86
    if tint:
        c = c * np.array(tint)
    m.c[:, :3] = np.clip(c, 0, 1) * 255
    return m


def windows(m):
    """Repaint the pack's near-black panes as sky-tinted glass that can light up at night."""
    c = m.c[:, :3]
    pane = (c.max(1) < 118) & (np.ptp(c, axis=1) < 45) & (np.abs(m.n[:, 1]) < .3)
    m.c[pane] = [*rgb('#86cdf0'), .42]
    return m


def city():
    for k in 'ABCDEFGH':
        m = windows(kaykit(f'building_{k}_withoutBase', k, 4.3))
        m.v[:, 1] -= .43
        put('building_' + k, gradient(m, 0, 4, bottom=.8), ao=False)
    for file, name, scale in (('bench', 'bench', 4.4), ('bush', 'bush', 3.2), ('streetlight', 'streetlight', 5.2), ('trafficlight_B', 'trafficlight', 4.6),
                              ('firehydrant', 'hydrant', 3.6), ('dumpster', 'dumpster', 3.8), ('box_A', 'crate', 4.2), ('watertower', 'watertower', 4.3),
                              ('car_taxi', 'car_taxi', 4.3), ('car_hatchback', 'car_hatchback', 4.3), ('car_stationwagon', 'car_wagon', 4.3)):
        m = kaykit(file, name, scale)
        m.v[:, 1] -= m.v[:, 1].min()
        put(name, m, ground=0)


def tower(name, w, d, h, wall, glass, trim, floors, bays, crown):
    """Mid-distance tower: framed ribbon windows on the faces the track can see."""
    out = [gradient(box((0, h / 2, 0), (w, h, d), wall, .12), 0, h, bottom=.8)]
    fh = (h - 3) / floors
    for f in range(floors):
        y = 2.6 + f * fh + fh / 2
        for s in (-1, 1):
            lit = .55 if (f * 7 + s) % 3 else .15
            for b in range(bays):
                z = (b + .5) / bays * (d - 1) - (d - 1) / 2
                on = lit * (1 if (f * 3 + b * 5) % 4 else .1)
                out.append(box((s * w / 2, y, z), (.16, fh * .62, (d - 1) / bays * .74), glass, 0, on))
        for b in range(max(2, bays - 1)):
            x = (b + .5) / max(2, bays - 1) * (w - 1) - (w - 1) / 2
            out.append(box((x, y, d / 2), ((w - 1) / max(2, bays - 1) * .74, fh * .62, .16), glass, 0, .5 if (f + b) % 3 else .05))
        if f % 3 == 2:
            out.append(box((0, y + fh * .5, 0), (w + .35, .22, d + .35), trim))
    out.append(box((0, h + .25, 0), (w + .5, .5, d + .5), trim, .08))
    if crown == 'step':
        out += [gradient(box((0, h + 2.2, 0), (w * .66, 3.6, d * .66), wall, .1), h, h + 4, bottom=.85), box((0, h + 4.2, 0), (w * .72, .4, d * .72), trim, .06),
                tube((0, h + 4, 0), (0, h + 10, 0), .14, trim, .03, 6), box((0, h + 10, 0), (.35, .35, .35), PINK, .08, 1)]
    elif crown == 'dome':
        def dome(bm):
            bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=1)
            for x in bm.verts:
                x.co = Vector((x.co.x * w * .4, max(x.co.z, 0) * w * .42 + h + .4, x.co.y * d * .4))
        out.append(hard(dome, trim, angle=60))
    elif crown == 'fins':
        for x in (-w * .3, 0, w * .3):
            out.append(box((x, h + 1.6, 0), (.5, 3.2, d * .7), trim, .1))
    else:
        out += [box((-w * .2, h + 1.1, -d * .1), (w * .35, 1.5, d * .3), trim, .1), tube((w * .22, h + .4, d * .1), (w * .22, h + 2.4, d * .1), 1.0, wall, sides=12)]
    put(name, *out, ao=False)


def tree(name, crown, seed, height=3.4, kind='round'):
    rng = np.random.default_rng(seed)
    trunk = join([tube((0, 0, 0), (.05, height * .5, 0), .17, '#8a5a44', .11, 8), tube((.03, height * .4, 0), (.42, height * .66, .1), .08, '#8a5a44', .05, 6)])
    if kind == 'round':
        ball = lambda x, y, z, r: capsule((x, y, z), (x, y + .01, z), r)
        blobs = [ball(0, height * .86, 0, .98)] + [
            ball(np.sin(a) * .78, height * (.72 + .2 * (i % 2)) + rng.uniform(-.08, .08), np.cos(a) * .78, rng.uniform(.56, .72)) for i, a in enumerate(np.arange(6) * 1.05 + seed)]
        leaf = solid(union(*blobs, k=.06), (-1.9, height * .3, -1.9), (1.9, height * 1.5, 1.9), .085, 900, rgb(crown))
    else:
        tiers = [capsule((0, height * (.3 + i * .22), 0), (0, height * (.62 + i * .22), 0), 1.12 - i * .24, .05) for i in range(4)]
        leaf = solid(union(*tiers, k=.05), (-1.4, .4, -1.4), (1.4, height * 1.5, 1.4), .1, 620, rgb(crown))
    low, high = leaf.v[:, 1].min(), leaf.v[:, 1].max()
    k = np.clip((leaf.v[:, 1] - low) / (high - low), 0, 1)[:, None]
    leaf.c[:, :3] = leaf.c[:, :3] * (.66 + .3 * k) + np.array(rgb('#fff27a')) * .16 * k ** 2
    put(name, trunk, leaf, reach=.8, strength=.55)


def street():
    slab_ = [box((0, .06, -7.5), (3.2, .24, 15), '#ddd3e2', .04)]
    for i in range(8):
        slab_.append(box((0, .185, -1.9 * i - .7), (3.16, .012, .05), '#b9aec4'))
    slab_.append(box((-1.5, .12, -7.5), (.22, .26, 15), '#f3ecf4', .04))
    put('sidewalk', *slab_, ao=False)
    road = [sheet(-3, 3, 0, -15, .01, '#6d6684', 1, 3)] + [box((0, .02, -3.75 * i - 1.4), (.14, .012, 1.7), PAPER) for i in range(4)]
    put('road', *road, ao=False)
    put('ground', sheet(-24, 24, 0, -45, -.04, '#9fce62', 4, 4), ao=False)
    put('plaza', sheet(-24, 24, 0, -45, -.04, '#a79cb8', 4, 4), ao=False)
    planter = [box((0, .3, 0), (1.25, .6, 1.25), PURPLE, .08), box((0, .6, 0), (1.05, .08, 1.05), '#6b4a3a')]
    put('planter', *planter, ground=0)
    # Tall sail banner on a pole.
    pole = [tube((0, 0, 0), (0, 5.4, 0), .07, PAPER, .05, 8), box((0, .1, 0), (.7, .2, .7), INK, .06)]
    for k, (name, color, second) in enumerate((('flag_pink', PINK, YELLOW), ('flag_cyan', CYAN, PAPER), ('flag_lime', LIME, PURPLE))):
        sail = [(0.06, 1.3), (.95, 1.55), (1.12, 3.4), (.9, 4.7), (.35, 5.35), (.06, 5.4)]
        mark = [((x - 161) / 184 * 1.1 + .55, -(y - 101) / 184 * 1.1 + 3.3) for x, y in [(167, 9), (110, 117), (156, 117), (147, 193), (213, 89), (165, 89), (189, 9)]]
        put(name, *pole, extrude(sail, -.025, .025, color), extrude(mark, -.04, .04, second), extrude([(.06, 1.3), (.95, 1.55), (.99, 1.95), (.06, 1.75)], -.035, .035, second), ground=0)


def bunting():
    """Pennant line high above the track; clears the jetpack flight path."""
    out = []
    colors = [PINK, YELLOW, CYAN, LIME, PAPER, PURPLE]
    n = 18
    sag = lambda x: 10.2 + .011 * x * x
    for i in range(n):
        x0, x1 = -7.2 + 14.4 * i / n, -7.2 + 14.4 * (i + 1) / n
        out.append(tube((x0, sag(x0), 0), (x1, sag(x1), 0), .022, INK, sides=4))
        m = (x0 + x1) / 2
        out.append(extrude([(x0 + .1, sag(x0) - .02), (x1 - .1, sag(x1) - .02), (m, sag(m) - .82)], -.012, .012, colors[i % 6]))
    for s in (-1, 1):
        out += [tube((s * 7.2, 0, 0), (s * 7.2, 10.9, 0), .12, PURPLE, .08, 8), box((s * 7.2, .2, 0), (.55, .4, .55), INK, .06), box((s * 7.2, 11, 0), (.3, .3, .3), YELLOW, .1, .8)]
    put('bunting', *out, ao=False)


def gantry():
    """Slim sign bridge. The deck sits above the flight path."""
    out = []
    for s in (-1, 1):
        out += [tube((s * 4.95, 0, 0), (s * 4.95, 11.4, 0), .13, PURPLE, .11, 10), box((s * 4.95, .25, 0), (.6, .5, .6), YELLOW, .08), box((s * 4.95, 11.4, 0), (.4, .2, .4), YELLOW, .05)]
    out += [box((0, y, -.2), (9.9, .14, .14), PURPLE, .03) for y in (9.55, 11.0)] + [tube((-4.4 + i * 1.1, 9.55, -.2), (-3.85 + i * 1.1, 11.0, -.2), .05, PURPLE, sides=5) for i in range(8)]
    put('gantry', *out, ao=False)


def arch():
    """Inflatable start arch, wide and tall enough for flight."""
    pts = [(-6.1, 0), (-6.1, 7.4), (-4.3, 10.6), (4.3, 10.6), (6.1, 7.4), (6.1, 0)]
    out = []
    for i in range(5):
        a, b = np.array(pts[i]), np.array(pts[i + 1])
        steps = 5 if i in (0, 4) else 3 if i in (1, 3) else 7
        for k in range(steps):
            p, q = a + (b - a) * k / steps, a + (b - a) * (k + 1) / steps
            mid = (p + q) / 2
            length = np.linalg.norm(q - p)
            f = capsule((*p, 0), (*q, 0), .62)
            color = (PINK, YELLOW)[(k + i) % 2] if i in (0, 1, 3, 4) else PURPLE
            ball = lambda bm, p=p, q=q, length=length: bulge(bm, p, q, .66)
            out.append(hard(ball, color, angle=60))
    put('arch', *out, reach=.8, ground=0)


def bulge(bm, p, q, r, rings=5, sides=14):
    d = np.array([*(q - p), 0.0])
    length = np.linalg.norm(d)
    d /= length
    side = np.array([-d[1], d[0], 0])
    loops = []
    for i in range(rings):
        t = i / (rings - 1)
        rad = r * (.80 + .2 * math.sin(math.pi * t) ** .6)
        c = np.array([*p, 0]) + d * length * t
        loops.append([bm.verts.new(c + (side * math.cos(a) + np.array([0, 0, 1]) * math.sin(a)) * rad) for a in np.arange(sides) * 2 * math.pi / sides])
    for a, b in zip(loops, loops[1:]):
        for i in range(sides):
            bm.faces.new((a[i - 1], a[i], b[i], b[i - 1]))


# ---------- station, park, tunnel ----------
def station():
    out = [box((1.95, .46, -7.5), (3.9, .96, 15), '#d9d0e0', .04), box((.17, .95, -7.5), (.34, .03, 15), YELLOW), box((.0, .82, -7.5), (.14, .24, 15), PAPER, .03)]
    for i in range(10):
        out.append(box((-.01, .4, -1.5 * i - .75), (.05, .5, 1.1), '#b8abc9', .015))
        out.append(box((2.1, .945, -1.5 * i), (3.5, .012, .04), '#b5a9c2'))
    put('platform', *out, ao=False)
    roof = []
    for z in (-3.75, -11.25):
        roof += [tube((2.7, .9, z), (2.7, 5.1, z), .15, PURPLE, .12, 10), tube((2.7, 4.2, z), (.9, 5.35, z), .08, PURPLE, .06, 6), tube((2.7, 4.2, z), (4.4, 5.1, z), .08, PURPLE, .06, 6),
                 box((2.7, 1.1, z), (.5, .4, .5), YELLOW, .06)]
    section = [(.35, 5.62), (2.7, 5.05), (5.1, 5.5), (5.1, 5.68), (2.7, 5.25), (.35, 5.8)]
    roof.append(extrude(section, -15, 0, CYAN, axis=2))
    for i in range(6):
        roof.append(extrude([(x, y + .03) for x, y in section], -15 + 2.5 * i + .15, -15 + 2.5 * i + .5, PAPER, axis=2))
    roof.append(box((.42, 5.7, -7.5), (.18, .34, 15), YELLOW, .05))
    roof += [box((1.5, 5.24, z), (.24, .08, 2.2), '#fff4c8', .02, 1) for z in (-3.75, -11.25)]
    put('canopy', *roof, reach=1.4, strength=.6)
    wall = [gradient(box((0, 4.2, -7.5), (1.2, 8.4, 15), '#ff8a5c', .08), 0, 8.4, bottom=.8), box((-.1, .8, -7.5), (1.3, 1.6, 15), '#7d3fb8', .05), box((-.12, 8.5, -7.5), (1.6, .5, 15), PAPER, .08)]
    for z in (-3.75, -11.25):
        opening = [(-2.1, 2.2), (2.1, 2.2), (2.1, 5)] + [(2.1 * math.cos(a), 5 + 2.1 * math.sin(a)) for a in np.linspace(.3, math.pi - .3, 7)] + [(-2.1, 5)]
        glass = extrude([(q[1], z + q[0]) for q in opening], -.72, -.62, '#8fe3f5', axis=0, glow=.45)
        frame = extrude([(2 + (q[1] - 2) * 1.08, z + q[0] * 1.13) for q in opening], -.68, -.58, PAPER, axis=0)
        wall += [glass, frame]
        wall += [box((-.75, 4.4, z + o), (.08, 5.0 if o == 0 else 4.2, .12), PAPER) for o in (-1.05, 0, 1.05)] + [box((-.75, 4.6, z), (.08, .12, 4.2), PAPER)]
        wall += [box((-.7, 4.2, z - 3.75), (.5, 8.0, .7), '#ffb07a', .08)]
    put('terminal', *wall, ao=False)
    kiosk = [box((0, 1.05, 0), (.85, 2.1, 1.1), PINK, .07), box((-.44, 1.3, 0), (.03, 1.2, .8), '#bff3ff', 0, .7), box((-.45, .45, 0), (.04, .24, .7), INK)] + [
        box((-.46, .95 + .3 * i, -.27 + .27 * j), (.05, .17, .13), (YELLOW, CYAN, LIME)[(i + j) % 3], .02) for i in range(3) for j in range(3)]
    put('kiosk', *kiosk, ground=0)


def rock(name, seed, size, color):
    rng = np.random.default_rng(seed)
    lumps = [rbox((rng.uniform(-.5, .5) * size[0], size[1] * rng.uniform(.2, .55), rng.uniform(-.45, .45) * size[2]),
                  np.array(size) * rng.uniform(.26, .5, 3), .25, rotation(rng.uniform(-.35, .35), rng.uniform(0, 3), rng.uniform(-.3, .3))) for _ in range(6)]
    m = solid(union(*lumps, k=.25), (-size[0] * 1.1, -.2, -size[2] * 1.1), (size[0] * 1.1, size[1] * 1.3, size[2] * 1.1), max(size) / 22, 420, rgb(color))
    vs, ns, ts, src = smooth_normals(m.v, m.t, 24)
    m = Mesh(vs, ns, ts, m.c[src])
    band = .86 + .14 * np.sign(np.sin(m.v[:, 1] * 9 / size[1] * 2))
    m.c[:, :3] *= band[:, None]
    top = (m.n[:, 1] > .72) & (m.v[:, 1] > size[1] * .3)
    m.c[top, :3] = np.array(rgb('#8ecb57')) * .96
    put(name, gradient(m, 0, size[1], bottom=.72), reach=2, strength=.5)


def rotation(x, y, z):
    from mathutils import Euler
    return Euler((x, y, z)).to_matrix()


def park():
    v = [(0, .0), (.25, .5), (1.4, 1.1), (4, 1.7), (9, 2.4), (19, 3.6)]
    rng = np.random.default_rng(3)
    nz = 9
    pts, t = [], []
    for j in range(nz + 1):
        for i, (x, y) in enumerate(v):
            wave = 0 if j in (0, nz) else rng.uniform(-.22, .22) * min(i, 3)
            pts.append((x, y + wave, -45 * j / nz))
    n = len(v)
    for j in range(nz):
        for i in range(n - 1):
            a = j * n + i
            t += [(a, a + 1, a + n), (a + 1, a + n + 1, a + n)]
    vs, ns, ts, src = smooth_normals(np.array(pts), np.array(t), 50)
    if ns[:, 1].mean() < 0:
        ns, ts = -ns, ts[:, ::-1]
    c = np.array([mix('#6fb648', '#a6da63', min(1, p[1] / 3)) + (0,) for p in vs])
    put('berm', Mesh(vs, ns, ts, c), ao=False)
    fence = [box((0, .55 + .42 * i, -7.5), (.07, .13, 15), PAPER, .02) for i in range(2)] + [box((0, .55, -2.5 * i - 1.25), (.13, 1.1, .16), PAPER, .03) for i in range(6)]
    put('fence', *fence, ground=0)
    rock('rock_a', 5, (3.4, 6.5, 3.6), '#e08a5b')
    rock('rock_b', 9, (4.2, 10.5, 4.4), '#d9774f')
    rock('rock_c', 12, (1.2, 1.3, 1.2), '#c9b7c9')
    peak = []
    for x, z, r, h in ((0, 0, 13, 30), (-11, 5, 9, 19), (12, 4, 10, 22)):
        def cone(bm, x=x, z=z, r=r, h=h):
            bmesh.ops.create_cone(bm, cap_ends=False, segments=9, radius1=r, radius2=.2, depth=h)
            q = np.random.default_rng(int(h))
            bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1], cuts=3)
            for p in bm.verts:
                k = 1 + q.uniform(-.16, .16)
                p.co = Vector((p.co.x * k + x, p.co.z + h / 2, p.co.y * k + z))
        m = hard(cone, '#8d86c9', angle=20)
        k = m.v[:, 1] / h
        m.c[:, :3] = np.where(k[:, None] > .68, rgb('#f7f3ff'), np.array(rgb('#8d86c9')) * (.82 + .3 * k[:, None]))
        peak.append(m)
    put('peaks', *peak, ao=False)


def tunnel():
    """Tall horseshoe bore with room for the camera, light hoops and a mural stripe."""
    profile = [(-5.3, 0)] + [(5.3 * math.cos(a), 4.6 + 5.6 * math.sin(a)) for a in np.linspace(math.pi, 0, 15)] + [(5.3, 0)]
    v, t, c = [], [], []
    for a, b in zip(profile, profile[1:]):
        for lo, hi in ((0, -7.5), (-7.5, -15)):
            base = len(v)
            v += [(*a, lo), (*b, lo), (*b, hi), (*a, hi)]
            t += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
            y = (a[1] + b[1]) / 2
            c += [(*mix('#5a4a96', '#372c69', min(1, y / 9)), 0)] * 4
    vs, ns, ts, src = smooth_normals(np.array(v, float), np.array(t), 40)
    if (ns * (np.array([0, 4, -7.5]) - vs)).sum(1).mean() < 0:
        ns, ts = -ns, ts[:, ::-1]
    bore = Mesh(vs, ns, ts, np.array(c)[src])
    out = [bore]
    for s in (-1, 1):
        out += [box((s * 4.9, .3, -7.5), (.8, .6, 15), '#7a6cb8', .05), box((s * 5.2, 1.9, -7.5), (.08, .5, 15), PINK, 0, .35), box((s * 5.2, 2.5, -7.5), (.08, .28, 15), YELLOW, 0, .35)]
    for z, color in ((-3.75, CYAN), (-11.25, PINK)):
        for a, b in zip(profile, profile[1:]):
            out.append(tube((a[0] * .965, a[1] * .985, z), (b[0] * .965, b[1] * .985, z), .1, color, sides=5, glow=1))
        out += [box((s * 1.6, 9.75, z + 3.6), (.3, .1, 3), '#fff4c8', .02, 1) for s in (-1, 1)]
    put('tunnel', *out, ao=False)
    face = []
    outer = [(-15, 0), (-15, 13.5), (15, 13.5), (15, 0)]
    inner = profile
    # Portal wall as a fan of quads between the bore edge and the rectangular face.
    rim = []
    for x, y in inner:
        d = np.array([x, y - 4.6])
        k = min(15 / max(abs(d[0]), 1e-6), 8.9 / d[1] if d[1] > 1e-6 else 1e9)
        rim.append((d[0] * k, 4.6 + d[1] * k) if y > .01 else (15 * np.sign(x), 0))
    vv, tt = [], []
    for z in (0,):
        for (a, b, p, q) in zip(inner, inner[1:], rim, rim[1:]):
            base = len(vv)
            vv += [(*a, z), (*b, z), (*q, z), (*p, z)]
            tt += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
    vs, ns, ts, _ = smooth_normals(np.array(vv, float), np.array(tt))
    if ns[:, 2].mean() < 0:
        ns, ts = -ns, ts[:, ::-1]
    wall = Mesh(vs, ns, ts, np.tile([*rgb('#ff9a62'), 0], (len(vs), 1)))
    face.append(gradient(wall, 0, 13, bottom=.75))
    for a, b in zip(profile, profile[1:]):
        face.append(tube((a[0] * 1.02, a[1] * 1.01, .15), (b[0] * 1.02, b[1] * 1.01, .15), .34, PAPER, sides=8))
    face += [box((0, 13.6, -.4), (30.6, .8, 1.6), PURPLE, .1), box((0, 11.75, .22), (9.4, 1.9, .3), INK, .08)]
    for s in (-1, 1):
        face += [box((s * 11, 6.7, .2), (1.4, 13.4, .8), '#ffb585', .1), box((s * 6.6, 8.6, .35), (.5, .5, .4), YELLOW, .1, 1)]
    put('portal', *face, ao=False)


# ---------- trains. Origin at the centre of the 18 m body, front towards +Z, matching the collision box ----------
def train(name, body, accent, moving=False):
    L, W, H = 18.0, 2.0, 3.2
    out = []
    section = [(-.86, .34), (-1.0, .62), (-1.0, 2.5), (-.88, 2.92), (-.66, 3.08), (.66, 3.08), (.88, 2.92), (1.0, 2.5), (1.0, .62), (.86, .34)]

    def loft(bm, z0=-L / 2, z1=L / 2):
        stations = [(z0, .80, .12), (z0 + .22, .93, .04), (z0 + .75, 1, 0), (z1 - 1.5, 1, 0), (z1 - .55, .95, .0), (z1 - .12, .84, .02), (z1, .72, .1)]
        loops = [[bm.verts.new((x * k, .34 + (y - .34) * (1 - drop * .6) + drop * .1, z)) for x, y in section] for z, k, drop in stations]
        for a, b in zip(loops, loops[1:]):
            for i in range(len(section)):
                bm.faces.new((a[i - 1], a[i], b[i], b[i - 1]))
        bm.faces.new(loops[0]); bm.faces.new(list(reversed(loops[-1])))
    shell = hard(loft, body, angle=50)
    out.append(gradient(shell, .2, 1.6, bottom=.82))
    out.append(box((0, 3.12, -.2), (1.62, .16, L - 1.4), '#5b5378', .05))
    for s in (-1, 1):
        out.append(box((s * .74, 3.185, -.2), (.09, .05, L - 1.5), YELLOW, .015))
        out.append(box((s * 1.0, .86, -.35), (.035, .34, L - 2.6), accent))
        out.append(box((s * 1.0, 1.10, -.35), (.04, .07, L - 2.6), PAPER))
        out.append(box((s * .985, 2.62, -.35), (.06, .1, L - 2.8), accent))
    for i in range(7):  # Roof chevrons tell the player the roof is runnable.
        for w in (-1, 1):
            out.append(extrude([(0, 6 - 2 * i), (0, 5.72 - 2 * i), (w * .4, 6.14 - 2 * i), (w * .4, 6.42 - 2 * i)], 3.2, 3.206, LIME, axis=1, glow=.25))
    for s in (-1, 1):
        for i, z in enumerate((-7.2, -4.05, -.9, 2.25, 5.4)):
            out.append(box((s * .995, 1.86, z), (.05, .98, 1.72), INK, .02))
            out.append(box((s * 1.004, 1.87, z), (.045, .84, 1.58), '#8fe9ff', .02, .5))
            out.append(box((s * 1.012, 2.1, z - .2), (.04, .14, .8), '#e9fdff', 0, .5))
        for z in (-5.62, 3.82):
            out.append(box((s * .995, 1.42, z), (.055, 2.08, 1.16), accent, .03))
            out += [box((s * 1.008, 1.62, z + o), (.05, 1.0, .4), '#8fe9ff', .02, .5) for o in (-.27, .27)]
            out.append(box((s * 1.012, 1.42, z), (.05, 2.0, .035), INK))
    nose = L / 2
    out.append(box((0, 1.98, nose - .15), (1.34, .98, .34), INK, .1, segments=2))
    out.append(box((0, 2.0, nose - .01), (1.18, .8, .1), '#4f6fae', .04, .15))
    out.append(box((-.24, 2.12, nose + .042), (.5, .3, .01), '#a9d8ff', 0, .2, roll=.5))
    out.append(box((0, 2.72, nose - .16), (1.0, .26, .3), INK, .05))
    out.append(box((0, 2.72, nose + .0), (.86, .17, .02), YELLOW if not moving else '#ff5a3c', 0, 1))
    for s in (-1, 1):
        out.append(tube((s * .5, .98, nose - .18), (s * .5, .98, nose + .02), .2, PAPER, sides=14))
        out.append(tube((s * .5, .98, nose - .1), (s * .5, .98, nose + .035), .145, '#fff6c0', sides=14, glow=.45))
        out.append(box((s * .5, .98, -nose - .0), (.2, .12, .06), '#ff4d6d', .02, 1))
    out.append(box((0, .5, nose - .16), (1.5, .32, .4), accent, .08))
    for i in range(5):
        out.append(box((-.56 + .28 * i, .5, nose + .046), (.12, .2, .012), PAPER if i % 2 else YELLOW, 0, 0, roll=.45))
    out += [box((0, 1.5, -nose + .02), (1.1, 1.3, .1), INK, .05), box((0, 1.98, -nose - .02), (.8, .4, .08), '#8fe9ff', .02, .4)]
    out.append(box((0, .32, 0), (1.5, .34, L - 1.8), '#3a3350', .04))
    for z in (-6.2, 6.2):
        for q in (-.75, .75):
            for s in (-1, 1):
                out.append(tube((s * .5, .3, z + q), (s * .66, .3, z + q), .27, '#8b84a6', sides=12))
        out += [box((s * .74, .36, z), (.16, .3, 2.3), '#544c70', .05) for s in (-1, 1)]
    for z in (-3.4, 3.0):
        out.append(box((0, 3.17, z), (.02, .02, .02), INK))
    if moving:
        out += [box((s * .82, 3.0, nose - .5), (.18, .2, .3), '#ff5a3c', .05, 1) for s in (-1, 1)]
    put(name, *out, reach=1.0, strength=.6, ground=0)


def ramp():
    """4.4 m wedge. Its surface matches the climb used by the collision code: 0 at +4.4 to 3.2 at 0."""
    out = [extrude([(4.4, .0), (4.4, .05), (0, 3.2), (0, 0)][::-1], -.9, .9, '#5b5378', axis=0)]
    for m in out:
        m.v = m.v[:, [0, 1, 2]]
    side = [(0, 4.4), (.05, 4.4), (3.2, 0), (0, 0)]
    out = [extrude(side, -.92, .92, '#4c4470', axis=0)]
    slope = math.atan2(3.15, 4.4)
    length = math.hypot(3.15, 4.4)
    n = np.array([0, math.cos(slope), math.sin(slope)])
    mid = np.array([0, .05 + 3.15 / 2, 2.2])
    out.append(box(mid + n * .02, (1.7, .05, length), YELLOW, pitch=slope))
    for s in (-1, 1):
        out.append(box(mid + n * .09 + [s * .87, 0, 0], (.12, .18, length), PINK, .03, pitch=slope))
    for i in range(4):
        for w in (-1, 1):
            z = 1.75 - i * 1.15
            m = extrude([(0, z), (0, z - .34), (w * .56, z + .1), (w * .56, z + .44)], .045, .055, INK, axis=1)
            c, s_ = math.cos(slope), math.sin(slope)
            r = np.array([[1, 0, 0], [0, c, -s_], [0, s_, c]])
            out.append(Mesh(m.v @ r.T + mid, m.n @ r.T, m.t, m.c))
    put('ramp', *out, reach=.5, ground=0)


# ---------- hazards. Bounds follow the existing collision boxes ----------
def chevrons(x0, x1, y, h, z, color, up, count=4, glow=0.0):
    out, step_ = [], (x1 - x0) / count
    for i in range(count):
        c = x0 + step_ * (i + .5)
        for w in (-1, 1):
            tip, foot = (y + h / 2, y - h / 2 + h * .42) if up else (y - h / 2, y + h / 2 - h * .42)
            t = h * .42 * (-1 if up else 1)
            pts = [(c, tip), (c, tip + t), (c + w * step_ * .36, foot - (h * .42 if up else 0) + (0 if up else h * .42)), (c + w * step_ * .36, foot + (0 if up else 0))]
            out.append(extrude(pts, z - .012, z + .012, color, glow=glow))
    return out


def hazards():
    # Hurdle: pink and white, arrows up. Jump.
    out = [box((0, .62, 0), (1.9, .42, .13), PINK, .045, segments=2), box((0, .62, .07), (1.78, .3, .012), PAPER, 0, .1), box((0, .62, -.07), (1.78, .3, .012), PAPER)]
    out += chevrons(-.86, .86, .62, .25, .083, PINK, True, 5, .15)
    out.append(box((0, .82, 0), (1.9, .06, .16), YELLOW, .02, .35))
    for s in (-1, 1):
        out += [box((s * .8, .32, 0), (.1, .62, .1), INK, .02), box((s * .8, .06, .02), (.14, .12, .62), INK, .04), box((s * .8, .06, .3), (.15, .13, .1), YELLOW, .03)]
    put('hurdle', *out, ground=0, reach=.5)
    # Second jump hazard for keyboard and touch courses.
    out = [box((0, .34, 0), (1.86, .6, .46), YELLOW, .1, segments=2), box((0, .72, 0), (1.7, .22, .34), INK, .07)]
    out += chevrons(-.84, .84, .36, .38, .245, INK, True, 4) + [box((s * .62, .87, 0), (.16, .1, .16), '#ff5a3c', .04, 1) for s in (-1, 1)]
    put('barricade', *out, ground=0, reach=.5)
    # Overhead gate: purple and yellow, arrows down. Duck.
    out = [box((0, 1.78, 0), (2.1, 1.12, .3), PURPLE, .1, segments=2), box((0, 1.78, .155), (1.92, .92, .012), YELLOW, 0, .15)]
    out += chevrons(-.9, .9, 1.80, .62, .17, INK, False, 3)
    out += [box((0, 1.245, 0), (2.06, .09, .34), PINK, .03, .7), box((0, 2.38, 0), (2.14, .1, .36), INK, .03)]
    for s in (-1, 1):
        out += [tube((s * 1.0, 0, 0), (s * 1.0, 2.36, 0), .07, PAPER, sides=8), box((s * 1.0, .08, 0), (.3, .16, .56), INK, .05)]
        out += [box((s * 1.0, .45 + .36 * i, 0), (.155, .16, .155), PINK, .02) for i in range(2)]
    put('gate', *out, ground=0, reach=.5)
    # Equipment cart: sports balls and crates.
    out = [box((0, .3, 0), (1.8, .12, 1.16), INK, .04), box((-.88, .55, 0), (.06, .5, 1.1), PAPER, .02), box((.88, .55, 0), (.06, .5, 1.1), PAPER, .02),
           box((0, .5, .55), (1.76, .32, .06), PINK, .03), box((0, .5, -.55), (1.76, .32, .06), PINK, .03)]
    out += chevrons(-.8, .8, .5, .22, .59, PAPER, True, 5)
    out += [tube((x - .05, .14, z), (x + .05, .14, z), .14, '#6b6388', sides=10) for x in (-.7, .7) for z in (-.42, .42)]
    for x, y, z, r, c in ((-.6, .66, .24, .25, '#ff8c2e'), (-.12, .68, .2, .26, PAPER), (.4, .66, .24, .25, LIME), (-.36, .68, -.24, .26, CYAN), (.14, .68, -.26, .25, YELLOW), (.62, .66, -.18, .24, PURPLE)):
        def ball(bm, x=x, y=y, z=z, r=r):
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
            for p in bm.verts:
                p.co += Vector((x, y, z))
        out.append(hard(ball, c, angle=60))
    put('cart', *out, ground=0, reach=.45)
    cones = []
    for x, z in ((-.62, .02), (0, -.06), (.62, .03)):
        cones += [box((x, .035, z), (.5, .07, .5), INK, .02), tube((x, .05, z), (x, .8, z), .2, '#ff6a2b', .045, 14), tube((x, .3, z), (x, .44, z), .153, PAPER, .126, 14, .2), tube((x, .56, z), (x, .64, z), .098, PAPER, .083, 14, .2)]
    put('cones', *cones, ground=0, reach=.35)


# ---------- collectibles ----------
BOLT = [((x - 161) / 184, -(y - 101) / 184) for x, y in [(167, 9), (110, 117), (156, 117), (147, 193), (213, 89), (165, 89), (189, 9)]]


def star(r0, r1, n=5):
    return [((r0 if i % 2 == 0 else r1) * math.sin(i * math.pi / n), (r0 if i % 2 == 0 else r1) * math.cos(i * math.pi / n)) for i in range(2 * n)]


def collectibles():
    ring = [(.36 * math.cos(a), .36 * math.sin(a)) for a in np.arange(26) * 2 * math.pi / 26]
    coin = [extrude(ring, -.04, .04, '#ffb400', bevel=.022, segments=2), extrude([(x * .76, y * .76) for x, y in ring], -.046, .046, '#ffd94a'),
            extrude([(x * .46, y * .46) for x, y in BOLT], -.062, .062, '#fff3b0', bevel=.008, glow=.35)]
    put('coin', *coin, reach=.12, strength=.5)
    low, high = (-.6, -.6, -.35), (.6, .7, .35)
    arc = cut(torus((0, .0, 0), .26, .1, 2), half(1, -.0, 1))
    legs = mirror(capsule((.26, 0, 0), (.26, .2, 0), .1))
    tips = mirror(intersect(capsule((.26, .2, 0), (.26, .34, 0), .108), half(1, .21, 1)))
    put('power_magnet', solid(union(arc, legs), low, high, .016, 700, rgb(PINK), .15), solid(tips, low, high, .015, 260, rgb('#f4f7ff')),
        *[extrude([(x * .3 + s * .0, y * .3 + .46) for x, y in BOLT], -.03, .03, YELLOW, glow=1) for s in (0,)], reach=.2, strength=.5)
    puffy = polygon(star(.46, .24), -.07, .07, r=.05)
    dome = lambda p: puffy(p) - .05 * np.clip(1 - np.linalg.norm(p[:, :2], axis=1) / .4, 0, 1)
    digits = [polygon([(-.17, .08), (-.17, .15), (.0, .15), (.0, .0), (-.1, -.08), (.0, -.08), (.0, -.15), (-.18, -.15), (-.18, -.07), (-.07, .02), (-.07, .08)], -.16, .16, r=.01),
              polygon([(.03, .07), (.09, -.04), (.03, -.15), (.1, -.15), (.13, -.09), (.16, -.15), (.23, -.15), (.17, -.04), (.23, .07), (.16, .07), (.13, .01), (.10, .07)], -.16, .16, r=.008)]
    put('power_multiplier', solid(dome, low, high, .016, 800, rgb(YELLOW), .25), solid(union(*digits), low, high, .009, 900, rgb(PURPLE)), reach=.2, strength=.5)
    sneaker = union(ellipsoid((0, .02, -.14), (.11, .16, .14)), ellipsoid((0, -.05, .1), (.12, .1, .2)), k=.07)
    sneaker = cut(cut(sneaker, half(1, -.12, -1)), ellipsoid((0, .2, -.15), (.07, .1, .085)), k=.02)
    sole = lambda p: np.maximum(np.maximum(np.abs(p[:, 0]) - .125 + .16 * np.maximum(np.abs(p[:, 2]) - .16, 0), np.abs(p[:, 2] - .01) - .3), np.abs(p[:, 1] + .145) - .035)
    wing = polygon([(-.02, -.1), (.16, -.3), (.22, -.24), (.13, -.12), (.2, -.12), (.1, .0)], .12, .15, 0, r=.01)
    pieces = [solid(sneaker, low, high, .015, 560, rgb(CYAN), .1), solid(sole, low, high, .015, 300, rgb(PAPER)), solid(wing, low, high, .011, 200, rgb(YELLOW), .5)]
    pieces += [tube((0, -.2 - .05 * i, 0), (0, -.225 - .05 * i, 0), .1, YELLOW, sides=12, glow=.3) for i in range(3)]
    shoe = join(pieces)
    put('power_sneakers', shoe.moved((.17, .08, .03), 1, .12), shoe.moved((-.17, .08, -.03), 1, .12, True), reach=.2, strength=.5)
    key = union(torus((0, .3, 0), .17, .055, 2), capsule((0, .1, 0), (0, -.42, 0), .05), rbox((.1, -.24, 0), (.1, .035, .04), .02), rbox((.12, -.37, 0), (.12, .035, .04), .02), k=.02)
    put('key', solid(key, low, high, .014, 900, rgb('#ffc93a'), .15), extrude([(x * .22, y * .22 + .3) for x, y in BOLT], -.05, .05, PINK, glow=.8), reach=.2, strength=.4)
    put('letter', box((0, 0, 0), (.78, .78, .5), PINK, .11, .12, 3), box((0, 0, 0), (.6, .6, .52), PAPER, .05, .05), reach=.2, strength=.4)
    halo = solid(torus((0, 0, 0), .62, .022, 1), (-.7, -.1, -.7), (.7, .1, .7), .014, 520, rgb(YELLOW), 1)
    put('halo', halo, ao=False)


def sweeper():
    """Sweep bot: the vehicle that follows the last runner in a road race. Front faces -Z."""
    low, high = (-1.0, 0, -1.1), (1.0, 2.6, 1.1)
    hull = union(rbox((0, .82, .05), (.58, .46, .62), .3), ellipsoid((0, .78, -.35), (.5, .36, .42)), k=.14)
    skirt = intersect(grow(hull, .035), slab(1, .38, .62))
    band = intersect(grow(hull, .016), slab(1, 1.0, 1.1))
    screen = intersect(grow(hull, .03), rbox((0, .84, -.75), (.34, .17, .5), .1))
    eyes = mirror(intersect(grow(hull, .042), ellipsoid((.15, .85, -.75), (.07, .1, .5))))
    out = [solid(hull, low, high, .034, 1200, rgb(PURPLE)), solid(skirt, low, high, .03, 700, rgb(INK)), solid(band, low, high, .024, 700, rgb(YELLOW), .3),
           solid(screen, low, high, .022, 420, rgb(INK)), solid(eyes, low, high, .014, 420, rgb(LIME), 1)]
    out += [tube((0, 1.24, .1), (0, 1.36, .1), .16, INK, sides=12), tube((0, 1.36, .1), (0, 1.56, .1), .13, '#ff9d2e', .09, 12, 1)]
    out += [tube((s * .4, 1.2, .42), (s * .46, 2.35, .5), .025, PAPER, sides=6) for s in (-1, 1)]
    for s in (-1, 1):  # Chequered race flags.
        for i in range(3):
            for j in range(4):
                out.append(box((s * (.46 + .0), 2.24 - .13 * i, .57 + .13 * j), (.02, .13, .13), INK if (i + j) % 2 else PAPER))
    put('sweeper', *out, reach=.5, strength=.6, ground=0)
    bristles = []
    for i in range(16):
        a = i * math.pi / 8
        bristles.append(box((math.sin(a) * .3, 0, math.cos(a) * .3), (.12, .12, .24), (LIME, YELLOW)[i % 2], .02, yaw=a))
    bristles += [tube((0, -.06, 0), (0, .1, 0), .2, INK, sides=12)]
    put('sweeper_brush', *bristles, reach=.2)
    wheel = [tube((-.09, 0, 0), (.09, 0, 0), .27, INK, sides=16, bevel=.03), tube((-.1, 0, 0), (.1, 0, 0), .15, PINK, sides=8)]
    put('sweeper_wheel', *wheel, ao=False)


track(); hoarding(); city(); street(); bunting(); gantry(); arch(); station(); park(); tunnel()
tower('tower_a', 9, 10, 30, '#ff9f6b', '#5b6fd0', PAPER, 11, 5, 'step')
tower('tower_b', 10, 11, 24, '#5cc6d8', '#fff1b8', PAPER, 9, 5, 'plant')
tower('tower_c', 8.5, 10, 36, '#8f7fe8', '#ffe28a', '#efe7ff', 13, 4, 'fins')
tower('tower_d', 10, 10, 21, '#ff7f9f', '#7de0f0', '#fff0f3', 7, 4, 'dome')
tree('tree_a', '#5cb947', 1); tree('tree_b', '#86c93f', 4, 3.9); tree('tree_pink', '#ff9cc4', 8, 3.2); tree('pine', '#2f9e6b', 2, 4.4, 'pine')
train('train_cyan', '#19bfe0', PINK); train('train_yellow', '#ffc21f', PURPLE); train('train_purple', '#8a4be0', YELLOW)
train('train_express', '#ff4d5e', PAPER, True)
ramp(); hazards(); collectibles(); sweeper()
glb = Glb('MotionLeague obstacle-run-art world.py')
for name, m in parts.items():
    glb.add(m, name)
glb.save(OUTPUT)
print('total', sum(len(m.v) for m in parts.values()), 'verts', sum(len(m.t) for m in parts.values()), 'tris')
