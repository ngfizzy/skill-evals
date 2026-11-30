import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { readBounded } from '../../common/index.ts';
import type { ProcessGuardian } from '../../runtime/process/guardian.ts';
import { MAX_OUTPUT } from '../../runtime/process/index.ts';

import { codexArguments } from './arguments.ts';
import { CodexError } from './errors.ts';
import { validateEvents } from './events.ts';
import { runNativeTurn } from './native-turn.ts';
import type { CodexTarget } from './probe.ts';
import type { CodexTurn } from './sdk-protocol.ts';
import { runSdkTurn, type RunSdkWorker } from './sdk-turn.ts';

interface CodexTurnRuntime {
  workspace: string;
  contextDirectory: string;
  workDirectory: string;
  env: NodeJS.ProcessEnv;
  guardian: ProcessGuardian;
  lease: number;
  onTeardownFailure: () => void;
  workerEnv: NodeJS.ProcessEnv;
  runWorker: RunSdkWorker;
}

export async function runCodexTurn(
  target: CodexTarget & { timeoutMs: number },
  turn: CodexTurn,
  runtime: CodexTurnRuntime,
  signal: AbortSignal,
): Promise<string> {
  const response =
    target.adapter === 'cli' ? join(runtime.workDirectory, 'response.json') : undefined;

  const native = (schema?: string, nativeSignal = signal) =>
    runNativeTurn({
      guardian: runtime.guardian,
      executable: target.executable,
      args: [...codexArguments(turn.model, turn.effort, response, schema), '-'],
      prompt: turn.prompt,
      directory: runtime.workDirectory,
      env: runtime.env,
      lease: runtime.lease,
      timeoutMs: target.timeoutMs,
      signal: nativeSignal,
      onTeardownFailure: runtime.onTeardownFailure,
    });

  if (target.adapter === 'sdk')
    return await runSdkTurn({
      workspace: runtime.workspace,
      turn,
      timeoutMs: target.timeoutMs,
      signal,
      nativeTurn: native,
      workerEnv: runtime.workerEnv,
      runWorker: runtime.runWorker,
    });

  const schemaPath = turn.schema ? join(runtime.contextDirectory, 'schema.json') : undefined;
  if (schemaPath)
    await writeFile(schemaPath, JSON.stringify(turn.schema), { mode: 0o600, flag: 'wx' });

  validateEvents(await native(schemaPath));
  const result = (
    await readBounded(response!, MAX_OUTPUT).catch(() => {
      throw new CodexError('invalid-output');
    })
  ).trim();
  if (!result) throw new CodexError('invalid-output');
  return result;
}
