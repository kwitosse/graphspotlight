import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import * as core from '@graphspotlight/core'
import * as editing from '@graphspotlight/editing'
import * as engine from '@graphspotlight/engine'
import * as interactions from '@graphspotlight/interactions'
import * as layouts from '@graphspotlight/layouts'
import * as react from '@graphspotlight/react'
import * as renderer from '@graphspotlight/renderer'
import {
  renderAgentDocs,
  withoutEngineRecipes
} from '../scripts/agent-docs.mjs'

const modules: Record<string, object> = {
  core,
  editing,
  engine,
  interactions,
  layouts,
  react,
  renderer
}

// What the recipes expect from the app around them.
const prelude = `
import * as React from 'react'
import type { GraphEngine } from '@graphspotlight/engine'
import type { CanvasGraphRenderer as Renderer } from '@graphspotlight/renderer'
import type { GraphRef } from '@graphspotlight/react'
import type { GraphLayout } from '@graphspotlight/layouts'
declare global {
  interface Service { id: string; name: string; team: string; status: 'ok' | 'slow' | 'down' }
  interface Call { requests: number }
  interface Person { id: string; name: string; role: string; managerId: string | null }
  type ReadonlyGraph = {
    nodes: { id: string; label: string; data: Service }[]
    edges: { id: string; source: string; target: string; data: Call }[]
  }
  const services: Service[]
  const people: Person[]
  const graph: ReadonlyGraph
  const more: ReadonlyGraph
  const engine: GraphEngine<Service, Call>
  const renderer: Renderer<Service, Call>
  const layout: GraphLayout
  const container: HTMLElement
  const dark: boolean
  const team: string | undefined
  const collapsed: ReadonlySet<string>
  const parentOf: Map<string, string>
  const view: React.RefObject<GraphRef<Service, Call> | null>
  const openDetails: (id: unknown, data: unknown) => void
  const highlightNeighbors: (id: string | null) => void
  const useState: typeof React.useState
  const useMemo: typeof React.useMemo
}
`
const ambient = {
  "'@graphspotlight/react'": [
    'Graph',
    'GraphCompanion',
    'GraphRef',
    'GraphStyleRules',
    'GraphViewFilter'
  ],
  "'@graphspotlight/engine'": ['createGraphEngine'],
  "'@graphspotlight/interactions'": ['attachGraphInput'],
  "'@graphspotlight/renderer'": ['CanvasGraphRenderer', 'GRAPHORA_DARK_THEME']
}

/** Makes one snippet a module, with the imports that its text leaves out. */
function recipeModule(code: string): string {
  const missing = Object.entries(ambient).map(([from, names]) => {
    const used = names.filter(
      (name) =>
        new RegExp(`\\b${name}\\b`).test(code) &&
        !new RegExp(`import[^']*\\b${name}\\b[^']*'`).test(code)
    )
    return used.length ? `import { ${used.join(', ')} } from ${from}\n` : ''
  })
  // A snippet shows JSX after its constants without a wrapper.
  return (
    missing.join('') + code.replace(/^;?<Graph/gm, ';<Graph') + '\nexport {}\n'
  )
}

