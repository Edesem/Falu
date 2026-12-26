// @vitest-environment jsdom
import { render, cleanup } from '@testing-library/react';
import { useEffect } from 'react';
import { createOpenFullVillage } from '../sim/testing/openMap';
import { GameStore } from '../sim/store';
import { BuildMenu } from './BuildMenu';
import { GameProvider } from './useGame';
import { UiProvider, useUi, type Tool } from './uiState';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Hold({ tool }: { tool: Tool }) {
  const { setTool } = useUi();
  useEffect(() => setTool(tool), [tool, setTool]);
  return null;
}

/** The Build panel's hint with `tool` in hand, on a device whose main pointer is a finger or not. */
function hint(tool: Tool, touch: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: touch && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }));
  const { container } = render(
    <GameProvider store={new GameStore(createOpenFullVillage())}>
      <UiProvider>
        <Hold tool={tool} />
        <BuildMenu />
      </UiProvider>
    </GameProvider>,
  );
  const text = container.querySelector('.hint')!.textContent!;
  cleanup();
  return text;
}

const TOOLS: Tool[] = [{ type: 'path' }, { type: 'plot' }, { type: 'plant' }, { type: 'remove' }];

describe('build hints', () => {
  it.each(TOOLS)('speak of taps and the card, not of clicks and keys, on touch ($type)', (tool) => {
    const text = hint(tool, true);
    expect(text).not.toMatch(/click|esc|shift/i);
    expect(text).toContain('tap the card again to stop');
  });

  it.each(TOOLS)('keep the keyboard wording with a mouse ($type)', (tool) => {
    expect(hint(tool, false)).toContain('Esc to stop.');
  });

  it('says what clearing a bush with the Remove tool costs', () => {
    expect(hint({ type: 'remove' }, false)).toMatch(/bush \(5 wood\)/);
  });

  it('says how long an oak and a spruce sapling take', () => {
    expect(hint({ type: 'plant' }, false)).toContain('An oak can be cut after 2 seasons, a spruce (higher ground) after 1 season.');
  });
});
