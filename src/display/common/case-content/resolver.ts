import type { CaseResult, EvaluationCase } from '../../../evaluation/index.ts';
import { candidatePrompt } from '../../../evaluation/operator/prompt.ts';
import { textOrPlaceholder } from '../../../lib/common/index.ts';

import { CaseSectionContents, type SectionContent } from './contents.ts';
import type { VerdictItem } from './types.ts';

/** Only scored results have verdict items; errors stay unscored and raw judgment is never promoted. */
export function verdictItems(result: CaseResult): VerdictItem[] {
  if (result.status === 'error') return [];
  return (result.assertions ?? []).map((assertion) => ({
    id: assertion.id,
    text: assertion.text,
    required: assertion.required,
    passed: assertion.passed,
    reason: assertion.reason,
    ...(assertion.evidence.trim()
      ? { evidence: assertion.evidence }
      : {
          note:
            !assertion.required && assertion.passed
              ? 'none; judge found the prohibited behavior absent'
              : 'none quoted',
        }),
  }));
}

export class CaseSectionContentResolver {
  constructor(
    private readonly entry: EvaluationCase,
    private readonly result?: CaseResult,
    private readonly loadedSkill?: string,
  ) {}

  resolve(): CaseSectionContents {
    return new CaseSectionContents({
      scenario: this.resolveScenario(),
      response: this.resolveResponse(),
      verdict: this.resolveVerdict(),
      'raw-judgment': this.resolveRawJudgment(),
      skill: this.resolveSkill(),
      input: this.resolveInput(),
    });
  }

  private resolveScenario(): SectionContent {
    return { text: this.entry.prompt };
  }

  private resolveResponse(): SectionContent {
    return textOrPlaceholder(
      this.result?.response,
      this.result?.error_stage === 'candidate'
        ? '(none; operator error)'
        : '(awaiting operator response)',
    );
  }

  private resolveVerdict(): SectionContent {
    const result = this.result;
    if (!result) return { text: '(not graded yet)', placeholder: true };

    if (result.status === 'error') {
      const stage = result.error_stage ?? 'execution';
      const details = result.error ?? 'No error details recorded.';
      return { text: `ERROR — unscored (${stage})\n${details}` };
    }

    const text = verdictItems(result)
      .map((item) => {
        const evidence =
          item.evidence !== undefined
            ? item.evidence
                .split('\n')
                .map((line) => `  > ${line}`)
                .join('\n')
            : `  (${item.note})`;
        return (
          `${item.passed ? 'PASS' : 'FAIL'} ${item.id} — ${item.required ? 'Must' : 'Must not'}:\n` +
          `${item.text}\nReason:\n  ${item.reason}\nEvidence:\n${evidence}`
        );
      })
      .join('\n\n');
    return { text };
  }

  private resolveRawJudgment(): SectionContent | undefined {
    const judgment = this.result?.status === 'error' ? this.result.judgment : undefined;
    return judgment === undefined ? undefined : { text: judgment };
  }

  private resolveSkill(): SectionContent {
    const skill = this.result?.skill_instructions ?? this.loadedSkill;
    return textOrPlaceholder(
      skill,
      '(skill not stored separately; inspect the exact operator prompt)',
    );
  }

  private resolveInput(): SectionContent {
    const input =
      this.result?.candidate_input ??
      (this.loadedSkill === undefined ? undefined : candidatePrompt(this.entry, this.loadedSkill));
    return textOrPlaceholder(input, '(exact prompt not recorded yet)');
  }
}
