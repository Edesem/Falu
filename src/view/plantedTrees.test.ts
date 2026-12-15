import balance from '../sim/balance.json';
import * as THREE from 'three';
import { generateMap } from '../sim/map';
import { plantedGrowth, plantedKey, plantedModel } from './plantedTrees';

const node = { id: 1, kind: 'tree' as const, x: 1, y: 1, amount: 1, plantedOn: 10 };
const map = generateMap(5);
const YEAR = 4 * balance.daysPerSeason;

describe('planted tree look', () => {
  it('grows from 0 to 1 over the cuttable years and stops', () => {
    expect(plantedGrowth(10, node)).toBe(0);
    expect(plantedGrowth(10 + (balance.nodes.plant.cuttableYears * YEAR) / 2, node)).toBeCloseTo(0.5);
    expect(plantedGrowth(10 + 50 * YEAR, node)).toBe(1);
  });
  it('changes key only when the look changes', () => {
    expect(plantedKey(10, node)).toBe(plantedKey(11, node));
    expect(plantedKey(10, node)).not.toBe(plantedKey(10 + balance.nodes.plant.cuttableYears * YEAR, node));
  });

  it('keeps growing with its stock once cuttable, and shows a stump when cut', () => {
    const grown = 10 + balance.nodes.plant.cuttableYears * YEAR;
    const small = { ...node, amount: 5 };
    const big = { ...node, amount: balance.nodes.tree.amount };
    expect(plantedKey(grown, small)).not.toBe(plantedKey(grown, big));
    expect(plantedKey(grown, { ...node, amount: 0 })).toContain('stump');
  });

  it('changes colour with the season like the forest (#114)', () => {
    const summer = 10 + YEAR / 4;
    const winter = 10 + (YEAR * 3) / 4;
    expect(plantedKey(summer, node)).not.toBe(plantedKey(winter, node));
    const crown = (day: number) => {
      let c = '';
      plantedModel(day, { ...node, x: -30, y: -30 }, map).traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry instanceof THREE.ConeGeometry) c = (o.material as THREE.MeshStandardMaterial).color.getHexString();
      });
      return c;
    };
    expect(crown(summer)).not.toBe(crown(winter));
  });

  it('draws the toy tree as a cone above the tree line and a round crown below it', () => {
    const shapes = (n: typeof node) => {
      const out: string[] = [];
      plantedModel(10 + 3 * YEAR, n, map).traverse((o) => o instanceof THREE.Mesh && out.push(o.geometry.type));
      return out;
    };
    expect(shapes({ ...node, x: -30, y: -30 })).toContain('ConeGeometry');
    expect(shapes(node)).not.toContain('ConeGeometry');
    expect(shapes(node)).toContain('IcosahedronGeometry');
  });
});
