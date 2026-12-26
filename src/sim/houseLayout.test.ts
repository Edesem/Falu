import balance from './balance.json';
import { addBuilding, plotHousePose } from './building';
import { houseDoor } from './doors';
import { localToWorld, obbCorners, pointInObb, type Pt } from './geom';
import { houseLayout, PLOT_FRONT } from './houseLayout';
import type { HouseOptions } from './map';
import { bedOf, wayTo, yardPoint } from './orders';
import { solidBox } from './solid';
import { createFullVillage } from './state';

const HALF = balance.placement.plot.width / 2;
const BACK = balance.map.plotDepth + PLOT_FRONT;
const at = (i: number, house: Partial<HouseOptions> = {}) =>
  houseLayout({ x: 20 + i * 2.3, y: 30 + (i % 7), plotWidth: balance.placement.plot.width, house: { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5', ...house } });
const street = Array.from({ length: 60 }, (_, i) => i);
const kinds = (['small', 'large'] as const).flatMap((size) => [false, true].map((porch) => ({ size, porch })));

describe('where a house stands on its plot', () => {
  it('goes by the width of its own plot: one from an older save is narrower', () => {
    const b = { x: 20, y: 30, house: { size: 'large' as const, roof: 'thatch' as const, porch: true, shutters: '#3b6ea5' } };
    for (const plotWidth of [undefined, 1.5, 1.75]) {
      const l = houseLayout({ ...b, plotWidth });
      const half = (plotWidth ?? 1.5) / 2;
      expect(l.half).toBe(half);
      expect(l.side * l.centre - l.width / 2).toBeGreaterThan(-half + 0.05);
      expect(half - l.side * l.gate).toBeCloseTo(0.26);
    }
  });

  it('is told the width of the plot it is built on', () => {
    const s = createFullVillage();
    const plot = s.plots[0];
    plot.w = 1.7;
    s.buildings = s.buildings.filter((b) => b.kind !== 'house');
    expect(addBuilding(s, 'house', plotHousePose(plot, 'house')).plotWidth).toBe(1.7);
  });

  it('is the same every time it is asked', () => {
    expect(at(3)).toEqual(at(3));
  });

  it('has its yard and door on the right of some houses and the left of others', () => {
    const right = street.filter((i) => at(i).side === 1).length;
    expect(right).toBeGreaterThan(street.length * 0.3);
    expect(right).toBeLessThan(street.length * 0.7);
  });

  it('keeps its side when a family builds on to it', () => {
    for (const i of street) for (const k of kinds) expect(at(i, k).side).toBe(at(i).side);
  });

  it('differs from house to house in how far back, how long and how wide it is', () => {
    for (const key of ['front', 'length', 'width', 'door'] as const) expect(new Set(street.map((i) => at(i)[key])).size).toBeGreaterThan(20);
  });

  for (const k of kinds) {
    it(`leaves room between the gate and a ${k.size} house${k.porch ? ' with a porch' : ''}, and a way in beside it`, () => {
      for (const i of street) {
        const l = at(i, k);
        // 1.5 m or more to the street fence, and all of it inside the plot.
        expect(l.front - PLOT_FRONT).toBeGreaterThan(0.3);
        expect(l.front + l.length).toBeLessThan(BACK - 0.3);
        const outer = l.side * l.centre - l.width / 2;
        const inner = l.side * l.centre + l.width / 2 + l.porch;
        expect(outer).toBeGreaterThan(-HALF + 0.05);
        // The middle of the gate is clear of the house, and so is a grown-up walking through it.
        expect(l.side * l.gate - inner).toBeGreaterThan(0.1);
        expect(l.side * l.gate).toBeLessThan(HALF - 0.2);
        expect(l.door).toBeGreaterThan(l.front + 0.15);
        expect(l.door).toBeLessThan(l.front + l.length - 0.15);
      }
    });
  }
});

describe('going in and out of a house', () => {
  it('leads through the gate and across the yard, never through a wall or the fence beside the gate', () => {
    const s = createFullVillage();
    const houses = s.buildings.filter((b) => b.kind === 'house');
    expect(houses.length).toBeGreaterThan(2);
    for (const base of houses)
      for (const k of kinds) {
        const b = { ...base, house: { ...base.house!, ...k } };
        const l = houseLayout(b);
        const door = houseDoor(b);
        const local = ([x, y]: Pt): Pt => {
          const [c, sn] = [Math.cos(b.rot), Math.sin(b.rot)];
          return [(x - b.x) * c + (y - b.y) * sn, (y - b.y) * c - (x - b.x) * sn];
        };
        const [step, yard, end] = [door.step!, door.yard!, door].map((p) => local([p[0], p[1]]));
        expect(step[1]).toBeLessThan(PLOT_FRONT);
        // Straight in through the middle of the gate.
        expect(step[0]).toBeCloseTo(l.gate);
        expect(yard[0]).toBeCloseTo(l.gate);
        expect(end[1]).toBeCloseTo(l.door);
        const box = solidBox(b);
        for (let i = 0; i <= 50; i++) {
          const [x, z] = [step[0], step[1] + ((yard[1] - step[1]) * i) / 50];
          expect(pointInObb(localToWorld(b, x, z), box)).toBe(false);
        }
      }
  });

  it('is how a villager leaves home', () => {
    const s = createFullVillage();
    const v = s.villagers.find((p) => p.familyId !== undefined && bedOf(s, p)?.yard)!;
    const bed = bedOf(s, v)!;
    const way = wayTo(s, bed, [bed.step![0], bed.step![1]]);
    expect([...way[0].slice(0, 2)]).toEqual([bed[0], bed[1]]);
    expect(way[1]).toEqual(bed.yard);
    expect([way[2][0], way[2][1]]).toEqual(bed.step);
  });
});

it('is solid where its walls and porch are, and the yard beside it is open', () => {
  const s = createFullVillage();
  s.buildings = [];
  const plot = s.plots[0];
  const b = addBuilding(s, 'house', plotHousePose(plot, 'house'), { done: true });
  for (const k of kinds) {
    b.house = { ...b.house!, ...k };
    const l = houseLayout(b);
    const box = solidBox(b);
    expect(pointInObb(localToWorld(b, l.centre, l.front + l.length / 2), box)).toBe(true);
    expect(pointInObb(localToWorld(b, l.centre, l.front - 0.05), box)).toBe(false);
    expect(pointInObb(yardPoint(b), box)).toBe(false);
    expect(pointInObb(yardPoint(b), plot)).toBe(true);
    for (const c of obbCorners(box)) expect(pointInObb(c, plot)).toBe(true);
  }
});
