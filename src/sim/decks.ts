import type { Building, BridgeDeck, GameMap } from './map';
import { pointInObb, type Pt } from './geom';

/** The finished bridges as the map knows them (`GameMap.bridges`), so that whatever asks only the map finds its way over them. */

type HasDecks = Pick<GameMap, 'bridges'>;

/** Lays a bridge's deck, in place of the one it had. */
export function layDeck(map: HasDecks, b: Pick<Building, 'id' | 'x' | 'y' | 'rot' | 'w' | 'h'>): void {
  const deck: BridgeDeck = { ownerId: b.id, x: b.x, y: b.y, rot: b.rot, w: b.w, h: b.h };
  map.bridges = [...decksWithout(map, b.id), deck];
}

export const decksWithout = (map: HasDecks, buildingId: number): BridgeDeck[] => (map.bridges ?? []).filter((d) => d.ownerId !== buildingId);

/** Whether a point is on the deck of a finished bridge. */
export const onDeck = (map: HasDecks, p: Pt): boolean => (map.bridges ?? []).some((d) => pointInObb(p, d));

/** The bridges on a map and how they lie, for whoever keeps something that hangs on them. */
export const bridgesKey = (map: HasDecks): string => (map.bridges ?? []).map((d) => `${d.ownerId},${d.x},${d.y},${d.rot},${d.w},${d.h}`).join(';');
