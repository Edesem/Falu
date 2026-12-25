import { NODES, TIERS } from './progression';
import { revealWalkedDay } from './sight';
import { settleCamps, villagerPosition } from './positions';
import { stepRounds } from './rounds';
import balance from './balance.json';
import { applyCommand, type Command } from './commands';
import { bedtimeOf } from './bedtime';
import { lookToEvening, lookToMorning } from './lookAhead';
import { festivalIdToday, updateNextFestival } from './festival';
import { paradeRoute } from './parade';
import { hoursOn, leaveWorkOn } from './dayHours';
import { finishSite, nightStartOf, stepWork } from './orders';
import { deserialize, readMoment, serialize, type Moment, type SavedClock } from './save';
import {
  adoptOldSaves, browserStorage, deleteSave, describeSave, listSaves, newWorldId, saveKey, writeSave,
  type KeyValueStorage, type SaveInfo, type SaveSlot, type SaveStorage,
} from './saves';
import { dropPendingEvent, eventById, triggerEvent } from './events';
import { arriveAtPlaces, noticePlaces } from './places';
import { noticeNeighbours } from './neighbourSites';
import { completeGoal } from './goals';
import { calendarOf, SEASONS, type Season } from './calendar';
import type { NewGameOptions } from './newGame';
import { createInitialState, RESOURCES, type GameState } from './state';
import { advanceDay } from './tick';
import { addStock, hasLearned, productDefs } from './workshops';

export type { KeyValueStorage, SaveSlot, SaveStorage };

/** The game has one pace: it plays at normal speed or it is paused. */
export type Speed = 'paused' | 'normal';
const NIGHT_MS = balance.nightSeconds * 1000;
const DAYTIME_MS = balance.secondsPerDay * 1000 - NIGHT_MS;
/** The refusal for orders given once the villagers have started home for the night. */
export const DUSK_REFUSAL = 'It is getting dark: everyone is settling in for the night';

/** The hurried stretch of a day: from `from`, the clock runs `pace` times as fast as the daylight until everyone is in. */
export interface Evening {
  from: number;
  pace: number;
}

const NO_HURRY: Evening = { from: 1, pace: 1 };

/** The real milliseconds into a day at which everyone is in and the night begins. */
function msAtBed(start: number, bedtime: number, { from, pace }: Evening): number {
  const hurried = Math.max(0, bedtime - from);
  return ((bedtime - hurried + hurried / pace) / start) * DAYTIME_MS;
}

/**
 * The day fraction (0..1) at `ms` into a day. Daylight runs steadily, faster through a hurried `evening`, until `bedtime`,
 * when the last villager has gone in; the rest of the day is fast-forwarded, taking only `nightSeconds` of real time.
 * `start` sets the pace of daylight.
 */
export function dayFractionAt(ms: number, start = balance.nightStartsAt, bedtime = start, evening = NO_HURRY): number {
  const atBed = msAtBed(start, bedtime, evening);
  if (ms >= atBed) return bedtime + ((ms - atBed) / NIGHT_MS) * (1 - bedtime);
  const byDay = (ms / DAYTIME_MS) * start;
  return byDay <= evening.from ? byDay : evening.from + (byDay - evening.from) * evening.pace;
}

/** The real milliseconds into a day at which the clock shows `fraction`: the inverse of `dayFractionAt`. */
export function msAtDayFraction(fraction: number, start = balance.nightStartsAt, bedtime = start, evening = NO_HURRY): number {
  // In only as the day ends (bedtime 1): there is no night left to fast-forward, and nothing to divide by.
  if (fraction < bedtime || bedtime >= 1) return msAtBed(start, fraction, evening);
  return msAtBed(start, bedtime, evening) + ((fraction - bedtime) / (1 - bedtime)) * NIGHT_MS;
}

const nightStartFor = nightStartOf;

/** Today's evening: hurried as the season says, but a festival is there to be watched. */
const eveningOf = (state: GameState): Evening => ({
  from: leaveWorkOn(state.day),
  // A parade evening runs slower than the daylight, so the walk can be watched.
  pace: paradeRoute(state).length > 0 ? balance.festival.parade.eveningPace : festivalIdToday(state) ? 1 : hoursOn(state.day).eveningPace,
});

