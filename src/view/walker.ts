import type { Point } from '../sim/positions';

/** Walking pace in world units per real second at normal game speed. */
export const WALK_SPEED = 2.2;
/** A target that moves further than this (or the schedule's expected motion for the frame, if larger) in one frame is a jump (new job or order), not schedule motion. */
export const JUMP_DISTANCE = 0.75;
/** Fastest ordinary schedule motion in world units per real second at normal speed; scales with game speed. */
export const SCHEDULE_PACE = 8;
/** Closer than this to the live target, a walker is "there" and follows it exactly again. */
const ARRIVE = 0.02;

interface Walk {
  drawn: Point;
  target: Point;
  walking: boolean;
}

/**
 * Smooths villager positions: the schedule gives a target each frame, and when it jumps
 * (a new job, a direct order) the drawn villager walks over instead of teleporting.
 */
export function createWalkers() {
  const walks = new Map<number, Walk>();
  return {
    step(id: number, target: Point, dtSeconds: number, speedFactor: number): Point {
      const w = walks.get(id);
      if (!w) {
        walks.set(id, { drawn: [target[0], target[1]], target: [target[0], target[1]], walking: false });
        return [target[0], target[1]];
      }
      const jump = Math.max(JUMP_DISTANCE, SCHEDULE_PACE * Math.max(1, speedFactor) * dtSeconds);
      if (Math.hypot(target[0] - w.target[0], target[1] - w.target[1]) > jump) w.walking = true;
      w.target = [target[0], target[1]];
      // Paused time freezes everyone: a jumped target is walked over to once the clock runs again.
      if (speedFactor <= 0 && w.walking) return [w.drawn[0], w.drawn[1]];
      if (w.walking) {
        const dx = target[0] - w.drawn[0];
        const dy = target[1] - w.drawn[1];
        const dist = Math.hypot(dx, dy);
        const reach = WALK_SPEED * Math.max(1, speedFactor) * dtSeconds;
        if (dist <= Math.max(reach, ARRIVE)) w.walking = false;
        else w.drawn = [w.drawn[0] + (dx / dist) * reach, w.drawn[1] + (dy / dist) * reach];
      }
      if (!w.walking) w.drawn = [target[0], target[1]];
      return [w.drawn[0], w.drawn[1]];
    },
    /** Whether the drawn villager is still walking over to a jumped target. */
    isWalking(id: number): boolean {
      return walks.get(id)?.walking ?? false;
    },
    forget(id: number): void {
      walks.delete(id);
    },
    /** Drops walkers whose ids are not in `alive`. */
    prune(alive: { has(id: number): boolean }): void {
      for (const id of walks.keys()) if (!alive.has(id)) walks.delete(id);
    },
  };
}
