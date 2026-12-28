import type { Command } from 'commander';
import { z } from 'zod';

import type { DisplayOptions } from '../../../display/index.ts';
import { choice, positiveIntegerOption } from '../../../lib/common/index.ts';

import { MAX_NUMERIC_OPTION } from './limits.ts';
import { valueOption } from './parse.ts';

export function registerDisplayFlags(program: Command): void {
  program
    .addOption(valueOption('--color [mode]'))
    .addOption(valueOption('--progress [mode]'))
    .addOption(valueOption('--width [n]'))
    .addOption(valueOption('--ui [mode]'))
    .option('--full-input');
}

export function buildDisplayOptions(flags: z.output<typeof displayFlagValues>): DisplayOptions {
  const { color, progress, ui, width, fullInput } = flags;

  return {
    color,
    progress,
    ui,
    fullInput,
    ...(width === undefined ? {} : { width }),
  };
}

export const displayFlagValues = z.object({
  fullInput: z.boolean().default(false),
  color: choice(['auto', 'always', 'never']).default('auto'),
  progress: choice(['auto', 'plain', 'none']).default('auto'),
  ui: choice(['auto', 'interactive', 'plain']).default('auto'),
  width: positiveIntegerOption('width', MAX_NUMERIC_OPTION).optional(),
});
