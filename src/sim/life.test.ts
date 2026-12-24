import { births, courtship, deaths, expectedBirths, houseRoom, weddings } from './life';
import { MEN, nameOfSex, sexOf, WOMEN } from './names';
import start from './start.json';
import { startSeason } from './seasons';
import { holdFestival } from './festival';
import { lendVillager, returnLent } from './events';
import { createFullVillage, type GameState, type Villager } from './state';
import { advanceDay } from './tick';
import { leave } from './winter';
import balance from './balance.json';
import families from './families.json';

const D = balance.daysPerSeason;
const YEAR = 4 * D;
const person = (s: GameState, name: string) => s.villagers.find((v) => v.name === name)!;
const fam = (s: GameState, surname: string) => s.families.find((f) => f.surname === surname)!;
const always = () => 0;
const never = () => 0.999;

function addVillager(s: GameState, surname: string, name: string, age: number, sex: 'f' | 'm'): Villager {
  const v: Villager = { id: s.nextId++, familyId: fam(s, surname).id, name, age, job: 'idle', skills: {}, sex };
  s.villagers.push(v);
  return v;
}

describe('who is who', () => {
  it('tells women and men apart by name when no sex is stored', () => {
    const s = createFullVillage();
    expect(sexOf(person(s, 'Erzsébet'))).toBe('f');
    expect(sexOf(person(s, 'István'))).toBe('m');
  });

  it('the founding couples start out married to each other', () => {
    const s = createFullVillage();
    expect(person(s, 'István').spouseId).toBe(person(s, 'Erzsébet').id);
    expect(person(s, 'Erzsébet').spouseId).toBe(person(s, 'István').id);
    expect(person(s, 'Anna').spouseId).toBeUndefined();
  });
});

describe('courtship at the winter spinning evenings', () => {
  it('pairs an unmarried young woman and man from different families', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    const peter = person(s, 'Péter'); // Ács, 19
    courtship(s, always);
    expect(ilona.betrothedId).toBe(peter.id);
    expect(peter.betrothedId).toBe(ilona.id);
    expect(s.log.at(-1)!.text).toMatch(/courting/);
  });

  it('never pairs within one family, children, or the already married', () => {
    const s = createFullVillage();
    addVillager(s, 'Ács', 'Ilona', 19, 'f'); // Péter's own family
    addVillager(s, 'Szántó', 'Júlia', 12, 'f'); // too young
    courtship(s, always);
    expect(s.villagers.some((v) => v.betrothedId !== undefined)).toBe(false);
  });

  it('does nothing when luck says no', () => {
    const s = createFullVillage();
    addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, never);
    expect(s.villagers.some((v) => v.betrothedId !== undefined)).toBe(false);
  });
});

describe('weddings in spring', () => {
  it('the bride moves into the groom’s family and both are married', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    const peter = person(s, 'Péter');
    courtship(s, always);
    weddings(s);
    expect(ilona.familyId).toBe(fam(s, 'Ács').id);
    expect(ilona.spouseId).toBe(peter.id);
    expect(peter.spouseId).toBe(ilona.id);
    expect(ilona.betrothedId).toBeUndefined();
    expect(s.log.at(-1)).toMatchObject({ chronicle: true });
    expect(s.log.at(-1)!.text).toMatch(/married/);
  });
});

describe('births', () => {
  it('a married woman of the right age may have a baby in her family', () => {
    const s = createFullVillage();
    const before = s.villagers.length;
    births(s, always);
    const babies = s.villagers.filter((v) => v.age === 0);
    expect(s.villagers.length).toBeGreaterThan(before);
    expect(babies.some((b) => b.familyId === fam(s, 'Szántó').id)).toBe(true);
    expect(s.log.some((e) => e.chronicle && /born/.test(e.text))).toBe(true);
  });

  it('nobody is born when luck says no', () => {
    const s = createFullVillage();
    const before = s.villagers.length;
    births(s, never);
    expect(s.villagers.length).toBe(before);
  });

  it('women past the age for children have none', () => {
    const s = createFullVillage();
    for (const v of s.villagers) if (sexOf(v) === 'f') v.age = 50;
    const before = s.villagers.length;
    births(s, always);
    expect(s.villagers.length).toBe(before);
  });
});

