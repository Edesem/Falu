import balance from './balance.json';
import { WITH_LAKE } from './testing/lakeGame';
/** These tests place things anywhere on the map, so the fog is lifted. */
import { createOpenInitialState as createInitialState } from './testing/openMap';
import { applyCommand } from './commands';
import { distanceToPaths, drawPath, pathSamples } from './paths';
import { draftIsEmpty, emptyDraft, erasedParts, eraseDraft, nextBrushWidth, type PathDraft } from './pathBrush';
import { plantProblem } from './nodes';
import { villageCentre } from './orders';
import type { GameState } from './state';
import { polylineLength, type Pt } from './spline';
import { unlockAll } from './unlocks';

const P = balance.paths;

function emptyState(): GameState {
  const s = createInitialState(3, 'T', 'bare', WITH_LAKE);
  unlockAll(s);
  s.map.paths = [];
  s.buildings = [];
  s.plots = [];
  s.nodes = [];
  return s;
}

function dryRow(s: GameState): { x: number; y: number } {
  const c = s.map.clearing!;
  return { x: c.x + 1, y: c.y + Math.floor(c.h / 2) + 0.5 };
}

const line = (x: number, y: number, length: number): Pt[] => [[x, y], [x + length, y]];
const draftOf = (points: Pt[], width = P.width): PathDraft => ({ strokes: [{ points, width }], erasures: [] });
const build = (s: GameState, d: PathDraft) => applyCommand(s, { type: 'buildPaths', ...d });
const lengths = (s: GameState) => s.map.paths.map((p) => polylineLength(pathSamples(p)));

describe('brush size', () => {
  it('steps up and down and stops at the ends', () => {
    expect(nextBrushWidth(P.width, 1)).toBeCloseTo(P.width + P.brush.step);
    expect(nextBrushWidth(P.width, -1)).toBeCloseTo(P.width - P.brush.step);
    expect(nextBrushWidth(P.brush.min, -1)).toBe(P.brush.min);
    expect(nextBrushWidth(P.brush.max, 1)).toBe(P.brush.max);
  });
});

describe('erasing from a draft', () => {
  it('cuts a stroke in two where the eraser crosses it', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const out = eraseDraft(s, draftOf(line(x, y, 6)), { trail: [[x + 3, y - 1], [x + 3, y + 1]], radius: 0.5 });
    expect(out.strokes).toHaveLength(2);
    expect(Math.max(...out.strokes[0].points.map((p) => p[0]))).toBeLessThan(x + 3);
    expect(Math.min(...out.strokes[1].points.map((p) => p[0]))).toBeGreaterThan(x + 3);
    expect(out.erasures).toEqual([]);
  });

  it('trims a stub and keeps the width', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const out = eraseDraft(s, draftOf(line(x, y, 6), 1.1), { trail: [[x + 6, y]], radius: 1 });
    expect(out.strokes).toHaveLength(1);
    expect(out.strokes[0].width).toBe(1.1);
    expect(out.strokes[0].points.at(-1)![0]).toBeCloseTo(x + 5, 0);
  });

  it('drops a leftover too short to be a path', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const out = eraseDraft(s, draftOf(line(x, y, 2)), { trail: [[x + 2, y]], radius: 1.5 });
    expect(out.strokes).toEqual([]);
    expect(draftIsEmpty(out)).toBe(true);
  });

  it('shows the short leftover that goes with what was rubbed out', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, line(x, y, 6));
    const draft = eraseDraft(s, emptyDraft(), { trail: [[x + 1.5, y]], radius: 1 });
    const gone = erasedParts(s, draft);
    // The half-unit stump before the eraser mark is too short to stay.
    expect(Math.min(...gone.flatMap((g) => g.points.map((p) => p[0])))).toBeCloseTo(x);
  });

  it('remembers an erasure only when it touches a path already on the map', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, line(x, y, 6));
    const miss = eraseDraft(s, emptyDraft(), { trail: [[x + 3, y + 3]], radius: 0.5 });
    expect(draftIsEmpty(miss)).toBe(true);
    const hit = eraseDraft(s, emptyDraft(), { trail: [[x + 6, y]], radius: 1 });
    expect(hit.erasures).toHaveLength(1);
    const gone = erasedParts(s, hit);
    expect(gone).toHaveLength(1);
    expect(gone[0].width).toBe(P.width);
    expect(gone[0].points.every(([px]) => px >= x + 5 - P.sampleStep)).toBe(true);
    // Nothing changes on the map until the player confirms.
    expect(lengths(s)[0]).toBeCloseTo(6);
  });
});

