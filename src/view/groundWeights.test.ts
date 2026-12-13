import balance from '../sim/balance.json';
import { pathSamples } from '../sim/paths';
import { createFullVillage, createInitialState } from '../sim/state';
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

describe('groundWeights', () => {
  it('is a low-resolution map of eight texels per world unit', () => {
    const s = createInitialState(2);
    const w = createGroundWeights(s.map);
    expect(WEIGHT_PX).toBe(8);
    expect(w.width).toBe(s.map.width * WEIGHT_PX);
    expect(w.height).toBe(s.map.height * WEIGHT_PX);
    expect(w.w1.length).toBe(w.width * w.height * 4);
    expect(w.w2.length).toBe(w.width * w.height * 4);
  });

  it('is dirt on the centre line of a path and open grass a path-width away', () => {
    const s = createFullVillage(3);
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
    const s = createFullVillage(3);
    const w = full(s);
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    // The tree with the most neighbours within two units stands deepest in a wood.
    const deepest = trees.reduce((best, t) => {
      const n = trees.filter((u) => Math.hypot(u.x - t.x, u.y - t.y) < 2).length;
      return n > best.n ? { t, n } : best;
    }, { t: trees[0], n: -1 }).t;
    expect(weightsAt(w, deepest.x, deepest.y).forest).toBeGreaterThan(0.9);
    // The village clearing has no trees: its middle is meadow.
    const c = s.map.clearing;
    const m = weightsAt(w, c.x + c.w / 2, c.y + c.h / 2);
    expect(m.forest).toBeLessThan(0.05);
  });

  it('gives the lake shore and the clay pit their material and tint', () => {
    const s = createFullVillage(3);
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
    const s = createFullVillage(3);
    const w = full(s);
    const plot = s.plots[0];
    const g = weightsAt(w, plot.x, plot.y);
    expect(g.dirt).toBeGreaterThan(0.95);
    expect(g.garden).toBeGreaterThan(0.95);
  });

  it('keeps a path over a garden dirt without the garden tint', () => {
    const s = createFullVillage(3);
    const w = full(s);
    const line = pathSamples(s.map.paths[0]);
    const [x, y] = line[0];
    const g = weightsAt(w, x, y);
    expect(g.garden * g.dirt).toBeLessThan(0.1);
  });

  it('stores the season meadow colour, which changes with the season', () => {
    const s = createFullVillage(3);
    const spring = full(s, 'spring');
    const winter = full(s, 'winter');
    const a = weightsAt(spring, 5, 5).meadow;
    const b = weightsAt(winter, 5, 5).meadow;
    expect(b[0] + b[1] + b[2]).toBeGreaterThan(a[0] + a[1] + a[2]);
  });

  it('a partial update over a changed rectangle matches a full rebuild', () => {
    const s = createFullVillage(3);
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
    expect(Buffer.from(inc.w1).equals(Buffer.from(fresh.w1))).toBe(true);
    expect(Buffer.from(inc.w2).equals(Buffer.from(fresh.w2))).toBe(true);
    // Nothing changed since: nothing to upload.
    expect(syncGroundWeights(inc, s, 'spring')).toBe(false);
  });

  it('repaints only the changed area on a partial update', () => {
    const s = createFullVillage(3);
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

  it('repaints everything when the season changes', () => {
    const s = createFullVillage(3);
    const w = createGroundWeights(s.map);
    syncGroundWeights(w, s, 'spring');
    expect(syncGroundWeights(w, s, 'summer')).toBe(true);
    expect(syncGroundWeights(w, s, 'summer')).toBe(false);
  });
});
