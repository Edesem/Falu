import { isSaxonHouse } from '../sim/houseUpgrades';
import type { Building } from '../sim/map';
import { styleOf, type HungarianStyle } from '../sim/regionalStyles';
import type { Culture, GameState } from '../sim/state';
import data from './houseStyles.json';

/** Whose house it is, which decides how its parts look (see `houseStyles.json`). */
export interface Home {
  culture: Culture;
  style?: HungarianStyle;
}

/** What a people does differently to the parts of a house; a part left out is drawn the common way. */
export interface HouseStyle {
  gate?: 'szekely' | 'carvedWalkers' | 'archway' | 'low';
  /** What their street fence is made of; pickets when left out. */
  fence?: 'board' | 'wattle' | 'wall';
  shutters?: 'embroidered';
  porch?: 'balustrade' | 'carvedPosts';
  facade?: 'band' | 'plasterGable';
  /** Some of their houses show the logs they are built of. */
  logs?: boolean;
  /**
   * `hip`: ends that slope back, as the share of the roof's height that does. `hipAlso`: that of some of their houses.
   * `thatchPitch`, `shinglePitch`: how many times taller a thatched or shingled roof of theirs is than the common one.
   */
  roof?: { hip: number; hipAlso?: number; thatchPitch?: number; shinglePitch?: number };
  /** How much more weather than most their houses have seen, 0 to 1: plaster off, paint faded, thatch grey, stakes loose. */
  weathered?: number;
  /** The colour of a shingle roof that is theirs whatever the house was built with: no thatch. */
  covering?: string;
  /** The colour of their whitewash, the same on every house (a colour the family paid for still goes over it). */
  wall?: string;
  source?: string;
  checked?: boolean;
}

export const HOUSE_STYLES = data as Record<string, HouseStyle>;

const VALUES: Record<string, string[]> = {
  gate: ['szekely', 'carvedWalkers', 'archway', 'low'],
  fence: ['board', 'wattle', 'wall'],
  shutters: ['embroidered'],
  porch: ['balustrade', 'carvedPosts'],
  facade: ['band', 'plasterGable'],
};

const COLOURS = ['covering', 'wall'];

/** What is wrong with an entry of `houseStyles.json`, in words; nothing wrong gives an empty list. */
export function houseStyleProblems(style: HouseStyle): string[] {
  const problems: string[] = [];
  for (const [key, value] of Object.entries(style)) {
    if (VALUES[key]) {
      if (!VALUES[key].includes(value as string)) problems.push(`${key}: no such value "${String(value)}"`);
    } else if (COLOURS.includes(key)) {
      if (!/^#[0-9a-f]{6}$/i.test(String(value))) problems.push(`${key}: must be a colour like #b05a3a`);
    } else if (!['roof', 'logs', 'weathered', 'source', 'checked'].includes(key)) problems.push(`${key}: no such part`);
  }
  if (style.roof) {
    for (const [key, value] of Object.entries(style.roof)) {
      if (!['hip', 'hipAlso', 'thatchPitch', 'shinglePitch'].includes(key)) problems.push(`roof.${key}: no such part`);
      else if (!key.startsWith('hip') && !(typeof value === 'number' && value > 0)) problems.push(`roof.${key}: must be above 0`);
    }
    const { hip, hipAlso = 0 } = style.roof;
    for (const [key, share] of Object.entries({ hip, hipAlso })) if (!(typeof share === 'number' && share >= 0 && share <= 1)) problems.push(`roof.${key}: must be from 0 to 1`);
  }
  if (style.logs !== undefined && typeof style.logs !== 'boolean') problems.push('logs: must be true or false');
  if (style.weathered !== undefined && !(typeof style.weathered === 'number' && style.weathered >= 0 && style.weathered <= 1)) problems.push('weathered: must be from 0 to 1');
  if (typeof style.source !== 'string' || !style.source.trim()) problems.push('source: say where the look comes from');
  if (typeof style.checked !== 'boolean') problems.push('checked: must be true or false');
  return problems;
}

/** Whose house `b` is: the family's in it, else the one that last made it theirs. Every house of a Saxon village is Saxon. */
export function houseHome(state: GameState, b: Building): Home | undefined {
  if (isSaxonHouse(state, b)) return { culture: 'saxon' };
  const family = state.families.find((f) => f.id === b.familyId);
  if (family) return { culture: family.culture, style: styleOf(state, family) };
  return b.prideCulture ? { culture: b.prideCulture, style: b.prideStyle } : undefined;
}

/** A house no family has moved into yet is drawn as the common one, so it does not change its shape when one does. */
export function houseStyleFor(home: Home | undefined): HouseStyle {
  if (!home) return HOUSE_STYLES.hungarian;
  return (home.style && HOUSE_STYLES[`${home.culture}-${home.style}`]) || HOUSE_STYLES[home.culture] || {};
}

/** One house of each style that looks different, the common one first: the columns of the screenshot sheet (`tools/shots/house-styles.cjs`). */
export const STYLE_SAMPLES: { label: string; home: Home }[] = [
  { label: 'Common', home: { culture: 'hungarian' } },
  { label: 'Székely', home: { culture: 'hungarian', style: 'szekely' } },
  { label: 'Kalotaszeg', home: { culture: 'hungarian', style: 'kalotaszeg' } },
  { label: 'Romanian', home: { culture: 'romanian' } },
  { label: 'Saxon', home: { culture: 'saxon' } },
  { label: 'Roma', home: { culture: 'roma' } },
];
