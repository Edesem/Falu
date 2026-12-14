// @vitest-environment jsdom
import balance from '../sim/balance.json';
import * as THREE from 'three';
import { buildTreeLibrary } from './ezTreeLibrary';
import { leafMaterialsMade, plantedKey, plantedModel, plantedSpecies, setPlantedTreeLibrary } from './plantedTrees';

const YEAR = 4 * balance.daysPerSeason;
const planted = (id: number, amount = 1) => ({ id, kind: 'tree' as const, x: 1, y: 1, amount, plantedOn: 10 });
const heightOf = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).y;
const meshes = (g: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  g.traverse((o) => o instanceof THREE.Mesh && out.push(o));
  return out;
};

let ezModule: typeof import('@dgreenheck/ez-tree');
beforeAll(async () => {
  ezModule = await import('@dgreenheck/ez-tree');
  setPlantedTreeLibrary(buildTreeLibrary(ezModule, 3));
}, 60000);
afterAll(() => setPlantedTreeLibrary(null));

describe('planted trees once EZ-Tree has loaded', () => {
  it('are small EZ-Tree pines and oaks instead of cones', () => {
    const species = new Set<string>();
    for (let id = 1; id <= 12; id++) {
      const g = plantedModel(10 + 3 * YEAR, planted(id));
      expect(meshes(g).some((m) => m.geometry instanceof THREE.ConeGeometry)).toBe(false);
      expect(meshes(g).length).toBeGreaterThanOrEqual(2);
      species.add(plantedSpecies(id));
    }
    expect(species).toEqual(new Set(['pine', 'oak']));
  });

  it('grow with their age', () => {
    const n = planted(2);
    const small = heightOf(plantedModel(10, n));
    const mid = heightOf(plantedModel(10 + (balance.nodes.plant.cuttableYears * YEAR) / 2, n));
    const grown = heightOf(plantedModel(10 + balance.nodes.plant.cuttableYears * YEAR, planted(2, balance.nodes.tree.amount)));
    expect(small).toBeLessThan(mid);
    expect(mid).toBeLessThan(grown);
  });

  it('follow the season: oaks are bare in winter, pines are not', () => {
    const summer = 10 + 3 * YEAR + YEAR / 4;
    const winter = 10 + 3 * YEAR + (YEAR * 3) / 4;
    const oak = [...Array(40).keys()].map((i) => planted(i + 1)).find((n) => plantedSpecies(n.id) === 'oak')!;
    const pine = [...Array(40).keys()].map((i) => planted(i + 1)).find((n) => plantedSpecies(n.id) === 'pine')!;
    const leafy = (day: number, n: ReturnType<typeof planted>) => meshes(plantedModel(day, n)).filter((m) => m.visible).length;
    expect(leafy(winter, oak)).toBeLessThan(leafy(summer, oak));
    expect(leafy(winter, pine)).toBe(leafy(summer, pine));
    expect(plantedKey(summer, oak)).not.toBe(plantedKey(winter, oak));
  });

  it('draws a cut one as a stump with no crown', () => {
    const g = plantedModel(10 + 3 * YEAR, planted(1, 0));
    expect(meshes(g).every((m) => m.geometry.type === 'CylinderGeometry')).toBe(true);
  });

  it('frees the leaf materials it made when the library is dropped', () => {
    const lib = buildTreeLibrary(ezModule, 3);
    setPlantedTreeLibrary(lib);
    plantedModel(10 + 3 * YEAR, planted(1));
    const made = leafMaterialsMade();
    expect(made.length).toBeGreaterThan(0);
    const spies = made.map((m) => vi.spyOn(m, 'dispose'));
    setPlantedTreeLibrary(null);
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });

  it('rebuilds when the library arrives, so models drawn earlier are replaced', () => {
    setPlantedTreeLibrary(buildTreeLibrary(ezModule, 3));
    const withLib = plantedKey(20, planted(1));
    setPlantedTreeLibrary(null);
    const without = plantedKey(20, planted(1));
    expect(withLib).not.toBe(without);
  });
});

describe('planted-tree leaf materials', () => {
  it('keeps the tinted leaf materials when the same library is set again', () => {
    const lib = buildTreeLibrary(ezModule, 3);
    setPlantedTreeLibrary(lib);
    plantedModel(10 + 3 * YEAR, planted(1));
    const made = leafMaterialsMade();
    expect(made.length).toBeGreaterThan(0);
    let disposed = 0;
    for (const m of made) m.addEventListener('dispose', () => disposed++);
    setPlantedTreeLibrary(lib);
    expect(leafMaterialsMade()).toEqual(made);
    expect(disposed).toBe(0);
  });
});
