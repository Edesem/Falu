import balance from './balance.json';
import families from './families.json';
import { claimIdentity, craftBonus, identityNeeds, isMixedVillage, styleMix } from './cultures';
import { holdFestival } from './festival';
import { dayYield, JOB_SPECS } from './jobs';
import { marketPrice, neighbourToday, openMarket } from './market';
import { HUNGARIAN_STYLES, neighbourStyle, type HungarianStyle } from './regionalStyles';
import { addFame, famePoints, recordBatch } from './fame';
import { outputsOf, recipes } from './workshops';
import { addFinishedChurch, addHeldFestival } from './testing/identity';
import { harvestOnly } from './testing/harvestOnly';
import { knownNeighbours } from './testing/knownNeighbours';
import { createFullVillage, type Culture, type GameState, type WorkJob } from './state';

const V = balance.cultures.village;
harvestOnly();

/** A village of one people (all Hungarian by default) that could claim an identity. */
function village(culture: Culture = 'hungarian', location = 'Székelyföld'): GameState {
  const s = knownNeighbours(createFullVillage());
  s.location = location;
  for (const f of s.families) f.culture = culture;
  addFinishedChurch(s, culture === 'romanian' ? 'orthodoxChurch' : 'reformedChurch');
  addHeldFestival(s);
  return s;
}

/** Four of each of two peoples or so: nobody has the identity share. */
function mixed(): GameState {
  const s = village();
  for (const f of s.families.slice(0, 2)) f.culture = 'romanian';
  return s;
}

describe('a regional Hungarian identity', () => {
  it('needs the share of one style, not only of Hungarians', () => {
    const s = village();
    expect(identityNeeds(s, 'hungarian', 'szekely').every((n) => n.met)).toBe(true);
    expect(identityNeeds(s, 'hungarian', 'kalotaszeg').find((n) => n.id === 'people')).toMatchObject({ met: false, text: expect.stringContaining('Kalotaszeg') });
    expect(claimIdentity(s, 'hungarian', 'kalotaszeg')).toMatch(/Not yet/);
    expect(claimIdentity(s, 'hungarian', 'szekely')).toBeNull();
    expect(s).toMatchObject({ identity: 'hungarian', identityStyle: 'szekely' });
  });

  it('counts each style’s share of all villagers', () => {
    const s = village();
    s.families[0].style = 'szek';
    const mix = styleMix(s);
    expect(mix.szek! + mix.szekely!).toBeCloseTo(1);
    expect(mix.szek).toBeGreaterThan(0);
  });

  it('is dropped when another identity is claimed', () => {
    const s = village();
    claimIdentity(s, 'hungarian', 'szekely');
    for (const f of s.families) f.culture = 'romanian';
    addFinishedChurch(s, 'orthodoxChurch');
    expect(claimIdentity(s, 'romanian')).toBeNull();
    expect(s.identityStyle).toBeUndefined();
  });

  it.each([
    ['Székelyföld', 'szekely', 'woodcutter'],
    ['Mezőség', 'mezoseg', 'farmer'],
    ['Mezőség', 'szek', 'reedCutter'],
    ['Kalotaszeg', 'kalotaszeg', 'embroiderer'],
    ['Székelyföld', 'marosKukullo', 'vintner'],
  ] as const)('gives a %s village of %s its craft', (location, style, job) => {
    const s = village('hungarian', location);
    for (const f of s.families) f.style = style;
    expect(craftBonus(s, job)).toBe(1);
    expect(claimIdentity(s, 'hungarian', style)).toBeNull();
    expect(craftBonus(s, job)).toBe((V.crafts as Record<string, Record<string, number>>)[style][job]);
    expect(craftBonus(s, 'fisher')).toBe(1);
  });

  it('raises the yield of a gathering craft and the output of a workshop craft', () => {
    const s = village();
    const plain = dayYield(s, 'woodcutter', 'summer');
    claimIdentity(s, 'hungarian', 'szekely');
    expect(dayYield(s, 'woodcutter', 'summer')).toBeCloseTo(plain * V.crafts.szekely.woodcutter);
    expect(JOB_SPECS.woodcutter.perDay.summer).toBeGreaterThan(0);
    s.identityStyle = 'kalotaszeg';
    expect(outputsOf(s, recipes().embroiderer, 'embroiderer').embroidery).toBeCloseTo(V.crafts.kalotaszeg.embroiderer * outputsOf(village(), recipes().embroiderer, 'embroiderer').embroidery);
  });

  it('makes the craft’s fame grow faster', () => {
    const s = village();
    claimIdentity(s, 'hungarian', 'szekely');
    s.identityStyle = 'kalotaszeg';
    recordBatch(s, 'embroidery', true);
    expect(famePoints(s, 'embroidery')).toBeCloseTo(balance.fame.batchPoints * (1 + V.fameBoost));
    recordBatch(s, 'bread', true);
    expect(famePoints(s, 'bread')).toBeCloseTo(balance.fame.batchPoints);
    const before = famePoints(s, 'embroidery');
    addFame(s, 'embroidery', 10); // a prize or a sale counts the same way
    expect(famePoints(s, 'embroidery') - before).toBeCloseTo(10 * (1 + V.fameBoost));
  });

  it('trades better with a neighbour of the same style', () => {
    const s = village();
    openMarket(s);
    const i = s.neighbours.findIndex((n) => n.culture === 'hungarian');
    claimIdentity(s, 'hungarian');
    const plain = marketPrice(s, neighbourToday(s, i), 'wood', 'sell');
    s.identityStyle = neighbourStyle(s, s.neighbours[i]);
    expect(marketPrice(s, neighbourToday(s, i), 'wood', 'sell')).toBeGreaterThan(plain);
    // Only what they pay: a cheaper buy on top would let goods be bought and sold straight back for coins.
    const buy = marketPrice(s, neighbourToday(s, i), 'wood', 'buy');
    s.identityStyle = undefined;
    expect(marketPrice(s, neighbourToday(s, i), 'wood', 'buy')).toBe(buy);
    s.identityStyle = neighbourStyle(s, s.neighbours[i]);
    s.identityStyle = HUNGARIAN_STYLES.find((st) => st !== neighbourStyle(s, s.neighbours[i]))!;
    expect(marketPrice(s, neighbourToday(s, i), 'wood', 'sell')).toBe(plain);
  });
});

