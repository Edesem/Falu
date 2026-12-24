import type { AgeGroup } from '../sim/state';
import { MOTIFS, type Motif } from './embroidery';
import { hash2 } from './noise';
import type { Outfit } from './outfits';

export const HATS = ['fedora', 'lambCap', 'wideBrim', 'felt', 'featherHat', 'clop', 'kerchief', 'tiedCap', 'parta', 'none'] as const;
export const FACIAL_HAIR = ['wideMoustache', 'moustache', 'beard', 'none'] as const;
export const FOOTWEAR = ['boots', 'opinci'] as const;

/** A colour as a file writes it: itself, or one of a palette's, chosen per villager. `salt` keeps one villager's choices apart. */
type Colour = string | { pick: string; salt: number };
/** A shape name, or one of two chosen per villager. */
type Choice = string | { chance: number; salt: number; then: string; else: string };
/** Skirt bands from top to bottom: listed, or `fewest` to `most` bands stepping through a palette (a colour can come back). */
type Bands = string[] | { mix: string; salt: number; fewest: number; most: number };

/** The garments of one sex, as a costume file lists them. */
export interface Dress {
  shirt: Colour;
  legs: Colour;
  vest?: Colour;
  belt?: Colour;
  /** Women only. */
  apron?: Colour;
  /** Women only. */
  skirt?: Bands;
  /** Men only: the shirt worn outside the trousers, under a broad belt. */
  longShirt?: boolean;
  /** Men only. */
  footwear?: Choice;
  hat: Choice;
  hatColor?: Colour;
  hatBand?: Colour;
  facialHair: Choice;
  /** The edge of a vest and a coat; without it a lighter shade of the vest. */
  trim?: Colour;
  /** Women's footwear in colour, to the ankle and over it. */
  boots?: Colour;
  /** Women only: bows on the shoulders. */
  ribbon?: Colour;
  /** Women only: upright stripes on the skirt. */
  stripes?: Colour;
  /** Women only: a second apron behind. */
  backApron?: boolean;
  /** Men only: the cord sewn down the outside of the trousers. */
  cord?: Colour;
  /** Men only: a long coat worn open. */
  coat?: Colour;
}

/** What tells one villager's dress from another's of the same people and sex. */
export interface Wearer {
  stage: AgeGroup;
  married: boolean;
  widowed?: boolean;
}

export interface Costume {
  palettes?: Record<string, string[]>;
  women: Dress;
  men: Dress;
  /** Changes by time of life and marriage, applied in order over the garments above. */
  variants: { when: Partial<Wearer>; women?: Partial<Dress>; men?: Partial<Dress> }[];
  /** Embroidery motifs, by name (see `embroidery.ts`), stitched in the palette `stitch`. */
  patterns: string[];
  /** Where the look comes from, for a reviewer to check it against. */
  source: string;
  /** Whether a folklore or museum reviewer has confirmed it. */
  checked: boolean;
}

/** Every file in costumes/, by its name, which is the culture it dresses: a new file is read with no other change here. */
export const COSTUMES: Record<string, Costume> = Object.fromEntries(
  Object.entries(import.meta.glob<Costume>('./costumes/*.json', { eager: true, import: 'default' })).map(([path, c]) => [path.slice(path.lastIndexOf('/') + 1, -'.json'.length), c]),
);

/** How many variants of a motif one costume's wearers show between them: each has stitch geometry of its own. */
const VARIANTS = 3;

const shade = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

