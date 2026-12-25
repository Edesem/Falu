import { addBuilding } from '../sim/building';
import { GREEN, onGreen } from '../sim/greenLayout';
import { WITH_LAKE } from '../sim/testing/lakeGame';
import balance from '../sim/balance.json';
import { pathSamples } from '../sim/paths';
import { createFullVillage, createInitialState } from '../sim/state';
import { wearGrid } from '../sim/wear';
import { weightAtDistance } from './groundColor';
import { createGroundWeights, syncGroundWeights, updateGroundWeights, weightsAt, WEIGHT_PX } from './groundWeights';

const centroidOf = (pts: readonly [number, number][]): [number, number] => [
  pts.reduce((a, p) => a + p[0], 0) / pts.length,
  pts.reduce((a, p) => a + p[1], 0) / pts.length,
];

const full = (s: ReturnType<typeof createFullVillage>, season: 'spring' | 'winter' = 'spring') => {
  const w = createGroundWeights(s.map);
  updateGroundWeights(w, s, season);
  return w;
};

describe('the village green underfoot', () => {
  it('is worn to earth where they dance, and grass in its corners, once it is laid out', () => {
    for (const w of [2, 3]) {
      const s = createInitialState(1, 'T');
      const weights = createGroundWeights(s.map);
      const b = addBuilding(s, 'green', { x: 30, y: 30, rot: 0.6 }, {});
      Object.assign(b, { w, h: w });
      const [ring, corner] = [onGreen(b, GREEN.ring.x + 0.3, GREEN.ring.z), onGreen(b, -1.4, 1.4)];
      const dirt = ([x, y]: [number, number]) => weightsAt(weights, x, y).dirt;
      syncGroundWeights(weights, s, 'summer');
      const before = dirt(ring);
      b.done = true;
      expect(syncGroundWeights(weights, s, 'summer')).toBe(true);
      expect(dirt(ring) - before).toBeGreaterThan(0.4);
      expect(dirt(corner)).toBeLessThan(0.1);
    }
  });
});

