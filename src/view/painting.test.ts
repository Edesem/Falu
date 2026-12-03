import { shouldPaint } from './painting';

describe('street painting while dragging', () => {
  it('paints when the pointer enters a new, free tile', () => {
    expect(shouldPaint([3, 4], [3, 5], false)).toBe(true);
  });

  it('does not paint the same tile twice in one drag', () => {
    expect(shouldPaint([3, 4], [3, 4], false)).toBe(false);
  });

  it('skips tiles that cannot take a street instead of showing an error', () => {
    expect(shouldPaint([3, 4], [3, 5], true)).toBe(false);
  });
});
