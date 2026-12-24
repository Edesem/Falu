import type { Building } from './map';

/** A spot someone walks to by way of `step`, just outside: a door, which is in a wall and so cannot be walked round to. */
export type Spot = [number, number] & { step?: [number, number] };

/** How much bigger than their wall sizes houses are drawn (the view draws with the same number). */
export const HOUSE_SCALE = 1.45;
/** How much further from the street a thatched house with a porch stands, so its porch and eaves clear the gate. */
export const PORCH_SETBACK = 0.16;

export const porchSetback = (house: Building['house']): number => (house?.porch && house.roof === 'thatch' ? PORCH_SETBACK : 0);

/** How far from a house's middle the doorstep is: outside its footprint and the walkers' clearance round it. */
const DOORSTEP = 0.66;

/**
 * Where a house's side door is, in the house's own frame (x to the side, z from the street back). The numbers follow the
 * drawing: the Blender long house for a porch under thatch (some cultures build it in code at the same size), the house built in code for every other (a test compares).
 */
function sideDoorLocal(house: Building['house']): [number, number] {
  const large = house?.size === 'large';
  if (house?.porch && house.roof === 'thatch') {
    const [halfWidth, length, doorAt] = [0.23 * (large ? 1.1 : 1), 0.8, -0.19];
    return [halfWidth * HOUSE_SCALE, -0.4 + PORCH_SETBACK + (length * HOUSE_SCALE) / 2 + doorAt * HOUSE_SCALE];
  }
  const [halfWidth, length] = large ? [0.31, 1.72] : [0.26, 0.74];
  return [halfWidth * HOUSE_SCALE, -0.4 + length * HOUSE_SCALE * 0.62];
}

/** The door on the side of a house, with the doorstep it is reached by. */
export function houseDoor(b: Pick<Building, 'x' | 'y' | 'rot' | 'house'>): Spot {
  const [lx, lz] = sideDoorLocal(b.house);
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  const world = (x: number): [number, number] => [b.x + x * c - lz * s, b.y + x * s + lz * c];
  return Object.assign(world(lx), { step: world(DOORSTEP) });
}

/** The barn's doors, in the middle of its street front, where whoever has no house sleeps. */
export function barnDoor(b: Pick<Building, 'x' | 'y' | 'rot' | 'h'>, gap: number): Spot {
  const at = (out: number): [number, number] => [b.x + Math.sin(b.rot) * out, b.y - Math.cos(b.rot) * out];
  return Object.assign(at(b.h / 2), { step: at(b.h / 2 + gap) });
}
