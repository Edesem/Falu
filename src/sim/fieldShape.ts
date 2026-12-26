/**
 * The geometry of a field drawn in any shape: its area, what lies inside it, and joining and cutting outlines.
 * Pure: a shape is a list of rings in world units, the outer ring first and then any holes. 1 unit is 5 m.
 */
import polygonClipping from 'polygon-clipping';
import balance from './balance.json';
import { closestOnSegment, obbCircleOverlap, obbCorners, obbOverlap, obbPointDistance, pointInObb, polygonArea, type Obb, type Pt } from './geom';
import type { Building, BuildingKind, DrawnKind } from './map';

export type Shape = Pt[][];

const F = balance.fields;

/** Corners this close to the line through their neighbours say nothing about the outline. */
const IN_LINE = 0.002;
/** A ring smaller than this is left over from rounding. */
const SLIVER = 0.01;

const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const roundPt = (p: Pt): Pt => [round3(p[0]), round3(p[1])];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

type Boxed = Pick<Building, 'x' | 'y' | 'rot' | 'w' | 'h' | 'shape'> & Partial<Pick<Building, 'kind'>>;

/** A field's outline: its own shape, or the four corners of its box. */
export function ringsOf(b: Boxed): Shape {
  return b.shape ?? [obbCorners(b)];
}

/** The work each drawn kind gives. */
export const DRAWN_JOBS = { field: 'farmer', vineyard: 'vintner', orchard: 'fruitGrower', reedBed: 'reedCutter' } as const satisfies Record<DrawnKind, string>;

/** What each drawn kind is called in a refusal or a question. */
export const DRAWN_NAMES: Record<DrawnKind, string> = { field: 'field', vineyard: 'vineyard', orchard: 'orchard', reedBed: 'reed bed' };

export const isDrawn = (kind: BuildingKind): kind is DrawnKind => kind in DRAWN_JOBS;

/** The ground of the plain square one of a kind, in square units. */
export const standardArea = (kind: DrawnKind): number => balance.buildings[kind].size[0] * balance.buildings[kind].size[1];

/** The ground one worker needs for a full day's work. */
export const areaPerWorker = (kind: DrawnKind): number => standardArea(kind) / (balance.buildings[kind].jobs as Record<string, number>)[DRAWN_JOBS[kind]];

export const STANDARD_AREA = standardArea('field');
export const AREA_PER_FARMER = areaPerWorker('field');

export const fieldArea = (b: Boxed): number => shapeArea(ringsOf(b));

/** How many workers this much ground takes: one for every share of it, to the nearest, and at least one. */
export const placesFor = (kind: DrawnKind, area: number): number => Math.max(1, Math.round(area / areaPerWorker(kind) + 1e-6));

export const fieldPlaces = (b: Boxed): number => placesFor(b.kind && isDrawn(b.kind) ? b.kind : 'field', fieldArea(b));

const areas = new WeakMap<Shape, number>();

/** The ground inside the outer ring, less the holes. Shapes are never edited in place, so each is measured once. */
export function shapeArea(rings: Shape): number {
  let area = areas.get(rings);
  if (area === undefined) {
    area = rings.reduce((t, ring, i) => t + (i === 0 ? 1 : -1) * Math.abs(polygonArea(ring)), 0);
    areas.set(rings, area);
  }
  return area;
}

/** Every edge of every ring. */
export function* edgesOf(rings: Shape): Generator<[Pt, Pt]> {
  for (const ring of rings) for (let i = 0; i < ring.length; i++) yield [ring[i], ring[(i + 1) % ring.length]];
}

function edgeDistance(p: Pt, rings: Shape): number {
  let best = Infinity;
  for (const [a, b] of edgesOf(rings)) best = Math.min(best, dist(p, closestOnSegment(p, a, b)));
  return best;
}

