import type * as THREE from 'three';

/** Bobs the cold and hungry icons over the houses. A photo shows the village, not the game's marks. */
export function floatWarnings(icons: readonly THREE.Sprite[], time: number, photo: boolean): void {
  for (const icon of icons) {
    icon.visible = !photo;
    icon.position.y = Math.sin(time * 2.5) * 0.05;
  }
}
