import balance from './balance.json';
import { calendarOf, capitalise, SEASONS } from './calendar';
import { fullName, familyName } from './names';
import { nextRandom } from './rng';
import { activeFamilies, addLog, familyOf, type Family, type GameState, type Villager, type WorkJob } from './state';
import { jobCapacity } from './building';
import { holdFestival } from './festival';
import { births, courtship, deaths, expectedBirths, weddings } from './life';
import { dailyHeatingNeed, familyFoodNeed } from './winter';

const TRADE_STORIES: Record<string, string> = {
  farmer: 'worked the fields from dawn to dusk',
  fisher: 'brought home baskets of fish from the pond',
  woodcutter: 'stacked fresh wood behind every house',
  builder: 'kept the village’s roofs and walls in good repair',
  reedCutter: 'cut reed for new roofs',
  clayDigger: 'dug clay for new walls',
  spinner: 'spun cloth by the fire',
  musician: 'played music that carried down the street',
  smith: 'kept the forge ringing and the tools sharp',
};

function hasRoom(state: GameState, job: WorkJob): boolean {
  return state.villagers.filter((v) => v.job === job).length < jobCapacity(state, job);
}

/** Puts a villager into their family trade (if there is room), inheriting the family know-how. */
export function joinFamilyTrade(state: GameState, v: Villager): void {
  const f = familyOf(state, v);
  for (const t of f.trade) v.skills[t] = Math.max(v.skills[t] ?? 0, f.tradeSkill);
  const job = f.trade.find((t) => hasRoom(state, t));
  v.job = job ?? 'idle';
}

function comeOfAge(state: GameState): void {
  const C = balance.comingOfAge;
  for (const v of state.villagers) {
    if (v.age !== balance.comingOfAgeYears) continue;
    const f = familyOf(state, v);
    if (nextRandom(state) < C.wishChance) {
      const options = (C.wishJobs as WorkJob[]).filter((j) => !f.trade.includes(j));
      const wish = options[Math.floor(nextRandom(state) * options.length)];
      state.decisions.push({ id: state.nextId++, type: 'comingOfAge', villagerId: v.id, wish });
      addLog(state, `${fullName(state, v)} has come of age and wants to become a ${wish.replace(/([A-Z])/g, ' $1').toLowerCase()}.`);
    } else {
      joinFamilyTrade(state, v);
      addLog(state, `${fullName(state, v)} has come of age and takes up the ${f.surname} family trade.`);
    }
  }
}

function familyStory(state: GameState): string {
  const fams = state.families;
  const seasonIndex = Math.floor(state.day / balance.daysPerSeason);
  const recentLeaver = fams.find((f) => f.leftOnDay !== undefined && state.day - f.leftOnDay! <= balance.daysPerSeason);
  if (recentLeaver?.lineEnded) return `${capitalise(familyName(recentLeaver))} line has ended. Their neighbours still talk about them.`;
  if (recentLeaver) return `${capitalise(familyName(recentLeaver))}’s house stands empty now. Their neighbours still talk about them.`;
  const active = activeFamilies(state);
  if (active.length === 0) return 'The street is quiet.';
  const f: Family = active[seasonIndex % active.length];
  if (f.cold || f.hungry) return `${capitalise(familyName(f))} had a hard time of it and hope for better days.`;
  const working = state.villagers.some((v) => v.familyId === f.id && (f.trade as string[]).includes(v.job));
  if (working) return `${capitalise(familyName(f))} ${TRADE_STORIES[f.trade[0]]}.`;
  return `${capitalise(familyName(f))} wished they could work in their own trade.`;
}

function whatsNext(state: GameState): string {
  const { season } = calendarOf(state.day);
  const days = balance.daysPerSeason;
  switch (season) {
    case 'spring':
      return 'Spring: a new year. Fields give little until summer.';
    case 'summer':
      return 'Summer: fields give their most. The harvest festival comes at the end of summer.';
    case 'autumn': {
      const houses = activeFamilies(state).length;
      const wood = houses * balance.heating.winter * days;
      const people = activeFamilies(state).reduce((s, f) => s + familyFoodNeed(state, f), 0);
      // Babies may arrive as winter begins.
      const food = (people + expectedBirths(state) * balance.food.perChild) * days;
      return `Autumn: the last chance to stock up. Winter will need about ${Math.round(wood)} wood and ${Math.round(food)} food.`;
    }
    case 'winter':
      return `Winter: no farming, reed cutting or clay digging. Houses burn ${dailyHeatingNeed(state)} wood a day.`;
  }
}

/** Runs once when a new season begins. */
export function startSeason(state: GameState): void {
  const { year, season } = calendarOf(state.day);
  if (season === SEASONS[0]) {
    deaths(state);
    comeOfAge(state);
    weddings(state);
  }
  if (season === SEASONS[3]) courtship(state);
  births(state);
  if (season === SEASONS[2]) holdFestival(state);
  state.summary = {
    year,
    season,
    food: state.resources.food,
    wood: state.resources.wood,
    people: state.villagers.length,
    peopleChange: state.villagers.length - state.seasonStartPeople,
    next: whatsNext(state),
    story: familyStory(state),
  };
  state.seasonStartPeople = state.villagers.length;
}
