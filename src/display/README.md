# Display architecture

The display presents live evaluations and saved reports in plain text or an interactive terminal UI.
Evaluation produces case results, [`evaluation/report/`](../evaluation/report/index.ts) persists and
reads them, and the display presents the checkpoints it receives.

## Import direction

Arrows show runtime dependencies. Solid lines show static imports or re-exports. The dashed line
shows the dynamic import in `InteractiveDisplayRunner.open()`.

```mermaid
flowchart TD
    subgraph CliModule["cli/"]
        Cli["dispatch.ts"] --> EvalCommand["commands/evaluate/command.ts"]
        Cli --> ViewCommand["commands/view/command.ts"]
        EvalCommand --> EvalRun["commands/evaluate/evaluation-run.ts"]
    end
    EvalRun --> Facade["display/index.ts"]
    ViewCommand --> Facade
    subgraph EvaluationDomain["evaluation/"]
        Evaluation["Setup and execution"] --> Report["report/"]
    end
    EvalRun --> Evaluation
    ViewCommand -->|saved report replay| Report
    Facade -->|via runners/index.ts| Selector["runners/selector.ts"]
    Selector -->|via modes/index.ts| PlainRunner["Plain runner"]
    Selector -->|via modes/index.ts| InteractiveRunner["Interactive runner"]
    PlainRunner --> Lifecycle["runners/display-lifetime-manager.ts"]
    InteractiveRunner --> Lifecycle
    PlainRunner --> Plain["modes/plain"]
    InteractiveRunner -.->|open loads on demand| Interactive["modes/interactive"]
    subgraph Common[" "]
        Content["common/case-content"]
        Terminal["common/terminal"]
    end
    Plain --> Content
    Interactive --> Content
    PlainRunner --> Terminal
    InteractiveRunner --> Terminal
    Plain --> Terminal
    Interactive --> Terminal
    Interactive --> OpenTui["React and OpenTUI"]
```

| Module                                                 | Responsibility                                                                                                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`index.ts`](index.ts)                                 | Entry point for the CLI. Exposes display selection and the shared `DisplayRunner` and terminal I/O contracts.                                                                              |
| [`common/types.ts`](common/types.ts)                   | Shared display options, opening input, and run lifecycle contracts.                                                                                                                        |
| [`runners/`](runners/index.ts)                         | Selects a display once and runs it for the duration of the workflow. The typed provider table requires an opener for every concrete display mode.                                          |
| [`modes/plain/`](modes/plain/index.ts)                 | Formats case sections into wrapped terminal lines and writes them to stdout.                                                                                                               |
| [`modes/interactive/`](modes/interactive/index.ts)     | Owns the OpenTUI session and React view. Components and hooks handle navigation, expansion, scroll position and theme.                                                                     |
| [`common/case-content/`](common/case-content/index.ts) | Shared case presentation. `sections.ts` defines order, titles and initial expansion. `resolver.ts` supplies text, placeholders and verdict items. `contents.ts` holds the resolved values. |
| [`common/terminal/`](common/terminal/index.ts)         | Shared ANSI styling, color policy, status-line writes and final summary formatting and output.                                                                                             |

The shared presentation and terminal modules live under `display/common/`. The plain formatter uses
its combined barrel because it needs both modules. Other callers import through the narrower
case-content or terminal barrel. The [terminal contracts](common/terminal/types.ts) describe output,
TTY capabilities, and status-line writes. The display barrel re-exports the CLI-facing types.

Runners import their presentation modules. Both presentation modes import `case-content` for case
data and `terminal` for styling or color policy. Shared modules depend on the display contracts and
lower-level utilities. `case-content` also imports the evaluation prompt builder so it can
reconstruct the prompt when a live skill bundle is available and the exact prompt has yet to be
saved. The imports for evaluation and report **types** are type-only. The interactive runner imports
`InteractiveSession` and `ViewSnapshot` as types, so importing the selector leaves OpenTUI unloaded.
[cases and prompt resolution](common/case-content/resolver.ts) ·
[interactive opener](runners/modes/interactive.ts)

## Interactive React structure

The [session](modes/interactive/session.tsx) creates the renderer and mounts
[`App`](modes/interactive/App.tsx). Each [`ViewSnapshot`](modes/interactive/types.ts) updates the
same React root with the checkpoint, case entries, current phase and completion state.

`App` wraps [`Screen`](modes/interactive/screens/Screen.tsx) in
[`ViewBoundary`](modes/interactive/app/ViewBoundary.tsx). The screen uses the
[run hooks](modes/interactive/features/run/) to manage layout, elapsed time, navigation and scroll
anchoring. It supplies the terminal theme through
[`ThemeProvider`](modes/interactive/common/theme/ThemeProvider.tsx) inside the boundary so layout
failures reach the session's failure handler.

The [run helpers](modes/interactive/features/run/helpers/) derive case and run states, count
criteria met and format elapsed time.
[Status visuals](modes/interactive/components/common/statusVisuals.ts) map those states to icons,
labels and tones and supply the operator and grader phase labels.

