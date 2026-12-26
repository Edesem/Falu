import type { Season } from '../sim/calendar';
import type { Culture } from '../sim/state';

export interface SeasonLook {
  meadow: string;
  meadowDark: string;
  /** Sun-dried grass patches. */
  meadowDry: string;
  forestFloor: string;
  clay: string;
  street: string;
  garden: string;
  shore: string;
  skyTop: string;
  skyHorizon: string;
  fog: string;
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  hills: string;
  mountains: string;
  flowers: string[];
  /** Crop strips on the hillsides. */
  strips: string[];
  /** Screen grade applied after tone mapping: multipliers for bright and dark tones (linear RGB). */
  grade: { highlight: [number, number, number]; shadow: [number, number, number]; saturation: number; contrast: number; vignette: number };
  /** Aerial haze: density per world unit, glow towards the sun, and strength of the light shafts. */
  haze: { density: number; sunGlow: number; rays: number };
  /** Bloom on the brightest parts of the frame (before tone mapping). */
  bloom: { strength: number; radius: number; threshold: number };
  /** Strength of the sunlit rim on edges with the sun behind them (see rimLight.ts). */
  rim: number;
  /** Ambient occlusion: reach in world units, how thick surfaces count as, and blend strength (0 none, 1 full). */
  ao: { radius: number; thickness: number; intensity: number };
  /** Meadow grass: colour multipliers at the root and the tip of each blade, and how much sun glows through. */
  grass: { root: [number, number, number]; tip: [number, number, number]; glow: number };
  /**
   * The lake: body colour (ice in winter), foam colour and amount along the shore, how much the sky shows by
   * Fresnel, ripple slope, roughness and opacity.
   */
  /**
   * `color` is what deep water scatters back, `bed` the stones and mud under it, `absorb` how fast the water swallows red, green and
   * blue light on its way through (per unit), `caustics` how brightly the sun's net of light plays on the bed.
   */
  water: { color: string; bed: string; absorb: [number, number, number]; caustics: number; foam: string; foamAmount: number; skyMix: number; ripple: number; roughness: number; opacity: number };
}

/** Scene fog (a world-unit range): it starts well out so the mid-ground stays crisp; the post haze does the aerial tint. */
export const FOG_RANGE = { near: 90, far: 230 };

