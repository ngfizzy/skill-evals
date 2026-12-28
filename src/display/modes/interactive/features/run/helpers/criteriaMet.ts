import type { CaseResult } from '../../../../../../evaluation/index.ts';

export function criteriaMet(
  result: CaseResult | undefined,
): { met: number; total: number } | undefined {
  if (!result?.assertions || result.status === 'error') return undefined;
  return {
    met: result.assertions.filter((item) => item.passed).length,
    total: result.assertions.length,
  };
}
