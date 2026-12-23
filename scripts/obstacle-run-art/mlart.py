"""Shared modelling, baking and GLB-writing helpers for the Obstacle Run art build.

Runs inside Blender's bundled Python (numpy, openvdb, bpy, mathutils). Geometry is authored directly in
glTF space: metres, +Y up, characters face +Z, the track runs along -Z.
"""
import json, math, struct
import bpy, bmesh, openvdb
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) for i in (1, 3, 5))


# ---------- signed distance fields: every shape is a function of an (n, 3) point array ----------
def capsule(a, b, ra, rb=None):
    a, b = np.array(a, float), np.array(b, float)
    rb = ra if rb is None else rb
    axis = b - a
    span = max(float(axis @ axis), 1e-12)

    def f(p):
        t = np.clip((p - a) @ axis / span, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * axis, axis=1) - (ra + (rb - ra) * t)
    return f


def ellipsoid(c, r):
    c, r = np.array(c, float), np.array(r, float)

    def f(p):
        q = (p - c) / r
        k0, k1 = np.linalg.norm(q, axis=1), np.linalg.norm(q / r, axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
    return f


def rbox(c, half, r, rot=None):
    c, half = np.array(c, float), np.array(half, float)
    m = None if rot is None else np.array(rot)

    def f(p):
        q = p - c
        if m is not None:
            q = q @ m
        d = np.abs(q) - half + r
        return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(axis=1), 0) - r
    return f


def torus(c, big, small, axis=1, squash=(1, 1, 1)):
    c = np.array(c, float)
    others = [i for i in range(3) if i != axis]
    squash = np.array(squash, float)

    def f(p):
        q = (p - c) / squash
        ring = np.hypot(q[:, others[0]], q[:, others[1]]) - big
        return np.hypot(ring, q[:, axis]) - small
    return f


def polygon(points, z0, z1, axis=2, r=0.0):
    """Extruded 2D polygon. axis is the extrusion axis; points use the remaining axes in order."""
    pts = np.array(points, float)
    others = [i for i in range(3) if i != axis]

    def f(p):
        q = p[:, others]
        d = np.full(len(p), 1e9)
        s = np.ones(len(p))
        for i in range(len(pts)):
            a, b = pts[i], pts[i - 1]
            e, w = b - a, q - a
            t = np.clip(w @ e / (e @ e), 0, 1)
            d = np.minimum(d, ((w - t[:, None] * e) ** 2).sum(1))
            c1, c2 = q[:, 1] >= a[1], q[:, 1] < b[1]
            c3 = e[0] * w[:, 1] > e[1] * w[:, 0]
            s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
        d2 = s * np.sqrt(d) + r
        dz = np.abs(p[:, axis] - (z0 + z1) / 2) - (z1 - z0) / 2 + r
        return np.minimum(np.maximum(d2, dz), 0) + np.hypot(np.maximum(d2, 0), np.maximum(dz, 0)) - r
    return f


def union(*fs, k=0.0):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            e = g(p)
            if k:
                h = np.clip(0.5 + 0.5 * (e - d) / k, 0, 1)
                d = e * (1 - h) + d * h - k * h * (1 - h)
            else:
                d = np.minimum(d, e)
        return d
    return f


def intersect(*fs):
    return lambda p: np.max([g(p) for g in fs], axis=0)


def cut(a, b, k=0.0):
    if not k:
        return lambda p: np.maximum(a(p), -b(p))
    neg = union(lambda p: -a(p), b, k=k)
    return lambda p: -neg(p)


def grow(a, d):
    return lambda p: a(p) - d


def half(axis, value, sign=1):
    """Keeps points whose coordinate is above value (sign=1) or below it (sign=-1)."""
    return lambda p: sign * (value - p[:, axis])


def slab(axis, lo, hi):
    return lambda p: np.abs(p[:, axis] - (lo + hi) / 2) - (hi - lo) / 2


def mirror(a):
    return lambda p: a(np.column_stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]]))