export const LOOKS: Record<Season, SeasonLook> = {
  spring: {
    meadow: '#9db86d', meadowDark: '#76974f', meadowDry: '#a9b56e', forestFloor: '#465a32', clay: '#b88a57', street: '#b09878',
    garden: '#83a058', shore: '#7d8a55', skyTop: '#5d9bd6', skyHorizon: '#d9ecf5', fog: '#b0cde8',
    sun: '#fff3dc', sunIntensity: 2.9, hemiSky: '#cfe6ff', hemiGround: '#3a4426', hemiIntensity: 0.65,
    hills: '#7c9c55', mountains: '#7d93a6', flowers: ['#ffffff', '#f5e15a', '#c99be0', '#ffd3e6'],
    strips: ['#7d6248', '#92b060', '#7fa257', '#a7b86a'],
    grade: { highlight: [1.05, 1.0, 0.92], shadow: [0.94, 0.9, 1.04], saturation: 1.15, contrast: 1.13, vignette: 0.36 },
    haze: { density: 0.012, sunGlow: 0.55, rays: 0.25 },
    bloom: { strength: 0.28, radius: 0.55, threshold: 0.9 },
    rim: 0.55,
    ao: { radius: 1.2, thickness: 1, intensity: 0.8 },
    grass: { root: [0.18, 0.34, 0.14], tip: [0.72, 1.05, 0.42], glow: 0.9 },
    water: { color: '#33747c', bed: '#83755a', absorb: [2.1, 0.85, 0.7], caustics: 0.9, foam: '#eef3ec', foamAmount: 0.75, skyMix: 0.5, ripple: 0.16, roughness: 0.14, opacity: 0.98 },
  },
  summer: {
    meadow: '#94a954', meadowDark: '#6f8a40', meadowDry: '#bdb469', forestFloor: '#40522d', clay: '#c19256', street: '#b89d78',
    garden: '#8a9a50', shore: '#83864f', skyTop: '#3f88d4', skyHorizon: '#e6f0ef', fog: '#b2cfea',
    sun: '#fff0cf', sunIntensity: 3.3, hemiSky: '#d6ebff', hemiGround: '#413f24', hemiIntensity: 0.65,
    hills: '#879a4e', mountains: '#8396a8', flowers: ['#f5e15a', '#ffffff', '#e0573f', '#6d8fd9'],
    strips: ['#c9b35a', '#9aa851', '#b59a52', '#7f9a4a'],
    grade: { highlight: [1.08, 0.99, 0.86], shadow: [0.95, 0.88, 1.02], saturation: 1.2, contrast: 1.14, vignette: 0.39 },
    haze: { density: 0.014, sunGlow: 0.7, rays: 0.3 },
    bloom: { strength: 0.32, radius: 0.6, threshold: 0.88 },
    rim: 0.6,
    ao: { radius: 1.2, thickness: 1, intensity: 0.82 },
    grass: { root: [0.16, 0.32, 0.12], tip: [0.7, 1.05, 0.38], glow: 1.0 },
    water: { color: '#2f7078', bed: '#8a7b5c', absorb: [1.9, 0.75, 0.65], caustics: 0.95, foam: '#f2f3ea', foamAmount: 0.7, skyMix: 0.5, ripple: 0.14, roughness: 0.14, opacity: 0.98 },
  },
  autumn: {
    meadow: '#aeb06a', meadowDark: '#8c9050', meadowDry: '#b8a66a', forestFloor: '#634a2c', clay: '#b4834f', street: '#a89070',
    garden: '#93904e', shore: '#7c7448', skyTop: '#7c9cc0', skyHorizon: '#f0dfc4', fog: '#c3d1de',
    sun: '#ffd9a8', sunIntensity: 2.7, hemiSky: '#e8dccb', hemiGround: '#45361f', hemiIntensity: 0.6,
    hills: '#97894a', mountains: '#8c8f9c', flowers: ['#e8b04a', '#c4602e', '#f2e2b0'],
    strips: ['#8a6a42', '#a38f4e', '#7a6a3e', '#9a8a50'],
    grade: { highlight: [1.1, 0.98, 0.82], shadow: [0.96, 0.87, 0.98], saturation: 1.18, contrast: 1.15, vignette: 0.42 },
    haze: { density: 0.017, sunGlow: 0.8, rays: 0.35 },
    bloom: { strength: 0.3, radius: 0.6, threshold: 0.88 },
    rim: 0.7,
    ao: { radius: 1.2, thickness: 1, intensity: 0.84 },
    grass: { root: [0.4, 0.38, 0.28], tip: [1.24, 1.1, 0.82], glow: 1.1 },
    water: { color: '#426a70', bed: '#776548', absorb: [2.1, 1.1, 1.1], caustics: 0.6, foam: '#ece6da', foamAmount: 0.85, skyMix: 0.5, ripple: 0.19, roughness: 0.16, opacity: 0.98 },
  },
  winter: {
    meadow: '#eef3f6', meadowDark: '#d4dfe7', meadowDry: '#e4eaee', forestFloor: '#dfe6ea', clay: '#e7e2dc', street: '#b8b0a6',
    garden: '#e6ecf0', shore: '#d9e2e8', skyTop: '#8ea9c2', skyHorizon: '#e9eef2', fog: '#dce7f0',
    sun: '#e8f0ff', sunIntensity: 2.2, hemiSky: '#e4eeff', hemiGround: '#9aa6b0', hemiIntensity: 1.1,
    hills: '#e9eef2', mountains: '#b4c2cf', flowers: [],
    strips: ['#eef2f5', '#e6ecf0'],
    grade: { highlight: [1.0, 1.0, 1.02], shadow: [0.9, 0.92, 1.06], saturation: 1.0, contrast: 1.1, vignette: 0.33 },
    haze: { density: 0.02, sunGlow: 0.45, rays: 0.2 },
    bloom: { strength: 0.22, radius: 0.5, threshold: 0.95 },
    rim: 0.45,
    ao: { radius: 1.1, thickness: 1, intensity: 0.7 },
    grass: { root: [0.6, 0.56, 0.5], tip: [1.08, 1.04, 0.96], glow: 0.6 },
    water: { color: '#9fc3d8', bed: '#8a8f92', absorb: [2.2, 1.0, 0.8], caustics: 0, foam: '#ffffff', foamAmount: 0, skyMix: 0.35, ripple: 0, roughness: 0.15, opacity: 1 },
  },
};

