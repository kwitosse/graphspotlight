import { DatabaseSchema } from './database-schema'
import { tables } from './database-schema-data'

export default function Demo({ theme }: { theme?: 'light' | 'dark' }) {
  return <DatabaseSchema tables={tables} theme={theme} />
}
