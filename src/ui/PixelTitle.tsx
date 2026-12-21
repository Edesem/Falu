import { PALETTE } from './mapPixels';

/** Bold 6 x 8 pixel letters with two-pixel strokes, for titles drawn like the map's red circles. */
export const GLYPHS: Record<string, string[]> = {
  F: ['######', '######', '##....', '#####.', '#####.', '##....', '##....', '##....'],
  A: ['.####.', '######', '##..##', '##..##', '######', '######', '##..##', '##..##'],
  L: ['##....', '##....', '##....', '##....', '##....', '##....', '######', '######'],
  U: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '######', '.####.'],
};

const GLYPH_H = 8;

/** The filled cells of a word, left to right with one empty column between letters. */
export function glyphCells(text: string): [number, number][] {
  const cells: [number, number][] = [];
  let x0 = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) throw new Error(`No pixel glyph for "${ch}"`);
    g.forEach((row, y) => [...row].forEach((c, x) => c === '#' && cells.push([x0 + x, y])));
    x0 += g[0].length + 1;
  }
  return cells;
}

type Part = 'ink' | 'fill' | 'lit' | 'shade';
const COLOUR: Record<Part, string> = { ink: PALETTE.ink, fill: PALETTE.red, lit: PALETTE.redHighlight, shade: PALETTE.mountainShadow };

/**
 * A word in big pixel letters: red strokes lit along their tops and shaded along their bottoms, in a one-pixel ink
 * outline, like the location circles on the map. Decorative: the heading around it carries the text.
 */
export function PixelTitle({ text, className }: { text: string; className?: string }) {
  const fill = new Set(glyphCells(text).map(([x, y]) => `${x + 1},${y + 1}`));
  const w = [...text].reduce((s, c) => s + GLYPHS[c][0].length, 0) + text.length - 1 + 2;
  const h = GLYPH_H + 2;
  const has = (x: number, y: number) => fill.has(`${x},${y}`);
  const rects: { x: number; y: number; part: Part }[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (has(x, y)) rects.push({ x, y, part: !has(x, y - 1) ? 'lit' : !has(x, y + 1) ? 'shade' : 'fill' });
      else if ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => has(x + dx, y + dy)))) rects.push({ x, y, part: 'ink' });
    }
  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" aria-hidden="true">
      {rects.map(({ x, y, part }) => (
        <rect key={`${x},${y}`} className={part} x={x} y={y} width={1} height={1} fill={COLOUR[part]} />
      ))}
    </svg>
  );
}
