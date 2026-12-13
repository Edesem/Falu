import balance from './balance.json';
import { addBuilding, buildingObb, hasSpot, markPlot, placementProblem, planPlot, plotHousePose, snapPose } from './building';
import { applyCommand } from './commands';
import { obbPointDistance } from './geom';
import { distanceToRegion } from './world';
import { pathSamples } from './paths';
import { nearestOnPolyline } from './spline';
import { createInitialState as newGame } from './state';
import { openMap } from './testing/openMap';

/** These tests place buildings anywhere on the map, so the fog is lifted. */
const createInitialState = (...args: Parameters<typeof newGame>) => openMap(newGame(...args));
import { deserialize, serialize } from './save';
import { terrainHeight } from './terrain';
import { bareWorld, findPose, poseFor } from './testing/testPose';
import { unlockAll } from './unlocks';

const deg = (d: number) => (d * Math.PI) / 180;
const tree = (id: number, x: number, y: number, amount = 30) => ({ id, kind: 'tree' as const, x, y, amount });

describe('free placement', () => {
  it('accepts a field turned 37 degrees in open meadow, and refuses it overlapping a house', () => {
    const s = createInitialState(3);
    unlockAll(s);
    const pose = poseFor(s, 'field', { rot: deg(37) });
    expect(placementProblem(s, 'field', pose)).toBeNull();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    expect(placementProblem(s, 'field', { x: house.x + 0.5, y: house.y, rot: deg(37) })).not.toBeNull();
  });

  it('refuses a spot off the map and a spot in the lake', () => {
    const s = bareWorld();
    expect(placementProblem(s, 'field', { x: 0.5, y: 10, rot: 0 })).toMatch(/map/);
    expect(placementProblem(s, 'field', { x: 4, y: 4, rot: 0 })).toMatch(/water/);
  });

  it('refuses a locked kind first', () => {
    const s = bareWorld();
    s.unlocked = [];
    expect(placementProblem(s, 'quarry', { x: 15, y: 10, rot: 0 })).toMatch(/locked/);
  });

  it('keeps buildings apart, and a path clear of them', () => {
    const s = bareWorld();
    addBuilding(s, 'field', { x: 15, y: 10, rot: 0 }, { done: true });
    expect(placementProblem(s, 'field', { x: 17.5, y: 10, rot: 0 })).not.toBeNull();
    expect(placementProblem(s, 'field', { x: 18.6, y: 10, rot: 0 })).toBeNull();
    expect(applyCommand(s, { type: 'drawPath', points: [[8, 16], [22, 16]] })).toBeNull();
    expect(placementProblem(s, 'field', { x: 15, y: 16, rot: 0 })).not.toBeNull();
    expect(placementProblem(s, 'field', { x: 15, y: 13.8, rot: 0 })).toBeNull();
    expect(placementProblem(s, 'field', { x: 15, y: 14.3, rot: 0 })).not.toBeNull();
  });

  it('is blocked by a live tree and clears a stump when the building goes up', () => {
    const s = bareWorld();
    s.nodes = [tree(1, 15, 10), tree(2, 20, 10, 0.2)];
    expect(placementProblem(s, 'field', { x: 15, y: 10, rot: 0 })).not.toBeNull();
    expect(placementProblem(s, 'field', { x: 20, y: 10, rot: 0 })).toBeNull();
    s.resources.wood = 100;
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'field', x: 20, y: 10, rot: 0 })).toBeNull();
    expect(s.nodes.map((n) => n.id)).toEqual([1]);
  });

  it('puts a woodcutter hut beside at least 3 mature trees', () => {
    const s = bareWorld();
    const pose = { x: 15, y: 10, rot: 0 };
    s.nodes = [tree(1, 16.2, 10), tree(2, 15, 11.2), tree(3, 13.8, 10, 4)];
    expect(placementProblem(s, 'woodcutterHut', pose)).toMatch(/forest/);
    s.nodes.push(tree(4, 15, 8.8));
    expect(placementProblem(s, 'woodcutterHut', pose)).toBeNull();
    s.nodes[0].x = 20;
    expect(placementProblem(s, 'woodcutterHut', pose)).toMatch(/forest/);
  });

  it('puts a reed bed within 1.5 of the lake and not at 3', () => {
    const s = bareWorld();
    // The lake's east shore is x = 6; a 2x2 bed centred at 6 + gap + 1 has its edge gap from the shore.
    expect(placementProblem(s, 'reedBed', { x: 8, y: 4, rot: 0 })).toBeNull();
    expect(placementProblem(s, 'reedBed', { x: 10, y: 4, rot: 0 })).toMatch(/pond/);
    const pose = { x: 7.4, y: 4, rot: 0 };
    expect(obbPointDistance(buildingObb({ ...pose, w: 2, h: 2 }), [6, 4])).toBeCloseTo(0.4);
    expect(placementProblem(s, 'reedBed', pose)).toBeNull();
    expect(distanceToRegion(s.map, 'pond', 8, 4)).toBe(2);
  });

  it('puts a clay pit only where all four corners are on clay', () => {
    const s = bareWorld();
    expect(placementProblem(s, 'clayPit', { x: 26.5, y: 20, rot: 0 })).toBeNull();
    expect(placementProblem(s, 'clayPit', { x: 26.5, y: 20, rot: deg(30) })).toBeNull();
    expect(placementProblem(s, 'clayPit', { x: 28.2, y: 20, rot: 0 })).toMatch(/clay/);
    expect(placementProblem(s, 'clayPit', { x: 15, y: 10, rot: 0 })).toMatch(/clay/);
  });

  it('puts a green near a path, and a quarry near an outcrop', () => {
    const s = bareWorld();
    expect(placementProblem(s, 'green', { x: 15, y: 12, rot: 0 })).toMatch(/path|street/);
    applyCommand(s, { type: 'drawPath', points: [[8, 16], [22, 16]] });
    expect(placementProblem(s, 'green', { x: 15, y: 14.3, rot: 0 })).toBeNull();
    s.nodes = [{ id: 1, kind: 'outcrop', x: 12, y: 8, amount: 400 }];
    expect(placementProblem(s, 'quarry', { x: 12, y: 6.4, rot: 0 })).toBeNull();
    expect(placementProblem(s, 'quarry', { x: 20, y: 6.4, rot: 0 })).toMatch(/outcrop/);
  });
});

