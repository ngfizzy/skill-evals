import { withCatalog } from '../../catalog/index.ts';
import type { TerminalIO } from '../../display/index.ts';
import { singleLine } from '../../lib/common/index.ts';

import type { ListOptions } from '../options/index.ts';

import type { Runnable } from './runnable.ts';

export class ListCommand implements Runnable {
  constructor(
    private readonly options: ListOptions,
    private readonly io: TerminalIO,
    private readonly signal?: AbortSignal,
  ) {}

  async run(): Promise<number> {
    const { options, io } = this;
    const signal = this.signal ?? new AbortController().signal;

    const selected = await withCatalog(options.catalog, signal, (catalog) =>
      catalog.select(options.selection),
    );

    for (const entry of selected) io.out(`${singleLine(entry.key)}\t${singleLine(entry.title)}`);
    io.out(`${selected.length} case(s); no agent calls.`);
    return 0;
  }
}
