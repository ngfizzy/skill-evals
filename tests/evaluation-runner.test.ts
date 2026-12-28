import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { EvaluationRunner } from '../src/evaluation/batch-runner.ts';
import type { Agent } from '../src/evaluation/common/agent.ts';
import type { PreparedCase } from '../src/evaluation/index.ts';
import { Judge } from '../src/evaluation/judge/judge.ts';
import { Operator } from '../src/evaluation/operator/operator.ts';
import { EvaluationOrchestrator } from '../src/evaluation/orchestrator.ts';
import { withSummary, type Report, type ReportCheckpoint } from '../src/evaluation/report/index.ts';

import { initializeFixtureEvaluation } from './helpers/evaluation.ts';
import {
  loadLocalCatalog,
  fakeAgent,
  jsonCase,
  reportFixture,
  skill,
  temporary,
} from './helpers/fixture.ts';

const models = {
  operator: { model: 'operator-fixture', effort: 'medium' },
  grader: { model: 'grader-fixture', effort: 'high' },
};

function createOrchestrator(adapter: Agent): EvaluationOrchestrator {
  return new EvaluationOrchestrator({
    operator: new Operator(adapter, models.operator),
    judge: new Judge(adapter, models.grader),
  });
}

async function prepareFixture(t: TestContext): Promise<PreparedCase[]> {
  const root = await temporary(t);
  await skill(root);
  const entry = (await loadLocalCatalog([root])).cases[0]!;
  const bundle = 'Skill instructions';
  const first: PreparedCase = {
    entry,
    bundle,
    contextMetadata: { context_mode: 'full', context_bytes: Buffer.byteLength(bundle) },
  };
  const second = { ...first, entry: { ...entry, id: 'second', key: 'routing/second' } };
  return [first, second];
}

test('a failed checkpoint prevents result notification and further model calls', async (t) => {
  const cases = await prepareFixture(t);
  const report = withSummary(reportFixture(2));
  const agent = fakeAgent();
  const failure = new Error('Checkpoint failed');
  let writes = 0;
  const evaluator = new EvaluationRunner({
    orchestrator: createOrchestrator(agent),
    writer: {
      async write(checkpoint) {
        writes += 1;
        assert.equal(checkpoint.summary.passed, 1);
        assert.equal(checkpoint.summary.pending, 1);
        assert.equal(checkpoint.results[0]?.context_mode, cases[0]?.contextMetadata.context_mode);
        assert.equal(checkpoint.results[0]?.context_bytes, cases[0]?.contextMetadata.context_bytes);
        throw failure;
      },
    },
    onPhase() {},
    onCaseSaved: () => assert.fail('Failed checkpoint must not notify the display'),
  });
  await assert.rejects(
    evaluator.run({
      cases,
      initialCheckpoint: report,
      signal: new AbortController().signal,
    }),
    (error: unknown) => error === failure,
  );
  assert.deepEqual(
    agent.calls.map(({ model, effort }) => ({ model, effort })),
    [models.operator, models.grader],
  );
  assert.equal(writes, 1);
});

test('the display receives each saved checkpoint and earlier snapshots stay stable', async (t) => {
  const cases = await prepareFixture(t);
  const initialCheckpoint = withSummary(reportFixture(cases.length));
  const written: ReportCheckpoint[] = [];
  const displayed: ReportCheckpoint[] = [];
  const evaluator = new EvaluationRunner({
    orchestrator: createOrchestrator(fakeAgent()),
    writer: {
      async write(checkpoint) {
        await Promise.resolve();
        written.push(checkpoint);
      },
    },
    onPhase() {},
    onCaseSaved(result, checkpoint) {
      assert.equal(checkpoint, written.at(-1));
      assert.equal(result, checkpoint.results.at(-1));
      displayed.push(checkpoint);
    },
  });
  const finalCheckpoint = await evaluator.run({
    cases,
    initialCheckpoint,
    signal: new AbortController().signal,
  });
  assert.deepEqual(
    [initialCheckpoint, ...displayed].map((report) => report.results.length),
    [0, 1, 2],
  );
  assert.deepEqual(
    [initialCheckpoint, ...displayed].map((report) => report.summary.pending),
    [2, 1, 0],
  );
  assert.equal(displayed[1]?.finished_at, undefined);
  assert.ok(finalCheckpoint.finished_at);
  assert.equal(finalCheckpoint, written.at(-1));
});

