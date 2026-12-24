import balance from '../sim/balance.json';
import { eventById, type EventOption } from '../sim/events';
import { storageCap } from '../sim/building';
import { PASSING_PLACES, PLACES } from '../sim/placeCards';
import { EVENTS } from '../sim/events';
import { createInitialState } from '../sim/state';
import { dailyHeatingNeed } from '../sim/winter';
import { fmt } from './labels';
import { optionOutcomes } from './optionOutcomes';

const fresh = () => createInitialState(1);
const option = (id: string, i: number): EventOption => eventById(id)!.options[i];

describe('optionOutcomes', () => {
  it('names the goods, Renown and happy days an option brings', () => {
    expect(optionOutcomes(fresh(), option('old-orchard', 0))).toEqual(['+45 food']);
    expect(optionOutcomes(fresh(), option('ruined-chapel', 1))).toEqual(['+4 Renown', 'Happy village for 5 days']);
    expect(optionOutcomes(fresh(), option('sweet-spring', 0))).toEqual(['+25 coins']);
  });

  it('says that helping a neighbour draws their people, when one is known', () => {
    const s = fresh();
    const line = 'A neighbour’s people will think well of us';
    expect(optionOutcomes(s, option('poor-harvest', 0))).not.toContain(line);
    s.neighbours[0].foundOn = 0;
    expect(optionOutcomes(s, option('poor-harvest', 0))).toContain(line);
  });

  it('promises only the happy days that would be added', () => {
    const s = fresh();
    const chapel = () => optionOutcomes(s, option('ruined-chapel', 1))[1];
    s.festival.joyUntilDay = s.day + 2;
    expect(chapel()).toBe('Happy village for 3 more days');
    s.festival.joyUntilDay = s.day + 4;
    expect(chapel()).toBe('Happy village for 1 more day');
    s.festival.joyUntilDay = s.day + 10;
    expect(chapel()).toBe('Already happy for 10 days');
    expect(optionOutcomes(s, option('wild-bees', 0))[0]).toContain('60% chance: +35 food, already happy for 10 days');
    s.festival.joyUntilDay = s.day - 3;
    expect(chapel()).toBe('Happy village for 5 days');
  });

  it('shows both ways a gamble can go, with their chances', () => {
    expect(optionOutcomes(fresh(), option('wild-bees', 0))).toEqual(['60% chance: +35 food, happy village for 4 days\nOtherwise: +8 food']);
  });

  it('says when nothing changes', () => {
    expect(optionOutcomes(fresh(), option('lost-goose', 0))).toEqual(['Nothing changes']);
    expect(optionOutcomes(fresh(), option('mushrooms', 1))).toEqual(['Nothing changes']);
  });

  it('does not promise more lost goods than are in store', () => {
    const s = fresh();
    s.resources.reed = 3;
    expect(optionOutcomes(s, option('spring-flood', 1))).toEqual(['-3 reed']);
  });

  it('warns when the stores cannot hold it all, except for coins', () => {
    const s = fresh();
    s.families = []; // no hearths burn, so no room opens up in the woodpile during the day
    s.resources.wood = storageCap(s) - 10;
    expect(optionOutcomes(s, option('charcoal-camp', 0))).toEqual(['+80 wood (room for only 10)']);
    s.resources.wood = storageCap(s);
    expect(optionOutcomes(s, option('charcoal-camp', 0))).toEqual(['+80 wood (no room in the stores)']);
    s.resources.coins = 100000;
    expect(optionOutcomes(s, option('sweet-spring', 0))).toEqual(['+25 coins']);
  });

  it('counts what the day will use up before the stores are trimmed', () => {
    const s = fresh();
    s.day = 3 * balance.daysPerSeason; // winter: the hearths burn wood
    s.nodes = s.nodes.filter((n) => n.kind !== 'tree'); // and none is cut
    const burned = dailyHeatingNeed(s);
    expect(burned).toBeGreaterThanOrEqual(1);
    s.resources.wood = storageCap(s);
    expect(optionOutcomes(s, option('charcoal-camp', 0))).toEqual([`+80 wood (room for only ${fmt(Math.floor(burned))})`]);
    s.resources.wood = storageCap(s) - (80 - burned);
    expect(optionOutcomes(s, option('charcoal-camp', 0))).toEqual(['+80 wood']);
  });

  it('counts only the grown-ups who can really be spared', () => {
    const s = fresh();
    expect(optionOutcomes(s, option('kalaka', 0))).toEqual(['2 villagers away for 3 days', '+2 Renown']);
    s.villagers = s.villagers.slice(0, 0);
    expect(optionOutcomes(s, option('kalaka', 0))).toEqual(['+2 Renown']);
  });

  it('warns that a sheep may be lost, only when there are sheep', () => {
    const s = fresh();
    s.nodes = s.nodes.filter((n) => n.kind !== 'sheep');
    expect(optionOutcomes(s, option('wolves', 1))).toEqual(['Nothing changes']);
    s.nodes.push({ id: 9999, kind: 'sheep', x: 1, y: 1 } as (typeof s.nodes)[number]);
    expect(optionOutcomes(s, option('wolves', 1))).toEqual(['40% chance to lose a sheep']);
  });

  it('says when no family can come', () => {
    const s = fresh();
    expect(optionOutcomes(s, option('wandering-craftsman', 0))).toEqual(['No family can come without an empty house']);
  });

  it('names who learns, and by how much', () => {
    const s = fresh();
    const v = s.villagers[0];
    expect(optionOutcomes(s, option('charcoal-camp', 1), v)).toEqual([`${v.name}: +20% woodcutter skill`]);
    v.skills.woodcutter = 0.498;
    expect(optionOutcomes(s, option('charcoal-camp', 1), v)).toEqual([`${v.name} is already a master woodcutter`]);
    v.skills.woodcutter = 0.5;
    expect(optionOutcomes(s, option('charcoal-camp', 1), v)).toEqual([`${v.name} is already a master woodcutter`]);
  });

  it('has words for every option of every card', () => {
    for (const def of [...EVENTS, ...PLACES, ...PASSING_PLACES]) {
      for (const opt of def.options) expect(optionOutcomes(fresh(), opt).join(''), `${def.id}: ${opt.label}`).not.toBe('');
    }
  });
});
