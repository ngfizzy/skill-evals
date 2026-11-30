import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { codexProbeArgs } from '../../lib/adaptors/codex/probe.ts';
import { ProcessManager } from '../../lib/runtime/process/index.ts';

const executable = z
  .string()
  .min(1)
  .refine((value) => !value.includes('\0'))
  .refine(isAbsolute);

const evaluationProcessCommand = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('evaluation-launcher') }),
  z.strictObject({ kind: z.literal('sdk-worker'), bridgeExecutable: executable }),
  z.strictObject({ kind: z.literal('codex-probe'), executable, args: codexProbeArgs }),
]);

type EvaluationProcessCommand = z.infer<typeof evaluationProcessCommand>;

const BUN = [process.execPath, '--no-env-file', '--no-install'] as const;
const EVALUATION_LAUNCHER = fileURLToPath(new URL('./launcher.ts', import.meta.url));
const SDK_WORKER = fileURLToPath(
  new URL('../../lib/adaptors/codex/sdk-worker.ts', import.meta.url),
);

function evaluationArgv(command: EvaluationProcessCommand): [string, ...string[]] {
  const parsed = evaluationProcessCommand.safeParse(command);
  if (!parsed.success) throw new Error('Invalid process command');

  switch (parsed.data.kind) {
    case 'evaluation-launcher':
      return [...BUN, EVALUATION_LAUNCHER, String(process.pid)];
    case 'sdk-worker':
      return [...BUN, SDK_WORKER, parsed.data.bridgeExecutable];
    case 'codex-probe':
      return [parsed.data.executable, ...parsed.data.args];
  }
}

export const evaluationProcess = new ProcessManager(evaluationArgv);
