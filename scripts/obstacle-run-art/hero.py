"""Builds public/sprint/assets/hero.glb: the original MotionLeague runner on the CC0 Quaternius humanoid rig.

Usage: Blender -b --factory-startup -P hero.py -- <UAL1_Standard.glb> <UAL2_Standard.glb> <output.glb>
All character surfaces are authored below. Only the skeleton and motion clips come from the source packs.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mlart import *

UAL1, UAL2, OUTPUT = sys.argv[sys.argv.index('--') + 1:][:3]
BONES = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'] + [
    name + side for side in ('_l', '_r') for name in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball')]
# Stylised proportions: local bone lengths relative to the source rig. Joint rotations are unchanged.
LENGTH = {'pelvis': .84, 'spine_01': .86, 'spine_02': .86, 'spine_03': .86, 'neck_01': .86, 'Head': .9, 'clavicle': .9,
          'upperarm': .88, 'lowerarm': .82, 'hand': .8, 'thigh': 1.08, 'calf': .82, 'foot': .82, 'ball': 1}
CLIPS = {'idle': (UAL1, 'Idle_Loop'), 'cheer': (UAL2, 'Yes'), 'ready': (UAL2, 'Idle_FoldArms_Loop'), 'jog': (UAL1, 'Jog_Fwd_Loop'),
         'sprint': (UAL1, 'Sprint_Loop'), 'jump': (UAL2, 'NinjaJump_Start'), 'air': (UAL2, 'NinjaJump_Idle_Loop'),
         'land': (UAL2, 'NinjaJump_Land'), 'hop': (UAL1, 'Jump_Start'), 'fall': (UAL1, 'Jump_Loop'), 'roll': (UAL1, 'Roll'),
         'slide_in': (UAL2, 'Slide_Start'), 'slide': (UAL2, 'Slide_Loop'), 'slide_out': (UAL2, 'Slide_Exit'),
         'stumble': (UAL2, 'Hit_Knockback'), 'crash': (UAL1, 'Death01'), 'rise': (UAL2, 'LayToIdle'),
         'board': (UAL1, 'Crouch_Idle_Loop'), 'fly': (UAL1, 'Swim_Fwd_Loop')}
SKIN, HOODIE, ACCENT, PANTS, SHOES, SOLE, HAIR, DARK, GLOW, TRIM, EYE, INK, CAP, PACK, RIBBON, MOUTH = range(16)

source = GlbReader(UAL1)
nodes = source.json['nodes']
index_of = {n['name']: i for i, n in enumerate(nodes) if 'name' in n}
parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}


def quat_matrix(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


# The bind pose comes from the inverse bind matrices, which hold the T-pose.
skin = source.json['skins'][0]
ibm = source.read(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
bind = {nodes[j]['name']: np.linalg.inv(ibm[k]) for k, j in enumerate(skin['joints'])}
rest, world = {}, {}
for name in BONES:
    up = nodes[parent[index_of[name]]].get('name') if index_of[name] in parent else None
    base = bind[up] if up in bind else np.eye(4)
    local = np.linalg.inv(base) @ bind[name]
    key = name[:-2] if name[-2:] in ('_l', '_r') else name
    local[:3, 3] *= LENGTH.get(key, 1)
    rest[name] = (up if up in bind else None, local)
    world[name] = (world[up] if up in world else np.eye(4)) @ local
drop = world['ball_l'][1, 3] - .015
J = {k: m[:3, 3] - [0, drop, 0] for k, m in world.items()}
rest['pelvis'][1][:3, 3] = (np.linalg.inv(world['root']) @ np.array([*J['pelvis'], 1]))[:3]
world = {}
for name in BONES:
    up, local = rest[name]
    world[name] = (world[up] if up else np.eye(4)) @ local
J = {k: m[:3, 3] for k, m in world.items()}
print({k: np.round(v, 3).tolist() for k, v in J.items() if not k.endswith('_r')})
CHILD = {'pelvis': 'spine_01', 'spine_01': 'spine_02', 'spine_02': 'spine_03', 'spine_03': 'neck_01', 'neck_01': 'Head'}
for s in ('_l', '_r'):
    CHILD.update({'clavicle' + s: 'upperarm' + s, 'upperarm' + s: 'lowerarm' + s, 'lowerarm' + s: 'hand' + s,
                  'thigh' + s: 'calf' + s, 'calf' + s: 'foot' + s, 'foot' + s: 'ball' + s})
TORSO = ['pelvis', 'spine_01', 'spine_02', 'spine_03']
ARMS = [b + s for s in ('_l', '_r') for b in ('clavicle', 'upperarm', 'lowerarm', 'hand')]
LEGS = ['pelvis'] + [b + s for s in ('_l', '_r') for b in ('thigh', 'calf', 'foot')]
FEET = [b + s for s in ('_l', '_r') for b in ('foot', 'ball')]


def step(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def weigh(v, bones):
    w = np.zeros((len(v), len(BONES)))
    for b in bones:
        a = J[b]
        if b in CHILD:
            e = J[CHILD[b]]
        else:
            e = a + world[b][:3, 1] * (.2 if b == 'Head' else .08)
        axis = e - a
        t = np.clip((v - a) @ axis / (axis @ axis), 0, 1)
        d = np.linalg.norm(v - a - t[:, None] * axis, axis=1)
        k = (d + .012) ** -5.0
        side = 1 if b.endswith('_l') else -1 if b.endswith('_r') else 0
        x = v[:, 0] * side
        if b.startswith(('upperarm', 'lowerarm', 'hand')):
            k *= step(x, .115, .215)
        elif b.startswith('clavicle'):
            k *= step(x, .04, .14) * .5
        elif side:
            k *= step(x, -.012, .03)
        if b == 'pelvis' and 'thigh_l' in bones:
            k = k * 0 + (d + .012) ** -5.0 * step(v[:, 1], J['thigh_l'][1] - .16, J['thigh_l'][1] + .05) * 2.5
        w[:, BONES.index(b)] = k
    order = np.argsort(-w, axis=1)[:, :4]
    top = np.take_along_axis(w, order, 1)
    top /= np.maximum(top.sum(1, keepdims=True), 1e-12)
    q = np.round(top * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    return order, q


def part(f, lo, hi, vox, tris, slot, bones, glow=0.0):
    m = solid(f, lo, hi, vox, tris, (slot, 255, 255), glow)
    m.bones = bones
    return m


def both(f):
    return mirror(f)


head = np.array([0, J['Head'][1] + .19, J['Head'][2] + .02])
hx, hy, hz = head
skull = union(ellipsoid(head, (.178, .19, .182)), ellipsoid(head + [0, -.095, .035], (.128, .105, .128)), k=.07)
BOLT = [(167, 9), (110, 117), (156, 117), (147, 193), (213, 89), (165, 89), (189, 9)]


def bolt(cx, cy, size, z0, z1, axis=2):
    pts = [(cx + (x - 161) / 184 * size, cy - (y - 101) / 184 * size) for x, y in BOLT]
    return polygon(pts, z0, z1, axis, r=size * .035)


def body(slim):
    chest, waist = (.148, .160) if slim else (.166, .182)
    ty = J['spine_03'][1]
    hip = J['pelvis'][1]
    sh = J['upperarm_l']
    el, wr = J['lowerarm_l'], J['hand_l']
    parts = []
    squash = np.array([1, 1, 1.18])
    trunk = lambda p, g=0.0: capsule((0, hip + .03, -.03), (0, ty + .045, -.03), waist + g, chest + g)(p * squash)
    sleeve = lambda g=0.0: both(union(capsule(sh + [-.03, -.01, .01], el, .074 + g, .064 + g), capsule(el, wr + [-.035, 0, 0], .066 + g, .058 + g), k=.03))
    hoodie = cut(union(trunk, sleeve(), k=.07), half(1, hip - .06, -1), k=.02)
    hoodie = union(hoodie, both(ellipsoid(sh + [-.005, .0, .012], (.08, .078, .085))), k=.05)
    folds = lambda p: hoodie(p) + .0035 * np.sin(p[:, 1] * 74 + np.abs(p[:, 0]) * 30) * step(-p[:, 1], -hip - .16, -hip - .02)
    lo, hi = (-.7, hip - .1, -.26), (.7, ty + .3, .24)
    parts.append(part(folds, lo, hi, .0105, 3400, HOODIE, TORSO + ARMS))
    # Colour blocking uses thin shells so every seam stays crisp.
    yoke = intersect(grow(hoodie, .009), lambda p: ty + .012 - p[:, 1] - .35 * np.abs(p[:, 0]) + .04, lambda p: np.abs(p[:, 0]) - .30)
    parts.append(part(yoke, (-.32, ty - .1, -.26), (.32, ty + .3, .24), .0095, 1100, ACCENT, TORSO + ARMS))
    for x0, x1, slot in ((.315, .335, TRIM), (.347, .377, ACCENT)):
        band = both(intersect(grow(sleeve(), .006), slab(0, x0, x1)))
        parts.append(part(band, (-.39, sh[1] - .1, -.17), (.39, sh[1] + .1, .05), .008, 420, slot, ARMS))
    cuff = both(capsule(wr + [-.05, 0, 0], wr + [-.018, 0, 0], .052, .05))
    parts.append(part(cuff, (-.7, sh[1] - .08, -.15), (.7, sh[1] + .08, .03), .0085, 320, DARK, ARMS))
    hem = intersect(lambda p: trunk(p, .012), slab(1, hip - .075, hip - .022))
    parts.append(part(hem, (-.22, hip - .1, -.22), (.22, hip, .18), .009, 420, DARK, TORSO))
    hood = cut(union(torus((0, ty + .125, -.02), .098, .042, 1, (1.05, 1, 1.05)), ellipsoid((0, ty + .085, -.135), (.112, .085, .062)), k=.05),
               ellipsoid((0, ty + .2, -.02), (.086, .13, .092)), k=.02)
    parts.append(part(hood, (-.2, ty - .04, -.24), (.2, ty + .22, .16), .0085, 900, HOODIE, ['spine_03', 'neck_01']))
    pocket = intersect(grow(hoodie, .008), polygon([(-.09, hip + .025), (.09, hip + .025), (.065, hip + .125), (-.065, hip + .125)], .02, .3, r=.012))
    parts.append(part(pocket, (-.12, hip, .02), (.12, hip + .15, .22), .008, 260, ACCENT, TORSO))
    cords = both(capsule((.034, ty + .075, chest * .85 + .006), (.04, ty - .03, chest * .85 + .004), .0065))
    parts.append(part(cords, (-.06, ty - .05, .08), (.06, ty + .1, .2), .005, 160, TRIM, ['spine_03']))

    th, kn, an = J['thigh_l'], J['calf_l'], J['foot_l']
    leg = lambda g=0.0: both(union(capsule(th + [.008, -.02, -.008], kn + [0, 0, .004], .076 + g, .068 + g), capsule(kn, an + [0, .045, .01], .071 + g, .052 + g), k=.03))
    pants = union(leg(), ellipsoid((0, hip - .02, -.026), (waist - .034, .1, .118)), k=.05)
    parts.append(part(pants, (-.25, .1, -.2), (.25, hip + .12, .18), .0105, 1900, PANTS, LEGS))
    stripe = intersect(grow(leg(), .005), lambda p: np.abs(p[:, 2] - .0) - .017, lambda p: .1 - np.abs(p[:, 0]), slab(1, an[1] + .07, th[1] - .02))
    parts.append(part(stripe, (-.25, .1, -.05), (.25, hip, .05), .0075, 420, ACCENT, LEGS))
    ankle = both(capsule(an + [0, .035, .008], an + [0, .062, .009], .056))
    parts.append(part(ankle, (-.2, .1, -.12), (.2, .24, .08), .0085, 300, DARK, LEGS))

    fx = an[0]
    toe = J['ball_l'][2]
    upper = both(union(ellipsoid((fx, .082, -.028), (.062, .07, .07)), ellipsoid((fx, .055, toe - .015), (.066, .05, .105)),
                       capsule((fx, .1, -.03), (fx, .13, -.03), .053), k=.04))
    upper = cut(upper, half(1, .024, -1))
    parts.append(part(upper, (-.2, .0, -.14), (.2, .19, .24), .0085, 1300, SHOES, FEET))
    outline = both(union(ellipsoid((fx, .026, -.03), (.073, .2, .08)), ellipsoid((fx, .026, toe - .015), (.079, .2, .118)), k=.05))
    sole = lambda p: np.linalg.norm(np.maximum(np.stack([outline(p) + .012, np.abs(p[:, 1] - .024) - .012], 1), 0), axis=1) - .012
    parts.append(part(sole, (-.22, -.02, -.14), (.22, .07, .26), .008, 900, SOLE, FEET))
    tag = both(union(rbox((fx, .105, -.093), (.02, .032, .012), .008), rbox((fx, .072, toe - .02), (.07, .01, .016), .008), k=.004))
    parts.append(part(tag, (-.2, .04, -.13), (.2, .16, .16), .006, 420, GLOW, FEET, .9))
    laces = both(union(*[capsule((fx - .028, .108 - i * .013, .032 + i * .026), (fx + .028, .108 - i * .013, .032 + i * .026), .0075) for i in range(3)]))
    parts.append(part(laces, (-.2, .05, 0), (.2, .14, .12), .0065, 300, TRIM, FEET))

    hw = wr + [.05, 0, 0]
    fingers = [capsule(hw + [.022, -.004, z], hw + [.055, -.03, z * .95], .0165, .015) for z in (-.036, -.012, .012, .036)]
    curl = [capsule(hw + [.055, -.03, z * .95], hw + [.036, -.056, z * .9], .015, .0145) for z in (-.036, -.012, .012, .036)]
    hand = both(union(ellipsoid(hw, (.05, .034, .052)), *fingers, *curl, capsule(hw + [-.02, -.008, .045], hw + [.02, -.034, .066], .018, .015), k=.012))
    hands = ['hand_l', 'hand_r']
    parts.append(part(hand, (-.8, sh[1] - .1, -.17), (.8, sh[1] + .06, .06), .0072, 1500, SKIN, hands))
    glove = both(intersect(grow(union(ellipsoid(hw + [-.012, 0, 0], (.05, .036, .053)), capsule(wr + [-.01, 0, 0], wr + [.02, 0, 0], .042), k=.02), .004), half(0, wr[0] + .072, -1)))
    parts.append(part(glove, (-.8, sh[1] - .08, -.17), (.8, sh[1] + .07, .06), .0075, 700, DARK, hands))

    skull_bones = ['Head']
    neck = capsule((0, ty + .06, -.03), (0, hy - .1, 0), .058, .056)
    ears = both(ellipsoid((.176, hy - .035, -.005), (.026, .042, .03)))
    nose = ellipsoid((0, hy - .048, hz + .176), (.022, .02, .024))
    face = union(union(skull, neck, k=.03), ears, k=.015)
    parts.append(part(union(face, nose, k=.018), (-.22, ty + .02, -.2), (.22, hy + .21, .26), .0098, 1700, SKIN, ['Head', 'neck_01', 'spine_03']))
    ex, ey = .07, hy + .012
    eye = both(intersect(grow(skull, .0035), ellipsoid((ex, ey, hz + .16), (.041, .053, .09))))
    parts.append(part(eye, (-.13, ey - .07, hz + .05), (.13, ey + .07, hz + .24), .0052, 620, EYE, skull_bones))
    iris = both(intersect(grow(skull, .0062), ellipsoid((ex - .006, ey - .003, hz + .16), (.026, .037, .09))))
    parts.append(part(iris, (-.12, ey - .06, hz + .05), (.12, ey + .05, hz + .24), .0044, 420, INK, skull_bones))
    spark = both(intersect(grow(skull, .0085), ellipsoid((ex + .003, ey + .014, hz + .16), (.0095, .0115, .09))))
    parts.append(part(spark, (-.1, ey - .01, hz + .05), (.1, ey + .04, hz + .24), .0034, 120, EYE, skull_bones, .6))
    brow = both(intersect(grow(skull, .012), capsule((.034, ey + .066, hz + .16), (.108, ey + .078, hz + .12), .0115)))
    parts.append(part(brow, (-.14, ey + .03, hz), (.14, ey + .11, hz + .24), .0052, 300, HAIR, skull_bones))
    grin = intersect(grow(skull, .004), cut(ellipsoid((0, hy - .088, hz + .16), (.05, .034, .09)), half(1, hy - .092, 1)))
    parts.append(part(grin, (-.07, hy - .14, hz + .05), (.07, hy - .07, hz + .24), .0045, 260, MOUTH, skull_bones))
    teeth = intersect(grow(skull, .0062), cut(ellipsoid((0, hy - .088, hz + .16), (.043, .03, .09)), half(1, hy - .092, 1)), half(1, hy - .107, 1))
    parts.append(part(teeth, (-.07, hy - .12, hz + .05), (.07, hy - .08, hz + .24), .004, 160, EYE, skull_bones))
    return parts


def rigid(name, bone, *pieces):
    m = join(pieces, name)
    m.bone = bone
    return m


def bit(f, lo, hi, vox, tris, slot, glow=0.0):
    return solid(f, lo, hi, vox, tris, (slot, 255, 255), glow)


BOX = (-.36, hy - .32, -.42), (.36, hy + .42, .3)
shell = lambda g: grow(skull, g)
above = lambda y: half(1, y, 1)


def fringe(g=.016, low=-.1):
    """Short hair that hugs the back and sides of the skull."""
    return intersect(shell(g), lambda p: p[:, 2] - .055 - .5 * (p[:, 1] - hy), above(hy + low))


def crown_hair(g=.026):
    line = lambda p: (hy + .085 - .9 * (hz + .16 - p[:, 2]) * (p[:, 2] < hz + .16)) - p[:, 1]
    return intersect(shell(g), line)


def head_pieces():
    out = []
    dome = intersect(shell(.02), above(hy + .045))
    visor = intersect(ellipsoid((0, hy + .052, hz - .2), (.135, .085, .135)), lambda p: np.abs(p[:, 1] - (hy + .052 - 1.4 * p[:, 0] ** 2 - .1 * (hz - .17 - p[:, 2]))) - .0085)
    band = intersect(shell(.026), slab(1, hy + .04, hy + .068))
    button = ellipsoid((0, hy + .212, hz), (.022, .012, .022))
    logo = intersect(shell(.0275), bolt(0, hy + .125, .085, -.3, -.02))
    out.append(rigid('hair_cap', 'Head', bit(dome, *BOX, .0095, 1000, CAP), bit(visor, *BOX, .0075, 560, CAP), bit(band, *BOX, .0085, 420, ACCENT),
                     bit(button, *BOX, .007, 80, ACCENT), bit(fringe(), *BOX, .0095, 700, HAIR),
                     bit(logo, *BOX, .0058, 260, TRIM, .3)))

    rng = np.random.default_rng(7)
    spikes = []
    for ring, (tilt, count, length) in enumerate(((.15, 3, .13), (.75, 7, .135), (1.25, 9, .12), (1.75, 7, .1))):
        for i in range(count):
            a = 2 * np.pi * (i + .5 * (ring % 2)) / count + rng.uniform(-.12, .12)
            d = np.array([np.sin(tilt) * np.sin(a), np.cos(tilt), np.sin(tilt) * np.cos(a)])
            if d[2] > .62 and d[1] < .5:
                continue
            root = head + d * [.15, .16, .155]
            spikes.append(capsule(root, root + (d + [0, .35, -.35]) * length, .052, .006))
    out.append(rigid('hair_spiky', 'Head', bit(union(crown_hair(), fringe(.02), *spikes, k=.022), *BOX, .0098, 2300, HAIR)))

    base = union(crown_hair(.024), fringe(.022), k=.02)
    sweep = capsule((-.09, hy + .135, hz + .11), (.12, hy + .06, hz + .165), .034, .012)
    tail = lambda start, pts, radii: union(*[capsule(a, b, r0, r1) for a, b, r0, r1 in zip([start] + pts[:-1], pts, radii[:-1], radii[1:])], k=.03)
    root = np.array([0, hy + .125, hz - .17])
    pony = tail(root, [root + [0, .035, -.07], root + [0, -.06, -.135], root + [0, -.2, -.13], root + [0, -.3, -.09]], [.04, .06, .066, .046, .008])
    tie = torus(root + [0, .012, -.028], .036, .015, 2)
    out.append(rigid('hair_high_ponytail', 'Head', bit(union(base, sweep, k=.02), *BOX, .0098, 1500, HAIR)))
    out.append(rigid('tail_high_ponytail', 'Head', bit(pony, *BOX, .0098, 700, HAIR), bit(tie, *BOX, .007, 260, RIBBON)))
    out[-1].pivot = root

    buns = both(union(ellipsoid((.125, hy + .165, hz - .06), (.078, .074, .078)), torus((.125, hy + .165, hz - .06), .05, .024, 1), k=.02))
    ties = both(torus((.105, hy + .125, hz - .05), .048, .014, 1))
    locks = both(capsule((.15, hy + .05, hz + .1), (.168, hy - .13, hz + .085), .028, .008))
    out.append(rigid('hair_twin_buns', 'Head', bit(union(base, sweep, locks, k=.02), *BOX, .0098, 1600, HAIR),
                     bit(buns, *BOX, .0098, 900, HAIR), bit(ties, *BOX, .0075, 360, RIBBON)))

    start = np.array([-.1, hy - .06, hz - .13])
    knots = [start + [-.035 - i * .018, -.055 * i, -.02 + .012 * i] for i in range(5)]
    braid = union(*[ellipsoid(k, (.044 - i * .004, .042, .042 - i * .004)) for i, k in enumerate(knots)], k=.012)
    out.append(rigid('hair_side_braid', 'Head', bit(union(base, sweep, k=.02), *BOX, .0098, 1500, HAIR)))
    out.append(rigid('tail_side_braid', 'Head', bit(braid, *BOX, .0085, 700, HAIR), bit(ellipsoid(knots[-1] + [-.012, -.045, .01], (.03, .02, .03)), *BOX, .007, 120, RIBBON)))
    out[-1].pivot = start

    long = intersect(union(shell(.034), ellipsoid((0, hy - .11, hz - .1), (.175, .21, .105)), k=.06), lambda p: p[:, 2] - .035 - .62 * (p[:, 1] - hy))
    waves = lambda p: long(p) + .006 * np.sin(np.arctan2(p[:, 0], -p[:, 2]) * 9 + p[:, 1] * 24)
    clip = rbox((.135, hy + .09, hz + .09), (.012, .026, .03), .008)
    out.append(rigid('hair_wavy_long', 'Head', bit(union(waves, sweep, locks, k=.02), *BOX, .0098, 2300, HAIR), bit(clip, *BOX, .006, 100, RIBBON)))

    opening = ellipsoid((0, hy - .015, hz + .2), (.135, .115, .13))
    wrap = cut(union(shell(.03), ellipsoid((0, hy - .16, hz - .03), (.15, .1, .13)), k=.05), opening, k=.02)
    knot = union(ellipsoid((0, hy + .0, hz - .215), (.034, .03, .024)), capsule((.012, hy, hz - .22), (.075, hy - .15, hz - .27), .02, .012),
                 capsule((-.012, hy, hz - .22), (-.05, hy - .19, hz - .26), .02, .012), k=.012)
    strap = cut(intersect(shell(.036), slab(1, hy + .055, hy + .095)), half(2, 9, 1))
    out.append(rigid('hair_ninja_hood', 'Head', bit(wrap, *BOX, .0098, 1900, CAP), bit(union(strap, knot, k=.01), *BOX, .0082, 900, ACCENT)))

    peak = cut(union(shell(.036), ellipsoid((0, hy + .1, hz - .1), (.15, .13, .17)), ellipsoid((0, hy - .17, hz - .03), (.165, .1, .145)), k=.06), opening, k=.03)
    edge = intersect(torus((0, hy - .015, hz + .128), .127, .014, 2, (1, .87, 3)), half(1, hy - .12, 1))
    spine = intersect(grow(peak, .006), lambda p: np.abs(p[:, 0]) - .014, half(2, hz - .06, -1), above(hy - .14))
    out.append(rigid('hair_cyber_hood', 'Head', bit(peak, *BOX, .0098, 2000, HOODIE), bit(edge, *BOX, .0075, 460, ACCENT),
                     bit(spine, *BOX, .0075, 300, GLOW, 1)))

    helm = cut(shell(.045), union(ellipsoid((0, hy - .03, hz + .2), (.145, .105, .14)), half(1, hy - .15, -1), k=.02), k=.015)
    fin = intersect(rbox((0, hy + .17, hz - .04), (.022, .09, .2), .02), lambda p: np.linalg.norm((p - head) / [1, 1.02, 1.05], axis=1) - .272)
    vents = both(union(*[rbox((.085, hy + .175 - i * .028, hz - .06 - i * .05), (.022, .02, .012), .007) for i in range(3)]))
    rim = intersect(grow(helm, .005), slab(1, hy - .155, hy - .125))
    out.append(rigid('hair_helmet', 'Head', bit(helm, *BOX, .0098, 1500, CAP), bit(fin, *BOX, .0085, 460, ACCENT), bit(vents, *BOX, .0065, 380, DARK),
                     bit(rim, *BOX, .0085, 420, DARK)))

    wall = intersect(lambda p: np.abs(np.hypot(p[:, 0], (p[:, 2] - hz) * .98) - .158 - .12 * (p[:, 1] - hy - .12)) - .011, above(hy + .115),
                     lambda p: p[:, 1] - hy - .175 - .055 * np.abs(((np.arctan2(p[:, 0], p[:, 2] - hz) / np.pi * 3.5) % 1) - .5) * 2)
    gems = union(*[ellipsoid((.168 * np.sin(a), hy + .145, hz + .172 * np.cos(a)), (.017, .017, .017)) for a in np.arange(7) * 2 * np.pi / 7])
    out.append(rigid('hair_crown', 'Head', bit(union(base, sweep, k=.02), *BOX, .0098, 1400, HAIR), bit(wall, *BOX, .0068, 1000, CAP),
                     bit(gems, *BOX, .006, 360, GLOW, .8)))

    band = intersect(torus((0, hy + .0, hz - .005), .215, .0165, 2, (1, 1.04, 1.4)), above(hy - .01))
    cups = both(union(*[capsule((.186, hy - .03, hz - .005), (.222, hy - .03, hz - .005), .052)]))
    cushion = both(capsule((.176, hy - .03, hz - .005), (.186, hy - .03, hz - .005), .056))
    ring = both(torus((.264, hy - .03, hz - .005), .034, .0065, 0, (1, 1, 1)))
    out.append(rigid('acc_headphones', 'Head', bit(band, *BOX, .0082, 520, DARK), bit(cups, *BOX, .0085, 620, ACCENT), bit(cushion, *BOX, .0085, 420, DARK),
                     bit(ring, *BOX, .0055, 420, GLOW, 1)))
    mask = intersect(grow(skull, .016), slab(1, hy - .21, hy - .048), half(2, hz - .02, 1))
    mask = union(mask, ellipsoid((0, hy - .055, hz + .182), (.03, .026, .024)), k=.02)
    out.append(rigid('acc_ninja_mask', 'Head', bit(mask, *BOX, .0088, 800, ACCENT)))
    lens = both(intersect(grow(skull, .02), rbox((.074, hy + .012, hz + .16), (.056, .042, .09), .03)))
    frame = union(both(intersect(grow(skull, .017), rbox((.074, hy + .012, hz + .16), (.064, .05, .09), .034))), intersect(shell(.016), rbox((0, hy + .024, hz + .1), (.2, .008, .115), .006)))
    out.append(rigid('acc_sunglasses', 'Head', bit(lens, *BOX, .0068, 460, INK), bit(frame, *BOX, .0068, 800, ACCENT)))
    glass = intersect(grow(skull, .026), slab(1, hy - .028, hy + .055), half(2, hz + .015, 1))
    trim = intersect(grow(skull, .021), union(slab(1, hy - .042, hy - .026), slab(1, hy + .053, hy + .069)), half(2, hz - .06, 1))
    pods = both(rbox((.192, hy + .012, hz - .015), (.02, .04, .045), .014))
    out.append(rigid('acc_cyber_visor', 'Head', bit(glass, *BOX, .0078, 620, GLOW, .85), bit(union(trim, pods), *BOX, .0078, 900, DARK)))
    sh = J['upperarm_l']
    pads = both(cut(union(ellipsoid(sh + [.005, .035, .01], (.112, .085, .115)), ellipsoid(sh + [.05, .005, .01], (.09, .075, .1)), k=.03), half(1, sh[1] + .0, -1)))
    lining = both(intersect(grow(union(ellipsoid(sh + [.005, .035, .01], (.112, .085, .115)), ellipsoid(sh + [.05, .005, .01], (.09, .075, .1)), k=.03), .006), slab(1, sh[1] - .004, sh[1] + .018)))
    low, high = (-.36, sh[1] - .1, -.22), (.36, sh[1] + .16, .16)
    out.append(rigid('acc_shoulder_armor', 'spine_03', solid(pads, low, high, .0095, 800, (CAP, 255, 255)), solid(lining, low, high, .0085, 520, (ACCENT, 255, 255))))
    return out


def back_pieces():
    ty = J['spine_03'][1]
    z = -.215
    low, high = (-.24, ty - .36, -.46), (.24, ty + .24, .2)
    shell_ = rbox((0, ty - .075, z), (.112, .142, .062), .045)
    pocket = rbox((0, ty - .13, z - .055), (.088, .066, .028), .024)
    flap = intersect(grow(shell_, .007), above(ty - .005))
    straps = both(intersect(grow(lambda p: capsule((0, J['pelvis'][1] + .03, -.03), (0, ty + .045, -.03), .148, .165)(p * [1, 1, 1.18]), .017), lambda p: np.abs(np.abs(p[:, 0]) - .098) - .017, slab(1, ty - .05, ty + .17)))
    mark = bolt(0, ty - .125, .105, z - .092, z - .078)
    lamp = rbox((0, ty + .012, z - .069), (.045, .009, .008), .006)
    pack = rigid('pack', 'spine_02', solid(shell_, low, high, .0095, 700, (PACK, 255, 255)), solid(pocket, low, high, .009, 360, (DARK, 255, 255)),
                 solid(flap, low, high, .0088, 420, (ACCENT, 255, 255)), solid(straps, low, high, .0088, 600, (DARK, 255, 255)),
                 solid(mark, low, high, .0052, 420, (GLOW, 255, 255), 1), solid(lamp, low, high, .005, 120, (GLOW, 255, 255), 1))
    low, high = (-.42, ty - .5, -.46), (.42, ty + .36, .2)
    tanks = both(capsule((.105, ty - .17, z - .02), (.105, ty + .06, z - .02), .078))
    caps = both(intersect(grow(tanks, .006), union(above(ty + .055), slab(1, ty - .1, ty - .07))))
    bells = both(cut(intersect(lambda p: np.hypot(np.abs(p[:, 0]) - .105, p[:, 2] - z + .02) - .048 - .32 * (ty - .24 - p[:, 1]), slab(1, ty - .33, ty - .23)), lambda p: np.hypot(np.abs(p[:, 0]) - .105, p[:, 2] - z + .02) - .034 - .32 * (ty - .24 - p[:, 1])))
    core = rbox((0, ty - .03, z - .02), (.045, .11, .055), .025)
    fins = both(polygon([(.17, ty - .15), (.335, ty - .235), (.33, ty - .16), (.17, ty + .02)], z - .032, z - .008, r=.01))
    fire = both(capsule((.105, ty - .30, z - .02), (.105, ty - .31, z - .02), .036))
    jet = rigid('jetpack', 'spine_02', solid(tanks, low, high, .0098, 700, (TRIM, 255, 255)), solid(caps, low, high, .0088, 600, (ACCENT, 255, 255)),
                solid(bells, low, high, .0075, 700, (DARK, 255, 255)), solid(core, low, high, .009, 300, (DARK, 255, 255)),
                solid(fins, low, high, .008, 320, (ACCENT, 255, 255)), solid(fire, low, high, .009, 160, (GLOW, 255, 255), 1),
                solid(straps, low, high, .0088, 600, (DARK, 255, 255)))
    return [pack, jet]


def board():
    """Hover deck, authored flat with its surface at y=0 and nose at -Z to match the running direction."""
    plan = lambda p: ((np.abs(p[:, 0]) / .34) ** 3.2 + (np.abs(p[:, 2]) / .84) ** 4) ** .25 - 1
    lift = lambda p: .11 * np.maximum(np.abs(p[:, 2]) - .5, 0) ** 1.5 * 4
    deck = lambda p: np.linalg.norm(np.maximum(np.stack([plan(p) * .34 + .02, np.abs(p[:, 1] + .045 - lift(p)) - .012], 1), 0), axis=1) - .02
    low, high = (-.4, -.24, -.95), (.4, .2, .95)
    grip = lambda p: np.maximum(plan(p) * .34 + .045, np.abs(p[:, 1] + .010 - lift(p)) - .006)
    rail = lambda p: np.hypot(plan(p) * .34 - .004, p[:, 1] + .047 - lift(p)) - .0165
    coils = union(*[intersect(ellipsoid((0, -.085, z), (.15, .06, .15)), half(1, -.075, -1)) for z in (-.45, .45)])
    glow = union(*[torus((0, -.115, z), .1, .018, 1) for z in (-.45, .45)])
    mark = polygon([(x * 2.3, (y - hy) * 2.3) for x, y in [((q - 161) / 184 * .2, hy + (r - 101) / 184 * .2) for q, r in BOLT]], -.006, .004, 1, r=.008)
    m = join([solid(deck, low, high, .013, 1100, (HOODIE, 255, 255)), solid(grip, low, high, .012, 500, (DARK, 255, 255)),
              solid(rail, low, high, .011, 1300, (GLOW, 255, 255), 1), solid(coils, low, high, .011, 420, (TRIM, 255, 255)),
              solid(glow, low, high, .009, 620, (GLOW, 255, 255), 1), solid(mark, low, high, .008, 260, (ACCENT, 255, 255), .4)], 'board')
    m.bone = None
    return m


glb = Glb('MotionLeague obstacle-run-art hero.py')
bone_node = {}
for name in BONES:
    up, local = rest[name]
    # Bind rotations are orthonormal, so a matrix keeps the export exact and simple.
    q = Vector((0, 0, 0))
    from mathutils import Matrix
    quat = Matrix(local[:3, :3].tolist()).to_quaternion()
    bone_node[name] = glb.node(root=up is None, name=name, translation=local[:3, 3].tolist(), rotation=[quat.x, quat.y, quat.z, quat.w])
    if up:
        glb.json['nodes'][bone_node[up]].setdefault('children', []).append(bone_node[name])
inverse = np.array([np.linalg.inv(world[b]).T for b in BONES], np.float32).reshape(-1, 16)
glb.json['skins'] = [{'joints': [bone_node[b] for b in BONES], 'skeleton': bone_node['root'], 'inverseBindMatrices': glb.accessor(inverse, 'MAT4')}]

rigids = head_pieces() + back_pieces()
total = 0
for label, slim in (('body_m', False), ('body_f', True)):
    parts = body(slim)
    whole = join(parts)
    ao = occlusion(whole, reach=.3, rays=36, strength=.95)
    whole.c[:, 1] = ao * 255
    jw = [weigh(p.v, p.bones) for p in parts]
    joints, weights = np.vstack([a for a, _ in jw]), np.vstack([b for _, b in jw])
    hidden = ao < .2
    keep = ~(hidden[whole.t].all(1))
    used = np.unique(whole.t[keep])
    remap = np.zeros(len(whole.v), int)
    remap[used] = np.arange(len(used))
    clean = Mesh(whole.v[used], whole.n[used], remap[whole.t[keep]], whole.c[used])
    clean.c[:, 0] *= 8
    glb.node(name=label, mesh=glb.mesh(clean, label, joints[used], weights[used]), skin=0)
    print(label, len(clean.v), 'verts', len(clean.t), 'tris', 'dropped', int((~keep).sum()))
    if not slim:
        reference = clean
for m in rigids + [board()]:
    m.c[:, 1] = occlusion(m, reach=.16, rays=28, strength=.9, others=[reference] if m.bone else []) * 255
    m.c[:, 0] *= 8
    extras = {'bone': m.bone} if m.bone else {}
    if hasattr(m, 'pivot'):
        extras['pivot'] = [float(x) for x in m.pivot]
    glb.node(name=m.name, mesh=glb.mesh(m, m.name), extras=extras)
    print(m.name, len(m.v), len(m.t))

ratio = LENGTH['pelvis']
sources = {UAL1: source, UAL2: GlbReader(UAL2)}
animations = []
for clip, (path, title) in CLIPS.items():
    reader = sources[path]
    data = next(a for a in reader.json['animations'] if a['name'] == title)
    samplers, channels, times = [], [], {}
    for channel in data['channels']:
        name = reader.json['nodes'][channel['target']['node']].get('name')
        kind = channel['target']['path']
        if name not in BONES or name == 'root' or kind == 'scale' or (kind == 'translation' and name != 'pelvis'):
            continue
        s = data['samplers'][channel['sampler']]
        when, values = reader.read(s['input'])[:, 0], reader.read(s['output']).astype(np.float32)
        if kind == 'translation':
            values = values * ratio
        if len(values) > 2 and np.ptp(values, axis=0).max() < 1e-4:
            when, values = when[[0, -1]], values[[0, -1]]
        key = when.tobytes()
        if key not in times:
            times[key] = glb.accessor(when.astype(np.float32), 'SCALAR', bounds=True)
        samplers.append({'input': times[key], 'output': glb.accessor(values, 'VEC4' if kind == 'rotation' else 'VEC3'), 'interpolation': 'LINEAR'})
        channels.append({'sampler': len(samplers) - 1, 'target': {'node': bone_node[name], 'path': kind}})
    animations.append({'name': clip, 'samplers': samplers, 'channels': channels})
glb.json['animations'] = animations
glb.save(OUTPUT)
