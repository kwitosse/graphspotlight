import { Example } from '../Example'
import { OrganicRules } from './OrganicRules'
import source from './OrganicRules?raw'

export default { title: 'Layouts/Groups and networks', id: 'organic-rules' }

export const LineUpInANetwork = {
  name: 'Set rules for a network',
  render: () => (
    <Example
      title="Set rules for a network"
      lead="Put databases on one line below the servers. The rest arranges itself."
      hint="Turn the rules on and off one by one and watch what changes."
      source={source}
      guide="../docs/guides/layouts.html#rules-for-a-network"
    >
      <OrganicRules />
    </Example>
  )
}
