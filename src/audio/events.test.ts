import { addBuilding } from '../sim/building';
import { drawPath } from '../sim/paths';
import { unlockAll } from '../sim/unlocks';
import { type GameState } from '../sim/state';
/** These tests draw paths and sites anywhere on the map, so the fog is lifted. */
import { createOpenInitialState as createInitialState } from '../sim/testing/openMap';
import { soundEventsBetween, takeSnapshot } from './events';

function changed(mutate: (s: GameState) => void) {
  const state = createInitialState();
  const before = takeSnapshot(state);
  mutate(state);
  return soundEventsBetween(before, takeSnapshot(state));
}

describe('sound events from game changes', () => {
  it('is silent when nothing changed', () => {
    expect(changed(() => {})).toEqual([]);
  });

  it('earning Renown is a small cue, and spending or no change is silent', () => {
    expect(changed((s) => void (s.renown += 5))).toEqual(['renown']);
    expect(changed(() => {})).toEqual([]);
  });

  it('plays a sting for each tier card as it comes up, not one for the whole day', () => {
    const s = createInitialState(1);
    const before = takeSnapshot(s);
    s.progression.tier = 2;
    s.progression.promoted = [1, 2];
    const first = takeSnapshot(s);
    expect(soundEventsBetween(before, first)).toEqual(['tierUp']);
    s.progression.promoted = [2];
    const second = takeSnapshot(s);
    expect(soundEventsBetween(first, second)).toEqual(['tierUp']);
    s.progression.promoted = undefined;
    expect(soundEventsBetween(second, takeSnapshot(s))).toEqual([]);
  });

  it('a tier raised with no card (the dev menu) is silent', () => {
    expect(changed((s) => { s.progression.tier = 3; })).toEqual([]);
  });

  it('reaching a tier is the sting, not the small Renown cue it comes with', () => {
    expect(changed((s) => { s.progression.tier = 1; s.progression.promoted = [1]; s.renown += 5; })).toEqual(['tierUp']);
    expect(changed((s) => { s.progression.tier = 0; })).toEqual([]);
  });

  it('a new building site or path is a placement', () => {
    expect(changed((s) => addBuilding(s, 'field', { x: 20.5, y: 20.5, rot: 0 }))).toEqual(['placed']);
    expect(changed((s) => {
      unlockAll(s);
      s.nodes = []; // the seed's stones and bushes may lie on this line, and so may its water
      s.map.streams = [];
      drawPath(s, [[22.5, 13.5], [25.5, 13.5]]);
    })).toEqual(['placed']);
  });

  it('redrawing a path with as many control points as the one removed is still a placement', () => {
    const state = createInitialState();
    unlockAll(state);
    state.nodes = [];
    drawPath(state, [[22.5, 13.5], [25.5, 13.5]]);
    const before = takeSnapshot(state);
    state.map.paths = [];
    drawPath(state, [[22.5, 15.5], [25.5, 15.5]]);
    expect(soundEventsBetween(before, takeSnapshot(state))).toEqual(['placed']);
  });

  it('cancelling a site and placing another between two snapshots is still a placement', () => {
    const state = createInitialState();
    addBuilding(state, 'field', { x: 20.5, y: 20.5, rot: 0 });
    const before = takeSnapshot(state);
    state.buildings.pop();
    addBuilding(state, 'field', { x: 30.5, y: 20.5, rot: 0 });
    expect(soundEventsBetween(before, takeSnapshot(state))).toEqual(['placed']);
  });

  it('removing a path is silent', () => {
    const state = createInitialState();
    unlockAll(state);
    state.nodes = [];
    drawPath(state, [[22.5, 13.5], [25.5, 13.5]]);
    const before = takeSnapshot(state);
    state.map.paths = [];
    expect(soundEventsBetween(before, takeSnapshot(state))).toEqual([]);
  });

  it('a site that finishes is a completed building', () => {
    const state = createInitialState();
    const site = addBuilding(state, 'field', { x: 20.5, y: 20.5, rot: 0 });
    const before = takeSnapshot(state);
    site.done = true;
    expect(soundEventsBetween(before, takeSnapshot(state))).toEqual(['built']);
  });

  it('families joining and leaving', () => {
    expect(
      changed((s) => s.families.push({ ...s.families[0], id: 999 })),
    ).toEqual(['familyJoined']);
    expect(changed((s) => (s.families[0].leftOnDay = s.day))).toEqual(['familyLeft']);
  });

  it('a new season, market day, festival result and decision each have a cue', () => {
    expect(
      changed((s) => {
        s.summary = { year: 1, season: 'summer', food: 0, wood: 0, stone: 0, people: 0, peopleChange: 0, next: '', story: '' };
      }),
    ).toEqual(['season']);
    expect(changed((s) => (s.market = { open: true, day: 0 } as GameState['market']))).toEqual(['market']);
    expect(
      changed((s) => (s.festival.result = { held: true, score: 120, problems: [], parts: { feast: 1, music: 1, houses: 1 } })),
    ).toEqual(['festival']);
    expect(
      changed((s) => s.decisions.push({ id: 1, type: 'comingOfAge', villagerId: 1, wish: 'smith' })),
    ).toEqual(['decision']);
  });

  it('the Christmas carolling plays its own carol', () => {
    expect(
      changed((s) => (s.festival.result = { held: true, score: 90, problems: [], parts: { feast: 1, music: 1, houses: 1 }, id: 'carolling' })),
    ).toEqual(['carol']);
  });

  it('a second festival held while the first result card is unread is still heard, as itself', () => {
    const state = createInitialState();
    const held = (id: string) => ({ held: true, score: 90, problems: [], parts: { feast: 1, music: 1, houses: 1 }, id });
    state.festival.result = held('easter');
    const before = takeSnapshot(state);
    state.festival.result = held('orthodoxEaster');
    const after = takeSnapshot(state);
    expect(soundEventsBetween(before, after)).toEqual(['festival']);
    expect(after.festivalId).toBe('orthodoxEaster');
  });

  it('a festival that could not be held sounds different from one that was', () => {
    expect(
      changed((s) => (s.festival.result = { held: false, score: 0, problems: ['x'], parts: { feast: 0, music: 0, houses: 0 } })),
    ).toEqual(['festivalCancelled']);
  });
});

describe('event card cue', () => {
  it('one card answered and another opened in the same change has a cue', () => {
    const s = createInitialState();
    s.events.pending = { id: 'pedlar-seed', day: 0 };
    const a = takeSnapshot(s);
    s.events.pending = { id: 'wedding-feast', day: 0 };
    expect(soundEventsBetween(a, takeSnapshot(s))).toContain('event');
    expect(soundEventsBetween(takeSnapshot(s), takeSnapshot(s))).not.toContain('event');
  });

  it('a new pending event has a cue', () => {
    const a = takeSnapshot(createInitialState());
    const s = createInitialState();
    s.events.pending = { id: 'pedlar-seed', day: 0 };
    expect(soundEventsBetween(a, takeSnapshot(s))).toContain('event');
  });
});
