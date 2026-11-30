import { displayFlags } from '../common/index.ts';

export const viewFlags = {
  view: { type: 'string' },
  ...displayFlags,
} as const;
