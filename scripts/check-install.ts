import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isAuditedAuthPlatform } from '../src/auth/runtime/platform.ts';
import {
  installFakeCodex,
  seedEvaluationLogin,
  syntheticAuthEnvironment,
} from '../tests/helpers/evaluation-auth.ts';
import { reportFixture } from '../tests/helpers/fixture.ts';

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
      ['pack', '--json', '--pack-destination', temporary, '--cache', join(temporary, 'cache')],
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

  const installedEnv = {
    ...process.env,
    SKILL_EVALS_TEST_ENTRY: join(installed, 'dist', 'main.js'),
  };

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
    installedEnv,
  );
  console.log(
    'Installed CLI passed local discovery and HTTPS Git listing and evaluation fixtures.',
  );

  execute(
    process.execPath,
    ['--no-env-file', 'test', 'tests/cli.test.ts', '-t', '^Bun executable ignores'],
    process.cwd(),
    { ...process.env, SKILL_EVALS_TEST_BIN: executable },
  );

  const probe = join(prefix, 'import-contract.ts');
  writeFileSync(
    probe,
    `import assert from 'node:assert/strict';
for (const name of ['skill-evals', 'skill-evals/dist/main.js', 'skill-evals/dist/sdk-worker.js']) {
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
    // Native preflight runs before exclusive report creation, which must fail before any turn.
    const reserved = join(temporary, 'reserved.json');
    writeFileSync(reserved, 'reserved');
    for (const adapter of ['cli', 'sdk']) {
      const result = spawnSync(
        process.execPath,
        [
          '--no-env-file',
          '--no-install',
          installedEnv.SKILL_EVALS_TEST_ENTRY,
          '--root',
          root,
          '--model',
          'synthetic',
          '--adapter',
          adapter,
          '--output',
          reserved,
        ],
        { cwd: temporary, env: { ...env, PATH: temporary }, encoding: 'utf8', timeout: 30000 },
      );
      assert.ifError(result.error);
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, /EEXIST/);
      assert.equal(await Bun.file(reserved).text(), 'reserved');
      assert.equal(execute(executable, ['auth', 'status'], temporary, env).trim(), 'signed-in');
    }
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
      [
        '--no-env-file',
        'test',
        'tests/sdk-supervision.test.ts',
        '-t',
        '^(SDK |native gate |gate death )',
      ],
      process.cwd(),
      installedEnv,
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

  await checkInteractiveReplay(executable, temporary);
  console.log(
    'Installed bundled view rendered with React and the native OpenTUI dependency outside checkout.',
  );
  console.log(
    'Packed installation passed outside checkout: executable help and both fixture formats.',
  );
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

async function checkInteractiveReplay(executable: string, cwd: string): Promise<void> {
  const report = join(cwd, 'replay.json');
  writeFileSync(report, JSON.stringify(reportFixture(0)));
  const decoder = new TextDecoder();
  let output = '';
  let rendered = false;
  const child = Bun.spawn([executable, '--view', report, '--ui', 'interactive'], {
    cwd,
    env: { ...process.env, TERM: 'xterm-256color' },
    timeout: 15000,
    killSignal: 'SIGKILL',
    terminal: {
      cols: 100,
      rows: 30,
      data(terminal, bytes) {
        output += decoder.decode(bytes, { stream: true });
        if (!rendered && output.includes('No completed cases recorded')) {
          rendered = true;
          terminal.write('q');
        }
      },
    },
  });
  try {
    assert.equal(await child.exited, 0, 'Interactive replay must exit on q');
    assert.ok(rendered, 'Expected the empty report view in the terminal');
  } finally {
    child.terminal?.close();
  }
}
