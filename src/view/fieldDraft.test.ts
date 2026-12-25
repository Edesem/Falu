import balance from '../sim/balance.json';
import { applyCommand } from '../sim/commands';
import { shapeArea } from '../sim/fieldShape';
import { finishSite } from '../sim/orders';
import type { GameState } from '../sim/state';
import { bareWorld } from '../sim/testing/testPose';
import { addCorner, dragRectangle, draftReadout, fieldTool, hoverDraft, snapPoint, stepBack, undoCorner } from './fieldDraft';

const SNAP = balance.fields.snap;

function withField(): GameState {
  const s = bareWorld();
  s.resources.wood = 1000;
  expect(applyCommand(s, { type: 'drawField', points: [[10, 10], [13, 10], [13, 13], [10, 13]] })).toBeNull();
  finishSite(s, s.buildings[0].id, () => [0, 0]);
  return s;
}

describe('drawing corner by corner', () => {
  it('adds corners, and closes on the first one or a second click on the last', () => {
    let points = addCorner([], [10, 10]).points;
    points = addCorner(points, [13, 10]).points;
    // Two clicks on one spot give one corner while there is no shape to close.
    expect(addCorner(points, [13, 10]).points).toHaveLength(2);
    points = addCorner(points, [13, 13]).points;
    expect(addCorner(points, [13, 13]).closed).toHaveLength(3);
    expect(addCorner(points, [10 + SNAP / 2, 10]).closed).toHaveLength(3);
    const more = addCorner(points, [10, 13]);
    expect(more.closed).toBeUndefined();
    expect(more.points).toHaveLength(4);
  });

  it('takes the last corner back, and Esc drops the drawing before the tool', () => {
    expect(undoCorner([[1, 1], [2, 2]])).toEqual([[1, 1]]);
    const tool = { ...fieldTool('cut'), points: [[1, 1]] as [number, number][] };
    expect(stepBack(tool)).toEqual(fieldTool('cut'));
    expect(stepBack(fieldTool('cut'))).toBeNull();
  });

  it('shows a corner under the pointer without keeping it', () => {
    const tool = { ...fieldTool(), points: [[1, 1], [3, 1]] as [number, number][] };
    expect(hoverDraft(tool, [3, 3]).hover).toEqual([[1, 1], [3, 1], [3, 3]]);
    expect(hoverDraft(tool, [3, 3]).points).toEqual(tool.points);
    expect(hoverDraft(tool, null).hover).toBeUndefined();
  });
});

describe('snapping', () => {
  it('takes a corner of a field before its edge, and leaves open ground alone', () => {
    const s = withField();
    expect(snapPoint(s, [13.3, 10.2])).toEqual({ point: [13, 10], snapped: true });
    expect(snapPoint(s, [13.3, 11.5])).toEqual({ point: [13, 11.5], snapped: true });
    expect(snapPoint(s, [16, 11.5])).toEqual({ point: [16, 11.5], snapped: false });
  });
});

describe('a dragged rectangle', () => {
  it('has the two ends of the drag as opposite corners', () => {
    const rect = dragRectangle(bareWorld(), [10, 10], [14, 13]);
    expect(rect).toHaveLength(4);
    expect(shapeArea([rect])).toBeCloseTo(12, 2);
    expect(rect).toContainEqual([10, 10]);
    expect(rect).toContainEqual([14, 13]);
  });

  it('is turned to the field edge it starts beside', () => {
    const s = bareWorld();
    s.resources.wood = 1000;
    // A field on the slant.
    expect(applyCommand(s, { type: 'drawField', points: [[10, 10], [14, 12], [12, 16], [8, 14]] })).toBeNull();
    const rect = dragRectangle(s, [14.2, 11.9], [17, 16]);
    const angle = Math.atan2(rect[1][1] - rect[0][1], rect[1][0] - rect[0][0]);
    const quarter = Math.PI / 2;
    const off = (((angle - Math.atan2(2, 4)) % quarter) + quarter) % quarter;
    expect(Math.min(off, quarter - off)).toBeLessThan(0.01);
  });
});

describe('the words under the drawing', () => {
  it('tell a new field by its size, farmers and wood', () => {
    const s = bareWorld();
    s.resources.wood = 1000;
    const r = draftReadout(s, { ...fieldTool(), points: [[10, 10], [14, 10], [14, 13], [10, 13]] });
    expect(r).toEqual({ ok: true, text: '300 m² · 3 farmers · 40 wood' });
  });

  it('tell what an addition makes of the field', () => {
    const r = draftReadout(withField(), { ...fieldTool(), points: [[13, 10], [15, 10], [15, 13], [13, 13]] });
    expect(r.text).toBe('Adds 150 m² · field becomes 375 m², 3 farmers · 20 wood');
  });

  it('give the reason when it cannot be done', () => {
    const s = bareWorld();
    s.resources.wood = 0;
    const square = { ...fieldTool(), points: [[10, 10], [13, 10], [13, 13], [10, 13]] as [number, number][] };
    expect(draftReadout(s, square)).toEqual({ ok: false, text: 'Not enough materials: needs 30 wood' });
    expect(draftReadout(s, { ...fieldTool(), points: [[10, 10], [11, 10], [11, 11]] }).text).toMatch(/at least 113 m²/);
  });

  it('tell what cutting takes and gives back', () => {
    const r = draftReadout(withField(), { ...fieldTool('cut'), points: [[12, 9], [15, 9], [15, 15], [12, 15]] });
    expect(r.ok).toBe(true);
    expect(r.text).toBe(`Removes 75 m² · gives back ${Math.floor(10 * balance.placement.cancelRefund)} wood`);
  });

  it('say what to do before there is a shape', () => {
    expect(draftReadout(bareWorld(), fieldTool()).text).toMatch(/corners/);
    expect(draftReadout(bareWorld(), fieldTool('cut')).text).toMatch(/cut/i);
  });
});
