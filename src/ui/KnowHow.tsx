import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { BuildingKind } from '../sim/map';
import { BRANCHES, NODES, TIERS, deedProgress, nodeById, tierOpens, tierRequirements, type Progress, type ProgressionNode } from '../sim/progression';
import type { GameState } from '../sim/state';
import { BuildingThumb, Thumb } from './BuildMenu';
import { Icon, type IconName } from './icons';
import { HOUSE_LOOKS, NODE_ICONS, branchNodes, followsTile, gridStep, leadsTo, learnNow, nodeGives, nodeStatus, stageId, suggestedPick, waitingForRenown, type StatusKind } from './knowHowNodes';
import { fmt } from './labels';
import { PixelMeter } from './PixelMeter';
import { useUi } from './uiState';
import { useGame } from './useGame';
import './knowHow.css';

const stageName = (i: number) => `${TIERS[i].name.en} (${TIERS[i].name.hu})`;
/** The tier a pick stands for, or -1 when it is a skill. */
const stageOf = (pick: string) => TIERS.findIndex((_, i) => stageId(i) === pick);

/** Where a skill stands, as the details say it. */
const STATUS_TEXT: Record<StatusKind, string> = {
  learned: 'Learned',
  ready: 'Ready to learn',
  poor: 'Needs more Renown',
  todo: 'Work to do first',
  after: 'Needs another skill first',
  later: 'Not possible yet',
};

/** The big picture in the details: the building or house as it will stand, else the skill's icon. */
function Picture({ node }: { node: ProgressionNode }) {
  const building = node.grants.find((g) => g.kind === 'building');
  if (building?.kind === 'building' && building.building !== 'street') return <BuildingThumb kind={building.building as BuildingKind} />;
  if (HOUSE_LOOKS[node.id]) return <BuildingThumb kind="house" house={HOUSE_LOOKS[node.id]} />;
  return <Thumb id={node.id} icon={NODE_ICONS[node.id]} picture={null} />;
}

/** A state line: its icon, then its words. */
function Status({ kind, icon, children }: { kind: string; icon: IconName; children: ReactNode }) {
  return (
    <span className={`kh-status ${kind}`}>
      <Icon name={icon} />
      <span>{children}</span>
    </span>
  );
}

