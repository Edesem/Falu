/**
 * The Hungarian regional styles (design doc, Culture and identity): a village's own follows where it is settled, a
 * newcomer brings that of the neighbouring village they come from. Which lands have which is data in styles.json.
 * Drawn from the village's seed and names, never from its random stream, so nothing else is shifted.
 */
import { createRng } from './rng';
import data from './styles.json';
import type { Family, GameState, Neighbour } from './state';

export type HungarianStyle = keyof typeof data.names;
export const HUNGARIAN_STYLES = Object.keys(data.names) as HungarianStyle[];
export const STYLE_NAMES: Record<HungarianStyle, string> = data.names;

type Weights = Partial<Record<HungarianStyle, number>>;

/** A number from a piece of text, the same every time. */
export function textHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function pickStyle(weights: Weights, seed: number): HungarianStyle {
  const entries = Object.entries(weights) as [HungarianStyle, number][];
  let at = createRng(seed)() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [style, w] of entries) {
    at -= w;
    if (at < 0) return style;
  }
  return entries[entries.length - 1][0];
}

const seedOf = (state: GameState, text: string) => (textHash(text) ^ (state.map.seed ?? 0)) >>> 0;

/** The style of the land the village lies in: its founders', and that of anyone with none of their own. */
export function localStyle(state: GameState): HungarianStyle {
  const byLocation = data.byLocation as Record<string, Weights>;
  // Old saves can lie "Between A and B": the first land the label names is theirs.
  const named = Object.keys(byLocation)
    .filter((land) => state.location.includes(land))
    .sort((a, b) => state.location.indexOf(a) - state.location.indexOf(b));
  return pickStyle(byLocation[named[0] ?? 'Mezőség'], seedOf(state, state.location));
}

/** What a family wears and is known by: undefined unless it is Hungarian. */
export function styleOf(state: GameState, family: Pick<Family, 'culture' | 'style'>): HungarianStyle | undefined {
  return family.culture === 'hungarian' ? (family.style ?? localStyle(state)) : undefined;
}

/** A Hungarian neighbouring village's style: mostly the land's, sometimes that of the land next to it. */
export function neighbourStyle(state: GameState, neighbour: Pick<Neighbour, 'name'>): HungarianStyle {
  return pickStyle((data.nearby as Record<HungarianStyle, Weights>)[localStyle(state)], seedOf(state, neighbour.name));
}

/** Where a Hungarian family asking to settle comes from and the style they bring; `key` tells one asking from another. */
export function newcomerOrigin(state: GameState, key: string): { style: HungarianStyle; from?: string } {
  const known = state.neighbours.filter((n) => n.culture === 'hungarian' && n.foundOn !== undefined);
  if (!known.length) return { style: localStyle(state), from: undefined };
  const home = known[seedOf(state, key) % known.length];
  return { style: neighbourStyle(state, home), from: home.name };
}
