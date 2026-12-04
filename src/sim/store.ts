import balance from './balance.json';
import { applyCommand, type Command } from './commands';
import { deserialize, serialize } from './save';
import { createInitialState, type GameState } from './state';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SAVE_KEY = 'falu-save';
import { advanceDay } from './tick';

export type Speed = 'paused' | 'normal' | 'fast' | 'fastest';
const SPEED_FACTOR: Record<Speed, number> = balance.speedFactors;
const MS_PER_DAY = balance.secondsPerDay * 1000;

/** Days are a minute long, so the game saves itself every new day, not only at each season. */
export function shouldAutosave(state: GameState, lastSavedDay: number): boolean {
  return state.day !== lastSavedDay;
}

/** Owns the game state and the clock. UI reads `state` and sends commands. */
export class GameStore {
  state: GameState;
  speed: Speed = 'paused';
  /** The speed to go back to after the game pauses itself for a summary. */
  resumeSpeed: Speed = 'normal';
  version = 0;
  /** Changes whenever a different game is started or loaded. */
  gameId = 0;
  private carryMs = 0;
  private listeners = new Set<() => void>();

  constructor(state: GameState = createInitialState()) {
    this.state = state;
  }

  /** How far through the current day the clock is (0..1), for animation. */
  get dayFraction(): number {
    return this.carryMs / MS_PER_DAY;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  protected changed(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  newGame(villageName: string, seed = Math.floor(Math.random() * 1e9)): void {
    this.state = createInitialState(seed, villageName);
    this.gameId++;
    this.speed = 'paused';
    this.resumeSpeed = 'normal';
    this.carryMs = 0;
    this.changed();
  }

  save(storage: KeyValueStorage = localStorage): void {
    storage.setItem(SAVE_KEY, serialize(this.state));
  }

  /** Loads the saved game; returns false if there is none. */
  load(storage: KeyValueStorage = localStorage): boolean {
    const json = storage.getItem(SAVE_KEY);
    if (!json) return false;
    this.state = deserialize(json);
    this.gameId++;
    this.speed = 'paused';
    this.resumeSpeed = 'normal';
    this.carryMs = 0;
    this.changed();
    return true;
  }

  /** Carries on at the speed the game had before it paused itself. */
  resume(): void {
    this.setSpeed(this.resumeSpeed);
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
    this.changed();
  }

  /** Applies a command; returns null on success or the reason it was refused. */
  dispatch(cmd: Command): string | null {
    const result = applyCommand(this.state, cmd);
    this.changed();
    return result;
  }

  /** Feed real elapsed milliseconds; advances whole days as they accumulate. */
  elapse(ms: number): void {
    this.carryMs += ms * SPEED_FACTOR[this.speed];
    let advanced = false;
    while (this.carryMs >= MS_PER_DAY && this.speed !== 'paused') {
      this.carryMs -= MS_PER_DAY;
      advanceDay(this.state);
      advanced = true;
      if (this.state.summary || this.state.market?.day === this.state.day) {
        this.resumeSpeed = this.speed;
        this.speed = 'paused';
        this.carryMs = 0;
      }
    }
    if (advanced) this.changed();
  }
}