describe('old age', () => {
  it('elders may pass away; adults do not', () => {
    const s = createFullVillage();
    deaths(s, always);
    expect(s.villagers.some((v) => v.name === 'Anna')).toBe(false); // 66
    expect(s.villagers.some((v) => v.name === 'Gheorghe')).toBe(false); // 63
    expect(s.villagers.some((v) => v.name === 'István')).toBe(true);
    expect(s.log.some((e) => e.chronicle && /Anna.*passed away/.test(e.text))).toBe(true);
  });

  it('a widow or widower is no longer married', () => {
    const s = createFullVillage();
    const istvan = person(s, 'István');
    istvan.age = 90;
    deaths(s, always);
    expect(person(s, 'Erzsébet').spouseId).toBeUndefined();
  });

  it('remembers that the one left behind is widowed', () => {
    const s = createFullVillage();
    const istvan = person(s, 'István');
    istvan.age = 90;
    deaths(s, (() => {
      let first = true;
      return () => (first ? ((first = false), 0) : 0.999);
    })());
    expect(s.villagers).not.toContain(istvan);
    expect(person(s, 'Erzsébet').widowed).toBe(true);
    expect(person(s, 'Anna').widowed).toBeUndefined();
  });

  it('a widow who marries again is widowed no longer', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 30, 'f');
    ilona.widowed = true;
    const peter = person(s, 'Péter');
    ilona.betrothedId = peter.id;
    peter.betrothedId = ilona.id;
    weddings(s);
    expect(ilona.spouseId).toBe(peter.id);
    expect(ilona.widowed).toBeUndefined();
  });

  it('when the last of a family dies, the family line ends and the house stands empty', () => {
    const s = createFullVillage();
    const f = fam(s, 'Pădurariu');
    for (const v of s.villagers) if (v.familyId === f.id) v.age = 80;
    deaths(s, always);
    expect(f.leftOnDay).toBe(s.day);
    expect(s.buildings.find((b) => b.kind === 'house' && b.familyId === f.id)).toBeUndefined();
    expect(s.log.some((e) => /line has ended/.test(e.text))).toBe(true);
  });

  it('nobody dies when luck says no', () => {
    const s = createFullVillage();
    const before = s.villagers.length;
    deaths(s, never);
    expect(s.villagers.length).toBe(before);
  });
});

describe('life over the years', () => {
  it('in a well-fed village, children are born and the old pass on over ten years', () => {
    const s = createFullVillage(7);
    s.settings.cozy = true;
    const elders = s.villagers.filter((v) => v.age >= 60).map((v) => v.id);
    for (let d = 0; d < YEAR * 10; d++) {
      s.resources.food = 400;
      s.resources.wood = 400;
      advanceDay(s);
      s.summary = undefined;
      s.festival.offer = undefined;
    }
    expect(s.log.some((e) => /born/.test(e.text))).toBe(true);
    expect(elders.some((id) => !s.villagers.find((v) => v.id === id))).toBe(true);
  }, 30_000);

  it('newcomer families arrive as a married couple of a woman and a man', () => {
    const s = createFullVillage(3);
    s.festival.feast = 200;
    s.resources.food = 400;
    s.villagers.find((v) => v.job === 'farmer')!.job = 'musician';
    s.buildings.push({ id: 999, kind: 'green', x: 1, y: 1, rot: 0, w: 2, h: 2, progress: 10, required: 10, done: true });
    holdFestival(s);
    for (const c of s.festival.offer!.candidates) {
      const [a, b] = c.members;
      expect(new Set([a.sex, b.sex])).toEqual(new Set(['f', 'm']));
    }
  });
});

describe('review fixes', () => {
  it('a bride who was the last of her family ends that family line', () => {
    const s = createFullVillage();
    const pad = fam(s, 'Pădurariu');
    s.villagers = s.villagers.filter((v) => v.familyId !== pad.id);
    addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, always);
    weddings(s);
    expect(pad.leftOnDay).toBe(s.day);
    expect(s.buildings.find((b) => b.familyId === pad.id)).toBeUndefined();
  });

  it('when a family leaves, those courting or married to them are free again', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, always); // with Péter Ács
    leave(s, fam(s, 'Ács'));
    expect(ilona.betrothedId).toBeUndefined();
  });

  it('a woman courts the free man closest to her in age', () => {
    const s = createFullVillage();
    addVillager(s, 'Szántó', 'Mihály', 40, 'm');
    s.villagers.unshift(s.villagers.pop()!); // the 40-year-old comes first in the list
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, always);
    expect(ilona.betrothedId).toBe(person(s, 'Péter').id);
  });

  it('only those old enough to die draw on luck', () => {
    const s = createFullVillage();
    let draws = 0;
    deaths(s, () => {
      draws++;
      return 0.999;
    });
    expect(draws).toBe(s.villagers.filter((v) => v.age >= balance.life.deathFromAge).length);
  });

  it('how many babies are girls comes from balance.json', () => {
    expect(balance.life.girlChance).toBeGreaterThan(0);
    const s = createFullVillage();
    births(s, always); // 0 < girlChance → a girl
    expect(s.villagers.filter((v) => v.age === 0).every((b) => b.sex === 'f')).toBe(true);
  });
});

