import balance from './balance.json';
import type { BuildingKind, BuildingSpec } from './map';

/** Read from the data and not from `map.ts`, which may still be loading when this file is (they import each other in a ring). */
const SPECS = balance.buildings as unknown as Record<BuildingKind, BuildingSpec>;

/** The churches a village can raise, one per denomination of Transylvania (data: `church` in `balance.json`). */
export const CHURCH_KINDS: readonly BuildingKind[] = (Object.keys(SPECS) as BuildingKind[]).filter((k) => SPECS[k].church);

export const isChurch = (kind: BuildingKind): boolean => !!SPECS[kind].church;

/** The Romanian village churches (Orthodox and Greek Catholic) are log-built; the others have stone walls. */
export const isWoodenChurch = (kind: BuildingKind): boolean => SPECS[kind].church === 'wood';
