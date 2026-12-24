import { boxRect, idsInRect, selectionOf, startsBoxDrag } from './boxSelect';

describe('drag-box selection', () => {
  it('a dragged box is the same whichever corner the drag starts from', () => {
    expect(boxRect({ x: 50, y: 40 }, { x: 10, y: 90 })).toEqual({ left: 10, top: 40, right: 50, bottom: 90 });
  });

  it('collects the villagers on screen inside the box, edges included, and nothing else', () => {
    const rect = { left: 10, top: 10, right: 100, bottom: 100 };
    const people = [
      { id: 1, x: 50, y: 50 },
      { id: 2, x: 10, y: 100 },
      { id: 3, x: 101, y: 50 },
      { id: 4, x: 50, y: 9 },
    ];
    expect(idsInRect(people, rect)).toEqual([1, 2]);
  });

  it('one villager is a plain villager selection, several a group, none clears it', () => {
    expect(selectionOf([])).toBeNull();
    expect(selectionOf([7])).toEqual({ type: 'villager', id: 7 });
    expect(selectionOf([7, 8])).toEqual({ type: 'villagers', ids: [7, 8] });
  });

  it('a left mouse drag with no tool in hand starts a box once it passes the click slop', () => {
    const down = { x: 10, y: 10 };
    expect(startsBoxDrag(down, { x: 30, y: 10 }, 0, false, 'mouse')).toBe(true);
    expect(startsBoxDrag(down, { x: 12, y: 11 }, 0, false, 'mouse')).toBe(false);
    expect(startsBoxDrag(down, { x: 30, y: 10 }, 0, true, 'mouse')).toBe(false);
    expect(startsBoxDrag(down, { x: 30, y: 10 }, 2, false, 'mouse')).toBe(false);
    // Fingers keep dragging the map.
    expect(startsBoxDrag(down, { x: 30, y: 10 }, 0, false, 'touch')).toBe(false);
    expect(startsBoxDrag(null, { x: 30, y: 10 }, 0, false, 'mouse')).toBe(false);
  });

  it('never starts a box from a press on a villager, even once their drag is given up', () => {
    expect(startsBoxDrag({ x: 10, y: 10, onVillager: true }, { x: 30, y: 10 }, 0, false, 'mouse')).toBe(false);
  });
});
