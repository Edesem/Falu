/**
 * Draws the people of the found neighbouring villages (`sim/neighbourFolk.ts`). They are kept apart from your villagers:
 * out of the group that clicks, orders and the selection box look in, cloaked in their village's colour, and named with it.
 */
import * as THREE from 'three';
import { folkPlace, neighbourFolk, type NeighbourPerson } from '../sim/neighbourFolk';
import { foundLayouts, type VillageLayout } from '../sim/neighbourLayout';
import { neighbourStyle } from '../sim/regionalStyles';
import type { GameState, Neighbour } from '../sim/state';
import type { NameSpot } from './nameSprites';
import { animatePerson, disposePerson, figureScale, makePerson, type Person } from './people';
import { ADULT_HEIGHT } from './scale';
import { seat } from './terrain';

/** One for each village on the map, by its place in the list. None of them is a colour your villagers dress in. */
export const CLOAKS = ['#2f7f86', '#b5702a', '#73508c', '#5d7a34', '#a5404a', '#3f62a0'];

interface Drawn {
  layout: VillageLayout;
  people: { who: NeighbourPerson; name: string; figure: Person }[];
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
      const people = neighbourFolk(s, index).map((who) => ({ who, name: `${who.name} of ${n.name.replace(/^The /, 'the ')}`, figure: draw(s, n, who) }));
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

  /** A label for everyone who can be seen, standing over their head. */
  names(): NameSpot[] {
    return this.everyone().flatMap(({ who, name, figure }) =>
      figure.visible ? [{ id: who.id, text: name, x: figure.position.x, y: figure.position.y + ADULT_HEIGHT * 1.4, z: figure.position.z }] : [],
    );
  }

  /** The name of whoever the ray meets first, or null. */
  nameUnder(ray: THREE.Raycaster): string | null {
    const [hit] = ray.intersectObjects(this.group.children.filter((c) => c.visible), true);
    if (!hit) return null;
    let o = hit.object;
    while (o.parent && o.parent !== this.group) o = o.parent;
    return this.everyone().find((p) => p.figure === o)?.name ?? null;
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
