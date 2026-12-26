import { RedrawQueue } from './redrawQueue';

describe('the houses waiting to be redrawn', () => {
  /** A queue on a clock that each drawing moves on by 10 ms, with 25 ms to spend at a time. */
  const setUp = () => {
    let now = 0;
    const drawn: number[] = [];
    const queue = new RedrawQueue(25, () => now);
    const ask = (id: number, canWait = true) =>
      queue.draw(id, canWait, () => {
        now += 10;
        drawn.push(id);
      });
    return { queue, ask, drawn };
  };

  it('are drawn a few at a time, the rest in the frames after', () => {
    const { queue, ask, drawn } = setUp();
    queue.begin();
    for (let id = 0; id < 8; id++) ask(id);
    expect(drawn).toEqual([0, 1, 2]);
    queue.next();
    expect(drawn).toEqual([0, 1, 2, 3, 4, 5]);
    expect(queue.next()).toBe(true);
    expect(drawn).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(queue.next()).toBe(false);
  });

  it('do not hold up what cannot wait: a building not drawn at all yet', () => {
    const { queue, ask, drawn } = setUp();
    queue.begin();
    for (let id = 0; id < 5; id++) ask(id, false);
    expect(drawn).toHaveLength(5);
  });

  it('are asked for anew each time the village is brought up to date, so none is drawn as it was, or after it is gone', () => {
    const { queue, ask, drawn } = setUp();
    queue.begin();
    for (let id = 0; id < 5; id++) ask(id);
    queue.begin();
    ask(4);
    queue.next();
    expect(drawn).toEqual([0, 1, 2, 4]);
  });
});
