import { plotUnbuilt } from './sites';
import { canAfford, plotHousePose, plotBuilt } from './building';
import { effectiveBuildingCost } from './cultures';
import { BUILDING_SPECS } from './map';
import { findPose } from './testing/testPose';
import { applyCommand } from './commands';
import { REGIONS } from './newGame';
import { activeFamilies, type GameState } from './state';
/** These tests place things anywhere on the map, so the fog is lifted. */
import { createOpenFullVillage as createFullVillage } from './testing/openMap';
import { advanceDay } from './tick';
import { unlockAll } from './unlocks';

/** Places a hut among the most trees that no hut reaches, near the village; every fifth tree is tried as the middle, to keep it quick. */
function buildSecondHut(s: GameState) {
  const R = BUILDING_SPECS.woodcutterHut.radius ?? 14;
  const huts = s.buildings.filter((b) => b.kind === 'woodcutterHut');
  const open = s.nodes.filter((n) => n.kind === 'tree').filter((t) => huts.every((h) => Math.hypot(t.x - h.x, t.y - h.y) > R));
  let best: { x: number; y: number; count: number } | undefined;
  open.forEach((t, i) => {
    if (i % 5 || Math.hypot(t.x - 20, t.y - 14) > 35) return;
    const count = open.filter((o) => Math.hypot(o.x - t.x, o.y - t.y) <= R).length;
    if (!best || count > best.count) best = { x: t.x, y: t.y, count };
  });
  const spot = best && findPose(s, 'woodcutterHut', { near: [best.x, best.y] });
  if (spot) applyCommand(s, { type: 'placeBuilding', kind: 'woodcutterHut', x: spot.x, y: spot.y, rot: spot.rot });
}

/** A simple, sensible player: builds the basics, keeps wood up, feasts, welcomes families. */
function play(s: GameState, log: string[]) {
  const cmd = (c: Parameters<typeof applyCommand>[1]) => {
    const err = applyCommand(s, c);
    if (err) log.push(`day ${s.day}: ${c.type} ${'kind' in c ? c.kind : ''} → ${err}`);
    return err;
  };
  const build = (kind: 'reedBed' | 'clayPit' | 'green' | 'field' | 'storehouse') => {
    const spot = findPose(s, kind, { near: [20, 14] });
    if (spot) cmd({ type: 'placeBuilding', kind, x: spot.x, y: spot.y, rot: spot.rot });
  };
  if (s.day === 0) {
    unlockAll(s); // this player has already learned everything
    s.resources.stone = 100; // and has stone put by for a few houses, as no quarry is built here
    build('reedBed');
    build('clayPit');
    build('green');
    cmd({ type: 'changeJobCount', job: 'woodcutter', delta: 1 });
  }
  // One hut's reach can hold too few trees for two winters on thin land, so a second hut goes where the most wood is left over.
  if (s.day >= 5 && s.buildings.filter((b) => b.kind === 'woodcutterHut').length < 2) buildSecondHut(s);
  if (s.day === 12) {
    cmd({ type: 'changeJobCount', job: 'reedCutter', delta: 1 });
    cmd({ type: 'changeJobCount', job: 'clayDigger', delta: 1 });
  }
  // Set aside in the summer before the harvest: a feast goes to the next festival that has one, so farsang would eat it in winter.
  if (s.day === 145) cmd({ type: 'setFeast', amount: 80 });
  if ([20, 21].includes(s.day % 30) && canAfford(s, effectiveBuildingCost(s, 'house')) && s.resources.wood >= 280) {
    // Mark a new plot at the end of the street, and build a house on it the next day, once the builders have laid it.
    const free = s.plots.find((p) => !plotBuilt(s, p) && !plotUnbuilt(p));
    if (free) {
      const pose = plotHousePose(free, 'house');
      cmd({ type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot });
    } else if (s.day % 30 === 20) {
      let marked = false;
      for (const y of [12.5, 14.5])
        for (let x = 12.5; x < 27 && !marked; x += 1) {
          marked = !cmd({ type: 'markPlot', x, y });
          if (!marked) log.pop();
        }
    }
  }
  // The village grows by itself, so it needs a field and its two farmers for every six people.
  const fields = s.buildings.filter((b) => b.kind === 'field').length;
  if (s.day % 15 === 1 && fields * 6 < s.villagers.length) build('field');
  while (s.villagers.filter((v) => v.job === 'farmer').length * 3 < s.villagers.length && !applyCommand(s, { type: 'changeJobCount', job: 'farmer', delta: 1 }));
  if (s.festival.offer) cmd({ type: 'chooseNewcomers', picks: s.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined) ? [0] : [] });
  s.festival.result = undefined;
  for (const d of [...s.decisions]) cmd({ type: 'resolveDecision', decisionId: d.id, accept: true });
  for (const v of s.villagers) {
    if (v.job === 'idle' && v.age >= 15) {
      const err = applyCommand(s, { type: 'setJob', villagerId: v.id, job: s.resources.wood < 300 ? 'woodcutter' : 'builder' });
      if (err) applyCommand(s, { type: 'setJob', villagerId: v.id, job: 'builder' });
    }
  }
  // Every house needs clay: if everyone found other work, a builder or a spare woodcutter goes to the pit.
  const working = (job: string) => s.villagers.filter((v) => v.job === job);
  const spare = working('builder')[0] ?? working('woodcutter')[1];
  if (!working('clayDigger').length && spare) applyCommand(s, { type: 'setJob', villagerId: spare.id, job: 'clayDigger' });
  if (s.market?.open) {
    if (s.resources.food < 150) cmd({ type: 'trade', neighbour: 2, resource: 'food', amount: 40 });
    cmd({ type: 'closeMarket' });
  }
  s.summary = undefined;
}

describe('two years', () => {
  // Each region's own land (`newGame.ts`) under its yields and winters (`folkRegions.ts`): no region may be unwinnable.
  it.each(REGIONS)('a sensible player gets through two years in %s: a festival, newcomers, and nobody leaves', (region) => {
    const s = createFullVillage(6, 'T', { region: REGIONS.indexOf(region) });
    s.folkRegion = region;
    const log: string[] = [];
    let worstHardship = 0;
    while (s.day < 240) {
      play(s, log);
      advanceDay(s);
      for (const f of s.families) worstHardship = Math.max(worstHardship, f.hardshipDays);
    }
    expect(s.day).toBe(240);
    expect(s.log.some((e) => e.text.includes('harvest festival scored'))).toBe(true);
    expect(s.families.length).toBeGreaterThan(4);
    // Old families may die out in these years; nobody packs up and goes.
    expect(s.families.filter((f) => f.leftOnDay !== undefined && !f.lineEnded)).toEqual([]);
    expect(activeFamilies(s).length).toBeGreaterThan(4);
    expect(worstHardship).toBeLessThan(5);
  }, 60_000);
});
