import { withCatalog } from '../../../catalog/index.ts';
import { singleLine } from '../../../lib/common/index.ts';

import {
  buildCatalogOptions,
  readFlags,
  validateFlagValues,
  type CatalogOptions,
  type Command,
  type CommandContext,
} from '../common/index.ts';

import { listFlags, listFlagValues } from './flags.ts';

export class ListCommand implements Command<CatalogOptions> {
  constructor(
    private readonly args: readonly string[],
    private readonly context: CommandContext,
  ) {}

  parseInput(): CatalogOptions {
    const flags = readFlags(this.args, listFlags);
    validateFlagValues(flags, listFlagValues);

    return buildCatalogOptions(flags);
  }

  async run(options: CatalogOptions): Promise<number> {
    const { io } = this.context;
    const signal = this.context.signal ?? new AbortController().signal;

    const selected = await withCatalog(options.catalog, signal, (catalog) =>
      catalog.select(options.selection),
    );

    for (const entry of selected) io.out(`${singleLine(entry.key)}\t${singleLine(entry.title)}`);
    io.out(`${selected.length} case(s); no agent calls.`);
    return 0;
  }
}
