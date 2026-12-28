import { spawn } from 'node:child_process';

import { processEntry } from '../../lib/runtime/process/entry.ts';
import { AuthError } from '../contracts/errors.ts';
import type { AuthEvent, AuthLauncherRequest } from '../contracts/types.ts';
import { AuthCleanup } from '../credentials/cleanup.ts';

import { launcherEnvironment } from './context.ts';
import { LauncherEventReader } from './events.ts';

export class GuardedAuth {
  static async run(
    request: AuthLauncherRequest,
    lockFd: number,
    emit: (event: AuthEvent) => void,
  ): Promise<void> {
    await AuthCleanup.prepareGuardian(request.store, request.workspace);

    const child = spawn(
      process.execPath,
      [
        '--no-env-file',
        '--no-install',
        processEntry('guarded-auth'),
        JSON.stringify(request),
        String(process.pid),
      ],
      {
        detached: false,
        env: launcherEnvironment(request.workspace),
        stdio: ['ignore', 'pipe', 'ignore', lockFd],
      },
    );

    const events = new LauncherEventReader(emit);
    try {
      await new Promise<void>((resolve, reject) => {
        child.once('error', () => reject(new AuthError('operation-failed')));
        child.stdout!.on('data', (chunk: Buffer) => {
          try {
            events.consume(chunk);
          } catch (error) {
            reject(error instanceof Error ? error : new AuthError('operation-failed'));
          }
        });

        child.once('close', (code) => {
          if (code === 0) resolve();
          else reject(events.failure ?? new AuthError('operation-failed'));
        });
      });
      events.finalState();
    } catch (error) {
      // A failed spawn left the lease here and could not authorize a worker.
      if (!child.pid) await AuthCleanup.finishUnclaimed(request.store, request.workspace);
      throw error;
    } finally {
      // On transport failure, let the guardian observe our exit and stop its own worker group.
      // Never kill the keeper and drop its descriptor before its writers are stopped.
      child.stdout!.destroy();
      child.unref();
    }
  }
}
