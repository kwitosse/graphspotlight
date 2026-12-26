import {
  FIT,
  LABELS,
  SIZE,
  type Graph,
  type Presentation
} from './presentation'

export type Framework = 'react' | 'vue' | 'typescript'

export const FRAMEWORKS: { id: Framework; label: string; file: string }[] = [
  { id: 'react', label: 'React', file: 'MyGraph.tsx' },
  { id: 'vue', label: 'Vue', file: 'MyGraph.vue' },
  { id: 'typescript', label: 'TypeScript', file: 'graph.ts' }
]

/** Larger graphs go into a file of their own. */
export const INLINE_ITEMS = 120

export const isInline = (graph: Graph) =>
  graph.nodes.length + (graph.edges?.length ?? 0) <= INLINE_ITEMS

export function installCommand(framework: Framework): string {
  const packages = {
    react: ['react', 'layouts', 'renderer'],
    vue: ['vue', 'layouts', 'renderer'],
    typescript: ['engine', 'interactions', 'layouts', 'renderer']
  }[framework]
  return `npm install ${packages.map((name) => `@graphspotlight/${name}`).join(' ')}`
}

export function generateCode(
  framework: Framework,
  graph: Graph,
  view: Presentation,
  title: string
): string {
  const { layout } = view
  const styled = view.colors !== null || view.size !== null
  const label = title || 'My graph'
  const layoutImport = `import { ${layout.factory} } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'`
  const dataImport = isInline(graph) ? '' : `import graph from './graph.json'\n`
  const shared = [
    ...(isInline(graph) ? [`const graph = ${printGraph(graph)}`] : []),
    `const layout = ${layout.factory}(${print(layout.options)})`,
    `const theme = ${print(view.theme)} as const`,
    ...(styled ? [printRules(view)] : []),
    `// Names stay visible when the graph is zoomed out.
const createRenderer = () =>
  new CanvasGraphRenderer(${print({ labels: LABELS }, '  ')})`
  ].join('\n\n')

  if (framework === 'react')
    return `import { Graph } from '@graphspotlight/react'
${layoutImport}
${dataImport}
// Keep these outside the component, so that a render does not reload the graph.
${shared}

export function MyGraph() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      fitToViewOnLayout={${print(FIT)}}
      rendererFactory={createRenderer}
      theme={theme}${styled ? '\n      styleRules={styleRules}' : ''}
      style={{ width: '100%', height: 480 }}
      ariaLabel=${printAttribute(label)}
    />
  )
}
`
  if (framework === 'vue')
    // The script holds the label, so that no title can break the template.
    return `<script setup lang="ts">
import { Graph } from '@graphspotlight/vue'
${layoutImport}
${dataImport}
${shared.replaceAll('</', '<\\/')}

const fit = ${print(FIT)}
const label = ${print(label).replaceAll('</', '<\\/')}
</script>

<template>
  <Graph
    :graph="graph"
    :layout="layout"
    :fit-to-view-on-layout="fit"
    :renderer-factory="createRenderer"
    :theme="theme"${styled ? '\n    :style-rules="styleRules"' : ''}
    :aria-label="label"
    style="width: 100%; height: 480px"
  />
</template>
`
  return `import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  createSelectionState,
  selectionToInteractionRenderState
} from '@graphspotlight/interactions'
${layoutImport}
${dataImport}
${shared}

// Needs an element with a height: <div id="graph" style="height: 480px"></div>
const container = document.querySelector<HTMLElement>('#graph')!
container.setAttribute('role', 'img')
container.setAttribute('aria-label', ${print(label)})

const renderer = createRenderer()
const engine = createGraphEngine({
  graph,
  renderer,
  layout,
  theme${styled ? ',\n  styleRules' : ''}
})
engine.mount(container)
attachGraphInput(container, engine, renderer, {
  onSelectionChange: (selection) =>
    engine.setInteractionState(
      selectionToInteractionRenderState(createSelectionState(selection))
    )
})
void engine.runLayout({ fitToView: ${print(FIT)} })
`
}

function printRules({ colors, size }: Presentation): string {
  const parts: string[] = []
  const style: string[] = []
  if (colors) {
    const map = `new Map([\n${Object.entries(colors.values)
      .map(([value, color]) => `  [${print(value)}, ${print(color)}]`)
      .join(',\n')}\n])`
    parts.push(`const colors = ${map}`)
    style.push(
      `fill: colors.get(String(node.data?.[${print(colors.field)}]))${colors.other ? ` ?? ${print(colors.other)}` : ''}`
    )
  }
  if (size) {
    if (size.by === 'connections')
      parts.push(`const connections = new Map<string, number>()
for (const { source, target } of graph.edges)
  for (const id of new Set([source, target]))
    connections.set(id, (connections.get(id) ?? 0) + 1)`)
    const value =
      size.by === 'connections'
        ? 'connections.get(String(node.id)) ?? 0'
        : `Number(node.data?.[${print(size.field)}] ?? 0)`
    parts.push(`// The area grows with the value. ${size.max} is the largest one.
const radius = (value: number) =>
  ${SIZE.min} + ${SIZE.max - SIZE.min} * Math.sqrt(Math.max(0, value) / ${size.max})`)
    style.push(`radius: radius(${value})`)
  }
  parts.push(`const styleRules = {
  nodes: [
    {
      id: 'data',
      appearance: (node: { id: string | number; data?: any }) => ({
        node: {
          ${style.join(',\n          ')}
        }
      })
    }
  ]
}`)
  return parts.join('\n\n')
}

/** One line for each node and edge keeps the data easy to edit. */
function printGraph({ nodes, edges = [] }: Graph): string {
  const rows = (items: readonly object[]) =>
    items.length
      ? `[\n${items.map((item) => `    ${printInline(item)}`).join(',\n')}\n  ]`
      : '[]'
  return `{\n  nodes: ${rows(nodes)},\n  edges: ${rows(edges)}\n}`
}

const isName = (key: string) =>
  /^[A-Za-z_$][\w$]*$/.test(key) && key !== '__proto__'
const printKey = (key: string) =>
  isName(key) ? key : key === '__proto__' ? `['__proto__']` : printText(key)

function printText(value: string): string {
  // JSON escapes every special character. Prefer single quotes when possible.
  const json = JSON.stringify(value)
  return /['"\\]/.test(json.slice(1, -1)) ? json : `'${json.slice(1, -1)}'`
}

function printInline(value: unknown): string {
  if (typeof value === 'string') return printText(value)
  if (typeof value !== 'object' || value === null) return String(value)
  if (Array.isArray(value)) return `[${value.map(printInline).join(', ')}]`
  return `{ ${Object.entries(value)
    .map(([key, entry]) => `${printKey(key)}: ${printInline(entry)}`)
    .join(', ')} }`
}

function print(value: unknown, indent = ''): string {
  const inline = printInline(value)
  if (typeof value !== 'object' || value === null || inline.length < 60)
    return inline
  const inner = indent + '  '
  return `{\n${Object.entries(value)
    .map(([key, entry]) => `${inner}${printKey(key)}: ${print(entry, inner)}`)
    .join(',\n')}\n${indent}}`
}

/** JSX attributes have no escapes, so use an expression when needed. */
function printAttribute(value: string): string {
  return /^[^"&<>{}\\\n]*$/.test(value) ? `"${value}"` : `{${printText(value)}}`
}
