import { findSite, isBuilding } from '../sim/sites';
import { useState } from 'react';
import { HUT_TAKES } from '../sim/orders';
import { BUILDING_SPECS } from '../sim/map';
import { jobsOpenTo, skillBonuses } from '../sim/jobs';
import { Icon } from './icons';
import { siteStatus, type SiteStatus } from '../sim/siteStatus';
import balance from '../sim/balance.json';
import { bearsBerries, isSapling, isStump, saplingSeasonsLeft } from '../sim/nodes';
import { forestOutlook } from '../sim/forestOutlook';
import { storageCap } from '../sim/building';
import { hallStage, TIERS } from '../sim/progression';
import { fullName } from '../sim/names';
import { explorers, isKnown, placeDef, rumourText } from '../sim/places';
import { ageGroupOf, familyOf, JOBS, type GameState, type Job, type Resource, type Task, type Villager } from '../sim/state';
import { BUILDING_LABELS, CULTURE_LABELS, JOB_LABELS } from './labels';
import { NODE_LABELS, NODE_YIELD_LABELS, RESOURCE_LABELS } from './labels';
import { goodName, isProduct, outputsOf, productDefs, recipes, stockOf, workshopJobsOf, workshopStatus } from '../sim/workshops';
import type { BuildingKind } from '../sim/map';
import { HOUSE_UPGRADES, WASH_COLOURS, upgradePercent, upgradeProblem, type UpgradeId } from '../sim/houseUpgrades';
import { PixelSelect } from './PixelSelect';
import { useUi } from './uiState';
import { useGame } from './useGame';

const PLURALS = { tree: 'trees', stone: 'stones', bush: 'berry bushes', outcrop: 'rock outcrops', sheep: 'sheep' } as const;

const jobOptions = (jobs: Job[]) => jobs.map((j) => ({ value: j, label: JOB_LABELS[j], icon: j }));

