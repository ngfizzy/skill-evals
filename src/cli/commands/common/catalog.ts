import type { CatalogInput, CatalogSelection } from '../../../catalog/index.ts';

import type { ParsedFlags } from './parse.ts';

type CatalogFlags = ParsedFlags<typeof catalogFlags>;

export interface CatalogOptions {
  catalog: CatalogInput;
  selection: CatalogSelection;
}

export function buildCatalogOptions(flags: CatalogFlags): CatalogOptions {
  return {
    catalog: {
      roots: flags.root?.length ? flags.root : [process.cwd()],
      loadSkills: flags['load-skill'] ?? [],
    },
    selection: {
      skills: flags.skill ?? [],
      cases: flags.case ?? [],
    },
  };
}

export const catalogFlags = {
  root: { type: 'string', multiple: true },
  'load-skill': { type: 'string', multiple: true },
  skill: { type: 'string', multiple: true },
  case: { type: 'string', multiple: true },
} as const;
