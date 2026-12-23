import type { Vector3 } from 'three';
import type { JobSound } from '../audio/effects';
import type { Listener } from '../audio/hearing';
import type { Job, Villager } from '../sim/state';
import { workOf, type Activity } from './activity';
import { blowLands } from './personPose';

/** The sound of each trade; every one that is seen working is heard working. */
const BY_TRADE: Record<Exclude<Job, 'idle'>, JobSound> = {
  woodcutter: 'chop',
  miner: 'mine',
  builder: 'build',
  smith: 'smith',
  farmer: 'hoe',
  clayDigger: 'dig',
  reedCutter: 'reap',
  gatherer: 'gather',
  fisher: 'fish',
  shepherd: 'herd',
  spinner: 'spin',
  woolSpinner: 'card',
  embroiderer: 'embroider',
  miller: 'grind',
  baker: 'knead',
  milker: 'milk',
  cheesemaker: 'curd',
  musician: 'fiddle',
};

/** The share of the strokes that is heard, for work that would grow tiresome if every one were. Every blow of an axe, pick or hammer counts. */
const HEARD_SHARE: Partial<Record<JobSound, number>> = {
  hoe: 0.9, dig: 0.9, reap: 0.85, gather: 0.45, fish: 0.8, herd: 0.7,
  spin: 0.6, card: 0.6, embroider: 0.45, grind: 0.75, knead: 0.65, milk: 0.8, curd: 0.45,
};

/** What someone's work sounds like; null while they rest or dance. */
export function workSoundOf(v: Pick<Villager, 'job' | 'task'>, activity: Activity): JobSound | null {
  if (activity === 'rest' || activity === 'dance') return null;
  // At a festival the musicians play whatever else they were told to do.
  if (activity === 'fiddle') return 'fiddle';
  const trade = workOf(v);
  return trade === 'idle' ? null : BY_TRADE[trade];
}

/** The sound someone's work makes between two moments of the pose's clock, if any. */
export function soundMade(v: Pick<Villager, 'id' | 'job' | 'task'>, activity: Activity, from: number, to: number): JobSound | null {
  const sound = workSoundOf(v, activity);
  return sound && blowLands(activity, from, to, v.id, HEARD_SHARE[sound]) ? sound : null;
}

/** The player listens from the point the camera looks at. */
export function listenerAt(camera: { position: Vector3 }, target: Vector3): Listener {
  const dx = target.x - camera.position.x, dz = target.z - camera.position.z;
  const flat = Math.hypot(dx, dz);
  // Straight down there is no "ahead" on the ground to turn from; the camera then has north at the top.
  const right: [number, number] = flat > 1e-6 ? [-dz / flat, dx / flat] : [1, 0];
  return { x: target.x, y: target.z, distance: camera.position.distanceTo(target), right };
}