describe('groundWeights', () => {
  it('is a low-resolution map of eight texels per world unit', () => {
    const s = createInitialState(2, 'T', 'bare', WITH_LAKE);
    const w = createGroundWeights(s.map);
    expect(WEIGHT_PX).toBe(8);
    expect(w.width).toBe(s.map.width * WEIGHT_PX);
    expect(w.height).toBe(s.map.height * WEIGHT_PX);
    expect(w.w1.length).toBe(w.width * w.height * 4);
    expect(w.w2.length).toBe(w.width * w.height * 4);
  });

  it('is dirt on the centre line of a path and open grass a path-width away', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = full(s);
    const line = pathSamples(s.map.paths[0]);
    const [x, y] = line[Math.floor(line.length / 2)];
    expect(weightsAt(w, x, y).dirt).toBeGreaterThan(0.95);
    // Far from every path the dirt weight is nothing.
    let far = 0;
    for (let i = 0; i < 400; i++) {
      const px = 1 + ((i * 37) % (s.map.width - 2));
      const py = 1 + ((i * 53) % (s.map.height - 2));
      if (s.map.paths.every((p) => pathSamples(p).every((q) => Math.hypot(q[0] - px, q[1] - py) > balance.paths.width + 1))) {
        const at = weightsAt(w, px, py);
        // Gardens, the shore and the clay pit are packed earth too: only plain meadow and wood is bare of dirt.
        if (at.garden + at.shore + at.clay > 0) continue;
        expect(at.dirt).toBeLessThan(0.05);
        far++;
      }
    }
    expect(far).toBeGreaterThan(0);
  });

  it('is forest floor deep in a wood and grass in the open', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = full(s);
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    // The tree with the most neighbours within two units stands deepest in a wood.
    const deepest = trees.reduce((best, t) => {
      const n = trees.filter((u) => Math.hypot(u.x - t.x, u.y - t.y) < 2).length;
      return n > best.n ? { t, n } : best;
    }, { t: trees[0], n: -1 }).t;
    expect(weightsAt(w, deepest.x, deepest.y).forest).toBeGreaterThan(0.9);
    // The village clearing has no trees: its middle is meadow.
    const c = s.map.clearing!;
    const m = weightsAt(w, c.x + c.w / 2, c.y + c.h / 2);
    expect(m.forest).toBeLessThan(0.05);
  });

  it('gives the lake shore and the clay pit their material and tint', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = full(s);
    const lake = s.map.regions.find((r) => r.kind === 'pond')!;
    const pit = s.map.regions.find((r) => r.kind === 'clay')!;
    const [lx, ly] = centroidOf(lake.points);
    const [cx, cy] = centroidOf(pit.points);
    const shore = weightsAt(w, lx, ly);
    expect(shore.dirt).toBeGreaterThan(0.95);
    expect(shore.shore).toBeGreaterThan(0.95);
    expect(shore.clay).toBeLessThan(0.05);
    const clay = weightsAt(w, cx, cy);
    expect(clay.dirt).toBeGreaterThan(0.95);
    expect(clay.clay).toBeGreaterThan(0.95);
    expect(clay.shore).toBeLessThan(0.05);
  });

  it('makes a house plot garden soil: dirt tinted as garden', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = full(s);
    const plot = s.plots[0];
    const g = weightsAt(w, plot.x, plot.y);
    expect(g.dirt).toBeGreaterThan(0.95);
    expect(g.garden).toBeGreaterThan(0.95);
  });

  it('keeps a path over a garden dirt without the garden tint', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = full(s);
    const line = pathSamples(s.map.paths[0]);
    const [x, y] = line[0];
    const g = weightsAt(w, x, y);
    expect(g.garden * g.dirt).toBeLessThan(0.1);
  });

  it('stores the season meadow colour, which changes with the season', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const spring = full(s, 'spring');
    const winter = full(s, 'winter');
    const a = weightsAt(spring, 5, 5).meadow;
    const b = weightsAt(winter, 5, 5).meadow;
    expect(b[0] + b[1] + b[2]).toBeGreaterThan(a[0] + a[1] + a[2]);
  });

  it('a partial update over a changed rectangle matches a full rebuild', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const inc = createGroundWeights(s.map);
    syncGroundWeights(inc, s, 'spring');
    // Change the world: a new path, a tree removed.
    const a = s.map.paths[0].points[0];
    s.map.paths.push({ id: 999, points: [[a[0] + 2, a[1] + 2], [a[0] + 9, a[1] + 4]], width: balance.paths.width });
    const gone = s.nodes.findIndex((n) => n.kind === 'tree');
    s.nodes.splice(gone, 1);
    const dirty = syncGroundWeights(inc, s, 'spring');
    expect(dirty).toBe(true);
    const fresh = full(s);
    expect(inc.w1).toEqual(fresh.w1);
    expect(inc.w2).toEqual(fresh.w2);
    // Nothing changed since: nothing to upload.
    expect(syncGroundWeights(inc, s, 'spring')).toBe(false);
  });

  it('repaints only the changed area on a partial update', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const inc = createGroundWeights(s.map);
    syncGroundWeights(inc, s, 'spring');
    const before = inc.w1.slice();
    s.map.paths.push({ id: 998, points: [[2, 2], [6, 3]], width: balance.paths.width });
    syncGroundWeights(inc, s, 'spring');
    let changedFar = 0;
    for (let i = 0; i < before.length; i += 4) {
      const t = i / 4;
      const x = (t % inc.width) / WEIGHT_PX;
      const y = Math.floor(t / inc.width) / WEIGHT_PX;
      if ((x > 12 || y > 8) && before[i] !== inc.w1[i]) changedFar++;
    }
    expect(changedFar).toBe(0);
  });

  it('reports the box it repainted, so what stands on the ground can follow', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = createGroundWeights(s.map);
    syncGroundWeights(w, s, 'spring');
    expect(w.changed).toEqual({ minX: 0, minY: 0, maxX: s.map.width, maxY: s.map.height });
    s.map.paths.push({ id: 997, points: [[2, 2], [6, 3]], width: balance.paths.width });
    syncGroundWeights(w, s, 'spring');
    expect(w.changed!.minX).toBeLessThan(2);
    expect(w.changed!.maxX).toBeGreaterThan(6);
    expect(w.changed!.maxX).toBeLessThan(s.map.width / 2);
    expect(syncGroundWeights(w, s, 'spring')).toBe(false);
    expect(w.changed).toBeNull();
  });

  it('repaints everything when the season changes', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = createGroundWeights(s.map);
    syncGroundWeights(w, s, 'spring');
    expect(syncGroundWeights(w, s, 'summer')).toBe(true);
    expect(syncGroundWeights(w, s, 'summer')).toBe(false);
  });

  it('a new season repaints only the meadow colour: no land has moved, so nothing has to follow', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = createGroundWeights(s.map);
    syncGroundWeights(w, s, 'spring');
    // A mark in a map the season has no say in shows whether it was computed again.
    w.w1[0] = 77;
    expect(syncGroundWeights(w, s, 'winter')).toBe(true);
    expect(w.changed).toBeNull();
    expect(w.w1[0]).toBe(77);
    const fresh = full(s, 'winter');
    expect(w.w2).toEqual(fresh.w2);
  });

  it('a new season that also changed the land repaints both and reports the land alone', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = createGroundWeights(s.map);
    syncGroundWeights(w, s, 'spring');
    s.map.paths.push({ id: 996, points: [[2, 2], [6, 3]], width: balance.paths.width });
    syncGroundWeights(w, s, 'winter');
    expect(w.changed!.maxX).toBeLessThan(s.map.width / 2);
    const fresh = full(s, 'winter');
    expect(w.w1).toEqual(fresh.w1);
    expect(w.w2).toEqual(fresh.w2);
    expect(w.w3).toEqual(fresh.w3);
  });

  it('paints no forest floor under a planted grove (#113)', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const c = s.map.clearing!;
    const [cx, cy] = [c.x + c.w / 2, c.y + c.h / 2];
    let id = 50000;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        s.nodes.push({ id: id++, kind: 'tree', x: cx + i * 0.6, y: cy + j * 0.6, amount: 5, plantedOn: s.day });
    expect(weightsAt(full(s), cx, cy).forest).toBeLessThan(0.05);
  });

  it('weights gardens exactly as the distance to the nearest plot, for rotated and overlapping plots (#284)', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    s.plots = [
      { id: 1, x: 20, y: 20, rot: 0.4, w: 3, h: 2, pathId: 0 },
      { id: 2, x: 21.5, y: 21, rot: -0.9, w: 2.5, h: 4, pathId: 0 },
      { id: 3, x: 30.2, y: 12.7, rot: 2, w: 1.3, h: 1.1, pathId: 0 },
    ];
    s.map.paths = [];
    const w = full(s);
    const obbDist = (o: (typeof s.plots)[number], x: number, y: number) => {
      const c = Math.cos(o.rot);
      const sn = Math.sin(o.rot);
      const lx = Math.abs((x - o.x) * c + (y - o.y) * sn) - o.w / 2;
      const ly = Math.abs(-(x - o.x) * sn + (y - o.y) * c) - o.h / 2;
      return Math.hypot(Math.max(lx, 0), Math.max(ly, 0)) + Math.min(Math.max(lx, ly), 0);
    };
    let inside = 0;
    for (let ty = 8 * WEIGHT_PX; ty < 26 * WEIGHT_PX; ty++)
      for (let tx = 15 * WEIGHT_PX; tx < 34 * WEIGHT_PX; tx++) {
        const x = (tx + 0.5) / WEIGHT_PX;
        const y = (ty + 0.5) / WEIGHT_PX;
        const d = Math.min(...s.plots.map((p) => obbDist(p, x, y)));
        const expected = d >= 0.3 ? 0 : weightAtDistance(d, 0.3);
        if (expected > 0.99) inside++;
        const lake = weightsAt(w, x, y).shore + weightsAt(w, x, y).clay;
        if (lake > 0) continue;
        expect(Math.abs(w.w1[(ty * w.width + tx) * 4 + 2] / 255 - expected)).toBeLessThan(1 / 255 + 1e-9);
      }
    expect(inside).toBeGreaterThan(100);
  });

  it('refuses to sync onto a map of another size instead of mis-indexing it (#283)', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = createGroundWeights({ width: s.map.width + 4, height: s.map.height });
    expect(() => syncGroundWeights(w, s, 'spring')).toThrow(/size/);
  });

  it('records the row direction of the plot under each garden texel, for the furrows (#286)', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const w = full(s);
    expect(w.w3.length).toBe(w.width * w.height * 4);
    const plot = s.plots[0];
    const at = weightsAt(w, plot.x, plot.y);
    expect(at.furrow).toBeGreaterThan(0.95);
    // Rows run along the plot's own axis, stored modulo a half turn.
    const half = ((plot.rot % Math.PI) + Math.PI) % Math.PI;
    expect(at.rowAngle).toBeCloseTo(half, 1);
    // Open meadow far from any plot has no furrows.
    expect(weightsAt(w, 0.5, 0.5).furrow).toBe(0);
  });

  it('writes the same furrow weights in a partial update as in a full one (#286)', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const a = full(s);
    const b = createGroundWeights(s.map);
    updateGroundWeights(b, s, 'spring');
    const p = s.plots[0];
    b.w3.fill(0);
    updateGroundWeights(b, s, 'spring', { minX: p.x - 4, minY: p.y - 4, maxX: p.x + 4, maxY: p.y + 4 });
    expect(weightsAt(b, p.x, p.y).furrow).toBe(weightsAt(a, p.x, p.y).furrow);
    expect(weightsAt(b, p.x, p.y).rowAngle).toBe(weightsAt(a, p.x, p.y).rowAngle);
  });
});

