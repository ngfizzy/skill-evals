import { withCatalog, type Catalog, type GitSource } from '../catalog/index.ts';

import type { EvaluationCase } from './common/schemas.ts';
import type { EvaluationRequest, PreparedCase } from './types.ts';

export interface PreparedRun {
  readonly selected: EvaluationCase[];
  readonly cases: PreparedCase[];
  readonly gitSources: readonly GitSource[];
}

export function prepareRun(
  { catalog: input, selection, context }: EvaluationRequest,
  signal: AbortSignal,
): Promise<PreparedRun> {
  return withCatalog(input, signal, async (catalog, gitSources) => {
    const selected = catalog.select(selection);
    const cases = await prepareCases(catalog, selected, context);
    return { selected, cases, gitSources };
  });
}

async function prepareCases(
  catalog: Catalog,
  entries: EvaluationCase[],
  mode: EvaluationRequest['context'],
): Promise<PreparedCase[]> {
  const prepared: PreparedCase[] = [];

  for (const entry of entries) {
    const references = mode === 'focused' ? entry.references : undefined;
    const bundle = await catalog.bundle(entry.skill, references);

    prepared.push({
      entry,
      bundle,
      contextMetadata: {
        context_mode: mode === 'focused' && references === undefined ? 'full-fallback' : mode,
        context_bytes: Buffer.byteLength(bundle),
      },
    });
  }

  return prepared;
}
