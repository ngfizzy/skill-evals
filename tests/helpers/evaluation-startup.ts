import { writeSync } from 'node:fs';

import { AuthCleanup } from '../../src/auth/credentials/cleanup.ts';
import { CredentialLock } from '../../src/auth/credentials/lock.ts';
import { AuthStore } from '../../src/auth/credentials/store.ts';

const [workspace, phase] = process.argv.slice(2);
if (!workspace || !['launcher', 'starting'].includes(phase ?? '')) process.exit(2);

const { location: store } = await AuthStore.resolve();
const lease = await CredentialLock.acquire(store);

try {
  await AuthCleanup.begin(store, workspace);
  if (phase === 'starting') await AuthCleanup.prepareGuardian(store, workspace);

  writeSync(1, 'waiting for registration\n');
  await Bun.sleep(60_000);
} finally {
  await lease.release();
}