/** The outfit one villager wears from a costume. */
export function dress(costume: Costume, woman: boolean, id: number, wearer: Wearer = { stage: 'adult', married: false }): Outfit {
  const side = woman ? 'women' : 'men';
  const garments = costume.variants
    .filter(
      ({ when }) =>
        (when.stage ?? wearer.stage) === wearer.stage &&
        (when.married ?? wearer.married) === wearer.married &&
        (when.widowed ?? !!wearer.widowed) === !!wearer.widowed,
    )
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
  const { shirt, legs, vest, belt, apron, skirt, longShirt, footwear, hat, hatColor, hatBand, facialHair, trim, boots, ribbon, stripes, backApron, cord, coat } = garments;
  const patterns = wearer.widowed ? [] : (costume.patterns ?? []); // nothing bright on a widow's clothes
  // The old wear their threads faded, like the rest of their clothes.
  const faded = (c: string) => (wearer.stage === 'elder' ? shade(c, 0.6) : c);
  return {
    stitch: patterns.length
      ? { motif: patterns[roll(31, patterns.length)] as Motif, seed: roll(32, VARIANTS), threads: costume.palettes!.stitch.map(faded) }
      : undefined,
    trim: trim && colour(trim),
    boots: boots && colour(boots),
    ribbon: ribbon && colour(ribbon),
    stripes: stripes && colour(stripes),
    backApron: backApron ?? false,
    cord: cord && colour(cord),
    coat: coat && colour(coat),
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

const BOTH = ['shirt', 'legs', 'vest', 'belt', 'hat', 'hatColor', 'hatBand', 'facialHair', 'trim'];
const GARMENTS = { women: [...BOTH, 'apron', 'skirt', 'boots', 'ribbon', 'stripes', 'backApron'], men: [...BOTH, 'longShirt', 'footwear', 'cord', 'coat'] };
const STAGES: AgeGroup[] = ['child', 'adult', 'elder'];

/** What is wrong with a costume file, in words; empty when nothing is. */
export function costumeProblems(costume: Costume): string[] {
  const problems: string[] = [];
  const palettes = costume.palettes ?? {};
  const variants = costume.variants ?? [];
  if (!costume.variants) problems.push('no variants list');
  const hex = (c: string, where: string) => {
    if (!HEX.test(c)) problems.push(`${where}: "${c}" is not a #rrggbb colour`);
  };
  const paletteNamed = (name: string, where: string) => {
    if (!palettes[name]?.length) problems.push(`${where}: no palette "${name}"`);
  };
  /** A choice made per villager needs a salt, or `hash2` gives everyone the same one. */
  const salted = (salt: unknown, where: string) => {
    if (!Number.isFinite(salt)) problems.push(`${where}: salt must be a number`);
  };
  const names = (c: Choice) => (typeof c === 'string' ? [c] : [c.then, c.else]);
  const check = (d: Partial<Dress>, side: 'women' | 'men', where: string) => {
    for (const key of Object.keys(d)) if (!GARMENTS[side].includes(key)) problems.push(`${where}.${key}: ${side} have no such garment`);
    for (const key of ['shirt', 'legs', 'vest', 'belt', 'apron', 'hatColor', 'hatBand', 'trim', 'boots', 'ribbon', 'stripes', 'cord', 'coat'] as const) {
      const c = d[key];
      if (typeof c === 'string') hex(c, `${where}.${key}`);
      else if (c) {
        paletteNamed(c.pick, `${where}.${key}`);
        salted(c.salt, `${where}.${key}`);
      }
    }
    if (Array.isArray(d.skirt)) {
      if (!d.skirt.length) problems.push(`${where}.skirt: no bands`);
      d.skirt.forEach((c) => hex(c, `${where}.skirt`));
    } else if (d.skirt) {
      paletteNamed(d.skirt.mix, `${where}.skirt`);
      salted(d.skirt.salt, `${where}.skirt`);
      if (!(d.skirt.fewest >= 1 && d.skirt.fewest <= d.skirt.most)) problems.push(`${where}.skirt: fewest must be from 1 to most`);
    }
    const shapes = { hat: HATS, facialHair: FACIAL_HAIR, footwear: FOOTWEAR };
    for (const key of ['hat', 'facialHair', 'footwear'] as const) {
      const c = d[key];
      if (c === undefined) continue;
      if (typeof c !== 'string') {
        salted(c.salt, `${where}.${key}`);
        if (!(typeof c.chance === 'number' && c.chance >= 0 && c.chance <= 1)) problems.push(`${where}.${key}: chance must be from 0 to 1`);
      }
      for (const name of names(c)) if (!(shapes[key] as readonly string[]).includes(name)) problems.push(`${where}.${key}: no shape "${name}"`);
    }
    for (const key of ['longShirt', 'backApron'] as const) if (d[key] !== undefined && typeof d[key] !== 'boolean') problems.push(`${where}.${key}: true or false`);
  };
  for (const name of costume.patterns ?? []) if (!(MOTIFS as readonly string[]).includes(name)) problems.push(`patterns: no motif "${name}"`);
  if (costume.patterns?.length && !palettes.stitch?.length) problems.push('patterns: no palette "stitch"');
  if (!costume.source) problems.push('no source');
  if (typeof costume.checked !== 'boolean') problems.push('checked: true or false');
  /** A headscarf is all cloth, so it needs a colour of its own. */
  const kerchief = (d: Partial<Dress>, where: string) => {
    if (d.hat && names(d.hat).some((n) => n === 'kerchief' || n === 'tiedCap') && !d.hatColor) problems.push(`${where}: a kerchief needs a hatColor`);
  };
  for (const [name, p] of Object.entries(palettes)) p.forEach((c) => hex(c, `palettes.${name}`));
  for (const side of ['women', 'men'] as const) {
    for (const key of ['shirt', 'legs', 'hat', 'facialHair'] as const) if (costume[side]?.[key] === undefined) problems.push(`${side}: no ${key}`);
    check(costume[side] ?? {}, side, side);
    kerchief(costume[side] ?? {}, side);
    variants.forEach((v, i) => {
      check(v[side] ?? {}, side, `variants[${i}].${side}`);
      kerchief({ ...costume[side], ...v[side] }, `variants[${i}].${side}`);
    });
  }
  variants.forEach(({ when, ...rest }, i) => {
    const where = `variants[${i}]`;
    for (const key of Object.keys(rest)) if (key !== 'women' && key !== 'men') problems.push(`${where}: unknown key "${key}"`);
    for (const key of Object.keys(when ?? {})) if (key !== 'stage' && key !== 'married' && key !== 'widowed') problems.push(`${where}.when: unknown condition "${key}"`);
    if (!when) problems.push(`${where}: no when`);
    if (when?.stage !== undefined && !STAGES.includes(when.stage)) problems.push(`${where}.when.stage: no age group "${when.stage}"`);
    for (const key of ['married', 'widowed'] as const) if (when?.[key] !== undefined && typeof when[key] !== 'boolean') problems.push(`${where}.when.${key}: true or false`);
  });
  if (!costume.women?.skirt) problems.push('women: no skirt');
  return problems;
}
