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
          ['Try a graph', 'First graph', 'Your own data'],
          'Nodes and edges',
          [
            'Shapes and styles',
            'HTML cards',
            'Images and SVG',
            'Badges and charts',
            'Labels',
            'Annotations',
            'Edge routing',
            'Edge bundling',
            'Flow and width',
            'Edge drawing'
          ],
          'Layouts',
          [
            'Choosing a layout',
            'Force',
            'Trees and rings',
            'ELK',
            'Lanes',
            'Ports',
            'Spacing and packing',
            'Updates and preview',
            'Diagnostics'
          ],
          'Groups',
          [
            'Expand and collapse',
            'Drill down',
            'Clustering and packing',
            'Membership',
            'Templates and layout'
          ],
          'Interaction and filtering',
          [
            'Pan and zoom',
            'Minimap and overview',
            'Selection and input',
            'Search and lists',
            'Filters',
            'Saved views'
          ],
          'Analysis',
          [
            'Dependencies',
            'Paths and routes',
            'Network flow',
            'Communities and ranking',
            'What-if',
            'Scheduling and decisions',
            'Version comparison'
          ],
          'Editing, import and export',
          [
            'Connections',
            'Move and resize',
            'Clipboard and undo',
            'Record updates',
            'CSV',
            'GraphML and GEXF',
            'JSON and Graphology',
            'Image and print export'
          ],
          'Maps and 3D',
          ['Maps', 'Map clusters', '3D view'],
          'Frameworks and performance',
          [
            'TypeScript',
            'React',
            'Vue',
            'Angular',
            'Svelte',
            'Binding lifecycle',
            'Binding events',
            'Larger graphs',
            'Debugging'
          ],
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
