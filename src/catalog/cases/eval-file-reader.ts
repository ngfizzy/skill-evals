import type { Criterion } from '../../evaluation/index.ts';
import { array, mapping, sha256, strings } from '../../lib/common/index.ts';
import { parseYaml, SOURCE_LIMIT, validateReference } from '../common/index.ts';
import type { SkillRoot } from '../sources/index.ts';

import { EvaluationCase } from './evaluation-case.ts';
import type { CaseAdmission, CaseContext, CaseDraft } from './types.ts';

const YAML_EVAL = { name: 'yaml', path: 'eval.yaml' } as const;
const SUPPORTED_EVAL_FORMATS = [YAML_EVAL, { name: 'json', path: 'evals/evals.json' }] as const;

type SupportedEvalFormat = (typeof SUPPORTED_EVAL_FORMATS)[number];

interface LoadedEvalFile {
  requires: string[];
  cases: AsyncIterable<EvaluationCase>;
}

interface EvalDrafts {
  requires: string[];
  drafts: Iterable<CaseDraft>;
}

export class EvalFileReader {
  static async read(
    skill: string,
    root: SkillRoot,
    admission: CaseAdmission,
  ): Promise<LoadedEvalFile | undefined> {
    const format = await EvalFileReader.detectFormat(root, skill);
    if (format === undefined) return undefined;

    const { name, path: sourcePath } = format;
    const isYaml = name === 'yaml';
    const content = await root.readText(sourcePath, SOURCE_LIMIT);
    const document = mapping(isYaml ? parseYaml(content) : JSON.parse(content));
    const source = { path: root.source(sourcePath), hash: sha256(content) };
    const context = { skill, source };

    const { requires, drafts } = isYaml
      ? EvalFileReader.fromYaml(document, context)
      : EvalFileReader.fromJson(document, context);

    return { requires, cases: EvalFileReader.readCases(root, context, drafts, admission) };
  }

  static async readRequires(root: SkillRoot): Promise<string[]> {
    if ((await root.kind(YAML_EVAL.path)) === 'missing') return [];

    const document = mapping(parseYaml(await root.readText(YAML_EVAL.path, SOURCE_LIMIT)));
    return strings(document.requires ?? []);
  }

  private static async detectFormat(
    root: SkillRoot,
    skill: string,
  ): Promise<SupportedEvalFormat | undefined> {
    let detected: SupportedEvalFormat | undefined;

    for (const format of SUPPORTED_EVAL_FORMATS) {
      if ((await root.kind(format.path)) === 'missing') continue;
      if (detected !== undefined) throw new Error(`Ambiguous eval formats for ${skill}`);
      detected = format;
    }

    return detected;
  }

  private static fromYaml(
    document: Record<string, unknown>,
    { skill, source }: CaseContext,
  ): EvalDrafts {
    if (document.skill !== skill) throw new Error(`Eval skill name mismatch: ${source.path}`);
    const requires = strings(document.requires ?? []);

    function* drafts(): IterableIterator<CaseDraft> {
      for (const [index, value] of array(document.behaviors).entries()) {
        const behavior = mapping(value);
        yield {
          id: `behavior-${index + 1}`,
          title: behavior.name,
          prompt: behavior.given,
          assertions: [
            ...EvalFileReader.criteria(behavior.must, true),
            ...EvalFileReader.criteria(behavior.must_not ?? [], false),
          ],
          references: behavior.references,
        };
      }
    }

    return { requires, drafts: drafts() };
  }

  private static fromJson(
    document: Record<string, unknown>,
    { skill, source }: CaseContext,
  ): EvalDrafts {
    if ('skill_name' in document && document.skill_name !== skill)
      throw new Error(`Eval skill name mismatch: ${source.path}`);

    function* drafts(): IterableIterator<CaseDraft> {
      for (const value of array(document.evals)) {
        const evaluation = mapping(value);
        yield {
          id: evaluation.id,
          title: evaluation.id,
          prompt: evaluation.prompt,
          assertions: EvalFileReader.jsonCriteria(evaluation),
          references: evaluation.references,
        };
      }
    }

    return { requires: [], drafts: drafts() };
  }

  private static async *readCases(
    root: SkillRoot,
    context: CaseContext,
    drafts: Iterable<CaseDraft>,
    admission: CaseAdmission,
  ): AsyncGenerator<EvaluationCase> {
    const checks = {
      ...admission,
      validateReference: (reference: string) => validateReference(root, reference),
    };

    for (const draft of drafts) yield await EvaluationCase.fromObject(draft, context, checks);
  }

  private static criteria(values: unknown, required: boolean): Criterion[] {
    return strings(values).map((text) => ({ id: '', text, required }));
  }

  private static jsonCriteria(evaluation: Record<string, unknown>): Criterion[] {
    if (!('criteria' in evaluation))
      return EvalFileReader.criteria(
        [evaluation.expected_output, ...array(evaluation.assertions ?? [])],
        true,
      );
    if ('expected_output' in evaluation || 'assertions' in evaluation)
      throw new Error('Explicit criteria cannot be combined with legacy rubric fields');

    const explicit = mapping(evaluation.criteria);
    if (Object.keys(explicit).some((key) => key !== 'must' && key !== 'must_not'))
      throw new Error('Unknown criteria field');
    return [
      ...EvalFileReader.criteria(explicit.must ?? [], true),
      ...EvalFileReader.criteria(explicit.must_not ?? [], false),
    ];
  }
}
