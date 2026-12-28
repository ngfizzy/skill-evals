import { resolve } from 'node:path';

// Bundled entry points and shared chunks are siblings in dist/.
export function processEntry(name: string): string {
  return import.meta.file.endsWith('.ts')
    ? resolve(import.meta.dir, '../../../entrypoints', name + '.ts')
    : resolve(import.meta.dir, name + '.js');
}
