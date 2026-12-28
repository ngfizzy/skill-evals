import type { ReactNode } from 'react';

import type { useRunNavigation } from '../../../hooks/use-run-navigation.ts';
import { CASE_STATUS } from '../../../view-model.ts';
import { Notice } from '../../components/primitive/index.ts';
import { CaseDetail } from '../../components/semantic/case/index.ts';
import { HelpPanel } from './help-panel.tsx';

interface ReadingPaneProps {
  readingPane: ReturnType<typeof useRunNavigation>['readingPane'];
  path: string;
  position: string;
  help: boolean;
  wide: boolean;
  focused: boolean;
}

export function ReadingPane({
  readingPane,
  path,
  position,
  help,
  wide,
  focused,
}: ReadingPaneProps): ReactNode {
  const { scroll, entry, result, sections, focus, isClosed, state, phase, followNote } =
    readingPane;
  let content: ReactNode;
  if (help) {
    content = <HelpPanel path={path} />;
  } else if (entry) {
    content = (
      <CaseDetail
        entry={entry}
        result={result}
        sections={sections}
        focus={focus}
        isClosed={isClosed}
        state={state}
        phase={phase}
        position={position}
        followNote={followNote}
      />
    );
  } else {
    content = (
      <Notice icon={CASE_STATUS.pending.icon} tone="muted">
        No completed cases recorded.
      </Notice>
    );
  }

  return (
    <scrollbox
      ref={scroll}
      focused={focused}
      flexGrow={1}
      flexShrink={1}
      contentOptions={{
        flexDirection: 'column',
        paddingLeft: wide ? 2 : 1,
        paddingRight: wide ? 2 : 1,
        paddingTop: 1,
      }}
    >
      {content}
    </scrollbox>
  );
}
