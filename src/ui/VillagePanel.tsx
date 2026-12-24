import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { competes } from '../sim/competition';
import balance from '../sim/balance.json';
import { beautyScore, type BeautyPart } from '../sim/beauty';
import { activePerks, canClaim, craftBonus, cultureMix, CULTURES, identityNeeds, isMixedVillage, recoveryBonus, romaMusicians, styleMix } from '../sim/cultures';
import { welcomePulls } from '../sim/welcoming';
import texts from '../sim/cultureTexts.json';
import { HUNGARIAN_STYLES, STYLE_NAMES, type HungarianStyle } from '../sim/regionalStyles';
import { fameName, fameProducts, fameProgress, MAX_FAME_LEVEL } from '../sim/fame';
import { AMBITION_TEMPLATES, ambitionProgress, availableAmbitions } from '../sim/goals';
import { deedProgress, isUnlocked, nodeGranting, nodeState, TIERS, tierProgress, type Progress } from '../sim/progression';
import { JOBS, type GameState, type WorkJob } from '../sim/state';
import { goodName, visibleProducts } from '../sim/workshops';
import { Icon, type IconName } from './icons';
import { BUILDING_LABELS, CULTURE_LABELS, JOB_LABELS } from './labels';
import { PixelMeter } from './PixelMeter';
import { RADIO_KEYS } from './radioKeys';
import { useGame } from './useGame';
import { useUi } from './uiState';
import { RegionEffects } from './RegionEffects';

/** One tab for each question the player opens this menu with: how do we grow, who are we, what are we known for, what do we aim at. */
const TABS: { id: string; label: string; icon: IconName; render: () => ReactNode }[] = [
  { id: 'growth', label: 'Growth', icon: 'plant', render: () => <Growth /> },
  { id: 'people', label: 'People', icon: 'families', render: () => <People /> },
  { id: 'reputation', label: 'Reputation', icon: 'medal', render: () => <Reputation /> },
  { id: 'ambitions', label: 'Ambitions', icon: 'flag', render: () => <Ambitions /> },
];

/** The Hungarian styles with enough of the people to be claimed as the village's own. */
const claimableStyles = (s: GameState, mix = styleMix(s)) =>
  // By share first: only a style with most of the people is worth the rest of the check.
  HUNGARIAN_STYLES.filter((st) => s.identityStyle !== st && (mix[st] ?? 0) >= balance.cultures.identityShare - 1e-9 && canClaim(s, 'hungarian', st));

const claimable = (s: GameState) => CULTURES.some((c) => canClaim(s, c)) || claimableStyles(s).length > 0;

/** Whether the People tab has a claim to tell of: a first identity, or a style for a village that has only the plain Hungarian one. */
const claimWaiting = (s: GameState) => (s.identity ? s.identity === 'hungarian' && !s.identityStyle && claimableStyles(s).length > 0 : claimable(s));

/** What the village calls itself: the claimed style, or else the claimed people. */
const identityName = (s: GameState) => (s.identityStyle ? STYLE_NAMES[s.identityStyle] : s.identity && CULTURE_LABELS[s.identity]);

/** While a tab's contents scroll, the scroll keys are theirs: they stop here instead of moving the map or pausing the game. */
function keepScrollKeys(e: KeyboardEvent<HTMLElement>) {
  const body = e.currentTarget;
  if (body.scrollHeight <= body.clientHeight) return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || (e.key === ' ' && e.target === body)) e.stopPropagation();
}

