import { validateReference, type Skill } from '../../catalog/index.ts';
import type { SkillRoot } from '../../catalog/sources/index.ts';

export interface ResolvedSkillContext {
  readonly entry: Skill;
  readonly selectedReferences?: readonly string[];
  resolveDependency(name: string): Promise<Skill>;
}

export interface SkillBundler<T> {
  bundle(input: ResolvedSkillContext): Promise<T>;
}

export class TextSkillBundler implements SkillBundler<string> {
  async bundle(context: ResolvedSkillContext): Promise<string> {
    return this.collectBundle(context.entry, context, new Set(), context.selectedReferences);
  }

  private async collectBundle(
    { root, requires }: Skill,
    context: ResolvedSkillContext,
    visited: Set<string>,
    selectedReferences?: readonly string[],
  ): Promise<string> {
    const name = root.name;
    visited.add(name);
    const parts: string[] = [];
    for (const dependency of requires) {
      if (visited.has(dependency)) {
        parts.push('');
        continue;
      }

      const skill = await context.resolveDependency(dependency);
      parts.push(await this.collectBundle(skill, context, visited));
    }

    for (const path of await this.skillFilePaths(root, selectedReferences)) {
      const content = await root.readText(path, BUNDLE_LIMIT);
      parts.push(`\n--- ${name}/${path.split('\\').join('/')} ---\n${content}`);
      if (Buffer.byteLength(parts.join('\n')) > BUNDLE_LIMIT)
        throw new Error(`Skill bundle exceeds 512 KiB: ${name}`);
    }

    return parts.join('\n');
  }

  private async skillFilePaths(
    root: SkillRoot,
    selectedReferences?: readonly string[],
  ): Promise<string[]> {
    const files = ['SKILL.md'];
    if (selectedReferences !== undefined) {
      for (const reference of selectedReferences) {
        await validateReference(root, reference);
        files.push(reference);
      }
    } else if ((await root.kind('references')) !== 'missing') {
      files.push(...(await this.referenceFiles(root, 'references')));
    }

    return files;
  }

  private async referenceFiles(
    root: SkillRoot,
    directory: string,
    seen = new Set<string>(),
    budget = { count: 0 },
  ): Promise<string[]> {
    const { identity, names } = await root.list(directory);
    if (seen.has(identity)) throw new Error(`Reference directory cycle: ${root.source(directory)}`);
    seen.add(identity);

    const result: string[] = [];
    for (const name of [...names].sort()) {
      if (++budget.count > MAX_REFERENCE_ENTRIES) throw new Error('Too many reference entries');
      const path = `${directory}/${name}`;
      const kind = await root.kind(path);
      if (kind === 'missing') throw new Error(`Missing reference entry: ${root.source(path)}`);
      if (kind === 'directory')
        result.push(...(await this.referenceFiles(root, path, seen, budget)));
      else if (name.endsWith('.md')) result.push(path);
    }

    return result.sort();
  }
}

const BUNDLE_LIMIT = 524_288;
const MAX_REFERENCE_ENTRIES = 10_000;
