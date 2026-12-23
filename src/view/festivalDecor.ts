import type * as THREE from 'three';
import { disposeScene } from './disposeScene';
import { buildFestivalDecor, festivalLookFor } from './effects';

/** The decorations on the green: built when a festival begins, freed when it ends or anything about them changes. */
export class FestivalDecorations {
  group: THREE.Group | undefined;
  private key = '';

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly heightAt: (x: number, y: number) => number,
  ) {}

  update(festival: string | undefined, green: { id: number; x: number; y: number } | undefined, households: number): void {
    const key = festival && green ? `${festival}:${green.id}:${green.x}:${green.y}:${households}` : '';
    if (key === this.key) return;
    this.key = key;
    if (this.group) {
      this.scene.remove(this.group);
      disposeScene(this.group);
      this.group = undefined;
    }
    if (!festival || !green) return;
    this.group = buildFestivalDecor(festivalLookFor(festival), { households });
    this.group.position.set(green.x, this.heightAt(green.x, green.y), green.y);
    this.scene.add(this.group);
  }
}
