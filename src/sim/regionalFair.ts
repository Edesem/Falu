/**
 * The regional fair (design doc "Neighbouring villages"): once a year, in summer, at one of the neighbours the village
 * knows. The village enters up to three contests, a product or the dance, and hears how it placed the next morning.
 * Losing costs nothing. The numbers are `regional.fair` in balance.json.
 */
import balance from './balance.json';
import { calendarOf, SEASONS, YEAR_DAYS } from './calendar';
import { ambitious, competes } from './competition';
import { isLent, lendVillager, returnLent } from './events';
import { fameLevel, fameProducts, recordPrize } from './fame';
import { fortuneOf } from './fortune';
import { befriend } from './friendship';
import { openMarket } from './market';
import { judgeRights, type Holder } from './marketRights';
import { foundNeighbours } from './neighbourSites';
import { regionalOf } from './regional';
import { textHash } from './regionalStyles';
import { grantRenown } from './renown';
import { createRng } from './rng';
import { addLog, ageGroupOf, type GameState, type Villager, type WorkJob } from './state';
import { wineQuality } from './vintage';
import { goodName, productDefs, stockOf } from './workshops';

const F = balance.regional.fair;
export const DANCE = 'dance';

/** How the village did in one contest; `winner` is the neighbour's index, or -1 for the village itself. */
export interface ContestResult {
  contest: string;
  score: number;
  place: number;
  of: number;
  winner: number;
  winnerScore: number;
}

export interface FairRecord {
  day: number;
  year: number;
  /** Where it was held. */
  host: Holder;
  results: ContestResult[];
  /** How the villages stood for the market rights (Ambitious only), strongest first. */
  standings?: { who: Holder; score: number }[];
}

export const contests = (): string[] => [...fameProducts(), DANCE];
export const contestName = (contest: string): string => (contest === DANCE ? 'dance' : goodName(contest).toLowerCase());

/**
 * This year's fair while it is still to come (or is today). Those known when the year began host in turn, so finding
 * another village does not move a fair already announced; with none known then, the first one found hosts.
 */
export function fairInfo(state: GameState): { day: number; year: number; host: Holder; daysLeft: number } | undefined {
  const { year } = calendarOf(state.day);
  const day = (year - 1) * YEAR_DAYS + SEASONS.indexOf('summer') * balance.daysPerSeason + F.day - 1;
  const found = foundNeighbours(state);
  if (!competes(state) || year < F.firstYear || state.day > day || !found.length) return undefined;
  const foundOn = (i: number) => state.neighbours[i].foundOn!;
  const known = found.filter((i) => foundOn(i) < (year - 1) * YEAR_DAYS);
  const turn = known.length ? known[(year - F.firstYear) % known.length] : found.reduce((a, b) => (foundOn(b) < foundOn(a) ? b : a));
  // Whoever holds the market rights hosts; while nobody does, or out of Ambitious, the neighbours take turns.
  const host = ambitious(state) ? (state.regional?.rights ?? turn) : turn;
  return { day, year, host, daysLeft: day - state.day };
}

const musicians = (state: GameState) => state.villagers.filter((v) => v.job === 'musician' && !isLent(state, v.id));
const young = (v: Villager) => ageGroupOf(v) === 'adult' && v.age <= F.dancerMaxAge;

/** The host as it reads in a sentence. */
export const hostName = (state: GameState, host: Holder): string => (host === 'you' ? 'our village' : state.neighbours[host].name.replace(/^The /, 'the '));

/** A fair in our own square: a market with room for more, stall fees and the name it brings. */
function hostFair(state: GameState): void {
  openMarket(state);
  state.market!.fair = true;
  const H = balance.regional.rights.host;
  state.resources.coins += H.feePerVillage * foundNeighbours(state).length;
  grantRenown(state, H.renown, 'hosted the regional fair');
  regionalOf(state).hosted = (state.regional?.hosted ?? 0) + 1;
  addLog(state, 'event', 'The regional fair was held in our village.', { chronicle: true });
}

