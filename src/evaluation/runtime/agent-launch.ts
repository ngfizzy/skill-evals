import { mkdtemp, realpath } from 'node:fs/promises';
import { join } from 'node:path';

import { AuthError } from '../../auth/contracts/errors.ts';
import { CredentialLock } from '../../auth/credentials/lock.ts';
import { AuthStore } from '../../auth/credentials/store.ts';
import { launcherEnvironment } from '../../auth/runtime/context.ts';
import { secondsToMilliseconds } from '../../lib/common/index.ts';
import { MAX_TIMER_DELAY_MS, ProcessTimeoutError } from '../../lib/runtime/process/index.ts';

import type { AgentRequest } from '../common/agent.ts';

import { evaluationProcess } from './process-commands.ts';
import {
  CleanupNotice,
  EvalError,
  launchResultSchema,
  LOCK_WAIT_MS,
  MAX_CALL_INPUT,
  MAX_CALL_RESULT,
  turnSchema,
  type LaunchRequest,
} from './protocol.ts';

const LAUNCH_OVERHEAD_MS = 15_000;
const PREFLIGHT_TIMEOUT_MS = 65_000;

interface LaunchOptions {
  adapter: LaunchRequest['adapter'];
  executable: () => string;
  timeout: number;
}

export class EvaluationAgentLaunch {
  constructor(private readonly options: LaunchOptions) {}

  async preflight(signal?: AbortSignal): Promise<void> {
    await this.launch(undefined, signal);
  }

  async call(prompt: string, request: AgentRequest): Promise<string> {
    const turn = turnSchema.parse({
      prompt,
      model: request.model,
      effort: request.effort ?? 'low',
      schema: request.schema,
    });

    try {
      return await this.launch(turn, request.signal);
    } catch (error) {
      if (error instanceof AuthError) {
        throw new EvalError(error.code);
      }

      throw error;
    }
  }

  private async launch(turn: LaunchRequest['turn'], signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();

    const { location: store } = await AuthStore.resolve();
    const executable = this.options.executable();
    const timeoutMs = turn ? secondsToMilliseconds(this.options.timeout) : PREFLIGHT_TIMEOUT_MS;

    const request: LaunchRequest = {
      adapter: this.options.adapter,
      executable,
      store,
      timeoutMs,
      ...(turn && { turn }),
    };
    const input = JSON.stringify(request);
    if (Buffer.byteLength(input) > MAX_CALL_INPUT) throw new EvalError('operation-failed');

    const workspace = await mkdtemp(join(await realpath('/tmp'), 'skill-evals-call-'));
    const cleanup = new CleanupNotice();

    try {
      // The launcher acquires and releases its own credential lease.
      const output = await evaluationProcess.run(
        { kind: 'evaluation-launcher' },
        {
          input,
          directory: workspace,
          env: launcherEnvironment(workspace),
          timeoutMs: Math.min(timeoutMs + LOCK_WAIT_MS + LAUNCH_OVERHEAD_MS, MAX_TIMER_DELAY_MS),
          termination: 'cooperative',
          detachOnStdout: (chunk) => cleanup.receive(chunk),
          outputLimits: { stdout: MAX_CALL_RESULT, stderr: 8192 },
          ...(signal && { signal }),
        },
      );

      const result = launchResultSchema.parse(JSON.parse(output));
      if ('error' in result) throw new EvalError(result.error);
      return result.response;
    } catch (error) {
      if (error instanceof EvalError) throw error;
      if (signal?.aborted) throw new EvalError('interrupted');
      if (error instanceof ProcessTimeoutError) throw new EvalError('timed-out');
      throw new EvalError('operation-failed');
    } finally {
      // Reclaim any temporary workspace left behind by the launcher.
      if (!cleanup.failureReported) {
        await CredentialLock.finishWorkspace(store, workspace);
      }
    }
  }
}
