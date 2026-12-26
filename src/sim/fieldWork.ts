/**
 * The player's work on fields: drawing new ones and additions, cutting parts away and removing them. The plans say what
 * a drawing would do without doing it, so the preview and the command always agree.
 */
import balance from './balance.json';
import { canAfford, cancelSite, clearBareBushes, cutOffProblem, reedWaterProblem, restoreCleared, shapeSiteProblem } from './building';
import { fieldArea, fieldBuildPoints, fieldMoving, fieldPaid, fieldPlaces, fieldPrice, plotPlaces } from './fields';
import { boxRound, cutShape, edgeGap, furrowDirection, ringsOf, isDrawn, joinShapes, placesFor, DRAWN_JOBS, DRAWN_NAMES, standardArea, shapeArea, shapeProblem, tidyShape, type Shape } from './fieldShape';
import { obbCorners, type Obb, type Pt } from './geom';
import type { Building, DrawnKind } from './map';
import { endOrdersInside, endTask, idleSurplusWorkers } from './orders';
import { RESOURCES, type GameState, type Resources } from './state';
import { lockProblem } from './unlocks';

const F = balance.fields;
const REFUND = balance.placement.cancelRefund;
/** Less ground than this is rounding, not a cut. */
const NOTHING = 0.01;

const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const metres = (area: number) => Math.ceil(area * 25);
const an = (name: string) => `${name === 'orchard' ? 'an' : 'a'} ${name}`;
const WHAT = 'That shape cannot be worked out. Try drawing it a little differently';
const fieldsOf = (s: GameState, kind: DrawnKind) => s.buildings.filter((b) => b.kind === kind);


/** The drawn outline, rounded and tidied, or why it is none. */
function drawn(points: readonly Pt[], minArea: number, name: string): Shape | string {
  const ring = points.map((p): Pt => [round3(p[0]), round3(p[1])]);
  const problem = shapeProblem(ring, minArea, name);
  if (problem) return problem;
  const shape = tidyShape([ring]);
  return shape.length ? shape : `Too small for ${an(name)}`;
}

export interface FieldPiece {
  rings: Shape;
  box: Obb;
  area: number;
  cost: Partial<Resources>;
}

export type FieldPlan =
  | { problem: string }
  | {
      /** The new ground, one construction site for each. */
      pieces: FieldPiece[];
      cost: Partial<Resources>;
      /** The new ground, in square units. */
      area: number;
      /** The field it makes, with what it adds to. */
      total: { area: number; places: number };
      joins: boolean;
    };

