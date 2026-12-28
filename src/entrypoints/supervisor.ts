import { writeSync } from 'node:fs';

import { execute, supervise } from '../lib/runtime/process/supervisor.ts';
import type { SupervisedOutcome } from '../lib/runtime/process/types.ts';

if (import.meta.main) {
  if (process.argv[2] === '--worker') {
    try {
      execute(process.argv.slice(3));
    } catch {
      writeSync(2, 'Agent process error: executable could not start\n');
      process.exit(127);
    }
  }

  if (process.argv[2] === '--supervisor') {
    let outcome: SupervisedOutcome;
    try {
      outcome = await supervise(Number(process.argv[3]), process.argv.slice(4));
    } catch {
      outcome = { error: 'teardown' };
    }

    writeSync(3, JSON.stringify(outcome));
    process.exit(0);
  }
}
