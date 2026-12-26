"""Draws the house surfaces (public/textures/house/): for each a colour, a normal and an "orm" picture.

  orm: R ambient occlusion, G roughness, B how firmly the paint or plaster holds (low flakes first, see src/view/house/surfaces.ts).

Every picture tiles, and is made from a height field, so the normals and the shade in the cracks fit the colour.
Run: pip install numpy scipy pillow && python3 tools/textures/house.py [name ...]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

OUT = Path(__file__).resolve().parents[2] / 'public/textures/house'


def noise(n, cells, seed, octaves=4, stretch=(1, 1)):
    """Tiling value noise, 0 to 1: `cells` lumps across, `stretch` (down, across) times as many each way."""
    rng = np.random.default_rng(seed)
    out, total = np.zeros((n, n)), 0.0
    for o in range(octaves):
        cy, cx = (max(1, int(cells * s * 2 ** o)) for s in stretch)
        grid = rng.random((cy, cx))
        y, x = np.meshgrid(np.arange(n) * cy / n, np.arange(n) * cx / n, indexing='ij')
        out += map_coordinates(grid, [y, x], order=3, mode='grid-wrap', prefilter=False) * 0.5 ** o
        total += 0.5 ** o
    out /= total
    return (out - out.min()) / (out.max() - out.min())


def blur(a, s):
    return gaussian_filter(a, s, mode='wrap')


def ramp(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = t[..., None] if np.ndim(t) == 2 else t
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t


def hexc(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def save(name, colour, height, rough, hold, depth, ao=None, normal_quality=90):
    """`depth`: how steep the relief is, in pixels of height for a height of 1."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * depth / 2
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * depth / 2
    # Down the picture is towards v = 0, so the slope down it is the slope along v.
    n = np.dstack([-dx, dy, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    if ao is None:
        ao = np.clip(1 - (blur(height, height.shape[0] / 60) - height) * 1.6, 0.35, 1)
    orm = np.dstack([ao, np.broadcast_to(rough, height.shape), np.broadcast_to(hold, height.shape)])
    OUT.mkdir(parents=True, exist_ok=True)
    for kind, a, q in (('color', colour, 86), ('normal', n * 0.5 + 0.5, normal_quality), ('orm', orm, 84)):
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / f'{name}-{kind}.webp', quality=q, method=6)


def thatch(n=1024):
    """Dried reed and straw lying up the slope: every stalk a small round rod, some broken, some crossing the rest."""
    rng = np.random.default_rng(3)
    height, tone, hue = np.zeros((n, n)), np.zeros((n, n)), np.zeros((n, n))
    yy = np.arange(n)
    for layer in range(5):
        stalks = 230
        for i in range(stalks):
            x0 = (i + rng.random()) * n / stalks
            width = rng.uniform(3.2, 7.5)
            top, length = rng.integers(n), int(rng.uniform(0.3, 0.95) * n)
            lean = rng.normal(0, 0.018 if layer < 4 else 0.07)
            bend, phase = rng.uniform(0, 5), rng.random() * 6.28
            rows = (top + np.arange(length)) % n
            t = np.arange(length) / length
            centre = x0 + lean * np.arange(length) + bend * np.sin(t * 3 + phase)
            level = layer * 0.13 + rng.random() * 0.22
            shade, warm = rng.random(), rng.random()
            taper = np.clip(np.minimum(t, 1 - t) * 14, 0.25, 1)
            # A joint every so often, as reeds have.
            joint = 1 + 0.35 * np.exp(-(((np.arange(length) % 170) - 60) / 4.0) ** 2)
            for k in range(-4, 5):
                px = np.floor(centre).astype(int) + k
                d = (px + 0.5 - centre) / (width / 2 * taper)
                inside = np.abs(d) < 1
                h = level + 0.16 * np.sqrt(np.clip(1 - d * d, 0, 1)) * joint
                r, c = rows[inside], px[inside] % n
                hh = h[inside]
                up = hh > height[r, c]
                height[r[up], c[up]] = hh[up]
                tone[r[up], c[up]] = shade
                hue[r[up], c[up]] = warm
    del yy
    height = (height - height.min()) / (height.max() - height.min())
    lo, mid, hi = hexc('#7d6236'), hexc('#b8955a'), hexc('#dcc28c')
    colour = np.where((tone < 0.5)[..., None], mix(lo, mid, tone * 2), mix(mid, hi, tone * 2 - 1))
    colour = mix(colour, colour * [0.93, 0.95, 1.06], hue)  # some straw has gone grey
    fibre = noise(n, 6, 5, 4, (1, 42))
    colour = colour * (0.82 + 0.36 * fibre)[..., None]
    shade = np.clip(1 - (blur(height, 7) - height) * 2.6, 0.22, 1.08)
    colour = colour * (0.35 + 0.65 * ramp(height, 0.12, 0.7))[..., None] * (0.55 + 0.45 * shade)[..., None]
    save('thatch', colour, blur(height, 0.6), 0.86 + 0.12 * fibre, noise(n, 5, 9), 13, np.clip(shade, 0, 1))


def wood(n=1024):
    """Old sawn timber, grain up the picture: silvered ridges, dark checks and a few knots."""
    y, x = np.meshgrid(np.arange(n) / n, np.arange(n) / n, indexing='ij')
    warp = (noise(n, 3, 21, 3, (1, 2)) - 0.5) * 0.09
    knots = np.zeros((n, n))
    pull = np.zeros((n, n))
    rng = np.random.default_rng(8)
    for _ in range(7):
        ky, kx, r = rng.random(), rng.random(), rng.uniform(0.012, 0.024)
        dy, dx = (y - ky + 0.5) % 1 - 0.5, (x - kx + 0.5) % 1 - 0.5
        d = np.hypot(dy / 1.9, dx) / r
        knots = np.maximum(knots, np.exp(-d ** 2))
        pull += np.sign(dx) * 0.022 * np.exp(-(d / 2.6) ** 2) * np.exp(-np.abs(dx) * 14)
    u = x + warp - pull
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (u * 26 + noise(n, 2, 31, 2) * 2))
    fine = map_coordinates(np.random.default_rng(4).random((8, 512)), [y * 8, (u % 1) * 512], order=3, mode='grid-wrap', prefilter=False)
    fine = (fine - fine.min()) / (fine.max() - fine.min())
    checks = ramp(noise(n, 5, 17, 3, (1, 26)), 0.70, 0.80)
    height = np.clip(0.55 + 0.22 * rings ** 1.6 + 0.2 * (fine - 0.5) - 0.65 * checks + 0.12 * knots, 0, 1)
    colour = mix(hexc('#8a6a48'), hexc('#b89a72'), np.clip(rings * 0.55 + fine * 0.45, 0, 1))
    colour = mix(colour, hexc('#a49b8c'), ramp(noise(n, 3, 40, 4, (1, 5)), 0.4, 0.9) * 0.6)
    colour = mix(colour, hexc('#4a331f'), np.clip(knots * 0.85, 0, 1))
    colour = mix(colour, hexc('#2f2216'), checks * 0.85)
    # Paint lets go along the grain, first over the checks and the raised rings.
    hold = np.clip(noise(n, 5, 55, 5, (1, 7)) * 0.72 + noise(n, 9, 56, 3) * 0.33 - 0.35 * checks, 0, 1)
    save('wood', colour, blur(height, 0.7), 0.78 + 0.16 * fine, hold, 9)


