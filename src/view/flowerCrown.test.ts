// @vitest-environment jsdom
import * as THREE from 'three';
import { wearFlowerCrown } from './flowerCrown';
import { makePerson } from './people';
import { isShared } from './materials';
import type { Culture, Villager } from '../sim/state';
import { HUNGARIAN_STYLES, type HungarianStyle } from '../sim/regionalStyles';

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

  /** Every culture, and every Hungarian region, since each may put something else on the head. */
  const LOOKS: [Culture, HungarianStyle?][] = [['hungarian'], ['romanian'], ['saxon'], ['roma'], ...HUNGARIAN_STYLES.map((s): [Culture, HungarianStyle] => ['hungarian', s])];

  it.each(LOOKS)('shows over what a %s (%s) girl or maiden wears on the head', (culture, style) => {
    for (const age of [8, 20]) {
      for (const id of [2, 3, 4, 5]) {
        const v: Villager = { id, familyId: 1, name: 'A', age, sex: 'f', job: 'idle', skills: {} };
        const person = makePerson(v, culture, culture, style);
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
        for (let i = 0; i < position.count; i++) {
          if (position.getY(i) < 0.002) continue; // the upper half of the ring and its flowers
          const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(crown.matrixWorld);
          ray.set(point.addScaledVector(up, 1), up.clone().negate());
          total++;
          if (!ray.intersectObject(head, true).some((hit) => hit.object !== crown && hit.distance < 1 - 1e-5)) seen++;
        }
        expect(seen / total, `${age} ${id}`).toBeGreaterThan(0.8);
      }
    }
  });

  it.each(LOOKS)('rests on the head of a %s (%s) girl or maiden, not over it like a halo', (culture, style) => {
    for (const age of [8, 20]) {
      for (const id of [2, 3, 4, 5]) {
        const person = makePerson({ id, familyId: 1, name: 'A', age, sex: 'f', job: 'idle', skills: {} }, culture, culture, style);
        wearFlowerCrown(person, true);
        const head = person.userData.head as THREE.Object3D;
        const crown = crowns(person)[0];
        head.updateMatrixWorld(true);
        const position = crown.geometry.getAttribute('position');
        const ring = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(crown.matrixWorld));
        const middle = head.getWorldPosition(new THREE.Vector3());
        const scale = head.getWorldScale(new THREE.Vector3()).x;
        const under: THREE.Object3D[] = [];
        head.traverse((o) => (o as THREE.Mesh).isMesh && o !== crown && under.push(o));
        const ray = new THREE.Raycaster();
        const down = new THREE.Vector3(0, -1, 0);
        // Round the ring, in eighths: how near each comes to the head or what is worn on it, looking down and inward.
        for (let eighth = 0; eighth < 8; eighth++) {
          const here = ring.filter((v) => Math.floor(((Math.atan2(v.z - middle.z, v.x - middle.x) / (Math.PI * 2) + 1) % 1) * 8) === eighth);
          let gap = Infinity;
          for (const v of here.filter((_, i) => i % 3 === 0)) {
            const inward = new THREE.Vector3(middle.x - v.x, 0, middle.z - v.z).normalize();
            for (const direction of [down, inward, inward.clone().setY(-0.02).normalize()]) {
              ray.set(v, direction);
              const hit = ray.intersectObjects(under, false)[0];
              if (hit) gap = Math.min(gap, hit.distance / scale);
            }
          }
          expect(gap, `${age} ${id} at ${eighth}`).toBeLessThan(0.004);
        }
      }
    }
  });
});
