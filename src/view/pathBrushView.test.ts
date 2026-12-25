import type * as THREE from 'three';
import balance from '../sim/balance.json';
import { WITH_LAKE } from '../sim/testing/lakeGame';
/** These tests place things anywhere on the map, so the fog is lifted. */
import { createOpenInitialState as createInitialState } from '../sim/testing/openMap';
import type { PathDraft } from '../sim/pathBrush';
import { drawPath } from '../sim/paths';
import type { GameState } from '../sim/state';
import { createPathBrushView } from './pathBrushView';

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
const drawn = (group: THREE.Group) => group.children.filter((c) => c.visible).length;

describe('the path brush on the ground', () => {
  it('paints a dragged stroke into the draft', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const brush = createPathBrushView();
    brush.down(undefined, { erase: false, width: 1.1 }, [x, y], false);
    expect(brush.active).toBe(true);
    brush.move([x + 2, y]);
    brush.move([x + 4, y]);
    const out = brush.finish(s, [x + 4, y])!;
    expect(brush.active).toBe(false);
    expect(out.reason).toBeNull();
    expect(out.draft.strokes).toHaveLength(1);
    expect(out.draft.strokes[0].width).toBe(1.1);
    // The stroke reaches where the pointer was let go.
    expect(out.draft.strokes[0].points.at(-1)![0]).toBeGreaterThan(x + 3.8);
  });

  it('keeps a Shift stroke straight when the mouse is let go', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const brush = createPathBrushView();
    brush.down(undefined, { erase: false, width: P.width }, [x, y], true);
    brush.move([x + 2, y + 2], true);
    brush.move([x + 4, y], true);
    const out = brush.finish(s, [x + 4, y])!;
    expect(out.draft.strokes[0].points).toHaveLength(2);
    // The pen trails the pointer by the leash, so the far end may sit that much off.
    for (const [, py] of out.draft.strokes[0].points) expect(Math.abs(py - y)).toBeLessThanOrEqual(P.leash);
  });

  it('rubs out what the eraser is dragged over', () => {
    const s = bareState();
    const { x, y } = spot(s);
    drawPath(s, [[x, y], [x + 6, y]]);
    const brush = createPathBrushView();
    brush.down(undefined, { erase: true, width: 1.5 }, [x + 6, y], false);
    brush.move([x + 5, y]);
    const out = brush.finish(s, [x + 5, y])!;
    expect(out.draft.erasures).toEqual([{ trail: [[x + 6, y], [x + 5, y]], radius: 0.75 }]);
  });

  it('forgets a dropped stroke', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const brush = createPathBrushView();
    brush.down(undefined, { erase: false, width: P.width }, [x, y], false);
    brush.drop();
    expect(brush.active).toBe(false);
    expect(brush.finish(s, [x + 4, y])).toBeNull();
  });

  it('draws the draft and the brush ring only while the tool is in hand', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const brush = createPathBrushView();
    const draft: PathDraft = { strokes: [{ points: [[x, y], [x + 4, y]], width: P.width }], erasures: [] };
    const tool = { type: 'path', draft };
    brush.hover([x, y]);
    brush.show(s, tool, P.width);
    expect(drawn(brush.group)).toBe(2);
    brush.hover(null);
    brush.show(s, tool, P.width);
    expect(drawn(brush.group)).toBe(1);
    brush.show(s, null, P.width);
    expect(drawn(brush.group)).toBe(0);
  });

  it('takes Esc for itself while a stroke is being dragged', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const brush = createPathBrushView();
    let stopped = 0;
    const esc = { key: 'Escape', stopImmediatePropagation: () => void stopped++ };
    brush.escape(esc);
    expect(stopped).toBe(0);
    brush.down(undefined, { erase: false, width: P.width }, [x, y], false);
    brush.escape(esc);
    expect(stopped).toBe(1);
    expect(brush.active).toBe(false);
  });

  it('does not redraw what is already painted as a new stroke is dragged', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const brush = createPathBrushView();
    const draft: PathDraft = { strokes: [{ points: [[x, y], [x + 4, y]], width: P.width }], erasures: [] };
    brush.show(s, { type: 'path', draft }, P.width);
    const painted = brush.group.children.filter((c) => c.visible).map((c) => (c as THREE.Mesh).geometry);
    expect(painted).toHaveLength(1);
    brush.down(draft, { erase: false, width: P.width }, [x, y + 2], false);
    brush.move([x + 3, y + 2]);
    brush.show(s, { type: 'path', draft }, P.width);
    const after = brush.group.children.filter((c) => c.visible).map((c) => (c as THREE.Mesh).geometry);
    expect(after).toContain(painted[0]);
    expect(after.length).toBeGreaterThan(1);
  });

  it('does not bring back strokes confirmed while the next one is being dragged', () => {
    const s = bareState();
    const { x, y } = spot(s);
    const brush = createPathBrushView();
    const draft: PathDraft = { strokes: [{ points: [[x, y], [x + 4, y]], width: P.width }], erasures: [] };
    brush.down(draft, { erase: false, width: P.width }, [x, y + 2], false);
    brush.move([x + 3, y + 2]);
    // Enter: the draft is built and the tool no longer holds it.
    brush.show(s, { type: 'path' }, P.width);
    expect(brush.finish(s, [x + 3, y + 2])!.draft.strokes).toHaveLength(1);
  });
});
