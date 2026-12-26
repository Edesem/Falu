/** Draws the found neighbouring villages (laid out in `sim/neighbourLayout.ts`), each merged into a few meshes of its own. */
import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { obbCorners, type Obb } from '../sim/geom';
import type { Building, BuildingKind } from '../sim/map';
import { foundLayouts, PROP_SIZES, type PropKind, type VillageLayout, type VillagePiece } from '../sim/neighbourLayout';
import type { SignStyle } from '../sim/progression';
import { neighbourStyle } from '../sim/regionalStyles';
import type { GameState, Neighbour, NeighbourSize } from '../sim/state';
import { solidBox } from '../sim/solid';
import { terrainHeight } from '../sim/terrain';
import { buildingModelUnmerged, decorationGround, fenceRun, type BuildingLook } from './buildings';
import { disposeInstances, ownShapes } from './disposeInstances';
import { fenceEdges } from './fences';
import { box, mat } from './materials';
import { mergeStatic } from './mergeStatic';
import { treeLibraryLoaded } from './plantedTrees';
import type { RedrawQueue } from './redrawQueue';
import { freeze } from './staticMatrix';
import { buildVillageSign } from './villageSign';
import { churchyard, gardenBed, villageProp } from './villageProps';

/** Smoke is drawn puff by puff, so only a few chimneys of a village smoke. */
const SMOKING = 3;
const SIGNS: Record<NeighbourSize, SignStyle> = { small: 'board', middling: 'carved', large: 'painted' };
/** Dug or planted ground: a step in the land under it is earth, not masonry. */
const EARTHY = new Set<string>(['field', 'orchard', 'vineyard', 'goosePen', 'clayPit', 'quarry', 'sheepfold', 'flowerBed']);

interface Drawn {
  key: string;
  group: THREE.Group;
  chimneys: THREE.Vector3[];
}

export class NeighbourScenes {
  readonly group = new THREE.Group();
  /** Where the smoke rises from. */
  chimneys: THREE.Vector3[] = [];
  private drawn = new Map<number, Drawn>();

  /** Brings the villages up to date, redrawing only those that changed: the ones drawn already when `redraws` gives them their turn. */
  update(s: GameState, season: Season, redraws?: RedrawQueue): void {
    const found = foundLayouts(s);
    const present = new Set(found.map((f) => f.index));
    for (const [index, old] of this.drawn) if (!present.has(index)) this.drop(index, old);
    for (const { index, neighbour: n, layout } of found) {
      // Its corners tell of a site levelled at its edge; models that load later redraw it.
      const ground = [...layout.plots, ...layout.pieces].map((p) => terrainHeight(s.map, p.x, p.y).toFixed(3)).join();
      const key = [season, n.name, n.culture, n.size, n.specialty, n.x, n.y, n.radius, treeLibraryLoaded(), ground].join('|');
      const old = this.drawn.get(index);
      if (old?.key === key) continue;
      const redraw = () => {
        if (old) this.drop(index, old);
        const fresh = { key, ...drawVillage(s, n, layout, season) };
        this.drawn.set(index, fresh);
        this.group.add(fresh.group);
      };
      if (redraws) redraws.draw(`village ${index}`, !!old, redraw);
      else redraw();
    }
    this.chimneys = [...this.drawn.values()].flatMap((d) => d.chimneys);
  }

  private drop(index: number, old: Drawn): void {
    this.group.remove(old.group);
    disposeInstances(old.group);
    this.drawn.delete(index);
  }
}

