import { AuthError } from '../auth/contracts/errors.ts';
import { authRequestSchema } from '../auth/contracts/protocol.ts';
import { GuardedAuthRun } from '../auth/runtime/guarded-auth.ts';
import { ProcessGuardian } from '../lib/runtime/process/guardian.ts';

if (import.meta.main) {
  const request = authRequestSchema.parse(JSON.parse(process.argv[2]!));
  const launcher = Number(process.argv[3]);

  if (!Number.isSafeInteger(launcher) || launcher <= 1) throw new AuthError('operation-failed');

  await new GuardedAuthRun(request, new ProcessGuardian(launcher)).start();
}
