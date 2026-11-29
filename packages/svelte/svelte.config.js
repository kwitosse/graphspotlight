import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

export default {
  outDir: '../../dist/svelte-package',
  preprocess: vitePreprocess({ script: true })
}
