import type { GrassQuality, ResolutionMode } from '../view/graphics';

export const RESOLUTION_NEXT: Record<ResolutionMode, ResolutionMode> = { auto: 'sharp', sharp: 'fast', fast: 'auto' };
export const RESOLUTION_LABEL: Record<ResolutionMode, string> = { auto: 'Auto', sharp: 'Sharp', fast: 'Fast' };

export const GRASS_NEXT: Record<GrassQuality, GrassQuality> = { full: 'reduced', reduced: 'full' };
export const GRASS_LABEL: Record<GrassQuality, string> = { full: 'Full', reduced: 'Reduced' };
