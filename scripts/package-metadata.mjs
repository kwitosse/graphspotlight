export const mitLicense = `MIT License

Copyright (c) 2026 Graphora contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
`

const descriptions = {
  core: 'Graph model, snapshots, mutations and serialization',
  engine: 'Framework-independent graph orchestration and lifecycle',
  renderer: 'Canvas graph rendering, picking and PDF/SVG/image export',
  layouts: 'CPU graph layouts and browser worker adapters',
  interactions: 'Graph pointer, keyboard and exploration interactions',
  react: 'Thin React bindings for the GraphSpotlight engine',
  vue: 'Thin Vue 3 bindings for the GraphSpotlight engine',
  analytics: 'Pure graph analysis over public graph snapshots',
  'adapter-csv': 'CSV and TSV graph data import',
  'adapter-neo4j': 'Neo4j and Cypher query results to graph data',
  'adapter-graphology': 'Structural Graphology graph adapter',
  'adapter-graphml': 'GraphML graph data import and export',
  'adapter-diagram': 'Mermaid flowchart and Graphviz DOT import',
  'adapter-gexf': 'GEXF graph data import and export',
  'adapter-maplibre':
    'Geographic graph anchors and scoped MapLibre presentation',
  'event-timeline': 'Events of a graph over time, one row per node',
  'layer-minimap': 'Interactive graph overview minimap layer',
  'layout-elk': 'Optional ELK Layered adapter for measured directed graphs',
  standalone:
    'Everything for a graph in one file, for pages without a build step',
  spatial:
    'Optional spatial (3D) scene, camera and Canvas renderer for intrinsic XYZ and named-layer graphs',
  editing: 'Optional ports and validated edge editing gestures',
  'layer-density': 'Derived density overview layer for dense graphs',
  'layout-webgl': 'Optional WebGL2 force layout with CPU fallback',
  'renderer-webgl': 'Optional WebGL2 graph renderer with Canvas fallback',
  'export-browser':
    'Explicit bounded Chromium PNG, SVG and PDF graph export jobs'
}

/**
 * Left out of the npm packages. The declaration maps point to sources that are
 * not published, and the build state is only useful here.
 */
export const unpublishedFiles = ['!dist/**/*.map', '!dist/*.tsbuildinfo']
// Words people search for that the package name does not contain.
const searchTerms = {
  'adapter-diagram': ['mermaid', 'flowchart', 'graphviz', 'dot'],
  standalone: ['cdn', 'esm', 'script']
}

export const repositoryMetadataFields = ['repository', 'homepage', 'bugs']

/** Only canonical HTTPS coordinates can be used to construct source links. */
export function repositoryCoordinates(value) {
  const match =
    /^https:\/\/github\.com\/([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9_.-]{1,100})$/i.exec(
      value
    )
  if (!match || match[0] !== value || /^\.{1,2}$|\.git$/i.test(match[2]))
    throw new Error('Expected a canonical HTTPS GitHub repository URL')
  return { url: value, slug: match.slice(1).join('/') }
}

export function packageRepositoryMetadata(folder, repository) {
  if (
    typeof folder !== 'string' ||
    !/^[a-z][a-z0-9-]*$/.test(folder) ||
    folder.trim() !== folder
  )
    throw new Error('Invalid package folder')
  if (repository === undefined) return {}
  const { url } = repositoryCoordinates(repository)
  return {
    repository: {
      type: 'git',
      url: `git+${url}.git`,
      directory: `packages/${folder}`
    },
    homepage: 'https://graphspotlight.dev/',
    bugs: { url: `${url}/issues` }
  }
}

export function packageMetadata(folder) {
  packageRepositoryMetadata(folder)
  return {
    license: 'MIT',
    author: 'GraphSpotlight contributors',
    description: `GraphSpotlight: ${descriptions[folder] ?? `optional ${folder} package`}`,
    keywords: [
      ...new Set([
        'graphspotlight',
        'graph',
        'graph-visualization',
        'network-graph',
        'node-link-diagram',
        'canvas',
        'typescript',
        ...folder.split('-'),
        ...(searchTerms[folder] ?? [])
      ])
    ]
  }
}
