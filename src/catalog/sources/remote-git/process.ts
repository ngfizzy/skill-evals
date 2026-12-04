import { isAbsolute } from 'node:path';

import { z } from 'zod';

import { ProcessManager } from '../../../lib/runtime/process/index.ts';

const argument = z
  .string()
  .min(1)
  .refine((value) => !value.includes('\0'));
const gitObjectId = z.string().regex(/^[a-f0-9]{40}$/iu);

const gitCommandArgs = z.union([
  z.tuple([z.literal('init'), z.literal('--bare'), z.literal('--template=')]),
  z.tuple([z.literal('check-ref-format'), argument.startsWith('refs/')]),
  z.tuple([z.literal('ls-remote'), z.literal('--get-url'), z.literal('--'), argument]),
  z.tuple([z.literal('config'), z.literal('--null'), z.literal('--includes'), z.literal('--list')]),
  z.tuple([
    z.literal('fetch'),
    z.literal('--quiet'),
    z.literal('--depth=1'),
    z.literal('--no-tags'),
    z.literal('--no-recurse-submodules'),
    z.literal('--no-auto-gc'),
    z.literal('--no-write-commit-graph'),
    z.literal('--'),
    argument,
    argument,
  ]),
  z.tuple([z.literal('rev-parse'), z.literal('--verify'), z.literal('FETCH_HEAD^{commit}')]),
  z.tuple([
    z.literal('--literal-pathspecs'),
    z.literal('ls-tree'),
    z.literal('-z'),
    z.literal('--full-tree'),
    gitObjectId,
    z.literal('--'),
    argument,
  ]),
  z.tuple([z.literal('ls-tree'), z.literal('-z'), gitObjectId]),
  z.tuple([z.literal('cat-file'), z.literal('-s'), gitObjectId]),
  z.tuple([z.literal('cat-file'), z.literal('blob'), gitObjectId]),
]);

const gitProcessCommand = z.strictObject({
  kind: z.literal('git'),
  executable: argument.refine(isAbsolute),
  args: gitCommandArgs,
});

export type GitCommandArgs = z.infer<typeof gitCommandArgs>;
type GitProcessCommand = z.infer<typeof gitProcessCommand>;

function gitArgv(command: GitProcessCommand): [string, ...string[]] {
  const parsed = gitProcessCommand.safeParse(command);
  if (!parsed.success) throw new Error('Invalid process command');

  return [parsed.data.executable, ...parsed.data.args];
}

export const gitProcess = new ProcessManager(gitArgv);
