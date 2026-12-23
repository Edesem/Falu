import type { Building, GameMap, Plot } from './map';
import { edgeSpot } from './solid';

type Point = [number, number];

/** A point given in a building's own turned frame (x along its width, y along its depth, from its centre) as a world point. */
function localToWorld(b: Pick<Building, 'x' | 'y' | 'rot'>, lx: number, ly: number): Point {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}

/** The `slot`th standing place inside the footprint of open ground (a field, a reed bed), in its own turned frame, as a world point. */
export function slotPoint(b: Building, slot: number): Point {
  const lx = (slot % b.w) - (b.w - 1) / 2;
  const ly = (Math.floor(slot / b.w) % b.h) - (b.h - 1) / 2;
  return localToWorld(b, lx, ly);
}

/** Where this villager stands at a construction site, just outside it: the same spot for the walk, the view and the building work. */
export function buildSpot(
  world: { map: GameMap; buildings: readonly Building[]; plots: readonly Plot[] },
  site: Building | Plot,
  villagerId: number,
): Point {
  if ('kind' in site) return edgeSpot(world, site, villagerId);
  // Round a plot, the neighbouring plots are in the way too.
  const others = world.plots.filter((p) => p.id !== site.id);
  return edgeSpot({ map: world.map, buildings: [...world.buildings, ...(others as unknown as Building[])] }, site, villagerId);
}
