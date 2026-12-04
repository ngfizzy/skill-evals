import { message } from '../lib/common/index.ts';

import { EvalFileReader, type EvaluationCase } from './cases/index.ts';
import { referenceFiles, validateReference, validateSkillName } from './helpers.ts';
import { SkillIndex } from './skill-index.ts';
import type { SkillRoot } from './sources/index.ts';
import type { CatalogLoadOptions, CatalogSelection, Skill } from './types.ts';

export class Catalog {
  private readonly skills = new Map<string, Skill>();
  private readonly dependencies = new Map<string, Skill>();
  private readonly indexes: SkillIndex[] = [];
  readonly cases: EvaluationCase[] = [];

  private constructor(private readonly scoped: boolean) {}

  static async load(
    roots: readonly SkillRoot[],
    options: CatalogLoadOptions = {},
  ): Promise<Catalog> {
    const names = [...new Set(options.loadSkills)].sort();
    names.forEach(validateSkillName);

    const catalog = new Catalog(names.length > 0);
    for (const index of await SkillIndex.buildAll(roots)) await catalog.loadFromIndex(index, names);

    const unknown = names.filter((name) => !catalog.skills.has(name));
    if (unknown.length) throw new Error(`Unknown requested skills: ${unknown.join(', ')}`);

    if (!catalog.cases.length) throw new Error('No behavioral cases found');
    return catalog;
  }

  select(options: CatalogSelection): EvaluationCase[] {
    const unknown = [
      ...options.skills.filter((name) => !this.skills.has(name)),
      ...options.cases.filter((key) => !this.cases.some((entry) => entry.key === key)),
    ];
    if (unknown.length) throw new Error(`Unknown skills or cases: ${unknown.join(', ')}`);

    const selected = this.cases.filter(
      (entry) =>
        (!options.skills.length || options.skills.includes(entry.skill)) &&
        (!options.cases.length || options.cases.includes(entry.key)),
    );
    if (!selected.length) throw new Error('No behavioral cases match the filters');

    return options.limit === undefined ? selected : selected.slice(0, options.limit);
  }

  async bundle(name: string, selectedReferences?: readonly string[]): Promise<string> {
    return this.collectBundle(name, new Set(), selectedReferences);
  }

  private async collectBundle(
    name: string,
    visited: Set<string>,
    selectedReferences?: readonly string[],
  ): Promise<string> {
    if (visited.has(name)) return '';
    const skill =
      this.skills.get(name) ?? this.dependencies.get(name) ?? (await this.loadDependency(name));
    if (!skill) throw new Error(`Missing dependency ${name}; add its repository with --root`);

    visited.add(name);
    const parts: string[] = [];
    for (const dependency of skill.requires)
      parts.push(await this.collectBundle(dependency, visited));

    const files = ['SKILL.md'];
    if (selectedReferences !== undefined) {
      for (const reference of selectedReferences) {
        await validateReference(skill.root, reference);
        files.push(reference);
      }
    } else if ((await skill.root.kind('references')) !== 'missing') {
      files.push(...(await referenceFiles(skill.root, 'references')));
    }

    for (const path of files) {
      const content = await skill.root.readText(path, BUNDLE_LIMIT);
      parts.push(`\n--- ${name}/${path.split('\\').join('/')} ---\n${content}`);
      if (Buffer.byteLength(parts.join('\n')) > BUNDLE_LIMIT)
        throw new Error(`Skill bundle exceeds 512 KiB: ${name}`);
    }

    return parts.join('\n');
  }

  private async loadFromIndex(index: SkillIndex, names: readonly string[]): Promise<void> {
    this.indexes.push(index);

    for (const name of this.scoped ? names : await index.names()) {
      const skill = await index.find(name);
      if (!skill) continue;

      this.addSkill(name, skill);
      await this.loadEvals(name, skill);
    }
  }

  private async loadDependency(name: string): Promise<Skill | undefined> {
    if (!this.scoped) return undefined;
    validateSkillName(name);

    let dependency: Skill | undefined;
    for (const index of this.indexes) {
      const found = await index.find(name);
      if (!found) continue;
      if (dependency) throw new Error(`Duplicate skill ${name} across roots`);
      dependency = found;
    }
    if (!dependency) return undefined;

    try {
      dependency.requires.push(...(await EvalFileReader.readRequires(dependency.root)));
    } catch (error) {
      throw new Error(`Invalid dependency metadata for ${name}: ${message(error)}`);
    }

    this.checkSkillLimit();
    this.dependencies.set(name, dependency);
    return dependency;
  }

  private addSkill(name: string, skill: Skill): void {
    if (this.skills.has(name)) throw new Error(`Duplicate skill ${name} across roots`);
    this.checkSkillLimit();
    this.skills.set(name, skill);
  }

  private checkSkillLimit(): void {
    if (this.skills.size + this.dependencies.size >= MAX_CATALOG_SKILLS)
      throw new Error(`Catalog exceeds ${MAX_CATALOG_SKILLS} skills`);
  }

  private async loadEvals(name: string, skill: Skill): Promise<void> {
    const file = await EvalFileReader.read(name, skill.root, {
      checkDuplicate: (key) => {
        if (this.cases.some((entry) => entry.key === key)) throw new Error(`Duplicate case ${key}`);
      },
      checkCapacity: () => {
        if (this.cases.length >= MAX_CATALOG_CASES)
          throw new Error(`Catalog exceeds ${MAX_CATALOG_CASES} cases`);
      },
    });
    if (!file) return;

    skill.requires.push(...file.requires);
    for await (const entry of file.cases) this.addCase(entry);
  }

  private addCase(entry: EvaluationCase): void {
    this.cases.push(entry);
  }
}

const MAX_CATALOG_SKILLS = 10_000;
const MAX_CATALOG_CASES = 10_000;
const BUNDLE_LIMIT = 524_288;
