import balance from './balance.json';
import families from './families.json';
import { grantRenown } from './renown';
import { familyName, nameOfSex } from './names';
import { nextRandom } from './rng';
import { activeFamilies, addLog, marryFoundingCouple, type Culture, type Family, type FamilyCandidate, type GameState, type WorkJob } from './state';
import { capitalise } from './calendar';
import { familyFoodNeed, leave } from './winter';

const F = balance.festival;

export function festivalProblems(state: GameState): string[] {
  const problems: string[] = [];
  if (!state.buildings.some((b) => b.kind === 'green' && b.done)) problems.push('Build a village green');
  if (!state.villagers.some((v) => v.job === 'musician')) problems.push('Assign at least one musician');
  if (state.festival.feast <= 0) problems.push('Set food aside for the feast');
  return problems;
}

/** Cautions that do not stop the festival: the feast should not eat the food needed to get through winter. */
export function festivalWarnings(state: GameState): string[] {
  const feast = Math.min(state.festival.feast, state.resources.food);
  if (feast <= 0) return [];
  const left = state.resources.food - feast;
  const need = Math.ceil(activeFamilies(state).reduce((n, f) => n + familyFoodNeed(state, f), 0) * balance.daysPerSeason);
  return left < need ? [`After the feast ${Math.round(left)} food is left, and a winter needs about ${need}`] : [];
}

export function festivalScore(state: GameState): { total: number; feast: number; music: number; houses: number } {
  const feast = Math.min(state.festival.feast, state.resources.food);
  const music = state.villagers
    .filter((v) => v.job === 'musician')
    .reduce((sum, v) => {
      const culture = state.families.find((f) => f.id === v.familyId)?.culture;
      return sum + (culture === 'roma' ? F.romaMusicianPoints : F.musicianPoints);
    }, 0);
  const houses =
    state.buildings.filter((b) => b.kind === 'house' && b.done && b.familyId !== undefined).length * F.pointsPerHouse;
  return { total: Math.round(feast + music + houses), feast, music, houses };
}

/** 0 for a failed festival, 1 for a poor one, 2 for one that draws a family, 3 for one that draws two. */
export function festivalTier(score: number): number {
  return score >= F.twoFamilies ? 3 : score >= F.oneFamily ? 2 : score >= F.poorBelow ? 1 : 0;
}

function pick<T>(state: GameState, list: T[]): T {
  return list[Math.floor(nextRandom(state) * list.length)];
}

function between(state: GameState, lo: number, hi: number): number {
  return lo + Math.floor(nextRandom(state) * (hi - lo + 1));
}

/** The first palette colour no family in the village, or already offered, is wearing. */
function freeColor(state: GameState, others: FamilyCandidate[]): string {
  const used = new Set([...activeFamilies(state).map((f) => f.color), ...others.map((c) => c.color)]);
  return families.colors.find((c) => !used.has(c)) ?? families.colors[(state.families.length + others.length) % families.colors.length];
}

/** A family that might ask to join; `others` are the families already offered alongside it. */
export function generateCandidate(state: GameState, others: FamilyCandidate[] = []): FamilyCandidate {
  const taken = new Set([...state.families.map((f) => f.surname), ...others.map((c) => c.surname)]);
  const cultures = Object.entries(families.cultureWeights) as [Culture, number][];
  for (let attempt = 0; attempt < 50; attempt++) {
    let r = nextRandom(state);
    let culture: Culture = cultures[0][0];
    for (const [c, w] of cultures) {
      if (r < w) {
        culture = c;
        break;
      }
      r -= w;
    }
    const options = families.surnames[culture].filter((x) => !taken.has(x.surname));
    if (options.length === 0) continue;
    const { surname, trade } = pick(state, options);
    const [lo, hi] = culture === 'saxon' ? families.size.saxon : families.size.default;
    const size = between(state, lo, hi);
    const names = families.givenNames[culture];
    const named = (sex: 'f' | 'm') => nameOfSex(names, sex, () => nextRandom(state));
    const members: FamilyCandidate['members'] = [
      { name: named('m'), age: between(state, 24, 45), sex: 'm' },
      { name: named('f'), age: between(state, 22, 42), sex: 'f' },
    ];
    while (members.length < size) {
      const elder = members.length === 4 || (members.length === 2 && nextRandom(state) < 0.25);
      const sex = nextRandom(state) < balance.life.girlChance ? 'f' : 'm';
      members.push({ name: named(sex), age: elder ? between(state, 60, 70) : between(state, 2, 14), sex });
    }
    const [sLo, sHi] = families.newcomerTradeSkill;
    return {
      surname,
      culture,
      trade: trade as WorkJob[],
      tradeSkill: Math.round((sLo + nextRandom(state) * (sHi - sLo)) * 100) / 100,
      color: freeColor(state, others),
      members,
    };
  }
  throw new Error('No free surnames left');
}

