import { AUTH_OPERATIONS, type AuthOperation } from '../../../auth/contracts/types.ts';
import { AuthError, AuthService } from '../../../auth/index.ts';
import type { TerminalIO } from '../../../display/index.ts';

import { ParseError, type Command, type CommandContext } from '../common/index.ts';

type AuthOptions = { mode: 'help' } | { mode: 'operation'; operation: AuthOperation };

export const AUTH_HELP = `Usage: skill-evals auth <login|status|logout>

  login   Sign in to the dedicated evaluation store with ChatGPT
  status  Check local sign-in state
  logout  Remove the dedicated evaluation login`;

export class AuthCommand implements Command<AuthOptions> {
  constructor(
    private readonly args: readonly string[],
    private readonly context: CommandContext,
  ) {}

  parseInput(): AuthOptions {
    const { args } = this;
    if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
      return { mode: 'help' };
    }

    const operation = AUTH_OPERATIONS.find((candidate) => candidate === args[0]);
    if (args.length !== 1 || !operation)
      throw new ParseError('Usage: skill-evals auth <login|status|logout>');

    return { mode: 'operation', operation };
  }

  async run(options: AuthOptions): Promise<number> {
    const { io, signal } = this.context;
    if (options.mode === 'help') {
      io.out(AUTH_HELP);
      return 0;
    }

    try {
      io.out(await authenticate(options.operation, io, signal));
      return 0;
    } catch (error) {
      if (error instanceof AuthError) throw error;
      throw new AuthError('operation-failed');
    }
  }
}

async function authenticate(operation: AuthOperation, io: TerminalIO, signal?: AbortSignal) {
  return await new AuthService().execute(operation, {
    ...(signal && { signal }),
    onEvent(event) {
      if (event.type === 'login-url') io.out(event.url);
    },
  });
}