function drawVillage(s: GameState, n: Neighbour, layout: VillageLayout, season: Season): Omit<Drawn, 'key'> {
  const group = new THREE.Group();
  const chimneys: THREE.Vector3[] = [];
  const yard = layout.pieces.find((p) => p.kind === 'churchyard');
  for (const p of layout.pieces) {
    // The church stands on its yard's level.
    const ground = yard && isIn(p, yard) ? yard : p;
    const model = draw(s, n, p, ground, season);
    group.add(model);
    const smoke = model.userData.smoke as THREE.Vector3 | undefined;
    if (smoke && chimneys.length < SMOKING) {
      model.updateMatrixWorld(true);
      chimneys.push(model.localToWorld(smoke.clone()));
    }
  }
  const boxes = [...layout.plots, ...layout.fenced.map((o, i) => ({ ...o, id: -i - 1, pathId: 0 }))];
  group.add(fenceRun(s.map, fenceEdges(boxes), season === 'winter'));
  mergeStatic(group);
  ownShapes(group);
  return { group: freeze(group), chimneys };
}

const isIn = (p: Obb, o: Obb) => p !== o && Math.hypot(p.x - o.x, p.y - o.y) < 0.01;

/** The height a piece stands at: the highest ground under `on`, or under the walls of a house, which reach past its box. */
export const pieceStandsAt = (map: GameState['map'], p: VillagePiece, on: Obb): number => decorationGround(map, p.kind === 'house' ? solidBox({ ...p, kind: 'house' }) : on).high;

/** One piece, standing on the highest ground under `on`, with a footing down to the lowest. */
function draw(s: GameState, n: Neighbour, p: VillagePiece, on: Obb, season: Season): THREE.Group {
  const isBed = p.kind === 'flowerBed';
  const isProp = isBed || p.kind in PROP_SIZES;
  const { low } = decorationGround(s.map, on);
  const high = pieceStandsAt(s.map, p, on);
  const model = isBed ? gardenBed(p.id, season) : isProp ? villageProp(p.kind as PropKind, p.id, season) : p.kind === 'churchyard' ? churchyard(p.w, p.h, n.culture, season) : p.kind === 'villageSign' ? buildVillageSign(n.name, SIGNS[n.size]) : building(s, n, p, season, high);
  delete model.userData.buildingId;
  model.position.set(p.x, isProp ? Math.min(...obbCorners(p).map(([x, y]) => terrainHeight(s.map, x, y)), terrainHeight(s.map, p.x, p.y)) : high, p.y);
  // The sim turns from x towards y, three.js the other way round.
  model.rotation.set(0, -p.rot, 0);
  // The scale is the building's own, so its footing is measured in it.
  const k = model.scale.x;
  const drop = Math.ceil((high - low) / 0.02) * 0.02;
  // A house's own foundation reaches down as far as it has to.
  if (!isProp && on === p && p.kind !== 'villageSign' && p.kind !== 'house' && drop > 0.02) {
    const colour = EARTHY.has(p.kind) ? mat(season === 'winter' ? '#dfe3e6' : '#7d6a45') : mat('#8d857a', { map: 'stone' });
    const footing = new THREE.Mesh(box(+(p.w / k).toFixed(3), +(drop / k).toFixed(3), +(p.h / k).toFixed(3)), colour);
    footing.position.y = -drop / k / 2 - 0.004;
    footing.castShadow = footing.receiveShadow = true;
    model.add(footing);
  }
  return model;
}

function building(s: GameState, n: Neighbour, p: VillagePiece, season: Season, standsAt: number): THREE.Group {
  const b: Building = { id: p.id, kind: p.kind as BuildingKind, x: p.x, y: p.y, rot: p.rot, w: p.w, h: p.h, done: true, progress: 1, required: 1, house: p.house, plotWidth: p.plotWidth };
  const look: BuildingLook = {
    season,
    inhabited: true,
    festive: false,
    home: { culture: n.culture, style: n.culture === 'hungarian' ? neighbourStyle(s, n) : undefined },
    decor: p.decor?.length ? { culture: n.culture, kinds: p.decor } : undefined,
    stitchers: n.culture,
    standsAt,
    plotDepth: p.plotDepth,
  };
  return buildingModelUnmerged(s, b, look);
}
