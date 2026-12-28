import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';

import { jsonCase, skill, temporary, yamlCase } from './helpers/fixture.ts';

const cli = resolve(process.env.SKILL_EVALS_TEST_ENTRY ?? 'src/entrypoints/main.ts');

test('one local root lists direct, flat, and grouped skills and supports scoped loading', async (t) => {
  const root = await temporary(t);
  const baseline = await skill(
    root,
    'baseline',
    { ...jsonCase(), skill_name: 'baseline' },
    'json',
    '',
  );
  const flat = await skill(root, 'flat-skill', { ...jsonCase(), skill_name: 'flat-skill' });
  await skill(
    root,
    'nested-skill',
    { ...jsonCase(), skill_name: 'nested-skill' },
    'json',
    'skills/engineering',
  );

  const summary = (count: number) => `${count} case(s); no agent calls.`;
  const line = (name: string) => `${name}/small\tsmall`;
  assert.equal(
    list(root),
    [line('baseline'), line('flat-skill'), line('nested-skill'), summary(3), ''].join('\n'),
  );
  assert.equal(list(baseline), [line('baseline'), summary(1), ''].join('\n'));

  await writeFile(join(flat, 'evals', 'evals.json'), 'malformed');
  assert.equal(
    list(root, ['--load-skill', 'nested-skill']),
    [line('nested-skill'), summary(1), ''].join('\n'),
  );
});

test('a local depth-eight skill lists and a depth-nine directory prevents output', async (t) => {
  const root = await temporary(t);
  await skill(root, 'negative', yamlCase, 'yaml', 'a/b/c/d/e/f/g');
  assert.match(list(root), /^negative\/behavior-1\t/);

  await skill(root, 'routing', jsonCase(), 'json', 'a/b/c/d/e/f/g/h');
  const result = invoke(root, ['--load-skill', 'negative']);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.equal(
    result.stderr.trim(),
    'Skill eval error: Skill discovery depth limit 8 exceeded at a/b/c/d/e/f/g/h/routing; use a narrower --root',
  );
});

function list(root: string, args?: string[]): string {
  const result = invoke(root, args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function invoke(root: string, args: string[] = []) {
  const result = spawnSync(
    process.execPath,
    ['--no-env-file', '--no-install', cli, '--root', root, '--list', ...args],
    { cwd: root, encoding: 'utf8', timeout: 10000 },
  );
  assert.ifError(result.error);
  return result;
}
