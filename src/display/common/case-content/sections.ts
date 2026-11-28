import type { CaseResult, EvaluationCase } from '../../../evaluation/index.ts';

import type { CaseSectionContents } from './contents.ts';
import { CaseSectionContentResolver } from './resolver.ts';
import type { ResultSection } from './types.ts';

const caseLayout = [
  { id: 'scenario', title: 'Scenario', initial: 'expanded' },
  { id: 'response', title: 'Operator response', initial: 'expanded' },
  { id: 'verdict', title: 'Grader verdict', initial: 'expanded' },
  { id: 'raw-judgment', title: 'Raw judgment (unvalidated)', initial: 'collapsed' },
  { id: 'skill', title: 'Loaded skill', initial: 'collapsed' },
  { id: 'input', title: 'Exact operator prompt', initial: 'collapsed' },
] as const satisfies readonly {
  id: keyof CaseSectionContents;
  title: string;
  initial: 'expanded' | 'collapsed';
}[];

/** Content is shared by the plain printer and interactive view; neither changes grading. */
export function resultSections(
  entry: EvaluationCase,
  result?: CaseResult,
  loadedSkill?: string,
): ResultSection[] {
  const contentById = new CaseSectionContentResolver(entry, result, loadedSkill).resolve();
  const sections: ResultSection[] = [];

  for (const { id, title, initial } of caseLayout) {
    const content = contentById[id];
    if (!content) continue;

    const { text, ...state } = content;
    sections.push({ id, title, text, collapsed: initial === 'collapsed', ...state });
  }

  return sections;
}
