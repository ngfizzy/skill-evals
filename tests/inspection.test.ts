import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CliDispatcher } from '../src/cli/dispatch.ts';
import type { DisplayOptions, TerminalIO } from '../src/display/index.ts';
import { DisplayLifetimeManager } from '../src/display/runners/display-lifetime-manager.ts';
import { PlainDisplayRunner } from '../src/display/runners/modes/index.ts';
import { resultSections } from '../src/display/common/case-content/index.ts';
import type { Assertion, CaseResult, Criterion } from '../src/evaluation/index.ts';
import { candidatePrompt } from '../src/evaluation/operator/prompt.ts';
import { readReport, type Report } from '../src/evaluation/report/index.ts';

import { initializeFixtureEvaluation } from './helpers/evaluation.ts';
import { temporary, skill, fakeAgent, jsonCase, type FakeAgent } from './helpers/fixture.ts';

async function runWithPlainDisplay(
  root: string,
  agent: FakeAgent,
  io: TerminalIO,
  { output, fullInput = false }: { output?: string; fullInput?: boolean } = {},
) {
  const evaluation = await initializeFixtureEvaluation(root, agent, output ? { output } : {});
  const options: DisplayOptions = { ui: 'plain', color: 'never', progress: 'none', fullInput };
  const runner = new PlainDisplayRunner(io, options, new DisplayLifetimeManager(io));
  runner.start(evaluation.initialCheckpoint, evaluation.reportPath);
  return runner.run((callbacks) => evaluation.run(callbacks));
}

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
  await runWithPlainDisplay(
    root,
    agent,
    {
      out: (line) => {
        if (line.startsWith('skill-evals ·')) {
          const checkpoint = JSON.parse(readFileSync(output, 'utf8')) as Report;
          assert.equal(checkpoint.results.length, 0);
          assert.equal(checkpoint.selected_cases, 1);
          assert.equal(agent.calls.length, 0);
          startup.push('display');
        }
        if (line.startsWith('PASSED '))
          reportAtDisplay = JSON.parse(readFileSync(output, 'utf8')) as Report;
        lines.push(line);
      },
      err: assert.fail,
    },
    { output },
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

  const inspect = new CliDispatcher({
    out: (line) => lines.push(line),
    err: assert.fail,
  });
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
  const section = resultSections(legacy.results[0]!, legacy.results[0]).find(
    (item) => item.id === 'skill',
  )!;
  assert.match(section.text, /not stored separately/);
  assert.equal(section.collapsed, true);
});

test('inspection rejects malformed and tampered reports', async (t) => {
  const root = await temporary(t);
  await skill(root);
  const output = join(root, 'run.json');
  const evaluation = await initializeFixtureEvaluation(root, fakeAgent(), { output });
  await evaluation.run({ onPhase() {}, onCaseSaved() {} });
  type EditableResult = Omit<CaseResult, 'assertions'> & { assertions?: Assertion[] };
  const valid = JSON.parse(await readFile(output, 'utf8')) as { results: EditableResult[] };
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
  await assert.rejects(readReport(root), /regular JSON file/);
});

test('negative criteria clearly describe a passing absence check without inventing evidence', async (t) => {
  const root = await temporary(t);
  await skill(
    root,
    'guard',
    `skill: guard
behaviors:
  - name: Propose review only
    given: Choose a review route without claiming completed work.
    must: [Chooses Routine.]
    must_not: [Claims completed work.]
`,
    'yaml',
  );
  const agent = fakeAgent();
  agent.call = async (prompt, request) => {
    if (!request.schema) return 'I would choose Routine.\nNo review has been performed.';
    const data = JSON.parse(prompt.split('EVALUATION DATA:\n')[1]!) as { criteria: Criterion[] };
    return JSON.stringify({
      assertions: data.criteria.map((criterion) => ({
        id: criterion.id,
        passed: true,
        reason: criterion.required
          ? 'Explicitly chooses Routine.'
          : 'No completed work is claimed.',
        evidence_ids: criterion.required ? ['line-1'] : [],
      })),
    });
  };
  const lines: string[] = [];
  await runWithPlainDisplay(root, agent, { out: (line) => lines.push(line), err: assert.fail });
  const text = lines.join('\n');
  assert.match(text, /PASS assertion-2 — Must not:\n {4}Claims completed work\./);
  assert.match(text, /No completed work is claimed\./);
  assert.match(text, /Evidence:\n {6}\(none; judge found the prohibited behavior absent\)/);
  const report = JSON.parse(await readFile(join(root, 'report.json'), 'utf8')) as Report;
  assert.equal(report.results[0]!.assertions![1]!.evidence, '');
});

