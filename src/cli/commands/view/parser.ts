import type { DisplayOptions } from '../../../display/index.ts';

import {
  buildDisplayOptions,
  displayFlagValues,
  readFlags,
  validateFlagValues,
} from '../common/index.ts';

import { viewFlags } from './flags.ts';

export interface ViewOptions {
  reportPath: string;
  display: DisplayOptions;
}

export function parseViewOptions(args: readonly string[]): ViewOptions {
  const flags = readFlags(args, viewFlags);
  const values = validateFlagValues(flags, displayFlagValues);

  if (!flags.view) throw new Error('--view requires a report path');
  return {
    reportPath: flags.view,
    display: buildDisplayOptions(values, flags['full-input']),
  };
}
