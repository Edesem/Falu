import type { Culture } from '../sim/state';
import type { HungarianStyle } from '../sim/regionalStyles';
import data from './houseStyles.json';

/** Whose house it is, which decides how its parts look (see `houseStyles.json`). */
export interface Home {
  culture: Culture;
  style?: HungarianStyle;
}

/** What a people does differently to the parts of a house; a part left out is drawn the common way. */
export interface HouseStyle {
  gate?: 'szekely' | 'timber' | 'carvedWalkers';
  shutters?: 'embroidered';
  porch?: 'balustrade' | 'carvedPosts';
  facade?: 'band' | 'stepped' | 'plasterGable';
  /**
   * `hip`: ends that slope back, as the share of the roof's height that does (see `hippedRoof`).
   * `thatchPitch`, `shinglePitch`: how many times taller a thatched or shingled roof of theirs is than the common one.
   */
  roof?: { hip: number; thatchPitch?: number; shinglePitch?: number };
  /** false: a house with a porch under thatch is built in code like the rest, not from the long house model. */
  longHouse?: boolean;
  source?: string;
  checked?: boolean;
}

export const HOUSE_STYLES = data as Record<string, HouseStyle>;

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
];
