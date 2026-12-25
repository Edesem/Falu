import * as THREE from 'three';
import { markShared } from './materials';
import { crownNormals, crownShade, leadingBranches, liftLeafCards, thinLeafCards, trunkStub } from './treeGeometry';
import { FAR_LEAVES, TREE_TIERS, VARIANTS, bareTrunk, crownSpread, keptBranches, tunedOptions, variantSeeds, type Species, type TunableOptions } from './treeSpecies';

/** One generated tree shape: branch and leaf geometry normalised to unit height, with the species' shared materials. */
export interface TreeModel {
  branches: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
  bark: THREE.Material;
  leaf: THREE.MeshPhongMaterial;
}

export type ModelTier = (typeof TREE_TIERS)[number];
export type TreeLibrary = Record<Species, Record<ModelTier, TreeModel[]>> & {
  /** The one old linden of the village green. */
  linden: TreeModel;
  /** The birch cut for the May tree. */
  mayBirch: TreeModel;
};

type EzModule = typeof import('@dgreenheck/ez-tree');

/** The EZ-Tree preset each model starts from (see `tunedOptions` for what is changed): Pine Large for every spruce, Oak Large for mature oaks. */
const PRESETS: Record<Species, Record<ModelTier, string>> = {
  spruce: { small: 'Pine Large', medium: 'Pine Large', far: 'Pine Large' },
  oak: { small: 'Oak Medium', medium: 'Oak Large', far: 'Oak Large' },
};

/** The average colour of EZ-Tree's spruce and oak leaf textures, in linear RGB (their opaque pixels, measured once). */
const LEAF_TEXTURE_MEAN: Record<Species, [number, number, number]> = {
  spruce: [0.1, 0.159, 0.022],
  oak: [0.117, 0.209, 0.037],
};

/** Dense needle crowns shade themselves and the season greens are dark, so spruces are drawn brighter than their colour. */
const LEAF_BRIGHTNESS: Record<Species, number> = { spruce: 3, oak: 1.2 };

/**
 * The instance colour that makes a leaf of `species` look `target` once the (green) leaf texture is multiplied in:
 * the target divided by the texture's mean colour, channel by channel. Values above 1 are fine for instance colours.
 */
export function leafTint(species: Species, target: THREE.Color): THREE.Color {
  const [r, g, b] = LEAF_TEXTURE_MEAN[species];
  const k = LEAF_BRIGHTNESS[species];
  return new THREE.Color((target.r * k) / r, (target.g * k) / g, (target.b * k) / b);
}

/**
 * Marks a model's geometry, materials and their textures shared: the library is cached per game seed for the page's
 * lifetime (see loadTreeLibrary), so a view's disposeScene must leave them for the next view to reuse.
 */
function shareModel(m: TreeModel): TreeModel {
  for (const r of [m.branches, m.leaves, m.bark, m.leaf]) markShared(r);
  for (const material of [m.bark, m.leaf])
    for (const value of Object.values(material)) if ((value as THREE.Texture | null)?.isTexture) markShared(value as THREE.Texture);
  return m;
}

export function modelVertices(m: TreeModel): number {
  return m.branches.attributes.position.count + m.leaves.attributes.position.count;
}

/**
 * Makes a double-sided leaf material light a card the same from both faces. three.js flips the normal on a back face,
 * so a card seen from behind would be lit as if it faced into the crown; with crown-shaped normals (see `shadeCrown`)
 * every card should be lit by where it is in the crown, not by which side the camera sees.
 */
export function lightFromOutside(material: THREE.MeshPhongMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
    );
  };
  material.customProgramCacheKey = () => 'crown-lit-leaf';
}

/**
 * Moves a model to stand on y = 0 at unit height, and widens it by the species' crown spread (x and z only, so the
 * height stays one scale number). Branches and leaves are fitted together so they keep their relation.
 * A tree stands on the foot of its trunk (`onTrunk`: the first branch vertex, on the trunk's bottom ring), never on its
 * lowest point: a branch or leaf that hangs lower would otherwise lift the trunk off the ground. A bush has no trunk to
 * show and stands on its lowest point.
 */
