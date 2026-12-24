import { FraudDetection } from './fraud-detection'
import { accounts, details } from './fraud-detection-data'

export default function Demo({ theme }: { theme?: 'light' | 'dark' }) {
  return <FraudDetection accounts={accounts} details={details} theme={theme} />
}
