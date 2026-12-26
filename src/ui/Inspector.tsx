import { useEffect, useState } from 'react';
import { calendarOf } from '../sim/calendar';
import { geesePerPen } from '../sim/geese';
import { styleOf } from '../sim/regionalStyles';
import { isLent } from '../sim/events';
import { findSite, isBuilding } from '../sim/sites';
import { creditLine } from '../sim/credit';
import { HUT_TAKES } from '../sim/orders';
import { stoneInCircle } from '../sim/nodeWork';
import { BUILDING_SPECS } from '../sim/map';
import { canWork, jobsOpenTo, skillBonuses } from '../sim/jobs';
import { BridgeCard } from './BridgeCard';
import { Icon } from './icons';
import { siteStatus, type SiteStatus } from '../sim/siteStatus';
import { craftToday, craftWord } from '../sim/craft';
import balance from '../sim/balance.json';
import { bearsBerries, isBareBush, isSapling, saplingSeasonsLeft } from '../sim/nodes';
import { treeSpeciesAt } from '../sim/treeSpecies';
import { forestOutlook } from '../sim/forestOutlook';
import { moveCost, storageCap } from '../sim/building';
import { hallStage, TIERS } from '../sim/progression';
import { fullName } from '../sim/names';
import { explorers, isKnown, placeDef, rumourText } from '../sim/places';
import { ageGroupOf, familyOf, JOBS, type GameState, type Job, type Task, type Villager, type WorkJob } from '../sim/state';
import { BUILDING_LABELS, fmtCost, JOB_LABELS, peopleLabel } from './labels';
import { NODE_LABELS, TREE_LABELS, NODE_YIELD_LABELS, RESOURCE_LABELS } from './labels';
import { goodName, isProduct, outputsOf, productDefs, recipes, stockOf, workshopJobsOf, workshopStatus } from '../sim/workshops';
import { daysToMature, goodEnoughForFame, winePercent } from '../sim/vintage';
import type { Building, BuildingKind } from '../sim/map';
import { HouseCard } from './HouseCard';
import { TowerCard } from './TowerCard';
import { isChurch } from '../sim/churches';
import { PixelSelect } from './PixelSelect';
import { useUi } from './uiState';
import { fieldArea, fieldPlaces } from '../sim/fields';
import { areaPerWorker, DRAWN_JOBS, DRAWN_NAMES, isDrawn } from '../sim/fieldShape';
import type { DrawnKind } from '../sim/map';
import { sharedPlace } from '../sim/workShare';
import { fieldMetres, fieldTool, workersText } from '../view/fieldDraft';
import { useGame } from './useGame';

const PLURALS = { tree: 'trees', stone: 'stones', bush: 'berry bushes', outcrop: 'rock outcrops', sheep: 'sheep' } as const;

const jobOptions = (jobs: Job[]) => jobs.map((j) => ({ value: j, label: JOB_LABELS[j], icon: j }));

function orderText(state: GameState, task: Task): string {
  if (task.type === 'go' && task.placeId !== undefined) return 'Off to see what is out there';
  if (task.type === 'go') return task.walked >= 1 ? 'Spending the day where you sent them' : 'Walking where you sent them';
  if (task.type === 'build') {
    const b = findSite(state, task.buildingId);
    return `Building the ${!b ? 'site' : isBuilding(b) ? BUILDING_LABELS[b.kind].toLowerCase() : 'house plot'}`;
  }
  return `Gathering ${NODE_YIELD_LABELS[task.kind]} until the ${PLURALS[task.kind]} nearby run out`;
}

