import { launcherEnvironment } from '../../auth/runtime/context.ts';
import { CodexError } from '../../lib/adaptors/codex/errors.ts';
import { probeCodex } from '../../lib/adaptors/codex/probe.ts';
import { runCodexTurn } from '../../lib/adaptors/codex/transport.ts';

import { evaluationProcess } from './process-commands.ts';
import { EvalError } from './protocol.ts';
import type { EvaluationTransport } from './transport.ts';

export const codexTransport: EvaluationTransport = {
  preflight(target, workspace, signal) {
    return evaluationResult(
      probeCodex({
        target,
        workspace,
        env: launcherEnvironment(workspace),
        signal,
        runProbe: (executable, args, options) =>
          evaluationProcess.run({ kind: 'codex-probe', executable, args }, options),
      }),
    );
  },
  turn(target, turn, runtime, signal) {
    return evaluationResult(
      runCodexTurn(
        target,
        turn,
        {
          ...runtime,
          workerEnv: launcherEnvironment(runtime.workspace),
          runWorker: (bridgeExecutable, options) =>
            evaluationProcess.run({ kind: 'sdk-worker', bridgeExecutable }, options),
        },
        signal,
      ),
    );
  },
};

async function evaluationResult(result: Promise<string>): Promise<string> {
  try {
    return await result;
  } catch (error) {
    if (error instanceof CodexError) {
      throw new EvalError(error.code);
    }

    throw error;
  }
}
