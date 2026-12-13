import { useEffect } from 'react';
import { GOODS, NEIGHBOUR_VILLAGES, neighbourToday, tradeLeft, tradeValue } from '../sim/market';
import { CULTURE_LABELS, fmt, RESOURCE_LABELS } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';

const STEP = 10;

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
  if (!state.market?.open || state.summary || state.festival.result) return null;
  const tradeAt = (i: number, good: (typeof GOODS)[number], amount: number) => {
    const err = game.dispatch({ type: 'trade', neighbour: i, resource: good, amount });
    ui.notify(err);
  };
  return (
    <div className="modal-backdrop">
      <div className="modal market" role="dialog" aria-label="Market day">
        <h2>Market day</h2>
        <p>
          Coins <b>{fmt(state.resources.coins)}</b> ·{' '}
          {GOODS.map((g) => `${RESOURCE_LABELS[g]} ${fmt(state.resources[g])}`).join(' · ')}
        </p>
        {/* Always in the layout so a refusal does not push the neighbours down. */}
        <p className="notice market-notice" aria-live="polite">
          {/* Keyed on the notice count so a repeated refusal is announced again. */}
          <span key={ui.notices}>{ui.notice}</span>
        </p>
        <div className="neighbours">
          {NEIGHBOUR_VILLAGES.map((_, i) => {
            const n = neighbourToday(state, i);
            return (
              <div key={n.name} className="neighbour">
                <header>
                  <h3>{n.name}</h3>
                  <small className="muted">
                    {CULTURE_LABELS[n.culture]} · has plenty of {n.surplus} · wants {n.wants}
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
                    {GOODS.map((g) => {
                      const left = tradeLeft(state, i, g);
                      const done = left < STEP;
                      const cost = tradeValue(state, n, g, 'buy', STEP);
                      const gain = tradeValue(state, n, g, 'sell', STEP);
                      return (
                        <tr key={g} className={done ? 'done' : undefined}>
                          <td>{RESOURCE_LABELS[g]}</td>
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
                              disabled={done || state.resources[g] < STEP}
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
