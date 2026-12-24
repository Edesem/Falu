import { NODES, nodeById } from '../sim/progression';
import { createInitialState, type GameState } from '../sim/state';
import { lockAll } from '../sim/unlocks';
import { BUILDING_KINDS } from '../sim/map';
import { ICONS } from './icons';
import { KIND_ICONS } from './BuildMenu';
import { NODE_ICONS, branchNodes, followsTile, gridStep, leadsTo, learnNow, nodeGives, nodeStatus, suggestedPick, waitingForRenown } from './knowHowNodes';

function village(edit: (s: GameState) => void = () => {}): GameState {
  const s = createInitialState(1);
  lockAll(s);
  s.progression.tier = 0;
  s.renown = 0;
  s.built = {};
  s.gathered = {};
  edit(s);
  return s;
}
const status = (s: GameState, id: string) => nodeStatus(s, nodeById(id));

describe('where a skill stands, in one icon and a few words', () => {
  it('counts the deed that is not done yet', () => {
    expect(status(village((s) => (s.gathered.wood = 32)), 'woodcutterHut')).toEqual({ kind: 'todo', icon: 'build', word: 'To do: 32/50' });
  });

  it('can be learned once the deed is done and the Renown is there, with the price', () => {
    const s = village((v) => { v.gathered.wood = 50; v.renown = 2; v.built.house = 1; });
    expect(status(s, 'woodcutterHut')).toEqual({ kind: 'ready', icon: 'star', word: 'Learn: 2' });
    expect(status(s, 'clayPit').word).toBe('Learn: free');
  });

  it('says how much Renown it needs when the deed is done but the village has too little', () => {
    expect(status(village((s) => { s.gathered.wood = 50; s.renown = 1; }), 'woodcutterHut')).toEqual({ kind: 'poor', icon: 'starEmpty', word: 'Renown: 1/2' });
  });

  it('names the skill to learn first', () => {
    const s = village((v) => { v.progression.tier = 2; v.built.cowshed = 1; });
    expect(status(s, 'dairy')).toEqual({ kind: 'after', icon: 'after', word: 'After Cowshed' });
    expect(status(s, 'embroidery').word).toBe('After 2 others');
    // Without the English in brackets: it would not fit the tile.
    s.progression.taken = ['sheepfold'];
    expect(status(s, 'embroidery').word).toBe('After Fonó');
  });

  it('tells learned and not possible yet apart', () => {
    const s = village((v) => v.progression.taken.push('quarry'));
    expect(status(s, 'quarry')).toEqual({ kind: 'learned', icon: 'check', word: 'Learned' });
    expect(status(s, 'dryingRack')).toEqual({ kind: 'later', icon: 'later', word: 'Not possible yet' });
  });

  it('gives every kind its own icon, so colour is never the only difference', () => {
    const s = village((v) => {
      v.progression.tier = 2; v.renown = 2; v.progression.taken = ['quarry'];
      v.built = { house: 3, cowshed: 1 };
    });
    const seen = new Map(NODES.filter((n) => n.tier <= 2).map((n) => nodeStatus(s, n)).map((x) => [x.kind, x.icon]));
    expect(seen.size).toBe(6);
    expect(new Set(seen.values()).size).toBe(6);
  });
});

describe('what can be learned now', () => {
  const s = village((v) => { v.gathered = { wood: 50, stone: 30 }; v.built.house = 1; v.renown = 1; });
  it('is what the village can pay for', () => {
    expect(learnNow(s).map((n) => n.id).sort()).toEqual(['clayPit', 'reedBed', 'streets']);
  });
  it('leaves what waits only for Renown apart', () => {
    expect(waitingForRenown(s).map((n) => n.id).sort()).toEqual(['green', 'quarry', 'storehouse', 'woodcutterHut']);
  });
});

describe('what the menu opens on', () => {
  it('is a skill that can be learned now', () => {
    expect(suggestedPick(village((s) => (s.built.house = 1)))).toBe('clayPit');
  });
  it('else one that waits for Renown', () => {
    expect(suggestedPick(village((s) => (s.gathered.stone = 30)))).toBe('quarry');
  });
  it('else the one whose deed is nearest done', () => {
    expect(suggestedPick(village((s) => (s.gathered = { wood: 10, stone: 20 })))).toBe('quarry');
  });
  it('else the next stage of the village, or its last one', () => {
    const all = (tier: number) => village((s) => { s.progression.tier = tier; s.progression.taken = NODES.filter((n) => !n.later).map((n) => n.id); });
    expect(suggestedPick(all(1))).toBe('stage-2');
    expect(suggestedPick(all(3))).toBe('stage-3');
  });
});

