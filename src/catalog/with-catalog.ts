import { Catalog } from './catalog.ts';
import { parseRootInput, resolveRoots, type GitSource } from './sources/index.ts';
import type { CatalogInput } from './types.ts';

export async function withCatalog<T>(
  { roots, ...loadOptions }: CatalogInput,
  signal: AbortSignal,
  useCatalog: (catalog: Catalog, gitSources: readonly GitSource[]) => T | Promise<T>,
): Promise<T> {
  const sources = await resolveRoots(roots.map(parseRootInput), signal);
  let value: T;

  try {
    const catalog = await Catalog.load(sources.roots, loadOptions);
    value = await useCatalog(catalog, sources.gitSources);
  } finally {
    await sources.dispose();
  }

  signal.throwIfAborted();
  return value;
}
