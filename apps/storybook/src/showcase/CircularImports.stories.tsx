import { Example } from '../Example'
import { ModuleLoops } from './CircularImports'
import source from './CircularImports?raw'

export default { title: 'Analysis/Dependencies', id: 'circular-imports' }

export const FindCircularImports = {
  name: 'Find circular dependencies',
  render: () => (
    <Example
      title="Find circular dependencies"
      lead="Red modules import each other in a loop. Remove one import and the loop is gone."
      hint="Click the red arrow from Payment to Cart to remove that import."
      source={source}
    >
      <ModuleLoops />
    </Example>
  )
}
