import type { Vector3 } from 'three';
import type { WorkSound } from '../audio/effects';
import type { Listener } from '../audio/hearing';
import type { Villager } from '../sim/state';
import { workOf, type Activity } from './activity';

/** What someone's work sounds like as the tool comes down; null for work too quiet to hear from outside. */
export function workSoundOf(v: Pick<Villager, 'job' | 'task'>, activity: Activity): WorkSound | null {
  if (activity === 'chop') return workOf(v) === 'miner' ? 'mine' : 'chop';
  if (activity === 'hammer') return workOf(v) === 'smith' ? 'smith' : 'build';
  return null;
}

/** The player listens from the point the camera looks at. */
export function listenerAt(camera: { position: Vector3 }, target: Vector3): Listener {
  const dx = target.x - camera.position.x, dz = target.z - camera.position.z;
  const flat = Math.hypot(dx, dz);
  // Straight down there is no "ahead" on the ground to turn from; the camera then has north at the top.
  const right: [number, number] = flat > 1e-6 ? [-dz / flat, dx / flat] : [1, 0];
  return { x: target.x, y: target.z, distance: camera.position.distanceTo(target), right };
}
