// @vitest-environment jsdom
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { folkPlace, neighbourFolk } from '../sim/neighbourFolk';
import { createInitialState, type GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { CLOAKS, NeighbourPeople } from './neighbourPeople';
import { makePerson } from './people';

const everywhere = () => true;
const NOON = 0.4;
function world(...found: number[]) {
  const s = createInitialState(17);
  for (const i of found) s.neighbours[i].foundOn = 1;
  return s;
}
function shown(s: GameState, frac = NOON, seen: (x: number, z: number) => boolean = everywhere) {
  const view = new NeighbourPeople();
  view.update(s);
  view.animate(s, frac, 1, seen);
  return view;
}
/** Every colour a figure is drawn in. */
function colours(o: THREE.Object3D): Set<string> {
  const all = new Set<string>();
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    all.add((c.material as THREE.MeshStandardMaterial).color.getHexString());
    const v = c.geometry.getAttribute('color');
    if (v) for (let i = 0; i < v.count; i++) all.add(new THREE.Color(v.getX(i), v.getY(i), v.getZ(i)).getHexString());
  });
  return all;
}
const has = (o: THREE.Object3D, hex: string) => colours(o).has(new THREE.Color(hex).getHexString());

describe('the people of the neighbouring villages', () => {
  it('are there once their village is found, and only drawn anew when the village changes', () => {
    const s = world();
    const view = new NeighbourPeople();
    view.update(s);
    expect(view.group.children).toHaveLength(0);
    s.neighbours[0].foundOn = 1;
    view.update(s);
    const first = [...view.group.children];
    expect(first).toHaveLength(neighbourFolk(s, 0).length);
    s.day++;
    view.update(s);
    expect(view.group.children).toEqual(first);
    // Another game takes its place.
    view.update(world());
    expect(view.group.children).toHaveLength(0);
  });

  it('stand where their day has them, on the ground, and are out of sight indoors', () => {
    const s = world(0);
    const view = shown(s);
    neighbourFolk(s, 0).forEach((p, i) => {
      const place = folkPlace(s, p, NOON);
      const g = view.group.children[i];
      expect(g.visible).toBe(!!place);
      if (!place) return;
      expect([g.position.x, g.position.z]).toEqual(place.at);
      expect(g.position.y).toBeCloseTo(terrainHeight(s.map, ...place.at));
    });
    expect(view.group.children.some((g) => g.visible)).toBe(true);
    view.animate(s, 0.95, 2, everywhere);
    expect(view.group.children.some((g) => g.visible)).toBe(false);
  });

  it('are hidden by the fog', () => {
    expect(shown(world(0), NOON, () => false).group.children.some((g) => g.visible)).toBe(false);
  });
});

describe('telling them from your own villagers', () => {
  const v = { id: 5, familyId: 1, name: 'Mária', age: 30, job: 'idle' as const, skills: {} };

  it('each wears a cloak in the colour of their village, which yours never do', () => {
    const s = world(0, 1);
    const view = shown(s);
    const [a, b] = [neighbourFolk(s, 0).length, neighbourFolk(s, 1).length];
    view.group.children.slice(0, a).forEach((g) => expect(has(g, CLOAKS[0])).toBe(true));
    view.group.children.slice(a, a + b).forEach((g) => expect(has(g, CLOAKS[1])).toBe(true));
    for (const culture of ['hungarian', 'romanian', 'saxon', 'roma'] as const) for (const c of CLOAKS) expect(has(makePerson(v, culture), c)).toBe(false);
  });

  it('has a colour for every village a map can have', () => {
    expect(new Set(CLOAKS).size).toBeGreaterThanOrEqual(balance.neighbours.count.max);
  });

  it('they are named with their village, while they are to be seen', () => {
    const s = world(0);
    const view = shown(s);
    const labels = view.names();
    expect(labels).toHaveLength(view.group.children.filter((g) => g.visible).length);
    for (const l of labels) expect(l.text.endsWith(` of ${s.neighbours[0].name}`)).toBe(true);
    view.animate(s, 0.95, 2, everywhere);
    expect(view.names()).toHaveLength(0);
  });

  it('an old save’s unnamed villages read as a sentence does', () => {
    const s = world(0);
    s.neighbours[0].name = 'The Saxon market town';
    expect(shown(s).names()[0].text).toMatch(/ of the Saxon market town$/);
  });

  it('the one under the pointer is named', () => {
    const s = world(0);
    const view = shown(s);
    const g = view.group.children.find((c) => c.visible)!;
    view.group.updateMatrixWorld(true);
    const above = new THREE.Raycaster(g.position.clone().add(new THREE.Vector3(0, 5, 0)), new THREE.Vector3(0, -1, 0));
    expect(view.names().map((l) => l.text)).toContain(view.nameUnder(above));
    expect(view.nameUnder(new THREE.Raycaster(new THREE.Vector3(-50, 5, -50), new THREE.Vector3(0, -1, 0)))).toBeNull();
  });
});
