// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PixelMeter } from './PixelMeter';

afterEach(cleanup);

const fill = () => (screen.getByRole('progressbar').firstElementChild as HTMLElement).style.width;

describe('PixelMeter', () => {
  it('fills its track by the share done, and writes the numbers beside it', () => {
    const { container } = render(<PixelMeter label="Families" have={1} need={4} />);
    const bar = screen.getByRole('progressbar', { name: 'Families' });
    expect(bar.getAttribute('aria-valuenow')).toBe('1');
    expect(bar.getAttribute('aria-valuemax')).toBe('4');
    expect(bar.getAttribute('aria-valuetext')).toBe('1/4');
    expect(fill()).toBe('25%');
    expect(container.textContent).toBe('1/4');
  });

  it('never runs past its frame, and survives a need of nothing', () => {
    const { rerender } = render(<PixelMeter label="x" have={9} need={4} />);
    expect(fill()).toBe('100%');
    rerender(<PixelMeter label="x" have={0} need={0} />);
    expect(fill()).toBe('0%');
  });

  it('writes other words for the value when given them', () => {
    const { container } = render(<PixelMeter label="x" have={67} need={100} value="67%" />);
    expect(container.textContent).toBe('67%');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('67%');
  });
});
