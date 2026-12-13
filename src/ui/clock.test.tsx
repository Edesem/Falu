// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { clockText, dayPeriod } from './clock';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

describe('clock labels', () => {
  it('names the part of the day', () => {
    expect(dayPeriod(6)).toBe('Morning');
    expect(dayPeriod(9)).toBe('Morning');
    expect(dayPeriod(12)).toBe('Afternoon');
    expect(dayPeriod(16.9)).toBe('Afternoon');
    expect(dayPeriod(18)).toBe('Evening');
    expect(dayPeriod(22)).toBe('Night');
    expect(dayPeriod(26)).toBe('Night'); // 02:00 next day
    expect(dayPeriod(4)).toBe('Night');
  });

  it('writes the hour the way a person says it', () => {
    expect(clockText(9)).toBe('9:00 am');
    expect(clockText(12)).toBe('12:00 pm');
    expect(clockText(15.5)).toBe('3:30 pm');
    expect(clockText(24)).toBe('12:00 am');
    for (let m = 0; m < 24 * 12; m++) expect(clockText(m / 12)).toMatch(new RegExp(`:${String((m % 12) * 5).padStart(2, '0')} `)); // every 5 minutes, no float slips
    expect(clockText(32.25)).toBe('8:15 am'); // hours past 24 wrap to the next morning
  });
});

describe('HUD clock', () => {
  it('shows the time and part of the day in the top bar', () => {
    const store = new GameStore();
    render(
      <GameProvider store={store}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    const clock = screen.getByTestId('clock');
    expect(clock.textContent).toContain('8:00 am');
    expect(clock.textContent).toContain('Morning');
  });

  it('keeps time as the day runs, without a store change', () => {
    vi.useFakeTimers();
    const store = new GameStore();
    render(
      <GameProvider store={store}>
        <UiProvider>
          <TopBar />
        </UiProvider>
      </GameProvider>,
    );
    store.speed = 'normal';
    act(() => {
      store.elapse(400_000); // well into the day
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('clock').textContent).not.toContain('8:00 am');
    vi.useRealTimers();
  });
});
