import type { SkillRoot } from '../sources/index.ts';

export interface Skill {
  root: SkillRoot;
  requires: string[];
}

export interface CatalogLoadOptions {
  readonly loadSkills?: readonly string[];
}

export interface CatalogInput extends CatalogLoadOptions {
  readonly roots: readonly string[];
}

export interface CatalogSelection {
  readonly skills: readonly string[];
  readonly cases: readonly string[];
  readonly limit?: number;
}
