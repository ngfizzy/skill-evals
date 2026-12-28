import type { AuthOperation } from '../../../auth/contracts/types.ts';
import { AuthError, AuthService } from '../../../auth/index.ts';
import type { TerminalIO } from '../../../display/index.ts';

import { ParseError, type Command, type CommandContext } from '../common/index.ts';

import type { AuthArgs } from './flags.ts';

type AuthOptions = { mode: 'help' } | { mode: 'operation'; operation: AuthOperation };

export const AUTH_HELP = `Usage: skill-evals auth <login|status|logout>

  login   Sign in to the dedicated evaluation store with ChatGPT
  status  Check local sign-in state
  logout  Remove the dedicated evaluation login`;

export class AuthCommand implements Command<AuthOptions> {
  constructor(
    private readonly options: AuthArgs,
    private readonly context: CommandContext,
  ) {}

  validateInput(): AuthOptions {
    const { operation, help } = this.options;
    if (help === 1 && !operation) return { mode: 'help' };
    if (help) throw new ParseError('Pass either --help or -h on its own');
    if (!operation) throw new ParseError("missing required argument 'operation'");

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