/** How often, in real milliseconds, the screen is told about gathering that goes on between days (loads arriving, stocks and trees changing). */
const WORK_NOTIFY_MS = balance.orders.notifyMs;

/** A season is long, so the game saves itself every new day, not only at each season. */
export function shouldAutosave(state: GameState, lastSavedDay: number): boolean {
  return state.day !== lastSavedDay;
}

/** Owns the game state and the clock. UI reads `state` and sends commands. */
export class GameStore {
  state: GameState;
  speed: Speed = 'paused';
  version = 0;
  /** Changes whenever a different game is started or loaded. */
  gameId = 0;
  /** Days were skipped while the player had the game paused, so `resume` leaves it so until they press play. */
  private skippedWhilePaused = false;
  private carryMs = 0;
  /** Real time since the screen was last told about live work. */
  private workMs = 0;
  /** Where the night's fast-forward begins today: later while the winter fonó evening is on. Fixed at dawn so the clock never jumps. */
  private nightStart: number;
  /** Today's hurried evening, fixed at dawn like `nightStart`. */
  private evening: Evening;
  /** When the last villager goes in tonight; unknown until the working day is over. */
  private bedtime?: number;
  /** Whose ways are to be looked up next, before dusk (`lookAheadFrom` of a day before it) and, once dusk is settled, for the morning. */
  private lookAt = 0;
  /** How far through today the villagers' sight has been followed (0..1). */
  private sightTo = 0;
  private listeners = new Set<() => void>();
  /** How to read each part of the screen that a save keeps. */
  private keepers = new Map<string, () => unknown>();
  /** The screen as the loaded save had it, and which parts of it have been taken up. */
  private restored: Record<string, unknown> = {};
  private claimed = new Set<string>();
  /** Which saved village this is: saving writes over that one's save and no other. */
  private worldId = newWorldId();

  constructor(state: GameState = createInitialState(), public storage: SaveStorage = browserStorage) {
    this.state = state;
    updateNextFestival(this.state); // a new game has none yet, and a save may be from before the calendar grew
    this.nightStart = nightStartFor(state);
    this.evening = eveningOf(state);
  }

