import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { temporary } from './helpers/fixture.ts';

test('build discovers entry points and retires only its own obsolete bundles', async (t) => {
  const root = await temporary(t);
  const entries = join(root, 'src/entrypoints');
  await mkdir(entries, { recursive: true });
  await mkdir(join(root, 'scripts'));
  await copyFile('scripts/build.ts', join(root, 'scripts/build.ts'));
  await writeFile(join(entries, 'main.ts'), "console.log('cli')");
  await writeFile(join(root, 'src/message.ts'), "export const message = 'ready'");
  await writeFile(
    join(entries, 'task.ts'),
    "import { message } from '../message.ts'; console.log(message)",
  );

  const run = (file: string) =>
    spawnSync(process.execPath, ['--no-env-file', '--no-install', file], {
      cwd: root,
      encoding: 'utf8',
      timeout: 5000,
    });
  const first = run('scripts/build.ts');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(run('dist/task.js').stdout.trim(), 'ready');

  await writeFile(join(root, 'dist/unrelated.js'), 'unrelated');
  await rm(join(entries, 'task.ts'));
  const rebuilt = run('scripts/build.ts');
  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  assert.deepEqual((await readdir(join(root, 'dist'))).sort(), ['main.js', 'unrelated.js']);
});