def plaster(n=1024):
    """Lime wash laid on by hand over daub: trowel strokes, grit, hairline cracks."""
    lumps, strokes = noise(n, 5, 61, 5), noise(n, 7, 62, 4, (2.6, 1))
    grit = noise(n, 150, 63, 2)
    a, b = noise(n, 5, 64, 5), noise(n, 4, 65, 5)
    cracks = np.exp(-(np.abs(a - 0.5) / 0.006) ** 2) * ramp(b, 0.52, 0.72)
    hold = np.clip(noise(n, 4, 66, 6) - 0.12 * cracks, 0, 1)
    height = np.clip(0.4 * lumps + 0.35 * strokes + 0.13 * grit + 0.12 - 0.5 * cracks, 0, 1)
    v = 0.87 + 0.09 * (strokes - 0.5) + 0.07 * (lumps - 0.5) + 0.07 * (grit - 0.5)
    colour = mix(np.dstack([v, v * 0.988, v * 0.965]), hexc('#c9bda4'), ramp(noise(n, 3, 67, 5), 0.55, 0.95) * 0.35)
    colour = colour * (1 - 0.42 * cracks)[..., None]
    save('plaster', colour, height, 0.9 + 0.08 * grit, hold, 16)


def masonry(n, rows, cols, joint, seed, wobble, lengths=0.0, bond=0.5):
    """Which block each pixel is in, and how far (in pixels) it is from the block's edge."""
    rng = np.random.default_rng(seed)
    y, x = np.meshgrid(np.arange(n, dtype=float), np.arange(n, dtype=float), indexing='ij')
    y = y + (noise(n, 9, seed + 1, 3) - 0.5) * wobble
    x = x + (noise(n, 9, seed + 2, 3) - 0.5) * wobble
    rh, cw = n / rows, n / cols
    row = np.floor(y / rh).astype(int)
    block, edge = np.zeros((n, n), int), np.zeros((n, n))
    for r in range(-1, rows + 1):
        cuts = (np.arange(cols) + (r % rows % 2) * bond + np.random.default_rng(seed + 50 + r % rows).uniform(-lengths, lengths, cols)) * cw
        cuts = np.sort(cuts % n)
        here = row == r
        px = x[here] % n
        i = np.searchsorted(cuts, px) % cols
        left, right = cuts[i - 1], cuts[i]
        dl, dr = (px - left) % n, (right - px) % n
        fy = y[here] - r * rh
        edge[here] = np.minimum(np.minimum(dl, dr), np.minimum(fy, rh - fy)) - joint / 2
        block[here] = (r % rows) * cols + i
    return block, edge, rng.random((rows * cols, 4))


