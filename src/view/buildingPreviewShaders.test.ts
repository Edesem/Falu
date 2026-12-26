// @vitest-environment jsdom
import type * as Three from 'three';

const gl = vi.hoisted(() => ({ ready: [] as (() => void)[], render: vi.fn() }));
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof Three>();
  class WebGLRenderer {
    domElement = { toDataURL: () => 'data:picture' };
    setSize() {}
    setClearColor() {}
    getRenderTarget() {
      return null;
    }
    setRenderTarget() {}
    compileAsync = () => new Promise<void>((resolve) => gl.ready.push(resolve));
    render = gl.render;
  }
  return { ...actual, WebGLRenderer };
});
// jsdom loads no pictures, so nothing would ever say they have arrived.
vi.mock('./house/surfaces', async (importOriginal) => ({ ...(await importOriginal<object>()), housePicturesReady: () => Promise.resolve() }));
import { cachedBuildingPreview, requestBuildingPreview, warmUpPreviews } from './buildingPreview';

describe('building pictures and their shaders', () => {
  it('waits for the shaders in the background instead of freezing the page on the first draw', async () => {
    const p = requestBuildingPreview('well');
    await vi.waitFor(() => expect(gl.ready).toHaveLength(1));
    expect(gl.render).not.toHaveBeenCalled();
    gl.ready.shift()!();
    expect(await p).toBe('data:picture');
    expect(gl.render).toHaveBeenCalledTimes(1);
  });

  it('can draw the whole menu ahead, except the sign, whose picture carries the village name', async () => {
    warmUpPreviews(['house', 'villageSign', 'field']);
    for (let i = 0; i < 2; i++) {
      await vi.waitFor(() => expect(gl.ready).toHaveLength(1));
      gl.ready.shift()!();
    }
    await vi.waitFor(() => expect(cachedBuildingPreview('field')).toBe('data:picture'));
    expect(cachedBuildingPreview('house')).toBe('data:picture');
    expect(cachedBuildingPreview('villageSign')).toBeUndefined();
  });
});
