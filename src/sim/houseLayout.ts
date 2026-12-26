import balance from './balance.json';
import type { Building } from './map';

const L = balance.house.layout;

/** Where the plot's street fence runs, measured from the middle of a house's footprint (which stands at the front of the plot). */
export const PLOT_FRONT = -balance.buildings.house.size[1] / 2;

/**
 * How a house stands on its plot, in the house's own frame: x along the street, z from the street back. It stands back from
 * the fence and to one side, so the gate opens on the yard beside it. The walls people walk round, the door they go in by
 * and the drawing all come from here.
 */
export interface HouseLayout {
  /** Half the width of its plot. */
  half: number;
  /** Which side of the house its yard, door and gate are on. */
  side: 1 | -1;
  /** The middle of the walls (x), without the porch. */
  centre: number;
  /** Where the street wall stands (z). */
  front: number;
  width: number;
  length: number;
  /** How far the porch reaches out from the yard wall; 0 without one. */
  porch: number;
  /** The middle of the yard door (z) and of the gate (x). */
  door: number;
  gate: number;
}

/** A number from 0 to 1 that stays with the place a house stands on: building on to it, or loading the game, changes nothing. */
export function houseDice(b: Pick<Building, 'x' | 'y'>, salt: number): number {
  let h = Math.imul(Math.round(b.x * 100) + 1, 0x9e3779b1) ^ Math.imul(Math.round(b.y * 100) + 1, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const between = ([a, b]: number[], t: number) => +(a + (b - a) * t).toFixed(3);

export function houseLayout(b: Pick<Building, 'x' | 'y' | 'house' | 'plotWidth'>): HouseLayout {
  const size = L[b.house?.size === 'large' ? 'large' : 'small'];
  const side = houseDice(b, 1) < 0.5 ? -1 : 1;
  const width = between(size.width, houseDice(b, 2));
  const length = between(size.length, houseDice(b, 3));
  const front = between(size.front, houseDice(b, 4));
  const half = (b.plotWidth ?? L.oldPlotWidth) / 2;
  // On a wide plot some houses hug the neighbour's fence and others leave a strip behind them.
  const strip = Math.max(0, half * 2 - L.oldPlotWidth) * 0.5 * houseDice(b, 6);
  return {
    half,
    side,
    centre: +(side * (-half + L.fenceGap + strip + width / 2)).toFixed(3),
    front,
    width,
    length,
    porch: b.house?.porch ? L.porch : 0,
    door: +(front + length * between(size.door, houseDice(b, 5))).toFixed(3),
    gate: +(side * (half - L.gateFromFence)).toFixed(3),
  };
}
