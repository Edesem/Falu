"""Traditional thatched long house for Falu, built in Blender from code.

Run headless (needs the `bpy` pip package, Python 3.13):

    python tools/blender/longhouse.py -- public/models/longhouse.glb

Everything is made from boxes, prisms and one displaced grid (the thatch), merged into
one mesh per material so the house costs only a handful of draw calls in the game.

Coordinates in this file are the GAME's: x across the house, h up, z along it.
The street gable faces -z (like the procedural house in src/view/buildings.ts).
`G()` converts them to Blender's Z-up axes; the glTF exporter turns that back into
Y-up, so the file loads in three.js with the same axes. 1 unit = 1 game unit.

Material names are a contract with the game, which can restyle them by name:
plaster, plinth, thatch, darkwood, wood, glass, shutters, stone.
The plaster, plinth and stone carry texture coordinates for the game's textures.
Empties: smoke, wall_top (how high the walls go) and window_<face>_<n>.
"""
import math
import sys

import bpy  # first: it puts Blender's own modules (bmesh, mathutils) on the path
import bmesh  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

# ---- Size (game units; the existing procedural house is 0.52 wide, 0.74 long, 0.38 to the eaves)
HW = 0.23  # half width of the walls
L = 0.8  # wall length
PLINTH_H = 0.045
OE = 0.11  # roof overhang along the long sides (gives the porch its shade)
OF = 0.12  # roof overhang at the porch end (front)
OB = 0.11  # roof overhang at the back end
TAN = 1.1  # roof slope (about 48 degrees: steep, so thatch sheds rain)
T = 0.03  # thatch thickness, measured square to the slope
YE = 0.30  # height of the top of the thatch at the eave line
XE = HW + OE  # half width of the roof; a hipped end slopes back as far as this to the ridge
YR = YE + XE * TAN  # ridge height
VT = T * math.sqrt(1 + TAN * TAN)  # thickness measured straight down
WALL_H = YE - VT + OE * TAN + 0.003  # walls run up to the underside of the thatch
Z_FRONT = -(L / 2 + OF)
Z_BACK = L / 2 + OB
PORCH_D = 0.11  # how far the porch sticks out of the wall
BEAM_H = 0.247
POST_X = [-0.22 + i * (HW + 0.08 + 0.22) / 3 for i in range(4)]  # posts along the front porch
POST_Z = [-(L / 2 + PORCH_D) + i * (L / 2 + PORCH_D + 0.07) / 3 for i in range(4)]  # posts along the right side porch
RIDGE_Z0 = Z_FRONT + XE  # where the ridge begins and ends: the ends are hipped at the sides' own slope
RIDGE_Z1 = Z_BACK - XE


def G(x, h, z):
    return Vector((x, -z, h))


