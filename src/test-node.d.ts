// The project has no @types/node. Tests that read an asset file straight from disk
// (view/longhouseModel.test.ts, view/longHouse.test.ts) only need these two things.
declare module 'node:fs' {
  export function readFileSync(path: URL | string): { buffer: ArrayBuffer; byteOffset: number; byteLength: number };
}
declare const process: { cwd(): string };
