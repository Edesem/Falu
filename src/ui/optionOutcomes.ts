import balance from '../sim/balance.json';
import { storageCap } from '../sim/building';
import { hasEmptyHouse, lendable, type EventEffect, type EventOption } from '../sim/events';
import { upgradeLevel } from '../sim/upgrades';
import type { GameState, Villager } from '../sim/state';
import { dailyDelta } from '../sim/tick';
import { fmt, JOB_LABELS } from './labels';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

/** What one effect would do if chosen now, or null when it would change nothing the player can see. */
function describe(state: GameState, e: EventEffect, visitor?: Villager): string | null {
  switch (e.kind) {
    case 'resource': {
      // Nothing can be lost that is not in store.
      const amount = Math.max(e.amount, -state.resources[e.resource]);
      if (amount === 0) return null;
      const line = `${amount > 0 ? '+' : '-'}${fmt(Math.abs(amount))} ${e.resource}`;
      // Coins have no limit.
      if (e.resource === 'coins') return line;
      const free = storageCap(state) - state.resources[e.resource];
      if (amount <= free) return line;
      // The stores are trimmed only at the day's end, so what the day uses up (meals, hearths) makes room too.
      const room = Math.max(0, free + Math.max(0, -dailyDelta(state)[e.resource]));
      if (amount <= room) return line;
      return room < 1 ? `${line} (no room in the stores)` : `${line} (room for only ${fmt(Math.floor(room))})`;
    }
    case 'mood': {
      // Happy days do not add up: the later end day wins.
      const left = Math.max(0, (state.festival.joyUntilDay ?? 0) - state.day);
      if (left === 0) return `Happy village for ${plural(e.days, 'day')}`;
      if (e.days <= left) return `Already happy for ${plural(left, 'day')}`;
      return `Happy village for ${plural(e.days - left, 'more day')}`;
    }
    case 'renown':
      return `+${e.amount} Renown`;
    case 'lend': {
      const count = lendable(state, e.count).length;
      return count === 0 ? null : `${plural(count, 'villager')} away for ${plural(e.days, 'day')}`;
    }
    case 'goal':
      return 'A new goal';
    case 'helpNeighbour':
      return state.neighbours.some((n) => n.foundOn !== undefined) ? 'A neighbour’s people will think well of us' : null;
    case 'newcomer':
      if (state.settlers) return 'Another family is already asking for a house';
      return hasEmptyHouse(state) ? 'A family asks to settle' : 'No family can come without an empty house';
    case 'upgrade':
      if (upgradeLevel(state, e.id) >= balance.purchases[e.id].max) return null;
      return e.id === 'seed'
        ? `Better seed: farmers ${percent(balance.purchases.seed.bonus)} faster`
        : `Better tools: everyone ${percent(balance.purchases.tools.bonus)} faster`;
    case 'riskSheep':
      return state.nodes.some((n) => n.kind === 'sheep') ? `${percent(e.chance)} chance to lose a sheep` : null;
    case 'festivalMusic':
      return state.festival.next ? `+${plural(e.points, 'music point')} at the next festival` : null;
    case 'reveal':
      return 'Clears the mist far around';
    case 'skill': {
      const skill = `${JOB_LABELS[e.job].toLowerCase()} skill`;
      if (!visitor) return `+${percent(e.amount)} ${skill}`;
      const gain = Math.min(e.amount, balance.work.maxSkill - (visitor.skills[e.job] ?? 0));
      if (Math.round(gain * 100) <= 0) return `${visitor.name} is already a master ${JOB_LABELS[e.job].toLowerCase()}`;
      return `${visitor.name}: +${percent(gain)} ${skill}`;
    }
    case 'sheep':
      return `+${e.count} sheep`;
    case 'bushes':
      return `+${plural(e.count, 'berry bush', 'berry bushes')}`;
    case 'rumours':
      return `Hear of up to ${plural(e.count, 'new place')}`;
    case 'chance': {
      // One sentence each: only the words after the colon that open with a capital are lowered.
      const win = outcomesOf(state, e.win.effects, visitor).map(lowerFirst).join(', ');
      const lose = outcomesOf(state, e.lose.effects, visitor).map(lowerFirst).join(', ');
      return `${percent(e.chance)} chance: ${win}\nOtherwise: ${lose}`;
    }
    case 'chronicle':
      return null;
  }
}

/** Lowers an ordinary first word, leaving "Renown" and villagers' names alone. */
const lowerFirst = (text: string) => text.replace(/^(Happy|Already|Clears|Hear|Nothing|A |Better|Another|No )/, (word) => word.toLowerCase());

function outcomesOf(state: GameState, effects: EventEffect[], visitor?: Villager): string[] {
  const lines = effects.map((e) => describe(state, e, visitor)).filter((line): line is string => line !== null);
  return lines.length > 0 ? lines : ['Nothing changes'];
}

/** What choosing this option of a card will do, to be read before choosing. The price is on the button already. */
export function optionOutcomes(state: GameState, option: EventOption, visitor?: Villager): string[] {
  return outcomesOf(state, option.effects, visitor);
}
