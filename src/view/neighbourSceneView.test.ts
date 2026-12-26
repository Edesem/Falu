// @vitest-environment jsdom
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { villageLayout, PROP_SIZES, type PropKind } from '../sim/neighbourLayout';
import { createFullVillage, createInitialState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { CLEAR_PER_UNIT, GrassLand } from './grassLand';
import { createGroundWeights, updateGroundWeights, weightsAt } from './groundWeights';
import { laidSamples } from '../sim/paths';
import { NeighbourScenes } from './neighbourSceneView';
import { churchyard, gardenBed, villageProp } from './villageProps';

const meshes = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((c) => void (c instanceof THREE.Mesh && n++));
  return n;
};
function world(seed = 17) {
  const s = createInitialState(seed);
  s.neighbours[0].foundOn = 1;
  return s;
}

describe('neighbouring villages in the scene', () => {
  it('appear when found, and are only rebuilt when something changes', () => {
    const s = createInitialState(17);
    const view = new NeighbourScenes();
    view.update(s, 'summer');
    expect(meshes(view.group)).toBe(0);

    s.neighbours[0].foundOn = 1;
    view.update(s, 'summer');
    expect(view.group.children).toHaveLength(1);
    expect(view.chimneys.length).toBeGreaterThan(0);
    const [first] = view.group.children;
    view.update(s, 'summer');
    expect(view.group.children[0]).toBe(first);

    s.neighbours[1].foundOn = 1;
    view.update(s, 'summer');
    expect(view.group.children).toHaveLength(2);
    expect(view.group.children).toContain(first);

    view.update(s, 'winter');
    expect(view.group.children).toHaveLength(2);
    expect(view.group.children).not.toContain(first);
  });

  it('are left out of a village that keeps its neighbours off the map', () => {
    const view = new NeighbourScenes();
    view.update(createFullVillage(4), 'summer');
    expect(view.group.children).toHaveLength(0);
  });

  it('are drawn in few pieces, however much stands in them', () => {
    const s = world();
    const view = new NeighbourScenes();
    view.update(s, 'summer');
    expect(meshes(view.group)).toBeLessThan(villageLayout(s, 0).pieces.length * 2);
  });

  it('stand on the ground their village has', () => {
    for (const seed of [1, 17]) {
      const s = world(seed);
      const n = s.neighbours[0];
      const view = new NeighbourScenes();
      view.update(s, 'summer');
      const b = new THREE.Box3().setFromObject(view.group);
      // Tree crowns and eaves lean out a little.
      const reach = n.radius + 1;
      expect(Math.max(n.x - b.min.x, b.max.x - n.x, n.y - b.min.z, b.max.z - n.y)).toBeLessThanOrEqual(reach);
    }
  });

  it('follow the ground when it is levelled', () => {
    const s = world();
    const view = new NeighbourScenes();
    view.update(s, 'summer');
    const [first] = view.group.children;
    const { x, y } = s.neighbours[0];
    s.map.pads.push({ x, y, rot: 0, w: 20, h: 20, level: terrainHeight(s.map, x, y) + 1, blend: 1, ownerId: 9999 });
    view.update(s, 'summer');
    expect(view.group.children[0]).not.toBe(first);
  });

  it('cannot be picked as buildings of yours', () => {
    const view = new NeighbourScenes();
    view.update(world(), 'summer');
    view.group.traverse((o) => expect(o.userData.buildingId).toBeUndefined());
  });

  it('keep the grass from growing through their floors', () => {
    const s = world();
    const { data, width } = new GrassLand(s).clear.image as { data: Uint8Array; width: number };
    const M = balance.grass.margin;
    for (const b of villageLayout(s, 0).pieces.filter((p) => p.kind === 'house'))
      expect(data[Math.floor((b.y + M) * CLEAR_PER_UNIT) * width + Math.floor((b.x + M) * CLEAR_PER_UNIT)]).toBe(0);
  });

  it('have trodden lanes and dug gardens on the ground, once found', () => {
    const s = createInitialState(17);
    const { lanes, plots } = villageLayout(s, 0);
    const line = laidSamples(lanes[0]);
    const [x, y] = line[Math.floor(line.length / 2)];
    const dirt = () => {
      const w = createGroundWeights(s.map);
      updateGroundWeights(w, s, 'summer');
      return { lane: weightsAt(w, x, y).dirt, garden: weightsAt(w, plots[0].x, plots[0].y).garden };
    };
    expect(dirt().lane).toBeLessThan(0.5);
    s.neighbours[0].foundOn = 1;
    expect(dirt().lane).toBeGreaterThan(0.8);
    expect(dirt().garden).toBeGreaterThan(0.8);
  });
});

describe('the small things of a village', () => {
  it('are each a model that keeps to its footprint, in every season', () => {
    for (const kind of Object.keys(PROP_SIZES) as PropKind[])
      for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
        const g = villageProp(kind, 3, season);
        expect(meshes(g), kind).toBeGreaterThan(0);
        const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
        expect(size.y, kind).toBeGreaterThan(0.05);
        if (kind === 'linden') continue;
        expect(size.x, kind).toBeLessThanOrEqual(PROP_SIZES[kind][0] + 0.12);
        expect(size.z, kind).toBeLessThanOrEqual(PROP_SIZES[kind][1] + 0.12);
      }
  });

  it('include flower beds full of bloom, under snow in winter', () => {
    const [w, h] = balance.buildings.flowerBed.size;
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const g = gardenBed(3, season);
      const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
      expect(size.x).toBeLessThanOrEqual(w + 0.05);
      expect(size.z).toBeLessThanOrEqual(h + 0.05);
      if (season === 'winter') expect(meshes(g)).toBeLessThan(10);
      else expect(meshes(g)).toBeGreaterThan(40);
    }
  });

  it('leave a Saxon churchyard without a wall: the church has its own', () => {
    const tall = (culture: 'saxon' | 'hungarian') => new THREE.Box3().setFromObject(churchyard(4, 6, culture, 'summer')).max.y;
    expect(tall('saxon')).toBeLessThan(0.3);
    expect(tall('hungarian')).toBeGreaterThan(0.4);
  });
});
