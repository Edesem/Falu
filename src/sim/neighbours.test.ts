import balance from './balance.json';
import start from './start.json';
import names from './neighbours.json';
import { generateNeighbours, LEGACY_NEIGHBOURS, tradeLimits, unplaced } from './neighbours';
import { marketPrice, neighbourToday, openMarket, tradeLeft, trade } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, createInitialState } from './state';

const N = balance.neighbours;
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe('generated neighbours', () => {
  it('are 3 to 6 per map, and both ends turn up', () => {
    const counts = new Set(SEEDS.map((seed) => generateNeighbours(seed, 'Mezőség').length));
    expect([...counts].sort()).toEqual([3, 4, 5, 6]);
  });

  it('are the same for the same seed and region', () => {
    expect(generateNeighbours(7, 'Kalotaszeg')).toEqual(generateNeighbours(7, 'Kalotaszeg'));
    expect(generateNeighbours(7, 'Kalotaszeg')).not.toEqual(generateNeighbours(8, 'Kalotaszeg'));
  });

  it('never share a name on one map', () => {
    for (const seed of SEEDS) {
      const names = generateNeighbours(seed, 'Székelyföld').map((n) => n.name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('are never spelt with a letter three times running', () => {
    for (const parts of Object.values(names.names)) {
      for (const first of parts.first) for (const last of parts.last) expect(first + last).not.toMatch(/(\p{L})\1\1/iu);
    }
  });

  it('follow the culture mix of the region', () => {
    const share = (region: string, culture: string) => {
      const all = SEEDS.flatMap((seed) => generateNeighbours(seed, region));
      return all.filter((n) => n.culture === culture).length / all.length;
    };
    expect(share('Székelyföld', 'hungarian')).toBeGreaterThan(0.75);
    expect(share('Barcaság', 'saxon')).toBeGreaterThan(0.4);
    expect(share('Kalotaszeg', 'romanian')).toBeGreaterThan(share('Kalotaszeg', 'hungarian'));
  });

  it('some are Roma villages in every region, and the Saxon share is as it was', () => {
    const saxon = { Barcaság: 0.5, Mezőség: 0.1, Szilágyság: 0.1, Kalotaszeg: 0.1, Székelyföld: 0.1, 'Maros-Küküllő': 0.2 };
    for (const [region, share] of Object.entries(saxon)) {
      const mix = N.cultures[region as keyof typeof N.cultures] as Record<string, number>;
      expect(mix.saxon, region).toBe(share);
      expect(Object.values(mix).reduce((a, b) => a + b), region).toBeCloseTo(1);
      const all = SEEDS.flatMap((seed) => generateNeighbours(seed, region));
      const roma = all.filter((n) => n.culture === 'roma').length / all.length;
      expect(roma, region).toBeGreaterThan(0.03);
      expect(roma, region).toBeLessThan(0.15);
    }
  });

  it('have a culture mix for every region a village can lie in', () => {
    expect(Object.keys(N.cultures).sort()).toEqual([...start.regions].sort());
  });

  it('belong to the village from its start, and leave its own random draws alone', () => {
    const s = createInitialState(5);
    expect(s.neighbours).toMatchObject(generateNeighbours(5, s.location));
    expect(s.rngSeed).toBe(5);
  });
});

describe('the market with generated neighbours', () => {
  it('has a stall for each neighbour', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = createFullVillage(seed);
      openMarket(s);
      expect(s.market!.neighbours).toHaveLength(s.neighbours.length);
      expect(neighbourToday(s, s.neighbours.length - 1).name).toBe(s.neighbours.at(-1)!.name);
      expect(trade(s, s.neighbours.length, 'wood', -1)).toMatch(/no such neighbour/);
    }
  });

  it('a neighbour usually has plenty of what it is known for', () => {
    const s = createFullVillage();
    let hits = 0;
    let days = 0;
    for (let i = 0; i < 1000; i++) {
      openMarket(s);
      s.neighbours.forEach((n, k) => {
        days++;
        if (s.market!.neighbours[k].surplus === n.specialty) hits++;
      });
    }
    expect(hits / days).toBeGreaterThan(N.specialtyChance - 0.03);
    expect(hits / days).toBeLessThan(N.specialtyChance + 0.03);
  });

  it('a neighbour never wants what it is known for', () => {
    const s = createFullVillage();
    for (let i = 0; i < 500; i++) {
      openMarket(s);
      s.neighbours.forEach((n, k) => expect(s.market!.neighbours[k].wants).not.toBe(n.specialty));
    }
  });

  it('the Saxon town of an old save is not known for the cloth it pays extra for', () => {
    const s = createInitialState(5);
    const load = (version: number, neighbours: object[] = s.neighbours): typeof s.neighbours =>
      deserialize(JSON.stringify({ format: 'falu-save', version, state: { ...s, neighbours } })).neighbours;
    const saxon = (list: typeof s.neighbours) => list.find((n) => n.name === 'The Saxon market town')!;
    expect(saxon(load(12)).specialty).not.toBe('cloth');
    // Saved again since neighbours were first generated, so the cloth specialty is in the file.
    const kept = LEGACY_NEIGHBOURS.map((n) => ({ ...n, specialty: n.culture === 'saxon' ? ('cloth' as const) : n.specialty }));
    expect(saxon(load(13, kept)).specialty).not.toBe('cloth');
  });

  it('a market day takes the same amount of a good on every map, however many neighbours it has', () => {
    const totals = new Set(SEEDS.map((seed) => tradeLimits(generateNeighbours(seed, 'Mezőség')).reduce((a, b) => a + b, 0)));
    expect([...totals]).toEqual([N.marketLots * N.lot]);
  });

  it('gives the spare lots to the biggest villages, never more than the limit to one', () => {
    const [h, r, sx] = LEGACY_NEIGHBOURS;
    const of = (...sizes: ('small' | 'middling' | 'large')[]) => tradeLimits(sizes.map((size, i) => ({ ...[h, r, sx][i % 3], size })));
    expect(of('small', 'large', 'middling', 'small')).toEqual([10, 20, 20, 10]);
    expect(of('small', 'small', 'small')).toEqual([20, 20, 20]);
    expect(of('large', 'large', 'large', 'large', 'large', 'large')).toEqual([10, 10, 10, 10, 10, 10]);
  });

  it('trades in whole lots of 10, as the market table does, so nothing is left untradable', () => {
    for (const seed of SEEDS) for (const limit of tradeLimits(generateNeighbours(seed, 'Mezőség'))) expect(limit % 10).toBe(0);
  });

  it('the market holds each stall to its own limit', () => {
    const s = createFullVillage();
    s.neighbours = [0, 1, 2, 0].map((k, i) => ({ ...unplaced(LEGACY_NEIGHBOURS[k]), foundOn: 0, size: i === 3 ? 'small' : 'large' }));
    openMarket(s);
    expect(s.neighbours.map((_, i) => tradeLeft(s, i, 'wood', 'sell'))).toEqual(tradeLimits(s.neighbours));
  });

  it('only a Saxon neighbour trades fairly with another culture', () => {
    const s = createFullVillage();
    s.identity = 'romanian';
    s.neighbours = LEGACY_NEIGHBOURS.map((n) => ({ ...unplaced(n), foundOn: 0 }));
    openMarket(s);
    for (const m of s.market!.neighbours) Object.assign(m, { surplus: 'clay', wants: 'reed' });
    const [hungarian, , saxon] = [0, 1, 2].map((i) => marketPrice(s, neighbourToday(s, i), 'wood', 'sell'));
    expect(hungarian).toBeLessThan(saxon);
  });
});

describe('neighbours in a save', () => {
  it('are kept', () => {
    const s = createInitialState(9);
    expect(deserialize(serialize(s)).neighbours).toEqual(s.neighbours);
  });

  it('are the three it already knew, in a village saved before they were generated', () => {
    const data = JSON.parse(serialize(createInitialState(9)));
    data.version = 12;
    delete data.state.neighbours;
    const s = deserialize(JSON.stringify(data));
    expect(s.neighbours.map((n) => n.name)).toEqual(['The Hungarian village over the hill', 'The Romanian village down the valley', 'The Saxon market town']);
    expect(tradeLimits(s.neighbours)).toEqual([20, 20, 20]);
  });
});
