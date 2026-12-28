import { GroupPlatform } from '../lib/runtime/process/group-platform.ts';
import { ANCHOR_MS } from '../lib/runtime/process/group.ts';

if (import.meta.main && process.argv[2] === '--anchor') {
  GroupPlatform.load().moveTo(0);

  process.stdout.write('ready\n');
  setTimeout(() => process.exit(0), ANCHOR_MS);
}
