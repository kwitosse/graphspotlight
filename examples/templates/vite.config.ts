import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { mergeConfig, type Plugin } from 'vite'

import react from '../react/vite.config'
import templates from './templates.json'

/**
 * Files that `npx shadcn add <address>` reads: one per template, and
 * registry.json with the list of all of them.
 */
function shadcnRegistry(): Plugin {
  const describe = ({ id, title, description }: (typeof templates)[number]) => {
    const file = (name: string, type: string) => ({
      path: `${id}/${name}`,
      type,
      target: `components/${id}/${name}`
    })
    return {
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
    }
  }
  const item = (template: (typeof templates)[number]) => {
    const described = describe(template)
    return {
      $schema: 'https://ui.shadcn.com/schema/registry-item.json',
      ...described,
      files: described.files.map((file) => ({
        ...file,
        content: readFileSync(
          fileURLToPath(new URL(`./${file.path}`, import.meta.url)),
          'utf8'
        )
      }))
    }
  }
  const files = new Map<string, () => object>([
    // The list must not hold the contents of the files.
    [
      'registry',
      () => ({
        $schema: 'https://ui.shadcn.com/schema/registry.json',
        name: 'graphspotlight',
        homepage: 'https://graphspotlight.dev/templates/',
        items: templates.map(describe)
      })
    ],
    ...templates.map((template) => [template.id, () => item(template)] as const)
  ])
  const read = (content: () => object) => JSON.stringify(content(), null, 2)
  return {
    name: 'templates-shadcn-registry',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = /^\/r\/([a-z-]+)\.json$/.exec(request.url ?? '')?.[1]
        const content = files.get(name ?? '')
        if (!content) return next()
        response.setHeader('content-type', 'application/json')
        response.end(read(content))
      })
    },
    generateBundle() {
      for (const [name, content] of files)
        this.emitFile({
          type: 'asset',
          fileName: `r/${name}.json`,
          source: read(content)
        })
    }
  }
}

export default mergeConfig(react, { plugins: [shadcnRegistry()] })
