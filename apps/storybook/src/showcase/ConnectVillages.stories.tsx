import { Example } from '../Example'
import { ConnectVillages } from './ConnectVillages'
import source from './ConnectVillages?raw'

export default {
  title: 'Analysis/Paths and flows',
  id: 'connect-villages'
}

export const ConnectAllVillages = {
  name: 'Connect several nodes at once',
  render: () => (
    <Example
      title="Connect several nodes at once"
      lead="The shortest cable that connects all chosen villages. It may pass through others on the way."
      hint="Click a village to add or remove it."
      source={source}
      guide="../docs/guides/analytics.html#find-what-connects-several-nodes"
    >
      <ConnectVillages />
    </Example>
  )
}
