import { isPhone } from './device';

const touch = { coarse: true, userAgent: '' };

describe('isPhone', () => {
  it('takes a touch screen with a short side under 600 for a phone, either way up', () => {
    expect(isPhone({ ...touch, width: 390, height: 844 })).toBe(true);
    expect(isPhone({ ...touch, width: 932, height: 430 })).toBe(true);
  });

  it('lets tablets through, down to the smallest', () => {
    expect(isPhone({ ...touch, width: 600, height: 960 })).toBe(false);
    expect(isPhone({ ...touch, width: 744, height: 1133 })).toBe(false);
    expect(isPhone({ ...touch, width: 1366, height: 1024 })).toBe(false);
  });

  it('lets a computer through however small its screen is in CSS pixels', () => {
    expect(isPhone({ coarse: false, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', width: 911, height: 512 })).toBe(false);
  });

  it('lets a small Windows tablet through, whatever its scaling: there are no Windows phones left', () => {
    expect(isPhone({ ...touch, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', width: 853, height: 533 })).toBe(false);
  });

  it('knows a phone with a stylus, which reports a fine pointer, by its browser', () => {
    const userAgent = 'Mozilla/5.0 (Linux; Android 13; SM-N986B) AppleWebKit/537.36 Mobile Safari/537.36';
    expect(isPhone({ coarse: false, userAgent, width: 412, height: 883 })).toBe(true);
    // An Android tablet leaves "Mobile" out, and is large anyway.
    expect(isPhone({ coarse: false, userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-X700) Safari/537.36', width: 800, height: 1280 })).toBe(false);
  });

  it('does not guess when the screen says nothing', () => {
    expect(isPhone({ ...touch, width: 0, height: 0 })).toBe(false);
  });
});
