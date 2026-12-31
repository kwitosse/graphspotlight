import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'apps/storybook/.generated/**',
      'apps/vscode/dist/**',
      'benchmarks/adoption/dist/**',
      'benchmarks/library-comparison/dist/**',
      'docs/api/reference/**',
      'python/src/graphspotlight/static/**',
      'python/dist/**',
      'mcp/dist/**',
      'mcp/dist-bundle/**',
      // Manifest-verified raw captures include original/generated diagnostic code.
      'docs/evidence/**',
      'packages/*/dist/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // These run in Node.js, and `browser` in a page.
    files: ['benchmarks/sota/**/*.mjs'],
    languageOptions: {
      globals: {
        HTMLElement: 'readonly',
        MessageChannel: 'readonly',
        WebGL2RenderingContext: 'readonly',
        addEventListener: 'readonly',
        document: 'readonly',
        global: 'readonly',
        performance: 'readonly',
        queueMicrotask: 'readonly',
        requestAnimationFrame: 'readonly',
        setImmediate: 'readonly',
        setTimeout: 'readonly',
        window: 'readonly'
      }
    }
  },
  {
    // An AggregateError already carries every error that led to it.
    rules: { 'preserve-caught-error': 'off' }
  },
  {
    // Solid assigns the refs in its JSX.
    files: ['examples/solid/**/*.tsx'],
    rules: { 'no-unassigned-vars': 'off' }
  },
  {
    // The rules that only report real faults. They need the types.
    files: ['packages/*/src/**/*.ts'],
    ignores: ['**/*.d.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        // `typeof import()` names a module that loads on demand.
        { disallowTypeAnnotations: false }
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-unnecessary-boolean-literal-compare': 'error',
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true }
      ]
    }
  },
  {
    // Limits for new code. What was there before is counted per file in
    // eslint-suppressions.json, and the numbers may only go down.
    files: ['packages/*/src/**/*.ts'],
    ignores: ['**/*.d.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      complexity: ['error', 15],
      'max-depth': ['error', 4],
      'max-lines-per-function': [
        'error',
        { max: 100, skipBlankLines: true, skipComments: true }
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSAsExpression > TSAsExpression',
          message:
            'Two casts in a row switch the type check off. Give the value its type where it is made, or check it.'
        }
      ]
    }
  }
)
