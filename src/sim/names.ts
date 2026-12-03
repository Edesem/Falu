import { familyOf, type Family, type GameState, type Villager } from './state';

export function fullName(state: GameState, v: Villager): string {
  const f = familyOf(state, v);
  return f.culture === 'hungarian' ? `${f.surname} ${v.name}` : `${v.name} ${f.surname}`;
}

export function familyName(f: Family): string {
  return `the ${f.surname} family`;
}

/** Women's given names used by the families data and the starting village. */
export const WOMEN = new Set([
  'Erzsébet', 'Katalin', 'Mária', 'Anna', 'Zsófia', 'Julianna', 'Ilona',
  'Maria', 'Ana', 'Elena', 'Ioana', 'Floare', 'Paraschiva',
  'Katharina', 'Sara', 'Agnetha', 'Margaretha',
  'Rozália', 'Terézia', 'Margit', 'Júlia',
]);

/** Men's given names used by the families data and the starting village. */
export const MEN = new Set([
  'János', 'István', 'Péter', 'Ferenc', 'József', 'Mihály', 'András', 'Márton',
  'Ion', 'Gheorghe', 'Vasile', 'Nicolae', 'Petru', 'Toader',
  'Johann', 'Michael', 'Georg', 'Martin', 'Andreas', 'Thomas',
  'Gyula', 'Sándor', 'Lajos', 'Károly', 'Béla',
]);

export function isWoman(name: string): boolean {
  return WOMEN.has(name);
}

export function sexOf(v: { name: string; sex?: 'f' | 'm' }): 'f' | 'm' {
  return v.sex ?? (WOMEN.has(v.name) ? 'f' : 'm');
}