describe('room in the house', () => {
  it('no baby is born into a family whose house is full', () => {
    const s = createFullVillage();
    const szanto = fam(s, 'Szántó');
    addVillager(s, 'Szántó', 'Ilona', 5, 'f'); // 5 people: a small house is full
    const before = s.villagers.filter((v) => v.familyId === szanto.id).length;
    births(s, always);
    expect(s.villagers.filter((v) => v.familyId === szanto.id).length).toBe(before);
  });

  it('a man whose family’s house is full does not start courting', () => {
    const s = createFullVillage();
    addVillager(s, 'Ács', 'Ferenc', 3, 'm'); // Ács now 5: full
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, always);
    expect(ilona.betrothedId).toBeUndefined();
  });
});

describe('room for brides and kin', () => {
  it('two brides cannot both be promised into a house with room for one', () => {
    const s = createFullVillage();
    addVillager(s, 'Ács', 'András', 20, 'm'); // Ács: 5 people, full
    s.villagers = s.villagers.filter((v) => v.name !== 'Zsófia'); // back to 4: room for one
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    const julia = addVillager(s, 'Lakatos', 'Júlia', 19, 'f');
    courtship(s, always);
    const promised = [ilona, julia].filter((w) => w.betrothedId !== undefined);
    expect(promised).toHaveLength(1);
  });

  it('a wedding waits while the groom’s house is full', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, always);
    addVillager(s, 'Ács', 'Ferenc', 0, 'm'); // a baby fills the house before spring
    weddings(s);
    expect(ilona.familyId).toBe(fam(s, 'Pădurariu').id);
    expect(ilona.betrothedId).toBe(person(s, 'Péter').id);
  });

  it('a widow never courts her own brother', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    const brother = addVillager(s, 'Pădurariu', 'Vasile', 21, 'm');
    courtship(s, always); // Ilona and Péter (Ács)
    brother.betrothedId = undefined; // Vasile stays free
    weddings(s);
    s.villagers = s.villagers.filter((v) => v.name !== 'Péter');
    ilona.spouseId = undefined;
    courtship(s, always);
    expect(ilona.betrothedId).not.toBe(brother.id);
  });

  it('a family that never had a house is not said to leave one empty', () => {
    const s = createFullVillage();
    const pad = fam(s, 'Pădurariu');
    for (const b of s.buildings) if (b.familyId === pad.id) b.familyId = undefined;
    for (const v of s.villagers) if (v.familyId === pad.id) v.age = 80;
    deaths(s, always);
    const ended = s.log.find((e) => /line has ended/.test(e.text))!;
    expect(ended.text).not.toMatch(/house/);
  });
});

describe('weddings between full houses', () => {
  function betroth(s: GameState, woman: Villager, man: Villager): void {
    woman.betrothedId = man.id;
    man.betrothedId = woman.id;
    woman.betrothedOnDay = man.betrothedOnDay = s.day;
  }

  it('two full families that promise each other their daughters swap brides', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Ács', 'Ilona', 19, 'f');
    const julia = addVillager(s, 'Lakatos', 'Júlia', 19, 'f');
    const lajos = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    const peter = person(s, 'Péter');
    const acs = fam(s, 'Ács').id;
    const lakatos = fam(s, 'Lakatos').id;
    expect(s.villagers.filter((v) => v.familyId === acs)).toHaveLength(houseRoom(s, acs));
    expect(s.villagers.filter((v) => v.familyId === lakatos)).toHaveLength(houseRoom(s, lakatos));
    betroth(s, ilona, lajos);
    betroth(s, julia, peter);
    weddings(s);
    expect(ilona.familyId).toBe(lakatos);
    expect(julia.familyId).toBe(acs);
    expect(ilona.spouseId).toBe(lajos.id);
    expect(julia.spouseId).toBe(peter.id);
  });

  it('three full families in a ring of promised daughters all marry', () => {
    const s = createFullVillage();
    // Ács, Lakatos and Pădurariu each fill up to their house size with children.
    const fill = (surname: string, n: number) => {
      const id = fam(s, surname).id;
      while (s.villagers.filter((v) => v.familyId === id).length < n) addVillager(s, surname, `Fill${s.nextId}`, 5, 'm');
    };
    s.villagers = s.villagers.filter((v) => v.name !== 'Zsófia');
    const sonA = person(s, 'Péter');
    const daughterA = addVillager(s, 'Ács', 'Ilona', 19, 'f');
    const sonL = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    const daughterL = addVillager(s, 'Lakatos', 'Júlia', 19, 'f');
    const sonP = addVillager(s, 'Pădurariu', 'Vasile', 21, 'm');
    const daughterP = addVillager(s, 'Pădurariu', 'Elena', 18, 'f');
    for (const surname of ['Ács', 'Lakatos', 'Pădurariu']) fill(surname, houseRoom(s, fam(s, surname).id));
    betroth(s, daughterA, sonL); // Ács -> Lakatos
    betroth(s, daughterL, sonP); // Lakatos -> Pădurariu
    betroth(s, daughterP, sonA); // Pădurariu -> Ács
    weddings(s);
    expect(daughterA.spouseId).toBe(sonL.id);
    expect(daughterL.spouseId).toBe(sonP.id);
    expect(daughterP.spouseId).toBe(sonA.id);
  });

  it('when only some couples fit a house, the rest wait and the swap still happens', () => {
    const s = createFullVillage();
    s.villagers = s.villagers.filter((v) => v.name !== 'Zsófia');
    const ilona = addVillager(s, 'Ács', 'Ilona', 19, 'f');
    const andras = addVillager(s, 'Ács', 'András', 20, 'm');
    const julia = addVillager(s, 'Lakatos', 'Júlia', 19, 'f');
    const lajos = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    const elena = addVillager(s, 'Pădurariu', 'Elena', 18, 'f');
    const peter = person(s, 'Péter');
    betroth(s, ilona, lajos);
    betroth(s, julia, peter);
    betroth(s, elena, andras);
    weddings(s);
    expect(ilona.spouseId).toBe(lajos.id);
    expect(julia.spouseId).toBe(peter.id);
    expect(elena.spouseId).toBeUndefined(); // Ács has no place left for a third arrival
  });

  it('a swap into a house that is already past its room still waits', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Ács', 'Ilona', 19, 'f');
    const julia = addVillager(s, 'Lakatos', 'Júlia', 19, 'f');
    const lajos = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    addVillager(s, 'Lakatos', 'Extra', 1, 'm'); // Lakatos is already over its room: nobody can arrive
    betroth(s, ilona, lajos);
    betroth(s, julia, person(s, 'Péter'));
    weddings(s);
    expect(ilona.spouseId).toBeUndefined();
    expect(julia.spouseId).toBeUndefined();
  });
});

