import type { KeyValueStorage } from '../sim/store';

/** Player's graphics choices, kept in the browser like the audio settings. */
export type ResolutionMode = 'auto' | 'sharp' | 'fast';

const RESOLUTION_MODES: readonly ResolutionMode[] = ['auto', 'sharp', 'fast'];

/** How thick the meadow grass grows: reduced draws under a third of the blades, for slower machines (see `grassDensity`). */
export type GrassQuality = 'full' | 'reduced';

export interface GraphicsSettings {
  /** Ambient occlusion, bloom, sun haze and the colour grade. Off renders the scene directly, for slower machines. */
  effects: boolean;
  /** Render sharpness: auto lowers it when the frame rate drops, sharp is full screen resolution, fast is standard resolution. */
  resolution: ResolutionMode;
  /** Meadow grass density. */
  grass: GrassQuality;
  /** The village drawn like the menus: big hard pixels, the map's palette and ink outlines (see `resolution.ts`, `postFx.ts`). */
  pixelLook: boolean;
}

const SETTINGS_KEY = 'falu-graphics';

/** The browser's storage, or none where there is no browser (tests in node). */
function browserStorage(): KeyValueStorage | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function loadGraphicsSettings(storage: KeyValueStorage | null = browserStorage()): GraphicsSettings {
  try {
    const saved = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      const resolution = RESOLUTION_MODES.includes(saved.resolution) ? saved.resolution : 'auto';
      return { effects: saved.effects !== false, resolution, grass: saved.grass === 'reduced' ? 'reduced' : 'full', pixelLook: saved.pixelLook === true };
    }
  } catch {
    // Unreadable settings: use the defaults.
  }
  return { effects: true, resolution: 'auto', grass: 'full', pixelLook: false };
}

/** The current graphics settings, saved on change; React reads them with useSyncExternalStore. */
export class GraphicsPrefs {
  settings: GraphicsSettings;
  private listeners = new Set<() => void>();

  constructor(private storage: KeyValueStorage | null = browserStorage()) {
    this.settings = loadGraphicsSettings(storage);
  }

  set(settings: GraphicsSettings): void {
    this.settings = { ...settings };
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Storage full or blocked: the choice still holds for this visit.
    }
    for (const l of this.listeners) l();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

export const graphics = new GraphicsPrefs();
