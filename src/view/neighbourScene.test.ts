import balance from '../sim/balance.json';
import { obbCorners, obbOverlap, obbCircleOverlap } from '../sim/geom';
import { buildingObb } from '../sim/building';
import { createFullVillage, createInitialState } from '../sim/state';
import { inWater } from '../sim/world';
import { neighbourScene, neighbourBuildings } from './neighbourScene';

const R = balance.neighbours.radius;

function world(seed = 17) {
  const s = createInitialState(seed);
  for (const n of s.neighbours) n.foundOn = 1;
  return s;
}

describe('the scene of a neighbouring village', () => {
  it('is drawn only once the village is found', () => {
    const s = createInitialState(17);
    expect(neighbourBuildings(s)).toEqual([]);
    s.neighbours[0].foundOn = 1;
    expect(neighbourBuildings(s).length).toBeGreaterThan(0);
  });

  it('has a church of its people and more houses the bigger it is', () => {
    const s = world();
    const n = s.neighbours[0];
    const count = (size: typeof n.size, culture: typeof n.culture) => {
      n.size = size;
      n.culture = culture;
      return neighbourScene(s, 0);
    };
    const houses = (size: typeof n.size) => count(size, 'saxon').filter((p) => p.building.kind === 'house').length;
    expect([houses('small'), houses('middling'), houses('large')]).toEqual([3, 4, 6]);
    expect(count('small', 'saxon')[0].building.kind).toBe('lutheranChurch');
    expect(['orthodoxChurch', 'greekCatholicChurch']).toContain(count('small', 'romanian')[0].building.kind);
    for (const p of count('small', 'romanian')) expect(p.look.home?.culture ?? 'romanian').toBe('romanian');
  });

  it('keeps every building on its own ground, apart, dry, and with an open green in the middle', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = world(seed);
      for (const culture of ['hungarian', 'romanian', 'saxon'] as const)
        s.neighbours.forEach((n, i) => {
          n.culture = culture;
          n.size = 'large';
          const boxes = neighbourScene(s, i).map((p) => buildingObb(p.building));
          boxes.forEach((box, at) => {
            for (const [x, y] of obbCorners(box)) {
              expect(Math.hypot(x - n.x, y - n.y)).toBeLessThanOrEqual(R + 0.5);
              expect(inWater(s.map, x, y)).toBe(false);
            }
            expect(obbCircleOverlap(box, [n.x, n.y], 0.3)).toBe(false);
            for (const other of boxes.slice(at + 1)) expect(obbOverlap(box, other, 0)).toBe(false);
          });
        });
    }
  });

  it('never stands its church in water', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = world(seed);
      s.neighbours.forEach((_, i) => {
        const o = buildingObb(neighbourScene(s, i)[0].building);
        for (const fx of [-0.5, -0.25, 0, 0.25, 0.5])
          for (const fy of [-0.5, -0.25, 0, 0.25, 0.5]) expect(inWater(s.map, o.x + fx * o.w, o.y + fy * o.h), `seed ${seed}, village ${i}`).toBe(false);
      });
    }
  }, 60_000);

  it('is the same every time, and no two buildings share an id with each other or the village', () => {
    const s = world();
    expect(neighbourBuildings(s)).toEqual(neighbourBuildings(s));
    const ids = neighbourBuildings(s).map((p) => p.building.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toBeLessThan(0);
  });
});

describe('a village left off the map', () => {
  it('has no scene', () => {
    expect(neighbourBuildings(createFullVillage(4))).toEqual([]);
  });
});
