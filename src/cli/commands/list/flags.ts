import { Option } from 'commander';

import { catalogFlagValues } from '../common/index.ts';
import { limitOption } from '../common/limits.ts';
import type { Selector } from '../common/parse.ts';

export const listFlagValues = catalogFlagValues.extend({
  limit: limitOption.optional(),
});

export function listSelector(): Selector {
  return { option: new Option('--list'), allowed: listFlagValues.shape };
}