/** Whether a point is in the field: inside an odd number of rings, or on an edge. */
export function inShape(p: Pt, rings: Shape): boolean {
  let inside = false;
  for (const [a, b] of edgesOf(rings)) {
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside || edgeDistance(p, rings) < 1e-9;
}

/** The distance to the field's edge: negative inside it, positive outside (and in its holes). */
export function shapeDistance(p: Pt, rings: Shape): number {
  const d = edgeDistance(p, rings);
  return inShape(p, rings) ? -d : d;
}

/** The tight box round a shape, turned so its width runs along `rot` (the furrows). */
export function boxRound(rings: Shape, rot: number): Obb {
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const along = rings[0].map(([x, y]) => x * c + y * s);
  const across = rings[0].map(([x, y]) => -x * s + y * c);
  const [u0, u1, v0, v1] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
  const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
  const up = (n: number) => Math.ceil(n * 1000 - 1e-4) / 1000;
  const fine = (n: number) => Math.round(n * 1e6) / 1e6 + 0;
  return { x: fine(u * c - v * s), y: fine(u * s + v * c), rot, w: up(u1 - u0), h: up(v1 - v0) };
}

/** The direction of a ring's longest edge, between a quarter turn either way: the furrows run along it. */
export function furrowDirection(ring: readonly Pt[]): number {
  let best = 0;
  let angle = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = dist(a, b);
    if (length > best + 1e-6) {
      best = length;
      angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  });
  if (angle > Math.PI / 2 + 1e-9) angle -= Math.PI;
  if (angle <= -Math.PI / 2 + 1e-9) angle += Math.PI;
  return Math.round(angle * 1e6) / 1e6 + 0;
}

/** A ring without repeated corners, corners in the middle of a straight edge or spikes. */
function tidyRing(ring: readonly Pt[]): Pt[] {
  const out = ring.map(roundPt);
  for (let i = 0; out.length >= 3 && i < out.length; ) {
    const a = out[(i + out.length - 1) % out.length];
    const b = out[i];
    const c = out[(i + 1) % out.length];
    const chord = dist(a, c);
    const off = chord < IN_LINE ? 0 : Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / chord;
    if (dist(a, b) < IN_LINE || off < IN_LINE) {
      out.splice(i, 1);
      i = Math.max(0, i - 1);
    } else i++;
  }
  return out.length < 3 || Math.abs(polygonArea(out)) < SLIVER ? [] : out;
}

/** Rounded, without needless corners or slivers, the outer ring anticlockwise and the holes clockwise. Empty if nothing is left. */
export function tidyShape(rings: Shape): Shape {
  const outer = tidyRing(rings[0] ?? []);
  if (!outer.length) return [];
  const holes = rings.slice(1).map(tidyRing).filter((r) => r.length);
  const turned = (ring: Pt[], clockwise: boolean) => (polygonArea(ring) < 0 === clockwise ? ring : [...ring].reverse());
  return [turned(outer, false), ...holes.map((h) => turned(h, true))];
}

function segmentsMeet(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const side = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(c, d, a) * side(c, d, b) < 0 && side(a, b, c) * side(a, b, d) < 0;
}

function segmentDistance(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segmentsMeet(a, b, c, d)) return 0;
  return Math.min(dist(a, closestOnSegment(a, c, d)), dist(b, closestOnSegment(b, c, d)), dist(c, closestOnSegment(c, a, b)), dist(d, closestOnSegment(d, a, b)));
}

/** The distance from the segment a-b to the field (0 when it reaches into it). */
export function segmentShapeDistance(a: Pt, b: Pt, rings: Shape): number {
  if (inShape(a, rings) || inShape(b, rings)) return 0;
  let best = Infinity;
  for (const [c, d] of edgesOf(rings)) best = Math.min(best, segmentDistance(a, b, c, d));
  return best;
}

/** How far apart the edges of two shapes come. */
export function edgeGap(a: Shape, b: Shape): number {
  let best = Infinity;
  for (const [p, q] of edgesOf(a)) for (const [r, s] of edgesOf(b)) best = Math.min(best, segmentDistance(p, q, r, s));
  return best;
}

/** Whether a box comes within `gap` of the field: across its edge, inside it, or round all of it. A box in a hole is clear. */
export function boxHitsShape(o: Obb, rings: Shape, gap = 0): boolean {
  const corners = obbCorners(o);
  if (corners.some((c) => inShape(c, rings))) return true;
  if (rings.some((ring) => ring.some((p) => pointInObb(p, o) || obbPointDistance(o, p) < gap - 1e-9))) return true;
  for (const [a, b] of edgesOf(rings)) {
    for (let i = 0; i < 4; i++) if (segmentDistance(a, b, corners[i], corners[(i + 1) % 4]) < gap - 1e-9 || segmentsMeet(a, b, corners[i], corners[(i + 1) % 4])) return true;
  }
  return false;
}

/** Whether a box comes within `gap` of a building: its shape if it has one, else its box. */
export function buildingHitsBox(b: Boxed, o: Obb, gap = 0): boolean {
  return b.shape ? boxHitsShape(o, b.shape, gap) : obbOverlap(o, b, gap);
}

