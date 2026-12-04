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
      const skills = await CatalogRoot.discoverSkills(root, budget);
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

  private static async discoverSkills(
    root: SkillRoot,
    budget: { entries: number },
  ): Promise<Map<string, SkillRoot[]>> {
    const skills = new Map<string, SkillRoot[]>();

    async function depthFirstWalk(source: SkillRoot, path: readonly string[]): Promise<void> {
      const { names } = await source.list();
      budget.entries += names.length;
      if (budget.entries > MAX_DISCOVERY_ENTRIES)
        throw new Error(
          `Skill discovery entry limit ${MAX_DISCOVERY_ENTRIES} exceeded at ${path.join('/') || '.'}; use a narrower --root`,
        );

      for (const name of [...names].sort()) {
        if (DISCOVERY_EXCLUSIONS.has(name)) continue;
        const kind = await source.entryKind(name);
        if (name === 'SKILL.md') {
          // Check containment for unsupported entrypoints without treating them as skills.
          if (kind === 'other') await source.kind(name);
          if (kind === 'file') {
            const matches = skills.get(source.name);
            if (matches) matches.push(source);
            else skills.set(source.name, [source]);
          }
        }
        if (kind !== 'directory') continue;

        const childPath = [...path, name];
        if (path.length === MAX_DISCOVERY_DEPTH)
          throw new Error(
            `Skill discovery depth limit ${MAX_DISCOVERY_DEPTH} exceeded at ${childPath.join('/')}; use a narrower --root`,
          );
        await depthFirstWalk(await source.directory(name), childPath);
      }
    }

    await depthFirstWalk(root, []);
    return skills;
  }

  private externalDependencies(): Promise<Record<string, unknown>> {
    return (this.manifest ??= this.readManifest());
  }

  private async readManifest(): Promise<Record<string, unknown>> {
    const path = 'external-skills.yaml';
    if ((await this.root.kind(path)) === 'missing') return {};

    const document = mapping(parseYaml(await this.root.readText(path, SOURCE_LIMIT)));
    return mapping(document.references ?? {});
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

export const SOURCE_LIMIT = 2_097_152;

const DISCOVERY_EXCLUSIONS = new Set(['.git', 'node_modules']);
const MAX_DISCOVERY_DEPTH = 8;
const MAX_DISCOVERY_ENTRIES = 10_000;
