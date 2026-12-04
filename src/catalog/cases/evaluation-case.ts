import type { EvaluationCase as EvaluationCaseData } from '../../evaluation/index.ts';
import { nonempty, strings } from '../../lib/common/index.ts';

import type { CaseContext, CaseDraft, CaseValidation } from './types.ts';

export class EvaluationCase implements EvaluationCaseData {
  declare key: string;
  declare skill: string;
  declare id: string;
  declare title: string;
  declare prompt: string;
  declare criteria: EvaluationCaseData['criteria'];
  declare source: string;
  declare source_sha256: string;
  declare references?: readonly string[];

  private constructor(data: EvaluationCaseData) {
    Object.assign(this, data);
  }

  static async fromObject(
    { id: rawId, title, prompt, assertions, references }: CaseDraft,
    { skill, source }: CaseContext,
    checks: CaseValidation,
  ): Promise<EvaluationCase> {
    const id = nonempty(rawId);
    const key = `${skill}/${id}`;

    // Keep catalog checks in this sequence so overlapping failures report the same error.
    checks.checkDuplicate(key);
    if (assertions.length > MAX_CASE_CRITERIA)
      throw new Error(`Case ${key} exceeds ${MAX_CASE_CRITERIA} criteria`);

    const selected = references === undefined ? undefined : strings(references);
    if (selected) for (const reference of selected) await checks.validateReference(reference);
    if (!assertions.length) throw new Error(`Case ${key} has no assertions`);
    checks.checkCapacity();

    return new EvaluationCase({
      key,
      skill,
      id,
      title: nonempty(title),
      prompt: nonempty(prompt),
      criteria: assertions.map((entry, index) => ({ ...entry, id: `assertion-${index + 1}` })),
      source: source.path,
      source_sha256: source.hash,
      ...(selected === undefined ? {} : { references: selected }),
    });
  }
}

const MAX_CASE_CRITERIA = 128;
