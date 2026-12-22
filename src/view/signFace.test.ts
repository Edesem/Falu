// @vitest-environment jsdom
import * as THREE from 'three';
import { buildVillageSign } from './villageSign';

/** jsdom has no canvas: a stand-in that records the lettering. */
const fonts: string[] = [];
beforeEach(() => {
  fonts.length = 0;
  const ctx = {
    font: '',
    fillRect: () => {},
    measureText: (t: string) => ({ width: t.length * 8 }),
    fillText() {
      fonts.push(this.font);
    },
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    drawImage: () => {},
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
});
afterEach(() => vi.restoreAllMocks());

function face(name: string): THREE.MeshStandardMaterial {
  let found: THREE.MeshStandardMaterial | undefined;
  buildVillageSign(name, 'board').traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (o.name === 'sign-face' && m) found = m;
  });
  return found!;
}

describe('the lettering on the village sign', () => {
  it('is pixel art: the menus’ pixel font on a small canvas with hard-edged pixels', () => {
    const map = face('Újfalu').map!;
    expect(map.magFilter).toBe(THREE.NearestFilter);
    expect((map.image as HTMLCanvasElement).height).toBeLessThanOrEqual(32);
    expect(fonts.some((f) => f.includes('Pixelify Sans') && f.includes('18px'))).toBe(true);
  });

  it('takes the menus’ corrected long accents ahead of Pixelify’s mirrored ones', () => {
    face('Kőrös');
    const font = fonts.find((f) => f.includes('Pixelify Sans'))!;
    expect(font.indexOf('Falu Pixel Accents')).toBeGreaterThan(-1);
    expect(font.indexOf('Falu Pixel Accents')).toBeLessThan(font.indexOf('Pixelify Sans'));
  });

  it('widens the board for a long name rather than squeezing the letters', () => {
    const short = face('Falu').map!.image as HTMLCanvasElement;
    const long = face('Alsószentmihályfalva').map!.image as HTMLCanvasElement;
    expect(long.width).toBeGreaterThan(short.width);
  });
});
