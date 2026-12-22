"""The village's barn and what it grows into, built in Blender from code: one building per village tier.

    python tools/blender/villagehall.py -- public/models/villagehall.glb

tier 0  Barn (csűr)              log walls either side of a threshing floor, a steep hipped thatch roof
tier 1  Village barn             boarded timber frame on a stone foot, a half-hipped shingle roof, a hoist gable
tier 2  Village hall (községháza) whitewashed, a timber veranda along the street, a wooden bell turret
tier 3  Town hall (városháza)    two storeys in ochre and white, an arcade, a tiled roof and a clock tower

Coordinates are the game's, as in longhouse.py: x along the street, h up, the street side towards -z, 1 unit = 5 m.
Everything stands inside a footprint of 2.6 by 2.0 (`villageHall.size` in balance.json) but for the eaves.

Meshes are named `tier<N>_<material>` and the material names are a contract with src/view/buildings.ts. Materials in
`BAKED` carry their colours in the vertices, so planks, shingles and stones differ from one another.
"""
import math
import os
import random
import sys

import bpy  # first: it puts Blender's own modules on the path
import bmesh  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from longhouse import G, Parts, mix, srgb  # noqa: E402

BAKED = {'thatch', 'shingle', 'tile', 'boards', 'stonework'}
PLAIN = {
    'plaster': '#ece4d0', 'trim': '#faf6ec', 'ochre': '#dfb873', 'darkwood': '#4a3220', 'wood': '#6b4a2e', 'green': '#4f6b52',
    'glass': '#2c3a4a', 'copper': '#6f9a86', 'metal': '#c9a24a', 'dial': '#f3ecd8', 'hay': '#cdb068', 'sack': '#a8946d',
}
# From a weathered shade to a fresh one.
RANGE = {
    'thatch': ('#75552f', '#c39d61'), 'shingle': ('#51443a', '#8d7763'), 'tile': ('#8c4028', '#c46d45'),
    'boards': ('#6b5039', '#a58560'), 'stonework': ('#7d7468', '#b4a994'),
}
DOOR_H = [0.62, 0.62, 0.46, 0.5]  # keep HALL_DOORS in src/view/hallModel.ts the same


