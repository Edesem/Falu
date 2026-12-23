import balance from '../sim/balance.json';
import { calendarOf, capitalise } from '../sim/calendar';
import type { LogEntry, LogKind } from '../sim/state';

/**
 * Turns the village's log into what the News menu shows: rows under a day (or, in the chronicle, a season), in sections of
 * one season (or one year), the latest first. Lines about the same thing on the same day become one row.
 */
export type NewsView = 'all' | 'chronicle';

/** `major` news must catch the eye, `minor` news is the day's work. */
export type NewsLevel = 'major' | 'normal' | 'minor';

export interface NewsRow {
  key: string;
  kind?: LogKind;
  level: NewsLevel;
  text: string;
  detail?: string;
  /** Everyone the row is about, when its text names only the first of them. */
  names?: string[];
}

export interface NewsSection {
  /** Counts up with time: the season's number, or the year's. */
  id: number;
  title: string;
  groups: { label: string; rows: NewsRow[] }[];
}

/** Moments a village tells of for years. Events are told with them, but the player has already seen their card. */
const MAJOR: readonly (LogKind | undefined)[] = ['birth', 'death', 'love', 'people', 'festival', 'place', 'fame', 'growth'];
const MINOR: readonly (LogKind | undefined)[] = ['work', 'house'];
/** Marked for the chronicle in the log, but told better by what earned or used them. */
const NOT_STORY: readonly (LogKind | undefined)[] = ['renown', 'learned'];
const RANK: Record<NewsLevel, number> = { major: 0, normal: 1, minor: 2 };
/** More people than this and a row names the first and counts the rest. */
const NAMED = 2;
/** Older seasons join the first page until it has this many rows. */
const FIRST_PAGE_ROWS = 8;

function levelOf(e: LogEntry): NewsLevel {
  if (e.kind === 'warning' || (e.chronicle && MAJOR.includes(e.kind))) return 'major';
  return MINOR.includes(e.kind) ? 'minor' : 'normal';
}

/** Lines of one day with the same key are told as one. */
function sameNews(e: LogEntry, i: number): string {
  if (e.topic) return `topic ${e.topic}`;
  if (e.who) return `who ${e.text.slice(e.who.length)}`;
  return `line ${i}`;
}

function rowOf(key: string, lines: LogEntry[]): NewsRow {
  // The strongest line speaks for them all, such as the sheep lost at the wolves event.
  const lead = lines.reduce((a, b) => (RANK[levelOf(b)] < RANK[levelOf(a)] || (a.kind === 'renown' && b.kind !== 'renown') ? b : a));
  const row = { key, kind: lead.kind, level: levelOf(lead) };
  const { topic, who } = lead;
  if (topic) {
    const opening = `${topic}: `;
    const said = lines.filter((e) => e.text.startsWith(opening)).map((e) => e.text.slice(opening.length));
    if (lead.kind === 'learned') return { ...row, text: `${opening}${said.map((t) => t.replace(/\.$/, '')).join(', ')}.` };
    // What earned the Renown is what the row is about, so only the amount is left to say.
    const rest = lines.filter((e) => !e.text.startsWith(opening)).map((e) => (e.kind === 'renown' ? e.text.replace(/^.*\((\+\d+ Renown)\)\.$/, '$1.') : e.text));
    // How it turned out says more than what was asked and answered, which is all there is until then.
    const [text, ...detail] = said.length ? [topic, ...(rest.length ? rest : said)] : rest;
    return { ...row, text, detail: detail.join(' ') || undefined };
  }
  const names = who ? [...new Set(lines.map((e) => e.who!))] : [];
  if (names.length < 2) return { ...row, text: lead.text };
  const tail = lead.text.slice(who!.length);
  if (names.length <= NAMED) return { ...row, text: names.join(' and ') + tail };
  return { ...row, text: `${names[0]} and ${names.length - 1} others${tail}`, names };
}

/** Warnings lead their day, as they may still need the player. */
const rank = (r: NewsRow) => (r.kind === 'warning' ? -1 : RANK[r.level]);

/** One day's rows: the latest first, but warnings and important news before the rest, and the day's work last. */
function dayRows(day: number, entries: LogEntry[]): NewsRow[] {
  const same = new Map<string, LogEntry[]>();
  entries.forEach((e, i) => {
    const key = `${day} ${sameNews(e, i)}`;
    same.set(key, [...(same.get(key) ?? []), e]);
  });
  return [...same].map(([key, lines]) => rowOf(key, lines)).reverse().sort((a, b) => rank(a) - rank(b));
}

export function newsSections(log: readonly LogEntry[], view: NewsView, today: number): NewsSection[] {
  const chronicle = view === 'chronicle';
  const days = new Map<number, LogEntry[]>();
  for (const e of log) {
    if (chronicle && (!e.chronicle || NOT_STORY.includes(e.kind))) continue;
    const list = days.get(e.day);
    if (list) list.push(e);
    else days.set(e.day, [e]);
  }
  const sections: NewsSection[] = [];
  for (const [day, entries] of [...days].sort(([a], [b]) => b - a)) {
    const { year, season, dayOfSeason } = calendarOf(day);
    const id = chronicle ? year : Math.floor(day / balance.daysPerSeason);
    const label = chronicle ? capitalise(season) : day === today ? 'Today' : `Day ${dayOfSeason}`;
    if (sections.at(-1)?.id !== id) sections.push({ id, title: chronicle ? `Year ${year}` : `${capitalise(season)}, year ${year}`, groups: [] });
    const { groups } = sections.at(-1)!;
    if (groups.at(-1)?.label !== label) groups.push({ label, rows: [] });
    groups.at(-1)!.rows.push(...dayRows(day, entries));
  }
  return sections;
}

/** The `id` of the oldest section to show at first: the latest one, or further back while there is little to read. */
export function startingAt(sections: readonly NewsSection[]): number {
  let rows = 0;
  for (const s of sections) {
    rows += s.groups.reduce((n, g) => n + g.rows.length, 0);
    if (rows >= FIRST_PAGE_ROWS) return s.id;
  }
  return sections.at(-1)?.id ?? 0;
}