function fitToUnit(branches: THREE.BufferGeometry, leaves: THREE.BufferGeometry, spread = 1, onTrunk = false): void {
  branches.computeBoundingBox();
  leaves.computeBoundingBox();
  const box = branches.boundingBox!.clone().union(leaves.boundingBox!);
  const base = onTrunk ? branches.attributes.position.getY(0) : box.min.y;
  const k = 1 / Math.max(0.001, box.max.y - base);
  const fit = new THREE.Matrix4().makeScale(k * spread, k, k * spread).multiply(new THREE.Matrix4().makeTranslation(0, -base, 0));
  branches.applyMatrix4(fit);
  leaves.applyMatrix4(fit);
}

/**
 * Lights a crown from outside: normals point away from the crown's centre (out from the trunk axis and slightly up for
 * a spruce), and a grey vertex colour darkens the inside and underside. Without this every card catches light by its
 * own random facing, and no crown has a sunny side or a shaded inside.
 */
export function shadeCrown(leaves: THREE.BufferGeometry, species: Species): void {
  leaves.computeBoundingBox();
  const box = leaves.boundingBox!;
  const centre: [number, number, number] = [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2];
  const positions = leaves.attributes.position.array;
  if (species === 'spruce') centre[0] = centre[2] = 0;
  leaves.setAttribute('normal', new THREE.BufferAttribute(crownNormals(positions, centre, species === 'spruce' ? { axis: true, lift: 0.35 } : {}), 3));
  const radius = Math.max(box.max.x - centre[0], box.max.z - centre[2], centre[0] - box.min.x, centre[2] - box.min.z);
  leaves.setAttribute('color', new THREE.BufferAttribute(crownShade(positions, centre, { radius, bottom: box.min.y, top: box.max.y }), 3));
}

/**
 * Generates the variants of every species and tier with EZ-Tree, shaped by `tunedOptions` and seeded from the game
 * seed. The trees are drawn many times as instances, so only their geometry and materials are kept.
 */
export function buildTreeLibrary(ez: EzModule, gameSeed: number): TreeLibrary {
  const lib = { spruce: {}, oak: {} } as TreeLibrary;
  for (const species of ['spruce', 'oak'] as const) {
    const seeds = variantSeeds(gameSeed, species, VARIANTS);
    let bark: THREE.Material | null = null;
    let leaf: THREE.MeshPhongMaterial | null = null;
    for (const tier of TREE_TIERS) {
      const preset = ez.TreePreset[PRESETS[species][tier] as keyof typeof ez.TreePreset] as unknown as TunableOptions;
      const options = tunedOptions(preset, species, tier);
      lib[species][tier] = seeds.map((seed) => {
        const tree = new ez.Tree();
        tree.options.copy({ ...(options as object), seed } as never);
        tree.generate();
        const source = tree.leavesMesh.material as THREE.MeshPhongMaterial;
        bark ??= tree.branchesMesh.material as THREE.Material;
        // Our own leaf material: EZ-Tree's carries a wind shader that expects one tree per mesh.
        if (!leaf) {
          leaf = new THREE.MeshPhongMaterial({ map: source.map, side: THREE.DoubleSide, alphaTest: source.alphaTest, dithering: true, vertexColors: true });
          lightFromOutside(leaf);
        }
        let branches = tree.branchesMesh.geometry;
        let leaves = tree.leavesMesh.geometry;
        const kept = keptBranches(options, species);
        if (kept && tier !== 'far') branches = leadingBranches(branches, kept);
        if (tier === 'far') {
          // Leaves first, branches last: the medium tree's crown with fewer, bigger cards, on a bare trunk.
          branches = trunkStub(branches, options.branch.sections[0], options.branch.segments[0], FAR_LEAVES[species].trunkSections);
          leaves = thinLeafCards(leaves, FAR_LEAVES[species].keepEvery, FAR_LEAVES[species].grow);
        }
        fitToUnit(branches, leaves, crownSpread(species), true);
        liftLeafCards(leaves, bareTrunk(species), 1);
        shadeCrown(leaves, species);
        branches.computeBoundingSphere();
        leaves.computeBoundingSphere();
        return shareModel({ branches, leaves, bark, leaf });
      });
    }
  }
  lib.linden = buildLinden(ez, gameSeed);
  lib.mayBirch = buildMayBirch(ez, gameSeed);
  return lib;
}

const loading = new Map<number, Promise<TreeLibrary>>();

