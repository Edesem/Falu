import type { AgeGroup } from '../sim/state';
import { hash2 } from './noise';
import type { Outfit } from './outfits';

export const HATS = ['fedora', 'lambCap', 'wideBrim', 'felt', 'kerchief', 'none'] as const;
export const FACIAL_HAIR = ['wideMoustache', 'moustache', 'beard', 'none'] as const;
export const FOOTWEAR = ['boots', 'opinci'] as const;

/** A colour as a file writes it: itself, or one of a palette's, chosen per villager. `salt` keeps one villager's choices apart. */
type Colour = string | { pick: string; salt: number };
/** A shape name, or one of two chosen per villager. */
type Choice = string | { chance: number; salt: number; then: string; else: string };
/** Skirt bands from top to bottom: listed, or `fewest` to `most` different colours of a palette. */
type Bands = string[] | { mix: string; salt: number; fewest: number; most: number };

/** The garments of one sex, as a costume file lists them. */
export interface Dress {
  shirt: Colour;
  legs: Colour;
  vest?: Colour;
  belt?: Colour;
  apron?: Colour;
  skirt?: Bands;
  /** Men only: the shirt worn outside the trousers, under a broad belt. */
  longShirt?: boolean;
  footwear?: Choice;
  hat: Choice;
  hatColor?: Colour;
  hatBand?: Colour;
  facialHair: Choice;
}

/** What tells one villager's dress from another's of the same people and sex. */
export interface Wearer {
  stage: AgeGroup;
  married: boolean;
}

export interface Costume {
  palettes?: Record<string, string[]>;
  women: Dress;
  men: Dress;
  /** Changes by time of life and marriage, applied in order over the garments above. */
  variants: { when: Partial<Wearer>; women?: Partial<Dress>; men?: Partial<Dress> }[];
  /** Embroidery motifs, by name. */
  patterns: string[];
}

/** Every file in costumes/, by its name: adding a people's dress is adding a file. */
export const COSTUMES: Record<string, Costume> = Object.fromEntries(
  Object.entries(import.meta.glob<Costume>('./costumes/*.json', { eager: true, import: 'default' })).map(([path, c]) => [path.slice(path.lastIndexOf('/') + 1, -'.json'.length), c]),
);

/** The outfit one villager wears from a costume. */
export function dress(costume: Costume, woman: boolean, id: number, wearer: Wearer = { stage: 'adult', married: false }): Outfit {
  const side = woman ? 'women' : 'men';
  const garments = costume.variants
    .filter(({ when }) => (when.stage ?? wearer.stage) === wearer.stage && (when.married ?? wearer.married) === wearer.married)
    .reduce((d, v) => ({ ...d, ...v[side] }), costume[side]);
  const roll = (salt: number, n: number) => Math.floor(hash2(id, salt, 41) * n);
  const colour = (c: Colour): string => {
    if (typeof c === 'string') return c;
    const palette = costume.palettes![c.pick];
    return palette[roll(c.salt, palette.length)];
  };
  const choice = (c: Choice) => (typeof c === 'string' ? c : hash2(id, c.salt, 41) < c.chance ? c.then : c.else);
  const bands = (b: Bands): string[] => {
    if (Array.isArray(b)) return b;
    const palette = costume.palettes![b.mix];
    const start = roll(b.salt, palette.length);
    const step = 1 + roll(b.salt + 1, 3);
    const n = b.fewest + roll(b.salt + 2, b.most - b.fewest + 1);
    return Array.from({ length: n }, (_, i) => palette[(start + i * step * 2) % palette.length]);
  };
  const { shirt, legs, vest, belt, apron, skirt, longShirt, footwear, hat, hatColor, hatBand, facialHair } = garments;
  return {
    shirt: colour(shirt),
    legs: colour(legs),
    vest: vest && colour(vest),
    belt: belt && colour(belt),
    apron: apron && colour(apron),
    skirt: skirt && bands(skirt),
    longShirt: longShirt ?? false,
    footwear: choice(footwear ?? 'boots') as Outfit['footwear'],
    hat: choice(hat) as Outfit['hat'],
    hatColor: hatColor ? colour(hatColor) : '',
    hatBand: hatBand ? colour(hatBand) : '',
    facialHair: choice(facialHair) as Outfit['facialHair'],
  };
}

const HEX = /^#[0-9a-f]{6}$/i;

/** What is wrong with a costume file, in words; empty when nothing is. */
export function costumeProblems(costume: Costume): string[] {
  const problems: string[] = [];
  const palettes = costume.palettes ?? {};
  const hex = (c: string, where: string) => {
    if (!HEX.test(c)) problems.push(`${where}: "${c}" is not a #rrggbb colour`);
  };
  const paletteNamed = (name: string, where: string) => {
    if (!palettes[name]?.length) problems.push(`${where}: no palette "${name}"`);
  };
  const check = (d: Partial<Dress>, where: string) => {
    for (const key of ['shirt', 'legs', 'vest', 'belt', 'apron', 'hatColor', 'hatBand'] as const) {
      const c = d[key];
      if (typeof c === 'string') hex(c, `${where}.${key}`);
      else if (c) paletteNamed(c.pick, `${where}.${key}`);
    }
    if (Array.isArray(d.skirt)) d.skirt.forEach((c) => hex(c, `${where}.skirt`));
    else if (d.skirt) paletteNamed(d.skirt.mix, `${where}.skirt`);
    const shapes = { hat: HATS, facialHair: FACIAL_HAIR, footwear: FOOTWEAR };
    for (const key of ['hat', 'facialHair', 'footwear'] as const) {
      const c = d[key];
      if (c === undefined) continue;
      for (const name of typeof c === 'string' ? [c] : [c.then, c.else]) {
        if (!(shapes[key] as readonly string[]).includes(name)) problems.push(`${where}.${key}: no shape "${name}"`);
      }
    }
  };
  for (const [name, p] of Object.entries(palettes)) p.forEach((c) => hex(c, `palettes.${name}`));
  for (const side of ['women', 'men'] as const) {
    for (const key of ['shirt', 'legs', 'hat', 'facialHair'] as const) if (costume[side]?.[key] === undefined) problems.push(`${side}: no ${key}`);
    check(costume[side] ?? {}, side);
    costume.variants.forEach((v, i) => check(v[side] ?? {}, `variants[${i}].${side}`));
  }
  if (!costume.women?.skirt) problems.push('women: no skirt');
  return problems;
}