describe('a Romanian identity', () => {
  it('gives shepherds and cheesemakers more', () => {
    const s = village('romanian');
    expect(claimIdentity(s, 'romanian')).toBeNull();
    expect(craftBonus(s, 'shepherd')).toBe(V.crafts.romanian.shepherd);
    expect(craftBonus(s, 'cheesemaker')).toBe(V.crafts.romanian.cheesemaker);
    expect(craftBonus(s, 'farmer')).toBe(1);
  });
});

describe('a mixed village', () => {
  it('is one with no identity and two peoples of some size', () => {
    expect(isMixedVillage(village())).toBe(false);
    expect(isMixedVillage(mixed())).toBe(true);
  });

  it('gets a little better prices with everyone', () => {
    const s = mixed();
    openMarket(s);
    const i = 0;
    const before = V.mixedTradeBonus;
    const price = () => marketPrice(s, neighbourToday(s, i), 'wood', 'sell');
    const buy = () => marketPrice(s, neighbourToday(s, i), 'wood', 'buy');
    const withBonus = price();
    const bought = buy();
    try {
      V.mixedTradeBonus = 0;
      expect(withBonus).toBeGreaterThan(price());
      expect(buy()).toBe(bought);
    } finally {
      V.mixedTradeBonus = before;
    }
  });

  it('has one family more to choose from after a festival, and no more to welcome', () => {
    const offer = (s: GameState) => {
      addFinishedChurch(s, 'green');
      s.resources.food = 1000;
      s.festival.feast = 140;
      holdFestival(s, 'harvest');
      return s.festival.offer!;
    };
    const a = offer(village());
    const b = offer(mixed());
    expect(b.candidates.length).toBe(a.candidates.length + V.mixedExtraCandidates);
    expect(b.picks).toBe(a.picks);
  });

  it('draws its extra family after the pretty village’s, so it takes no name from that one', () => {
    const picks = (s: GameState) => {
      addFinishedChurch(s, 'green');
      s.resources.food = 1000;
      s.festival.feast = 140;
      // Names are left for the three the festival offers and the pretty village's one, no more.
      const plain = Object.values(families.surnames).flatMap((list) => (list as { surname: string; fame?: boolean }[]).filter((x) => !x.fame).map((x) => x.surname));
      const used = new Set(s.families.map((f) => f.surname));
      for (const surname of plain.filter((n) => !used.has(n)).slice(4)) s.families.push({ ...s.families[0], id: s.nextId++, surname, leftOnDay: 0 });
      holdFestival(s, 'harvest');
      return s.festival.offer!.picks;
    };
    const beauty = { ...balance.beauty };
    try {
      balance.beauty.newcomerFloor = 0;
      balance.beauty.newcomerPerHouse = 0;
      expect(picks(mixed())).toBe(picks(village()));
    } finally {
      Object.assign(balance.beauty, beauty);
    }
  });
});

describe('no craft identity beats another at everything', () => {
  const paths: { culture: Culture; style?: HungarianStyle }[] = [{ culture: 'romanian' }, ...HUNGARIAN_STYLES.map((style) => ({ culture: 'hungarian' as const, style }))];
  const crafts = (p: (typeof paths)[number]) => {
    const s = createFullVillage();
    s.identity = p.culture;
    s.identityStyle = p.style;
    return (Object.keys(JOB_SPECS) as WorkJob[]).map((job) => craftBonus(s, job));
  };

  it('gives each of the Romanian and Hungarian style identities a craft every other lacks', () => {
    for (const a of paths) {
      for (const b of paths) {
        if (a === b) continue;
        const theirs = crafts(b);
        expect(crafts(a).some((x, i) => x > theirs[i]), `${a.style ?? a.culture} over ${b.style ?? b.culture}`).toBe(true);
      }
    }
  });
});


describe('a Székely village’s carvers', () => {
  it('carve 15% more, and win a name for it faster', () => {
    const s = village('hungarian', 'Székelyföld');
    s.families.forEach((f) => (f.culture = 'hungarian'));
    const before = craftBonus(s, 'carver');
    s.identity = 'hungarian';
    s.identityStyle = 'szekely';
    expect(craftBonus(s, 'carver') / before).toBeCloseTo(1.15);
    addFame(s, 'carving', 8);
    expect(famePoints(s, 'carving')).toBeCloseTo(8 * (1 + V.fameBoost));
  });
});