describe('snapping', () => {
  it('a house click near an empty plot snaps to the plot front and copies its rotation', () => {
    const s = createInitialState(5);
    unlockAll(s);
    const plot = s.plots.find((p) => !s.buildings.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 2))!;
    const pose = snapPose(s, 'house', plot.x + 0.4, plot.y + 0.6, 0.2);
    expect(pose.rot).toBe(plot.rot);
    // The house stands at the plot's front: its centre is half the house depth in from the front edge.
    const toFront = (pose.x - plot.x) * -Math.sin(plot.rot) + (pose.y - plot.y) * Math.cos(plot.rot);
    expect(toFront).toBeCloseTo(-plot.h / 2 + 0.5);
    expect(placementProblem(s, 'house', pose)).toBeNull();
    s.resources = { ...s.resources, wood: 500, reed: 500, clay: 500, stone: 500 };
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'house', x: plot.x + 0.4, y: plot.y + 0.6, rot: 0.2 })).toBeNull();
    const site = s.buildings[s.buildings.length - 1];
    expect(site.rot).toBe(plot.rot);
    expect(site.x).toBeCloseTo(pose.x, 2);
  });

  it('turns a building near a path to run along it, and rounds other turns to 15 degrees', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 16], [14, 18], [22, 16]] });
    const near = snapPose(s, 'field', 15, 14.8, deg(10));
    const line = pathSamples(s.map.paths[0]);
    const tangent = nearestOnPolyline(line, [15, 14.8]).tangent;
    const along = Math.atan2(tangent[1], tangent[0]);
    const off = (near.rot - along) / deg(15);
    expect(Math.abs(off - Math.round(off))).toBeLessThan(0.01);
    expect(Math.abs(near.rot - deg(10))).toBeLessThanOrEqual(deg(7.5) + 1e-9);
    const far = snapPose(s, 'field', 15, 6, deg(37));
    expect(far.rot).toBeCloseTo(deg(30));
    expect(snapPose(s, 'field', 15, 6, deg(38)).rot).toBeCloseTo(deg(45));
    expect(far).toMatchObject({ x: 15, y: 6 });
  });

  it('keeps the player turn near a path, one step at a time, relative to the path', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 16], [14, 18], [22, 16]] });
    const line = pathSamples(s.map.paths[0]);
    const tangent = nearestOnPolyline(line, [15, 16.2]).tangent;
    const along = Math.atan2(tangent[1], tangent[0]);
    const aligned = snapPose(s, 'field', 15, 16.2, along);
    expect(aligned.rot).toBeCloseTo(along);
    const turned = snapPose(s, 'field', 15, 16.2, along + deg(15));
    expect(turned.rot).toBeCloseTo(along + deg(15));
    const again = snapPose(s, 'field', 15, 16.2, along + deg(30));
    expect(again.rot).toBeCloseTo(along + deg(30));
    expect(snapPose(s, 'field', 15, 16.2, deg(0)).rot).not.toBeCloseTo(snapPose(s, 'field', 15, 16.2, deg(15)).rot);
  });

  it('snaps a plot square to a curved path, on the side that was clicked', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [14, 17], [20, 14]] });
    const line = pathSamples(s.map.paths[0]);
    for (const click of [[14, 16.2], [14, 17.8]] as const) {
      expect(markPlot(s, click[0], click[1])).toBeNull();
      const plot = s.plots[s.plots.length - 1];
      const n = nearestOnPolyline(line, [click[0], click[1]]);
      const depth: [number, number] = [-Math.sin(plot.rot), Math.cos(plot.rot)];
      expect(Math.abs(depth[0] * n.tangent[0] + depth[1] * n.tangent[1])).toBeLessThan(0.1);
      expect((plot.x - n.point[0]) * (click[0] - n.point[0]) + (plot.y - n.point[1]) * (click[1] - n.point[1])).toBeGreaterThan(0);
      expect(plot.pathId).toBe(s.map.paths[0].id);
      expect(plot).toMatchObject({ w: balance.placement.plot.width, h: balance.map.plotDepth });
    }
  });

  it('refuses a plot far from any path', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [20, 14]] });
    expect(markPlot(s, 14, 8)).toMatch(/path/);
  });

  it('plans the plot markPlot would make without making it', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [14, 17], [20, 14]] });
    const plan = planPlot(s, 14, 16.2);
    expect(plan).toHaveProperty('box');
    expect(s.plots).toHaveLength(0);
    expect(markPlot(s, 14, 16.2)).toBeNull();
    const { box, pathId } = plan as { box: object; pathId: number };
    expect(s.plots[0]).toMatchObject({ ...box, pathId });
  });

  it('plans a refusal with the reason markPlot gives', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [20, 14]] });
    expect(planPlot(s, 14, 8)).toEqual({ problem: 'Plots must start beside a path' });
    expect(markPlot(s, 14, 8)).toBe('Plots must start beside a path');
  });

  it('removes a plot with removePlot unless a house stands on it', () => {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 14], [20, 14]] });
    markPlot(s, 14, 13.2);
    const plot = s.plots[0];
    expect(applyCommand(s, { type: 'removePlot', plotId: plot.id })).toBeNull();
    expect(s.plots).toHaveLength(0);
    expect(applyCommand(s, { type: 'removePlot', plotId: plot.id })).toMatch(/no such/i);
  });
});