/**
 * Loads EZ-Tree on demand (it is about 4 MB with its textures, and unit tests must not load it) and builds the library.
 * One build per game seed: a view that mounts twice (React StrictMode in dev) shares it instead of generating every tree again.
 */
export function loadTreeLibrary(gameSeed: number): Promise<TreeLibrary> {
  let lib = loading.get(gameSeed);
  if (!lib) {
    lib = import('@dgreenheck/ez-tree').then((ez) => buildTreeLibrary(ez, gameSeed));
    // A failed load is not kept, so the next mount can try again.
    lib.catch(() => loading.delete(gameSeed));
    loading.set(gameSeed, lib);
  }
  return lib;
}

/** The three berry-bush models, one per EZ-Tree preset ('Bush 1', 'Bush 2', 'Bush 3'), thinned out like the trees. */
export type BushLibrary = TreeModel[];

const BUSH_PRESETS = ['Bush 1', 'Bush 2', 'Bush 3'] as const;

/** Tints a bush leaf like an oak leaf: the oak's texture mean is used for all three presets, which is close enough to read as green. */
export function bushLeafTint(target: THREE.Color): THREE.Color {
  return leafTint('oak', target);
}

/** The fewest leaf cards per branch tip a bush gets: Bush 2 and 3 are sparse presets (7 and 3) and would otherwise show bare twigs. */
const BUSH_MIN_LEAVES = 12;

/** Generates the Bush 1/2/3 models: about 2,500 to 5,000 vertices each, normalised to unit height like the trees. */
export function buildBushLibrary(ez: EzModule, gameSeed: number): BushLibrary {
  const seeds = variantSeeds(gameSeed, 'oak', BUSH_PRESETS.length).map((s) => (s + 977) % 65535 || 1);
  let leaf: THREE.MeshPhongMaterial | null = null;
  let bark: THREE.Material | null = null;
  return BUSH_PRESETS.map((name, i) => {
    const preset = ez.TreePreset[name as keyof typeof ez.TreePreset] as unknown as TunableOptions;
    const tree = new ez.Tree();
    const o = JSON.parse(JSON.stringify(preset)) as TunableOptions;
    // Coarser branches keep a bush's wood light; its leaves stay at the preset's full count (and at least BUSH_MIN_LEAVES)
    // so the crown reads as a thick, full shrub rather than a few twigs with leaves on.
    for (const k of [0, 1, 2, 3]) {
      if (o.branch.segments[k] !== undefined) o.branch.segments[k] = Math.max(3, Math.ceil(o.branch.segments[k] * 0.55));
      if (o.branch.sections[k] !== undefined) o.branch.sections[k] = Math.max(2, Math.ceil(o.branch.sections[k] * 0.6));
    }
    for (const k of [0, 1, 2]) if (o.branch.children[k] !== undefined) o.branch.children[k] = Math.max(1, Math.round(o.branch.children[k] * (k === 0 ? 0.8 : 0.45)));
    o.leaves.count = Math.max(BUSH_MIN_LEAVES, o.leaves.count);
    o.leaves.size *= 2.1;
    tree.options.copy({ ...(o as object), seed: seeds[i] } as never);
    tree.generate();
    const source = tree.leavesMesh.material as THREE.MeshPhongMaterial;
    bark ??= tree.branchesMesh.material as THREE.Material;
    leaf ??= new THREE.MeshPhongMaterial({ map: source.map, side: THREE.DoubleSide, alphaTest: source.alphaTest, dithering: true });
    const branches = tree.branchesMesh.geometry;
    const leaves = tree.leavesMesh.geometry;
    fitToUnit(branches, leaves);
    branches.computeBoundingSphere();
    leaves.computeBoundingSphere();
    return shareModel({ branches, leaves, bark, leaf });
  });
}

const loadingBushes = new Map<number, Promise<BushLibrary>>();

/** Loads the bush models through the same lazy EZ-Tree import as the trees (the module is fetched once). */
export function loadBushLibrary(gameSeed: number): Promise<BushLibrary> {
  let lib = loadingBushes.get(gameSeed);
  if (!lib) {
    lib = import('@dgreenheck/ez-tree').then((ez) => buildBushLibrary(ez, gameSeed));
    lib.catch(() => loadingBushes.delete(gameSeed));
    loadingBushes.set(gameSeed, lib);
  }
  return lib;
}