def brick(n=1024):
    """Hand-made bricks in lime mortar, no two fired alike."""
    block, edge, dice = masonry(n, 20, 7, 9, 71, 7)
    k = dice[block]
    face = ramp(edge, -1, 6)
    pits = noise(n, 60, 72, 3)
    height = face * (0.62 + 0.2 * k[..., 0] + 0.18 * pits) + (1 - face) * (0.24 + 0.1 * noise(n, 90, 73, 2))
    colour = mix(hexc('#8f4630'), hexc('#bd7050'), k[..., 1])
    colour = mix(colour, hexc('#5d3329'), (k[..., 2] > 0.88) * 0.65)
    colour = mix(colour, hexc('#c99a76'), (k[..., 2] < 0.1) * 0.5)
    colour = colour * (0.8 + 0.35 * noise(n, 24, 74, 4))[..., None]
    mortar = mix(hexc('#a89a84'), hexc('#cabfa9'), noise(n, 40, 75, 3))
    colour = mix(mortar, colour, ramp(edge, -2, 3))
    colour = mix(colour, hexc('#d9d0c2'), ramp(noise(n, 5, 76, 5), 0.62, 0.95) * 0.35)  # lime bloom
    save('brick', colour, blur(height, 0.8), 0.88 + 0.08 * pits, noise(n, 4, 77, 5), 14)


def stone(n=1024):
    """Field stones laid in courses with wide mortar."""
    block, edge, dice = masonry(n, 9, 6, 13, 81, 46, 0.24)
    k = dice[block]
    dome = np.clip(edge / 34, 0, 1) ** 0.55
    grain = noise(n, 34, 82, 5)
    height = np.where(edge > 0, 0.3 + dome * (0.4 + 0.2 * k[..., 0]) + 0.16 * (grain - 0.5), 0.2 + 0.08 * grain)
    colour = mix(hexc('#77706a'), hexc('#a89d8c'), k[..., 1])
    colour = mix(colour, hexc('#8f7a5e'), (k[..., 2] > 0.65) * 0.55)
    colour = colour * (0.72 + 0.5 * grain)[..., None]
    colour = mix(mix(hexc('#8d8270'), hexc('#b0a48e'), grain), colour, ramp(edge, -3, 4))
    colour = mix(colour, hexc('#6f7548'), ramp(noise(n, 6, 83, 5), 0.66, 0.92) * 0.55)  # moss
    save('stone', colour, blur(np.clip(height, 0, 1), 1.2), 0.86 + 0.1 * grain, noise(n, 4, 84, 5), 22)


def clay(n=512):
    """The face of a fired roof tile: finger marks, soot and lichen. The tiles themselves are shapes."""
    drag, pits = noise(n, 5, 91, 4, (1, 8)), noise(n, 60, 92, 3)
    height = np.clip(0.55 * drag + 0.3 * pits + 0.1, 0, 1)
    v = 0.74 + 0.22 * drag + 0.14 * (pits - 0.5)
    colour = np.dstack([v, v * 0.97, v * 0.94])
    colour = mix(colour, hexc('#5a5148'), ramp(noise(n, 4, 93, 5), 0.6, 0.95) * 0.55)
    lichen = ramp(noise(n, 16, 94, 4), 0.72, 0.8)
    colour = mix(colour, hexc('#c9c39a'), lichen * 0.6)
    save('clay', colour, height, 0.84 + 0.12 * pits, noise(n, 4, 95, 4), 7)


SURFACES = dict(thatch=thatch, wood=wood, plaster=plaster, brick=brick, stone=stone, clay=clay)

if __name__ == '__main__':
    for name in sys.argv[1:] or SURFACES:
        SURFACES[name]()
        print('wrote', name)
