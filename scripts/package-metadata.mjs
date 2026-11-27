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
  renderer: 'Canvas graph rendering, picking and SVG/image export',
  layouts: 'CPU graph layouts and browser worker adapters',
  interactions: 'Graph pointer, keyboard and exploration interactions',
  react: 'Thin React bindings for the Graphora engine',
  vue: 'Thin Vue 3 bindings for the Graphora engine',
  analytics: 'Pure graph analysis over public graph snapshots',
  'adapter-csv': 'CSV and TSV graph data import',
  'adapter-graphology': 'Structural Graphology graph adapter',
  'adapter-graphml': 'GraphML graph data import and export',
  'adapter-gexf': 'GEXF graph data import and export',
  'adapter-maplibre':
    'Geographic graph anchors and scoped MapLibre presentation',
  'layer-minimap': 'Interactive graph overview minimap layer',
  'layout-elk': 'Optional ELK Layered adapter for measured directed graphs',
  spatial:
    'Optional spatial (3D) scene, camera and Canvas renderer for intrinsic XYZ and named-layer graphs',
  editing: 'Optional ports and validated edge editing gestures',
  'layer-density': 'Derived density overview layer for dense graphs',
  'layout-webgl': 'Optional WebGL2 force layout with CPU fallback',
  'renderer-webgl': 'Optional WebGL2 graph renderer with Canvas fallback',
  'export-browser':
    'Explicit bounded Chromium PNG, SVG and PDF graph export jobs'
}

export function packageMetadata(folder) {
  if (!/^[a-z][a-z0-9-]*$/.test(folder))
    throw new Error('Invalid package folder')
  return {
    license: 'MIT',
    author: 'Graphora contributors',
    description: `Graphora: ${descriptions[folder] ?? `optional ${folder} package`}`,
    repository: {
      type: 'git',
      url: 'git+https://github.com/kwitosse/graph-tool-research.git',
      directory: `graph-library/packages/${folder}`
    },
    homepage: 'https://github.com/kwitosse/graph-tool-research#readme',
    bugs: { url: 'https://github.com/kwitosse/graph-tool-research/issues' },
    keywords: ['graphora', 'graph', 'visualization', folder]
  }
}
