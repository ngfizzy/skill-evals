import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build } from './build.ts';

// npm prepack invokes this check. Disable lifecycle scripts for the nested inspection.
const bundles = await build();
for (const file of bundles) assert.match(file, /^dist\/[\w-]+\.js$/, 'Unexpected build output');
const cache = mkdtempSync(join(tmpdir(), 'skill-evals-pack-cache-'));
let result;

try {
  result = spawnSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json', '--cache', cache], {
    encoding: 'utf8',
  });
} finally {
  rmSync(cache, { recursive: true, force: true });
}

assert.equal(result.status, 0, result.stderr);
const files = (JSON.parse(result.stdout) as { files: { path: string }[] }[])[0]!.files
  .map((entry) => entry.path)
  .sort();

const expected = [
  'package.json',
  'README.md',
  'LICENSE',
  'PROVENANCE.md',
  'bin/skill-evals',
  ...bundles,
  ...['cases', 'reports', 'adapter'].map((name) => `docs/${name}.md`),

  'examples/basic/external-skills.yaml',
  'examples/basic/skills/routing/SKILL.md',
  'examples/basic/skills/routing/eval.yaml',
  'examples/basic/skills/routing/references/routes.md',
  'examples/basic/skills/caution/SKILL.md',
  'examples/basic/skills/caution/evals/evals.json',
].sort();

assert.deepEqual(files, expected, 'Tarball content must match the reviewed allowlist exactly');

const PRIVATE_MATERIAL_PATTERN =
  /\/Users\/|Documents\/Codex|BEGIN (?:RSA |OPENSSH )?PRIVATE KEY|sk-(?:proj-)?[A-Za-z0-9_-]{24,}/;

for (const path of files) {
  const content = readFileSync(path, 'utf8');
  assert.ok(!PRIVATE_MATERIAL_PATTERN.test(content), `Private material in ${path}`);
}

console.error(
  `Pack content check passed: ${files.length} files including ${bundles.length} Bun outputs; no reports, tests, source workspaces or credentials.`,
);
