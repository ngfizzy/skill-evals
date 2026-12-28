import { withCatalog, type Catalog, type GitSource } from '../../catalog/index.ts';

import type { EvaluationCase } from '../common/schemas.ts';
import type { EvaluationRequest, PreparedCase } from '../types.ts';

import { TextSkillBundler, type ResolvedSkillContext, type SkillBundler } from './skill-bundler.ts';

export interface PreparedRun {
  readonly selected: EvaluationCase[];
  readonly cases: PreparedCase[];
  readonly gitSources: readonly GitSource[];
}

export class EvaluationRunPreparer {
  private readonly bundler: SkillBundler<string> = new TextSkillBundler();

  private constructor(private readonly catalog: Catalog) {}

  static prepare(
    { catalog: input, selection, context }: EvaluationRequest,
    signal: AbortSignal,
  ): Promise<PreparedRun> {
    return withCatalog(input, signal, async (catalog, gitSources) => {
      const selected = catalog.select(selection);
      const preparer = new EvaluationRunPreparer(catalog);
      const cases = await preparer.prepareCases(selected, context);
      return { selected, cases, gitSources };
    });
  }

  private async prepareCases(
    entries: EvaluationCase[],
    mode: EvaluationRequest['context'],
  ): Promise<PreparedCase[]> {
    const prepared: PreparedCase[] = [];

    for (const entry of entries) {
      const references = mode === 'focused' ? entry.references : undefined;
      const context = await this.resolveSkillContext(entry.skill, references);
      const bundle = await this.bundler.bundle(context);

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

  private async resolveSkillContext(
    name: string,
    selectedReferences?: readonly string[],
  ): Promise<ResolvedSkillContext> {
    const entry = await this.catalog.resolveSkill(name);
    return {
      entry,
      ...(selectedReferences === undefined ? {} : { selectedReferences }),
      resolveDependency: (dependency) => this.catalog.resolveSkill(dependency),
    };
  }
}
