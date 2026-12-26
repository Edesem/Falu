import { cancelSite, moveBuilding, placeBuilding, removeDecoration, removePlot, rotateBuilding, startPlot } from './building';
import { placeBridge, removeBridge, resizeBridge, type BridgeSize } from './bridges';
import { DRAWN_NAMES, isDrawn } from './fieldShape';
import { enterFair, withdrawFair } from './regionalFair';
import { answerEvent, isLent } from './events';
import { recallHelpers, sendHelpers } from './helpers';
import { startProject } from './jointProject';
import { brokerDeal } from './broker';
import { setLucaChairWorker } from './lucaChair';
import { checkGoals, pinAmbition } from './goals';
import { claimIdentity } from './cultures';
import type { HungarianStyle } from './regionalStyles';
import { dayFractionOf, endTask, endRound, orderVillager, clearWalks, walkingOn, type OrderTarget } from './orders';
import { villagerPosition } from './positions';
import { assignment } from './assign';
import { answerSettlers, chooseNewcomers, dismissFestival, prepareFestival, unprepareFestival } from './festival';
import { trade, type Good } from './market';
import { hireOutBand } from './band';
import { buyUpgrade, hireCraftsperson } from './purchases';
import { cutField, drawField, removeField } from './fieldWork';
import { keepingSpots } from './keepSpots';
import { canWork, giveJob, hasRoomFor, isInFamilyTrade, joinFamilyTrade } from './jobs';
import type { BuildingKind, DrawnKind, HouseOptions } from './map';
import { fullName } from './names';
import { buildPaths, type PathDraft } from './pathBrush';
import { drawPath, removePath } from './paths';
import { startFromNearSide } from './roadwork';
import { dismissPromotion, learnNode } from './progression';
import { cancelTower, raiseTower } from './tower';
import { cancelHouseUpgrade, repairHouse, upgradeHouse, type UpgradeId } from './houseUpgrades';
import { lockProblem } from './unlocks';
import { clearBush, moveSheep, plantTree } from './nodes';
import balance from './balance.json';
import { addLog, ageGroupOf, familyOf, type Culture, type GameState, type Job, type Villager, type WorkJob, type Competition, tradeJobs } from './state';

export type Command =
  | { type: 'changeJobCount'; job: WorkJob; delta: 1 | -1 }
  | { type: 'setJob'; villagerId: number; job: Job; dayFraction?: number }
  | { type: 'orderVillager'; villagerId: number; target: OrderTarget }
  | { type: 'assignVillager'; villagerId: number; buildingId: number; dayFraction?: number }
  | { type: 'cancelOrder'; villagerId: number; dayFraction?: number }
  | { type: 'drawPath'; points: [number, number][] }
  | { type: 'removePath'; pathId: number }
  | ({ type: 'buildPaths' } & PathDraft)
  | { type: 'markPlot'; x: number; y: number }
  | { type: 'removePlot'; plotId: number }
  | { type: 'plantTree'; x: number; y: number }
  | { type: 'clearBush'; id: number }
  | { type: 'moveSheep'; id: number; x: number; y: number }
  | { type: 'placeBuilding'; kind: BuildingKind; x: number; y: number; rot: number; house?: HouseOptions }
  | { type: 'cancelSite'; buildingId: number }
  /** Starts a bridge over the river nearest the point; `rot` is its turn from square across. */
  | ({ type: 'placeBridge'; x: number; y: number; rot: number } & BridgeSize)
  /** Makes a bridge longer or wider by whole steps (negative is shorter, narrower). */
  | { type: 'resizeBridge'; buildingId: number; longer?: number; wider?: number }
  | { type: 'removeBridge'; buildingId: number }
  /** Draws a new field (or vineyard, orchard or reed bed: `kind`), or adds to the ones it touches. */
  | { type: 'drawField'; kind?: DrawnKind; points: [number, number][] }
  /** Takes a drawn shape out of every field under it. */
  | { type: 'cutField'; kind?: DrawnKind; points: [number, number][] }
  | { type: 'removeField'; buildingId: number }
  | { type: 'removeDecoration'; buildingId: number }
  | { type: 'moveBuilding'; buildingId: number; x: number; y: number; rot: number }
  | { type: 'rotateBuilding'; buildingId: number; steps: number }
  | { type: 'resolveDecision'; decisionId: number; accept: boolean; dayFraction?: number }
  | { type: 'dismissSummary' }
  | { type: 'setCozy'; cozy: boolean }
  | { type: 'setCompetition'; competition: Competition }
  | { type: 'enterFair'; contest: string }
  | { type: 'withdrawFair'; contest: string }
  | { type: 'dismissFair' }
  | { type: 'renameVillage'; name: string }
  | { type: 'setFeast'; amount: number }
  | { type: 'answerSettlers'; accept: boolean }
  | { type: 'chooseNewcomers'; picks: number[] }
  | { type: 'prepareFestival'; festival: string; choice: string }
  | { type: 'unprepareFestival'; festival: string; choice: string }
  | { type: 'dismissFestival' }
  | { type: 'setLucaChairWorker'; villagerId: number | null }
  | { type: 'claimIdentity'; culture: Culture; style?: HungarianStyle }
  | { type: 'trade'; neighbour: number; resource: Good; amount: number }
  | { type: 'sendHelpers'; count: number }
  | { type: 'recallHelpers' }
  | { type: 'startProject'; neighbour: number }
  | { type: 'brokerDeal' }
  | { type: 'buyUpgrade'; id: 'seed' | 'tools' }
  | { type: 'hireCraftsperson'; trade: string }
  | { type: 'hireOutBand' }
  | { type: 'closeMarket' }
  | { type: 'dismissGoalNotices' }
  | { type: 'pinAmbition'; id: string | null }
  | { type: 'learnNode'; id: string }
  | { type: 'dismissPromotion' }
  | { type: 'raiseTower'; buildingId: number }
  | { type: 'cancelTower'; buildingId: number }
  | { type: 'repairHouse'; buildingId: number }
  | { type: 'upgradeHouse'; buildingId: number; upgrade: UpgradeId; value?: string; inscription?: string }
  | { type: 'cancelHouseUpgrade'; buildingId: number }
  | { type: 'answerEvent'; option: number }
  | { type: 'dismissNews' };

