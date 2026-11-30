import { sha256 } from '../lib/common/index.ts';

import type { CaseResult } from './common/schemas.ts';
import type { JudgeOutcome } from './judge/types.ts';
import type { PreparedCase } from './types.ts';

export function createCaseResult(
  { entry, bundle, contextMetadata }: PreparedCase,
  prompt: string,
): CaseResult {
  return {
    ...entry,
    ...contextMetadata,
    skill_sha256: sha256(bundle),
    candidate_input: prompt,
    skill_instructions: bundle,
    status: 'error',
    score: null,
  };
}

export function applyGrading(
  result: Readonly<CaseResult>,
  response: string,
  graded: JudgeOutcome,
): CaseResult {
  if ('error' in graded)
    return {
      ...result,
      response,
      ...('judgment' in graded ? { judgment: graded.judgment } : {}),
      error: graded.error,
      ...('error_reason' in graded && { error_reason: graded.error_reason }),
      error_stage: graded.stage,
    };

  const { judgment, assertions } = graded;
  const passed = assertions.filter((assertion) => assertion.passed).length;
  return {
    ...result,
    response,
    judgment,
    assertions,
    score: passed / assertions.length,
    status: passed === assertions.length ? 'passed' : 'failed',
  };
}
