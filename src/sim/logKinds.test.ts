import { answerEvent, triggerEvent } from './events';
import { oldLogKind } from './oldNews';
import { grantRenown } from './renown';
import { deserialize, serialize } from './save';
import { addLog, createFullVillage } from './state';

describe('what a log line is about', () => {
  it('keeps the kind, and what it shares with other lines, only where given', () => {
    const s = createFullVillage();
    addLog(s, 'work', 'Anna Ács found the stores full. Now idle.', { who: 'Anna Ács' });
    addLog(s, 'birth', 'Pál Ács was born to Anna Ács.', { chronicle: true });
    expect(s.log).toEqual([
      { day: s.day, kind: 'work', text: 'Anna Ács found the stores full. Now idle.', who: 'Anna Ács' },
      { day: s.day, kind: 'birth', text: 'Pál Ács was born to Anna Ács.', chronicle: true },
    ]);
  });

  it('every line of one event card carries its title, the Renown it paid too', () => {
    const s = createFullVillage();
    expect(triggerEvent(s, 'kalaka')).toBeNull();
    expect(answerEvent(s, 0)).toBeNull();
    expect(s.log.length).toBeGreaterThan(2);
    expect(s.log.every((e) => e.topic === 'A barn to raise')).toBe(true);
    expect(s.log.map((e) => e.kind)).toContain('renown');
    expect(s.log.filter((e) => e.kind !== 'renown').every((e) => e.kind === 'event')).toBe(true);
  });

  it('says what the Renown was for first, then how much', () => {
    const s = createFullVillage();
    grantRenown(s, 5, 'goal reached: Raise 1 more house');
    expect(s.log.at(-1)).toMatchObject({ kind: 'renown', text: 'Goal reached: Raise 1 more house (+5 Renown).' });
  });
});

describe('log lines from saves made before lines had a kind', () => {
  it.each([
    ['The village earned 2 Renown: a neighbourly deed.', true, 'renown'],
    ['The village learned: Bench.', true, 'learned'],
    ['Júlia Lakatos was born to Rozália Lakatos.', true, 'birth'],
    ['Molnár Ilona passed away, aged 68.', true, 'death'],
    ['The Molnár family line has ended. Their house stands empty.', true, 'death'],
    ['Júlia Lakatos married Sándor Bogdán and joined the Bogdán family.', true, 'love'],
    ['Júlia Lakatos and Sándor Bogdán are courting.', true, 'love'],
    ['The Szántó family is thinking of leaving: they are cold. You have 5 days to help them.', false, 'warning'],
    ['The gatherers have nothing left in reach to pick. Build a hut by other bushes, or give them other work.', false, 'warning'],
    ['The quarry has nothing left in reach: the miners bring in no stone. Build a quarry by other rocks, or give them other work.', false, 'warning'],
    ['The Bogdán family joined the village.', true, 'people'],
    ['The Bogdán family moved into their new house.', false, 'people'],
    ['Sándor Bogdán has come of age and wants to become a fisher.', false, 'people'],
    ['The harvest festival scored 175.', true, 'festival'],
    ['There was no Easter this year.', false, 'festival'],
    ['Found: an old mill, north of the village.', true, 'place'],
    ['Falu grew from Homestead (tanya) to Village (falu).', true, 'growth'],
    ['The barn has grown into a village barn (falusi csűr).', true, 'growth'],
    ['The village\'s bread is now known (fame 1).', true, 'fame'],
    ['The Bogdán house has a new porch.', false, 'house'],
    ['Júlia Bogdán finds the stores full and stands idle.', false, 'work'],
    ['Júlia Bogdán has finished the building and goes back to work.', false, 'work'],
    ['The lost goose: Let the children look.', true, 'event'],
    ['The children found the goose in the reeds, very proud and very muddy.', true, 'event'],
    ['Something nobody has thought of.', false, undefined],
  ] as const)('%s', (text, chronicle, kind) => {
    expect(oldLogKind({ day: 1, text, chronicle: chronicle || undefined })).toBe(kind);
  });

  it('get their kind as the save loads, and lines that have one keep it', () => {
    const s = createFullVillage();
    s.log = [
      { day: 0, text: 'Molnár Ilona passed away, aged 68.', chronicle: true },
      { day: 0, text: 'The Molnár family joined the village.', kind: 'warning' },
      { day: 0, text: 'Something nobody has thought of.' },
    ];
    const log = deserialize(serialize(s)).log;
    expect(log.map((e) => e.kind)).toEqual(['death', 'warning', undefined]);
    expect(log.map((e) => e.text)).toEqual(s.log.map((e) => e.text));
  });
});
