import { WITH_LAKE } from '../sim/testing/lakeGame';
import balance from '../sim/balance.json';
import { GREEN, onGreen } from '../sim/greenLayout';
import { createInitialState } from '../sim/state';
import { watersNear } from '../sim/channel';
import { terrainHeight } from '../sim/terrain';
import { grassDirtyBoxes, grassFeatures } from './grass';
import { CLEAR_PER_UNIT, GrassLand, LAND_PER_UNIT } from './grassLand';

const M = balance.grass.margin;
const s = createInitialState(1, 'x', 'bare', WITH_LAKE);
const land = new GrassLand(s);

function clearAt(l: GrassLand, x: number, z: number) {
  const { data, width } = l.clear.image as { data: Uint8Array; width: number };
  return data[Math.floor((z + M) * CLEAR_PER_UNIT) * width + Math.floor((x + M) * CLEAR_PER_UNIT)] / 255;
}
function landAt(l: GrassLand, x: number, z: number) {
  const { data, width } = l.land.image as { data: Float32Array; width: number };
  const o = (Math.round((z + M) * LAND_PER_UNIT) * width + Math.round((x + M) * LAND_PER_UNIT)) * 4;
  return { height: data[o], tall: data[o + 1], bloom: data[o + 2] };
}

describe('the land the grass grows on', () => {
  it('knows the height of the ground, on the map and past its edge', () => {
    for (const [x, z] of [[10, 10], [40.5, 30], [-5, 20], [s.map.width + 4, 7.5]]) expect(landAt(land, x, z).height).toBeCloseTo(terrainHeight(s.map, x, z), 4);
  });

  it('fits very hilly land as closely as the ground that is drawn', () => {
    const hilly = createInitialState(1, 'x', 'bare', { terrain: 'hilly' });
    const l = new GrassLand(hilly);
    let worst = 0;
    let bank = 0;
    // Halfway between texels, where blending the four round it is farthest off.
    for (let z = 0.25; z < hilly.map.height; z += 1.5)
      for (let x = 0.25; x < hilly.map.width; x += 1.5) {
        let y = 0;
        for (const dx of [-0.25, 0.25]) for (const dz of [-0.25, 0.25]) y += landAt(l, x + dx, z + dz).height / 4;
        const off = Math.abs(y - terrainHeight(hilly.map, x, z));
        if (watersNear(hilly.map, x, z).length) bank = Math.max(bank, off);
        else worst = Math.max(worst, off);
      }
    expect(worst).toBeLessThan(0.03);
    // A stream's bank is steep, and the drawn ground cuts its corners at the same points.
    expect(bank).toBeLessThan(0.15);
  });

  it('grows no grass under buildings or round tree trunks', () => {
    const b = s.buildings[0];
    expect(clearAt(land, b.x, b.y)).toBe(0);
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    expect(clearAt(land, tree.x, tree.y)).toBe(0);
  });

  it('is kept short on the village green, but grows into its corners', () => {
    const g = createInitialState(1, 'x', 'bare', WITH_LAKE);
    const b = { ...g.buildings[0], id: 999, kind: 'green' as const, x: 30, y: 30, w: 3, h: 3, rot: 0.3 };
    g.buildings = [b];
    g.nodes = [];
    const l = new GrassLand(g);
    const at = (x: number, z: number) => clearAt(l, ...onGreen(b, x, z));
    for (const [x, z] of [[0, 0], [-1.24, 0.42], [GREEN.stage.x, GREEN.stage.z], [0, 1.3]]) expect(at(x, z), `${x}, ${z}`).toBe(0);
    for (const x of [-1.46, 1.46]) for (const z of [-1.46, 1.46]) expect(at(x, z)).toBe(1);
  });

  it('is open over most of the map', () => {
    const data = land.clear.image.data as Uint8Array;
    expect(data.reduce((t, v) => t + (v === 255 ? 1 : 0), 0) / data.length).toBeGreaterThan(0.5);
  });

  it('follows a building that goes up and comes down, only inside the box it is given', () => {
    const g = createInitialState(1, 'x', 'bare', WITH_LAKE);
    const l = new GrassLand(g);
    const b = { ...g.buildings[0], id: 999, x: -4, y: -4, w: 2, h: 2, rot: 0.3 };
    expect(clearAt(l, -4, -4)).toBe(1);
    const box = { minX: -6, minY: -6, maxX: -2, maxY: -2 };
    g.buildings.push(b);
    l.update(g, [{ minX: 20, minY: 20, maxX: 22, maxY: 22 }]);
    expect(clearAt(l, -4, -4)).toBe(1);
    l.update(g, [box]);
    expect(clearAt(l, -4, -4)).toBe(0);
    g.buildings.pop();
    l.update(g, [box]);
    expect(clearAt(l, -4, -4)).toBe(1);
  });

  it('grows the whole tall fringe round a new plot, as a freshly loaded game would', () => {
    const g = createInitialState(1, 'x', 'bare');
    const l = new GrassLand(g);
    const before = grassFeatures(g);
    g.plots.push({ ...g.plots[0], id: 999, x: 50.3, y: 40.2 });
    l.update(g, grassDirtyBoxes(before, grassFeatures(g)));
    const whole = new GrassLand(g).land.image.data as Float32Array;
    expect((l.land.image.data as Float32Array).reduce((n, v, i) => n + (v === whole[i] ? 0 : 1), 0)).toBe(0);
  });

  it('keeps hay-meadow and flower shares between 0 and 1, with some of each', () => {
    const d = land.land.image.data as Float32Array;
    let tall = 0;
    let bloom = 0;
    for (let i = 0; i < d.length; i += 4) {
      expect(d[i + 1] >= 0 && d[i + 1] <= 1 && d[i + 2] >= 0 && d[i + 2] <= 1).toBe(true);
      tall += d[i + 1];
      bloom += d[i + 2];
    }
    expect(tall).toBeGreaterThan(0);
    expect(bloom).toBeGreaterThan(0);
  });
});
