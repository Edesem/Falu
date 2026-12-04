import type { TreeStage } from '../sim/nodes';

/** How big a wild forest tree is drawn at each growth stage: the trunk (width and height) and the crown. A stump is a short trunk with no crown. */
export interface TreeLook {
  trunkWidth: number;
  trunkHeight: number;
  crown: number;
}

const LOOKS: Record<TreeStage, TreeLook> = {
  stump: { trunkWidth: 1.3, trunkHeight: 0.22, crown: 0.001 },
  sapling: { trunkWidth: 0.4, trunkHeight: 0.4, crown: 0.35 },
  young: { trunkWidth: 0.7, trunkHeight: 0.65, crown: 0.65 },
  mature: { trunkWidth: 1, trunkHeight: 1, crown: 1 },
};

export function treeLook(stage: TreeStage): TreeLook {
  return LOOKS[stage];
}
