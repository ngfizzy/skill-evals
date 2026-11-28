import type { ReactNode } from 'react';

import { CASE_STATUS, criteriaMet, phaseLabel } from '../../../../view-model.ts';

import { CaseHeading } from './case-heading.tsx';
import { CaseSections, type CaseSectionsProps } from './case-sections.tsx';

interface CaseDetailProps extends CaseSectionsProps {
  position: string;
  followNote: string | undefined;
}

export function CaseDetail({ position, followNote, ...caseProps }: CaseDetailProps): ReactNode {
  const { entry, result, state, phase } = caseProps;

  return (
    <>
      <CaseHeading
        entry={entry}
        status={CASE_STATUS[state]}
        detail={detailLabel(state, result, phase)}
        position={position}
        note={followNote}
      />
      <CaseSections {...caseProps} />
    </>
  );
}

function detailLabel(
  state: CaseSectionsProps['state'],
  result: CaseSectionsProps['result'],
  phase: CaseSectionsProps['phase'],
): string {
  const met = criteriaMet(result);
  if (met) return `${met.met} of ${met.total} criteria met`;
  if (state === 'error') return `unscored · ${result?.error_stage ?? 'execution'} stage`;
  if (state === 'running') return phaseLabel(phase);
  if (state === 'pending') return 'queued';
  return state === 'not-run' ? 'the run stopped before this case' : '';
}
