import type { CatalogInput, CatalogSelection } from '../../catalog/index.ts';
import type { DisplayOptions } from '../../display/index.ts';
import type { EvaluationRequest } from '../../evaluation/index.ts';
import type { Adapter } from '../../evaluation/runtime/codex-agent.ts';

export type Options = { mode: 'help' } | ViewOptions | ListOptions | EvaluationOptions;

export interface ViewOptions extends DisplayOptions {
  mode: 'view';
  path: string;
}

export interface ListOptions extends CatalogRequest {
  mode: 'list';
}

export interface EvaluationOptions extends EvaluationRequest, DisplayOptions {
  mode: 'evaluate';
  codex?: string;
  adapter: Adapter;
}

interface CatalogRequest {
  catalog: CatalogInput;
  selection: CatalogSelection;
}
