import type { Preview } from '@storybook/react-vite'
import '../../../examples/shared/product.css'
import '../src/catalog.css'

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    options: {
      storySort: {
        order: [
          'Start here',
          'Create and update graphs',
          'Find and explore',
          'Navigate and edit',
          'Style nodes and edges',
          'Arrange and present',
          'Import, export and integrate',
          'Operate at scale',
          'API index'
        ]
      }
    }
  }
}
export default preview
