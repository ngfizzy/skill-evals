import { z } from 'zod';

import { catalogFlags } from '../common/index.ts';
import { limitOption } from '../common/limits.ts';

export const listFlags = {
  list: { type: 'boolean' },
  ...catalogFlags,
  limit: { type: 'string' },
} as const;

export const listFlagValues = z.object({
  limit: limitOption.optional(),
});
