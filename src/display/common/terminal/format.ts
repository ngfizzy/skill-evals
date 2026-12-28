import type { ReportCheckpoint } from '../../../evaluation/report/index.ts';

import { paint } from './color.ts';

export function* formatRunSummary(
  report: ReportCheckpoint,
  color: boolean,
): IterableIterator<string> {
  const { summary } = report;
  if (report.interrupted) {
    yield paint('INTERRUPTED · partial report saved', 33, color);
  } else if (report.results.some((result) => result.error_reason !== undefined)) {
    yield paint('INCOMPLETE · partial report saved', 33, color);
  }

  const parts = [
    paint(`${summary.passed} passed`, 32, color),
    paint(`${summary.failed} failed`, 31, color),
    paint(`${summary.errors} errors`, 35, color),
    `${summary.pending} pending`,
  ];

  yield `${parts.join(', ')}; assertion score=${summary.assertion_score ?? 'unscored'}`;
  yield `${report.results.length}/${report.selected_cases} cases recorded · errors are not scored`;
}
