import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { Catalog, withCatalog } from '../src/catalog/index.ts';
import type { SkillRoot } from '../src/catalog/sources/index.ts';
import { TextSkillBundler } from '../src/evaluation/preparation/skill-bundler.ts';
import { readBounded } from '../src/lib/common/files.ts';

import { loadLocalCatalog, temporary, skill, jsonCase, yamlCase } from './helpers/fixture.ts';

const options = { skills: [], cases: [] };
const textBundler = new TextSkillBundler();

async function bundleSkill(
  catalog: Catalog,
  name: string,
  references?: readonly string[],
): Promise<string> {
  return textBundler.bundle({
    entry: await catalog.resolveSkill(name),
    ...(references === undefined ? {} : { selectedReferences: references }),
    resolveDependency: (dependency) => catalog.resolveSkill(dependency),
  });
}

test('both formats preserve IDs, polarity, hashes, filters and candidate/rubric separation', async (t) => {
  const root = await temporary(t);
  const path = await skill(root);
  await skill(root, 'negative', yamlCase, 'yaml');
  await mkdir(join(path, 'references'));
  await writeFile(join(path, 'references', 'route.md'), 'Reference instruction.');

  await withCatalog(
    { roots: [root] },
    new AbortController().signal,
    async (catalog, gitSources) => {
      assert.deepEqual(gitSources, []);
      assert.equal(catalog.cases.length, 2);
      const entry = catalog.cases.find((entry) => entry.skill === 'routing');
      assert.ok(entry);
      assert.equal(Object.hasOwn(entry, 'references'), false);
      assert.equal(
        entry.source_sha256,
        createHash('sha256').update(JSON.stringify(jsonCase())).digest('hex'),
      );
      assert.equal(entry.criteria.length, 2);
      assert.equal(catalog.cases[0]!.criteria[1]!.required, false);

      const bundle = await bundleSkill(catalog, 'negative');
      assert.match(bundle, /routing\/SKILL.md/);
      assert.match(bundle, /Reference instruction/);
      assert.doesNotMatch(bundle, /Selects Routine\.|Choose a review route|expected_output/);

      assert.deepEqual(
        catalog.select(options).map(({ key }) => key),
        ['negative/behavior-1', 'routing/small'],
      );
      assert.deepEqual(
        catalog.select({ ...options, limit: 1 }).map(({ key }) => key),
        ['negative/behavior-1'],
      );
      assert.equal(
        catalog.select({ ...options, cases: ['routing/small'] })[0]!.key,
        'routing/small',
      );
      assert.throws(() => catalog.select({ ...options, skills: ['missing'] }), /Unknown/);
      assert.throws(
        () => catalog.select({ ...options, cases: ['routing/small'], skills: ['negative'] }),
        /No behavioral/,
      );
    },
  );

  await assert.rejects(loadLocalCatalog([root, root]), /Duplicate skill/);
});

test('cross-root manifest dependencies, cycles and missing dependencies', async (t) => {
  const root = await temporary(t),
    other = await temporary(t);
  await skill(root);
  await skill(other, 'negative', yamlCase, 'yaml');
  await writeFile(join(root, 'external-skills.yaml'), 'references:\n  routing: [negative]\n');
  const catalog = await loadLocalCatalog([root, other]);
  const bundle = await bundleSkill(catalog, 'routing');
  assert.equal(
    bundle,
    '\n\n--- negative/SKILL.md ---\n# negative\nUse Routine. Keep this bounded.\n' +
      '\n\n--- routing/SKILL.md ---\n# routing\nUse Routine. Keep this bounded.\n',
  );
  await assert.rejects(
    bundleSkill(await loadLocalCatalog([root]), 'routing'),
    /Missing dependency negative/,
  );
});

