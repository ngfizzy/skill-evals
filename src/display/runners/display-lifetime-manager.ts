import { message, singleLine } from '../../lib/common/index.ts';
import type { ReportCheckpoint } from '../../evaluation/report/index.ts';

import type { DisplayRunner, DisplayWork, TerminalIO } from '../common/index.ts';

type DisplayLifecycle = Pick<DisplayRunner, 'phase' | 'caseSaved' | 'finish' | 'dispose'>;

export class DisplayLifetimeManager {
  constructor(private readonly io: Pick<TerminalIO, 'err'>) {}

  async run(runner: DisplayLifecycle, work: DisplayWork): Promise<ReportCheckpoint> {
    try {
      const report = await work({
        onPhase: runner.phase.bind(runner),
        onCaseSaved: runner.caseSaved.bind(runner),
      });
      await runner.finish(report);
      return report;
    } catch (error) {
      try {
        await runner.dispose();
      } catch (cleanupError) {
        this.io.err(`Terminal cleanup error: ${singleLine(message(cleanupError))}`);
      }
      throw error;
    }
  }
}
