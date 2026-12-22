import { createRng } from '../sim/rng';
import { PALETTE } from './mapPixels';
import { LOOP, drawMotion, drawMountain, drawVillagePiece, PIECES } from './titleSprites';

/** Records what is drawn, as "x,y" -> colour. */
function sheet() {
  const px = new Map<string, string>();
  return { px, set: (x: number, y: number, hex: string) => void px.set(`${x},${y}`, hex) };
}
const ofColour = (px: Map<string, string>, colour: string) =>
  [...px].filter(([, c]) => c === colour).map(([k]) => k.split(',').map(Number));

describe('drawMountain', () => {
  const line = (x: number) => 50 + Math.round(3 * Math.sin(x / 4));

  it('leaves a mountain that stays under the snow line bare', () => {
    const { px, set } = sheet();
    drawMountain(set, createRng(3), { x: 60, base: 100, h: 40 }, line);
    expect(px.size).toBeGreaterThan(200);
    expect(ofColour(px, PALETTE.snow)).toHaveLength(0);
    expect(ofColour(px, PALETTE.snowShade)).toHaveLength(0);
  });

  it('puts snow on a mountain that rises over the line, and only above it', () => {
    const { px, set } = sheet();
    drawMountain(set, createRng(3), { x: 60, base: 100, h: 75 }, line);
    const snow = ofColour(px, PALETTE.snow);
    expect(snow.length).toBeGreaterThan(50);
    for (const [x, y] of snow) expect(y).toBeLessThan(line(x));
  });

  it('gives a higher mountain a deeper cap than a lower one', () => {
    const cap = (h: number) => {
      const { px, set } = sheet();
      drawMountain(set, createRng(3), { x: 60, base: 100, h }, line);
      return ofColour(px, PALETTE.snow).length;
    };
    expect(cap(80)).toBeGreaterThan(cap(62));
  });
});

describe('drawVillagePiece', () => {
  it.each(PIECES)('draws a %s standing on its ground line', (kind) => {
    const { px, set } = sheet();
    drawVillagePiece(set, { kind, x: 100, y: 100 });
    const ys = [...px.keys()].map((k) => Number(k.split(',')[1]));
    expect(Math.max(...ys)).toBe(100);
    expect(px.size).toBeGreaterThan(10);
  });

  it('mirrors a flipped piece about its own middle', () => {
    const a = sheet(), b = sheet();
    drawVillagePiece(a.set, { kind: 'house', x: 100, y: 100 });
    drawVillagePiece(b.set, { kind: 'house', x: 100, y: 100, flip: true });
    expect(b.px.size).toBe(a.px.size);
    for (const [k, c] of a.px) {
      const [x, y] = k.split(',').map(Number);
      expect(b.px.get(`${200 - x},${y}`)).toBe(c);
    }
  });
});

describe('drawMotion', () => {
  const at = (piece: Parameters<typeof drawMotion>[1], step: number) => {
    const { px, set } = sheet();
    drawMotion(set, piece, step);
    return px;
  };

  it('turns the mill sails a little each step and comes round to where it began', () => {
    const mill = { kind: 'mill', x: 100, y: 100 } as const;
    expect(at(mill, 1)).not.toEqual(at(mill, 0));
    expect(at(mill, LOOP)).toEqual(at(mill, 0));
    for (let step = 0; step < LOOP; step++) expect(ofColour(at(mill, step), PALETTE.snow).length).toBeGreaterThan(40);
  });

  it('blows chimney smoke up and to the right from a house facing either way, in a loop', () => {
    for (const flip of [false, true]) {
      const house = { kind: 'house', x: 100, y: 100, flip, smoke: true } as const;
      const chimney = flip ? 94 : 106;
      expect(at(house, 3)).not.toEqual(at(house, 0));
      expect(at(house, LOOP)).toEqual(at(house, 0));
      const spots = Array.from({ length: LOOP }, (_, step) => ofColour(at(house, step), PALETTE.snow)).flat();
      expect(Math.max(...spots.map(([x]) => x)) - chimney).toBeGreaterThan(8);
      expect(chimney - Math.min(...spots.map(([x]) => x))).toBeLessThan(3);
      for (const [, y] of spots) expect(y).toBeLessThan(86);
    }
  });

  it('leaves everything else still', () => {
    expect(at({ kind: 'house', x: 100, y: 100 }, 5).size).toBe(0);
    expect(at({ kind: 'church', x: 100, y: 100 }, 5).size).toBe(0);
  });
});
