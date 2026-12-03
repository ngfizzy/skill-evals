import type { SkillRoot } from './sources/index.ts';
import { mapping, message, strings } from '../lib/common/index.ts';

import { parseYaml } from './helpers.ts';
import type { Skill } from './types.ts';

export class CatalogRoot {
  private manifest?: Promise<Record<string, unknown>>;

  private constructor(
    private readonly root: SkillRoot,
    private readonly skills: Map<string, SkillRoot[]>,
  ) {}

  static async openAll(roots: readonly SkillRoot[]): Promise<CatalogRoot[]> {
    const sources: CatalogRoot[] = [];
    const budget = { entries: 0 };

    for (const root of roots) {
      const skills = new Map<string, SkillRoot[]>();
      await discoverSkills(root, [], skills, budget);
      sources.push(new CatalogRoot(root, skills));
    }

    return sources;
  }

  async names(): Promise<string[]> {
    // Full discovery validates the manifest even if the root has no skills.
    await this.externalDependencies();
    return [...this.skills.keys()].sort();
  }

  async find(name: string): Promise<Skill | undefined> {
    const [root, duplicate] = this.skills.get(name) ?? [];
    if (!root) return undefined;
    if (duplicate)
      throw new Error(
        `Duplicate skill ${name} within a root: ${root.source('SKILL.md')} and ${duplicate.source('SKILL.md')}`,
      );

    return { root, requires: await this.requires(name) };
  }

  private externalDependencies(): Promise<Record<string, unknown>> {
    return (this.manifest ??= readManifest(this.root));
  }

  private async requires(name: string): Promise<string[]> {
    try {
      const dependencies = await this.externalDependencies();
      return Object.hasOwn(dependencies, name) ? strings(dependencies[name] ?? []) : [];
    } catch (error) {
      throw new Error(`Invalid dependency metadata for ${name}: ${message(error)}`);
    }
  }
}

async function discoverSkills(
  root: SkillRoot,
  path: readonly string[],
  skills: Map<string, SkillRoot[]>,
  budget: { entries: number },
): Promise<void> {
  const { names } = await root.list();
  budget.entries += names.length;
  if (budget.entries > MAX_DISCOVERY_ENTRIES)
    throw new Error(
      `Skill discovery entry limit ${MAX_DISCOVERY_ENTRIES} exceeded at ${path.join('/') || '.'}; use a narrower --root`,
    );

  for (const name of [...names].sort()) {
    if (name === '.git' || name === 'node_modules') continue;
    const kind = await root.entryKind(name);
    if (name === 'SKILL.md') {
      // Check containment for unsupported entrypoints without treating them as skills.
      if (kind === 'other') await root.kind(name);
      if (kind === 'file') {
        const matches = skills.get(root.name);
        if (matches) matches.push(root);
        else skills.set(root.name, [root]);
      }
    }
    if (kind !== 'directory') continue;

    const childPath = [...path, name];
    if (path.length === MAX_DISCOVERY_DEPTH)
      throw new Error(
        `Skill discovery depth limit ${MAX_DISCOVERY_DEPTH} exceeded at ${childPath.join('/')}; use a narrower --root`,
      );
    await discoverSkills(await root.directory(name), childPath, skills, budget);
  }
}

async function readManifest(root: SkillRoot): Promise<Record<string, unknown>> {
  const path = 'external-skills.yaml';
  if ((await root.kind(path)) === 'missing') return {};

  const document = mapping(parseYaml(await root.readText(path, SOURCE_LIMIT)));
  return mapping(document.references ?? {});
}

export const SOURCE_LIMIT = 2_097_152;
const MAX_DISCOVERY_DEPTH = 8;
const MAX_DISCOVERY_ENTRIES = 10_000;
