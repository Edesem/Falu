import families from './families.json';
import neighbours from './neighbours.json';
import carolStories from './carolStories.json';
import fonoStories from './fonoStories.json';
import cultureTexts from './cultureTexts.json';
import lucaChair from './lucaChair.json';
import styles from './styles.json';
import start from './start.json';
import progression from './progression.json';
import festivals from './festivals.json';
import events from './events.json';

/** What a community or museum reviewer needs: where it comes from, and whether they have confirmed it. */
function expectReviewable(entry: unknown, what: string) {
  const { source, checked } = (entry ?? {}) as { source?: unknown; checked?: unknown };
  expect(typeof source === 'string' && source.trim().length > 0, `${what}: no source`).toBe(true);
  expect(typeof checked, `${what}: checked must be true or false`).toBe('boolean');
}

const peoples = Object.keys(families.cultureWeights);

/** Events that tell of no people or custom. A new event is one of these, or carries `source` and `checked`. */
const PLAIN_EVENTS = [
  'mushrooms', 'wedding-feast', 'wandering-craftsman', 'lost-goose', 'pedlar-seed', 'wolves', 'spring-flood', 'sick-child', 'storm-trees',
  'golden-week', 'storks', 'late-frost', 'berry-canes', 'drovers-lamb', 'dry-spell', 'bee-swarm', 'hay-before-rain', 'travellers-tale',
  'timber-merchant', 'tinkers-cart', 'plums', 'wild-geese', 'poor-harvest', 'fireside-tales', 'snowed-in', 'ice-on-the-pond', 'good-sledging',
  'fish-in-the-stream', 'lost-purse', 'old-oak', 'travellers-at-dusk', 'footrace', 'stray-dog',
];

/** The data files with culture content, and each thing in them a reviewer confirms on its own. */
const CONTENT: Record<string, [string, unknown][]> = {
  families: peoples.map((c) => [c, (families.review as Record<string, unknown>)[c]]),
  neighbours: Object.keys(neighbours.names).map((c) => [c, (neighbours.review as Record<string, unknown>)[c]]),
  carolStories: Object.keys(carolStories).filter((k) => k !== 'review').map((c) => [c, (carolStories.review as Record<string, unknown>)[c]]),
  fonoStories: peoples.map((c) => [c, (fonoStories.review as Record<string, unknown>)[c]]),
  cultureTexts: Object.entries(cultureTexts),
  lucaChair: [['the custom', lucaChair]],
  styles: [['the styles', styles]],
  start: [['the founding family', start.review]],
  progression: [['the Hungarian names', progression.review]],
  festivals: festivals.festivals.map((f) => [f.id, f]),
  events: events.events.filter((e) => !PLAIN_EVENTS.includes(e.id)).map((e) => [e.id, e]),
};

/** Numbers and rules, with no culture text of their own. */
const NO_CONTENT = ['balance', 'goals', 'places'];

describe('the content review hook', () => {
  it('knows every data file, so a new one cannot slip past reviewers', () => {
    const files = Object.keys(import.meta.glob('./*.json')).map((p) => p.slice(2, -'.json'.length));
    expect(files.sort()).toEqual([...Object.keys(CONTENT), ...NO_CONTENT].sort());
  });

  it.each(Object.keys(CONTENT))('says where %s comes from and whether it has been checked', (file) => {
    expect(CONTENT[file].length).toBeGreaterThan(0);
    for (const [what, entry] of CONTENT[file]) expectReviewable(entry, `${file}.json, ${what}`);
  });
});
