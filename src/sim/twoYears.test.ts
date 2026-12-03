import { freeSpots } from './building';
import { applyCommand } from './commands';
import { activeFamilies, createInitialState, type GameState } from './state';
import { advanceDay } from './tick';

/** A simple, sensible player: builds the basics, keeps wood up, feasts, welcomes families. */
function play(s: GameState, log: string[]) {
  const cmd = (c: Parameters<typeof applyCommand>[1]) => {
    const err = applyCommand(s, c);
    if (err) log.push(`day ${s.day}: ${c.type} ${'kind' in c ? c.kind : ''} → ${err}`);
    return err;
  };
  const build = (kind: 'reedBed' | 'clayPit' | 'green' | 'field' | 'storehouse') => {
    const [spot] = freeSpots(s, kind);
    if (spot) cmd({ type: 'placeBuilding', kind, x: spot[0], y: spot[1] });
  };
  if (s.day === 0) {
    build('reedBed');
    build('clayPit');
    build('green');
    cmd({ type: 'changeJobCount', job: 'woodcutter', delta: 1 });
  }
  if (s.day === 12) {
    cmd({ type: 'changeJobCount', job: 'reedCutter', delta: 1 });
    cmd({ type: 'changeJobCount', job: 'clayDigger', delta: 1 });
  }
  if (s.day % 120 === 45) cmd({ type: 'setFeast', amount: 80 });
  if (s.day % 30 === 20 && s.resources.reed >= 30 && s.resources.clay >= 30 && s.resources.wood >= 200) {
    // Mark a new plot at the end of the street and build a house on it.
    for (let x = 12; x < s.map.width; x++) {
      if (!cmd({ type: 'markPlot', x, y: 12 })) {
        cmd({ type: 'placeBuilding', kind: 'house', x, y: 12 });
        break;
      }
      log.pop();
    }
  }
  if (s.festival.offer) cmd({ type: 'chooseNewcomers', picks: [0] });
  s.festival.result = undefined;
  for (const d of [...s.decisions]) cmd({ type: 'resolveDecision', decisionId: d.id, accept: true });
  for (const v of s.villagers) {
    if (v.job === 'idle' && v.age >= 15) {
      const err = applyCommand(s, { type: 'setJob', villagerId: v.id, job: s.resources.wood < 300 ? 'woodcutter' : 'builder' });
      if (err) applyCommand(s, { type: 'setJob', villagerId: v.id, job: 'builder' });
    }
  }
  if (s.market?.open) {
    // Babies mean more mouths: sell spare wood and buy food for the winter ahead.
    if (s.resources.wood > 300) cmd({ type: 'trade', neighbour: 0, resource: 'wood', amount: -40 });
    if (s.resources.food < 300) for (const n of [0, 1, 2]) applyCommand(s, { type: 'trade', neighbour: n, resource: 'food', amount: 40 });
    cmd({ type: 'closeMarket' });
  }
  s.summary = undefined;
}

describe('two years', () => {
  it('a sensible player gets through two years: a festival, newcomers, and nobody leaves', () => {
    const s = createInitialState(11);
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
    expect(s.families.filter((f) => f.leftOnDay !== undefined)).toEqual([]);
    expect(activeFamilies(s).length).toBeGreaterThan(4);
    expect(worstHardship).toBeLessThan(5);
  });
});