  /** How far through the current day the clock is (0..1), for animation. */
  get dayFraction(): number {
    return dayFractionAt(this.carryMs, this.nightStart, this.bedtime, this.evening);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  protected changed(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  newGame(villageName: string, seed = Math.floor(Math.random() * 1e9), options: NewGameOptions = {}): void {
    this.state = createInitialState(seed, villageName, 'bare', options);
    this.worldId = newWorldId();
    this.start();
  }

  /** Has saves keep a part of the screen, read by `capture`; returns how to stop. */
  keep(name: string, capture: () => unknown): () => void {
    this.keepers.set(name, capture);
    return () => {
      if (this.keepers.get(name) === capture) this.keepers.delete(name);
    };
  }

  /** How the loaded save had a part of the screen; undefined for a new game or an older save. */
  restoredView(name: string): unknown {
    return this.restored[name];
  }

  /** `restoredView` for state that outlives the screen it is on: handed out once a game, then null. */
  claimView(name: string): { value: unknown } | null {
    if (this.claimed.has(name)) return null;
    this.claimed.add(name);
    const value = this.restored[name];
    delete this.restored[name]; // the screen speaks for itself from here on
    return { value };
  }

  /**
   * Sets the clock for a game just started or loaded. A save with a clock carries on from that very moment; otherwise it
   * starts at dawn and plays at once. A window that waits for an answer keeps it paused either way.
   */
  private start({ clock, view }: Moment = {}): void {
    this.gameId++;
    updateNextFestival(this.state); // a new game has none yet, and a save may be from before the calendar grew
    this.speed = this.windowOpen() ? 'paused' : (clock?.speed ?? 'normal');
    this.skippedWhilePaused = false;
    this.carryMs = clock?.ms ?? 0;
    this.nightStart = clock?.nightStart ?? nightStartFor(this.state);
    // A clock saved before evenings were hurried counted its milliseconds at the daylight's pace.
    this.evening = { ...eveningOf(this.state), ...(clock && { pace: clock.eveningPace ?? 1 }) };
    this.bedtime = clock?.bedtime;
    this.lookAt = 0;
    this.sightTo = clock?.sightTo ?? 0;
    this.restored = view ?? {};
    this.claimed.clear();
    this.keepers.clear(); // they read the screen of the game before this one
    this.changed();
  }

  save(storage: KeyValueStorage = this.storage, slot: SaveSlot = 'auto'): void {
    const clock: SavedClock = { ms: this.carryMs, nightStart: this.nightStart, eveningPace: this.evening.pace, bedtime: this.bedtime, sightTo: this.sightTo, speed: this.speed };
    const view = { ...this.restored };
    for (const [name, capture] of this.keepers) view[name] = capture();
    const json = serialize(this.state, { clock, view });
    const info = describeSave(this.worldId, this.state);
    writeSave(storage, info, slot, json);
    // The checkpoint is also the latest there is of this village, and what lists it.
    if (slot === 'manual') writeSave(storage, info, 'auto', json);
  }

  /** Every saved village, the latest first. */
  saves(): SaveInfo[] {
    try {
      adoptOldSaves(this.storage);
    } catch {
      // Storage is full or cannot be read: the old save stays where it is.
    }
    return listSaves(this.storage);
  }

  /** Whether this village has a checkpoint; false when storage cannot be read. */
  hasSave(storage: KeyValueStorage = this.storage, slot: SaveSlot = 'auto'): boolean {
    try {
      return storage.getItem(saveKey(this.worldId, slot)) !== null;
    } catch {
      return false;
    }
  }

  /**
   * Loads a saved village: the one named, or else the latest (for the checkpoint, this village's own).
   * Returns false if there is none, and throws if the save cannot be read.
   */
  load(storage: SaveStorage = this.storage, slot: SaveSlot = 'auto', id?: string): boolean {
    adoptOldSaves(storage);
    const world = id ?? (slot === 'manual' ? this.worldId : listSaves(storage)[0]?.id);
    const json = world === undefined ? null : storage.getItem(saveKey(world, slot));
    if (world === undefined || !json) return false;
    this.state = deserialize(json);
    this.worldId = world;
    if (this.state.events.pending && !eventById(this.state.events.pending.id)) this.state.events.pending = undefined;
    this.start(readMoment(json));
    return true;
  }

  deleteSave(id: string): void {
    deleteSave(this.storage, id);
  }

  /** Carries on playing after the game paused itself for a window; a game the player had paused stays so. */
  resume(): void {
    if (!this.skippedWhilePaused) this.setSpeed('normal');
  }

  /**
   * Whether a summary, market day, festival result or event card waits for the player, so the clock must not run.
   * A market day and a festival count for the whole of their day, after their window is closed too.
   */
  awaitingPlayer(): boolean {
    return Boolean(this.state.summary || this.state.events.pending) || this.state.market?.day === this.state.day || this.festivalToday() || Boolean(this.state.regional?.card);
  }

  /** Whether a window on screen is holding the clock. */
  private windowOpen(): boolean {
    const { summary, market, festival, events } = this.state;
    return Boolean(summary || market?.open || festival.result || events.pending || this.state.regional?.card);
  }

  setSpeed(speed: Speed): void {
    // An open event card keeps the clock stopped until it is answered.
    if (speed !== 'paused' && this.state.events.pending) return;
    if (speed !== 'paused') this.skippedWhilePaused = false;
    this.speed = speed;
    this.changed();
  }

  /** Applies a command; returns null on success or the reason it was refused. */
  dispatch(cmd: Command): string | null {
    // Once the villagers start home at dark the player cannot move them until morning.
    if ((cmd.type === 'orderVillager' || cmd.type === 'cancelOrder' || cmd.type === 'setJob' || cmd.type === 'resolveDecision' || cmd.type === 'recallHelpers' || cmd.type === 'startProject' || cmd.type === 'brokerDeal') && this.dayFraction >= leaveWorkOn(this.state.day)) return DUSK_REFUSAL;
    // Orders start from where the villagers are now, so play the work up to this moment first.
    this.playWork(this.dayFraction);
    const result = applyCommand(this.state, cmd);
    this.changed();
    return result;
  }

  /** Whether a festival was held (or missed) on today's date: like market day, the clock waits for the player. */
  private festivalToday(): boolean {
    return this.state.festival.history?.at(-1)?.day === this.state.day;
  }

  /** Dev tool: opens the event card with this id. Returns why it could not. */
  triggerEvent(id: string): string | null {
    const refusal = triggerEvent(this.state, id);
    if (refusal === null) this.speed = 'paused';
    this.changed();
    return refusal;
  }

  /** Dev tool: puts the clock at a point of the current day (0..1), without advancing the day. */
  setDayFraction(fraction: number): void {
    const to = Math.min(0.999, Math.max(0, fraction));
    this.bedtime = undefined;
    if (to >= leaveWorkOn(this.state.day)) this.findBedtime();
    else this.state.campsOn = undefined; // back before dark: the evening is still open
    this.carryMs = msAtDayFraction(to, this.nightStart, this.bedtime, this.evening);
    this.playWork(this.dayFraction);
    this.sightTo = this.dayFraction; // the jump is not a walk: nobody sees the ground along it
    this.changed();
  }

  /**
   * Dev tool: runs `n` whole days at once, with no season summary or event card left open, and starts the next day at dawn.
   * A card left open gets a chronicle line and nothing else: nobody chose, so nothing is paid or given.
   */
  skipDays(n: number): void {
    // Paused with no window up is the player's own pause: closing a window the skip opens must not undo it.
    if (this.speed === 'paused' && !this.windowOpen()) this.skippedWhilePaused = true;
    // A fair's result is set aside: left open it would keep every later day busy, and it is handed back at the end.
    let card: NonNullable<GameState['regional']>['card'];
    for (let i = 0; i < n; i++) {
      dropPendingEvent(this.state);
      advanceDay(this.state, this.sightTo);
      if (this.state.regional?.card) {
        card = this.state.regional.card;
        delete this.state.regional.card;
      }
      this.sightTo = 0;
      this.state.summary = undefined;
      dropPendingEvent(this.state);
    }
    if (card) this.state.regional!.card = card;
    this.nightStart = nightStartFor(this.state);
    this.evening = eveningOf(this.state);
    this.bedtime = undefined;
    this.carryMs = 0;
    // A result card may be from any day of the batch, not only the last.
    if (this.speed !== 'paused' && (this.state.market?.day === this.state.day || this.festivalToday() || this.state.festival.result || this.state.regional?.card)) {
      this.speed = 'paused';
    }
    this.changed();
  }

  /** Dev tool: runs on to the first day of the next `season`; does nothing if it is already that season. */
  skipToSeason(season: Season): void {
    const DAYS = balance.daysPerSeason;
    const from = calendarOf(this.state.day).season;
    if (from === season) return;
    const ahead = (SEASONS.indexOf(season) - SEASONS.indexOf(from) + SEASONS.length) % SEASONS.length;
    const startOfThis = this.state.day - (calendarOf(this.state.day).dayOfSeason - 1);
    this.skipDays(startOfThis + ahead * DAYS - this.state.day);
  }

  /** Dev tool: adds `amount` of every resource. */
  grantResources(amount: number): void {
    for (const r of RESOURCES) this.state.resources[r] += amount;
    this.changed();
  }

  /** Dev tool: adds `amount` of each product the village has learned to make. */
  grantProducts(amount: number): void {
    for (const id of Object.keys(productDefs())) if (hasLearned(this.state, id)) addStock(this.state, id, amount);
    this.changed();
  }

  /** Dev tool: finishes a construction site at once, at no cost in work. */
  finishBuilding(buildingId: number): void {
    if (finishSite(this.state, buildingId, (v) => villagerPosition(this.state, v, this.state.dayClock, true))) this.changed();
  }

  /** Dev tool: adds Renown. */
  grantRenown(amount: number): void {
    this.state.renown += amount; // no chronicle line: a dev gift is not village history
    this.changed();
  }

  /** Dev tool: completes an active goal (Renown, chronicle line and notice) without meeting it. */
  completeGoal(id: string): void {
    if (completeGoal(this.state, id)) this.changed();
  }

  /** Dev tool: takes every node up to tier `tier` (index), free and deed-free, but none above the village's tier. */
  learnAll(tier: number): void {
    for (const n of NODES) {
      if (n.tier > Math.min(tier, this.state.progression.tier) || n.later || this.state.progression.taken.includes(n.id)) continue;
      this.state.progression.taken.push(n.id);
    }
    this.changed();
  }

  /** Dev tool: sets the village's tier (index) without requirements, Renown or chronicle. */
  setTier(tier: number): void {
    const p = this.state.progression;
    const told = p.toldTier ?? p.tier;
    p.paidTier ??= p.tier; // what the village has now counts as paid
    p.tier = Math.max(0, Math.min(TIERS.length - 1, Math.floor(tier)));
    p.promoted = undefined;
    // A tier gained this way still gets its summary line; one given up is told afresh when regained.
    p.toldTier = Math.min(told, p.tier);
    this.changed();
  }

  /** Dev tool: lifts the fog over the whole map. */
  revealMap(): void {
    this.state.explored.fill(1);
    noticeNeighbours(this.state);
    this.changed();
  }

  /** Plays the gatherers', builders', woodcutters' and farmers' day forward to `to`. */
  private playWork(to: number): boolean {
    const from = this.state.dayClock;
    const worked = stepWork(this.state, to, this.nightStart);
    const rounds = stepRounds(this.state, from, to, this.nightStart);
    if (to >= leaveWorkOn(this.state.day)) settleCamps(this.state);
    return rounds || worked;
  }

  /** Once the working day is over, plays it to its end and sees when the last villager will be in. */
  private findBedtime(): boolean {
    const worked = this.playWork(leaveWorkOn(this.state.day));
    this.bedtime ??= bedtimeOf(this.state);
    this.lookAt = 0;
    return worked;
  }

  /**
   * Looks up one villager's next ways, so that a frame at dusk or at dawn need not search for everyone's. Before dusk it
   * goes round and round, as people move about their work; for the morning once is enough.
   */
  private lookAhead(): void {
    const { villagers, day } = this.state;
    if (this.bedtime !== undefined) {
      if (this.lookAt < villagers.length) lookToMorning(this.state, villagers[this.lookAt++]);
    } else if (villagers.length && this.dayFraction >= leaveWorkOn(day) - balance.lookAheadFrom) {
      lookToEvening(this.state, villagers[this.lookAt++ % villagers.length]);
    }
  }

  /** Feed real elapsed milliseconds; advances whole days as they accumulate. */
  elapse(ms: number): void {
    if (this.state.events.pending) {
      this.speed = 'paused'; // an event card waits for an answer, like a season summary; the day keeps its hour
    }
    this.carryMs += this.speed === 'paused' ? 0 : ms;
    let advanced = false;
    let busy = false; // dusk or dawn is enough for one frame
    while (this.speed !== 'paused' && this.carryMs >= msAtDayFraction(leaveWorkOn(this.state.day), this.nightStart)) {
      if (this.bedtime === undefined) {
        busy = true;
        if (this.findBedtime()) advanced = true;
      }
      const dayMs = msAtDayFraction(1, this.nightStart, this.bedtime, this.evening);
      if (this.carryMs < dayMs) break;
      this.carryMs -= dayMs;
      this.bedtime = undefined;
      busy = true;
      advanceDay(this.state, this.sightTo);
      this.sightTo = 0;
      this.nightStart = nightStartFor(this.state);
      this.evening = eveningOf(this.state);
      advanced = true;
      if (this.awaitingPlayer()) {
        this.speed = 'paused';
        this.carryMs = 0;
      }
    }
    // Gatherers walk, work and carry as the day runs; the stores grow as each load reaches the house.
    let worked = false;
    if (this.speed !== 'paused') {
      worked = this.playWork(this.dayFraction);
      if (!busy) this.lookAhead();
      // Villagers see the ground as they walk it today, not only when the day ends: looked at every `sightStep` of the
      // day, not every frame, each time from where the last look stopped.
      const frac = this.dayFraction;
      if (frac - this.sightTo >= balance.fog.sightStep) {
        if (revealWalkedDay(this.state, this.sightTo, frac)) advanced = true;
        this.sightTo = frac;
      }
      if (noticePlaces(this.state)) advanced = true;
      if (noticeNeighbours(this.state)) advanced = true;
      if (arriveAtPlaces(this.state, frac)) {
        this.speed = 'paused';
        advanced = true;
      }
    }
    if (worked) this.workMs += ms;
    if (advanced || (worked && this.workMs >= WORK_NOTIFY_MS)) {
      this.workMs = 0;
      this.changed();
    }
  }
}
