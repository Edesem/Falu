// @vitest-environment jsdom
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { App } from './App';
import { isGameKey } from './useKeyboardControls';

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

  const resize = (width: number, height: number) => {
    device(width, height);
    act(() => void window.dispatchEvent(new Event('resize')));
  };

  it('keeps what was on screen while a folding phone is shut', () => {
    device(673, 841);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    resize(344, 882);
    expect(screen.getByText(/not made for phones/)).toBeTruthy();
    resize(673, 841);
    expect(screen.queryByText(/not made for phones/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Found the village' })).toBeTruthy();
  });

  it('takes no input for what is under the note', () => {
    device(673, 841);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    const under = () => screen.getByRole('button', { name: 'Found the village', hidden: true }).closest('[inert]');
    expect(under()).toBeNull();
    resize(344, 882);
    expect(under()).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Please use a computer' }).closest('[inert]')).toBeNull();
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
    Object.defineProperty(space, 'target', { value: document.body });
    expect(isGameKey(space)).toBe(false);
    resize(673, 841);
    expect(under()).toBeNull();
    expect(isGameKey(space)).toBe(true);
  });

  it('follows a folding phone as it opens', () => {
    device(344, 882);
    render(<App />);
    device(673, 841);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(screen.queryByText(/not made for phones/)).toBeNull();
  });
});
