# Catalog

The catalog opens local and Git skill roots, discovers skills, loads evaluation cases, and resolves
skill dependencies. The CLI uses the catalog to list cases and to prepare live evaluations.
[Catalog entry point](index.ts)

## Glossary

| Term            | Meaning                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog         | The collection of loaded evaluation cases and the skill lookups for one CLI invocation.                                                           |
| Root (`--root`) | The starting directory for discovery. `--root` takes a local path or a Git repository with an optional revision.                                  |
| Source          | Where the files come from. A local source reads from disk. A Git source reads from a snapshot of a resolved commit.                               |
| Skill           | A directory with a `SKILL.md` entry point. It can also contain an eval file and Markdown references.                                              |
| `SkillRoot`     | A handle for listing and reading files relative to one directory in a source. The directory can be the starting root or a nested skill directory. |
| Skill index     | A map from skill names to directories with a `SKILL.md` file. The catalog builds one index per root.                                              |
| Evaluation case | One scenario and its scoring criteria, loaded from an eval file and identified by a `skill/id` key.                                               |
| Dependency      | Another skill identified by name in a skill's YAML `requires` field or the root's `external-skills.yaml`.                                         |
| Reference       | A Markdown file under a skill's `references/` directory.                                                                                          |
| Skill bundle    | The text evaluation assembles from the skill's instructions, references, and dependencies for a selected case.                                    |
| Git snapshot    | A temporary bare repository from which the source reads the resolved commit.                                                                      |
| Git provenance  | The source URL and resolved commit recorded under `git_sources` in the report.                                                                    |

For `--root ./examples/basic`, the root is `./examples/basic` and the source reads from the local
filesystem. Discovery finds `skills/routing/SKILL.md`, and the `routing` skill gets a `SkillRoot`
handle for `./examples/basic/skills/routing`.
[Example skill](../../examples/basic/skills/routing/SKILL.md)

## Diagrams

- [Entity dependencies](diagrams/entity-dependencies.md) connects the glossary terms and shows where
  the catalog stores a directory handle, a skill name, or a reference path.
- [Catalog flow](diagrams/catalog-flow.md) follows listing and evaluation through the shared
  discovery and case-selection path.
- [Source lifetime](diagrams/source-lifetime.md) shows when roots open, when callers can read from
  them, and when temporary Git snapshots are removed.

## From roots to cases

1. The CLI builds `CatalogInput` from `--root` and `--load-skill`, and builds `CatalogSelection`
   from `--skill` and `--case`. Use `--load-skill` to control which skills' eval files are loaded.
   Use `--skill` and `--case` to filter cases after loading. The two filters intersect when both are
   supplied. [CLI option mapping](../cli/commands/common/catalog.ts) ·
   [Catalog selection](catalog.ts)
2. `withCatalog()` calls `RootResolver.open()`. The resolver parses every root before opening any,
   then opens them in the supplied order. Both source implementations use `SkillRoot` for directory
   listing and relative file reads. Git roots read a resolved commit from a temporary bare
   repository. [Resolver](sources/root-resolution/resolver.ts) ·
   [Source contract](sources/common/types.ts) · [Git root](sources/remote-git/skill-root.ts)
3. `Catalog.load()` builds a `SkillIndex` for each root. The index walks directories depth first,
   sorting entries by name, and records directories with a regular `SKILL.md`. Discovery skips
   `.git`, `node_modules`, and symlinked directories. It allows eight levels below each root and
   counts up to 10,000 directory entries across the supplied roots. [Skill index](skill-index.ts)
4. `EvalFileReader` loads `eval.yaml` or `evals/evals.json`. A skill can have no eval file. Having
   both formats fails before parsing either file. Each validated case has a `skill/id` key, a source
   location, and the SHA-256 hash of its eval file. Declared references must name regular Markdown
   files under that skill's `references/` directory. [Eval file reader](cases/eval-file-reader.ts) ·
   [Case validation](cases/evaluation-case.ts)

## What callers do with the catalog

- **Listing.** The `--list` callback calls `catalog.select()` and returns the selected cases. Once
  `withCatalog()` returns, the command prints each case key and title.
  [List command](../cli/commands/list/command.ts)
- **Live evaluation.** `EvaluationRunPreparer` selects cases and builds their skill bundles inside
  the callback. `Catalog.resolveSkill()` supplies skill roots and dependency names. Evaluation owns
  the text bundler, which reads `SKILL.md` and the relevant references while the roots are still
  open. Preparation returns the case data, bundle text, and Git provenance for the run.
  [Run preparation](../evaluation/preparation/evaluation-run-preparer.ts) ·
  [Text bundler](../evaluation/preparation/skill-bundler.ts)

Dependencies come from the source root's `external-skills.yaml` and the skill's YAML `requires`
field. With `--load-skill`, discovery still walks the supplied roots. When evaluation requests a
dependency outside that selection, the catalog resolves it on demand and reads the dependency
metadata without loading its cases. [Skill index](skill-index.ts) · [Dependency lookup](catalog.ts)

## Source lifetime

`withCatalog()` keeps the roots available until its callback finishes. It disposes the Git snapshots
in `finally`, including when catalog loading or the callback fails. If opening a later root fails,
`RootResolver.open()` disposes the snapshots it already opened. Local roots read directly from disk.
[Catalog lifetime](with-catalog.ts) · [Snapshot cleanup](sources/root-resolution/resolved.ts) ·
[Local root](sources/local/skill-root.ts)

Live evaluation uses the prepared bundles after source cleanup. It records each Git root's URL and
resolved commit under `git_sources` in the report.
[Evaluation run](../cli/commands/evaluate/evaluation-run.ts) ·
[Report initialization](../evaluation/initialization/initializer.ts)

## Shared modules

- `common/` holds catalog input, selection, and skill types, plus the YAML parser, source read
  limit, and skill-name and reference-path validators. [Catalog common exports](common/index.ts)
- `sources/common/` holds the root input parser, Git URL validation, and source contracts.
  [Source common exports](sources/common/index.ts)

## Relevant tests

- Catalog tests cover format validation, dependency lookup, selection, reference paths, and
  discovery limits. [Catalog tests](../../tests/catalog.test.ts)
- CLI tests cover listing and discovery for local and Git roots, and report provenance.
  [Local discovery tests](../../tests/discovery-cli.test.ts) ·
  [Git CLI tests](../../tests/git-cli.test.ts)
- Git source tests cover revision pinning, cancellation, and cleanup when opening roots fails.
  [Git source tests](../../tests/git-source.test.ts)

For examples of the eval formats and dependency declarations, see the
[case format reference](../../docs/cases.md).
