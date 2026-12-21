// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { GLYPHS, PixelTitle, glyphCells } from './PixelTitle';

describe('PixelTitle', () => {
  it('spells the word in pixel cells, one glyph per letter with a gap between', () => {
    const cells = glyphCells('FALU');
    const width = ['F', 'A', 'L', 'U'].reduce((w, c) => w + GLYPHS[c][0].length, 0) + 3;
    expect(Math.max(...cells.map(([x]) => x)) + 1).toBe(width);
    // the F's top row is solid
    expect(cells.filter(([, y]) => y === 0).length).toBeGreaterThan(GLYPHS.F[0].length - 1);
  });

  it('refuses a letter it has no glyph for, rather than drawing a gap', () => {
    expect(() => glyphCells('FALQ')).toThrow(/Q/);
  });

  it('draws an outlined, lit pixel word that screen readers skip', () => {
    const { container } = render(<PixelTitle text="FALU" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges');
    const fills = new Set([...svg.querySelectorAll('rect')].map((r) => r.getAttribute('class')));
    expect(fills).toEqual(new Set(['ink', 'fill', 'lit', 'shade']));
  });
});
