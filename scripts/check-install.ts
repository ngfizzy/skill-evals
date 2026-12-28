import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isAuditedAuthPlatform } from '../src/auth/runtime/platform.ts';
import {
  installFakeCodex,
  seedEvaluationLogin,
  syntheticAuthEnvironment,
} from '../tests/helpers/evaluation-auth.ts';

const temporary = mkdtempSync(join(tmpdir(), 'skill-evals-install-'));
const execute = (command: string, args: string[], cwd: string, env = process.env): string => {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', timeout: 120000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return result.stdout;
};
try {
  const packed = JSON.parse(
    execute(
      'npm',
      [
        'pack',
        '--ignore-scripts',
        '--json',
        '--pack-destination',
        temporary,
        '--cache',
        join(temporary, 'cache'),
      ],
      process.cwd(),
    ),
  ) as [{ filename: string }];

  const prefix = join(temporary, 'installed package');
  execute(
    'npm',
    [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--prefix',
      prefix,
      '--cache',
      join(temporary, 'cache'),
      join(temporary, packed[0].filename),
    ],
    temporary,
  );

  const executable = join(prefix, 'node_modules', '.bin', 'skill-evals');
  const installed = join(prefix, 'node_modules', 'skill-evals');

  assert.match(execute(executable, ['--help'], temporary), /Usage: skill-evals/);
  assert.match(execute(executable, ['auth', '--help'], temporary), /login\|status\|logout/);

  const root = join(installed, 'examples', 'basic');
  const checkoutRoot = join(process.cwd(), 'examples', 'basic');
  const list =
    'caution/proposed-review\tproposed-review\n' +
    'routing/behavior-1\tRoute a documentation typo\n2 case(s); no agent calls.\n';
  const filtered = 'routing/behavior-1\tRoute a documentation typo\n1 case(s); no agent calls.\n';

  for (const fixture of [root, checkoutRoot]) {
    const args = ['--root', fixture, '--list'];
    assert.equal(execute(executable, args, temporary), list);
    assert.equal(execute(executable, [...args, '--limit', '1'], temporary), list);
    assert.equal(execute(executable, [...args, '--skill', 'routing'], temporary), filtered);
    assert.equal(
      execute(
        executable,
        [...args, '--skill', 'routing', '--case', 'routing/behavior-1'],
        temporary,
      ),
      filtered,
    );
  }

  const scoped = execute(
    executable,
    ['--root', root, '--load-skill', 'routing', '--list'],
    temporary,
  );
  assert.match(scoped, /routing\/behavior-1/);
  assert.doesNotMatch(scoped, /caution\/proposed-review/);

  execute(
    process.execPath,
    ['--no-env-file', 'test', 'tests/discovery-cli.test.ts', 'tests/git-cli.test.ts'],
    process.cwd(),
    { ...process.env, SKILL_EVALS_TEST_ENTRY: join(installed, 'src', 'main.ts') },
  );
  console.log(
    'Installed CLI passed local discovery and HTTPS Git listing and evaluation fixtures.',
  );

  const { writeFileSync } = await import('node:fs');
  const probe = join(prefix, 'import-contract.ts');
  writeFileSync(
    probe,
    `import assert from 'node:assert/strict';
for (const name of ['skill-evals', 'skill-evals/src/catalog/index.ts', 'skill-evals/src/evaluation/runtime/codex-agent.ts']) {
  await assert.rejects(import(name), (error: unknown) => error instanceof Error &&
    'code' in error && ['ERR_PACKAGE_PATH_NOT_EXPORTED', 'ERR_MODULE_NOT_FOUND'].includes(String(error.code)));
}
`,
  );
  execute(process.execPath, [probe], temporary);
  console.log('Installed package import boundary passed: root and deep imports rejected.');

  if (isAuditedAuthPlatform()) {
    const data = join(temporary, 'auth-fixture');
    const env = { ...process.env, ...syntheticAuthEnvironment(data) };

    assert.equal(execute(executable, ['auth', 'status'], temporary, env).trim(), 'signed-out');

    const missingReport = join(temporary, 'missing-login.json');
    const missingLogin = spawnSync(
      executable,
      ['--root', root, '--model', 'synthetic', '--output', missingReport],
      { cwd: temporary, env, encoding: 'utf8', timeout: 120000 },
    );
    assert.ifError(missingLogin.error);
    assert.equal(missingLogin.status, 2, missingLogin.stderr);
    assert.match(missingLogin.stderr, /skill-evals auth login/);
    assert.equal(await Bun.file(missingReport).exists(), false);

    const credentials = await seedEvaluationLogin(data);
    writeFileSync(
      probe,
      `import assert from 'node:assert/strict';
const {CodexAgent} = await import(${JSON.stringify(join(installed, 'src/evaluation/runtime/codex-agent.ts'))});
const {AuthStore} = await import(${JSON.stringify(join(installed, 'src/auth/credentials/store.ts'))});
const {CredentialLock} = await import(${JSON.stringify(join(installed, 'src/auth/credentials/lock.ts'))});
const {location: store} = await AuthStore.resolve();
process.env.PATH = ${JSON.stringify(temporary)};
for (const adapter of ['cli', 'sdk'] as const) {
  const agent = new CodexAgent(undefined, 20, adapter);
  await agent.preflight();
  assert.equal(agent.version, 'codex-cli 0.165.0');
  const lease = await CredentialLock.acquire(store, undefined, 1000);
  await lease.release();
}
`,
    );
    execute(process.execPath, ['--no-env-file', '--no-install', probe], temporary, env);
    console.log('Installed native Codex and SDK preflight passed and released their leases.');

    const fake = await installFakeCodex(join(temporary, 'fake-native'));
    for (const adapter of ['cli', 'sdk']) {
      const output = join(temporary, adapter + '.json');
      const result = execute(
        executable,
        [
          '--root',
          root,
          '--case',
          'routing/behavior-1',
          '--adapter',
          adapter,
          '--model',
          'synthetic',
          '--ui',
          'plain',
          '--codex',
          fake,
          '--output',
          output,
        ],
        temporary,
        env,
      );
      assert.match(result, /PASSED routing\/behavior-1/);
      const replay = execute(executable, ['--view', output, '--ui', 'plain'], temporary, {
        ...env,
        XDG_DATA_HOME: join(temporary, 'unused-login'),
      });
      assert.match(replay, /PASSED routing\/behavior-1/);
    }
    console.log('Installed CLI and SDK ran both synthetic roles and replayed reports offline.');

    execute(
      process.execPath,
      ['--no-env-file', 'test', 'tests/sdk-supervision.test.ts', '-t', '^SDK cancel:'],
      process.cwd(),
      { ...process.env, SKILL_EVALS_TEST_ENTRY: join(installed, 'src', 'main.ts') },
    );
    console.log(
      'Installed SDK interruption preserved a partial report and stopped native descendants.',
    );

    assert.equal(execute(executable, ['auth', 'status'], temporary, env).trim(), 'signed-in');
    assert.equal(execute(executable, ['auth', 'logout'], temporary, env).trim(), 'signed-out');
    assert.equal(await Bun.file(credentials).exists(), false);

    console.log('Installed CLI auth status and logout passed using a separate synthetic store.');
  } else {
    console.log('Installed auth smoke skipped outside the audited platform matrix.');
  }

  writeFileSync(
    probe,
    `import assert from 'node:assert/strict';
import {act, createElement} from 'react';
import {createRoot} from '@opentui/react';
import {createTestRenderer} from '@opentui/core/testing';
const {App} = await import(${JSON.stringify(join(installed, 'src', 'display', 'modes', 'interactive', 'app.tsx'))});
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const setup = await createTestRenderer({width: 80, height: 24});
const root = createRoot(setup.renderer);
try {
  await act(async () => root.render(createElement(App, {
    snapshot: {report: {results: [], selected_cases: 0, model: 'fixture', judge_model: 'fixture',
      summary: {passed: 0, failed: 0, errors: 0, pending: 0, assertion_score: null}},
      entries: [], path: 'synthetic.json', finished: true},
    options: {color: 'never', progress: 'none'}, onExit() {}, onFailure: assert.fail,
  })));
  await setup.flush();
  assert.match(setup.captureCharFrame(), /No completed cases recorded/);
} finally { await act(async () => root.unmount()); await setup.dispose(); }
`,
  );
  execute(process.execPath, [probe], temporary);
  console.log(
    'Installed TSX view rendered with React and the native OpenTUI dependency outside checkout.',
  );
  console.log(
    'Packed installation passed outside checkout: executable help and both fixture formats.',
  );
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
