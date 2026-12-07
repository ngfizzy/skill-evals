import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Inspect the TypeScript package without executing lifecycle scripts.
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
  'bunfig.toml',
  'tsconfig.json',
  'README.md',
  'LICENSE',
  'PROVENANCE.md',

  'bin/skill-evals',
  'src/main.ts',
  ...['console-io', 'dispatch', 'index'].map((name) => `src/cli/${name}.ts`),
  ...['factory', 'index'].map((name) => `src/cli/commands/${name}.ts`),
  ...['auth', 'evaluate', 'help', 'list', 'view'].flatMap((name) =>
    ['command', 'index'].map((file) => `src/cli/commands/${name}/${file}.ts`),
  ),
  ...['auth', 'evaluate', 'help', 'list', 'view'].map(
    (name) => `src/cli/commands/${name}/parser.ts`,
  ),
  ...['catalog', 'contracts', 'display', 'index', 'limits', 'parse'].map(
    (name) => `src/cli/commands/common/${name}.ts`,
  ),
  ...['evaluate', 'help', 'list', 'view'].map((name) => `src/cli/commands/${name}/flags.ts`),
  'src/cli/commands/evaluate/agent-factory.ts',
  'src/cli/commands/evaluate/evaluation-run.ts',

  'src/auth/index.ts',
  'src/auth/service.ts',
  ...['errors', 'protocol', 'types'].map((name) => `src/auth/contracts/${name}.ts`),
  ...['cleanup', 'libc', 'lock', 'store'].map((name) => `src/auth/credentials/${name}.ts`),
  ...[
    'context',
    'events',
    'guarded-auth',
    'launcher',
    'launcher-command',
    'operations',
    'platform',
    'worker',
  ].map((name) => `src/auth/runtime/${name}.ts`),

  'src/catalog/catalog.ts',
  'src/catalog/index.ts',
  'src/catalog/skill-index.ts',
  'src/catalog/with-catalog.ts',
  ...['eval-file-reader', 'evaluation-case', 'index', 'types'].map(
    (name) => `src/catalog/cases/${name}.ts`,
  ),
  ...['index', 'limits', 'paths', 'types', 'yaml'].map((name) => `src/catalog/common/${name}.ts`),
  'src/catalog/sources/index.ts',
  ...['index', 'input', 'types'].map((name) => `src/catalog/sources/common/${name}.ts`),
  'src/catalog/sources/local/index.ts',
  'src/catalog/sources/local/skill-root.ts',
  ...['command', 'index', 'process', 'skill-root', 'tree'].map(
    (name) => `src/catalog/sources/remote-git/${name}.ts`,
  ),
  ...['index', 'resolved', 'resolver'].map(
    (name) => `src/catalog/sources/root-resolution/${name}.ts`,
  ),

  'src/display/modes/interactive/app.tsx',
  'src/display/modes/interactive/ui/components/primitive/index.ts',
  ...['badge', 'count', 'footer', 'notice', 'quote', 'section-header'].map(
    (name) => `src/display/modes/interactive/ui/components/primitive/${name}.tsx`,
  ),
  'src/display/modes/interactive/ui/components/semantic/case/index.ts',
  ...['body', 'case-detail', 'case-heading', 'case-list', 'case-sections', 'response-body'].map(
    (name) => `src/display/modes/interactive/ui/components/semantic/case/${name}.tsx`,
  ),
  'src/display/modes/interactive/ui/components/semantic/verdict/index.ts',
  ...['assertion-item', 'error-verdict', 'graded-verdict', 'pending-verdict', 'verdict-body'].map(
    (name) => `src/display/modes/interactive/ui/components/semantic/verdict/${name}.tsx`,
  ),
  'src/display/modes/interactive/ui/screen/index.ts',
  'src/display/modes/interactive/ui/screen/Screen.tsx',
  'src/display/modes/interactive/ui/screen/components/index.ts',
  ...['confirm-bar', 'header', 'help-panel', 'reading-pane', 'view-boundary'].map(
    (name) => `src/display/modes/interactive/ui/screen/components/${name}.tsx`,
  ),
  'src/display/modes/interactive/contexts/theme-context.ts',
  'src/display/common/case-content/contents.ts',
  'src/display/common/case-content/index.ts',
  'src/display/common/case-content/resolver.ts',
  'src/display/common/case-content/sections.ts',
  'src/display/common/case-content/types.ts',
  'src/display/common/index.ts',
  'src/display/common/terminal/color.ts',
  'src/display/common/terminal/format.ts',
  'src/display/common/terminal/index.ts',
  'src/display/common/terminal/output.ts',
  'src/display/common/terminal/types.ts',
  'src/display/common/types.ts',
  'src/display/modes/interactive/hooks/use-anchored-case.ts',
  'src/display/modes/interactive/hooks/use-run-elapsed.ts',
  'src/display/modes/interactive/hooks/use-run-layout.ts',
  'src/display/modes/interactive/hooks/use-run-navigation.ts',
  'src/display/modes/interactive/hooks/use-section-sizes.ts',
  'src/display/modes/interactive/hooks/use-theme.ts',
  'src/display/index.ts',
  'src/display/runners/index.ts',
  'src/display/modes/interactive/index.ts',
  'src/display/modes/interactive/session.tsx',
  'src/display/modes/interactive/types.ts',
  'src/display/modes/plain/format.ts',
  'src/display/modes/plain/index.ts',
  'src/display/modes/plain/output.ts',
  'src/display/runners/modes/index.ts',
  'src/display/runners/modes/interactive.ts',
  'src/display/runners/modes/plain.ts',
  'src/display/runners/selector.ts',
  'src/display/runners/with-run-display.ts',
  'src/display/modes/interactive/view-model.ts',
  'src/display/modes/interactive/theme.ts',

  'src/evaluation/batch-runner.ts',
  'src/evaluation/common/agent.ts',
  'src/evaluation/common/protocol.ts',
  'src/evaluation/common/schemas.ts',
  'src/evaluation/helpers.ts',
  'src/evaluation/index.ts',
  ...['index', 'initializer', 'initialized-evaluation'].map(
    (name) => `src/evaluation/initialization/${name}.ts`,
  ),
  ...['helpers', 'judge', 'output-schema', 'prompt', 'types'].map(
    (name) => `src/evaluation/judge/${name}.ts`,
  ),
  ...['operator', 'prompt', 'types'].map((name) => `src/evaluation/operator/${name}.ts`),
  'src/evaluation/orchestrator.ts',
  ...['evaluation-run-preparer', 'skill-bundler'].map(
    (name) => `src/evaluation/preparation/${name}.ts`,
  ),
  ...['helpers', 'index', 'inspection', 'schema', 'types', 'writer'].map(
    (name) => `src/evaluation/report/${name}.ts`,
  ),
  ...[
    'agent-launch',
    'codex-agent',
    'codex-transport',
    'launcher',
    'process-commands',
    'protocol',
    'transport',
  ].map((name) => `src/evaluation/runtime/${name}.ts`),
  'src/evaluation/types.ts',

  ...[
    'arguments',
    'errors',
    'events',
    'login-url',
    'native-auth',
    'native-gate',
    'native-turn',
    'packaged',
    'probe',
    'sdk-bridge',
    'sdk-protocol',
    'sdk-turn',
    'sdk-worker',
    'transport',
    'version',
  ].map((name) => `src/lib/adaptors/codex/${name}.ts`),
  ...[
    'binary',
    'files',
    'index',
    'message',
    'sha256',
    'streams',
    'terminal-text',
    'text',
    'time',
    'validation',
  ].map((name) => `src/lib/common/${name}.ts`),
  ...[
    'group-platform',
    'group',
    'guardian',
    'index',
    'lines',
    'process',
    'supervisor',
    'types',
  ].map((name) => `src/lib/runtime/process/${name}.ts`),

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
  assert.doesNotMatch(content, PRIVATE_MATERIAL_PATTERN, `Private material in ${path}`);
}

console.log(
  `Pack content check passed: ${files.length} reviewed files; no reports, tests, source workspaces or credentials.`,
);