describe('levelling pads', () => {
  function sloped() {
    const s = bareWorld();
    const W = s.map.width + 1;
    s.map.heights = s.map.heights!.map((_, i) => (i % W) * 0.2);
    return s;
  }

  it('flatten the ground inside the footprint and blend it into the slope outside', () => {
    const s = sloped();
    const before = (x: number, y: number) => terrainHeight(s.map, x, y);
    const base = [before(15.4, 10), before(16.9, 10), before(17.3, 10), before(18.5, 10)];
    const nearEdge = base[1];
    addBuilding(s, 'field', { x: 15, y: 10, rot: 0 }, { done: true });
    const pad = s.map.pads[0];
    expect(pad.level).toBeCloseTo(3);
    for (const [x, y] of [[13.6, 8.6], [15, 10], [16.4, 11.4], [16.5, 10]]) expect(terrainHeight(s.map, x, y)).toBeCloseTo(pad.level, 6);
    // Just outside, partway between the level and the slope; further out than the blend, untouched.
    const edge = terrainHeight(s.map, 16.9, 10);
    expect(edge).toBeGreaterThan(pad.level);
    expect(edge).toBeLessThan(nearEdge);
    expect(terrainHeight(s.map, 17.3, 10)).toBeCloseTo(base[2], 9);
    expect(terrainHeight(s.map, 18.5, 10)).toBeCloseTo(base[3], 9);
    expect(base[0]).not.toBeCloseTo(pad.level);
  });

  it('give a pad that touches another the same level', () => {
    const s = sloped();
    addBuilding(s, 'field', { x: 15, y: 10, rot: 0 }, { done: true });
    addBuilding(s, 'field', { x: 18.05, y: 10, rot: 0 }, { done: true });
    expect(s.map.pads[1].level).toBe(s.map.pads[0].level);
    addBuilding(s, 'field', { x: 25, y: 10, rot: 0 }, { done: true });
    expect(s.map.pads[2].level).toBeCloseTo(5);
  });

  it('leave the level of the lake alone', () => {
    const s = sloped();
    const spots: [number, number][] = [[5.9, 4], [6, 4], [4, 4], [5, 3]];
    const before = spots.map(([x, y]) => terrainHeight(s.map, x, y));
    addBuilding(s, 'reedBed', { x: 7.1, y: 4, rot: 0 }, { done: true });
    expect(s.map.pads).toHaveLength(1);
    spots.forEach(([x, y], i) => expect(terrainHeight(s.map, x, y)).toBeCloseTo(before[i], 9));
  });

  it('are taken away when a site is cancelled', () => {
    const s = sloped();
    const before = terrainHeight(s.map, 16.4, 10);
    s.resources.wood = 100;
    applyCommand(s, { type: 'placeBuilding', kind: 'field', x: 15, y: 10, rot: 0 });
    expect(terrainHeight(s.map, 16.4, 10)).not.toBeCloseTo(before);
    applyCommand(s, { type: 'cancelSite', buildingId: s.buildings[0].id });
    expect(s.map.pads).toHaveLength(0);
    expect(terrainHeight(s.map, 16.4, 10)).toBeCloseTo(before);
  });
});