test('interruption preserves completed results and pending count in a valid atomic report', async (t) => {
  const root = await temporary(t);
  const doc = jsonCase();
  doc.evals.push({ ...doc.evals[0], id: 'second' }, { ...doc.evals[0], id: 'third' });
  await skill(root, 'routing', doc);
  const controller = new AbortController(),
    agent = fakeAgent();
  const originalCall = agent.call.bind(agent);
  agent.call = async function (prompt, request) {
    const response = await originalCall(prompt, request);
    if (this.calls.length === 2) controller.abort();
    return response;
  };
  const output = join(root, 'partial.json');
  const evaluation = await initializeFixtureEvaluation(root, agent, { output }, controller.signal);
  await evaluation.run({ onPhase() {}, onCaseSaved() {} });
  const report = JSON.parse(await readFile(output, 'utf8')) as Report;
  assert.equal(report.results.length, 1);
  assert.equal(report.results[0]!.status, 'passed');
  assert.equal(report.summary!.pending, 2);
  assert.equal(report.interrupted, true);
  assert.equal(report.finished_at, undefined);
});

test('per-case focused context, explicit reasoning efforts and legacy fallback reach agent and report', async (t) => {
  const root = await temporary(t),
    doc = jsonCase();
  doc.evals[0].references = [];
  doc.evals.push({ ...jsonCase('second').evals[0] });
  const path = await skill(root, 'routing', doc);
  await writeFile(join(path, 'SKILL.md'), '# Routing\nKeep it concise. Exemple : résumé.\n');
  const agent = fakeAgent(),
    output = join(root, 'report.json');
  const evaluation = await initializeFixtureEvaluation(root, agent, {
    context: 'focused',
    effort: 'high',
    judgeEffort: 'medium',
    output,
  });
  await evaluation.run({ onPhase() {}, onCaseSaved() {} });
  const report = JSON.parse(await readFile(output, 'utf8')) as Report;
  assert.equal(report.context, 'focused');
  assert.equal(report.reasoning_effort, 'high');
  assert.equal(report.judge_reasoning_effort, 'medium');
  assert.deepEqual(
    report.results.map((r) => r.context_mode),
    ['focused', 'full-fallback'],
  );
  for (const result of report.results) {
    assert.ok(result.skill_instructions);
    assert.equal(result.context_bytes, Buffer.byteLength(result.skill_instructions));
  }
  assert.deepEqual(
    agent.calls.map((call) => call.effort),
    ['high', 'medium', 'high', 'medium'],
  );
});

test('grader receives the candidate bundle with dependencies and only the references selected for each case', async (t) => {
  const root = await temporary(t),
    doc = jsonCase();
  doc.evals[0].references = ['references/selected.md'];
  doc.evals.push({ ...jsonCase('second').evals[0], references: [] });
  const path = await skill(root, 'routing', doc);
  await skill(root, 'dependency', { ...jsonCase(), skill_name: 'dependency' });
  await writeFile(join(root, 'external-skills.yaml'), 'references:\n  routing: [dependency]\n');
  await mkdir(join(path, 'references'));
  await writeFile(join(path, 'references/selected.md'), 'SELECTED_REFERENCE');
  await writeFile(join(path, 'references/omitted.md'), 'OMITTED_REFERENCE');
  const agent = fakeAgent(),
    output = join(root, 'report.json');
  const evaluation = await initializeFixtureEvaluation(root, agent, {
    selection: { skills: ['routing'], cases: [] },
    context: 'focused',
    output,
  });
  await evaluation.run({ onPhase() {}, onCaseSaved() {} });
  const report = JSON.parse(await readFile(output, 'utf8')) as Report;
  assert.equal(report.evaluation_protocol, 'response-decisions-v4');
  assert.equal(agent.calls.length, 4);
  for (let i = 0; i < 2; i++) {
    const candidate = agent.calls[i * 2]!.prompt;
    const grader = JSON.parse(agent.calls[i * 2 + 1]!.prompt.split('EVALUATION DATA:\n')[1]!) as {
      skill_instructions: string;
      criteria: unknown;
    };
    assert.ok(
      candidate.includes(`SKILL INSTRUCTIONS:\n${grader.skill_instructions}\n\nSCENARIO:\n`),
    );
    assert.match(grader.skill_instructions, /--- dependency\/SKILL.md ---/);
    assert.match(grader.skill_instructions, /--- routing\/SKILL.md ---/);
    assert.equal(grader.skill_instructions.includes('SELECTED_REFERENCE'), i === 0);
    assert.doesNotMatch(candidate, /OMITTED_REFERENCE/);
    assert.doesNotMatch(grader.skill_instructions, /OMITTED_REFERENCE/);
    assert.deepEqual(grader.criteria, report.results[i]!.criteria);
  }
});
