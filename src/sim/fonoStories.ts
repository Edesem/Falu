import stories from './fonoStories.json';
import { fullName } from './names';
import { nextRandom } from './rng';
import type { Culture, GameState, Villager } from './state';

type ByCulture = Record<string, string[]>;

function pick<T>(state: GameState, list: T[]): T {
  return list[Math.floor(nextRandom(state) * list.length)];
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

/** A tale and a song, in the culture of whoever tells and sings them. */
function material(state: GameState, culture: Culture): { tale: string; song: string } {
  return {
    tale: pick(state, (stories.tales as ByCulture)[culture]),
    song: pick(state, (stories.songs as ByCulture)[culture]),
  };
}

/** The first evening of the winter: someone who is there tells a tale, or the young sing. */
export function firstEveningStory(state: GameState, going: Villager[]): string | undefined {
  if (!going.length) return undefined;
  const teller = [...going].sort((a, b) => b.age - a.age || a.id - b.id)[0];
  state.fono.tellerId = teller.id; // the spring summary names the same teller
  const culture = state.families.find((f) => f.id === teller.familyId)?.culture ?? 'hungarian';
  return fill(pick(state, stories.first), { teller: fullName(state, teller), ...material(state, culture) });
}

/** A couple who met at the fonó. */
export function metAtFonoStory(state: GameState, woman: Villager, man: Villager): string {
  return fill(pick(state, stories.met), { woman: fullName(state, woman), man: fullName(state, man) });
}

/** What the season summary says about the winter evenings, or nothing if there was no fonó. */
export function fonoSummary(state: GameState): string | undefined {
  const { evenings, attendance, metThere } = state.fono;
  if (evenings === 0) return undefined;
  const S = stories.summary;
  if (attendance === 0) return S.quiet;
  const parts = [fill(S.evenings, { evenings, average: Math.max(1, Math.round(attendance / evenings)) })];
  // The teller is whoever opened the winter, if they are still with us; otherwise only the singing is told.
  const teller = state.villagers.find((v) => v.id === state.fono.tellerId);
  const culture = (teller && state.families.find((f) => f.id === teller.familyId)?.culture) || state.identity || 'hungarian';
  parts.push(fill(teller ? S.told : S.sung, { teller: teller ? fullName(state, teller) : '', ...material(state, culture) }));
  const couples = metThere.length / 2;
  if (couples >= 1) parts.push(couples === 1 ? S.couples.one : fill(S.couples.many, { count: couples }));
  return parts.join(' ');
}
