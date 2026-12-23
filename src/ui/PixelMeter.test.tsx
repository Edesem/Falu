// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { PixelMeter } from './PixelMeter';

afterEach(cleanup);
const fill = () => document.querySelector<HTMLElement>('.pixel-meter-fill')!;

describe('the pixel progress meter', () => {
  it('fills as far as the work has got and writes the value beside it', () => {
    render(<PixelMeter have={20} need={50} />);
    expect(fill().style.width).toBe('40%');
    expect(screen.getByText('20/50')).toBeTruthy();
  });
  it('never fills past its end, but still tells the true value', () => {
    render(<PixelMeter have={1200} need={50} />);
    expect(fill().style.width).toBe('100%');
    expect(screen.getByText('1,200/50')).toBeTruthy();
  });
  it('is full when nothing is needed', () => {
    render(<PixelMeter have={0} need={0} />);
    expect(fill().style.width).toBe('100%');
  });
});
