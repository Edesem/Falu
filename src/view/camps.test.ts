// @vitest-environment jsdom
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { WORK_DAY } from '../sim/orders';
import { blockedAt } from '../sim/pathfinding';
import type { GameState } from '../sim/state';
import { bareWorld } from '../sim/testing/testPose';
import { buildCamp, Camps, campSites, TENT_REACH, turnInOn } from './camps';
import { ADULT_HEIGHT, METRES_PER_UNIT } from './scale';

type Pt = [number, number];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Open meadow with the first `n` villagers sent to stand at `at`, too far from the clearing where they sleep. */
function campedVillage(n: number, at: Pt = [40, 14]): GameState {
  const s = bareWorld();
  s.map.regions = [];
  s.map.clearing = { x: 6, y: 12, w: 4, h: 4 };
  for (const v of s.villagers) v.job = 'idle';
  for (const v of s.villagers.slice(0, n)) v.task = { type: 'go', x: at[0], y: at[1], fromX: at[0], fromY: at[1], walked: 1, previousJob: 'idle' };
  return s;
}

describe('the camping distance', () => {
  it('is 100 m in the drawn world', () => {
    expect(balance.orders.campDistance * METRES_PER_UNIT).toBe(100);
  });
});

describe('where a camp is pitched', () => {
  const s = campedVillage(0);

  it('has the tent and the fire beside the camper, not on top of them', () => {
    const [site] = campSites(s, [{ id: 1, at: [20, 14] }]);
    expect(dist([site.x, site.y], [20, 14])).toBeGreaterThan(TENT_REACH);
    expect(dist([site.x, site.y], [20, 14])).toBeLessThan(1);
    expect(dist(site.fire, [20, 14])).toBeGreaterThan(0.25);
    expect(dist(site.fire, [20, 14])).toBeLessThan(0.7);
    expect(dist(site.fire, [site.x, site.y])).toBeGreaterThan(TENT_REACH + 0.1); // the canvas is out of the flames
  });

  it('shares one camp between people standing together, and gives others their own', () => {
    const sites = campSites(s, [{ id: 1, at: [20, 14] }, { id: 2, at: [20.5, 14] }, { id: 3, at: [27, 14] }]);
    expect(sites.map((c) => c.folk)).toEqual([[1, 2], [3]]);
    expect(dist([sites[0].x, sites[0].y], [20.5, 14])).toBeGreaterThan(TENT_REACH);
    expect(dist(sites[0].fire, [20.5, 14])).toBeGreaterThan(0.15);
  });

  it('turns the tent away from a tree', () => {
    const w = campedVillage(0);
    for (const [x, y] of [[20.6, 14], [20, 14.6], [19.4, 14]]) w.nodes.push({ id: w.nodes.length + 9000, kind: 'tree', x, y, amount: 50 } as GameState['nodes'][number]);
    const [site] = campSites(w, [{ id: 1, at: [20, 14] }]);
    expect(blockedAt(w, site.x, site.y)).toBe(false);
    expect(blockedAt(w, ...site.fire)).toBe(false);
  });
});

describe('a camp where dark falls on a bridge', () => {
  it('is pitched on the bank, not in the water', () => {
    const w = campedVillage(0);
    w.map.regions = [{ kind: 'pond', points: [[18.2, 12.2], [21.8, 12.2], [21.8, 15.8], [18.2, 15.8]] }];
    const [site] = campSites(w, [{ id: 1, at: [20, 14] }]);
    expect(blockedAt(w, site.x, site.y)).toBe(false);
    expect(blockedAt(w, ...site.fire)).toBe(false);
    expect(dist([site.x, site.y], [20, 14])).toBeLessThan(5);
  });
});

describe('the camp model', () => {
  it('is a small tent: a grown-up has to stoop to get in, and can lie down inside', () => {
    const tent = buildCamp().getObjectByName('tent')!;
    const size = new THREE.Box3().setFromObject(tent).getSize(new THREE.Vector3());
    expect(size.y).toBeLessThan(ADULT_HEIGHT * 1.15);
    expect(size.y).toBeGreaterThan(ADULT_HEIGHT * 0.6);
    expect(size.z).toBeGreaterThan(ADULT_HEIGHT);
    expect(size.z).toBeLessThan(ADULT_HEIGHT * 2);
  });
});

