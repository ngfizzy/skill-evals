import { AUTH_OPERATIONS, type AuthOperation } from '../../../auth/contracts/types.ts';

export type AuthOptions = { mode: 'help' } | { mode: 'operation'; operation: AuthOperation };

export function parseAuthOptions(args: readonly string[]): AuthOptions {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    return { mode: 'help' };
  }

  const operation = AUTH_OPERATIONS.find((candidate) => candidate === args[0]);
  if (args.length !== 1 || !operation)
    throw new Error('Usage: skill-evals auth <login|status|logout>');

  return { mode: 'operation', operation };
}
