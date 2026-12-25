import path from 'node:path'
import { createElement } from 'react'
import { format } from 'prettier'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import * as core from '@graphspotlight/core'
import * as engine from '@graphspotlight/engine'
import * as layoutPackage from '@graphspotlight/layouts'
import type { GraphProps } from '@graphspotlight/react'
import * as renderer from '@graphspotlight/renderer'
import {
  edgeStyles,
  layouts,
  nodeStyles,
  recipeCode,
  recipeProps,
  themes,
  type Recipe
} from '../apps/storybook/src/showcase/graph-recipe.js'

const base: Recipe = {
  layout: 'mind-map',
  theme: 'fjord',
  mode: 'light',
  nodes: 'card',
  edges: 'gradient'
}
const names = <T extends object>(value: T) =>
  Object.keys(value) as (keyof T & string)[]

/** Every option once, each layout with cards and with circles. */
const recipes: [string, Recipe][] = [
  ...names(layouts).flatMap((layout): Recipe[] => [
    { ...base, layout },
    { ...base, layout, nodes: 'circle', edges: 'line' }
  ]),
  ...names(themes).flatMap((theme): Recipe[] => [
    { ...base, theme },
    { ...base, theme, mode: 'dark' }
  ]),
  ...names(nodeStyles).map((nodes): Recipe => ({ ...base, nodes })),
  ...names(edgeStyles).map((edges): Recipe => ({ ...base, edges }))
].map((recipe) => [Object.values(recipe).join(' '), recipe])

type Props = GraphProps<unknown, unknown>

/** Runs the copied code and returns what it passes to `<Graph>`. */
function copiedProps(recipe: Recipe): Props {
  const { outputText } = ts.transpileModule(recipeCode(recipe), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React
    }
  })
  const modules: Record<string, unknown> = {
    '@graphspotlight/engine': engine,
    '@graphspotlight/layouts': layoutPackage,
    '@graphspotlight/react': { Graph: 'graph' },
    '@graphspotlight/renderer': renderer
  }
  const exported: { TaskGraph?: () => { props: Props } } = {}
  new Function('require', 'exports', 'React', outputText)(
    (name: string) => modules[name],
    exported,
    { createElement }
  )
  return exported.TaskGraph!().props
}

/** Enough of a page for a renderer that only has to export SVG. */
function page() {
  const context = new Proxy(
    { measureText: (text: string) => ({ width: text.length * 8 }) },
    {
      get: (target, key) =>
        key in target ? Reflect.get(target, key) : () => undefined
    }
  )
  return {
    style: {},
    appendChild() {},
    removeChild() {},
    ownerDocument: {
      createElement: () => ({
        style: {},
        setAttribute() {},
        getContext: () => context
      })
    }
  } as unknown as HTMLElement
}

async function draw(props: Props) {
  const canvas = (props.rendererFactory?.() ??
    new renderer.CanvasGraphRenderer({
      visuals: props.visuals,
      labels: props.labels
    })) as renderer.CanvasGraphRenderer
  canvas.mount(page())
  canvas.resize({ width: 1000, height: 600 })
  const graph = engine.createGraphEngine({
    store: new core.GraphStore(props.graph as core.RawGraphInput),
    renderer: canvas,
    layout: props.layout as layoutPackage.GraphLayout,
    theme: props.theme,
    styleRules: props.styleRules
  })
  await graph.runLayout()
  graph.render()
  const { svg } = canvas.exportSvg({ scope: 'graph' })
  graph.destroy()
  return svg
}

describe('graph builder', () => {
  it.each(recipes)('copies the graph it shows: %s', async (_, recipe) => {
    const shown = recipeProps(recipe) as Props
    const copied = copiedProps(recipe)
    const picture = await draw(copied)
    expect(picture).toContain('Café')
    expect(picture).toBe(await draw(shown))
    for (const key of [
      'ariaLabel',
      'graph',
      'theme',
      'interactionStyles',
      'interactive',
      'fitToViewOnLayout'
    ] as const)
      expect(copied[key], key).toEqual(shown[key])
  })

  it.each(recipes)('writes tidy code: %s', async (_, recipe) => {
    const code = recipeCode(recipe)
    expect(
      await format(code, {
        parser: 'typescript',
        semi: false,
        singleQuote: true,
        trailingComma: 'none'
      })
    ).toBe(code)
  })

  it('writes code without type errors', () => {
    const folder = path.resolve('apps/storybook/src')
    const files = new Map(
      recipes.map(([, recipe], index) => [
        path.join(folder, `copied-${index}.tsx`),
        recipeCode(recipe)
      ])
    )
    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      strict: true,
      noUnusedLocals: true,
      noUncheckedIndexedAccess: true,
      skipLibCheck: true,
      noEmit: true,
      types: []
    }
    const host = ts.createCompilerHost(options)
    const { fileExists, readFile, getSourceFile } = host
    host.fileExists = (file) => files.has(file) || fileExists(file)
    host.readFile = (file) => files.get(file) ?? readFile(file)
    host.getSourceFile = (file, target) => {
      const text = files.get(file)
      return text === undefined
        ? getSourceFile(file, target)
        : ts.createSourceFile(file, text, target)
    }
    const program = ts.createProgram([...files.keys()], options, host)
    expect(
      ts
        .getPreEmitDiagnostics(program)
        .map(
          ({ file, messageText }) =>
            `${recipes[Number(file?.fileName.match(/copied-(\d+)/)?.[1])]?.[0]}: ` +
            ts.flattenDiagnosticMessageText(messageText, '\n')
        )
    ).toEqual([])
  }, 60_000)
})