const WASHES = Object.entries(WASH_COLOURS).map(([value, colour]) => ({ value, label: value[0].toUpperCase() + value.slice(1), colour }));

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
    // Children get no job menu, so a job chosen for the group goes to the grown-ups only.
    const grownUps = group.filter((v) => ageGroupOf(v) !== 'child');
    const open = new Set(grownUps.flatMap((v) => jobsOpenTo(state, v)));
    return (
      <section className="panel inspector">
        {close}
        <h2>{group.length} villagers</h2>
        <p className="order">Right-click (or press and hold) a tree, stone, bush or building site to send them all there, or the ground to walk them to a spot.</p>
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
    const partner = spouse ?? state.villagers.find((x) => x.id === v.betrothedId);
    return (
      <section className="panel inspector villager-card">
        {close}
        <h2>{fullName(state, v)}</h2>
        <p className="facts">
          {v.age} years ({ageGroupOf(v)}) · {CULTURE_LABELS[fam.culture]}
        </p>
        {partner && (
          <p className="facts">
            {partner === spouse ? 'Married to' : 'Courting'} {fullName(state, partner)}
          </p>
        )}
        <button className="small follow" aria-pressed={following} title={following ? 'Stop following' : 'Keep the camera on them'} onClick={() => followVillager(following ? null : v.id)}>
          <Icon name="follow" /> Follow
        </button>
        {ageGroupOf(v) !== 'child' && (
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
        <p className="order">{v.task ? orderText(state, v.task) : 'Right-click (or press and hold) a tree, stone, bush, sheep or building site to send them there, or the ground to walk them.'}</p>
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
    const name = NODE_LABELS[n.kind];
    const stump = isStump(n);
    const sapling = isSapling(state, n);
    const regrowing = n.kind === 'tree' && (stump || !!n.felled);
    const left = saplingSeasonsLeft(state, n);
    const resting = n.kind === 'bush' && !stump && !bearsBerries(state.day);
    return (
      <section className="panel inspector">
        {close}
        <h2>{sapling ? 'Sapling' : stump ? (n.kind === 'tree' ? 'Tree stump' : 'Bare bush') : regrowing ? 'Young tree' : name}</h2>
        <p>
          {sapling
            ? `You planted this; it can be cut in ${left} ${left === 1 ? 'season' : 'seasons'}`
            : regrowing
            ? `Growing back (${Math.floor((n.amount / balance.nodes.tree.amount) * 100)}% grown); it can be cut again when it is full`
            : stump
            ? 'Picked clean; it fruits again next summer'
            : resting
              ? 'No berries now; they ripen in summer'
              : `${Math.ceil(n.amount)} ${NODE_YIELD_LABELS[n.kind]} left`}
        </p>
        {n.kind === 'stone' && <p>Once used up, this stone is gone for good.</p>}
        {n.kind === 'sheep' && <p>Send a villager to slaughter it for meat. You can also drag it to a better spot.</p>}
        {n.kind === 'outcrop' && <p>A quarry beside it can work this rock for a long time, but not for ever.</p>}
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
      {b.kind === 'villageHall' && <HallCard state={state} />}
      {b.kind === 'storehouse' && b.done && <p>Villagers working nearby bring what they gather here</p>}
      {HUT_TAKES[b.kind] && b.done && <p>Villagers working nearby bring {HUT_TAKES[b.kind]} here</p>}
      {fam && <p>Home of the {fam.surname} family</p>}
      {b.kind === 'house' && !fam && <p>Empty</p>}
      {b.kind === 'woodcutterHut' && b.done && <ForestCard state={state} hutId={b.id} />}
      {b.done && workshopJobsOf(b.kind).map((job) => <WorkshopCard key={job} state={state} job={job} />)}
      {b.done && <Intermediates state={state} kind={b.kind} />}
      {b.kind === 'house' && b.done && <HouseUpgrades key={b.id} state={state} buildingId={b.id} />}
      {b.done && b.kind !== 'house' && (
        <p>
          <button className="small" onClick={() => notify(game.dispatch({ type: 'rotateBuilding', buildingId: b.id, steps: -1 }))}>
            Turn left
          </button>{' '}
          <button className="small" onClick={() => notify(game.dispatch({ type: 'rotateBuilding', buildingId: b.id, steps: 1 }))}>
            Turn right
          </button>
        </p>
      )}
      {b.done && BUILDING_SPECS[b.kind].movable && (
        <p>
          <button
            className="small"
            onClick={() => {
              setTool({ type: 'building', kind: b.kind, rot: b.rot, moving: b.id });
              select(null);
            }}
          >
            Move
          </button>{' '}
          <button
            className="small"
            onClick={() => {
              notify(game.dispatch({ type: 'removeDecoration', buildingId: b.id }));
              select(null);
            }}
          >
            Remove
          </button>
        </p>
      )}
      {b.done ? <p>Finished</p> : <SiteProgress status={siteStatus(state, b, game.dayFraction)} />}
    </section>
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
function SiteProgress({ status }: { status: SiteStatus }) {
  return (
    <>
      <p>
        Under construction: {STAGE_LABELS[status.stage]} · {status.percent}%
      </p>
      <div className="site-progress" role="progressbar" aria-label="Construction progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent}>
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
  return (
    <>
      <p>
        {JOB_LABELS[job as Job]}: {list(recipe.inputs)} <Icon name="next" size={11} /> <span className="sr-only">makes</span> {list(outputsOf(state, recipe))}
      </p>
      {Object.entries(recipe.regionBonus ?? {}).map(([region, k]) => (
        <p key={region} className="muted">
          {region}: {Math.round((k - 1) * 100)}% more per batch{state.location === region ? ' (this village)' : ''}
        </p>
      ))}
      {st.workers === 0 ? <p>No one works here yet.</p> : st.reason && <p className="warn">Idle: {st.reason}.</p>}
    </>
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
      <p>
        The forest regrows about {Math.round(o.regrowPerYear)} a year
        {o.cutPerYear > 0 && `; the woodcutters take about ${Math.round(o.cutPerYear)}`}.
      </p>
      {o.shrinking && o.cutPerYear > 0 && <p>Planting saplings nearby keeps the wood coming.</p>}
    </>
  );
}

/** The house card's upgrades: what it can still get, what it costs, and the one being raised now. */
function HouseUpgrades({ state, buildingId }: { state: GameState; buildingId: number }) {
  const game = useGame();
  const { notify } = useUi();
  const [wash, setWash] = useState(Object.keys(WASH_COLOURS)[0]);
  const [text, setText] = useState('');
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b) return null;
  const carved = b.house?.inscription;
  if (b.upgrade) {
    const spec = HOUSE_UPGRADES.find((u) => u.id === b.upgrade!.id)!;
    return (
      <p className="site-status">
        <button className="small" onClick={() => notify(game.dispatch({ type: 'cancelHouseUpgrade', buildingId }))}>
          Call off
        </button>{' '}
        Builders are raising: {spec.label.toLowerCase()} · {upgradePercent(b.upgrade)}%
        {state.villagers.some((v) => v.job === 'builder') ? '' : ' (give a villager the Builder job)'}
      </p>
    );
  }
  const choice = (upgrade: UpgradeId) => ({ value: upgrade === 'whitewash' ? wash : undefined, inscription: upgrade === 'carvedGate' ? text : undefined });
  const order = (upgrade: UpgradeId) => notify(game.dispatch({ type: 'upgradeHouse', buildingId, upgrade, ...choice(upgrade) }));
  return (
    <div className="house-upgrades">
      {carved && <p>Gate inscription: “{carved}”</p>}
      <h3>Upgrades</h3>
      <div className="select-row">
        <span aria-hidden="true">Whitewash</span>
        <PixelSelect label="Whitewash colour" value={wash} options={WASHES} onPick={setWash} />
      </div>
      <label>
        Gate inscription{' '}
        <input aria-label="Gate inscription" maxLength={balance.houseUpgrades.maxInscription} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {HOUSE_UPGRADES.map((u) => {
        const { value, inscription } = choice(u.id);
        const problem = upgradeProblem(state, buildingId, u.id, value, inscription);
        return (
          <button key={u.id} className="small" disabled={problem !== null} title={problem ?? undefined} onClick={() => order(u.id)}>
            {u.label} ({Object.entries(u.cost).map(([r, n]) => `${n} ${RESOURCE_LABELS[r as Resource].toLowerCase()}`).join(', ')})
          </button>
        );
      })}
    </div>
  );
}
