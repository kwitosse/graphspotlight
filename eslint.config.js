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
    // New in the recommended set of ESLint 10. The code does not follow them
    // yet, so they need a change of their own.
    rules: {
      'no-unassigned-vars': 'off',
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off'
    }
  }
)