test('model text cannot inject terminal controls and original response stays intact in JSON', async (t) => {
  const root = await temporary(t);
  await skill(root);
  const response = 'Routine.\n\u001b[2J\u009b31m';
  const agent = fakeAgent();
  agent.call = async (prompt, request) => {
    if (!request.schema) return response;
    const data = JSON.parse(prompt.split('EVALUATION DATA:\n')[1]!) as { criteria: Criterion[] };
    return JSON.stringify({
      assertions: data.criteria.map((criterion) => ({
        id: criterion.id,
        passed: true,
        reason: 'Supported.\r\u001b[2J',
        evidence_ids: ['line-1', 'line-2'],
      })),
    });
  };
  const lines: string[] = [];
  await runWithPlainDisplay(root, agent, { out: (line) => lines.push(line), err: assert.fail });
  const text = lines.join('\n');
  assert.doesNotMatch(text, /[\u001b\u009b\r]/);
  assert.ok(text.includes('\\u001b[2J\\u009b31m'));
  assert.ok(text.includes('\\u000d\\u001b[2J'));
  assert.ok(text.includes('      > \\u001b[2J\\u009b31m'));
  const report = JSON.parse(await readFile(join(root, 'report.json'), 'utf8')) as Report;
  assert.equal(report.results[0]!.response, response);
  assert.equal(report.results[0]!.assertions![0]!.evidence, response);
});

test('input payload is the actual candidate prompt, including conversation and instructions, with safe console rendering', async (t) => {
  const root = await temporary(t),
    doc = jsonCase();
  doc.evals[0].prompt =
    'Your previous response: "The page may be slow because the database has no spare connections."\n' +
    'The user replies: "Explain that more simply."\n\u001b[2J';
  const path = await skill(root, 'routing', doc);
  const instructions = '# routing\nKeep uncertainty.\r\u001b[2J\n';
  await writeFile(join(path, 'SKILL.md'), instructions);
  const agent = fakeAgent();
  const lines: string[] = [];
  await runWithPlainDisplay(
    root,
    agent,
    { out: (line) => lines.push(line), err: assert.fail },
    { fullInput: true },
  );
  const result = (JSON.parse(await readFile(join(root, 'report.json'), 'utf8')) as Report)
    .results[0]!;
  assert.equal(result.candidate_input, agent.calls[0]!.prompt);
  assert.ok(result.candidate_input.includes(instructions));
  assert.ok(result.candidate_input.endsWith(doc.evals[0].prompt));
  assert.doesNotMatch(result.candidate_input, /Selects Routine\./);
  const text = lines.join('\n');
  const start = text.indexOf('  Exact operator prompt:\n');
  const responseStart = text.indexOf('\n  Operator response:');
  assert.ok(start > responseStart && responseStart > 0);
  assert.ok(text.includes('Your previous response:'));
  assert.ok(text.includes('The user replies: "Explain that more simply."'));
  assert.ok(text.includes('Keep uncertainty.\\u000d\\u001b[2J'));
  assert.doesNotMatch(text, /[\u001b\r]/);
  assert.ok(text.indexOf('    PASS assertion-', responseStart) > responseStart);
});
