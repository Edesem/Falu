import { deserialize } from './save';
import type { GameState } from './state';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Storage that also lists and forgets its entries, which keeping several saves needs. */
export interface SaveStorage extends KeyValueStorage {
  removeItem(key: string): void;
  keys(): string[];
}

/** `auto` is written by the game itself and is what Continue and Load open; `manual` is the player's own checkpoint. */
export type SaveSlot = 'auto' | 'manual';

/** What the menu shows of one village, kept beside its save so listing them does not read whole saves. */
export interface SaveInfo {
  id: string;
  name: string;
  day: number;
  location: string;
  people: number;
  savedAt: number;
}

const INFO = 'falu-world:';
const SLOT_KEYS: Record<SaveSlot, string> = { auto: 'falu-save:', manual: 'falu-save-manual:' };
/** Where versions with a single save kept it. */
const OLD_KEYS: Record<SaveSlot, string> = { auto: 'falu-save', manual: 'falu-save-manual' };
export const saveKey = (id: string, slot: SaveSlot): string => SLOT_KEYS[slot] + id;

/** The browser's own storage. */
export const browserStorage: SaveStorage = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: (k) => localStorage.removeItem(k),
  keys: () => Object.keys(localStorage),
};

export const newWorldId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

let lastStamp = 0;
/** The time now, never the same twice, so "latest" is never a tie. */
export const saveStamp = (): number => (lastStamp = Math.max(Date.now(), lastStamp + 1));

export function describeSave(id: string, state: GameState, savedAt = saveStamp()): SaveInfo {
  return { id, name: state.villageName, day: state.day, location: state.location, people: state.villagers.length, savedAt };
}

function readInfo(storage: SaveStorage, id: string): SaveInfo | null {
  try {
    const info = JSON.parse(storage.getItem(INFO + id) ?? 'null') as SaveInfo | null;
    return info && typeof info.name === 'string' ? info : null;
  } catch {
    return null;
  }
}

/** Every saved village, the latest first; empty when storage cannot be read. */
export function listSaves(storage: SaveStorage): SaveInfo[] {
  try {
    return storage
      .keys()
      .filter((k) => k.startsWith(INFO))
      .flatMap((k) => readInfo(storage, k.slice(INFO.length)) ?? [])
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function writeSave(storage: KeyValueStorage, info: SaveInfo, slot: SaveSlot, json: string): void {
  storage.setItem(saveKey(info.id, slot), json);
  if (slot === 'auto') storage.setItem(INFO + info.id, JSON.stringify(info));
}

export function deleteSave(storage: SaveStorage, id: string): void {
  for (const key of [INFO + id, saveKey(id, 'auto'), saveKey(id, 'manual')]) storage.removeItem(key);
}

/** An old save's village, or a stand-in when it cannot be read: it stays in the list, and loading it says why. */
function inspect(id: string, json: string): { info: SaveInfo; village: string | null } {
  try {
    const state = deserialize(json);
    return { info: describeSave(id, state), village: `${state.rngSeed} ${state.villageName}` };
  } catch {
    return { info: { id, name: 'Unreadable save', day: 0, location: '', people: 0, savedAt: saveStamp() }, village: null };
  }
}

/**
 * Turns the single save (and checkpoint) of an older version into villages of the list in `to`. A checkpoint of
 * another village than the autosave becomes a village of its own. The old entries are cleared once written.
 */
export function adoptOldSaves(from: SaveStorage, to: SaveStorage = from): void {
  const auto = from.getItem(OLD_KEYS.auto), manual = from.getItem(OLD_KEYS.manual);
  if (auto === null && manual === null) return;
  const world = newWorldId();
  if (manual !== null) {
    const own = inspect(world, manual);
    const shared = auto !== null && own.village !== null && inspect(world, auto).village === own.village;
    const id = auto === null || shared ? world : newWorldId();
    // Written before the autosave, so that the autosave counts as the later of the two.
    if (!shared) writeSave(to, { ...own.info, id }, 'auto', manual);
    writeSave(to, { ...own.info, id }, 'manual', manual);
  }
  if (auto !== null) writeSave(to, inspect(world, auto).info, 'auto', auto);
  for (const key of Object.values(OLD_KEYS)) from.removeItem(key);
}

/** Moves every village in `from` into `to`, keeping whichever of the two copies was saved later. */
export function moveSaves(from: SaveStorage, to: SaveStorage): void {
  for (const info of listSaves(from)) {
    const held = readInfo(to, info.id);
    if (!held || held.savedAt < info.savedAt) {
      for (const slot of ['manual', 'auto'] as const) {
        const json = from.getItem(saveKey(info.id, slot));
        if (json !== null) writeSave(to, info, slot, json);
      }
    }
    deleteSave(from, info.id);
  }
}
