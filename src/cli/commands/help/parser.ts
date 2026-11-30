import { readFlags } from '../common/index.ts';

import { helpFlags } from './flags.ts';

export function validateHelpFlags(args: readonly string[]): void {
  readFlags(args, helpFlags);

  if (args.length !== 1 || (args[0] !== '--help' && args[0] !== '-h')) {
    throw new Error('Pass either --help or -h on its own');
  }
}
