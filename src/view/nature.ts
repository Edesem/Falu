import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import balance from '../sim/balance.json';
import { distanceToPolygon, polygonArea } from '../sim/geom';
import type { GameMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { footingHeight } from './terrain';
import { bankPoint } from '../sim/world';
import { mat } from './materials';
import { freeze } from './staticMatrix';
import { withRim } from './rimLight';
import { waterMaterial } from './water';
import { fbm, hash2, stream } from './noise';
import { densityAt, forestDensity, wildTrees } from './forestDensity';
import { treeStage, type TreeStage } from '../sim/nodes';
import { treeLook, type TreeLook } from './treeLook';
import { FOLIAGE } from './looks';
import { leafTint, type TreeLibrary, type TreeModel } from './ezTreeLibrary';
import { surroundScale } from './ground';
import { inVineyardPatch, vineyardPatchesFor } from './vineyardSlopes';
import { createFadeAttribute, fadeDepthMaterial, fadeMaterial, fadeValue, fadeProgress, withFade, FADE_ATTRIBUTE, FADE_MS } from './treeFade';
import { TREE_TIERS, VARIANTS, isNearTree, leafColor, leafLook, pickVariant, pickRadius, speciesOf, tierFor, treeHeight, treeSpeciesAt, type Species, type Tier } from './treeSpecies';

const FULL_LOOK = treeLook('mature');
/** The focus must move this far before the trees are sorted into models again. */
const LOD_STEP = 5;
/** Room for full-model hill trees a part starts with; it grows when more of them come near the camera. */
const HILL_NEAR_SLOTS = 32;
/** The pick volume of a unit tree: the trunk's width at its foot, and the crown's from this height up. */
const PICK_TRUNK = 0.25;
const PICK_CROWN_FROM = 0.15;

/**
 * The invisible shape a click on a tree hits, one unit tall and one unit wide at the crown: narrow at the foot, so the
 * open ground that shows under a crown can still be clicked.
 */
function pickGeometry(): THREE.BufferGeometry {
  const outline = [
    [0, 0],
    [PICK_TRUNK, 0],
    [PICK_TRUNK, PICK_CROWN_FROM],
    [1, PICK_CROWN_FROM + 0.1],
    [0.8, 1],
    [0, 1],
  ];
  return new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 8);
}
const HIDDEN_LOOK: TreeLook = { trunkWidth: 0.001, trunkHeight: 0.001, crown: 0.001 };

interface TreeSpot {
  /** Drawn with the full model at the last sort (hysteresis state). */
  near?: boolean;
  /** The tier the last sort asked for (a tree held by a running fade is still drawn with its old one). */
  tier?: Tier;
  /** The part this tree was last packed into, and the one it is fading out of (from `fadeStart`, in ms). */
  partKey?: string;
  fadeFrom?: string;
  fadeStart?: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  tint: number;
  conifer: boolean;
  /** The tree node a forest tree stands for; hill woods have none. */
  nodeId?: number;
  /** How grown the tree looks now (`treeLook`); starts full. */
  look?: TreeLook;
  /** The growth stage drawn now; trees start mature, and `update` follows the nodes. */
  stage: TreeStage | 'gone';
  /** A wood on the surrounding hills: drawn thin and far, never picked. */
  hill: boolean;
  /** Which of the species' EZ-Tree variants this tree is. */
  variant: number;
}

function coniferGeometry(): THREE.BufferGeometry {
  const tiers = [
    [0.42, 0.55, 0.5],
    [0.33, 0.48, 0.82],
    [0.22, 0.42, 1.1],
  ].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 7).translate(0, y, 0).toNonIndexed());
  return mergeGeometries(tiers)!;
}

function broadleafGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.36, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = 0.85 + hash2(Math.round(p.getX(i) * 100), Math.round(p.getY(i) * 100) + Math.round(p.getZ(i) * 31)) * 0.3;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.9 + 0.78, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export { FOLIAGE };

const WHITE = new THREE.Color(1, 1, 1);

