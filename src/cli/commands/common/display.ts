import { z } from 'zod';

import type { DisplayOptions } from '../../../display/index.ts';
import { choice, positiveIntegerOption } from '../../../lib/common/index.ts';

import { MAX_NUMERIC_OPTION } from './limits.ts';

export function buildDisplayOptions(
  flags: z.output<typeof displayFlagValues>,
  fullInput = false,
): DisplayOptions {
  const { color, progress, ui, width } = flags;

  return {
    color,
    progress,
    ui,
    fullInput,
    ...(width === undefined ? {} : { width }),
  };
}

export const displayFlags = {
  color: { type: 'string' },
  progress: { type: 'string' },
  width: { type: 'string' },
  ui: { type: 'string' },
  'full-input': { type: 'boolean' },
} as const;

export const displayFlagShape = {
  color: choice(['auto', 'always', 'never']).default('auto'),
  progress: choice(['auto', 'plain', 'none']).default('auto'),
  ui: choice(['auto', 'interactive', 'plain']).default('auto'),
  width: positiveIntegerOption('width', MAX_NUMERIC_OPTION).optional(),
};

export const displayFlagValues = z.object(displayFlagShape);
