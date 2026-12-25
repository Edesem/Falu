/**
 * The small scene of a found neighbouring village: a church of its people and a few houses round an open green, drawn from
 * the same models as your own. It is scenery only: nothing of it is in the game state, and nothing bumps into it.
 */
import balance from '../sim/balance.json';
import { buildingObb } from '../sim/building';
import { obbOverlap } from '../sim/geom';
import { BUILDING_SPECS, type Building, type BuildingKind } from '../sim/map';
import { neighbourStyle, textHash } from '../sim/regionalStyles';
import type { GameState, Neighbour, NeighbourSize } from '../sim/state';
import { inRegion, inWater } from '../sim/world';
import type { BuildingLook } from './buildings';

export interface ScenePiece {
  building: Building;
  look: Omit<BuildingLook, 'season'>;
}

const R = balance.neighbours.radius;
const HOUSES: Record<NeighbourSize, number> = { small: 3, middling: 4, large: 6 };
/** Where houses stand, as degrees round the green from east towards south; the church takes the north. */
const SPOTS = [90, 0, 180, 45, 135, -40];
const HOUSE_RING = 1.9;
/** And smaller than your own, so the porch at the back stays on the village's ground. */
const HOUSE_DRAWN = 0.8;
const SHUTTERS = ['#3b6ea5', '#3f7a4a', '#8a3b32'];

/** A church is drawn smaller than your own, so it leaves room for the houses. */
const churchScale = (kind: BuildingKind) => Math.min(0.7, 2.4 / BUILDING_SPECS[kind].size[1]);

function piece(id: number, kind: BuildingKind, x: number, y: number, rot: number, w: number, h: number): Building {
  return { id, kind, x, y, rot, w, h, done: true, progress: 1, required: 1 } as Building;
}

/** The church and houses of the neighbour at `index`, the church first. */
export function neighbourScene(s: GameState, index: number): ScenePiece[] {
  const n: Neighbour = s.neighbours[index];
  const seed = textHash(n.name);
  const churches = balance.cultures.identityChurches[n.culture] as BuildingKind[];
  const kind = churches[seed % churches.length];
  const scale = churchScale(kind);
  const [cw, ch] = BUILDING_SPECS[kind].size;
  // Negative ids, so none is taken for a building of yours.
  const id = (k: number) => -(100 * (index + 1) + k);
  const home = { culture: n.culture, style: n.culture === 'hungarian' ? neighbourStyle(s, n) : undefined };

  /** Whether the whole footprint is on dry land: its corners, sides and middle. */
  const dry = (b: Building) => {
    const o = buildingObb(b);
    const [c, sin] = [Math.cos(o.rot), Math.sin(o.rot)];
    const steps = [-0.5, -0.25, 0, 0.25, 0.5];
    return steps.every((fx) =>
      steps.every((fy) => {
        const x = o.x + fx * o.w * c - fy * o.h * sin;
        const y = o.y + fx * o.w * sin + fy * o.h * c;
        return !inWater(s.map, x, y) && !inRegion(s.map, 'clay', x, y);
      }),
    );
  };
  // The church takes the north side, or the next dry one when water runs under it.
  const reach = R - 0.15 - (ch * scale) / 2;
  const sides = [-90, 180, 0, 90].map((degrees) => {
    const a = (degrees * Math.PI) / 180;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    return piece(id(0), kind, n.x + dx * reach, n.y + dy * reach, -Math.atan2(-dx, -dy), cw * scale, ch * scale);
  });
  const church = sides.find(dry) ?? sides[0];
  const pieces: ScenePiece[] = [{ building: church, look: { inhabited: true, festive: false } }];
  SPOTS.slice(0, HOUSES[n.size]).forEach((degrees, k) => {
    const a = (degrees * Math.PI) / 180;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const [w, h] = BUILDING_SPECS.house.size;
    // The front (+z of the model) faces the green.
    const house = piece(id(k + 1), 'house', n.x + dx * HOUSE_RING, n.y + dy * HOUSE_RING, -Math.atan2(-dx, -dy), w * HOUSE_DRAWN, h * HOUSE_DRAWN);
    house.house = { size: 'small', roof: (seed + k) % 3 === 0 ? 'shingle' : 'thatch', porch: (seed + k) % 2 === 0, shutters: SHUTTERS[(seed + k) % SHUTTERS.length] };
    if (dry(house) && !obbOverlap(buildingObb(house), buildingObb(church), 0)) pieces.push({ building: house, look: { inhabited: true, festive: false, home } });
  });
  return pieces;
}

/** Every building of every found neighbour. */
export function neighbourBuildings(s: GameState): ScenePiece[] {
  return s.neighbours.flatMap((n, i) => (n.foundOn === undefined || n.x < 0 ? [] : neighbourScene(s, i)));
}
