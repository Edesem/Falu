import { addBuilding } from '../building';
import balance from '../balance.json';
import { festivalById, holdFestival, prepareFestival } from '../festival';
import { createFullVillage, type GameState, type Villager } from '../state';

export const SZURET_DAY = balance.daysPerSeason * 2 + festivalById('szuret').day - 1;

type Buy = 'parade' | 'none';

/** The szüret evening in a village with a green; `houses` are the spots of its occupied houses. */
export function szuretVillage(buy: Buy, houses: [number, number][] = [[20, 14], [20, 18]], people = 8): GameState {
  const s = createFullVillage();
  s.buildings = s.buildings.filter((b) => b.kind === 'villageHall');
  s.nodes = [];
  s.map.paths = [];
  s.villagers = [];
  addBuilding(s, 'green', { x: 14, y: 14, rot: 0 }, { done: true });
  addBuilding(s, 'vineyard', { x: 4, y: 40, rot: 0 }, { done: true });
  houses.forEach(([x, y], i) => {
    addBuilding(s, 'house', { x, y, rot: 0 }, { done: true });
    s.buildings[s.buildings.length - 1].familyId = s.families[i % s.families.length].id;
  });
  for (let i = 0; i < people; i++) {
    s.villagers.push({ id: 9000 + i, familyId: s.families[0].id, name: `P${i}`, age: i % 3 === 0 ? 20 : 60, sex: 'f', job: i === 0 ? 'musician' : 'idle', skills: {} } as Villager);
  }
  s.resources.wood = 500;
  s.resources.food = 100;
  s.festival.feast = 100;
  if (buy === 'parade') {
    s.festival.next = { id: 'szuret', day: SZURET_DAY + 1 };
    s.day = SZURET_DAY - 1;
    const refused = prepareFestival(s, 'szuret', 'parade');
    if (refused) throw new Error(refused);
  }
  s.day = SZURET_DAY;
  holdFestival(s, 'szuret');
  if (!s.festival.result?.held) throw new Error(`the szüret was not held: ${s.festival.result?.problems.join(', ')}`);
  return s;
}
