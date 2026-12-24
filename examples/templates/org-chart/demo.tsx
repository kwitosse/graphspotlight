import { OrgChart } from './org-chart'
import { people } from './org-chart-data'

export default function Demo({ theme }: { theme?: 'light' | 'dark' }) {
  return <OrgChart people={people} theme={theme} />
}