class Building(Parts):
    """`Parts` with a colour for every piece of the baked materials."""

    def __init__(self, seed):
        super().__init__()
        self.rng = random.Random(seed)

    def paint(self, mat, faces, t=None):
        if mat not in BAKED:
            return
        bm = self.bm(mat)
        layer = bm.loops.layers.float_color.get('Col') or bm.loops.layers.float_color.new('Col')
        lo, hi = (srgb(c) for c in RANGE[mat])
        c = mix(lo, hi, self.rng.random() if t is None else max(0.0, min(1.0, t)))
        for f in faces:
            for lp in f.loops:
                lp[layer] = (*c, 1.0)

    def new_faces(self, mat, make, t=None):
        bm = self.bm(mat)
        if mat in BAKED and not bm.loops.layers.float_color.get('Col'):
            bm.loops.layers.float_color.new('Col')
        before = set(bm.faces)  # new faces can take freed slots, so their place in the list says nothing
        make()
        self.paint(mat, [f for f in bm.faces if f not in before], t)

    def box(self, mat, cx, ch, cz, sx, sh, sz, bevel=0.0, t=None):
        self.new_faces(mat, lambda: Parts.box(self, mat, cx, ch, cz, sx, sh, sz, bevel), t)

    def prism(self, mat, poly, z0, z1, t=None):
        self.new_faces(mat, lambda: Parts.prism(self, mat, poly, z0, z1), t)

    def side_prism(self, mat, poly, x0, x1, t=None):
        """A flat outline in the (z, h) plane pushed along x."""
        def make():
            bm = self.bm(mat)
            a = [bm.verts.new(G(x0, h, z)) for z, h in poly]
            b = [bm.verts.new(G(x1, h, z)) for z, h in poly]
            n = len(poly)
            faces = [bm.faces.new(a), bm.faces.new(b[::-1])]
            faces += [bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
            bmesh.ops.recalc_face_normals(bm, faces=faces)
        self.new_faces(mat, make, t)

    def beam(self, mat, p, q, w, t=None, round_=0):
        """A square beam (or a round pole with `round_` sides) from p to q, points in game coordinates."""
        a, b = G(*p), G(*q)
        d = b - a
        m = Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()

        def make():
            if round_:
                bmesh.ops.create_cone(self.bm(mat), cap_ends=True, segments=round_, radius1=w / 2, radius2=w / 2, depth=d.length, matrix=m)
            else:
                bmesh.ops.create_cube(self.bm(mat), size=1.0, matrix=m @ Matrix.Diagonal((w, w, d.length, 1.0)))
        self.new_faces(mat, make, t)

    def lathe(self, mat, cx, cz, profile, sides, turn=0.0, smooth=False):
        """A turned shape: rings of (radius, height) from the bottom up, `sides` round."""
        def make():
            bm = self.bm(mat)
            rings = []
            for r, h in profile:
                rings.append([bm.verts.new(G(cx + math.cos(turn + k / sides * math.tau) * r, h, cz + math.sin(turn + k / sides * math.tau) * r)) for k in range(sides)])
            faces = [bm.faces.new(rings[0]), bm.faces.new(rings[-1][::-1])]
            for lo, hi in zip(rings, rings[1:]):
                for k in range(sides):
                    f = bm.faces.new((lo[k], lo[(k + 1) % sides], hi[(k + 1) % sides], hi[k]))
                    f.smooth = smooth
                    faces.append(f)
            bmesh.ops.recalc_face_normals(bm, faces=faces)
        self.new_faces(mat, make)


# ---- Roofs ---------------------------------------------------------------------------------

COVER = {  # courses per unit of slope, width of a piece, how far each course stands off the one below, thickness at the eave, raggedness
    'thatch': (8, 0.04, 0.009, 0.085, 0.014),
    'shingle': (13, 0.055, 0.009, 0.03, 0.003),
    'tile': (13, 0.05, 0.011, 0.03, 0.0),
}


def slope(b, mat, a, bb, c, d):
    """One side of a roof, from the eave a-bb to the ridge c-d (c above a), laid in courses. Points are (x, h, z)."""
    per, width, lift, thick, rag = COVER[mat]
    A, B, C, D = (Vector(p) for p in (a, bb, c, d))
    n = (B - A).cross(((C + D) / 2) - ((A + B) / 2)).normalized()
    if n.y < 0:
        n = -n
    courses = max(2, round((((C + D) / 2) - ((A + B) / 2)).length * per))
    bm = b.bm(mat)
    if not bm.loops.layers.float_color.get('Col'):
        bm.loops.layers.float_color.new('Col')

    def quad(p, t):
        """A face turned the way its outside points: `p` holds the corners, then the outward direction."""
        *pts, out = p
        pts = [q for i, q in enumerate(pts) if all((q - r).length > 1e-6 for r in pts[:i])]
        if len(pts) < 3:
            return
        f = bm.faces.new([bm.verts.new(G(*q)) for q in pts])
        f.normal_update()
        if f.normal.dot(G(*out)) < 0:
            f.normal_flip()
        b.paint(mat, [f], t)

    for i in range(courses):
        t0, t1 = i / courses, (i + 1) / courses
        l0, r0, l1, r1 = A.lerp(C, t0), B.lerp(D, t0), A.lerp(C, t1), B.lerp(D, t1)
        cols = max(1, round((r0 - l0).length / width))
        for k in range(cols):
            u0, u1 = k / cols, (k + 1) / cols
            ends = [l0.lerp(r0, u0), l0.lerp(r0, u1), l1.lerp(r1, u1), l1.lerp(r1, u0)]
            up = (lift, lift, 0.0, 0.0)
            edge = []
            for q, e in zip(ends, up):
                wob = noise.noise(q * 9) * rag if mat == 'thatch' else 0.0
                edge.append(q + n * (e + wob))
            drop = (b.rng.random() * rag) if mat != 'thatch' else 0.0
            down = (A - C).normalized() * drop
            edge[0], edge[1] = edge[0] + down, edge[1] + down
            soft = noise.noise(ends[0] * 3.1) * 0.5 + 0.5
            loose = 0.3 if mat == 'thatch' else 0.55  # straw blends, shingles differ
            shade = (1 - loose) * soft + loose * b.rng.random()
            quad((*edge, n), shade)
            below = thick if i == 0 else lift
            lip = [edge[0], edge[1], edge[1] - n * below, edge[0] - n * below]
            quad((*lip, -(C - A).normalized()), shade * (0.75 if mat == 'thatch' else 0.35))
    # The underside, and the thickness along the two sloping edges.
    under = [q - n * thick for q in (A, B, D, C)]
    quad((*under, -n), 0.0)
    along = (B - A).normalized()
    quad((A, C, C - n * thick, A - n * thick, -along), 0.15)
    quad((B, D, D - n * thick, B - n * thick, along), 0.15)


def hipped_roof(b, mat, hx, hz, eave, ridge, half_ridge, cx=0.0, cz=0.0, hip=1.0):
    """A roof hipped at both ends, its ridge along x. `hip` below 1 cuts the hips short from the top: a half-hipped roof."""
    y0 = eave
    split = eave + (ridge - eave) * (1 - hip)  # where the hips start
    at = lambda sx, h: cx + sx * hx if h <= split else cx + sx * (hx + (half_ridge - hx) * (h - split) / (ridge - split))
    zs = lambda sz, h: cz + sz * hz * (1 - (h - eave) / (ridge - eave))
    for sz in (-1, 1):
        if hip < 1:
            slope(b, mat, (at(-1, y0), y0, zs(sz, y0)), (at(1, y0), y0, zs(sz, y0)), (at(-1, split), split, zs(sz, split)), (at(1, split), split, zs(sz, split)))
        slope(b, mat, (at(-1, split), split, zs(sz, split)), (at(1, split), split, zs(sz, split)), (cx - half_ridge, ridge, cz), (cx + half_ridge, ridge, cz))
    for sx in (-1, 1):
        top = (cx + sx * half_ridge, ridge, cz)
        slope(b, mat, (at(sx, split), split, zs(-1, split)), (at(sx, split), split, zs(1, split)), top, top)
    # Capping along the ridge and the hips.
    w = 0.07 if mat == 'thatch' else 0.035
    r = 6 if mat != 'shingle' else 0
    b.beam(mat, (cx - half_ridge - 0.02, ridge + w * 0.15, cz), (cx + half_ridge + 0.02, ridge + w * 0.15, cz), w, 0.3, r)
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.beam(mat, (at(sx, split), split + 0.008, zs(sz, split)), (cx + sx * half_ridge, ridge + 0.008, cz), w * 0.8, 0.35, r)


# ---- Walls and openings ----------------------------------------------------------------------

def masonry(b, x0, x1, z0, z1, h, course=0.06):
    """A low rubble wall round a rectangle: a core with stones of uneven length on its faces."""
    b.box('stonework', (x0 + x1) / 2, h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0, t=0.1)
    rows = max(1, round(h / course))
    for r in range(rows):
        y = (r + 0.5) * h / rows
        for face in range(4):
            a, stop = (x0, x1) if face < 2 else (z0, z1)
            while a < stop - 0.01:
                w = min(stop - a, b.rng.uniform(0.09, 0.2))
                if stop - a - w < 0.05:
                    w = stop - a
                m = a + w / 2
                d = b.rng.uniform(0.012, 0.024)
                if face < 2:
                    b.box('stonework', m, y, (z0, z1)[face], w - 0.008, h / rows - 0.008, d)
                else:
                    b.box('stonework', (x0, x1)[face - 2], y, m, d, h / rows - 0.008, w - 0.008)
                a += w


def boards(b, x0, x1, h0, top, z, out, width=0.07, mat='boards'):
    """Upright boards on a wall facing z: `top` is a height, or a function of x."""
    f = top if callable(top) else (lambda _x: top)
    n = max(1, round((x1 - x0) / width))
    w = (x1 - x0) / n
    for i in range(n):
        a, c = x0 + i * w + 0.003, x0 + (i + 1) * w - 0.003
        d = 0.014 + b.rng.random() * 0.006
        b.prism(mat, [(a, h0), (c, h0), (c, f(c)), (a, f(a))], *sorted((z, z + out * d)))


def side_boards(b, z0, z1, h0, top, x, out, width=0.07):
    f = top if callable(top) else (lambda _z: top)
    n = max(1, round((z1 - z0) / width))
    w = (z1 - z0) / n
    for i in range(n):
        a, c = z0 + i * w + 0.003, z0 + (i + 1) * w - 0.003
        d = 0.014 + b.rng.random() * 0.006
        b.side_prism('boards', [(a, h0), (c, h0), (c, f(c)), (a, f(a))], *sorted((x, x + out * d)))


def barn_doors(b, w, h, z, y0=0.0):
    """Tall double doors, braced with a cross, one of them standing open; the wall's face is at z and the street towards -z."""
    leaf = w / 2
    b.box('darkwood', 0, y0 + h / 2, z + 0.03, w, h, 0.01)  # the dark inside
    for s in (-1, 1):
        b.box('wood', s * (leaf + 0.03), y0 + h / 2 + 0.02, z - 0.02, 0.06, h + 0.04, 0.08)
    b.box('wood', 0, y0 + h + 0.035, z - 0.02, w + 0.2, 0.07, 0.09)
    boards(b, -leaf + 0.005, -0.004, y0 + 0.02, y0 + h - 0.01, z - 0.005, -1, 0.06)
    for y in (0.14, h - 0.12):
        b.box('wood', -leaf / 2, y0 + y, z - 0.034, leaf - 0.03, 0.04, 0.02)
    b.beam('wood', (-leaf + 0.03, y0 + 0.15, z - 0.034), (-0.03, y0 + h - 0.13, z - 0.034), 0.03)
    # The open leaf, swung out against the wall's end of its frame.
    ang = math.radians(66)
    n = 5
    for i in range(n):
        r0, r1 = (i + 0.08) * leaf / n, (i + 0.96) * leaf / n
        p = lambda r, y: (leaf - math.cos(ang) * r, y, z - 0.01 - math.sin(ang) * r)
        mid = (r0 + r1) / 2
        x, _, zz = p(mid, 0)
        m = Matrix.Translation(G(x, y0 + h / 2, zz)) @ Matrix.Rotation(-ang, 4, 'Z')
        b.new_faces('boards', lambda m=m, w_=r1 - r0: bmesh.ops.create_cube(b.bm('boards'), size=1.0, matrix=m @ Matrix.Diagonal((w_, 0.02, h - 0.03, 1.0))))
    for y in (0.14, h - 0.12):
        b.beam('wood', (leaf - 0.01, y0 + y, z - 0.03), (leaf - math.cos(ang) * leaf, y0 + y, z - 0.03 - math.sin(ang) * leaf), 0.032)


def on_wall(b, mat, face, plane, a, h, d, sa, sh, sd, t=None):
    """A box on a wall: `plane` is the wall's x or z, `a` runs along it, `d` outward from it."""
    if face in ('front', 'back'):
        s = -1 if face == 'front' else 1
        b.box(mat, a, h, plane + s * d, sa, sh, sd, t=t)
    else:
        s = -1 if face == 'left' else 1
        b.box(mat, plane + s * d, h, a, sd, sh, sa, t=t)


def window(b, face, plane, a, h, w=0.16, ht=0.24, frame='trim', shutters=None, hood=False, sill=True):
    on_wall(b, frame, face, plane, a, h, 0.008, w + 0.05, ht + 0.05, 0.02)
    on_wall(b, 'glass', face, plane, a, h, 0.016, w, ht, 0.012)
    on_wall(b, frame, face, plane, a, h, 0.022, 0.014, ht, 0.008)
    for y in (-ht / 6, ht / 6):
        on_wall(b, frame, face, plane, a, h + y, 0.022, w, 0.011, 0.008)
    if sill:
        on_wall(b, frame, face, plane, a, h - ht / 2 - 0.032, 0.022, w + 0.08, 0.02, 0.045)
    if hood:
        on_wall(b, frame, face, plane, a, h + ht / 2 + 0.05, 0.024, w + 0.1, 0.026, 0.05)
        on_wall(b, frame, face, plane, a, h + ht / 2 + 0.072, 0.018, w + 0.04, 0.02, 0.036)
    if shutters:
        for s in (-1, 1):
            c = a + s * (w / 2 + 0.026 + w / 4)
            on_wall(b, shutters, face, plane, c, h, 0.012, w / 2, ht + 0.02, 0.016)
            for y in (-0.25, 0.25):
                on_wall(b, 'darkwood', face, plane, c, h + y * ht, 0.021, w / 2 - 0.02, 0.012, 0.006)


def panel_door(b, plane, a, w, h, y0, frame='trim'):
    on_wall(b, frame, 'front', plane, a, y0 + h / 2 + 0.02, 0.01, w + 0.08, h + 0.04, 0.03)
    on_wall(b, 'wood', 'front', plane, a, y0 + h / 2, 0.02, w, h, 0.02)
    for s in (-1, 1):
        for y, ph in ((0.24, 0.34), (0.7, 0.4)):
            on_wall(b, 'darkwood', 'front', plane, a + s * w / 4, y0 + h * y, 0.032, w / 2 - 0.04, h * ph, 0.006)
    on_wall(b, 'metal', 'front', plane, a + 0.03, y0 + h * 0.47, 0.036, 0.014, 0.03, 0.014)


def arcade(b, mat, x0, x1, bays, spring, top, z0, z1, pier=0.09, sides=10):
    """A wall of round arches facing the street; the arches' tops follow from the bays' width."""
    w = (x1 - x0) / bays
    for i in range(bays):
        a, c = x0 + i * w, x0 + (i + 1) * w
        l, r = a + pier / 2, c - pier / 2
        rad, mid = (r - l) / 2, (l + r) / 2
        arc = [(mid - math.cos(k / sides * math.pi) * rad, spring + math.sin(k / sides * math.pi) * rad) for k in range(sides + 1)]
        b.prism(mat, [(a, 0), (l, 0), *arc, (r, 0), (c, 0), (c, top), (a, top)], z0, z1)
        ring = [(mid - math.cos(k / sides * math.pi) * (rad + 0.028), spring + math.sin(k / sides * math.pi) * (rad + 0.028)) for k in range(sides + 1)]
        b.prism('trim', [*arc, *ring[::-1]], z0 - 0.012, z0)
        for e in (a, c) if i == bays - 1 else (a,):
            b.box('trim', e, spring - 0.012, (z0 + z1) / 2, pier + 0.03, 0.024, z1 - z0 + 0.03)
            b.box('stonework', e, 0.04, (z0 + z1) / 2, pier + 0.03, 0.08, z1 - z0 + 0.03)


# ---- Things that stand about --------------------------------------------------------------------

def barrel(b, x, z, r=0.07, h=0.19):
    b.lathe('wood', x, z, [(r * 0.82, 0), (r, h * 0.5), (r * 0.82, h)], 10)
    for y in (0.2, 0.8):
        b.lathe('darkwood', x, z, [(r * 0.95, h * y - 0.007), (r * 0.95, h * y + 0.007)], 10)


def sack(b, x, z, h=0.15):
    b.lathe('sack', x, z, [(0.055, 0), (0.07, h * 0.3), (0.062, h * 0.7), (0.03, h * 0.88), (0.022, h * 0.92), (0.034, h)], 8, smooth=True)


def wheel(b, x, y, z, r=0.14):
    """A cart wheel leaning on a wall that faces the street."""
    n = 14
    pts = [(x + math.cos(k / n * math.tau) * r, y + math.sin(k / n * math.tau) * r, z) for k in range(n)]
    for k in range(n):
        b.beam('darkwood', pts[k], pts[(k + 1) % n], 0.022)
    for k in range(0, n, 2):
        b.beam('wood', (x, y, z), pts[k], 0.014)
    b.beam('darkwood', (x, y, z - 0.03), (x, y, z + 0.02), 0.05, round_=8)


def ladder(b, x, z0, z1, top, w=0.13):
    for s in (-1, 1):
        b.beam('wood', (x + s * w / 2, 0, z0), (x + s * w / 2, top, z1), 0.018)
    for k in range(1, 8):
        t = k / 8
        b.beam('wood', (x - w / 2, top * t, z0 + (z1 - z0) * t), (x + w / 2, top * t, z0 + (z1 - z0) * t), 0.012)


# ---- The four buildings ----------------------------------------------------------------------------

def barn():
    b = Building(11)
    hx, hz, wall, gate = 1.02, 0.6, 0.74, 0.36
    # Corner stones and low stone sills: the logs lie clear of the wet ground.
    for x0, x1 in ((-hx - 0.03, -gate), (gate, hx + 0.03)):
        masonry(b, x0, x1, -hz - 0.03, hz + 0.03, 0.1, 0.1)
    # The threshing floor runs through the middle, between two log-built bays.
    b.box('darkwood', 0, 0.02, 0, 2 * gate, 0.04, 2 * hz)
    r = 0.074
    rows = round((wall - 0.1) / r)
    for x0, x1 in ((-hx, -gate), (gate, hx)):
        b.box('darkwood', (x0 + x1) / 2, 0.1 + (wall - 0.1) / 2, 0, x1 - x0 - 0.03, wall - 0.1, 2 * hz - 0.03)
        for i in range(rows):
            y = 0.1 + (i + 0.5) * (wall - 0.1) / rows
            # Notched corners: every log runs a little past the one it crosses, turn and turn about.
            for z in (-hz, hz):
                b.beam('boards', (x0 - 0.07, y, z), (x1 + 0.05, y, z), r * b.rng.uniform(0.96, 1.08), round_=7)
            for x in (x0, x1):
                b.beam('boards', (x, y + r * 0.4, -hz - 0.07), (x, y + r * 0.4, hz + 0.07), r * b.rng.uniform(0.94, 1.04), round_=7)
    barn_doors(b, 0.62, DOOR_H[0], -hz)
    # The back of the threshing floor is boarded up.
    boards(b, -gate, gate, 0.03, wall, hz, 1)
    # A stable door and a small opening in the side bays.
    b.box('wood', -0.68, 0.32, -hz - 0.04, 0.22, 0.42, 0.03)
    boards(b, -0.775, -0.585, 0.12, 0.51, -hz - 0.055, -1, 0.05)
    b.box('darkwood', 0.69, 0.46, -hz - 0.035, 0.15, 0.1, 0.02)
    for x in (0.65, 0.69, 0.73):
        b.box('wood', x, 0.46, -hz - 0.048, 0.012, 0.1, 0.012)
    # Wall plates and the ends of the rafters.
    for z in (-hz, hz):
        b.box('wood', 0, wall + 0.02, z, 2 * hx + 0.2, 0.06, 0.07)
    for i in range(12):
        x = -hx + i * 2 * hx / 11
        for s in (-1, 1):
            b.beam('wood', (x, wall + 0.07, s * (hz - 0.04)), (x, wall - 0.115, s * (hz + 0.15)), 0.03)
    hipped_roof(b, 'thatch', hx + 0.2, hz + 0.19, wall - 0.12, 1.62, 0.5)
    # Crossed poles hold the thatch down along the ridge.
    for k in range(6):
        x = -0.44 + k * 0.176
        for s in (-1, 1):
            b.beam('wood', (x - 0.03 * s, 1.68, -0.035 * s), (x + 0.03 * s, 1.5, 0.13 * s), 0.016)
    # Hay inside the open door, and the yard's odds and ends.
    b.lathe('hay', 0.13, -0.5, [(0.16, 0.02), (0.15, 0.12), (0.09, 0.24), (0.02, 0.3)], 9, smooth=True)
    wheel(b, 0.98, 0.14, -hz - 0.12)
    ladder(b, -0.46, -hz - 0.22, -hz - 0.08, 0.68)
    sack(b, 0.5, -0.76)
    sack(b, 0.61, -0.72, 0.13)
    barrel(b, -0.98, -0.77)
    return b


def village_barn():
    b = Building(23)
    hx, hz, foot, wall = 1.12, 0.68, 0.2, 0.9
    masonry(b, -hx - 0.03, hx + 0.03, -hz - 0.03, hz + 0.03, foot, 0.1)
    b.box('darkwood', 0, foot + (wall - foot) / 2, 0, 2 * hx - 0.02, wall - foot, 2 * hz - 0.02)
    for z, out in ((-hz, -1), (hz, 1)):
        for x0, x1 in ((-hx, -0.38), (0.38, hx)) if out < 0 else ((-hx, hx),):
            boards(b, x0, x1, foot, wall, z, out)
    ridge, eave, split = 1.86, wall - 0.13, 0.42
    top = lambda z: min(eave + (ridge - eave) * (1 - abs(z) / (hz + 0.2)) - 0.05, eave + (ridge - eave) * (1 - split))
    for x, out in ((-hx, -1), (hx, 1)):
        b.side_prism('darkwood', [(-hz, foot), (hz, foot), (hz, top(hz)), (0.36, top(0.36)), (-0.36, top(0.36)), (-hz, top(hz))], *sorted((x, x - out * 0.02)))
        side_boards(b, -hz, hz, foot, top, x, out)
    # The timber frame stands proud of the boards.
    for x in (-hx, -0.75, -0.39, 0.39, 0.75, hx):
        b.box('wood', x, foot + (wall - foot) / 2, -hz - 0.012, 0.06, wall - foot, 0.05)
        b.box('wood', x, foot + (wall - foot) / 2, hz + 0.012, 0.06, wall - foot, 0.05)
    for s in (-1, 1):
        b.beam('wood', (s * 1.09, wall - 0.26, -hz - 0.02), (s * 0.95, wall - 0.03, -hz - 0.02), 0.04)
        b.beam('wood', (s * 0.78, wall - 0.26, -hz - 0.02), (s * 0.92, wall - 0.03, -hz - 0.02), 0.04)
        b.box('wood', s * 0.75, foot + 0.02, -hz - 0.012, 0.74, 0.05, 0.05)
        # Shuttered hatches for the grain.
        b.box('darkwood', s * 0.92, 0.5, -hz - 0.022, 0.2, 0.17, 0.02)
        b.box('green', s * 0.92, 0.5, -hz - 0.034, 0.17, 0.14, 0.014)
        for z in (-0.38, 0.0, 0.38):
            b.box('wood', s * (hx + 0.012), foot + 0.4, z, 0.05, 0.86, 0.055)
        b.box('wood', s * (hx + 0.012), wall - 0.02, 0, 0.05, 0.06, 2 * hz)
        b.box('darkwood', s * (hx + 0.022), 1.18, 0, 0.02, 0.16, 0.16)
        b.box('green', s * (hx + 0.034), 1.18, 0, 0.014, 0.13, 0.13)
    for z in (-hz, hz):
        b.box('wood', 0, wall + 0.0, z, 2 * hx + 0.1, 0.07, 0.07)
    for i in range(14):
        x = -hx + i * 2 * hx / 13
        for s in (-1, 1):
            if s < 0 and abs(x) < 0.45:
                continue
            b.beam('wood', (x, wall + 0.05, s * (hz - 0.04)), (x, eave - 0.02, s * (hz + 0.17)), 0.03)
    barn_doors(b, 0.68, DOOR_H[1], -hz - 0.01, 0.06)
    b.box('stonework', 0, 0.03, -hz - 0.14, 0.86, 0.06, 0.28, t=0.6)
    hipped_roof(b, 'shingle', hx + 0.14, hz + 0.2, eave, ridge, 0.72, hip=split)
    # The hoist gable over the doors: a loft hatch under its own little roof, with a beam and a rope.
    zf, w, gh, gt = -hz - 0.1, 0.36, 1.16, 1.5
    boards(b, -w + 0.03, w - 0.03, wall - 0.07, lambda x: gh + (gt - gh) * (1 - abs(x) / w) - 0.02, zf + 0.02, -1, 0.06)
    b.prism('darkwood', [(-w + 0.03, wall - 0.07), (w - 0.03, wall - 0.07), (w - 0.03, gh), (0, gt - 0.04), (-w + 0.03, gh)], zf + 0.02, zf + 0.5)
    for s in (-1, 1):
        slope(b, 'shingle', (s * (w + 0.07), gh - 0.055, zf - 0.09), (s * (w + 0.07), gh - 0.055, -0.1), (0, gt, zf - 0.09), (0, gt, -0.1))
        b.beam('wood', (s * (w + 0.05), gh - 0.07, zf - 0.08), (0, gt - 0.03, zf - 0.08), 0.03)
        b.beam('wood', (s * (w - 0.04), wall - 0.05, -hz - 0.02), (s * (w - 0.04), wall - 0.07, zf - 0.02), 0.05)
    b.box('wood', 0, wall - 0.05, zf - 0.005, 2 * w - 0.02, 0.05, 0.05)
    b.box('darkwood', 0, 1.09, zf - 0.005, 0.24, 0.24, 0.02)
    b.box('green', -0.055, 1.09, zf - 0.018, 0.105, 0.22, 0.014)
    b.box('green', 0.055, 1.09, zf - 0.018, 0.105, 0.22, 0.014)
    b.beam('wood', (0, 1.3, zf + 0.1), (0, 1.3, zf - 0.24), 0.045)
    b.beam('hay', (0, 1.29, zf - 0.2), (0, 0.98, zf - 0.2), 0.01)
    b.lathe('sack', 0, zf - 0.2, [(0.045, 0.8), (0.066, 0.85), (0.055, 0.94), (0.014, 0.99)], 8, smooth=True)
    wheel(b, -0.6, 0.14, -hz - 0.13)
    for x, z in ((0.62, -0.86), (0.79, -0.82), (0.71, -0.97)):
        barrel(b, x, z)
    for x, z in ((-0.95, -0.82), (-0.84, -0.87), (-1.06, -0.86)):
        sack(b, x, z)
    return b


def turret(b, x, z, base, wall, r, mat, spire):
    """A little open bell tower on the ridge: four posts, a bell and a broad-hipped pointed cap."""
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.box('wood', x + sx * r, base + wall / 2, z + sz * r, 0.045, wall, 0.045)
    b.box('boards', x, base + wall * 0.2, z, 2 * r, wall * 0.42, 2 * r, t=0.4)
    for y in (0.42, 0.97):
        b.box('wood', x, base + wall * y, z, 2 * r + 0.08, 0.035, 2 * r + 0.08)
    b.lathe('metal', x, z, [(0.062, base + wall * 0.55), (0.05, base + wall * 0.62), (0.036, base + wall * 0.75), (0.012, base + wall * 0.82)], 10, smooth=True)
    b.beam('darkwood', (x - r, base + wall * 0.84, z), (x + r, base + wall * 0.84, z), 0.025)
    e, y = r + 0.09, base + wall
    k, y1 = r * 0.5, y + spire * 0.26
    for (ax, az), (bx, bz) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        slope(b, mat, (x + ax * e, y - 0.02, z + az * e), (x + bx * e, y - 0.02, z + bz * e), (x + ax * k, y1, z + az * k), (x + bx * k, y1, z + bz * k))
        slope(b, mat, (x + ax * k, y1, z + az * k), (x + bx * k, y1, z + bz * k), (x, y + spire, z), (x, y + spire, z))
    b.beam('darkwood', (x, y + spire - 0.05, z), (x, y + spire + 0.14, z), 0.016)
    b.lathe('metal', x, z, [(0.004, y + spire + 0.03), (0.024, y + spire + 0.055), (0.004, y + spire + 0.08)], 8)


def village_hall():
    b = Building(37)
    hx, back, front, foot, wall = 1.12, 0.74, -0.42, 0.12, 0.84
    mid = (back + front) / 2
    porch = -0.76
    masonry(b, -hx - 0.025, hx + 0.025, porch - 0.03, back + 0.025, foot, 0.06)
    b.box('plaster', 0, foot + (wall - foot) / 2, mid, 2 * hx, wall - foot, back - front)
    b.box('trim', 0, wall - 0.04, mid, 2 * hx + 0.03, 0.05, back - front + 0.03)
    for sx in (-1, 1):  # painted corners
        for z in (front, back):
            b.box('trim', sx * (hx - 0.03), foot + (wall - foot) / 2, z, 0.09, wall - foot, 0.02)
            b.box('trim', sx * hx, foot + (wall - foot) / 2, z + (0.03 if z == front else -0.03), 0.02, wall - foot, 0.09)
    panel_door(b, front, 0, 0.27, DOOR_H[2], foot)
    for x in (-0.84, -0.42, 0.42, 0.84):
        window(b, 'front', front, x, 0.5, 0.15, 0.25, shutters='green')
    for x in (-0.75, -0.25, 0.25, 0.75):
        window(b, 'back', back, x, 0.5, 0.15, 0.25, shutters='green')
    for face, x in (('left', -hx), ('right', hx)):
        for z in (-0.1, 0.42):
            window(b, face, x, z, 0.5, 0.15, 0.25, shutters='green')
    # The veranda: carved posts on a stone floor, curved braces between them and a fretted rail, open before the door.
    b.box('boards', 0, foot + 0.005, (porch + front) / 2, 2 * hx, 0.012, front - porch, t=0.5)
    posts = [-1.09, -0.65, -0.21, 0.21, 0.65, 1.09]
    head = 0.7
    for x in posts:
        b.box('wood', x, foot + (head - foot) / 2, porch, 0.04, head - foot, 0.04)
        for y, w in ((0.03, 0.066), (0.2, 0.058), (0.235, 0.066), (0.44, 0.058)):
            b.box('wood', x, foot + y, porch, w, 0.022, w)
    b.box('wood', 0, head + 0.03, porch, 2.3, 0.06, 0.055)
    for x0, x1 in zip(posts, posts[1:]):
        w = x1 - x0 - 0.04
        arc = [(x0 + 0.02 + w * k / 10, head - 0.13 * abs(2 * k / 10 - 1) ** 2.4) for k in range(11)]
        b.prism('wood', [(x0 + 0.02, head), *arc, (x1 - 0.02, head)], porch - 0.012, porch + 0.012)
        if x0 < 0 < x1:
            continue
        b.box('wood', (x0 + x1) / 2, foot + 0.215, porch, w, 0.026, 0.034)
        b.box('wood', (x0 + x1) / 2, foot + 0.05, porch, w, 0.02, 0.026)
        n = 7
        for k in range(n):
            x = x0 + 0.02 + (k + 0.5) * w / n
            b.prism('boards', [(x - 0.013, foot + 0.05), (x + 0.013, foot + 0.05), (x + 0.024, foot + 0.1), (x + 0.01, foot + 0.135), (x + 0.024, foot + 0.17), (x + 0.013, foot + 0.21), (x - 0.013, foot + 0.21), (x - 0.024, foot + 0.17), (x - 0.01, foot + 0.135), (x - 0.024, foot + 0.1)], porch - 0.007, porch + 0.007)
    for sx in (-1, 1):
        b.box('wood', sx * 1.09, head + 0.03, (porch + front) / 2, 0.05, 0.05, front - porch)
        b.box('wood', sx * 1.09, foot + 0.215, (porch + front) / 2, 0.03, 0.026, front - porch)
    for i, y in enumerate((0.09, 0.045)):
        b.box('stonework', 0, y / 2, porch - 0.07 - i * 0.07, 0.42 + i * 0.08, y, 0.09, t=0.7)
    # The roof covers the veranda too.
    eave, ridge = 0.72, 1.56
    hipped_roof(b, 'shingle', hx + 0.13, (back - porch) / 2 + 0.13, eave, ridge, 0.62, cz=(back + porch) / 2)
    # A gable over the entrance, with a painted board for the village's name.
    zf, w, gh, gt = porch - 0.07, 0.35, 0.86, 1.18
    b.prism('plaster', [(-w + 0.03, head + 0.05), (w - 0.03, head + 0.05), (w - 0.03, gh), (0, gt - 0.03), (-w + 0.03, gh)], zf, zf + 0.4)
    b.box('wood', 0, head + 0.06, zf - 0.005, 2 * w, 0.045, 0.04)
    b.box('green', 0, 0.86, zf - 0.008, 0.42, 0.09, 0.016)
    b.box('trim', 0, 0.86, zf - 0.013, 0.37, 0.055, 0.016)
    b.lathe('trim', 0, zf + 0.01, [(0.001, 0.98), (0.001, 0.981)], 3)
    for s in (-1, 1):
        slope(b, 'shingle', (s * (w + 0.07), gh - 0.06, zf - 0.06), (s * (w + 0.07), gh - 0.06, -0.12), (0, gt, zf - 0.06), (0, gt, -0.12))
        b.beam('wood', (s * (w + 0.05), gh - 0.075, zf - 0.055), (0, gt - 0.03, zf - 0.055), 0.03)
    turret(b, 0, (back + porch) / 2, ridge - 0.14, 0.42, 0.12, 'shingle', 0.52)
    # Chimneys behind the ridge.
    for x in (-0.6, 0.6):
        b.box('plaster', x, 1.42, 0.2, 0.1, 0.46, 0.1)
        b.box('stonework', x, 1.66, 0.2, 0.13, 0.03, 0.13, t=0.4)
    # Benches on the veranda.
    for x in (-0.63, 0.63):
        b.box('wood', x, foot + 0.09, front - 0.05, 0.3, 0.018, 0.075)
        for s in (-1, 1):
            b.box('darkwood', x + s * 0.12, foot + 0.045, front - 0.05, 0.02, 0.08, 0.06)
    return b


def clock(b, face, plane, a, h, r):
    """A clock face on a tower wall, its hands at ten past ten."""
    s = -1 if face in ('front', 'left') else 1
    axis = 'z' if face in ('front', 'back') else 'x'
    at = lambda u, y, d: (a + u, h + y, plane + s * d) if axis == 'z' else (plane + s * d, h + y, a + u)
    b.beam('metal', at(0, 0, 0), at(0, 0, 0.02), 2 * r + 0.03, round_=20)
    b.beam('dial', at(0, 0, 0), at(0, 0, 0.026), 2 * r, round_=20)
    for k in range(12):
        c, d = math.cos(k / 12 * math.tau), math.sin(k / 12 * math.tau)
        b.beam('darkwood', at(c * r * 0.78, d * r * 0.78, 0.027), at(c * r * 0.92, d * r * 0.92, 0.027), 0.009)
    flip = 1 if (face in ('back', 'right')) == (axis == 'z') else -1
    for ang, length in ((math.radians(145), 0.5), (math.radians(32), 0.72)):
        b.beam('darkwood', at(0, 0, 0.03), at(flip * math.cos(ang) * r * length, math.sin(ang) * r * length, 0.03), 0.012)


def town_hall():
    b = Building(53)
    hx, back, front, floor2, wall = 1.2, 0.8, -0.5, 0.74, 1.4
    arc = -0.8
    mid = (back + front) / 2
    masonry(b, -hx - 0.02, hx + 0.02, front - 0.02, back + 0.02, 0.1, 0.1)
    b.box('stonework', 0, 0.02, (arc + front) / 2, 2 * hx + 0.02, 0.04, front - arc + 0.06, t=0.75)
    b.box('ochre', 0, floor2 / 2 + 0.03, mid, 2 * hx, floor2 - 0.06, back - front)
    # The upper floor reaches out over the arcade.
    um = (back + arc) / 2
    b.box('ochre', 0, (floor2 + wall) / 2, um, 2 * hx, wall - floor2, back - arc)
    arcade(b, 'ochre', -hx, hx, 7, 0.4, floor2, arc, arc + 0.1)
    for sx in (-1, 1):
        # An arch at either end of the arcade: a pier by the wall and a lintel.
        b.box('ochre', sx * (hx - 0.05), floor2 - 0.07, (arc + front) / 2, 0.1, 0.14, front - arc)
    band = lambda y, h, out: b.box('trim', 0, y, um, 2 * hx + 2 * out, h, back - arc + 2 * out)
    band(floor2 + 0.02, 0.05, 0.03)
    band(floor2 + 0.055, 0.02, 0.018)
    band(wall - 0.13, 0.02, 0.012)
    band(wall - 0.045, 0.05, 0.035)
    band(wall - 0.005, 0.04, 0.065)
    # Pilasters divide the upper floor; the corners have cut stones.
    for x in (-0.857, -0.514, 0.514, 0.857):
        on_wall(b, 'trim', 'front', arc, x, (floor2 + wall) / 2, 0.006, 0.06, wall - floor2 - 0.16, 0.022)
    for sx in (-1, 1):
        for z, s in ((arc, -1), (back, 1)):
            for k in range(6 if s < 0 else 13):
                y = (floor2 + 0.1 if s < 0 else 0.13) + k * 0.088
                long = k % 2 == 0
                b.box('trim', sx * (hx - (0.055 if long else 0.038)), y, z, 0.12 if long else 0.086, 0.074, 0.024)
                b.box('trim', sx * hx, y, z - s * (0.038 if long else 0.055), 0.024, 0.074, 0.086 if long else 0.12)
    for x in (-1.029, -0.686, -0.343, 0.343, 0.686, 1.029):
        window(b, 'front', arc, x, 1.03, 0.15, 0.29, hood=True)
    for x in (-0.857, -0.514, 0.514, 0.857):
        window(b, 'front', front, x, 0.42, 0.15, 0.25, sill=False)
    panel_door(b, front, 0, 0.3, DOOR_H[3], 0.04)
    for x in (-0.9, -0.45, 0.0, 0.45, 0.9):
        window(b, 'back', back, x, 1.03, 0.15, 0.29, hood=True)
        window(b, 'back', back, x, 0.42, 0.15, 0.25)
    for face, x in (('left', -hx), ('right', hx)):
        for z in (-0.45, 0.0, 0.45):
            window(b, face, x, z, 1.03, 0.15, 0.29, hood=True)
            if z > -0.4:
                window(b, face, x, z, 0.42, 0.15, 0.25)
    hipped_roof(b, 'tile', hx + 0.1, (back - arc) / 2 + 0.1, wall + 0.01, 2.06, 0.62, cz=um)
    # Eyebrow dormers.
    for x in (-0.78, 0.78):
        z = -0.62
        b.box('trim', x, 1.6, z + 0.14, 0.2, 0.18, 0.24)
        on_wall(b, 'glass', 'front', z + 0.02, x, 1.61, 0.004, 0.11, 0.1, 0.01)
        for s in (-1, 1):
            slope(b, 'tile', (x + s * 0.14, 1.68, z - 0.02), (x + s * 0.14, 1.68, z + 0.42), (x, 1.79, z - 0.02), (x, 1.79, z + 0.42))
        b.prism('trim', [(x - 0.1, 1.68), (x + 0.1, 1.68), (x, 1.765)], z + 0.02, z + 0.05)
    # The clock tower rises over the entrance, a hand's breadth before the front.
    r, tz = 0.24, arc + 0.2
    zf = tz - r
    b.box('ochre', 0, (floor2 + 2.2) / 2, tz, 2 * r, 2.2 - floor2, 2 * r)
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.box('trim', sx * (r - 0.02), (floor2 + 2.2) / 2 + 0.04, tz + sz * (r - 0.02), 0.07, 2.2 - floor2 - 0.08, 0.07)
    for y, h, o in ((floor2 + 0.02, 0.05, 0.035), (1.46, 0.045, 0.04), (1.95, 0.03, 0.03), (2.2, 0.05, 0.05), (2.235, 0.03, 0.08)):
        b.box('trim', 0, y, tz, 2 * (r + o), h, 2 * (r + o))
    # A tall window with a balcony over the entrance.
    window(b, 'front', zf, 0, 1.08, 0.18, 0.38, hood=True)
    b.box('stonework', 0, 0.83, zf - 0.07, 0.44, 0.035, 0.16, t=0.8)
    for x in (-0.16, 0.16):
        b.box('stonework', x, 0.785, zf - 0.05, 0.04, 0.06, 0.1, t=0.6)
    for k in range(9):
        b.box('darkwood', -0.2 + k * 0.05, 0.9, zf - 0.14, 0.009, 0.12, 0.009)
    b.box('darkwood', 0, 0.96, zf - 0.14, 0.43, 0.012, 0.016)
    for sx in (-1, 1):
        b.box('darkwood', sx * 0.21, 0.96, zf - 0.07, 0.014, 0.012, 0.14)
    for face, plane, a in (('front', zf, 0), ('left', -r, tz), ('right', r, tz), ('back', tz + r, 0)):
        clock(b, face, plane, a, 1.72, 0.14)
        # Louvres of the bell chamber.
        on_wall(b, 'darkwood', face, plane, a, 2.07, 0.004, 0.17, 0.17, 0.012)
        for k in range(4):
            on_wall(b, 'wood', face, plane, a, 2.01 + k * 0.04, 0.014, 0.17, 0.012, 0.014)
    # A baroque helmet in copper: a bell-shaped roof, a lantern and an onion above it.
    q = math.sqrt(2)
    t8 = math.pi / 8
    b.lathe('copper', 0, tz, [((r + 0.06) * q, 2.25), (r * q, 2.3), (r * 0.92 * q, 2.36), (r * 0.7 * q, 2.45), (r * 0.48 * q, 2.51), (r * 0.42 * q, 2.54)], 4, math.pi / 4)
    b.lathe('trim', 0, tz, [(0.09, 2.53), (0.09, 2.68)], 8, t8)
    for k in range(8):
        a = k / 8 * math.tau
        b.beam('darkwood', (math.cos(a) * 0.076, 2.61, tz + math.sin(a) * 0.076), (math.cos(a) * 0.088, 2.61, tz + math.sin(a) * 0.088), 0.05)
    b.lathe('copper', 0, tz, [(0.12, 2.67), (0.115, 2.69), (0.075, 2.72), (0.1, 2.77), (0.105, 2.81), (0.08, 2.87), (0.035, 2.93), (0.014, 3.0), (0.008, 3.1)], 8, t8)
    b.lathe('metal', 0, tz, [(0.004, 3.08), (0.028, 3.11), (0.004, 3.14)], 8)
    b.beam('metal', (0, 3.12, tz), (0, 3.24, tz), 0.01)
    b.box('metal', 0.035, 3.2, tz, 0.07, 0.035, 0.006)
    for x in (-0.72, 0.72):
        b.box('ochre', x, 1.92, 0.32, 0.12, 0.42, 0.12)
        b.box('trim', x, 2.13, 0.32, 0.16, 0.03, 0.16)
    # Steps up from the street, and lanterns either side.
    b.box('stonework', 0, 0.015, arc - 0.06, 0.5, 0.03, 0.12, t=0.9)
    return b


def material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.9
    if name in BAKED:
        vc = nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        mat.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*srgb(PLAIN[name]), 1.0)
    return mat


def main():
    out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'villagehall.glb'
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials = {}
    for tier, make in enumerate((barn, village_barn, village_hall, town_hall)):
        building = make()
        triangles = 0
        for name, bm in sorted(building.bms.items()):
            mesh = bpy.data.meshes.new(f'tier{tier}_{name}')
            bm.to_mesh(mesh)
            bm.free()
            triangles += sum(len(p.vertices) - 2 for p in mesh.polygons)
            mesh.materials.append(materials.setdefault(name, None) or materials.__setitem__(name, material(name)) or materials[name])
            bpy.context.scene.collection.objects.link(bpy.data.objects.new(f'tier{tier}_{name}', mesh))
        print(f'tier {tier}: {triangles} triangles, {len(building.bms)} materials')
    # No texture coordinates: nothing here carries a picture.
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_texcoords=False, export_cameras=False, export_lights=False)


if __name__ == '__main__':
    main()
