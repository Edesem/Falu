import { GrassBend, BEND_SIZE, BEND_PER_UNIT } from './grassBend';
import balance from '../sim/balance.json';

const P = balance.grass.part;
/** The push at a world point: direction (x, z) times strength, and the strength itself. */
function at(b: GrassBend, x: number, z: number) {
  const i = Math.floor((x - b.window.x) * BEND_PER_UNIT);
  const j = Math.floor((z - b.window.y) * BEND_PER_UNIT);
  const o = (j * BEND_SIZE + i) * 4;
  const d = b.texture.image.data as Uint8Array;
  return { x: (d[o] - 128) / 127, z: (d[o + 1] - 128) / 127, strength: d[o + 2] / 255 };
}

describe('grass parting round walkers', () => {
  it('pushes the blades away on every side of a walker, and leaves the rest standing', () => {
    const b = new GrassBend();
    b.step(0.016, 50, 40, [{ x: 50, z: 40 }]);
    const r = P.radius * 0.5;
    expect(at(b, 50 + r, 40).x).toBeGreaterThan(0.2);
    expect(at(b, 50 - r, 40).x).toBeLessThan(-0.2);
    expect(at(b, 50, 40 + r).z).toBeGreaterThan(0.2);
    expect(at(b, 50, 40 - r).z).toBeLessThan(-0.2);
    expect(at(b, 50 + P.radius * 1.3, 40).strength).toBe(0);
  });

  it('presses the grass hardest underfoot', () => {
    const b = new GrassBend();
    b.step(0.016, 50, 40, [{ x: 50, z: 40 }]);
    expect(at(b, 50, 40).strength).toBeGreaterThan(0.9);
    expect(at(b, 50 + P.radius * 0.7, 40).strength).toBeLessThan(at(b, 50 + P.radius * 0.2, 40).strength);
  });

  it('closes slowly behind a walker, until it stands again', () => {
    const b = new GrassBend();
    b.step(0.016, 50, 40, [{ x: 50, z: 40 }]);
    b.step(P.recover * 0.3, 50, 40, [{ x: 53, z: 40 }]);
    const soon = at(b, 50, 40).strength;
    expect(soon).toBeGreaterThan(0.3);
    expect(soon).toBeLessThan(0.95);
    for (let i = 0; i < 100; i++) b.step(P.recover * 0.1, 50, 40, []);
    expect(at(b, 50, 40)).toEqual({ x: 0, z: 0, strength: 0 });
  });

  it('leaves no gaps in the trail of a walker who covers ground between two frames', () => {
    const b = new GrassBend();
    b.step(0.016, 50, 40, [{ id: 1, x: 49, z: 40 }]);
    b.step(0.016, 50, 40, [{ id: 1, x: 50, z: 40 }]);
    for (let x = 49; x <= 50; x += 0.1) expect(at(b, x, 40).strength).toBeGreaterThan(0.6);
  });

  it('draws no trail to a walker who was moved far away at once', () => {
    const b = new GrassBend();
    b.step(0.016, 50, 40, [{ id: 1, x: 42, z: 40 }]);
    b.step(0.016, 50, 40, [{ id: 1, x: 56, z: 40 }]);
    expect(at(b, 49, 40).strength).toBe(0);
  });

  it('keeps the trails where they are when the view moves', () => {
    const b = new GrassBend();
    b.step(0.001, 50, 40, [{ x: 50, z: 40 }]);
    b.step(0.001, 56.3, 43.8, []);
    expect(b.window.x).toBeGreaterThan(50 - BEND_SIZE / BEND_PER_UNIT / 2);
    expect(at(b, 50, 40).strength).toBeGreaterThan(0.9);
    b.step(0.001, 500, 400, []);
    expect((b.texture.image.data as Uint8Array).filter((_, i) => i % 4 === 2).every((v) => v === 0)).toBe(true);
  });

  it('uploads nothing while nobody moves', () => {
    const b = new GrassBend();
    b.step(0.016, 50, 40, [{ id: 1, x: 50, z: 40 }]);
    const v = b.texture.version;
    b.step(0.016, 50, 40, [{ id: 1, x: 50, z: 40 }]);
    expect(b.texture.version).toBe(v);
  });

  it('ignores walkers outside its window', () => {
    const b = new GrassBend();
    expect(() => b.step(0.016, 50, 40, [{ x: 500, z: -40 }, { x: 50 + BEND_SIZE / BEND_PER_UNIT / 2, z: 40 }])).not.toThrow();
  });
});
