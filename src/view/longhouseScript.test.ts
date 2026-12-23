import { execFileSync } from 'node:child_process';

/**
 * The porch post check in tools/blender/longhouse.py. Blender is not installed for the tests, so its modules are
 * stubbed: the check itself is plain Python.
 */
function checkOpenings(openings: [string, number, number][], posts: [number, number][]): string {
  const script = `
import json, runpy, sys, types
for name in ('bpy', 'bmesh', 'mathutils'):
    sys.modules[name] = types.ModuleType(name)
sys.modules['mathutils'].Matrix = sys.modules['mathutils'].Vector = sys.modules['mathutils'].noise = None
house = runpy.run_path('tools/blender/longhouse.py')
parts = house['Parts']()
openings, posts = json.loads(sys.argv[1])
parts.openings = [tuple(o) for o in openings]
parts.posts = [tuple(p) for p in posts]
try:
    house['check_openings'](parts)
    print('clear')
except SystemExit as e:
    print(e)
`;
  return execFileSync('python3', ['-I', '-B', '-c', script, JSON.stringify([openings, posts])]).toString().trim();
}

describe('the long house script checks that no porch post hides an opening', () => {
  // Walls are 0.46 wide and 0.8 long, so a post at 0.34 from the middle line stands outside a long side, 0.51 outside a gable.
  it.each([
    ['front', [0.1, -0.51]],
    ['back', [-0.1, 0.51]],
    ['right', [0.34, 0.1]],
    ['left', [-0.34, -0.1]],
  ] as const)('on the %s wall', (face, post) => {
    expect(checkOpenings([[face, 0.1, 0.05]], [[post[0], post[1]]])).toContain('porch posts block openings');
  });

  it('lets a post stand beside an opening, or in front of another wall', () => {
    expect(checkOpenings([['left', 0, 0.05]], [[-0.34, 0.2], [0.34, 0]])).toBe('clear');
  });
});
