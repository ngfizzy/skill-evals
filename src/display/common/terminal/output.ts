import type { ReportCheckpoint } from '../../../evaluation/report/index.ts';

import type { DisplayOptions } from '../types.ts';

import { formatRunSummary } from './format.ts';
import type { TerminalCapabilities, TerminalIO } from './types.ts';

const CLEAR_STATUS_LINE = '\r\u001b[2K';

export function writeRunSummary(
  report: ReportCheckpoint,
  io: Pick<TerminalIO, 'out'>,
  color: boolean,
): void {
  for (const line of formatRunSummary(report, color)) io.out(line);
}

export function writeStatusLine(terminal: TerminalCapabilities | undefined, text = ''): void {
  terminal?.writeStatus(CLEAR_STATUS_LINE + text);
}

export function usesLiveProgress(
  progress: DisplayOptions['progress'],
  terminal: TerminalCapabilities | undefined,
): boolean {
  return progress === 'auto' && !!terminal?.stderrTTY && terminal.environment.TERM !== 'dumb';
}
