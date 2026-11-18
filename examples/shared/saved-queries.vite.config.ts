import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
export default defineConfig({
  plugins: [bundleNotices()],
  worker: { plugins: () => [bundleNotices({ worker: true })] },
  resolve: {
    alias: Object.fromEntries(
      [
        'core',
        'engine',
        'renderer',
        'layouts',
        'interactions',
        'analytics'
      ].map((name) => [
        `@graphora/${name}`,
        fileURLToPath(
          new URL(`../../packages/${name}/src/index.ts`, import.meta.url)
        )
      ])
    )
  }
})
