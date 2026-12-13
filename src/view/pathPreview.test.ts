import balance from '../sim/balance.json';
import { drawPath } from '../sim/paths';
import { createInitialState as newGame, type GameState } from '../sim/state';
import { openMap } from '../sim/testing/openMap';

/** These tests place things anywhere on the map, so the fog is lifted. */
const createInitialState = (...args: Parameters<typeof newGame>) => openMap(newGame(...args));
import { distanceToRegion } from '../sim/world';
import { committedPoints, previewStroke, strokeReleaseAction } from './pathPreview';

const P = balance.paths;

function bareState(): GameState {
  const s = createInitialState(3);
  s.map.paths = [];
  s.buildings = [];
  s.plots = [];
  s.nodes = [];
  return s;
}

const xy = (pts: [number, number][]) => pts.map(([x, y]) => ({ x, y }));

describe('previewStroke', () => {
  it('has no invalid sample on clear ground and commits the control points', () => {
    const s = bareState();
    const c = s.map.clearing!;
    const y = c.y + 1.5;
    const preview = previewStroke(s, xy([[c.x + 1, y], [c.x + 3, y + 0.5], [c.x + 6, y]]));
    expect(preview.invalidFrom).toBeNull();
    expect(preview.samples.length).toBeGreaterThan(10);
    expect(committedPoints(s, preview)).toEqual(preview.control);
  });

  it('snaps its ends to existing paths for the preview', () => {
    const s = bareState();
    const c = s.map.clearing!;
    const y = c.y + 1.5;
    drawPath(s, [[c.x + 1, y], [c.x + 9, y]]);
    const preview = previewStroke(s, xy([[c.x + 5, y + 4], [c.x + 5.2, y + 0.4]]));
    expect(preview.control.at(-1)![1]).toBeCloseTo(y, 2);
  });

  it('marks the first sample that runs into the pond, and cuts the committed path before it', () => {
    const s = bareState();
    const pond = s.map.regions.find((r) => r.kind === 'pond')!.points;
    const cx = pond.reduce((t, p) => t + p[0], 0) / pond.length;
    const cy = pond.reduce((t, p) => t + p[1], 0) / pond.length;
    // Straight toward the pond's middle from open ground to one side of it.
    const dir = cx > s.map.width / 2 ? -1 : 1;
    const reach = Math.max(...pond.map(([x, y]) => Math.hypot(x - cx, y - cy)));
    const from: [number, number] = [cx + dir * (reach + 2), cy];
    const preview = previewStroke(s, xy([from, [cx, cy]]));
    expect(preview.invalidFrom).not.toBeNull();
    expect(preview.reason).toMatch(/pond/i);
    const points = committedPoints(s, preview)!;
    expect(points.length).toBeGreaterThanOrEqual(2);
    expect(drawPath(s, points)).toBeNull();
    for (const [x, y] of s.map.paths[0].points) expect(distanceToRegion(s.map, 'pond', x, y)).toBeGreaterThanOrEqual(P.width / 2 - 0.05);
  });

  it('commits nothing when the very start is blocked', () => {
    const s = bareState();
    const pond = s.map.regions.find((r) => r.kind === 'pond')!.points;
    const cx = pond.reduce((t, p) => t + p[0], 0) / pond.length;
    const cy = pond.reduce((t, p) => t + p[1], 0) / pond.length;
    const preview = previewStroke(s, xy([[cx, cy], [cx + 0.7, cy]]));
    expect(preview.invalidFrom).toBe(0);
    expect(committedPoints(s, preview)).toBeNull();
  });

  it('has nothing to show for fewer than two control points', () => {
    const s = bareState();
    const preview = previewStroke(s, xy([[10, 10]]));
    expect(preview.samples).toEqual([]);
    expect(committedPoints(s, preview)).toBeNull();
  });
});

describe('strokeReleaseAction', () => {
  const path = { type: 'path' } as const;
  it('commits only a primary-button release with the path tool still in hand', () => {
    expect(strokeReleaseAction(0, path)).toBe('finish');
  });
  it('drops the stroke for another button or another tool', () => {
    expect(strokeReleaseAction(2, path)).toBe('drop');
    expect(strokeReleaseAction(1, path)).toBe('drop');
    expect(strokeReleaseAction(0, null)).toBe('drop');
    expect(strokeReleaseAction(0, { type: 'plot' })).toBe('drop');
  });
});
