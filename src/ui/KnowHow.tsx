import { BRANCHES, NODES, TIERS, deedProgress, nodeById, nodeState, tierRequirements, type Grant, type ProgressionNode } from '../sim/progression';
import { BuildingThumb, KIND_ICONS, Thumb } from './BuildMenu';
import { useUi } from './uiState';
import { useGame } from './useGame';
import type { BuildingKind } from '../sim/map';

const GRANT_ICONS: Record<Exclude<Grant['kind'], 'building'>, string> = { job: '⚒', housePart: '🏠', rule: '🧂' };

/** The node's picture: the building it opens, or an icon for a job, house part or rule. */
function NodeThumb({ node }: { node: ProgressionNode }) {
  const building = node.grants.find((g) => g.kind === 'building');
  if (building && building.kind === 'building') {
    if (building.building === 'street') return <Thumb id={node.id} icon="🛤" picture={null} />;
    return <BuildingThumb kind={building.building as BuildingKind} />;
  }
  const other = node.grants.find((g) => g.kind !== 'building');
  const icon = other ? GRANT_ICONS[other.kind as keyof typeof GRANT_ICONS] : KIND_ICONS.house;
  return <Thumb id={node.id} icon={icon} picture={null} />;
}

function NodeCard({ node }: { node: ProgressionNode }) {
  const game = useGame();
  const { notify } = useUi();
  const { state } = game;
  const st = nodeState(state, node.id);
  const deed = deedProgress(state, node.id);
  const missing = node.prerequisites.filter((p) => !state.progression.taken.includes(p));
  return (
    <li className={`kh-node ${st}`} data-testid={`node-${node.id}`} data-state={st}>
      <NodeThumb node={node} />
      <div className="kh-body">
        <strong className="kh-name">{node.name}</strong>
        {st === 'taken' ? (
          <small className="kh-status">✓ Learned</small>
        ) : (
          <>
            {node.later ? (
              <small className="kh-status">Not possible yet</small>
            ) : (
              deed.map((p) => (
                <small key={p.text} className={p.have >= p.need ? 'kh-deed done' : 'kh-deed'}>
                  {p.text}: {p.have}/{p.need}
                </small>
              ))
            )}
            {missing.length > 0 && <small className="kh-prereq">Needs {missing.map((p) => nodeById(p).name).join(', ')}</small>}
            <small className="kh-cost">{node.renownCost ? `⭐ ${node.renownCost} Renown` : 'Free'}</small>
            {st === 'available' && (
              <button className="small learn" aria-label={`Learn ${node.name}`} onClick={() => notify(game.dispatch({ type: 'learnNode', id: node.id }))}>
                Learn
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** The Village Know-how tree: branches as columns, tiers as rows, a locked band for tiers not yet reached. */
export function KnowHow() {
  const { state } = useGame();
  const tier = state.progression.tier;
  const name = (i: number) => `${TIERS[i].name.en} (${TIERS[i].name.hu})`;
  return (
    <section className="panel knowhow">
      <h2>Know-how</h2>
      <p className="muted kh-sub">
        Deeds open a node; Renown takes it. <span data-testid="knowhow-renown">⭐ {state.renown} Renown</span> · {name(tier)}
      </p>
      <div className="kh-scroll">
        <table className="kh-tree" aria-label="Village Know-how tree">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Tier</span>
              </th>
              {BRANCHES.map((b) => (
                <th key={b.id} scope="col">
                  {b.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TIERS.map((t, i) =>
              i > tier ? (
                <tr key={t.id} className="kh-band" data-testid={`tier-band-${i}`}>
                  <th scope="row">{name(i)}</th>
                  <td colSpan={BRANCHES.length}>
                    <span aria-hidden>🔒</span> Reach {t.name.en.toLowerCase()} status:{' '}
                    {tierRequirements(state, i).map((r) => `${r.text} (${r.have}/${r.need})`).join(', ')}
                    {` · +${t.reward} Renown`}
                  </td>
                </tr>
              ) : (
                <tr key={t.id}>
                  <th scope="row">{name(i)}</th>
                  {BRANCHES.map((b) => (
                    <td key={b.id}>
                      <ul className="kh-cards">
                        {NODES.filter((n) => n.tier === i && n.branch === b.id).map((n) => (
                          <NodeCard key={n.id} node={n} />
                        ))}
                      </ul>
                    </td>
                  ))}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
