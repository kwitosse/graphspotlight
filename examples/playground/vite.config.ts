import { fileURLToPath, URL } from 'node:url'
import { mergeConfig } from 'vite'

import react from '../react/vite.config'

export default mergeConfig(react, {
  resolve: {
    alias: Object.fromEntries(
      ['adapter-csv', 'adapter-diagram', 'adapter-gexf', 'adapter-graphml'].map(
        (name) => [
          `@graphspotlight/${name}`,
          fileURLToPath(
            new URL(`../../packages/${name}/dist/index.js`, import.meta.url)
          )
        ]
      )
    )
  }
})
