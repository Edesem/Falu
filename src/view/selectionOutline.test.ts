import * as THREE from 'three';
import type { Selection } from '../ui/uiState';
import { outlineTargets, SelectionOutline, type OutlineRenderer } from './selectionOutline';

const thing = (name: string) => Object.assign(new THREE.Group(), { name });
const finder = {
  villager: (id: number) => thing(`villager${id}`),
  building: (id: number) => thing(`building${id}`),
  place: (id: number) => thing(`place${id}`),
  node: (id: number) => thing(`node${id}`),
};
const names = (sel: Selection) => outlineTargets(sel, finder).map((o) => o.name);

describe('outlineTargets', () => {
  it('outlines whatever kind of thing is selected', () => {
    expect(names({ type: 'villager', id: 1 })).toEqual(['villager1']);
    expect(names({ type: 'building', id: 2 })).toEqual(['building2']);
    expect(names({ type: 'place', id: 3 })).toEqual(['place3']);
    expect(names({ type: 'node', id: 4 })).toEqual(['node4']);
    expect(names(null)).toEqual([]);
  });

  it('outlines every member of a boxed group', () => {
    expect(names({ type: 'villagers', ids: [5, 6] })).toEqual(['villager5', 'villager6']);
  });

  it('leaves out what is hidden or not drawn', () => {
    const hidden = thing('gone');
    hidden.visible = false;
    expect(outlineTargets({ type: 'villager', id: 1 }, { ...finder, villager: () => hidden })).toEqual([]);
    expect(outlineTargets({ type: 'node', id: 1 }, { ...finder, node: () => null })).toEqual([]);
  });
});

/** Stands in for WebGL: records what each draw would have shown. */
function fakeRenderer(onDraw: (root: THREE.Object3D, toScreen: boolean) => void): OutlineRenderer {
  let target: THREE.WebGLRenderTarget | null = null;
  return {
    autoClear: true,
    getDrawingBufferSize: (v) => v.set(800, 600),
    getPixelRatio: () => 1,
    getRenderTarget: () => target,
    setRenderTarget: (t) => void (target = t as THREE.WebGLRenderTarget | null),
    getClearColor: (c) => c.set('#123456'),
    getClearAlpha: () => 1,
    setClearColor: () => {},
    clear: () => {},
    render: (root) => onDraw(root, target === null),
  };
}

describe('SelectionOutline', () => {
  const camera = new THREE.PerspectiveCamera();

  it('draws nothing when nothing is selected', () => {
    let draws = 0;
    new SelectionOutline().render(fakeRenderer(() => draws++), [], camera);
    expect(draws).toBe(0);
  });

  it('draws the shape of each target flat, then the rim over the screen, and puts the materials back', () => {
    const texture = new THREE.Texture();
    const skin = new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), skin);
    const person = new THREE.Group().add(mesh);
    const drawn: { toScreen: boolean; material?: THREE.MeshBasicMaterial }[] = [];
    const renderer = fakeRenderer((root, toScreen) => drawn.push({ toScreen, material: root === person ? (mesh.material as unknown as THREE.MeshBasicMaterial) : undefined }));

    new SelectionOutline().render(renderer, [person], camera);

    expect([drawn[0].toScreen, drawn.at(-1)!.toScreen]).toEqual([false, true]);
    // The stand-in keeps the cut-outs, so a tree's leaves do not turn into squares.
    expect(drawn[0].material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect([drawn[0].material!.map, drawn[0].material!.alphaTest, drawn[0].material!.side]).toEqual([texture, 0.5, THREE.DoubleSide]);
    expect(mesh.material).toBe(skin);
    expect(renderer.autoClear).toBe(true);
    expect(renderer.getRenderTarget()).toBeNull();
  });

  it('closes the small gaps in a shape before the rim, so leaves are not each ringed', () => {
    const person = new THREE.Group();
    const passes: string[] = [];
    const renderer = fakeRenderer((root, toScreen) => {
      const material = (root as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (root === person) passes.push('mask');
      else if (toScreen) passes.push('rim');
      else passes.push(material!.uniforms.shrink.value ? 'shrink' : 'grow');
    });

    new SelectionOutline().render(renderer, [person], camera);

    // Grown then shrunk again, across and then down: gaps fill in and the outer edge stays where it was.
    expect(passes).toEqual(['mask', 'grow', 'grow', 'shrink', 'shrink', 'rim']);
  });

  it('leaves glows and sprites out of the shape, but not what hangs under them', () => {
    const glow = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ transparent: true }));
    const sprite = new THREE.Sprite();
    const solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    glow.add(solid);
    const house = new THREE.Group().add(glow, sprite);
    let shown: boolean[] = [];
    const renderer = fakeRenderer((root) => {
      if (root === house) shown = [glow, sprite, solid].map((o) => (o.material as THREE.Material).visible);
    });

    new SelectionOutline().render(renderer, [house], camera);

    expect(shown).toEqual([false, false, true]);
    expect(glow.visible).toBe(true);
  });
});
