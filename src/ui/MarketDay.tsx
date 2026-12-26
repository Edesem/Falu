import { neighbourStyle } from '../sim/regionalStyles';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { hireOutProblem } from '../sim/band';
import { romaMusicians } from '../sim/cultures';
import { brokerOffer, brokerProblem } from '../sim/broker';
import { marketGoods, neighbourToday, poorSeasonDrop, tradeLeft, tradeValue, type Good, type NeighbourToday } from '../sim/market';
import balance from '../sim/balance.json';
import { storageCap } from '../sim/building';
import { friendshipLevel } from '../sim/friendship';
import { foundNeighbours } from '../sim/neighbourSites';
import { hireableTrades, hireProblem } from '../sim/purchases';
import { lowStocks, type LowStock } from '../sim/stockWarnings';
import { upgradeCost, upgradeLevel, UPGRADE_IDS, type UpgradeId } from '../sim/upgrades';
import { goodName, stockOf } from '../sim/workshops';
import type { GameState, Job, Resource } from '../sim/state';
import { GoodIcon } from './goodIcons';
import { Coin, Icon, type IconName } from './icons';
import { fmt, neighbourSizeLabel, peopleLabel, RESOURCE_LABELS } from './labels';
import { RADIO_KEYS } from './radioKeys';
import { useUi } from './uiState';
import { useGame } from './useGame';
import { useKeptState } from './useKeptState';

const STEP = 10;
/** How much one press of a Buy key can take. */
const BUY_LOTS = [STEP, 50];
/** A basic resource's label, or a product's name. */
const labelOf = (g: string) => RESOURCE_LABELS[g as Resource] ?? goodName(g);

const UPGRADES: Record<UpgradeId, { name: string; effect: string; icon: IconName }> = {
  seed: { name: 'Better seed', effect: 'Farmers bring in more', icon: 'plant' },
  tools: { name: 'Better tools', effect: 'Everyone works faster', icon: 'builder' },
};

/** The stall standing open: a neighbour's place in `state.neighbours`, or the village's own upgrades and hiring. */
type Tab = number | 'shop';

/** Whether this stall's price beats every other village still trading the good. */
function isBest(state: GameState, stalls: { i: number; n: NeighbourToday }[], at: number, good: Good, side: 'buy' | 'sell', qty = STEP): boolean {
  const open = stalls.filter((s) => tradeLeft(state, s.i, good, side) >= STEP);
  const mine = open.find((s) => s.i === at);
  if (!mine || open.length < 2) return false;
  const value = tradeValue(state, mine.n, good, side, qty);
  return open.every((s) => {
    if (s.i === at) return true;
    const other = tradeValue(state, s.n, good, side, qty);
    return side === 'sell' ? value > other : value < other;
  });
}

/** The stall where ten of this good cost least, of those that still trade it. */
function cheapestStall(state: GameState, stalls: { i: number; n: NeighbourToday }[], good: Good): number | undefined {
  const price = (s: { n: NeighbourToday }) => tradeValue(state, s.n, good, 'buy', STEP);
  return stalls.filter((s) => tradeLeft(state, s.i, good, 'buy') >= STEP).sort((a, b) => price(a) - price(b))[0]?.i;
}

/** What the village is short of: a picture and how much is left of each, and a press goes to buy it. */
function LowStocks({ low, onSale, onPick }: { low: LowStock[]; onSale: (good: Good) => boolean; onPick: (good: Good) => void }) {
  return (
    <div className="low-stocks" data-testid="low-stocks">
      {low.length > 0 && (
        <span className="low-title">
          <Icon name="alert" /> Low
        </span>
      )}
      {low.map(({ good, have, why }) => {
        const sold = !onSale(good);
        const label = `Low on ${labelOf(good)}: you have ${fmt(have)}, ${why}${sold ? '; no village has any left to trade' : ''}`;
        return (
          <button key={good} className="low-chip" aria-label={label} title={label} disabled={sold} onClick={() => onPick(good)}>
            <GoodIcon good={good} label={labelOf(good)} />
            <b>{fmt(have)}</b>
          </button>
        );
      })}
    </div>
  );
}

