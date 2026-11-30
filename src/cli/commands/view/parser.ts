import type { DisplayOptions } from '../../../display/index.ts';

import {
  buildDisplayOptions,
  displayFlagValues,
  readFlags,
  validateFlagValues,
} from '../common/index.ts';

import { viewFlags } from './flags.ts';

export interface ViewOptions extends DisplayOptions {
  path: string;
}

export function parseViewOptions(args: readonly string[]): ViewOptions {
  const flags = readFlags(args, viewFlags);
  const values = validateFlagValues(flags, displayFlagValues);

  if (!flags.view) throw new Error('--view requires a report path');
  return { path: flags.view, ...buildDisplayOptions(values, flags['full-input']) };
}
