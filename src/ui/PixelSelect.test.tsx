// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { clickSoundOf } from './clickSounds';
import { menuPlace, PixelSelect } from './PixelSelect';

afterEach(cleanup);

const OPTIONS = [
  { value: 'farmer', label: 'Farmer' },
  { value: 'fisher', label: 'Fisher' },
  { value: 'smith', label: 'Smith' },
];

function show(start = 'fisher') {
  const picked: string[] = [];
  function Host() {
    const [value, setValue] = useState(start);
    return (
      <>
        <PixelSelect label="Job" placeholder="Choose…" value={value} options={OPTIONS} onPick={(v) => { picked.push(v); setValue(v); }} />
        <p>Elsewhere</p>
      </>
    );
  }
  render(<Host />);
  return picked;
}
const menu = () => screen.getByRole('combobox', { name: 'Job' });
const press = (key: string, more = {}) => fireEvent.keyDown(menu(), { key, ...more });
const isOpen = () => screen.queryByRole('listbox') !== null;
/** The option the keys are on, as a screen reader is told. */
const active = () => document.getElementById(menu().getAttribute('aria-activedescendant') ?? '')?.textContent;

describe('PixelSelect with the mouse', () => {
  it('shows the current choice, and lists the options only once clicked', () => {
    show();
    expect(menu().textContent).toBe('Fisher');
    expect(isOpen()).toBe(false);
    fireEvent.click(menu());
    expect(menu().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Farmer', 'Fisher', 'Smith']);
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('Fisher');
  });

  it('picks what is clicked and shuts', () => {
    const picked = show();
    fireEvent.click(menu());
    fireEvent.click(screen.getByRole('option', { name: 'Smith' }));
    expect(picked).toEqual(['smith']);
    expect(menu().textContent).toBe('Smith');
    expect(isOpen()).toBe(false);
  });

  it('says nothing new when the current choice is picked again', () => {
    const picked = show();
    fireEvent.click(menu());
    fireEvent.click(screen.getByRole('option', { name: 'Fisher' }));
    expect(picked).toEqual([]);
    expect(isOpen()).toBe(false);
  });

  it('shuts on a press anywhere else', () => {
    show();
    fireEvent.click(menu());
    fireEvent.pointerDown(screen.getByRole('option', { name: 'Smith' }));
    expect(isOpen()).toBe(true);
    fireEvent.pointerDown(screen.getByText('Elsewhere'));
    expect(isOpen()).toBe(false);
  });

  it('shows the placeholder when nothing is chosen', () => {
    show('');
    expect(menu().textContent).toBe('Choose…');
    fireEvent.click(menu());
    expect(screen.queryByRole('option', { selected: true })).toBeNull();
    expect(active()).toBe('Farmer');
  });

  it('shows a square of the colour beside an option that is one', () => {
    render(<PixelSelect label="Wash" value="rose" options={[{ value: 'rose', label: 'Rose', colour: '#ecc9c0' }]} onPick={() => {}} />);
    const wash = screen.getByRole('combobox', { name: 'Wash' });
    fireEvent.click(wash);
    for (const el of [wash, screen.getByRole('option', { name: 'Rose' })]) {
      expect(el.querySelector<HTMLElement>('.pixel-select-colour')?.style.background).toBe('rgb(236, 201, 192)');
    }
  });

  it('sounds like any other choice when an option is clicked', () => {
    show();
    fireEvent.click(menu());
    expect(clickSoundOf(screen.getByRole('option', { name: 'Smith' }))).toBe('pick');
  });
});

describe('PixelSelect with the keys', () => {
  it.each(['Enter', ' ', 'ArrowDown', 'ArrowUp'])('opens with "%s" on the current choice', (key) => {
    show();
    press(key);
    expect(isOpen()).toBe(true);
    expect(active()).toBe('Fisher');
  });

  it('moves with the arrows, Home and End, stopping at the ends, and picks with Enter', () => {
    const picked = show();
    press('ArrowDown');
    press('ArrowDown');
    expect(active()).toBe('Smith');
    press('ArrowDown');
    expect(active()).toBe('Smith');
    press('Home');
    expect(active()).toBe('Farmer');
    press('ArrowUp');
    expect(active()).toBe('Farmer');
    press('End');
    expect(picked).toEqual([]);
    press('Enter');
    expect(picked).toEqual(['smith']);
    expect(isOpen()).toBe(false);
  });

  it('finds an option by typing its first letters', () => {
    show('smith');
    press('Enter');
    press('f');
    expect(active()).toBe('Farmer');
    press('i');
    expect(active()).toBe('Fisher');
  });

  it('steps through the options with one first letter when that letter is pressed again', () => {
    show('smith');
    press('Enter');
    const seen = ['f', 'f', 'f'].map((key) => { press(key); return active(); });
    expect(seen).toEqual(['Farmer', 'Fisher', 'Farmer']);
  });

  it('leaves the browser its own keys, such as F5', () => {
    show();
    press('Enter');
    expect(press('F5')).toBe(true); // false would mean the default was prevented
    expect(press('ArrowDown')).toBe(false);
  });

  it('shuts with Escape or Tab and picks nothing', () => {
    const picked = show();
    for (const key of ['Escape', 'Tab']) {
      press('Enter');
      press('ArrowDown');
      press(key);
      expect(isOpen()).toBe(false);
    }
    expect(picked).toEqual([]);
  });

  it('keeps its keys from the game while open, and gives them back once shut', () => {
    const heard: string[] = [];
    const listen = (e: KeyboardEvent) => heard.push(e.key);
    window.addEventListener('keydown', listen);
    try {
      show();
      press('Enter');
      for (const key of ['ArrowDown', 'p', '1', 'Escape']) press(key);
      expect(heard).toEqual([]);
      press('Escape');
      press('p');
      expect(heard).toEqual(['Escape', 'p']);
    } finally {
      window.removeEventListener('keydown', listen);
    }
  });
});

describe('where the list goes', () => {
  const screenSize = { width: 1000, height: 600 };
  it('hangs under the button, in line with it', () => {
    expect(menuPlace({ left: 700, right: 900, top: 100, bottom: 130, width: 200 }, { width: 200, height: 300 }, screenSize)).toMatchObject({ left: 700, top: 139 });
  });
  it('stands above the button when there is more room there', () => {
    const p = menuPlace({ left: 700, right: 900, top: 450, bottom: 480, width: 200 }, { width: 200, height: 300 }, screenSize);
    expect(p.top + 300).toBe(441);
  });
  it('shrinks to the room there is, so it scrolls instead of leaving the screen', () => {
    const p = menuPlace({ left: 700, right: 900, top: 200, bottom: 230, width: 200 }, { width: 200, height: 900 }, screenSize);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(600 - 12);
  });
  it('never sticks out past the right edge', () => {
    const p = menuPlace({ left: 900, right: 990, top: 100, bottom: 130, width: 90 }, { width: 200, height: 300 }, screenSize);
    expect(p.left + 200).toBeLessThanOrEqual(1000 - 12);
  });
});
