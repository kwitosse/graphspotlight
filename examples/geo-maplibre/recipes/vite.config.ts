import { defineConfig, type Plugin } from 'vite'

/** Emit the recipe's own 16×16 synthetic map image from the text-only bundle. */
export function recipeMapImage(files = ['map-source.png']): Plugin {
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGUlEQVR4nGNU2JnGQApgIkn1qIZRDUNKAwACeAFflqhK3gAAAABJRU5ErkJggg==',
    'base64'
  )
  return {
    name: 'local-recipe-map-image',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!files.some((file) => request.url === '/' + file)) return next()
        response.setHeader('Content-Type', 'image/png')
        response.end(image)
      })
    },
    generateBundle() {
      for (const fileName of files)
        this.emitFile({ type: 'asset', fileName, source: image })
    }
  }
}

// Serve/deploy the whole dist directory, including worker/CSS/license assets.
export default defineConfig({
  base: './',
  plugins: [recipeMapImage()],
  resolve: { dedupe: ['react', 'react-dom'] },
  esbuild: { legalComments: 'inline' },
  build: { assetsInlineLimit: 0 }
})
