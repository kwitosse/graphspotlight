import { defineConfig } from 'vite'
// Serve/deploy the whole dist directory, including worker/CSS/license assets.
export default defineConfig({
  base: './',
  resolve: { dedupe: ['react', 'react-dom'] },
  esbuild: { legalComments: 'linked' },
  build: { assetsInlineLimit: 0 }
})
