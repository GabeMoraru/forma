import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

export default ts.config(
  // public/__/ is Firebase's sign-in helper, copied as-is; .claude/worktrees/ holds agents' copies of the repo
  {ignores: ['dist/', 'node_modules/', 'test-results/', 'public/__/', '.claude/worktrees/']},
  {files: ['public/sw.js'], languageOptions: {globals: globals.serviceworker}},
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: {globals: globals.browser},
    rules: {
      // empty catches are deliberate: storage or a browser feature being unavailable is not an error
      'no-empty': ['error', {allowEmptyCatch: true}],
      // short-circuit and ternary statements are house style (`x || list.push(y)`)
      '@typescript-eslint/no-unused-expressions': ['error', {allowShortCircuit: true, allowTernary: true}],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {caughtErrors: 'none', ignoreRestSiblings: true, argsIgnorePattern: '^_'},
      ],
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: {projectService: true, extraFileExtensions: ['.svelte'], parser: ts.parser, svelteConfig},
    },
  },
  {files: ['src/**/*.ts'], languageOptions: {parserOptions: {projectService: true}}},
  // type-aware rules that catch real bugs at little cost (the full strict presets mostly fight house style)
  {
    files: ['src/**/*.ts', 'src/**/*.svelte'],
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-array-delete': 'error',
      '@typescript-eslint/no-misused-promises': ['error', {checksVoidReturn: false}],
      '@typescript-eslint/prefer-includes': 'error',
    },
  },
  // in rune files the linter can't see $state's types, so it would call needed assertions unnecessary
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.svelte.ts'],
    rules: {'@typescript-eslint/no-unnecessary-type-assertion': 'error'},
  },
  // the model's Maps and Sets are scratch space inside one computation, never state to observe
  {files: ['src/model/**'], rules: {'svelte/prefer-svelte-reactivity': 'off'}},
  // the layers (CLAUDE.md): lib < model < services < app < ui; ui reaches services only through app
  ...Object.entries({
    lib: ['model', 'services', 'app', 'ui'],
    model: ['services', 'app', 'ui'],
    services: ['app', 'ui'],
    app: ['ui'],
    ui: ['services'],
  }).map(([layer, barred]) => ({
    files: [`src/${layer}/**`],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: barred.map((l) => `**/${l}/**`),
              message: `src/${layer}/ never imports these layers.`,
              // the saved shapes (model/types.ts) are types everywhere
              allowTypeImports: layer === 'lib',
            },
          ],
        },
      ],
    },
  })),
  // tests and scripts run in Node; the callbacks tests pass to page.evaluate run in the browser
  {
    files: ['test/**/*.js', 'scripts/**/*.js', 'functions/*.js', '*.config.*'],
    languageOptions: {globals: {...globals.node, ...globals.browser, T: 'readonly'}},
  },
);