/**
 * The village green's old linden: a stout trunk under one tall, round, dense crown. There is one in a village, so it has
 * far more leaves than a forest tree. EZ-Tree has no linden, so it is an oak reshaped.
 */
function buildLinden(ez: EzModule, gameSeed: number): TreeModel {
  const o = JSON.parse(JSON.stringify(ez.TreePreset['Oak Large' as keyof typeof ez.TreePreset])) as TunableOptions;
  Object.assign(o.branch.length, { 0: 23, 1: 25, 2: 13, 3: 6 });
  Object.assign(o.branch.angle, { 1: 52, 2: 44, 3: 45 });
  Object.assign(o.branch.start, { 1: 0.36, 2: 0.15, 3: 0.1 });
  Object.assign(o.branch.children, { 0: 13, 1: 6, 2: 3 });
  Object.assign(o.branch.segments, { 0: 9, 1: 5, 2: 3, 3: 3 });
  Object.assign(o.branch.sections, { 0: 8, 1: 5, 2: 3, 3: 2 });
  o.branch.radius[0] *= 1.25;
  o.branch.force.strength = 0.004;
  Object.assign(o.leaves, { count: 9, start: 0, size: 5.2 });
  const tree = new ez.Tree();
  tree.options.copy({ ...(o as object), seed: variantSeeds(gameSeed ^ 0x71116, 'oak', 1)[0] } as never);
  tree.generate();
  const source = tree.leavesMesh.material as THREE.MeshPhongMaterial;
  const leaf = new THREE.MeshPhongMaterial({ map: source.map, side: THREE.DoubleSide, alphaTest: source.alphaTest, dithering: true, vertexColors: true });
  lightFromOutside(leaf);
  const branches = tree.branchesMesh.geometry;
  const leaves = tree.leavesMesh.geometry;
  fitToUnit(branches, leaves, 0.92, true);
  // The leader stands out of the crown like a spire: an old linden's top is round, so what is above the dome is pressed down.
  for (const { attributes } of [branches, leaves]) {
    const p = attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.7) p.setY(i, 0.7 + (p.getY(i) - 0.7) * 0.4);
    p.needsUpdate = true;
  }
  fitToUnit(branches, leaves, 1, true);
  liftLeafCards(leaves, 0.27, 1);
  shadeCrown(leaves, 'oak');
  return shareModel({ branches, leaves, bark: tree.branchesMesh.material as THREE.Material, leaf });
}

/** The May tree's birch: a long white trunk with its lower branches cut off and a light crown left at the top. EZ-Tree's aspen has birch bark. */
function buildMayBirch(ez: EzModule, gameSeed: number): TreeModel {
  const o = JSON.parse(JSON.stringify(ez.TreePreset['Aspen Medium' as keyof typeof ez.TreePreset])) as TunableOptions;
  Object.assign(o.branch.length, { 0: 50, 1: 7.5, 2: 5 });
  Object.assign(o.branch.start, { 1: 0.73, 2: 0.25 });
  Object.assign(o.branch.angle, { 1: 58, 2: 38 });
  Object.assign(o.branch.children, { 0: 15, 1: 4 });
  Object.assign(o.branch.segments, { 0: 8, 1: 4, 2: 3 });
  Object.assign(o.branch.sections, { 0: 10, 1: 4, 2: 3 });
  // Its own leaves are an autumn yellow; the ash's are a fresh green.
  Object.assign(o.leaves, { type: 'ash', count: 12, size: 2.3 });
  o.branch.radius[0] *= 1.35;
  const tree = new ez.Tree();
  tree.options.copy({ ...(o as object), seed: variantSeeds(gameSeed ^ 0x3a7, 'oak', 1)[0] } as never);
  tree.generate();
  const source = tree.leavesMesh.material as THREE.MeshPhongMaterial;
  const leaf = new THREE.MeshPhongMaterial({ map: source.map, color: leafTint('oak', new THREE.Color('#7fae3f')), side: THREE.DoubleSide, alphaTest: source.alphaTest, dithering: true, vertexColors: true });
  lightFromOutside(leaf);
  const branches = tree.branchesMesh.geometry;
  const leaves = tree.leavesMesh.geometry;
  fitToUnit(branches, leaves, 1, true);
  shadeCrown(leaves, 'oak');
  return shareModel({ branches, leaves, bark: tree.branchesMesh.material as THREE.Material, leaf });
}