describe('waiting and naming', () => {
  it('an engagement that waits too long for room is broken off', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, always);
    addVillager(s, 'Ács', 'Ferenc', 0, 'm'); // the house is full
    for (let season = 1; season < balance.life.engagementMaxSeasons; season++) {
      s.day += D;
      weddings(s);
      expect(ilona.betrothedId).toBeDefined();
    }
    s.day += D;
    weddings(s);
    expect(ilona.betrothedId).toBeUndefined();
    expect(person(s, 'Péter').betrothedId).toBeUndefined();
    expect(s.log.at(-1)!.text).toMatch(/broke off/);
  });

  it.each(Object.keys(families.givenNames))('%s names include both women and men', (culture) => {
    const names = families.givenNames[culture as keyof typeof families.givenNames];
    expect(names.some((n) => WOMEN.has(n))).toBe(true);
    expect(names.some((n) => !WOMEN.has(n))).toBe(true);
  });
});

describe('kin and stories', () => {
  it('a daughter never courts her mother’s brother', () => {
    const s = createFullVillage();
    const pad = fam(s, 'Pădurariu');
    const uncle = addVillager(s, 'Pădurariu', 'Vasile', 30, 'm');
    const anna = addVillager(s, 'Pădurariu', 'Ana', 20, 'f');
    anna.betrothedId = person(s, 'Péter').id;
    person(s, 'Péter').betrothedId = anna.id;
    s.villagers = s.villagers.filter((v) => v.name !== 'Zsófia'); // room for the bride
    weddings(s);
    for (const v of s.villagers) if (v !== anna && sexOf(v) === 'f' && v.spouseId) v.age = 45; // only Ana has a baby
    births(s, always); // Ana's baby is born into the Ács family
    const baby = s.villagers.find((v) => v.age === 0 && v.familyId === fam(s, 'Ács').id)!;
    baby.age = 18;
    baby.sex = 'f';
    uncle.betrothedId = undefined;
    for (const v of s.villagers) if (v !== baby && v !== uncle) v.betrothedId = undefined;
    courtship(s, always);
    expect(pad.id).toBe(uncle.familyId);
    expect(baby.betrothedId).not.toBe(uncle.id);
  });

  it('a houseless family whose line ends gets no empty-house story', () => {
    const s = createFullVillage();
    const pad = fam(s, 'Pădurariu');
    for (const b of s.buildings) if (b.familyId === pad.id) b.familyId = undefined;
    for (const v of s.villagers) if (v.familyId === pad.id) v.age = 99;
    s.day = YEAR;
    startSeason(s);
    expect(s.summary!.story).not.toMatch(/house stands empty/);
  });

  it('a culture missing one sex still gives babies a name', () => {
    expect(nameOfSex(['Anna', 'Maria'], 'm', () => 0)).toBe('Anna');
  });
});

