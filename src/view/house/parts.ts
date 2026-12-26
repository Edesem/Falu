import * as THREE from 'three';

/** Where the named parts of a house are, in the house's own frame. Its meshes hold everything of one surface, so they cannot say. */
export type Parts = Record<string, THREE.Box3[]>;

export const partsOf = (g: THREE.Object3D): Parts => (g.userData.parts as Parts | undefined) ?? {};

/** The box round every part of that name (empty if there is none). */
export const partBox = (g: THREE.Object3D, name: string): THREE.Box3 => (partsOf(g)[name] ?? []).reduce((all, b) => all.union(b), new THREE.Box3());
