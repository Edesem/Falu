import { applyCommand } from './commands';
import { bearsBerries, gatherable, generateNodes } from './nodes';
import { homePoint } from './orders';
import { calendarOf } from './calendar';
import balance from './balance.json';
import { createFullVillage, type GameState } from './state';
import { tileAt } from './map';
import { advanceDay } from './tick';

const D = balance.daysPerSeason;
const bushesOf = (s: GameState) => s.nodes.filter((n) => n.kind === 'bush');

function runTo(s: GameState, day: number) {
  while (s.day < day) advanceDay(s);
}

describe('bush placement', () => {
  const s = createFullVillage(1);
  const bushes = bushesOf(s);

  it('lays bushes out the same for the same seed', () => {
    expect(bushesOf(createFullVillage(1))).toEqual(bushes);
    expect(bushesOf(createFullVillage(2))).not.toEqual(bushes);
  });

  it('stands them on open meadow in clusters', () => {
    expect(bushes.length).toBeGreaterThanOrEqual(20);
    for (const b of bushes) expect(tileAt(s.map, Math.floor(b.x), Math.floor(b.y))!.terrain).toBe('meadow');
    for (const b of bushes) {
      const near = bushes.some((o) => o !== b && Math.hypot(o.x - b.x, o.y - b.y) <= 3);
      expect(near).toBe(true);
    }
  });

  it('puts most clusters at the forest edge', () => {
    const nearForest = (x: number, y: number) => {
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) if (tileAt(s.map, x + dx, y + dy)?.terrain === 'forest') return true;
      return false;
    };
    const share = bushes.filter((b) => nearForest(Math.floor(b.x), Math.floor(b.y))).length / bushes.length;
    expect(share).toBeGreaterThan(0.5);
  });

  it('keeps bushes off the village', () => {
    for (const b of generateNodes(s.map, 1).filter((n) => n.kind === 'bush'))
      expect(tileAt(s.map, Math.floor(b.x), Math.floor(b.y))!.buildingId).toBeUndefined();
  });
});

describe('berry seasons', () => {
  it('bear berries only in summer and autumn', () => {
    expect(bearsBerries(0)).toBe(false); // spring
    expect(bearsBerries(D)).toBe(true); // summer
    expect(bearsBerries(2 * D)).toBe(true); // autumn
    expect(bearsBerries(3 * D)).toBe(false); // winter
  });

  it('cannot be picked in spring or winter, even when full', () => {
    const s = createFullVillage(1);
    const bush = bushesOf(s)[0];
    expect(gatherable(s, bush)).toBe(false);
    s.day = D;
    expect(gatherable(s, bush)).toBe(true);
    s.day = 3 * D;
    expect(gatherable(s, bush)).toBe(false);
  });

  it('refuses an order to pick in spring with the season named', () => {
    const s = createFullVillage(1);
    const who = s.villagers.find((v) => v.age >= 20)!;
    const bush = bushesOf(s)[0];
    const r = applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: bush.id } });
    expect(r).toBe('There are no berries in spring');
  });

  it('are refilled at the start of summer, and only then', () => {
    const s = createFullVillage(1);
    const full = bushesOf(s).map((b) => b.amount);
    runTo(s, D);
    for (const b of bushesOf(s)) b.amount = 0;
    runTo(s, D + 1);
    expect(bushesOf(s).every((b) => b.amount === 0)).toBe(true);
    runTo(s, 4 * D);
    expect(calendarOf(s.day).season).toBe('spring');
    expect(bushesOf(s).every((b) => b.amount === 0)).toBe(true);
    runTo(s, 5 * D);
    expect(calendarOf(s.day).season).toBe('summer');
    expect(bushesOf(s).map((b) => b.amount)).toEqual(full);
  });

  it('does not refill in autumn', () => {
    const s = createFullVillage(1);
    runTo(s, D);
    for (const b of bushesOf(s)) b.amount = 0;
    runTo(s, 2 * D + 1);
    expect(bushesOf(s).every((b) => b.amount === 0)).toBe(true);
  });
});

describe('the lean year', () => {
  function pickingFamily() {
    const s = createFullVillage(7);
    const adults = s.villagers.filter((v) => v.age >= 16 && v.age < 60).slice(0, 2);
    const child = s.villagers.find((v) => v.age >= 8 && v.age < 14);
    const crew = child ? [...adults, child] : adults;
    s.families = s.families.slice(0, 1);
    s.villagers = s.villagers.filter((v) => crew.includes(v));
    for (const v of s.villagers) {
      v.job = 'idle';
      v.spouseId = undefined; // no babies to change the sums
    }
    s.resources.food = 2.5 * D; // enough for a lean spring
    return { s, crew };
  }

  it('has berries enough on the map to feed a family of three through to spring', () => {
    const { s } = pickingFamily();
    const total = bushesOf(s).reduce((t, b) => t + b.amount, 0);
    const need = 2.5 * 3 * D; // summer, autumn and winter
    expect(total).toBeGreaterThanOrEqual(need);
    expect(total).toBeLessThan(need * 1.8);
  });

  it('lets pickers just about store enough for winter', () => {
    const { s, crew } = pickingFamily();
    runTo(s, D);
    const [hx, hy] = homePoint(s, crew[0]);
    const nearest = bushesOf(s).sort(
      (a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy),
    );
    for (const v of crew)
      applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: nearest[0].id } });
    runTo(s, 3 * D);
    expect(s.resources.food).toBeGreaterThanOrEqual(2.5 * D * 0.9);
  });
});

describe('the end of the berry season', () => {
  it('tells pickers the berries are over, not that the bushes ran out', () => {
    const s = createFullVillage(7);
    const who = s.villagers.find((v) => v.age >= 20)!;
    for (const v of s.villagers) v.job = 'idle';
    s.resources.food = 200;
    s.day = 3 * D - 1; // last day of autumn
    const bush = bushesOf(s)[0];
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: bush.id } });
    advanceDay(s); // winter begins
    advanceDay(s);
    expect(who.task).toBeUndefined();
    const text = s.log.map((l) => l.text).join('\n');
    expect(text).toMatch(/berry season is over/);
    expect(text).not.toMatch(/no more bushes/);
  });
});