export function Inspector() {
  const game = useGame();
  const { selection, select, notify, setTool, follow, followVillager } = useUi();
  const { state } = game;
  if (!selection) return null;
  const close = (
    <button className="small close" aria-label="Close" onClick={() => select(null)}>
      <Icon name="close" />
    </button>
  );

  if (selection.type === 'villagers') {
    const group = selection.ids.map((id) => state.villagers.find((x) => x.id === id)).filter((v): v is NonNullable<typeof v> => !!v);
    if (group.length === 0) return null;
    // A job chosen for a group goes to the grown-ups only; a child is given one from their own card.
    const away = group.filter((v) => isLent(state, v.id)).length;
    const grownUps = group.filter((v) => ageGroupOf(v) !== 'child' && !isLent(state, v.id));
    const open = new Set(grownUps.flatMap((v) => jobsOpenTo(state, v)));
    return (
      <section className="panel inspector">
        {close}
        <h2>{group.length} villagers</h2>
        <p className="order">Right-click (or press and hold) a tree, stone, bush or building site to send them all there, or the ground to walk them to a spot.</p>
        {away > 0 && <p className="order">{away} away on an errand</p>}
        {grownUps.length > 0 && (
          <div className="select-row">
            <span aria-hidden="true">Job</span>
            <PixelSelect
              key={selection.ids.join()}
              label="Job"
              value=""
              placeholder="Set job for all…"
              options={jobOptions(JOBS.filter((j) => open.has(j)))}
              onPick={(job) => {
                const refusals = grownUps.map((v) => game.dispatch({ type: 'setJob', villagerId: v.id, job, dayFraction: game.dayFraction })).filter(Boolean);
                notify(refusals.length === 0 ? null : refusals.length === grownUps.length ? refusals[0] : `${refusals.length} of ${grownUps.length} could not take that job: ${refusals[0]}`);
              }}
            />
          </div>
        )}
        <button
          className="small"
          onClick={() => notify(group.map((v) => game.dispatch({ type: 'cancelOrder', villagerId: v.id, dayFraction: game.dayFraction })).find(Boolean) ?? null)}
        >
          Cancel orders
        </button>
      </section>
    );
  }

  if (selection.type === 'villager') {
    const v = state.villagers.find((x) => x.id === selection.id);
    if (!v) return null;
    const fam = familyOf(state, v);
    const spouse = state.villagers.find((x) => x.id === v.spouseId);
    const following = follow?.id === v.id;
    const away = isLent(state, v.id);
    const partner = spouse ?? state.villagers.find((x) => x.id === v.betrothedId);
    return (
      <section className="panel inspector villager-card">
        {close}
        <h2>{fullName(state, v)}</h2>
        <p className="facts">
          {v.age} years ({ageGroupOf(v)}) · {peopleLabel(fam.culture, styleOf(state, fam))}
        </p>
        {partner && (
          <p className="facts">
            {partner === spouse ? 'Married to' : 'Courting'} {fullName(state, partner)}
          </p>
        )}
        <button className="small follow" aria-pressed={following} title={following ? 'Stop following' : 'Keep the camera on them'} onClick={() => followVillager(following ? null : v.id)}>
          <Icon name="follow" /> Follow
        </button>
        {canWork(v) && !away && (
          <div className="select-row">
            <span aria-hidden="true">Job</span>
            <PixelSelect
              key={v.id}
              label="Job"
              value={v.job}
              options={jobOptions(jobsOpenTo(state, v))}
              onPick={(job) => notify(game.dispatch({ type: 'setJob', villagerId: v.id, job, dayFraction: game.dayFraction }))}
            />
          </div>
        )}
        <p className="order">{away ? 'Away until their errand is done' : v.task ? orderText(state, v.task) : 'Right-click (or press and hold) a tree, stone, bush, sheep or building site to send them there, or the ground to walk them.'}</p>
        {v.carrying && v.carrying.amount >= 1 && (
          <p className="carrying">
            Carrying {Math.floor(v.carrying.amount + 1e-6)} {RESOURCE_LABELS[v.carrying.resource].toLowerCase()}
          </p>
        )}
        {v.task && (
          <button className="small" onClick={() => notify(game.dispatch({ type: 'cancelOrder', villagerId: v.id, dayFraction: game.dayFraction }))}>
            Cancel order
          </button>
        )}
        <SkillList state={state} villager={v} />
      </section>
    );
  }

  if (selection.type === 'place') {
    const p = state.places.find((x) => x.id === selection.id);
    const def = p && placeDef(p.kind);
    if (!p || !def || !isKnown(p)) return null;
    const going = state.villagers.filter((v) => v.task?.type === 'go' && v.task.placeId === p.id);
    return (
      <section className="panel inspector">
        {close}
        <h2>{p.seenOn === undefined ? 'A rumour' : def.name}</h2>
        {p.visitedOn !== undefined ? (
          <p>Your people know this place well now.</p>
        ) : (
          <>
            <p>{p.seenOn === undefined ? rumourText(state, p) : `${def.rumour} Nobody has taken a closer look yet.`}</p>
            {p.leavesOn !== undefined && p.leavesOn > state.day && <p>Only here for {p.leavesOn - state.day} more {p.leavesOn - state.day === 1 ? 'day' : 'days'}.</p>}
            {going.length > 0 ? (
              <p className="order">{going.map((v) => fullName(state, v)).join(', ')} {going.length === 1 ? 'is' : 'are'} on the way.</p>
            ) : (
              <>
                {explorers(state).map((v) => (
                  <p key={v.id}>
                    <button onClick={() => notify(game.dispatch({ type: 'orderVillager', villagerId: v.id, target: { type: 'place', id: p.id, dayFraction: game.dayFraction } }))}>
                      Send {fullName(state, v)}{v.job === 'idle' && !v.task ? ' (idle)' : ''}
                    </button>
                  </p>
                ))}
                <p className="order">Or click any villager, then the mark over the place.</p>
              </>
            )}
          </>
        )}
      </section>
    );
  }

  if (selection.type === 'node') {
    const n = state.nodes.find((x) => x.id === selection.id);
    if (!n) return null;
    const name = n.kind === 'tree' ? TREE_LABELS[treeSpeciesAt(state.map, n.x, n.y)] : NODE_LABELS[n.kind];
    const bare = isBareBush(n);
    const sapling = isSapling(state, n);
    const left = saplingSeasonsLeft(state, n);
    const resting = n.kind === 'bush' && !bare && !bearsBerries(state.day);
    return (
      <section className="panel inspector">
        {close}
        <h2>{sapling ? `${name} sapling` : bare ? 'Bare bush' : name}</h2>
        <p>
          {sapling
            ? `You planted this; it can be cut in ${left} ${left === 1 ? 'season' : 'seasons'}`
            : bare
            ? 'Picked clean; it fruits again next summer'
            : resting
              ? 'No berries now; they ripen in summer'
              : `${Math.ceil(n.amount)} ${NODE_YIELD_LABELS[n.kind]} left`}
        </p>
        {n.kind === 'stone' && <p>Once used up, this stone is gone for good.</p>}
        {n.kind === 'sheep' && <p>Send a villager to slaughter it for meat. You can also drag it to a better spot.</p>}
        {n.kind === 'bush' && (
          <p>
            <button
              className="small"
              onClick={() => {
                const refusal = game.dispatch({ type: 'clearBush', id: n.id });
                notify(refusal);
                if (!refusal) select(null);
              }}
            >
              Clear away ({fmtCost(balance.nodes.bush.clearCost)})
            </button>
          </p>
        )}
        {n.kind === 'outcrop' && <p>A quarry near it can work this rock for a long time, but not for ever.</p>}
      </section>
    );
  }

  const b = state.buildings.find((x) => x.id === selection.id);
  if (!b) return null;
  const fam = state.families.find((f) => f.id === b.familyId);
  return (
    <section className="panel inspector">
      {close}
      <h2>{b.kind === 'villageHall' ? hallStage(state).en : BUILDING_LABELS[b.kind]}</h2>
      {b.done && b.built && <p className="facts">{creditLine(state, b)}</p>}
      {b.kind === 'villageHall' && <HallCard state={state} />}
      {b.kind === 'storehouse' && b.done && <p>Villagers working nearby bring what they gather here</p>}
      {HUT_TAKES[b.kind] && b.done && <p>Villagers working nearby bring {HUT_TAKES[b.kind]} here</p>}
      {b.kind === 'quarry' && b.done && stoneInCircle(state, b).length === 0 && <p>No stone is left in its circle: nothing more can be quarried here</p>}
      {b.kind === 'house' ? b.takeDown === undefined && <HouseCard state={state} house={b} /> : fam && <p>Home of the {fam.surname} family</p>}
      {b.done && isChurch(b.kind) && <TowerCard state={state} church={b} />}
      {b.kind === 'bridge' && <BridgeCard bridge={b} />}
      {b.kind === 'woodcutterHut' && b.done && <ForestCard state={state} hutId={b.id} />}
      {b.done && workshopJobsOf(b.kind).map((job) => <WorkshopCard key={job} state={state} job={job} />)}
      {b.done && b.kind === 'vineyard' && <Vines state={state} vineyard={b} />}
      {b.done && b.kind === 'goosePen' && <Geese state={state} />}
      {b.done && b.kind === 'orchard' && <Trees state={state} orchard={b} />}
      {b.done && b.kind === 'saltWorks' && <p>Salt in store saves half of the food that would spoil, and is used up doing it</p>}
      {b.done && b.kind === 'pressHouse' && <p>The vintners' grapes are pressed here: without it there is no wine</p>}
      {b.done && <Intermediates state={state} kind={b.kind} />}
      {isDrawn(b.kind) && <FieldCard state={state} field={b} kind={b.kind} />}
      {b.done && b.kind !== 'house' && b.kind !== 'bridge' && !isDrawn(b.kind) && (
        <p>
          <button className="small" onClick={() => notify(game.dispatch({ type: 'rotateBuilding', buildingId: b.id, steps: -1 }))}>
            Turn left
          </button>{' '}
          <button className="small" onClick={() => notify(game.dispatch({ type: 'rotateBuilding', buildingId: b.id, steps: 1 }))}>
            Turn right
          </button>
        </p>
      )}
      {b.done && !BUILDING_SPECS[b.kind].founding && b.kind !== 'bridge' && !isDrawn(b.kind) && (
        <p>
          <button
            className="small"
            onClick={() => {
              setTool({ type: 'building', kind: b.kind, rot: b.rot, moving: b.id, ...(b.house && { house: b.house }) });
              select(null);
            }}
          >
            Move{!BUILDING_SPECS[b.kind].movable && ` (${fmtCost(moveCost(state, b))})`}
          </button>
          {BUILDING_SPECS[b.kind].movable && (
            <>
              {' '}
              <button
                className="small"
                onClick={() => {
                  notify(game.dispatch({ type: 'removeDecoration', buildingId: b.id }));
                  select(null);
                }}
              >
                Remove
              </button>
            </>
          )}
        </p>
      )}
      {(b.takeDown !== undefined || (b.moveFrom && findSite(state, b.moveFrom.id))) && (
        <p>
          <button
            className="small"
            onClick={() => {
              notify(game.dispatch({ type: 'cancelSite', buildingId: b.id }));
              select(null);
            }}
          >
            Call off the move
          </button>
        </p>
      )}
      {b.done ? b.kind !== 'house' && <p>Finished</p> : <SiteProgress status={siteStatus(state, b, game.dayFraction)} takingDown={b.takeDown !== undefined} />}
    </section>
  );
}

const LOST: Record<DrawnKind, string> = { field: 'Its crops are lost.', vineyard: 'Its vines are lost.', orchard: 'Its trees are lost.', reedBed: 'Its reeds are lost.' };

/** A drawn plot's size, the workers it takes and how well they are spread over it, and the ways to reshape or remove it. */
function FieldCard({ state, field, kind }: { state: GameState; field: Building; kind: DrawnKind }) {
  const game = useGame();
  const { setTool, select, notify } = useUi();
  const [asking, setAsking] = useState(false);
  // Selecting another field starts the question over.
  useEffect(() => setAsking(false), [field.id]);
  const job = DRAWN_JOBS[kind];
  const name = DRAWN_NAMES[kind];
  const hands = state.villagers.filter((v) => v.job === job && sharedPlace(state, v, job, kind)?.building.id === field.id).length;
  const used = Math.round(Math.min(1, (hands * areaPerWorker(kind)) / fieldArea(field)) * 100);
  const take = (mode: 'add' | 'cut') => {
    setTool(fieldTool(mode, kind));
    select(null);
  };
  return (
    <>
      <p className="facts">{fieldMetres(field)} m²</p>
      {field.done && (
        <p>
          {hands} of {workersText(kind, fieldPlaces(field))} · {used}% of the land worked
        </p>
      )}
      <p>
        <button className="small" onClick={() => take('add')}>
          Extend
        </button>{' '}
        <button className="small" onClick={() => take('cut')}>
          Cut away
        </button>
      </p>
      {asking ? (
        <div className="save-confirm" role="group" aria-label={`Remove ${name}`} onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}>
          <p>
            Remove this whole {name}? {LOST[kind]}
          </p>
          <button type="button" autoFocus onClick={() => setAsking(false)}>
            Keep it
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              notify(game.dispatch({ type: 'removeField', buildingId: field.id }));
              select(null);
            }}
          >
            Remove for good
          </button>
        </div>
      ) : (
        <p>
          <button className="small" onClick={() => setAsking(true)}>
            Remove {name}
          </button>
        </p>
      )}
    </>
  );
}

