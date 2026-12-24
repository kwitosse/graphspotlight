import { CompanyOwnership } from './company-ownership'
import { owners, shares } from './company-ownership-data'

export default function Demo({ theme }: { theme?: 'light' | 'dark' }) {
  return <CompanyOwnership owners={owners} shares={shares} theme={theme} />
}