/** What drawing this outline would make: the part of it that is not a field yet, if the ground will take it. */
export function planField(state: GameState, points: readonly Pt[], kind: DrawnKind = 'field'): FieldPlan {
  const locked = lockProblem(state, kind);
  if (locked) return { problem: locked };
  const name = DRAWN_NAMES[kind];
  const shape = drawn(points, NOTHING, name);
  if (typeof shape === 'string') return { problem: shape };
  const fields = fieldsOf(state, kind);
  const rest = cutShape(shape, ...fields.filter((b) => edgeGap(shape, ringsOf(b)) <= F.joinReach || overlaps(shape, b)).map(ringsOf));
  if (!rest) return { problem: WHAT };
  if (!rest.length) return { problem: `That is ${an(name)} already` };
  const touched = new Set<Building>();
  const pieces: FieldPiece[] = [];
  // Half a standard one.
  const minArea = standardArea(kind) / 2;
  let tooSmall = minArea;
  let besideSite = false;
  for (const rings of rest) {
    const next = fields.filter((b) => touches(rings, b));
    // A small part can only be added to a field already sown: a site beside it may yet be called off and leave it alone.
    const least = next.some((b) => b.done) ? F.minPiece : minArea;
    const area = shapeArea(rings);
    if (area < least - 1e-6) {
      tooSmall = least;
      besideSite ||= next.length > 0;
      continue;
    }
    for (const b of next) touched.add(b);
    // Its furrows run on from the field it touches, so the two read as one while it is still being sown.
    const rot = next.length ? next.reduce((a, b) => (fieldArea(b) > fieldArea(a) ? b : a)).rot : furrowDirection(rings[0]);
    pieces.push({ rings, box: boxRound(rings, rot), area, cost: fieldPrice(state, area, kind) });
  }
  if (!pieces.length) {
    if (besideSite) return { problem: `Too small to stand alone: ${kind === 'field' ? 'sow' : 'finish'} the ${name} beside it first` };
    return { problem: tooSmall === F.minPiece ? `Too small: an addition needs at least ${metres(F.minPiece)} m²` : `Too small: a new ${name} needs at least ${metres(minArea)} m²` };
  }
  for (const p of pieces) {
    // A reed bed grows from the water, or from a bed already there.
    const problem = shapeSiteProblem(state, p.rings, kind) ?? (kind === 'reedBed' && !fields.some((b) => touches(p.rings, b)) ? reedWaterProblem(state, p.rings) : null) ?? cutOffProblem(state, p.rings[0][0][0], p.rings[0][0][1]);
    if (problem) return { problem };
  }
  const cost: Partial<Resources> = {};
  for (const p of pieces) for (const r of RESOURCES) if (p.cost[r]) cost[r] = (cost[r] ?? 0) + p.cost[r]!;
  const area = pieces.reduce((t, p) => t + p.area, 0);
  const whole = area + [...touched].reduce((t, b) => t + fieldArea(b), 0);
  return { pieces, cost, area, total: { area: whole, places: placesFor(kind, whole) }, joins: touched.size > 0 };
}

/** Whether the two would make one field: they share a stretch of edge, not just a corner. */
const touches = (rings: Shape, b: Building) => edgeGap(rings, ringsOf(b)) <= F.joinReach && joinShapes(rings, ringsOf(b))?.length === 1;

/** Whether a field lies wholly inside the drawing, or the drawing wholly inside it (their edges never meeting). */
function overlaps(shape: Shape, b: Building): boolean {
  const rest = cutShape(shape, ringsOf(b));
  return !rest || Math.abs(rest.reduce((t, r) => t + shapeArea(r), 0) - shapeArea(shape)) > NOTHING;
}

/** Marks out a new field or an addition; the builders sow it. */
export function drawField(state: GameState, points: readonly Pt[], kind: DrawnKind = 'field'): string | null {
  const plan = planField(state, points, kind);
  if ('problem' in plan) return plan.problem;
  if (!canAfford(state, plan.cost)) return 'Not enough materials';
  for (const r of RESOURCES) state.resources[r] -= plan.cost[r] ?? 0;
  for (const piece of plan.pieces) {
    const b: Building = {
      id: state.nextId++,
      kind,
      ...piece.box,
      shape: piece.rings,
      required: fieldBuildPoints(piece.area, kind),
      progress: 0,
      done: false,
      paid: piece.cost,
    };
    state.buildings.push(b);
    const cleared = clearBareBushes(state, b);
    if (cleared.length) b.cleared = cleared;
    endOrdersInside(state, b, `the new ${DRAWN_NAMES[kind]}`);
  }
  return null;
}

export type CutPlan =
  | { problem: string }
  | {
      /** Each field under the drawing, and what is left of it, the largest part first. */
      cuts: { field: Building; kept: Shape[] }[];
      /** The ground that goes, in square units. */
      area: number;
      refund: Partial<Resources>;
      /** How many farmers would be left with no place. */
      idle: number;
    };

