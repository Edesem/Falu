import { fameName } from '../sim/fame';
import { TIERS } from '../sim/progression';
import { productInfo, type ProductInfo, type ProductStep, type StepState } from '../sim/productInfo';
import { goodName } from '../sim/workshops';
import { GoodIcon } from './goodIcons';
import { BUILDING_LABELS, fmtDelta } from './labels';
import { stageId } from './knowHowNodes';
import { useGame } from './useGame';
import { useUi } from './uiState';

const STATES: Record<StepState, string> = { ready: 'Ready', notLearned: 'Not learned', notBuilt: 'Not built', noWorkers: 'No workers', short: 'Short' };

/** One line of a chain: the place, what a batch gives, and whether it can work today. */
function Step({ step }: { step: ProductStep }) {
  const output = goodName(step.output).toLowerCase();
  return (
    <li className={step.state === 'ready' ? undefined : 'vm-soft'}>
      <span>
        {BUILDING_LABELS[step.building]}: {step.amount === undefined ? output : `${Math.round(step.amount * 100) / 100} ${output}`}
      </span>
      <span>{step.reason ? `${STATES[step.state]}: ${step.reason}` : STATES[step.state]}</span>
    </li>
  );
}

function Product({ product }: { product: ProductInfo }) {
  const { openPanel } = useUi();
  const { state } = useGame();
  const { id, name, learned, node, regions } = product;
  const later = node !== undefined && node.tier > state.progression.tier;
  const label = node && (later ? `${node.name} (${TIERS[node.tier].name.en})` : node.name);
  return (
    <li className={learned ? 'vm-product' : 'vm-product unlearned'} data-testid={`product-${id}`}>
      <div className="vm-product-head">
        <GoodIcon good={id} label={name} />
        <b>{name}</b>
        {learned && (
          <span className="vm-soft">
            {product.amount} in store · {fmtDelta(product.change)}
            {product.amount >= 1 && ` · ${product.quality}`} · {product.fame > 0 ? fameName(product.fame) : 'not yet known'}
          </span>
        )}
      </div>
      {learned ? (
        <ol>
          {product.steps.map((step) => (
            <Step key={step.job} step={step} />
          ))}
        </ol>
      ) : (
        <p className="vm-soft">
          {regions.length > 0 && `Easier in ${regions.join(' and ')}. `}
          {node && (
            <button aria-label={`Open Know-how: ${label}`} onClick={() => openPanel('knowhow', later ? stageId(node.tier) : node.id)}>
              Know-how: {label}
            </button>
          )}
        </p>
      )}
    </li>
  );
}

/** Every finished good the village could make, how its chain stands, and what to learn for the rest. */
export function ProductsTab() {
  const { state } = useGame();
  return (
    <ul className="vm-products">
      {productInfo(state).map((product) => (
        <Product key={product.id} product={product} />
      ))}
    </ul>
  );
}