/** The musician and dancers who would go, or why they cannot. */
function troupe(state: GameState): Villager[] | string {
  const musician = musicians(state).find((v) => ageGroupOf(v) !== 'child' && v.task?.type !== 'go');
  if (!musician) return 'Needs a musician';
  const dancers = state.villagers.filter((v) => v !== musician && young(v) && v.task?.type !== 'go' && !isLent(state, v.id)).slice(0, F.dancers);
  return dancers.length < F.dancers ? `Needs ${F.dancers} adults of ${F.dancerMaxAge} or under who are free` : [musician, ...dancers];
}

/** Why the village cannot show this today, whatever it has entered. */
function cannotShow(state: GameState, contest: string): string | null {
  if (contest === DANCE) {
    const who = troupe(state);
    return typeof who === 'string' ? who : null;
  }
  return stockOf(state, contest) >= F.sample ? null : `Needs ${F.sample} ${goodName(contest).toLowerCase()} in store`;
}

export function entryProblem(state: GameState, contest: string): string | null {
  if (!contests().includes(contest)) return 'There is no such contest';
  const fair = fairInfo(state);
  if (!fair) return 'There is no fair to enter';
  if (calendarOf(state.day).season !== 'summer') return 'Entries open in summer';
  if (state.day >= fair.day) return 'The fair has begun';
  const entries = state.regional?.entries ?? [];
  if (entries.includes(contest)) return 'Already entered';
  if (entries.length >= F.maxEntries) return 'Three contests at most';
  return cannotShow(state, contest);
}

export function enterFair(state: GameState, contest: string): string | null {
  const problem = entryProblem(state, contest);
  if (problem) return problem;
  (regionalOf(state).entries ??= []).push(contest);
  return null;
}

export function withdrawFair(state: GameState, contest: string): string | null {
  const entries = state.regional?.entries;
  if (!entries?.includes(contest)) return 'Not entered';
  state.regional!.entries = entries.filter((c) => c !== contest);
  return null;
}

/** The village's score before luck. */
export function contestScore(state: GameState, contest: string): number {
  if (contest === DANCE) {
    const D = F.dance;
    const festivals = (state.festival.history ?? []).filter((h) => h.held && h.day > state.day - YEAR_DAYS).length;
    return (
      D.base +
      D.musician * Math.min(D.maxMusicians, musicians(state).length) +
      D.dancer * Math.min(D.maxDancers, state.villagers.filter(young).length) +
      D.festival * Math.min(D.maxFestivals, festivals)
    );
  }
  const trade = productDefs()[contest].trade as WorkJob;
  const quality = contest === 'wine' ? wineQuality(state) : Math.max(0, ...state.villagers.map((v) => v.skills[trade] ?? 0)) / balance.work.maxSkill;
  return F.product.base + F.product.perFame * fameLevel(state, contest) + Math.round(F.product.quality * quality);
}

/** Luck from its own stream, so it is the same however often it is asked and shifts none of the village's draws. */
const luck = (state: GameState, who: string, contest: string, year: number) =>
  Math.round((createRng(textHash(`${state.map.seed}:fair:${who}:${contest}:${year}`))() * 2 - 1) * F.luck);

/** A neighbour's score, by its size, nature and year, and never its people. */
export function rivalScore(state: GameState, i: number, contest: string, year: number): number {
  const n = state.neighbours[i];
  const R = F.rival;
  const all = contests();
  const fortune = fortuneOf(state, i);
  return (
    R[n.size] +
    (n.personality === 'proud' ? R.proud : 0) +
    (all[textHash(n.name) % all.length] === contest ? R.pride : 0) +
    Math.min(R.growthCap, (year - 1) * R.perYear) +
    (fortune === 'good' ? R.good : fortune === 'bad' ? R.bad : 0) +
    luck(state, n.name, contest, year)
  );
}

