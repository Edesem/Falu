import { familyOf, type Family, type GameState, type Villager } from './state';

export function fullName(state: GameState, v: Villager): string {
  const f = familyOf(state, v);
  return f.culture === 'hungarian' ? `${f.surname} ${v.name}` : `${v.name} ${f.surname}`;
}

export function familyName(f: Family): string {
  return `the ${f.surname} family`;
}
