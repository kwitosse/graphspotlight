import type { Preview } from '@storybook/react-vite'
import '../../../examples/shared/product.css'
import '../src/catalog.css'

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    options: {
      storySort: {
        order: [
          'Getting started',
          [
            'Try a graph',
            'Build your own look',
            'First graph',
            'Your own data',
            'Smaller download'
          ],
          'Nodes and edges',
          [
            'Shapes and styles',
            'Colors and themes',
            'HTML cards',
            'Images and SVG',
            'Badges and charts',
            'Labels',
            'Annotations',
            'Edge routing',
            'Edge bundling',
            'Flow and width'
          ],
          'Layouts',
          [
            'Choose a layout',
            'Force',
            'Trees and rings',
            'Lanes',
            'Values and time',
            'Lines and grids',
            'Groups and networks',
            'ELK',
            'Spacing and packing',
            'Data changes'
          ],
          'Groups',
          [
            'Expand and collapse',
            'Drill down',
            'Clustering and packing',
            'Membership'
          ],
          'Interaction and filtering',
          [
            'Selection and input',
            'Search and lists',
            'Filters',
            'Pan and zoom',
            'Minimap and overview',
            'Saved views',
            'Keyboard access'
          ],
          'Analysis',
          [
            'Dependencies',
            'Paths and routes',
            'Communities and ranking',
            'What-if',
            'Scheduling and decisions',
            'Version comparison'
          ],
          'Editing, import and export',
          [
            'Connections',
            'Move and resize',
            'Copy, paste and undo',
            'Record updates',
            'Lists and tables',
            'Mermaid and Graphviz',
            'GraphML and GEXF',
            'JSON and Graphology',
            'Image and print export'
          ],
          'Maps and 3D',
          ['Maps', '3D view'],
          'Frameworks and performance',
          ['React', 'Vue', 'Angular', 'Svelte', 'Larger graphs'],
          'API reference',
          [
            'Public exports',
            'Core recipes',
            'Renderers',
            'Layout worker',
            'Diagnostics',
            'Package metadata',
            'Contract checks'
          ]
        ]
      }
    }
  }
}
export default preview