/** Judges one contest. A level score goes to the neighbour, as with the prize. */
function judgeContest(state: GameState, contest: string, year: number): ContestResult {
  const score = contestScore(state, contest) + luck(state, 'us', contest, year);
  const rivals = foundNeighbours(state).map((i) => ({ i, score: rivalScore(state, i, contest, year) }));
  const best = rivals.reduce((a, b) => (b.score > a.score ? b : a));
  const place = 1 + rivals.filter((r) => r.score >= score).length;
  return { contest, score, place, of: rivals.length + 1, winner: place === 1 ? -1 : best.i, winnerScore: place === 1 ? score : best.score };
}

/** The fair day: scores are fixed, and the dancers set off. */
function startFair(state: GameState): void {
  const fair = fairInfo(state);
  if (!fair || fair.daysLeft !== 0) return;
  const host = hostName(state, fair.host);
  const atHome = fair.host === 'you';
  if (atHome) hostFair(state);
  // Whoever is due home this morning is home: the day's own call for that comes after this one.
  returnLent(state);
  const entries = state.regional?.entries ?? [];
  delete state.regional?.entries;
  const shown = entries.filter((contest) => {
    const problem = cannotShow(state, contest);
    if (problem) state.news.push(`Our ${contestName(contest)} was not shown at the fair: ${problem.toLowerCase()}.`);
    return !problem;
  });
  if (!shown.length) {
    state.news.push(`The regional fair is held ${atHome ? 'in' : 'at'} ${host} today. We entered nothing.`);
    // With the rights to judge, the fair still has to be told.
    if (!ambitious(state)) return;
  }
  // Judged before anyone leaves: a lent musician is idle and would no longer count.
  regionalOf(state).fair = { day: fair.day, year: fair.year, host: fair.host, results: shown.map((c) => judgeContest(state, c, fair.year)) };
  // Our own dancers do not have to travel.
  if (shown.includes(DANCE) && !atHome) for (const v of troupe(state) as Villager[]) lendVillager(state, v, 1, true);
  if (shown.length) state.news.push(`Our entries are at the regional fair in ${host}. We hear how they did tomorrow.`);
}

/** The morning after: the prizes are paid and the result waits to be read. */
export function judgeFair(state: GameState): void {
  const record = state.regional?.fair;
  if (!record || state.day <= record.day) return;
  delete state.regional!.fair;
  const before = state.regional!.rights;
  judgeRights(state, record);
  const after = state.regional!.rights;
  if (after !== before && after !== undefined) {
    const text = after === 'you' ? 'The region gives our village the market rights: we host the next fair.' : `The market rights go to ${hostName(state, after)}.`;
    state.news.push(text);
    addLog(state, 'event', text, { chronicle: true });
  }
  // Nothing entered is nothing to read: the news above says what changed.
  if (!record.results.length) return;
  state.regional!.card = record;
  for (const r of record.results) {
    if (r.place === 1) {
      grantRenown(state, F.renown.win, `won the ${contestName(r.contest)} contest at the fair`);
      if (r.contest === DANCE) {
        state.festival.joyUntilDay = Math.max(state.festival.joyUntilDay ?? 0, state.day + F.danceJoyDays);
        state.regional!.danceWins = (state.regional!.danceWins ?? 0) + 1;
      } else recordPrize(state, r.contest);
      addLog(state, 'event', `Our ${contestName(r.contest)} won at the regional fair.`, { chronicle: true });
    } else if (r.place === 2) grantRenown(state, F.renown.second, `second in the ${contestName(r.contest)} at the fair`);
  }
  for (const i of foundNeighbours(state)) befriend(state, i, F.friendship, 'fair', 'We met at the regional fair.');
}

export function regionalFairDay(state: GameState): void {
  judgeFair(state);
  startFair(state);
}
