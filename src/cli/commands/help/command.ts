import { AUDITED_CODEX_VERSION } from '../../../lib/adaptors/codex/version.ts';

import { ParseError, readFlags, type Command, type CommandContext } from '../common/index.ts';

import { helpFlags } from './flags.ts';

export class HelpCommand implements Command<void> {
  constructor(
    private readonly args: readonly string[],
    private readonly context: CommandContext,
  ) {}

  parseInput(): void {
    const { args } = this;
    readFlags(args, helpFlags);

    if (args.length !== 1 || (args[0] !== '--help' && args[0] !== '-h')) {
      throw new ParseError('Pass either --help or -h on its own');
    }
  }

  run(): number {
    this.context.io.out(HELP);
    return 0;
  }
}

export const HELP = `Usage: skill-evals [options]
       skill-evals auth <login|status|logout>

Response-only skill evaluations. Live runs require an explicit model.
  --root SOURCE       Directory or git+https://HOST/OWNER/REPO.git[#REV]; repeatable
                      (default: current directory; explicit roots replace default)
  --load-skill NAME   Load cases only for this skill; repeatable
  --skill NAME        Skill filter; repeatable
  --case KEY          Full skill/case key; repeatable; intersects skill filters
  --list              List ALL filtered cases, ignoring limit; no agent calls
  --limit N           Maximum live cases (default: 5)
  --timeout N         Seconds per agent call (default: 120)
  --model MODEL       Candidate model; required for live runs
  --judge-model MODEL Judge model (default: candidate model)
  --context MODE      full (default) or focused per-case references
  --effort LEVEL      Candidate reasoning: low (default), medium, high, xhigh
  --judge-effort LEVEL Judge reasoning (same choices; default: low)
  --adapter NAME      cli (default) or sdk; both use the dedicated ChatGPT login
  --codex PATH        Override the project Codex executable (audited: ${AUDITED_CODEX_VERSION})
  --output PATH       New private JSON report; refuses overwrite
  --color MODE        auto (default), always or never; auto honors NO_COLOR
  --progress MODE     auto (TTY live/non-TTY plain), plain or none
  --width N           Display width (default: terminal width; no pipe wrapping)
  --ui MODE           auto (TTY interactive), interactive or plain
  --view PATH         Inspect a saved report; no model calls
  --full-input        Include the exact operator prompt in plain output
  -h, --help          Show help

Git roots use default HEAD or a full branch/tag ref or commit ID. Rerun with the
commit saved in the report, e.g. git+https://HOST/OWNER/REPO.git#COMMIT.
Each root can be a skill or contain flat or grouped SKILL.md directories.
Discovery exits 2 with the path if it would descend past depth 8 (root is
depth 0) or inspect over 10,000 entries. Use a narrower --root after either error.
Exit: 0 all passed/list/help; 1 behavioral failures; 2 execution/config/grading errors.
Each case uses two fresh model sessions. No tools or live integrations are evaluated.
Interactive: [/] cases, Tab sections, Enter toggle, s skill, p prompt, arrows scroll,
Home/End jump, f follow current case, ? help, q quit (confirms while running).
`;