describe('sites and spots', () => {
  it('finds a spot for a field on a new map, and none for a locked kind', () => {
    const s = createInitialState(1);
    unlockAll(s);
    expect(hasSpot(s, 'field')).toBe(true);
    s.unlocked = [];
    expect(hasSpot(s, 'quarry')).toBe(false);
  });

  it('finds no spot for a field once the whole map is covered', () => {
    const s = bareWorld();
    s.map.width = 8;
    s.map.height = 8;
    s.map.regions = [];
    expect(hasSpot(s, 'field')).toBe(true);
    for (const x of [1.5, 4.5, 7.5]) for (const y of [1.5, 4.5, 7.5]) s.buildings.push({ id: 100 + x * 10 + y, kind: 'field', x, y, rot: 0, w: 3, h: 3, progress: 0, required: 10, done: true });
    expect(hasSpot(s, 'field')).toBe(false);
  });

  it('refunds the cost when a site is cancelled, but not for a finished building', () => {
    const s = bareWorld();
    s.resources.wood = 100;
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'field', x: 15, y: 10, rot: 0 })).toBeNull();
    expect(s.resources.wood).toBe(90);
    const site = s.buildings[0];
    expect(applyCommand(s, { type: 'cancelSite', buildingId: site.id })).toBeNull();
    expect(s.resources.wood).toBe(100);
    expect(s.buildings).toHaveLength(0);
    addBuilding(s, 'field', { x: 15, y: 10, rot: 0 }, { done: true });
    expect(applyCommand(s, { type: 'cancelSite', buildingId: s.buildings[0].id })).toMatch(/finished/);
    expect(applyCommand(s, { type: 'cancelSite', buildingId: 9999 })).toMatch(/no such/i);
  });

  it('does not put a cleared bush back onto a path drawn since the site was placed', () => {
    const s = bareWorld();
    s.resources.wood = 100;
    const bush = { id: 501, kind: 'bush' as const, x: 15, y: 10, amount: 0 };
    s.nodes = [bush];
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'field', x: 15, y: 10, rot: 0 })).toBeNull();
    expect(s.nodes).toHaveLength(0);
    s.map.paths.push({ id: 800, points: [[10, 10], [20, 10]], width: balance.paths.width });
    expect(applyCommand(s, { type: 'cancelSite', buildingId: s.buildings[0].id })).toBeNull();
    expect(s.nodes).toHaveLength(0);
  });

  it('puts a cleared bush back when nothing now stands on its spot', () => {
    const s = bareWorld();
    s.resources.wood = 100;
    s.nodes = [{ id: 501, kind: 'bush' as const, x: 15, y: 10, amount: 0 }];
    applyCommand(s, { type: 'placeBuilding', kind: 'field', x: 15, y: 10, rot: 0 });
    applyCommand(s, { type: 'cancelSite', buildingId: s.buildings[0].id });
    expect(s.nodes).toHaveLength(1);
  });

  it('is deterministic: the same seed and commands give the same game', () => {
    const play = () => {
      const s = createInitialState(7);
      unlockAll(s);
      s.resources.wood = 300;
      const pose = poseFor(s, 'field', { rot: deg(20) });
      applyCommand(s, { type: 'placeBuilding', kind: 'field', x: pose.x, y: pose.y, rot: pose.rot });
      const hut = findPose(s, 'woodcutterHut');
      if (hut) applyCommand(s, { type: 'placeBuilding', kind: 'woodcutterHut', x: hut.x, y: hut.y, rot: hut.rot });
      return serialize(s);
    };
    expect(play()).toBe(play());
  });
});

