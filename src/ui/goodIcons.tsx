import { GOOD_PICTURES, GoodPicture, type PicturedGood } from './goodPictures';
import { Icon, type IconName } from './icons';

/**
 * One icon for each thing the market trades, on a plate of its own colour (`.good-icon` in the styles). Food, wood,
 * cloth and wine have a coloured picture instead where the market shows them (`GOOD_PICTURES`).
 */
export const GOOD_ICONS: Record<string, IconName> = {
  reed: 'reedCutter',
  clay: 'pot',
  stone: 'rock',
  bread: 'baker',
  embroidery: 'embroiderer',
  cheese: 'cheesemaker',
  wine: 'barrel',
  salt: 'saltBoiler',
  fish: 'pondKeeper',
  carving: 'carver',
  palinka: 'distiller',
};

const isPictured = (good: string): good is PicturedGood => good in GOOD_PICTURES;

/** The good on its plate. `named` where no words beside the picture say what it is. */
export function GoodIcon({ good, label, named }: { good: string; label: string; named?: boolean }) {
  return (
    <span className="good-icon" data-good={good} title={label} role={named ? 'img' : undefined} aria-label={named ? label : undefined}>
      {isPictured(good) ? <GoodPicture good={good} /> : <Icon name={GOOD_ICONS[good] ?? 'product'} />}
    </span>
  );
}
