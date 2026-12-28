import { realpath } from 'node:fs/promises';

import { codexTransport } from '../evaluation/runtime/codex-transport.ts';
import { EvaluationLauncher } from '../evaluation/runtime/launcher.ts';

if (import.meta.main) {
  // The parent creates this private short-path workspace before spawning.
  const workspace = await realpath(process.cwd());
  await new EvaluationLauncher(Number(process.argv[2]), workspace, codexTransport).run();
}
