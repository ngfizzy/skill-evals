import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CliDispatcher } from '../src/cli/dispatch.ts';
import { resultSections } from '../src/display/common/case-content/index.ts';
import type { Assertion, CaseResult } from '../src/evaluation/index.ts';
import { candidatePrompt } from '../src/evaluation/operator/prompt.ts';
import { readReport, type Report } from '../src/evaluation/report/index.ts';

import { temporary, skill, fakeAgent } from './helpers/fixture.ts';

test('plain runs and saved inspection retain passing responses/reasons without dumping the skill; full input is opt-in', async (t) => {
  const root = await temporary(t);
  await skill(root);
  const output = join(root, 'run.json'),
    lines: string[] = [];
  const agent = fakeAgent();
  const startup: string[] = [];
  agent.preflight = async () => {
    assert.equal(await Bun.file(output).exists(), false);
    startup.push('preflight');
  };
  let reportAtDisplay: Report | undefined;
  assert.equal(
    await new CliDispatcher(
      {
        out: (line) => {
          if (line.startsWith('skill-evals ·')) {
            const checkpoint: Report = JSON.parse(readFileSync(output, 'utf8'));
            assert.equal(checkpoint.results.length, 0);
            assert.equal(checkpoint.selected_cases, 1);
            assert.equal(agent.calls.length, 0);
            startup.push('display');
          }
          if (line.startsWith('PASSED '))
            reportAtDisplay = JSON.parse(readFileSync(output, 'utf8'));
          lines.push(line);
        },
        err: assert.fail,
      },
      () => agent,
    ).execute(['--root', root, '--model', 'fixture', '--output', output]),
    0,
  );
  assert.deepEqual(startup, ['preflight', 'display']);
  assert.equal(reportAtDisplay?.results[0]?.status, 'passed', 'save the case before displaying it');
  const bytes = await readFile(output, 'utf8');
  const report = await readReport(output),
    result = report.results[0]!;
  assert.equal(result.candidate_input, candidatePrompt(result, result.skill_instructions!));
  assert.equal(result.candidate_input, agent.calls[0]!.prompt);
  assert.ok(lines.join('\n').includes(result.response!));
  assert.ok(lines.join('\n').includes(result.assertions![0]!.reason));
  assert.ok(!lines.join('\n').includes('SKILL INSTRUCTIONS:'));

  const inspect = new CliDispatcher(
    {
      out: (line) => lines.push(line),
      err: assert.fail,
    },
    () => assert.fail('Inspection must not initialize an agent'),
  );
  for (const full of [false, true]) {
    lines.length = 0;
    assert.equal(
      await inspect.execute(['--view', output, '--ui', 'plain', ...(full ? ['--full-input'] : [])]),
      0,
    );
    assert.equal(lines.join('\n').includes('SKILL INSTRUCTIONS:'), full);
    assert.ok(lines.join('\n').includes(result.assertions![0]!.reason));
  }
  assert.equal(await readFile(output, 'utf8'), bytes, 'Inspection must never rewrite the report');
  const {
    skill_instructions: _skill,
    candidate_input: _input,
    context_mode: _mode,
    context_bytes: _bytes,
    ...legacyResult
  } = result;
  const legacyBytes = JSON.stringify({
    ...report,
    evaluation_protocol: 'response-decisions-v3',
    results: [legacyResult],
    summary: { passed: 999 },
    exporter: 'legacy fixture',
  });
  await writeFile(output, legacyBytes);
  const legacy = await readReport(output);
  assert.equal(legacy.evaluation_protocol, 'response-decisions-v3');
  assert.equal(legacy.summary.passed, 1);
  assert.equal(legacy.results[0]?.candidate_input, undefined);
  assert.deepEqual(legacy.results[0]?.assertions, result.assertions);

  lines.length = 0;
  assert.equal(await inspect.execute(['--view', output, '--ui', 'plain']), 0);
  assert.ok(lines.join('\n').includes(legacy.results[0]!.assertions![0]!.reason));
  assert.equal(await readFile(output, 'utf8'), legacyBytes);
  const section = resultSections(legacy.results[0]!, legacy.results[0]!).find(
    (item) => item.id === 'skill',
  )!;
  assert.match(section.text, /not stored separately/);
  assert.equal(section.collapsed, true);
});

test('inspection rejects malformed/tampered reports and explicit interactive mode fails before agent calls without TTY', async (t) => {
  const root = await temporary(t);
  await skill(root);
  const output = join(root, 'run.json');
  assert.equal(
    await new CliDispatcher(
      {
        out: () => {},
        err: assert.fail,
      },
      () => fakeAgent(),
    ).execute(['--root', root, '--model', 'fixture', '--output', output]),
    0,
  );
  type EditableResult = Omit<CaseResult, 'assertions'> & { assertions?: Assertion[] };
  const valid: { results: EditableResult[] } = JSON.parse(await readFile(output, 'utf8'));
  for (const alter of [
    (value: typeof valid) => {
      value.results[0]!.skill_instructions = 'tampered';
    },
    (value: typeof valid) => {
      value.results[0]!.status = 'error';
    },
    (value: typeof valid) => {
      value.results[0]!.score = 0;
    },
    (value: typeof valid) => {
      value.results[0]!.assertions![0]!.reason = 42 as unknown as string;
    },
    (value: typeof valid) => {
      value.results[0]!.assertions![0]!.evidence = 'Fabricated quote';
    },
    (value: typeof valid) => {
      value.results[0]!.assertions![0]!.evidence_ids = ['line-999'];
    },
    (value: typeof valid) => {
      value.results[0]!.assertions![0]!.evidence_ids = ['line-1', 'line-1'];
    },
    (value: typeof valid) => {
      value.results[0]!.assertions![0]!.evidence_ids = [];
      value.results[0]!.assertions![0]!.evidence = '';
    },
    (value: typeof valid) => {
      value.results.push(value.results[0]!);
    },
  ]) {
    const broken = structuredClone(valid);
    alter(broken);
    await writeFile(output, JSON.stringify(broken));
    await assert.rejects(readReport(output));
  }
  const rejectedOutput = join(root, 'rejected.json');
  const liveArgs = [
    '--root',
    root,
    '--model',
    'fixture',
    '--ui',
    'interactive',
    '--output',
    rejectedOutput,
  ];
  for (const [args, expectedError] of [
    [[...liveArgs, '--case', 'missing'], /Unknown skills or cases/],
    [liveArgs, /Interactive UI requires TTY/],
    [['--view', output, '--list'], /Unknown option '--list'/],
  ] as const) {
    const errors: string[] = [];
    assert.equal(
      await new CliDispatcher(
        {
          out: () => {},
          err: (text) => errors.push(text),
        },
        () => assert.fail('No agent calls allowed'),
      ).execute([...args]),
      2,
    );
    assert.equal(errors.length, 1);
    assert.match(errors[0]!, expectedError);
  }
  assert.equal(await Bun.file(rejectedOutput).exists(), false);
  await assert.rejects(readReport(root), /regular JSON file/);
});
