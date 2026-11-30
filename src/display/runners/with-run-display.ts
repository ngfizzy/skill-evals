import { message, singleLine } from '../../lib/common/index.ts';
import type { ReportCheckpoint } from '../../evaluation/report/index.ts';

import type { RunDisplay, TerminalIO } from '../common/index.ts';

interface RunDisplayCallbacks {
  onPhase: RunDisplay['phase'];
  onCaseSaved: RunDisplay['caseSaved'];
}

export async function withRunDisplay(
  open: () => Promise<RunDisplay>,
  io: Pick<TerminalIO, 'err'>,
  run: (callbacks: RunDisplayCallbacks) => ReportCheckpoint | Promise<ReportCheckpoint>,
): Promise<ReportCheckpoint> {
  const display = await open();

  try {
    const report = await run({
      onPhase: display.phase.bind(display),
      onCaseSaved: display.caseSaved.bind(display),
    });
    await display.finish(report);
    return report;
  } catch (error) {
    try {
      await display.dispose();
    } catch (cleanupError) {
      io.err(`Terminal cleanup error: ${singleLine(message(cleanupError))}`);
    }
    throw error;
  }
}
