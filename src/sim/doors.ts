import type { Building } from './map';
import { localToWorld } from './geom';
import { houseLayout, PLOT_FRONT } from './houseLayout';

/**
 * A spot someone walks to by way of `step`, just outside: a door, which is in a wall and so cannot be walked round to.
 * A house's step is the street before its gate; `yard` is where they turn between the gate and the door.
 */
export type Spot = [number, number] & { step?: [number, number]; yard?: [number, number] };

/** How far before the street fence the step of a house's gate is, clear of the walkers' distance from the plot. */
const GATE_STEP = 0.25;

/** The door on the yard side of a house, reached from the street through its gate. */
export function houseDoor(b: Pick<Building, 'x' | 'y' | 'rot' | 'house' | 'plotWidth'>): Spot {
  const l = houseLayout(b);
  const wall = l.centre + (l.side * l.width) / 2;
  return Object.assign(localToWorld(b, wall, l.door), { step: localToWorld(b, l.gate, PLOT_FRONT - GATE_STEP), yard: localToWorld(b, l.gate, l.door) });
}

/** The barn's doors, in the middle of its street front, where whoever has no house sleeps. */
export function barnDoor(b: Pick<Building, 'x' | 'y' | 'rot' | 'h'>, gap: number): Spot {
  const at = (out: number): [number, number] => [b.x + Math.sin(b.rot) * out, b.y - Math.cos(b.rot) * out];
  return Object.assign(at(b.h / 2), { step: at(b.h / 2 + gap) });
}
