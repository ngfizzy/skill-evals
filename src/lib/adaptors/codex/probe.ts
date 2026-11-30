import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import type { ProcessOptions } from '../../runtime/process/index.ts';

import { DISABLED_FEATURES, REQUIRED_FLAGS } from './arguments.ts';
import { CodexError } from './errors.ts';
import { AUDITED_CODEX_VERSION, AUDITED_CODEX_VERSION_OUTPUT } from './version.ts';

const PROBE_TIMEOUT_MS = 20_000;

export const codexProbeArgs = z.union([
  z.tuple([z.literal('--version')]),
  z.tuple([z.literal('exec'), z.literal('--help')]),
  z.tuple([z.literal('features'), z.literal('list')]),
]);

type CodexProbeArgs = z.infer<typeof codexProbeArgs>;

export interface CodexTarget {
  adapter: 'cli' | 'sdk';
  executable: string;
}

interface ProbeOptions {
  target: CodexTarget;
  workspace: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  runProbe: (executable: string, args: CodexProbeArgs, options: ProcessOptions) => Promise<string>;
}

export async function probeCodex({
  target,
  workspace,
  env,
  signal,
  runProbe,
}: ProbeOptions): Promise<string> {
  if (target.adapter === 'sdk') await verifySdk();

  await mkdir(env.CODEX_HOME!, { recursive: true, mode: 0o700 });

  const probe = (args: CodexProbeArgs) =>
    runProbe(target.executable, args, {
      input: '',
      directory: workspace,
      env,
      timeoutMs: PROBE_TIMEOUT_MS,
      signal,
    });

  try {
    if ((await probe(['--version'])).trim() !== AUDITED_CODEX_VERSION_OUTPUT) throw new Error();

    const help = await probe(['exec', '--help']);
    const features = await probe(['features', 'list']);

    if (REQUIRED_FLAGS.some((flag) => !help.includes(flag))) throw new Error();
    for (const feature of [...DISABLED_FEATURES, 'skip_host_skill_discovery']) {
      if (!features.split('\n').some((line) => line.split(/\s/u, 1)[0] === feature))
        throw new Error();
    }

    return '';
  } catch {
    if (signal.aborted) throw new CodexError('interrupted');
    throw new CodexError('unsupported-runtime');
  }
}

async function verifySdk(): Promise<void> {
  try {
    const entry = import.meta.resolve('@openai/codex-sdk');
    const path = join(dirname(fileURLToPath(entry)), '../package.json');
    const { version } = JSON.parse(await readFile(path, 'utf8'));
    if (version !== AUDITED_CODEX_VERSION) throw new Error();
  } catch {
    throw new CodexError('unsupported-runtime');
  }
}
