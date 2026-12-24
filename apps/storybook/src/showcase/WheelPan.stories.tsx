import { Example } from '../Example'
import { WheelPan } from './WheelPan'
import source from './WheelPan?raw'

export default {
  title: 'Interaction and filtering/Pan and zoom',
  id: 'scroll-to-pan'
}

export const ScrollToPan = {
  name: 'Pan with the mouse wheel',
  render: () => (
    <Example
      title="Pan with the mouse wheel"
      lead="Move around a wide diagram by scrolling, as in most drawing tools."
      hint="Scroll over the diagram. Hold Ctrl or Command while you scroll to zoom."
      source={source}
    >
      <WheelPan />
    </Example>
  )
}