describe('groundWeights along rivers and creeks', () => {
  it('lays the shore texture in a stream and on its banks, and leaves open meadow beyond them', () => {
    const s = createInitialState(2, 'T', 'bare', WITH_LAKE);
    s.map.streams = [
      { kind: 'river', points: [[60, 40], [60, 50], [60, 60]], widths: [2, 2, 2], levels: [0, 0, 0] },
      { kind: 'creek', points: [[80, 40], [80, 50], [80, 60]], widths: [0.5, 0.5, 0.5], levels: [0, 0, 0] },
    ];
    s.nodes = [];
    s.map.paths = [];
    const w = full(s);
    expect(weightsAt(w, 60, 50).shore).toBeGreaterThan(0.95);
    expect(weightsAt(w, 61.1, 50).shore).toBeGreaterThan(0.2);
    expect(weightsAt(w, 63, 50).shore).toBe(0);
    expect(weightsAt(w, 80, 50).shore).toBeGreaterThan(0.9);
    expect(weightsAt(w, 83, 50).shore).toBe(0);
  });
});

describe('groundWeights: foot-path wear', () => {
  // A spot on open ground, away from paths, plots, water and trees.
  const openSpot = (s: ReturnType<typeof createFullVillage>) => {
    const w = full(s);
    for (let i = 0; i < 2000; i++) {
      const x = 4 + ((i * 37) % (s.map.width - 8));
      const y = 4 + ((i * 53) % (s.map.height - 8));
      const at = weightsAt(w, x, y);
      if (at.dirt + at.forest + at.garden + at.shore + at.clay === 0) return [x, y] as const;
    }
    throw new Error('no open ground');
  };

  it('worn ground shows as dirt, less than a made path, and fades with the wear', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const [x, y] = openSpot(s);
    const { cell } = wearGrid(s.map);
    const k = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    s.wear[k] = 1;
    const w = full(s);
    const heavy = weightsAt(w, (Math.floor(x / cell) + 0.5) * cell, (Math.floor(y / cell) + 0.5) * cell).dirt;
    expect(heavy).toBeGreaterThan(0.1);
    expect(heavy).toBeLessThanOrEqual(balance.wear.dirtMax + 0.01);
    s.wear[k] = 0.3;
    const lighter = weightsAt(full(s), (Math.floor(x / cell) + 0.5) * cell, (Math.floor(y / cell) + 0.5) * cell).dirt;
    expect(lighter).toBeLessThan(heavy);
  });

  it('light wear is not yet visible', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const [x, y] = openSpot(s);
    const { cell } = wearGrid(s.map);
    s.wear[`${Math.floor(x / cell)},${Math.floor(y / cell)}`] = balance.wear.visibleFrom / 2;
    expect(weightsAt(full(s), x, y).dirt).toBe(0);
  });

  it('a sync repaints only the area around a change in wear', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const [x, y] = openSpot(s);
    const w = createGroundWeights(s.map);
    syncGroundWeights(w, s, 'spring');
    expect(syncGroundWeights(w, s, 'spring')).toBe(false);
    const { cell } = wearGrid(s.map);
    s.wear[`${Math.floor(x / cell)},${Math.floor(y / cell)}`] = 1;
    expect(syncGroundWeights(w, s, 'spring')).toBe(true);
    const r = w.changed!;
    expect(r.maxX - r.minX).toBeLessThan(15);
    expect(r.maxY - r.minY).toBeLessThan(15);
    expect(weightsAt(w, x, y).dirt).toBeGreaterThan(0);
  });

  it('a small drift in wear does not dirty the ground', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const [x, y] = openSpot(s);
    const { cell } = wearGrid(s.map);
    const k = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    s.wear[k] = 0.5;
    const w = createGroundWeights(s.map);
    syncGroundWeights(w, s, 'spring');
    s.wear[k] = 0.505;
    expect(syncGroundWeights(w, s, 'spring')).toBe(false);
  });
});
