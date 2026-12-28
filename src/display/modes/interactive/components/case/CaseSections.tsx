import type { ReactNode } from 'react';

import type {
  CaseResult,
  EvaluationCase,
  EvaluationPhase,
} from '../../../../../evaluation/index.ts';
import type { ResultSection } from '../../../../common/case-content/index.ts';
import type { CaseState } from '../../features/run/types.ts';

import { Body } from './Body.tsx';
import { sectionMeta } from './helpers/sectionMeta.ts';
import { ResponseBody } from './ResponseBody.tsx';
import { useSectionSizes } from './useSectionSizes.ts';
import { SectionHeader } from '../ui/index.ts';
import { VerdictBody } from '../verdict/index.ts';

export interface CaseSectionsProps {
  entry: EvaluationCase;
  sections: ResultSection[];
  focus: number;
  isClosed: (id: string, initial: boolean) => boolean;
  result: CaseResult | undefined;
  state: CaseState;
  phase: EvaluationPhase | undefined;
}

export function CaseSections({
  entry,
  sections,
  focus,
  isClosed,
  result,
  state,
  phase,
}: CaseSectionsProps): ReactNode {
  const sizes = useSectionSizes(sections);

  return sections.map((section, index) => {
    const collapsed = isClosed(section.id, section.collapsed);

    return (
      <box
        key={`${entry.key}/${section.id}`}
        id={`block-${section.id}`}
        flexDirection="column"
        flexShrink={0}
        marginBottom={1}
      >
        <SectionHeader
          id={`section-${section.id}`}
          title={section.title}
          collapsed={collapsed}
          focused={focus === index}
          meta={sectionMeta(section, collapsed, sizes.get(section.id))}
        />
        {collapsed ? null : (
          <box flexDirection="column" flexShrink={0} paddingLeft={4}>
            {section.id === 'response' ? (
              <ResponseBody section={section} result={result} state={state} phase={phase} />
            ) : section.id === 'verdict' ? (
              <VerdictBody entry={entry} result={result} state={state} phase={phase} />
            ) : (
              <Body section={section} />
            )}
          </box>
        )}
      </box>
    );
  });
}