export function MarketDay() {
  const game = useGame();
  const { state } = game;
  const ui = useUi();
  const [picked, setPicked] = useState<Tab | null>(null);
  const [help, setHelp] = useState(false);
  // A good picked from the low ones: its Buy key takes the focus once its stall is open.
  const [sought, setSought] = useState<{ good: Good } | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sought) sheet.current?.querySelector<HTMLElement>(`[data-buy="${sought.good}"]`)?.focus();
  }, [sought]);
  useKeptState('marketStall', picked, (v) => setPicked((v as Tab | null | undefined) ?? null));
  const [buyLot, setBuyLot] = useState(STEP);
  useKeptState('marketBuyLot', buyLot, (v) => setBuyLot(typeof v === 'number' ? v : STEP));
  // An unread fair result comes first: only a dev skip brings the two together.
  const waiting = !!state.summary || !!state.festival.result || !!state.regional?.card;
  const showing = !!state.market?.open && !waiting;
  const { notify } = ui;
  // A notice raised elsewhere before market day is not about trading: drop it when the dialog appears.
  useEffect(() => {
    if (!showing) return;
    notify(null);
    setSought(null); // a row marked on an earlier market day
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing]);
  if (!state.market?.open || waiting) return null;
  const title = state.market.fair ? 'The regional fair' : 'Market day';

  const goods = marketGoods(state);
  const drop = poorSeasonDrop(state);
  const stalls = foundNeighbours(state).map((i) => ({ i, n: neighbourToday(state, i) }));
  const tabs: Tab[] = [...stalls.map((s) => s.i), 'shop'];
  const tab = picked !== null && tabs.includes(picked) ? picked : tabs[0];
  const stall = stalls.find((s) => s.i === tab);
  const low = lowStocks(state);
  const seek = (good: Good) => {
    const at = cheapestStall(state, stalls, good);
    if (at !== undefined) setPicked(at);
    setSought({ good });
  };

  const tradeAt = (i: number, good: string, amount: number) => {
    const err = game.dispatch({ type: 'trade', neighbour: i, resource: good, amount });
    ui.notify(err);
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const step = RADIO_KEYS[e.key];
    if (!step) return;
    e.preventDefault();
    const next = step(at, tabs.length);
    setPicked(tabs[next]);
    e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  const tabProps = (t: Tab, at: number) => ({
    type: 'button' as const,
    role: 'tab',
    'aria-selected': t === tab,
    'aria-controls': 'market-sheet',
    tabIndex: t === tab ? 0 : -1,
    onClick: () => {
      setPicked(t);
      setSought(null);
    },
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => onTabKey(e, at),
  });

  return (
    <div className="modal-backdrop">
      <div className="modal market" role="dialog" aria-label={title}>
        <div className="market-head">
          <h2>{title}</h2>
          <LowStocks low={low} onSale={(g) => cheapestStall(state, stalls, g) !== undefined} onPick={seek} />
          {/* Always in the layout so a refusal does not push the stalls down. */}
          <p className="notice market-notice" aria-live="polite">
            {/* Keyed on the notice count so a repeated refusal is announced again. */}
            <span key={ui.notices}>{ui.notice}</span>
          </p>
          <p className="purse" data-testid="purse" title="Your coins">
            <Coin /> <b>{fmt(state.resources.coins)}</b> <span>coins</span>
          </p>
        </div>
        {drop > 0 && (
          <p className="poor-season" data-testid="poor-season">
            <Icon name="alert" /> A poor season for trade: neighbours pay {Math.round(drop * 100)}% less for what you sell.
          </p>
        )}
        <div className="market-body" style={{ '--goods': goods.length } as CSSProperties}>
          <div className="market-tabs" role="tablist" aria-label="Stalls" aria-orientation="vertical">
            {stalls.map(({ i, n }, at) => (
              <button key={n.name} className="stall" {...tabProps(i, at)}>
                <b>{n.name}</b>
                <span className="stall-goods">
                  Has <GoodIcon good={n.surplus} label={labelOf(n.surplus)} named /> Wants <GoodIcon good={n.wants} label={labelOf(n.wants)} named />
                </span>
              </button>
            ))}
            <button className="shop-tab" {...tabProps('shop', stalls.length)}>
              <Icon name="stall" />
              Upgrades and hiring
            </button>
          </div>
          <div className="market-sheet" id="market-sheet" role="tabpanel" ref={sheet}>
            {stall ? (
              <>
                <h3>{stall.n.name}</h3>
                <p className="about">
                  {peopleLabel(stall.n.culture, stall.n.culture === 'hungarian' ? neighbourStyle(state, stall.n) : undefined)} {neighbourSizeLabel(stall.n)} · {stall.n.personality} · known for {stall.n.specialty} · {friendshipLevel({ ...stall.n, friendship: stall.n.atOpen })}
                  {stall.n.fortune === 'good' && ' · good year'}
                  {stall.n.fortune === 'bad' && ' · hard year'}
                </p>
                <div className="buy-lots" role="radiogroup" aria-label="How many to buy at once">
                  Buy at once:
                  {BUY_LOTS.map((n) => (
                    <label key={n}>
                      <input type="radio" name="buy-lot" checked={buyLot === n} onChange={() => setBuyLot(n)} />
                      {n}
                    </label>
                  ))}
                </div>
                <div className="goods-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Good</th>
                        <th>Have</th>
                        <th>Buy</th>
                        <th>Sell {STEP}</th>
                        <th>Left today</th>
                      </tr>
                    </thead>
                    <tbody>
                      {goods.map((g) => {
                        const toBuy = tradeLeft(state, stall.i, g, 'buy');
                        const toSell = tradeLeft(state, stall.i, g, 'sell');
                        const have = stockOf(state, g);
                        // The picked lot, or as many tens as the village and the stores still have room for.
                        const fits = Math.floor(Math.min(toBuy, storageCap(state) - have) / STEP) * STEP;
                        const lot = Math.max(STEP, Math.min(buyLot, fits));
                        const cost = tradeValue(state, stall.n, g, 'buy', lot);
                        const gain = tradeValue(state, stall.n, g, 'sell', STEP);
                        const cheapest = isBest(state, stalls, stall.i, g, 'buy', lot);
                        const dearest = isBest(state, stalls, stall.i, g, 'sell');
                        const short = low.find((l) => l.good === g);
                        return (
                          <tr key={g} className={[toBuy < STEP && toSell < STEP && 'done', sought?.good === g && 'sought'].filter(Boolean).join(' ') || undefined}>
                            <th scope="row">
                              <span className="good">
                                <GoodIcon good={g} label={labelOf(g)} /> <span className="good-name">{labelOf(g)}</span>
                                {stall.n.surplus === g && <small className="tag plenty">Plenty</small>}
                                {stall.n.wants === g && <small className="tag wanted">Wanted</small>}
                              </span>
                            </th>
                            <td data-testid="have" className={short ? 'have low' : 'have'} title={short ? `Low: ${short.why}` : undefined}>
                              {short && <Icon name="alert" size={11} />}
                              {fmt(have)}
                            </td>
                            <td>
                              <button
                                className="buy"
                                data-buy={g}
                                aria-label={`Buy ${lot} ${g} for ${cost} coins${cheapest ? ', best price' : ''}`}
                                title={cheapest ? 'Cheapest of all the villages' : undefined}
                                disabled={toBuy < STEP}
                                onClick={() => tradeAt(stall.i, g, lot)}
                              >
                                {lot !== STEP && lot !== buyLot && <small>{lot}</small>}
                                <Coin />−{cost}
                                {cheapest && <Icon name="star" size={11} />}
                              </button>
                            </td>
                            <td>
                              <button
                                className="sell"
                                aria-label={`Sell ${STEP} ${g} for ${gain} coins${dearest ? ', best price' : ''}`}
                                title={dearest ? 'Pays the most of all the villages' : undefined}
                                disabled={toSell < STEP || have < STEP}
                                onClick={() => tradeAt(stall.i, g, -STEP)}
                              >
                                <Coin />+{gain}
                                {dearest && <Icon name="star" size={11} />}
                              </button>
                            </td>
                            <td className="left">
                              <span>buy {toBuy}</span>
                              <span>sell {toSell}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <Shop />
            )}
          </div>
        </div>
        <div className="market-foot">
          <button className="help" aria-label="How prices work" title="How prices work" aria-expanded={help} onClick={() => setHelp(!help)}>
            <Icon name="help" />
          </button>
          <p className="legend">
            <Icon name="star" size={11} /> Best price of all villages
          </p>
          <button
            onClick={() => {
              game.dispatch({ type: 'closeMarket' });
              ui.notify(null);
              game.resume();
            }}
          >
            Close market
          </button>
          {help && (
            <p className="market-help">
              A Sell click trades {STEP}; a Buy click takes the number picked above the list. A coin with − is what you
              pay, a coin with + is what you get. &ldquo;Left today&rdquo; is how much more of a good the village will sell you
              and take from you. Selling gets less as your stores fill (past 70% of the cap) and with each
              unit you sell; buying is not affected. What you bought at market sells for no more than it costs there.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** One thing coins can do, as a full-width key: its picture, what it is, why not (if not), and the coins. */
function Offer(props: { icon: IconName; name: string; effect: string; problem: string | null; coins: string | null; onClick: () => void }) {
  return (
    <button className="offer" disabled={props.problem !== null} onClick={props.onClick}>
      <span className="good-icon">
        <Icon name={props.icon} />
      </span>
      <span className="offer-text">
        <b>{props.name}</b>
        <small>
          {props.effect}
          {props.problem && (
            <span className="problem">
              {props.effect && ' · '}
              {props.problem}
            </span>
          )}
        </small>
      </span>
      {props.coins && (
        <span className={`price ${props.coins.startsWith('+') ? 'gain' : 'cost'}`}>
          <Coin />
          {props.coins}
        </span>
      )}
    </button>
  );
}

function Shop() {
  const game = useGame();
  const { state } = game;
  const ui = useUi();
  const bandProblem = hireOutProblem(state);
  const deal = brokerOffer(state);
  return (
    <div className="shop">
      <h3>Upgrades and hiring</h3>
      {UPGRADE_IDS.map((id) => {
        const level = upgradeLevel(state, id);
        const max = balance.purchases[id].max;
        const cost = upgradeCost(state, id);
        const { name, effect, icon } = UPGRADES[id];
        return (
          <Offer
            key={id}
            icon={icon}
            name={name}
            effect={`${effect} · level ${level}/${max}`}
            problem={level >= max ? 'Nothing better to be had' : state.resources.coins < cost ? 'Not enough coins' : null}
            coins={level < max ? `−${cost}` : null}
            onClick={() => ui.notify(game.dispatch({ type: 'buyUpgrade', id }))}
          />
        );
      })}
      {hireableTrades(state).map((trade) => (
        <Offer
          key={trade}
          icon={trade as Job & IconName}
          name={`Hire ${/^[aeiou]/i.test(trade) ? 'an' : 'a'} ${trade} family`}
          effect={hireProblem(state, trade) ? '' : 'Moves into an empty house'}
          problem={hireProblem(state, trade)}
          coins={`−${balance.purchases.hire.cost}`}
          onClick={() => ui.notify(game.dispatch({ type: 'hireCraftsperson', trade }))}
        />
      ))}
      {(state.market?.bandOut || romaMusicians(state).length > 0) && (
        <Offer
          icon="musician"
          name="Send a Roma musician"
          effect={`Plays at a neighbour\u2019s festival, away ${balance.market.band.days} days`}
          problem={bandProblem}
          coins={`+${balance.market.band.coins}`}
          onClick={() => ui.notify(game.dispatch({ type: 'hireOutBand' }))}
        />
      )}
      {deal && (
        <Offer
          icon="signpost"
          name={`Carry a deal between ${state.neighbours[deal.a].name} and ${state.neighbours[deal.b].name}`}
          effect={`Our mixed village goes between them, one away ${balance.regional.broker.days} days`}
          problem={brokerProblem(state)}
          coins={`+${deal.coins}`}
          onClick={() => ui.notify(game.dispatch({ type: 'brokerDeal' }))}
        />
      )}
    </div>
  );
}