describe('house room', () => {
  it('counts the room in every house the family owns', () => {
    const s = createFullVillage();
    const szanto = fam(s, 'Szántó');
    expect(houseRoom(s, szanto.id)).toBe(balance.house.capacity.small);
    s.buildings.push({ id: 998, kind: 'house', x: 0.5, y: 0.5, rot: 0, w: 1, h: 1, progress: 1, required: 1, done: true, familyId: szanto.id, house: { size: 'large', roof: 'thatch', porch: false, shutters: '#000' } });
    expect(houseRoom(s, szanto.id)).toBe(balance.house.capacity.small + balance.house.capacity.large);
  });
});

describe('widows, forecasts and decisions', () => {
  it('a widow with young children at home does not court', () => {
    const s = createFullVillage();
    const katalin = person(s, 'Katalin'); // Ács, 37, with Zsófia (9)
    s.villagers = s.villagers.filter((v) => v.name !== 'János');
    katalin.spouseId = undefined;
    addVillager(s, 'Pădurariu', 'Vasile', 38, 'm');
    courtship(s, always);
    expect(katalin.betrothedId).toBeUndefined();
  });

  it('a baby carries the birth families of all four grandparents', () => {
    const s = createFullVillage();
    const ion = person(s, 'Ion');
    const maria = person(s, 'Maria');
    ion.lineage = [10, 11];
    maria.lineage = [12, 13];
    for (const v of s.villagers) if (v !== maria && sexOf(v) === 'f') v.age = 50;
    births(s, always);
    const baby = s.villagers.find((v) => v.age === 0)!;
    expect(new Set(baby.lineage)).toEqual(new Set([fam(s, 'Pădurariu').id, 10, 11, 12, 13]));
  });

  it('a pending coming-of-age wish is dropped when the girl marries out', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    s.decisions.push({ id: 500, type: 'comingOfAge', villagerId: ilona.id, wish: 'smith' });
    courtship(s, always);
    weddings(s);
    expect(s.decisions).toEqual([]);
  });
});

describe('the autumn forecast', () => {
  const winterFood = (s: GameState) => {
    s.day = 2 * D;
    startSeason(s);
    return Number(/and (\d+) food/.exec(s.summary!.next)![1]);
  };
  it('allows for babies who may arrive at the start of winter', () => {
    const withMothers = winterFood(createFullVillage());
    const s = createFullVillage();
    for (const v of s.villagers) if (sexOf(v) === 'f' && v.spouseId) v.age = 50; // wives past having children
    const noMothers = winterFood(s);
    expect(withMothers).toBeGreaterThan(noMothers);
  });
});

describe('round seven', () => {
  it('a family line that ended is told in one season summary, not two', () => {
    const s = createFullVillage();
    const pad = fam(s, 'Pădurariu');
    for (const v of s.villagers) if (v.familyId === pad.id) v.age = 99;
    s.day = YEAR;
    startSeason(s);
    expect(s.summary!.story).toMatch(/Pădurariu family line has ended/);
    s.day = 5 * D;
    startSeason(s);
    expect(s.summary!.story).not.toMatch(/Pădurariu/);
  });

  it('a childless widow may court even with her in-laws’ little ones at home', () => {
    const s = createFullVillage();
    const katalin = person(s, 'Katalin');
    s.villagers = s.villagers.filter((v) => v.name !== 'János' && v.name !== 'Zsófia');
    katalin.spouseId = undefined;
    const nephew = addVillager(s, 'Ács', 'Ferenc', 3, 'm'); // her brother-in-law's boy, not hers
    nephew.motherId = 4242;
    addVillager(s, 'Pădurariu', 'Vasile', 38, 'm');
    courtship(s, always);
    expect(katalin.betrothedId).toBeDefined();
  });

  it('an older sister who is the only grown-up left with young siblings does not court', () => {
    const s = createFullVillage();
    const acs = fam(s, 'Ács');
    s.villagers = s.villagers.filter((v) => v.familyId !== acs.id || v.name === 'Zsófia');
    addVillager(s, 'Ács', 'Ilona', 19, 'f');
    addVillager(s, 'Lakatos', 'Lajos', 20, 'm'); // a free young man with room at home
    courtship(s, always);
    expect(s.villagers.some((v) => v.betrothedId !== undefined)).toBe(false);
  });

  it('a betrothed daughter frees her place at home for her brother’s bride', () => {
    const s = createFullVillage();
    const acs = fam(s, 'Ács');
    const sister = addVillager(s, 'Ács', 'Ilona', 19, 'f'); // Ács is now full (5)
    const groom = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    sister.betrothedId = groom.id;
    groom.betrothedId = sister.id;
    const bride = addVillager(s, 'Pădurariu', 'Ana', 19, 'f'); // for Péter Ács
    for (const v of s.villagers) if (v !== bride && v.name !== 'Péter' && v.betrothedId === undefined && v.age > 14) v.age = 50;
    courtship(s, always);
    expect(bride.betrothedId).toBe(person(s, 'Péter').id);
    expect(acs.id).toBe(person(s, 'Péter').familyId);
  });
});

