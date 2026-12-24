// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { GOOD_PICTURES, GoodPicture, type PicturedGood } from './goodPictures';
import { PALETTE } from './mapPixels';

const GOODS = Object.keys(GOOD_PICTURES) as PicturedGood[];

describe('pictures of goods', () => {
  it('draws food, wood, cloth and wine on a 12 x 12 grid, which fills the plate', () => {
    expect(GOODS.sort()).toEqual(['cloth', 'food', 'wine', 'wood']);
    for (const good of GOODS) {
      expect(GOOD_PICTURES[good], good).toHaveLength(12);
      for (const row of GOOD_PICTURES[good]) expect(row, good).toHaveLength(12);
    }
  });

  it('paints every pixel that is not empty, in the colours of the map', () => {
    const palette: string[] = Object.values(PALETTE);
    for (const good of GOODS) {
      const { container, unmount } = render(<GoodPicture good={good} />);
      const paths = [...container.querySelectorAll('path')];
      for (const p of paths) expect(palette, good).toContain(p.getAttribute('fill'));
      const painted = paths.reduce((n, p) => n + p.getAttribute('d')!.split('M').length - 1, 0);
      expect(painted, good).toBe(GOOD_PICTURES[good].join('').replaceAll('.', '').length);
      unmount();
    }
  });

  it('is crisp: two screen pixels for each of its own', () => {
    const { container } = render(<GoodPicture good="wine" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges');
    expect(svg.getAttribute('viewBox')).toBe('0 0 12 12');
    expect(svg.getAttribute('width')).toBe('24');
  });
});