describe('house plot placement is pinned to the plot front', () => {
  function plotWorld() {
    const s = bareWorld();
    applyCommand(s, { type: 'drawPath', points: [[8, 16], [22, 16]] });
    expect(markPlot(s, 15, 15.5)).toBeNull();
    return { s, plot: s.plots[0] };
  }

  it('refuses a second house at the back of an already built plot', () => {
    const { s, plot } = plotWorld();
    const front = plotHousePose(plot, 'house');
    expect(placementProblem(s, 'house', front)).toBeNull();
    addBuilding(s, 'house', front, { done: true });
    const back = { x: front.x + 1.5 * -Math.sin(plot.rot), y: front.y + 1.5 * Math.cos(plot.rot), rot: plot.rot };
    expect(placementProblem(s, 'house', back)).not.toBeNull();
  });

  it('refuses a house off the plot front even on an empty plot', () => {
    const { s, plot } = plotWorld();
    const front = plotHousePose(plot, 'house');
    const back = { x: front.x + 0.6 * -Math.sin(plot.rot), y: front.y + 0.6 * Math.cos(plot.rot), rot: plot.rot };
    expect(placementProblem(s, 'house', back)).toMatch(/front of a house plot/);
  });

  it('refuses a plot-kind building when its plot is already built, with a matching reason', () => {
    const { s, plot } = plotWorld();
    addBuilding(s, 'house', plotHousePose(plot, 'house'), { done: true });
    expect(placementProblem(s, 'storehouse', plotHousePose(plot, 'storehouse'))).toMatch(/already built/);
  });
});

describe('cancelling a site gives the cleared stumps back', () => {
  it('restores the stumps placement cleared, and the field survives a save', () => {
    const s = bareWorld();
    s.nodes = [tree(2, 20, 10, 0.2), { id: 3, kind: 'bush' as const, x: 20.5, y: 10.3, amount: 0 }, tree(4, 26, 4, 0.2)];
    s.resources.wood = 100;
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'field', x: 20, y: 10, rot: 0 })).toBeNull();
    expect(s.nodes.map((n) => n.id)).toEqual([4]);
    const site = s.buildings[0];
    const loaded = deserialize(serialize(s));
    expect(loaded.buildings[0].cleared?.map((n) => n.id)).toEqual([2, 3]);
    expect(applyCommand(loaded, { type: 'cancelSite', buildingId: site.id })).toBeNull();
    expect(loaded.nodes.map((n) => n.id).sort()).toEqual([2, 3, 4]);
    expect(loaded.nodes.find((n) => n.id === 2)).toMatchObject({ x: 20, y: 10, amount: 0.2 });
  });
});