describe('round eight', () => {
  it('a bride does not leave if her parents died and only a child is left at home', () => {
    const s = createFullVillage();
    const pad = fam(s, 'Pădurariu');
    s.villagers = s.villagers.filter((v) => v.familyId !== pad.id || v.name === 'Gheorghe');
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    addVillager(s, 'Pădurariu', 'Vasile', 8, 'm');
    courtship(s, always); // Gheorghe (63) is the grown-up at home
    expect(ilona.betrothedId).toBeDefined();
    s.villagers = s.villagers.filter((v) => v.name !== 'Gheorghe'); // he dies in spring
    weddings(s);
    expect(ilona.familyId).toBe(pad.id);
  });

  it('a son’s wedding counts the place his betrothed sister will free', () => {
    const s = createFullVillage();
    const sister = addVillager(s, 'Ács', 'Ilona', 19, 'f'); // Ács full: 5
    const groom = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    sister.betrothedId = groom.id;
    groom.betrothedId = sister.id;
    const bride = addVillager(s, 'Pădurariu', 'Ana', 19, 'f');
    const peter = person(s, 'Péter');
    bride.betrothedId = peter.id;
    peter.betrothedId = bride.id;
    // Péter comes before Lajos in the list, so his wedding is looked at first.
    weddings(s);
    expect(bride.familyId).toBe(fam(s, 'Ács').id);
    expect(sister.familyId).toBe(fam(s, 'Lakatos').id);
  });

  it('a bride whose wish went unanswered takes up her new family’s trade', () => {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    s.decisions.push({ id: 500, type: 'comingOfAge', villagerId: ilona.id, wish: 'smith' });
    courtship(s, always);
    weddings(s);
    expect(ilona.job).not.toBe('idle');
  });
});

describe('round nine', () => {
  it('a family that left on a season’s first day is told in the next summary', () => {
    const s = createFullVillage();
    s.day = 2 * D;
    leave(s, fam(s, 'Lakatos')); // during the tick of day 60, after the autumn summary
    s.day = 3 * D;
    startSeason(s);
    expect(s.summary!.story).toMatch(/Lakatos/);
  });

  it('no baby is born into a full house, even with a daughter about to marry out', () => {
    const s = createFullVillage();
    const acs = fam(s, 'Ács');
    const sister = addVillager(s, 'Ács', 'Ilona', 19, 'f'); // Ács 5/5
    const groom = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    sister.betrothedId = groom.id;
    groom.betrothedId = sister.id;
    for (const v of s.villagers) if (v.name !== 'Katalin' && sexOf(v) === 'f' && v.spouseId) v.age = 50;
    births(s, always);
    expect(s.villagers.filter((v) => v.familyId === acs.id)).toHaveLength(5);
  });

  it('two sisters cannot both count on each other to stay with their little brother', () => {
    const s = createFullVillage();
    const acs = fam(s, 'Ács');
    s.villagers = s.villagers.filter((v) => v.familyId !== acs.id || v.name === 'Zsófia');
    addVillager(s, 'Ács', 'Ilona', 19, 'f');
    addVillager(s, 'Ács', 'Ana', 18, 'f');
    addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    addVillager(s, 'Pădurariu', 'Vasile', 21, 'm');
    courtship(s, always);
    expect(s.villagers.filter((v) => v.familyId === acs.id && v.betrothedId !== undefined)).toHaveLength(1);
  });

  it('the forecast expects at most one baby per free place', () => {
    const s = createFullVillage();
    for (const v of s.villagers) if (sexOf(v) === 'f' && v.spouseId) v.age = 50;
    const istvan = person(s, 'István');
    s.villagers = s.villagers.filter((v) => v.name !== 'Anna' && v.name !== 'Márton'); // Szántó: 2 of 5
    for (const name of ['Ilona', 'Júlia']) addVillager(s, 'Szántó', name, 25, 'f').spouseId = istvan.id; // 4 of 5
    expect(expectedBirths(s)).toBeCloseTo(balance.life.birthChancePerSeason);
  });

  it('newcomers get names even if a culture lacks one sex', () => {
    expect(nameOfSex(['Anna'], 'm', () => 0)).toBe('Anna');
  });
});

