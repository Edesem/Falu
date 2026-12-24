const SOURCES = import.meta.glob('./*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** The sim modules `file` imports values from (type-only imports are erased, so they cannot bind late). */
function importsOf(file: string): string[] {
  const source = SOURCES[`./${file}.ts`];
  expect(source, `${file}.ts`).toBeDefined();
  return [...source.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'\.\/(\w+)'/gm)].map((m) => m[1]);
}

describe('sim imports', () => {
  it('workshops and jobs do not reach up into winter or the market (#574, #584)', () => {
    expect(importsOf('workshops')).not.toContain('winter');
    expect(importsOf('jobs')).not.toContain('winter');
    expect(importsOf('jobs')).not.toContain('purchases');
  });

  it('the modules they use instead stay at the bottom', () => {
    expect(importsOf('needs').filter((m) => m !== 'state' && m !== 'calendar' && m !== 'folkRegions' && m !== 'upkeep')).toEqual([]);
    expect(importsOf('upkeep')).toEqual([]);
    expect(importsOf('folkRegions')).toEqual([]);
    expect(importsOf('upgrades')).toEqual([]);
  });
});
