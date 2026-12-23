import { dirname, resolve } from 'node:path';
import ts from 'typescript';

/**
 * The game runs in a browser. Node's types are for the tests only: if the app's own type check knew them, a browser
 * file could import `node:fs` or read `process.env`, pass `tsc` and fail in the game.
 */
const root = process.cwd();

/** The errors of the app's type check with one more source file in it. */
function appErrorsIn(source: string): string[] {
  const config = ts.readConfigFile(resolve(root, 'tsconfig.app.json'), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  const probe = resolve(root, 'src/probe-not-on-disk.ts');
  const host = ts.createCompilerHost(parsed.options);
  const { fileExists, readFile } = host;
  host.fileExists = (f) => resolve(f) === probe || fileExists(f);
  host.readFile = (f) => (resolve(f) === probe ? source : readFile(f));
  const program = ts.createProgram([...parsed.fileNames, probe], parsed.options, host);
  const file = program.getSourceFile(probe)!;
  expect(dirname(file.fileName)).toBe(resolve(root, 'src'));
  return ts.getPreEmitDiagnostics(program, file).map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' '));
}

describe("the app's type check", () => {
  it('does not know Node, so browser code cannot use it by mistake', () => {
    const errors = appErrorsIn("import { readFileSync } from 'node:fs';\nexport const x = [readFileSync, process.env];\n");
    expect(errors.join('\n')).toContain("'node:fs'");
    expect(errors.join('\n')).toContain("'process'");
  }, 120_000);
});
