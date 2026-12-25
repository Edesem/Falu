import * as THREE from 'three';
import { disposeScene } from './disposeScene';
import { greenScale, WATCHERS_REACH, GREEN } from '../sim/greenLayout';
import { dressGreen } from './greenDress';
import { treeLibraryLoaded } from './plantedTrees';
import { drapeFirelight } from './greenFire';

interface Green {
  id: number;
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
}

/** What the day brings to the green (a festival, or the May tree): built when a festival begins, freed when it ends or anything about them changes. */
export class FestivalDecorations {
  group: THREE.Group | undefined;
  private key = '';

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly heightAt: (x: number, y: number) => number,
    /** Whether nothing can stand at this map point: a building, a plot, water, a tree. */
    private readonly blocked: (x: number, y: number) => boolean = () => false,
  ) {}

  update(festival: string | undefined, green: Green | undefined, households: number, choices: readonly string[] = []): void {
    const key = festival && green ? `${festival}:${green.id}:${green.x}:${green.y}:${green.rot}:${green.w}:${green.h}:${households}:${choices.join()}:${festival === 'may' && treeLibraryLoaded()}` : '';
    if (key === this.key) return;
    this.key = key;
    if (this.group) {
      this.scene.remove(this.group);
      disposeScene(this.group);
      this.group = undefined;
    }
    if (!festival || !green) return;
    this.group = new THREE.Group();
    const k = greenScale(green);
    const dress = dressGreen(festival, { households, choices });
    const outside = dress.children.filter((c) => c.userData.outside);
    dress.scale.setScalar(k);
    this.group.add(dress);
    // An older, smaller green has smaller things on it, but the cart beside it is a real cart, out past the company.
    for (const prop of outside) {
      prop.position.set(-0.3, 0, GREEN.ring.z * k + WATCHERS_REACH + 0.35);
      this.group.add(prop);
    }
    this.group.position.set(green.x, this.heightAt(green.x, green.y), green.y);
    for (const prop of outside) this.place(this.group, prop, green);
    this.group.rotation.y = -green.rot; // as the green itself is turned, so its props keep clear of the tree
    drapeFirelight(this.group, this.heightAt);
    this.scene.add(this.group);
  }

  /**
   * A prop that stands outside the green takes the first side of it with room, turned with the green, on the ground
   * there. With no room on any side it is left out.
   */
  private place(group: THREE.Group, prop: THREE.Object3D, green: Green): void {
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(prop).translate(group.position.clone().negate());
    const centre = box.getCenter(new THREE.Vector3());
    const samples = [box.min.x, centre.x, box.max.x].flatMap((x) => [box.min.z, centre.z, box.max.z].map((z) => new THREE.Vector3(x, 0, z)));
    const up = new THREE.Vector3(0, 1, 0);
    for (let side = 0; side < 4; side++) {
      const turn = (side * Math.PI) / 2;
      const onMap = (p: THREE.Vector3): [number, number] => {
        const q = p.clone().applyAxisAngle(up, turn - green.rot);
        return [green.x + q.x, green.y + q.z];
      };
      if (samples.some((p) => this.blocked(...onMap(p)))) continue;
      const ground = this.heightAt(...onMap(centre)) - group.position.y;
      prop.position.applyAxisAngle(up, turn).setY(ground);
      prop.rotation.y += turn;
      return;
    }
    group.remove(prop);
    disposeScene(prop);
  }
}
