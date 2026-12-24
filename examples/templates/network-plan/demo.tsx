import { NetworkPlan } from './network-plan'
import { devices, links, sites } from './network-plan-data'

export default function Demo({ theme }: { theme?: 'light' | 'dark' }) {
  return (
    <NetworkPlan devices={devices} sites={sites} links={links} theme={theme} />
  )
}
