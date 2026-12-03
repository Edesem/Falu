import type { Season } from '../sim/calendar';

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
}

export const LOOKS: Record<Season, SeasonLook> = {
  spring: {
    meadow: '#93b066', meadowDark: '#76974f', meadowDry: '#a9b56e', forestFloor: '#5a7040', clay: '#b88a57', street: '#b09878',
    garden: '#83a058', shore: '#7d8a55', skyTop: '#5d9bd6', skyHorizon: '#d9ecf5', fog: '#cfe2ea',
    sun: '#fff3dc', sunIntensity: 2.6, hemiSky: '#cfe6ff', hemiGround: '#5d6b3a', hemiIntensity: 1.1,
    hills: '#7c9c55', mountains: '#7d93a6', flowers: ['#ffffff', '#f5e15a', '#c99be0', '#ffd3e6'],
    strips: ['#7d6248', '#92b060', '#7fa257', '#a7b86a'],
  },
  summer: {
    meadow: '#a0ad5c', meadowDark: '#829248', meadowDry: '#bdb469', forestFloor: '#56663a', clay: '#c19256', street: '#b89d78',
    garden: '#8a9a50', shore: '#83864f', skyTop: '#3f88d4', skyHorizon: '#e6f0ef', fog: '#dbe6e2',
    sun: '#fff0cf', sunIntensity: 3.0, hemiSky: '#d6ebff', hemiGround: '#6b6a3a', hemiIntensity: 1.1,
    hills: '#879a4e', mountains: '#8396a8', flowers: ['#f5e15a', '#ffffff', '#e0573f', '#f0a640'],
    strips: ['#c9b35a', '#9aa851', '#b59a52', '#7f9a4a'],
  },
  autumn: {
    meadow: '#a6a862', meadowDark: '#8c9050', meadowDry: '#b8a66a', forestFloor: '#7a5e38', clay: '#b4834f', street: '#a89070',
    garden: '#93904e', shore: '#7c7448', skyTop: '#7c9cc0', skyHorizon: '#f0dfc4', fog: '#e3d6c2',
    sun: '#ffd9a8', sunIntensity: 2.4, hemiSky: '#e8dccb', hemiGround: '#6b5530', hemiIntensity: 1.0,
    hills: '#97894a', mountains: '#8c8f9c', flowers: ['#e8b04a', '#c4602e', '#f2e2b0'],
    strips: ['#8a6a42', '#a38f4e', '#7a6a3e', '#9a8a50'],
  },
  winter: {
    meadow: '#eef3f6', meadowDark: '#d4dfe7', meadowDry: '#e4eaee', forestFloor: '#dfe6ea', clay: '#e7e2dc', street: '#b8b0a6',
    garden: '#e6ecf0', shore: '#d9e2e8', skyTop: '#8ea9c2', skyHorizon: '#e9eef2', fog: '#e2e8ed',
    sun: '#e8f0ff', sunIntensity: 2.0, hemiSky: '#e4eeff', hemiGround: '#9aa6b0', hemiIntensity: 1.3,
    hills: '#e9eef2', mountains: '#b4c2cf', flowers: [],
    strips: ['#eef2f5', '#e6ecf0'],
  },
};