describe('guide for coding assistants', () => {
  it('ships the current text in every package that lists it', async () => {
    const { guides } = await renderAgentDocs()
    expect(Object.keys(guides)).toHaveLength(5)
    for (const [name, guide] of Object.entries(guides)) {
      expect(readFileSync(`packages/${name}/GUIDE.md`, 'utf8')).toBe(guide)
      expect(
        JSON.parse(readFileSync(`packages/${name}/package.json`, 'utf8')).files
      ).toContain('GUIDE.md')
    }
  })

  it('imports only names that the packages export', async () => {
    const { full: guide } = await renderAgentDocs()
    const imports = [
      ...guide.matchAll(
        /import (type )?\{([^}]+)\} from '@graphspotlight\/([\w-]+)'/g
      )
    ]
    expect(imports.length).toBeGreaterThan(10)
    for (const [, typeOnly, names, name] of imports) {
      if (typeOnly) continue
      for (const item of names!.split(',').map((part) => part.trim())) {
        if (item === '' || item.startsWith('type ')) continue
        // These packages need their framework's compiler to be imported.
        if (['vue', 'svelte', 'angular'].includes(name!))
          expect(
            readFileSync(`packages/${name}/src/index.ts`, 'utf8'),
            `${item} from ${name}`
          ).toMatch(new RegExp(`\\b${item}\\b`))
        else expect(modules[name!], `${item} from ${name}`).toHaveProperty(item)
      }
    }
  })

  it('has recipes that type-check', () => {
    const recipes = [
      ...readFileSync('docs/guides/common-tasks.md', 'utf8').matchAll(
        /^## (.+)$|^```(tsx?)\n([\s\S]*?)^```$/gm
      )
    ]
    const files = new Map([[path.resolve('tests/recipes/prelude.ts'), prelude]])
    let title = ''
    for (const [, heading, , code] of recipes) {
      if (heading) title = heading
      else if (code)
        files.set(
          path.resolve(`tests/recipes/${files.size} ${title}.tsx`),
          recipeModule(code)
        )
    }
    expect(files.size).toBeGreaterThan(15)
    const options: ts.CompilerOptions = {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      types: [],
      paths: Object.fromEntries(
        Object.keys(modules).map((name) => [
          `@graphspotlight/${name}`,
          [path.resolve(`packages/${name}/src/index.ts`)]
        ])
      )
    }
    const host = ts.createCompilerHost(options)
    const { fileExists, readFile, getSourceFile } = host
    host.fileExists = (file) => files.has(file) || fileExists(file)
    host.readFile = (file) => files.get(file) ?? readFile(file)
    host.getSourceFile = (file, ...rest) =>
      files.has(file)
        ? ts.createSourceFile(file, files.get(file)!, ts.ScriptTarget.ES2022)
        : getSourceFile(file, ...rest)
    const program = ts.createProgram([...files.keys()], options, host)
    const problems = [...files.keys()].flatMap((file) => {
      const source = program.getSourceFile(file)
      return [
        ...program.getSyntacticDiagnostics(source),
        ...program.getSemanticDiagnostics(source)
      ].map(
        ({ messageText }) =>
          `${path.basename(file)}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`
      )
    })
    expect(problems).toEqual([])
  }, 60_000)

  it('keeps every guide to its own framework', async () => {
    const { full, guides } = await renderAgentDocs()
    for (const [name, guide] of Object.entries(guides)) {
      expect(guide.length).toBeLessThan(full.length)
      expect(guide).toContain('## Before you write code')
      expect(guide).toContain('### Filter nodes')
      expect(guide.includes('<script setup')).toBe(name === 'vue')
      expect(guide.includes('bind:this={view}')).toBe(name === 'svelte')
      expect(guide.includes('@Component(')).toBe(name === 'angular')
      expect(guide.includes('\nWith an engine, ')).toBe(name === 'engine')
      // Every code block is still closed.
      expect(guide.match(/^```/gm)!.length % 2).toBe(0)
    }
  })

  it('leaves out an engine recipe together with its code', () => {
    const code = '```ts\nengine.run()\n\nengine.stop()\n```'
    expect(
      withoutEngineRecipes(
        `One.\n\nWith an engine, run it:\n\n${code}\n\nTwo:\n\n${code}\n\nWithout a component, do this.\n\nThree.`
      )
    ).toBe(`One.\n\nTwo:\n\n${code}\n\nThree.`)
  })

  it('works without the repository', async () => {
    const { full, guides, index, pages } = await renderAgentDocs()
    for (const text of [full, index, ...Object.values(guides)]) {
      expect(text).not.toMatch(/^<<< /m)
      expect(text).not.toMatch(/\]\((?!https:|#)/)
    }
    for (const page of pages) expect(existsSync(`docs/${page}.md`)).toBe(true)
  })
})