export function VillagePanel() {
  const { state } = useGame();
  const { villageTab, setVillageTab } = useUi();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = TABS.find((t) => t.id === villageTab) ?? TABS[0];
  const tier = TIERS[state.progression.tier].name.en;
  const kind = state.identity ? `${identityName(state)} ${tier.toLowerCase()}` : tier;

  const onTabKey = (e: KeyboardEvent, i: number) => {
    const move = e.key === 'ArrowUp' || e.key === 'ArrowDown' ? undefined : RADIO_KEYS[e.key];
    if (!move) return;
    e.preventDefault();
    const to = move(i, TABS.length);
    setVillageTab(TABS[to].id);
    tabRefs.current[to]?.focus();
  };

  return (
    <section className="panel village-menu">
      <header className="vm-head">
        <h2>{state.villageName}</h2>
        <p className="vm-soft">
          {kind}
          {state.location ? ` in ${state.location}` : ''}
        </p>
        <RegionEffects region={state.folkRegion ?? state.location} land={state.folkRegion !== undefined} />
      </header>
      <div role="tablist" aria-label="About the village" className="vm-tabs">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            role="tab"
            id={`village-tab-${t.id}`}
            aria-selected={t === current}
            aria-controls="village-tabpanel"
            tabIndex={t === current ? 0 : -1}
            onKeyDown={(e) => onTabKey(e, i)}
            onClick={() => setVillageTab(t.id)}
          >
            <Icon name={t.icon} />
            {t.label}
            {t.id === 'people' && claimWaiting(state) && (
              <span className="vm-flag">
                <span className="sr-only">, identity to claim</span>
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="vm-body" role="tabpanel" id="village-tabpanel" key={current.id} aria-labelledby={`village-tab-${current.id}`} tabIndex={0} onKeyDown={keepScrollKeys}>
        {current.render()}
      </div>
    </section>
  );
}

/** A section's name, what sits at its right end, and its explanation, which stays shut until the player asks for it. */
function Heading({ title, about, end, children }: { title: string; about?: string; end?: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className="vm-heading">
        <h3>{title}</h3>
        {children && (
          <button className="vm-help" aria-label={`About ${about}`} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
            <Icon name="help" />
          </button>
        )}
        {end}
      </div>
      {open && (
        <p className="vm-about" id={id}>
          {children}
        </p>
      )}
    </>
  );
}

const Renown = ({ amount }: { amount: number }) => (
  <span className="vm-renown">
    <Icon name="star" /> +{amount}
    <span className="sr-only"> Renown</span>
  </span>
);

const REQUIREMENTS: Record<string, { icon: IconName; label: string }> = {
  families: { icon: 'families', label: 'Families' },
  houses: { icon: 'village', label: 'Houses' },
  festivals: { icon: 'festival', label: 'Festivals held' },
};
const requirementOf = (r: Progress) => REQUIREMENTS[r.what ?? ''] ?? { icon: 'build' as const, label: BUILDING_LABELS[r.what ?? ''] ?? r.text };

/** Where the village stands among the tiers, and what the next one asks for. */
function Growth() {
  const { state } = useGame();
  const { current, next, requirements } = tierProgress(state);
  const at = TIERS.indexOf(current);
  return (
    <div data-testid="tier-progress">
      <ol className="vm-tiers" aria-label="Village tiers">
        {TIERS.map((t, i) => (
          <li key={t.id} aria-current={i === at ? 'step' : undefined}>
            <span className="vm-tier-name">
              {i < at && <Icon name="check" />}
              {t.name.en}
            </span>
            <span className="vm-tier-hu">{t.name.hu}</span>
            {i < at && <span className="sr-only"> reached</span>}
          </li>
        ))}
      </ol>
      {next ? (
        <>
          <Heading title={`Become a ${next.name.en.toLowerCase()}`} end={<Renown amount={next.reward} />} />
          <ul className="vm-rows vm-needs">
            {requirements.map((r) => {
              const { icon, label } = requirementOf(r);
              const done = r.have >= r.need;
              return (
                <li key={r.text}>
                  <Icon name={icon} />
                  <span>{label}</span>
                  <PixelMeter label={label} have={r.have} need={r.need} />
                  <span className="vm-tick">
                    {done && (
                      <>
                        <Icon name="check" />
                        <span className="sr-only">Done</span>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p>The village has grown as far as it can.</p>
      )}
    </div>
  );
}

interface Perk {
  icon: IconName;
  name: string;
  from: string;
  value?: string;
}

function perksOf(state: GameState): Perk[] {
  const perks = activePerks(state);
  const percent = (n: number) => `${Math.round(n * 1000) / 10}%`;
  const families = perks.saxonFamilies === 1 ? 'one Saxon family' : `${perks.saxonFamilies} Saxon families`;
  const saxonFrom = (what: string) => (perks.saxonShare < 1 ? `${what} (${families})` : what);
  const recovery = recoveryBonus(state);
  const smiths = state.villagers.filter((v) => v.job === 'smith').length;
  const romaBand = romaMusicians(state).length > 0;
  const { smithSpeedMax, smithSpeedEach } = balance.work;
  const crafts: Perk[] = JOBS.filter((job): job is WorkJob => job !== 'idle' && craftBonus(state, job) > 1).map((job) => ({
    icon: 'build',
    name: `${JOB_LABELS[job]} brings more`,
    from: `${identityName(state)} craft`,
    value: `+${percent(craftBonus(state, job) - 1)}`,
  }));
  const list: (Perk | false)[] = [
    isMixedVillage(state) && { icon: 'stall', name: 'Better selling prices with everyone', from: 'Mixed village', value: `+${percent(balance.cultures.village.mixedTradeBonus)}` },
    isMixedVillage(state) && { icon: 'families', name: 'More families to choose from', from: 'Mixed village', value: `+${balance.cultures.village.mixedExtraCandidates}` },
    perks.saxonBuild > 0 && { icon: 'build', name: 'Cheaper building', from: saxonFrom(texts.saxon.neighbourhoodHelp), value: `−${percent(perks.saxonBuild)}` },
    perks.spoilageFactor < 1 && { icon: 'stockpile', name: perks.spoilageFactor === 0 ? 'Food does not spoil' : `Food spoils ${percent(1 - perks.spoilageFactor)} less`, from: saxonFrom(texts.saxon.churchStore) },
    recovery > 0 && { icon: 'build', name: 'Faster work', from: texts.saxon.winterHelp, value: `+${percent(recovery)}` },
    perks.romaBricks && { icon: 'clayDigger', name: 'Less clay for houses', from: texts.roma.brickmaking, value: `−${percent(balance.cultures.romaBrickClayDiscount)}` },
    romaBand && { icon: 'musician', name: 'Festival points per musician', from: texts.roma.band, value: String(balance.festival.romaMusicianPoints) },
    perks.romaFeast > 0 && { icon: 'musician', name: 'Feast food counts for more', from: texts.roma.band, value: `+${percent(perks.romaFeast)}` },
    smiths > 0 && { icon: 'smith', name: 'Faster work for others', from: smiths === 1 ? 'Smith' : `${smiths} smiths`, value: `+${percent(Math.min(smithSpeedMax, smiths * smithSpeedEach))}` },
  ];
  return [...crafts, ...list.filter((p): p is Perk => p !== false)];
}

/** What stands between the village and building a church, as the next step to take. */
function churchHint(state: GameState): string | undefined {
  // All churches are opened by one Know-how node, so any of them speaks for the lot.
  if (isUnlocked(state, 'reformedChurch')) return undefined;
  const node = nodeGranting('reformedChurch')!;
  const at = nodeState(state, node.id);
  if (at === 'hidden') return `A ${TIERS[node.tier].name.en} can learn ${node.name} in Know-how`;
  if (at === 'available') return `${node.name} are ready to learn in Know-how (${node.renownCost} Renown)`;
  const missing = deedProgress(state, node.id)
    .filter((p) => p.have < p.need)
    .map((p) => `${p.text.charAt(0).toLowerCase()}${p.text.slice(1)} (${p.have}/${p.need})`);
  return `To learn ${node.name} in Know-how: ${missing.join(' and ')}`;
}

/** The cultures in the village, the identity it has or may claim, and the perks its people bring. */
function People() {
  const game = useGame();
  const { notify } = useUi();
  const { state } = game;
  const mix = cultureMix(state);
  const perks = perksOf(state);
  const need = Math.round(balance.cultures.identityShare * 100);
  const cultures = CULTURES.filter((c) => mix[c] > 0 || state.identity === c).sort((a, b) => mix[b] - mix[a]);
  // The leading culture's checklist: only it can reach the share, so it is the one a claim would be for.
  const leading = cultures.find((c) => mix[c] > 0);
  const needs = leading && leading !== state.identity && !canClaim(state, leading) ? identityNeeds(state, leading) : undefined;
  const hint = churchHint(state);
  const title = state.identity ? `${identityName(state)} village` : claimable(state) ? 'Ready for an identity' : isMixedVillage(state) ? 'Mixed village' : 'No identity yet';
  const styleShares = styleMix(state);
  const styles = Object.entries(styleShares).sort(([, a], [, b]) => b - a) as [HungarianStyle, number][];
  const pulls = welcomePulls(state);
  const ready = claimableStyles(state, styleShares);
  return (
    <>
      <Heading title={title} about="identity">
        A mixed village trades fairly with everyone and, with two peoples well represented, sells a little dearer. Once {need}% of the people share a culture (the
        mark on the bars), and the village has their church and has held a festival of theirs, you can claim it as the village’s identity: neighbours of that
        culture then give better prices, and others may give worse. A Romanian village, or one of a single Hungarian style, is also better at its own craft.
      </Heading>
      <ul className="vm-rows vm-cultures">
        {cultures.map((c, i) => {
          const share = Math.round(mix[c] * 100);
          return (
            <li key={c}>
              <span>{CULTURE_LABELS[c]}</span>
              <PixelMeter label={CULTURE_LABELS[c]} have={share} need={100} value={`${share}%`} />
              <span className="vm-identity">
                {state.identity === c ? (
                  <>
                    <Icon name="check" /> Identity
                  </>
                ) : canClaim(state, c) ? (
                  <button aria-label={`Claim ${CULTURE_LABELS[c]} identity`} onClick={() => notify(game.dispatch({ type: 'claimIdentity', culture: c }))}>
                    Claim
                  </button>
                ) : (
                  i === 0 && mix[c] < balance.cultures.identityShare - 1e-9 && <span className="vm-soft">Claim at {need}%</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {styles.length > 0 && (
        <>
          <Heading title="Hungarian styles" />
          <ul className="vm-rows vm-cultures" aria-label="Hungarian styles">
            {styles.map(([style, part]) => (
              <li key={style}>
                <span>{STYLE_NAMES[style]}</span>
                <span className="vm-soft">{Math.round(part * 100)}%</span>
                <span className="vm-identity">
                  {state.identityStyle === style ? (
                    <>
                      <Icon name="check" /> Identity
                    </>
                  ) : (
                    ready.includes(style) && (
                      <button aria-label={`Claim ${STYLE_NAMES[style]} identity`} onClick={() => notify(game.dispatch({ type: 'claimIdentity', culture: 'hungarian', style }))}>
                        Claim
                      </button>
                    )
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {pulls.length > 0 && (
        <>
          <Heading title="Drawn to settle" about="who comes">
            Families of these peoples are likelier to ask to settle: build their church, hold their festivals, or lend a hand when a neighbouring village asks. Nobody is turned away.
          </Heading>
          <ul className="vm-rows vm-values" aria-label="Drawn to settle">
            {pulls.map((p) => (
              <li key={p.culture}>
                <span>{CULTURE_LABELS[p.culture]}</span>
                <span className="vm-soft">{p.reasons.join(', ')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {needs && (
        <>
          <Heading title={`To claim ${CULTURE_LABELS[leading!]} identity`} />
          <ul className="vm-rows vm-claim" aria-label={`To claim ${CULTURE_LABELS[leading!]} identity`}>
            {needs.map((n) => (
              <li key={n.id} className={n.met ? undefined : 'vm-soft'}>
                <Icon name={n.met ? 'check' : n.id === 'people' ? 'families' : n.id === 'church' ? 'church' : 'flag'} />
                <span>
                  <span className="sr-only">{n.met ? 'Done: ' : 'Missing: '}</span>
                  {n.text}
                  {n.id === 'church' && !n.met && hint && <span className="vm-under">{hint}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {perks.length > 0 && (
        <>
          <Heading title="Perks" />
          <ul className="vm-rows vm-values vm-perks" aria-label="Perks">
            {perks.map((p) => (
              <li key={p.name}>
                <Icon name={p.icon} />
                <span>{p.name}</span>
                <span className="vm-soft">{p.from}</span>
                <b>{p.value}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

const BEAUTY_ICONS: Record<BeautyPart['id'], IconName> = { trees: 'land', paths: 'path', families: 'families', churches: 'church', repairs: 'builder', tower: 'church' };
const PRODUCT_ICONS: Record<string, IconName> = { bread: 'baker', cheese: 'cheesemaker', wine: 'barrel', salt: 'saltBoiler', fish: 'pondKeeper', carving: 'carver', palinka: 'distiller', embroidery: 'embroiderer' };

/** How others see the village: how lovely it is, and what it is famous for. */
function Reputation() {
  return (
    <>
      <Beauty />
      <Prize />
      <Fame />
    </>
  );
}

function Beauty() {
  const { state } = useGame();
  const { total, parts } = beautyScore(state);
  return (
    <div className="vm-section" data-testid="beauty">
      <Heading
        title="Beauty"
        about="beauty"
        end={
          <b className="vm-total" data-testid="beauty-total">
            {total}
          </b>
        }
      >
        A lovely village lifts festivals and draws newcomers. It also counts towards the beauty ambition{competes(state) ? ', and each autumn from the second year it is judged against the neighbours you have found for the prettiest-village prize' : ''}.
      </Heading>
      <ul className="vm-rows vm-values">
        {parts.map((p) => (
          <li key={p.id} data-testid={`beauty-${p.id}`}>
            <Icon name={BEAUTY_ICONS[p.id]} />
            <span>{p.label}</span>
            <span className="vm-soft">{p.hint}</span>
            <b>{p.points < 0 ? p.points : `+${p.points}`}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The last judging of the prettiest village. */
function Prize() {
  const { state } = useGame();
  const { prize } = state;
  return (
    <div className="vm-section" data-testid="prize">
      <Heading title="Prettiest village" />
      <p className="vm-soft">
        {!competes(state) ? 'Competition is off, so nobody is judging.' : prize ? `The judging of Year ${prize.year}.` : `Judged each autumn from Year ${balance.prize.firstYear}: your beauty against that of the neighbours you know.`}
      </p>
      {prize && competes(state) && (
        <ul className="vm-rows vm-prize">
          {prize.standings.map((r, i) => (
            <li key={r.name + i}>
              <span>{i + 1}.</span>
              <span>{r.you ? `${r.name} (you)` : r.name}</span>
              <b>{r.score}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Fame of each product the village has learned: its level and the way to the next. */
function Fame() {
  const { state } = useGame();
  const { openPanel } = useUi();
  const products = visibleProducts(state).filter((id) => fameProducts().includes(id));
  if (products.length === 0) {
    return (
      <div className="vm-section">
        <Heading title="Fame" />
        <p className="vm-empty">
          Learn a craft to become famous for it. <button onClick={() => openPanel('knowhow')}>Open Know-how</button>
        </p>
      </div>
    );
  }
  return (
    <div className="vm-section" data-testid="fame">
      <Heading title="Fame" about="fame">
        A product the village is known for sells better, draws craftspeople and lifts festivals. Its fame fades slowly if it is no longer made. The highest level is{' '}
        {MAX_FAME_LEVEL}.
      </Heading>
      <ul className="vm-rows vm-fame">
        {products.map((id) => {
          const p = fameProgress(state, id);
          const points = Math.floor(p.points);
          return (
            <li key={id} data-testid={`fame-${id}`}>
              <Icon name={PRODUCT_ICONS[id] ?? 'product'} />
              <span>
                {goodName(id)}
                <span className="vm-soft vm-under">
                  Level {p.level}, {fameName(p.level)}
                </span>
              </span>
              <PixelMeter label={`${goodName(id)} fame`} have={points} need={p.next ?? points} value={p.next === undefined ? 'Highest' : undefined} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Long optional goals: progress for each, a pin to show one in the goals strip, and the ones already achieved. */
function Ambitions() {
  const game = useGame();
  const { notify } = useUi();
  const s = game.state;
  const { pinned, completed } = s.goals.ambitions;
  const open = availableAmbitions(s);
  const done = AMBITION_TEMPLATES.filter((a) => completed.includes(a.id));
  return (
    <>
      <p className="vm-soft vm-intro">All optional. Pin one to follow it on the goals strip.</p>
      <ul className="vm-rows vm-ambitions" data-testid="ambitions">
        {open.map((a) => {
          const { have, need } = ambitionProgress(s, a.id);
          const years = a.metric === 'selfSufficient' ? `${Math.floor(have / (need / a.target))}/${a.target} years` : undefined;
          const isPinned = pinned === a.id;
          return (
            <li key={a.id} data-testid={`ambition-${a.id}`}>
              <span>{a.text}</span>
              <PixelMeter label={a.text} have={have} need={need} value={years} />
              <Renown amount={a.reward} />
              <button
                className={isPinned ? 'vm-pin pinned' : 'vm-pin'}
                aria-label={`${isPinned ? 'Unpin' : 'Pin'} ${a.text}`}
                onClick={() => notify(game.dispatch({ type: 'pinAmbition', id: isPinned ? null : a.id }))}
              >
                <Icon name="pin" /> {isPinned ? 'Unpin' : 'Pin'}
              </button>
            </li>
          );
        })}
      </ul>
      {done.length > 0 && (
        <>
          <Heading title="Achieved" />
          <ul className="vm-rows vm-done" data-testid="ambitions-done" aria-label="Achieved ambitions">
            {done.map((a) => (
              <li key={a.id}>
                <Icon name="check" />
                <span>{a.text}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
