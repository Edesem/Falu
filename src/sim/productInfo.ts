/**
 * What the Products tab says of each finished good: the chain of work that makes it, what stands in the way of each
 * step, and, for a product not yet learned, the first skill to learn and where it comes easier.
 */
import balance from './balance.json';
import { storedCraft, craftWord } from './craft';
import { fameLevel, fameProducts } from './fame';
import { JOB_SPECS } from './jobs';
import { BUILDING_LABELS } from './buildingLabels';
import { BUILDING_SPECS, type BuildingKind } from './map';
import { calendarOf } from './calendar';
import { nodeById, nodeGranting, type ProgressionNode } from './progression';
import type { GameState, WorkJob } from './state';
import { dailyForecast } from './tick';
import { daysToMature } from './vintage';
import { goodName, hasLearned, outputsOf, productDefs, recipes, stockOf } from './workshops';

export type StepState = 'ready' | 'notLearned' | 'notBuilt' | 'noWorkers' | 'short';

/** One place's part in a chain: who works where, and what a batch of theirs gives. */
export interface ProductStep {
  job: WorkJob;
  building: BuildingKind;
  output: string;
  /** Units a batch gives here; absent for the fields, which leave grain beside the food. */
  amount?: number;
  state: StepState;
  /** Why the step is short of a full day. */
  reason?: string;
  /** What holds the planting back while it is young. */
  note?: string;
}

export interface ProductInfo {
  id: string;
  name: string;
  learned: boolean;
  amount: number;
  /** What a day like today adds or takes. */
  change: number;
  quality: string;
  fame: number;
  steps: ProductStep[];
  /** The first skill still to learn, for a product not yet learned. */
  node?: ProgressionNode;
  /** The regions where some step of the chain gives more. */
  regions: string[];
}

const buildingOf = (job: WorkJob) => (Object.keys(BUILDING_SPECS) as BuildingKind[]).find((k) => BUILDING_SPECS[k].jobs?.[job])!;

/** The jobs that make `good`, those making its ingredients first. Grain has no recipe: the fields leave it. */
function chainTo(good: string): { job: WorkJob; output: string }[] {
  if (good === 'grain') return [{ job: 'farmer', output: good }];
  const made = Object.entries(recipes()).find(([, r]) => good in r.outputs);
  if (!made) return [];
  const [job, recipe] = made;
  return [...Object.keys(recipe.inputs).flatMap(chainTo), { job: job as WorkJob, output: good }];
}

/** Young vines and trees: what they cost the village until the oldest planting is grown. */
function youngNote(state: GameState, kind: BuildingKind): string | undefined {
  if (kind !== 'vineyard' && kind !== 'orchard') return undefined;
  const planted = state.buildings.filter((b) => b.done && b.kind === kind);
  const days = Math.min(...planted.map((b) => daysToMature(state, b)));
  if (!planted.length || days <= 0) return undefined;
  const left = `${days} ${days === 1 ? 'day' : 'days'}`;
  return kind === 'vineyard' ? `young vines, poor wine for ${left}` : `young trees, ${Math.round(balance.orchard.youngYield * 100)}% of a crop for ${left}`;
}

function step(state: GameState, job: WorkJob, output: string, workshops: ReturnType<typeof dailyForecast>['workshops']): ProductStep {
  const building = job === 'farmer' ? 'field' : buildingOf(job);
  const recipe = recipes()[job];
  const amount = recipe && outputsOf(state, recipe, job)[output];
  // The place itself, and any other the recipe asks for (the press house, for the vines).
  const places = [building, ...(recipe?.requires ? [recipe.requires] : [])];
  const unlearned = places.some((kind) => {
    const node = nodeGranting(kind);
    return node && !state.progression.taken.includes(node.id);
  });
  const missing = places.find((kind) => !state.buildings.some((b) => b.done && b.kind === kind));
  let now: StepState = 'ready';
  let reason: string | undefined;
  if (unlearned) now = 'notLearned';
  else if (missing) {
    now = 'notBuilt';
    if (missing !== building) reason = `no ${BUILDING_LABELS[missing].toLowerCase()}`;
  } else if (!state.villagers.some((v) => v.job === job)) now = 'noWorkers';
  else {
    // The fields have no recipe: only the season stops them.
    reason = recipe ? workshops[job]?.reason : JOB_SPECS[job].perDay[calendarOf(state.day).season] === 0 ? 'nothing to do in this season' : undefined;
    if (reason) now = 'short';
  }
  return { job, building, output, amount, state: now, reason, note: youngNote(state, building) };
}

/** The first skill to learn on the way to `node`: whatever it asks for comes before it. */
function firstMissing(state: GameState, node: ProgressionNode): ProgressionNode {
  const before = node.prerequisites.find((p) => !state.progression.taken.includes(p));
  return before ? firstMissing(state, nodeById(before)) : node;
}

function missingNode(state: GameState, id: string, steps: ProductStep[]): ProgressionNode | undefined {
  const taken = (n: ProgressionNode) => state.progression.taken.includes(n.id);
  const own = productDefs()[id].learnedWith;
  const wanted = [...steps.map((s) => nodeGranting(s.building)), own ? nodeById(own) : undefined];
  const node = wanted.find((n) => n && !taken(n));
  return node && firstMissing(state, node);
}

export function productInfo(state: GameState): ProductInfo[] {
  const forecast = dailyForecast(state);
  const delta: Partial<Record<string, number>> = forecast.delta;
  return fameProducts().map((id) => {
    const steps = chainTo(id).map(({ job, output }) => step(state, job, output, forecast.workshops));
    const learned = hasLearned(state, id);
    const regions = steps.flatMap((s) => Object.keys((balance.workshops as Record<string, { regionBonus?: Record<string, number> }>)[s.job]?.regionBonus ?? {}));
    return {
      id,
      name: goodName(id),
      learned,
      amount: Math.floor(stockOf(state, id)),
      change: delta[id] ?? 0,
      quality: craftWord(storedCraft(state, id)),
      fame: fameLevel(state, id),
      steps,
      node: learned ? undefined : missingNode(state, id, steps),
      regions: [...new Set(regions)],
    };
  });
}
