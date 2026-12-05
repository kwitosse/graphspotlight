import { mountIncidentInvestigation } from '../../apps/storybook/src/recipes/incident-investigation'

const dispose = mountIncidentInvestigation(
  document.querySelector<HTMLElement>('#host')!
)
window.addEventListener('pagehide', dispose, { once: true })
