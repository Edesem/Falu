import balance from '../sim/balance.json';
import { calendarOf } from '../sim/calendar';
import { distanceToRegion, inRegion } from '../sim/world';
import { createFullVillage } from '../sim/state';
import { DAY_START_HOUR } from './daylight';
import { homeOf, workplaceOf, villagerPosition } from './positions';

describe('villager positions', () => {
  const s = createFullVillage();
  const farmer = s.villagers.find((v) => v.name === 'István')!;
  const idle = s.villagers.find((v) => v.name === 'Zsófia')!;

  it('home is the family house', () => {
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === farmer.familyId)!;
    expect(homeOf(s, farmer)).toEqual([house.x + 0.5, house.y + 0.5]);
  });

  it('a farmer works at a field', () => {
    const [x, y] = workplaceOf(s, farmer);
    const field = s.buildings.find((b) => b.kind === 'field' && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    expect(field).toBeDefined();
  });

  it('a farmer has no trip to the fields in winter, when they yield nothing', () => {
    const w = createFullVillage();
    w.day = 3 * balance.daysPerSeason;
    expect(calendarOf(w.day).season).toBe('winter');
    const f = w.villagers.find((v) => v.job === 'farmer')!;
    expect(f).toBeDefined();
    expect(workplaceOf(w, f)).toEqual(homeOf(w, f));
    expect(villagerPosition(w, f, 0.3)).toEqual(homeOf(w, f));
  });

  it('a woodcutter still works outdoors in winter, when the work yields something', () => {
    const w = createFullVillage();
    w.day = 3 * balance.daysPerSeason;
    const cutter = w.villagers.find((v) => v.job === 'woodcutter')!;
    expect(workplaceOf(w, cutter)).not.toEqual(homeOf(w, cutter));
  });

  it('idle villagers stay home', () => {
    expect(workplaceOf(s, idle)).toEqual(homeOf(s, idle));
  });

  it('walks from home in the morning to work at midday and back at night', () => {
    expect(villagerPosition(s, farmer, 0)).toEqual(homeOf(s, farmer));
    expect(villagerPosition(s, farmer, 0.3)).toEqual(workplaceOf(s, farmer));
    expect(villagerPosition(s, farmer, 1)).toEqual(homeOf(s, farmer));
  });

  it('works while the sun is up and is home for the night', () => {
    const at = (hour: number) => villagerPosition(s, farmer, ((hour - DAY_START_HOUR + 24) % 24) / 24);
    expect(at(10)).toEqual(workplaceOf(s, farmer));
    expect(at(16)).toEqual(workplaceOf(s, farmer));
    expect(at(22)).toEqual(homeOf(s, farmer));
    expect(at(2)).toEqual(homeOf(s, farmer));
  });

  it('someone gathering walks out to the node, works there and comes back with a load', () => {
    const g = createFullVillage();
    const who = g.villagers.find((v) => v.age >= 20)!;
    const home = homeOf(g, who);
    g.nodes = [{ id: 1, kind: 'tree', x: Math.floor(home[0]) + 6.3, y: Math.floor(home[1]) + 0.7, amount: 100 }];
    who.job = 'idle';
    who.task = { type: 'gather', nodeId: 1, kind: 'tree', x: g.nodes[0].x, y: g.nodes[0].y, trip: 0, previousJob: 'idle' };
    const at = [g.nodes[0].x, g.nodes[0].y];
    expect(villagerPosition(g, who, 0)).toEqual(home);
    const seen = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((f) => villagerPosition(g, who, f));
    expect(seen.some((p) => p[0] === at[0] && p[1] === at[1])).toBe(true); // working at the node
    expect(seen[0][0]).toBeGreaterThan(home[0]); // on the way out
  });
});

describe('fishers', () => {
  it('stand on the bank, close to the lake polygon, never in the water', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = createFullVillage(seed);
      s.day = 0;
      const people = s.villagers.slice(0, 4);
      people.forEach((v) => (v.job = 'fisher'));
      for (const v of people) {
        const [x, y] = workplaceOf(s, v);
        expect(inRegion(s.map, 'pond', x, y)).toBe(false);
        expect(distanceToRegion(s.map, 'pond', x, y)).toBeLessThan(0.6);
      }
    }
  });
});