/** Whether a circle reaches into a building's ground. */
export function buildingHitsCircle(b: Boxed, p: Pt, r: number): boolean {
  return b.shape ? shapeDistance(p, b.shape) <= r : obbCircleOverlap(b, p, r);
}

/** The distance from a point to a building's ground (0 on it). */
export function buildingDistance(b: Boxed, p: Pt): number {
  return b.shape ? Math.max(0, shapeDistance(p, b.shape)) : obbPointDistance(b, p);
}

/** Points along the edges and across the inside of a shape, no more than `step` apart. */
export function* shapeSamples(rings: Shape, step: number): Generator<Pt> {
  for (const [a, b] of edgesOf(rings)) {
    const n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let i = 0; i < n; i++) yield [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
  }
  const xs = rings[0].map((p) => p[0]);
  const ys = rings[0].map((p) => p[1]);
  for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step)
    for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) if (inShape([x, y], rings)) yield [x, y];
}

/** Why a drawn outline is no field, or null. */
export function shapeProblem(points: readonly Pt[], minArea: number = F.minPiece, name = 'field'): string | null {
  const ring = points.filter((p, i) => dist(p, points[(i + 1) % points.length]) >= IN_LINE);
  const one = `${name === 'orchard' ? 'an' : 'a'} ${name}`;
  if (ring.length < 3) return `${one[0].toUpperCase()}${one.slice(1)} needs at least three corners`;
  if (ring.length > F.maxCorners) return 'That has too many corners';
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if ((j + 1) % n === i) continue; // next to each other round the ring
      if (segmentDistance(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n]) < IN_LINE) return `The edges of ${one} cannot cross`;
    }
  }
  return Math.abs(polygonArea(ring)) < minArea ? `Too small for ${one}` : null;
}

/**
 * Makes two shapes agree where they nearly touch, so that shared borders dissolve completely: a corner of `other` within
 * `weld` of a corner or an edge of `base` moves onto it, and each gets the corners of the other that lie on its edges.
 * `base` never moves.
 */
function weld(base: Shape, other: Shape): [Shape, Shape] {
  const corners = base.flat();
  const moved = other.map((ring) =>
    ring.map((p): Pt => {
      const corner = corners.find((c) => dist(c, p) <= F.weld);
      if (corner) return corner;
      for (const [a, b] of edgesOf(base)) {
        const q = closestOnSegment(p, a, b);
        if (dist(p, q) <= F.weld) return roundPt(q);
      }
      return p;
    }),
  );
  const insert = (into: Shape, from: Pt[]): Shape =>
    into.map((ring) =>
      ring.flatMap((a, i) => {
        const b = ring[(i + 1) % ring.length];
        const on = from
          .filter((p) => dist(p, a) > IN_LINE && dist(p, b) > IN_LINE && dist(p, closestOnSegment(p, a, b)) <= F.weld)
          .sort((p, q) => dist(a, p) - dist(a, q));
        return [a, ...on];
      }),
    );
  const welded = insert(base, moved.flat());
  return [welded, insert(moved, welded.flat())];
}

/** Welds each shape to all before it. */
function weldAll(shapes: readonly Shape[]): Shape[] {
  const out = shapes.map((s) => s.map((ring) => ring.map(roundPt)));
  for (let j = 1; j < out.length; j++) for (let i = 0; i < j; i++) [out[i], out[j]] = weld(out[i], out[j]);
  return out;
}

const tidied = (polygons: polygonClipping.MultiPolygon): Shape[] => polygons.map((p) => tidyShape(p as Shape)).filter((s) => s.length);

/** Everything the shapes cover, as separate shapes. Null if they cannot be worked out. */
export function joinShapes(first: Shape, ...others: Shape[]): Shape[] | null {
  const [a, ...rest] = weldAll([first, ...others]);
  try {
    return tidied(polygonClipping.union(a, ...rest));
  } catch {
    return null;
  }
}

/** What is left of `shape` once the tools are taken away, as separate shapes. Null if it cannot be worked out. */
export function cutShape(shape: Shape, ...tools: Shape[]): Shape[] | null {
  if (!tools.length) return [shape];
  const [a, ...rest] = weldAll([shape, ...tools]);
  try {
    return tidied(polygonClipping.difference(a, ...rest));
  } catch {
    return null;
  }
}
