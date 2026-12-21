// The project has no @types/node. Tests that read an asset file straight from disk
// (see view/longhouseModel.test.ts) only need this one call.
declare module 'node:fs' {
  export function readFileSync(path: URL): { buffer: ArrayBuffer; byteOffset: number; byteLength: number };
}