/** What cutting this outline out of the fields would take, and give back. */
export function planCut(state: GameState, points: readonly Pt[], kind: DrawnKind = 'field'): CutPlan {
  const name = DRAWN_NAMES[kind];
  const tool = drawn(points, NOTHING, name);
  if (typeof tool === 'string') return { problem: tool };
  const cuts: { field: Building; kept: Shape[] }[] = [];
  const refund: Partial<Resources> = {};
  let area = 0;
  const before = plotPlaces(state, kind);
  let places = before;
  for (const field of fieldsOf(state, kind)) {
    const whole = fieldArea(field);
    const rest = cutShape(ringsOf(field), tool);
    if (!rest) return { problem: WHAT };
    const kept = rest.filter((r) => shapeArea(r) >= F.minPiece).sort((a, b) => shapeArea(b) - shapeArea(a));
    const gone = whole - kept.reduce((t, r) => t + shapeArea(r), 0);
    if (gone < NOTHING) continue;
    if (fieldMoving(field)) return { problem: 'Wait until the move is done' };
    cuts.push({ field, kept });
    area += gone;
    const paid = fieldPaid(state, field);
    for (const r of RESOURCES) if (paid[r]) refund[r] = (refund[r] ?? 0) + Math.floor(((paid[r]! * gone) / whole) * REFUND + 1e-6);
    if (field.done) places += kept.reduce((t, shape) => t + fieldPlaces({ ...field, shape }), 0) - fieldPlaces(field);
  }
  if (!cuts.length) return { problem: `There is no ${name} there` };
  const workers = state.villagers.filter((v) => v.job === DRAWN_JOBS[kind]).length;
  return { cuts, area, refund, idle: places < before ? Math.max(0, workers - places) : 0 };
}

/** Takes a drawn shape out of every field under it. Ground is given up at once, and part of the wood comes back. */
export function cutField(state: GameState, points: readonly Pt[], kind: DrawnKind = 'field'): string | null {
  const plan = planCut(state, points, kind);
  if ('problem' in plan) return plan.problem;
  for (const r of RESOURCES) state.resources[r] += plan.refund[r] ?? 0;
  for (const { field, kept } of plan.cuts) {
    if (!kept.length) {
      drop(state, field);
      continue;
    }
    const whole = fieldArea(field);
    const paid = fieldPaid(state, field);
    const { required, progress } = field;
    const parts = kept.map((shape, i) => {
      const share = shapeArea(shape) / whole;
      const left: Partial<Resources> = {};
      for (const r of RESOURCES) if (paid[r]) left[r] = round3(paid[r]! * share);
      const part: Building = i === 0 ? field : { ...field, id: state.nextId++, cleared: undefined, crew: field.crew && { ...field.crew } };
      Object.assign(part, boxRound(shape, field.rot), { shape, paid: left, required: required * share, progress: progress * share });
      return part;
    });
    state.buildings.push(...parts.slice(1));
    keepPads(state, field, parts);
  }
  idleSurplusWorkers(state, kind);
  return null;
}

/** Takes a whole field away, or calls off its site. */
export function removeField(state: GameState, buildingId: number): string | null {
  const b = state.buildings.find((o) => o.id === buildingId);
  if (!b || !isDrawn(b.kind)) return 'There is no field there';
  const kind = b.kind;
  if (fieldMoving(b)) return 'Wait until the move is done';
  if (!b.done) return cancelSite(state, buildingId);
  const paid = fieldPaid(state, b);
  for (const r of RESOURCES) state.resources[r] += Math.floor((paid[r] ?? 0) * REFUND);
  drop(state, b);
  idleSurplusWorkers(state, kind);
  return null;
}

/** The level ground under a placed field stays only where one of its parts still covers all of it. */
function keepPads(state: GameState, field: Building, parts: Building[]): void {
  state.map.pads = state.map.pads.filter((pad) => {
    if (pad.ownerId !== field.id) return true;
    const under = parts.find((b) => cutShape([obbCorners(pad)], ringsOf(b))?.length === 0);
    if (under) pad.ownerId = under.id;
    return !!under;
  });
}

/** A field that is gone: whoever was sent to sow it is let go, and its level ground goes with it. */
function drop(state: GameState, b: Building): void {
  for (const v of state.villagers) if (v.task?.type === 'build' && v.task.buildingId === b.id) endTask(state, v);
  state.buildings = state.buildings.filter((o) => o !== b);
  state.map.pads = state.map.pads.filter((p) => p.ownerId !== b.id);
  restoreCleared(state, b);
}