describe('round ten', () => {
  it('orphaned children are taken in by their mother’s birth family', () => {
    const s = createFullVillage();
    const lak = fam(s, 'Lakatos');
    const pad = fam(s, 'Pădurariu');
    s.villagers = s.villagers.filter((v) => v.familyId !== lak.id || v.name === 'Sándor');
    const gran = addVillager(s, 'Lakatos', 'Margit', 80, 'f');
    gran.bornInto = pad.id;
    const boy = person(s, 'Sándor');
    boy.motherId = gran.id; // mother's birth family: Pădurariu
    deaths(s, always);
    expect(boy.familyId).toBe(pad.id);
    expect(lak.lineEnded).toBe(true);
    expect(s.log.some((e) => e.chronicle && /took in/.test(e.text))).toBe(true);
  });

  it('one summary tells of every family that left that season, and later ones do not', () => {
    const s = createFullVillage();
    s.day = 3 * D + 10;
    leave(s, fam(s, 'Lakatos'));
    leave(s, fam(s, 'Pădurariu'));
    s.day = YEAR;
    startSeason(s);
    expect(s.summary!.story).toMatch(/Lakatos/);
    expect(s.summary!.story).toMatch(/Pădurariu/);
    s.day = 5 * D;
    startSeason(s);
    expect(s.summary!.story).not.toMatch(/Lakatos|Pădurariu/);
  });

  it('a baby’s second kin line is always its mother’s birth family', () => {
    const s = createFullVillage();
    const pad = fam(s, 'Pădurariu');
    const ion = person(s, 'Ion');
    ion.lineage = [pad.id, 77]; // Ion's mother was born in family 77
    for (const v of s.villagers) if (v.name !== 'Maria' && sexOf(v) === 'f') v.age = 50;
    births(s, always);
    const baby = s.villagers.find((v) => v.age === 0)!;
    expect(baby.lineage!.slice(0, 2)).toEqual([pad.id, pad.id]); // Maria is a founding wife of Pădurariu
  });
});

describe('round eleven', () => {
  it('orphaned siblings stay together and remain kin', () => {
    const s = createFullVillage();
    const lak = fam(s, 'Lakatos');
    s.villagers = s.villagers.filter((v) => v.familyId !== lak.id || v.name === 'Sándor');
    addVillager(s, 'Lakatos', 'Margit', 80, 'f');
    const sis = addVillager(s, 'Lakatos', 'Júlia', 6, 'f');
    deaths(s, always);
    const boy = person(s, 'Sándor');
    expect(sis.familyId).toBe(boy.familyId);
    expect(boy.bornInto).toBe(lak.id);
    expect(sis.bornInto).toBe(lak.id);
  });

  it('a waiting couple gives back their place for the next wedding that spring', () => {
    const s = createFullVillage();
    const acs = fam(s, 'Ács');
    addVillager(s, 'Ács', 'András', 20, 'm'); // Ács 5/5 with Péter and András
    const a = addVillager(s, 'Pădurariu', 'Ana', 19, 'f');
    const b = addVillager(s, 'Lakatos', 'Júlia', 19, 'f');
    const peter = person(s, 'Péter');
    const andras = person(s, 'András');
    a.betrothedId = peter.id; peter.betrothedId = a.id;
    b.betrothedId = andras.id; andras.betrothedId = b.id;
    s.villagers = s.villagers.filter((v) => v.name !== 'Zsófia'); // one place free
    weddings(s);
    expect([a, b].filter((w) => w.familyId === acs.id)).toHaveLength(1);
  });

  it('a pending decision goes with the villager who dies', () => {
    const s = createFullVillage();
    const anna = person(s, 'Anna');
    s.decisions.push({ id: 501, type: 'comingOfAge', villagerId: anna.id, wish: 'smith' });
    deaths(s, always);
    expect(s.decisions).toEqual([]);
  });

  it.each([...Object.values(families.givenNames).flat(), ...start.families.flatMap((f) => f.members.map((m) => m.name))])(
    '%s is listed as a woman’s or a man’s name',
    (name) => {
      expect(WOMEN.has(name) || MEN.has(name)).toBe(true);
    },
  );
});

describe('round twelve', () => {
  it('orphans go to a family with room when their mother’s family is full', () => {
    const s = createFullVillage();
    const lak = fam(s, 'Lakatos');
    const pad = fam(s, 'Pădurariu');
    s.villagers = s.villagers.filter((v) => v.familyId !== lak.id || v.name === 'Sándor');
    const gran = addVillager(s, 'Lakatos', 'Margit', 80, 'f');
    gran.bornInto = pad.id;
    person(s, 'Sándor').motherId = gran.id;
    addVillager(s, 'Pădurariu', 'Vasile', 30, 'm');
    addVillager(s, 'Pădurariu', 'Petru', 32, 'm'); // Pădurariu now 5/5
    for (const v of s.villagers) if (v !== gran && v.age >= 60) v.age = 59; // only Margit dies
    deaths(s, always);
    const boy = person(s, 'Sándor');
    expect(boy.familyId).not.toBe(pad.id);
    expect(s.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === boy.familyId)).toBe(true);
  });
});

