import type { Culture } from '../sim/state';
import { COSTUMES, dress, FACIAL_HAIR, FOOTWEAR, HATS, type Wearer } from './costume';

export type Hat = (typeof HATS)[number];
export type FacialHair = (typeof FACIAL_HAIR)[number];

/** What a villager wears, as colours and shapes for the figure builder. */
export interface Outfit {
  shirt: string;
  /** Trousers for men, stockings showing under the skirt for women. */
  legs: string;
  vest?: string;
  belt?: string;
  /** Women only: the skirt's colour bands, top to bottom. */
  skirt?: string[];
  apron?: string;
  /** Men only: the shirt worn outside the trousers. */
  longShirt: boolean;
  footwear: (typeof FOOTWEAR)[number];
  hat: Hat;
  hatColor: string;
  hatBand: string;
  facialHair: FacialHair;
}

/** Folk costume around 1800, from the villager's people's file in costumes/. */
export function outfitFor(culture: Culture, woman: boolean, id: number, wearer?: Wearer): Outfit {
  return dress(COSTUMES[culture], woman, id, wearer);
}