/** Runs when autumn begins: the harvest festival. */
export function holdFestival(state: GameState): void {
  const problems = festivalProblems(state);
  if (problems.length) {
    state.festival.result = { held: false, score: 0, problems, parts: { feast: 0, music: 0, houses: 0 } };
    addLog(state, 'There was no harvest festival this year.');
    return;
  }
  const score = festivalScore(state);
  state.resources.food -= score.feast;
  state.festival.feast = 0;
  state.festival.result = { held: true, score: score.total, problems: [], parts: score };
  state.festival.last = { day: state.day, score: score.total };
  state.festival.held = (state.festival.held ?? 0) + 1;
  addLog(state, `The harvest festival scored ${score.total}.`, true);
  grantRenown(state, balance.renown.festival * festivalTier(score.total), 'the harvest festival');
  const tier = festivalTier(score.total);
  const offered = tier >= 2 ? tier : 0;
  if (offered === 0) return;
  const candidates: FamilyCandidate[] = [];
  for (let i = 0; i < offered; i++) candidates.push(generateCandidate(state, candidates));
  state.festival.offer = { candidates, picks: offered - 1 };
}

export function welcomeFamily(state: GameState, c: FamilyCandidate): Family {
  const fam: Family = {
    id: state.nextId++,
    surname: c.surname,
    culture: c.culture,
    trade: c.trade,
    color: c.color,
    tradeSkill: c.tradeSkill,
    joinedOnDay: state.day,
    cold: false,
    hungry: false,
    hardshipDays: 0,
    waitingSinceDay: state.day,
  };
  state.families.push(fam);
  for (const m of c.members) {
    state.villagers.push({
      id: state.nextId++,
      familyId: fam.id,
      name: m.name,
      age: m.age,
      job: 'idle',
      skills: Object.fromEntries(c.trade.map((t) => [t, c.tradeSkill])),
      sex: m.sex,
    });
  }
  marryFoundingCouple(state, fam.id);
  addLog(state, `${capitalise(familyName(fam))} joined the village.`, true);
  assignHouses(state);
  return fam;
}

/** Gives waiting families an empty finished house; those who wait too long leave. */
export function assignHouses(state: GameState): void {
  for (const f of activeFamilies(state)) {
    if (f.waitingSinceDay === undefined) continue;
    const house = state.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === undefined);
    if (house) {
      house.familyId = f.id;
      f.waitingSinceDay = undefined;
      addLog(state, `${capitalise(familyName(f))} moved into their new house.`);
    } else if (!state.settings.cozy && state.day - f.waitingSinceDay >= balance.newcomerWaitDays) {
      leave(state, f, `${capitalise(familyName(f))} gave up waiting for a house and moved on.`);
    }
  }
}

/** A family asks to settle when there is a free house, in any season but winter (before the village can hold a festival). */
export function askToSettle(state: GameState): void {
  if (state.settlers) return;
  const free = state.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined);
  if (!free || activeFamilies(state).some((f) => f.waitingSinceDay !== undefined)) return;
  state.settlers = generateCandidate(state);
  addLog(state, `The ${state.settlers.surname} family asks to settle in the empty house.`, true);
}

export function answerSettlers(state: GameState, accept: boolean): string | null {
  const c = state.settlers;
  if (!c) return 'Nobody is asking to settle';
  state.settlers = undefined;
  const free = state.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined);
  if (accept && !free) return 'The empty house has been taken';
  if (accept) welcomeFamily(state, c);
  else addLog(state, `The ${c.surname} family moved on.`);
  return null;
}

export function chooseNewcomers(state: GameState, picks: number[]): string | null {
  const offer = state.festival.offer;
  if (!offer) return 'No families are asking to join';
  if (picks.length > offer.picks) return `You can only welcome ${offer.picks} ${offer.picks === 1 ? 'family' : 'families'}`;
  if (new Set(picks).size !== picks.length) return 'You cannot welcome the same family twice';
  if (picks.some((i) => !Number.isInteger(i) || !offer.candidates[i])) return 'There is no such family in the offer';
  for (const i of picks) welcomeFamily(state, offer.candidates[i]);
  state.festival.offer = undefined;
  return null;
}
