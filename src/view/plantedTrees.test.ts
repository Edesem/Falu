import balance from '../sim/balance.json';
import * as THREE from 'three';
import { generateMap } from '../sim/map';
import { plantedGrowth, plantedKey, plantedModel } from './plantedTrees';

const node = { id: 1, kind: 'tree' as const, x: 1, y: 1, amount: 1, plantedOn: 10 };
// All oak: the growth times below are the oak's.
const natural = generateMap(5);
const map = { ...natural, treeLine: 1000 };
const YEAR = 4 * balance.daysPerSeason;

describe('planted tree look', () => {
  it('grows from 0 to 1 over the cuttable years and stops', () => {
    expect(plantedGrowth(10, node, map)).toBe(0);
    expect(plantedGrowth(10 + (balance.nodes.plant.cuttableYears * YEAR) / 2, node, map)).toBeCloseTo(0.5);
    expect(plantedGrowth(10 + 50 * YEAR, node, map)).toBe(1);
  });
  it('has a spruce fully grown after its own, shorter time', () => {
    const spruce = { ...map, treeLine: -1000 };
    const days = balance.nodes.tree.spruce.cuttableYears * YEAR;
    expect(plantedGrowth(10 + days / 2, node, spruce)).toBeCloseTo(0.5);
    expect(plantedGrowth(10 + days, node, spruce)).toBe(1);
  });
  it('changes key only when the look changes', () => {
    expect(plantedKey(10, node, map)).toBe(plantedKey(11, node, map));
    expect(plantedKey(10, node, map)).not.toBe(plantedKey(10 + balance.nodes.plant.cuttableYears * YEAR, node, map));
  });

  it('shows how much stock it has left once cuttable', () => {
    const grown = 10 + balance.nodes.plant.cuttableYears * YEAR;
    const small = { ...node, amount: 5 };
    const big = { ...node, amount: balance.nodes.tree.amount };
    expect(plantedKey(grown, small, map)).not.toBe(plantedKey(grown, big, map));
  });

  it('changes colour with the season like the forest (#114)', () => {
    const summer = 10 + YEAR / 4;
    const winter = 10 + (YEAR * 3) / 4;
    expect(plantedKey(summer, node, natural)).not.toBe(plantedKey(winter, node, natural));
    const crown = (day: number) => {
      let c = '';
      plantedModel(day, { ...node, x: -30, y: -30 }, natural).traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry instanceof THREE.ConeGeometry) c = (o.material as THREE.MeshStandardMaterial).color.getHexString();
      });
      return c;
    };
    expect(crown(summer)).not.toBe(crown(winter));
  });

  it('draws the toy tree as a cone above the tree line and a round crown below it', () => {
    const shapes = (n: typeof node) => {
      const out: string[] = [];
      plantedModel(10 + 3 * YEAR, n, natural).traverse((o) => o instanceof THREE.Mesh && out.push(o.geometry.type));
      return out;
    };
    expect(shapes({ ...node, x: -30, y: -30 })).toContain('ConeGeometry');
    expect(shapes(node)).not.toContain('ConeGeometry');
    expect(shapes(node)).toContain('IcosahedronGeometry');
  });
});
