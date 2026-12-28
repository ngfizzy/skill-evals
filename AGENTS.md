# Agent instructions

This repository owns the standalone `skill-evals` CLI. Keep private planning, reports, credentials,
source checkout locations and real consumer cases outside this checkout. Use synthetic fixtures for
automated tests and live smoke tests.

Keep the executable entrypoint thin. The catalog, evaluator, adapter and report writer own their
existing boundaries. Preserve the response-only protocol and keep malformed grading separate from
candidate failure. Fail closed when the Codex isolation surface has not been audited for a new CLI
version.

Code under `src/lib/` may depend on other library code and external packages. Keep imports of
application code, including type-only imports, on the application side. Pass application context and
operations through library input contracts.

Author application code, tests and maintenance scripts in TypeScript with explicit `.ts` or `.tsx`
imports. Run TypeScript directly in development. Bundle distribution entry points with Bun and keep
generated `dist/` files out of version control. Keep Bun's automatic environment-file loading
disabled. Use Prettier's 100-column target across the repository. Run `bun run format` to apply
formatting and `bun run format:check` to verify it.

Group imports by runtime built-ins, third-party packages, shared project modules, and local
siblings. Use one blank line between groups. Inside functions, use blank lines between distinct
steps such as validation, setup, persistence, and result handling. Keep statements that perform the
same step together.

Load OpenTUI dynamically for interactive mode only. Keep plain output usable without initializing
the native renderer. Share case sections across both views, and never infer skill boundaries by
splitting the recorded prompt. Keep the interactive mount and `app.tsx` at the mode root. Keep each
component under `ui/` in its own file. Put reusable controls in `ui/components/primitive/`,
evaluation components in `ui/components/semantic/`, and screen assembly and local components in
`ui/screen/`. Primitives use display values and theme support. Define custom hooks in the mode's
`hooks/` directory and context objects in `contexts/`. Components import the hooks and context they
use. When a component chooses between distinct views, return a named component for each branch.

During edits, run `bun run test:fast` for the in-process suites or target one file with
`bun --no-env-file test ./tests/commands.test.ts`. The `test` script includes the whole tests
directory, so appending a file to it still selects the full suite.

Run `bun run lint`, `bun run check`, `bun run test`, `bun run pack:check`, `bun run install:check`
and markdownlint on touched Markdown before handoff. Live tests are explicit and bounded. Any source
change requires the workspace's fresh-context review gate. Public release, npm publish, repository
visibility, merge and consumer migration remain separate actions.