describe('the order of a branch', () => {
  it('puts a skill right after the one it needs, and what is not possible yet last', () => {
    const s = village((v) => (v.progression.tier = 2));
    const ids = branchNodes(s, 'fields').map((n) => n.id);
    expect(ids.indexOf('dairy')).toBe(ids.indexOf('cowshed') + 1);
    expect(ids.indexOf('bakery')).toBe(ids.indexOf('mill') + 1);
    expect(ids.slice(-3).sort()).toEqual(['dryingRack', 'fishPond', 'kitchenGarden']);
  });
  it('leaves out the stages the village has not reached', () => {
    expect(branchNodes(village(), 'crafts')).toEqual([]);
    expect(branchNodes(village((s) => (s.progression.tier = 1)), 'crafts').map((n) => n.id)).not.toContain('embroidery');
  });
  it('marks a skill that follows the tile before it', () => {
    const list = branchNodes(village((s) => (s.progression.tier = 2)), 'fields');
    expect(list.filter((_, i) => followsTile(list, i)).map((n) => n.id)).toEqual(['dairy', 'pressHouse', 'bakery']);
  });
  it('knows what a skill leads to, among the stages reached', () => {
    expect(leadsTo(village((s) => (s.progression.tier = 1)), 'cowshed')).toEqual([]);
    expect(leadsTo(village((s) => (s.progression.tier = 2)), 'cowshed').map((n) => n.id)).toEqual(['dairy']);
  });
});

describe('what a skill gives', () => {
  const texts = (id: string) => nodeGives(nodeById(id)).map((g) => g.text);
  it('names buildings, jobs, house upgrades and rules in plain words', () => {
    expect(texts('cowshed')).toEqual(['Build: Cowshed', 'New job: Milker']);
    expect(texts('streets')).toEqual(['Draw new paths']);
    expect(texts('roofTypes')).toEqual(['For houses: Shingle roof', 'For houses: Thatched roof']);
    expect(texts('dryingRack')).toEqual(['Food spoils 20% slower']);
    expect(texts('churches')).toHaveLength(6);
  });
  it('has something to say for every skill that can be learned', () => {
    for (const n of NODES.filter((x) => !x.later)) expect(nodeGives(n).length, n.id).toBeGreaterThan(0);
  });
});

describe('pixel pictures instead of emoji', () => {
  it('has a different icon for every skill', () => {
    for (const n of NODES) expect(ICONS[NODE_ICONS[n.id]], n.id).toBeDefined();
    expect(new Set(NODES.map((n) => NODE_ICONS[n.id])).size).toBe(NODES.length);
  });
  it('has one for every kind of building, for the Build menu', () => {
    for (const k of BUILDING_KINDS) expect(ICONS[KIND_ICONS[k]], k).toBeDefined();
  });
});

describe('moving between tiles with the arrow keys', () => {
  // Three to a row, then two; a new branch starts a new row.
  const at = [[0, 0], [100, 0], [200, 0], [0, 50], [100, 50]].map(([left, top]) => ({ left, top }));
  it('goes along the row and on to the next one', () => {
    expect(gridStep(at, 1, 'ArrowRight')).toBe(2);
    expect(gridStep(at, 2, 'ArrowRight')).toBe(3);
    expect(gridStep(at, 0, 'ArrowLeft')).toBe(0);
    expect(gridStep(at, 4, 'ArrowRight')).toBe(4);
  });
  it('goes up and down to the nearest tile of the next row', () => {
    expect(gridStep(at, 1, 'ArrowDown')).toBe(4);
    expect(gridStep(at, 2, 'ArrowDown')).toBe(4);
    expect(gridStep(at, 3, 'ArrowUp')).toBe(0);
    expect(gridStep(at, 0, 'ArrowUp')).toBe(0);
    expect(gridStep(at, 4, 'ArrowDown')).toBe(4);
  });
  it('counts the picked tile, which sits a pixel lower, as part of its row', () => {
    const sunk = at.map((t, i) => (i === 1 ? { ...t, top: t.top + 3 } : t));
    expect(gridStep(sunk, 1, 'ArrowUp')).toBe(1);
    expect(gridStep(sunk, 0, 'ArrowDown')).toBe(3);
    expect(gridStep(sunk, 4, 'ArrowUp')).toBe(1);
  });
  it('goes to the ends with Home and End, and leaves other keys alone', () => {
    expect(gridStep(at, 2, 'Home')).toBe(0);
    expect(gridStep(at, 2, 'End')).toBe(4);
    expect(gridStep(at, 2, 'a')).toBeNull();
  });
});
