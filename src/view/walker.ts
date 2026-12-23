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
  /** The corners still to pass before heading for the live target. */
  via: readonly Point[];
  /** Taken up from a save: the way on is looked for at the first step. */
  resumed?: boolean;
}

/** The way between two points, first and last included. */
export type Route = (from: Point, to: Point) => readonly Point[];

/**
 * Smooths villager positions: the schedule gives a target each frame, and when it jumps
 * (a new job, a direct order) the drawn villager walks over instead of teleporting, by the way `route` gives.
 */
export function createWalkers(route: Route = (from, to) => [from, to]) {
  const walks = new Map<number, Walk>();
  return {
    step(id: number, target: Point, dtSeconds: number, speedFactor: number): Point {
      const w = walks.get(id);
      if (!w) {
        walks.set(id, { drawn: [target[0], target[1]], target: [target[0], target[1]], walking: false, via: [] });
        return [target[0], target[1]];
      }
      const jump = Math.max(JUMP_DISTANCE, SCHEDULE_PACE * Math.max(1, speedFactor) * dtSeconds);
      if (w.resumed || Math.hypot(target[0] - w.target[0], target[1] - w.target[1]) > jump) {
        w.resumed = false;
        w.walking = true;
        w.via = route(w.drawn, target).slice(1, -1);
      }
      w.target = [target[0], target[1]];
      // Walking runs on real time (at normal pace when paused), so an order given while paused is visibly carried out.
      if (w.walking) {
        let reach = WALK_SPEED * Math.max(1, speedFactor) * dtSeconds;
        for (;;) {
          const next = w.via[0] ?? target;
          const dx = next[0] - w.drawn[0];
          const dy = next[1] - w.drawn[1];
          const dist = Math.hypot(dx, dy);
          if (dist > Math.max(reach, ARRIVE)) {
            w.drawn = [w.drawn[0] + (dx / dist) * reach, w.drawn[1] + (dy / dist) * reach];
            break;
          }
          if (!w.via.length) {
            w.walking = false;
            break;
          }
          w.drawn = [next[0], next[1]];
          w.via = w.via.slice(1);
          reach = Math.max(0, reach - dist);
        }
      }
      if (!w.walking) w.drawn = [target[0], target[1]];
      return [w.drawn[0], w.drawn[1]];
    },
    /** Where a villager is drawn, while that is not yet where they are bound; a save keeps it. */
    drawnWhileWalking(id: number): Point | undefined {
      const w = walks.get(id);
      return w?.walking ? [w.drawn[0], w.drawn[1]] : undefined;
    },
    /** Takes up a saved walk: the next step goes on from `drawn` to wherever they are bound. */
    resume(id: number, drawn: Point): void {
      walks.set(id, { drawn: [drawn[0], drawn[1]], target: [drawn[0], drawn[1]], walking: true, via: [], resumed: true });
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