class Mesh:
    """Triangle mesh with per-vertex normals, a colour (or palette slot) and a glow mask."""

    def __init__(self, v, n, t, c, name=''):
        self.v, self.n, self.t, self.c, self.name = np.asarray(v, float), np.asarray(n, float), np.asarray(t, int), np.asarray(c, float), name

    def moved(self, offset=(0, 0, 0), scale=1.0, yaw=0.0, mirror_x=False):
        c, s = math.cos(yaw), math.sin(yaw)
        r = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        sc = np.ones(3) * scale
        v, n, t = self.v * sc, self.n / sc, self.t
        if mirror_x:
            v, n, t = v * [-1, 1, 1], n * [-1, 1, 1], t[:, ::-1]
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return Mesh(v @ r.T + offset, n @ r.T, t, self.c.copy(), self.name)


def join(meshes, name=''):
    offset, vs, ns, ts, cs = 0, [], [], [], []
    for m in meshes:
        vs.append(m.v); ns.append(m.n); ts.append(m.t + offset); cs.append(m.c)
        offset += len(m.v)
    return Mesh(np.vstack(vs), np.vstack(ns), np.vstack(ts), np.vstack(cs), name)


def solid(f, lo, hi, vox, tris, color, glow=0.0):
    """Polygonise a distance field, reduce it to roughly `tris` triangles and shade it from the field gradient."""
    lo, hi = np.array(lo, float) - 2 * vox, np.array(hi, float) + 2 * vox
    dims = np.ceil((hi - lo) / vox).astype(int) + 1
    axes = [lo[i] + np.arange(dims[i]) * vox for i in range(3)]
    p = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
    values = np.concatenate([f(chunk) for chunk in np.array_split(p, max(1, len(p) // 400000))])
    grid = openvdb.FloatGrid(3 * vox)
    grid.copyFromArray(np.clip(values, -3 * vox, 3 * vox).reshape(dims).astype(np.float32))
    points, quads = grid.convertToQuads(0.0)
    assert len(points), 'empty solid'
    data = bpy.data.meshes.new('solid')
    data.from_pydata((points * vox + lo).tolist(), [], quads.tolist())
    obj = bpy.data.objects.new('solid', data)
    bpy.context.scene.collection.objects.link(obj)
    count = len(quads) * 2
    if tris < count:
        modifier = obj.modifiers.new('reduce', 'DECIMATE')
        modifier.ratio = tris / count
    out = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out.calc_loop_triangles()
    v = np.array([x.co[:] for x in out.vertices])
    t = np.array([x.vertices[:] for x in out.loop_triangles])
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(data)
    e = vox * 0.6
    n = np.stack([f(v + np.eye(3)[i] * e) - f(v - np.eye(3)[i] * e) for i in range(3)], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    face = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    flip = (face * n[t].sum(1)).sum(1) < 0
    t[flip] = t[flip][:, ::-1]
    return Mesh(v, n, t, np.tile([*color, glow], (len(v), 1)))


def smooth_normals(v, t, angle=38):
    """Split vertices along creases and return an indexed mesh with crease-aware normals."""
    v, t = np.asarray(v, float), np.asarray(t, int)
    face = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    unit = face / np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-12)
    near = {}
    for i, tri in enumerate(t):
        for corner in tri:
            near.setdefault(tuple(np.round(v[corner], 5)), []).append(i)
    limit, seen = math.cos(math.radians(angle)), {}
    vs, ns, ts, src = [], [], [], []
    for i, tri in enumerate(t):
        out = []
        for corner in tri:
            key = tuple(np.round(v[corner], 5))
            faces = [q for q in near[key] if unit[q] @ unit[i] > limit]
            normal = face[faces].sum(0)
            normal /= max(np.linalg.norm(normal), 1e-12)
            full = (corner, *np.round(normal, 2))
            if full not in seen:
                seen[full] = len(vs)
                vs.append(v[corner]); ns.append(normal); src.append(corner)
            out.append(seen[full])
        ts.append(out)
    return np.array(vs), np.array(ns), np.array(ts), np.array(src)


def hard(build, color, glow=0.0, bevel=0.0, segments=1, angle=38):
    """Hard-surface piece: `build(bm)` creates geometry, edges are optionally bevelled."""
    bm = bmesh.new()
    build(bm)
    if bevel:
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5]
        bmesh.ops.bevel(bm, geom=sharp, offset=bevel, segments=segments, profile=0.7, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    v = [x.co[:] for x in bm.verts]
    t = [[q.index for q in face.verts] for face in bm.faces]
    bm.free()
    v, n, t, _ = smooth_normals(v, t, angle)
    return Mesh(v, n, t, np.tile([*(rgb(color) if isinstance(color, str) else color), glow], (len(v), 1)))


def box(c, size, color, bevel=0.0, glow=0.0, segments=1, pitch=0.0, yaw=0.0, roll=0.0):
    from mathutils import Euler

    def build(bm):
        bmesh.ops.create_cube(bm, size=1)
        r = Euler((pitch, yaw, roll)).to_matrix()
        for x in bm.verts:
            x.co = Vector((x.co.x * size[0], x.co.y * size[1], x.co.z * size[2]))
    m = hard(build, color, glow, bevel, segments)
    r = np.array(Euler((pitch, yaw, roll)).to_matrix())
    return Mesh(m.v @ r.T + np.array(c, float), m.n @ r.T, m.t, m.c)


def tube(a, b, r0, color, r1=None, sides=10, glow=0.0, bevel=0.0):
    a, b = Vector(a), Vector(b)
    r1 = r0 if r1 is None else r1

    def build(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r0, radius2=max(r1, 1e-4), depth=(b - a).length)
        q = Vector((0, 0, 1)).rotation_difference(b - a)
        for x in bm.verts:
            x.co = q @ x.co + (a + b) / 2
    return hard(build, color, glow, bevel)


def extrude(points, lo, hi, color, axis=2, glow=0.0, bevel=0.0, segments=1):
    """Flat outline extruded between lo and hi along an axis."""
    def build(bm):
        def place(p, w):
            q = list(p)
            q.insert(axis, w)
            return bm.verts.new(q)
        a, b = [place(p, lo) for p in points], [place(p, hi) for p in points]
        bm.faces.new(a); bm.faces.new(list(reversed(b)))
        for i in range(len(points)):
            bm.faces.new((a[i - 1], a[i], b[i], b[i - 1]))
    return hard(build, color, glow, bevel, segments)


def gradient(mesh, low, high, axis=1, bottom=0.72, top=1.0):
    k = np.clip((mesh.v[:, axis] - low) / (high - low), 0, 1)
    mesh.c[:, :3] *= (bottom + (top - bottom) * k)[:, None]
    return mesh


def occlusion(mesh, reach=0.4, rays=40, strength=0.75, others=(), ground=None):
    """Hemisphere occlusion per vertex, returned as 1 (open) to 0 (enclosed)."""
    v = [Vector(x) for x in mesh.v]
    polys = mesh.t.tolist()
    for other in others:
        base = len(v)
        v += [Vector(x) for x in other.v]
        polys += (other.t + base).tolist()
    if ground is not None:
        base = len(v)
        v += [Vector((x, ground, z)) for x, z in ((-90, -90), (-90, 90), (90, 90), (90, -90))]
        polys += [[base, base + 1, base + 2], [base, base + 2, base + 3]]
    tree = BVHTree.FromPolygons(v, polys)
    i = np.arange(rays) + 0.5
    phi, z = i * 2.399963, np.sqrt(1 - i / rays)
    ring = np.sqrt(1 - z * z)
    local = np.stack([np.cos(phi) * ring, np.sin(phi) * ring, z], 1)
    out = np.empty(len(mesh.v))
    for k, (p, n) in enumerate(zip(mesh.v, mesh.n)):
        side = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0])
        side /= np.linalg.norm(side)
        basis = np.stack([side, np.cross(n, side), n])
        start = Vector(p + n * reach * 0.02)
        blocked = 0.0
        for d in local @ basis:
            hit = tree.ray_cast(start, Vector(d), reach)
            if hit[0] is not None:
                blocked += 1 - 0.55 * hit[3] / reach
        out[k] = 1 - strength * blocked / rays
    return out


def bake(mesh, **options):
    mesh.c[:, :3] *= occlusion(mesh, **options)[:, None]
    return mesh


# ---------- GLB writer ----------
class Glb:
    def __init__(self, generator):
        self.json = {'asset': {'version': '2.0', 'generator': generator}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [],
                     'meshes': [], 'accessors': [], 'bufferViews': [], 'extensionsUsed': ['KHR_mesh_quantization'],
                     'extensionsRequired': ['KHR_mesh_quantization'], 'materials': [{'name': 'motionleague'}]}
        self.blob = bytearray()

    def accessor(self, array, kind, normalized=False, target=None, bounds=False):
        array = np.ascontiguousarray(array)
        while len(self.blob) % 4:
            self.blob.append(0)
        view = {'buffer': 0, 'byteOffset': len(self.blob), 'byteLength': array.nbytes}
        if target:
            view['target'] = target
        self.blob += array.tobytes()
        self.json['bufferViews'].append(view)
        entry = {'bufferView': len(self.json['bufferViews']) - 1, 'count': len(array), 'type': kind,
                 'componentType': {'f4': 5126, 'u4': 5125, 'u2': 5123, 'u1': 5121, 'i1': 5120, 'i2': 5122}[array.dtype.str[1:]]}
        if normalized:
            entry['normalized'] = True
        if bounds:
            flat = array.reshape(len(array), -1)
            entry['min'], entry['max'] = [float(x) for x in flat.min(0)], [float(x) for x in flat.max(0)]
        self.json['accessors'].append(entry)
        return len(self.json['accessors']) - 1

    def mesh(self, mesh, name, joints=None, weights=None):
        normals = np.zeros((len(mesh.n), 4), np.int8)
        normals[:, :3] = np.round(np.clip(mesh.n, -1, 1) * 127)
        color = np.round(np.clip(mesh.c * [1, 1, 1, 255], 0, 255)).astype(np.uint8)
        attributes = {'POSITION': self.accessor(mesh.v.astype(np.float32), 'VEC3', target=34962, bounds=True),
                      'COLOR_0': self.accessor(color, 'VEC4', True, 34962)}
        attributes['NORMAL'] = self.accessor(normals, 'VEC4', True, 34962)
        view = self.json['bufferViews'][self.json['accessors'][attributes['NORMAL']]['bufferView']]
        view['byteStride'] = 4
        self.json['accessors'][attributes['NORMAL']]['type'] = 'VEC3'
        if joints is not None:
            attributes['JOINTS_0'] = self.accessor(joints.astype(np.uint8), 'VEC4', target=34962)
            attributes['WEIGHTS_0'] = self.accessor(weights.astype(np.uint8), 'VEC4', True, 34962)
        index = mesh.t.reshape(-1).astype(np.uint16 if len(mesh.v) < 65536 else np.uint32)
        self.json['meshes'].append({'name': name, 'primitives': [{'attributes': attributes, 'material': 0,
                                                                  'indices': self.accessor(index, 'SCALAR', target=34963)}]})
        return len(self.json['meshes']) - 1

    def node(self, root=True, **fields):
        self.json['nodes'].append(fields)
        if root:
            self.json['scenes'][0]['nodes'].append(len(self.json['nodes']) - 1)
        return len(self.json['nodes']) - 1

    def add(self, mesh, name):
        return self.node(name=name, mesh=self.mesh(mesh, name))

    def save(self, path):
        while len(self.blob) % 4:
            self.blob.append(0)
        self.json['buffers'] = [{'byteLength': len(self.blob)}]
        text = json.dumps(self.json, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        with open(path, 'wb') as out:
            out.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(self.blob)))
            out.write(struct.pack('<II', len(text), 0x4E4F534A) + text)
            out.write(struct.pack('<II', len(self.blob), 0x004E4942) + self.blob)
        print('wrote', path, 28 + len(text) + len(self.blob), 'bytes')


class GlbReader:
    def __init__(self, path):
        import os
        data = open(path, 'rb').read()
        if path.endswith('.gltf'):
            self.json = json.loads(data)
            self.blob = open(os.path.join(os.path.dirname(path), self.json['buffers'][0]['uri']), 'rb').read()
        else:
            size = struct.unpack('<I', data[12:16])[0]
            self.json, self.blob = json.loads(data[20:20 + size]), data[28 + size:]

    def read(self, index):
        a = self.json['accessors'][index]
        view = self.json['bufferViews'][a['bufferView']]
        kind = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1'}[a['componentType']]
        width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        assert view.get('byteStride', 0) in (0, width * int(kind[1]))
        return np.frombuffer(self.blob, kind, a['count'] * width, view.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, width)
