import { planResize } from '../sim/bridges';
import type { Building } from '../sim/map';
import { RESOURCES, type Resources } from '../sim/state';
import { BRIDGE_STEPS, bridgeSizeText } from './bridgeSize';
import { fmtCost } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** "(12 wood, 3 stone)", or what comes back "(12 wood back)". */
function priceText(cost: Partial<Resources>): string {
  const back = Object.fromEntries(RESOURCES.map((r) => [r, -(cost[r] ?? 0)]));
  const [due, returned] = [fmtCost(cost), fmtCost(back)];
  return due ? ` (${due})` : returned ? ` (${returned} back)` : '';
}

/** A bridge's size, with what it takes to change it, and taking it down again. */
export function BridgeCard({ bridge }: { bridge: Building }) {
  const game = useGame();
  const { notify, select } = useUi();
  return (
    <>
      <p>{bridgeSizeText(bridge)}</p>
      <p>
        {BRIDGE_STEPS.map(([label, steps]) => {
          const { cost, problem } = planResize(game.state, bridge, steps);
          return (
            <span key={label}>
              <button className="small" disabled={!!problem} title={problem ?? undefined} onClick={() => notify(game.dispatch({ type: 'resizeBridge', buildingId: bridge.id, ...steps }))}>
                {label}
                {priceText(cost)}
              </button>{' '}
            </span>
          );
        })}
      </p>
      {bridge.done && (
        <p>
          <button
            className="small"
            onClick={() => {
              const refusal = game.dispatch({ type: 'removeBridge', buildingId: bridge.id });
              notify(refusal);
              if (!refusal) select(null);
            }}
          >
            Remove
          </button>
        </p>
      )}
    </>
  );
}
