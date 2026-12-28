import type { CaseResult } from '../../../evaluation/index.ts';

import type { TerminalIO } from '../../common/terminal/index.ts';

import { formatCaseResult } from './format.ts';

export function writeCaseResult(
  result: Readonly<CaseResult>,
  io: Pick<TerminalIO, 'out'>,
  color: boolean,
  width: number,
  fullInput: boolean,
): void {
  for (const line of formatCaseResult(result, color, width, fullInput)) io.out(line);
  io.out('');
}
