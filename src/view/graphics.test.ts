import { GraphicsPrefs, loadGraphicsSettings } from './graphics';

function memory(init: Record<string, string> = {}) {
  const data = { ...init };
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), data };
}

describe('graphics settings', () => {
  it('turns lighting effects on by default', () => {
    expect(loadGraphicsSettings(memory())).toEqual({ effects: true, resolution: 'auto', grass: 'full', pixelLook: false });
  });

  it('remembers effects turned off', () => {
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":false}' }))).toEqual({ effects: false, resolution: 'auto', grass: 'full', pixelLook: false });
  });

  it('loads older saved settings without a resolution as auto', () => {
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true}' }))).toEqual({ effects: true, resolution: 'auto', grass: 'full', pixelLook: false });
  });

  it('remembers a saved resolution and ignores unknown ones', () => {
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true,"resolution":"fast"}' })).resolution).toBe('fast');
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true,"resolution":"sharp"}' })).resolution).toBe('sharp');
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true,"resolution":"ultra"}' })).resolution).toBe('auto');
  });

  it('draws full grass by default, and remembers the reduced setting', () => {
    expect(loadGraphicsSettings(memory()).grass).toBe('full');
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true,"grass":"reduced"}' })).grass).toBe('reduced');
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true,"grass":"lush"}' })).grass).toBe('full');
  });

  it('keeps the pixel look off by default, and remembers it turned on', () => {
    expect(loadGraphicsSettings(memory()).pixelLook).toBe(false);
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true,"pixelLook":true}' })).pixelLook).toBe(true);
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{"effects":true,"pixelLook":"yes"}' })).pixelLook).toBe(false);
  });

  it('falls back to the defaults when the saved settings are unreadable', () => {
    expect(loadGraphicsSettings(memory({ 'falu-graphics': '{oops' }))).toEqual({ effects: true, resolution: 'auto', grass: 'full', pixelLook: false });
  });

  it('saves a change and tells listeners', () => {
    const store = memory();
    const prefs = new GraphicsPrefs(store);
    let heard = 0;
    prefs.subscribe(() => heard++);
    prefs.set({ effects: false, resolution: 'sharp', grass: 'reduced', pixelLook: false });
    expect(prefs.settings).toEqual({ effects: false, resolution: 'sharp', grass: 'reduced', pixelLook: false });
    expect(store.data['falu-graphics']).toBe('{"effects":false,"resolution":"sharp","grass":"reduced","pixelLook":false}');
    expect(heard).toBe(1);
  });

  it('still applies and announces a change the browser refuses to save', () => {
    const prefs = new GraphicsPrefs({ getItem: () => null, setItem: () => { throw new Error('quota'); } });
    let heard = 0;
    prefs.subscribe(() => heard++);
    prefs.set({ effects: false, resolution: 'auto', grass: 'full', pixelLook: false });
    expect(prefs.settings.effects).toBe(false);
    expect(heard).toBe(1);
  });
});
