import { parseDocument } from 'yaml';

import type { SkillRoot } from './sources/index.ts';

export function parseYaml(content: string): unknown {
  const document = parseDocument(content, { schema: 'core', uniqueKeys: true });
  if (document.errors.length || document.warnings.length) {
    throw new Error(
      `Invalid YAML: ${[...document.errors, ...document.warnings].map((error) => error.message).join('; ')}`,
    );
  }

  return document.toJS({ maxAliasCount: 0 });
}

export async function referenceFiles(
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
    if (++budget.count > 10_000) throw new Error('Too many reference entries');
    const path = `${directory}/${name}`;
    const kind = await root.kind(path);
    if (kind === 'missing') throw new Error(`Missing reference entry: ${root.source(path)}`);
    if (kind === 'directory') result.push(...(await referenceFiles(root, path, seen, budget)));
    else if (name.endsWith('.md')) result.push(path);
  }

  return result.sort();
}

export async function validateReference(root: SkillRoot, reference: string): Promise<void> {
  if (
    !MARKDOWN_REFERENCE_PATH_PATTERN.test(reference) ||
    reference.includes('\\') ||
    reference.split('/').some((part) => part === '..' || part === '.' || part === '')
  ) {
    throw new Error(`Invalid reference path: ${reference}`);
  }

  if ((await root.kind(reference)) !== 'file')
    throw new Error(`Reference must be a regular file: ${reference}`);
}

export function validateSkillName(name: string): void {
  if (
    !name.trim() ||
    name === '.' ||
    name === '..' ||
    SKILL_NAME_SEPARATOR_OR_CONTROL_PATTERN.test(name)
  )
    throw new Error('Skill names must be single directory components');
}

export const SOURCE_LIMIT = 2_097_152;

const MARKDOWN_REFERENCE_PATH_PATTERN = /^references\/.+\.md$/;
const SKILL_NAME_SEPARATOR_OR_CONTROL_PATTERN = /[/\\\x00-\x1f\x7f]/;