/** The longest village name; the new-game box uses the same limit. */
export const MAX_VILLAGE_NAME = 30;

/** Why a villager out on an errand takes no job and no order: they would keep the errand's pay and lose their own job for good. */
const AWAY = 'They are away until their errand is done';

const GROUP_ORDER = { adult: 0, elder: 1, child: 2 } as const;

function pickForJob(state: GameState, job: WorkJob): Villager | undefined {
  const candidates = state.villagers.filter((v) => v.job === 'idle' && !v.task && canWork(v) && !isLent(state, v.id));
  const score = (v: Villager) =>
    (tradeJobs(familyOf(state, v)).includes(job) ? 0 : 10) + GROUP_ORDER[ageGroupOf(v)] - (v.skills[job] ?? 0);
  return candidates.sort((a, b) => score(a) - score(b))[0];
}

function pickToRelease(state: GameState, job: WorkJob): Villager | undefined {
  const workers = state.villagers.filter((v) => v.job === job);
  const score = (v: Villager) => (isInFamilyTrade(state, v) ? 10 : 0) + (v.skills[job] ?? 0);
  return workers.sort((a, b) => score(a) - score(b))[0];
}

/** Applies a player command. Returns null on success, or why it was refused. A success may finish a goal. */
export function applyCommand(state: GameState, cmd: Command): string | null {
  const spotOf = (v: Villager) => villagerPosition(state, v, state.dayClock, true);
  const refusal = walkingOn(state, mayBuild(state, cmd), spotOf, () => runCommand(state, cmd));
  if (refusal === null) checkGoals(state);
  return refusal;
}

/** Whoever has the builder's job, or may be given it by this command. */
function mayBuild(state: GameState, cmd: Command): Villager[] {
  const named = cmd.type === 'resolveDecision' ? state.decisions.find((d) => d.id === cmd.decisionId)?.villagerId : 'villagerId' in cmd ? cmd.villagerId : undefined;
  const hiring = cmd.type === 'changeJobCount' && cmd.job === 'builder' && cmd.delta > 0;
  const recalled = cmd.type === 'recallHelpers' ? (state.regional?.help?.villagers ?? []) : [];
  return state.villagers.filter((v) => v.job === 'builder' || v.id === named || recalled.includes(v.id) || (hiring && v.job === 'idle'));
}

