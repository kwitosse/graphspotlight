// Builds one file for each kind of view, so that a notebook loads only what it
// shows.
import { rm } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'

const here = (file) => fileURLToPath(new URL(file, import.meta.url))

await rm(here('../src/graphspotlight/static'), { recursive: true, force: true })
await Promise.all(
  ['widget', 'map', 'space'].map((mode) =>
    build({ configFile: here('vite.config.ts'), mode, logLevel: 'warn' })
  )
)
