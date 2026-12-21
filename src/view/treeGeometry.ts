import * as THREE from 'three';

/** Vertices per leaf card (a quad), as EZ-Tree builds them. */
const CARD_VERTS = 4;

export interface CrownNormalOptions {
  /**
   * Point away from the vertical axis through the centre instead of from the centre itself: for a conical crown
   * (spruce), whose leaves face outward from the trunk, not out of a ball.
   */
  axis?: boolean;
  /** With `axis`: how far up the normals tilt (added to the unit outward direction before normalising). */
  lift?: number;
}

/**
 * Leaf normals that point outward from the crown's centre, so a crown has a lit side and a shaded side instead of
 * every card catching light by its own random facing. A leaf at the centre points up.
 */
export function crownNormals(positions: ArrayLike<number>, centre: readonly [number, number, number], opts: CrownNormalOptions = {}): Float32Array {
  const out = new Float32Array(positions.length);
  const lift = opts.lift ?? 0;
  for (let i = 0; i < positions.length; i += 3) {
    let dx = positions[i] - centre[0];
    let dy = opts.axis ? 0 : positions[i + 1] - centre[1];
    let dz = positions[i + 2] - centre[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) {
      dx = dz = 0;
      dy = 1;
    } else {
      dx /= len;
      dy /= len;
      dz /= len;
      if (opts.axis) dy += lift;
    }
    const n = Math.hypot(dx, dy, dz) || 1;
    out[i] = dx / n;
    out[i + 1] = dy / n;
    out[i + 2] = dz / n;
  }
  return out;
}

export interface CrownShapeBounds {
  /** Horizontal distance from the centre to the crown's edge. */
  radius: number;
  bottom: number;
  top: number;
}

/**
 * A grey vertex colour per leaf vertex (three channels each): 1 on the outer, upper crown, down to about 0.6 deep
 * inside and low down. A cheap ambient occlusion: inner leaves read as shaded without a shadow pass.
 */
export function crownShade(positions: ArrayLike<number>, centre: readonly [number, number, number], b: CrownShapeBounds): Float32Array {
  const out = new Float32Array(positions.length);
  const span = Math.max(1e-6, b.top - b.bottom);
  for (let i = 0; i < positions.length; i += 3) {
    const out01 = Math.min(1, Math.hypot(positions[i] - centre[0], positions[i + 2] - centre[2]) / Math.max(1e-6, b.radius));
    const high = Math.min(1, Math.max(0, (positions[i + 1] - b.bottom) / span));
    const v = 0.62 + 0.38 * (0.55 * out01 + 0.45 * high);
    out[i] = out[i + 1] = out[i + 2] = v;
  }
  return out;
}

export function leafCardCount(g: THREE.BufferGeometry): number {
  return g.attributes.position.count / CARD_VERTS;
}

/**
 * Moves every leaf card whose lowest corner is below `floor` straight up, whole, until that corner sits on the floor.
 * A tree's leaf cards are big (about a fifth of its height on an oak), so one hanging off a low twig would reach the
 * ground and hide the trunk; lifted, it still hangs from about the same twig. A card that would then reach above
 * `ceiling` (the far tier's grown cards can) is squashed to fit between the two, so the tree keeps its height.
 */
export function liftLeafCards(g: THREE.BufferGeometry, floor: number, ceiling = Infinity): void {
  const pos = g.attributes.position;
  for (let c = 0; c < leafCardCount(g); c++) {
    let low = Infinity;
    let high = -Infinity;
    for (let v = 0; v < CARD_VERTS; v++) {
      low = Math.min(low, pos.getY(c * CARD_VERTS + v));
      high = Math.max(high, pos.getY(c * CARD_VERTS + v));
    }
    if (low >= floor) continue;
    const squash = Math.min(1, (ceiling - floor) / Math.max(1e-9, high - low));
    for (let v = 0; v < CARD_VERTS; v++) pos.setY(c * CARD_VERTS + v, floor + (pos.getY(c * CARD_VERTS + v) - low) * squash);
  }
  pos.needsUpdate = true;
}

/**
 * A copy of a leaf mesh with only every `keepEvery`-th card, each grown by `grow` about its own centre: the same crown
 * outline with fewer cards, for the far tier (leaves first, branches last: at a distance only the outline shows).
 */
export function thinLeafCards(g: THREE.BufferGeometry, keepEvery: number, grow: number): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const nor = g.attributes.normal;
  const kept: number[] = [];
  for (let c = 0; c < leafCardCount(g); c += keepEvery) kept.push(c);
  const p = new Float32Array(kept.length * CARD_VERTS * 3);
  const t = new Float32Array(kept.length * CARD_VERTS * 2);
  const n = nor ? new Float32Array(kept.length * CARD_VERTS * 3) : null;
  const idx: number[] = [];
  kept.forEach((c, k) => {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let v = 0; v < CARD_VERTS; v++) {
      cx += pos.getX(c * CARD_VERTS + v) / CARD_VERTS;
      cy += pos.getY(c * CARD_VERTS + v) / CARD_VERTS;
      cz += pos.getZ(c * CARD_VERTS + v) / CARD_VERTS;
    }
    for (let v = 0; v < CARD_VERTS; v++) {
      const s = c * CARD_VERTS + v;
      const d = k * CARD_VERTS + v;
      p[d * 3] = cx + (pos.getX(s) - cx) * grow;
      p[d * 3 + 1] = cy + (pos.getY(s) - cy) * grow;
      p[d * 3 + 2] = cz + (pos.getZ(s) - cz) * grow;
      if (uv) {
        t[d * 2] = uv.getX(s);
        t[d * 2 + 1] = uv.getY(s);
      }
      if (n && nor) {
        n[d * 3] = nor.getX(s);
        n[d * 3 + 1] = nor.getY(s);
        n[d * 3 + 2] = nor.getZ(s);
      }
    }
    const b = k * CARD_VERTS;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(t, 2));
  if (n) out.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  out.setIndex(idx);
  return out;
}

/**
 * Only the first branches of a branch mesh. EZ-Tree builds branches in order, trunk first, then level 1, and so on,
 * each as `sections` rings of `segments` quads: (sections + 1) * (segments + 1) vertices and sections * segments * 6
 * indices. `groups` lists runs of branches that share a size: `[sections, segments, count]` each, in build order.
 */
export function leadingBranches(g: THREE.BufferGeometry, groups: ReadonlyArray<readonly [number, number, number]>): THREE.BufferGeometry {
  let verts = 0;
  let indices = 0;
  for (const [sections, segments, count] of groups) {
    verts += (sections + 1) * (segments + 1) * count;
    indices += sections * segments * 6 * count;
  }
  const index = g.index!.array.slice(0, indices);
  // If the sizes do not fit the mesh (a generator change, a miscounted level), a slice would cut a branch in half: keep it whole.
  let top = 0;
  for (let i = 0; i < index.length; i++) if (index[i] > top) top = index[i];
  if (indices > g.index!.count || verts > g.attributes.position.count || top >= verts) return g;
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) {
    const a = attr as THREE.BufferAttribute;
    out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(0, verts * a.itemSize), a.itemSize, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

/**
 * Only the lower `keep` sections of a branch mesh's trunk (all of them by default): a stub. The trunk is built first, ring
 * by ring from the ground, so the first rings are its foot (see `leadingBranches`).
 */
export function trunkStub(g: THREE.BufferGeometry, sections: number, segments: number, keep = sections): THREE.BufferGeometry {
  return leadingBranches(g, [[Math.min(keep, sections), segments, 1]]);
}