function runCommand(state: GameState, cmd: Command): string | null {
  switch (cmd.type) {
    case 'setLucaChairWorker':
      return setLucaChairWorker(state, cmd.villagerId);
    case 'changeJobCount': {
      if (cmd.delta > 0 && !hasRoomFor(state, cmd.job)) return 'No free places for this job — build more';
      const v = cmd.delta > 0 ? pickForJob(state, cmd.job) : pickToRelease(state, cmd.job);
      if (!v) return cmd.delta > 0 ? 'Nobody free to take this job' : null;
      if (cmd.delta < 0) endRound(state, v);
      giveJob(state, v, cmd.delta > 0 ? cmd.job : 'idle');
      return null;
    }
    case 'setJob': {
      const v = state.villagers.find((x) => x.id === cmd.villagerId);
      if (!v) return 'No such villager';
      if (isLent(state, v.id)) return AWAY;
      if (cmd.job !== 'idle' && !canWork(v)) return 'Too young to work';
      if (v.job !== cmd.job && !hasRoomFor(state, cmd.job)) return 'No free places for this job — build more';
      endTask(state, v, dayFractionOf(cmd.dayFraction), { restoreJob: false }); // choosing a job by hand replaces any order
      if (v.job !== cmd.job) endRound(state, v, dayFractionOf(cmd.dayFraction));
      v.job = cmd.job;
      v.stay = undefined;
      return null;
    }
    case 'orderVillager': {
      // The walk starts where the villager is drawn, worked out here (the sim knows their job route) rather than taken from the client.
      const v = state.villagers.find((x) => x.id === cmd.villagerId);
      if (!v) return 'No such villager';
      if (isLent(state, v.id)) return AWAY;
      return orderVillager(state, v.id, cmd.target, villagerPosition(state, v, dayFractionOf(cmd.target.dayFraction), true));
    }
    case 'assignVillager': {
      const v = state.villagers.find((x) => x.id === cmd.villagerId);
      if (!v) return 'No such villager';
      if (isLent(state, v.id)) return AWAY;
      const next = assignment(state, v, cmd.buildingId, cmd.dayFraction);
      return next !== null && typeof next === 'object' ? runCommand(state, next) : next;
    }
    case 'cancelOrder': {
      const v = state.villagers.find((x) => x.id === cmd.villagerId);
      if (!v) return 'No such villager';
      endTask(state, v, dayFractionOf(cmd.dayFraction));
      return null;
    }
    case 'drawPath':
    {
      const refusal = lockProblem(state, 'street') ?? drawPath(state, cmd.points, { planned: true });
      if (refusal === null) startFromNearSide(state);
      return refusal;
    }
    case 'removePath':
      return removePath(state, cmd.pathId);
    case 'buildPaths':
      return lockProblem(state, 'street') ?? buildPaths(state, cmd);
    case 'markPlot':
      return startPlot(state, cmd.x, cmd.y);
    case 'removePlot':
      return removePlot(state, cmd.plotId);
    case 'plantTree': {
      const refusal = plantTree(state, cmd.x, cmd.y);
      const trunk = 2 * balance.orders.collision.radius.tree;
      if (refusal === null) clearWalks(state, { x: cmd.x, y: cmd.y, rot: 0, w: trunk, h: trunk }, 'the new sapling');
      return refusal;
    }
    case 'clearBush':
      return clearBush(state, cmd.id);
    case 'moveSheep':
      return moveSheep(state, cmd.id, cmd.x, cmd.y);
    case 'placeBuilding':
      return placeBuilding(state, cmd.kind, cmd.x, cmd.y, cmd.rot, cmd.house);
    case 'placeBridge':
      return placeBridge(state, cmd.x, cmd.y, cmd.rot, cmd);
    case 'resizeBridge':
      return keepingSpots(state, (v) => villagerPosition(state, v, state.dayClock, true), () => resizeBridge(state, cmd.buildingId, cmd), 'the bridge');
    case 'removeBridge':
      return keepingSpots(state, (v) => villagerPosition(state, v, state.dayClock, true), () => removeBridge(state, cmd.buildingId, (v) => villagerPosition(state, v, state.dayClock, true)), 'the bridge');
    case 'moveBuilding':
      return keepingSpots(state, (v) => villagerPosition(state, v, state.dayClock, true), () => moveBuilding(state, cmd.buildingId, cmd.x, cmd.y, cmd.rot), 'the moved building');
    case 'rotateBuilding':
      return keepingSpots(state, (v) => villagerPosition(state, v, state.dayClock, true), () => rotateBuilding(state, cmd.buildingId, cmd.steps));
    case 'drawField':
      return drawField(state, cmd.points, cmd.kind);
    case 'cutField':
      return keepingSpots(state, (v) => villagerPosition(state, v, state.dayClock, true), () => cutField(state, cmd.points, cmd.kind), `the ${DRAWN_NAMES[cmd.kind ?? 'field']}`);
    case 'removeField': {
      const kind = state.buildings.find((b) => b.id === cmd.buildingId)?.kind;
      const what = `the ${kind && isDrawn(kind) ? DRAWN_NAMES[kind] : 'field'}`;
      return keepingSpots(state, (v) => villagerPosition(state, v, state.dayClock, true), () => removeField(state, cmd.buildingId), what);
    }
    case 'removeDecoration':
      return removeDecoration(state, cmd.buildingId);
    case 'cancelSite':
      return keepingSpots(state, (v) => villagerPosition(state, v, state.dayClock, true), () => cancelSite(state, cmd.buildingId), 'the building');
    case 'resolveDecision':
      return resolveDecision(state, cmd.decisionId, cmd.accept, cmd.dayFraction);
    case 'dismissSummary':
      state.summary = undefined;
      return null;
    case 'renameVillage': {
      const name = cmd.name.trim().slice(0, MAX_VILLAGE_NAME);
      if (!name) return 'The village needs a name.';
      state.villageName = name;
      return null;
    }
    case 'setCompetition':
      state.settings.competition = cmd.competition;
      if (cmd.competition !== 'ambitious' && state.regional) {
        delete state.regional.courted;
        delete state.regional.quietUntil;
      }
      if (cmd.competition === 'off' && state.regional) {
        delete state.regional.entries;
        delete state.regional.fair;
        delete state.regional.card;
      }
      return null;
    case 'enterFair':
      return enterFair(state, cmd.contest);
    case 'withdrawFair':
      return withdrawFair(state, cmd.contest);
    case 'dismissFair':
      if (state.regional) delete state.regional.card;
      return null;
    case 'setCozy':
      state.settings.cozy = cmd.cozy;
      return null;
    case 'setFeast':
      state.festival.feast = Math.max(0, Math.min(Math.round(cmd.amount), Math.floor(state.resources.food)));
      return null;
    case 'answerSettlers':
      return answerSettlers(state, cmd.accept);
    case 'chooseNewcomers':
      return chooseNewcomers(state, cmd.picks);
    case 'prepareFestival':
      return prepareFestival(state, cmd.festival, cmd.choice);
    case 'unprepareFestival':
      return unprepareFestival(state, cmd.festival, cmd.choice);
    case 'dismissFestival':
      return dismissFestival(state);
    case 'claimIdentity':
      return claimIdentity(state, cmd.culture, cmd.style);
    case 'sendHelpers':
      return sendHelpers(state, cmd.count);
    case 'recallHelpers':
      return recallHelpers(state);
    case 'brokerDeal':
      return brokerDeal(state);
    case 'startProject':
      return startProject(state, cmd.neighbour);
    case 'trade':
      return trade(state, cmd.neighbour, cmd.resource, cmd.amount);
    case 'buyUpgrade':
      return buyUpgrade(state, cmd.id);
    case 'hireCraftsperson':
      return hireCraftsperson(state, cmd.trade);
    case 'hireOutBand':
      return hireOutBand(state);
    case 'closeMarket':
      if (state.market) state.market.open = false;
      return null;
    case 'dismissGoalNotices':
      state.goals.notices = [];
      return null;
    case 'pinAmbition':
      return pinAmbition(state, cmd.id);
    case 'learnNode':
      return learnNode(state, cmd.id);
    case 'dismissPromotion':
      dismissPromotion(state);
      return null;
    case 'upgradeHouse':
      return upgradeHouse(state, cmd.buildingId, cmd.upgrade, cmd.value, cmd.inscription);
    case 'raiseTower':
      return raiseTower(state, cmd.buildingId);
    case 'cancelTower':
      return cancelTower(state, cmd.buildingId);
    case 'repairHouse':
      return repairHouse(state, cmd.buildingId);
    case 'cancelHouseUpgrade':
      return cancelHouseUpgrade(state, cmd.buildingId);
    case 'answerEvent':
      return answerEvent(state, cmd.option);
    case 'dismissNews':
      state.news = [];
      return null;
  }
}

function resolveDecision(state: GameState, id: number, accept: boolean, dayFraction?: number): string | null {
  const d = state.decisions.find((x) => x.id === id);
  if (!d) return 'Nothing to decide';
  if (isLent(state, d.villagerId)) return AWAY; // the card waits until they are back
  state.decisions = state.decisions.filter((x) => x !== d);
  const v = state.villagers.find((x) => x.id === d.villagerId);
  if (!v) return null;
  endTask(state, v, dayFractionOf(dayFraction), { restoreJob: false }); // a job chosen for them replaces any order
  if (accept) {
    giveJob(state, v, hasRoomFor(state, d.wish) ? d.wish : 'idle');
    addLog(state, 'people', `${fullName(state, v)} sets out to become a ${d.wish.replace(/([A-Z])/g, ' $1').toLowerCase()}.`);
  } else {
    joinFamilyTrade(state, v);
    familyOf(state, v).grievanceUntilDay = state.day + balance.comingOfAge.refusalMoodDays;
    addLog(state, 'people', `${fullName(state, v)} stays in the family trade, a little disappointed.`);
  }
  return null;
}