describe('camps through the evening and the morning', () => {
  const dusk = WORK_DAY.leaveWork;

  it('stand from dusk until they are packed up at dawn', () => {
    const s = campedVillage(2);
    const camps = new Camps();
    camps.update(s, 0.5, 0, 0);
    expect(camps.group.children).toHaveLength(0);
    camps.update(s, dusk + 0.05, 0.5, 1);
    expect(camps.group.children).toHaveLength(1);
    expect(camps.group.children[0].getObjectByName('tent')!.scale.x).toBe(1);
    for (const v of s.villagers.slice(0, 2)) v.camp = { x: 40, y: 14 };
    camps.update(s, 0.001, 0, 2);
    expect(camps.group.children).toHaveLength(1);
    camps.update(s, 0.1, 0, 3);
    expect(camps.group.children).toHaveLength(0);
  });

  it('glow brighter the darker it is', () => {
    const s = campedVillage(1);
    const camps = new Camps();
    const glow = () => ((camps.group.getObjectByName('glow') as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity;
    camps.update(s, dusk + 0.05, 0, 1);
    const early = glow();
    camps.update(s, dusk + 0.05, 1, 1);
    expect(glow()).toBeGreaterThan(early * 2);
  });

  it('tell a camper where the fire is, to turn to', () => {
    const s = campedVillage(1);
    const camps = new Camps();
    camps.update(s, dusk + 0.05, 1, 1);
    const fire = camps.fireOf(s.villagers[0].id)!;
    expect(dist(fire, [40, 14])).toBeLessThan(0.7);
    expect(camps.fireOf(s.villagers[1].id)).toBeNull();
  });

  it('take the campers in for the night, after a while by the fire, and let them out at dawn', () => {
    const s = campedVillage(2);
    const camps = new Camps();
    const at: Pt = [40, 14];
    const [me, other] = s.villagers;
    const [site] = campSites(s, [{ id: me.id, at }, { id: other.id, at }]);
    const see = (f: number, from = at) => {
      camps.update(s, f, 1, f);
      return camps.place(me.id, from, f);
    };
    expect(see(dusk + 0.01)).toEqual({ at, inside: false });
    // On the way in they are still to be seen, coming to the opening.
    const step = see(turnInOn(0) + 0.0006);
    expect(step.inside).toBe(false);
    expect(dist(step.at, [site.x, site.y])).toBeLessThan(dist(at, [site.x, site.y]));
    for (const f of [turnInOn(0) + 0.01, 0.9, 0.999]) {
      const night = see(f);
      expect(night.inside).toBe(true);
      expect(dist(night.at, [site.x, site.y])).toBeLessThan(1e-6);
    }
    for (const v of [me, other]) v.camp = { x: at[0], y: at[1] };
    // Out by the fire from the first moment: the game may be paused there, and nobody can stand up in the tent.
    expect(see(0)).toEqual({ at, inside: false });
  });

  it('leave everyone who is not camping where they are', () => {
    const s = campedVillage(1);
    const camps = new Camps();
    camps.update(s, 0.95, 1, 1);
    expect(camps.place(s.villagers[1].id, [3, 4], 0.95)).toEqual({ at: [3, 4], inside: false });
  });

  it('press the grass flat under the tent and the fire', () => {
    const s = campedVillage(1);
    const camps = new Camps();
    expect(camps.treads()).toEqual([]);
    camps.update(s, dusk + 0.05, 1, 1);
    const [site] = campSites(s, [{ id: s.villagers[0].id, at: [40, 14] }]);
    const under = (p: Pt) => camps.treads().some((t) => dist([t.x, t.z], p) < 0.05);
    expect(under([site.x, site.y])).toBe(true);
    expect(under(site.fire)).toBe(true);
  });
});
