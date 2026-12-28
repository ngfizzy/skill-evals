import { spawn } from 'node:child_process';
import { closeSync, readSync, writeSync } from 'node:fs';

import { GroupPlatform } from '../../runtime/process/group-platform.ts';

export function runNativeGate(argv: string[]): void {
  // Descriptor 3 is the lease, 4 is the parent's authorization, and 5 reports native exit.
  const acknowledgment = Buffer.alloc(1);
  if (readSync(4, acknowledgment) !== 1 || acknowledgment[0] !== 1) process.exit(2);
  closeSync(4);

  const [parentArgument, deadlineArgument, executable, ...args] = argv;
  const parent = Number(parentArgument);
  const deadlineMs = Number(deadlineArgument);
  const platform = GroupPlatform.load();
  if (
    !executable ||
    !Number.isSafeInteger(parent) ||
    parent <= 1 ||
    !Number.isSafeInteger(deadlineMs) ||
    deadlineMs <= 0 ||
    platform.parentPid() !== parent ||
    platform.currentGroup() !== parent
  )
    process.exit(2);

  const native = spawn(executable, args, {
    stdio: ['inherit', 'inherit', 'inherit', 3],
  });

  // The gate is a live member of the authenticated group, so its current group ID
  // cannot have been recycled. If the launcher dies, stop the entire group.
  const stopGroup = () => {
    if (platform.currentGroup() === parent) process.kill(-parent, 'SIGKILL');
  };

  setInterval(() => {
    if (platform.parentPid() !== parent) stopGroup();
  }, 25);
  setTimeout(stopGroup, deadlineMs);

  function reportExit(code: number): void {
    if (platform.parentPid() !== parent) {
      stopGroup();
      return;
    }

    try {
      writeSync(5, Buffer.of(code));
    } catch {
      stopGroup();
    }
    // Stay in the group until teardown. This keeps the fallback alive even when
    // the native leader exits and leaves descendants behind.
  }

  native.once('error', () => reportExit(2));
  native.once('exit', (code) => reportExit(code ?? 2));
}