test('scoped discovery preserves full ordering and skips unrelated evals', async (t) => {
  const first = await temporary(t);
  const second = await temporary(t);
  await skill(first, 'routing');
  await skill(first, 'negative', yamlCase, 'yaml');
  await skill(second, 'another', { ...jsonCase(), skill_name: 'another' });

  const full = await loadLocalCatalog([first, second]);
  const loadSkills = ['another', 'routing', 'negative', 'negative'];
  assert.deepEqual((await loadLocalCatalog([first, second], { loadSkills })).cases, full.cases);

  await skill(first, 'broken', { evals: [null] });
  await assert.rejects(loadLocalCatalog([first, second]), /mapping/);
  assert.deepEqual((await loadLocalCatalog([first, second], { loadSkills })).cases, full.cases);
  await assert.rejects(
    loadLocalCatalog([first], { loadSkills: ['missing'] }),
    /Unknown requested skills: missing/,
  );
  await assert.rejects(
    loadLocalCatalog([first], { loadSkills: ['../routing'] }),
    /single directory/,
  );

  await skill(second, 'routing');
  await assert.rejects(
    loadLocalCatalog([first, second], { loadSkills }),
    /Duplicate skill routing/,
  );
});

test('scoped bundles follow manifest and YAML dependencies without parsing their cases', async (t) => {
  const first = await temporary(t);
  const second = await temporary(t);
  const target = await skill(first);
  await mkdir(join(target, 'references'));
  await writeFile(join(target, 'references/focus.md'), 'Focused instruction.');
  await writeFile(join(target, 'references/extra.md'), 'Other instruction.');
  await writeFile(join(first, 'external-skills.yaml'), 'references:\n  routing: [helper]\n');

  const helper = await skill(
    second,
    'helper',
    'requires: [leaf, routing]\nbehaviors: [null]',
    'yaml',
  );
  const leaf = await skill(second, 'leaf');
  await unlink(join(leaf, 'evals', 'evals.json'));

  const loadSkills = ['routing'];
  const catalog = await loadLocalCatalog([first, second], { loadSkills });
  assert.deepEqual(
    catalog.cases.map(({ key }) => key),
    ['routing/small'],
  );

  const focused = await bundleSkill(catalog, 'routing', ['references/focus.md']);
  assert.deepEqual(
    [...focused.matchAll(/--- (\w+)\/SKILL.md/g)].map((item) => item[1]),
    ['leaf', 'helper', 'routing'],
  );
  assert.match(focused, /Focused instruction/);
  assert.doesNotMatch(focused, /Other instruction/);
  assert.match(await bundleSkill(catalog, 'routing'), /Other instruction/);
  assert.throws(() => catalog.select({ ...options, skills: ['helper'] }), /Unknown/);

  await writeFile(join(helper, 'eval.yaml'), 'requires: 42');
  const invalid = await loadLocalCatalog([first, second], { loadSkills });
  await assert.rejects(bundleSkill(invalid, 'routing'), /Invalid dependency metadata for helper/);

  const missing = await loadLocalCatalog([first], { loadSkills });
  assert.equal(missing.select(options).length, 1);
  await assert.rejects(bundleSkill(missing, 'routing'), /Missing dependency helper/);

  await skill(first, 'helper');
  const duplicate = await loadLocalCatalog([first, second], { loadSkills });
  await assert.rejects(bundleSkill(duplicate, 'routing'), /Duplicate skill helper/);
});

test('duplicate skill names within a grouped root fail only when loaded or needed', async (t) => {
  const root = await temporary(t);
  await skill(root, 'routing', jsonCase(), 'json', 'skills/first');
  await skill(root, 'routing', { evals: [null] }, 'json', 'skills/second');
  await skill(root, 'negative', yamlCase, 'yaml', 'tools');

  await assert.rejects(loadLocalCatalog([root]), /Duplicate skill routing within a root/);
  await assert.rejects(
    loadLocalCatalog([root], { loadSkills: ['routing'] }),
    /Duplicate skill routing within a root/,
  );
  const scoped = await loadLocalCatalog([root], { loadSkills: ['negative'] });
  assert.equal(scoped.select(options)[0]!.key, 'negative/behavior-1');
  await assert.rejects(bundleSkill(scoped, 'negative'), /Duplicate skill routing within a root/);
});

