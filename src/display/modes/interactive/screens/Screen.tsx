import { basename } from 'node:path';

import type { ReactNode } from 'react';

import { singleLine } from '../../../../lib/common/index.ts';
import type { DisplayOptions } from '../../../common/index.ts';

import { ThemeProvider } from '../common/theme/ThemeProvider.tsx';
import type { ThemeMode } from '../common/theme/theme.ts';
import { runState } from '../features/run/helpers/runState.ts';
import { useRunElapsed } from '../features/run/useRunElapsed.ts';
import { useRunLayout } from '../features/run/useRunLayout.ts';
import { useRunNavigation } from '../features/run/useRunNavigation.ts';
import type { ViewSnapshot } from '../types.ts';
import { phaseLabel, runStatus } from '../components/common/statusVisuals.ts';
import { Footer } from '../components/ui/index.ts';
import { CaseList } from '../components/case/index.ts';
import { ConfirmBar } from '../components/run/ConfirmBar.tsx';
import { Header } from '../components/run/Header.tsx';
import { ReadingPane } from '../components/run/ReadingPane.tsx';

/** Below this width the case list folds away and the reading pane takes the full terminal. */
const WIDE_LAYOUT = 100;

export interface ScreenProps {
  snapshot: ViewSnapshot;
  options: Pick<DisplayOptions, 'color' | 'progress' | 'width'>;
  onExit: () => void;
  /** Overrides the renderer's theme report; used to render each palette deterministically. */
  themeMode?: ThemeMode;
}

export function Screen({ snapshot, options, onExit, themeMode }: ScreenProps): ReactNode {
  const { theme, width } = useRunLayout(options, themeMode);
  const { progress } = options;
  const { report, entries, current, finished } = snapshot;
  const { summary } = report;
  const wide = width >= WIDE_LAYOUT;
  const { caseList, readingPane, help, confirmStop, keys } = useRunNavigation(
    snapshot,
    wide,
    onExit,
  );
  const elapsed = useRunElapsed(snapshot, progress);

  const status = runStatus(
    runState(finished, report.interrupted, report.finished_at, summary.pending),
    summary,
  );
  const livePhase =
    !finished && progress !== 'none' && current ? phaseLabel(current.phase) : undefined;

  return (
    <ThemeProvider value={theme}>
      <box flexDirection="column" width={width} height="100%">
        <Header
          run={status}
          elapsed={elapsed}
          model={report.model}
          judge={report.judge_model}
          phase={livePhase}
          reportName={singleLine(basename(snapshot.path))}
          summary={summary}
          total={report.selected_cases}
          barWidth={wide ? 24 : Math.max(8, Math.min(16, width - 40))}
        />
        <box flexDirection="row" flexGrow={1} flexShrink={1}>
          {wide && entries.length ? (
            <CaseList {...caseList} width={Math.min(40, Math.max(30, Math.floor(width * 0.28)))} />
          ) : null}
          <ReadingPane
            readingPane={readingPane}
            path={snapshot.path}
            position={`case ${caseList.selected + 1} of ${entries.length}`}
            help={help}
            wide={wide}
            focused={!confirmStop}
          />
        </box>
        {confirmStop ? <ConfirmBar /> : <Footer keys={keys} />}
      </box>
    </ThemeProvider>
  );
}
