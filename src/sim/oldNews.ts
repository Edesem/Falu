import { EVENTS } from './events';
import { PASSING_PLACES, PLACES } from './placeCards';
import type { LogEntry, LogKind } from './state';

const CARD_TITLES = [...EVENTS, ...PLACES, ...PASSING_PLACES].map((c) => `${c.title}: `);

/** How the lines were worded before they were logged with a kind. The first match counts. */
const WORDINGS: [RegExp, LogKind][] = [
  [/^The village earned \d+ Renown: /, 'renown'],
  [/^The village learned: /, 'learned'],
  [/^Found: /, 'place'],
  [/^There was no |^The .+ scored \d+\.$/, 'festival'],
  [/ was born to /, 'birth'],
  [/ passed away, aged | line has ended\./, 'death'],
  [/ married .+ and joined | (is|are) courting| engagement /, 'love'],
  [/ is thinking of leaving: | nothing left in reach\b| lost to the wolves\.$/, 'warning'],
  [/^Falu grew from | has grown into an? /, 'growth'],
  [/ \(fame \d+\)\.$/, 'fame'],
  [/ house has a new /, 'house'],
  [/ family (joined the village|moved into|moved on|asks to settle|took in|left in|gave up)| has come of age | sets out to become | stays in the family trade/, 'people'],
  [/ (stands idle|goes back to work)\.$|^Spinners now work /, 'work'],
];

/**
 * The kind of a line from a save made before lines carried one. What the chronicle holds beyond the known wordings is how
 * an event turned out; anything else stays without a kind, and the News menu shows it plainly.
 */
export function oldLogKind(e: LogEntry): LogKind | undefined {
  if (CARD_TITLES.some((t) => e.text.startsWith(t))) return 'event';
  return WORDINGS.find(([re]) => re.test(e.text))?.[1] ?? (e.chronicle ? 'event' : undefined);
}
