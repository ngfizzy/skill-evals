import { parseDocument } from 'yaml';

export function parseYaml(content: string): unknown {
  const document = parseDocument(content, { schema: 'core', uniqueKeys: true });
  if (document.errors.length || document.warnings.length) {
    throw new Error(
      `Invalid YAML: ${[...document.errors, ...document.warnings].map((error) => error.message).join('; ')}`,
    );
  }

  return document.toJS({ maxAliasCount: 0 });
}
