/**
 * Draws the people of the found neighbouring villages (`sim/neighbourFolk.ts`). They are kept apart from your villagers:
 * out of the group that clicks, orders and the selection box look in, cloaked in their village's colour. They have no names on screen.
 */
import * as THREE from 'three';
import { folkPlace, neighbourFolk, type NeighbourPerson } from '../sim/neighbourFolk';
import { foundLayouts, type VillageLayout } from '../sim/neighbourLayout';
import { neighbourStyle } from '../sim/regionalStyles';
import type { GameState, Neighbour } from '../sim/state';
import { animatePerson, disposePerson, figureScale, makePerson, type Person } from './people';
import { seat } from './terrain';

/** One for each village on the map, by its place in the list. None of them is a colour your villagers dress in. */
export const CLOAKS = ['#2f7f86', '#b5702a', '#73508c', '#5d7a34', '#a5404a', '#3f62a0'];

interface Drawn {
  layout: VillageLayout;
  people: { who: NeighbourPerson; figure: Person }[];
}

export class NeighbourPeople {
  readonly group = new THREE.Group();
  private drawn = new Map<number, Drawn>();

  /** Brings the figures up to date with the villages that have been found. */
  update(s: GameState): void {
    const found = foundLayouts(s);
    const layouts = new Map(found.map((f) => [f.index, f.layout]));
    // A village's layout is made once for what the village is, so another one means other people.
    for (const [index, old] of this.drawn)
      if (layouts.get(index) !== old.layout) {
        for (const { figure } of old.people) {
          this.group.remove(figure);
          disposePerson(figure);
        }
        this.drawn.delete(index);
      }
    for (const { index, neighbour: n, layout } of found) {
      if (this.drawn.has(index)) continue;
      const people = neighbourFolk(s, index).map((who) => ({ who, figure: draw(s, n, who) }));
      this.drawn.set(index, { layout, people });
      for (const { figure } of people) this.group.add(figure);
    }
  }

  /** Puts everyone where they are at a fraction of the day. `t` is real time in seconds. */
  animate(s: GameState, dayFraction: number, t: number, seen: (x: number, z: number) => boolean): void {
    for (const { who, figure } of this.everyone()) {
      const place = folkPlace(s, who, dayFraction);
      figure.visible = !!place && seen(...place.at);
      if (!place || !figure.visible) continue;
      [figure.position.x, figure.position.z] = place.at;
      seat(s.map, figure);
      animatePerson(figure, ...place.at, t, 'rest', place.facing);
    }
  }

  private everyone() {
    return [...this.drawn.values()].flatMap((d) => d.people);
  }
}

function draw(s: GameState, n: Neighbour, p: NeighbourPerson): Person {
  const figure = makePerson(
    { id: p.id, familyId: p.id, name: p.name, sex: p.sex, age: p.age, job: 'idle', skills: {}, ...(p.married && { spouseId: p.id }) },
    n.culture,
    n.culture,
    n.culture === 'hungarian' ? neighbourStyle(s, n) : undefined,
    CLOAKS[p.village % CLOAKS.length],
  );
  figure.scale.setScalar(figureScale(p.age) * figure.userData.size);
  figure.visible = false;
  return figure;
}
