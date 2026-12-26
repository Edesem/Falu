// @vitest-environment jsdom
import * as THREE from 'three';
import { localToWorld } from '../sim/geom';
import { PLOT_FRONT } from '../sim/houseLayout';
import { villageLayout } from '../sim/neighbourLayout';
import { createFullVillage, createInitialState } from '../sim/state';
import { solidBox } from '../sim/solid';
import { terrainHeight } from '../sim/terrain';
import { buildingModelUnmerged, decorationGround, footingKey } from './buildings';
import { disposeInstances, ownShapes } from './disposeInstances';
import { partBox, partsOf } from './house/parts';
import { NeighbourScenes, pieceStandsAt } from './neighbourSceneView';

const houseShapes = (o: THREE.Object3D) => {
  const found: THREE.Mesh[] = [];
  o.traverse((c) => void (c instanceof THREE.Mesh && !(c instanceof THREE.InstancedMesh) && c.name.startsWith('house-') && found.push(c)));
  return found;
};

describe('a house on uneven land', () => {
  it('is drawn anew when a site beside it changes the ground under its fence', () => {
    const s = createFullVillage();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    const before = footingKey(s.map, house);
    expect(footingKey(s.map, house)).toBe(before);
    const [x, y] = localToWorld(house, 1.6, 0);
    s.map.pads.push({ ...s.map.pads[0], ownerId: 9999, x, y, rot: house.rot, w: 1, h: 0.8, level: 3 });
    expect(footingKey(s.map, house)).not.toBe(before);
  });

  it('has its street fence on the ground in a neighbouring village too', () => {
    const s = createInitialState(1);
    const homes = s.neighbours.flatMap((_, i) => villageLayout(s, i).pieces.filter((p) => p.kind === 'house'));
    const steepness = (p: (typeof homes)[number]) => Math.abs(decorationGround(s.map, p).high - terrainHeight(s.map, ...localToWorld(p, 0, PLOT_FRONT)));
    const p = homes.sort((a, b) => steepness(b) - steepness(a))[0];
    const { high } = decorationGround(s.map, p);
    const g = buildingModelUnmerged(s, { ...p, kind: 'house', done: true, progress: 1, required: 1 }, { season: 'summer', inhabited: true, festive: false, standsAt: high });
    const { fence, gate } = partsOf(g);
    expect(fence.length + gate.length).toBeGreaterThan(1);
    const box = houseShapes(g).reduce((all, m) => all.union(new THREE.Box3().setFromObject(m)), new THREE.Box3());
    expect(box.isEmpty()).toBe(false);
    // Every corner drawn on the street line stands near the land under it, none in the air above a drop.
    const lowest = new Map<number, number>();
    for (const m of houseShapes(g)) {
      const at = m.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        if (Math.abs(at.getZ(i) - PLOT_FRONT) > 0.03) continue;
        const slot = Math.round(at.getX(i) / 0.25);
        lowest.set(slot, Math.min(lowest.get(slot) ?? Infinity, high + at.getY(i) - terrainHeight(s.map, ...localToWorld(p, at.getX(i), PLOT_FRONT))));
      }
    }
    expect(lowest.size).toBeGreaterThan(3);
    for (const gap of lowest.values()) expect(Math.abs(gap)).toBeLessThan(0.2);
  });
});

describe('the shapes made for one house', () => {
  it('are given back when a picture of it is done with', () => {
    const s = createFullVillage();
    const g = ownShapes(buildingModelUnmerged(s, s.buildings.find((b) => b.kind === 'house')!, { season: 'summer', inhabited: false, festive: false }));
    const shapes = houseShapes(g);
    let freed = 0;
    for (const m of shapes) m.geometry.addEventListener('dispose', () => freed++);
    disposeInstances(g);
    expect(shapes.length).toBeGreaterThan(3);
    expect(freed).toBe(shapes.length);
  });

  it('are given back when a neighbouring village is redrawn', () => {
    const s = createInitialState(17);
    s.neighbours[0].foundOn = 1;
    const view = new NeighbourScenes();
    view.update(s, 'summer');
    const left = houseShapes(view.group);
    for (const m of left) expect(m.userData.ownGeometry).toBe(true);
    expect(left.length).toBeGreaterThan(0);
  });
});

describe('the yard of a house on a short plot', () => {
  it('keeps its tree and its well inside the back fence', () => {
    const s = createInitialState(1);
    let short = 0;
    s.neighbours.forEach((n, i) => {
      for (const p of villageLayout(s, i).pieces) {
        if (p.kind !== 'house') continue;
        const back = p.plotDepth! + PLOT_FRONT;
        if (p.plotDepth! < 2.5) short++;
        const g = buildingModelUnmerged(s, { ...p, kind: 'house', done: true, progress: 1, required: 1 }, { season: 'summer', inhabited: true, festive: false, home: { culture: n.culture }, decor: { culture: n.culture, kinds: ['fruitTree'] }, plotDepth: p.plotDepth });
        g.position.set(0, 0, 0);
        g.rotation.set(0, 0, 0);
        const tree = new THREE.Box3().setFromObject(g.getObjectByName('fruitTree')!);
        expect(tree.max.z).toBeLessThan(back);
        for (const name of ['wellRing', 'sweepPole', 'wellRoof']) if (!partBox(g, name).isEmpty()) expect(partBox(g, name).max.z).toBeLessThan(back);
      }
    });
    expect(short).toBeGreaterThan(2);
  });
});

describe('the foot of a house on a slope', () => {
  it('reaches the ground under the whole of its walls, and stands clear of the hill, in the villages around', () => {
    const s = createInitialState(1);
    const homes = s.neighbours.flatMap((_, i) => villageLayout(s, i).pieces.filter((p) => p.kind === 'house'));
    const under = (p: (typeof homes)[number]) => {
      const box = solidBox({ ...p, kind: 'house' });
      return [-0.5, 0, 0.5].flatMap((i) => [-0.5, 0, 0.5].map((j) => terrainHeight(s.map, ...localToWorld(box, i * box.w, j * box.h))));
    };
    const p = homes.sort((a, b) => Math.max(...under(b)) - Math.min(...under(b)) - Math.max(...under(a)) + Math.min(...under(a)))[0];
    const stands = pieceStandsAt(s.map, p, p);
    const g = buildingModelUnmerged(s, { ...p, kind: 'house', done: true, progress: 1, required: 1 }, { season: 'summer', inhabited: true, festive: false, standsAt: stands });
    expect(Math.max(...under(p)) - stands).toBeLessThan(0.05);
    expect(stands + partBox(g, 'foundation').min.y).toBeLessThan(Math.min(...under(p)));
  });
});
