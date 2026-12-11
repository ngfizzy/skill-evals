import { message, singleLine } from '../../lib/common/index.ts';
import type { ReportCheckpoint } from '../../evaluation/report/index.ts';

import type { DisplayRunner, TerminalIO } from '../common/index.ts';

interface DisplayRunnerCallbacks {
  onPhase: DisplayRunner['phase'];
  onCaseSaved: DisplayRunner['caseSaved'];
}

export async function withRunDisplay(
  open: () => Promise<DisplayRunner>,
  io: Pick<TerminalIO, 'err'>,
  run: (callbacks: DisplayRunnerCallbacks) => ReportCheckpoint | Promise<ReportCheckpoint>,
): Promise<ReportCheckpoint> {
  const runner = await open();

  try {
    const report = await run({
      onPhase: runner.phase.bind(runner),
      onCaseSaved: runner.caseSaved.bind(runner),
    });
    await runner.finish(report);
    return report;
  } catch (error) {
    try {
      await runner.dispose();
    } catch (cleanupError) {
      io.err(`Terminal cleanup error: ${singleLine(message(cleanupError))}`);
    }
    throw error;
  }
}