describe('buildPaths', () => {
  it('marks every stroke out for the builders at its own width', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(build(s, { strokes: [{ points: line(x, y, 4), width: 0.5 }, { points: line(x, y + 2, 4), width: 1.3 }], erasures: [] })).toBeNull();
    expect(s.map.paths.map((p) => [p.width, p.built])).toEqual([[0.5, 0], [1.3, 0]]);
  });

  it('needs the village to have learned paths', () => {
    const s = createInitialState(3, 'T', 'bare', WITH_LAKE);
    const { x, y } = dryRow(s);
    expect(build(s, draftOf(line(x, y, 4)))).not.toBeNull();
  });

  it('does not snap a trimmed end back onto the path beside it', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, line(x, y, 6));
    // Ends half a unit short of the path: within the snap radius, but the player left it there.
    expect(build(s, draftOf([[x + 3, y + 4], [x + 3, y + 0.5]]))).toBeNull();
    expect(s.map.paths[1].points.at(-1)![1]).toBeCloseTo(y + 0.5);
  });

  it('builds nothing when one stroke is blocked', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.nodes = [{ id: 900, kind: 'stone', x: x + 2, y: y + 2, amount: 5 }];
    expect(build(s, { strokes: [{ points: line(x, y, 4), width: P.width }, { points: line(x, y + 2, 4), width: P.width }], erasures: [] })).toMatch(/stone/i);
    expect(s.map.paths).toEqual([]);
  });

  it('keeps saplings off the edge of a wide path, not just its middle', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.resources.wood = 100;
    expect(build(s, draftOf(line(x, y, 4), 1.5))).toBeNull();
    s.map.paths[0].built = undefined;
    expect(plantProblem(s, x + 2, y + 0.75 + balance.placement.nodeRadius.tree - 0.05)).toBe('Too close to a path');
  });

  it('keeps a wider stroke further from what is in the way', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.nodes = [{ id: 900, kind: 'stone', x: x + 2, y: y + 0.8, amount: 5 }];
    expect(build(s, draftOf(line(x, y, 4), 1.5))).toMatch(/stone/i);
    expect(build(s, draftOf(line(x, y, 4), 0.5))).toBeNull();
  });

  it('trims the erased part off a path already on the map, keeping what is paved', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, line(x, y, 6));
    const id = s.map.paths[0].id;
    expect(build(s, { strokes: [], erasures: [{ trail: [[x + 6, y]], radius: 1.5 }] })).toBeNull();
    expect(s.map.paths).toHaveLength(1);
    expect(s.map.paths[0].id).toBe(id);
    expect(s.map.paths[0].built).toBeUndefined();
    expect(lengths(s)[0]).toBeCloseTo(4.5, 0);
    expect(distanceToPaths(s, x + 6, y)).toBeGreaterThan(1);
  });

  it('splits a half-paved path and keeps each piece as far paved as it was', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, line(x, y, 8), { planned: true });
    s.map.paths[0].built = 2 / P.sectionLength;
    expect(build(s, { strokes: [], erasures: [{ trail: [[x + 4, y]], radius: 0.5 }] })).toBeNull();
    expect(s.map.paths).toHaveLength(2);
    expect(s.map.paths[0].built).toBeCloseTo(2 / P.sectionLength);
    expect(s.map.paths[1].built).toBe(0);
  });

  it('turns a cut, unpaved piece round so the builders start where they can walk to', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.buildings = [];
    // A river runs north to south through the map, between the village door and the far end.
    const at = x + 4;
    const points = Array.from({ length: s.map.height * 2 + 1 }, (_, i): [number, number] => [at, i / 2]);
    drawPath(s, [[x + 10, y], [x - 1, y]], { planned: true });
    s.map.streams = [{ kind: 'river', points, widths: points.map(() => 1.5), levels: points.map(() => 0.5) }];
    const home = villageCentre(s);
    const near: Pt = home[0] < at ? [x - 1, y] : [x + 10, y];
    // Cut the home-side end, leaving a piece that crosses the river and is listed far end first.
    s.map.paths[0].points = home[0] < at ? [[x + 10, y], near] : [[x - 1, y], near];
    expect(build(s, { strokes: [], erasures: [{ trail: [near], radius: 1 }] })).toBeNull();
    const [first, last] = [s.map.paths[0].points[0], s.map.paths[0].points.at(-1)!];
    expect(Math.abs(first[0] - near[0])).toBeLessThan(Math.abs(last[0] - near[0]));
  });

  it('will not erase the path a house plot needs, and changes nothing', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, line(x, y, 6));
    s.plots = [{ id: 500, x: x + 3, y: y + 2, w: 2, h: 2, rot: 0, pathId: s.map.paths[0].id }];
    const erase = { trail: line(x - 1, y, 8), radius: 1 };
    expect(build(s, { strokes: [{ points: line(x, y - 4, 4), width: P.width }], erasures: [erase] })).toMatch(/plot/i);
    expect(s.map.paths).toHaveLength(1);
    expect(lengths(s)[0]).toBeCloseTo(6);
  });

  it('lets a freshly painted path take over the plot of the erased one', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, line(x, y, 6));
    s.plots = [{ id: 500, x: x + 3, y: y + 2, w: 2, h: 2, rot: 0, pathId: s.map.paths[0].id }];
    const beside = line(x, y - 0.1, 6);
    expect(build(s, { strokes: [{ points: beside, width: P.width }], erasures: [{ trail: line(x - 1, y, 8), radius: 0.3 }] })).toBeNull();
    expect(s.map.paths).toHaveLength(1);
    expect(s.plots[0].pathId).toBe(s.map.paths[0].id);
  });
});
