import { Argument, type Command } from 'commander';

import { AUTH_OPERATIONS, type AuthOperation } from '../../../auth/contracts/types.ts';

import type { CliOptions } from '../common/contracts.ts';
import { helpOption } from '../common/parse.ts';

export interface AuthArgs {
  kind: 'auth';
  operation: AuthOperation | undefined;
  help: number;
}

export function registerAuthCommand(program: Command, select: (auth: AuthArgs) => void): void {
  program
    .command('auth')
    .addArgument(new Argument('[operation]').choices(AUTH_OPERATIONS))
    .addOption(helpOption())
    .action((operation: AuthOperation | undefined, options: CliOptions) => {
      select({ kind: 'auth', operation, help: options.help ?? 0 });
    });
}
