import stories from './fonoStories.json';
import { fullName } from './names';
import { createRng } from './rng';
import type { Culture, GameState, Villager } from './state';

type ByCulture = Record<string, string[]>;

/**
 * A small stream of its own for the wording of a story, seeded from the game and the day. Telling a story never
 * draws from the game's dice, so the words cannot change what happens next.
 */
function wording(state: GameState, salt: number): () => number {
  return createRng(state.rngSeed * 7919 + state.day * 104729 + salt);
}

function pick<T>(rand: () => number, list: T[]): T {
  return list[Math.floor(rand() * list.length)];
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

function cultureOf(state: GameState, v?: Villager): Culture {
  return (v && state.families.find((f) => f.id === v.familyId)?.culture) || state.identity || 'hungarian';
}

/** A tale and a song, in the culture of whoever tells and sings them. */
function material(rand: () => number, culture: Culture): { tale: string; song: string } {
  return {
    tale: pick(rand, (stories.tales as ByCulture)[culture]),
    song: pick(rand, (stories.songs as ByCulture)[culture]),
  };
}

/** The first evening of the winter: someone who is there tells a tale, or the young sing. */
export function firstEveningStory(state: GameState, going: Villager[]): string | undefined {
  if (!going.length) return undefined;
  const rand = wording(state, 1);
  const teller = [...going].sort((a, b) => b.age - a.age || a.id - b.id)[0];
  const template = pick(rand, stories.first);
  // The spring summary names the same teller, but only if this opening line really had one.
  state.fono.tellerId = template.includes('{teller}') ? teller.id : undefined;
  const { tale, song } = material(rand, cultureOf(state, teller));
  // Kept so the spring summary tells of the same tale and song.
  state.fono.tale = tale;
  state.fono.song = song;
  return fill(template, { teller: fullName(state, teller), tale, song });
}

/** A couple who met at the fonó. */
export function metAtFonoStory(state: GameState, woman: Villager, man: Villager): string {
  const rand = wording(state, 2 + woman.id * 31 + man.id);
  return fill(pick(rand, stories.met), { woman: fullName(state, woman), man: fullName(state, man) });
}

/** What the season summary says about the winter evenings, or nothing if there was no fonó. */
export function fonoSummary(state: GameState): string | undefined {
  const { evenings, attendance, metThere } = state.fono;
  if (evenings === 0) return undefined;
  const S = stories.summary;
  if (attendance === 0) return S.quiet;
  const rand = wording(state, 3);
  const parts = [fill(S.evenings, { evenings, average: Math.max(1, Math.round(attendance / evenings)) })];
  // The teller is whoever opened the winter, if they are still with us; otherwise only the singing is told.
  const teller = state.villagers.find((v) => v.id === state.fono.tellerId);
  const { tale, song } = state.fono.tale && state.fono.song ? { tale: state.fono.tale, song: state.fono.song } : material(rand, cultureOf(state, teller));
  parts.push(fill(teller ? S.told : S.sung, { teller: teller ? fullName(state, teller) : '', tale, song }));
  const couples = metThere.length / 2;
  if (couples >= 1) parts.push(couples === 1 ? S.couples.one : fill(S.couples.many, { count: couples }));
  return parts.join(' ');
}
