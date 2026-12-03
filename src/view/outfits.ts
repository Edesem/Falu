import type { Culture } from '../sim/state';
import { hash2 } from './noise';

export type Hat = 'fedora' | 'lambCap' | 'wideBrim' | 'felt' | 'kerchief' | 'none';
export type FacialHair = 'wideMoustache' | 'moustache' | 'beard' | 'none';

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
  hat: Hat;
  hatColor: string;
  hatBand: string;
  facialHair: FacialHair;
}

const WHITE = '#f2efe6';
const BLACK = '#1c1a19';
const HAT_BLACK = '#151413';
const RED = '#b3261e';

/** Women's given names used by the families data and the starting village. */
export const WOMEN = new Set([
  'Erzsébet', 'Katalin', 'Mária', 'Anna', 'Zsófia', 'Julianna', 'Ilona',
  'Maria', 'Ana', 'Elena', 'Ioana', 'Floare', 'Paraschiva',
  'Katharina', 'Sara', 'Agnetha', 'Margaretha',
  'Rozália', 'Terézia', 'Margit', 'Júlia',
]);

/** Men's given names used by the families data and the starting village. */
export const MEN = new Set([
  'János', 'István', 'Péter', 'Ferenc', 'József', 'Mihály', 'András', 'Márton',
  'Ion', 'Gheorghe', 'Vasile', 'Nicolae', 'Petru', 'Toader',
  'Johann', 'Michael', 'Georg', 'Martin', 'Andreas', 'Thomas',
  'Gyula', 'Sándor', 'Lajos', 'Károly', 'Béla',
]);

export function isWoman(name: string): boolean {
  return WOMEN.has(name);
}

const ROMA_DRESS = ['#d6336c', '#f2a516', '#2f9e44', '#7048e8', '#e8590c', '#1c7ed6', '#c2255c', '#fcc419', '#12b886'];
const ROMA_BLUES = ['#2f5fa8', '#3a6fc0', '#244f94'];

/** Folk costume around 1800, by culture and whether the villager is a woman. */
export function outfitFor(culture: Culture, woman: boolean, id: number): Outfit {
  const pick = <T>(list: T[], k: number): T => list[Math.floor(hash2(id, k, 41) * list.length)];
  if (woman) {
    const base = { legs: '#3a302a', facialHair: 'none' as const, hatColor: '', hatBand: '' };
    switch (culture) {
      case 'hungarian':
        return { ...base, shirt: WHITE, skirt: [RED, WHITE, BLACK], apron: BLACK, hat: 'none' };
      case 'romanian':
        return { ...base, shirt: WHITE, skirt: [BLACK], belt: RED, hat: hash2(id, 3, 41) < 0.6 ? 'kerchief' : 'none', hatColor: WHITE };
      case 'roma': {
        // Three to four bands, each a different bright colour, chosen per woman.
        const start = Math.floor(hash2(id, 5, 41) * ROMA_DRESS.length);
        const step = 1 + Math.floor(hash2(id, 6, 41) * 3);
        const n = 3 + Math.floor(hash2(id, 7, 41) * 2);
        const skirt = Array.from({ length: n }, (_, i) => ROMA_DRESS[(start + i * step * 2) % ROMA_DRESS.length]);
        return { ...base, shirt: pick(ROMA_DRESS, 8), skirt, hat: 'kerchief', hatColor: pick(ROMA_DRESS, 9) };
      }
      default:
        return { ...base, shirt: WHITE, skirt: ['#2c3f5c'], apron: '#e9e2d0', hat: 'kerchief', hatColor: BLACK };
    }
  }
  switch (culture) {
    case 'hungarian':
      return { shirt: WHITE, legs: BLACK, vest: BLACK, hat: 'fedora', hatColor: HAT_BLACK, hatBand: '#4a4a4c', facialHair: 'wideMoustache' };
    case 'romanian':
      return { shirt: WHITE, legs: WHITE, belt: HAT_BLACK, hat: 'lambCap', hatColor: '#3a332e', hatBand: '#3a332e', facialHair: hash2(id, 2, 41) < 0.6 ? 'moustache' : 'none' };
    case 'roma':
      return { shirt: pick(ROMA_BLUES, 1), legs: BLACK, hat: 'wideBrim', hatColor: HAT_BLACK, hatBand: HAT_BLACK, facialHair: 'beard' };
    default:
      return { shirt: WHITE, legs: '#3a3a48', vest: '#2c3f5c', hat: 'felt', hatColor: '#22201e', hatBand: '#2c8c6c', facialHair: hash2(id, 2, 41) < 0.4 ? 'moustache' : 'none' };
  }
}
