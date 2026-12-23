import { fireEvent, screen } from '@testing-library/react';

/** Picks an option by its name in the drop-down menu with this label, as a player does with the mouse. */
export function pickOption(menu: string, option: string): void {
  fireEvent.click(screen.getByRole('combobox', { name: menu }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}
