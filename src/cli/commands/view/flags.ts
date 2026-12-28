import { z } from 'zod';

import { displayFlagValues } from '../common/index.ts';
import { valueOption, type Selector } from '../common/parse.ts';

export const viewFlagValues = displayFlagValues.extend({ view: z.string() });

export function viewSelector(): Selector {
  return { option: valueOption('--view [path]'), allowed: viewFlagValues.shape };
}
