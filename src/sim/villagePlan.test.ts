import { freeSpots } from './building';
import { NEIGHBOURS, tileAt } from './map';
import { createFullVillage, createInitialState, layOutPlannedVillage, type GameState } from './state';
import { inClearing, vertexHeight } from './terrain';
import { planVillage } from './villagePlan';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const villages = SEEDS.map((seed) => createInitialState(seed));

const streetTiles = (s: GameState) =>
  s.map.tiles.flatMap((t, i) => (t.street ? [[i % s.map.width, Math.floor(i / s.map.width)] as [number, number]] : []));
const home = (s: GameState) => s.buildings.find((b) => b.kind === 'house')!;

/** Direction of each street step: 'h' or 'v'. */
function axes(s: GameState): Set<string> {
  const out = new Set<string>();
  for (const [x, y] of streetTiles(s)) {
    if (tileAt(s.map, x + 1, y)?.street) out.add('h');
    if (tileAt(s.map, x, y + 1)?.street) out.add('v');
  }
  return out;
}

describe('the starting village layout', () => {
  it('is the same for the same seed', () => {
    expect(planVillage(5, 36, 26)).toEqual(planVillage(5, 36, 26));
    expect(createInitialState(5).plots).toEqual(createInitialState(5).plots);
  });

  it('lies in different places on different maps', () => {
    const spots = new Set(villages.map((s) => `${Math.round(home(s).x / 4)},${Math.round(home(s).y / 4)}`));
    expect(spots.size).toBeGreaterThan(8);
  });

  it('runs its street either way, sometimes with a bend', () => {
    const kinds = villages.map((s) => [...axes(s)].sort().join(''));
    expect(kinds).toContain('h');
    expect(kinds).toContain('v');
    expect(kinds).toContain('hv'); // a bend
  });

  it('turns its plots and house to face the street from either side', () => {
    const dirs = new Set<string>();
    for (const s of villages) for (const p of s.plots) dirs.add(`${p.tiles[1][0] - p.tiles[0][0]},${p.tiles[1][1] - p.tiles[0][1]}`);
    expect(dirs).toEqual(new Set(['1,0', '-1,0', '0,1', '0,-1']));
  });

  it('has a varying number of empty plots, never fewer than two', () => {
    const empties = villages.map((s) => s.plots.length - 1);
    expect(Math.min(...empties)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...empties)).toBeGreaterThan(Math.min(...empties));
  });

  it('keeps one connected street, its plots beside it and apart, and the house on the first plot', () => {
    for (const s of villages) {
      const tiles = streetTiles(s);
      expect(tiles.length).toBeGreaterThanOrEqual(6);
      expect(tiles.length).toBeLessThanOrEqual(12);
      const seen = new Set([tiles[0].join()]);
      const todo = [tiles[0]];
      while (todo.length) {
        const [x, y] = todo.pop()!;
        for (const [dx, dy] of NEIGHBOURS)
          if (tileAt(s.map, x + dx, y + dy)?.street && !seen.has(`${x + dx},${y + dy}`)) {
            seen.add(`${x + dx},${y + dy}`);
            todo.push([x + dx, y + dy]);
          }
      }
      expect(seen.size).toBe(tiles.length);
      expect(s.plots.flatMap((p) => p.tiles).length).toBe(new Set(s.plots.flatMap((p) => p.tiles.map((t) => t.join()))).size);
      for (const p of s.plots) {
        expect(p.tiles).toHaveLength(3);
        const [fx, fy] = p.front;
        const [dx, dy] = [p.tiles[1][0] - fx, p.tiles[1][1] - fy];
        expect(tileAt(s.map, fx - dx, fy - dy)?.street).toBe(true);
      }
      const h = home(s);
      expect(s.plots.some((p) => p.front[0] === h.x && p.front[1] === h.y)).toBe(true);
    }
  });

  it('sits in a level, open clearing that moves with it', () => {
    for (const s of villages) {
      const cells = [...streetTiles(s), ...s.plots.flatMap((p) => p.tiles)];
      for (const [x, y] of cells) {
        expect(inClearing(s.map, x, y)).toBe(true);
        const corners = [vertexHeight(s.map, x, y), vertexHeight(s.map, x + 1, y), vertexHeight(s.map, x, y + 1), vertexHeight(s.map, x + 1, y + 1)];
        expect(Math.max(...corners) - Math.min(...corners)).toBeLessThan(0.01);
      }
    }
  });

  it('still leaves room on every map for a reed bed, clay pit and woodcutter, and a thicket near home', () => {
    for (const s of villages) {
      for (const kind of ['reedBed', 'clayPit', 'woodcutterHut'] as const) expect(freeSpots(s, kind).length).toBeGreaterThan(0);
      const h = home(s);
      expect(s.nodes.filter((n) => n.kind === 'bush' && Math.hypot(n.x - h.x, n.y - h.y) <= 6).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives the first house its own roof, porch and shutters on different maps', () => {
    const looks = new Set(villages.map((s) => JSON.stringify(home(s).house)));
    expect(looks.size).toBeGreaterThan(3);
  });

  it('leaves the test village of four families where it always was', () => {
    const s = createFullVillage(3);
    expect(tileAt(s.map, 9, 13)?.street).toBe(true);
    expect(tileAt(s.map, 26, 13)?.street).toBe(true);
  });
});

describe('laying out a plan', () => {
  it('fails loudly instead of quietly leaving out a plot the plan got wrong', () => {
    const s = createInitialState(1);
    const plan = planVillage(1, s.map.width, s.map.height);
    // An empty plot nowhere near the street.
    const bad = { ...plan, emptyPlots: [[plan.street[0][0] + 20, plan.street[0][1] + 20] as [number, number]] };
    s.map.tiles.forEach((t) => {
      delete t.street;
      delete t.plotId;
      delete t.buildingId;
    });
    s.plots = [];
    s.buildings = [];
    expect(() => layOutPlannedVillage(s, bad)).toThrow(/plot/i);
  });
});
