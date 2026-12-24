import { neighbourStyle } from '../sim/regionalStyles';
import { useEffect } from 'react';
import { hireOutProblem } from '../sim/band';
import { romaMusicians } from '../sim/cultures';
import { marketGoods, neighbourToday, poorSeasonDrop, tradeLeft, tradeValue } from '../sim/market';
import balance from '../sim/balance.json';
import { foundNeighbours } from '../sim/neighbourSites';
import { hireableTrades, hireProblem } from '../sim/purchases';
import { upgradeCost, upgradeLevel, UPGRADE_IDS } from '../sim/upgrades';
import { goodName, stockOf } from '../sim/workshops';
import { fmt, neighbourSizeLabel, peopleLabel, RESOURCE_LABELS } from './labels';
import type { Resource } from '../sim/state';
import { useUi } from './uiState';
import { useGame } from './useGame';

const STEP = 10;
/** A basic resource's label, or a product's name. */
const labelOf = (g: string) => RESOURCE_LABELS[g as Resource] ?? goodName(g);

export function MarketDay() {
  const game = useGame();
  const { state } = game;
  const ui = useUi();
  const showing = !!state.market?.open && !state.summary && !state.festival.result;
  const { notify } = ui;
  // A notice raised elsewhere before market day is not about trading: drop it when the dialog appears.
  useEffect(() => {
    if (showing) notify(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing]);
  const goods = marketGoods(state);
  const drop = poorSeasonDrop(state);
  const bandProblem = hireOutProblem(state);
  if (!state.market?.open || state.summary || state.festival.result) return null;
  const tradeAt = (i: number, good: string, amount: number) => {
    const err = game.dispatch({ type: 'trade', neighbour: i, resource: good, amount });
    ui.notify(err);
  };
  return (
    <div className="modal-backdrop">
      <div className="modal market" role="dialog" aria-label="Market day">
        <h2>Market day</h2>
        {drop > 0 && (
          <p data-testid="poor-season">
            A poor season for trade: neighbours pay {Math.round(drop * 100)}% less for what you sell.
          </p>
        )}
        <div className="market-head">
          <p>
            Coins <b>{fmt(state.resources.coins)}</b> ·{' '}
            {goods.map((g) => `${labelOf(g)} ${fmt(stockOf(state, g))}`).join(' · ')}
          </p>
          {/* Always in the layout so a refusal does not push the neighbours down. */}
          <p className="notice market-notice" aria-live="polite">
            {/* Keyed on the notice count so a repeated refusal is announced again. */}
            <span key={ui.notices}>{ui.notice}</span>
          </p>
        </div>
        <div className="neighbours">
          {foundNeighbours(state).map((i) => {
            const n = neighbourToday(state, i);
            return (
              <div key={n.name} className="neighbour">
                <header>
                  <h3>{n.name}</h3>
                  <small className="muted">
                    {peopleLabel(n.culture, n.culture === 'hungarian' ? neighbourStyle(state, n) : undefined)} {neighbourSizeLabel(n)} · {n.personality} · known for {n.specialty}
                    <br />
                    Has plenty of {n.surplus} · wants {n.wants}
                  </small>
                </header>
                <table>
                  <thead>
                    <tr>
                      <th>{STEP} of</th>
                      <th>Buy</th>
                      <th>Sell</th>
                      <th>Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {goods.map((g) => {
                      const left = tradeLeft(state, i, g);
                      const done = left < STEP;
                      const cost = tradeValue(state, n, g, 'buy', STEP);
                      const gain = tradeValue(state, n, g, 'sell', STEP);
                      return (
                        <tr key={g} className={done ? 'done' : undefined}>
                          <td>{labelOf(g)}</td>
                          <td>
                            <button
                              className="buy"
                              aria-label={`Buy ${STEP} ${g} for ${cost} coins`}
                              disabled={done}
                              onClick={() => tradeAt(i, g, STEP)}
                            >
                              −{cost}
                            </button>
                          </td>
                          <td>
                            <button
                              className="sell"
                              aria-label={`Sell ${STEP} ${g} for ${gain} coins`}
                              disabled={done || stockOf(state, g) < STEP}
                              onClick={() => tradeAt(i, g, -STEP)}
                            >
                              +{gain}
                            </button>
                          </td>
                          <td className="left">{left} left</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
        <div className="purchases">
          <h3>Coins</h3>
          {UPGRADE_IDS.map((id) => {
            const level = upgradeLevel(state, id);
            const max = balance.purchases[id].max;
            const label = id === 'seed' ? 'Better seed (farmers bring in more)' : 'Better tools (everyone works faster)';
            return (
              <button key={id} disabled={level >= max || state.resources.coins < upgradeCost(state, id)} onClick={() => ui.notify(game.dispatch({ type: 'buyUpgrade', id }))}>
                {label} · level {level}/{max}
                {level < max ? ` · −${upgradeCost(state, id)}` : ''}
              </button>
            );
          })}
          {(state.market.bandOut || romaMusicians(state).length > 0) && (
            <button disabled={bandProblem !== null} onClick={() => ui.notify(game.dispatch({ type: 'hireOutBand' }))}>
              Send a Roma musician to a neighbour&rsquo;s festival (away {balance.market.band.days} days) · +{balance.market.band.coins}
              {bandProblem && ` · ${bandProblem}`}
            </button>
          )}
          {hireableTrades(state).map((trade) => {
            const problem = hireProblem(state, trade);
            return (
              <button key={trade} disabled={problem !== null} onClick={() => ui.notify(game.dispatch({ type: 'hireCraftsperson', trade }))}>
                Hire {/^[aeiou]/i.test(trade) ? 'an' : 'a'} {trade} family · −{balance.purchases.hire.cost}
                {problem && ` · ${problem}`}
              </button>
            );
          })}
        </div>
        <p className="muted">
          Each click trades {STEP}. <span className="coin-out">−</span> coins you pay,{' '}
          <span className="coin-in">+</span> coins you receive. &ldquo;Left&rdquo; is how much more of that good the
          neighbour will trade today. Selling gets less as your stores fill (past 70% of the cap) and with each unit you
          sell; buying is not affected.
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
      </div>
    </div>
  );
}
