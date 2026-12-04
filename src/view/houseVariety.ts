import { hash2 } from './noise';

/** Small per-house differences so a street of houses does not look stamped out. */
export interface HouseVariety {
  /** Scale of the house length. */
  length: number;
  /** Scale of the roof's rise. */
  pitch: number;
  /** Chimney position along the ridge, -1 (front) to 1 (back). */
  chimney: number;
  /** Whitewash shade of the walls. */
  wall: string;
  /** Brightness of the roof covering. */
  roofTint: number;
  flowerBox: boolean;
  well: boolean;
  woodpile: boolean;
  /** A carved sun-board on the street gable. */
  beam: boolean;
}

const WALLS = ['#f7f3ea', '#f3ecdc', '#eef1ee', '#f6ead3', '#ecf0f4', '#f8f1e4'];

/** The variety of house `id` on the map grown from `mapSeed`, so the same id looks different in another game. */
export function houseVariety(id: number, mapSeed = 0): HouseVariety {
  const r = (k: number) => hash2(id, k + mapSeed * 31, 77);
  return {
    length: 0.92 + r(1) * 0.16,
    pitch: 0.88 + r(2) * 0.27,
    chimney: r(3) * 2 - 1,
    wall: WALLS[Math.floor(r(4) * WALLS.length)],
    roofTint: 0.85 + r(5) * 0.25,
    flowerBox: r(6) < 0.5,
    well: r(7) < 0.35,
    woodpile: r(8) < 0.5,
    beam: r(9) < 0.5,
  };
}
