import { Example } from '../Example'
import { RightClickMenu } from './RightClickMenu'
import source from './RightClickMenu?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'right-click-menu'
}

export const OpenMenu = {
  name: 'Open a menu on right-click',
  render: () => (
    <Example
      title="Open a menu on right-click"
      lead="Offer the right actions exactly where people point."
      hint="Right-click a device and choose Show connections or Remove."
      source={source}
    >
      <RightClickMenu />
    </Example>
  )
}
