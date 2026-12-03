// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { useEffect } from 'react';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { UiProvider, useUi, type Selection } from './uiState';
import { BuildMenu } from './BuildMenu';
import { Inspector } from './Inspector';

afterEach(cleanup);

function ToolProbe() {
  const { tool } = useUi();
  return <output data-testid="tool">{tool ? JSON.stringify(tool) : 'none'}</output>;
}

function Select({ sel }: { sel: Selection }) {
  const { select } = useUi();
  useEffect(() => select(sel), [sel, select]);
  return null;
}

function renderWith(ui: React.ReactNode, store = new GameStore()) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        {ui}
        <ToolProbe />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('BuildMenu', () => {
  it('shows what each building costs', () => {
    renderWith(<BuildMenu />);
    expect(screen.getByTestId('build-house').textContent).toMatch(/40 wood, 30 reed, 30 clay/);
  });

  it('shows how many free spots a building has', () => {
    renderWith(<BuildMenu />);
    expect(screen.getByTestId('build-clayPit').textContent).toMatch(/\d+ spots/);
  });

  it('choosing a building picks it as the tool', () => {
    renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /Storehouse/ }));
    expect(screen.getByTestId('tool').textContent).toMatch(/storehouse/);
  });

  it('house choices change the cost shown', () => {
    renderWith(<BuildMenu />);
    fireEvent.change(screen.getByLabelText('Roof'), { target: { value: 'shingle' } });
    expect(screen.getByTestId('build-house').textContent).toMatch(/70 wood, 30 clay/);
  });

  it('changing house choices updates a house tool that is already picked', () => {
    renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /^House$/ }));
    fireEvent.change(screen.getByLabelText('Roof'), { target: { value: 'shingle' } });
    expect(screen.getByTestId('tool').textContent).toMatch(/"roof":"shingle"/);
  });

  it('a picked building can still be unpicked when it becomes too dear', () => {
    const store = renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /Storehouse/ }));
    act(() => {
      store.state.resources.wood = 0;
      store.dispatch({ type: 'setJob', villagerId: -1, job: 'idle' });
    });
    fireEvent.click(screen.getByRole('button', { name: /Storehouse/ }));
    expect(screen.getByTestId('tool').textContent).toBe('none');
  });

  it('has street and plot tools', () => {
    renderWith(<BuildMenu />);
    fireEvent.click(screen.getByRole('button', { name: /Street/ }));
    expect(screen.getByTestId('tool').textContent).toMatch(/street/);
  });
});

describe('Inspector', () => {
  it('shows a selected villager and lets you set their job', () => {
    const store = new GameStore();
    const maria = store.state.villagers.find((v) => v.name === 'Maria')!;
    renderWith(
      <>
        <Select sel={{ type: 'villager', id: maria.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText('Maria Pădurariu')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'woodcutter' } });
    expect(maria.job).toBe('woodcutter');
  });

  it('says who a villager is married to', () => {
    const store = new GameStore();
    const maria = store.state.villagers.find((v) => v.name === 'Maria')!;
    renderWith(
      <>
        <Select sel={{ type: 'villager', id: maria.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText(/Married to Ion Pădurariu/)).toBeTruthy();
  });

  it('shows a courtship even if a stale spouse id is left over', () => {
    const store = new GameStore();
    const s = store.state;
    const maria = s.villagers.find((v) => v.name === 'Maria')!;
    const peter = s.villagers.find((v) => v.name === 'Péter')!;
    maria.spouseId = 9999;
    maria.betrothedId = peter.id;
    renderWith(
      <>
        <Select sel={{ type: 'villager', id: maria.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText(/Courting Ács Péter/)).toBeTruthy();
  });

  it('shows a selected building with its stage', () => {
    const store = new GameStore();
    const house = store.state.buildings.find((b) => b.kind === 'house')!;
    renderWith(
      <>
        <Select sel={{ type: 'building', id: house.id }} />
        <Inspector />
      </>,
      store,
    );
    expect(screen.getByText(/House/)).toBeTruthy();
    expect(screen.getByText(/Szántó/)).toBeTruthy();
  });
});