test('discovery ignores symlinked directories and repository and dependency metadata', async (t) => {
  const root = await temporary(t);
  const outside = await temporary(t);
  const linked = await skill(outside, 'routing', jsonCase(), 'json', '');
  await skill(root, 'negative', yamlCase, 'yaml', 'category');
  await skill(root, 'routing', jsonCase(), 'json', '.git');
  await skill(root, 'routing', jsonCase(), 'json', 'node_modules');

  await symlink(outside, join(root, 'skills'));
  await symlink(linked, join(root, 'category', 'routing'));
  await symlink(root, join(root, 'loop'));

  const catalog = await loadLocalCatalog([root]);
  assert.deepEqual(
    catalog.cases.map(({ key }) => key),
    ['negative/behavior-1'],
  );
});

test('discovery shares its entry limit across roots in both full and scoped loads', async () => {
  const names = Array.from({ length: 5_001 }, (_, index) => `file-${index}`);
  let classified = 0;
  const root: SkillRoot = {
    name: 'fixture',
    async list() {
      return { identity: 'fixture', names };
    },
    async entryKind() {
      classified++;
      return 'file';
    },
    directory: () => assert.fail('there are no child directories'),
    kind: () => assert.fail('the catalog must finish discovery before parsing metadata'),
    readText: () => assert.fail('the catalog must finish discovery before reading content'),
    source: () => assert.fail('the discovery error uses a root-relative path'),
  };

  for (const options of [{}, { loadSkills: ['requested'] }]) {
    classified = 0;
    await assert.rejects(Catalog.load([root, root], options), /entry limit 10000 exceeded at \./);
    assert.equal(classified, names.length);
  }
});

for (const [name, doc] of [
  ['null', null],
  ['array', []],
  ['invalid evals', { evals: 'invalid' }],
  ['null case', { evals: [null] }],
  ['missing expected', { evals: [{ id: 'x', prompt: 'x' }] }],
  ['blank expected', { evals: [{ id: 'x', prompt: 'x', expected_output: '' }] }],
  ['numeric id', { evals: [{ id: 1, prompt: 'x', expected_output: 'x' }] }],
  ['wrong skill', { ...jsonCase(), skill_name: 'wrong' }],
  ['duplicate case', { ...jsonCase(), evals: [jsonCase().evals[0], jsonCase().evals[0]] }],
] as const)
  test(`rejects malformed metadata: ${name}`, async (t) => {
    const root = await temporary(t);
    await skill(root, 'routing', doc);
    await assert.rejects(loadLocalCatalog([root]));
  });

test('rejects ambiguous, duplicate-key, alias and custom-tag YAML', async (t) => {
  const root = await temporary(t),
    path = await skill(root);
  await writeFile(join(path, 'eval.yaml'), 'skill: routing\nbehaviors: []\n');
  await assert.rejects(loadLocalCatalog([root]), /Ambiguous/);
  await unlink(join(path, 'evals', 'evals.json'));
  for (const source of [
    'skill: routing\nskill: routing',
    'skill: &a routing\nbehaviors: [*a]',
    'skill: !ruby/object routing',
  ]) {
    await writeFile(join(path, 'eval.yaml'), source);
    await assert.rejects(loadLocalCatalog([root]));
  }
});

