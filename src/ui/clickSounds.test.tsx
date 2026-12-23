// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { TapSound } from '../audio/effects';
import { GameStore } from '../sim/store';
import { createInitialState } from '../sim/state';
import { openMap } from '../sim/testing/openMap';
import { AudioProvider, type GameAudio } from './audio';
import { useClickSounds } from './clickSounds';
import { Dock } from './Dock';
import { MainMenu } from './MainMenu';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function ClickProbe() {
  useClickSounds();
  return null;
}

function show(ui: React.ReactNode) {
  const taps: TapSound[] = [];
  const log: string[] = [];
  const audio = {
    current: { on: true, music: 1, sfx: 1, ambience: 1 },
    unlock: () => void log.push('unlock'),
    tap: (s: TapSound) => { taps.push(s); log.push(s); },
    play: () => {}, setSettings: () => {},
  } as unknown as GameAudio;
  render(
    <GameProvider store={new GameStore(openMap(createInitialState()))}>
      <UiProvider>
        <AudioProvider audio={audio}><ClickProbe />{ui}</AudioProvider>
      </UiProvider>
    </GameProvider>,
  );
  return { taps, log };
}
const click = (name: string | RegExp, role = 'button') => fireEvent.click(screen.getByRole(role, { name }));

describe('clicks in the village', () => {
  it('the hotbar has its own sound, and another when the panel shuts', () => {
    const { taps } = show(<Dock />);
    click(/^Jobs/);
    click(/^Festival/);
    click(/^Festival/);
    expect(taps).toEqual(['hotbar', 'hotbar', 'close']);
  });

  it('the number keys sound like the hotbar buttons they press', () => {
    const { taps } = show(<Dock />);
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Escape' }); // nothing left to shut
    expect(taps).toEqual(['hotbar', 'close', 'hotbar', 'close']);
  });

  it('inside an open panel, tabs and buttons each sound different from the hotbar', () => {
    const { taps } = show(<Dock />);
    click(/^Build/);
    fireEvent.click(screen.getAllByRole('tab')[1]);
    fireEvent.click(screen.getAllByRole('tab')[0]);
    fireEvent.click(screen.getByRole('button', { name: /^House plot/ }));
    click('Close panel');
    expect(taps).toEqual(['hotbar', 'tab', 'tab', 'pick', 'close']);
  });

  it('any panel’s ✕ sounds like it shutting', () => {
    const { taps } = show(<button className="small close">✕</button>);
    click('✕');
    expect(taps).toEqual(['close']);
  });

  it('moving between tabs with the arrow keys turns the page too', () => {
    const { taps } = show(<Dock />);
    click(/^Build/);
    fireEvent.keyDown(screen.getAllByRole('tab')[0], { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getAllByRole('tab')[1], { key: 'ArrowDown' }); // moves nothing
    fireEvent.keyDown(screen.getAllByRole('tab')[1], { key: 'x' });
    expect(taps).toEqual(['hotbar', 'tab']);
  });

  it('is quiet for clicks on nothing in particular and on buttons that cannot be pressed', () => {
    const { taps } = show(<><p>Words</p><button disabled><span>Shut</span></button><canvas data-testid="view" /></>);
    fireEvent.click(screen.getByText('Words'));
    fireEvent.click(screen.getByText('Shut'));
    fireEvent.click(screen.getByTestId('view'));
    expect(taps).toEqual([]);
  });
});

describe('clicks in the main menu', () => {
  it('everything that can be clicked makes the menu’s sound, once', () => {
    const { taps } = show(<MainMenu canContinue={false} onStart={() => {}} />);
    const heard = (what: () => void) => { taps.length = 0; act(what); return [...taps]; };
    expect(heard(() => click('New Game'))).toEqual(['menu']);
    expect(heard(() => click('Hungarian', 'radio'))).toEqual(['menu']);
    expect(heard(() => void fireEvent.click(screen.getByText('Advanced')))).toEqual(['menu']);
    // A click on the words of a checkbox also clicks its box.
    expect(heard(() => void fireEvent.click(screen.getByText('Cozy mode')))).toEqual(['menu']);
    expect(heard(() => void fireEvent.click(screen.getByLabelText('Village name')))).toEqual(['menu']);
    expect(heard(() => click('Back'))).toEqual(['menu']);
    expect(heard(() => click('Settings'))).toEqual(['menu']);
    expect(heard(() => click('Pixel look'))).toEqual(['menu']);
    // The audio window opens outside the menu's own part of the page.
    click(/^Audio settings/);
    expect(heard(() => click('Done'))).toEqual(['menu']);
  });

  it('moving a choice with the arrow keys sounds like clicking it', () => {
    const { taps } = show(<MainMenu canContinue={false} onStart={() => {}} />);
    click('New Game');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Hungarian' }), { key: 'ArrowDown' });
    expect(taps).toEqual(['menu', 'menu']);
  });

  it('leaves the volume sliders to their own sample', () => {
    const { taps } = show(<MainMenu canContinue={false} onStart={() => {}} />);
    click('Settings');
    click(/^Audio settings/);
    taps.length = 0;
    fireEvent.click(screen.getByRole('slider', { name: 'Music' }));
    expect(taps).toEqual([]);
  });

  it('wakes the audio first, so the very first click is heard', () => {
    const { log } = show(<MainMenu canContinue={false} onStart={() => {}} />);
    click('New Game');
    expect(log).toEqual(['unlock', 'menu']);
  });
});
