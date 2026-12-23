import { leaveWorkOn } from './dayHours';
import { constructionStage, type Stage } from './building';
import { openSites } from './sites';
import { builderOnSite, onBuildSite } from './orders';
import type { Building } from './map';
import type { GameState } from './state';

/**
 * Why a site is, or is not, going up:
 * - `working`: someone is on it (and it is the working day);
 * - `onTheWay`: someone is coming, but nobody has reached it yet, so it does not rise;
 * - `needsBuilder`: nobody has the builder job and nobody was sent here;
 * - `queued`: builders exist but are finishing an older site first;
 * - `paving`: every builder is out laying a path first;
 * - `homeForNight`: the working day is over, work resumes at dawn;
 * - `done`: nothing left to build.
 */
export type SiteState = 'working' | 'onTheWay' | 'needsBuilder' | 'queued' | 'paving' | 'homeForNight' | 'done';

export interface SiteStatus {
  /** How much is built, 0..1. */
  fraction: number;
  /** The same as a whole percent, rounded down so a site never reads 100% before it is finished. */
  percent: number;
  stage: Stage;
  /** How many villagers are on this site, or on the way to it when the state is `onTheWay`. */
  crew: number;
  state: SiteState;
}

/**
 * What a construction site looks like to the player right now. Builders with the job work the oldest open site first
 * (`applyBuilderWork`); a villager sent here by order works this one only.
 */
export function siteStatus(s: GameState, b: Building, dayFraction: number): SiteStatus {
  const fraction = b.done ? 1 : Math.max(0, Math.min(1, b.progress / b.required));
  const percent = b.done ? 100 : Math.min(99, Math.floor(fraction * 100 + 1e-9));
  const stage = constructionStage(b);
  if (b.done) return { fraction, percent, stage, crew: 0, state: 'done' };
  const sent = s.villagers.filter((v) => v.task?.type === 'build' && v.task.buildingId === b.id);
  const isFirst = openSites(s)[0] === b;
  const jobBuilders = s.villagers.filter((v) => v.job === 'builder').length;
  // Builders out paving a path are not on any site.
  const assigned = [...sent, ...(isFirst ? s.villagers.filter((v) => v.job === 'builder' && !v.paving) : [])];
  const night = dayFraction >= leaveWorkOn(s.day);
  const there = night ? 0 : assigned.filter((v) => (v.task?.type === 'build' ? onBuildSite(s, v, v.task, b, dayFraction) : builderOnSite(s, v, b, dayFraction))).length;
  const crew = there || assigned.length;
  let state: SiteState;
  if (crew > 0) state = night ? 'homeForNight' : there > 0 ? 'working' : 'onTheWay';
  else if (jobBuilders === 0) state = 'needsBuilder';
  else if (s.villagers.some((v) => v.job === 'builder' && !v.paving)) state = 'queued';
  else state = night ? 'homeForNight' : 'paving';
  return { fraction, percent, stage, crew, state };
}
