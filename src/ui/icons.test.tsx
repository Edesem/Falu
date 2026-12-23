// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { JOBS } from '../sim/state';
import { ICONS, Icon, type IconName } from './icons';

describe('pixel icons', () => {
  it('draws every icon on the same 9 x 9 pixel grid, in one colour', () => {
    for (const [name, rows] of Object.entries(ICONS)) {
      expect(rows, name).toHaveLength(9);
      for (const row of rows) expect(row, name).toMatch(/^[#.]{9}$/);
      expect(rows.join('').includes('#'), name).toBe(true);
    }
  });

  it('keeps the old icon names, and has the build tools', () => {
    const names: IconName[] = ['build', 'jobs', 'festival', 'village', 'families', 'news', 'knowhow', 'pause', 'play', 'menu', 'idle', 'star', 'stockpile', 'land', 'product', 'pin', 'morning', 'day', 'night', 'down', 'up', 'close', 'plot', 'path', 'plant', 'remove', 'follow', 'child'];
    for (const n of names) expect(ICONS[n]).toBeDefined();
  });

  it('has a different picture for every job', () => {
    for (const job of JOBS) expect(ICONS[job], job).toBeDefined();
    expect(new Set(JOBS.map((job) => ICONS[job].join(''))).size).toBe(JOBS.length);
  });

  it('renders crisp whole pixels: 2 screen pixels per icon pixel at HUD sizes, 3 for big ones', () => {
    const { container, rerender } = render(<Icon name="build" size={16} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges');
    expect(svg.getAttribute('viewBox')).toBe('0 0 9 9');
    expect(svg.getAttribute('width')).toBe('18');
    rerender(<Icon name="build" size={22} />);
    expect(container.querySelector('svg')!.getAttribute('width')).toBe('27');
    rerender(<Icon name="build" size={11} />);
    expect(container.querySelector('svg')!.getAttribute('width')).toBe('9');
  });
});
