import { constructionStage, type Stage } from './building';
import { openSites } from './sites';
import { WORK_DAY } from './orders';
import type { Building } from './map';
import type { GameState } from './state';

/**
 * Why a site is, or is not, going up:
 * - `working`: someone is on it (and it is the working day);
 * - `needsBuilder`: nobody has the builder job and nobody was sent here;
 * - `queued`: builders exist but are finishing an older site first;
 * - `paving`: every builder is out laying a path first;
 * - `homeForNight`: the working day is over, work resumes at dawn;
 * - `done`: nothing left to build.
 */
export type SiteState = 'working' | 'needsBuilder' | 'queued' | 'paving' | 'homeForNight' | 'done';

export interface SiteStatus {
  /** How much is built, 0..1. */
  fraction: number;
  /** The same as a whole percent, rounded down so a site never reads 100% before it is finished. */
  percent: number;
  stage: Stage;
  /** How many villagers are on this site. */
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
  const sent = s.villagers.filter((v) => v.task?.type === 'build' && v.task.buildingId === b.id).length;
  const isFirst = openSites(s)[0] === b;
  const jobBuilders = s.villagers.filter((v) => v.job === 'builder').length;
  // Builders out paving a path are not on any site.
  const crew = sent + (isFirst ? s.villagers.filter((v) => v.job === 'builder' && !v.paving).length : 0);
  let state: SiteState;
  if (crew > 0) state = dayFraction >= WORK_DAY.leaveWork ? 'homeForNight' : 'working';
  else if (jobBuilders === 0) state = 'needsBuilder';
  else state = s.villagers.every((v) => v.job !== 'builder' || v.paving) ? 'paving' : 'queued';
  return { fraction, percent, stage, crew, state };
}
