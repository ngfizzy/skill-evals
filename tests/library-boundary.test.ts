import assert from 'node:assert/strict';
import { dirname, resolve, sep } from 'node:path';
import { test } from 'node:test';

import { parsers } from 'prettier/plugins/typescript';

interface SyntaxNode {
  type: string;
  loc?: { start: { line: number } };
  name?: string;
  value?: string;
  source?: SyntaxNode;
  argument?: SyntaxNode;
  expression?: SyntaxNode;
  callee?: SyntaxNode;
  property?: SyntaxNode;
  object?: SyntaxNode;
  arguments?: SyntaxNode[];
}

test('library modules do not import application modules', async () => {
  const root = resolve(import.meta.dir, '../src/lib');
  const violations: string[] = [];
  const parse = parsers.typescript.parse;
  const parserOptions = {} as Parameters<typeof parse>[1];

  for await (const file of new Bun.Glob('**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}').scan({
    cwd: root,
    absolute: true,
  })) {
    const source = await Bun.file(file).text();
    const ast = (await parse(source, parserOptions)) as SyntaxNode;
    visit(ast, (node) => {
      const specifier = modulePath(node);
      if (
        typeof specifier !== 'string' ||
        (!specifier.startsWith('.') && !specifier.startsWith('/'))
      )
        return;

      const target = resolve(dirname(file), specifier);
      if (target !== root && !target.startsWith(root + sep)) {
        violations.push(`${file}:${node.loc?.start.line} imports ${specifier}`);
      }
    });
  }

  assert.deepEqual(violations.sort(), []);
});

function modulePath(node: SyntaxNode): string | undefined {
  switch (node.type) {
    case 'ImportDeclaration':
    case 'ExportNamedDeclaration':
    case 'ExportAllDeclaration':
    case 'ImportExpression':
    case 'TSImportType':
      return (node.source ?? node.argument)?.value;
    case 'TSExternalModuleReference':
      return node.expression?.value;
    case 'CallExpression':
      if (node.callee?.name === 'require' || isModuleResolution(node.callee)) {
        return node.arguments?.[0]?.value;
      }
      return;
    case 'NewExpression':
      if (node.callee?.name === 'URL' && node.arguments?.[1]?.object?.type === 'MetaProperty') {
        return node.arguments[0]?.value;
      }
      return;
  }
}

function isModuleResolution(callee: SyntaxNode | undefined): boolean {
  const object = callee?.object;
  return (
    callee?.property?.name === 'resolve' &&
    (object?.name === 'require' ||
      object?.type === 'MetaProperty' ||
      object?.callee?.name === 'createRequire')
  );
}

function visit(node: SyntaxNode, inspect: (node: SyntaxNode) => void): void {
  inspect(node);

  for (const child of Object.values(node).flat() as unknown[]) {
    if (child && typeof child === 'object' && 'type' in child && typeof child.type === 'string')
      visit(child as SyntaxNode, inspect);
  }
}
