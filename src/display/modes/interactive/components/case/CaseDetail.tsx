import type { ReactNode } from 'react';

import { CASE_STATUS } from '../common/statusVisuals.ts';

import { detailLabel } from './helpers/detailLabel.ts';
import { CaseHeading } from './CaseHeading.tsx';
import { CaseSections, type CaseSectionsProps } from './CaseSections.tsx';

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
