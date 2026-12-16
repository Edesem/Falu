// @vitest-environment jsdom
import { generateMap } from '../sim/map';
import { treeSpeciesAt } from './treeSpecies';
import balance from '../sim/balance.json';
import * as THREE from 'three';
import { buildTreeLibrary } from './ezTreeLibrary';
import { leafMaterialsMade, plantedKey, plantedModel, plantedSpecies, setPlantedTreeLibrary } from './plantedTrees';

const YEAR = 4 * balance.daysPerSeason;
const map = generateMap(5);
// The village ground is low, so it grows oak; the outer hills are high, so they grow spruce.
const planted = (id: number, amount = 1, x = 1, y = 1) => ({ id, kind: 'tree' as const, x, y, amount, plantedOn: 10 });
const onHill = (id: number, amount = 1) => planted(id, amount, -30, -30);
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
  it('are small EZ-Tree spruces and oaks instead of cones', () => {
    const species = new Set<string>();
    for (let id = 1; id <= 12; id++) {
      const n = id % 2 ? planted(id) : onHill(id);
      const g = plantedModel(10 + balance.nodes.plant.cuttableYears * YEAR, n, map);
      expect(meshes(g).some((m) => m.geometry instanceof THREE.ConeGeometry)).toBe(false);
      expect(meshes(g).length).toBeGreaterThanOrEqual(2);
      species.add(plantedSpecies(map, n));
    }
    expect(species).toEqual(new Set(['spruce', 'oak']));
  });

  it('follow the elevation rule, not the node id', () => {
    for (let id = 1; id <= 12; id++) {
      expect(plantedSpecies(map, planted(id))).toBe('oak');
      expect(plantedSpecies(map, onHill(id))).toBe('spruce');
    }
    expect(treeSpeciesAt(map, -30, -30)).toBe('spruce');
  });

  it('grow with their age', () => {
    const n = planted(2);
    const small = heightOf(plantedModel(10, n, map));
    const mid = heightOf(plantedModel(10 + (balance.nodes.plant.cuttableYears * YEAR) / 2, n, map));
    const grown = heightOf(plantedModel(10 + balance.nodes.plant.cuttableYears * YEAR, planted(2, balance.nodes.tree.amount), map));
    expect(small).toBeLessThan(mid);
    expect(mid).toBeLessThan(grown);
  });

  it('follow the season: oaks are bare in winter, spruces are not', () => {
    const summer = 10 + balance.nodes.plant.cuttableYears * YEAR + YEAR / 4;
    const winter = 10 + balance.nodes.plant.cuttableYears * YEAR + (YEAR * 3) / 4;
    const oak = planted(1);
    const spruce = onHill(2);
    const leafy = (day: number, n: ReturnType<typeof planted>) => meshes(plantedModel(day, n, map)).filter((m) => m.visible).length;
    expect(leafy(winter, oak)).toBeLessThan(leafy(summer, oak));
    expect(leafy(winter, spruce)).toBe(leafy(summer, spruce));
    expect(plantedKey(summer, oak)).not.toBe(plantedKey(winter, oak));
  });

  it('draws a cut one as a stump with no crown', () => {
    const g = plantedModel(10 + balance.nodes.plant.cuttableYears * YEAR, planted(1, 0), map);
    expect(meshes(g).every((m) => m.geometry.type === 'CylinderGeometry')).toBe(true);
  });

  it('frees the leaf materials it made when the library is dropped', () => {
    const lib = buildTreeLibrary(ezModule, 3);
    setPlantedTreeLibrary(lib);
    plantedModel(10 + balance.nodes.plant.cuttableYears * YEAR, planted(1), map);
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
    plantedModel(10 + balance.nodes.plant.cuttableYears * YEAR, planted(1), map);
    const made = leafMaterialsMade();
    expect(made.length).toBeGreaterThan(0);
    let disposed = 0;
    for (const m of made) m.addEventListener('dispose', () => disposed++);
    setPlantedTreeLibrary(lib);
    expect(leafMaterialsMade()).toEqual(made);
    expect(disposed).toBe(0);
  });
});
