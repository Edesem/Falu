import type { BuildingKind } from '../sim/map';

/** One thing in the build bar: a building to place, or one of the map tools. */
export type BuildEntry = { type: 'building'; kind: BuildingKind } | { type: 'plot' | 'path' | 'plant' | 'remove' };

export interface BuildCategory {
  id: string;
  label: string;
  entries: BuildEntry[];
}

const b = (kind: BuildingKind): BuildEntry => ({ type: 'building', kind });

/**
 * How the build bar is organised. Every building kind goes in exactly one group (a test checks it),
 * so a new building only needs adding here to show up in the menu.
 */
export const BUILD_CATEGORIES: BuildCategory[] = [
  { id: 'homes', label: 'Homes', entries: [{ type: 'plot' }, b('house')] },
  {
    id: 'jobs',
    label: 'Jobs',
    entries: [b('field'), b('woodcutterHut'), b('reedBed'), b('clayPit'), b('quarry'), b('gatherersHut'), b('spinningHouse'), b('mill'), b('bakery'), b('goosePen'), b('cowshed'), b('dairy'), b('saltWorks'), b('fishPond'), b('carverWorkshop'), b('orchard'), b('still'), b('vineyard'), b('pressHouse'), b('sheepfold'), b('embroideryWorkshop')],
  },
  { id: 'village', label: 'Village', entries: [b('storehouse'), b('green'), b('well'), b('waysideCross'), b('bench'), b('flowerBed'), b('fence'), b('noticeBoard'), b('maypole'), b('villageSign')] },
  { id: 'churches', label: 'Churches', entries: [b('catholicChurch'), b('reformedChurch'), b('unitarianChurch'), b('lutheranChurch'), b('orthodoxChurch'), b('greekCatholicChurch')] },
  { id: 'land', label: 'Land', entries: [{ type: 'path' }, b('bridge'), { type: 'plant' }, { type: 'remove' }] },
];

export function allBuildEntries(): BuildEntry[] {
  return BUILD_CATEGORIES.flatMap((c) => c.entries);
}
