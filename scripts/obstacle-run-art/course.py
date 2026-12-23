"""Builds public/sprint/assets/course.glb: biome obstacles and trackside structures for the pattern-based course.

Usage: Blender -b --factory-startup -P course.py -- <output.glb>
Everything here is authored for MotionLeague; no third-party model is read.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlart import *

OUTPUT = sys.argv[sys.argv.index('--') + 1]
INK, PAPER, YELLOW, PURPLE, PINK, LIME, CYAN = '#2a2233', '#fff6e6', '#ffc800', '#6a1fd0', '#ff2f8e', '#a7d82e', '#12c8e6'
STEEL, CONCRETE, DARK, ORANGE, WOOD, ROCK = '#b9c2d6', '#c9c3d3', '#4a4260', '#ff7a2b', '#b9713f', '#e08a5c'
parts = {}


def put(name, *meshes, ao=True, **options):
    m = join(meshes, name)
    if ao:
        bake(m, **{'reach': .7, 'rays': 24, 'strength': .7, 'ground': 0, **options})
    parts[name] = m
    print(name, len(m.v), len(m.t))


def stripes(x0, x1, y, h, z, count=7):
    """Hazard tape facing the runner: slanted ink bars over a yellow board."""
    step, out = (x1 - x0) / count, [box(((x0 + x1) / 2, y, z), (x1 - x0, h, .03), YELLOW, 0, .15)]
    for i in range(count):
        c = x0 + step * (i + .5)
        pts = [(c - step * .05, y - h / 2), (c + step * .32, y - h / 2), (c + step * .05, y + h / 2), (c - step * .32, y + h / 2)]
        out.append(extrude(pts, z + .012, z + .022, INK))
    return out


def arrow(x, y, z, w, h, color, up, glow=.2):
    k = 1 if up else -1
    pts = [(x, y + k * h / 2), (x + w / 2, y), (x + w * .2, y), (x + w * .2, y - k * h / 2), (x - w * .2, y - k * h / 2), (x - w * .2, y), (x - w / 2, y)]
    return extrude(pts, z - .012, z + .012, color, glow=glow)


def blob(items, vox, tris, color, k=.12):
    lo = np.min([np.array(c) - np.array(r) for c, r in items], axis=0) - .1
    hi = np.max([np.array(c) + np.array(r) for c, r in items], axis=0) + .1
    shape = union(*[rbox(c, tuple(np.array(r)), .22 * min(r)) for c, r in items], k=k)
    return solid(shape, tuple(lo), tuple(hi), vox, tris, rgb(color))


# ---------- low hazards: jump. Collision height .9 ----------
def low():
    out = [tube((-.94, .42, 0), (.94, .42, 0), .38, WOOD, .36, 14, bevel=.02)]
    out += [tube((s * .94, .42, 0), (s * .975, .42, 0), r, c, sides=14) for s in (-1, 1) for r, c in ((.33, '#f0c48a'), (.2, WOOD), (.1, '#f0c48a'))]
    out += [box((x, .8, .02), (.5, .07, .4), LIME, .03) for x in (-.5, .35)]
    out += [tube((.3, .5, .3), (.42, .62, .44), .09, WOOD, .07, 8), box((0, .44, .385), (1.2, .3, .03), PAPER, .01, .1)]
    out += [arrow(x, .44, .41, .3, .24, PINK, True) for x in (-.36, 0, .36)]
    put('log', *out)
    out = [blob([((-.5, .34, 0), (.42, .36, .3)), ((.1, .4, -.02), (.4, .42, .32)), ((.62, .3, .03), (.32, .32, .28))], .045, 620, ROCK)]
    out += [box((0, .42, .345), (1.3, .28, .03), PAPER, .01, .1)] + [arrow(x, .42, .37, .28, .22, PINK, True) for x in (-.42, 0, .42)]
    put('rocks', *out)
    out = [box((-.55, .37, .02), (.72, .7, .5), PINK, .1, segments=2), box((.18, .3, -.02), (.62, .56, .56), CYAN, .09, segments=2), box((.7, .42, .02), (.44, .8, .46), YELLOW, .09, segments=2),
           box((.18, .7, -.02), (.5, .2, .4), PURPLE, .06), box((-.55, .77, .02), (.26, .1, .06), INK, .02), box((.7, .86, .02), (.18, .08, .06), INK, .02)]
    out += [box((x, y, z), (w, .06, .02), PAPER) for x, y, z, w in ((-.55, .5, .28, .6), (-.55, .26, .28, .6), (.18, .3, .27, .5), (.7, .56, .26, .34), (.7, .28, .26, .34))]
    out += [tube((x, .05, z), (x + .05, .05, z), .05, INK, sides=8) for x in (-.8, -.35, .6, .8) for z in (-.16, .18)]
    put('luggage', *out)


# ---------- high hazards: duck. Underside at 1.15 to 1.2 ----------
def high():
    out = [tube((-1.0, y, z), (1.0, y, z), r, c, sides=14) for y, z, r, c in ((1.42, 0, .2, ORANGE), (1.92, 0, .24, STEEL), (2.26, .02, .1, CYAN))]
    out += [tube((x, 1.42, 0), (x + .09, 1.42, 0), .245, INK, sides=14) for x in (-.6, .5)] + [tube((x, 1.92, 0), (x + .09, 1.92, 0), .285, INK, sides=14) for x in (-.25, .75)]
    out += [box((s * .98, 1.2, 0), (.12, 2.4, .34), DARK, .03) for s in (-1, 1)] + stripes(-.9, .9, 1.25, .16, .23)
    out += [arrow(x, 1.92, .26, .34, .36, YELLOW, False, .4) for x in (-.5, 0)]
    put('pipes', *out)
    out = [box((0, 1.78, 0), (2.0, 1.0, .3), INK, .07, segments=2), box((0, 1.26, 0), (1.96, .1, .34), PINK, .03, .7), box((0, 2.12, .16), (1.8, .2, .02), YELLOW, 0, .5)]
    out += [box((x, y, .16), (w, .08, .02), c, 0, .7) for x, y, w, c in ((-.5, 1.84, .7, LIME), (.52, 1.84, .5, PAPER), (-.42, 1.64, .86, PAPER), (.62, 1.64, .3, LIME))]
    out += [arrow(x, 1.44, .17, .24, .2, PINK, False, .8) for x in (-.7, 0, .7)] + [box((s * .97, 1.2, 0), (.1, 2.4, .16), STEEL, .03) for s in (-1, 1)]
    put('board', *out)
    out = [tube((-1.0, 1.44, 0), (1.0, 1.5, 0), .24, WOOD, .2, 12, bevel=.02), tube((-1.0, 1.95, -.04), (1.0, 1.88, .04), .15, '#9c5c33', .17, 12)]
    out += [tube((s * .95, 0, 0), (s * .95, 2.36, 0), .1, '#9c5c33', .08, 10) for s in (-1, 1)] + [blob([((-.55, 2.12, 0), (.4, .2, .26)), ((.05, 2.2, .02), (.42, .18, .28)), ((.6, 2.1, 0), (.34, .22, .26))], .05, 420, '#5cb947')]
    out += [box((0, 1.68, .22), (1.5, .4, .04), PAPER, .02, .1)] + [arrow(x, 1.68, .255, .34, .32, PINK, False) for x in (-.48, 0, .48)]
    put('branch', *out)


# ---------- blocks: change lane. Centre origin, collision 2.0 wide, 2.6 high, 4 m long ----------
def blocks():
    out = []
    for x, y, z, w, c in ((-.5, .5, 1.45, .96, WOOD), (.5, .5, 1.42, .96, '#d08a52'), (0, 1.46, 1.44, .96, '#d08a52'), (-.5, .5, .3, .96, '#d08a52'), (.5, .5, .3, .96, WOOD), (-.5, 1.46, .1, .96, WOOD), (.5, 1.46, .1, .96, '#d08a52'), (.1, 2.2, .3, .76, WOOD), (0, .62, -1.1, 1.3, '#d08a52')):
        out.append(box((x, y, z), (w, w, w), c, .04))
        f = z + w / 2 + .01
        out += [box((x, y + s * w * .42, f), (w * .96, w * .13, .04), '#8a4f2b', .01) for s in (-1, 1)] + [box((x, y, f), (w * 1.12, w * .12, .03), '#8a4f2b', .01, roll=.78)]
    out += stripes(-.95, .95, 1.0, .28, 2.0)
    put('crates', *out)
    out = [box((0, 1.3, 0), (1.96, 2.3, 3.9), CYAN, .05), box((0, .1, 0), (1.9, .2, 3.8), INK, .03), box((0, 2.5, 0), (2.0, .1, 3.96), PAPER, .03)]
    out += [box((s * .985, 1.3, -1.7 + .34 * i), (.05, 2.1, .14), '#0f9fbd') for s in (-1, 1) for i in range(11)]
    out += [box((s * .47, 1.3, 1.965), (.86, 2.1, .05), '#19d6f2', .03) for s in (-1, 1)] + [box((s * .16, 1.3, 2.0), (.05, 2.0, .05), PAPER) for s in (-1, 1)] + stripes(-.9, .9, .62, .3, 2.0)
    out += [extrude([(x * .9, y * .9 + 1.62) for x, y in [((a - 161) / 184, -(b - 101) / 184) for a, b in [(167, 9), (110, 117), (156, 117), (147, 193), (213, 89), (165, 89), (189, 9)]]], 1.995, 2.03, YELLOW, glow=.3)]
    put('container', *out)
    out = [box((s * .74, .34, -.1), (.46, .62, 3.0), INK, .2, segments=3) for s in (-1, 1)] + [tube((s * .5, .36, z), (s * 1.0, .36, z), .22, '#6b6388', sides=12) for s in (-1, 1) for z in (-1.2, -.1, 1.0)]
    out += [box((0, .95, -.35), (1.7, .7, 2.3), YELLOW, .14, segments=2), box((-.4, 1.8, .0), (.9, 1.1, 1.2), YELLOW, .08, segments=2), box((-.4, 1.86, .62), (.72, .74, .05), '#8fe9ff', .03, .4), box((-.4, 2.42, .0), (1.0, .1, 1.3), INK, .04),
            box((.35, 1.45, -1.0), (.8, .5, .8), ORANGE, .08), tube((.62, 1.7, -1.1), (.62, 2.2, -1.1), .07, INK, sides=8), box((-.4, 2.52, -.3), (.22, .14, .22), ORANGE, .04, 1)]
    out += [box((.5, 1.9, .55), (.26, .3, 1.7), YELLOW, .05, pitch=-.55), box((.5, 1.55, 1.5), (.22, 1.5, .26), YELLOW, .05, pitch=-.15), box((.42, .78, 1.7), (1.0, .56, .5), STEEL, .08)]
    out += [box((.42 + x, .48, 1.92), (.12, .2, .16), INK, .02) for x in (-.4, -.13, .13, .4)] + stripes(-.95, .1, .98, .26, 1.02, 4)
    put('digger', *out)
    out = [blob([((-.3, .9, .5), (.68, .95, 1.2)), ((.4, .7, .8), (.56, .75, .95)), ((.1, 1.3, -.7), (.8, 1.2, 1.1)), ((-.5, .5, -1.2), (.45, .55, .65))], .085, 1100, ROCK, .2)]
    out += [box((-.05, 1.05, 1.82), (1.4, .5, .06), PAPER, .03, .1)] + stripes(-.68, .58, 1.05, .34, 1.86, 5)
    out += [tube((x, 0, 1.8), (x, 1.0, 1.8), .05, INK, sides=6) for x in (-.6, .5)]
    put('boulder', *out)
    out = [box((s * .5, 1.2, z), (.94, 2.3, 1.0), c, .06, segments=2) for s, z, c in ((-1, 1.4, PINK), (1, 1.36, CYAN), (-1, .2, YELLOW), (1, .2, PURPLE), (-1, -1.0, CYAN), (1, -1.0, PINK))]
    out += [box((s * .5, 1.45, 1.905 - (s > 0) * .04), (.7, 1.3, .04), '#8fe9ff', .02, .5) for s in (-1, 1)] + [box((s * .5 + x, 1.1 + .36 * j, 1.94 - (s > 0) * .04), (.14, .2, .03), c, .01, .4) for s in (-1, 1) for x, c in ((-.22, ORANGE), (0, LIME), (.22, YELLOW)) for j in range(3)]
    out += [box((s * .5, .42, 1.905 - (s > 0) * .04), (.6, .26, .05), INK, .02) for s in (-1, 1)] + [box((0, 2.42, .2), (1.96, .12, 3.6), INK, .03)] + stripes(-.95, .95, .14, .2, 1.96)
    put('vending', *out)
    out = [box((0, 1.15, 0), (1.9, 2.0, 3.6), PURPLE, .08, segments=2), box((0, .1, 0), (1.98, .2, 3.8), INK, .03), box((0, 2.24, 0), (1.7, .2, 3.2), DARK, .05)]
    out += [tube((-.4, 2.3, z), (-.4, 2.58, z), .16, STEEL, sides=10) for z in (-.9, .9)] + [box((s * .96, 1.2, -1.3 + .3 * i), (.05, 1.2, .12), INK) for s in (-1, 1) for i in range(9)]
    out += [box((0, 1.4, 1.81), (1.3, .8, .05), YELLOW, .02, .2), extrude([(x * .62, y * .62 + 1.4) for x, y in [((a - 161) / 184, -(b - 101) / 184) for a, b in [(167, 9), (110, 117), (156, 117), (147, 193), (213, 89), (165, 89), (189, 9)]]], 1.83, 1.86, INK)] + stripes(-.9, .9, .5, .3, 1.82)
    put('generator', *out)


# ---------- freight wagon with a runnable roof, same 18 m box as the passenger trains ----------
def freight():
    out = [box((0, .42, 0), (1.8, .34, 17.6), INK, .05)]
    for i, c in enumerate((ORANGE, LIME, PINK)):
        z = 5.95 - 5.95 * i
        out += [box((0, 1.82, z), (1.96, 2.5, 5.7), c, .05), box((0, 3.13, z), (1.9, .13, 5.76), PAPER, .03)]
        out += [box((s * .985, 1.82, z - 2.5 + .42 * j), (.05, 2.2, .16), INK if j % 6 == 0 else c, .01) for s in (-1, 1) for j in range(13)]
        out += [extrude([(0, z + o), (0, z + o - .28), (w * .4, z + o + .14), (w * .4, z + o + .42)], 3.2, 3.206, PURPLE, axis=1) for o in (-1.6, 0, 1.6) for w in (-1, 1)]
    out += [box((s * .47, 1.8, 8.83), (.84, 2.2, .05), '#ff9a55', .03) for s in (-1, 1)] + stripes(-.9, .9, .9, .34, 8.88) + [box((s * .7, .45, 8.86), (.2, .16, .06), '#fff6c0', .02, .8) for s in (-1, 1)]
    for z in (-6.8, -2.2, 2.2, 6.8):
        out += [tube((s * .5, .3, z + q), (s * .66, .3, z + q), .27, '#8b84a6', sides=12) for q in (-.6, .6) for s in (-1, 1)]
    put('train_freight', *out, reach=1, strength=.6)


# ---------- trackside. Nothing below collides: posts stand outside the lanes, spans stay above the jetpack camera ----------
def trackside():
    out = [box((0, .14, 0), (.4, .28, .4), CONCRETE, .04), tube((0, .2, 0), (0, 3.7, 0), .06, DARK, sides=8), box((0, 3.3, .06), (.42, 1.1, .2), INK, .08, segments=2)]
    out += [tube((0, 3.3 + o, .16), (0, 3.3 + o, .2), .13, c, sides=14, glow=g) for o, c, g in ((.34, '#ff4d5e', .35), (0, YELLOW, .35), (-.34, LIME, 1))]
    put('signal', *out)
    out = [box((0, .55, 0), (.62, 1.0, 1.1), STEEL, .05), box((0, 1.1, 0), (.7, .1, 1.2), DARK, .03)] + [box((s * .32, .62, 0), (.03, .5, .7), YELLOW, .01, .1) for s in (-1, 1)] + [box((0, .5, .56), (.4, .5, .03), PURPLE, .01)]
    put('relay', *out)
    out = []
    for s in (-1, 1):
        out += [box((s * 3.82, .2, 0), (.42, .4, .5), CONCRETE, .04), box((s * 3.82, 4.9, 0), (.2, 9.6, .24), PURPLE, .03)]
        out += [box((s * 3.82, 1.2, 0), (.24, .5, .28), YELLOW, .02)] + [tube((s * 3.78, 8.2, 0), (s * 2.9, 9.5, 0), .05, PURPLE, sides=6)]
    out += [box((0, 9.6, 0), (7.9, .22, .26), PURPLE, .03)] + [tube((x, 9.5, 0), (x, 8.7, 0), .05, INK, sides=6) for x in (-2.2, 0, 2.2)] + [box((x, 9.02, 0), (.18, .2, .18), PAPER, .04) for x in (-2.2, 0, 2.2)]
    put('catenary', *out, ao=False)
    put('wires', *[tube((x, 8.65, 0), (x, 8.65, -15), .022, INK, sides=4) for x in (-2.2, 0, 2.2)], ao=False)
    out = [box((0, 9.40, 0), (17, .5, 3.4), PAPER, .06), box((0, 9.06, 0), (17, .24, 2.4), PURPLE, .04)]
    for z in (-1.62, 1.62):
        out += [box((0, 10.75, z), (17, .14, .14), PINK, .03), box((0, 10.20, z), (17, .08, .08), PINK)] + [box((-8.2 + 1.03 * i, 10.15, z), (.1, 1.2, .1), INK) for i in range(17)]
    for s in (-1, 1):
        out += [box((s * 5.2, 4.5, 0), (.7, 9.1, 2.2), CONCRETE, .08), box((s * 5.2, .5, 0), (.8, 1.0, 2.3), YELLOW, .05)]
    out += [tube((x, 9.6, .3), (x, 10.7, .3), .24, c, .18, 10) for x, c in ((-4.4, CYAN), (-2.7, YELLOW), (1.9, LIME), (3.0, PINK))] + [tube((x, 10.72, .3), (x, 11.02, .3), .16, '#e8a87c', .13, 10) for x in (-4.4, -2.7, 1.9, 3.0)]
    put('footbridge', *out, reach=1.2, strength=.6)
    out = [box((s * .9, 3.5, z), (.09, 7.0, .09), STEEL, .01) for s in (-1, 1) for z in (-3, 0, 3)] + [box((0, y, 0), (1.9, .1, 6.4), WOOD, .02) for y in (2.0, 4.2, 6.4)]
    out += [box((s * .9, y + .55, 0), (.05, .06, 6.2), STEEL) for s in (-1, 1) for y in (2.0, 4.2, 6.4)] + [box((-.93, y + .55, 0), (.03, .9, 6.0), c, 0, .05) for y, c in ((2.0, ORANGE), (4.2, LIME))]
    out += [box((-.95, 1.0, z), (.04, .06, 4.2), STEEL, pitch=.45) for z in (-1.5, 1.5)] + [box((.2, 2.35, 1.6), (.8, .5, 1.0), PAPER, .06), tube((.3, 4.25, -1.4), (.3, 4.75, -1.4), .26, CYAN, sides=10)]
    put('scaffold', *out)
    out = [box((0, 14, 0), (1.1, 28, 1.1), YELLOW, .06), box((-7, 27, 0), (24, .9, .9), YELLOW, .05), box((4.4, 26.2, 0), (2.2, 1.6, 1.4), DARK, .08), box((0, 28.6, 0), (.6, 3.0, .6), YELLOW, .05), box((-.9, 25.6, .9), (1.2, 1.6, 1.2), PAPER, .1)]
    out += [box((0, 1.6 + 2.6 * i, .57), (1.0, .12, .04), INK, roll=.9 * (-1) ** i) for i in range(10)] + [tube((-14, 26.6, 0), (-14, 15, 0), .05, INK, sides=4), box((-14, 14.4, 0), (1.6, 1.2, 1.6), PINK, .1)]
    out += [tube((0, 30, 0), (-15, 27.4, 0), .05, INK, sides=4), tube((0, 30, 0), (4.8, 27, 0), .05, INK, sides=4)]
    put('crane', *out, ao=False)
    out = [box((s * 2.1, 2.4, 0), (.18, 4.8, .22), DARK, .03) for s in (-1, 1)] + [box((0, 5.2, 0), (5.6, 2.9, .3), INK, .06), box((0, 6.76, .2), (5.0, .1, .5), YELLOW, .02, .5)]
    put('billboard', *out)
    out = [box((0, 1.1, 0), (2.3, .3, 13.6), INK, .05)] + [tube((0, 2.1, -6.4), (0, 2.1, 6.4), .98, PAPER, sides=18, bevel=.1)] + [tube((0, 2.1, z), (0, 2.1, z + .5), 1.01, c, sides=18) for z, c in ((-3.4, PINK), (2.9, PINK), (-.25, PURPLE))]
    out += [tube((0, 3.0, 0), (0, 3.4, 0), .4, DARK, sides=12)] + [tube((s * .7, .42, z), (s * .9, .42, z), .42, '#8b84a6', sides=14) for s in (-1, 1) for z in (-5.2, -4, 4, 5.2)]
    put('tanker', *out)
    out = [tube((0, 0, 0), (0, 9, 0), 2.1, PAPER, sides=16), tube((0, 9, 0), (0, 10.4, 0), 2.1, CYAN, .5, 16)] + [tube((0, y, 0), (0, y + .5, 0), 2.14, CYAN, sides=16) for y in (2, 6)] + [box((2.2, 4.8, 0), (.1, 9.4, .6), DARK)]
    put('silo', *out)
    out = [blob([((-7.4, 3.6, 0), (2.4, 4.2, 2.6)), ((7.4, 3.4, 0), (2.4, 4.0, 2.6)), ((-4.4, 9.0, .1), (3.2, 1.7, 2.1)), ((0, 10.2, 0), (3.6, 1.6, 2.0)), ((4.4, 9.1, -.1), (3.2, 1.7, 2.1))], .32, 1500, ROCK, .9)]
    put('rockarch', *out, reach=2, strength=.6)
    out = [tube((math.cos(a) * 2.2, .1, math.sin(a) * 2.2), (math.cos(a) * 2.2, 3.0, math.sin(a) * 2.2), .11, PAPER, sides=8) for a in np.arange(6) * math.pi / 3]
    out += [tube((0, 0, 0), (0, .2, 0), 2.7, CONCRETE, sides=18), tube((0, 3.0, 0), (0, 3.2, 0), 2.7, PAPER, sides=6), tube((0, 3.2, 0), (0, 4.7, 0), 2.7, PINK, .15, 6), tube((0, 4.6, 0), (0, 5.2, 0), .1, YELLOW, sides=8, glow=.5)]
    put('gazebo', *out)
    out = [box((0, .06, 0), (1.5, .1, 3.4), CONCRETE, .02), box((.62, 1.25, 0), (.06, 2.3, 3.2), '#8fe9ff', .02, .25), box((0, 2.45, 0), (1.5, .14, 3.5), PURPLE, .05), box((-.5, .55, 0), (.4, .08, 2.2), YELLOW, .03)]
    out += [box((x, 1.25, z), (.08, 2.4, .08), INK) for x in (-.62, .62) for z in (-1.6, 1.6)] + [box((0, 1.4, -1.62), (1.1, 1.8, .08), PINK, .03, .3)]
    put('busstop', *out)
    out = [box((0, .5, 0), (.16, .9, 2.2), PAPER, .03)] + [box((-.09 * s, .5, -.8 + .53 * i), (.02, .8, .26), PINK, pitch=.5) for s in (-1, 1) for i in range(4)] + [box((0, .06, z), (.6, .12, .3), INK, .03) for z in (-.8, .8)] + [tube((0, .95, z), (0, 1.12, z), .09, ORANGE, sides=10, glow=1) for z in (-.8, .8)]
    put('worksfence', *out)
    out = [tube((s * 3.75, 1.6, .0), (s * 3.75, 2.7, .0), .09, LIME if s > 0 else CYAN, sides=8, glow=1) for s in (-1, 1)] + [box((s * 3.8, 2.15, 0), (.1, 1.4, .34), INK, .03) for s in (-1, 1)]
    put('wall_lamp', *out, ao=False)


low(); high(); blocks(); freight(); trackside()
glb = Glb('MotionLeague obstacle-run-art course.py')
for name, m in parts.items():
    glb.add(m, name)
glb.save(OUTPUT)
print('total', sum(len(m.v) for m in parts.values()), 'verts', sum(len(m.t) for m in parts.values()), 'tris')
