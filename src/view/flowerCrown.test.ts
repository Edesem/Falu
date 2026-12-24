// @vitest-environment jsdom
import * as THREE from 'three';
import { wearFlowerCrown } from './flowerCrown';
import { makePerson } from './people';
import { isShared } from './materials';
import type { Culture, Villager } from '../sim/state';

const figure = () => {
  const g = new THREE.Group();
  g.userData.head = new THREE.Group();
  g.add(g.userData.head as THREE.Object3D);
  return g;
};
const crowns = (g: THREE.Object3D) => (g.userData.head as THREE.Object3D).children.filter((c) => c.userData.flowerCrown) as THREE.Mesh[];

describe('the flower crown', () => {
  it('goes on the head, once, and comes off again', () => {
    const g = figure();
    wearFlowerCrown(g, true);
    wearFlowerCrown(g, true);
    expect(crowns(g)).toHaveLength(1);
    wearFlowerCrown(g, false);
    expect(crowns(g)).toHaveLength(0);
  });

  it('is one draw call, its parts shared by all who wear it', () => {
    const [a, b] = [figure(), figure()];
    wearFlowerCrown(a, true);
    wearFlowerCrown(b, true);
    const [x, y] = [crowns(a)[0], crowns(b)[0]];
    expect(x.children).toHaveLength(0);
    expect(x.geometry).toBe(y.geometry);
    expect(x.material).toBe(y.material);
    expect(isShared(x.geometry)).toBe(true);
    expect(isShared(x.material as THREE.Material)).toBe(true);
  });

  it('is of yellow and white flowers', () => {
    const g = figure();
    wearFlowerCrown(g, true);
    const color = crowns(g)[0].geometry.getAttribute('color');
    const seen = new Set<string>();
    for (let i = 0; i < color.count; i++) seen.add(`#${new THREE.Color(color.getX(i), color.getY(i), color.getZ(i)).getHexString()}`);
    expect(seen).toContain('#f2c530');
    expect(seen).toContain('#f7f3e8');
  });

  it.each(['hungarian', 'romanian', 'saxon', 'roma'] as Culture[])('shows over what a %s girl or maiden wears on the head', (culture) => {
    for (const age of [8, 20]) {
      for (const id of [2, 3, 4, 5]) {
        const v: Villager = { id, familyId: 1, name: 'A', age, sex: 'f', job: 'idle', skills: {} };
        const person = makePerson(v, culture);
        wearFlowerCrown(person, true);
        person.updateMatrixWorld(true);
        const head = person.userData.head as THREE.Object3D;
        const crown = crowns(person)[0];
        const position = crown.geometry.getAttribute('position');
        const ray = new THREE.Raycaster();
        const up = new THREE.Vector3(0, 1, 0);
        // Seen from above: how many of the crown's upper points have nothing of the head or hat over them.
        let seen = 0;
        let total = 0;
        const top = Math.max(...Array.from({ length: position.count }, (_, i) => position.getY(i)));
        for (let i = 0; i < position.count; i++) {
          if (position.getY(i) < top - 0.002) continue;
          const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(crown.matrixWorld);
          ray.set(point.addScaledVector(up, 1), up.clone().negate());
          total++;
          if (!ray.intersectObject(head, true).some((hit) => hit.object !== crown && hit.distance < 1 - 1e-5)) seen++;
        }
        expect(seen / total, `${age} ${id}`).toBeGreaterThan(0.8);
      }
    }
  });
});