/** Forest where the tree nodes stand and woods on the surrounding hills. */
export function buildTrees(
  s: GameState,
  opts: { holdToyTrees?: boolean } = {},
): {
  group: THREE.Group;
  recolor: (season: Season) => void;
  /** Draws only the trees on explored ground (`seen` answers for a world point); the rest are left out of the draw calls. */
  applyFog: (seen: (x: number, z: number) => boolean) => void;
  /** Stands every tree on the land again, after builders levelled a site beside the forest. */
  reseat: (map: GameMap) => void;
  /** Redraws trees whose stage changed (planted, grown, or cut away); cheap when nothing changed. */
  update: (s: GameState) => void;
  /** The id of the tree node a ray hit on the forest stands for, if any. */
  treeNodeAt: (hit: THREE.Intersection) => number | undefined;
  /** A stand-in for the tree of a node, placed and sized like it (null if it is gone), for the selection halo to trace. */
  outlineSource: (nodeId: number) => THREE.Object3D | null;
  /**
   * Swaps the toy cones and blobs for the EZ-Tree models once they are generated. Until then (and in tests) the toy
   * forest stands, unless `holdToyTrees` keeps the whole forest undrawn so the toy look never flashes on screen;
   * fog and season are applied again on the swap.
   */
  upgrade: (lib: TreeLibrary) => void;
  /** Where the camera looks: nearby wild trees are drawn with the full EZ-Tree models, the rest with the thin far ones. */
  setFocus: (x: number, z: number, now?: number) => boolean;
  /** Advances the cross-fades between tree models to time `now` (ms); true when they finished and the trees were repacked. */
  animateFade: (now: number) => boolean;
  /** Whether a cross-fade is running: the shadows change with it, so the shadow map is redrawn until it ends. */
  fading: () => boolean;
  /** Draws the toy forest after all, for when the EZ-Tree models failed to load (only needed with `holdToyTrees`). */
  showToyTrees: () => void;
} {
  const { width, height } = s.map;
  const spots: TreeSpot[] = [];
  for (const node of s.nodes) {
    // Planted trees are drawn by the view's own small models, which grow with their age.
    if (node.kind !== 'tree' || node.plantedOn !== undefined) continue;
    // One node is one tree. Its size and turn come from its id, so felling a neighbour never changes them.
    const rnd = stream(node.id);
    spots.push({
      x: node.x,
      y: footingHeight(s.map, node.x, node.y),
      z: node.y,
      scale: 0.95 + rnd() * 0.45,
      rot: rnd() * 6.28,
      tint: rnd(),
      conifer: treeSpeciesAt(s.map, node.x, node.y) === 'spruce',
      nodeId: node.id,
      stage: 'mature',
      hill: false,
      variant: 0,
    });
  }
  const density = forestDensity(wildTrees(s.nodes), width, height);
  const rnd = stream(42);
  // Woods on the hills: dense behind the map's own forest edges, patchy elsewhere.
  // The woods reach as far out, and are as thick, on a large map as on a small one.
  const reach = surroundScale(s.map);
  const vineyards = vineyardPatchesFor(s);
  for (let i = 0; i < 5200 * reach * reach; i++) {
    const x = -45 * reach + rnd() * (width + 90 * reach);
    const z = -40 * reach + rnd() * (height + 80 * reach);
    const out = x < -0.3 || z < -0.3 || x > width + 0.3 || z > height + 0.3;
    // The vineyard slopes of a wine region are kept clear.
    if (!out || inVineyardPatch(vineyards, x, z)) continue;
    const dist = Math.hypot(Math.max(0, -x, x - width), Math.max(0, -z, z - height));
    const dens = fbm(x * 0.08, z * 0.08, 3, 4);
    // Dense where the map's own forest reaches its edge: how thickly trees stand at the nearest point of the map.
    const behindForest = densityAt(density, Math.min(width, Math.max(0, x)), Math.min(height, Math.max(0, z))) > 0.3 ? 0.35 : 0;
    if (dens + behindForest < 0.52 + Math.max(0, 0.15 - dist * 0.05)) continue;
    // Each hill tree has its own numbers (below zero, clear of the node ids), so one dropping out changes no other.
    const own = stream(-1 - i);
    spots.push({
      x,
      y: footingHeight(s.map, x, z),
      z,
      scale: 0.9 + own() * 0.8,
      rot: own() * 6.28,
      tint: own(),
      conifer: treeSpeciesAt(s.map, x, z) === 'spruce',
      stage: 'mature',
      hill: true,
      variant: 0,
    });
  }
  for (const t of spots) t.variant = pickVariant(t.x, t.z);

  const allSpots = spots;
  /** The trees on explored ground (all of them until `applyFog` says otherwise). */
  let live = allSpots;
  let conifers = spots.filter((t) => t.conifer);
  let broad = spots.filter((t) => !t.conifer);
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6).translate(0, 0.25, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, mat('#5a4030'), spots.length);
  const cones = new THREE.InstancedMesh(coniferGeometry(), withRim(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true })), conifers.length);
  const blobs = new THREE.InstancedMesh(broadleafGeometry(), withRim(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true })), broad.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const trunkScale = (t: TreeSpot, tall: number) => {
    const l = t.look ?? FULL_LOOK;
    return new THREE.Vector3(t.scale * l.trunkWidth, t.scale * l.trunkHeight * tall, t.scale * l.trunkWidth);
  };
  const crownScale = (t: TreeSpot) => new THREE.Vector3().setScalar(t.scale * (t.look ?? FULL_LOOK).crown);
  /** Whether the broadleaf trunks are drawn taller for winter, so every redraw keeps them so. */
  let winterTrunks = false;
  const place = (mesh: THREE.InstancedMesh, list: TreeSpot[], offset = 0, broadTrunks = false) =>
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      // Broadleaf trunks (after the conifers') stand taller in winter, bare of leaves.
      const k = mesh === trunks ? trunkScale(t, broadTrunks && winterTrunks ? 1.6 : 1) : crownScale(t);
      m.compose(new THREE.Vector3(t.x, t.y - 0.02, t.z), q, k);
      mesh.setMatrixAt(i + offset, m);
    });
  place(trunks, conifers);
  place(trunks, broad, conifers.length, true);
  place(cones, conifers);
  place(blobs, broad);
  for (const mesh of [trunks, cones, blobs]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
  }
  const group = new THREE.Group();
  group.add(trunks, cones, blobs);

  const c = new THREE.Color();
  let lookSeason: Season | null = null;

  // ---- The EZ-Tree forest: instanced spruces and oaks that replace the toy cones and blobs once loaded. ----
  interface EzPart {
    key: string;
    species: Species;
    tier: 'small' | 'medium' | 'far';
    /** The hill woods have their own far meshes: they cast no shadow, while wild trees on the far model do. */
    hill: boolean;
    model: TreeModel;
    branches: THREE.InstancedMesh;
    leaves: THREE.InstancedMesh;
    /** The trees drawn by this part, in instance order (a tree fading out of this part is still listed until the fade ends). */
    spots: TreeSpot[];
    /** Per-instance opacity, shared by the branch and leaf meshes. */
    fade: THREE.InstancedBufferAttribute;
    /** The most trees this part could ever draw. */
    limit: number;
  }
  let ez: { parts: Map<string, EzPart>; pick: THREE.InstancedMesh } | null = null;
  const partKey = (species: Species, tier: string, variant: number, hill = false) => `${species}-${tier}-${variant}${hill ? '-hill' : ''}`;
  const ezScale = (part: EzPart, t: TreeSpot) => {
    const crown = (t.look ?? FULL_LOOK).crown;
    // The small model is drawn at its young size; a distant young tree uses the far (mature-sized) model scaled down.
    const grown = part.tier === 'small' ? crown / 0.65 : part.tier === 'far' && !t.hill ? crown : 1;
    return t.scale * treeHeight(part.species, part.tier) * grown;
  };
  /** The point the camera looks at: wild trees within `NEAR_RADIUS` of it use the full models, the rest the far one. */
  let focus: { x: number; z: number } | null = null;
  let lodFocus: { x: number; z: number } | null = null;
  const isNear = (t: TreeSpot) => {
    t.near = !focus || isNearTree(!!t.near, Math.hypot(t.x - focus.x, t.z - focus.z));
    return t.near;
  };
  const spotsOf = new Map<THREE.Object3D, TreeSpot[]>([
    [trunks, [...conifers, ...broad]],
    [cones, conifers],
    [blobs, broad],
  ]);
  /** Each leaf colour as its species' texture wants it, so that painting makes no colour per tree. */
  const tints = new Map<string, THREE.Color>();
  const tintOf = (species: Species, colour: string) => {
    const key = `${species}${colour}`;
    let tint = tints.get(key);
    if (!tint) tints.set(key, (tint = leafTint(species, new THREE.Color(colour))));
    return tint;
  };
  /** Colours and shows or hides the leaf meshes for the season: bare oaks in winter, a tint per tree otherwise. */
  const paintEz = (parts: Iterable<EzPart>) => {
    const season = lookSeason ?? 'summer';
    for (const part of parts) {
      const shown = leafLook(part.species, season, 0, 0).visible;
      part.leaves.visible = shown;
      if (!shown || part.spots.length === 0) continue;
      part.spots.forEach((t, i) => {
        const colour = leafColor(part.species, season, t.tint, Math.round(t.x * 100) * 7 + Math.round(t.z * 100));
        c.copy(tintOf(part.species, colour)).multiplyScalar(0.85 + t.tint * 0.3);
        part.leaves.setColorAt(i, c);
      });
      part.leaves.instanceColor!.needsUpdate = true;
    }
  };
  /** Trees still cross-fading, and when the last of those fades ends. */
  let fading_: TreeSpot[] = [];
  let fadeEnd = 0;
  /** A tree's opacity in `part` at `now`: fading out of the part it left, in to the one it joined, 1 otherwise. */
  const fadeOf = (part: EzPart, t: TreeSpot, now: number) =>
    t.fadeFrom === undefined ? 1 : fadeValue(t.fadeFrom === part.key, fadeProgress(now, t.fadeStart!));
  /** The model tier a tree wants from the current focus. Until the camera has one, the hill woods stay thin: there are thousands of them. */
  const wantedTier = (t: TreeSpot) => tierFor(t.stage, t.hill, t.hill ? !!focus && isNear(t) : isNear(t));
  /**
   * Packs the live trees into their variant's instanced meshes. With `cameraOnly`
   * (no tree has moved, grown or been hidden since the last pack) only the meshes whose list of trees changed are rewritten.
   */
  const replaceEz = (now = performance.now(), cameraOnly = false) => {
    if (!ez) return;
    const before = new Map<EzPart, TreeSpot[]>();
    for (const part of ez.parts.values()) {
      before.set(part, part.spots);
      part.spots = [];
    }
    const picks: TreeSpot[] = [];
    /** Whether a tree on the map is now drawn at another size, so its pick volume changes too. */
    let resized = false;
    // The first sort (no focus yet) is not a model change a player could see, so it does not fade.
    const canFade = lodFocus !== null;
    lodFocus = focus && { ...focus };
    fading_ = [];
    for (const t of live) {
      const tier = (t.tier = wantedTier(t));
      if (tier === 'none') {
        t.partKey = t.fadeFrom = undefined;
        continue;
      }
      let key = partKey(speciesOf(t.conifer), tier, t.variant, t.hill);
      // A running fade finishes before the tree takes another model: re-targeting it would drop the outgoing one at once.
      // `animateFade` repacks when the fades end, and the tree goes on from there.
      if (canFade && t.fadeFrom !== undefined && now - t.fadeStart! < FADE_MS && ez.parts.has(t.partKey!)) key = t.partKey!;
      const part = ez.parts.get(key);
      if (!part) continue;
      if (t.partKey !== undefined && t.partKey !== key && canFade && ez.parts.has(t.partKey)) {
        // A new model: keep drawing the old one while this one fades in.
        t.fadeFrom = t.partKey;
        t.fadeStart = now;
      } else if (t.fadeFrom !== undefined && (!canFade || now - t.fadeStart! >= FADE_MS || !ez.parts.has(t.fadeFrom) || t.fadeFrom === key)) {
        t.fadeFrom = undefined;
      }
      if (!t.hill && t.partKey !== key && ez.parts.has(t.partKey!)) resized ||= ezScale(ez.parts.get(t.partKey!)!, t) !== ezScale(part, t);
      t.partKey = key;
      part.spots.push(t);
      if (t.fadeFrom !== undefined) {
        ez.parts.get(t.fadeFrom)!.spots.push(t);
        fading_.push(t);
      }
      if (!t.hill) picks.push(t);
    }
    fadeEnd = fading_.reduce((e, t) => Math.max(e, t.fadeStart! + FADE_MS), 0);
    const changed: EzPart[] = [];
    for (const part of ez.parts.values()) {
      const was = before.get(part)!;
      const repack = !cameraOnly || was.length !== part.spots.length || part.spots.some((t, i) => t !== was[i]);
      if (part.spots.length > part.branches.instanceMatrix.count) grow(part);
      // Fades move on without the list changing, so opacities are checked even where nothing else is rewritten.
      let faded = repack;
      part.spots.forEach((t, i) => {
        const alpha = Math.fround(fadeOf(part, t, now));
        if (part.fade.getX(i) !== alpha) faded = true;
        part.fade.setX(i, alpha);
      });
      if (faded) part.fade.needsUpdate = true;
      spotsOf.set(part.branches, part.spots);
      spotsOf.set(part.leaves, part.spots);
      if (!repack) continue;
      changed.push(part);
      part.spots.forEach((t, i) => {
        q.setFromAxisAngle(up, t.rot);
        m.compose(at.set(t.x, t.y - 0.02, t.z), q, size.setScalar(ezScale(part, t)));
        part.branches.setMatrixAt(i, m);
        part.leaves.setMatrixAt(i, m);
      });
      for (const mesh of [part.branches, part.leaves]) {
        mesh.count = part.spots.length;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
    // The toy forest's trunks go with its crowns: the models bring their own.
    trunks.count = 0;
    spotsOf.set(trunks, []);
    // The pick volume: a tall cylinder round every standing forest tree, so a click on a gap between leaf cards still hits.
    if (!cameraOnly || resized) {
      picks.forEach((t, i) => {
        const part = ez!.parts.get(t.partKey!)!;
        q.setFromAxisAngle(up, t.rot);
        // The cylinder is as wide as the species' crown: a broad oak is not picked through a spruce-sized column.
        const h = ezScale(part, t);
        m.compose(at.set(t.x, t.y - 0.02, t.z), q, size.set(h * pickRadius(part.species), h, h * pickRadius(part.species)));
        ez!.pick.setMatrixAt(i, m);
      });
      ez.pick.count = picks.length;
      ez.pick.instanceMatrix.needsUpdate = true;
      ez.pick.computeBoundingSphere();
      spotsOf.set(ez.pick, picks);
    }
    paintEz(changed);
  };
  /** The branch and leaf meshes of a part with room for `capacity` trees. */
  const partMeshes = (model: TreeModel, name: (kind: string) => string, hill: boolean, capacity: number) => {
    const fade = createFadeAttribute(capacity);
    const branches = new THREE.InstancedMesh(withFade(model.branches, fade), fading(model.bark), capacity);
    const leaves = new THREE.InstancedMesh(withFade(model.leaves, fade), fading(model.leaf), capacity);
    // Colours exist from the start (paintEz skips bare or empty parts), so leaves never draw untinted.
    leaves.setColorAt(0, WHITE);
    branches.name = name('branches');
    leaves.name = name('leaves');
    for (const mesh of [branches, leaves]) {
      // The hill woods lie outside the village: they need no shadows.
      mesh.castShadow = !hill;
      mesh.receiveShadow = true;
      mesh.count = 0;
      if (!hill) mesh.customDepthMaterial = shadowOf(mesh === branches ? model.bark : model.leaf);
    }
    return { branches, leaves, fade };
  };
  /** Gives a part that has run out of room bigger meshes, half as much again as it needs. */
  const grow = (part: EzPart) => {
    const capacity = Math.min(part.limit, Math.ceil(part.spots.length * 1.5));
    const old = [part.branches, part.leaves];
    const next = partMeshes(part.model, (kind) => part.branches.name.replace('branches', kind), part.hill, capacity);
    for (const mesh of old) {
      const parent = mesh.parent!;
      spotsOf.delete(mesh);
      parent.remove(mesh);
      // The model's buffers are shared: only this mesh's own fade attribute and instances are freed with it.
      for (const name of Object.keys(mesh.geometry.attributes)) if (name !== FADE_ATTRIBUTE) mesh.geometry.deleteAttribute(name);
      mesh.geometry.setIndex(null);
      mesh.geometry.dispose();
      mesh.dispose();
      parent.add(freeze(mesh === part.branches ? next.branches : next.leaves));
    }
    Object.assign(part, next);
  };
  // One fade-aware copy of each shared material, for this forest only.
  const fadeMaterials = new Map<THREE.Material, THREE.Material>();
  const fading = <T extends THREE.Material>(base: T): T => {
    if (!fadeMaterials.has(base)) fadeMaterials.set(base, fadeMaterial(base));
    return fadeMaterials.get(base) as T;
  };
  const depthMaterials = new Map<THREE.Material, THREE.MeshDepthMaterial>();
  const shadowOf = (base: THREE.Material) => {
    if (!depthMaterials.has(base)) depthMaterials.set(base, fadeDepthMaterial(base));
    return depthMaterials.get(base)!;
  };
  /** Moves the cross-fades on; returns true when the last one just ended and the trees were repacked (the shadows then need redrawing). */
  const animateFade = (now: number) => {
    if (!ez || fading_.length === 0) return false;
    if (now >= fadeEnd) {
      replaceEz(now, true);
      return true;
    }
    for (const part of ez.parts.values()) {
      let touched = false;
      part.spots.forEach((t, i) => {
        if (t.fadeFrom === undefined) return;
        part.fade.setX(i, fadeOf(part, t, now));
        touched = true;
      });
      if (touched) part.fade.needsUpdate = true;
    }
    return false;
  };
  const upgrade = (lib: TreeLibrary) => {
    if (ez) return;
    const caps = new Map<string, number>();
    let near = 0;
    for (const t of allSpots) {
      const sp = speciesOf(t.conifer);
      const tiers = t.hill ? ['medium', 'far'] : ['small', 'medium', 'far'];
      for (const tier of tiers) {
        const key = partKey(sp, tier, t.variant, t.hill);
        caps.set(key, (caps.get(key) ?? 0) + 1);
      }
      if (!t.hill) near++;
    }
    const ezGroup = new THREE.Group();
    const parts = new Map<string, EzPart>();
    for (const species of ['spruce', 'oak'] as const)
      for (const tier of TREE_TIERS)
        for (const hill of tier === 'small' ? [false] : [false, true])
          for (let v = 0; v < VARIANTS; v++) {
            const key = partKey(species, tier, v, hill);
            const limit = caps.get(key) ?? 0;
            if (limit === 0) continue;
            const model = lib[species][tier][v];
            // Few hill trees are near enough for the full model at once, so those parts start small and grow.
            const capacity = hill && tier === 'medium' ? Math.min(limit, HILL_NEAR_SLOTS) : limit;
            const suffix = hill ? '-hill' : '';
            const meshes = partMeshes(model, (kind) => `${species}-${kind}-${tier}-${v}${suffix}`, hill, capacity);
            ezGroup.add(meshes.branches, meshes.leaves);
            parts.set(key, { key, species, tier, hill, model, limit, spots: [], ...meshes });
          }
    const pickGeo = pickGeometry();
    // Never drawn (the material is invisible) but still hit by rays.
    const pick = new THREE.InstancedMesh(pickGeo, new THREE.MeshBasicMaterial({ visible: false }), Math.max(1, near));
    pick.name = 'tree-pick';
    pick.count = 0;
    ezGroup.add(pick);
    ez = { parts, pick };
    cones.count = 0;
    blobs.count = 0;
    cones.visible = blobs.visible = false;
    group.add(freeze(ezGroup));
    group.visible = true;
    replaceEz();
  };
  const showToyTrees = () => {
    group.visible = true;
  };

  /** Tells the forest where the camera looks; trees take the right model once the focus has moved a few units. Returns whether any did (the shadows then need redrawing). */
  const setFocus = (x: number, z: number, now = performance.now()) => {
    focus = { x, z };
    if (!ez || (lodFocus && Math.hypot(lodFocus.x - x, lodFocus.z - z) <= LOD_STEP)) return false;
    if (live.every((t) => wantedTier(t) === t.tier)) {
      lodFocus = { x, z };
      return false;
    }
    replaceEz(now, true);
    return true;
  };
  const recolor = (season: Season) => {
    lookSeason = season;
    winterTrunks = season === 'winter';
    if (ez) {
      paintEz(ez.parts.values());
      return;
    }
    const f = FOLIAGE[season];
    conifers.forEach((t, i) => {
      c.set(f.conifer).multiplyScalar(0.8 + t.tint * 0.4);
      cones.setColorAt(i, c);
    });
    blobs.visible = !!f.broad;
    if (f.broad) {
      broad.forEach((t, i) => {
        c.set(f.broad![Math.floor(t.tint * f.broad!.length)]).multiplyScalar(0.85 + hash2(i, 3) * 0.3);
        blobs.setColorAt(i, c);
      });
      blobs.instanceColor!.needsUpdate = true;
    }
    cones.instanceColor!.needsUpdate = true;
    // Bare branches in winter: thin the broadleaf trunks out a little taller.
    broad.forEach((t, i) => {
      const k = season === 'winter' ? 1.6 : 1;
      q.setFromAxisAngle(up, t.rot);
      m.compose(new THREE.Vector3(t.x, t.y - 0.02, t.z), q, trunkScale(t, k));
      trunks.setMatrixAt(conifers.length + i, m);
    });
    trunks.instanceMatrix.needsUpdate = true;
  };
  /** Redraws every instance from the spots' current heights and looks. */
  const replace = () => {
    if (ez) {
      replaceEz();
      return;
    }
    place(trunks, conifers);
    place(trunks, broad, conifers.length, true);
    place(cones, conifers);
    place(blobs, broad);
    if (winterTrunks) recolor('winter');
    for (const mesh of [trunks, cones, blobs]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
  const reseat = (map: GameMap) => {
    for (const t of spots) t.y = footingHeight(map, t.x, t.z);
    replace();
  };
  const stages = new Map<number, TreeStage | 'gone'>();
  let seenDay = -1;
  let seenCount = -1;
  let seenStock = -1;
  const update = (state: GameState) => {
    // Redrawn on a new day, when nodes appear or vanish mid-day (a tree felled or planted), or when wood is cut
    // mid-day (stock only falls within a day, so its total changes); a load of an earlier day starts afresh.
    if (state.day < seenDay) stages.clear();
    let stock = 0;
    for (const n of state.nodes) if (n.kind === 'tree') stock += n.amount;
    if (state.day === seenDay && state.nodes.length === seenCount && stock === seenStock) return;
    seenDay = state.day;
    seenCount = state.nodes.length;
    seenStock = stock;
    let changed = false;
    for (const n of state.nodes) {
      if (n.kind !== 'tree' || n.plantedOn !== undefined) continue;
      const stage = treeStage(state, n);
      if (stages.get(n.id) === stage) continue;
      stages.set(n.id, stage);
      for (const t of byNode.get(n.id) ?? []) {
        t.look = treeLook(stage);
        t.stage = stage;
      }
      changed = true;
    }
    // A felled tree leaves its spot hidden.
    const present = new Set(state.nodes.map((n) => n.id));
    for (const [id, spotList] of byNode)
      if (!present.has(id) && stages.get(id) !== 'gone') {
        stages.set(id, 'gone');
        for (const t of spotList) {
          t.look = HIDDEN_LOOK;
          t.stage = 'gone';
        }
        changed = true;
      }
    if (changed) replace();
  };
  const byNode = new Map<number, TreeSpot[]>();
  for (const t of spots) if (t.nodeId !== undefined) byNode.set(t.nodeId, [...(byNode.get(t.nodeId) ?? []), t]);
  /**
   * Draws only the trees standing where `seen` says the land is explored: the instance lists are packed with the
   * visible trees and the meshes' counts cut to match, so hidden woods cost the GPU nothing.
   */
  const applyFog = (seen: (x: number, z: number) => boolean) => {
    live = allSpots.filter((t) => seen(t.x, t.z));
    if (ez) {
      replaceEz();
      return;
    }
    conifers = live.filter((t) => t.conifer);
    broad = live.filter((t) => !t.conifer);
    trunks.count = live.length;
    cones.count = conifers.length;
    blobs.count = broad.length;
    spotsOf.set(trunks, [...conifers, ...broad]);
    spotsOf.set(cones, conifers);
    spotsOf.set(blobs, broad);
    replace();
    if (lookSeason) recolor(lookSeason);
    for (const mesh of [cones, blobs]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  const treeNodeAt = (hit: THREE.Intersection) => {
    const spot = hit.instanceId === undefined ? undefined : spotsOf.get(hit.object)?.[hit.instanceId];
    return spot?.stage === 'gone' || spot?.look === HIDDEN_LOOK ? undefined : spot?.nodeId;
  };
  const outlines = new Map<number, { key: string; tree: THREE.Group }>();
  const outlineSource = (nodeId: number) => {
    const t = allSpots.find((o) => o.nodeId === nodeId);
    if (!t || t.stage === 'gone') return null;
    const crown = (t.look ?? FULL_LOOK).crown;
    // Once EZ-Tree is loaded, the part that draws this tree gives its real model (bare oaks show no leaves).
    const part = ez ? [...ez.parts.values()].find((p) => p.spots.includes(t) && (t.partKey === undefined || t.partKey === p.key)) : undefined;
    const leaves = part?.leaves.visible ?? true;
    // The same stand-in while the tree is unchanged; a new one once it is moved, regrown, cut or drawn with another model.
    const key = [part?.model.branches.uuid ?? 'toy', leaves, t.stage, t.x, t.y, t.z, t.scale, t.rot, crown, t.conifer].join();
    const old = outlines.get(nodeId);
    if (old?.key === key) return old.tree;
    const tree = new THREE.Group();
    if (part) {
      tree.add(new THREE.Mesh(part.model.branches));
      // The leaves keep their material: the outline follows their cut-out shape, not the square cards.
      if (leaves) tree.add(new THREE.Mesh(part.model.leaves, part.leaves.material));
      tree.scale.setScalar(ezScale(part, t));
    } else {
      tree.add(new THREE.Mesh(trunkGeo), new THREE.Mesh(t.conifer ? cones.geometry : blobs.geometry));
      tree.scale.setScalar(t.scale * crown);
    }
    tree.position.set(t.x, t.y - 0.02, t.z);
    tree.rotation.y = t.rot;
    outlines.set(nodeId, { key, tree });
    return tree;
  };
  group.visible = !opts.holdToyTrees;
  return { group: freeze(group), recolor, applyFog, reseat, update, treeNodeAt, outlineSource, upgrade, setFocus, animateFade, fading: () => fading_.length > 0, showToyTrees };
}

/** Rocks and bushes dotted around the hills and the forest edge. */
export function buildRocks(s: GameState): THREE.InstancedMesh {
  const { width, height } = s.map;
  const rnd = stream(7);
  const density = forestDensity(wildTrees(s.nodes), width, height);
  const spots: [number, number, number][] = [];
  for (let i = 0; i < 260; i++) {
    const x = -20 + rnd() * (width + 40);
    const z = -20 + rnd() * (height + 40);
    if (x > -0.5 && z > -0.5 && x < width + 0.5 && z < height + 0.5) {
      if (densityAt(density, x, z) < 0.3) continue;
    }
    spots.push([x, terrainHeight(s.map, x, z), z]);
  }
  const vineyards = vineyardPatchesFor(s);
  const geo = new THREE.DodecahedronGeometry(0.12, 0);
  const rocks = new THREE.InstancedMesh(geo, mat('#8f8a80', { flat: true }), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let placed = 0;
  spots.forEach(([x, y, z]) => {
    q.setFromEuler(e.set(rnd() * 3, rnd() * 3, rnd() * 3));
    const k = 0.6 + rnd() * 1.6;
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(k * 1.3, k * 0.7, k));
    // The vineyard slopes are cleared of stones; its numbers are still drawn, so no other rock changes.
    if (!inVineyardPatch(vineyards, x, z)) rocks.setMatrixAt(placed++, m);
  });
  rocks.count = placed;
  rocks.castShadow = rocks.receiveShadow = true;
  return freeze(rocks);
}

/**
 * The water's alpha: the lake polygon filled white and blurred, so the water fades out toward its edge. The mask covers
 * the polygon's bounding box, which the water mesh's UVs map onto.
 */
function shoreMask(points: [number, number][], x0: number, z0: number, w: number, h: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const PX = 16;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * PX);
  c.height = Math.ceil(h * PX);
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.filter = `blur(${PX * 0.18}px)`;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  points.forEach(([x, z], i) => (i ? ctx.lineTo((x - x0) * PX, (z - z0) * PX) : ctx.moveTo((x - x0) * PX, (z - z0) * PX)));
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

/** The village lake, shaped by the map's lake polygon: rippling water in summer, ice in winter, with lily pads and a jetty. */
export function buildPond(map: GameMap): {
  group: THREE.Group;
  setSeason: (s: Season) => void;
  animate: (t: number) => void;
  /** The sky colour the water mirrors. */
  setSky: (c: THREE.ColorRepresentation) => void;
  /** Whether the boat is out and rocking, so its shadow moves with real time. */
  rocking: () => boolean;
} {
  const poly = map.regions.find((r) => r.kind === 'pond');
  const level = map.waterLevel ?? 0;
  const group = new THREE.Group();
  group.position.y = level;
  if (!poly) return { group, setSeason: () => {}, animate: () => {}, setSky: () => {}, rocking: () => false };
  const points = poly.points;

  const x0 = Math.min(...points.map((p) => p[0]));
  const z0 = Math.min(...points.map((p) => p[1]));
  const w = Math.max(...points.map((p) => p[0])) - x0;
  const h = Math.max(...points.map((p) => p[1])) - z0;
  const mask = shoreMask(points, x0, z0, w, h);
  // The shape lies in the XY plane and the mesh is laid flat, which sends shape y to world -z.
  const geometry = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z))));
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - x0) / w, (pos.getY(i) + z0 + h) / h);
  const surface = waterMaterial();
  surface.material.alphaMap = mask;
  const water = new THREE.Mesh(geometry, surface.material);
  water.name = 'water';
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.02, 0);
  water.receiveShadow = true;
  group.add(water);

  const pads = new THREE.Group();
  pads.name = 'pads';
  const rnd = stream(3);
  const padCount = Math.min(14, Math.floor(polygonArea(points) * 1.5));
  for (let i = 0, tries = 0; i < padCount && tries < 200; tries++) {
    const px = x0 + rnd() * w;
    const pz = z0 + rnd() * h;
    if (distanceToPolygon([px, pz], points) > -0.2) continue;
    i++;
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.09 + rnd() * 0.05, 10, 0.4, Math.PI * 1.8), mat('#4f8a3a'));
    pad.rotation.set(-Math.PI / 2, 0, rnd() * 6);
    pad.position.set(px, 0.027, pz);
    pad.receiveShadow = true;
    pads.add(pad);
    if (rnd() < 0.35) {
      const flower = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), mat('#f6d6e6'));
      flower.position.set(pad.position.x + 0.02, 0.045, pad.position.z);
      flower.receiveShadow = true;
      pads.add(flower);
    }
  }
  group.add(pads);

  // A little wooden jetty for the fishers, from a dry bank out over the water.
  const jetty = new THREE.Group();
  jetty.name = 'jetty';
  // Start on the dry bank at the lake vertex nearest the village and point toward the lake's middle.
  const C = map.clearing ?? balance.map.clearing;
  const home = [C.x + C.w / 2, C.y + C.h / 2];
  let near = 0;
  points.forEach((p, i) => {
    if (Math.hypot(p[0] - home[0], p[1] - home[1]) < Math.hypot(points[near][0] - home[0], points[near][1] - home[1])) near = i;
  });
  const [bx, bz] = bankPoint(poly, near, 0.3);
  const [vx, vz] = points[near];
  jetty.position.set(bx, 0, bz);
  jetty.rotation.y = -Math.atan2(vz - bz, vx - bx);
  for (let i = 0; i < 5; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.4), mat('#8a6a45', { map: 'planks' }));
    plank.position.set(i * 0.17, 0.07, 0);
    plank.castShadow = plank.receiveShadow = true;
    jetty.add(plank);
  }
  for (const x of [0, 0.7]) for (const z of [-0.18, 0.18]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), mat('#5a4030'));
    post.position.set(x, 0.03, z);
    post.receiveShadow = true;
    jetty.add(post);
  }
  const boat = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#7a5232', { map: 'planks', side: THREE.DoubleSide }));
  boat.scale.set(0.4, 0.22, 0.16);
  boat.position.set(0.95, 0.05, 0.35);
  boat.castShadow = boat.receiveShadow = true;
  jetty.add(boat);
  group.add(jetty);
  freeze(group);
  // animate() moves these every frame.
  pads.matrixAutoUpdate = true;
  boat.matrixAutoUpdate = true;

  let frozen = false;
  const setSeason = (s: Season) => {
    frozen = s === 'winter';
    pads.visible = !frozen && s !== 'autumn';
    boat.visible = !frozen;
    surface.setSeason(s);
  };
  const animate = (t: number) => {
    if (frozen) return;
    pads.position.y = Math.sin(t * 1.3) * 0.002;
    boat.rotation.z = Math.sin(t * 0.9) * 0.05;
  };
  return { group, setSeason, animate, setSky: surface.setSky, rocking: () => !frozen };
}