def srgb(hex_colour):
    r, g, b = (int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5))
    f = lambda c: ((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92
    return (f(r), f(g), f(b))


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def clamp01(v):
    return max(0.0, min(1.0, v))


class Parts:
    """One bmesh per material, plus helpers that add boxes and prisms in game coordinates."""

    def __init__(self):
        self.bms = {}
        self.marks = []  # (name, game point) of empties the game reads, such as the window markers
        self.openings = []  # (face, position along the wall, half width) of every door and window, for check_openings
        self.posts = []  # (x, z) of every porch post, for check_openings

    def bm(self, mat):
        if mat not in self.bms:
            self.bms[mat] = bmesh.new()
        return self.bms[mat]

    def box(self, mat, cx, ch, cz, sx, sh, sz, bevel=0.0):
        bm = self.bm(mat)
        m = Matrix.Translation(G(cx, ch, cz)) @ Matrix.Diagonal((sx, sz, sh, 1.0))
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        if bevel:
            edges = {e for v in res['verts'] for e in v.link_edges}
            bmesh.ops.bevel(bm, geom=list(edges), offset=bevel, segments=1, affect='EDGES')

    def prism(self, mat, poly, z0, z1):
        """A flat outline in the (x, h) plane pushed along z from z0 to z1."""
        bm = self.bm(mat)
        a = [bm.verts.new(G(x, h, z0)) for x, h in poly]
        b = [bm.verts.new(G(x, h, z1)) for x, h in poly]
        n = len(poly)
        faces = [bm.faces.new(a), bm.faces.new(b[::-1])]
        for i in range(n):
            j = (i + 1) % n
            faces.append(bm.faces.new((a[i], a[j], b[j], b[i])))
        bmesh.ops.recalc_face_normals(bm, faces=faces)


FACES = {'front': (0, -1), 'back': (0, 1), 'right': (1, 0), 'left': (-1, 0)}


def fbox(parts, mat, face, a, h, d, sa, sh, sd):
    """A box fixed to a wall: `a` along the wall, `h` height, `d` outward from the wall plane."""
    ox, oz = FACES[face]
    tx, tz = -oz, ox
    px = ox * HW
    pz = oz * (L / 2)
    cx = px + tx * a + ox * d
    cz = pz + tz * a + oz * d
    sx, sz = (sd, sa) if ox else (sa, sd)
    parts.box(mat, cx, h, cz, sx, sh, sz)


# ---- Thatch --------------------------------------------------------------------------

THATCH_DARK = srgb('#6a4b28')
THATCH_MID = srgb('#a07a46')
THATCH_FRESH = srgb('#cfb274')
THATCH_UNDER = srgb('#4a3722')
THATCH_RIDGE = srgb('#7a6040')


def thatch_colour(co, kind):
    n = noise.noise(Vector((co.x * 26, co.y * 26, co.z * 26))) * 0.5 + 0.5
    streak = noise.noise(Vector((co.x * 80, co.y * 80, co.z * 7))) * 0.5 + 0.5
    t = clamp01(0.15 + 0.55 * n + 0.35 * (streak - 0.5))
    if kind == 2:
        return mix(THATCH_UNDER, THATCH_DARK, t * 0.6)
    if kind == 3:
        return mix(THATCH_RIDGE, THATCH_DARK, t)
    c = mix(THATCH_DARK, THATCH_MID, t)
    if kind == 1:  # cut ends of the straw show lighter
        c = mix(c, THATCH_FRESH, 0.45 + 0.3 * streak)
    return c


def build_roof(parts):
    """A hipped roof: two long slopes and two ends, all as steep, meeting in rolled hips."""
    bm = parts.bm('thatch')
    kind_layer = bm.verts.layers.int.new('kind')
    NS, COURSES = 14, 9
    top_faces, skirt_faces, under_faces = [], [], []

    def nz(p, k):
        return noise.noise(Vector((p[0] * k, p[1] * k, p[2] * k)))

    def vert(p, kind):
        v = bm.verts.new(G(*p))
        v[kind_layer] = kind
        return v

    front, back = Vector((0.0, YR, RIDGE_Z0)), Vector((0.0, YR, RIDGE_Z1))
    corners = {(x, z): Vector((x * XE, YE, Z_FRONT if z < 0 else Z_BACK)) for x in (1, -1) for z in (1, -1)}
    # Each slope: its eave's two ends, the two points of the ridge they rise to, and the way it faces.
    slopes = [
        (corners[1, -1], corners[1, 1], front, back, Vector((TAN, 1.0, 0.0)), 44),
        (corners[-1, -1], corners[-1, 1], front, back, Vector((-TAN, 1.0, 0.0)), 44),
        (corners[-1, -1], corners[1, -1], front, front, Vector((0.0, 1.0, -TAN)), 30),
        (corners[-1, 1], corners[1, 1], back, back, Vector((0.0, 1.0, TAN)), 30),
    ]
    for e0, e1, r0, r1, normal, NV in slopes:
        n = normal.normalized()
        down = ((e0 + e1) / 2 - (r0 + r1) / 2).normalized()
        grid = []
        for i in range(NS + 1):
            s = i / NS
            # An end slope closes to one point at the ridge.
            if i == NS and r0 == r1:
                grid.append([vert(tuple(r0 + n * 0.0065), 0)] * (NV + 1))
                continue
            row = []
            for j in range(NV + 1):
                t = j / NV
                p = e0.lerp(e1, t).lerp(r0.lerp(r1, t), s)
                # Ragged eave, like hand-trimmed thatch.
                if i == 0:
                    p = p + down * ((nz(p, 55) * 0.5 + 0.5) * 0.016)
                f = (s * COURSES) % 1.0
                bump = 0.0065 * f + 0.0045 * nz(p, 42)
                bump += 0.014 * max(0.0, 1 - s / 0.11) ** 2  # the rolled, thick eave
                row.append(vert(tuple(p + n * bump), 0))
            grid.append(row)
        for i in range(NS):
            for j in range(NV):
                quad = list(dict.fromkeys((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j])))
                face = bm.faces.new(quad)
                face.smooth = True
                top_faces.append((face, n))

        # Eave edge: thick face between the top ring and a ring underneath it.
        def below(v, j):
            co = v.co
            x, h, z = co.x, co.z, -co.y
            d = T + 0.006 * (nz((j, n.x + n.z * 2, 0.5), 3) * 0.5 + 0.5)
            return (x - n.x * d, h - n.y * d, z - n.z * d)

        ring = [vert(below(grid[0][j], j), 1) for j in range(NV + 1)]
        for j in range(NV):
            skirt_faces.append((bm.faces.new((grid[0][j], grid[0][j + 1], ring[j + 1], ring[j])), n))
        # Underside: one flat panel a slope, seen only from the porch. Straight down, so the four meet.
        drop = Vector((0.0, VT, 0.0))
        under = list(dict.fromkeys(tuple(p - drop) for p in (e0, e1, r1, r0)))
        under_faces.append(bm.faces.new([vert(p, 2) for p in under]))

    # Faces were made in arbitrary winding: point each one the way it should face.
    def orient(face, expected):
        face.normal_update()
        if face.normal.dot(expected) < 0:
            face.normal_flip()

    # In Blender's axes: x, y (= -z), z up.
    for face, n in top_faces:
        orient(face, Vector((n.x, -n.z, n.y)))
    for face, n in skirt_faces:
        orient(face, Vector((n.x, -n.z, 0.0)))
        face.smooth = True
    for face in under_faces:
        orient(face, Vector((0.0, 0.0, -1.0)))

    # Rolled bundles of straw along the ridge and down the four hips.
    def roll(a, b, radius):
        along = (b - a).normalized()
        side = along.cross(Vector((0.0, 1.0, 0.0))).normalized()
        up = side.cross(along)
        rings = []
        for end in (a - along * 0.004, b + along * 0.004):
            points = [end + side * (math.cos(k / 8 * math.tau) * radius) + up * (math.sin(k / 8 * math.tau) * radius) for k in range(8)]
            rings.append([vert(tuple(p), 3) for p in points])
        faces = [bm.faces.new(rings[0]), bm.faces.new(rings[1][::-1])]
        for k in range(8):
            faces.append(bm.faces.new((rings[0][k], rings[0][(k + 1) % 8], rings[1][(k + 1) % 8], rings[1][k])))
        bmesh.ops.recalc_face_normals(bm, faces=faces)

    lift = Vector((0.0, 0.004, 0.0))
    roll(front + lift, back + lift, 0.026)
    for (x, z), corner in corners.items():
        roll(corner + lift * 2, (front if z < 0 else back) + lift, 0.02)

    # Vertex colours (linear, per corner) from where each vertex is.
    col = bm.loops.layers.float_color.new('Col')
    for f in bm.faces:
        for lp in f.loops:
            c = thatch_colour(lp.vert.co, lp.vert[kind_layer])
            lp[col] = (c[0], c[1], c[2], 1.0)


# ---- Walls, doors, windows, porch -----------------------------------------------------------

def window(parts, face, a, h, w=0.07, ht=0.085, shutters=True):
    b = 0.008
    parts.openings.append((face, a, w / 2 + (0.033 if shutters else 0.0)))
    # A marker just outside the window's centre: the game hangs flower boxes under it.
    ox, oz = FACES[face]
    index = sum(1 for name, _ in parts.marks if name.startswith(f'window_{face}_'))  # object names must be unique
    parts.marks.append((f'window_{face}_{index}', (ox * HW + (-oz) * a + ox * 0.03, h, oz * (L / 2) + ox * a + oz * 0.03)))
    for dh in (ht / 2 - b / 2, -(ht / 2 - b / 2)):
        fbox(parts, 'darkwood', face, a, h + dh, 0.006, w, b, 0.012)
    for da in (w / 2 - b / 2, -(w / 2 - b / 2)):
        fbox(parts, 'darkwood', face, a + da, h, 0.006, b, ht, 0.012)
    fbox(parts, 'glass', face, a, h, 0.004, w - 2 * b, ht - 2 * b, 0.004)
    fbox(parts, 'darkwood', face, a, h, 0.008, 0.004, ht - 2 * b, 0.006)
    fbox(parts, 'darkwood', face, a, h, 0.008, w - 2 * b, 0.004, 0.006)
    fbox(parts, 'plaster', face, a, h - ht / 2 - 0.004, 0.012, w + 0.016, 0.008, 0.024)
    if shutters:
        for s in (1, -1):
            fbox(parts, 'shutters', face, a + s * (w / 2 + 0.019), h, 0.005, 0.028, ht, 0.01)


def door(parts, face, a, w=0.085, ht=0.265, step=False):
    y0 = PLINTH_H
    parts.openings.append((face, a, w / 2 + 0.016))
    fbox(parts, 'wood', face, a, y0 + ht / 2, 0.006, w, ht, 0.012)
    for k in range(-2, 3):
        fbox(parts, 'darkwood', face, a + k * w / 5.2, y0 + ht / 2, 0.0135, 0.004, ht - 0.01, 0.004)
    fbox(parts, 'darkwood', face, a, y0 + ht + 0.008, 0.01, w + 0.032, 0.016, 0.02)
    for s in (1, -1):
        fbox(parts, 'darkwood', face, a + s * (w / 2 + 0.008), y0 + ht / 2 + 0.004, 0.01, 0.016, ht + 0.008, 0.02)
    fbox(parts, 'darkwood', face, a + w * 0.34, y0 + ht * 0.48, 0.0165, 0.01, 0.014, 0.006)  # handle
    if step:
        fbox(parts, 'stone', face, a, 0.0075, 0.03, w + 0.04, 0.015, 0.05)


def post(parts, x, z):
    """A carved porch post: stacked blocks and a wide capital, in dark wood."""
    parts.posts.append((x, z))
    parts.box('darkwood', x, 0.03, z, 0.026, 0.02, 0.026)
    parts.box('darkwood', x, 0.125, z, 0.016, 0.17, 0.016)
    parts.box('darkwood', x, 0.085, z, 0.024, 0.014, 0.024)
    parts.box('darkwood', x, 0.16, z, 0.024, 0.014, 0.024)
    parts.box('darkwood', x, 0.222, z, 0.034, 0.024, 0.034)


def check_openings(parts):
    """Fail the build if a porch post stands in front of a door or window."""
    post_half = 0.017
    blocked = []
    for face, a, half in parts.openings:
        ox, oz = FACES[face]
        wall = HW if ox else L / 2  # how far the wall is from the middle of the house
        for x, z in parts.posts:
            along = x * -oz + z * ox  # the same direction as `a` in fbox
            if x * ox + z * oz > wall and abs(along - a) < half + post_half:
                blocked.append((face, a, (x, z)))
    if blocked:
        raise SystemExit(f'porch posts block openings (face, opening, post): {blocked}')


def build_house(parts):
    # Foundation, walls.
    parts.box('plinth', 0, PLINTH_H / 2, 0, 2 * HW + 0.016, PLINTH_H, L + 0.016)
    parts.box('plaster', 0, PLINTH_H + (WALL_H - PLINTH_H) / 2, 0, 2 * HW, WALL_H - PLINTH_H, L, bevel=0.005)

    # Porch: stone floor, posts, beams and joists on the front gable and the right side.
    parts.box('stone', 0.04, 0.01, -(L / 2 + PORCH_D / 2), 2 * HW + PORCH_D + 0.06, 0.02, PORCH_D)
    parts.box('stone', HW + PORCH_D / 2, 0.01, (-(L / 2) + 0.07) / 2, PORCH_D, 0.02, 0.07 + L / 2)
    for x in POST_X:
        post(parts, x, POST_Z[0])
    for z in POST_Z[1:]:
        post(parts, POST_X[-1], z)
    bx0, bx1 = POST_X[0] - 0.03, POST_X[-1] + 0.03
    parts.box('darkwood', (bx0 + bx1) / 2, BEAM_H, POST_Z[0], bx1 - bx0, 0.024, 0.026)
    z_a, z_b = POST_Z[0], POST_Z[-1] + 0.015
    parts.box('darkwood', POST_X[-1], BEAM_H, (z_a + z_b) / 2, 0.026, 0.024, z_b - z_a)
    for x in [POST_X[0] + i * (POST_X[-1] - POST_X[0]) / 6 for i in range(7)]:
        parts.box('darkwood', x, BEAM_H - 0.012, -(L / 2 + PORCH_D / 2), 0.014, 0.02, PORCH_D)
    for z in [POST_Z[0] + i * (POST_Z[-1] - POST_Z[0]) / 6 for i in range(1, 6)]:
        parts.box('darkwood', HW + PORCH_D / 2, BEAM_H - 0.012, z, PORCH_D, 0.02, 0.014)

    # Openings. The porch side has the doors, as in the reference.
    # Under the porch every opening sits midway between two posts, so no post hides one.
    mid = lambda ps, i: (ps[i] + ps[i + 1]) / 2
    for i in (0, 1):
        window(parts, 'front', mid(POST_X, i), 0.2)
    door(parts, 'right', mid(POST_Z, 1), step=True)
    window(parts, 'right', mid(POST_Z, 2), 0.2)
    window(parts, 'right', 0.2, 0.2)
    door(parts, 'right', 0.32)
    for z in (-0.22, 0.0, 0.22):
        window(parts, 'left', z, 0.2)
    window(parts, 'back', 0.0, 0.25, shutters=False)

    check_openings(parts)

    # A wall plate closes the slot between the front wall and the roof, which overhangs a little further there.
    parts.box('darkwood', 0, WALL_H + 0.006, -(L / 2 - 0.01), 2 * HW, 0.016, 0.02)
    # A small pole at each end of the ridge.
    for z in (RIDGE_Z0, RIDGE_Z1):
        parts.box('darkwood', 0, YR + 0.03, z, 0.012, 0.1, 0.012)

    # Chimney through the ridge (the game puts its smoke here).
    parts.box('plaster', 0.0, 0.74, 0.0, 0.058, 0.26, 0.058)
    parts.box('plinth', 0.0, 0.88, 0.0, 0.08, 0.02, 0.08)


MATERIALS = {
    'plaster': ('#ece5d3', 0.95),
    'plinth': ('#463c35', 0.9),
    'thatch': ('#ffffff', 1.0),
    'darkwood': ('#33261c', 0.8),
    'wood': ('#6b4a2f', 0.85),
    'glass': ('#26323f', 0.2),
    'shutters': ('#3b6ea5', 0.8),
    'stone': ('#a89b84', 0.95),
}


# One repeat of the game's texture, (along the wall, up), about what a wall of the plain house spans.
TEXTURE_SIZE = {
    'plaster': (0.6, 0.33),
    'plinth': (0.6, 0.07),
    'stone': (0.6, 0.07),
}


def box_uvs(bm, size):
    """Texture coordinates from where each face lies: projected along the axis it faces most."""
    layer = bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        for lp in f.loops:
            x, y, z = lp.vert.co  # Blender's axes: z is up
            if abs(n.z) >= max(abs(n.x), abs(n.y)):
                u, v = y, x  # a top or bottom face: along the house
            elif abs(n.x) >= abs(n.y):
                u, v = y, z
            else:
                u, v = x, z
            lp[layer].uv = (u / size[0], v / size[1])


def make_material(name):
    colour, rough = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*srgb(colour), 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    if name == 'thatch':
        vc = nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        mat.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def main():
    out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'longhouse.glb'
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = Parts()
    build_roof(parts)
    build_house(parts)
    triangles = 0
    for name, bm in parts.bms.items():
        if name in TEXTURE_SIZE:
            box_uvs(bm, TEXTURE_SIZE[name])
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        triangles += sum(len(p.vertices) - 2 for p in mesh.polygons)
        bm.free()
        mesh.materials.append(make_material(name))
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
    for name, point in [('smoke', (0.0, 0.93, 0.0)), ('wall_top', (0.0, WALL_H, 0.0))] + parts.marks:
        empty = bpy.data.objects.new(name, None)
        empty.location = G(*point)
        bpy.context.scene.collection.objects.link(empty)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_cameras=False, export_lights=False)
    print(f'longhouse: {triangles} triangles, {len(parts.bms)} materials -> {out}')


if __name__ == '__main__':
    main()
