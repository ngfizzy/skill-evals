import {
  buildCatalogOptions,
  readFlags,
  validateFlagValues,
  type CatalogOptions,
} from '../common/index.ts';

import { listFlags, listFlagValues } from './flags.ts';

export type ListOptions = CatalogOptions;

export function parseListOptions(args: readonly string[]): ListOptions {
  const flags = readFlags(args, listFlags);
  validateFlagValues(flags, listFlagValues);

  return buildCatalogOptions(flags);
}