for (const kind of [
  'entrypoint',
  'yaml-eval',
  'json-eval',
  'manifest',
  'references-file',
  'references-directory',
]) {
  test(`rejects symlink escape: ${kind}`, async (t) => {
    const root = await temporary(t),
      outside = await temporary(t);
    const path = await skill(root),
      other = await skill(outside);
    if (kind === 'entrypoint') {
      await unlink(join(path, 'SKILL.md'));
      await symlink(join(other, 'SKILL.md'), join(path, 'SKILL.md'));
    }
    if (kind === 'yaml-eval') {
      await unlink(join(path, 'evals', 'evals.json'));
      await writeFile(join(outside, 'eval.yaml'), 'skill: routing\nbehaviors: []');
      await symlink(join(outside, 'eval.yaml'), join(path, 'eval.yaml'));
    }
    if (kind === 'json-eval') {
      await unlink(join(path, 'evals', 'evals.json'));
      await symlink(join(other, 'evals', 'evals.json'), join(path, 'evals', 'evals.json'));
    }
    if (kind === 'manifest') {
      await writeFile(join(outside, 'external.yaml'), 'references: {}');
      await symlink(join(outside, 'external.yaml'), join(root, 'external-skills.yaml'));
    }
    if (kind.startsWith('references')) {
      await mkdir(join(path, 'references'));
      await symlink(
        kind.endsWith('file') ? join(other, 'SKILL.md') : other,
        join(path, 'references', kind.endsWith('file') ? 'escape.md' : 'escape'),
      );
      await assert.rejects(bundleSkill(await loadLocalCatalog([root]), 'routing'), /escapes/);
    } else await assert.rejects(loadLocalCatalog([root]), /escapes/);
  });
}

test('reference cycles and oversized bundles are bounded; invalid UTF-8 is rejected', async (t) => {
  const root = await temporary(t),
    path = await skill(root);
  await mkdir(join(path, 'references'));
  await symlink(join(path, 'references'), join(path, 'references', 'loop'));
  const catalog = await loadLocalCatalog([root]);
  await assert.rejects(bundleSkill(catalog, 'routing'), /cycle/);
  await unlink(join(path, 'references', 'loop'));
  await writeFile(join(path, 'references', 'large.md'), 'x'.repeat(524289));
  await assert.rejects(bundleSkill(catalog, 'routing'), /exceeds/);
  await writeFile(join(path, 'bad'), Buffer.from([0xff]));
  await assert.rejects(readBounded(join(path, 'bad'), 32));
});

test('focused references and explicit criteria are opt-in and do not leak other references', async (t) => {
  const root = await temporary(t);
  const path = await skill(root, 'routing', {
    evals: [
      {
        id: 'atomic',
        prompt: 'Choose a route.',
        references: ['references/a.md'],
        criteria: { must: ['Chooses Routine'], must_not: ['Claims external action'] },
      },
    ],
  });
  await mkdir(join(path, 'references'));
  await writeFile(join(path, 'references/a.md'), 'Chosen reference');
  await writeFile(join(path, 'references/b.md'), 'Unrelated reference');
  const catalog = await loadLocalCatalog([root]);
  assert.deepEqual(
    catalog.cases[0]!.criteria.map((c) => c.required),
    [true, false],
  );
  const focused = await bundleSkill(catalog, 'routing', catalog.cases[0]!.references);
  assert.match(focused, /routing\/SKILL.md/);
  assert.match(focused, /Chosen reference/);
  assert.doesNotMatch(focused, /Unrelated reference|Chooses Routine/);
  assert.match(await bundleSkill(catalog, 'routing'), /Unrelated reference/);
  assert.doesNotMatch(await bundleSkill(catalog, 'routing', []), /Chosen reference/);
  for (const reference of [
    'references/../SKILL.md',
    '../SKILL.md',
    '/etc/secret.md',
    'references/./a.md',
    'references/none.md',
  ]) {
    await assert.rejects(bundleSkill(catalog, 'routing', [reference]));
  }
  await symlink(join(path, 'references/a.md'), join(path, 'references/alias.md'));
  assert.match(
    await bundleSkill(catalog, 'routing', ['references/alias.md']),
    /routing\/references\/alias.md/,
  );
  const outside = await temporary(t);
  await writeFile(join(outside, 'secret.md'), 'Private outside');
  await symlink(join(outside, 'secret.md'), join(path, 'references/escape.md'));
  await assert.rejects(bundleSkill(catalog, 'routing', ['references/escape.md']), /escapes/);
});

