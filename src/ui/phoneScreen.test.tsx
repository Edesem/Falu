// @vitest-environment jsdom
import { render, screen, cleanup, act } from '@testing-library/react';
import { App } from './App';

function device(width: number, height: number) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('screen', { width, height });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the game on a phone', () => {
  it('shows only a note to use a computer', () => {
    device(390, 844);
    render(<App />);
    expect(screen.getByRole('heading').textContent).toContain('computer');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the menu on a tablet', () => {
    device(820, 1180);
    render(<App />);
    expect(screen.queryByText(/not made for phones/)).toBeNull();
    expect(screen.queryAllByRole('button').length).toBeGreaterThan(0);
  });

  it('follows a folding phone as it opens', () => {
    device(344, 882);
    render(<App />);
    device(673, 841);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(screen.queryByText(/not made for phones/)).toBeNull();
  });
});
