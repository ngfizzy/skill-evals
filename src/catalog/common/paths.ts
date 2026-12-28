import type { SkillRoot } from '../sources/index.ts';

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

const MARKDOWN_REFERENCE_PATH_PATTERN = /^references\/.+\.md$/;
const SKILL_NAME_SEPARATOR_OR_CONTROL_PATTERN = /[/\\\x00-\x1f\x7f]/;
