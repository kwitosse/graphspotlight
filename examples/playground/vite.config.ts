import { fileURLToPath, URL } from 'node:url'
import { mergeConfig } from 'vite'

import react from '../react/vite.config'

export default mergeConfig(react, {
  resolve: {
    alias: {
      '@graphspotlight/adapter-csv': fileURLToPath(
        new URL('../../packages/adapter-csv/dist/index.js', import.meta.url)
      )
    }
  }
})