describe('round thirteen', () => {
  it('the forecast never expects more babies than places free right now', () => {
    const s = createFullVillage();
    for (const v of s.villagers) if (sexOf(v) === 'f' && v.spouseId) v.age = 50;
    const acs = fam(s, 'Ács');
    s.buildings.find((b) => b.familyId === acs.id)!.house!.size = 'large'; // 8 places
    const katalin = person(s, 'Katalin');
    katalin.age = 30;
    addVillager(s, 'Ács', 'Ana', 25, 'f').spouseId = person(s, 'Péter').id;
    addVillager(s, 'Ács', 'Ferenc', 2, 'm');
    const sister = addVillager(s, 'Ács', 'Ilona', 19, 'f'); // 7 of 8: one place free now
    const groom = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    sister.betrothedId = groom.id; // her place frees only at her wedding
    groom.betrothedId = sister.id;
    expect(expectedBirths(s)).toBeCloseTo(1 * balance.life.birthChancePerSeason);
  });
});

describe('round fourteen', () => {
  it('a bride does not move into a house that is still physically full', () => {
    const s = createFullVillage();
    const acs = fam(s, 'Ács');
    const daughter = addVillager(s, 'Ács', 'Ilona', 19, 'f'); // Ács 5/5
    const lak = fam(s, 'Lakatos');
    const groom = addVillager(s, 'Lakatos', 'Lajos', 20, 'm');
    for (let i = 0; i < 2; i++) addVillager(s, 'Lakatos', 'Béla', 3, 'm'); // Lakatos 6/5: her wedding must wait
    daughter.betrothedId = groom.id;
    groom.betrothedId = daughter.id;
    const bride = addVillager(s, 'Pădurariu', 'Ana', 19, 'f');
    const peter = person(s, 'Péter'); // listed before Lajos
    bride.betrothedId = peter.id;
    peter.betrothedId = bride.id;
    weddings(s);
    expect(daughter.familyId).toBe(acs.id);
    expect(bride.familyId).not.toBe(acs.id);
    expect(lak.id).toBe(groom.familyId);
  });
});

describe('orphans with nowhere obvious to go', () => {
  function lakatosOrphans(s: GameState) {
    const lak = fam(s, 'Lakatos');
    s.villagers = s.villagers.filter((v) => v.familyId !== lak.id || v.name === 'Sándor');
    addVillager(s, 'Lakatos', 'Margit', 80, 'f');
    for (const v of s.villagers) if (v.name !== 'Margit' && v.age >= 60) v.age = 59;
    return lak;
  }

  it('with no other family housed, they join the biggest family rather than live alone', () => {
    const s = createFullVillage();
    const lak = lakatosOrphans(s);
    for (const b of s.buildings) if (b.familyId !== lak.id) b.familyId = undefined;
    deaths(s, always);
    expect(person(s, 'Sándor').familyId).toBe(fam(s, 'Szántó').id); // 4 people, the most
  });

  it('when every house is full, they still move in with a family, crowded but cared for', () => {
    const s = createFullVillage();
    const lak = lakatosOrphans(s);
    for (const f of s.families) if (f.id !== lak.id) while (s.villagers.filter((v) => v.familyId === f.id).length < 5) addVillager(s, f.surname, 'Ilona', 3, 'f');
    deaths(s, always);
    expect(person(s, 'Sándor').familyId).not.toBe(lak.id);
  });
});

describe('the last family', () => {
  it('orphans of the last family carry on as the village: there is no game over', () => {
    const s = createFullVillage();
    const lak = fam(s, 'Lakatos');
    for (const f of s.families) if (f.id !== lak.id) leave(s, f);
    s.villagers = s.villagers.filter((v) => v.name === 'Sándor');
    addVillager(s, 'Lakatos', 'Margit', 80, 'f');
    deaths(s, always);
    expect(person(s, 'Sándor').familyId).toBe(lak.id);
    expect(lak.leftOnDay).toBeUndefined();
  });
});

describe('a bride who marries while away on an errand', () => {
  /** Ilona is betrothed to Péter, sent off on an errand, and married while she is away. */
  function marryWhileAway(job: Villager['job']) {
    const s = createFullVillage();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    const peter = person(s, 'Péter'); // Ács, 19
    ilona.betrothedId = peter.id;
    peter.betrothedId = ilona.id;
    ilona.job = job;
    fam(s, 'Ács').trade = ['builder'];
    s.buildings.find((b) => b.familyId === peter.familyId && b.kind === 'house')!.house = { ...s.buildings[0].house, size: 'large' } as never;
    lendVillager(s, ilona, 3);
    weddings(s);
    expect(ilona.familyId).toBe(peter.familyId);
    expect(ilona.job).toBe('idle'); // still away
    s.day += 3;
    returnLent(s);
    return ilona;
  }

  it('comes back to the job she held', () => {
    expect(marryWhileAway('fisher').job).toBe('fisher');
  });

  it('takes up his family trade on her return if she had no job', () => {
    expect(marryWhileAway('idle').job).toBe('builder');
  });
});
