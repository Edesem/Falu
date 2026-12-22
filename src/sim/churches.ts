import { BUILDING_KINDS, BUILDING_SPECS, type BuildingKind } from './map';

/** The churches a village can raise, one per denomination of Transylvania (data: `church` in `balance.json`). */
export const CHURCH_KINDS: BuildingKind[] = BUILDING_KINDS.filter((k) => BUILDING_SPECS[k].church);

export const isChurch = (kind: BuildingKind): boolean => !!BUILDING_SPECS[kind].church;

/** The Romanian village churches (Orthodox and Greek Catholic) are log-built; the others have stone walls. */
export const isWoodenChurch = (kind: BuildingKind): boolean => BUILDING_SPECS[kind].church === 'wood';
