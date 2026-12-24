import balance from './balance.json';
import { applyCommand } from './commands';
import { triggerEvent } from './events';
import { generateCandidate } from './festival';
import { helpNeighbour, newcomerWeights, welcomePulls } from './welcoming';
import families from './families.json';
import { addFinishedChurch, addHeldFestival } from './testing/identity';
import { knownNeighbours } from './testing/knownNeighbours';
import { createFullVillage, type GameState } from './state';

const W = balance.cultures.welcome;
const base = families.cultureWeights;
const village = () => knownNeighbours(createFullVillage());
const share = (s: GameState, culture: 'hungarian' | 'romanian' | 'roma' | 'saxon') => {
  const w = newcomerWeights(s);
  return w[culture] / Object.values(w).reduce((a, b) => a + b, 0);
};

describe('who is drawn to the village', () => {
  it('is as the data says while nothing has been built, held or helped', () => {
    expect(newcomerWeights(village())).toEqual(base);
    expect(welcomePulls(village())).toEqual([]);
  });

  it('leans towards the people whose church stands, any number of times the same', () => {
    const s = village();
    addFinishedChurch(s, 'orthodoxChurch');
    addFinishedChurch(s, 'greekCatholicChurch');
    expect(newcomerWeights(s).romanian).toBeCloseTo(base.romanian * (1 + W.church));
    expect(newcomerWeights(s).hungarian).toBe(base.hungarian);
    expect(newcomerWeights(s).roma).toBe(base.roma); // they keep their neighbours’ faith: no church is theirs alone
    expect(welcomePulls(s)).toEqual([{ culture: 'romanian', reasons: ['their church'] }]);
  });

  it('leans towards those whose own festivals were held in the last year, up to a limit', () => {
    const s = village();
    addHeldFestival(s, 'harvest'); // everybody’s: draws nobody in particular
    expect(newcomerWeights(s)).toEqual(base);
    addHeldFestival(s, 'greenGeorge');
    expect(newcomerWeights(s).roma).toBeCloseTo(base.roma * (1 + W.festival));
    addHeldFestival(s, 'greenGeorge'); // a people has one feast a year: holding it counts once
    expect(newcomerWeights(s).roma).toBeCloseTo(base.roma * (1 + W.festival));
    s.day += 4 * balance.daysPerSeason + 1;
    expect(newcomerWeights(s)).toEqual(base);
  });

  it('leans towards a neighbour’s people after the village helps them', () => {
    const s = village();
    expect(triggerEvent(s, 'poor-harvest')).toBeNull();
    s.resources.food = 500;
    expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toBeNull();
    expect(s.helped).toHaveLength(1);
    const { culture, name } = s.helped![0];
    expect(s.neighbours.find((n) => n.name === name)!.culture).toBe(culture);
    expect(newcomerWeights(s)[culture]).toBeCloseTo(base[culture] * (1 + W.help));
    expect(s.log.some((e) => e.text.includes(name))).toBe(true);
    expect(welcomePulls(s)).toEqual([{ culture, reasons: ['help we gave'] }]);
  });

  it('remembers no help when no neighbour is known', () => {
    const s = village();
    s.neighbours = s.neighbours.map((n) => ({ ...n, foundOn: undefined }));
    triggerEvent(s, 'poor-harvest');
    s.resources.food = 500;
    applyCommand(s, { type: 'answerEvent', option: 0 });
    expect(s.helped ?? []).toEqual([]);
  });

  it('does not call a people drawn when others are drawn so much more that its chance has fallen', () => {
    const s = village();
    addHeldFestival(s, 'easter');
    addFinishedChurch(s, 'orthodoxChurch');
    s.helped = Array.from({ length: 3 }, () => ({ day: s.day, culture: 'romanian' as const, name: 'Valea' }));
    expect(share(s, 'hungarian')).toBeLessThan(base.hungarian);
    expect(welcomePulls(s).map((p) => p.culture)).toEqual(['romanian']);
  });

  it('draws newcomers by these weights, never shutting any people out', () => {
    const s = village();
    addFinishedChurch(s, 'lutheranChurch');
    const counts = { hungarian: 0, romanian: 0, roma: 0, saxon: 0 };
    for (let i = 0; i < 400; i++) counts[generateCandidate(s)!.culture]++;
    expect(counts.saxon / 400).toBeGreaterThan(share(village(), 'saxon') + 0.03);
    for (const n of Object.values(counts)) expect(n).toBeGreaterThan(0);
  });
});

describe('the drawn-to-settle list', () => {
  it('reads the data’s weights as shares, whatever they add up to (#978)', () => {
    const s = village();
    addFinishedChurch(s, 'orthodoxChurch');
    const kept = { ...families.cultureWeights };
    try {
      Object.assign(families.cultureWeights, { hungarian: 3, romanian: 3, roma: 2, saxon: 2 });
      expect(welcomePulls(s)).toEqual([{ culture: 'romanian', reasons: ['their church'] }]);
    } finally {
      Object.assign(families.cultureWeights, kept);
    }
  });

  it('leaves out a people with no family name left to draw (#979)', () => {
    const s = village();
    addFinishedChurch(s, 'lutheranChurch');
    addFinishedChurch(s, 'orthodoxChurch');
    const plain = families.surnames.saxon.filter((x) => !('fame' in x));
    s.families.push(...plain.map((x, i) => ({ ...s.families[0], id: 9000 + i, surname: x.surname })));
    expect(welcomePulls(s).map((p) => p.culture)).toEqual(['romanian']);
  });

  it('still lists a people whose famous craft can bring one of them', () => {
    const s = village();
    addFinishedChurch(s, 'lutheranChurch');
    const plain = families.surnames.saxon.filter((x) => !('fame' in x));
    s.families.push(...plain.map((x, i) => ({ ...s.families[0], id: 9000 + i, surname: x.surname })));
    s.fame = { bread: { points: 1000, peak: 1000, sold: 0 } };
    expect(welcomePulls(s).map((p) => p.culture)).toEqual(['saxon']);
  });

  it('keeps the shares of the others to those who ask unprompted', () => {
    const s = village();
    addFinishedChurch(s, 'lutheranChurch');
    const plain = families.surnames.saxon.filter((x) => !('fame' in x));
    s.families.push(...plain.map((x, i) => ({ ...s.families[0], id: 9000 + i, surname: x.surname })));
    s.fame = { bread: { points: 1000, peak: 1000, sold: 0 } };
    const helped = (culture: 'saxon' | 'romanian') => ({ day: s.day, culture, name: 'x' });
    s.helped = [helped('saxon'), helped('saxon'), helped('romanian')];
    // Among those who ask unprompted the Romanians are likelier than by the data, though not once Saxons are counted in.
    expect(welcomePulls(s).map((p) => p.culture)).toEqual(['romanian', 'saxon']);
  });
});

describe('friendship from help', () => {
  it('rises with the neighbour who was helped', () => {
    const s = village();
    s.neighbours.forEach((n) => (n.personality = 'quiet'));
    helpNeighbour(s, 'kalaka');
    const helped = s.neighbours.find((n) => n.name === s.helped![0].name)!;
    expect(helped.friendship).toBe(balance.regional.friendship.help);
    expect(helped.memory).toHaveLength(1);
    expect(s.neighbours.filter((n) => n !== helped).every((n) => !n.friendship)).toBe(true);
  });
});