/** Vine leaves by season, on the village's vineyards and the slopes round a wine region; bare canes in winter. */
export const VINE_LEAVES: Record<Season, string | null> = { spring: '#7fae4a', summer: '#4f8a34', autumn: '#a8872f', winter: null };
/** The strip of dug earth under a row of vines, snowed over in winter. */
export const VINE_EARTH: Record<Season, string> = { spring: '#7b5c3c', summer: '#7b5c3c', autumn: '#7b5c3c', winter: '#c9c3b8' };

/** Tree colours by season: spruce needles and oak leaves (`broad`, null when the oak is bare). Shared by the forest and the planted trees. */
export const FOLIAGE: Record<Season, { conifer: string; broad: string[] | null }> = {
  spring: { conifer: '#2a5430', broad: ['#568a3b', '#5f9340', '#4c7d36'] },
  summer: { conifer: '#2b5a33', broad: ['#437230', '#4b7a33', '#3c6a2c'] },
  autumn: { conifer: '#2b5230', broad: ['#d18a2e', '#c4552a', '#e0b23a', '#9a6a2a'] },
  winter: { conifer: '#b9c9c8', broad: null },
};

/** The leaves of the linden on the village green: lighter than the wood's oaks, clear yellow in autumn, none in winter. */
export const LINDEN_LEAVES: Record<Season, string | null> = { spring: '#6c9f3f', summer: '#4c7f33', autumn: '#dca72f', winter: null };

/**
 * Berry bush leaves by season. Deeper and more saturated than the oaks' on purpose: the meadow is light yellow-green,
 * and a bush in the oaks' mid-green melted into it. Autumn bushes turn a strong red and orange against the pale grass.
 */
export const BUSH_FOLIAGE: Record<Season, string[] | null> = {
  spring: ['#2f6a36', '#2a6030', '#35703a'],
  summer: ['#1f4f2e', '#245a32', '#1b4629'],
  autumn: ['#b8321f', '#c4551a', '#9a2a1c'],
  winter: null,
};

/** How each culture paints what its families add to their houses (see `decor.ts`): shutters, window flowers, the carved gate, the washing and the fruit tree's blossom. */
export interface DecorLook {
  shutters: string;
  flowers: string;
  gate: string;
  washing: string[];
  fruit: string;
}
export const DECOR_LOOKS: Record<Culture, DecorLook> = {
  hungarian: { shutters: '#2f6f8f', flowers: '#d8342a', gate: '#7a2f22', washing: ['#f4efe4', '#c23a30', '#f4efe4'], fruit: '#d6453a' },
  romanian: { shutters: '#a83a32', flowers: '#e0508a', gate: '#5a3a22', washing: ['#f4efe4', '#f4efe4', '#b3213b'], fruit: '#e0b23a' },
  saxon: { shutters: '#2f7d4f', flowers: '#e8e2d0', gate: '#35563c', washing: ['#f4efe4', '#dfe6ee', '#f4efe4'], fruit: '#c4552a' },
  roma: { shutters: '#e0a21a', flowers: '#e07a1a', gate: '#8a3a6a', washing: ['#d8342a', '#e0a21a', '#3b6ea5'], fruit: '#d6453a' },
};
