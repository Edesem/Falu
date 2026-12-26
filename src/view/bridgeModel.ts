import * as THREE from 'three';
import { deckCrossing, deckProfile, deckSpan } from '../sim/crossings';
import { localToWorld } from '../sim/geom';
import type { Building } from '../sim/map';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { box, cyl, mat, part } from './materials';

/** How far apart a bridge's piers stand, and how far they are driven into the bed. */
const PIER_EVERY = 1.7;
const PIER_FOOT = 0.25;
/** How long a plank is along the bridge, with the gap after it. */
const PLANK_EVERY = 0.18;

/** The bridge of a picture (the ghost, the build menu), which has no river under it: how far it arches over its level ends, and how deep its piers go under them. */
export const BRIDGE_PICTURE = { rise: 0.35, depth: 0.9 };

/** When each part goes up, as shares of the work: the piers first, then the beams over them, the planks and at last the rails. */
const STAGES = { piers: [0, 0.35], beams: [0.35, 0.5], planks: [0.5, 0.85], rails: [0.85, 1] } as const;

/** How the deck and the bed run under a bridge, by how far along it (and across it), over the group's own height. */
interface Lie {
  span: number;
  /** The length over the water, which is where the piers stand. */
  length: number;
  deck: (along: number) => number;
  bed: (along: number, across: number) => number;
}

/** Where a standing bridge (or its site) lies on the land; the group is put at the river's height. */
function lieOf(s: GameState, b: Building): Lie & { level: number } {
  const c = deckCrossing(s.map, b);
  const deck = deckProfile(s.map, c);
  return {
    level: c.level,
    span: deckSpan(c),
    length: c.length,
    deck: (along) => deck(along) - c.level,
    bed: (along, across) => terrainHeight(s.map, ...localToWorld(b, along, across)) - c.level,
  };
}

function pictureLie(b: Building): Lie {
  const { rise, depth } = BRIDGE_PICTURE;
  return { span: b.w, length: b.w * 0.8, deck: (along) => rise * (1 - (2 * along / b.w) ** 2) + 0.05, bed: () => PIER_FOOT - depth };
}

/**
 * A plank bridge from bank to bank, humped over the water, with rails along it and piers down to the bed; as long and wide
 * as the building's box. A site shows as much of it as has been built, out from the end nearest the village.
 */
export function buildBridge(g: THREE.Group, s: GameState, b: Building): void {
  let lie: Lie;
  if (b.id < 0) lie = pictureLie(b);
  else {
    const real = lieOf(s, b);
    g.position.y = real.level;
    lie = real;
  }
  const { span, length, deck, bed } = lie;
  const f = b.done ? 1 : b.progress / b.required;
  /** Whether part `i` of `n` in a stage is up yet. */
  const up = (stage: keyof typeof STAGES, i: number, n: number) => {
    const [from, to] = STAGES[stage];
    return b.done || f >= from + ((to - from) * (i + 1)) / (n + 1);
  };
  const hall = s.buildings.find((o) => o.kind === 'villageHall');
  const far = (side: 1 | -1) => Math.hypot(b.x + Math.cos(b.rot) * side - (hall?.x ?? 0), b.y + Math.sin(b.rot) * side - (hall?.y ?? 0));
  /** The end the work starts from: everything is counted from there. */
  const near = far(1) < far(-1) ? 1 : -1;
  const from = (along: number) => -near * along;

  const planks = mat('#8a6a45', { map: 'planks' });
  const wood = mat('#5a4030');
  const inside = (along: number, by: number) => Math.max(by - span / 2, Math.min(span / 2 - by, along));
  const slope = (along: number) => Math.atan2(deck(along + 0.1) - deck(along - 0.1), 0.2);
  /** A unit box stretched to size, so bridges of every length share one shape. */
  const beam = (name: string, material: THREE.Material, [w, h, d]: [number, number, number], x: number, y: number, z: number, tilt = 0) => {
    const m = part(g, box(1, 1, 1), material, x, y, z, [0, 0, tilt]);
    m.scale.set(w, h, d);
    m.name = name;
  };

  // Pairs of piers with a cross-tie, standing on the bed.
  const pairs = Math.max(1, Math.floor(length / PIER_EVERY));
  for (let i = 0; i < pairs; i++) {
    if (!up('piers', i, pairs)) break;
    const along = from((i - (pairs - 1) / 2) * (length / pairs));
    const top = deck(along) - 0.08;
    for (const side of [-1, 1]) {
      const z = side * (b.h / 2 - 0.1);
      const foot = bed(along, z) - PIER_FOOT;
      const pier = part(g, cyl(0.06, 0.075, 1, 7), wood, along, (top + foot) / 2, z);
      pier.scale.y = top - foot;
      pier.name = 'pier';
    }
    beam('tie', wood, [0.08, 0.08, b.h], along, top - 0.06, 0);
  }

  // Beams under the deck and rails over it, in short lengths that follow the hump.
  const pieces = Math.max(4, Math.round(span / 0.8));
  const piece = span / pieces;
  for (let i = 0; i < pieces; i++) {
    const [a, z] = [deck(from(-span / 2 + i * piece)), deck(from(-span / 2 + (i + 1) * piece))];
    const x = from(-span / 2 + (i + 0.5) * piece);
    const tilt = Math.atan2((z - a) * -near, piece);
    for (const side of [-1, 1]) {
      if (up('beams', i, pieces)) beam('beam', wood, [piece + 0.04, 0.09, 0.09], x, (a + z) / 2 - 0.1, side * (b.h / 2 - 0.08), tilt);
      if (up('rails', i, pieces)) beam('rail', wood, [piece + 0.04, 0.035, 0.045], x, (a + z) / 2 + 0.27, side * (b.h / 2 - 0.02), tilt);
    }
  }
  for (let i = 0; i <= pieces; i++) {
    if (!up('rails', i, pieces + 1)) break;
    const along = inside(from(-span / 2 + i * piece), 0.05);
    for (const side of [-1, 1]) beam('post', wood, [0.05, 0.3, 0.05], along, deck(along) + 0.13, side * (b.h / 2 - 0.02));
  }

  const count = Math.ceil(span / PLANK_EVERY);
  for (let i = 0; i < count; i++) {
    if (!up('planks', i, count)) break;
    const along = from((i - (count - 1) / 2) * (span / count));
    beam('plank', planks, [0.17, 0.05, b.h], along, deck(along) - 0.03, 0, slope(inside(along, 0.1)));
  }

  if (b.done) return;
  // The site: a stake at each corner of the deck, and the timber still to go up, stacked on the bank the work starts from.
  for (const along of [-span / 2, span / 2]) for (const side of [-1, 1]) beam('stake', mat('#c8b28a'), [0.03, 0.3, 0.03], along, bed(along, (side * b.h) / 2) + 0.12, (side * b.h) / 2);
  const left = Math.ceil((1 - f) * 5);
  const at = near * (span / 2 + 0.25);
  for (let i = 0; i < left; i++) part(g, cyl(0.05, 0.05, 1, 6), mat('#9a7048'), at + near * (i % 3) * 0.1 + (i > 2 ? near * 0.05 : 0), bed(at, 0) + 0.05 + (i > 2 ? 0.085 : 0), 0, [Math.PI / 2, 0, 0]);
}
