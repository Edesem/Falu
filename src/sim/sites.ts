/**
 * Everything the builders have to raise: unfinished buildings and house plots that are only marked out. A plot and a
 * building share their ids' counter, so a build order names either by id.
 */
import { pointInObb } from './geom';
import type { Building, Plot } from './map';
import type { GameState } from './state';

/** A house plot that is marked out and not built yet. */
export type PlotSite = Plot & { required: number; progress: number };
export type Site = Building | PlotSite;

type World = Pick<GameState, 'buildings' | 'plots'>;

export const plotUnbuilt = (p: Plot): p is PlotSite => p.required !== undefined;

export const isBuilding = (site: Building | Plot): site is Building => 'kind' in site;

export const siteDone = (site: Building | Plot): boolean => (isBuilding(site) ? site.done : !plotUnbuilt(site));

/** The unfinished sites, oldest first: the order builders work them in. */
export function openSites(s: World): Site[] {
  return [...s.buildings.filter((b) => !b.done), ...s.plots.filter(plotUnbuilt)].sort((a, b) => a.id - b.id);
}

/** The building or plot with this id, finished or not. */
export const findSite = (s: World, id: number): Building | Plot | undefined => s.buildings.find((b) => b.id === id) ?? s.plots.find((p) => p.id === id);

/** The unbuilt plot under a ground point, for ordering a villager to it. */
export const plotSiteAt = (s: World, x: number, y: number): PlotSite | undefined => s.plots.filter(plotUnbuilt).find((p) => pointInObb([x, y], p));
