import type { ResultSection } from './types.ts';

export type SectionContent = Readonly<Pick<ResultSection, 'text' | 'placeholder'>>;

export class CaseSectionContents {
  readonly scenario: SectionContent;
  readonly response: SectionContent;
  readonly verdict: SectionContent;
  readonly 'raw-judgment': SectionContent | undefined;
  readonly skill: SectionContent;
  readonly input: SectionContent;

  constructor(content: CaseSectionContents) {
    this.scenario = content.scenario;
    this.response = content.response;
    this.verdict = content.verdict;
    this['raw-judgment'] = content['raw-judgment'];
    this.skill = content.skill;
    this.input = content.input;
  }
}
