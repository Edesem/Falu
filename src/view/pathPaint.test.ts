import balance from '../sim/balance.json';
import { WITH_LAKE } from '../sim/testing/lakeGame';
/** These tests place things anywhere on the map, so the fog is lifted. */
import { createOpenInitialState as createInitialState } from '../sim/testing/openMap';
import { emptyDraft, type PathDraft } from '../sim/pathBrush';
import { drawPath } from '../sim/paths';
import type { GameState } from '../sim/state';
import { draftRibbons, paintStroke } from './pathPreview';

const P = balance.paths;

function bareState(): GameState {
  const s = createInitialState(3, 'T', 'bare', WITH_LAKE);
  s.map.paths = [];
  s.buildings = [];
  s.plots = [];
  s.nodes = [];
  return s;
}

const spot = (s: GameState) => ({ x: s.map.clearing!.x + 1, y: s.map.clearing!.y + 1.5 });
const xy = (...points: [number, number][]) => points.map(([x, y]) => ({ x, y }));

describe('paintStroke', () => {
  it('adds the stroke to the draft at the brush width, and nothing to the map', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const { draft, reason } = paintStroke(s, emptyDraft(), xy([x, y], [x + 4, y]), 1.1);
    expect(reason).toBeNull();
    expect(draft.strokes).toEqual([{ points: [[x, y], [x + 4, y]], width: 1.1 }]);
    expect(s.map.paths).toEqual([]);
  });

  it('snaps an end onto what was painted before', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const first = paintStroke(s, emptyDraft(), xy([x, y], [x + 6, y]), P.width).draft;
    const { draft } = paintStroke(s, first, xy([x + 3, y + 4], [x + 3, y + 0.4]), P.width);
    expect(draft.strokes[1].points.at(-1)![1]).toBeCloseTo(y);
  });

  it('does not snap onto a stretch that is being erased', () => {
    const s = bareState();
    const { x, y } = spot(s);
    drawPath(s, [[x, y], [x + 6, y]]);
    const draft: PathDraft = { strokes: [], erasures: [{ trail: [[x + 3, y]], radius: 1.5 }] };
    const out = paintStroke(s, draft, xy([x + 3, y + 4], [x + 3, y + 0.4]), P.width).draft;
    expect(out.strokes[0].points.at(-1)![1]).toBeCloseTo(y + 0.4);
  });

  it('stops at what is in the way, and says what', () => {
    const s = bareState();
    const { x, y } = spot(s);
    s.nodes = [{ id: 900, kind: 'stone', x: x + 3, y, amount: 5 }];
    const { draft, reason } = paintStroke(s, emptyDraft(), xy([x, y], [x + 6, y]), P.width);
    expect(reason).toMatch(/stone/i);
    expect(draft.strokes[0].points.at(-1)![0]).toBeLessThan(x + 3);
  });

  it('adds nothing for a dab too short to be a path', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const { draft, reason } = paintStroke(s, emptyDraft(), xy([x, y], [x + 0.3, y]), P.width);
    expect(draft).toEqual(emptyDraft());
    expect(reason).toMatch(/drag/i);
  });
});

describe('draftRibbons', () => {
  it('shows painted strokes and what would be rubbed off', () => {
    const s = bareState();
    const { x, y } = spot(s);
    drawPath(s, [[x, y], [x + 6, y]]);
    const draft: PathDraft = { strokes: [{ points: [[x, y + 2], [x + 4, y + 2]], width: 1.1 }], erasures: [{ trail: [[x + 6, y]], radius: 1 }] };
    const ribbons = draftRibbons(s, draft);
    expect(ribbons.map((r) => [r.kind, r.width, r.blockedFrom])).toEqual([['paint', 1.1, null], ['erase', P.width, null]]);
  });

  it('marks where a stroke has since been blocked', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const draft: PathDraft = { strokes: [{ points: [[x, y], [x + 4, y]], width: P.width }], erasures: [] };
    s.nodes = [{ id: 900, kind: 'sheep', x: x + 2, y, amount: 5 }];
    expect(draftRibbons(s, draft)[0].blockedFrom).toBeGreaterThan(0);
  });
});
