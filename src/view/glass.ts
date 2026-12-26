import * as THREE from 'three';
import { markShared } from './materials';

/** The fonó's own glass, so its windows can glow on winter evenings while the houses' glow follows the night. */
export const fonoGlass = markShared(new THREE.MeshStandardMaterial({ color: '#2c3a4a', roughness: 0.25, emissive: '#ffb04a', emissiveIntensity: 0 }));
/** Window glass of lived-in houses: it glows with lamplight after dark (the view sets the glow). */
export const litGlass = markShared(new THREE.MeshStandardMaterial({ color: '#2c3a4a', roughness: 0.25, emissive: '#ffb04a', emissiveIntensity: 0 }));
