import { FamilyTree } from './family-tree'
import { people } from './family-tree-data'

export default function Demo({ theme }: { theme?: 'light' | 'dark' }) {
  return <FamilyTree people={people} theme={theme} />
}
