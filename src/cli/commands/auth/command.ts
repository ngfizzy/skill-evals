import type { AuthOperation } from '../../../auth/contracts/types.ts';
import { AuthError, AuthService } from '../../../auth/index.ts';
import type { TerminalIO } from '../../../display/index.ts';

import type { CommandContext, Runnable } from '../common/index.ts';

import { parseAuthOptions, type AuthOptions } from './parser.ts';

export const AUTH_HELP = `Usage: skill-evals auth <login|status|logout>

  login   Sign in to the dedicated evaluation store with ChatGPT
  status  Check local sign-in state
  logout  Remove the dedicated evaluation login`;

export class AuthCommand implements Runnable {
  private constructor(
    private readonly options: AuthOptions,
    private readonly io: TerminalIO,
    private readonly signal?: AbortSignal,
  ) {}

  static fromInput(args: readonly string[], { io, signal }: CommandContext): AuthCommand {
    return new AuthCommand(parseAuthOptions(args), io, signal);
  }

  async run(): Promise<number> {
    const { options, io, signal } = this;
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
