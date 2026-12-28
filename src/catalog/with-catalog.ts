import { Catalog } from './catalog.ts';
import type { CatalogInput } from './common/index.ts';
import { RootResolver, type GitSource } from './sources/index.ts';

export async function withCatalog<T>(
  { roots, ...loadOptions }: CatalogInput,
  signal: AbortSignal,
  useCatalog: (catalog: Catalog, gitSources: readonly GitSource[]) => T | Promise<T>,
): Promise<T> {
  const sources = await RootResolver.open(roots, signal);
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