- [Run components](modes/interactive/components/run/) render the header, reading pane, help and stop
  confirmation. The header uses
  [progressCells](modes/interactive/components/run/helpers/progressCells.ts) to show completed
  cases. The reading pane selects help, an empty state or case detail.
- [Case components](modes/interactive/components/case/index.ts) render navigation rows, case details
  and response sections. [`useSectionSizes`](modes/interactive/components/case/useSectionSizes.ts)
  measures the skill and prompt in bytes. [Case helpers](modes/interactive/components/case/helpers/)
  format those sizes, section hints and the case detail label. The
  [verdict components](modes/interactive/components/verdict/index.ts) render grading views.
- [Primitives](modes/interactive/components/ui/index.ts) render supplied text, icons, tones and
  focus state. [`useTheme`](modes/interactive/common/theme/context.ts) throws if a themed component
  renders outside `ThemeProvider`.

## Opening a display

Commander parses the arguments once. The factory selects a typed command from the parsed options.
The [CLI dispatcher](../cli/dispatch.ts) passes the result of `validateInput()` to `run(input)`. The
evaluate and view commands open displays.

The CLI selects a display provider using the requested mode and terminal capabilities. Interactive
mode requires TTY stdin and stdout and a `TERM` value other than `dumb`. `auto` chooses interactive
when those conditions hold and plain mode otherwise. Explicit `interactive` fails early when the
terminal lacks those capabilities. The provider's `open()` receives the live or replay input,
display options, `TerminalIO`, and an abort signal. [Selector](runners/selector.ts) ·
[CLI terminal I/O](../cli/console-io.ts)

- **Live evaluation.** `EvaluationRun` prepares cases, then selects a display if configured.
  Evaluation setup runs preflight and writes the initial report checkpoint. With a display, the run
  opens it with the checkpoint, case entries, report path and skill bundles. The stop callback is
  passed separately. The shared lifecycle supplies `onPhase` and `onCaseSaved` to the evaluation
  run. The runner writes each result checkpoint before notifying the display and returns the
  persisted final checkpoint. A run without a display still writes its report.
  [Evaluation run](../cli/commands/evaluate/evaluation-run.ts) ·
  [Evaluation setup](../evaluation/initialization/initializer.ts) ·
  [Checkpoint writes](../evaluation/batch-runner.ts)
- **Saved report.** The CLI validates the report and passes the checkpoint and its path as replay
  input. Both display modes get their cases from the report. Interactive mode starts with a finished
  snapshot. Replay runs offline. [View command](../cli/commands/view/command.ts) ·
  [Report inspection](../evaluation/report/inspection.ts)

## State and terminal ownership

The report checkpoint is authoritative for results and summary counts. The plain runner keeps the
current phase and a progress timer for terminal output. The interactive runner replaces its
in-memory `ViewSnapshot` as checkpoints arrive. React keeps presentation state such as selection and
scroll position. The CLI wires both an external abort signal and a stop request from the live view
to the signal passed to evaluation. [Plain runner](runners/modes/plain.ts) ·
[Interactive runner](runners/modes/interactive.ts)

Plain mode clears progress before printing a result and stops its timer at finish or disposal. At
live completion, interactive mode publishes the final snapshot. It waits for the session to exit,
then unmounts React and destroys the renderer before printing the summary. Both use the same summary
writer. The CLI calls `runner.run()` for both live evaluation and replay. Both runners delegate to
`DisplayLifetimeManager`. It finishes the runner with the returned report. If the work or finish
fails, it attempts disposal, reports any disposal error, and rethrows the original failure. The
interactive session releases its renderer if initialization fails after renderer creation.
[Interactive session](modes/interactive/session.tsx) ·
[Display lifecycle](runners/display-lifetime-manager.ts)

The two modes apply their own visibility rules to shared case sections. Interactive mode starts
skill content, the exact prompt and any raw judgment collapsed. Plain mode replaces the loaded skill
with a note and includes the exact prompt when `--full-input` is set. Raw judgment appears only for
an error with saved judgment and is labeled unvalidated. The display sanitizes terminal text during
rendering while preserving the source report and quoted evidence.
[Section assembly](common/case-content/sections.ts) · [Plain formatter](modes/plain/format.ts)

## Relevant tests

- [Plain output](../../tests/terminal.test.ts) covers wrapping, color, progress, and terminal
  writes.
- [Interactive display](../../tests/interactive.test.tsx) covers rendering, session cleanup,
  navigation, and failure handling.
- [Saved report inspection](../../tests/inspection.test.ts) covers offline replay and invalid
  reports.
- [Display lifecycle](../../tests/display-lifecycle.test.ts) covers failure cleanup and verifies
  that the original error still reaches the caller.
- [Shared case presentation](../../tests/view-model.test.ts) checks section order, placeholders, and
  evidence.
