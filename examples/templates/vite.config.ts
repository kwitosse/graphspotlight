import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { mergeConfig, type Plugin } from 'vite'

import react from '../react/vite.config'
import templates from './templates.json'

/** Files that `npx shadcn add <address>` reads, one per template. */
function shadcnRegistry(): Plugin {
  const item = ({ id, title, description }: (typeof templates)[number]) => {
    const file = (name: string, type: string) => ({
      path: `${id}/${name}`,
      type,
      target: `components/${id}/${name}`,
      content: readFileSync(
        fileURLToPath(new URL(`./${id}/${name}`, import.meta.url)),
        'utf8'
      )
    })
    return JSON.stringify(
      {
        $schema: 'https://ui.shadcn.com/schema/registry-item.json',
        name: id,
        type: 'registry:block',
        title,
        description,
        dependencies: [
          '@graphspotlight/react',
          '@graphspotlight/layouts',
          '@graphspotlight/renderer'
        ],
        files: [
          file(`${id}.tsx`, 'registry:component'),
          file(`${id}.css`, 'registry:file'),
          file(`${id}-data.ts`, 'registry:file')
        ]
      },
      null,
      2
    )
  }
  return {
    name: 'templates-shadcn-registry',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const id = /^\/r\/([a-z-]+)\.json$/.exec(request.url ?? '')?.[1]
        const template = templates.find((entry) => entry.id === id)
        if (!template) return next()
        response.setHeader('content-type', 'application/json')
        response.end(item(template))
      })
    },
    generateBundle() {
      for (const template of templates)
        this.emitFile({
          type: 'asset',
          fileName: `r/${template.id}.json`,
          source: item(template)
        })
    }
  }
}

export default mergeConfig(react, { plugins: [shadcnRegistry()] })
