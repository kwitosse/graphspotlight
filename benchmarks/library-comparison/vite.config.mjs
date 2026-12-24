import { readdirSync } from 'node:fs'

export default {
  base: './',
  build: {
    target: 'es2022',
    // Each page then loads its own library and nothing from the others.
    modulePreload: false,
    rollupOptions: {
      input: readdirSync('.').filter((name) => name.endsWith('.html'))
    }
  }
}
