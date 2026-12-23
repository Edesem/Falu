import balance from '../sim/balance.json';
import type { LogEntry } from '../sim/state';
import { newsSections, startingAt } from './newsRows';

const DAYS = balance.daysPerSeason;
const work = (day: number, who: string, what = 'found the stores full. Now idle.'): LogEntry => ({ day, kind: 'work', who, text: `${who} ${what}` });
const all = (log: LogEntry[], today = log.at(-1)!.day) => newsSections(log, 'all', today);
const rowsOf = (log: LogEntry[]) => all(log)[0].groups.flatMap((g) => g.rows);

describe('news rows', () => {
  it('groups by season, then by day, latest first, and says each date once', () => {
    const sections = all([
      { day: 0, kind: 'people', text: 'a' },
      { day: DAYS + 3, kind: 'people', text: 'b' },
      { day: DAYS + 3, kind: 'people', text: 'c' },
      { day: DAYS + 5, kind: 'people', text: 'd' },
    ], DAYS + 5);
    expect(sections.map((s) => s.title)).toEqual(['Summer, year 1', 'Spring, year 1']);
    expect(sections[0].groups.map((g) => g.label)).toEqual(['Today', 'Day 4']);
    expect(sections[0].groups[1].rows.map((r) => r.text)).toEqual(['c', 'b']);
  });

  it('puts warnings first in their day, then important news, and work notes last', () => {
    const rows = rowsOf([
      { day: 1, kind: 'warning', text: 'cold' },
      { day: 1, kind: 'birth', text: 'born', chronicle: true },
      { day: 1, kind: 'event', text: 'event', chronicle: true },
      work(1, 'Anna Ács'),
    ]);
    expect(rows.map((r) => [r.text, r.level])).toEqual([
      ['cold', 'major'], ['born', 'major'], ['event', 'normal'], ['Anna Ács found the stores full. Now idle.', 'minor'],
    ]);
  });

  it('tells work notes that say the same as one, with everybody still named', () => {
    const [row] = rowsOf(['Anna Ács', 'Pál Ács'].map((w) => work(1, w)));
    expect(row.text).toBe('Anna Ács and Pál Ács found the stores full. Now idle.');
    expect(row.names).toBeUndefined();
    const [many] = rowsOf(['Anna Ács', 'Pál Ács', 'Anna Ács', 'Éva Kis', 'Ion Pop'].map((w) => work(1, w)));
    expect(many.text).toBe('Anna Ács and 3 others found the stores full. Now idle.');
    expect(many.names).toEqual(['Anna Ács', 'Pál Ács', 'Éva Kis', 'Ion Pop']);
  });

  it('keeps work notes that say different things apart', () => {
    expect(rowsOf([work(1, 'Anna Ács'), work(1, 'Pál Ács', 'finished the building. Now idle.')])).toHaveLength(2);
  });

  it('tells an event as its title and how it turned out', () => {
    const topic = 'The lost goose';
    const [row, ...rest] = rowsOf([
      { day: 1, kind: 'event', topic, chronicle: true, text: 'The lost goose: A goose has wandered off.' },
      { day: 1, kind: 'event', topic, chronicle: true, text: 'The lost goose: Let the children look.' },
      { day: 1, kind: 'event', topic, chronicle: true, text: 'The children found the goose.' },
      { day: 1, kind: 'renown', topic, chronicle: true, text: 'A neighbourly deed (+2 Renown).' },
    ]);
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({ kind: 'event', text: topic, detail: 'The children found the goose. +2 Renown.' });
  });

  it('tells an event with no outcome by what was asked and answered', () => {
    const topic = 'Mushroom season';
    const [row] = rowsOf([
      { day: 1, kind: 'event', topic, chronicle: true, text: 'Mushroom season: The woods are full.' },
      { day: 1, kind: 'event', topic, chronicle: true, text: 'Mushroom season: Leave them.' },
    ]);
    expect(row).toMatchObject({ text: topic, detail: 'The woods are full. Leave them.' });
  });

  it('leads with what happened when the topic is not written out, as at a festival', () => {
    const topic = 'harvest festival';
    const [row] = rowsOf([
      { day: 1, kind: 'festival', topic, chronicle: true, text: 'The harvest festival scored 175.' },
      { day: 1, kind: 'renown', topic, chronicle: true, text: 'The harvest festival (+10 Renown).' },
    ]);
    expect(row).toMatchObject({ kind: 'festival', level: 'major', text: 'The harvest festival scored 175.', detail: '+10 Renown.' });
  });

  it('lists what was learned on one day in one line', () => {
    const topic = 'The village learned';
    const [row] = rowsOf(['Bench', 'Fence'].map((n) => ({ day: 1, kind: 'learned' as const, topic, chronicle: true, text: `${topic}: ${n}.` })));
    expect(row).toMatchObject({ text: 'The village learned: Bench, Fence.' });
  });

  it('shows lines without a kind plainly', () => {
    expect(rowsOf([{ day: 1, text: 'Old news.' }])[0]).toMatchObject({ kind: undefined, level: 'normal', text: 'Old news.' });
  });
});

describe('the chronicle', () => {
  it('goes by year and season, and leaves out daily business, Renown and lessons learned', () => {
    const sections = newsSections([
      { day: 1, kind: 'birth', chronicle: true, text: 'Pál was born.' },
      { day: 2, kind: 'renown', chronicle: true, text: 'A deed (+2 Renown).' },
      { day: 2, kind: 'learned', chronicle: true, text: 'The village learned: Bench.', topic: 'The village learned' },
      work(3, 'Anna Ács'),
      { day: 4 * DAYS, kind: 'death', chronicle: true, text: 'Pál passed away.' },
    ], 'chronicle', 4 * DAYS);
    expect(sections.map((s) => s.title)).toEqual(['Year 2', 'Year 1']);
    expect(sections[1].groups).toHaveLength(1);
    expect(sections[1].groups[0]).toMatchObject({ label: 'Spring', rows: [{ text: 'Pál was born.' }] });
  });

  it('keeps two days of one season under one name', () => {
    const [year] = newsSections([1, 2].map((day) => ({ day, kind: 'birth' as const, chronicle: true, text: `born ${day}` })), 'chronicle', 9);
    expect(year.groups.map((g) => [g.label, g.rows.map((r) => r.text)])).toEqual([['Spring', ['born 2', 'born 1']]]);
  });
});

describe('how much shows at first', () => {
  const season = (i: number, n: number) => Array.from({ length: n }, (_, k): LogEntry => ({ day: i * DAYS + k, kind: 'people', text: `${i}/${k}` }));
  it('is the latest season, and older ones while there is little to read', () => {
    expect(startingAt(all([...season(0, 9), ...season(1, 9)]))).toBe(1);
    expect(startingAt(all([...season(0, 9), ...season(1, 3), ...season(2, 2)]))).toBe(0);
    expect(startingAt([])).toBe(0);
  });
});
