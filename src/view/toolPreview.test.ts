import { obbCorners } from '../sim/geom';
import { BUILDING_SPECS } from '../sim/map';
import { addBuilding, markPlot } from '../sim/building';
import { applyCommand } from '../sim/commands';
import { bareWorld } from '../sim/testing/testPose';
import balance from '../sim/balance.json';
import { toolPreview } from './toolPreview';

const deg = (d: number) => (d * Math.PI) / 180;

describe('toolPreview', () => {
  it('shows a building tool as its rotated footprint box, valid in open meadow', () => {
    const s = bareWorld();
    const p = toolPreview(s, { type: 'building', kind: 'field', rot: deg(45) }, 15, 8)!;
    const [w, h] = BUILDING_SPECS.field.size;
    expect(p.box).toMatchObject({ x: 15, y: 8, w, h });
    expect(p.box.rot).toBeCloseTo(deg(45));
    expect(p.problem).toBeNull();
    expect(p.ghost).toBeNull();
  });

  it('shows a bridge from bank to bank over the river, at the size chosen', () => {
    const s = bareWorld();
    const points = Array.from({ length: 81 }, (_, i): [number, number] => [40, i / 2]);
    s.map.streams = [{ kind: 'river', points, widths: points.map(() => 5), levels: points.map(() => -0.2) }];
    const p = toolPreview(s, { type: 'building', kind: 'bridge', rot: 0, bridge: { width: 1.8, longer: 0.5 } }, 41, 20)!;
    expect(p.problem).toBeNull();
    expect(p.box.h).toBeCloseTo(1.8);
    expect(p.box.w).toBeGreaterThan(5);
    expect(toolPreview(s, { type: 'building', kind: 'bridge', rot: 0 }, 15, 8)!.problem).toMatch(/over a river/);
  });

  it('gives the refusal as the reason when the box overlaps something', () => {
    const s = bareWorld();
    addBuilding(s, 'storehouse', { x: 15, y: 8, rot: 0 }, { done: true });
    const p = toolPreview(s, { type: 'building', kind: 'field', rot: deg(30) }, 15.4, 8)!;
    expect(p.problem).toMatch(/free open land/);
    expect(p.box.rot).toBeCloseTo(deg(30));
  });

  it('shows where a building snaps to a path as a ghost of what the pointer asked for', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 16], [14, 18], [22, 16]] });
    const p = toolPreview(s, { type: 'building', kind: 'field', rot: deg(15) }, 15, 14.8)!;
    expect(p.ghost).not.toBeNull();
    expect(p.ghost!.rot).toBeCloseTo(deg(15));
    expect(p.ghost!.rot).not.toBeCloseTo(p.box.rot, 2);
  });

  it('shows a house snapping to the front of a free plot', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [20, 14]] });
    expect(markPlot(s, 14, 13.2)).toBeNull();
    const plot = s.plots[0];
    const p = toolPreview(s, { type: 'building', kind: 'house', rot: 0 }, plot.x + 0.3, plot.y + 0.4)!;
    expect(p.problem).toBeNull();
    expect(p.box.rot).toBeCloseTo(plot.rot);
    expect(p.ghost).not.toBeNull();
  });

  it('shows the plot a click beside a path would mark, as markPlot would place it', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [14, 17], [20, 14]] });
    const p = toolPreview(s, { type: 'plot' }, 14, 16.2)!;
    expect(p.problem).toBeNull();
    expect(markPlot(s, 14, 16.2)).toBeNull();
    expect(p.box).toMatchObject({ x: s.plots[0].x, y: s.plots[0].y, rot: s.plots[0].rot });
    expect(obbCorners(p.box)).toHaveLength(4);
  });

  it('shows a plot with a reason when nothing can be marked there', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [20, 14]] });
    const p = toolPreview(s, { type: 'plot' }, 14, 8)!;
    expect(p.problem).toMatch(/beside a path/);
    expect(p.box).toMatchObject({ x: 14, y: 8, w: balance.placement.plot.width, h: balance.map.plotDepth });
  });

  it('has no box for the path and remove tools', () => {
    const s = bareWorld();
    expect(toolPreview(s, { type: 'path' }, 1, 1)).toBeNull();
    expect(toolPreview(s, { type: 'remove' }, 1, 1)).toBeNull();
  });
});

describe('toolPreview agrees with placeBuilding at a clearance boundary', () => {
  it('gives the verdict the click would get, for raw pointer positions a hair either side of the line', () => {
    const [sw] = BUILDING_SPECS.storehouse.size;
    const [fw] = BUILDING_SPECS.field.size;
    const edge = 15 + sw / 2 + fw / 2 + balance.placement.gap;
    let disagreements = 0;
    let accepted = 0;
    // Build the world once: bareWorld() is the expensive part. Each click is applied to a copy.
    const base = bareWorld();
    Object.assign(base.resources, { wood: 1000, reed: 1000, clay: 1000 });
    addBuilding(base, 'storehouse', { x: 15, y: 8, rot: 0 }, { done: true });
    for (let i = -30; i <= 30; i++) {
      const s = structuredClone(base);
      const x = edge + i * 0.0001;
      const preview = toolPreview(s, { type: 'building', kind: 'field', rot: 0 }, x, 8)!;
      const refusal = applyCommand(s, { type: 'placeBuilding', kind: 'field', x, y: 8, rot: 0 });
      if ((preview.problem === null) !== (refusal === null)) disagreements++;
      if (refusal === null) accepted++;
    }
    expect(accepted).toBeGreaterThan(0);
    expect(accepted).toBeLessThan(61);
    expect(disagreements).toBe(0);
  });
});

describe('moving a building that is smaller than they are built today', () => {
  it('shows the footprint it has', () => {
    const s = bareWorld(1);
    const b = addBuilding(s, 'green', { x: 20, y: 20, rot: 0 }, { done: true });
    Object.assign(b, { w: 2, h: 2 });
    const preview = (moving?: number) => toolPreview(s, { type: 'building', kind: 'green', rot: 0, moving }, 30, 20)!.box;
    expect([preview(b.id).w, preview(b.id).h]).toEqual([2, 2]);
    expect(preview().w).toBe(3);
  });
});

describe('toolPreview for a quarry', () => {
  it('gives the circle it will mine, centred on the box, and none for other buildings', () => {
    const s = bareWorld();
    const quarry = toolPreview(s, { type: 'building', kind: 'quarry', rot: 0 }, 15, 8)!;
    expect(quarry.reach).toBe(BUILDING_SPECS.quarry.radius);
    expect(toolPreview(s, { type: 'building', kind: 'field', rot: 0 }, 15, 8)!.reach).toBeUndefined();
  });
});

describe('toolPreview for a woodcutter’s hut', () => {
  it('gives the circle its woodcutters will cut, wider than the quarry’s', () => {
    const s = bareWorld();
    const hut = toolPreview(s, { type: 'building', kind: 'woodcutterHut', rot: 0 }, 15, 8)!;
    expect(hut.reach).toBe(BUILDING_SPECS.woodcutterHut.radius);
    expect(hut.reach).toBeGreaterThan(BUILDING_SPECS.quarry.radius!);
  });
});
