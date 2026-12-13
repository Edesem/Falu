import type { ResolutionMode } from '../view/graphics';

export const RESOLUTION_NEXT: Record<ResolutionMode, ResolutionMode> = { auto: 'sharp', sharp: 'fast', fast: 'auto' };
export const RESOLUTION_LABEL: Record<ResolutionMode, string> = { auto: 'Auto', sharp: 'Sharp', fast: 'Fast' };
