import { parseRootInput, type SkillRoot } from '../common/index.ts';
import { LocalSkillRoot } from '../local/index.ts';
import { GitSkillRoot, type GitSnapshot } from '../remote-git/index.ts';

import { ResolvedRoots } from './resolved.ts';

export class RootResolver {
  static async open(values: readonly string[], signal: AbortSignal): Promise<ResolvedRoots> {
    const inputs = values.map(parseRootInput);
    const roots: SkillRoot[] = [];
    const snapshots: GitSnapshot[] = [];
    const sources = new ResolvedRoots(roots, snapshots);

    try {
      for (const input of inputs) {
        signal.throwIfAborted();
        if (input.kind === 'local') {
          roots.push(await LocalSkillRoot.open(input.directory, signal));
        } else {
          const snapshot = await GitSkillRoot.open(input, signal);
          snapshots.push(snapshot);
          roots.push(snapshot.root);
        }
      }

      return sources;
    } catch (error) {
      await sources.dispose();
      throw error;
    }
  }
}
