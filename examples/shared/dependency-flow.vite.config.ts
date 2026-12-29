import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../react/vite.config'
export default mergeConfig(base, {
  build: { assetsInlineLimit: 0 },
  resolve: {
    alias: {
      '@graphspotlight/event-timeline': fileURLToPath(
        new URL('../../packages/event-timeline/dist/index.js', import.meta.url)
      ),
      '@graphspotlight/layer-minimap': fileURLToPath(
        new URL('../../packages/layer-minimap/dist/index.js', import.meta.url)
      )
    }
  }
})