/** The longest bar: the most practised skill with the family trade on top. */
const BEST_BONUS = (1 + balance.work.maxSkill) * (1 + balance.work.familyTradeBonus) - 1;
const percent = (n: number) => Math.round(n * 100);

/** A villager's job bonuses, best first, each with a bar so they compare at a glance. */
function SkillList({ state, villager }: { state: GameState; villager: Villager }) {
  const bonuses = skillBonuses(state, villager);
  if (bonuses.length === 0) return null;
  const width = (n: number) => ({ width: `${(n / BEST_BONUS) * 100}%` });
  return (
    <>
      <h3 id="skill-bonuses">Skill bonuses</h3>
      <ul className="skills" aria-labelledby="skill-bonuses">
        {bonuses.map((b) => (
          <li key={b.job} aria-current={b.job === villager.job || undefined}>
            <span className="skill-name">
              <Icon name={b.job} /> {JOB_LABELS[b.job]}
            </span>
            <span className="skill-value">+{percent(b.total)}%</span>
            <span className="skill-bar" aria-hidden="true">
              <span className="practised" style={width(b.skill)} />
              {b.family && <span className="family-part" style={width(b.total - b.skill)} />}
            </span>
            {b.family && (
              <span className="skill-note">
                <Icon name="families" size={9} /> Family trade, skill +{percent(b.skill)}%
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

const STAGE_LABELS: Record<SiteStatus['stage'], string> = { foundation: 'Foundation', walls: 'Walls', roof: 'Roof', whitewash: 'Whitewash', done: 'Finished' };

/** The village's barn: what it is for, what fits, and what it grows into. */
function HallCard({ state }: { state: GameState }) {
  const next = TIERS[state.progression.tier + 1];
  return (
    <>
      <p>
        <i>{hallStage(state).hu}</i>
      </p>
      <p>Villagers bring what they gather here. The village can store up to {storageCap(state)} of each good.</p>
      {next && (
        <p>
          Grows into a {next.hall.en.toLowerCase()} when {state.villageName} becomes a {next.name.en.toLowerCase()}
        </p>
      )}
    </>
  );
}

function siteMessage(st: SiteStatus): string {
  switch (st.state) {
    case 'working':
      return `${st.crew} ${st.crew === 1 ? 'builder is' : 'builders are'} on it`;
    case 'onTheWay':
      return `${st.crew} ${st.crew === 1 ? 'builder is' : 'builders are'} on the way`;
    case 'needsBuilder':
      return 'Nobody is building this yet: give a villager the Builder job, or send one here.';
    case 'queued':
      return 'Waiting its turn: the builders finish the older site first.';
    case 'paving':
      return 'Waiting its turn: the builders pave the path first.';
    case 'homeForNight':
      return 'The builders have gone home for the night. Work picks up again at dawn.';
    case 'done':
      return '';
  }
}

/** A green bar that fills from empty as the building goes up, with what is going on beneath it. */
function SiteProgress({ status, takingDown }: { status: SiteStatus; takingDown?: boolean }) {
  return (
    <>
      <p>
        {takingDown ? 'Being taken down' : `Under construction: ${STAGE_LABELS[status.stage]}`} · {status.percent}%
      </p>
      <div className="site-progress" role="progressbar" aria-label={takingDown ? 'Taking down progress' : 'Construction progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent}>
        <div className="site-progress-fill" style={{ width: `${status.percent}%` }} />
      </div>
      <p className="site-status">{siteMessage(status)}</p>
    </>
  );
}

/** A workshop: what a batch eats and makes, and why the workers are idle when they are. */
function WorkshopCard({ state, job }: { state: GameState; job: string }) {
  const recipe = recipes()[job];
  const st = workshopStatus(state, job);
  const list = (r: Record<string, number>) => Object.entries(r).map(([id, n]) => `${Math.round(n * 100) / 100} ${goodName(id).toLowerCase()}`).join(' + ');
  const eats = Object.keys(recipe.inputs).length > 0;
  return (
    <>
      <p>
        {JOB_LABELS[job as Job]}:{' '}
        {eats ? (
          <>
            {list(recipe.inputs)} <Icon name="next" size={11} /> <span className="sr-only">makes</span>
          </>
        ) : (
          'makes'
        )}{' '}
        {list(outputsOf(state, recipe, job as WorkJob))}
      </p>
      {Object.entries(recipe.regionBonus ?? {}).map(([region, k]) => (
        <p key={region} className="muted">
          {region}: {Math.round((k - 1) * 100)}% more per batch{state.location === region ? ' (this village)' : ''}
        </p>
      ))}
      {st.workers === 0 ? <p>No one works here yet.</p> : st.reason && <p className="warn">Idle: {st.reason}.</p>}
      {st.batches > 0 && Object.keys(recipe.outputs).some((id) => productDefs()[id]?.famous) && <Craft state={state} job={job as WorkJob} />}
    </>
  );
}

/** The village's geese, all pens together. */
function Geese({ state }: { state: GameState }) {
  const room = geesePerPen * state.buildings.filter((b) => b.kind === 'goosePen' && b.done).length;
  const flock = stockOf(state, 'geese');
  const minded = state.villagers.some((v) => ageGroupOf(v) === 'child');
  const winter = calendarOf(state.day).season === 'winter';
  return (
    <p>
      Geese: {Math.floor(flock)} of {room}. For St Martin's table.
      {winter ? ' They do not grow in winter.' : !minded && flock < room && ' They would grow faster with a child to mind them.'}
    </p>
  );
}

/** How good today's work is, and which of the three things that make it good is lowest. */
function Craft({ state, job }: { state: GameState; job: WorkJob }) {
  const work = craftToday(state, job);
  const parts = [
    [work.skill, 'the crew’s skill'],
    [work.workshop, 'the workshop being new'],
    [work.mates, 'too few working together'],
  ] as const;
  const [lowest, name] = parts.reduce((a, b) => (b[0] < a[0] ? b : a));
  return (
    <p data-testid="craft">
      Today’s work: {craftWord(work.quality)}.{lowest < 1 && ` Held back most by ${name}.`}
    </p>
  );
}

/** How old an orchard's trees are, which decides how much they bear. */
function Trees({ state, orchard }: { state: GameState; orchard: Building }) {
  const days = daysToMature(state, orchard);
  const share = Math.round(balance.orchard.youngYield * 100);
  return (
    <p data-testid="trees">
      {days > 0 ? `Young trees: they bear ${share}% of a crop for ${days} more ${days === 1 ? 'day' : 'days'}. Fruit growers work the oldest orchards first.` : 'Grown trees: a full crop.'}
    </p>
  );
}

/** How old a vineyard's vines are, which decides how good the wine is. */
function Vines({ state, vineyard }: { state: GameState; vineyard: Building }) {
  const days = daysToMature(state, vineyard);
  return (
    <p data-testid="vines">
      {days > 0 ? `Young vines: they give poor wine for ${days} more ${days === 1 ? 'day' : 'days'}. Vintners work the oldest vineyards first.` : 'Old vines: good wine.'}
      {stockOf(state, 'wine') >= 1 && ` The wine in store is ${winePercent(state)}% from old vines${goodEnoughForFame(state, 'wine') ? '' : ', so it wins no fame'}.`}
    </p>
  );
}

/** What waits in the stores of the goods the top bar leaves out: what this building's work makes or eats (a field makes grain). */
function Intermediates({ state, kind }: { state: GameState; kind: BuildingKind }) {
  const ids = workshopJobsOf(kind).flatMap((job) => Object.keys({ ...recipes()[job].inputs, ...recipes()[job].outputs }));
  if (kind === 'field') ids.push('grain');
  const hidden = [...new Set(ids)].filter((id) => isProduct(id) && productDefs()[id].shown === false);
  if (hidden.length === 0) return null;
  return (
    <p data-testid="stores">
      In the stores: {hidden.map((id) => `${Math.floor(stockOf(state, id))} ${goodName(id).toLowerCase()}`).join(', ')}.
      {kind === 'field' && ' A mill turns grain into flour.'}
    </p>
  );
}

/** The woodcutter hut's view of the forest in reach: advice, not a warning. */
function ForestCard({ state, hutId }: { state: GameState; hutId: number }) {
  const o = forestOutlook(state, hutId);
  if (!o) return null;
  if (o.stock <= 0 && o.growing === 0) return <p>There are no trees within reach of this hut.</p>;
  return (
    <>
      <p>About {Math.round(o.stock)} wood left nearby.</p>
      {o.cutPerYear > 0 && <p>The woodcutters take about {Math.round(o.cutPerYear)} a year.</p>}
      <p>Cut trees do not grow back. Plant saplings to keep wood coming.</p>
    </>
  );
}
