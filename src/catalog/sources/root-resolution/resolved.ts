import type { GitSource, SkillRoot } from '../common/index.ts';
import type { GitSnapshot } from '../remote-git/index.ts';

export class ResolvedRoots {
  constructor(
    readonly roots: readonly SkillRoot[],
    private readonly snapshots: readonly GitSnapshot[],
  ) {}

  get gitSources(): readonly GitSource[] {
    return this.snapshots.map((snapshot) => snapshot.provenance);
  }

  async dispose(): Promise<void> {
    const results = await Promise.allSettled(this.snapshots.map((snapshot) => snapshot.dispose()));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
}
