import { Example } from '../Example'
import { TeamChanges } from './WhatChanged'
import source from './WhatChanged?raw'

export default { title: 'Analysis/Version comparison', id: 'what-changed' }

export const CompareVersions = {
  name: 'See what changed between two versions',
  render: () => (
    <Example
      title="See what changed between two versions"
      lead="Compare two team charts and color who joined, who left and who moved."
      hint="Choose Before, then After, and watch Kai and Zoe change teams."
      source={source}
    >
      <TeamChanges />
    </Example>
  )
}
