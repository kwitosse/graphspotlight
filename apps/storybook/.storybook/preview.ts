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
          ['Try a graph'],
          'Nodes and shapes',
          'Edges and labels',
          'Explore and filter',
          'Navigation and minimap',
          'Edit graphs',
          'Layout and groups',
          'Import, export and integrate',
          'API reference',
          ['Public exports', 'Playgrounds', 'Contract checks']
        ]
      }
    }
  }
}
export default preview
