import { GOODS, marketPrice, NEIGHBOURS, neighbourToday } from '../sim/market';
import { CULTURE_LABELS, fmt, RESOURCE_LABELS } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';

const STEP = 10;

export function MarketDay() {
  const game = useGame();
  const { state } = game;
  const ui = useUi();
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
        {ui.notice && <p className="notice">{ui.notice}</p>}
        <div className="neighbours">
          {NEIGHBOURS.map((_, i) => {
            const n = neighbourToday(state, i);
            return (
              <div key={n.name} className="neighbour">
                <h3>{n.name}</h3>
                <small className="muted">
                  {CULTURE_LABELS[n.culture]} · has plenty of {n.surplus} · wants {n.wants}
                </small>
                <table>
                  <thead>
                    <tr>
                      <th />
                      <th>Buy</th>
                      <th>Sell</th>
                    </tr>
                  </thead>
                  <tbody>
                    {GOODS.map((g) => (
                      <tr key={g}>
                        <td>{RESOURCE_LABELS[g]}</td>
                        <td>
                          <button aria-label={`Buy ${STEP} ${g}`} onClick={() => tradeAt(i, g, STEP)}>
                            {marketPrice(state, n, g, 'buy').toFixed(2)}
                          </button>
                        </td>
                        <td>
                          <button aria-label={`Sell ${STEP} ${g}`} onClick={() => tradeAt(i, g, -STEP)}>
                            {marketPrice(state, n, g, 'sell').toFixed(2)}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
        <p className="muted">Prices are per unit; each click trades {STEP}. Each neighbour trades up to 40 of each good per market day.</p>
        <button
          onClick={() => {
            game.dispatch({ type: 'closeMarket' });
            ui.notify(null);
            game.setSpeed('normal');
          }}
        >
          Close market
        </button>
      </div>
    </div>
  );
}
