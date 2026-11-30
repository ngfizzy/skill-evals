import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { ProcessManager } from '../../lib/runtime/process/index.ts';

const authLauncherCommand = z.strictObject({ kind: z.literal('auth-launcher') });
type AuthLauncherCommand = z.infer<typeof authLauncherCommand>;

const AUTH_LAUNCHER = fileURLToPath(new URL('./launcher.ts', import.meta.url));

function authLauncherArgv(command: AuthLauncherCommand): [string, ...string[]] {
  if (!authLauncherCommand.safeParse(command).success) throw new Error('Invalid process command');

  return [process.execPath, '--no-env-file', '--no-install', AUTH_LAUNCHER];
}

export const authLauncherProcess = new ProcessManager(authLauncherArgv);
