// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { CHURCH_KINDS, isWoodenChurch } from '../sim/churches';
import { BUILDING_SPECS, type BuildingKind } from '../sim/map';
import { createInitialState } from '../sim/state';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { texture } from './materials';
import { ADULT_HEIGHT } from './scale';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const world = createInitialState(1, 'x');

/** The model on its own spot, unturned, so its own x and z are the footprint's. */
function model(kind: BuildingKind, progress = 1, season: BuildingLook['season'] = 'summer', build = buildingModelUnmerged): THREE.Group {
  const b = addBuilding({ ...world, buildings: [], nodes: [] }, kind, { x: 30, y: 30, rot: 0 }, { done: progress === 1 });
  b.progress = b.required * progress;
  const g = build(world, b, { season, inhabited: false, festive: false });
  g.position.set(0, 0, 0);
  g.updateMatrix();
  g.updateMatrixWorld(true);
  return g;
}
const bounds = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true);
const height = (o: THREE.Object3D) => bounds(o).max.y;
const named = (o: THREE.Object3D, name: string) => {
  const found: THREE.Object3D[] = [];
  o.traverse((c) => void (c.name === name && found.push(c)));
  return found;
};
/** The area of everything drawn with a texture. */
function surface(o: THREE.Object3D, map: string): number {
  let n = 0;
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh || (m.material as THREE.MeshStandardMaterial).map !== texture(map)) return;
    const p = m.geometry.toNonIndexed().getAttribute('position');
    const v = [0, 1, 2].map(() => new THREE.Vector3());
    for (let i = 0; i < p.count; i += 3) {
      v.forEach((q, k) => q.fromBufferAttribute(p, i + k));
      n += new THREE.Triangle(v[0], v[1], v[2]).getArea();
    }
  });
  return n;
}

describe.each(CHURCH_KINDS)('%s', (kind) => {
  it('stands inside its footprint, eaves and all', () => {
    const [w, h] = BUILDING_SPECS[kind].size;
    const b = bounds(model(kind));
    expect(b.max.x).toBeLessThanOrEqual(w / 2 + 0.01);
    expect(b.min.x).toBeGreaterThanOrEqual(-w / 2 - 0.01);
    expect(b.max.z).toBeLessThanOrEqual(h / 2 + 0.01);
    expect(b.min.z).toBeGreaterThanOrEqual(-h / 2 - 0.01);
  });

  it('has a door a grown-up can walk through and a tower that rises over the village', () => {
    const g = model(kind);
    expect(bounds(named(g, 'door')[0]).getSize(new THREE.Vector3()).y).toBeGreaterThan(ADULT_HEIGHT * 1.1);
    expect(height(g)).toBeGreaterThan(height(model('mill')));
  });

  it('grows as the builders work, up to the finished tower', () => {
    const tops = [0.1, 0.45, 0.7, 0.95, 1].map((p) => height(model(kind, p)));
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThan(tops[i - 1]);
  });

  it('draws in few meshes, in summer and under snow', () => {
    for (const season of ['summer', 'winter'] as const) {
      let n = 0;
      model(kind, 1, season, buildingModel).traverse((c) => void ((c as THREE.Mesh).isMesh && n++));
      expect(n).toBeLessThanOrEqual(14);
    }
  });
});

describe('what tells the churches apart', () => {
  it('only the Orthodox and Greek Catholic churches have log walls', () => {
    for (const kind of CHURCH_KINDS) {
      const g = model(kind);
      if (isWoodenChurch(kind)) expect(surface(g, 'logs'), kind).toBeGreaterThan(surface(g, 'plaster'));
      else expect(surface(g, 'logs'), kind).toBe(0);
    }
  });

  it('the Reformed tower carries four corner turrets, and a rooster where the others may carry a cross', () => {
    const g = model('reformedChurch');
    expect(named(g, 'turret')).toHaveLength(4);
    expect(named(g, 'rooster')).toHaveLength(1);
    expect(named(g, 'cross')).toHaveLength(0);
  });

  it('the Catholic, Orthodox and Greek Catholic churches carry a cross; the Unitarian none', () => {
    for (const kind of ['catholicChurch', 'orthodoxChurch', 'greekCatholicChurch'] as const) expect(named(model(kind), 'cross').length, kind).toBeGreaterThan(0);
    expect(named(model('unitarianChurch'), 'cross')).toHaveLength(0);
  });

  it('the Lutheran church stands in a defensive ring wall', () => {
    expect(named(model('lutheranChurch'), 'ringWall').length).toBeGreaterThan(3);
    expect(named(model('catholicChurch'), 'ringWall')).toHaveLength(0);
  });
});

describe('a church with the village’s great tower', () => {
  const towered = (kind: BuildingKind, tower: { progress: number; builtOn?: number } | undefined) => {
    const b = addBuilding({ ...world, buildings: [], nodes: [] }, kind, { x: 30, y: 30, rot: 0 }, { done: true });
    b.tower = tower;
    return b;
  };
  const look = { season: 'summer', inhabited: false, festive: false } as const;
  const built = (b: ReturnType<typeof towered>) => {
    const g = buildingModelUnmerged(world, b, look);
    g.position.set(0, 0, 0);
    g.updateMatrix();
    g.updateMatrixWorld(true);
    return g;
  };

  it('stands taller, for every denomination', () => {
    for (const kind of CHURCH_KINDS) {
      expect(height(built(towered(kind, { progress: 2400, builtOn: 3 })))).toBeGreaterThan(height(built(towered(kind, undefined))) + 0.5);
    }
  });

  it('is scaffolded while it goes up, and redrawn as it grows and when it stands', () => {
    const rising = towered('reformedChurch', { progress: 100 });
    expect(named(built(rising), 'towerScaffold')).toHaveLength(1);
    const keys = [undefined, { progress: 100 }, { progress: 1500 }, { progress: 2400, builtOn: 3 }].map((tower) => buildingKey({ ...rising, tower }, look));
    expect(new Set(keys).size).toBe(4);
    expect(named(built(towered('reformedChurch', { progress: 2400, builtOn: 3 })), 'towerScaffold')).toHaveLength(0);
  });

  it('has its clock under the cornice, however high the tower stands', () => {
    for (const tower of [undefined, { progress: 2400, builtOn: 3 }]) {
      const g = built(towered('catholicChurch', tower));
      const clock = named(g, 'clock')[0];
      expect(height(g) - bounds(clock).max.y).toBeCloseTo(height(built(towered('catholicChurch', undefined))) - bounds(named(built(towered('catholicChurch', undefined)), 'clock')[0]).max.y);
    }
  });

  it('has no scaffold pole hanging in the air above a wooden church’s roof', () => {
    for (const kind of CHURCH_KINDS.filter(isWoodenChurch)) {
      for (const g of [built(towered(kind, { progress: 100 })), model(kind, 0.9)]) {
        const poles = named(g, 'scaffoldPole');
        expect(poles).toHaveLength(4);
        const roof = named(g, 'roof')[0];
        for (const pole of poles) {
          const foot = bounds(pole).getCenter(new THREE.Vector3()).setY(10);
          const hit = new THREE.Raycaster(foot, new THREE.Vector3(0, -1, 0)).intersectObject(roof)[0];
          expect(bounds(pole).min.y, kind).toBeLessThanOrEqual(hit.point.y + 0.005);
        }
      }
    }
  });
});
