import type { Command } from 'commander';
import { z } from 'zod';

import type { CatalogInput, CatalogSelection } from '../../../catalog/index.ts';

import { valueOption } from './parse.ts';

export interface CatalogOptions {
  catalog: CatalogInput;
  selection: CatalogSelection;
}

export function registerCatalogFlags(program: Command): void {
  program
    .addOption(valueOption('--root [source]', true))
    .addOption(valueOption('--load-skill [name]', true))
    .addOption(valueOption('--skill [name]', true))
    .addOption(valueOption('--case [key]', true))
    .addOption(valueOption('--limit [n]'));
}

export const catalogFlagValues = z.object({
  root: z.array(z.string()).optional(),
  loadSkill: z.array(z.string()).default([]),
  skill: z.array(z.string()).default([]),
  case: z.array(z.string()).default([]),
});

export function buildCatalogOptions(flags: z.output<typeof catalogFlagValues>): CatalogOptions {
  return {
    catalog: { roots: flags.root ?? [process.cwd()], loadSkills: flags.loadSkill },
    selection: { skills: flags.skill, cases: flags.case },
  };
}
