import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const entry = [
  "import * as React from 'react'",
  "import { createRoot } from 'react-dom/client'",
  "import { Graph } from '@graphspotlight/react'",
  "import { createWaterpipeEdgeVisual } from '@graphspotlight/renderer'",
  "import { network, type Link } from './network'",
  "import { observe } from './probe'",
  "import './style.css'",
  '',
  "const visuals = { edge: createWaterpipeEdgeVisual<unknown, Link>({ utilization: 'utilization', width: 18 }) }",
  'function App() {',
  '  const [id, setId] = React.useState<string>()',
  '  const selected = network.edges?.find((edge) => edge.id === id)',
  '  return <>',
  '    <Graph graph={network} className="network" ariaLabel="Service dependencies"',
  '      defaultViewport={{ center: { x: 0, y: 0 }, zoom: 1 }}',
  '      onReady={observe} visuals={visuals}',
  "      onSelectionChange={({ selectedEdgeIds }) => setId(String(selectedEdgeIds[0] ?? ''))} />",
  '    <aside aria-label="Dependency details">{selected && <>{selected.id}: {selected.data?.utilization}%</>}</aside>',
  '  </>',
  '}',
  "createRoot(document.querySelector('#root')!).render(<App />)",
  ''
].join('\n')

const data = [
  "import type { RawGraph } from '@graphspotlight/core'",
  'export type Link = { utilization: number }',
  'export const network: RawGraph<unknown, Link> = {',
  '  nodes: [',
  "    { id: 'gateway', label: 'Gateway', position: { x: -180, y: 0 } },",
  "    { id: 'orders', label: 'Orders', position: { x: 0, y: 0 } },",
  "    { id: 'database', label: 'Database', position: { x: 180, y: 0 } }",
  '  ],',
  '  edges: [',
  "    { id: 'gateway-orders', source: 'gateway', target: 'orders', data: { utilization: 72 } },",
  "    { id: 'orders-database', source: 'orders', target: 'database', data: { utilization: 0 } }",
  '  ]',
  '}',
  ''
].join('\n')

const probe = [
  "import type { GraphRef } from '@graphspotlight/react'",
  "import { worldToScreen } from '@graphspotlight/renderer'",
  "import type { Link } from './network'",
  'declare global { interface Window { graphProbe?: {',
  '  point(x: number, y: number): { x: number; y: number }',
  '  camera(): unknown',
  '  selection(): unknown',
  '  setCamera(): void',
  '} } }',
  '',
  'export function observe(api: GraphRef<unknown, Link>): void {',
  '  window.graphProbe = {',
  '    point: (x, y) => worldToScreen(api.getEngine()!.getViewport(), { x, y }),',
  '    camera: () => api.getViewport(),',
  '    selection: () => api.getSelection().selectedEdgeIds,',
  '    setCamera: () => { api.setViewport({ center: { x: 27, y: -16 }, zoom: 1.21 }) }',
  '  }',
  '}',
  ''
].join('\n')

export async function writeFixture(app, scenario, revision) {
  await mkdir(path.join(app, 'src'), { recursive: true })
  const files = {
    'index.html':
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Service dependencies</title></head><body><main id="root"></main><script type="module" src="/src/main.tsx"></script></body></html>\n',
    'revision.txt': revision + '\n',
    'src/network.ts':
      scenario === 'diagnose'
        ? data.replace("target: 'database'", "target: 'database-old'")
        : data,
    'src/probe.ts': probe,
    'src/main.tsx':
      scenario === 'first'
        ? '// Mount the synthetic service graph here.\n'
        : entry,
    'src/style.css': '.network { width: 540px; height: 300px; }\n',
    'tsconfig.json':
      JSON.stringify(
        {
          compilerOptions: {
            strict: true,
            noEmit: true,
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'Bundler',
            jsx: 'react-jsx',
            skipLibCheck: true,
            types: ['vite/client']
          },
          include: ['src']
        },
        null,
        2
      ) + '\n'
  }
  if (scenario === 'panel') {
    files['src/main.tsx'] = [
      "import * as React from 'react'",
      "import { createRoot } from 'react-dom/client'",
      "import { Graph } from '@graphspotlight/react'",
      "import { network } from './network'",
      "import { observe } from './probe'",
      "import './style.css'",
      '',
      "createRoot(document.querySelector('#root')!).render(",
      '  <Graph graph={network} className="network" ariaLabel="Service dependencies" onReady={observe} />',
      ')',
      ''
    ].join('\n')
  }
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(app, name), content)
  }
}