/** What is asked for: a tick for what is done, and how far the village has got with the rest. */
function Work({ title, items }: { title: string; items: Progress[] }) {
  return (
    <div className="kh-part">
      <h4>{title}</h4>
      <ul>
        {items.map((p) => (
          <li key={p.text} className="kh-work">
            <span className={p.have >= p.need ? 'done' : undefined}>
              {p.text}
              {p.have >= p.need && <Icon name="check" />}
            </span>
            {p.have < p.need && <PixelMeter label={p.text} have={p.have} need={p.need} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Links({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="kh-part">
      <h4>{title}</h4>
      <div className="kh-links">{children}</div>
    </div>
  );
}

const Price = ({ renown }: { renown: number }) => (renown ? <b className="kh-price"><Icon name="star" /> {renown} Renown</b> : <b>Nothing</b>);

interface DetailsProps {
  state: GameState;
  /** Goes to another skill or stage from inside the details. */
  go: (pick: string) => void;
  /** The name at the top, which takes the focus when the details change under the player's hands. */
  heading: React.RefObject<HTMLHeadingElement | null>;
}

function NodeDetails({ node, state, go, heading, learn }: DetailsProps & { node: ProgressionNode; learn: () => void }) {
  const status = nodeStatus(state, node);
  const gives = nodeGives(node);
  const deed = deedProgress(state, node.id);
  const next = leadsTo(state, node.id);
  const learned = status.kind === 'learned';
  const link = (n: ProgressionNode) => (
    <button key={n.id} onClick={() => go(n.id)}>
      <Icon name={nodeStatus(state, n).icon} /> {n.name}
    </button>
  );
  return (
    <>
      <div className="kh-read">
        <Picture key={node.id} node={node} />
        <h3 ref={heading} tabIndex={-1}>{node.name}</h3>
        <Status kind={status.kind} icon={status.icon}>{STATUS_TEXT[status.kind]}</Status>
        {status.kind === 'poor' && (
          <div className="kh-work">
            <PixelMeter label="Renown" have={state.renown} need={node.renownCost} />
            <span>{node.renownCost - state.renown} more Renown to go. Festivals and finished goals earn it.</span>
          </div>
        )}
        {gives.length > 0 && (
          <div className="kh-part">
            <h4>What it gives</h4>
            <ul>
              {gives.map((g) => (
                <li key={g.text} className="kh-give">
                  <Icon name={g.icon} /> {g.text}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!learned && node.prerequisites.length > 0 && <Links title="Learn this first">{node.prerequisites.map((p) => link(nodeById(p)))}</Links>}
        {!learned && deed.length > 0 && <Work title={deed.every((p) => p.have >= p.need) ? 'Work done' : 'Work to do'} items={deed} />}
        {next.length > 0 && <Links title="Leads to">{next.map(link)}</Links>}
        <p className="kh-where">
          {BRANCHES.find((b) => b.id === node.branch)!.name}, {stageName(node.tier)}
        </p>
      </div>
      {!learned && (
        <footer className="kh-pay">
          <span className="kh-cost">
            Costs <Price renown={node.renownCost} />
          </span>
          {(status.kind === 'ready' || status.kind === 'poor') && (
            <button className="kh-learn" disabled={status.kind === 'poor'} aria-label={`Learn ${node.name}`} onClick={learn}>
              Learn
            </button>
          )}
        </footer>
      )}
    </>
  );
}

function StageDetails({ tier, state, go, heading }: DetailsProps & { tier: number }) {
  const at = state.progression.tier;
  const locked = tier > at;
  return (
    <div className="kh-read">
      <h3 ref={heading} tabIndex={-1}>{stageName(tier)}</h3>
      <Status kind={locked ? 'todo' : 'learned'} icon={locked ? 'lock' : tier === at ? 'pin' : 'check'}>
        {locked ? 'Not reached yet' : tier === at ? 'Your village is here' : 'Your village has passed this stage'}
      </Status>
      {tier > at + 1 && (
        <Links title="Reach this first">
          <button onClick={() => go(stageId(tier - 1))}>
            <Icon name="lock" /> {TIERS[tier - 1].name.en}
          </button>
        </Links>
      )}
      {locked && <Work title="What the village needs" items={tierRequirements(state, tier)} />}
      {locked && (
        <div className="kh-part">
          <h4>What it gives</h4>
          <ul>
            <li className="kh-give">
              <Icon name="star" /> {TIERS[tier].reward} Renown
            </li>
            {tierOpens(tier).length > 0 && (
              <li className="kh-give">
                <Icon name="knowhow" /> New skills to learn
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * The Village Know-how menu. On the left, what can be learned now, the stages of the village, and every skill as a small
 * tile; on the right, all about the one the player picked. On a narrow screen the details take the place of the list.
 */
export function KnowHow({ about }: { about?: string }) {
  const game = useGame();
  const { notify } = useUi();
  const { state } = game;
  const at = state.progression.tier;
  const [picked, setPicked] = useState(() => about ?? suggestedPick(state));
  /** Whether the details cover the list (narrow screens only; wide ones show both). */
  const [open, setOpen] = useState(about !== undefined);
  /** The tile the arrow keys are on; Tab comes back to it. */
  const [focused, setFocused] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  /** Where the focus goes once the screen has caught up. */
  const focusNext = useRef<'details' | 'list' | null>(null);
  /** The picked tile may be out of sight: true when the pick did not come from the list itself. */
  const reveal = useRef(about !== undefined);
  const detailsId = useId();
  const nowId = useId();

  // Another game may be loaded while this is open, in which the skill is still hidden: settle on another one, once.
  const known = stageOf(picked) >= 0 || NODES.some((n) => n.id === picked && n.tier <= at);
  const pick = known ? picked : suggestedPick(state);
  if (pick !== picked) setPicked(pick);
  const stage = stageOf(pick);
  const branches = BRANCHES.map((b) => ({ ...b, nodes: branchNodes(state, b.id) })).filter((b) => b.nodes.length > 0);
  const now = learnNow(state);
  const waiting = waitingForRenown(state).length;
  const shown = branches.flatMap((b) => b.nodes.map((n) => n.id));
  const tabStop = [focused, pick].find((id) => id && shown.includes(id)) ?? shown[0];

  const choose = (id: string) => {
    setPicked(id);
    setFocused(null);
    setOpen(true);
    // The list is about to be covered: the back button is only on show when it is.
    if (back.current?.offsetParent || window.matchMedia?.('(max-width: 860px)').matches) focusNext.current = 'details';
  };
  const go = (id: string) => {
    choose(id);
    focusNext.current = 'details';
    reveal.current = true;
  };
  useEffect(() => {
    const tile = root.current?.querySelector<HTMLElement>(`[data-pick="${pick}"]`);
    if (reveal.current) tile?.scrollIntoView?.({ block: 'nearest' });
    reveal.current = false;
    // The details are read from the top, whichever part of them scrolls at this width.
    root.current?.querySelectorAll('.kh-details, .kh-read').forEach((el) => (el.scrollTop = 0));
    if (focusNext.current === 'details') heading.current?.focus({ preventScroll: true });
    if (focusNext.current === 'list') tile?.focus();
    focusNext.current = null;
  }, [pick, open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !(e.target instanceof Element)) return;
    // Space presses the button it is on; the game must not also pause.
    if (e.key === ' ' && e.target.closest('button')) return e.stopPropagation();
    const tiles = [...(tree.current?.querySelectorAll<HTMLElement>('.kh-tile') ?? [])];
    const i = tiles.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    const to = gridStep(tiles.map((t) => t.getBoundingClientRect()), i, e.key);
    if (to === null) return;
    // The arrow keys also move the map.
    e.preventDefault();
    e.stopPropagation();
    setFocused(tiles[to].dataset.pick!);
    tiles[to].focus();
  };

  return (
    <section ref={root} className={open ? 'panel knowhow kh-open' : 'panel knowhow'} onKeyDown={onKeyDown}>
      <header className="kh-head">
        <h2>Know-how</h2>
        <p className="kh-renown" data-testid="knowhow-renown">
          <Icon name="star" /> <b>{fmt(state.renown)}</b> Renown<span className="kh-spend"> to spend</span>
        </p>
      </header>
      <div className="kh-body">
        <div className="kh-list">
          <div className="kh-now" role="group" aria-labelledby={nowId}>
            <h3 id={nowId}>You can learn now</h3>
            {now.map((n) => (
              <button key={n.id} aria-pressed={pick === n.id} aria-controls={detailsId} onClick={() => choose(n.id)}>
                {n.name} <Icon name="star" /> {n.renownCost || 'free'}
              </button>
            ))}
            {now.length === 0 && waiting === 0 && <p>Nothing to learn yet. Do the work a skill asks for, then spend Renown on it.</p>}
            {waiting > 0 && <p>{now.length > 0 ? `${waiting} more ${waiting === 1 ? 'waits' : 'wait'} for Renown.` : `Nothing yet: ${waiting} more ${waiting === 1 ? 'waits' : 'wait'} for Renown.`}</p>}
          </div>
          <div className="kh-stages" role="group" aria-label="Stages of the village">
            {TIERS.map((t, i) => {
              const needs = tierRequirements(state, i);
              return (
                <button key={t.id} data-testid={stageId(i)} data-pick={stageId(i)} aria-pressed={pick === stageId(i)} aria-controls={detailsId} onClick={() => choose(stageId(i))}>
                  <span className="kh-name">{t.name.en}</span>
                  <Status kind={i > at ? 'todo' : 'learned'} icon={i > at ? 'lock' : i === at ? 'pin' : 'check'}>
                    {i > at ? `${needs.filter((r) => r.have >= r.need).length} of ${needs.length} done` : i === at ? 'You are here' : 'Reached'}
                  </Status>
                </button>
              );
            })}
          </div>
          <div className="kh-tree" ref={tree}>
            {branches.map((b) => (
              <div key={b.id} role="group" aria-label={b.name} className="kh-branch">
                <h3>{b.name}</h3>
                <ul>
                  {b.nodes.map((n, i) => {
                    const status = nodeStatus(state, n);
                    return (
                      <li key={n.id}>
                        {followsTile(b.nodes, i) && <Icon name="next" />}
                        <button
                          className={`kh-tile ${status.kind}`} data-testid={`node-${n.id}`} data-pick={n.id} tabIndex={n.id === tabStop ? 0 : -1}
                          aria-pressed={pick === n.id} aria-controls={detailsId} onClick={() => choose(n.id)}
                        >
                          <span className="kh-picture">
                            <Icon name={NODE_ICONS[n.id]} size={36} />
                          </span>
                          <span className="kh-words">
                            <span className="kh-name">{n.name}</span>
                            <Status kind={status.kind} icon={status.icon}>{status.word}</Status>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <section className="kh-details" id={detailsId} aria-label="Details">
          <button
            ref={back} className="kh-back"
            onClick={() => {
              focusNext.current = 'list';
              setOpen(false);
            }}
          >
            <Icon name="back" /> All skills
          </button>
          {stage >= 0 ? (
            <StageDetails tier={stage} state={state} go={go} heading={heading} />
          ) : (
            <NodeDetails
              node={nodeById(pick)} state={state} go={go} heading={heading}
              learn={() => {
                notify(game.dispatch({ type: 'learnNode', id: pick }));
                heading.current?.focus(); // the button goes away with the deed
              }}
            />
          )}
        </section>
      </div>
    </section>
  );
}
