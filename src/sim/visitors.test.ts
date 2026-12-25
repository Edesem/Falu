import balance from './balance.json';
import { holdFestival } from './festival';
import { DEFAULT_HOUSE, type Building, type BuildingKind } from './map';
import { createFullVillage, type GameState } from './state';
import { visitorRemarks, visitorTopics } from './visitors';
import words from './visitors.json';

/** A village with its houses and nothing to show: no streets, decorations, trees or worn walls. */
function plain(): GameState {
  const s = createFullVillage(1, 'Teszt');
  s.buildings = s.buildings.filter((b) => b.kind === 'house' || b.kind === 'villageHall' || b.kind === 'green');
  if (!s.buildings.some((b) => b.kind === 'green')) add(s, 'green');
  s.map.paths = [];
  s.nodes = [];
  for (const b of s.buildings) b.pride = 0;
  // One people, so that the houses are drawn alike.
  for (const f of s.families) Object.assign(f, { culture: 'hungarian', style: undefined });
  s.festival.feast = s.resources.food = 100;
  return s;
}

const houses = (s: GameState) => s.buildings.filter((b) => b.kind === 'house' && b.done);
function add(s: GameState, kind: BuildingKind): void {
  const b: Building = { id: s.nextId++, kind, x: 1, y: 1, rot: 0, w: 1, h: 1, progress: 1, required: 1, done: true };
  s.buildings.push(b);
}
/** A flower bed to every house, as many other decorations, and every house's family decorations in full. */
function adorn(s: GameState): GameState {
  for (const h of houses(s)) {
    add(s, 'flowerBed');
    add(s, 'bench');
    h.pride = 10_000;
  }
  for (const kind of ['fence', 'maypole', 'noticeBoard'] as const) add(s, kind);
  return s;
}

describe('what visitors find to say', () => {
  it('finds a bare village wanting in decorations, flowers, streets and variety', () => {
    const { praised, wanting } = visitorTopics(plain());
    expect(praised).toEqual([]);
    expect(wanting).toEqual(expect.arrayContaining(['decorations', 'flowers', 'paths', 'variety']));
  });

  it('praises the decorations, flowers and variety of an adorned one', () => {
    const { praised, wanting } = visitorTopics(adorn(plain()));
    expect(praised).toEqual(expect.arrayContaining(['decorations', 'flowers', 'variety']));
    expect(wanting).not.toContain('flowers');
  });

  it('notices houses in need of mending before anything else', () => {
    const s = adorn(plain());
    s.day = balance.upkeep.wornAfterDays + balance.upkeep.spreadDays + 1;
    expect(visitorTopics(s).wanting[0]).toBe('repairs');
  });

  it('gives a verdict on the whole, a praise and a wish, from villages that have been found', () => {
    const s = plain();
    for (let i = 0; i < houses(s).length; i++) add(s, 'flowerBed');
    const names = s.neighbours.filter((n) => n.foundOn !== undefined).map((n) => n.name);
    const remarks = visitorRemarks(s, 'harvest');
    expect(remarks.map((r) => r.about)).toEqual(['verdict', 'praise', 'wish']);
    for (const r of remarks) {
      expect(names).toContain(r.from);
      expect(r.text).not.toBe('');
    }
    expect(visitorRemarks(s, 'harvest')).toEqual(remarks); // the same however often it is asked
  });

  it('says more of a lovelier village', () => {
    const bare = visitorRemarks(plain(), 'harvest')[0].text;
    const lovely = plain();
    for (let i = 0; i < 20; i++) add(lovely, 'catholicChurch');
    for (const kind of ['reformedChurch', 'unitarianChurch', 'lutheranChurch', 'orthodoxChurch', 'greekCatholicChurch'] as const) add(lovely, kind);
    expect(visitorRemarks(lovely, 'harvest')[0].text).not.toBe(bare);
  });

  it('speaks of no flowers in winter', () => {
    const winter = plain();
    winter.day = balance.daysPerSeason * 3 + 1;
    const beds = adorn(plain());
    beds.day = winter.day;
    for (const s of [winter, beds]) {
      const { praised, wanting } = visitorTopics(s);
      expect([...praised, ...wanting]).not.toContain('flowers');
    }
  });

  it('finds no variety in houses that all look alike', () => {
    const s = plain();
    for (const h of houses(s)) {
      h.house = { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' };
      h.pride = 10_000;
      h.prideCulture = 'hungarian';
    }
    expect(visitorTopics(s).praised).not.toContain('variety');
    expect(visitorTopics(s).wanting).toContain('variety');
  });

  it('sees one look in Saxon houses, whatever their roofs were built with', () => {
    const s = plain();
    s.identity = 'saxon';
    houses(s).forEach((h, i) => {
      h.house = { size: 'small', roof: i % 2 ? 'shingle' : 'thatch', porch: false, shutters: '#3b6ea5' };
      h.pride = 10_000;
      h.prideCulture = 'hungarian';
    });
    add(s, 'bench');
    expect(visitorTopics(s).wanting).toContain('variety');
  });

  it('tells houses apart as they are drawn: by their regional style, and not by whether the plain fittings were written down', () => {
    const s = plain();
    const [a, b] = houses(s);
    s.buildings = s.buildings.filter((x) => x.kind !== 'house' || x === a || x === b);
    for (const h of [a, b]) Object.assign(h, { familyId: undefined, house: undefined, prideCulture: 'hungarian', prideStyle: 'szekely' });
    for (const kind of ['bench'] as const) add(s, kind);
    b.house = { ...DEFAULT_HOUSE };
    expect(visitorTopics(s).wanting).toContain('variety'); // one look and one bench
    b.prideStyle = 'kalotaszeg';
    expect(visitorTopics(s).wanting).not.toContain('variety'); // two looks and one bench
  });

  it('judges the village as the festival leaves it', () => {
    const content = balance.beauty.contentPoints;
    balance.beauty.contentPoints = 100; // so that one content family makes the village lovely
    try {
      const s = plain();
      s.festival.last = { day: s.day - 1, score: 0 }; // every family sore about a poor feast, until this one
      holdFestival(s);
      expect(words.verdict.lovely).toContain(s.festival.result!.visitors![0].text);
    } finally {
      balance.beauty.contentPoints = content;
    }
  });

  it('is not heard the same way in every village', () => {
    const heard = new Set(
      [0, 1, 2, 3, 4, 5].map((i) => {
        const s = plain();
        for (const n of s.neighbours) n.x += i * 7;
        return visitorRemarks(s, 'harvest').map((r) => r.text).join();
      }),
    );
    expect(heard.size).toBeGreaterThan(1);
  });

  it('is silent when no neighbouring village is known', () => {
    const s = plain();
    for (const n of s.neighbours) n.foundOn = undefined;
    expect(visitorRemarks(s, 'harvest')).toEqual([]);
  });

  it('goes onto the card of a festival that is held, and into the news, without moving the dice', () => {
    const s = plain();
    const twin = structuredClone(s);
    for (const n of twin.neighbours) n.foundOn = undefined;
    holdFestival(s);
    holdFestival(twin);
    expect(s.festival.result?.held).toBe(true);
    expect(s.festival.result?.visitors).toHaveLength(2); // nothing to praise here
    expect(twin.festival.result?.visitors).toBeUndefined();
    expect(s.rngSeed).toBe(twin.rngSeed);
    expect(s.log.some((l) => l.text.includes(s.festival.result!.visitors![0].text))).toBe(true);
  });
});