for (const criteria of [{}, { must: [] }, { must: ['Valid'], unexpected: [] }]) {
  test(`rejects invalid explicit rubric ${JSON.stringify(criteria)}`, async (t) => {
    const root = await temporary(t);
    await skill(root, 'routing', { evals: [{ id: 'x', prompt: 'x', criteria }] });
    await assert.rejects(loadLocalCatalog([root]));
  });
}
test('rejects ambiguous old/new rubric instead of silently discarding expected output', async (t) => {
  const root = await temporary(t),
    doc = jsonCase();
  doc.evals[0].criteria = { must: ['New'] };
  await skill(root, 'routing', doc);
  await assert.rejects(loadLocalCatalog([root]), /cannot be combined/);
});

test('case validation reports the earlier failure when a row has multiple problems', async (t) => {
  const root = await temporary(t);
  const [valid] = jsonCase().evals;
  const invalidReference = 'references/../SKILL.md';
  const oversized = {
    ...valid,
    prompt: '',
    assertions: Array.from({ length: 128 }, () => 'criterion'),
    references: [invalidReference],
  };
  const empty = { id: 'empty', prompt: '', criteria: { must: [] } };

  for (const { evals, error } of [
    { evals: [valid, { ...valid, criteria: { must: [] } }], error: /cannot be combined/ },
    { evals: [valid, oversized], error: /^Duplicate case routing\/small$/ },
    { evals: [{ ...oversized, id: 'next' }], error: /^Case routing\/next exceeds 128 criteria$/ },
    {
      evals: [{ ...empty, references: [invalidReference] }, null],
      error: /Invalid reference path/,
    },
    { evals: [empty], error: /^Case routing\/empty has no assertions$/ },
  ]) {
    await skill(root, 'routing', { evals });
    await assert.rejects(loadLocalCatalog([root]), { message: error });
  }
});

test('the case limit is checked after references and before the prompt', async (t) => {
  const root = await temporary(t);
  const evals = Array.from({ length: 10_000 }, (_, index) => ({
    id: `case-${index}`,
    prompt: 'Choose a review route.',
    expected_output: 'Selects Routine.',
  }));
  const overflow = { id: 'overflow', prompt: '', expected_output: 'Selects Routine.' };

  await skill(root, 'routing', {
    evals: [...evals, { ...overflow, references: ['references/missing.md'] }],
  });
  await assert.rejects(loadLocalCatalog([root]), {
    message: /^Reference must be a regular file: references\/missing\.md$/,
  });

  await skill(root, 'routing', { evals: [...evals, overflow] });
  await assert.rejects(loadLocalCatalog([root]), { message: /^Catalog exceeds 10000 cases$/ });
});

for (const reference of [
  'references/../SKILL.md',
  'references/missing.md',
  'references/directory.md',
]) {
  test(`invalid declared reference fails catalog load before listing/full context: ${reference}`, async (t) => {
    const root = await temporary(t),
      doc = jsonCase();
    doc.evals[0].references = [reference];
    const path = await skill(root, 'routing', doc);
    await mkdir(join(path, 'references/directory.md'), { recursive: true });
    await assert.rejects(loadLocalCatalog([root]));
  });
}
test('declared reference symlink escapes fail at catalog load and excessive criteria fail closed', async (t) => {
  const root = await temporary(t),
    outside = await temporary(t),
    doc = jsonCase();
  doc.evals[0].references = ['references/escape.md'];
  const path = await skill(root, 'routing', doc);
  await mkdir(join(path, 'references'));
  await writeFile(join(outside, 'secret.md'), 'secret');
  await symlink(join(outside, 'secret.md'), join(path, 'references/escape.md'));
  await assert.rejects(loadLocalCatalog([root]), /escapes/);
  delete doc.evals[0].references;
  doc.evals[0].assertions = Array<string>(128).fill('criterion');
  await skill(root, 'routing', doc);
  await assert.rejects(loadLocalCatalog([root]), /128 criteria/);
});
