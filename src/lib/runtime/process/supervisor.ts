import { spawn } from 'node:child_process';
import { closeSync, readSync } from 'node:fs';
import type { Writable } from 'node:stream';

import { ProcessGuardian } from './guardian.ts';
import { supervisorArgv } from './supervisor-command.ts';
import type { SupervisedOutcome } from './types.ts';

export async function supervise(parent: number, command: string[]): Promise<SupervisedOutcome> {
  const guardian = new ProcessGuardian(parent);
  const cancel = () => guardian.stop();

  process.on('SIGTERM', cancel);
  process.on('SIGINT', cancel);

  let gate: Writable | undefined;
  try {
    const { exit } = await guardian.run({
      env: process.env,
      spawn: () =>
        spawn(supervisorArgv[0], [...supervisorArgv.slice(1), '--worker', ...command], {
          stdio: ['inherit', 'inherit', 'inherit', 'pipe'],
        }),
      authorize(child) {
        const handshake = child.stdio[3];

        if (!handshake || !('end' in handshake)) throw new Error('Missing launch handshake');

        gate = handshake;
        gate.on('error', cancel);
        gate.end(Buffer.of(1));
      },
    });

    if (exit?.error) return { error: 'spawn' };
    return exit ?? { code: 1, signal: null };
  } finally {
    gate?.destroy();
  }
}

export function execute(command: string[]): never {
  const gate = Buffer.alloc(1);
  if (readSync(3, gate) !== 1 || gate[0] !== 1) process.exit(1);

  closeSync(3);

  const executable = Bun.which(command[0]!, {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    cwd: process.cwd(),
  });

  if (!executable) throw new Error('Executable not found');

  process.execve?.(executable, command, process.env);
  throw new Error('Executable could not start');
}
