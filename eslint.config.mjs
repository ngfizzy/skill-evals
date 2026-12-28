import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/**']),
  js.configs.recommended,
  {
    files: ['{src,tests,scripts}/**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      'no-extra-bind': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    files: ['src/display/modes/interactive/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['tests/**/*.{ts,tsx}'],
    rules: {
      // The test runner owns registration promises. Other asynchronous work must be handled.
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          allowForKnownSafeCalls: [
            { from: 'package', package: 'node:test', name: ['test', 'describe'] },
          ],
        },
      ],
      // Test doubles and React act callbacks intentionally expose asynchronous contracts.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    // These patterns explicitly match control bytes in terminal output and untrusted paths.
    files: [
      'src/catalog/common/paths.ts',
      'src/catalog/sources/common/input.ts',
      'src/lib/common/terminal-text.ts',
      'tests/{cli,interactive,inspection,terminal}.test.{ts,tsx}',
    ],
    rules: { 'no-control-regex': 'off' },
  },
);
